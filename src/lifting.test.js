import { EXERCISES, SESSIONS, prescribe, exerciseHistory, progressionLine, personalRecords, prsForWorkout, liftXP, levelThreshold,
  liftStreak, liftBadges, strengthScore, dunkLevel, setDunkStage, weeklyVolume, topSetSeries, workoutPayload, setsOf, e1rm,
  sessionExercises, queueNext, upcoming, todayPlan, rememberedChoice, wipedLoad, rampSets, deloadStatus, deloadLoad, DEFAULT_GAME_DOWS } from './lifting';

// The owner's real history shape: old records without set_details.
const legacy = [
  { id: 22, session_name: 'A: Strength & Power', logged_at: '2026-04-29T10:25:53Z', exercises: [{ name: 'Barbell Squat', sets: 4, reps: 6, weight: 115 }] },
  { id: 26, session_name: 'C: Full Body Circuit', logged_at: '2026-05-03T15:56:52Z', exercises: [{ name: 'Dumbbell Row', sets: 3, reps: 12, weight: 20 }, { name: 'Overhead Press', sets: 3, reps: 10, weight: 45 }] },
  { id: 4, session_name: 'Treadmill Walk', logged_at: '2026-04-12T17:04:50Z', exercises: [{ name: '50 min', duration: 50 }] },
];
const S = { legsA: 'Legs A', upper: 'Upper Body', legsB: 'Legs B' };
const lift = (id, session, date, list) => ({ id, session_name: S[session] || session, logged_at: date,
  exercises: list.map(([name, weight, reps, extra]) => ({ name, sets: reps.length, weight, set_details: reps.map(r => ({ reps: r, weight })), ...(extra || {}) })) });
const p = (key, history, opts) => prescribe(EXERCISES[key], exerciseHistory(history, EXERCISES[key]), opts);

test('sessions are compound-first, swaps stay in their slot, and every barbell slot has a dumbbell or machine option', () => {
  const names = id => sessionExercises(id).map(x => x.def.name);
  expect(names('legsA')).toEqual(['Hack Squat', 'Dumbbell Romanian Deadlift', 'Bulgarian Split Squat', 'Leg Curl', 'Calf Raise']);
  expect(sessionExercises('legsA')[2].def.sets).toBe(2);                     // BSS 2 × 8/leg in Legs A
  expect(names('upper')).toEqual(['Bench Press', 'Chest-Supported Row', 'Overhead Press', 'Pull-Up']);
  expect(names('legsB')).toEqual(['Romanian Deadlift', 'Hip Thrust', 'Leg Curl', 'Back Extension', 'Seated Calf Raise']);
  for (const s of Object.values(SESSIONS)) {
    // The first two slots are compounds (never isolation finishers).
    expect(s.slots.slice(0, 2).every(sl => sl.options.every(id => !EXERCISES[id].finisher && !EXERCISES[id].accessory))).toBe(true);
    for (const sl of s.slots) if (sl.options.some(id => EXERCISES[id].kind === 'barbell')) expect(sl.options.some(id => EXERCISES[id].kind !== 'barbell')).toBe(true);
  }
  expect(Object.values(EXERCISES).every(d => d.rest > 0 && d.effort.startsWith('Leave 1–2 reps in the tank.'))).toBe(true);
  expect(EXERCISES.bench.effort).toContain('2–3 seconds');
  expect(Object.values(EXERCISES).some(d => /behind/i.test(d.name))).toBe(false);
  expect(EXERCISES.lat.note).toContain('never behind the neck');
  expect(sessionExercises('upper', { finishers: ['curl', 'lateral', 'facepull'] }).filter(x => x.finisher)).toHaveLength(2);
  expect(sessionExercises('legsA', { choice: { squat: 'legpress', hinge: 'bench' } }).map(x => x.def.id).slice(0, 2)).toEqual(['legpress', 'dbrdl']);
});

test('existing history carries into the new plan', () => {
  expect(setsOf(legacy[0].exercises[0])).toHaveLength(4);
  expect(p('squat', legacy)).toMatchObject({ weight: 115, reps: 7, rule: 'rep' });
  expect(progressionLine(EXERCISES.squat, p('squat', legacy))).toEqual({ last: 'Last time: 115 lb × 6, 6, 6, 6', today: 'Today: 115 lb × 7' });
  expect(p('row', legacy)).toMatchObject({ weight: 25, reps: 8, rule: 'add', fromAlias: true });
  expect(progressionLine(EXERCISES.row, p('row', legacy)).last).toBe('Last time (Dumbbell Row): 20 lb each × 12, 12, 12');
  expect(p('ohp', legacy)).toMatchObject({ weight: 50, reps: 5 });
});

