-- On-Time module, step 2 (docs/superpowers/specs/2026-12-14-ontime-design.md): Tue/Thu first-job targets.
--
-- The first job for a person and day comes from one interface, hub_private.ontime_first_job(uid, day), which asks the
-- sources in priority order:
--   1. manual        a manager's override for that tech and day (hub_ontime_first_jobs, source 'manual')
--   2. csv           the uploaded schedule (hub_ontime_first_jobs, source 'csv'; the earliest row per tech and day)
--   3. serviceminder hub_sm_jobs: the earliest job that day, not removed, status 1 or 3 (scheduled, or completed later
--                    that day), whose agent_ids include the person's own agent or their home truck's agent (exactly how
--                    hub_sm_jobs() defines "a tech's jobs"), and with no calendar agent on it (estimates).
--                    hub_private.ontime_fj_serviceminder is the one place that knows where ServiceMinder jobs live: a
--                    later direct ServiceMinder API connector replaces its body and nothing else changes.
-- It returns { source, address, start ('HH:MM' Eastern), job_ref, lat, lng, geo_status, matched, frozen_at } or null.
--
-- 7:00 am snapshot. hub_private.ontime_tick runs hourly (pg_cron, minute 1, so it lands at 7:01 Eastern in both EST and
-- EDT) and, in the 7 to 11 o'clock local hours, freezes each active field tech's ServiceMinder answer for today into
-- hub_ontime_snapshots (insert once, never overwritten). A check-in at or after 7:00 takes the snapshot first if the
-- cron missed it. From then on the ServiceMinder part of the answer is the frozen one; anything a manager sets (a
-- manual override or a CSV upload), whenever it is set, still wins over it (manager intent wins). Before 7:00 the
-- answer is live. Clearing an override after 7:00 falls back to the CSV row or the frozen 7:00 ServiceMinder job.
--
-- Geocoding. Addresses are geocoded once, keyed by a normalized address, in hub_ontime_geocodes (status pending, ok,
-- not_found, error, or manual when a manager typed the lat/lng). The hub-geocode Edge Function (US Census geocoder,
-- docs/edge-functions/hub-geocode/) works the pending queue: called by the hourly tick through pg_net with a shared
-- secret (setting ontime_geo_auth; its URL goes in setting ontime_geo_url after deploying), and by managers right after
-- a manual or CSV save. Coordinates are looked up at read time, so a later fix (a manual lat/lng) applies at once.
--
-- Check-in on a first-job day: target = the first job, radius = job_radius_m. No first job => not expected (reason
-- no_first_job). A first job whose address could not be placed (not found, error, still pending, or blank) is
-- expected with reason 'target_unknown': the tap is saved with the new result 'needs_review' (location and minutes
-- late recorded, no distance, no GPS retry) for a manager to review. Wrong Location or Low Accuracy would blame the tech
-- for a bad address, so neither is used. The result check constraints get 'needs_review' added (additive).
--
-- Privacy: hub_sm_* tables and the ServiceMinder pilot gate are untouched. Everything here reads jobs inside security
-- definer functions. A tech only ever gets the street address of their own first job (hub_ontime_today), never a
-- customer name or phone. Managers get first-job addresses (no names or phones) on the First Jobs tab and the board.
--
-- Test Mode: an admin sets a test first job (hub_ontime_test_jobs: an address, or a lat/lng typed by hand) and their
-- Test Mode check-ins on first-job days use it (reason no_test_job until one is set).
-- Additive: new tables, columns and functions; replaced functions keep their signatures.

-- ---------- tables ----------
create table if not exists public.hub_ontime_first_jobs (
  staff_id uuid not null,
  day date not null,
  source text not null check (source in ('manual', 'csv')),
  address text not null check (length(btrim(address)) between 3 and 300),
  start_time text check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  job_ref text,
  set_by uuid,
  set_at timestamptz not null default now(),
  primary key (staff_id, day, source)
);
create index if not exists hub_ontime_first_jobs_day_idx on public.hub_ontime_first_jobs (day);

create table if not exists public.hub_ontime_geocodes (
  norm text primary key,
  address text not null,
  status text not null default 'pending' check (status in ('pending', 'ok', 'not_found', 'error', 'manual')),
  lat double precision,
  lng double precision,
  matched text,
  tries int not null default 0,
  error text,
  requested_at timestamptz not null default now(),
  geocoded_at timestamptz,
  set_by uuid,
  constraint hub_ontime_geocodes_coords check ((status in ('ok', 'manual')) = (lat is not null and lng is not null)
    and (lat is null or (lat between -90 and 90 and lng between -180 and 180)))
);

create table if not exists public.hub_ontime_snapshots (
  staff_id uuid not null,
  day date not null,
  taken_at timestamptz not null default now(),
  sm jsonb,          -- the ServiceMinder answer at snapshot time (null: no job), frozen
  resolved jsonb,    -- the whole answer at snapshot time, for the record
  primary key (staff_id, day)
);

