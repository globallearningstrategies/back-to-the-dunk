# Supabase operations

## Applied migration

`migrations/20260915145746_user_data_sync_and_indexes.sql` matches the version recorded in production. It adds account-owned cloud state, six user-reference indexes and eight optimized policies. Existing training data is preserved.

The migration passed a rolled-back rehearsal with `tests/account_isolation.sql`. The test also passed after applying the migration. It verifies owner reads/writes, cross-account denial, ownership-transfer denial, anonymous-access denial and deletion markers. Fixtures are rolled back; no email or push endpoints are invoked. Run as database owner with a SQL client that stops on errors.

Supabase advisors confirmed that the missing-user-index and repeated-auth-function findings cleared. New indexes may remain marked unused until real traffic uses them.

## Schema reference

`schema-baseline.json` captures pre-change public database metadata. `schema-baseline.sql` reconstructs it for a **new disposable Supabase project**; do not apply it over production. For a new test project, apply that reference first, then the migration. User data, secrets, cron commands and platform-managed schemas are excluded.

Older production migrations predate this snapshot. Compare remote migration history before pushing or repairing migrations; the new migration is already applied.

## Edge Functions

The six deployed functions are versioned under `functions/`, with JWT-verification settings in `config.toml`. They were not invoked or redeployed in this release. Source now accepts `VAPID_SUBJECT`, falling back to the project URL instead of embedding a personal email.

Keep Weight Gurus credentials, the service-role key and VAPID keys in Supabase. `app_config` intentionally has RLS without client policies. Never commit secret-bearing cron commands.

Before a future backend redeployment, review scheduler authorization and ownership assumptions. The captured Weight Gurus job chooses the first auth user, and the engine reminder aggregates across accounts. These existing scheduled jobs were not redesigned in this frontend/database reliability release. Multiple-user scheduling requires explicit owner mapping and per-user aggregation.

## Game-night reminder

`functions/game-reminder` (deployed 2026-11-22, cron job `game-reminder-dispatch`, every 15 minutes like the D3 and engine reminders) sends a push around 22:00 ET on game nights if no game has been logged that day; tapping it opens `/?log=game`. It follows the app's game nights (this week's planner selection, else the recurring schedule) and reads `reminder_settings` row `game` (default 22:00, enabled; the row is created on the first send). Like the engine reminder, it is single-owner. The cron command was created by copying the engine reminder's command with only the function path changed, so it carries the same authorization header; never commit that command.

## Weekly recap

`functions/weekly-recap` (deployed 2026-11-23, cron job `weekly-recap-dispatch`, every 15 minutes) sends one push on Sundays after `reminder_settings('recap').send_time` (default 19:00 ET): sessions this week, Engine and its weekly change, games with best points/rebounds, threes and %, brisk walks. Tapping opens `/?recap=week`. Its cron command was copied from the engine reminder's with only the function path changed. Single-owner, like the other reminders.

## Game stats migration

`migrations/20261123011532_add_more_game_stats_to_cardio_sessions.sql` (applied 2026-11-23) adds optional `assists`, `steals` and `threes_made` to `cardio_sessions` with 0–200 checks.

## Backup before the lifting plan (2026-12-16)

Schema `backup_20261216` holds read-only copies of `workouts`, `weight_log`, `cardio_sessions`, `user_state` and `reminder_settings` taken before the A/B lifting upgrade (row counts verified equal to live). No grants to `anon`/`authenticated`. A JSON copy was also given to the owner. `game-reminder` was redeployed (v2) for Tuesday + Thursday game nights.

## Remaining advisor notices

`pg_net` reports `extrelocatable = false`; it cannot be moved using `ALTER EXTENSION ... SET SCHEMA`. Reinstalling it can disrupt cron/reminders, so it was preserved. Address this with a dependency-aware backup and maintenance window.

Leaked-password protection is disabled; the UI uses email codes. Revisit before enabling passwords. Fixed Auth connection allocation is an informational scaling notice.

## Release and rollback

Apply database additions before their frontend; this migration is already applied. A frontend rollback can retain the new table and indexes, preserving cloud records. Do not drop `user_state` as a rollback.

The connected Vercel account did not expose this project, although GitHub records prior Vercel deployment status. Verify the new commit's deployment status and the deployed app before declaring the release live.

## Rest timer push

`functions/rest-timer` + table `rest_timers` (migration `20261221000000_rest_timers.sql`) send a "Rest's over" push when a between-sets rest ends while the app is in the background. Cron job `rest-timer-dispatch` runs every 5 seconds; its command is the engine reminder's with the function path changed plus `where exists (…a due, unsent row…)`, so nothing is called unless a rest is due. Never commit that command. `rest-timer-log-cleanup` trims that job's run log daily.

## Deload week alert

`functions/deload-reminder` (cron job `deload-reminder-dispatch`, every 15 minutes) sends one push on the Monday a deload week is due, after `reminder_settings('deload').send_time` (default 08:00 ET). The rule lives in `deload.js` and mirrors `deloadStatus` in `src/lifting.js`; `src/deloadReminder.test.js` checks they agree. Its cron command is the engine reminder's with only the function path changed; never commit it. Single-owner, like the other reminders.
