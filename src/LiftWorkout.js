import React, { useEffect, useMemo, useState, useRef } from 'react';
import { beep, vibrate, speak } from './model';
import { WeightVisual, eachSideText } from './plates';
import { ExerciseArt, DRAWINGS } from './exerciseArt';
import { GUIDE } from './coachGuide';
import { isIosHomeApp, phoneTimerReady, phoneTimerUrl } from './PhoneTimer';
import { floatSupported, prepareFloat, openFloat, closeFloat, isFloating, onFloatChange, restOver } from './floatTimer';
import { EXERCISES, SESSIONS, MAX_FINISHERS, XP, exerciseHistory, prescribe, progressionLine, ruleText, workoutPayload,
  sessionExercises, slotDef, wipedLoad, deloadLoad, deloadSets, rampSets, unitOf, loadText, schemeText, stepOf } from './lifting';

/* A plan session in the gym: one exercise per screen, the prescription at the
   top ("Last time → Today"), today's weight with ± and a plate drawing, big
   one-tap Done per set, and that exercise's own rest timer after each set.
   Swaps stay inside the slot (same movement pattern). Progress lives in the
   persisted workout draft (draft.flow), so a refresh or losing signal never
   loses sets; saving goes through the offline outbox. */

const MIN_WEIGHT = { barbell: 45, dumbbell: 5, stack: 5, machine: 0, weighted: 0, bodyweight: 0 };
const READINESS = [['fresh', 'Fresh'], ['normal', 'Normal'], ['wiped', 'Wiped']];
const visualKind = def => def.kind === 'machine' ? 'barbell' : def.kind === 'weighted' ? 'bodyweight' : def.kind;

export function exercisesFor(flow, history = []) {
  return sessionExercises(flow.session, { choice: flow.choice || {}, finishers: ['wiped', 'deload'].includes(flow.readiness) ? [] : (flow.finishers || []), history });
}

export function todaysLoad(def, history, { readiness = 'normal', micro = false } = {}) {
  const p = prescribe(def, exerciseHistory(history, def), { micro });
  if (readiness === 'deload') return { p: { ...p, sets: deloadSets(p.sets || def.sets), reps: def.min }, weight: deloadLoad(def, p) };
  const weight = readiness === 'wiped' ? wipedLoad(def, p.weight, micro) : p.weight;
  return { p, weight };
}

function freshEntry(def, history, flow) {
  const { p, weight } = todaysLoad(def, history, flow);
  return { weight, firstTime: !!p.firstTime, target: { weight, reps: p.reps }, sets: Array.from({ length: p.sets || def.sets }, () => ({ reps: p.reps || def.min, done: false })) };
}

export function startFlow(sessionId, history, options = {}) {
  const flow = { active: true, mode: 'plan', session: sessionId, workout: sessionId, index: 0, choice: options.choice || {}, finishers: options.finishers || [],
    readiness: options.readiness || 'normal', micro: !!options.micro, entries: {}, startedAt: Date.now() };
  // Lock in today's choices so a later history change can't reshuffle the session.
  for (const x of exercisesFor(flow, history)) { flow.choice[x.slot] = x.def.id; flow.entries[x.def.id] = freshEntry(x.def, history, flow); }
  return flow;
}

export function Stepper({ label, value, onChange, step = 1, min = 0, max = 100, unit }) {
  return <div className="lift-stepper" role="group" aria-label={label}>
    <button type="button" className="lift-step" aria-label={`${label} down`} onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min}>−</button>
    <span className="lift-step-value"><strong>{value}</strong>{unit && <small>{unit}</small>}</span>
    <button type="button" className="lift-step" aria-label={`${label} up`} onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max}>+</button>
  </div>;
}

const fmtRest = s => s >= 120 ? `${s / 60} min` : `${s} s`;

