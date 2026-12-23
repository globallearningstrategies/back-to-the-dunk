-- Rest timer pushes: while a between-sets rest is running, the app keeps one
-- row here with when it ends. The rest-timer function (called by the
-- rest-timer-dispatch cron job every 5 seconds, only when a row is due) sends
-- a "rest's over" push and marks the row sent. The app deletes the row when
-- the rest is skipped or ends while the app is on screen.
create table if not exists public.rest_timers (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  ends_at timestamptz not null,
  label text,
  sent boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.rest_timers enable row level security;
create policy "owner all" on public.rest_timers to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create index if not exists rest_timers_due on public.rest_timers (ends_at) where not sent;
