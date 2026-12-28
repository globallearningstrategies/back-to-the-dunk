import React, { useEffect, useRef, useState } from 'react';
import { beep, vibrate } from './model';
import { Stepper } from './LiftWorkout';
import { shortDay, treadmillText, zone2HeartRate } from './aerobic';

/* Guided zone 2 walk: offered as soon as a lift is saved, or started from Today.
   Pick the minutes, start, and it saves itself as a zone 2 walk at the end.
   The timer runs on timestamps, so a locked phone doesn't stop it. */
const MINUTES = [10, 20, 30, 45, 60];
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
export const zoneTwoStarted = flow => !!(flow?.timer?.startedAt || flow?.timer?.elapsed);
// An offer nobody started is only good for the day it was made.
export const zoneTwoLive = (flow, now = Date.now()) => flow?.mode === 'zone2' && !!flow.active && (zoneTwoStarted(flow) || sameDay(flow.at, now));
export const zoneTwoFlow = (treadmill, lift = null) => ({ active: true, mode: 'zone2', at: Date.now(), lift, minutes: 30, outside: false,
  speed: treadmill ? treadmill.speed : 3.5, incline: treadmill ? treadmill.incline : 0, timer: { elapsed: 0, startedAt: null } });

const tenth = n => Math.round(n * 10) / 10;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function ZoneTwoFlow({ flow, setFlow, treadmill, age, busy, onSave, onExit }) {
  const [now, setNow] = useState(Date.now());
  const [leaving, setLeaving] = useState(false);
  const [logMins, setLogMins] = useState(null); // text while "just log it" is open, null otherwise
  const { elapsed: before, startedAt } = flow.timer;
  const running = !!startedAt;
  const target = flow.minutes * 60;
  const elapsed = Math.min(target, before + (running ? Math.max(0, now - startedAt) / 1000 : 0));
  const started = zoneTwoStarted(flow);
  const done = started && elapsed >= target;
  const hr = zone2HeartRate(age);
  const rang = useRef(done);
  useEffect(() => { if (!running || done) return; const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id); }, [running, done]);
  useEffect(() => { if (done && !rang.current) { beep(880, 0.2, 0.3); vibrate([120, 80, 120]); } rang.current = done; }, [done]);

  const patch = p => setFlow({ ...flow, ...p });
  const begin = () => { const t = Date.now(); setNow(t); patch({ timer: { elapsed, startedAt: t } }); };
  const pause = () => patch({ timer: { elapsed, startedAt: null, pausedAt: Date.now() } });
  const addFive = () => { const t = Date.now(); setNow(t); patch({ minutes: flow.minutes + 5, timer: { elapsed: target, startedAt: t } }); };
  const minutes = Math.round(elapsed / 60);
  const typed = Number(logMins);
  const typedOk = logMins !== null && logMins !== '' && Number.isFinite(typed) && typed > 0 && typed <= 1440;
  const record = (end, mins) => {
    const speed = flow.outside ? 0 : flow.speed;
    onSave({ when: end, duration: mins, speed, incline: flow.outside ? 0 : flow.incline, miles: speed ? (mins / 60 * speed).toFixed(2) : null, notes: '', pace: 'brisk' });
  };
  const save = () => {
    const end = done && running ? startedAt + (target - before) * 1000 : running ? Date.now() : flow.timer.pausedAt || Date.now();
    record(new Date(end), minutes);
  };
  const justLog = () => { setLogMins(String(flow.minutes)); window.scrollTo({ top: 0, behavior: 'auto' }); };

  const settings = flow.outside
    ? <button type="button" className="engine-link" onClick={() => patch({ outside: false })}>On a treadmill? Set speed and incline</button>
    : <>
      <div className="z2-settings">
        <div><span className="engine-label">Speed</span><Stepper label="Treadmill speed" value={flow.speed} step={0.1} min={0.5} max={12} unit="mph" onChange={v => patch({ speed: tenth(v) })}/></div>
        <div><span className="engine-label">Incline</span><Stepper label="Treadmill incline" value={flow.incline} step={0.5} min={0} max={15} unit="%" onChange={v => patch({ incline: tenth(v) })}/></div>
      </div>
      {!started && <button type="button" className="engine-link" onClick={() => patch({ outside: true })}>Walking outside instead</button>}
    </>;

  if (logMins !== null) return <section className="engine-card z2" aria-label="Log zone 2 walk">
    <span className="engine-label">Zone 2 walk</span>
    <h2>How long did you walk?</h2>
    <div className="engine-chips z2-minutes" role="group" aria-label="Minutes walked">{MINUTES.map(m => <button key={m} className="engine-chip" aria-pressed={typed === m} onClick={() => setLogMins(String(m))}>{m} min</button>)}</div>
    <label className="engine-field">Or type the minutes<input aria-label="Minutes walked" type="number" inputMode="decimal" min="1" max="1440" step="any" value={logMins} onChange={e => setLogMins(e.target.value)}/></label>
    {settings}
    <button className="engine-button primary lift-big" disabled={busy || !typedOk} onClick={() => record(new Date(), typed)}>{busy ? 'Saving…' : typedOk ? `Save ${typed} min walk` : 'Save walk'}</button>
    <button className="engine-button lift-big z2-skip" onClick={() => setLogMins(null)}>Back</button>
  </section>;

  if (!started) return <section className="engine-card z2" aria-label="Zone 2 walk">
    {flow.lift && <div className="z2-saved" role="status"><strong>✓ {flow.lift.title}</strong><span className="engine-muted">{flow.lift.detail}</span></div>}
    <span className="engine-label">{flow.lift ? 'Next, if you have time' : 'Zone 2 walk'}</span>
    <h2>{flow.lift ? 'Finish with a zone 2 walk' : 'How long today?'}</h2>
    <div className="engine-chips z2-minutes" role="group" aria-label="Walk length">{MINUTES.map(m => <button key={m} className="engine-chip" aria-pressed={flow.minutes === m} onClick={() => patch({ minutes: m })}>{m} min</button>)}</div>
    {!flow.outside && <p className="engine-muted">{treadmill ? <>Last time in zone 2: <strong>{treadmillText(treadmill)}</strong> ({shortDay(treadmill.at)}).</> : 'Set the speed that gets you into zone 2. The app remembers it for next time.'}</p>}
    {settings}
    <button className="engine-button primary lift-big" onClick={begin}>Start {flow.minutes} min walk</button>
    <button className="engine-button lift-big z2-skip" onClick={justLog}>Just log it, no timer</button>
    <button className="engine-link" onClick={onExit}>{flow.lift ? 'No time today' : 'Not now'}</button>
  </section>;

  return <section className="engine-card z2" aria-label="Zone 2 walk">
    <span className="engine-label">{done ? 'Walk done' : running ? 'Zone 2 walk' : 'Paused'}</span>
    <div className="z2-clock" role="timer" aria-label="Time left">{done ? `${flow.minutes} min ✓` : clock(Math.ceil(target - elapsed))}</div>
    {!done && <p className="engine-muted z2-center">{hr ? `Aim for ${hr.low}–${hr.high} bpm. ` : ''}You can talk, but you couldn’t sing.</p>}
    {settings}
    {!done && !flow.outside && <p className="engine-muted z2-center">Too easy? Go up 0.1. Change it here too, so the app remembers.</p>}
    {done ? <>
      <button className="engine-button primary lift-big" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save walk'}</button>
      <button className="engine-button lift-big z2-skip" onClick={addFive}>Keep going, 5 more min</button>
      <button className="engine-link" onClick={justLog}>Change the minutes</button>
    </> : <>
      <div className="lift-nav">
        <button className="engine-button lift-big" onClick={running ? pause : begin}>{running ? 'Pause' : 'Resume'}</button>
        {minutes < 1 ? <button className="engine-button primary lift-big" onClick={justLog}>Just log it</button>
          : <button className="engine-button primary lift-big" disabled={busy} onClick={save}>{busy ? 'Saving…' : `Finish and save ${minutes} min`}</button>}
      </div>
      {minutes >= 1 && <button className="engine-button lift-big z2-skip" onClick={justLog}>Just log it: type my minutes</button>}
    </>}
    {leaving ? <div className="z2-center"><p>Stop without saving this walk?</p><div className="engine-actions"><button className="engine-button" onClick={onExit}>Don’t save</button><button className="engine-button" onClick={() => setLeaving(false)}>Keep walking</button></div></div>
      : <button className="engine-link" onClick={() => setLeaving(true)}>Cancel walk</button>}
  </section>;
}
