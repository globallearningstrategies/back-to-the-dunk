/* Lifting plan, progression and gamification — pure logic, no UI.
   Workouts are stored in the existing `workouts` table: session_name "Legs A" /
   "Upper Body" / "Legs B" (older "Lift A"/"Lift B" still count), exercises
   [{ name, slot, sets, reps, weight, set_details: [{ reps, weight }], volume,
   kind, target, rating }].

   The plan (Dec 21 2026): sessions rotate in a queue — Legs A → Upper → Legs B
   → Upper — not pinned to weekdays, so a missed day never breaks anything.
   Every session is built on compound lifts; each slot offers several options
   for the same movement pattern, and swaps never cross slots. */

export const PLAN_SESSION = { A: 'Lift A', B: 'Lift B' };   // legacy names, still read

const T = 'Leave 1–2 reps in the tank.';
const SLOW = 'Lower it over 2–3 seconds.';
/* kind: barbell (bar 45 included) · dumbbell (lb each hand) · machine (plates
   loaded on a sled/landmine, no bar counted) · stack (pin-loaded cable/machine)
   · weighted (bodyweight + added lb) · bodyweight. inc: +5 upper, +10 lower
   (dumbbells: per hand). start: a deliberately light first-time load. */
export const EXERCISES = {
  // Squat pattern (tall lifter: back squat deprioritized)
  hack:       { id: 'hack', name: 'Hack Squat', kind: 'machine', lower: true, sets: 4, min: 6, max: 10, rest: 150, inc: 10, start: 50, note: 'Feet mid-platform, full depth you own. Plates added, sled not counted.' },
  legpress:   { id: 'legpress', name: 'Leg Press', kind: 'machine', lower: true, sets: 4, min: 8, max: 12, rest: 150, inc: 10, start: 90, note: 'Feet mid-platform; lower and wider for more glute. Plates added, sled not counted.' },
  ssb:        { id: 'ssb', name: 'Safety-Bar Squat', kind: 'barbell', lower: true, sets: 4, min: 5, max: 8, rest: 180, inc: 10, start: 95, note: 'Only if the gym has a safety squat bar. Load shown assumes a 45 lb bar; SSBs are often heavier.' },
  smithsquat: { id: 'smithsquat', name: 'Smith Machine Squat', kind: 'machine', lower: true, sets: 3, min: 8, max: 10, rest: 120, inc: 10, start: 50, note: 'Feet slightly forward. Plates added, bar not counted.' },
  squat:      { id: 'squat', name: 'Barbell Squat', kind: 'barbell', lower: true, sets: 3, min: 6, max: 8, rest: 180, inc: 10, start: 95, note: 'Deprioritized for long femurs; hack squat or leg press first.' },
  bss:        { id: 'bss', name: 'Bulgarian Split Squat', kind: 'dumbbell', lower: true, sets: 3, min: 8, max: 8, perSide: true, rest: 90, inc: 5, start: 15, note: 'Reps are per leg. Light dumbbells or bodyweight the first time.' },
  lunge:      { id: 'lunge', name: 'Dumbbell Reverse Lunge', kind: 'dumbbell', lower: true, sets: 3, min: 8, max: 10, perSide: true, rest: 90, inc: 5, start: 20, note: 'Reps are per leg. Step back long enough for your femurs.' },
  // Hinge
  rdl:        { id: 'rdl', name: 'Romanian Deadlift', kind: 'barbell', lower: true, sets: 4, min: 6, max: 10, rest: 150, inc: 10, start: 95, note: 'Hips back, soft knees, bar close. Stop when the hamstrings stop you.' },
  dbrdl:      { id: 'dbrdl', name: 'Dumbbell Romanian Deadlift', kind: 'dumbbell', lower: true, sets: 3, min: 8, max: 10, rest: 120, inc: 5, start: 30, note: 'Hips back, dumbbells close to the legs.' },
  trapbar:    { id: 'trapbar', name: 'Trap-Bar Deadlift', kind: 'barbell', lower: true, sets: 4, min: 5, max: 8, rest: 180, inc: 10, start: 135, note: 'Tall-lifter friendly, neutral grip. Load assumes a 45 lb bar; many trap bars weigh more.' },
  hipthrust:  { id: 'hipthrust', name: 'Hip Thrust', kind: 'barbell', lower: true, sets: 3, min: 8, max: 12, rest: 120, inc: 10, start: 95, note: 'Machine or barbell. Chin tucked, pause at the top.' },
  goodmorning:{ id: 'goodmorning', name: 'Good Morning', kind: 'barbell', lower: true, sets: 3, min: 8, max: 8, rest: 120, inc: 5, start: 45, note: 'Light, and only if your back feels good today.' },
  // Leg accessories (part of the leg sessions, after the compounds)
  legcurl:    { id: 'legcurl', name: 'Leg Curl', kind: 'stack', lower: true, accessory: true, sets: 3, min: 10, max: 12, rest: 75, inc: 5, start: 50, note: 'Lying or seated.' },
  legext:     { id: 'legext', name: 'Leg Extension', kind: 'stack', lower: true, accessory: true, sets: 3, min: 10, max: 15, rest: 75, inc: 5, start: 50 },
  backext:    { id: 'backext', name: 'Back Extension', kind: 'bodyweight', lower: true, accessory: true, sets: 2, min: 12, max: 15, rest: 60, inc: 0, note: 'Hold a plate once 15 is easy.' },
  backextm:   { id: 'backextm', name: 'Machine Back Extension', kind: 'stack', lower: true, accessory: true, sets: 2, min: 12, max: 15, rest: 60, inc: 10, start: 40, note: 'Seated machine with a weight stack (e.g. Cybex). Keep it light and smooth.' },
  calf:       { id: 'calf', name: 'Calf Raise', kind: 'stack', lower: true, accessory: true, sets: 3, min: 12, max: 15, rest: 60, inc: 10, start: 90, note: 'Standing. Full stretch at the bottom.' },
  seatedcalf: { id: 'seatedcalf', name: 'Seated Calf Raise', kind: 'machine', lower: true, accessory: true, sets: 3, min: 12, max: 15, rest: 60, inc: 10, start: 45 },
  // Upper push
  bench:      { id: 'bench', name: 'Bench Press', kind: 'barbell', sets: 4, min: 5, max: 8, rest: 150, inc: 5, start: 95, tempo: true, note: 'Long arms = long range; stop the bar where your shoulders stay happy.' },
  chestpress: { id: 'chestpress', name: 'Machine Chest Press', kind: 'stack', sets: 3, min: 8, max: 12, rest: 120, inc: 10, start: 70, tempo: true, note: 'Seat height so the handles line up with mid-chest.' },
  leverchest: { id: 'leverchest', name: 'Plate-Loaded Chest Press', kind: 'machine', arms: true, armWeight: 18, sets: 3, min: 8, max: 12, rest: 120, inc: 10, start: 50, tempo: true, note: 'Two separate arms (e.g. Nautilus Leverage, Hammer Strength). Log the plates you add to both arms together; the machine\'s own arm weight isn\'t counted.' },
  inclinem:   { id: 'inclinem', name: 'Machine Incline Press', kind: 'stack', sets: 3, min: 8, max: 12, rest: 120, inc: 10, start: 50, tempo: true, note: 'Seat and back pad set so the handles line up with mid-chest.' },
  dbbench:    { id: 'dbbench', name: 'Dumbbell Bench Press', kind: 'dumbbell', sets: 4, min: 6, max: 10, rest: 120, inc: 5, start: 35, tempo: true, note: 'Friendlier bottom position for long arms.' },
  incline:    { id: 'incline', name: 'Incline Dumbbell Press', kind: 'dumbbell', sets: 3, min: 6, max: 10, rest: 120, inc: 5, start: 30, tempo: true, note: 'Bench at about 30°.' },
  inclinebb:  { id: 'inclinebb', name: 'Incline Barbell Press', kind: 'barbell', sets: 3, min: 6, max: 10, rest: 150, inc: 5, start: 75, tempo: true, note: 'Bench at about 30°.' },
  floorpress: { id: 'floorpress', name: 'Floor Press', kind: 'barbell', sets: 3, min: 6, max: 8, rest: 150, inc: 5, start: 95, tempo: true, note: 'Short range — good for heavy days or a cranky shoulder.' },
  closegrip:  { id: 'closegrip', name: 'Close-Grip Bench Press', kind: 'barbell', sets: 3, min: 8, max: 10, rest: 120, inc: 5, start: 75, tempo: true, note: 'Hands shoulder-width. Triceps compound.' },
  ohp:        { id: 'ohp', name: 'Overhead Press', kind: 'barbell', sets: 4, min: 5, max: 8, rest: 150, inc: 5, start: 65, tempo: true, note: 'Standing. Squeeze glutes, ribs down.' },
  dbohp:      { id: 'dbohp', name: 'Seated Dumbbell Shoulder Press', kind: 'dumbbell', sets: 3, min: 8, max: 10, rest: 120, inc: 5, start: 25, tempo: true },
  ohpm:       { id: 'ohpm', name: 'Machine Overhead Press', kind: 'stack', sets: 3, min: 8, max: 12, rest: 120, inc: 10, start: 30, tempo: true, note: 'Skip it if pressing overhead hurts your shoulder.' },
  landmine:   { id: 'landmine', name: 'Landmine Press', kind: 'machine', sets: 3, min: 8, max: 10, perSide: true, rest: 90, inc: 5, start: 25, tempo: true, oneEnd: true, note: 'Half-kneeling, reps per side. Plates on the bar end; bar not counted.' },
  dip:        { id: 'dip', name: 'Weighted Dip', kind: 'weighted', sets: 3, min: 6, max: 10, rest: 120, inc: 5, start: 0, tempo: true, note: 'Controlled depth; stop if it pinches. Add weight once 10 is clean.' },
  // Upper pull
  row:        { id: 'row', name: 'Chest-Supported Row', kind: 'dumbbell', sets: 4, min: 8, max: 10, rest: 120, inc: 5, start: 30, aliases: ['Dumbbell Row'], note: 'Machine or incline bench — your lower back is not the limiter.' },
  dbrow:      { id: 'dbrow', name: 'One-Arm Dumbbell Row', kind: 'dumbbell', sets: 3, min: 8, max: 10, perSide: true, rest: 90, inc: 5, start: 40, note: 'Knee on the bench, reps per side.' },
  cablerow:   { id: 'cablerow', name: 'Seated Cable Row', kind: 'stack', sets: 3, min: 10, max: 12, rest: 90, inc: 5, start: 80, note: 'Neutral grip.' },
  rowm:       { id: 'rowm', name: 'Machine Row', kind: 'stack', sets: 3, min: 8, max: 12, rest: 90, inc: 10, start: 60, note: 'Chest stays on the pad.' },
  bbrow:      { id: 'bbrow', name: 'Barbell Bent-Over Row', kind: 'barbell', sets: 4, min: 6, max: 10, rest: 120, inc: 5, start: 95, note: 'Torso about 45°. Keep the load honest.' },
  pullup:     { id: 'pullup', name: 'Pull-Up', kind: 'weighted', sets: 4, min: 4, max: 8, rest: 120, inc: 5, start: 0, note: 'Neutral grip is fine. Add weight once 8 is clean.' },
  lat:        { id: 'lat', name: 'Lat Pulldown', kind: 'stack', sets: 3, min: 8, max: 12, rest: 90, inc: 5, start: 100, note: 'To the chest — never behind the neck.' },
  inclinepull: { id: 'inclinepull', name: 'Machine Incline Pull', kind: 'stack', sets: 3, min: 8, max: 12, rest: 90, inc: 10, start: 70, note: 'If the stack has a dial at the top, it adds a little weight between pins. Turn it only while the stack is resting.' },
  apu:        { id: 'apu', name: 'Assisted Pull-Up', kind: 'stack', sets: 3, min: 8, max: 10, rest: 90, inc: 5, start: 70, assist: true, note: 'Less assistance = progress.' },
  // Optional finishers (isolation — never replace a compound)
  pushdown:   { id: 'pushdown', name: 'Triceps Pushdown', kind: 'stack', finisher: true, sets: 2, min: 10, max: 12, rest: 60, inc: 5, start: 40 },
  ohext:      { id: 'ohext', name: 'Overhead Cable Extension', kind: 'stack', finisher: true, sets: 2, min: 10, max: 12, rest: 60, inc: 5, start: 30 },
  curl:       { id: 'curl', name: 'Dumbbell Curl', kind: 'dumbbell', finisher: true, sets: 2, min: 10, max: 12, rest: 60, inc: 5, start: 20 },
  hammer:     { id: 'hammer', name: 'Hammer Curl', kind: 'dumbbell', finisher: true, sets: 2, min: 10, max: 12, rest: 60, inc: 5, start: 20 },
  fly:        { id: 'fly', name: 'Cable Fly', kind: 'stack', finisher: true, sets: 2, min: 12, max: 15, rest: 60, inc: 5, start: 20 },
  lateral:    { id: 'lateral', name: 'Lateral Raise', kind: 'dumbbell', finisher: true, sets: 2, min: 12, max: 15, rest: 60, inc: 5, start: 10 },
  facepull:   { id: 'facepull', name: 'Face Pull', kind: 'stack', finisher: true, sets: 2, min: 15, max: 15, rest: 60, inc: 5, start: 30 },
};
for (const d of Object.values(EXERCISES)) d.effort = [T, d.tempo ? SLOW : null].filter(Boolean).join(' ');

