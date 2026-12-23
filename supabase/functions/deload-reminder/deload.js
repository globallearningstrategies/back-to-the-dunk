// Is a deload week due? Mirrors deloadStatus() in src/lifting.js (kept in step by
// src/deloadReminder.test.js). Days are YYYY-MM-DD strings in the owner's time zone.
export const PLAN_NAMES = ["Legs A", "Upper Body", "Legs B", "Lift A", "Lift B"];
const EARLY = 4, DUE = 6;
export const addDays = (day, n) => { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const mondayOf = day => addDays(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
const repsOf = r => Array.isArray(r.set_details) ? r.set_details.map(s => Number(s.reps)) : String(r.reps ?? "").split(",").map(Number);

// workouts: [{ session_name, day, exercises }]; state: the app's preferences:deload value.
export function deloadDue(workouts, state, today) {
  const week = mondayOf(today), { on, off } = state || {};
  const byWeek = new Map();
  for (const w of workouts) if (PLAN_NAMES.includes(w.session_name)) { const k = mondayOf(w.day); byWeek.set(k, [...(byWeek.get(k) || []), w]); }
  let weeks = 0;
  for (let i = 1; ; i++) {
    const list = byWeek.get(addDays(week, -7 * i));
    if (!list || list.some(w => (w.exercises || []).some(e => e.deload))) break;
    if (list.length >= 2) weeks++;
  }
  const recent = [1, 2].flatMap(i => byWeek.get(addDays(week, -7 * i)) || []).flatMap(w => w.exercises || []);
  const stalls = recent.filter(r => r.rating === "hard" || (r.target && repsOf(r).some(n => n > 0 && n < r.target.min))).length;
  const stalling = weeks >= EARLY && stalls >= 3;
  return { active: off !== week && (on === week || weeks >= DUE || stalling), weeks, stalling };
}
