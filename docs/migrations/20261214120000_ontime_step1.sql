-- On-Time module, step 1 (docs/superpowers/specs/2026-12-14-ontime-design.md): settings, the check-in log, one counted
-- result per tech per day, the check-in for office days, the manager Today board and admin Test Mode.
--
-- Tables (RLS on; the app writes only through the security definer functions below):
--   hub_ontime_settings  one row (id = 1), every setting in the spec. Managers read it; only admins change it
--                        (hub_ontime_settings_set). Modeled on hub_check_settings.
--   hub_ontime_taps      every check-in tap, counted or not (the attempt log). A location is stored only here and
--                        in hub_ontime_days, and only from a tap.
--   hub_ontime_days      one counted result per tech per day (per is_test, so an admin's Test Mode check-ins never
--                        collide with real ones). Columns for steps 2-4 are here already: excuse_* (step 3),
--                        source 'auto' for NO CHECK-IN (step 4), shadow (copied from the settings at the time).
-- Functions:
--   hub_ontime_today(p_test, p_fake_at)            what today asks of me: expected or not (and why), target, start time,
--                                                  and my counted result if I already checked in.
--   hub_ontime_check_in(lat, lng, accuracy, p_test, p_fake_at)   the tap. Time is the server's now() in
--                                                  America/New_York; only an admin with p_test = true may pass a fake
--                                                  Eastern wall-clock time (p_fake_at), and those rows are is_test.
--   hub_ontime_board(p_day, p_show_test)           managers: every active field tech for a day and their result.
--   hub_ontime_settings_set(p jsonb)               admins: change settings (only the keys given).
--   hub_ontime_clear_my_tests()                    admins: delete their own Test Mode taps and results.
--   hub_private.ontime_target(uid, day, is_test)   the seam for step 2: today's target for a person. Step 1 knows the
--                                                  office; a first-job day answers reason 'first_job_pending'.
-- Office default: 2206 Page Road, Durham, NC 27703, geocoded 2026-12-14 with the US Census geocoder
-- (Public_AR_Current, address-range match): 35.932084, -78.817660.
-- Additive only: new tables and new functions; nothing the live app calls is changed.

-- ---------- tables ----------
create table if not exists public.hub_ontime_settings (
  id int primary key default 1 check (id = 1),
  -- Start time per month, January first ('HH:MM', Eastern). The settings screen shows it as month ranges.
  start_times text[] not null default array['09:00','09:00','09:00','08:00','08:00','08:00','08:00','08:00','08:00','08:00','08:00','08:00'],
  -- Where to report, per weekday, Sunday first: 'office', 'first_job' or 'none'.
  report_to text[] not null default array['none','office','first_job','office','first_job','office','none'],
  office_address text not null default '2206 Page Road, Durham, NC 27703',
  office_lat double precision not null default 35.932084,
  office_lng double precision not null default -78.817660,
  office_radius_m int not null default 150 check (office_radius_m between 25 and 5000),
  job_radius_m int not null default 200 check (job_radius_m between 25 and 5000),
  grace_min int not null default 0 check (grace_min between 0 and 120),
  min_accuracy_m int not null default 100 check (min_accuracy_m between 10 and 2000),
  shadow_mode boolean not null default true,
  late_limit int not null default 2 check (late_limit between 1 and 31),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint hub_ontime_start_times_ok check (array_length(start_times, 1) = 12
    and array_to_string(start_times, ',') ~ '^([01][0-9]|2[0-3]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9]){11}$'),
  constraint hub_ontime_report_to_ok check (array_length(report_to, 1) = 7 and report_to <@ array['office','first_job','none']),
  constraint hub_ontime_office_ok check (office_lat between -90 and 90 and office_lng between -180 and 180)
);
insert into public.hub_ontime_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.hub_ontime_taps (
  id bigserial primary key,
  staff_id uuid not null,
  day date not null,
  tapped_at timestamptz not null default now(),        -- real server time of the tap
  at_local timestamp not null,                          -- Eastern wall-clock time used (fake in Test Mode)
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  target_type text,
  target_label text,
  target_lat double precision,
  target_lng double precision,
  radius_m int,
  distance_m int,
  minutes_late int,
  result text not null check (result in ('on_time', 'late', 'wrong_location', 'low_accuracy', 'retry')),
  counted boolean not null default false,
  is_test boolean not null default false
);
create index if not exists hub_ontime_taps_staff_day_idx on public.hub_ontime_taps (staff_id, day);