create table if not exists public.hub_ontime_test_jobs (
  staff_id uuid primary key,
  address text not null default '',
  lat double precision,
  lng double precision,
  set_at timestamptz not null default now(),
  constraint hub_ontime_test_jobs_ok check ((lat is null) = (lng is null)
    and (lat is null or (lat between -90 and 90 and lng between -180 and 180))
    and (lat is not null or length(btrim(address)) >= 3))
);

alter table public.hub_ontime_first_jobs enable row level security;
alter table public.hub_ontime_geocodes enable row level security;
alter table public.hub_ontime_snapshots enable row level security;
alter table public.hub_ontime_test_jobs enable row level security;
revoke all on public.hub_ontime_first_jobs, public.hub_ontime_geocodes, public.hub_ontime_snapshots, public.hub_ontime_test_jobs
  from anon, authenticated;

alter table public.hub_ontime_taps add column if not exists target_address text;
alter table public.hub_ontime_taps add column if not exists target_source text;
alter table public.hub_ontime_days add column if not exists target_address text;
alter table public.hub_ontime_days add column if not exists target_source text;

alter table public.hub_ontime_taps drop constraint if exists hub_ontime_taps_result_check;
alter table public.hub_ontime_taps add constraint hub_ontime_taps_result_check
  check (result in ('on_time', 'late', 'wrong_location', 'low_accuracy', 'retry', 'needs_review'));
alter table public.hub_ontime_days drop constraint if exists hub_ontime_days_result_check;
alter table public.hub_ontime_days add constraint hub_ontime_days_result_check
  check (result in ('on_time', 'late', 'wrong_location', 'low_accuracy', 'no_checkin', 'needs_review'));

insert into hub_private.settings (key, value) values ('ontime_geo_auth', encode(extensions.gen_random_bytes(32), 'hex')) on conflict do nothing;

