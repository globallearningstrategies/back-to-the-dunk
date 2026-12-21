import React, { useMemo, useRef, useState } from 'react';

/* Long-range weight history: daily weigh-ins plus a smoothed trend line
   (an exponential moving average, so a salty dinner or a hard game doesn't
   look like real change), range presets, a tap/drag readout, and a
   year-by-year summary. */
const DAY = 86400000;
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

// One point per calendar day (the first weigh-in of the day — the morning one).
export function dailyWeights(log) {
  const byDay = new Map();
  for (const e of [...log].sort((a, b) => new Date(a.logged_at) - new Date(b.logged_at))) {
    const w = Number(e.weight);
    if (!Number.isFinite(w) || w <= 0) continue;
    const k = dayKey(e.logged_at);
    if (!byDay.has(k)) byDay.set(k, { t: new Date(`${k}T12:00:00`).getTime(), w });
  }
  return [...byDay.values()];
}

/* Trend: EMA with 10% weight on each new day. Gaps in logging are bridged by
   decaying toward the next reading per missed day, so a long break doesn't
   produce a jump. */
export function withTrend(days, alpha = 0.1) {
  let trend = null, prevT = null;
  return days.map(p => {
    if (trend == null) trend = p.w;
    else {
      const gap = Math.max(1, Math.round((p.t - prevT) / DAY));
      const a = 1 - Math.pow(1 - alpha, Math.min(gap, 30));
      trend = trend + a * (p.w - trend);
    }
    prevT = p.t;
    return { ...p, trend };
  });
}

export const RANGES = [
  { id: '1m', label: '1M', days: 31 }, { id: '3m', label: '3M', days: 92 }, { id: '6m', label: '6M', days: 183 },
  { id: '1y', label: '1Y', days: 366 }, { id: '2y', label: '2Y', days: 731 }, { id: '5y', label: '5Y', days: 1827 }, { id: 'all', label: 'All', days: null },
];

export function inRange(points, range, now = Date.now()) {
  if (!range.days) return points;
  const from = now - range.days * DAY;
  return points.filter(p => p.t >= from);
}

export function rangeStats(points) {
  if (!points.length) return null;
  const ws = points.map(p => p.w);
  const lo = points.reduce((a, b) => (b.w < a.w ? b : a)), hi = points.reduce((a, b) => (b.w > a.w ? b : a));
  const first = points[0], last = points[points.length - 1];
  return { first, last, lo, hi, change: last.trend - first.trend, avg: ws.reduce((n, w) => n + w, 0) / ws.length, count: points.length };
}

export function yearSummary(points) {
  const years = new Map();
  for (const p of points) {
    const y = new Date(p.t).getFullYear();
    if (!years.has(y)) years.set(y, []);
    years.get(y).push(p);
  }
  return [...years.entries()].map(([year, ps]) => ({
    year, count: ps.length, start: ps[0].trend, end: ps[ps.length - 1].trend, change: ps[ps.length - 1].trend - ps[0].trend,
    low: Math.min(...ps.map(p => p.w)), high: Math.max(...ps.map(p => p.w)),
  })).sort((a, b) => b.year - a.year);
}