/* Sessions: slots in order. Each slot lists its options (first = default);
   `sets` overrides an option's set count inside that slot. */
export const SESSIONS = {
  legsA: { id: 'legsA', name: 'Legs A', title: 'Legs A · quad focus', lower: true,
    warmup: '5 min bike or incline treadmill walk · 10 bodyweight squats · 10 leg swings each side',
    slots: [
      { id: 'squat', label: 'Squat pattern', options: ['hack', 'legpress', 'ssb', 'smithsquat', 'bss', 'squat'] },
      { id: 'hinge', label: 'Hinge', options: ['dbrdl', 'rdl', 'trapbar'] },
      { id: 'single', label: 'Single leg', options: ['bss', 'lunge'], sets: { bss: 2, lunge: 2 } },
      { id: 'legacc', label: 'Leg accessory', options: ['legcurl', 'legext'] },
      { id: 'calf', label: 'Calves', options: ['calf', 'seatedcalf'] },
    ] },
  upper: { id: 'upper', name: 'Upper Body', title: 'Upper Body · compounds first',
    warmup: '5 min easy bike or rower · arm circles · light band pull-aparts',
    superset: 'Pair each push with the pull after it: a set of one, then the other, 90 s rest between rounds — same work in about 60% of the time.',
    slots: [
      { id: 'press', label: 'Press', options: ['bench', 'dbbench', 'chestpress', 'leverchest', 'inclinem', 'incline', 'inclinebb', 'floorpress'] },
      { id: 'row', label: 'Row', options: ['row', 'dbrow', 'cablerow', 'rowm', 'bbrow'] },
      { id: 'press2', label: 'Second press', options: ['ohp', 'dbohp', 'ohpm', 'landmine', 'dip', 'closegrip'] },
      { id: 'pull', label: 'Vertical pull', options: ['pullup', 'lat', 'inclinepull', 'apu'] },
    ],
    finishers: ['pushdown', 'ohext', 'curl', 'hammer', 'fly', 'lateral', 'facepull'] },
  legsB: { id: 'legsB', name: 'Legs B', title: 'Legs B · hinge focus', lower: true,
    warmup: '5 min bike or incline treadmill walk · 10 glute bridges · 10 leg swings each side',
    slots: [
      { id: 'hinge', label: 'Hinge', options: ['rdl', 'trapbar', 'dbrdl', 'goodmorning'] },
      { id: 'glute', label: 'Second compound', options: ['hipthrust', 'bss', 'legpress'] },
      { id: 'legacc', label: 'Hamstrings', options: ['legcurl'] },
      { id: 'back', label: 'Lower back', options: ['backext', 'backextm'] },
      { id: 'calf', label: 'Calves', options: ['seatedcalf', 'calf'] },
    ] },
};
export const MAX_FINISHERS = 2;
export const QUEUE = ['legsA', 'upper', 'legsB', 'upper'];
export const CONDITIONING = [
  { id: 'zone2', name: 'Zone 2 walk or ride', detail: '30 min at 104–121 BPM. Always allowed.' },
  { id: 'sprints', name: 'Court sprints', detail: '8–10 × court length, 60–90 s rest. Stop when speed drops.' },
  { id: 'pickup', name: 'Pickup basketball', detail: 'Counts as the day’s hard session.' },
  { id: 'sled', name: 'Sled push', detail: '6–8 × 20 m on turf, full rest.' },
];
export const SAMPLE_WEEKS = [
  { title: 'With a Thursday game', days: ['Sun · Zone 2', 'Mon · Legs A + rows', 'Tue · Pickup', 'Wed · Upper (push/pull)', 'Thu · Easy walk + game', 'Fri · Off or Zone 2', 'Sat · Off'] },
  { title: 'No game this week', days: ['Mon · Legs A', 'Tue · Pickup + sprint finisher', 'Wed · Upper', 'Thu · Legs B or sprints', 'Fri · Light or off', 'Sat · Off', 'Sun · Zone 2'] },
];
// Basketball defaults: Thursday league is the game (guardrail); Tuesday pickup is a hard session.
export const DEFAULT_GAME_DOWS = [4];
export const DEFAULT_PICKUP_DOWS = [2];

