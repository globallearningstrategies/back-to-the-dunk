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
const benchDay = (id, date, reps, weight = 100) => ({ id, session_name: 'Upper Body', logged_at: date, exercises: [{ name: 'Bench Press', slot: 'press', sets: reps.length, weight, set_details: reps.map(r => ({ reps: r, weight })) }] });

function Harness({ history = legacy, onSave = jest.fn(), onRest = jest.fn(), session = 'legsA', options }) {
  const [flow, setFlow] = useState(() => startFlow(session, history, options));
  return <LiftWorkout draft={{ flow, setFlow }} history={history} onSave={onSave} onRest={onRest} onExit={() => {}} busy={false}/>;
}

test('Legs A opens on the hack squat with a light start, the warm-up ramp, its own rest and swaps inside the slot', async () => {
  const onRest = jest.fn();
  await flush(() => root.render(<Harness onRest={onRest}/>));
  expect(div.querySelector('.lift-name').textContent).toBe('Hack Squat');
  expect(div.textContent).toContain('4 sets × 6–10 reps · rest 2.5 min');
  expect(div.textContent).toContain('Leave 1–2 reps in the tank.');
  const rx = div.querySelector('[aria-label="Today\'s prescription"]').textContent;
  expect(rx).toContain('First time on this exercise');
  expect(rx).toContain('Today: 50 lb plates × 6 — a light start');
  expect(div.textContent).toContain('Warm up first: 8 × 25 lb plates, then 4 × 40 lb plates');
  expect(div.textContent).toContain('Each side: 25');                   // plates on the sled, no bar
  await click('Done set 1');
  expect(onRest).toHaveBeenCalledWith(150);
  // Swap to the leg press: its own light start; the slot order is unchanged.
  await click('Leg Press');
  expect(div.querySelector('.lift-name').textContent).toBe('Leg Press');
  expect(div.textContent).toContain('Today: 90 lb plates × 8');
  const chips = [...div.querySelectorAll('[aria-label="Swap within this slot"] button')].map(b => b.textContent);
  expect(chips).toEqual(['Hack Squat', 'Leg Press', 'Safety-Bar Squat', 'Smith Machine Squat', 'Bulgarian Split Squat', 'Barbell Squat']);
  expect(chips).not.toContain('Romanian Deadlift');
});

test('first-time exercises ask for an effort rating, and the saved session keeps slot, rating and only finished sets', async () => {
  const onSave = jest.fn();
  await flush(() => root.render(<Harness onSave={onSave}/>));
  expect(div.querySelector('[aria-label="How did the top set feel"]')).toBeNull();
  for (const n of [1, 2, 3, 4]) await click(`Done set ${n}`);
  expect(div.textContent).toContain('How did that last set feel?');
  await click('Easy');
  await click('Next exercise ›');
  expect(div.querySelector('.lift-name').textContent).toBe('Dumbbell Romanian Deadlift');
  await click('Done set 1');
  await click('Next exercise ›'); await click('Next exercise ›'); await click('Next exercise ›'); await click('Finish ›');
  expect(div.textContent).toContain('5 sets done');
  await click('Save workout');
  const payload = onSave.mock.calls[0][0];
  expect(payload.session_name).toBe('Legs A');
  expect(payload.exercises.map(e => [e.name, e.slot, e.reps, e.weight, e.rating])).toEqual([['Hack Squat', 'squat', '6,6,6,6', 50, 'easy'], ['Dumbbell Romanian Deadlift', 'hinge', '8', 30, undefined]]);
});

test('two missed sessions drop the load 10% automatically; Wiped takes ~10% off and skips finishers', async () => {
  const history = [benchDay(1, '2026-12-07T18:00:00Z', [5, 4, 4, 4]), benchDay(2, '2026-12-14T18:00:00Z', [5, 5, 4, 4])];
  await flush(() => root.render(<Harness history={history} session="upper"/>));
  expect(div.querySelector('.lift-name').textContent).toBe('Bench Press');
  expect(div.textContent).toContain('Last time: 100 lb × 5, 5, 4, 4');
  expect(div.textContent).toContain('down 10% to rebuild');
  expect(div.querySelector('[aria-label="Today\'s weight"] strong').textContent).toBe('90');
  await flush(() => root.render(<Harness key="w" history={history} session="upper" options={{ readiness: 'wiped', finishers: ['curl'] }}/>));
  expect(div.querySelector('[aria-label="Today\'s weight"] strong').textContent).toBe('80');
  expect(div.textContent).toContain('wiped −10%');
  expect(div.querySelectorAll('.lift-dots span')).toHaveLength(4);
});

test('the Train card starts the next session with chosen options, readiness and at most two finishers', async () => {
  const start = jest.fn();
  await flush(() => root.render(<LiftPlanCard history={legacy} nextSession="upper" onStart={start}/>));
  expect(btn('Upper Body · next').getAttribute('aria-pressed')).toBe('true');
  expect(div.textContent).toContain('Pair each push with the pull after it');
  await flush(() => { const sel = div.querySelector('select[aria-label="Press option"]'); sel.value = 'dbbench'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(div.textContent).toContain('Dumbbell Bench Press');
  for (const name of ['Dumbbell Curl', 'Lateral Raise', 'Face Pull']) {
    const box = [...div.querySelectorAll('label')].find(l => l.textContent.includes(name));
    await flush(() => box.querySelector('input').click());
  }
  await click('Fresh');
  await click('Start Upper Body');
  expect(start).toHaveBeenCalledWith('upper', { readiness: 'fresh', choice: { press: 'dbbench' }, finishers: ['lateral', 'facepull'] });
  await click('Legs A');
  expect(div.textContent).toContain('Legs A · quad focus');
  expect(div.textContent).not.toContain('Optional finishers');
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