test('load rules: light start + rating, +5 upper / +10 lower, micro-plates, repeat on a miss, −10% after two misses', () => {
  expect(p('hack', [])).toMatchObject({ firstTime: true, weight: 50, reps: 6, rule: 'start' });
  expect(progressionLine(EXERCISES.hack, p('hack', [])).today).toBe('Today: 50 lb plates × 6 — a light start');
  const first = (rating) => [lift(1, 'legsA', '2026-12-21T18:00:00', [['Hack Squat', 50, [6, 6, 6, 6], { rating }]])];
  expect(p('hack', first('easy'))).toMatchObject({ weight: 70, rule: 'easy' });
  expect(p('hack', first('hard'))).toMatchObject({ weight: 40, rule: 'hard' });
  expect(p('hack', first('right'))).toMatchObject({ weight: 50, reps: 7, rule: 'rep' });
  const top = [lift(1, 'upper', '2026-12-07T18:00:00', [['Bench Press', 100, [8, 8, 8, 8]]]), lift(2, 'legsA', '2026-12-08T18:00:00', [['Hack Squat', 90, [10, 10, 10, 10]]])];
  expect(p('bench', top)).toMatchObject({ weight: 105, reps: 5, rule: 'add' });
  expect(p('hack', top)).toMatchObject({ weight: 100, reps: 6, rule: 'add' });
  expect(p('bench', top, { micro: true })).toMatchObject({ weight: 102.5 });
  expect(p('hack', top, { micro: true })).toMatchObject({ weight: 95 });
  const miss1 = [lift(1, 'upper', '2026-12-07T18:00:00', [['Bench Press', 100, [5, 4, 4, 4]]])];
  expect(p('bench', miss1)).toMatchObject({ weight: 100, reps: 5, rule: 'hold' });
  const miss2 = [...miss1, lift(2, 'upper', '2026-12-14T18:00:00', [['Bench Press', 100, [5, 5, 4, 4]]])];
  expect(p('bench', miss2)).toMatchObject({ weight: 90, reps: 5, rule: 'drop', from: 100 });
  expect(p('apu', [lift(1, 'upper', '2026-12-11T18:00:00', [['Assisted Pull-Up', 70, [10, 10, 10]]])])).toMatchObject({ weight: 65, reps: 8 });
  expect(p('pullup', [lift(1, 'upper', '2026-12-11T18:00:00', [['Pull-Up', 0, [8, 8, 8, 8]]])])).toMatchObject({ weight: 5, reps: 4 });
  // Wiped: ~10% lighter; warm-up ramp ~50% × 8 then ~75% × 4.
  expect(wipedLoad(EXERCISES.bench, 135)).toBe(120);
  expect(wipedLoad(EXERCISES.hack, 100)).toBe(90);
  expect(rampSets(EXERCISES.bench, 135)).toEqual([{ reps: 8, weight: 65 }, { reps: 4, weight: 95 }]);
  expect(rampSets(EXERCISES.bench, 65)).toEqual([{ reps: 8, weight: 45 }, { reps: 4, weight: 45 }]);
  expect(rampSets(EXERCISES.hack, 50)).toEqual([{ reps: 8, weight: 20 }, { reps: 4, weight: 30 }]);
});

