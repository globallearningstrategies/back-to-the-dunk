import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { normalizeAll, engineModel, startOfWeek } from './model';
import { engineSplit, weekBalance, balanceVerdict, zone2HeartRate, zone2GoalOf, ZoneTwoCard } from './aerobic';

const now = new Date('2026-12-09T20:00:00'); // Wednesday
const walk = (id, date, mins, pace = 'brisk') => ({ id, session_name: 'Treadmill Walk', logged_at: date, exercises: [{ duration: mins, pace }] });
const cardio = (id, type, date, mins, rpe = 8) => ({ id, workout_type: type, completed_at: date, duration_min: mins, rpe });

test('the Engine splits exactly into aerobic base and top end', () => {
  const all = normalizeAll([cardio('g', 'game', '2026-12-03T19:00:00', 44)], [walk(1, '2026-12-01T09:00:00', 45), walk(2, '2026-12-07T09:00:00', 60), walk(3, '2026-12-08T09:00:00', 30, 'easy')]);
  const s = engineSplit(all, now);
  expect(s.base + s.top).toBeCloseTo(engineModel(all, now).score, 6);
  expect(s.baseShare).toBeGreaterThan(0.4);
});

test('weekly balance counts zone 2, easy and hard minutes for Mon–Sun', () => {
  const all = normalizeAll([cardio('t', 'tabata', '2026-12-08T08:00:00', 4), cardio('old', 'game', '2026-12-04T19:00:00', 44)],
    [walk(1, '2026-12-07T09:00:00', 45), walk(2, '2026-12-08T12:00:00', 20, 'easy')]);
  const b = weekBalance(all, startOfWeek(now), now);
  expect(b).toMatchObject({ zone2: 45, easy: 65, hard: 4 });
  expect(b.easyShare).toBeCloseTo(65 / 69);
  expect(balanceVerdict(b).text).toContain('80/20');
  expect(balanceVerdict({ total: 100, easy: 40, hard: 60, easyShare: 0.4 }).text).toContain('Mostly hard work');
  expect(balanceVerdict({ total: 0 }).tone).toBe('neutral');
});

test('zone 2 heart rate comes from age, and the goal has sensible bounds', () => {
  expect(zone2HeartRate(47)).toEqual({ max: 175, low: 105, high: 123 });
  expect(zone2HeartRate(null)).toBeNull();
  expect(zone2GoalOf({})).toBe(150);
  expect(zone2GoalOf({ zone2Goal: 200 })).toBe(200);
  expect(zone2GoalOf({ zone2Goal: 5 })).toBe(30);
});

test('the zone 2 card shows minutes against the goal, the 80/20 split and the heart-rate range', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers({ now });
  const div = document.createElement('div'); document.body.appendChild(div); const root = createRoot(div);
  const all = normalizeAll([cardio('t', 'tabata', '2026-12-08T08:00:00', 20)], [walk(1, '2026-12-07T09:00:00', 60), walk(2, '2026-12-09T07:00:00', 30)]);
  const log = jest.fn();
  await act(async () => root.render(<ZoneTwoCard all={all} preferences={{ zone2Goal: 180 }} age={47} onLog={log}/>));
  expect(div.textContent).toContain('90 / 180 min zone 2');
  expect(div.textContent).toContain('82% easy · 18% hard');
  expect(div.textContent).toContain('Right on 80/20');
  expect(div.textContent).toContain('105–123 bpm');
  expect(div.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('90');
  await act(async () => [...div.querySelectorAll('button')].find(b => b.textContent === 'Log zone 2').click());
  expect(log).toHaveBeenCalled();
  await act(async () => root.unmount()); div.remove(); jest.useRealTimers();
});
