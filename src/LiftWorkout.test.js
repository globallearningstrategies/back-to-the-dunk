import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LiftWorkout, LiftPlanCard, startFlow, LiftRestTimer } from './LiftWorkout';
import { setFeedbackPreferences } from './model';

let root, div;
const flush = async fn => act(async () => { if (fn) fn(); await Promise.resolve(); });
const btn = t => [...div.querySelectorAll('button')].find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
const click = async t => { const b = btn(t); expect(b).toBeTruthy(); await flush(() => b.click()); };
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; setFeedbackPreferences({ sound: false, vibration: false }); localStorage.clear();
  div = document.createElement('div'); document.body.appendChild(div); root = createRoot(div); window.scrollTo = jest.fn(); });
afterEach(async () => { await flush(() => root.unmount()); div.remove(); });

const legacy = [{ id: 22, session_name: 'A: Strength & Power', logged_at: '2026-04-29T10:25:53Z', exercises: [{ name: 'Barbell Squat', sets: 4, reps: 6, weight: 115 }] }];

function Harness({ history = legacy, onSave = jest.fn(), onRest = jest.fn(), workout = 'A' }) {
  const [flow, setFlow] = useState(() => startFlow(workout, history));
  return <LiftWorkout draft={{ flow, setFlow }} history={history} onSave={onSave} onRest={onRest} onExit={() => {}} busy={false}/>;
}

test('Workout A opens on the squat with "Last time → Today" from real history, and ±5 updates the plates', async () => {
  await flush(() => root.render(<Harness/>));
  expect(div.querySelector('.lift-name').textContent).toBe('Barbell Squat');
  expect(div.querySelector('[aria-label="Today\'s prescription"]').textContent).toContain('Last time: 115 lb × 6, 6, 6, 6');
  expect(div.querySelector('[aria-label="Today\'s prescription"]').textContent).toContain('→ Today: 115 lb × 7');
  expect(div.textContent).toContain('Each side: 35');
  await click("Today's weight up");
  expect(div.textContent).toContain('120');
  expect(div.textContent).toContain('Each side: 35 + 2.5');
  await click("Today's weight down"); await click("Today's weight down");
  expect(div.textContent).toContain('Each side: 25 + 5 + 2.5'); // 110 lb
});

test('Done starts the rest timer, sets are pre-filled from the prescription, and the saved workout has only finished sets', async () => {
  const onSave = jest.fn(), onRest = jest.fn();
  await flush(() => root.render(<Harness onSave={onSave} onRest={onRest}/>));
  expect(div.querySelectorAll('.lift-set')).toHaveLength(3);
  expect(div.querySelector('[aria-label="Set 1 reps"] strong').textContent).toBe('7');
  await click('Done set 1');
  expect(onRest).toHaveBeenCalledTimes(1);
  expect(div.textContent).toContain('+10 XP');
  await click('Done set 2');
  await click('Next exercise ›');                    // bench: first time
  expect(div.querySelector('.lift-name').textContent).toBe('Bench Press');
  expect(div.textContent).toContain('Pick a starting weight');
  expect(btn('Done set 1').disabled).toBe(true);
  await click('65 lb');
  await click('Done set 1');
  await click('Next exercise ›'); await click('Finish ›');
  expect(div.textContent).toContain('3 sets done');
  await click('Save workout');
  const payload = onSave.mock.calls[0][0];
  expect(payload.session_name).toBe('Lift A');
  expect(payload.exercises.map(e => [e.name, e.reps, e.weight])).toEqual([['Barbell Squat', '7,7', 115], ['Bench Press', '6', 65]]);
  expect(payload.exercises[0].target).toEqual({ weight: 115, reps: 7, min: 6, max: 8 });
});

test('two missed sessions in a row offer a 10% drop that can be accepted', async () => {
  const miss = (id, date) => ({ id, session_name: 'Lift A', logged_at: date, exercises: [{ name: 'Bench Press', sets: 3, weight: 100, set_details: [{ reps: 6, weight: 100 }, { reps: 5, weight: 100 }, { reps: 5, weight: 100 }] }] });
  const history = [miss(1, '2026-12-07T18:00:00Z'), miss(2, '2026-12-14T18:00:00Z')];
  await flush(() => root.render(<Harness history={history}/>));
  await click('Next exercise ›');
  expect(div.textContent).toContain('Drop 10% to 90 lb');
  await click('Drop to 90');
  expect(div.querySelector('[aria-label="Today\'s weight"] strong').textContent).toBe('90');
  expect(div.textContent).not.toContain('Drop 10%');
});

test('the plan card is a browsable preview until the shoulder is cleared', async () => {
  const start = jest.fn();
  await flush(() => root.render(<LiftPlanCard history={legacy} shoulderCleared={false} onStart={start}/>));
  expect(div.textContent).toContain('Locked until your shoulder is cleared');
  expect(btn('Start Workout A')).toBeUndefined();
  await click('Workout B · Friday');
  expect(div.textContent).toContain('Romanian Deadlift');
  expect(div.textContent).toContain('Swap: Overhead Press (available once your shoulder is cleared)');
  await flush(() => root.render(<LiftPlanCard history={legacy} shoulderCleared onStart={start}/>));
  const box = [...div.querySelectorAll('label')].find(l => l.textContent.includes('Calf Raise'));
  await flush(() => box.querySelector('input').click());
  await click('Start Workout B');
  expect(start).toHaveBeenCalledWith('B', { finishers: { calf: true } });
});

test('rest timer counts down, can be adjusted and closes itself at zero', async () => {
  jest.useFakeTimers();
  const close = jest.fn(), adjust = jest.fn();
  await flush(() => root.render(<LiftRestTimer seconds={90} startedAt={Date.now()} onClose={close} onAdjust={adjust}/>));
  expect(div.textContent).toContain('1:30');
  await click('15 seconds more'); expect(adjust).toHaveBeenCalledWith(15);
  await act(async () => { jest.advanceTimersByTime(91000); });
  expect(div.textContent).toContain('Go');
  await act(async () => { jest.advanceTimersByTime(3000); });
  expect(close).toHaveBeenCalled();
  jest.useRealTimers();
});