const round5 = n => Math.round(n / 5) * 5;
const roundTo = (n, step) => Math.round(n / step) * step;
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const weekStartOf = d => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const weekKeyOf = d => { const x = weekStartOf(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const ymdOf = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
/* Is there basketball on a date? → 'game' (league) | 'pickup' | null.
   Neither is automatic (pickup is optional, the league has off weeks), so a day
   only counts once the owner taps it. `ballDays`: { 'YYYY-MM-DD': true | false }.
   Games already logged count too. */
export const ballCalendar = ({ gameDows = DEFAULT_GAME_DOWS, ballDays = {}, games = [] } = {}) => {
  const played = new Set(games.map(g => ymdOf(g.completed_at)));
  return date => {
    const key = ymdOf(date);
    if (!played.has(key) && ballDays[key] !== true) return null;
    return gameDows.includes(new Date(date).getDay()) ? 'game' : 'pickup';
  };
};
// Without a calendar, the weekdays alone decide.
const byWeekday = (gameDows, pickupDows = []) => d => gameDows.includes(d.getDay()) ? 'game' : pickupDows.includes(d.getDay()) ? 'pickup' : null;
const plusDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();

const SESSION_BY_NAME = Object.fromEntries(Object.values(SESSIONS).map(s => [s.name, s.id]));
export const sessionIdOf = w => (w && SESSION_BY_NAME[w.session_name]) || null;
export const exerciseByName = name => Object.values(EXERCISES).find(e => e.name === name || (e.aliases || []).includes(name)) || null;
export const isPlanWorkout = w => !!w && (!!sessionIdOf(w) || w.session_name === PLAN_SESSION.A || w.session_name === PLAN_SESSION.B);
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
      const rec = (w.exercises || []).find(e => names.includes(e.name) && !e.deload); // deload sets never steer progression, PRs or charts
      if (!rec) return null;
      const sets = setsOf(rec).filter(s => s.reps > 0);
      if (!sets.length) return null;
      return { date: new Date(w.logged_at), workoutId: w.id, name: rec.name, alias: rec.name !== def.name, sets,
        weight: Math.max(...sets.map(s => s.weight)), target: rec.target || null, rating: rec.rating || null };
    })
    .filter(Boolean).sort((a, b) => a.date - b.date);
}

