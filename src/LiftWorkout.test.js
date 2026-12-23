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
  const coach = () => div.querySelector('[aria-label="Coach says"]').textContent;
  expect(coach()).toContain('Warm-up 1 of 2: 8 easy reps at 25 lb plates');
  expect(coach()).toContain('Plates on each side: 10 + 2.5');
  expect(div.querySelector('svg.xa[aria-label="How to do Hack Squat"]')).toBeTruthy();
  expect(div.textContent).toContain('Look for: The hack squat');
  expect(div.querySelector('details.coach-how').open).toBe(true);           // first time: how-to open
  await click('Done warm-up 1');
  expect(coach()).toContain('Warm-up 2 of 2: 4 easy reps at 40 lb plates');
  await click('Done warm-up 2');
  expect(coach()).toContain('Set 1 of 4: 6 reps at 50 lb plates');
  expect(coach()).toContain('Plates on each side: 25');
  expect(div.textContent).toContain('Each side: 25');                   // plates on the sled, no bar
  await click('Done set 1');
  expect(onRest).toHaveBeenCalledWith(150);
  expect(coach()).toContain('Set 2 of 4: 6 reps');
  expect(coach()).toContain('Rest 2.5 min first');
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
  expect(div.querySelector('[aria-label="Coach says"]').textContent).toContain('All sets done! How did that feel?');
  await click('Easy');
  expect(div.querySelector('[aria-label="Coach says"]').textContent).toContain('Next up: Dumbbell Romanian Deadlift');
  expect(div.querySelector('[aria-label="Coach says"]').textContent).toContain('Look for: A pair of dumbbells');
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

test('every plan exercise has a drawing, a "look for" line and a how-to; load hints say exactly what to grab', () => {
  const { EXERCISES } = require('./lifting');
  const { DRAWINGS, solve } = require('./exerciseArt');
  const { GUIDE } = require('./coachGuide');
  const { loadHint } = require('./LiftWorkout');
  for (const id of Object.keys(EXERCISES)) {
    expect([id, !!DRAWINGS[id], !!GUIDE[id]]).toEqual([id, true, true]);
    const j = solve(DRAWINGS[id].A);
    expect(Object.values(j).flat().every(n => typeof n !== 'number' || Number.isFinite(n))).toBe(true);
  }
  const { machineTotal } = require('./LiftWorkout');
  expect(machineTotal(EXERCISES.leverchest, 45)).toBe('45 lb plates + 36 lb machine = 81 lb total');
  expect(machineTotal(EXERCISES.leverchest, 0)).toBe('0 lb plates + 36 lb machine = 36 lb total');
  expect(machineTotal(EXERCISES.hack, 50)).toBe(null);
  expect(loadHint(EXERCISES.bench, 135)).toBe('Each side: 45.');
  expect(loadHint(EXERCISES.dbbench, 35)).toBe('Grab two 35 lb dumbbells.');
  expect(loadHint(EXERCISES.dbrow, 40)).toBe('Grab one 40 lb dumbbell.');
  expect(loadHint(EXERCISES.lat, 100)).toBe('Set the pin at 100 lb.');
  expect(loadHint(EXERCISES.hack, 90)).toBe('Plates on each side: 45.');
  expect(loadHint(EXERCISES.pullup, 0)).toBe('Just your bodyweight.');
});

test('floating timer video lines up with the rest that is left', () => {
  const { positionFor, ZERO_AT } = require('./floatTimer');
  const now = 1e12;
  expect(positionFor(now + 90000, now)).toBe(ZERO_AT - 90);
  expect(positionFor(now, now)).toBe(ZERO_AT);
  expect(positionFor(now - 60000, now)).toBe(ZERO_AT + 19);
  expect(positionFor(now + 3600000, now)).toBe(0);
});

test("the rest push is saved, then cancelled, in order, and never throws offline", async () => {
  jest.resetModules();
  const calls = [];
  jest.doMock('./data/client', () => ({ supabase: { from: () => ({
    upsert: async row => { await Promise.resolve(); calls.push(['save', row.user_id, row.ends_at, row.sent]); },
    delete: () => ({ eq: async (c, id) => { calls.push(['cancel', id]); throw new Error('offline'); } }),
  }) } }));
  const { scheduleRestPush, cancelRestPush } = require('./restPush');
  scheduleRestPush('u1', 0); await cancelRestPush('u1'); await scheduleRestPush('u1', 1000);
  expect(calls).toEqual([['save', 'u1', '1970-01-01T00:00:00.000Z', false], ['cancel', 'u1'], ['save', 'u1', '1970-01-01T00:00:01.000Z', false]]);
});

