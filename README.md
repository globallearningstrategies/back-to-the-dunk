# The Work — Build Your Engine

A personal basketball conditioning, training and nutrition app built with React, Supabase and Vercel. Engine is the central training-load metric; recorded court check-ins help relate it to personal game experience.

## Development

Use Node 22 or later. Run `npm ci`, configure the public Supabase URL and publishable/anon key using `.env.example`, then run `npm start`. Never put a service-role key or external-service password in `REACT_APP_*` variables.

Run `npm run lint`, `npm test -- --runInBand`, and `npm run build`. GitHub Actions runs these checks on pushes and pull requests. Tests use isolated fixtures and do not send login emails or reminders.

## Code layout

- `src/App.js`: authentication boundary, navigation and logging orchestration.
- `src/auth.js`: email-code sign-in.
- `src/data/`: account-filtered queries, checked mutations, persistent drafts, cloud syncing and tests.
- `src/model.js`: training calculations, constants and design tokens.
- `src/engine.js`, `src/engine-ui.js`, `src/engine.css`: Engine calculations, weekly goals, court check-ins and the main experience.
- `src/WorkoutFlow.js`: focused lifting and interval sessions, partial sets and timer recovery.
- `src/FoodJournal.js`: individual food entries, portions, favorites and repeat logging.
- `src/shooting.js`: three-point shooting log (100-shot sessions, makes, percentage trends). Stored in the synced `shooting` map; it never changes the Engine score.
- `src/GameDayWarmup.js`: the 10-minute, 4-phase pre-game warm-up (optional countdown with chimes/vibration, Skip/Next, check-off mode, screen kept awake). Its card leads Today on game nights.
- `src/insights.js`: game insights — points after a hard vs light day before, and Engine vs points.
- `src/WeightScreen.js`: weight progress toward your own start/goal (set in Settings) and the body settings form.
- `src/weightHistory.js`: long-range weight history chart (1M–All ranges, daily weigh-ins plus a smoothed trend line, goal line, tap-to-scrub) and a year-by-year summary. Fed by the full `weight_log` (Weight Gurus history back to 2019) plus optional pre-2019 estimates stored in `user_state` key `weightEstimates` (`{ source, points: [[date, lb]] }`), drawn dashed and never counted as weigh-ins.
- `src/lifting.js`: the lifting plan. Sessions rotate in a queue (Legs A → Upper Body → Legs B → Upper Body) instead of fixed weekdays; each session is a list of slots (squat pattern, hinge, press, row, …) with several options per slot, and swaps never leave the slot. Tall-lifter and mid-40s rules are built in (hack squat / leg press first, chest-supported rows, dumbbell and machine variants, 1–2 reps in reserve, 2–3 s lowering on presses, two ramp-up sets, at most 2 optional isolation finishers). Loads come from each exercise's own history: light start + effort rating the first time, +5 lb upper / +10 lb lower at the top of the range (micro-plates: 2.5 / 5), repeat on a miss, −10% after two misses. `todayPlan` applies the only calendar rule — no heavy legs within 2 days of a league game (Settings → League game days) — plus one session a day and a 4-hard-sessions-a-week cap. Also PRs, XP, active weeks (never reset), badges, strength score and the dunk meter.
- `src/LiftWorkout.js`: one-exercise-per-screen gym flow with the "Last time → Today" line, ±5 lb, plate/dumbbell/stack visuals (`src/plates.js`), one-tap Done, rest timer. Locked to a preview until Settings → Shoulder cleared.
- `src/liftGame.js`: level card, PR celebration, strength charts, Rim grab → Dunk meter. `src/weekPlan.js`: Plan tab week and Today's item.
- `src/data/outbox.js`: offline queue — games, sessions, walks, lifts and weigh-ins saved with no connection are kept on the device and synced in order later.
- `src/seasons.js`: named seasons (each runs until the next starts) used by season stats and game insights.
- `src/recap.js`: weekly recap card (Mon–Sun). `src/pregame.js`: sleep/legs pre-game check. `src/conditioningTest.js`: 12-minute test (VO₂max) trend.
- `src/exportData.js`: CSV/JSON export from Settings.
- `src/ActivityLog.js`: the unified, filterable activity feed.
- `src/ui.js`: shared controls (bottom sheet, switch, icons) and notifications.
- `src/training.js`, `statistics.js`, `nutrition.js`, `logging.js`, `home.js`: feature screens.

## Reliability and syncing

History loads in ordered, account-filtered pages. Lifetime statistics use complete history; a failed page shows a retry screen instead of partial totals. Writes check errors and returned rows. Failed deletes retain entries, failed edits stay open, and repeated submissions are guarded while a write is pending. Undo restores generated IDs correctly.

Workout selections, weights and dates persist under an account-specific browser key. Reopening offers **Resume workout**. Signing out unmounts account state.

Focused workouts preserve per-set reps and weights, including partial sessions and swaps. Interval timers persist elapsed time and running timestamps; they resume across refreshes. Saving records actual elapsed minutes and the user's effort rating. Session records still require a successful server write; unsuccessful saves retain the draft.

## Engine experience

Today leads with the existing Engine score, its seven-day change, personal best and next action. Zone 2 is treated as the foundation: the app tracks weekly zone 2 minutes against a goal (default 150, set in Settings), the week's 80/20 balance of easy vs hard conditioning minutes, and splits the Engine into aerobic base and top end (`src/aerobic.js`). The planner makes zone 2 walks the default on open days, sizes them to the minutes left, and swaps a Tabata for zone 2 when the week is under 60% easy. The score formula is unchanged: conditioning load is duration × effort, zone 2 (brisk) walks count in full at effort 4, easy walks use half weight, and each day applies the existing 41/42 decay before adding load/42. Engine is a training-load model, not a measured fitness or readiness score. Recovery-day decreases are expected.

Weekly goals use Monday–Sunday. A target is saved per week, beginning when this version is opened. Changing this week's goal preserves previous saved goals. Motivation celebrates these goals and Engine milestones rather than daily training streaks.

Court ratings (Struggled, Solid, Strong) are separate from existing fourth-quarter-legs check-ins. Each game's comparison uses the Engine calculated before that game, excluding its own contribution and later sessions. Correcting historical training recalculates the comparison.

New food entries add to existing daily nutrition totals without migrating or duplicating them. Each entry and favorite has its own account-owned `user_state` key; portions, edits, deletes and undo update the derived totals. Preferences, weekly goals and court ratings use the same existing sync and isolation rules. No database schema change is needed for this release.

Nutrition, body settings, supplements, schedules, check-ins and fitness-test history sync through `public.user_state`. Most records are separate per day or property, so an edit to one day cannot overwrite another day. Simultaneous edits to the same field use the latest successful write. Pending edits remain on the originating device and retry on focus, reconnect, and every 30 seconds. Keep that browser's storage until pending changes sync.

### Import existing browser data

After signing in on the original device, choose **Import my saved data** only if those records belong to the current account. Import fills missing cloud fields, preserves existing cloud values and deletion markers, and marks the legacy data as claimed on that browser. It preserves the original browser records. Other devices load the imported records after syncing.

See [Supabase operations](supabase/README.md) for migration and backend details.