test('the queue follows what you did, not the calendar', () => {
  expect(queueNext([]).next).toBe('legsA');
  const a = lift(1, 'legsA', '2026-12-14T18:00:00', [['Hack Squat', 50, [8, 8, 8, 8]]]);
  const u = lift(2, 'upper', '2026-12-16T18:00:00', [['Bench Press', 95, [8, 8, 8, 8]]]);
  const b = lift(3, 'legsB', '2026-12-18T18:00:00', [['Romanian Deadlift', 95, [8, 8, 8, 8]]]);
  const u2 = lift(4, 'upper', '2026-12-20T18:00:00', [['Bench Press', 100, [8, 8, 8, 8]]]);
  expect(queueNext([a]).next).toBe('upper');
  expect(queueNext([a, u]).next).toBe('legsB');
  expect(queueNext([a, u, b]).next).toBe('upper');
  expect(queueNext([a, u, b, u2]).next).toBe('legsA');
  expect(upcoming('legsB')).toEqual(['legsB', 'upper', 'legsA', 'upper']);
  expect(upcoming('upper', 3)).toEqual(['upper', 'legsA', 'upper']);
  // The option you used last time in a slot is remembered.
  const lp = lift(5, 'legsA', '2026-12-21T18:00:00', [['Leg Press', 90, [8, 8, 8, 8], { slot: 'squat' }]]);
  expect(rememberedChoice([a, lp], 'legsA', SESSIONS.legsA.slots[0])).toBe('legpress');
});

test('game-day guardrail, one session a day, and the hard-session cap', () => {
  const thuLeague = [4];
  // Mon Dec 21 2026: game Thursday is 3 days away → Legs A as planned.
  expect(todayPlan({ history: [], gameDows: thuLeague, now: new Date('2026-12-21T09:00:00') })).toMatchObject({ kind: 'lift', session: 'legsA' });
  // Wed: game tomorrow → Upper instead, with the reason.
  const wed = todayPlan({ history: [], gameDows: thuLeague, now: new Date('2026-12-23T09:00:00') });
  expect(wed).toMatchObject({ kind: 'lift', session: 'upper', swapped: 'legsA' });
  expect(wed.reason).toBe('Game tomorrow — legs stay fresh. Upper today; Legs A after the game.');
  // Tue: game Thursday → still blocked; and Upper was done Monday → Zone 2.
  const monUpper = [lift(1, 'legsA', '2026-12-17T18:00:00', [['Hack Squat', 50, [8]]]), lift(2, 'upper', '2026-12-21T18:00:00', [['Bench Press', 95, [8]]])];
  const tue = todayPlan({ history: monUpper, gameDows: thuLeague, now: new Date('2026-12-22T09:00:00') });
  expect(tue).toMatchObject({ kind: 'conditioning' });
  expect(tue.reason).toContain('Game Thursday');
  // Already lifted today → done, nothing crammed in.
  expect(todayPlan({ history: monUpper, gameDows: thuLeague, now: new Date('2026-12-21T20:00:00') })).toMatchObject({ kind: 'done', next: 'legsB' });
  // Three lifts always fit next to two games; the fourth lift needs a lighter week.
  const games = [1, 3].map(i => ({ workout_type: 'game', completed_at: `2026-12-1${4 + i}T20:00:00` }));
  const lifts = n => ['upper', 'legsB', 'upper', 'legsA'].slice(0, n).map((s, i) => lift(20 + i, s, `2026-12-1${4 + i}T08:00:00`, []));
  const sat = { gameDows: [], now: new Date('2026-12-19T09:00:00') };
  expect(todayPlan({ history: lifts(2), cardioSessions: games, ...sat })).toMatchObject({ kind: 'lift' });
  expect(todayPlan({ history: lifts(3), cardioSessions: games.slice(1), ...sat })).toMatchObject({ kind: 'lift' });
  expect(todayPlan({ history: lifts(4), ...sat })).toMatchObject({ kind: 'conditioning', overload: true });
  expect(todayPlan({ history: lifts(3), cardioSessions: games, gameDows: [], now: new Date('2026-12-19T09:00:00') })).toMatchObject({ kind: 'conditioning', overload: true });
});

