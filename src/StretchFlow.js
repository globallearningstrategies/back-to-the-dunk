import React, { useEffect, useRef, useState } from 'react';
import { beep, speak, vibrate } from './model';
import { ExerciseArt } from './exerciseArt';

/* Guided stretching at the end of a workout. 30 seconds a side: long enough to
   loosen a muscle, and longer holds add little. Reaching the end ticks the day
   off in the synced `stretch` map (see App.js).
   The position comes from elapsed time alone, so a locked phone or a reload
   picks up in the right place. */
export const HOLD = 30, READY = 6;
export const STRETCHES = {
  hip: { art: 'sthip', name: 'Hip flexor stretch', why: 'Front of your hips. Helps you jump and run tall.', how: ['Kneel on one knee, other foot in front.', 'Squeeze the glute of the kneeling leg.', 'Shift your hips forward a little. Don’t arch your back.'] },
  ham: { art: 'stham', name: 'Hamstring stretch', why: 'Back of your thighs.', how: ['Put one heel on a bench, leg almost straight.', 'Keep your back flat.', 'Lean forward from your hips until you feel a pull.'] },
  glute: { art: 'stglute', name: 'Figure-4 glute stretch', why: 'Glutes and outer hips.', how: ['Sit on a bench.', 'Put one ankle on the other knee.', 'Sit tall and lean forward.'] },
  calf: { art: 'stcalf', name: 'Calf stretch', why: 'Calves and ankles. They take the load every time you jump.', how: ['Hands on a wall, one foot back.', 'Back leg straight, heel on the floor.', 'Lean in toward the wall.'] },
  chest: { art: 'stchest', name: 'Doorway chest stretch', why: 'Chest and front of your shoulders.', how: ['Put one forearm on a door frame or post.', 'Elbow a little below your shoulder.', 'Step through slowly and turn away.'] },
  lat: { art: 'stlat', name: 'Lat stretch', why: 'Sides of your back.', how: ['Hold a post at waist height with one hand.', 'Push your hips back and let your arm go long.', 'Lean your hips away from that arm.'] },
  shoulder: { art: 'stshoulder', name: 'Cross-body shoulder stretch', why: 'Back of your shoulders.', how: ['Bring one arm straight across your chest.', 'Pull it in gently with your other arm.', 'Keep your shoulder down, away from your ear.'] },
};
const UPPER = ['chest', 'lat', 'shoulder'];
export const stretchList = (kind, walked) => kind === 'upper' ? (walked ? [...UPPER, 'calf'] : UPPER) : kind === 'legs' ? ['hip', 'ham', 'glute', 'calf'] : ['calf', 'hip', 'ham'];
export const stretchFlow = ({ kind = null, walked = false, saved = null } = {}) => ({ active: true, mode: 'stretch', at: Date.now(), saved, upper: kind === 'upper', list: stretchList(kind, walked), timer: { elapsed: 0, startedAt: null } });
export const stretchLive = (flow, now = Date.now()) => flow?.mode === 'stretch' && !!flow.active && new Date(flow.at).toDateString() === new Date(now).toDateString();

const SEG = READY + HOLD;
export const stretchSeconds = list => list.length * 2 * SEG;
// Where we are: which stretch, which side (0/1), getting ready or holding, seconds left.
export function stretchAt(list, elapsed) {
  if (elapsed >= stretchSeconds(list)) return { done: true };
  const seg = Math.floor(elapsed / SEG), into = elapsed - seg * SEG, ready = into < READY;
  return { done: false, seg, index: Math.floor(seg / 2), side: seg % 2, ready, left: Math.ceil((ready ? READY : SEG) - into) };
}

