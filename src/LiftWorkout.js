import React, { useEffect, useMemo, useRef, useState } from 'react';
import { beep, vibrate } from './model';
import { WeightVisual } from './plates';
import { EXERCISES, WORKOUTS, FINISHERS, XP, exerciseHistory, prescribe, progressionLine, ruleText, workoutPayload, templateFor } from './lifting';

/* The A/B lifting plan in the gym: one exercise per screen, the prescription
   at the top ("Last time → Today"), today's weight with ±5 and a plate
   drawing, big one-tap Done per set, and a rest timer after each set.
   Progress lives in the persisted workout draft (draft.flow), so a refresh or
   losing signal never loses sets; saving goes through the offline outbox. */

const MIN_WEIGHT = { barbell: 45, dumbbell: 5, stack: 5, bodyweight: 0 };
const unitOf = def => def.kind === 'dumbbell' ? 'lb each' : 'lb';

export function exercisesFor(workoutId, flow = {}) {
  const w = WORKOUTS[workoutId];
  const main = w.main.map(m => ({ slot: m.id, def: EXERCISES[(flow.choice || {})[m.id] || m.id], swaps: m.swaps || [] }));
  const fin = FINISHERS.filter(id => (flow.finishers || {})[id]).map(id => ({ slot: id, def: EXERCISES[id], swaps: [], finisher: true }));
  return [...main, ...fin];
}

function freshEntry(def, history) {
  const p = prescribe(def, exerciseHistory(history, def));
  const weight = def.kind === 'bodyweight' ? 0 : p.firstTime ? null : p.weight;
  return { weight, target: p.firstTime ? null : { weight: p.weight, reps: p.reps }, sets: Array.from({ length: p.sets || def.sets }, () => ({ reps: p.reps || def.min, done: false })) };
}

export function startFlow(workoutId, history, options = {}) {
  const flow = { active: true, mode: 'plan', workout: workoutId, index: 0, finishers: options.finishers || {}, choice: options.choice || {}, entries: {}, startedAt: Date.now() };
  for (const x of exercisesFor(workoutId, flow)) flow.entries[x.def.id] = freshEntry(x.def, history);
  return flow;
}

function Stepper({ label, value, onChange, step = 1, min = 0, max = 100, unit }) {
  return <div className="lift-stepper" role="group" aria-label={label}>
    <button type="button" className="lift-step" aria-label={`${label} down`} onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min}>−</button>
    <span className="lift-step-value"><strong>{value}</strong>{unit && <small>{unit}</small>}</span>
    <button type="button" className="lift-step" aria-label={`${label} up`} onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max}>+</button>
  </div>;
}