// Exactly what to put on the bar / machine, in words.
export function loadHint(def, w) {
  if (def.kind === 'bodyweight') return 'No weight — just your body.';
  if (def.kind === 'weighted') return w ? `Hang ${w} lb from a dip belt, or hold a dumbbell between your feet.` : 'Just your bodyweight.';
  if (def.oneEnd) return `Put ${w} lb of plates on the free end of the bar.`;
  if (def.kind === 'dumbbell') return def.perSide && /One-Arm/.test(def.name) ? `Grab one ${w} lb dumbbell.` : `Grab two ${w} lb dumbbells.`;
  if (def.kind === 'stack') return `Set the pin at ${w} lb.`;
  if (def.kind === 'machine') return w ? `${eachSideText(w, 0).replace('Each side', def.arms ? 'Plates on each arm' : 'Plates on each side')}.` : 'No plates — just the machine.';
  return `${eachSideText(w)}.`;
}

// Machines whose empty arms weigh something: shown for information only —
// logs, progression and PRs stay on the plates added.
export const machineTotal = (def, w) => def.armWeight ? `${w || 0} lb plates + ${def.armWeight * 2} lb machine = ${(w || 0) + def.armWeight * 2} lb total` : null;

/* The coach's one instruction right now. */
export function coachStep({ def, entry, ramp, weight, isLast, nextDef, needsRating, deload }) {
  const warm = entry.warm || [];
  const r = ramp.findIndex((_, i) => !warm[i]);
  if (r >= 0 && !entry.sets.some(x => x.done)) return { key: `w${r}`, title: `Warm-up ${r + 1} of ${ramp.length}: ${ramp[r].reps} easy reps at ${loadText(def, ramp[r].weight)}`,
    detail: `${loadHint(def, ramp[r].weight)} Easy — this just gets you ready. Not counted.`, say: `Warm-up set ${r + 1}. ${ramp[r].reps} easy reps.` };
  const k = entry.sets.findIndex(x => !x.done);
  const n = entry.sets.length;
  const side = def.perSide ? ' on each side' : '';
  if (k === 0) return { key: 's0', title: `Set 1 of ${n}: ${entry.sets[0].reps} reps${side} at ${loadText(def, weight)}`,
    detail: `${loadHint(def, weight)} ${deload ? 'It should feel easy. That’s the point this week.' : 'Stop when you have 1–2 good reps left.'} Then tap Done.`, say: `${def.name}. Set 1 of ${n}. ${entry.sets[0].reps} reps${side}.` };
  if (k > 0) return { key: `s${k}`, title: `Set ${k + 1} of ${n}: ${entry.sets[k].reps} reps${side}`,
    detail: `Rest ${fmtRest(def.rest)} first — the timer is at the bottom. Same weight. Then go.`, say: `Nice. Rest, then set ${k + 1}. ${entry.sets[k].reps} reps.` };
  if (needsRating) return { key: 'rate', title: 'All sets done! How did that feel?', detail: 'Tap Easy, Right or Too hard below. The app picks your next weight from it.', say: 'All sets done. How did that feel?' };
  if (isLast) return { key: 'end', title: 'Last exercise done! 🎉', detail: 'Tap Finish to see your session and save it.', say: 'Last exercise done. Tap finish to save.' };
  return { key: 'next', title: `Done! Next up: ${nextDef.name}`, detail: DRAWINGS[nextDef.id] ? `Look for: ${DRAWINGS[nextDef.id].find}` : '', say: `Done. Next up, ${nextDef.name}.`, next: nextDef };
}

function CoachCard({ step, onRepeat }) {
  return <div className="coach" role="status" aria-label="Coach says">
    <div className="coach-head"><span className="coach-badge" aria-hidden="true">🗣️</span><span className="engine-label">Coach says</span>
      <button className="coach-say" aria-label="Say it again" onClick={onRepeat}>🔊</button></div>
    <p className="coach-title">{step.title}</p>
    {step.detail && <p className="coach-detail">{step.detail}</p>}
    {step.next && <div className="coach-next"><ExerciseArt id={step.next.id} size="thumb" animate={false} label={`${step.next.name} drawing`}/><span className="engine-muted">Head to this while you rest.</span></div>}
  </div>;
}

function HowTo({ id, open }) {
  const g = GUIDE[id];
  if (!g) return null;
  return <details className="engine-details coach-how" open={open}>
    <summary>How to do it</summary>
    <ol className="coach-steps">{g.setup.map(t => <li key={t}>{t}</li>)}</ol>
    <p className="engine-label">Each rep</p>
    <ul className="coach-cues">{g.cues.map(t => <li key={t}>{t}</li>)}</ul>
    <p><strong>You should feel it in:</strong> {g.feel}</p>
    <p><strong>Watch out:</strong> {g.avoid}</p>
  </details>;
}