test('the weight buttons move by 5 lb even on machines that progress by 10', async () => {
  const flow = startFlow('upper', [], { choice: { press: 'leverchest' }, readiness: 'wiped' });
  const setFlow = jest.fn();
  await flush(() => root.render(<LiftWorkout draft={{ flow, setFlow }} history={[]} onSave={jest.fn()} onExit={jest.fn()}/>));
  await flush(() => div.querySelector('[aria-label="Today\'s weight down"]').click());
  expect(flow.entries.leverchest.weight).toBe(45);
  expect(setFlow.mock.calls.pop()[0].entries.leverchest.weight).toBe(40);
});

test('on an iPhone Home Screen app the rest timer offers the iPhone timer: setup first, then one tap', async () => {
  Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
  localStorage.removeItem('bttd:phone-timer-ready');
  const setup = jest.fn(), t = Date.now();
  const timer = k => <LiftRestTimer key={k} seconds={90} startedAt={t} onClose={jest.fn()} onAdjust={jest.fn()} onPhoneSetup={setup}/>;
  await flush(() => root.render(timer('a')));
  expect(div.textContent).not.toContain('Float over other apps');
  await click('See timer in other apps'); expect(setup).toHaveBeenCalled();
  localStorage.setItem('bttd:phone-timer-ready', '1');
  await flush(() => root.render(timer('b')));
  expect(div.querySelector('a.lift-rest-float').getAttribute('href')).toMatch(/^shortcuts:\/\/run-shortcut\?name=Rest%20Timer&input=text&text=(90|89)$/);
  localStorage.removeItem('bttd:phone-timer-ready'); delete window.navigator.standalone;
});

test('a machine swapped in mid-workout is proposed next time, continuing from the last weight', () => {
  const { workoutPayload, sessionExercises, prescribe, exerciseHistory, EXERCISES } = require('./lifting');
  const flow = startFlow('upper', [], { choice: { press: 'leverchest' }, readiness: 'wiped' });
  expect(flow.entries.leverchest.weight).toBe(45);
  const done = reps => [reps, reps, reps].map(r => ({ reps: r, weight: 40, done: true }));
  const save = (sessionId, slot, id, reps, rating, when) => ({ id: when, ...workoutPayload(sessionId, [{ def: EXERCISES[id], slot, rating, sets: done(reps) }], new Date(when)) });
  const upper = save('upper', 'press', 'leverchest', 8, 'right', '2026-12-23T15:40:00Z');
  const legs = save('legsB', 'hinge', 'rdl', 8, 'right', '2026-12-25T15:00:00Z');
  const history = [legs, upper];
  expect(sessionExercises('upper', { history })[0].def.id).toBe('leverchest');
  const next = startFlow('upper', history);
  expect(next.choice.press).toBe('leverchest');
  expect(next.entries.leverchest).toMatchObject({ weight: 40, firstTime: false });
  expect(next.entries.leverchest.sets.map(s => s.reps)).toEqual([9, 9, 9]);
  const p = r => prescribe(EXERCISES.leverchest, exerciseHistory([save('upper', 'press', 'leverchest', 8, r, '2026-12-23T15:40:00Z')], EXERCISES.leverchest));
  expect([p('easy').weight, p('right').weight, p('hard').weight]).toEqual([60, 40, 30]);
});

test('a deload session is lighter and shorter, skips the effort rating, and is saved as a deload', async () => {
  const onSave = jest.fn();
  const deload = { active: true, reason: 'You’ve trained 6 weeks since your last break.' };
  const start = jest.fn(), skip = jest.fn();
  await flush(() => root.render(<LiftPlanCard history={[]} nextSession="upper" deload={deload} onSkipDeload={skip} onStart={start}/>));
  expect(div.textContent).toContain('Deload week');
  expect(div.textContent).not.toContain('Optional finishers');
  await click('Not this week, train normally'); expect(skip).toHaveBeenCalled();
  await click('Start Upper Body'); expect(start.mock.calls[0][1].readiness).toBe('deload');
  const history = [benchDay(1, '2026-12-07T18:00:00Z', [6, 6, 6, 6])];
  await flush(() => root.render(<Harness key="d" history={history} session="upper" options={{ readiness: 'deload' }} onSave={onSave}/>));
  expect(div.querySelector('[aria-label="Today\'s weight"] strong').textContent).toBe('80');
  expect(div.querySelectorAll('.lift-set')).toHaveLength(2);
  expect(div.textContent).toContain('Upper Body · deload');
});