// An option inside a slot (applies the slot's set override).
export function slotDef(slot, id) {
  const base = EXERCISES[id];
  const sets = slot && slot.sets && slot.sets[id];
  return sets ? { ...base, sets } : base;
}
// The option used last time in this slot (by the saved slot, else by any option's name), else the default.
export function rememberedChoice(history, sessionId, slot) {
  const plan = history.filter(w => sessionIdOf(w) === sessionId).sort((a, b) => new Date(b.logged_at) - new Date(a.logged_at));
  for (const w of plan) {
    const recs = w.exercises || [];
    const bySlot = recs.find(r => r.slot === slot.id);
    const rec = bySlot || recs.find(r => { const d = exerciseByName(r.name); return d && slot.options.includes(d.id); });
    if (rec) { const d = exerciseByName(rec.name); if (d && slot.options.includes(d.id)) return d.id; }
  }
  return slot.options[0];
}

export const stepOf = (def, micro = false) => {
  if (!def.inc) return 0;
  if (!micro) return def.inc;
  return def.kind === 'dumbbell' ? def.inc : def.lower ? 5 : 2.5;
};
const minLoad = def => ({ barbell: 45, dumbbell: 5, stack: 5, machine: 0, weighted: 0, bodyweight: 0 })[def.kind] ?? 0;
const missedBottom = (s, def) => s.sets.some(x => x.reps < def.min);

/* Today's load for an exercise, from its own history.
   - First time → a light starter load; you rate the top set (easy / right / too hard).
   - Rated easy last time → two steps up. Rated too hard → about 10% down.
   - All sets at the top of the range → add one step (+5 upper, +10 lower), reps back to the bottom.
   - All sets in range, not all at the top → same weight, one more rep.
   - Missed the bottom of the range → same weight. Missed twice in a row at that weight → drop 10% and rebuild. */