export function LiftWorkout({ draft, history, onSave, onRest, onExit, busy }) {
  const { flow, setFlow } = draft;
  const session = SESSIONS[flow.session];
  const list = exercisesFor(flow, history);
  const index = Math.min(flow.index || 0, list.length);
  const reviewing = index >= list.length;
  const item = list[Math.min(index, list.length - 1)];
  const def = item.def;
  const entry = flow.entries[def.id] || freshEntry(def, history, flow);
  const sessions = useMemo(() => exerciseHistory(history, def), [history, def]);
  const p = useMemo(() => prescribe(def, sessions, { micro: flow.micro }), [def, sessions, flow.micro]);
  const deload = flow.readiness === 'deload';
  const line = progressionLine(def, p);
  const [xpFlash, setXpFlash] = useState(null);
  const [error, setError] = useState('');
  const [when, setWhen] = useState(null);

  const setEntry = next => setFlow({ ...flow, entries: { ...flow.entries, [def.id]: next } });
  const go = i => { setFlow({ ...flow, index: i }); window.scrollTo({ top: 0, behavior: 'auto' }); };
  const weight = entry.weight;
  const loadStep = Math.min(5, stepOf(def, flow.micro) || 5); // − / + move by 5 even where the weekly jump is 10
  const setWeight = w => setEntry({ ...entry, weight: Math.max(MIN_WEIGHT[def.kind] ?? 0, w) });
  const swapTo = id => {
    const nextDef = slotDef(session.slots.find(s => s.id === item.slot), id);
    setFlow({ ...flow, choice: { ...(flow.choice || {}), [item.slot]: id }, entries: { ...flow.entries, [id]: flow.entries[id] || freshEntry(nextDef, history, flow) } });
  };
  const toggleSet = i => {
    const sets = entry.sets.map((s, j) => j === i ? { ...s, done: !s.done, weight: weight || 0 } : s);
    setEntry({ ...entry, sets });
    if (!entry.sets[i].done) {
      beep(880, 0.04, 0.12); vibrate(12);
      const gained = XP.set + (sets[i].reps >= def.max && def.kind !== 'bodyweight' ? XP.top : 0);
      setXpFlash({ i, xp: gained, top: gained > XP.set, at: Date.now() });
      const lastSetOfWorkout = index === list.length - 1 && sets.every(s => s.done);
      if (onRest && !lastSetOfWorkout) onRest(def.rest);
    }
  };
  const setReps = (i, reps) => setEntry({ ...entry, sets: entry.sets.map((s, j) => j === i ? { ...s, reps } : s) });
  const addSet = () => setEntry({ ...entry, sets: [...entry.sets, { reps: entry.sets[entry.sets.length - 1]?.reps || def.min, done: false }] });
  useEffect(() => { if (!xpFlash) return; const t = setTimeout(() => setXpFlash(null), 1400); return () => clearTimeout(t); }, [xpFlash]);

  const entries = list.map(x => { const e = flow.entries[x.def.id] || {}; return { def: x.def, slot: x.slot.startsWith('fin:') ? 'finisher' : x.slot, target: e.target, rating: e.rating, sets: (e.sets || []).map(s => ({ ...s, weight: s.weight ?? e.weight })) }; });
  const doneSets = entries.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
  const allDone = entry.sets.length > 0 && entry.sets.every(s => s.done);
  const ramp = index === 0 && !item.finisher ? rampSets(def, weight) : [];
  const nextItem = list[index + 1];
  const step = reviewing ? null : coachStep({ def, entry, ramp, weight, isLast: index === list.length - 1, nextDef: nextItem && nextItem.def,
    deload, needsRating: !deload && entry.firstTime && def.kind !== 'bodyweight' && !entry.rating });
  const sayKey = step ? `${def.id}:${step.key}` : null;
  useEffect(() => { if (step && sayKey) speak(step.say); }, [sayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleWarm = i => { const warm = [...(entry.warm || [])]; warm[i] = !warm[i]; setEntry({ ...entry, warm }); if (warm[i]) { beep(660, 0.04, 0.1); vibrate(10); } };
  const save = async () => {
    const date = when ? new Date(when) : new Date();
    if (!Number.isFinite(date.getTime()) || date > new Date()) { setError('Choose a date and time that has already happened.'); return; }
    const payload = workoutPayload(flow.session, entries, date, { deload });
    if (!payload.exercises.length) { setError('Finish at least one set to save this session.'); return; }
    setError('');
    await onSave(payload);
  };

  return <section className="lift" aria-label={`${session.name} in progress`}>
    <div className="lift-top">
      <button className="engine-link" onClick={onExit}>Pause</button>
      <span className="engine-label">{session.name}{flow.readiness === 'wiped' ? ' · wiped −10%' : deload ? ' · deload' : ''}</span>
      <span className="engine-muted">{reviewing ? 'Review' : `${index + 1} / ${list.length}`}</span>
    </div>
    <div className="lift-dots" aria-hidden="true">{list.map((x, i) => {
      const e = flow.entries[x.def.id] || {};
      const all = (e.sets || []).length && e.sets.every(s => s.done);
      return <span key={x.slot} data-state={all ? 'done' : i === index ? 'now' : ''}/>;
    })}</div>

    {reviewing ? <div className="engine-card">
      <h2>Nice work.</h2>
      <p className="engine-muted">{doneSets} {doneSets === 1 ? 'set' : 'sets'} done. Only finished sets are saved.</p>
      {entries.map(e => { const d = e.sets.filter(s => s.done); return <div className="engine-row lift-review" key={e.def.id}><strong>{e.def.name}</strong><span className="engine-muted">{d.length ? `${d.length} × ${d.map(s => s.reps).join(', ')}${e.def.kind === 'bodyweight' ? '' : ` @ ${loadText(e.def, Math.max(...d.map(s => s.weight || 0)))}`}` : 'skipped'}</span></div>; })}
      <details className="engine-details"><summary>Change date</summary>
        <label className="engine-field">When<input aria-label="Workout date" type="datetime-local" value={when || ''} onChange={e => setWhen(e.target.value)}/></label>
      </details>
      {error && <p role="alert">{error}</p>}
      <button className="engine-button primary lift-big" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save workout'}</button>
      <button className="engine-link" style={{ width: '100%' }} onClick={() => go(list.length - 1)}>Back to last exercise</button>
    </div> : <>
      <span className="engine-label lift-slot">{item.label}</span>
      <h1 className="lift-name">{def.name}</h1>
      {item.options.length > 1 && <div className="lift-swap-box">
        <span className="engine-muted">Machine taken, or want something else? Swap for:</span>
        <div className="engine-chips lift-swaps" role="group" aria-label="Swap within this slot">
          {item.options.map(id => <button key={id} className="engine-chip" aria-pressed={def.id === id} onClick={() => swapTo(id)}>{EXERCISES[id].name}</button>)}
        </div>
      </div>}
      <ExerciseArt id={def.id} label={`How to do ${def.name}`}/>
      {DRAWINGS[def.id] && <p className="coach-find"><strong>Look for:</strong> {DRAWINGS[def.id].find}</p>}
      <CoachCard step={step} onRepeat={() => speak(step.say)}/>
      <p className="engine-muted lift-scheme">{entry.sets.length} sets × {def.min === def.max ? def.min : `${def.min}–${def.max}`} reps{def.perSide ? ' per side' : ''} · rest {fmtRest(def.rest)}{item.finisher ? ' · optional finisher' : ''}</p>
      <p className="lift-effort">{deload ? 'Easy on purpose: stop with 4 or more reps left.' : def.effort}{def.note ? <span className="engine-muted"> {def.note}</span> : null}</p>
      <HowTo id={def.id} open={!!entry.firstTime}/>

      <div className="lift-prescription" aria-label="Today's prescription">
        <div className="lift-last">{line.last}</div>
        <div className="lift-today">→ {deload ? `Deload: ${def.kind === 'bodyweight' ? '' : `${loadText(def, entry.target?.weight ?? weight)} × `}${def.min}` : line.today}{flow.readiness === 'wiped' && weight !== p.weight && def.kind !== 'bodyweight' ? ` · wiped: ${loadText(def, weight)}` : ''}</div>
        {deload ? <div className="engine-muted">Fewer sets, lighter weight. Next week continues from your normal weight.</div> : ruleText(def, p) && <div className="engine-muted">{ruleText(def, p)}</div>}
      </div>

      {ramp.length > 0 && <div className="lift-ramp" aria-label="Warm-up sets">
        <span className="engine-label">Warm-up first · not counted</span>
        {ramp.map((r, i) => { const done = !!(entry.warm || [])[i]; return <div className={`lift-warm${done ? ' done' : ''}`} key={i}>
          <span>{r.reps} reps · {loadText(def, r.weight)}</span>
          <button className="lift-done small" aria-pressed={done} aria-label={`${done ? 'Undo' : 'Done'} warm-up ${i + 1}`} onClick={() => toggleWarm(i)}>{done ? '✓' : 'Done'}</button>
        </div>; })}
      </div>}

      {def.kind !== 'bodyweight' && <>
        <div className="lift-weight">
          <Stepper label="Today's weight" value={weight ?? 0} step={loadStep} min={MIN_WEIGHT[def.kind] ?? 0} max={1000} unit={def.kind === 'weighted' ? 'lb added' : unitOf(def)} onChange={setWeight}/>
          {entry.target && weight !== entry.target.weight && <button className="engine-link" onClick={() => setWeight(entry.target.weight)}>Reset to {entry.target.weight}</button>}
        </div>
        {def.kind === 'weighted' || def.oneEnd ? <p className="plate-bodyweight">{def.oneEnd ? `${weight} lb of plates on the bar end` : loadText(def, weight)}</p> : <WeightVisual kind={visualKind(def)} weight={weight} bar={def.kind === 'machine' ? 0 : undefined}/>}
        {machineTotal(def, weight) && <p className="engine-muted lift-machine-total">{machineTotal(def, weight)}</p>}
      </>}

      <div className="lift-sets">{entry.sets.map((s, i) => <div className={`lift-set${s.done ? ' done' : ''}`} key={i}>
        <span className="lift-set-n">Set {i + 1}</span>
        <Stepper label={`Set ${i + 1} reps`} value={s.reps} min={0} max={50} unit="reps" onChange={r => setReps(i, r)}/>
        <button className="lift-done" aria-pressed={!!s.done} aria-label={`${s.done ? 'Undo' : 'Done'} set ${i + 1}`} onClick={() => toggleSet(i)}>{s.done ? '✓' : 'Done'}</button>
        {xpFlash && xpFlash.i === i && <span className="lift-xp" key={xpFlash.at}>+{xpFlash.xp} XP{xpFlash.top ? ' · top of range!' : ''}</span>}
      </div>)}</div>
      <button className="engine-link" onClick={addSet}>+ Add a set</button>

      {!deload && entry.firstTime && def.kind !== 'bodyweight' && allDone && <div className="lift-rate" role="group" aria-label="How did the top set feel">
        <p><strong>How did that last set feel?</strong> The app sets your next load from this.</p>
        <div className="engine-chips">{[['easy', 'Easy'], ['right', 'Right'], ['hard', 'Too hard']].map(([k, t]) =>
          <button key={k} className="engine-chip" aria-pressed={entry.rating === k} onClick={() => setEntry({ ...entry, rating: k })}>{t}</button>)}</div>
      </div>}

      <div className="lift-nav">
        <button className="engine-button lift-big" disabled={index === 0} onClick={() => go(index - 1)}>‹ Back</button>
        <button className="engine-button primary lift-big" onClick={() => go(index + 1)}>{index === list.length - 1 ? 'Finish ›' : 'Next exercise ›'}</button>
      </div>
    </>}
  </section>;
}

/* Rest timer: counts down from an end timestamp (survives the phone locking),
   adjustable ±15 s, gentle beep and short vibration at zero, then closes. */
export function LiftRestTimer({ seconds, startedAt, onClose, onAdjust, onPhoneSetup }) {
  const [now, setNow] = useState(Date.now());
  const endsAt = startedAt + seconds * 1000;
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const rang = useRef(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (left > 0 || rang.current) return;
    rang.current = true;
    beep(660, 0.12, 0.18); setTimeout(() => beep(880, 0.16, 0.18), 180);
    vibrate([120, 80, 120]);
    const t = setTimeout(onClose, 2500);
    return () => clearTimeout(t);
  }, [left, onClose]);
  const [floating, setFloating] = useState(isFloating);
  const [floatError, setFloatError] = useState(false);
  useEffect(() => onFloatChange(setFloating), []);
  useEffect(() => { prepareFloat(endsAt); }, [endsAt]);
  useEffect(() => restOver, []);
  const toggleFloat = async () => {
    if (floating) return closeFloat();
    setFloatError(false);
    try { await openFloat(); } catch { if (!isFloating()) setFloatError(true); }
  };
  const pct = Math.min(100, (1 - left / seconds) * 100);
  return <div className={`lift-rest${left === 0 ? ' over' : ''}`} role="timer" aria-label={`Rest ${left} seconds left`}>
    <div className="lift-rest-bar"><div style={{ width: `${pct}%` }}/></div>
    <div className="lift-rest-row">
      <button className="lift-rest-btn" onClick={() => onAdjust(-15)} aria-label="15 seconds less">−15</button>
      <div className="lift-rest-time"><small>{left === 0 ? 'Go' : 'Rest'}</small>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div>
      <button className="lift-rest-btn" onClick={() => onAdjust(15)} aria-label="15 seconds more">+15</button>
      <button className="lift-rest-btn skip" onClick={onClose}>Skip</button>
    </div>
    {isIosHomeApp() && left > 0 && (phoneTimerReady()
      ? <a className="lift-rest-float" href={phoneTimerUrl(left)}>Start iPhone timer</a>
      : <button className="lift-rest-float" onClick={onPhoneSetup}>See timer in other apps</button>)}
    {floatSupported() && left > 0 && <button className="lift-rest-float" aria-pressed={floating} onClick={toggleFloat}>{floating ? 'Close floating timer' : 'Float over other apps'}</button>}
    {floatError && <p className="lift-rest-note" role="status">Your phone wouldn’t open the floating timer.</p>}
  </div>;
}

/* Today's session as a list: every exercise in order with its load and
   "last time", the warm-up, readiness, and one Start button. Used on Today
   and on the Train tab (where you can also pick another session and
   options per slot before starting). */
export function SessionPreview({ sessionId, history, readiness = 'normal', micro = false, choice = {}, finishers = [], onChoice }) {
  const s = SESSIONS[sessionId];
  const list = sessionExercises(sessionId, { choice, finishers: ['wiped', 'deload'].includes(readiness) ? [] : finishers, history });
  return <ol className="lift-list">
    {list.map((x, i) => {
      const { p, weight } = todaysLoad(x.def, history, { readiness, micro });
      const ramp = i === 0 ? rampSets(x.def, weight) : [];
      return <li className="lift-preview lift-preview-art" key={x.slot}>
        <ExerciseArt id={x.def.id} size="thumb" animate={false} label={`${x.def.name} drawing`}/>
        <div className="lift-preview-body">
        <div className="lift-preview-head"><span className="lift-step-n">{i + 1}</span><strong>{x.def.name}</strong><span className="engine-muted"> · {readiness === 'deload' ? `${p.sets} × ${p.reps}${x.def.perSide ? '/side' : ''}` : schemeText(x.def)}</span></div>
        <div className="lift-preview-load">{loadText(x.def, weight)}{p.firstTime ? ' · first time, light start' : readiness === 'deload' && x.def.kind !== 'bodyweight' ? ' · lighter this week' : ''}</div>
        {!p.firstTime && <div className="engine-muted">Last time: {loadText(x.def, p.last.weight)} × {p.last.sets.map(z => z.reps).join(', ')}</div>}
        {ramp.length > 0 && <div className="engine-muted">Warm-up: {ramp.map(r => `${r.reps} × ${r.weight}`).join(', ')}</div>}
        {onChoice && x.options.length > 1 && <label className="lift-option">Option<select aria-label={`${x.label} option`} value={x.def.id} onChange={e => onChoice(x.slot, e.target.value)}>
          {x.options.map(id => <option key={id} value={id}>{EXERCISES[id].name}</option>)}</select></label>}
        </div>
      </li>;
    })}
    {s.superset && <li className="engine-muted lift-tip">{s.superset}</li>}
  </ol>;
}

export function ReadinessPicker({ value = 'normal', onChange }) {
  return <div className="lift-ready" role="group" aria-label="How do you feel today">
    <span className="engine-muted">How do you feel?</span>
    <div className="engine-chips">{READINESS.map(([k, t]) => <button key={k} className="engine-chip" aria-pressed={value === k} onClick={() => onChange(k)}>{t}</button>)}</div>
    {value === 'wiped' && <span className="engine-muted">Loads about 10% lighter; finishers skipped.</span>}
  </div>;
}

export function DeloadNote({ deload, onSkip }) {
  return <div className="deload-note" role="note">
    <strong>Deload week</strong>
    <p>{deload.reason} This week is lighter on purpose: about half the sets, about 20% less weight, no finishers. Your body catches up, and next week you continue from your normal weights.</p>
    {onSkip && <button className="engine-link" onClick={onSkip}>Not this week, train normally</button>}
  </div>;
}

/* Train tab card: next session by default, any session on request. */
export function LiftPlanCard({ history, nextSession = 'legsA', micro = false, deload, onSkipDeload, onStart, resumeSession, onResume }) {
  const [sessionId, setSessionId] = useState(nextSession);
  const lastNext = useRef(nextSession);
  useEffect(() => { if (lastNext.current !== nextSession) { lastNext.current = nextSession; setSessionId(nextSession); } }, [nextSession]);
  const [feel, setReadiness] = useState('normal');
  const readiness = deload && deload.active ? 'deload' : feel;
  const [choice, setChoice] = useState({});
  const [finishers, setFinishers] = useState([]);
  const s = SESSIONS[sessionId];
  const toggleFin = (id, on) => setFinishers(on ? [...finishers.filter(x => x !== id), id].slice(-MAX_FINISHERS) : finishers.filter(x => x !== id));
  return <section className="engine-card lift-plan" aria-label="Lifting plan">
    <span className="engine-label">Lifting · Legs A → Upper → Legs B → Upper</span>
    <div className="engine-chips" role="group" aria-label="Session">
      {['legsA', 'upper', 'legsB'].map(id => <button key={id} className="engine-chip" aria-pressed={sessionId === id} onClick={() => { setSessionId(id); setChoice({}); }}>{SESSIONS[id].name}{id === nextSession ? ' · next' : ''}</button>)}
    </div>
    <h2>{s.title}</h2>
    <p className="engine-muted">Warm-up: {s.warmup}</p>
    {readiness === 'deload' ? <DeloadNote deload={deload} onSkip={onSkipDeload}/> : <ReadinessPicker value={readiness} onChange={setReadiness}/>}
    <SessionPreview sessionId={sessionId} history={history} readiness={readiness} micro={micro} choice={choice} finishers={finishers} onChoice={(slot, id) => setChoice({ ...choice, [slot]: id })}/>
    {s.finishers && !['wiped', 'deload'].includes(readiness) && <div className="lift-finishers">
      <span className="engine-label">Optional finishers · up to {MAX_FINISHERS}, only if time and energy remain</span>
      {s.finishers.map(id => <label key={id} className="lift-toggle"><input type="checkbox" checked={finishers.includes(id)} onChange={e => toggleFin(id, e.target.checked)}/> {EXERCISES[id].name} {schemeText(EXERCISES[id])}</label>)}
    </div>}
    {resumeSession && <button className="engine-button primary lift-big" onClick={onResume}>Resume {SESSIONS[resumeSession].name}</button>}
    {(!resumeSession || resumeSession !== sessionId) && <button className={`engine-button lift-big${resumeSession ? '' : ' primary'}`} onClick={() => onStart(sessionId, { readiness, choice, finishers })}>Start {s.name}{resumeSession ? ' instead' : ''}</button>}
    {resumeSession && resumeSession !== sessionId && <p className="engine-muted">Starting {s.name} replaces your paused {SESSIONS[resumeSession].name}. Sets you already finished there aren’t saved until you finish it.</p>}
  </section>;
}
