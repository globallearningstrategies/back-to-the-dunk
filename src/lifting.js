/* Lifting plan, progression and gamification — pure logic, no UI.
   Workouts are stored in the existing `workouts` table: session_name "Lift A" /
   "Lift B", exercises [{ name, sets, reps, weight, set_details: [{ reps, weight }],
   volume, kind, target }]. Older sessions ("A: Strength & Power" etc.) are read
   too, so progression starts from real numbers. */

export const PLAN_SESSION = { A: 'Lift A', B: 'Lift B' };

export const EXERCISES = {
  squat:   { id: 'squat',   name: 'Barbell Squat',          kind: 'barbell',  sets: 3, min: 6, max: 8,  inc: 10, start: [45, 65, 95] },
  bench:   { id: 'bench',   name: 'Bench Press',            kind: 'barbell',  sets: 3, min: 6, max: 8,  inc: 5,  start: [45, 65, 85] },
  row:     { id: 'row',     name: 'Chest-Supported Row',    kind: 'dumbbell', sets: 3, min: 8, max: 10, inc: 5,  start: [15, 20, 25], aliases: ['Dumbbell Row'] },
  rdl:     { id: 'rdl',     name: 'Romanian Deadlift',      kind: 'barbell',  sets: 3, min: 6, max: 8,  inc: 10, start: [65, 95, 115] },
  lat:     { id: 'lat',     name: 'Lat Pulldown',           kind: 'stack',    sets: 3, min: 8, max: 10, inc: 5,  start: [70, 90, 110] },
  apu:     { id: 'apu',     name: 'Assisted Pull-Up',       kind: 'stack',    sets: 3, min: 8, max: 10, inc: 5,  start: [90, 70, 50], assist: true },
  incline: { id: 'incline', name: 'Incline Dumbbell Press', kind: 'dumbbell', sets: 3, min: 8, max: 10, inc: 5,  start: [20, 25, 30] },
  ohp:     { id: 'ohp',     name: 'Overhead Press',         kind: 'barbell',  sets: 3, min: 6, max: 8,  inc: 5,  start: [45, 55, 65], needsShoulder: true },
  boxjump: { id: 'boxjump', name: 'Box Jump',               kind: 'bodyweight', sets: 4, min: 5, max: 5, inc: 0, finisher: true },
  calf:    { id: 'calf',    name: 'Calf Raise',             kind: 'bodyweight', sets: 4, min: 20, max: 20, inc: 0, finisher: true },
};

export const WORKOUTS = {
  A: { id: 'A', name: 'Workout A', day: 'Monday', dow: 1, main: [{ id: 'squat' }, { id: 'bench' }, { id: 'row' }] },
  B: { id: 'B', name: 'Workout B', day: 'Friday', dow: 5, main: [{ id: 'rdl' }, { id: 'lat', swaps: ['apu'] }, { id: 'incline', swaps: ['ohp'] }] },
};
export const FINISHERS = ['boxjump', 'calf'];

// The week: Mon Lift A · Tue Basketball · Wed Rest/easy walk · Thu Basketball · Fri Lift B · Sat Shabbat · Sun Family/light.
export const WEEK_TEMPLATE = [
  { dow: 1, kind: 'lift', workout: 'A', title: 'Lift A', detail: 'Squat · Bench · Chest-supported row' },
  { dow: 2, kind: 'game', title: 'Basketball', detail: 'Game night. Warm up, then play.' },
  { dow: 3, kind: 'rest', title: 'Rest or easy walk', detail: 'An easy zone 2 walk if your legs want it.' },
  { dow: 4, kind: 'game', title: 'Basketball', detail: 'Game night. Warm up, then play.' },
  { dow: 5, kind: 'lift', workout: 'B', title: 'Lift B', detail: 'RDL · Lat pulldown · Incline press' },
  { dow: 6, kind: 'shabbat', title: 'Shabbat', detail: 'Rest day.' },
  { dow: 0, kind: 'family', title: 'Family / light', detail: 'Easy movement if any.' },
];
export const GAME_DOWS = WEEK_TEMPLATE.filter(d => d.kind === 'game').map(d => d.dow);
export const templateFor = (date = new Date()) => WEEK_TEMPLATE.find(d => d.dow === new Date(date).getDay());