export function prescribe(def, sessions, { micro = false } = {}) {
  const step = stepOf(def, micro);
  const sign = def.assist ? -1 : 1;
  if (!sessions.length) return { firstTime: true, sets: def.sets, reps: def.min, weight: def.kind === 'bodyweight' ? 0 : def.start ?? 0, rule: 'start' };
  const last = sessions[sessions.length - 1];
  const w = last.weight;
  const base = { sets: def.sets, last, fromAlias: last.alias };
  if (def.kind === 'bodyweight') {
    const fewest = Math.min(...last.sets.map(s => s.reps));
    return { ...base, weight: 0, reps: Math.min(def.max, Math.max(def.min, fewest + (fewest >= def.min ? 1 : 0))), rule: 'bodyweight' };
  }
  if (last.rating === 'easy') return { ...base, weight: Math.max(minLoad(def), w + sign * 2 * step), reps: def.min, rule: 'easy' };
  if (last.rating === 'hard') {
    const down = def.assist ? roundTo(w * 1.1, 5) : Math.max(minLoad(def), roundTo(w * 0.9, step || 5));
    return { ...base, weight: down === w && !def.assist ? Math.max(minLoad(def), w - step) : down, reps: def.min, rule: 'hard' };
  }
  if (last.sets.every(s => s.reps >= def.max)) return { ...base, weight: Math.max(minLoad(def), w + sign * step), reps: def.min, rule: 'add' };
  if (!missedBottom(last, def)) {
    const fewest = Math.min(...last.sets.map(s => s.reps));
    return { ...base, weight: w, reps: Math.min(def.max, fewest + 1), rule: 'rep' };
  }
  const prev = sessions[sessions.length - 2];
  const twice = prev && prev.weight === w && missedBottom(prev, def);
  if (twice) {
    const drop = def.assist ? round5(w * 1.1) : Math.max(minLoad(def), roundTo(w * 0.9, step || 5));
    if (drop !== w) return { ...base, weight: drop, reps: def.min, rule: 'drop', from: w };
  }
  return { ...base, weight: w, reps: last.target?.reps || def.min, rule: 'hold' };
}

// "Wiped" readiness: about 10% lighter, rounded to the exercise's step.
export const wipedLoad = (def, w, micro = false) => {
  if (!w || def.kind === 'bodyweight') return w;
  if (def.assist) return roundTo(w * 1.1, 5);
  const unit = micro && !def.lower && def.kind !== 'dumbbell' ? 2.5 : 5;
  const down = roundTo(w * 0.9, unit);
  return Math.max(minLoad(def), down < w ? down : w - unit);
};
// Two ramp-up sets before the first heavy compound: ~50% × 8, ~75% × 4.
// With plates, each side is rounded down to a whole 5 lb, so it's quick to load.
export function rampSets(def, w) {
  if (!w || def.kind === 'bodyweight' || def.kind === 'weighted' || def.assist) return [];
  const floor = minLoad(def);
  const bar = def.kind === 'barbell' ? 45 : 0;
  const plates = !def.oneEnd && (def.kind === 'barbell' || def.kind === 'machine');
  const easy = x => Math.max(floor, plates ? bar + 10 * Math.floor(Math.max(0, x - bar) / 10) : round5(x));
  return [{ reps: 8, weight: easy(w * 0.5) }, { reps: 4, weight: easy(w * 0.75) }];
}

export const unitOf = def => def.kind === 'dumbbell' ? 'lb each' : def.kind === 'machine' ? 'lb plates' : 'lb';
export const loadText = (def, w) => def.kind === 'bodyweight' ? 'Bodyweight' : def.kind === 'weighted' ? (w ? `Bodyweight + ${w} lb` : 'Bodyweight') : `${w} ${unitOf(def)}`;
export const repsText = sets => sets.map(s => s.reps).join(', ');
export const schemeText = def => `${def.sets} × ${def.min === def.max ? def.min : `${def.min}–${def.max}`}${def.perSide ? '/side' : ''}`;
export function progressionLine(def, p) {
  if (p.firstTime) return { last: 'First time on this exercise', today: `Today: ${loadText(def, p.weight)} × ${p.reps} — a light start` };
  const l = p.last;
  const lastName = p.fromAlias ? ` (${l.name})` : '';
  return { last: `Last time${lastName}: ${loadText(def, l.weight)} × ${repsText(l.sets)}`, today: `Today: ${loadText(def, p.weight)} × ${p.reps}` };
}
export const ruleText = (def, p) => ({
  start: 'Light on purpose. After your last set, tell the app how it felt and it calibrates from there.',
  easy: 'You rated it easy last time — two steps up.',
  hard: 'You rated it too hard last time — about 10% lighter.',
  add: def.assist ? `You hit ${def.max} on every set — less assistance today.` : `You hit ${def.max} on every set — weight goes up.`,
  rep: 'Same weight — aim for one more rep.',
  hold: `Same weight — you missed ${def.min} on a set last time.`,
  drop: `Missed ${def.min} two sessions in a row at ${p.from} — down 10% to rebuild.`,
  bodyweight: '',
}[p.rule] || '');

/* The session list for a plan session: slots (with chosen options) then optional finishers. */
export function sessionExercises(sessionId, { choice = {}, finishers = [], history = [] } = {}) {
  const s = SESSIONS[sessionId];
  const main = s.slots.map(slot => {
    const id = choice[slot.id] && slot.options.includes(choice[slot.id]) ? choice[slot.id] : rememberedChoice(history, sessionId, slot);
    return { slot: slot.id, label: slot.label, options: slot.options, def: slotDef(slot, id) };
  });
  const fin = (s.finishers || []).filter(id => finishers.includes(id)).slice(0, MAX_FINISHERS)
    .map(id => ({ slot: `fin:${id}`, label: 'Finisher', options: [id], def: EXERCISES[id], finisher: true }));
  return [...main, ...fin];
}

