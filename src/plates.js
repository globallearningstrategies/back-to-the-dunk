import React, { useEffect, useId, useRef, useState } from 'react';
import './plates.css';

// Standard pound plates, heaviest first, and the standard Olympic bar.
export const PLATES = [45, 35, 25, 10, 5, 2.5];
export const BAR_WEIGHT = 45;

// Colours and relative sizes, shared by every weight graphic in the app.
const PLATE_STYLE = {
  45: { fill: '#d64545', ink: '#ffffff', h: 112, w: 18 },
  35: { fill: '#e3b23c', ink: '#16151a', h: 98, w: 16 },
  25: { fill: '#2f9e6f', ink: '#16151a', h: 82, w: 14 },
  10: { fill: '#3a6fd8', ink: '#ffffff', h: 62, w: 11 },
  5: { fill: '#e9e6df', ink: '#16151a', h: 48, w: 9 },
  2.5: { fill: '#8a8f98', ink: '#16151a', h: 38, w: 8 },
};

const round2 = n => Math.round(n * 100) / 100;
const fmt = n => String(round2(n));
const num = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback);

/**
 * Greedy plate math for a barbell.
 * Returns { perSide, loaded, remainder, belowBar }:
 * - perSide: plates for ONE side, heaviest first (put the first one on against the collar)
 * - loaded: total weight actually on the bar with those plates
 * - remainder: lb asked for that standard plates can't make (e.g. 47 -> 2)
 * - belowBar: true when the total is lighter than the empty bar
 */
export function platesPerSide(total, bar = BAR_WEIGHT) {
  const barWeight = num(bar, BAR_WEIGHT);
  const target = num(total, barWeight);
  if (target <= barWeight) {
    return { perSide: [], loaded: barWeight, remainder: 0, belowBar: target < barWeight };
  }
  let side = round2((target - barWeight) / 2);
  const perSide = [];
  for (const plate of PLATES) {
    while (side + 1e-9 >= plate) {
      perSide.push(plate);
      side = round2(side - plate);
    }
  }
  const loaded = round2(barWeight + 2 * perSide.reduce((sum, p) => sum + p, 0));
  return { perSide, loaded, remainder: round2(target - loaded), belowBar: false };
}

/** One line of loading instructions, e.g. "Each side: 25 + 5". */
export function eachSideText(total, bar = BAR_WEIGHT) {
  const barWeight = num(bar, BAR_WEIGHT);
  const { perSide, loaded, remainder, belowBar } = platesPerSide(total, barWeight);
  if (belowBar) return `Lighter than the ${fmt(barWeight)} lb bar — use dumbbells or a lighter bar`;
  const base = perSide.length ? `Each side: ${perSide.map(fmt).join(' + ')}` : 'Empty bar — no plates';
  return remainder > 0 ? `${base} (${fmt(remainder)} lb can't be loaded — use ${fmt(loaded)})` : base;
}

