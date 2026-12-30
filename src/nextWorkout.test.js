import { nextWorkout } from './lifting';

const lift = (session_name, day) => ({ id: day, session_name, logged_at: new Date(`${day}T10:00:00`).toISOString(), exercises: [] });
const base = { gameDows: [4], pickupDows: [2], restDows: [6] };
const ymd = d => `${d.getMonth() + 1}/${d.getDate()}`;

test('after Wednesday upper: game, recover, rest, then legs on Sunday', () => {
  const history = [lift('Legs B', '2026-12-28'), lift('Upper Body', '2026-12-30')];
  const n = nextWorkout({ ...base, history, now: new Date('2026-12-30T13:24:00') });
  expect([ymd(n.date), n.session]).toEqual(['1/3', 'legsA']);
  expect(n.before.map(b => b.why || b.kind)).toEqual(['game', 'postgame', 'rest']);
});
test('after Monday legs: skips pickup Tuesday, upper on Wednesday', () => {
  const n = nextWorkout({ ...base, history: [lift('Upper Body', '2026-12-23'), lift('Legs B', '2026-12-28')], now: new Date('2026-12-28T12:00:00') });
  expect([ymd(n.date), n.session, n.before.map(b => b.kind)]).toEqual(['12/30', 'upper', ['pickup']]);
});
test('no games: legs can be tomorrow; a full week pushes the lift to Monday', () => {
  const history = [lift('Legs B', '2026-12-28'), lift('Upper Body', '2026-12-30')];
  const open = { gameDows: [], pickupDows: [], restDows: [] }, now = new Date('2026-12-30T13:00:00');
  expect(ymd(nextWorkout({ ...open, history, now }).date)).toBe('12/31');
  const cardioSessions = [28, 29].map(d => ({ id: d, workout_type: 'game', completed_at: new Date(`2026-12-${d}T20:00:00`).toISOString() }));
  expect(ymd(nextWorkout({ ...open, history, cardioSessions, now }).date)).toBe('1/4');
});