/* Deload: after 6 training weeks (sooner, from 4, if lifts are stalling) one
   week runs lighter: same exercises, about half the sets, about 20% less
   weight. It switches on by itself on a Monday and off the next Monday.
   - A training week has at least two plan sessions; the week in progress never counts.
   - A deload week, or a week with no lifting at all, restarts the count.
   - state (a preference): { on: weekKey } = started by hand, { off: weekKey } = "not this week".
   - Everything is judged on finished weeks, so the answer can't flip mid-week. */
export const DELOAD = { early: 4, due: 6, max: 8 };
const isDeloadWorkout = w => (w.exercises || []).some(e => e.deload);
const shiftWeeks = (d, n) => { const x = weekStartOf(d); x.setDate(x.getDate() + 7 * n); return x; };
export function deloadStatus(history, state, now = new Date()) {
  const thisWeek = weekKeyOf(now), { on, off } = state || {};
  const byWeek = new Map();
  for (const w of history.filter(isPlanWorkout)) { const k = weekKeyOf(w.logged_at); byWeek.set(k, [...(byWeek.get(k) || []), w]); }
  let weeks = 0;
  for (let i = 1; ; i++) {
    const list = byWeek.get(weekKeyOf(shiftWeeks(now, -i)));
    if (!list || list.some(isDeloadWorkout)) break;
    if (list.length >= 2) weeks++;
  }
  // Stalling: three or more lifts in the last two finished weeks missed their rep range or were rated too hard.
  const recent = [1, 2].flatMap(i => byWeek.get(weekKeyOf(shiftWeeks(now, -i))) || []);
  const stalls = recent.flatMap(w => w.exercises || []).filter(r => { const d = exerciseByName(r.name); return r.rating === 'hard' || (d && setsOf(r).some(s => s.reps > 0 && s.reps < d.min)); }).length;
  const stalling = weeks >= DELOAD.early && stalls >= 3;
  const due = weeks >= DELOAD.due || stalling;
  const active = off !== thisWeek && (on === thisWeek || due);
  const reason = on === thisWeek && !due ? 'You started this one yourself.'
    : weeks >= DELOAD.due ? `You’ve trained ${weeks} weeks since your last break.` : `${weeks} weeks in, and some lifts are stalling.`;
  return { active, due, weeks, postponed: due && off === thisWeek, overdue: weeks >= DELOAD.max, reason,
    ends: shiftWeeks(now, 1), next: shiftWeeks(now, due ? 1 : DELOAD.due - weeks) };
}
export function deloadLoad(def, p) {
  if (def.kind === 'bodyweight') return 0;
  if (!p.last) return p.weight;
  if (def.assist) return roundTo(Math.max(p.last.weight, p.weight) * 1.2, 5);
  return Math.max(minLoad(def), Math.min(p.last.weight, roundTo(Math.min(p.last.weight, p.weight) * 0.8, 5)));
}
export const deloadSets = sets => Math.max(1, Math.ceil(sets / 2));

/* The queue: Legs A → Upper → Legs B → Upper. The next session follows the
   last plan session you did, whenever that was — nothing is ever "missed". */
export function queueNext(history) {
  const plan = history.filter(w => sessionIdOf(w)).sort((a, b) => new Date(b.logged_at) - new Date(a.logged_at));
  const last = plan[0] ? sessionIdOf(plan[0]) : null;
  if (!last) return { next: 'legsA', last: null };
  if (last !== 'upper') return { next: 'upper', last: plan[0] };
  const lastLegs = plan.find(w => sessionIdOf(w) !== 'upper');
  return { next: lastLegs && sessionIdOf(lastLegs) === 'legsA' ? 'legsB' : 'legsA', last: plan[0] };
}
export function upcoming(nextId, count = 4) {
  // Position in QUEUE: legs A/B are followed by upper, upper by the other legs.
  const out = [nextId];
  let legs = nextId === 'upper' ? null : nextId;
  while (out.length < count) {
    const prev = out[out.length - 1];
    if (prev === 'upper') { legs = legs === 'legsA' ? 'legsB' : 'legsA'; out.push(legs); } else out.push('upper');
  }
  return out;
}

const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hardCardioTypes = new Set(['game', 'tabata', 'long_interval', 'cross_training', 'sprints']);
export function hardThisWeek(history, cardioSessions = [], now = new Date()) {
  const k = weekKeyOf(now);
  const lifts = history.filter(w => isPlanWorkout(w) && weekKeyOf(w.logged_at) === k).length;
  const cardio = cardioSessions.filter(c => hardCardioTypes.has(c.workout_type) && weekKeyOf(c.completed_at) === k).length;
  return lifts + cardio;
}

/* The owner's goal: 3–4 gym days a week, with basketball on top. Three lifts
   always fit; a fourth only when the week has at most one other hard session. */
export const WEEKLY_LIFTS = { min: 3, max: 4, hard: 5 };
export const liftsThisWeek = (history, now = new Date()) => history.filter(w => isPlanWorkout(w) && weekKeyOf(w.logged_at) === weekKeyOf(now)).length;
const weekFull = (lifts, hard) => lifts >= WEEKLY_LIFTS.max || (lifts >= WEEKLY_LIFTS.min && hard >= WEEKLY_LIFTS.hard) || hard > WEEKLY_LIFTS.hard;
/* The day after basketball, heavy legs wait — unless waiting would leave the
   week short of three lifts. */
