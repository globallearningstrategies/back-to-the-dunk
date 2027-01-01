-- Walks from the Apple Watch, each counted once.
-- Two iPhone automations call the `walk` edge function when a watch walk
-- starts and ends; it calls walk_event(). A walk already logged in the app is
-- linked instead of added, and a walk logged in the app afterwards replaces the
-- automatic one (trigger below). Automatic rows carry exercises[0].apple.

create schema if not exists backup_20270101;
revoke all on schema backup_20270101 from public, anon, authenticated;
create table backup_20270101.workouts as table public.workouts;

create table if not exists public.walk_links (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  key text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  started_at timestamptz,          -- a watch walk in progress
  start_seen_at timestamptz,       -- last time each link was used (setup screen)
  end_seen_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.walk_links enable row level security;
create policy "owner reads" on public.walk_links for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner creates" on public.walk_links for insert to authenticated with check ((select auth.uid()) = user_id);
revoke all on public.walk_links from anon, authenticated;
grant select, insert (user_id) on public.walk_links to authenticated;
grant all on public.walk_links to service_role;

-- Is an app entry the same walk as a watch walk [s, e]? 2 = covers the same
-- time (app entries are stamped when the walk ends), 1 = probably: stamped with
-- the start time, or a similar length logged up to 3 hours later, 0 = no.
create or replace function public.walk_match(s timestamptz, e timestamptz, logged timestamptz, mins numeric)
returns int language sql immutable set search_path = '' as $$
  select case
    when extract(epoch from least(e, logged) - greatest(s, logged - mins * interval '1 minute'))
      >= 0.5 * least(extract(epoch from e - s), mins * 60) then 2
    when abs(mins - extract(epoch from e - s) / 60) <= greatest(10, 0.25 * mins)
      and (logged between s - interval '10 minutes' and s + interval '10 minutes'
        or logged between e - interval '5 minutes' and e + interval '3 hours') then 1
    else 0 end
$$;

create or replace function public.walk_minutes(exercises jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(exercises->0->'duration') = 'number' then (exercises->0->>'duration')::numeric else 0 end
$$;

create or replace function public.walk_event(p_key text, p_event text, p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.walk_links; s timestamptz; mins int; hit bigint; brisk boolean; mark jsonb;
begin
  select * into l from public.walk_links where key = p_key for update;
  if not found then return jsonb_build_object('result', 'unknown'); end if;
  perform pg_advisory_xact_lock(hashtext('walk:' || l.user_id));
  if p_event = 'start' then
    update public.walk_links set started_at = p_at, start_seen_at = p_at where user_id = l.user_id;
    return jsonb_build_object('result', 'started', 'user_id', l.user_id);
  end if;
  s := l.started_at;
  update public.walk_links set started_at = null, end_seen_at = p_at where user_id = l.user_id;
  if s is null or p_at - s > interval '5 hours' then return jsonb_build_object('result', 'nostart', 'user_id', l.user_id); end if;
  mins := round(extract(epoch from p_at - s) / 60);
  if mins < 3 then return jsonb_build_object('result', 'short', 'user_id', l.user_id); end if;
  mark := jsonb_build_object('start', s, 'end', p_at);

  select id into hit from (
    select w.id, w.logged_at, w.exercises->0 ? 'apple' as linked,
      public.walk_match(s, p_at, w.logged_at, public.walk_minutes(w.exercises)) as m
    from public.workouts w
    where w.user_id = l.user_id and w.session_name = 'Treadmill Walk'
      and w.logged_at between s - interval '5 hours' and p_at + interval '5 hours'
      and coalesce(w.exercises->0->'apple'->>'auto', '') <> 'true'
      and public.walk_minutes(w.exercises) > 0
  ) c where m = 2 or (m = 1 and not linked)
  order by m desc, abs(extract(epoch from logged_at - p_at)) limit 1;
  if hit is not null then
    update public.workouts set exercises = jsonb_set(exercises, '{0,apple}', mark) where id = hit and not (exercises->0 ? 'apple');
    return jsonb_build_object('result', 'matched', 'minutes', mins, 'user_id', l.user_id);
  end if;

  brisk := mins >= 10;
  insert into public.workouts (user_id, session_name, color, total_volume, logged_at, exercises)
  values (l.user_id, 'Treadmill Walk', '#9333EA', 0, p_at, jsonb_build_array(jsonb_build_object(
    'name', case when brisk then 'Zone 2 · ' else '' end || mins || ' min · Apple Watch',
    'sets', 1, 'reps', 'walk', 'weight', 0, 'volume', 0, 'duration', mins, 'speed', 0, 'incline', 0, 'miles', 0,
    'notes', 'Apple Watch', 'pace', case when brisk then 'brisk' else 'easy' end, 'rpe', case when brisk then 4 else 3 end,
    'apple', mark || '{"auto": true}')));
  return jsonb_build_object('result', 'added', 'minutes', mins, 'user_id', l.user_id);
end $$;
revoke all on function public.walk_event(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.walk_event(text, text, timestamptz) to service_role;

-- Logged in the app after the watch already added it: keep the app's entry
-- (it has speed and incline) and drop the automatic one.
create or replace function public.walk_replaces_watch() returns trigger
language plpgsql set search_path = '' as $$
declare r record; taken boolean := false; mins numeric := public.walk_minutes(new.exercises);
begin
  if mins <= 0 or new.exercises->0 ? 'apple' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('walk:' || new.user_id));
  for r in
    select * from (
      select w.id, w.exercises->0->'apple' as apple, public.walk_match((w.exercises->0->'apple'->>'start')::timestamptz,
        (w.exercises->0->'apple'->>'end')::timestamptz, new.logged_at, mins) as m
      from public.workouts w
      where w.user_id = new.user_id and w.session_name = 'Treadmill Walk'
        and w.logged_at between new.logged_at - interval '5 hours' and new.logged_at + interval '5 hours'
        and w.exercises->0->'apple'->>'auto' = 'true'
    ) c where m > 0 order by m desc, apple->>'end' desc
  loop
    exit when r.m = 1 and taken;
    if not taken then new.exercises := jsonb_set(new.exercises, '{0,apple}', r.apple - 'auto'); end if;
    taken := true;
    delete from public.workouts where id = r.id;
  end loop;
  return new;
end $$;
create trigger walk_replaces_watch before insert on public.workouts
  for each row when (new.session_name = 'Treadmill Walk') execute function public.walk_replaces_watch();
