-- Applied to production 2026-12-16 (recorded as backup_before_lifting_plan_20261216).
-- Read-only snapshot of training data before the A/B lifting plan upgrade.
-- Not exposed to the API (no grants to anon/authenticated); safe to drop once no longer needed.
create schema if not exists backup_20261216;
revoke all on schema backup_20261216 from public, anon, authenticated;
create table backup_20261216.workouts as table public.workouts;
create table backup_20261216.weight_log as table public.weight_log;
create table backup_20261216.cardio_sessions as table public.cardio_sessions;
create table backup_20261216.user_state as table public.user_state;
create table backup_20261216.reminder_settings as table public.reminder_settings;
revoke all on all tables in schema backup_20261216 from public, anon, authenticated;