export function legsShouldWait({ history = [], gameDows = DEFAULT_GAME_DOWS, pickupDows = DEFAULT_PICKUP_DOWS, restDows = [], date = new Date(), ball = byWeekday(gameDows, pickupDows) }) {
  if (!ball(plusDays(date, -1))) return false;
  let left = 0;
  for (let d = date; d.getDay() !== 0;) { d = plusDays(d, 1); if (!ball(d) && !restDows.includes(d.getDay())) left++; }
  return liftsThisWeek(history, date) + left >= WEEKLY_LIFTS.min;
}

/* What today should be. One calendar rule: no heavy legs within 2 days of a
   game — a legs session swaps for Upper (or Zone 2 if Upper was in the last
   2 days). A session already done today means nothing else is crammed in. */
export function todayPlan({ history = [], cardioSessions = [], gameDows = DEFAULT_GAME_DOWS, now = new Date(), ball = byWeekday(gameDows) } = {}) {
  const { next, last } = queueNext(history);
  const doneToday = history.filter(w => isPlanWorkout(w) && sameDay(w.logged_at, now));
  const hard = hardThisWeek(history, cardioSessions, now);
  const base = { next, queue: upcoming(next), hard };
  if (doneToday.length) return { ...base, kind: 'done', done: doneToday[0], session: null };
  if (ball(now) === 'pickup') return { ...base, kind: 'ball', session: null, reason: 'Pickup is your workout today. No lifting needed.' };
  const gameIn = [0, 1, 2].find(i => ball(plusDays(now, i)) === 'game');
  if (SESSIONS[next].lower && gameIn != null) {
    const gameDay = gameIn === 0 ? 'today' : gameIn === 1 ? 'tomorrow' : DOW[(now.getDay() + gameIn) % 7];
    const lastUpper = history.filter(w => sessionIdOf(w) === 'upper').sort((a, b) => new Date(b.logged_at) - new Date(a.logged_at))[0];
    const upperRecent = lastUpper && (startOfDay(now) - startOfDay(lastUpper.logged_at)) / 86400000 <= 2;
    if (upperRecent) return { ...base, kind: 'conditioning', session: null, reason: `Game ${gameDay} — legs wait, and you did Upper recently. Zone 2 today; ${SESSIONS[next].name} after the game.` };
    return { ...base, kind: 'lift', session: 'upper', swapped: next, reason: `Game ${gameDay} — legs stay fresh. Upper today; ${SESSIONS[next].name} after the game.` };
  }
  if (weekFull(liftsThisWeek(history, now), hard)) return { ...base, kind: 'conditioning', session: null, overload: true, reason: `${hard} hard sessions this week already — Zone 2 today keeps you fresh.` };
  if ([1, 2].every(i => history.some(w => isPlanWorkout(w) && sameDay(w.logged_at, plusDays(now, -i))))) return { ...base, kind: 'conditioning', session: null, overload: true, spacing: true, reason: 'You lifted two days in a row. An easy zone 2 day lets your body catch up.' };
  return { ...base, kind: 'lift', session: next, last };
}

/* The next day that suits a lift, after today, and what each day until then is
   for. Uses todayPlan's rules for each day, plus: no lifting on rest, league or
   pickup days, and legs wait the day after basketball (legsShouldWait). Games
   still to come that week count toward the weekly limit. */
export function nextWorkout({ history = [], cardioSessions = [], gameDows = DEFAULT_GAME_DOWS, pickupDows = DEFAULT_PICKUP_DOWS, restDows = [], now = new Date(), ball = byWeekday(gameDows, pickupDows) } = {}) {
  const before = [];
  for (let i = 1; i <= 14; i++) {
    const date = startOfDay(now); date.setDate(date.getDate() + i); date.setHours(12);
    if (ball(date)) { before.push({ date, kind: ball(date) }); continue; }
    if (restDows.includes(date.getDay())) { before.push({ date, kind: 'rest' }); continue; }
    const plan = todayPlan({ history, cardioSessions, ball, now: date });
    const planned = before.filter(b => (b.kind === 'game' || b.kind === 'pickup') && weekKeyOf(b.date) === weekKeyOf(date)).length;
    if (plan.kind !== 'lift') { before.push({ date, kind: 'easy', why: plan.spacing ? 'spacing' : plan.overload ? 'full' : 'pregame' }); continue; }
    const lifts = liftsThisWeek(history, date);
    if (weekFull(lifts, plan.hard + planned)) { before.push({ date, kind: 'easy', why: 'full' }); continue; }
    if (SESSIONS[plan.session].lower && legsShouldWait({ history, ball, restDows, date })) { before.push({ date, kind: 'easy', why: 'postgame' }); continue; }
    return { date, session: plan.session, swapped: plan.swapped || null, before, liftNo: lifts + 1 };
  }
  return null;
}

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

/* Active weeks: weeks with at least two plan sessions. A running total that
   only ever grows — a busy or sick week never "breaks" anything. */
export function liftStreak(history, _options = {}, now = new Date()) {
  const perWeek = new Map();
  for (const w of history.filter(isPlanWorkout)) { const k = weekKeyOf(w.logged_at); perWeek.set(k, (perWeek.get(k) || 0) + 1); }
  const active = [...perWeek.values()].filter(n => n >= 2).length;
  return { activeWeeks: active, best: active, current: active, thisWeek: perWeek.get(weekKeyOf(now)) || 0 };
}

