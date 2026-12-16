import { EXERCISES, WORKOUTS, prescribe, exerciseHistory, progressionLine, personalRecords, prsForWorkout, liftXP, levelThreshold,
  liftStreak, liftBadges, strengthScore, dunkMeter, weeklyVolume, topSetSeries, workoutPayload, setsOf, templateFor, GAME_DOWS, e1rm } from './lifting';

// The owner's real history shape: old records without set_details.
const legacy = [
  { id: 22, session_name: 'A: Strength & Power', logged_at: '2026-04-29T10:25:53Z', exercises: [{ name: 'Barbell Squat', sets: 4, reps: 6, weight: 115 }] },
  { id: 26, session_name: 'C: Full Body Circuit', logged_at: '2026-05-03T15:56:52Z', exercises: [{ name: 'Dumbbell Row', sets: 3, reps: 12, weight: 20 }, { name: 'Overhead Press', sets: 3, reps: 10, weight: 45 }] },
  { id: 4, session_name: 'Treadmill Walk', logged_at: '2026-04-12T17:04:50Z', exercises: [{ name: '50 min', duration: 50 }] },
];
const lift = (id, workout, date, list) => ({ id, session_name: `Lift ${workout}`, logged_at: date,
  exercises: list.map(([name, weight, reps]) => ({ name, sets: reps.length, weight, set_details: reps.map(r => ({ reps: r, weight })) })) });
const p = (key, history) => prescribe(EXERCISES[key], exerciseHistory(history, EXERCISES[key]));

test('the plan matches the requested A/B split and week', () => {
  expect(WORKOUTS.A.main.map(m => EXERCISES[m.id].name)).toEqual(['Barbell Squat', 'Bench Press', 'Chest-Supported Row']);
  expect(WORKOUTS.B.main.map(m => EXERCISES[m.id].name)).toEqual(['Romanian Deadlift', 'Lat Pulldown', 'Incline Dumbbell Press']);
  expect(WORKOUTS.B.main[1].swaps).toEqual(['apu']); expect(WORKOUTS.B.main[2].swaps).toEqual(['ohp']);
  expect([EXERCISES.squat, EXERCISES.bench, EXERCISES.rdl].map(e => [e.sets, e.min, e.max])).toEqual([[3, 6, 8], [3, 6, 8], [3, 6, 8]]);
  expect([EXERCISES.row, EXERCISES.lat, EXERCISES.incline].map(e => [e.sets, e.min, e.max])).toEqual([[3, 8, 10], [3, 8, 10], [3, 8, 10]]);
  expect(GAME_DOWS).toEqual([2, 4]);
  expect(templateFor(new Date('2026-12-14T09:00:00')).title).toBe('Lift A');       // Monday
  expect(templateFor(new Date('2026-12-18T09:00:00')).title).toBe('Lift B');       // Friday
  expect(templateFor(new Date('2026-12-19T09:00:00')).kind).toBe('shabbat');
});

test('existing history carries into the new plan (squat 115 × 6 → 115 × 7; dumbbell row → chest-supported row)', () => {
  expect(setsOf(legacy[0].exercises[0])).toEqual([{ reps: 6, weight: 115 }, { reps: 6, weight: 115 }, { reps: 6, weight: 115 }, { reps: 6, weight: 115 }]);
  const squat = p('squat', legacy);
  expect(squat).toMatchObject({ weight: 115, reps: 7, rule: 'rep' });
  expect(progressionLine(EXERCISES.squat, squat)).toEqual({ last: 'Last time: 115 lb × 6, 6, 6, 6', today: 'Today: 115 lb × 7' });
  const row = p('row', legacy);
  expect(row).toMatchObject({ weight: 25, reps: 8, rule: 'add', fromAlias: true });
  expect(progressionLine(EXERCISES.row, row).last).toBe('Last time (Dumbbell Row): 20 lb each × 12, 12, 12');
  expect(p('ohp', legacy)).toMatchObject({ weight: 50, reps: 6 });
  expect(p('bench', legacy)).toMatchObject({ firstTime: true, suggestions: [45, 65, 85] });
});

test('progression rules: top of range adds weight, in range adds a rep, missed range holds, two misses suggest −10%', () => {
  const top = [lift(1, 'A', '2026-12-07T18:00:00', [['Bench Press', 100, [8, 8, 8]], ['Barbell Squat', 135, [8, 8, 8]]])];
  expect(p('bench', top)).toMatchObject({ weight: 105, reps: 6, rule: 'add' });
  expect(p('squat', top)).toMatchObject({ weight: 145, reps: 6, rule: 'add' });
  expect(progressionLine(EXERCISES.bench, p('bench', top))).toEqual({ last: 'Last time: 100 lb × 8, 8, 8', today: 'Today: 105 lb × 6' });
  expect(p('bench', [lift(1, 'A', '2026-12-07T18:00:00', [['Bench Press', 100, [7, 6, 6]]])])).toMatchObject({ weight: 100, reps: 7, rule: 'rep' });
  const miss1 = [lift(1, 'A', '2026-12-07T18:00:00', [['Bench Press', 100, [6, 5, 5]]])];
  expect(p('bench', miss1)).toMatchObject({ weight: 100, reps: 6, rule: 'hold', suggestDrop: null });
  const miss2 = [...miss1, lift(2, 'A', '2026-12-14T18:00:00', [['Bench Press', 100, [6, 6, 4]]])];
  expect(p('bench', miss2)).toMatchObject({ weight: 100, rule: 'hold', suggestDrop: 90 });
  // Assisted pull-up: progress means less assistance.
  expect(p('apu', [lift(1, 'B', '2026-12-11T18:00:00', [['Assisted Pull-Up', 70, [10, 10, 10]]])])).toMatchObject({ weight: 65, reps: 8 });
});

