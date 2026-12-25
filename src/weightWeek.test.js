import { inRange, RANGES, dailyWeights } from './weightHistory';

test('1W runs from the same weekday last week to today, at any time of day', () => {
  const log = Array.from({ length: 20 }, (_, i) => ({ weight: 215 - i / 4, logged_at: new Date(2026, 11, 5 + i, 8).toISOString() }));
  const week = RANGES.find(r => r.id === '1w');
  for (const hour of [0, 9, 13, 23]) {
    const days = inRange(dailyWeights(log), week, new Date(2026, 11, 24, hour, 30).getTime()).map(p => new Date(p.t).getDate());
    expect(days).toEqual([17, 18, 19, 20, 21, 22, 23, 24]);
  }
});
