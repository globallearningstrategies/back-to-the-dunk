import { deloadStatus, PLAN_SESSION, SESSIONS } from './lifting';
import { deloadDue, PLAN_NAMES } from '../supabase/functions/deload-reminder/deload';

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('the deload notification and the app always agree on whether a deload is due', () => {
  expect([...PLAN_NAMES].sort()).toEqual([...Object.values(SESSIONS).map(s => s.name), PLAN_SESSION.A, PLAN_SESSION.B].sort());
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const now = new Date(2027, 1, 1, 9); // Monday
  const seen = { true: 0, false: 0 };
  for (let run = 0; run < 400; run++) {
    const history = [];
    for (let i = 0; i <= 9; i++) {
      const n = rnd() < 0.06 ? 0 : rnd() < 0.15 ? 1 : 3, deload = rnd() < 0.04, rough = rnd() < 0.4;
      for (let k = 0; k < n; k++) history.push({ id: `${i}-${k}`, session_name: ['Legs A', 'Upper Body', 'Legs B'][k], logged_at: new Date(2027, 1, 1 - 7 * i + k * 2, 12).toISOString(),
        exercises: [{ name: 'Hack Squat', weight: 100, set_details: [{ reps: rough && rnd() < 0.5 ? 4 : 8, weight: 100 }], target: { min: 6, max: 10 }, ...(rough && rnd() < 0.4 ? { rating: 'hard' } : {}), ...(deload ? { deload: true } : {}) }] });
    }
    const state = rnd() < 0.1 ? { off: '2027-02-01' } : rnd() < 0.1 ? { on: '2027-02-01' } : rnd() < 0.1 ? { off: '2027-01-25' } : null;
    const app = deloadStatus(history, state, now);
    const server = deloadDue(history.map(w => ({ ...w, day: ymd(new Date(w.logged_at)) })), state, ymd(now));
    expect([server.active, server.weeks]).toEqual([app.active, app.weeks]);
    seen[app.active]++;
  }
  expect(Math.min(seen.true, seen.false)).toBeGreaterThan(30);
});