function listWords(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// Is motion turned off for this element (OS setting or the app's own switch)?
function motionOff(node) {
  if (node && node.closest && node.closest('.engine-app[data-motion="off"]')) return true;
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
}

function svgId(raw, name) {
  return `plate-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}-${name}`;
}

// ---------------------------------------------------------------- Barbell

const VB_W = 360;
const VB_H = 124;
const MID_Y = 60;
const END_X = 4; // outer end of the left sleeve
const COLLAR_W = 8;
const SLEEVE_LEN = 110;
const L_COLLAR = END_X + SLEEVE_LEN; // where the left sleeve meets its collar
const R_COLLAR = VB_W - END_X - SLEEVE_LEN; // where the right sleeve meets its collar
const PLATE_GAP = 1.5;

function layoutPlates(perSide) {
  const natural = perSide.reduce((sum, p) => sum + PLATE_STYLE[p].w + PLATE_GAP, 0);
  const room = SLEEVE_LEN - 6;
  const scale = natural > room ? room / natural : 1;
  const out = [];
  let offset = PLATE_GAP;
  perSide.forEach((weight, index) => {
    const style = PLATE_STYLE[weight];
    const w = round2(style.w * scale);
    // Left: grows outward (leftwards) from the left collar. Right: mirror image.
    out.push({ key: `L${index}-${weight}`, side: 'left', index, weight, w, h: style.h, x: round2(L_COLLAR - offset - w) });
    out.push({ key: `R${index}-${weight}`, side: 'right', index, weight, w, h: style.h, x: round2(R_COLLAR + offset) });
    offset += w + PLATE_GAP * scale;
  });
  return out;
}

function Plate({ plate, phase }) {
  const style = PLATE_STYLE[plate.weight];
  const y = MID_Y - plate.h / 2;
  const cx = plate.x + plate.w / 2;
  const fontSize = plate.w >= 11 ? 9 : 7.5;
  const className = ['plate-plate', `plate-${plate.side}`, phase ? `plate-${phase}-${plate.side}` : ''].filter(Boolean).join(' ');
  return (
    <g className={className} data-weight={plate.weight} data-side={plate.side} data-index={plate.index}
      style={phase === 'in' ? { animationDelay: `${plate.index * 45}ms` } : undefined}>
      <rect className="plate-disc" x={plate.x} y={y} width={plate.w} height={plate.h} rx={Math.min(3, plate.w / 3)}
        fill={style.fill} />
      <rect x={plate.x + plate.w * 0.18} y={y + 3} width={Math.max(1, plate.w * 0.16)} height={plate.h - 6} rx="1"
        fill="#ffffff" opacity="0.18" />
      <text className="plate-weight-label" x={cx} y={MID_Y} fill={style.ink} fontSize={fontSize}
        transform={`rotate(-90 ${cx} ${MID_Y})`} textAnchor="middle" dominantBaseline="central">
        {fmt(plate.weight)}
      </text>
    </g>
  );
}

/**
 * <BarbellPlates total={105} /> — SVG barbell with colour-coded plates mirrored on both sides,
 * heaviest against the collar. New plates slide on from the sleeve ends when `total` changes.
 */
export function BarbellPlates({ total, bar = BAR_WEIGHT, label }) {
  const barWeight = num(bar, BAR_WEIGHT);
  const target = num(total, barWeight);
  const { perSide, loaded } = platesPerSide(target, barWeight);
  const plates = layoutPlates(perSide);
  const plateKey = plates.map(p => p.key).join('|');
  const rootRef = useRef(null);
  const [view, setView] = useState({ plateKey, plates, entering: [], leaving: [] });

  if (view.plateKey !== plateKey) {
    const animate = !motionOff(rootRef.current);
    const before = new Set(view.plates.map(p => p.key));
    const after = new Set(plates.map(p => p.key));
    setView({
      plateKey,
      plates,
      entering: animate ? plates.filter(p => !before.has(p.key)).map(p => p.key) : [],
      leaving: animate ? view.plates.filter(p => !after.has(p.key)) : [],
    });
  }

  useEffect(() => {
    if (!view.leaving.length) return undefined;
    const timer = setTimeout(() => setView(current => (current.leaving.length ? { ...current, leaving: [] } : current)), 220);
    return () => clearTimeout(timer);
  }, [view.leaving]);

  const rawId = useId();
  const metalId = svgId(rawId, 'metal');
  const entering = new Set(view.entering);
  const described = perSide.length ? `each side ${listWords(perSide.map(fmt))}` : 'empty bar, no plates';
  const ariaLabel = `Barbell loaded to ${fmt(loaded)} lb: ${described}`;
  const sleeveY = MID_Y - 7;

  return (
    <figure className="plate-visual plate-barbell" ref={rootRef}>
      {label ? <figcaption className="plate-title">{label}</figcaption> : null}
      <svg className="plate-svg plate-barbell-svg" viewBox={`0 0 ${VB_W} ${VB_H}`} role="img" aria-label={ariaLabel}
        preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id={metalId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d9dce1" />
            <stop offset="0.45" stopColor="#a5abb3" />
            <stop offset="1" stopColor="#6f757e" />
          </linearGradient>
        </defs>
        {/* shaft */}
        <rect className="plate-metal" x={L_COLLAR} y={MID_Y - 4} width={R_COLLAR - L_COLLAR} height="8" rx="2" fill={`url(#${metalId})`} />
        {/* sleeves */}
        <rect className="plate-metal" x={END_X} y={sleeveY} width={SLEEVE_LEN} height="14" rx="3" fill={`url(#${metalId})`} />
        <rect className="plate-metal" x={R_COLLAR} y={sleeveY} width={SLEEVE_LEN} height="14" rx="3" fill={`url(#${metalId})`} />
        {/* collars */}
        <rect className="plate-metal plate-collar" x={L_COLLAR} y={MID_Y - 13} width={COLLAR_W} height="26" rx="2" fill={`url(#${metalId})`} />
        <rect className="plate-metal plate-collar" x={R_COLLAR - COLLAR_W} y={MID_Y - 13} width={COLLAR_W} height="26" rx="2" fill={`url(#${metalId})`} />
        <g className="plate-leaving" aria-hidden="true">
          {view.leaving.map(p => <Plate key={`${p.key}-out`} plate={p} phase="out" />)}
        </g>
        <g className="plate-loaded">
          {plates.map(p => <Plate key={p.key} plate={p} phase={entering.has(p.key) ? 'in' : null} />)}
        </g>
      </svg>
      <div className="plate-caption">
        <span className="plate-total">{fmt(target)} lb</span>
        <span className="plate-each-side">{eachSideText(target, barWeight)}</span>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- Dumbbells

// Re-render a "pop" each time `value` changes (never on first mount).
function usePop(value, ref) {
  const [state, setState] = useState({ value, count: 0 });
  if (state.value !== value) {
    setState({ value, count: motionOff(ref.current) ? state.count : state.count + 1 });
  }
  return state.count;
}

function Dumbbell({ perHand, gradientId }) {
  // Heads grow gently with weight so 10 lb and 80 lb look different.
  const t = Math.max(0, Math.min(1, (perHand - 5) / 95));
  const headH = 30 + t * 22;
  const headW = 14 + t * 8;
  const y = 36 - headH / 2;
  return (
    <g>
      <rect x="30" y="32" width="60" height="8" rx="3" fill={`url(#${gradientId})`} />
      <rect x={30 - headW} y={y} width={headW} height={headH} rx="4" className="plate-db-head" />
      <rect x="90" y={y} width={headW} height={headH} rx="4" className="plate-db-head" />
      <rect x={30 - headW + 3} y={y + 4} width="3" height={headH - 8} rx="1.5" fill="#ffffff" opacity="0.15" />
      <rect x="93" y={y + 4} width="3" height={headH - 8} rx="1.5" fill="#ffffff" opacity="0.15" />
    </g>
  );
}

/** <DumbbellPair perHand={25} /> — two dumbbells labelled with the per-hand weight. */
export function DumbbellPair({ perHand, label }) {
  const weight = num(perHand, 0);
  const rootRef = useRef(null);
  const pop = usePop(weight, rootRef);
  const rawId = useId();
  const metalId = svgId(rawId, 'db-metal');
  const text = `${fmt(weight)} lb`;
  return (
    <figure className="plate-visual plate-dumbbells" ref={rootRef}>
      {label ? <figcaption className="plate-title">{label}</figcaption> : null}
      <div className="plate-db-row" role="img" aria-label={`Two ${text} dumbbells, one in each hand`}>
        {[0, 1].map(i => (
          <div className="plate-db" key={i}>
            <svg className="plate-svg plate-db-svg" viewBox="0 0 120 72" aria-hidden="true">
              <defs>
                <linearGradient id={`${metalId}-${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#d9dce1" />
                  <stop offset="1" stopColor="#7c828b" />
                </linearGradient>
              </defs>
              <g key={pop} className={pop ? 'plate-pop' : undefined}>
                <Dumbbell perHand={weight} gradientId={`${metalId}-${i}`} />
              </g>
            </svg>
            <span key={pop} className={`plate-db-label${pop ? ' plate-pop' : ''}`}>{text}</span>
          </div>
        ))}
      </div>
      <div className="plate-caption">
        <span className="plate-each-side">{text} each hand</span>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- Weight stack

const STACK_ROWS = 10;
const ROW_H = 18;
const ROW_GAP = 3;
const STACK_TOP = 14;

/**
 * <WeightStack weight={120} step={5} max={300} /> — cable-machine stack with the pin at today's weight.
 * Shows ten plates around the pin (or `rows` plates centred on it); plates lifted by the pin are highlighted.
 */
export function WeightStack({ weight, step = 5, max = 300, label, rows: count = STACK_ROWS }) {
  const stepLb = num(step, 5) > 0 ? num(step, 5) : 5;
  const maxIdx = Math.max(1, Math.floor(num(max, 300) / stepLb));
  const asked = num(weight, stepLb);
  const pinIdx = Math.max(1, Math.min(maxIdx, Math.round(asked / stepLb)));
  const pinLb = round2(pinIdx * stepLb);
  const rows = Math.min(count, maxIdx);
  // Window moves in jumps of five plates so small changes visibly move the pin.
  let start = count < STACK_ROWS ? pinIdx - Math.floor(count / 2) : Math.floor((pinIdx - 3) / 5) * 5 + 1;
  start = Math.max(1, Math.min(start, maxIdx - rows + 1));
  const values = Array.from({ length: rows }, (_, i) => start + i);
  const pinRow = pinIdx - start;
  const pinY = STACK_TOP + pinRow * (ROW_H + ROW_GAP) + ROW_H / 2;
  const height = STACK_TOP + rows * (ROW_H + ROW_GAP) + 8;
  const off = round2(asked - pinLb);
  return (
    <figure className="plate-visual plate-stack">
      {label ? <figcaption className="plate-title">{label}</figcaption> : null}
      <svg className="plate-svg plate-stack-svg" viewBox={`0 0 220 ${height}`} role="img"
        aria-label={`Weight stack with the pin at ${fmt(pinLb)} lb`}>
        <rect x="108" y="0" width="4" height={height - 4} rx="2" className="plate-stack-rod" />
        {values.map((idx, row) => {
          const y = STACK_TOP + row * (ROW_H + ROW_GAP);
          const lifted = idx <= pinIdx;
          return (
            <g key={idx} className={`plate-stack-row${lifted ? ' plate-stack-lifted' : ''}`} data-weight={round2(idx * stepLb)}>
              <rect x="50" y={y} width="120" height={ROW_H} rx="3" className="plate-stack-plate" />
              <text x="180" y={y + ROW_H / 2} dominantBaseline="central" className="plate-stack-label">{fmt(idx * stepLb)}</text>
            </g>
          );
        })}
        <g className="plate-pin" data-row={pinRow} style={{ transform: `translateY(${pinY}px)` }}>
          <rect x="20" y="-3" width="96" height="6" rx="3" className="plate-pin-rod" />
          <circle cx="20" cy="0" r="8" className="plate-pin-knob" />
        </g>
      </svg>
      <div className="plate-caption">
        <span className="plate-total">Pin at {fmt(pinLb)} lb</span>
        {off !== 0 ? <span className="plate-each-side">Closest plate to {fmt(asked)} lb</span> : null}
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- Switch

/** <WeightVisual kind="barbell" weight={135} /> — picks the right graphic for the equipment. */
export function WeightVisual({ kind, weight, bar = BAR_WEIGHT, label, step, max, rows }) {
  if (kind === 'barbell') return <BarbellPlates total={weight} bar={bar} label={label} />;
  if (kind === 'dumbbell') return <DumbbellPair perHand={weight} label={label} />;
  if (kind === 'stack') return <WeightStack weight={weight} step={step} max={max} label={label} rows={rows} />;
  if (kind === 'bodyweight') return <p className="plate-bodyweight">Bodyweight</p>;
  return null;
}