-- ---------- geocode cache helpers ----------
-- One key per address however it was typed: lower case, punctuation to spaces, spaces collapsed.
create or replace function hub_private.ontime_norm(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[.,;:]+', ' ', 'g'), '\s+', ' ', 'g'));
$$;

-- What the cache knows about an address: {status, lat, lng, matched}. Blank: not_found. Never asked yet: pending.
create or replace function hub_private.ontime_geo(p_address text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n text := hub_private.ontime_norm(p_address); g public.hub_ontime_geocodes;
begin
  if n = '' then return jsonb_build_object('status', 'not_found', 'lat', null, 'lng', null, 'matched', null); end if;
  select * into g from public.hub_ontime_geocodes x where x.norm = n;
  if g.norm is null then return jsonb_build_object('status', 'pending', 'lat', null, 'lng', null, 'matched', null); end if;
  return jsonb_build_object('status', g.status, 'lat', g.lat, 'lng', g.lng, 'matched', g.matched);
end $$;

-- Ask for an address to be geocoded (once). Returns its status, or null for a blank address.
create or replace function hub_private.ontime_geo_request(p_address text)
returns text language plpgsql security definer set search_path = '' as $$
declare n text := hub_private.ontime_norm(p_address); st text;
begin
  if n = '' then return null; end if;
  insert into public.hub_ontime_geocodes (norm, address) values (n, left(btrim(p_address), 300)) on conflict (norm) do nothing;
  select g.status into st from public.hub_ontime_geocodes g where g.norm = n;
  return st;
end $$;

create or replace function hub_private.ontime_with_geo(a jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when a is null then null else a || (select jsonb_build_object('lat', g -> 'lat', 'lng', g -> 'lng',
    'geo_status', g ->> 'status', 'matched', g ->> 'matched') from (select hub_private.ontime_geo(a ->> 'address') as g) z) end;
$$;

-- ---------- the first-job sources ----------
-- Sources 1 and 2: a manager's override, else the uploaded schedule.
create or replace function hub_private.ontime_fj_manager(p_uid uuid, p_day date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('source', f.source, 'address', f.address, 'start', f.start_time, 'job_ref', f.job_ref, 'set_at', f.set_at)
    from public.hub_ontime_first_jobs f
   where f.staff_id = p_uid and f.day = p_day
   order by (f.source = 'manual') desc
   limit 1;
$$;

-- Source 3: ServiceMinder jobs already synced into hub_sm_jobs. A direct ServiceMinder API connector would replace
-- this body (same arguments, same answer shape) and nothing else.
create or replace function hub_private.ontime_fj_serviceminder(p_uid uuid, p_day date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('source', 'serviceminder',
           'address', concat_ws(', ', nullif(btrim(j.cust_street), ''), nullif(btrim(j.cust_city), ''), nullif(btrim(j.cust_zip), '')),
           'start', to_char(j.start_at at time zone 'America/New_York', 'HH24:MI'), 'job_ref', j.id::text)
    from public.hub_sm_jobs j
   where not j.removed
     and j.status in (1, 3)
     and j.start_at >= (p_day::timestamp at time zone 'America/New_York')
     and j.start_at < ((p_day + 1)::timestamp at time zone 'America/New_York')
     and j.agent_ids && (select coalesce(array_agg(z.id), '{}'::bigint[]) from (
           select a.id from public.hub_sm_agents a where a.user_id = p_uid and a.kind = 'person'
           union
           select h.agent_id from public.hub_sm_home_trucks h
             join public.hub_sm_agents ha on ha.id = h.agent_id and ha.kind = 'truck'
            where h.user_id = p_uid) z)
     and not exists (select 1 from public.hub_sm_agents c where c.id = any (j.agent_ids) and c.kind = 'calendar')
   order by j.start_at, j.id
   limit 1;
$$;

-- THE interface: the first job for a person and day, with its geocode. p_live skips the 7:00 snapshot.
create or replace function hub_private.ontime_first_job(p_uid uuid, p_day date, p_live boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a jsonb; sn public.hub_ontime_snapshots;
begin
  a := hub_private.ontime_fj_manager(p_uid, p_day);
  if a is null then
    if not coalesce(p_live, false) then
      select * into sn from public.hub_ontime_snapshots x where x.staff_id = p_uid and x.day = p_day;
    end if;
    if sn.staff_id is not null then
      a := case when sn.sm is null then null else sn.sm || jsonb_build_object('frozen_at', sn.taken_at) end;
    else
      a := hub_private.ontime_fj_serviceminder(p_uid, p_day);
    end if;
  end if;
  return hub_private.ontime_with_geo(a);
end $$;

-- An admin's Test Mode first job.
create or replace function hub_private.ontime_test_first_job(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when tj.lat is not null
    then jsonb_build_object('source', 'test', 'address', coalesce(nullif(btrim(tj.address), ''), 'Test job'), 'start', null,
           'job_ref', null, 'lat', tj.lat, 'lng', tj.lng, 'geo_status', 'manual', 'matched', null)
    else hub_private.ontime_with_geo(jsonb_build_object('source', 'test', 'address', tj.address, 'start', null, 'job_ref', null)) end
    from public.hub_ontime_test_jobs tj where tj.staff_id = p_uid;
$$;

-- Freeze the ServiceMinder answer for a first-job day (everyone, or one person). Never overwrites a snapshot.
create or replace function hub_private.ontime_snapshot(p_day date, p_uid uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.hub_ontime_settings; n int;
begin
  select * into s from public.hub_ontime_settings where id = 1;
  if s.report_to[extract(dow from p_day)::int + 1] <> 'first_job' then return 0; end if;
  insert into public.hub_ontime_snapshots (staff_id, day, sm, resolved)
  select st.user_id, p_day, hub_private.ontime_fj_serviceminder(st.user_id, p_day), hub_private.ontime_first_job(st.user_id, p_day, true)
    from public.hub_staff st
   where st.active and st.role = 'field' and (p_uid is null or st.user_id = p_uid)
  on conflict (staff_id, day) do nothing;
  get diagnostics n = row_count;
  perform hub_private.ontime_geo_request(x.a)
     from public.hub_ontime_snapshots sn
     cross join lateral (values (sn.sm ->> 'address'), (sn.resolved ->> 'address')) x(a)
    where sn.day = p_day and (p_uid is null or sn.staff_id = p_uid) and x.a is not null;
  return n;
end $$;

-- ---------- the target (replaces step 1's; first_job_pending is gone) ----------
-- expected = false comes with a reason: not_staff, not_field, day_off, holiday, time_off, no_first_job, no_test_job.
-- expected = true with reason 'target_unknown': a first job whose address has no coordinates yet.
create or replace function hub_private.ontime_target(p_uid uuid, p_day date, p_test boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.hub_ontime_settings;
  r text; who public.hub_staff; kind text; st text; fj jsonb; tg jsonb;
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
    else null end;
  if r is null and kind = 'office' then
    tg := jsonb_build_object('type', 'office', 'label', 'Office', 'address', s.office_address,
      'lat', s.office_lat, 'lng', s.office_lng, 'radius_m', s.office_radius_m);
  elsif r is null and kind = 'first_job' then
    fj := case when p_test then hub_private.ontime_test_first_job(p_uid) else hub_private.ontime_first_job(p_uid, p_day) end;
    if fj is null then
      r := case when p_test then 'no_test_job' else 'no_first_job' end;
    else
      tg := jsonb_build_object('type', 'first_job', 'label', 'First Job', 'address', fj ->> 'address',
        'lat', fj -> 'lat', 'lng', fj -> 'lng', 'radius_m', s.job_radius_m, 'source', fj ->> 'source',
        'geo_status', fj ->> 'geo_status', 'job_start', fj ->> 'start');
    end if;
  end if;
  return jsonb_build_object(
    'day', p_day, 'expected', r is null,
    'reason', coalesce(r, case when tg ->> 'type' = 'first_job' and (tg ->> 'lat' is null or tg ->> 'lng' is null) then 'target_unknown' end),
    'report_to', kind, 'start_time', st, 'grace_min', s.grace_min, 'min_accuracy_m', s.min_accuracy_m, 'shadow', s.shadow_mode,
    'target', tg);
end $$;

create or replace function hub_private.ontime_day_json(d public.hub_ontime_days)
returns jsonb language sql stable set search_path = '' as $$
  select case when d.id is null then null else jsonb_build_object(
    'result', d.result, 'source', d.source, 'checkin_at', d.checkin_at,
    'at_local', to_char(d.at_local, 'YYYY-MM-DD"T"HH24:MI'), 'time_label', ltrim(to_char(d.at_local, 'HH12:MI AM'), '0'),
    'target_type', d.target_type, 'target_label', d.target_label, 'target_address', d.target_address,
    'target_source', d.target_source, 'distance_m', d.distance_m, 'minutes_late', d.minutes_late,
    'accuracy_m', round(d.accuracy_m::numeric), 'start_time', d.start_time, 'is_test', d.is_test, 'shadow', d.shadow,
    'excuse_reason', d.excuse_reason) end;
$$;

-- The tap (replaces step 1's): takes the 7:00 snapshot first when due, and handles the first-job target.
create or replace function hub_private.ontime_check_in_at(p_uid uuid, p_at timestamp, p_lat double precision,
  p_lng double precision, p_accuracy double precision, p_test boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date := p_at::date;
  t jsonb; tg jsonb; prior public.hub_ontime_days; v_row public.hub_ontime_days;
  dist int; late int; res text; tries int; tap bigint; start_at timestamp; min_acc int; unknown boolean;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Your location didn''t come through. Try again.';
  end if;
  if not p_test and p_at::time >= time '07:00' then
    perform hub_private.ontime_snapshot(v_day, p_uid);   -- no-op unless a first-job day without a snapshot yet
  end if;
  t := hub_private.ontime_target(p_uid, v_day, p_test);
  if not (t ->> 'expected')::boolean then
    return jsonb_build_object('state', 'not_expected', 'reason', t ->> 'reason', 'day', v_day, 'is_test', p_test);
  end if;
  tg := t -> 'target';
  unknown := coalesce(t ->> 'reason', '') = 'target_unknown';
  min_acc := (t ->> 'min_accuracy_m')::int;
  dist := case when unknown then null
    else round(hub_private.ontime_meters(p_lat, p_lng, (tg ->> 'lat')::float8, (tg ->> 'lng')::float8)) end;
  start_at := v_day + (t ->> 'start_time')::time;
  late := greatest(0, floor(extract(epoch from (date_trunc('minute', p_at) - start_at)) / 60)::int);
  select count(*) into tries from public.hub_ontime_taps
    where staff_id = p_uid and day = v_day and is_test = p_test and result = 'retry';
  res := case
    when unknown then 'needs_review'
    when coalesce(p_accuracy, 1e9) > min_acc then case when tries >= 1 then 'low_accuracy' else 'retry' end
    when dist > (tg ->> 'radius_m')::int then 'wrong_location'
    when date_trunc('minute', p_at) <= start_at + make_interval(mins => (t ->> 'grace_min')::int) then 'on_time'
    else 'late' end;

  select * into prior from public.hub_ontime_days d where d.staff_id = p_uid and d.day = v_day and d.is_test = p_test;
  insert into public.hub_ontime_taps (staff_id, day, at_local, lat, lng, accuracy_m, target_type, target_label,
    target_address, target_source, target_lat, target_lng, radius_m, distance_m, minutes_late, result, counted, is_test)
  values (p_uid, v_day, p_at, p_lat, p_lng, p_accuracy, tg ->> 'type', tg ->> 'label', tg ->> 'address', tg ->> 'source',
    (tg ->> 'lat')::float8, (tg ->> 'lng')::float8, (tg ->> 'radius_m')::int, dist, late, res, false, p_test)
  returning id into tap;

  if prior.id is not null then
    return jsonb_build_object('state', 'already', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(prior));
  end if;
  if res = 'retry' then
    return jsonb_build_object('state', 'try_again', 'day', v_day, 'is_test', p_test, 'tries', tries + 1,
      'accuracy_m', round(p_accuracy::numeric), 'min_accuracy_m', min_acc);
  end if;

  insert into public.hub_ontime_days (staff_id, day, is_test, result, source, tap_id, checkin_at, at_local, lat, lng,
    accuracy_m, target_type, target_label, target_address, target_source, target_lat, target_lng, radius_m, distance_m,
    minutes_late, start_time, grace_min, shadow)
  values (p_uid, v_day, p_test, res, 'tap', tap, now(), p_at, p_lat, p_lng, p_accuracy, tg ->> 'type', tg ->> 'label',
    tg ->> 'address', tg ->> 'source', (tg ->> 'lat')::float8, (tg ->> 'lng')::float8, (tg ->> 'radius_m')::int, dist,
    late, t ->> 'start_time', (t ->> 'grace_min')::int, (t ->> 'shadow')::boolean)
  on conflict (staff_id, day, is_test) do nothing
  returning * into v_row;
  if v_row.id is null then
    select * into prior from public.hub_ontime_days d where d.staff_id = p_uid and d.day = v_day and d.is_test = p_test;
    return jsonb_build_object('state', 'already', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(prior));
  end if;
  update public.hub_ontime_taps set counted = true where id = tap;
  return jsonb_build_object('state', 'saved', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(v_row));
end $$;

-- ---------- the schedule: hourly, the 7:00 snapshot and the geocode queue ----------
-- Calls hub-geocode when anything waits and its URL is set.
create or replace function hub_private.ontime_geo_kick()
returns boolean language plpgsql security definer set search_path = '' as $$
declare url text := hub_private.setting('ontime_geo_url');
begin
  if coalesce(url, '') = '' then return false; end if;
  if not exists (select 1 from public.hub_ontime_geocodes g where g.status = 'pending'
                 or (g.status = 'error' and g.tries < 3 and coalesce(g.geocoded_at, g.requested_at) < now() - interval '15 minutes')) then
    return false;
  end if;
  perform net.http_post(url := url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ontime-geo', coalesce(hub_private.setting('ontime_geo_auth'), '')),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
  return true;
end $$;

-- Hourly: queue geocodes for today's and tomorrow's first jobs; 7 to 11 o'clock Eastern, take today's snapshot (once);
-- then ask hub-geocode to work the queue. p_now lets tests pick the clock.
create or replace function hub_private.ontime_tick(p_now timestamptz default now())
returns text language plpgsql security definer set search_path = '' as $$
declare lt timestamp := p_now at time zone 'America/New_York'; s public.hub_ontime_settings; dd date; q int := 0; snap int := 0; kick boolean;
begin
  select * into s from public.hub_ontime_settings where id = 1;
  foreach dd in array array[lt::date, lt::date + 1] loop
    if s.report_to[extract(dow from dd)::int + 1] = 'first_job' then
      select count(hub_private.ontime_geo_request(hub_private.ontime_first_job(st.user_id, dd) ->> 'address')) into q
        from public.hub_staff st where st.active and st.role = 'field';
    end if;
  end loop;
  if extract(hour from lt) between 7 and 11 then snap := hub_private.ontime_snapshot(lt::date); end if;
  kick := hub_private.ontime_geo_kick();
  return 'snapshot ' || snap || ', kick ' || kick;
end $$;

revoke execute on function hub_private.ontime_norm(text) from public, anon, authenticated;
revoke execute on function hub_private.ontime_geo(text) from public, anon, authenticated;
revoke execute on function hub_private.ontime_geo_request(text) from public, anon, authenticated;
revoke execute on function hub_private.ontime_with_geo(jsonb) from public, anon, authenticated;
revoke execute on function hub_private.ontime_fj_manager(uuid, date) from public, anon, authenticated;
revoke execute on function hub_private.ontime_fj_serviceminder(uuid, date) from public, anon, authenticated;
revoke execute on function hub_private.ontime_first_job(uuid, date, boolean) from public, anon, authenticated;
revoke execute on function hub_private.ontime_test_first_job(uuid) from public, anon, authenticated;
revoke execute on function hub_private.ontime_snapshot(date, uuid) from public, anon, authenticated;
revoke execute on function hub_private.ontime_target(uuid, date, boolean) from public, anon, authenticated;
revoke execute on function hub_private.ontime_day_json(public.hub_ontime_days) from public, anon, authenticated;
revoke execute on function hub_private.ontime_check_in_at(uuid, timestamp, double precision, double precision, double precision, boolean) from public, anon, authenticated;
revoke execute on function hub_private.ontime_geo_kick() from public, anon, authenticated, service_role;
revoke execute on function hub_private.ontime_tick(timestamptz) from public, anon, authenticated, service_role;

-- ---------- the app's functions ----------
-- The Today board (replaces step 1's): adds each expected tech's target (the first job's address on Tue/Thu).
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
             'expected', (t ->> 'expected')::boolean, 'reason', t ->> 'reason',
             'target', case when (t ->> 'expected')::boolean then t -> 'target' end,
             'day_row', hub_private.ontime_day_json(d)) as x
    from public.hub_staff st
    cross join lateral (select hub_private.ontime_target(st.user_id, v_day, false) as t) tt
    left join public.hub_ontime_days d on d.staff_id = st.user_id and d.day = v_day and not d.is_test
    where st.active and st.role = 'field'
    union all
    select jsonb_build_object('staff_id', d.staff_id, 'name', coalesce(st.display_name, 'Someone'), 'is_test', true,
             'sort', '3', 'expected', true, 'reason', null, 'target', null, 'day_row', hub_private.ontime_day_json(d))
    from public.hub_ontime_days d left join public.hub_staff st on st.user_id = d.staff_id
    where p_show_test and d.is_test and d.day = v_day
  ) q;
  return jsonb_build_object('day', v_day, 'today', (now() at time zone 'America/New_York')::date,
    'report_to', s.report_to[extract(dow from v_day)::int + 1], 'start_time', s.start_times[extract(month from v_day)::int],
    'grace_min', s.grace_min, 'shadow', s.shadow_mode, 'people', people);
end $$;

-- Managers: each active field tech's first job for a day (default: today before noon Eastern, tomorrow after), with
-- what each source says, so the screen can show the source, the geocode and what an override replaces.
create or replace function public.hub_ontime_first_jobs(p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lt timestamp := now() at time zone 'America/New_York'; v_day date; s public.hub_ontime_settings; people jsonb;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can see first jobs'; end if;
  v_day := coalesce(p_day, case when extract(hour from lt) >= 12 then lt::date + 1 else lt::date end);
  select * into s from public.hub_ontime_settings where id = 1;
  select coalesce(jsonb_agg(x order by x ->> 'name'), '[]'::jsonb) into people from (
    select jsonb_build_object('staff_id', st.user_id, 'name', st.display_name,
      'expected', (t ->> 'expected')::boolean, 'reason', t ->> 'reason',
      'job', hub_private.ontime_first_job(st.user_id, v_day),
      'manual', (select hub_private.ontime_with_geo(jsonb_build_object('address', f.address, 'start', f.start_time, 'set_at', f.set_at))
                   from public.hub_ontime_first_jobs f where f.staff_id = st.user_id and f.day = v_day and f.source = 'manual'),
      'csv', (select hub_private.ontime_with_geo(jsonb_build_object('address', f.address, 'start', f.start_time, 'set_at', f.set_at))
                from public.hub_ontime_first_jobs f where f.staff_id = st.user_id and f.day = v_day and f.source = 'csv'),
      'sm', hub_private.ontime_with_geo(case when sn.staff_id is not null then sn.sm else hub_private.ontime_fj_serviceminder(st.user_id, v_day) end),
      'frozen_at', sn.taken_at) as x
    from public.hub_staff st
    cross join lateral (select hub_private.ontime_target(st.user_id, v_day, false) as t) tt
    left join public.hub_ontime_snapshots sn on sn.staff_id = st.user_id and sn.day = v_day
    where st.active and st.role = 'field'
  ) q;
  return jsonb_build_object('day', v_day, 'today', lt::date, 'now_local', to_char(lt, 'YYYY-MM-DD"T"HH24:MI'),
    'report_to', s.report_to[extract(dow from v_day)::int + 1], 'start_time', s.start_times[extract(month from v_day)::int],
    'job_radius_m', s.job_radius_m, 'people', people);
end $$;

-- Managers: set a tech's first job for a day by hand (an override), or clear the override (blank address).
create or replace function public.hub_ontime_first_job_set(p_staff uuid, p_day date, p_address text, p_start text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a text := left(btrim(regexp_replace(coalesce(p_address, ''), '\s+', ' ', 'g')), 300); st text := nullif(btrim(coalesce(p_start, '')), '');
begin
  if not public.hub_is_manager() then raise exception 'Only managers can set first jobs'; end if;
  if p_day is null then raise exception 'Pick a day.'; end if;
  if not exists (select 1 from public.hub_staff s where s.user_id = p_staff and s.active and s.role = 'field') then
    raise exception 'Pick a field tech.';
  end if;
  if st is not null and st !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Start time not understood.'; end if;
  if a = '' then
    delete from public.hub_ontime_first_jobs where staff_id = p_staff and day = p_day and source = 'manual';
  else
    if length(a) < 3 then raise exception 'Add the street address.'; end if;
    insert into public.hub_ontime_first_jobs (staff_id, day, source, address, start_time, set_by, set_at)
    values (p_staff, p_day, 'manual', a, st, auth.uid(), now())
    on conflict (staff_id, day, source) do update set address = excluded.address, start_time = excluded.start_time,
      set_by = excluded.set_by, set_at = now();
    perform hub_private.ontime_geo_request(a);
  end if;
  return hub_private.ontime_first_job(p_staff, p_day);
end $$;

-- Managers: check (p_save false) or save (p_save true) an uploaded schedule.
-- p_rows: [{line, who (name or email), day ('YYYY-MM-DD'), start ('HH:MM' or blank), address}].
-- Per row: the matched tech or an error. For each tech and day the earliest start (then the earliest line) is the
-- first job; the other rows are marked first = false. Saving replaces every CSV row for the days in the file with the
-- first jobs of the good rows, and queues their addresses for geocoding. Rows with an error are never saved.
create or replace function public.hub_ontime_first_jobs_import(p_rows jsonb, p_save boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e jsonb; o jsonb := '[]'::jsonb; who text; d date; st text; addr text; err text; ids uuid[]; nm text; rl text;
  i int := 0; saved int := 0; days date[] := '{}';
begin
  if not public.hub_is_manager() then raise exception 'Only managers can import first jobs'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Nothing to import.'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'That file has too many rows (2,000 at most).'; end if;
  for e in select x from jsonb_array_elements(p_rows) x loop
    i := i + 1;
    who := btrim(coalesce(e ->> 'who', ''));
    addr := left(btrim(regexp_replace(coalesce(e ->> 'address', ''), '\s+', ' ', 'g')), 300);
    st := nullif(btrim(coalesce(e ->> 'start', '')), '');
    err := null; ids := null; nm := null; rl := null; d := null;
    begin d := nullif(btrim(coalesce(e ->> 'day', '')), '')::date; exception when others then d := null; end;
    if who <> '' then
      select array_agg(s.user_id) into ids from public.hub_staff s
       where s.active and (lower(btrim(s.email)) = lower(who) or lower(btrim(s.display_name)) = lower(who));
      if coalesce(array_length(ids, 1), 0) = 0 then   -- a first name alone, when only one field tech has it
        select array_agg(s.user_id) into ids from public.hub_staff s
         where s.active and s.role = 'field' and lower(btrim(s.display_name)) like replace(replace(lower(who), '%', ''), '_', '') || ' %';
      end if;
      if array_length(ids, 1) = 1 then select s.display_name, s.role into nm, rl from public.hub_staff s where s.user_id = ids[1]; end if;
    end if;
    err := case
      when who = '' then 'Tech missing'
      when coalesce(array_length(ids, 1), 0) = 0 then 'No tech matches "' || left(who, 60) || '"'
      when array_length(ids, 1) > 1 then 'More than one person matches "' || left(who, 60) || '"'
      when rl <> 'field' then nm || ' isn''t a field tech'
      when d is null then 'Date not understood'
      when st is not null and st !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then 'Start time not understood'
      when length(addr) < 3 then 'Address missing'
      else null end;
    o := o || jsonb_build_array(jsonb_build_object('line', coalesce((e ->> 'line')::int, i), 'ord', i, 'who', left(who, 80),
      'staff_id', case when array_length(ids, 1) = 1 then ids[1] end, 'name', nm, 'day', d, 'start', st, 'address', addr, 'error', err));
  end loop;

  select coalesce(jsonb_agg(z.r || jsonb_build_object('first', coalesce(z.rn = 1, false)) order by (z.r ->> 'ord')::int), '[]'::jsonb) into o
    from (select r, case when r ->> 'error' is null then row_number() over (
                   partition by r ->> 'staff_id', r ->> 'day', (r ->> 'error' is null)
                   order by r ->> 'start' nulls last, (r ->> 'ord')::int) end as rn
            from jsonb_array_elements(o) r) z;

  if coalesce(p_save, false) then
    select coalesce(array_agg(distinct (r ->> 'day')::date), '{}') into days
      from jsonb_array_elements(o) r where (r ->> 'first')::boolean;
    delete from public.hub_ontime_first_jobs where source = 'csv' and day = any (days);
    insert into public.hub_ontime_first_jobs (staff_id, day, source, address, start_time, set_by, set_at)
    select (r ->> 'staff_id')::uuid, (r ->> 'day')::date, 'csv', r ->> 'address', r ->> 'start', auth.uid(), now()
      from jsonb_array_elements(o) r where (r ->> 'first')::boolean
    on conflict (staff_id, day, source) do update set address = excluded.address, start_time = excluded.start_time,
      set_by = excluded.set_by, set_at = now();
    get diagnostics saved = row_count;
    perform hub_private.ontime_geo_request(r ->> 'address') from jsonb_array_elements(o) r where (r ->> 'first')::boolean;
  end if;
  return jsonb_build_object('rows', o, 'saved', saved, 'days', to_jsonb(days),
    'errors', (select count(*) from jsonb_array_elements(o) r where r ->> 'error' is not null));
end $$;

-- Managers: type the lat/lng for an address by hand (a flagged one, usually), or (no lat/lng) ask to geocode it again.
create or replace function public.hub_ontime_geocode_set(p_address text, p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n text := hub_private.ontime_norm(p_address);
begin
  if not public.hub_is_manager() then raise exception 'Only managers can fix job locations'; end if;
  if n = '' then raise exception 'Add the address.'; end if;
  if p_lat is null and p_lng is null then
    insert into public.hub_ontime_geocodes (norm, address) values (n, left(btrim(p_address), 300))
    on conflict (norm) do update set status = 'pending', lat = null, lng = null, matched = null, tries = 0, error = null,
      requested_at = now(), set_by = auth.uid();
  else
    if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
      raise exception 'Latitude must be between -90 and 90 and longitude between -180 and 180.';
    end if;
    insert into public.hub_ontime_geocodes (norm, address, status, lat, lng, geocoded_at, set_by)
    values (n, left(btrim(p_address), 300), 'manual', p_lat, p_lng, now(), auth.uid())
    on conflict (norm) do update set status = 'manual', lat = excluded.lat, lng = excluded.lng, matched = null, error = null,
      geocoded_at = now(), set_by = auth.uid();
  end if;
  return hub_private.ontime_geo(p_address);
end $$;

-- Admins, Test Mode: read or set their own test first job (an address to geocode, or a lat/lng typed by hand).
-- Everything blank removes it.
create or replace function public.hub_ontime_test_job()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.hub_is_admin() then raise exception 'Only an admin can use Test Mode'; end if;
  return hub_private.ontime_test_first_job(auth.uid());
end $$;

create or replace function public.hub_ontime_test_job_set(p_address text, p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a text := left(btrim(coalesce(p_address, '')), 300);
begin
  if not public.hub_is_admin() then raise exception 'Only an admin can use Test Mode'; end if;
  if a = '' and p_lat is null and p_lng is null then
    delete from public.hub_ontime_test_jobs where staff_id = auth.uid();
    return null;
  end if;
  if (p_lat is null) <> (p_lng is null) or (p_lat is not null and (p_lat not between -90 and 90 or p_lng not between -180 and 180)) then
    raise exception 'Latitude must be between -90 and 90 and longitude between -180 and 180.';
  end if;
  if p_lat is null and length(a) < 3 then raise exception 'Add an address or a latitude and longitude.'; end if;
  insert into public.hub_ontime_test_jobs (staff_id, address, lat, lng, set_at) values (auth.uid(), a, p_lat, p_lng, now())
  on conflict (staff_id) do update set address = excluded.address, lat = excluded.lat, lng = excluded.lng, set_at = now();
  if p_lat is null then perform hub_private.ontime_geo_request(a); end if;
  return hub_private.ontime_test_first_job(auth.uid());
end $$;

-- ---------- for the hub-geocode Edge Function (service_role only) ----------
-- May this caller run the queue? The scheduler's shared secret, or an active manager or admin.
create or replace function public.hub_ontime_geo_srv_auth(p_secret text, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (p_secret is not null and coalesce(hub_private.setting('ontime_geo_auth'), '') <> '' and p_secret = hub_private.setting('ontime_geo_auth'))
    or exists (select 1 from public.hub_staff s where s.user_id = p_user and s.active and s.role in ('admin', 'manager')),
    false);
$$;

-- The next addresses to geocode: pending ones, and errors (up to 3 tries, 15 minutes apart).
create or replace function public.hub_ontime_geo_srv_todo(p_limit int default 25)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('norm', g.norm, 'address', g.address) order by g.requested_at), '[]'::jsonb)
    from (select * from public.hub_ontime_geocodes x
           where x.status = 'pending'
              or (x.status = 'error' and x.tries < 3 and coalesce(x.geocoded_at, x.requested_at) < now() - interval '15 minutes')
           order by x.requested_at limit least(greatest(coalesce(p_limit, 25), 1), 50)) g;
$$;

-- Results: [{norm, status ok|not_found|error, lat, lng, matched, error}]. A manual entry is never overwritten.
create or replace function public.hub_ontime_geo_srv_save(p_rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare e jsonb; n int := 0; k int; st text; la float8; ln float8;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be an array.'; end if;
  for e in select x from jsonb_array_elements(p_rows) x loop
    st := e ->> 'status'; la := null; ln := null;
    if st = 'ok' then
      begin la := (e ->> 'lat')::float8; ln := (e ->> 'lng')::float8; exception when others then la := null; end;
      if la is null or ln is null or la not between -90 and 90 or ln not between -180 and 180 then st := 'error'; la := null; ln := null; end if;
    end if;
    if st is null or st not in ('ok', 'not_found', 'error') then st := 'error'; end if;
    update public.hub_ontime_geocodes g set status = st, lat = la, lng = ln,
      matched = case when st = 'ok' then left(e ->> 'matched', 300) end,
      error = case when st = 'ok' then null else left(coalesce(e ->> 'error', case when st = 'not_found' then 'No match' else 'Geocoder error' end), 200) end,
      tries = g.tries + 1, geocoded_at = now()
     where g.norm = e ->> 'norm' and g.status <> 'manual';
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end $$;

revoke execute on function public.hub_ontime_first_jobs(date) from public, anon;
revoke execute on function public.hub_ontime_first_job_set(uuid, date, text, text) from public, anon;
revoke execute on function public.hub_ontime_first_jobs_import(jsonb, boolean) from public, anon;
revoke execute on function public.hub_ontime_geocode_set(text, double precision, double precision) from public, anon;
revoke execute on function public.hub_ontime_test_job() from public, anon;
revoke execute on function public.hub_ontime_test_job_set(text, double precision, double precision) from public, anon;
grant execute on function public.hub_ontime_first_jobs(date) to authenticated;
grant execute on function public.hub_ontime_first_job_set(uuid, date, text, text) to authenticated;
grant execute on function public.hub_ontime_first_jobs_import(jsonb, boolean) to authenticated;
grant execute on function public.hub_ontime_geocode_set(text, double precision, double precision) to authenticated;
grant execute on function public.hub_ontime_test_job() to authenticated;
grant execute on function public.hub_ontime_test_job_set(text, double precision, double precision) to authenticated;
revoke execute on function public.hub_ontime_geo_srv_auth(text, uuid) from public, anon, authenticated;
revoke execute on function public.hub_ontime_geo_srv_todo(int) from public, anon, authenticated;
revoke execute on function public.hub_ontime_geo_srv_save(jsonb) from public, anon, authenticated;
grant execute on function public.hub_ontime_geo_srv_auth(text, uuid) to service_role;
grant execute on function public.hub_ontime_geo_srv_todo(int) to service_role;
grant execute on function public.hub_ontime_geo_srv_save(jsonb) to service_role;
-- Belt and braces on the replaced board (create or replace keeps grants).
revoke execute on function public.hub_ontime_board(date, boolean) from public, anon;
grant execute on function public.hub_ontime_board(date, boolean) to authenticated;

-- Hourly at minute 1 (7:01 Eastern in both EST and EDT). cron.schedule with a name replaces a job of that name.
select cron.schedule('hub-ontime-tick', '1 * * * *', 'select hub_private.ontime_tick()');