create table if not exists public.hub_ontime_days (
  id bigserial primary key,
  staff_id uuid not null,
  day date not null,
  is_test boolean not null default false,
  result text not null check (result in ('on_time', 'late', 'wrong_location', 'low_accuracy', 'no_checkin')),
  source text not null default 'tap' check (source in ('tap', 'auto', 'manual')),
  tap_id bigint,
  checkin_at timestamptz,
  at_local timestamp,
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  target_type text,
  target_label text,
  target_lat double precision,
  target_lng double precision,
  radius_m int,
  distance_m int,
  minutes_late int,
  start_time text,
  grace_min int,
  shadow boolean not null default true,
  excuse_reason text check (excuse_reason is null or excuse_reason in ('weather', 'job_changed', 'appointment', 'gps_issue', 'other')),
  excuse_note text,
  excused_by uuid,
  excused_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hub_ontime_days_one unique (staff_id, day, is_test)
);
create index if not exists hub_ontime_days_day_idx on public.hub_ontime_days (day);

alter table public.hub_ontime_settings enable row level security;
alter table public.hub_ontime_taps enable row level security;
alter table public.hub_ontime_days enable row level security;
revoke all on public.hub_ontime_settings, public.hub_ontime_taps, public.hub_ontime_days from anon, authenticated;
grant select on public.hub_ontime_settings, public.hub_ontime_taps, public.hub_ontime_days to authenticated;
revoke all on sequence public.hub_ontime_taps_id_seq, public.hub_ontime_days_id_seq from anon, authenticated;

drop policy if exists "ontime settings read" on public.hub_ontime_settings;
create policy "ontime settings read" on public.hub_ontime_settings for select to authenticated using (public.hub_is_manager());
drop policy if exists "ontime taps read" on public.hub_ontime_taps;
create policy "ontime taps read" on public.hub_ontime_taps for select to authenticated
  using (public.hub_is_manager() or staff_id = auth.uid());
drop policy if exists "ontime days read" on public.hub_ontime_days;
create policy "ontime days read" on public.hub_ontime_days for select to authenticated
  using (public.hub_is_manager() or staff_id = auth.uid());