export function LiftWorkout({ draft, history, onSave, onRest, onExit, busy }) {
  const { flow, setFlow } = draft;
  const list = exercisesFor(flow.workout, flow);
  const index = Math.min(flow.index || 0, list.length);
  const reviewing = index >= list.length;
  const item = list[Math.min(index, list.length - 1)];
  const def = item.def;
  const entry = flow.entries[def.id] || freshEntry(def, history);
  const sessions = useMemo(() => exerciseHistory(history, def), [history, def]);
  const p = useMemo(() => prescribe(def, sessions), [def, sessions]);
  const line = progressionLine(def, p);
  const [xpFlash, setXpFlash] = useState(null);
  const [error, setError] = useState('');
  const [when, setWhen] = useState(null);

  const setEntry = next => setFlow({ ...flow, entries: { ...flow.entries, [def.id]: next } });
  const go = i => { setFlow({ ...flow, index: i }); window.scrollTo({ top: 0, behavior: 'auto' }); };
  const weight = entry.weight;
  const setWeight = w => setEntry({ ...entry, weight: Math.max(MIN_WEIGHT[def.kind], w) });
  const swapTo = id => {
    const nextChoice = { ...(flow.choice || {}), [item.slot]: id };
    const nextDef = EXERCISES[id];
    setFlow({ ...flow, choice: nextChoice, entries: { ...flow.entries, [id]: flow.entries[id] || freshEntry(nextDef, history) } });
  };
  const toggleSet = i => {
    const sets = entry.sets.map((s, j) => j === i ? { ...s, done: !s.done, weight: weight || 0 } : s);
    setEntry({ ...entry, sets });
    if (!entry.sets[i].done) {
      beep(880, 0.04, 0.12); vibrate(12);
      const gained = XP.set + (sets[i].reps >= def.max && def.kind !== 'bodyweight' ? XP.top : 0);
      setXpFlash({ i, xp: gained, top: gained > XP.set, at: Date.now() });
      const lastSetOfWorkout = index === list.length - 1 && sets.every(s => s.done);
      if (onRest && !lastSetOfWorkout) onRest();
    }
  };
  const setReps = (i, reps) => setEntry({ ...entry, sets: entry.sets.map((s, j) => j === i ? { ...s, reps } : s) });
  const addSet = () => setEntry({ ...entry, sets: [...entry.sets, { reps: entry.sets[entry.sets.length - 1]?.reps || def.min, done: false }] });
  useEffect(() => { if (!xpFlash) return; const t = setTimeout(() => setXpFlash(null), 1400); return () => clearTimeout(t); }, [xpFlash]);

  const entries = list.map(x => ({ def: x.def, target: (flow.entries[x.def.id] || {}).target, sets: ((flow.entries[x.def.id] || {}).sets || []).map(s => ({ ...s, weight: s.weight ?? (flow.entries[x.def.id] || {}).weight })) }));
  const doneSets = entries.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
  const save = async () => {
    const date = when ? new Date(when) : new Date();
    if (!Number.isFinite(date.getTime()) || date > new Date()) { setError('Choose a date and time that has already happened.'); return; }
    const payload = workoutPayload(flow.workout, entries, date);
    if (!payload.exercises.length) { setError('Finish at least one set to save this workout.'); return; }
    setError('');
    await onSave(payload);
  };

  return <section className="lift" aria-label={`${WORKOUTS[flow.workout].name} in progress`}>
    <div className="lift-top">
      <button className="engine-link" onClick={onExit}>Pause</button>
      <span className="engine-label">{WORKOUTS[flow.workout].name}</span>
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
      {entries.map(e => { const d = e.sets.filter(s => s.done); return <div className="engine-row lift-review" key={e.def.id}><strong>{e.def.name}</strong><span className="engine-muted">{d.length ? `${d.length} × ${d.map(s => s.reps).join(', ')}${e.def.kind === 'bodyweight' ? '' : ` @ ${Math.max(...d.map(s => s.weight || 0))} ${unitOf(e.def)}`}` : 'skipped'}</span></div>; })}
      <details className="engine-details"><summary>Change date</summary>
        <label className="engine-field">When<input aria-label="Workout date" type="datetime-local" value={when || ''} onChange={e => setWhen(e.target.value)}/></label>
      </details>
      {error && <p role="alert">{error}</p>}
      <button className="engine-button primary lift-big" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save workout'}</button>
      <button className="engine-link" style={{ width: '100%' }} onClick={() => go(list.length - 1)}>Back to last exercise</button>
    </div> : <>
      <h1 className="lift-name">{def.name}</h1>
      <p className="engine-muted lift-scheme">{entry.sets.length} sets × {def.min === def.max ? def.min : `${def.min}–${def.max}`} reps{item.finisher ? ' · finisher' : ''}</p>
      {item.swaps.length > 0 && <div className="engine-chips lift-swaps" role="group" aria-label="Exercise choice">
        {[item.slot, ...item.swaps].map(id => <button key={id} className="engine-chip" aria-pressed={def.id === id} onClick={() => swapTo(id)}>{EXERCISES[id].name}</button>)}
      </div>}

      <div className="lift-prescription" aria-label="Today's prescription">
        <div className="lift-last">{line.last}</div>
        <div className="lift-today">→ {line.today}</div>
        {ruleText(def, p) && <div className="engine-muted">{ruleText(def, p)}</div>}
      </div>

      {p.suggestDrop && !entry.dropDecision && <div className="lift-drop" role="group" aria-label="Weight drop suggestion">
        <p>You missed {def.min} reps two sessions in a row at {p.weight} {unitOf(def)}. Drop 10% to {p.suggestDrop} {unitOf(def)} and build back up?</p>
        <div className="engine-actions">
          <button className="engine-button primary" onClick={() => setEntry({ ...entry, weight: p.suggestDrop, dropDecision: 'drop', target: { weight: p.suggestDrop, reps: def.min }, sets: entry.sets.map(s => ({ ...s, reps: def.min })) })}>Drop to {p.suggestDrop}</button>
          <button className="engine-button" onClick={() => setEntry({ ...entry, dropDecision: 'keep' })}>Keep {p.weight}</button>
        </div>
      </div>}

      {def.kind !== 'bodyweight' && (weight == null ? <div className="lift-first">
        <p><strong>Pick a starting weight.</strong> Start light — you can add weight next time.</p>
        <div className="engine-actions">{(def.start || []).map(w => <button key={w} className="engine-button" onClick={() => setWeight(w)}>{w} {unitOf(def)}</button>)}</div>
      </div> : <>
        <div className="lift-weight">
          <Stepper label="Today's weight" value={weight} step={5} min={MIN_WEIGHT[def.kind]} max={1000} unit={unitOf(def)} onChange={setWeight}/>
          {entry.target && weight !== entry.target.weight && <button className="engine-link" onClick={() => setWeight(entry.target.weight)}>Reset to {entry.target.weight}</button>}
        </div>
        <WeightVisual kind={def.kind} weight={weight}/>
      </>)}

      <div className="lift-sets">{entry.sets.map((s, i) => <div className={`lift-set${s.done ? ' done' : ''}`} key={i}>
        <span className="lift-set-n">Set {i + 1}</span>
        <Stepper label={`Set ${i + 1} reps`} value={s.reps} min={0} max={50} unit="reps" onChange={r => setReps(i, r)}/>
        <button className="lift-done" aria-pressed={!!s.done} aria-label={`${s.done ? 'Undo' : 'Done'} set ${i + 1}`} disabled={def.kind !== 'bodyweight' && weight == null} onClick={() => toggleSet(i)}>{s.done ? '✓' : 'Done'}</button>
        {xpFlash && xpFlash.i === i && <span className="lift-xp" key={xpFlash.at}>+{xpFlash.xp} XP{xpFlash.top ? ' · top of range!' : ''}</span>}
      </div>)}</div>
      <button className="engine-link" onClick={addSet}>+ Add a set</button>

      <div className="lift-nav">
        <button className="engine-button lift-big" disabled={index === 0} onClick={() => go(index - 1)}>‹ Back</button>
        <button className="engine-button primary lift-big" onClick={() => go(index + 1)}>{index === list.length - 1 ? 'Finish ›' : 'Next exercise ›'}</button>
      </div>
    </>}
  </section>;
}