test('PRs, XP, levels and the weekly streak', () => {
  const h = [
    lift(1, 'A', '2026-11-30T18:00:00', [['Barbell Squat', 125, [8, 8, 8]]]),
    lift(2, 'B', '2026-12-04T18:00:00', [['Romanian Deadlift', 135, [6, 6, 6]]]),
    lift(3, 'A', '2026-12-07T18:00:00', [['Barbell Squat', 135, [6, 6, 6]]]),
    lift(4, 'B', '2026-12-11T18:00:00', [['Romanian Deadlift', 135, [8, 8, 7]]]),
  ];
  const prs = personalRecords(h);
  expect(prs.map(e => [e.id, e.type, e.value])).toEqual([['squat', 'weight', 135], ['rdl', 'e1rm', Math.round(e1rm(135, 8))]]);
  expect(prsForWorkout(h, 3)).toHaveLength(1);
  const xp = liftXP(h);
  // 12 sets ×10 + top-of-range sets (squat 8×3 + rdl 8×2 = 5) ×5 + 4 workouts ×20 + 2 PRs ×50
  expect(xp.xp).toBe(120 + 25 + 80 + 100);
  expect(xp.level).toBe(3);
  expect(levelThreshold(3)).toBe(300);
  expect(liftStreak(h, {}, new Date('2026-12-16T12:00:00'))).toMatchObject({ current: 2, best: 2, thisWeek: 0 });
  // A missed week breaks it, unless that week is marked shoulder-not-cleared.
  const gap = [...h.slice(0, 2), ...h.slice(2).map(w => ({ ...w, logged_at: w.logged_at.replace('2026-12-07', '2026-12-14').replace('2026-12-11', '2026-12-18') }))];
  expect(liftStreak(gap, {}, new Date('2026-12-20T12:00:00')).current).toBe(1);
  expect(liftStreak(gap, { pausedWeeks: ['2026-12-07'] }, new Date('2026-12-20T12:00:00')).current).toBe(2);
  const badges = liftBadges(h, liftStreak(h, {}, new Date('2026-12-16T12:00:00')));
  expect(badges.filter(b => b.unlocked).map(b => b.id)).toEqual(['lift1', 'pr1', 'squat135']);
});

test('strength score, dunk meter, chart series and the saved payload', () => {
  const h = [lift(1, 'A', '2026-12-07T18:00:00', [['Barbell Squat', 135, [6, 6, 6]], ['Bench Press', 100, [8, 8, 8]], ['Chest-Supported Row', 25, [10, 10, 10]]])];
  const s = strengthScore(h);
  expect(s.score).toBe(Math.round(e1rm(135, 6)) + Math.round(e1rm(100, 8)));
  const m = dunkMeter({ squatE1rm: 270, bodyweight: 200, startWeight: 225, goalWeight: 200 });
  expect(m.ratio).toBeCloseTo(1.35); expect(m.weightPart).toBe(1); expect(m.stage).toBe('Rim grab');
  expect(topSetSeries(h, EXERCISES.squat)).toEqual([expect.objectContaining({ weight: 135 })]);
  const vol = weeklyVolume(h, 4, new Date('2026-12-10T12:00:00'));
  expect(vol[3].volume).toBe(135 * 18 + 100 * 24 + 25 * 30 * 2);
  const payload = workoutPayload('A', [
    { def: EXERCISES.squat, target: { weight: 115, reps: 7 }, sets: [{ reps: 7, weight: 115, done: true }, { reps: 7, weight: 115, done: true }, { reps: 6, weight: 115, done: false }] },
    { def: EXERCISES.bench, sets: [{ reps: 6, weight: 65, done: false }] },
  ], new Date('2026-12-14T18:00:00Z'));
  expect(payload).toMatchObject({ session_name: 'Lift A', total_volume: 115 * 14, logged_at: '2026-12-14T18:00:00.000Z' });
  expect(payload.exercises).toEqual([expect.objectContaining({ name: 'Barbell Squat', sets: 2, reps: '7,7', weight: 115, target: { weight: 115, reps: 7, min: 6, max: 8 } })]);
});
