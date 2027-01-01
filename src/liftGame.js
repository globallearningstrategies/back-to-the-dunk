import React, { useEffect, useMemo, useState } from 'react';
import { beep, vibrate } from './model';
import { Confetti } from './ui';
import { EXERCISES, liftXP, liftStreak, strengthScore, DUNK_STAGES, dunkLevel, bests, topSetSeries, weeklyVolume, personalRecords, unitOf } from './lifting';

/* Gamification UI for the lifting plan: level + XP bar, PR celebration,
   strength charts, and the road-to-the-dunk milestones. Just you — no social. */

export function LevelCard({ history, streakOptions, compact = false, onOpen }) {
  const xp = useMemo(() => liftXP(history), [history]);
  const streak = useMemo(() => liftStreak(history, streakOptions), [history, streakOptions]);
  return <section className="engine-card lvl-card" aria-label="Strength level">
    <div className="engine-row">
      <span className="engine-label">Strength level</span>
      {onOpen && <button className="engine-link" onClick={onOpen}>Trophies</button>}
    </div>
    <div className="lvl-row">
      <div className="lvl-badge" aria-hidden="true"><span>{xp.level}</span></div>
      <div className="lvl-main">
        <strong>Level {xp.level}</strong>
        <div className="lvl-bar" role="progressbar" aria-label="XP to next level" aria-valuemin={0} aria-valuemax={xp.needed} aria-valuenow={xp.into}><div style={{ width: `${Math.round(xp.progress * 100)}%` }}/></div>
        <span className="engine-muted">{xp.into} / {xp.needed} XP to level {xp.level + 1} · {xp.xp} total</span>
      </div>
    </div>
    {!compact && <p className="engine-muted">+10 XP per set · +5 when you hit the top of the range · +50 for a PR · +20 for finishing a workout.</p>}
    <div className="lvl-streak"><span aria-hidden="true">📅</span> <strong>{streak.activeWeeks} active {streak.activeWeeks === 1 ? 'week' : 'weeks'}</strong> <span className="engine-muted">· {streak.thisWeek} {streak.thisWeek === 1 ? 'session' : 'sessions'} this week · weeks with 2+ sessions add up and never reset</span></div>
  </section>;
}

export function PRCelebration({ prs = [], xp, level, motion = true, onClose }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    beep(784, 0.1, 0.25); setTimeout(() => beep(1047, 0.16, 0.25), 140);
    vibrate([40, 50, 80]);
  }, [i]);
  const items = [...prs.map(p => ({ kind: 'pr', ...p })), ...(level ? [{ kind: 'level', level }] : [])];
  const item = items[i];
  if (!item) return null;
  const next = () => (i + 1 < items.length ? setI(i + 1) : onClose());
  return <div className="backdrop pr-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={item.kind === 'pr' ? 'New personal record' : 'Level up'}>
    <Confetti show={motion} onDone={() => {}}/>
    <div className="pr-card" onClick={e => e.stopPropagation()}>
      <div className="pr-kicker">{item.kind === 'pr' ? 'New PR' : 'Level up'}</div>
      <div className="pr-medal" aria-hidden="true">{item.kind === 'pr' ? '🏆' : '⬆️'}</div>
      {item.kind === 'pr' ? <>
        <h2>{item.exercise}</h2>
        <div className="pr-value">{item.value} lb{item.type === 'e1rm' ? <small> est. 1-rep max</small> : null}</div>
        <p className="pr-prev">Previous best: {item.previous} lb · +{Math.round(item.value - item.previous)} lb</p>
      </> : <>
        <h2>Level {item.level}</h2>
        <p className="pr-prev">Strength level up. Keep stacking sessions.</p>
      </>}
      {xp ? <p className="pr-xp">+{xp} XP this workout</p> : null}
      <button className="engine-button primary pr-next" onClick={next}>{i + 1 < items.length ? 'Next' : "Let's go"}</button>
      <button className="engine-link" onClick={onClose}>Skip</button>
    </div>
  </div>;
}