const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
const signed = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${f1(Math.abs(n))}`;
const fmtDate = (t, long) => new Date(t).toLocaleDateString(undefined, long ? { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });

export function WeightHistoryChart({ log, goal, defaultRange = '2y', now = Date.now() }) {
  const all = useMemo(() => withTrend(dailyWeights(log)), [log]);
  const [rangeId, setRangeId] = useState(() => { try { return localStorage.getItem('bttd_weight_range') || defaultRange; } catch { return defaultRange; } });
  const range = RANGES.find(r => r.id === rangeId) || RANGES[4];
  const pts = useMemo(() => inRange(all, range, now), [all, range, now]);
  const stats = rangeStats(pts);
  const [sel, setSel] = useState(null);
  const svgRef = useRef(null);
  const pick = id => { setRangeId(id); setSel(null); try { localStorage.setItem('bttd_weight_range', id); } catch { /* optional */ } };
  if (all.length < 2) return <p className="engine-muted">Log a few weigh-ins to see your history.</p>;

  const W = 360, H = 210, L = 38, R = 10, T = 12, B = 28;
  const t0 = pts.length ? pts[0].t : now, t1 = pts.length ? pts[pts.length - 1].t : now;
  const span = Math.max(DAY, t1 - t0);
  const vals = pts.flatMap(p => [p.w, p.trend]).concat(goal ? [goal] : []);
  const lo = Math.floor((Math.min(...vals) - 1) / 5) * 5, hi = Math.ceil((Math.max(...vals) + 1) / 5) * 5;
  const x = t => L + (t - t0) / span * (W - L - R);
  const y = w => T + (hi - w) / (hi - lo) * (H - T - B);
  const trendPath = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.trend).toFixed(1)}`).join(' ');
  const step = (hi - lo) <= 20 ? 5 : 10;
  const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  // X labels: years for long ranges, months otherwise.
  const long = span > 400 * DAY;
  const xTicks = [];
  const d = new Date(t0); d.setDate(1); d.setHours(12, 0, 0, 0);
  if (long) { d.setMonth(0); d.setFullYear(d.getFullYear() + 1); while (d.getTime() <= t1) { xTicks.push({ t: d.getTime(), label: String(d.getFullYear()) }); d.setFullYear(d.getFullYear() + 1); } }
  else { d.setMonth(d.getMonth() + 1); const every = span > 200 * DAY ? 2 : 1; let i = 0; while (d.getTime() <= t1) { if (i++ % every === 0) xTicks.push({ t: d.getTime(), label: d.toLocaleDateString(undefined, { month: 'short' }) }); d.setMonth(d.getMonth() + 1); } }

  const nearest = clientX => {
    const box = svgRef.current.getBoundingClientRect();
    const sx = (clientX - box.left) / box.width * W;
    const t = t0 + (sx - L) / (W - L - R) * span;
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].t - t) < Math.abs(pts[best].t - t)) best = i;
    return best;
  };
  const onPointer = e => { if (pts.length) setSel(nearest(e.clientX)); };
  const p = sel != null ? pts[sel] : pts[pts.length - 1];
  const dotR = pts.length > 400 ? 1.3 : pts.length > 120 ? 2 : 3;

  return <div className="wh">
    <div className="engine-chips wh-ranges" role="group" aria-label="Time range">
      {RANGES.map(r => <button key={r.id} className="engine-chip" aria-pressed={r.id === range.id} onClick={() => pick(r.id)}>{r.label}</button>)}
    </div>
    {p && <div className="wh-readout" role="status">
      <strong>{f1(p.w)} lb</strong>
      <span className="engine-muted"> · trend {f1(p.trend)} · {fmtDate(p.t, true)}{sel == null ? ' (latest)' : ''}</span>
    </div>}
    {pts.length > 1 ? <svg ref={svgRef} className="wh-chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Weight from ${fmtDate(pts[0].t)} to ${fmtDate(pts[pts.length - 1].t)}: trend ${f1(pts[0].trend)} to ${f1(pts[pts.length - 1].trend)} lb, low ${f1(stats.lo.w)}, high ${f1(stats.hi.w)}`}
      onPointerDown={onPointer} onPointerMove={onPointer} onPointerLeave={e => { if (e.pointerType === "mouse") setSel(null); }}>
      {ticks.map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="wh-grid"/><text x={L - 6} y={y(v) + 4} textAnchor="end" className="wh-tick">{v}</text></g>)}
      {xTicks.map(tk => <g key={tk.t}><line x1={x(tk.t)} x2={x(tk.t)} y1={T} y2={H - B} className="wh-vgrid"/><text x={x(tk.t)} y={H - 10} textAnchor="middle" className="wh-tick">{tk.label}</text></g>)}
      {goal && goal >= lo && goal <= hi && <g><line x1={L} x2={W - R} y1={y(goal)} y2={y(goal)} className="wh-goal"/><text x={W - R} y={y(goal) - 5} textAnchor="end" className="wh-goal-label">Goal {goal}</text></g>}
      {pts.map(q => <circle key={q.t} cx={x(q.t)} cy={y(q.w)} r={dotR} className="wh-dot"/>)}
      <path d={trendPath} className="wh-trend"/>
      {sel != null && <g><line x1={x(p.t)} x2={x(p.t)} y1={T} y2={H - B} className="wh-cross"/><circle cx={x(p.t)} cy={y(p.trend)} r="5" className="wh-sel"/><circle cx={x(p.t)} cy={y(p.w)} r="3.5" className="wh-sel-raw"/></g>}
    </svg> : <p className="engine-muted">Only one weigh-in in this range.</p>}
    <div className="wh-legend engine-muted"><span><i className="wh-key-trend"/>Trend</span><span><i className="wh-key-dot"/>Daily weigh-in</span>{goal ? <span><i className="wh-key-goal"/>Goal</span> : null}</div>
    {stats && <div className="engine-grid wh-stats">
      <div className="engine-mini"><span className="engine-label">Change ({range.label})</span><strong>{signed(stats.change)} lb</strong><div className="engine-muted">trend, {fmtDate(stats.first.t)} → now</div></div>
      <div className="engine-mini"><span className="engine-label">Range</span><strong>{f1(stats.lo.w)}–{f1(stats.hi.w)}</strong><div className="engine-muted">low {fmtDate(stats.lo.t)}</div></div>
    </div>}
  </div>;
}

export function YearByYear({ log }) {
  const years = useMemo(() => yearSummary(withTrend(dailyWeights(log))), [log]);
  if (years.length < 2) return null;
  return <section className="engine-card" aria-label="Year by year">
    <span className="engine-label">Year by year</span>
    <div className="wh-years">
      <div className="wh-year wh-year-head"><span>Year</span><span>Start → end</span><span>Change</span><span>Low</span></div>
      {years.map(yr => <div className="wh-year" key={yr.year}>
        <strong>{yr.year}</strong>
        <span>{f1(yr.start)} → {f1(yr.end)}</span>
        <span data-dir={yr.change < -0.5 ? 'down' : yr.change > 0.5 ? 'up' : 'flat'}>{signed(yr.change)}</span>
        <span>{f1(yr.low)}</span>
      </div>)}
    </div>
    <p className="engine-muted">Start and end use the trend line; {years.reduce((n, y) => n + y.count, 0).toLocaleString()} days with a weigh-in.</p>
  </section>;
}