const SQUAT_IDS = ['squat', 'ssb', 'hack', 'smithsquat'];
const PRESS_IDS = ['bench', 'floorpress', 'inclinebb', 'closegrip'];
const HINGE_IDS = ['rdl', 'trapbar'];
const bestOf = (b, ids, field) => Math.max(0, ...ids.map(id => (b[id] ? b[id][field] : 0)));

export function liftBadges(history, streak) {
  const plan = history.filter(isPlanWorkout).length;
  const b = bests(history);
  const prs = personalRecords(history).length;
  const squat = bestOf(b, SQUAT_IDS, 'weight'), press = bestOf(b, PRESS_IDS, 'weight'), hinge = bestOf(b, HINGE_IDS, 'weight');
  return [
    { id: 'lift1', emoji: '🏋️', name: 'First lift', desc: 'Finish your first plan session', goal: 1, value: plan },
    { id: 'lift10', emoji: '🔟', name: 'Ten in the books', desc: 'Finish 10 plan sessions', goal: 10, value: plan },
    { id: 'lift25', emoji: '💯', name: 'Regular', desc: 'Finish 25 plan sessions', goal: 25, value: plan },
    { id: 'pr1', emoji: '⭐', name: 'First PR', desc: 'Set a personal record', goal: 1, value: prs },
    { id: 'squat135', emoji: '🦵', name: 'Squat 135', desc: '135 lb on any squat pattern (barbell, safety bar, hack or Smith)', goal: 135, value: squat },
    { id: 'squat185', emoji: '🦵', name: 'Squat 185', desc: '185 lb on any squat pattern', goal: 185, value: squat },
    { id: 'squat225', emoji: '🔥', name: 'Squat 225', desc: '225 lb on any squat pattern', goal: 225, value: squat },
    { id: 'bench135', emoji: '💪', name: 'Press 135', desc: 'Bench or floor press 135 lb', goal: 135, value: press },
    { id: 'bench185', emoji: '💪', name: 'Press 185', desc: 'Bench or floor press 185 lb', goal: 185, value: press },
    { id: 'dead225', emoji: '🏗️', name: 'Hinge 225', desc: 'Romanian or trap-bar deadlift 225 lb', goal: 225, value: hinge },
    { id: 'streak4', emoji: '📅', name: '4 active weeks', desc: 'Four weeks with 2+ sessions (they don’t need to be in a row)', goal: 4, value: streak ? streak.activeWeeks || 0 : 0 },
  ].map(a => ({ ...a, unlocked: a.value >= a.goal, progress: Math.min(1, a.value / a.goal) }));
}

// Strength score: best estimated 1RMs of a squat pattern + a barbell press + a hinge.
export function strengthScore(history) {
  const b = bests(history);
  const parts = [
    { id: 'squat', name: 'Squat', e1rm: bestOf(b, SQUAT_IDS, 'e1rm') },
    { id: 'press', name: 'Press', e1rm: bestOf(b, PRESS_IDS, 'e1rm') },
    { id: 'hinge', name: 'Hinge', e1rm: bestOf(b, HINGE_IDS, 'e1rm') },
  ];
  return { score: parts.reduce((n, p) => n + p.e1rm, 0), parts, squat: parts[0].e1rm };
}

/* The road to the dunk, in things they can really do. `stages` holds the date
   each one was ticked off: { grab: '2027-01-01' }; anything below the highest
   one counts as done too. */
export const DUNK_STAGES = [
  { id: 'net', name: 'Touch the net' },
  { id: 'rim', name: 'Touch the rim' },
  { id: 'grab', name: 'Grab the rim' },
  { id: 'tennis', name: 'Dunk a tennis ball' },
  { id: 'dunk', name: 'Dunk a basketball' },
];
export const dunkLevel = (stages = {}) => DUNK_STAGES.reduce((n, s, i) => stages && stages[s.id] ? i : n, 0);
// Ticking adds the day; un-ticking steps back to the milestone below.
export function setDunkStage(stages, id, day) {
  if (day) return { ...(stages || {}), [id]: day };
  const at = DUNK_STAGES.findIndex(s => s.id === id), out = {};
  DUNK_STAGES.slice(0, at).forEach((s, i) => { if ((stages || {})[s.id] || i === at - 1) out[s.id] = (stages || {})[s.id] || true; });
  return out;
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

// Turn a finished in-app session into a `workouts` row payload.
export function workoutPayload(sessionId, entries, when = new Date(), { deload = false } = {}) {
  const exercises = entries.map(({ def, sets, target, slot, rating }) => {
    const done = sets.filter(s => s.done && s.reps > 0).map(s => ({ reps: Number(s.reps), weight: Number(s.weight) || 0 }));
    if (!done.length) return null;
    const hands = def.kind === 'dumbbell' ? 2 : 1;
    const volume = def.assist || def.kind === 'bodyweight' ? 0 : done.reduce((n, s) => n + s.weight * s.reps * hands, 0);
    return { name: def.name, kind: def.kind, ...(slot ? { slot } : {}), sets: done.length, reps: done.map(s => s.reps).join(','), weight: Math.max(...done.map(s => s.weight)),
      set_details: done, volume, target: target ? { weight: target.weight, reps: target.reps, min: def.min, max: def.max } : { min: def.min, max: def.max },
      ...(rating ? { rating } : {}), ...(deload ? { deload: true } : {}) };
  }).filter(Boolean);
  const name = SESSIONS[sessionId] ? SESSIONS[sessionId].name : PLAN_SESSION[sessionId] || sessionId;
  return { session_name: name, color: '#E0451A', total_volume: exercises.reduce((n, e) => n + e.volume, 0), exercises, logged_at: when.toISOString() };
}
