import React, { useEffect, useMemo, useState, useRef } from 'react';
import { beep, vibrate, speak } from './model';
import { WeightVisual, eachSideText, platesPerSide } from './plates';
import { ExerciseArt, DRAWINGS } from './exerciseArt';
import { GUIDE } from './coachGuide';
import { isIosHomeApp, phoneTimerReady, phoneTimerUrl } from './PhoneTimer';
import { floatSupported, prepareFloat, openFloat, closeFloat, isFloating, onFloatChange, restOver } from './floatTimer';
import { EXERCISES, SESSIONS, MAX_FINISHERS, XP, exerciseHistory, prescribe, ruleText, workoutPayload,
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

/* The weight in as few words as possible: { big, small, total }. For plates it
   is what goes on EACH side; the total is only a footnote. */
export function loadWords(def, w) {
  if (def.kind === 'bodyweight') return null;
  if (def.kind === 'weighted') return w ? { big: `+${w} lb`, small: 'dip belt' } : { big: 'No weight', small: 'just your body' };
  if (def.oneEnd) return { big: `${w} lb`, small: 'on the end of the bar' };
  if (def.kind === 'dumbbell') return { big: `${w} lb`, small: def.perSide && /One-Arm/.test(def.name) ? 'one dumbbell' : 'in each hand' };
  if (def.kind === 'stack') return { big: `${w} lb`, small: def.assist ? 'pin · more weight helps more' : 'pin' };
  const bar = def.kind === 'machine' ? 0 : 45, { perSide } = platesPerSide(w, bar);
  if (!perSide.length) return { big: bar ? 'Empty bar' : 'No plates', small: 'nothing on the sides' };
  return { big: perSide.join(' + '), small: def.arms ? 'on each arm' : 'on each side', total: machineTotal(def, w) || `${w} lb total${bar ? ' with the bar' : ''}` };
}

// Last session in one short line, in the same words as today's weight.
export function lastTimeText(def, last) {
  if (!last) return 'First time doing this exercise';
  const w = loadWords(def, last.weight);
  const load = w ? `${w.big}${def.kind === 'stack' ? '' : ` ${w.small}`} · ` : '';
  return `Last time${last.name !== def.name ? ` (${last.name})` : ''}: ${load}${last.sets.map(s => s.reps).join(', ')} reps`;
}

function HowTo({ id, note }) {
  const g = GUIDE[id];
  if (!g) return null;
  return <details className="engine-details coach-how">
    <summary>How to do it</summary>
    {DRAWINGS[id] && <p className="coach-find"><strong>Look for:</strong> {DRAWINGS[id].find}</p>}
    {note && <p className="coach-find">{note}</p>}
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
  // Until the warm-up is done, only the warm-up is on screen.
  const warmAt = entry.sets.some(s => s.done) ? -1 : ramp.findIndex((_, i) => !(entry.warm || [])[i]);
  const warming = warmAt >= 0;
  const nextItem = list[index + 1];
  const setAt = warming ? -1 : entry.sets.findIndex(x => !x.done);
  const active = warming ? ramp[warmAt] : setAt >= 0 ? { reps: entry.sets[setAt].reps, weight } : null;
  const words = active && loadWords(def, active.weight);
  const needsRating = !deload && entry.firstTime && def.kind !== 'bodyweight' && !entry.rating;
  // The voice says the same few words that are on screen.
  const sayKey = reviewing ? null : active ? `${def.id}:${warming ? 'w' : 's'}${warming ? warmAt : setAt}` : `${def.id}:${needsRating ? 'rate' : 'end'}`;
  const say = !sayKey ? '' : active ? `${warming ? 'Warm-up' : `Set ${setAt + 1}`}. ${words && !(setAt > 0) ? `${words.big.replace(/ \+ /g, ' and ')} ${words.small}. ` : ''}${active.reps} reps${def.perSide ? ' each side' : ''}.`
    : needsRating ? 'How did that feel?' : nextItem ? `Done. Next, ${nextItem.def.name}.` : 'Done. Tap finish.';
  useEffect(() => { if (sayKey) speak(say); }, [sayKey]); // eslint-disable-line react-hooks/exhaustive-deps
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
      <h1 className="lift-name">{def.name}</h1>
      <p className="lift-lasttime">{lastTimeText(def, sessions[sessions.length - 1])}</p>
      <ExerciseArt id={def.id} label={`How to do ${def.name}`}/>

      <section className="lift-now" data-warm={warming || undefined} aria-label="Do this now">
        {active ? <>
          <span className="lift-now-label">{warming ? 'Warm-up' : `Set ${setAt + 1} of ${entry.sets.length}`}</span>
          {!['bodyweight', 'weighted'].includes(def.kind) && !def.oneEnd && <WeightVisual kind={visualKind(def)} weight={active.weight} bar={def.kind === 'machine' ? 0 : undefined} rows={5}/>}
          {words && <div className="lift-load" role="group" aria-label={warming ? 'Warm-up weight' : 'Today\'s weight'}>
            {!warming && <button type="button" className="lift-step" aria-label="Today's weight down" disabled={weight <= (MIN_WEIGHT[def.kind] ?? 0)} onClick={() => setWeight(weight - loadStep)}>−</button>}
            <span className="lift-load-value"><strong>{words.big}</strong><span>{words.small}</span>{words.total && <small>{words.total}</small>}</span>
            {!warming && <button type="button" className="lift-step" aria-label="Today's weight up" onClick={() => setWeight(weight + loadStep)}>+</button>}
          </div>}
          {warming ? <div className="lift-reps"><strong>{active.reps}</strong> reps</div>
            : <Stepper label={`Set ${setAt + 1} reps`} value={active.reps} min={0} max={50} unit={def.perSide ? 'reps each side' : 'reps'} onChange={r => setReps(setAt, r)}/>}
          <button className="engine-button primary lift-big" aria-label={warming ? `Done warm-up ${warmAt + 1}` : `Done set ${setAt + 1}`} onClick={() => warming ? toggleWarm(warmAt) : toggleSet(setAt)}>Done</button>
          {warming && <button className="engine-link" onClick={() => setEntry({ ...entry, warm: ramp.map(() => true) })}>Skip the warm-up</button>}
        </> : needsRating ? <div className="lift-rate-now" role="group" aria-label="How did the top set feel">
          <h2>How did that feel?</h2>
          <div>{[['easy', 'Easy'], ['right', 'Right'], ['hard', 'Too hard']].map(([k, t]) => <button key={k} className="engine-button lift-big" onClick={() => setEntry({ ...entry, rating: k })}>{t}</button>)}</div>
        </div> : <>
          <h2>Done ✓</h2>
          {nextItem && <><span className="lift-now-label">Next</span><ExerciseArt id={nextItem.def.id} size="thumb" animate={false} label={`${nextItem.def.name} drawing`}/><strong>{nextItem.def.name}</strong></>}
        </>}
        {xpFlash && <span className="lift-xp" key={xpFlash.at}>+{xpFlash.xp} XP</span>}
      </section>

      {entry.sets.some(s => s.done) && <div className="lift-ticks" role="group" aria-label="Finished sets, tap to undo">
        {entry.sets.map((s, i) => s.done ? <button key={i} aria-label={`Undo set ${i + 1}`} onClick={() => toggleSet(i)}>✓ {s.reps}</button> : <span key={i}/>)}
        {allDone && <button aria-label="Add a set" onClick={addSet}>+</button>}
      </div>}

      <div className="lift-nav">
        <button className="engine-button lift-big" disabled={index === 0} onClick={() => go(index - 1)}>‹ Back</button>
        <button className={`engine-button lift-big${allDone && !needsRating ? ' primary' : ''}`} onClick={() => go(index + 1)}>{index === list.length - 1 ? 'Finish ›' : 'Next exercise ›'}</button>
      </div>
      {item.options.length > 1 && <details className="engine-details coach-how">
        <summary>Swap exercise</summary>
        <div className="engine-chips lift-swaps" role="group" aria-label="Swap within this slot">
          {item.options.map(id => <button key={id} className="engine-chip" aria-pressed={def.id === id} onClick={() => { swapTo(id); window.scrollTo({ top: 0, behavior: 'auto' }); }}>{EXERCISES[id].name}</button>)}
        </div>
      </details>}
      <HowTo key={def.id} id={def.id} note={def.note}/>
      <details className="engine-details coach-how" aria-label="Today's prescription">
        <summary>Rest and goal</summary>
        <p>{deload ? 'Deload week: fewer sets, lighter weight.' : ruleText(def, p)}</p>
        <p className="engine-muted">{entry.sets.length} sets of {def.min === def.max ? def.min : `${def.min}–${def.max}`} · rest {fmtRest(def.rest)} · {deload ? 'stop with 4 or more reps left' : def.effort}</p>
        {!warming && ramp.length > 0 && !entry.sets.some(s => s.done) && <button className="engine-link" onClick={() => setEntry({ ...entry, warm: [] })}>Back to warm-up</button>}
      </details>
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
        {ramp.length > 0 && <div className="engine-muted">Starts with {ramp.length} light warm-up sets</div>}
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