export function StretchFlow({ flow, setFlow, onExit, onDone }) {
  const [now, setNow] = useState(Date.now());
  const { elapsed: before, startedAt } = flow.timer;
  const running = !!startedAt;
  const elapsed = before + (running ? Math.max(0, now - startedAt) / 1000 : 0);
  const started = running || before > 0;
  const at = stretchAt(flow.list, elapsed);
  const s = at.done ? null : STRETCHES[flow.list[at.index]];
  const key = !started ? '' : at.done ? 'done' : `${at.seg}:${at.ready ? 'ready' : 'hold'}`;
  const last = useRef(key);
  useEffect(() => { if (!running || at.done) return; const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id); }, [running, at.done]);
  useEffect(() => {
    if (last.current === key || !key) { last.current = key; return; }
    last.current = key;
    if (at.done) { beep(880, 0.2, 0.3); vibrate([120, 80, 120]); speak('Stretching done. Great work today.'); return; }
    if (at.ready) { beep(660, 0.1, 0.2); vibrate(60); speak(at.side ? 'Switch sides.' : `${s.name}.`); }
    else { beep(880, 0.1, 0.2); speak('Hold. Breathe slowly.'); }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!running || at.done || !navigator.wakeLock) return undefined;
    let lock, active = true;
    navigator.wakeLock.request('screen').then(l => { if (active) lock = l; else l.release(); }).catch(() => { /* optional */ });
    return () => { active = false; if (lock) lock.release().catch(() => {}); };
  }, [running, at.done]);

  useEffect(() => { if (started && at.done && onDone) onDone(flow.at); }, [started, at.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = seconds => { const t = Date.now(); setNow(t); setFlow({ ...flow, timer: { elapsed: Math.max(0, seconds), startedAt: t } }); };
  const pause = () => setFlow({ ...flow, timer: { elapsed: Math.max(0.01, elapsed), startedAt: null } });
  const caution = flow.upper ? 'Shoulder still sore? Skip any stretch that hurts it.' : null;

  if (!started) return <section className="engine-card z2" aria-label="Stretching">
    {flow.saved && <div className="z2-saved" role="status"><strong>✓ {flow.saved.title}</strong><span className="engine-muted">{flow.saved.detail}</span></div>}
    <span className="engine-label">Last step</span>
    <h2>Stretch for {Math.round(stretchSeconds(flow.list) / 60)} minutes</h2>
    <p className="engine-muted">{HOLD} seconds on each side. A mild pull is right; pain is not.{caution ? ` ${caution}` : ''}</p>
    <ol className="lift-list">{flow.list.map(id => <li className="lift-preview lift-preview-art" key={id}>
      <ExerciseArt id={STRETCHES[id].art} size="thumb" animate={false} label={`${STRETCHES[id].name} drawing`}/>
      <div className="lift-preview-body"><strong>{STRETCHES[id].name}</strong><div className="engine-muted">{STRETCHES[id].why}</div></div></li>)}</ol>
    <button className="engine-button primary lift-big" onClick={() => go(0)}>Start stretching</button>
    <button className="engine-link" onClick={onExit}>Skip stretching today</button>
  </section>;

  if (at.done) return <section className="engine-card z2" aria-label="Stretching">
    <h2>Stretching done ✓</h2><p>It’s logged. You’re finished for today. Great work.</p>
    <button className="engine-button primary lift-big" onClick={onExit}>Finish</button>
  </section>;

  return <section className="engine-card z2" aria-label="Stretching">
    <div className="engine-row"><span className="engine-label">Stretch {at.index + 1} of {flow.list.length}</span><button className="engine-link" onClick={onExit}>End</button></div>
    <h2>{s.name}</h2>
    <ExerciseArt id={s.art} label={`How to do the ${s.name}`}/>
    <div className="stretch-now" role="timer"><strong>{at.left}</strong><span>{!running ? 'Paused' : at.ready ? (at.side ? 'Switch sides' : 'Get into position') : `Hold · ${at.side ? 'second' : 'first'} side`}</span></div>
    <ol className="coach-steps">{s.how.map(t => <li key={t}>{t}</li>)}</ol>
    {caution && <p className="engine-muted">{caution}</p>}
    <div className="lift-nav">
      <button className="engine-button lift-big" onClick={running ? pause : () => go(elapsed)}>{running ? 'Pause' : 'Resume'}</button>
      <button className="engine-button primary lift-big" onClick={() => go((at.index + 1) * 2 * SEG)}>{at.index === flow.list.length - 1 ? 'Finish ›' : 'Next stretch ›'}</button>
    </div>
  </section>;
}
