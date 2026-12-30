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
test('no games: legs can be tomorrow; after four lifts the next one is Monday', () => {
  const history = [lift('Legs B', '2026-12-28'), lift('Upper Body', '2026-12-30')];
  const open = { gameDows: [], pickupDows: [], restDows: [] };
  expect(ymd(nextWorkout({ ...open, history, now: new Date('2026-12-30T13:00:00') }).date)).toBe('12/31');
  const four = [...history, lift('Legs A', '2026-12-31'), lift('Upper Body', '2027-01-01')];
  expect(ymd(nextWorkout({ ...open, history: four, now: new Date('2027-01-01T13:00:00') }).date)).toBe('1/4');
});
const run = (config, games, weeks = 8) => {
  let now = new Date('2026-12-30T13:00:00');
  const history = [lift('Legs B', '2026-12-28'), lift('Upper Body', '2026-12-30')], out = [];
  const cardioFor = until => { const c = []; for (let d = new Date('2026-12-28T20:00:00'); d < until; d.setDate(d.getDate() + 1)) if (games.includes(d.getDay())) c.push({ workout_type: 'game', completed_at: new Date(d).toISOString() }); return c; };
  for (;;) {
    const n = nextWorkout({ ...config, history, cardioSessions: cardioFor(now), now });
    if (n.date > new Date(2027, 0, 4 + 7 * (weeks - 1))) break;
    now = n.date; const id = `${n.date.getFullYear()}-${String(n.date.getMonth() + 1).padStart(2, '0')}-${String(n.date.getDate()).padStart(2, '0')}`;
    history.push(lift({ legsA: 'Legs A', legsB: 'Legs B', upper: 'Upper Body' }[n.session], id)); out.push([n.date.getDay(), n.session, Math.floor((n.date - new Date(2027, 0, 4)) / 6048e5)]);
  }
  return out;
};
test('following the advice gives 3 to 4 lifts every week, with both sessions on the right days', () => {
  for (const [config, games] of [[base, [2, 4]], [base, [4]], [{ ...base, pickupDows: [] }, [4]], [{ gameDows: [], pickupDows: [], restDows: [6] }, []]]) {
    const out = run(config, games);
    for (let w = 0; w < 7; w++) expect(out.filter(x => x[2] === w).length).toBeGreaterThanOrEqual(3);
    for (let w = 0; w < 7; w++) expect(out.filter(x => x[2] === w).length).toBeLessThanOrEqual(4);
    for (const [dow, session] of out) { expect([...config.gameDows, ...config.pickupDows, 6]).not.toContain(dow); if (session !== 'upper' && config.gameDows.length) expect([2, 3, 4]).not.toContain(dow); }
  }
});
