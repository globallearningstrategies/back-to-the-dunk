import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { LevelCard, StrengthProgress, DunkMeter } from './liftGame';
import { TodayPlanCard, WeekPlan } from './weekPlan';

let root, div;
const flush = async fn => act(async () => { if (fn) fn(); await Promise.resolve(); });
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; div = document.createElement('div'); document.body.appendChild(div); root = createRoot(div); });
afterEach(async () => { await flush(() => root.unmount()); div.remove(); });
const lift = (id, w, date, list) => ({ id, session_name: `Lift ${w}`, logged_at: date, exercises: list.map(([name, weight, reps]) => ({ name, sets: reps.length, weight, set_details: reps.map(r => ({ reps: r, weight })) })) });
const h = [lift(1, 'A', '2026-12-07T18:00:00', [['Barbell Squat', 125, [8, 8, 8]], ['Bench Press', 95, [8, 8, 8]]]), lift(2, 'A', '2026-12-14T18:00:00', [['Barbell Squat', 135, [6, 6, 6]], ['Bench Press', 100, [6, 6, 6]]])];

test('level card shows level, XP bar and streak', async () => {
  await flush(() => root.render(<LevelCard history={h}/>));
  expect(div.textContent).toMatch(/Level \d/);
  expect(div.querySelector('[role="progressbar"]')).toBeTruthy();
  expect(div.textContent).toContain('active week');
});

test('strength progress charts the top set per exercise and weekly volume', async () => {
  await flush(() => root.render(<StrengthProgress history={h}/>));
  expect(div.querySelector('[aria-label="Strength score"]').textContent).toContain('2 PRs so far');
  expect(div.querySelector('svg.sc-line').getAttribute('aria-label')).toContain('125 to 135 lb');
  await flush(() => [...div.querySelectorAll('.engine-chip')].find(b => b.textContent === 'Bench Press').click());
  expect(div.querySelector('svg.sc-line').getAttribute('aria-label')).toContain('95 to 100 lb');
  expect(div.querySelector('[aria-label="Weekly volume"]')).toBeTruthy();
});

test('road to the dunk: milestones are ticked off by hand', async () => {
  const stage = jest.fn();
  await flush(() => root.render(<DunkMeter stages={{ grab: '2027-01-01' }} onStage={stage}/>));
  expect(div.querySelector('h2').textContent).toBe('Next: dunk a tennis ball');
  expect(div.querySelector('[role="meter"]').getAttribute('aria-valuenow')).toBe('50');
  expect(div.querySelectorAll('.done-list [data-done]')).toHaveLength(3);
  await flush(() => div.querySelector('[aria-label="I did it: Dunk a tennis ball"]').click());
  expect(stage).toHaveBeenCalledWith('tennis', true);
});

test('Today shows the next session in full; the week shows the queue, not fixed days', async () => {
  const start = jest.fn();
  const monday = new Date('2026-12-21T09:00:00');
  await flush(() => root.render(<TodayPlanCard history={[]} cardioSessions={[]} gameDows={[4]} onStartLift={start} now={monday}/>));
  expect(div.querySelector('h2').textContent).toBe('Legs A · quad focus');
  expect(div.textContent).toContain('Hack Squat · 4 × 6–10');
  expect(div.textContent).toContain('50 lb plates · first time, light start');
  expect(div.textContent).toContain('Bulgarian Split Squat · 2 × 8/side');
  await flush(() => [...div.querySelectorAll('button')].find(b => b.textContent === 'Wiped').click());
  expect(div.textContent).toContain('45 lb plates');
  await flush(() => [...div.querySelectorAll('button')].find(b => b.textContent === 'Start Legs A').click());
  expect(start).toHaveBeenCalledWith('legsA', { readiness: 'wiped' });
  // Wednesday before a Thursday game: Upper, with the reason.
  await flush(() => root.render(<TodayPlanCard key="wed" history={[]} cardioSessions={[]} gameDows={[4]} onStartLift={start} now={new Date('2026-12-23T09:00:00')}/>));
  expect(div.textContent).toContain('Game tomorrow — legs stay fresh.');
  expect(div.querySelector('h2').textContent).toBe('Upper Body · compounds first');
  await flush(() => root.render(<WeekPlan history={[]} cardioSessions={[]} gameDows={[4]} pickupDows={[2]} onStartLift={start} now={monday}/>));
  expect([...div.querySelectorAll('.week-queue li strong')].map(n => n.textContent)).toEqual(['Legs A', 'Upper Body', 'Legs B', 'Upper Body']);
  expect(div.textContent).toContain('Nothing is missed');
  expect(div.textContent).toContain('Pickup day');
  expect(div.textContent).toContain('Game day');
});