test('PRs, XP, levels and active weeks (never broken)', () => {
  const h = [
    lift(1, 'legsA', '2026-11-30T18:00:00', [['Barbell Squat', 125, [8, 8, 8]]]),
    lift(2, 'legsB', '2026-12-04T18:00:00', [['Romanian Deadlift', 135, [6, 6, 6]]]),
    lift(3, 'legsA', '2026-12-07T18:00:00', [['Barbell Squat', 135, [6, 6, 6]]]),
    lift(4, 'legsB', '2026-12-11T18:00:00', [['Romanian Deadlift', 135, [10, 10, 9]]]),
  ];
  const prs = personalRecords(h);
  expect(prs.map(e => [e.id, e.type, e.value])).toEqual([['squat', 'weight', 135], ['rdl', 'e1rm', Math.round(e1rm(135, 10))]]);
  expect(prsForWorkout(h, 3)).toHaveLength(1);
  // 12 sets ×10 + top-of-range sets (squat 8×3 + rdl 10×2 = 5) ×5 + 4 workouts ×20 + 2 PRs ×50
  expect(liftXP(h).xp).toBe(120 + 25 + 80 + 100);
  expect(levelThreshold(3)).toBe(300);
  const weeks = liftStreak(h, {}, new Date('2026-12-16T12:00:00'));
  expect(weeks).toMatchObject({ activeWeeks: 2, thisWeek: 0 });
  // A gap week doesn't reset anything.
  const later = [...h, lift(5, 'upper', '2026-12-21T18:00:00', [['Bench Press', 95, [8]]]), lift(6, 'legsA', '2026-12-23T18:00:00', [['Hack Squat', 50, [8]]])];
  expect(liftStreak(later, {}, new Date('2026-12-23T20:00:00'))).toMatchObject({ activeWeeks: 3, thisWeek: 2 });
  expect(liftBadges(h, weeks).filter(b => b.unlocked).map(b => b.id)).toEqual(['lift1', 'pr1', 'squat135']);
});

test('strength score, dunk milestones, chart series and the saved payload', () => {
  const h = [lift(1, 'legsA', '2026-12-07T18:00:00', [['Hack Squat', 135, [6, 6, 6]], ['Bench Press', 100, [8, 8, 8]], ['Chest-Supported Row', 25, [10, 10, 10]]])];
  const s = strengthScore(h);
  expect(s.score).toBe(Math.round(e1rm(135, 6)) + Math.round(e1rm(100, 8)));
  expect(s.squat).toBe(Math.round(e1rm(135, 6)));
  expect([dunkLevel(), dunkLevel({ grab: '2027-01-01' })]).toEqual([0, 2]);
  const up = setDunkStage({ grab: '2027-01-01' }, 'tennis', '2027-02-01');
  expect(dunkLevel(up)).toBe(3); expect(setDunkStage(up, 'tennis', null)).toEqual({ grab: '2027-01-01' });
  expect(dunkLevel(setDunkStage({ grab: '2027-01-01' }, 'grab', null))).toBe(1);
  expect(topSetSeries(h, EXERCISES.hack)).toEqual([expect.objectContaining({ weight: 135 })]);
  expect(weeklyVolume(h, 4, new Date('2026-12-10T12:00:00'))[3].volume).toBe(135 * 18 + 100 * 24 + 25 * 30 * 2);
  const payload = workoutPayload('legsA', [
    { def: EXERCISES.hack, slot: 'squat', rating: 'right', target: { weight: 50, reps: 6 }, sets: [{ reps: 7, weight: 50, done: true }, { reps: 7, weight: 50, done: true }, { reps: 6, weight: 50, done: false }] },
    { def: EXERCISES.dbrdl, slot: 'hinge', sets: [{ reps: 8, weight: 30, done: false }] },
  ], new Date('2026-12-21T18:00:00Z'));
  expect(payload).toMatchObject({ session_name: 'Legs A', total_volume: 50 * 14, logged_at: '2026-12-21T18:00:00.000Z' });
  expect(payload.exercises).toEqual([expect.objectContaining({ name: 'Hack Squat', slot: 'squat', rating: 'right', sets: 2, reps: '7,7', weight: 50, target: { weight: 50, reps: 6, min: 6, max: 10 } })]);
});