-- ---------- helpers (hub_private: not callable by the app) ----------
-- Great-circle distance in meters (haversine).
create or replace function hub_private.ontime_meters(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- The target for one person on one day. Step 2 replaces the first_job branch; everything else calls this.
-- expected = false comes with a reason: not_field, day_off (report-to is none), holiday, time_off, first_job_pending.
-- p_test (an admin in Test Mode) skips the field-role rule only.
create or replace function hub_private.ontime_target(p_uid uuid, p_day date, p_test boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.hub_ontime_settings;
  r text; who public.hub_staff; kind text; st text;
begin
  select * into s from public.hub_ontime_settings where id = 1;
  select * into who from public.hub_staff where user_id = p_uid;
  kind := s.report_to[extract(dow from p_day)::int + 1];
  st := s.start_times[extract(month from p_day)::int];
  r := case
    when who.user_id is null or not who.active then 'not_staff'
    when not p_test and who.role <> 'field' then 'not_field'
    when kind = 'none' then 'day_off'
    when exists (select 1 from public.hub_calendar_events e
                 where lower(coalesce(e.data ->> 'type', '')) = 'holiday' and e.data ->> 'date' = p_day::text) then 'holiday'
    when exists (select 1 from public.hub_time_off_requests t
                 where t.status = 'approved' and t.data ->> 'staff_id' = p_uid::text
                   and ((jsonb_typeof(t.data -> 'dates') = 'array' and (t.data -> 'dates') ? p_day::text)
                        or t.data ->> 'date' = p_day::text)) then 'time_off'
    when kind = 'first_job' then 'first_job_pending'
    else null end;
  return jsonb_build_object(
    'day', p_day, 'expected', r is null, 'reason', r, 'report_to', kind,
    'start_time', st, 'grace_min', s.grace_min, 'min_accuracy_m', s.min_accuracy_m, 'shadow', s.shadow_mode,
    'target', case when r is null and kind = 'office' then jsonb_build_object(
      'type', 'office', 'label', 'Office', 'address', s.office_address,
      'lat', s.office_lat, 'lng', s.office_lng, 'radius_m', s.office_radius_m) end);
end $$;

-- The one Eastern wall-clock time a call works with: now(), or (an admin in Test Mode only) the fake time given.
create or replace function hub_private.ontime_clock(p_test boolean, p_fake_at timestamp)
returns timestamp language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(p_test, false) and not public.hub_is_admin() then raise exception 'Only an admin can use Test Mode'; end if;
  if p_fake_at is not null and not coalesce(p_test, false) then raise exception 'A fake time is for Test Mode only'; end if;
  return coalesce(p_fake_at, (now() at time zone 'America/New_York'));
end $$;

create or replace function hub_private.ontime_day_json(d public.hub_ontime_days)
returns jsonb language sql stable set search_path = '' as $$
  select case when d.id is null then null else jsonb_build_object(
    'result', d.result, 'source', d.source, 'checkin_at', d.checkin_at,
    'at_local', to_char(d.at_local, 'YYYY-MM-DD"T"HH24:MI'), 'time_label', ltrim(to_char(d.at_local, 'HH12:MI AM'), '0'),
    'target_type', d.target_type, 'target_label', d.target_label, 'distance_m', d.distance_m, 'minutes_late', d.minutes_late,
    'accuracy_m', round(d.accuracy_m::numeric), 'start_time', d.start_time, 'is_test', d.is_test, 'shadow', d.shadow,
    'excuse_reason', d.excuse_reason) end;
$$;

-- The tap itself, for any person and clock. Only the public functions below call it (they check who and when).
create or replace function hub_private.ontime_check_in_at(p_uid uuid, p_at timestamp, p_lat double precision,
  p_lng double precision, p_accuracy double precision, p_test boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date := p_at::date;
  t jsonb; tg jsonb; prior public.hub_ontime_days; v_row public.hub_ontime_days;
  dist int; late int; res text; tries int; tap bigint; start_at timestamp; min_acc int;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Your location didn''t come through. Try again.';
  end if;
  t := hub_private.ontime_target(p_uid, v_day, p_test);
  if not (t ->> 'expected')::boolean then
    return jsonb_build_object('state', 'not_expected', 'reason', t ->> 'reason', 'day', v_day, 'is_test', p_test);
  end if;
  tg := t -> 'target';
  min_acc := (t ->> 'min_accuracy_m')::int;
  dist := round(hub_private.ontime_meters(p_lat, p_lng, (tg ->> 'lat')::float8, (tg ->> 'lng')::float8));
  start_at := v_day + (t ->> 'start_time')::time;
  late := greatest(0, floor(extract(epoch from (date_trunc('minute', p_at) - start_at)) / 60)::int);
  select count(*) into tries from public.hub_ontime_taps
    where staff_id = p_uid and day = v_day and is_test = p_test and result = 'retry';
  res := case
    when coalesce(p_accuracy, 1e9) > min_acc then case when tries >= 1 then 'low_accuracy' else 'retry' end
    when dist > (tg ->> 'radius_m')::int then 'wrong_location'
    when date_trunc('minute', p_at) <= start_at + make_interval(mins => (t ->> 'grace_min')::int) then 'on_time'
    else 'late' end;

  select * into prior from public.hub_ontime_days d where d.staff_id = p_uid and d.day = v_day and d.is_test = p_test;
  insert into public.hub_ontime_taps (staff_id, day, at_local, lat, lng, accuracy_m, target_type, target_label,
    target_lat, target_lng, radius_m, distance_m, minutes_late, result, counted, is_test)
  values (p_uid, v_day, p_at, p_lat, p_lng, p_accuracy, tg ->> 'type', tg ->> 'label', (tg ->> 'lat')::float8,
    (tg ->> 'lng')::float8, (tg ->> 'radius_m')::int, dist, late, res, false, p_test)
  returning id into tap;

  if prior.id is not null then
    return jsonb_build_object('state', 'already', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(prior));
  end if;
  if res = 'retry' then
    return jsonb_build_object('state', 'try_again', 'day', v_day, 'is_test', p_test, 'tries', tries + 1,
      'accuracy_m', round(p_accuracy::numeric), 'min_accuracy_m', min_acc);
  end if;

  insert into public.hub_ontime_days (staff_id, day, is_test, result, source, tap_id, checkin_at, at_local, lat, lng,
    accuracy_m, target_type, target_label, target_lat, target_lng, radius_m, distance_m, minutes_late, start_time,
    grace_min, shadow)
  values (p_uid, v_day, p_test, res, 'tap', tap, now(), p_at, p_lat, p_lng, p_accuracy, tg ->> 'type', tg ->> 'label',
    (tg ->> 'lat')::float8, (tg ->> 'lng')::float8, (tg ->> 'radius_m')::int, dist, late, t ->> 'start_time',
    (t ->> 'grace_min')::int, (t ->> 'shadow')::boolean)
  on conflict (staff_id, day, is_test) do nothing
  returning * into v_row;
  if v_row.id is null then   -- another tap won the race; this one is logged only
    select * into prior from public.hub_ontime_days d where d.staff_id = p_uid and d.day = v_day and d.is_test = p_test;
    return jsonb_build_object('state', 'already', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(prior));
  end if;
  update public.hub_ontime_taps set counted = true where id = tap;
  return jsonb_build_object('state', 'saved', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(v_row));
end $$;

revoke execute on function hub_private.ontime_meters(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke execute on function hub_private.ontime_target(uuid, date, boolean) from public, anon, authenticated;
revoke execute on function hub_private.ontime_clock(boolean, timestamp) from public, anon, authenticated;
revoke execute on function hub_private.ontime_day_json(public.hub_ontime_days) from public, anon, authenticated;
revoke execute on function hub_private.ontime_check_in_at(uuid, timestamp, double precision, double precision, double precision, boolean) from public, anon, authenticated;

-- ---------- the app's functions ----------
create or replace function public.hub_ontime_today(p_test boolean default false, p_fake_at timestamp default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_at timestamp; t jsonb; d public.hub_ontime_days; tries int;
begin
  if not public.hub_is_staff() then raise exception 'Only staff can check in'; end if;
  v_at := hub_private.ontime_clock(p_test, p_fake_at);
  t := hub_private.ontime_target(auth.uid(), v_at::date, coalesce(p_test, false));
  select * into d from public.hub_ontime_days x where x.staff_id = auth.uid() and x.day = v_at::date and x.is_test = coalesce(p_test, false);
  select count(*) into tries from public.hub_ontime_taps x
    where x.staff_id = auth.uid() and x.day = v_at::date and x.is_test = coalesce(p_test, false) and x.result = 'retry';
  return t || jsonb_build_object('now_local', to_char(v_at, 'YYYY-MM-DD"T"HH24:MI'), 'is_test', coalesce(p_test, false),
    'tries', tries, 'counted', hub_private.ontime_day_json(d));
end $$;

create or replace function public.hub_ontime_check_in(p_lat double precision, p_lng double precision,
  p_accuracy double precision, p_test boolean default false, p_fake_at timestamp default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_at timestamp;
begin
  if not public.hub_is_staff() then raise exception 'Only staff can check in'; end if;
  v_at := hub_private.ontime_clock(p_test, p_fake_at);
  return hub_private.ontime_check_in_at(auth.uid(), v_at, p_lat, p_lng, p_accuracy, coalesce(p_test, false));
end $$;

create or replace function public.hub_ontime_board(p_day date default null, p_show_test boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_day date; s public.hub_ontime_settings; people jsonb;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can see the On-Time board'; end if;
  v_day := coalesce(p_day, (now() at time zone 'America/New_York')::date);
  select * into s from public.hub_ontime_settings where id = 1;
  select coalesce(jsonb_agg(x order by x ->> 'sort', x ->> 'name'), '[]'::jsonb) into people from (
    select jsonb_build_object('staff_id', st.user_id, 'name', st.display_name, 'is_test', false,
             'sort', case when d.id is not null then '1' when (t ->> 'expected')::boolean then '0' else '2' end,
             'expected', (t ->> 'expected')::boolean, 'reason', t ->> 'reason', 'day_row', hub_private.ontime_day_json(d)) as x
    from public.hub_staff st
    cross join lateral (select hub_private.ontime_target(st.user_id, v_day, false) as t) tt
    left join public.hub_ontime_days d on d.staff_id = st.user_id and d.day = v_day and not d.is_test
    where st.active and st.role = 'field'
    union all
    select jsonb_build_object('staff_id', d.staff_id, 'name', coalesce(st.display_name, 'Someone'), 'is_test', true,
             'sort', '3', 'expected', true, 'reason', null, 'day_row', hub_private.ontime_day_json(d))
    from public.hub_ontime_days d left join public.hub_staff st on st.user_id = d.staff_id
    where p_show_test and d.is_test and d.day = v_day
  ) q;
  return jsonb_build_object('day', v_day, 'today', (now() at time zone 'America/New_York')::date,
    'report_to', s.report_to[extract(dow from v_day)::int + 1], 'start_time', s.start_times[extract(month from v_day)::int],
    'grace_min', s.grace_min, 'shadow', s.shadow_mode, 'people', people);
end $$;

create or replace function public.hub_ontime_settings_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.hub_ontime_settings;
begin
  if not public.hub_is_admin() then raise exception 'Only an admin can change On-Time settings'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to save'; end if;
  update public.hub_ontime_settings set
    start_times = case when p ? 'start_times' then array(select jsonb_array_elements_text(p -> 'start_times')) else start_times end,
    report_to = case when p ? 'report_to' then array(select jsonb_array_elements_text(p -> 'report_to')) else report_to end,
    office_address = case when p ? 'office_address' then left(trim(p ->> 'office_address'), 200) else office_address end,
    office_lat = case when p ? 'office_lat' then (p ->> 'office_lat')::float8 else office_lat end,
    office_lng = case when p ? 'office_lng' then (p ->> 'office_lng')::float8 else office_lng end,
    office_radius_m = case when p ? 'office_radius_m' then (p ->> 'office_radius_m')::int else office_radius_m end,
    job_radius_m = case when p ? 'job_radius_m' then (p ->> 'job_radius_m')::int else job_radius_m end,
    grace_min = case when p ? 'grace_min' then (p ->> 'grace_min')::int else grace_min end,
    min_accuracy_m = case when p ? 'min_accuracy_m' then (p ->> 'min_accuracy_m')::int else min_accuracy_m end,
    shadow_mode = case when p ? 'shadow_mode' then (p ->> 'shadow_mode')::boolean else shadow_mode end,
    late_limit = case when p ? 'late_limit' then (p ->> 'late_limit')::int else late_limit end,
    updated_at = now(), updated_by = auth.uid()
  where id = 1
  returning * into r;
  return to_jsonb(r);
end $$;

create or replace function public.hub_ontime_clear_my_tests()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.hub_is_admin() then raise exception 'Only an admin can use Test Mode'; end if;
  delete from public.hub_ontime_days where staff_id = auth.uid() and is_test;
  get diagnostics n = row_count;
  delete from public.hub_ontime_taps where staff_id = auth.uid() and is_test;
  return n;
end $$;

revoke execute on function public.hub_ontime_today(boolean, timestamp) from public, anon;
revoke execute on function public.hub_ontime_check_in(double precision, double precision, double precision, boolean, timestamp) from public, anon;
revoke execute on function public.hub_ontime_board(date, boolean) from public, anon;
revoke execute on function public.hub_ontime_settings_set(jsonb) from public, anon;
revoke execute on function public.hub_ontime_clear_my_tests() from public, anon;
grant execute on function public.hub_ontime_today(boolean, timestamp) to authenticated;
grant execute on function public.hub_ontime_check_in(double precision, double precision, double precision, boolean, timestamp) to authenticated;
grant execute on function public.hub_ontime_board(date, boolean) to authenticated;
grant execute on function public.hub_ontime_settings_set(jsonb) to authenticated;
grant execute on function public.hub_ontime_clear_my_tests() to authenticated;
