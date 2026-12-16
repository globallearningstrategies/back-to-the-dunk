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
  expect(div.textContent).toContain('week streak');
});

test('strength progress charts the top set per exercise and weekly volume', async () => {
  await flush(() => root.render(<StrengthProgress history={h}/>));
  expect(div.querySelector('[aria-label="Strength score"]').textContent).toContain('2 PRs so far');
  expect(div.querySelector('svg.sc-line').getAttribute('aria-label')).toContain('125 to 135 lb');
  await flush(() => [...div.querySelectorAll('.engine-chip')].find(b => b.textContent === 'Bench Press').click());
  expect(div.querySelector('svg.sc-line').getAttribute('aria-label')).toContain('95 to 100 lb');
  expect(div.querySelector('[aria-label="Weekly volume"]')).toBeTruthy();
});

test('dunk meter fills from squat strength and bodyweight, and asks for a weekly weigh-in', async () => {
  const log = jest.fn();
  await flush(() => root.render(<DunkMeter history={h} weightLog={[{ weight: 214, logged_at: '2026-11-01T08:00:00Z' }]} body={{ startWeight: 225, goalWeight: 200 }} onLogWeight={log}/>));
  expect(div.querySelector('[role="meter"]')).toBeTruthy();
  await flush(() => [...div.querySelectorAll('button')].find(b => b.textContent.startsWith('Log this week')).click());
  expect(log).toHaveBeenCalled();
});

test('Today and the week follow the fixed schedule', async () => {
  const start = jest.fn();
  const monday = new Date('2026-12-21T09:00:00');
  await flush(() => root.render(<TodayPlanCard history={h} cardioSessions={[]} shoulderCleared onStartLift={start} now={monday}/>));
  expect(div.textContent).toContain('Workout A');
  expect(div.textContent).toContain('First up: Barbell Squat 135 lb × 7');
  await flush(() => [...div.querySelectorAll('button')].find(b => b.textContent === 'Start Workout A').click());
  expect(start).toHaveBeenCalledWith('A');
  await flush(() => root.render(<TodayPlanCard history={h} cardioSessions={[]} shoulderCleared={false} onStartLift={start} onBrowse={() => {}} now={monday}/>));
  expect(div.textContent).toContain('Lifting starts once your shoulder is cleared');
  await flush(() => root.render(<WeekPlan history={h} cardioSessions={[]} shoulderCleared onStartLift={start} now={monday}/>));
  const rows = [...div.querySelectorAll('.week-row strong:first-child')].map(n => n.textContent);
  expect(rows).toEqual(['Lift A', 'Basketball', 'Rest or easy walk', 'Basketball', 'Lift B', 'Shabbat', 'Family / light']);
});