/* Rest timer: counts down from an end timestamp (survives the phone locking),
   adjustable ±15 s, gentle beep and short vibration at zero, then closes. */
export function LiftRestTimer({ seconds, startedAt, onClose, onAdjust }) {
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
  const pct = Math.min(100, (1 - left / seconds) * 100);
  return <div className={`lift-rest${left === 0 ? ' over' : ''}`} role="timer" aria-label={`Rest ${left} seconds left`}>
    <div className="lift-rest-bar"><div style={{ width: `${pct}%` }}/></div>
    <div className="lift-rest-row">
      <button className="lift-rest-btn" onClick={() => onAdjust(-15)} aria-label="15 seconds less">−15</button>
      <div className="lift-rest-time"><small>{left === 0 ? 'Go' : 'Rest'}</small>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div>
      <button className="lift-rest-btn" onClick={() => onAdjust(15)} aria-label="15 seconds more">+15</button>
      <button className="lift-rest-btn skip" onClick={onClose}>Skip</button>
    </div>
  </div>;
}

/* Start / preview card for the Train tab. Locked (browse only) until the
   shoulder is cleared in Settings. */
export function LiftPlanCard({ history, shoulderCleared, onStart, resumeWorkout, onResume, onSettings }) {
  const today = templateFor(new Date());
  const [workout, setWorkout] = useState(today && today.kind === 'lift' ? today.workout : 'A');
  const [finishers, setFinishers] = useState({});
  const w = WORKOUTS[workout];
  const list = exercisesFor(workout, { finishers });
  return <section className="engine-card lift-plan" aria-label="Lifting plan">
    <div className="engine-row"><span className="engine-label">Lifting plan · Mon A · Fri B</span>{!shoulderCleared && <span className="lift-lock">🔒 Preview</span>}</div>
    <div className="engine-chips" role="group" aria-label="Workout">
      {['A', 'B'].map(id => <button key={id} className="engine-chip" aria-pressed={workout === id} onClick={() => setWorkout(id)}>{WORKOUTS[id].name} · {WORKOUTS[id].day}</button>)}
    </div>
    {list.map(x => {
      const p = prescribe(x.def, exerciseHistory(history, x.def));
      const line = progressionLine(x.def, p);
      return <div className="lift-preview" key={x.def.id}>
        <div><strong>{x.def.name}</strong><span className="engine-muted"> · {x.def.sets} × {x.def.min === x.def.max ? x.def.min : `${x.def.min}–${x.def.max}`}</span></div>
        <div className="engine-muted">{p.firstTime ? 'First time — pick a light starting weight' : line.today.replace('Today: ', 'Next: ')}</div>
        {x.swaps.map(id => <div className="engine-muted" key={id}>Swap: {EXERCISES[id].name}{EXERCISES[id].needsShoulder && !shoulderCleared ? ' (available once your shoulder is cleared)' : ''}</div>)}
      </div>;
    })}
    <div className="lift-finishers">
      <span className="engine-label">Optional finishers</span>
      {FINISHERS.map(id => <label key={id} className="lift-toggle"><input type="checkbox" checked={!!finishers[id]} onChange={e => setFinishers({ ...finishers, [id]: e.target.checked })}/> {EXERCISES[id].name} {EXERCISES[id].sets}×{EXERCISES[id].min}</label>)}
    </div>
    {shoulderCleared ? (resumeWorkout ? <button className="engine-button primary lift-big" onClick={onResume}>Resume {WORKOUTS[resumeWorkout].name}</button>
      : <button className="engine-button primary lift-big" onClick={() => onStart(workout, { finishers })}>Start {w.name}</button>)
      : <div className="lift-locked"><p><strong>Locked until your shoulder is cleared.</strong> Browse the plan now; turn on “Shoulder cleared” in Settings when you get the OK to lift.</p>{onSettings && <button className="engine-link" onClick={onSettings}>Open Settings</button>}</div>}
  </section>;
}
