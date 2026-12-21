import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { dailyWeights, withTrend, inRange, rangeStats, yearSummary, RANGES, WeightHistoryChart, YearByYear } from './weightHistory';

const at = (d, h = 7) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
const log = [
  { id: 1, weight: 242.2, logged_at: at('2019-10-17', 6) }, { id: 2, weight: 205.9, logged_at: at('2019-10-17', 18) },
  { id: 3, weight: 240, logged_at: at('2019-10-18') }, { id: 4, weight: 253.7, logged_at: at('2020-06-28') },
  { id: 5, weight: 230, logged_at: at('2025-04-01') }, { id: 6, weight: 216.2, logged_at: at('2026-12-17') }, { id: 7, weight: 211.9, logged_at: at('2026-12-21') },
];

test('one point per day (the morning weigh-in) and a smoothed trend that bridges gaps', () => {
  const days = dailyWeights(log);
  expect(days.map(d => d.w)).toEqual([242.2, 240, 253.7, 230, 216.2, 211.9]);   // the 205.9 evening misread is dropped
  const t = withTrend(days);
  expect(t[0].trend).toBe(242.2);
  expect(t[1].trend).toBeCloseTo(242.2 + 0.1 * (240 - 242.2));
  expect(t[2].trend).toBeGreaterThan(250);                                     // long gap → catches up rather than lagging
  expect(t[5].trend).toBeLessThan(t[4].trend);
});

test('ranges, stats and the year-by-year summary', () => {
  const pts = withTrend(dailyWeights(log));
  const now = new Date('2026-12-21T12:00:00').getTime();
  expect(inRange(pts, RANGES.find(r => r.id === '1m'), now).map(p => p.w)).toEqual([216.2, 211.9]);
  expect(inRange(pts, RANGES.find(r => r.id === 'all'), now)).toHaveLength(6);
  const s = rangeStats(pts);
  expect(s.lo.w).toBe(211.9); expect(s.hi.w).toBe(253.7); expect(s.change).toBeLessThan(0);
  const years = yearSummary(pts);
  expect(years.map(y => y.year)).toEqual([2026, 2025, 2020, 2019]);
  expect(years[0]).toMatchObject({ count: 2, low: 211.9 });
});

test('the chart switches ranges, keeps the goal line in view and shows the latest reading', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const div = document.createElement('div'); document.body.appendChild(div); const root = createRoot(div);
  await act(async () => root.render(<><WeightHistoryChart log={log} goal={200} defaultRange="all" now={new Date('2026-12-21T12:00:00').getTime()}/><YearByYear log={log}/></>));
  expect(div.textContent).toContain('211.9 lb');
  expect(div.textContent).toContain('(latest)');
  expect(div.querySelector('svg.wh-chart').getAttribute('aria-label')).toContain('low 211.9, high 253.7');
  expect(div.querySelector('.wh-goal-label').textContent).toBe('Goal 200');   // the goal line is always kept in view
  await act(async () => [...div.querySelectorAll('.engine-chip')].find(b => b.textContent === '1M').click());
  expect(div.querySelectorAll('.wh-dot')).toHaveLength(2);
  expect(div.querySelector('[aria-label="Year by year"]').textContent).toContain('2019');
  await act(async () => root.unmount()); div.remove();
});

test('estimated history fills only time before real weigh-ins and is flagged', () => {
  const { historySeries, yearSummary, rangeStats } = require('./weightHistory');
  const log = [{ weight: 240, logged_at: '2019-10-17T11:00:00Z' }, { weight: 238, logged_at: '2019-10-20T11:00:00Z' }];
  const est = { points: [['2017-02-10', 243], ['2018-06-01', 241], ['2019-11-01', 999]] };
  const s = historySeries(log, est);
  expect(s.filter(p => p.est).map(p => p.w)).toEqual([243, 241]);
  expect(s[s.length - 1].est).toBeUndefined();
  const years = yearSummary(s);
  expect(years.find(y => y.year === 2017)).toMatchObject({ estimated: true, count: 0 });
  expect(years.find(y => y.year === 2019)).toMatchObject({ estimated: false, count: 2 });
  const st = rangeStats(s);
  expect(st.hi.w).toBe(240); expect(st.count).toBe(2); expect(st.estimated).toBe(true);
  expect(historySeries(log, null)).toHaveLength(2);
});