const round5 = n => Math.round(n / 5) * 5;
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const weekStartOf = d => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const weekKeyOf = d => { const x = weekStartOf(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export const exerciseByName = name => Object.values(EXERCISES).find(e => e.name === name) || null;
export const isPlanWorkout = w => w && (w.session_name === PLAN_SESSION.A || w.session_name === PLAN_SESSION.B);
export const isLiftWorkout = w => w && w.session_name && w.session_name !== 'Treadmill Walk';

// Sets from a stored exercise record: set_details if present, else sets × reps (reps may be "6,6,6" or 6).
export function setsOf(record) {
  if (Array.isArray(record.set_details) && record.set_details.length) {
    return record.set_details.map(s => ({ reps: Number(s.reps) || 0, weight: Number(s.weight) || 0 }));
  }
  const n = Math.max(1, Number(record.sets) || 1);
  const repList = String(record.reps ?? '').split(',').map(Number).filter(Number.isFinite);
  return Array.from({ length: n }, (_, i) => ({ reps: repList[i] ?? repList[repList.length - 1] ?? 0, weight: Number(record.weight) || 0 }));
}

// Every past session of an exercise (oldest first), including aliases (e.g. Dumbbell Row → Chest-Supported Row).
export function exerciseHistory(history, def) {
  const names = [def.name, ...(def.aliases || [])];
  return history.filter(isLiftWorkout)
    .map(w => {
      const rec = (w.exercises || []).find(e => names.includes(e.name));
      if (!rec) return null;
      const sets = setsOf(rec).filter(s => s.reps > 0);
      if (!sets.length) return null;
      return { date: new Date(w.logged_at), workoutId: w.id, name: rec.name, alias: rec.name !== def.name, sets,
        weight: Math.max(...sets.map(s => s.weight)), target: rec.target || null };
    })
    .filter(Boolean).sort((a, b) => a.date - b.date);
}

const missedBottom = (s, def) => s.sets.some(x => x.reps < def.min);

/* Today's prescription for an exercise.
   - All sets at the top of the range → add weight (+5 upper body, +10 squat/RDL), reps reset to the bottom.
   - All sets in range but not all at the top → same weight, one more rep than last time.
   - Any set below the range → same weight and rep target; two sessions in a row → suggest −10%. */
export function prescribe(def, sessions) {
  if (!sessions.length) return { firstTime: true, sets: def.sets, reps: def.min, suggestions: def.start || [] };
  const last = sessions[sessions.length - 1];
  const w = last.weight;
  const step = def.assist ? -def.inc : def.inc;
  const base = { sets: def.sets, last, fromAlias: last.alias };
  if (def.kind === 'bodyweight') return { ...base, weight: 0, reps: def.min, rule: 'bodyweight' };
  if (last.sets.every(s => s.reps >= def.max)) {
    return { ...base, weight: Math.max(0, w + step), reps: def.min, rule: 'add' };
  }
  if (!missedBottom(last, def)) {
    const fewest = Math.min(...last.sets.map(s => s.reps));
    return { ...base, weight: w, reps: Math.min(def.max, fewest + 1), rule: 'rep' };
  }
  const prev = sessions[sessions.length - 2];
  const reps = last.target?.reps || def.min;
  const twice = prev && prev.weight === w && missedBottom(prev, def);
  const drop = def.assist ? round5(w * 1.1) : round5(w * 0.9);
  return { ...base, weight: w, reps, rule: 'hold', suggestDrop: twice && drop !== w ? drop : null };
}

export const repsText = sets => sets.map(s => s.reps).join(', ');
export function progressionLine(def, p) {
  const unit = def.kind === 'dumbbell' ? ' lb each' : ' lb';
  if (p.firstTime) return { last: 'First time on this exercise', today: `Pick a starting weight — start light (${def.sets} × ${def.min}–${def.max}).` };
  const l = p.last;
  const lastW = def.kind === 'bodyweight' ? 'Bodyweight' : `${l.weight}${unit}`;
  const lastName = p.fromAlias ? ` (${l.name})` : '';
  const todayW = def.kind === 'bodyweight' ? 'Bodyweight' : `${p.weight}${unit}`;
  return { last: `Last time${lastName}: ${lastW} × ${repsText(l.sets)}`, today: `Today: ${todayW} × ${p.reps}` };
}
export const ruleText = (def, p) => p.firstTime ? '' : {
  add: def.assist ? `You hit ${def.max} on every set — less assistance today.` : `You hit ${def.max} on every set — weight goes up.`,
  rep: `Same weight — aim for one more rep.`,
  hold: `Same weight and target — you missed ${def.min} on a set last time.`,
  bodyweight: '',
}[p.rule];

// Estimated one-rep max (Epley).
export const e1rm = (weight, reps) => reps <= 1 ? weight : weight * (1 + reps / 30);

const strengthDefs = () => Object.values(EXERCISES).filter(d => d.kind !== 'bodyweight' && !d.assist);

// An estimated-1RM record needs a real jump (5%, about two extra reps), so one extra rep isn't a PR — a heavier weight always is.
export const PR_E1RM_GAIN = 1.05;

/* Personal records across all lift history, in order. A PR is a heavier top
   weight, or an estimated 1RM at least 5% better, than any earlier session. */
export function personalRecords(history) {
  const events = [];
  for (const def of strengthDefs()) {
    let bestW = null, best1 = null;
    for (const s of exerciseHistory(history, def).filter(x => !x.alias)) {
      const top1 = Math.max(...s.sets.map(x => e1rm(x.weight, x.reps)));
      if (bestW != null && s.weight > bestW) events.push({ exercise: def.name, id: def.id, type: 'weight', value: s.weight, previous: bestW, date: s.date, workoutId: s.workoutId });
      else if (best1 != null && top1 >= best1 * PR_E1RM_GAIN) events.push({ exercise: def.name, id: def.id, type: 'e1rm', value: Math.round(top1), previous: Math.round(best1), date: s.date, workoutId: s.workoutId });
      bestW = Math.max(bestW ?? 0, s.weight); best1 = Math.max(best1 ?? 0, top1);
    }
  }
  return events.sort((a, b) => a.date - b.date);
}
export const prsForWorkout = (history, workoutId) => personalRecords(history).filter(e => String(e.workoutId) === String(workoutId));

export function bests(history) {
  return Object.fromEntries(strengthDefs().map(def => {
    const sessions = exerciseHistory(history, def).filter(x => !x.alias);
    if (!sessions.length) return [def.id, null];
    return [def.id, { weight: Math.max(...sessions.map(s => s.weight)), e1rm: Math.round(Math.max(...sessions.flatMap(s => s.sets.map(x => e1rm(x.weight, x.reps))))) }];
  }));
}

// XP: 10 per completed set, +5 for a set at the top of its range, +50 per PR, +20 per finished plan workout.
export const XP = { set: 10, top: 5, pr: 50, workout: 20 };
export const levelThreshold = level => 100 * (level - 1) * level / 2;   // L1 0, L2 100, L3 300, L4 600 …
export function liftXP(history) {
  let xp = 0;
  const lifts = history.filter(isLiftWorkout);
  for (const w of lifts) {
    if (isPlanWorkout(w)) xp += XP.workout;
    for (const rec of w.exercises || []) {
      const def = exerciseByName(rec.name);
      for (const s of setsOf(rec)) if (s.reps > 0) { xp += XP.set; if (def && s.reps >= def.max) xp += XP.top; }
    }
  }
  xp += personalRecords(history).length * XP.pr;
  let level = 1;
  while (xp >= levelThreshold(level + 1)) level++;
  const floor = levelThreshold(level), next = levelThreshold(level + 1);
  return { xp, level, into: xp - floor, needed: next - floor, progress: (xp - floor) / (next - floor) };
}

/* Weekly streak: a week counts when both Lift A and Lift B are done (Mon–Sun).
   Weeks before the shoulder was cleared, or marked "shoulder not cleared", are
   skipped rather than breaking the streak. The current week can't break it. */
export function liftStreak(history, { clearedAt = null, pausedWeeks = [] } = {}, now = new Date()) {
  const done = new Map();
  for (const w of history.filter(isPlanWorkout)) {
    const k = weekKeyOf(w.logged_at);
    done.set(k, new Set([...(done.get(k) || []), w.session_name]));
  }
  const complete = k => (done.get(k) || new Set()).size >= 2;
  const paused = new Set(pausedWeeks);
  const cleared = clearedAt ? weekStartOf(clearedAt) : null;
  let streak = 0, best = 0, run = 0;
  const first = [...done.keys()].sort()[0];
  if (!first) return { current: 0, best: 0, thisWeek: complete(weekKeyOf(now)) ? 2 : (done.get(weekKeyOf(now)) || new Set()).size };
  for (let d = new Date(`${first}T00:00:00`); d <= weekStartOf(now); d.setDate(d.getDate() + 7)) {
    const k = weekKeyOf(d), isNow = k === weekKeyOf(now);
    const neutral = paused.has(k) || (cleared && d < cleared);
    if (complete(k)) { run++; best = Math.max(best, run); }
    else if (!neutral && !isNow) run = 0;
  }
  streak = run;
  return { current: streak, best, thisWeek: (done.get(weekKeyOf(now)) || new Set()).size };
}

export function liftBadges(history, streak) {
  const plan = history.filter(isPlanWorkout).length;
  const b = bests(history);
  const prs = personalRecords(history).length;
  const top = id => (b[id] ? b[id].weight : 0);
  return [
    { id: 'lift1', emoji: '🏋️', name: 'First lift', desc: 'Finish your first plan workout', goal: 1, value: plan },
    { id: 'lift10', emoji: '🔟', name: 'Ten in the books', desc: 'Finish 10 plan workouts', goal: 10, value: plan },
    { id: 'lift25', emoji: '💯', name: 'Regular', desc: 'Finish 25 plan workouts', goal: 25, value: plan },
    { id: 'pr1', emoji: '⭐', name: 'First PR', desc: 'Set a personal record', goal: 1, value: prs },
    { id: 'squat135', emoji: '🦵', name: 'Squat 135', desc: 'Squat a plate (135 lb)', goal: 135, value: top('squat') },
    { id: 'squat185', emoji: '🦵', name: 'Squat 185', desc: 'Squat 185 lb', goal: 185, value: top('squat') },
    { id: 'squat225', emoji: '🔥', name: 'Squat 225', desc: 'Squat two plates (225 lb)', goal: 225, value: top('squat') },
    { id: 'bench135', emoji: '💪', name: 'Bench 135', desc: 'Bench a plate (135 lb)', goal: 135, value: top('bench') },
    { id: 'bench185', emoji: '💪', name: 'Bench 185', desc: 'Bench 185 lb', goal: 185, value: top('bench') },
    { id: 'dead225', emoji: '🏗️', name: 'Deadlift 225', desc: 'Romanian deadlift 225 lb', goal: 225, value: top('rdl') },
    { id: 'streak4', emoji: '📅', name: '4-week streak', desc: 'Both lift days, four weeks running', goal: 4, value: streak ? streak.best : 0 },
  ].map(a => ({ ...a, unlocked: a.value >= a.goal, progress: Math.min(1, a.value / a.goal) }));
}

// Strength score: best estimated 1RMs of squat + bench + Romanian deadlift.
export function strengthScore(history) {
  const b = bests(history);
  const parts = ['squat', 'bench', 'rdl'].map(id => ({ id, name: EXERCISES[id].name, e1rm: b[id] ? b[id].e1rm : 0 }));
  return { score: parts.reduce((n, p) => n + p.e1rm, 0), parts };
}

/* "Rim grab → Dunk" meter (motivational, not a prediction). 60% from squat
   strength relative to bodyweight (1.0× → 1.75× bodyweight), 40% from bodyweight
   progress from your starting weight to your goal. */
export function dunkMeter({ squatE1rm, bodyweight, startWeight, goalWeight }) {
  const clamp = n => Math.max(0, Math.min(1, n));
  const ratio = squatE1rm && bodyweight ? squatE1rm / bodyweight : 0;
  const squatPart = clamp((ratio - 1) / 0.75);
  const weightPart = startWeight && goalWeight && bodyweight && startWeight !== goalWeight ? clamp((startWeight - bodyweight) / (startWeight - goalWeight)) : 0;
  const value = 0.6 * squatPart + 0.4 * weightPart;
  const stage = value >= 0.85 ? 'Dunk' : value >= 0.5 ? 'Rim grab' : value >= 0.2 ? 'Touching rim' : 'Touching net';
  return { value, stage, ratio, squatPart, weightPart };
}

// Chart data.
export function topSetSeries(history, def) {
  return exerciseHistory(history, def).filter(s => !s.alias).map(s => ({ date: s.date, weight: s.weight, e1rm: Math.round(Math.max(...s.sets.map(x => e1rm(x.weight, x.reps)))) }));
}
export function weeklyVolume(history, weeks = 8, now = new Date()) {
  const start = weekStartOf(now);
  const out = Array.from({ length: weeks }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() - 7 * (weeks - 1 - i)); return { week: d, key: weekKeyOf(d), volume: 0 }; });
  for (const w of history.filter(isLiftWorkout)) {
    const slot = out.find(o => o.key === weekKeyOf(w.logged_at));
    if (!slot) continue;
    for (const rec of w.exercises || []) {
      const def = exerciseByName(rec.name);
      const hands = def && def.kind === 'dumbbell' ? 2 : 1;
      if (def && def.assist) continue;
      for (const s of setsOf(rec)) slot.volume += s.weight * s.reps * hands;
    }
  }
  return out;
}

// Turn a finished in-app workout into a `workouts` row payload.
export function workoutPayload(workoutId, entries, when = new Date()) {
  const exercises = entries.map(({ def, sets, target }) => {
    const done = sets.filter(s => s.done && s.reps > 0).map(s => ({ reps: Number(s.reps), weight: Number(s.weight) || 0 }));
    if (!done.length) return null;
    const hands = def.kind === 'dumbbell' ? 2 : 1;
    const volume = def.assist || def.kind === 'bodyweight' ? 0 : done.reduce((n, s) => n + s.weight * s.reps * hands, 0);
    return { name: def.name, kind: def.kind, sets: done.length, reps: done.map(s => s.reps).join(','), weight: Math.max(...done.map(s => s.weight)),
      set_details: done, volume, target: target ? { weight: target.weight, reps: target.reps, min: def.min, max: def.max } : { min: def.min, max: def.max } };
  }).filter(Boolean);
  return { session_name: PLAN_SESSION[workoutId], color: '#E0451A', total_volume: exercises.reduce((n, e) => n + e.volume, 0), exercises, logged_at: when.toISOString() };
}