describe('deload weeks', () => {
  const now = new Date('2027-02-03T12:00:00'); // a Wednesday
  // n sessions in the week i weeks ago
  const wk = (i, n = 2, extra) => Array.from({ length: n }, (_, d) => { const x = new Date(now); x.setDate(x.getDate() - 7 * i - 2 + d * 2); return lift(`${i}-${d}`, d % 2 ? 'upper' : 'legsA', x.toISOString(), [['Hack Squat', 100, [8, 8, 8, 8], extra]]); });
  const weeks = (n, extra) => Array.from({ length: n }, (_, i) => wk(i + 1, 2, extra)).flat();
  test('starts by itself after 6 training weeks; a break or a deload restarts the count', () => {
    expect(deloadStatus([], undefined, now)).toMatchObject({ active: false, weeks: 0 });
    expect(deloadStatus(weeks(5), undefined, now)).toMatchObject({ active: false, weeks: 5 });
    expect(deloadStatus(weeks(5), undefined, now).next.toDateString()).toBe('Mon Feb 08 2027');
    expect(deloadStatus(weeks(6), undefined, now)).toMatchObject({ active: true, weeks: 6 });
    // Sessions in the week in progress never change the answer.
    expect(deloadStatus([...weeks(5), ...wk(0)], undefined, now).active).toBe(false);
    expect(deloadStatus([...weeks(6), ...wk(0, 2, { deload: true })], undefined, now).active).toBe(true);
    expect(deloadStatus([...wk(1), ...wk(2), ...wk(4), ...wk(5), ...wk(6), ...wk(7)], undefined, now).weeks).toBe(2);
    expect(deloadStatus([...wk(1), ...wk(2, 2, { deload: true }), ...wk(3), ...wk(4)], undefined, now).weeks).toBe(1);
    expect(deloadStatus([...wk(1), ...wk(2, 1), ...wk(3)], undefined, now).weeks).toBe(2); // a one-session week neither counts nor resets
  });
  test('comes sooner when lifts stall, never before 4 weeks; can be started or put off by hand', () => {
    expect(deloadStatus(weeks(4, { rating: 'hard' }), undefined, now).active).toBe(true);
    expect(deloadStatus(weeks(3, { rating: 'hard' }), undefined, now).active).toBe(false);
    expect(deloadStatus(weeks(4), undefined, now).active).toBe(false);
    expect(deloadStatus(weeks(6), { off: '2027-02-01' }, now)).toMatchObject({ active: false, postponed: true, overdue: false });
    expect(deloadStatus(weeks(7), { off: '2027-01-25' }, now).active).toBe(true); // back the next Monday
    expect(deloadStatus(weeks(8), { off: '2027-02-01' }, now).overdue).toBe(true);
    expect(deloadStatus(weeks(1), { on: '2027-02-01' }, now).active).toBe(true);
    expect(deloadStatus(weeks(1), { on: '2027-01-25' }, now).active).toBe(false);
  });
  test('loads drop about 20% and deload sets never change progression or PRs', () => {
    const before = [lift(1, 'legsA', '2027-01-26T12:00:00Z', [['Hack Squat', 100, [10, 10, 10, 10]]])];
    expect(deloadLoad(EXERCISES.hack, p('hack', before))).toBe(80);
    const after = [...before, lift(2, 'legsA', '2027-02-02T12:00:00Z', [['Hack Squat', 80, [6, 6], { deload: true }]])];
    expect(p('hack', after)).toMatchObject({ weight: 110, rule: 'add' });
    expect(personalRecords(after)).toHaveLength(0);
    expect(queueNext(after).last.id).toBe(2);
    expect(workoutPayload('legsA', [{ def: EXERCISES.hack, slot: 'squat', sets: [{ reps: 6, weight: 80, done: true }] }], now, { deload: true }).exercises[0].deload).toBe(true);
  });
});

test('the back extension bench can be swapped for the seated machine, which is then remembered', () => {
  const s = sessionExercises('legsB').find(x => x.slot === 'back');
  expect(s.options).toEqual(['backext', 'backextm']);
  const history = [lift(1, 'legsB', '2026-12-28T15:00:00Z', [['Machine Back Extension', 40, [12, 12], { slot: 'back', rating: 'right' }]])];
  expect(sessionExercises('legsB', { history }).find(x => x.slot === 'back').def.id).toBe('backextm');
  expect(p('backextm', history)).toMatchObject({ weight: 40, reps: 13 });
});

test('the gym machines are swaps in the matching Upper Body slots, each with a drawing and a how-to', () => {
  const { GUIDE } = require('./coachGuide'), { DRAWINGS } = require('./exerciseArt');
  const slots = Object.fromEntries(sessionExercises('upper').map(x => [x.slot, x.options]));
  for (const [slot, id] of [['press', 'inclinem'], ['row', 'rowm'], ['press2', 'ohpm'], ['pull', 'inclinepull']]) {
    expect(slots[slot]).toContain(id);
    expect(EXERCISES[id].kind).toBe('stack');
    expect(DRAWINGS[id].find).toBeTruthy(); expect(GUIDE[id].cues.length).toBeGreaterThan(1);
  }
});