function LineChart({ points, unit = 'lb', label }) {
  const [sel, setSel] = useState(null);
  if (points.length < 2) return <p className="engine-muted">{points.length ? `One session so far: ${points[0].weight} ${unit}. The line starts with your next one.` : 'No sessions yet.'}</p>;
  const W = 340, H = 170, L = 36, R = 10, T = 12, B = 26;
  const ys = points.map(p => p.weight), lo = Math.floor((Math.min(...ys) - 5) / 5) * 5, hi = Math.ceil((Math.max(...ys) + 5) / 5) * 5;
  const x = i => L + (i / (points.length - 1)) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.weight)}`).join(' ');
  const pick = sel != null ? points[sel] : points[points.length - 1];
  return <>
    <svg className="sc-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: top-set weight over ${points.length} sessions, ${points[0].weight} to ${points[points.length - 1].weight} ${unit}`}>
      {[hi, (hi + lo) / 2, lo].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="sc-grid"/><text x={L - 6} y={y(v) + 4} textAnchor="end" className="sc-tick">{Math.round(v)}</text></g>)}
      <path d={path} className="sc-path"/>
      {points.map((p, i) => <g key={i} onClick={() => setSel(i)} className="sc-dot-hit"><circle cx={x(i)} cy={y(p.weight)} r="14" fill="transparent"/><circle cx={x(i)} cy={y(p.weight)} r={sel === i ? 6 : 4.5} className="sc-dot"/><title>{`${p.date.toLocaleDateString()} · ${p.weight} ${unit}`}</title></g>)}
      <text x={L} y={H - 6} className="sc-tick">{points[0].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>
      <text x={W - R} y={H - 6} textAnchor="end" className="sc-tick">{points[points.length - 1].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>
    </svg>
    <p className="engine-muted" role="status">{pick.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · top set <strong>{pick.weight} {unit}</strong> · est. 1RM {pick.e1rm} lb</p>
  </>;
}

function VolumeBars({ weeks }) {
  const max = Math.max(1, ...weeks.map(w => w.volume));
  return <div className="sc-vol" role="img" aria-label={`Weekly lifting volume, last ${weeks.length} weeks: ${weeks.map(w => Math.round(w.volume)).join(', ')} lb`}>
    {weeks.map(w => <div className="sc-vol-col" key={w.key} title={`${w.week.toLocaleDateString()} · ${Math.round(w.volume).toLocaleString()} lb`}>
      <div className="sc-vol-track"><div style={{ height: `${w.volume / max * 100}%` }}/></div>
      <span>{w.week.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</span>
    </div>)}
  </div>;
}

export function StrengthProgress({ history }) {
  // Chart the exercises you've actually logged (most sessions first), else the plan's defaults.
  const charted = useMemo(() => {
    const logged = Object.values(EXERCISES).map(d => ({ id: d.id, n: topSetSeries(history, d).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).map(x => x.id).slice(0, 8);
    return logged.length ? logged : ['hack', 'bench', 'row', 'rdl'];
  }, [history]);
  const [picked, setEx] = useState(null);
  const ex = picked && charted.includes(picked) ? picked : charted[0];
  const def = EXERCISES[ex];
  const series = useMemo(() => topSetSeries(history, def), [history, def]);
  const weeks = useMemo(() => weeklyVolume(history, 8), [history]);
  const score = useMemo(() => strengthScore(history), [history]);
  const prs = useMemo(() => personalRecords(history), [history]);
  const best = useMemo(() => bests(history), [history]);
  return <>
    <section className="engine-card" aria-label="Strength score">
      <span className="engine-label">Strength score</span>
      <div className="engine-row"><div className="engine-number">{score.score}</div><span className="engine-muted" style={{ textAlign: 'right' }}>{prs.length} PR{prs.length === 1 ? '' : 's'} so far</span></div>
      <p className="engine-muted">Your best estimated one-rep maxes added up: {score.parts.map(p => `${p.name} ${p.e1rm || '—'}`).join(' + ')} (squat = barbell, safety-bar, hack or Smith; press = barbell bench or floor press; hinge = Romanian or trap-bar deadlift). It rises every time one of them does.</p>
    </section>
    <section className="engine-card" aria-label="Lift progress">
      <span className="engine-label">Top set over time</span>
      <div className="engine-chips" role="group" aria-label="Exercise">{charted.map(id => <button key={id} className="engine-chip" aria-pressed={ex === id} onClick={() => setEx(id)}>{EXERCISES[id].name}</button>)}</div>
      <h3 style={{ margin: '6px 0 0' }}>{def.name}{best[ex] ? <span className="engine-muted"> · best {best[ex].weight} {unitOf(def)}</span> : null}</h3>
      <LineChart points={series} unit={unitOf(def)} label={def.name}/>
    </section>
    <section className="engine-card" aria-label="Weekly volume">
      <span className="engine-label">Total volume per week</span>
      <h2>{Math.round(weeks[weeks.length - 1].volume).toLocaleString()} <span className="engine-muted aero-of">lb this week</span></h2>
      <VolumeBars weeks={weeks}/>
      <p className="engine-muted">Weight × reps for every set (dumbbells count both hands).</p>
    </section>
  </>;
}

export function DunkMeter({ stages, onStage }) {
  const level = dunkLevel(stages), top = DUNK_STAGES.length - 1, pct = Math.round(level / top * 100);
  const next = DUNK_STAGES[level + 1];
  return <section className="engine-card" aria-label="Road to the dunk">
    <span className="engine-label">Back to the dunk</span>
    <h2>{next ? `Next: ${next.name.toLowerCase()}` : 'You’re back. You can dunk! 🏆'}</h2>
    <div className="dunk-track" role="meter" aria-label="Road to the dunk" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={DUNK_STAGES[level].name}>
      <div className="dunk-fill" style={{ width: `${pct}%` }}/>
      <span className="dunk-ball" style={{ left: `${Math.min(97, Math.max(3, pct))}%` }} aria-hidden="true">🏀</span>
    </div>
    <ul className="done-list" aria-label="Milestones">{DUNK_STAGES.map((s, i) => { const done = i <= level, day = typeof (stages && stages[s.id]) === 'string' ? stages[s.id] : null;
      return <li key={s.id} data-done={done || undefined}><span className="done-mark" aria-hidden="true">{done ? '✓' : ''}</span>
        <span><strong>{s.name}</strong>{done && day && <span className="engine-muted">{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}</span>
        {onStage && !done && <button className="engine-link" aria-label={`I did it: ${s.name}`} onClick={() => onStage(s.id, true)}>I did it</button>}
        {onStage && i === level && day && <button className="engine-link" aria-label={`Undo: ${s.name}`} onClick={() => onStage(s.id, false)}>Undo</button>}</li>; })}</ul>
  </section>;
}
