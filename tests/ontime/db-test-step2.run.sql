-- On-Time step 2 rules (docs/migrations/20261215120000_ontime_step2.sql): first-job source priority, the 7:00
-- snapshot, the geocode cache, no first job = not expected, the job radius, target unknown = needs review, Test Mode
-- test jobs, and who can call what.
-- Build: node tests/ontime/db-test-build.js step2  ->  tests/ontime/db-test-step2.run.sql (step 2's statements inside
-- the DO block; step 1 is live). Run that file as one statement (Supabase MCP execute_sql). It always ends by raising,
-- so everything rolls back. Made-up @hero-hub.test users, made-up ServiceMinder ids (99000xxxx) and made-up addresses.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000f0001';  -- fake admin
  m  uuid := '00000000-0000-4000-8000-0000000f0002';  -- fake manager
  t  uuid := '00000000-0000-4000-8000-0000000f0003';  -- fake tech, on jobs by their own agent
  t2 uuid := '00000000-0000-4000-8000-0000000f0004';  -- fake tech, on jobs by their home truck
  t3 uuid := '00000000-0000-4000-8000-0000000f0005';  -- fake tech with no jobs
  addr_a text := '100 Example Test Rd, Testville, 27999';
  addr_b text := '200 Sample Test Ave, Testville, 27999';
  addr_c text := '300 Made Up Test Ln, Testville, 27999';
  jlat float8 := 35.95; jlng float8 := -78.85;           -- where address A "geocodes" to
  d1 date := '2027-04-13'; d2 date := '2027-04-15'; d3 date := '2027-04-20'; d4 date := '2027-04-22';
  res text[] := '{}'; r jsonb; n int; n2 int; ok boolean;
begin
  -- the migration, applied inside this block (rolled back with it)
  execute $mig$create table if not exists public.hub_ontime_first_jobs (
  staff_id uuid not null,
  day date not null,
  source text not null check (source in ('manual', 'csv')),
  address text not null check (length(btrim(address)) between 3 and 300),
  start_time text check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  job_ref text,
  set_by uuid,
  set_at timestamptz not null default now(),
  primary key (staff_id, day, source)
)$mig$;
  execute $mig$create index if not exists hub_ontime_first_jobs_day_idx on public.hub_ontime_first_jobs (day)$mig$;
  execute $mig$create table if not exists public.hub_ontime_geocodes (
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
)$mig$;
  execute $mig$create table if not exists public.hub_ontime_snapshots (
  staff_id uuid not null,
  day date not null,
  taken_at timestamptz not null default now(),
  sm jsonb,          
  resolved jsonb,    
  primary key (staff_id, day)
)$mig$;
  execute $mig$create table if not exists public.hub_ontime_test_jobs (
  staff_id uuid primary key,
  address text not null default '',
  lat double precision,
  lng double precision,
  set_at timestamptz not null default now(),
  constraint hub_ontime_test_jobs_ok check ((lat is null) = (lng is null)
    and (lat is null or (lat between -90 and 90 and lng between -180 and 180))
    and (lat is not null or length(btrim(address)) >= 3))
)$mig$;
  execute $mig$alter table public.hub_ontime_first_jobs enable row level security$mig$;
  execute $mig$alter table public.hub_ontime_geocodes enable row level security$mig$;
  execute $mig$alter table public.hub_ontime_snapshots enable row level security$mig$;
  execute $mig$alter table public.hub_ontime_test_jobs enable row level security$mig$;
  execute $mig$revoke all on public.hub_ontime_first_jobs, public.hub_ontime_geocodes, public.hub_ontime_snapshots, public.hub_ontime_test_jobs
  from anon, authenticated$mig$;
  execute $mig$alter table public.hub_ontime_taps add column if not exists target_address text$mig$;
  execute $mig$alter table public.hub_ontime_taps add column if not exists target_source text$mig$;
  execute $mig$alter table public.hub_ontime_days add column if not exists target_address text$mig$;
  execute $mig$alter table public.hub_ontime_days add column if not exists target_source text$mig$;
  execute $mig$alter table public.hub_ontime_taps drop constraint if exists hub_ontime_taps_result_check$mig$;
  execute $mig$alter table public.hub_ontime_taps add constraint hub_ontime_taps_result_check
  check (result in ('on_time', 'late', 'wrong_location', 'low_accuracy', 'retry', 'needs_review'))$mig$;
  execute $mig$alter table public.hub_ontime_days drop constraint if exists hub_ontime_days_result_check$mig$;
  execute $mig$alter table public.hub_ontime_days add constraint hub_ontime_days_result_check
  check (result in ('on_time', 'late', 'wrong_location', 'low_accuracy', 'no_checkin', 'needs_review'))$mig$;
  execute $mig$insert into hub_private.settings (key, value) values ('ontime_geo_auth', encode(extensions.gen_random_bytes(32), 'hex')) on conflict do nothing$mig$;
  execute $mig$create or replace function hub_private.ontime_norm(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[.,;:]+', ' ', 'g'), '\s+', ' ', 'g'));
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_geo(p_address text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n text := hub_private.ontime_norm(p_address); g public.hub_ontime_geocodes;
begin
  if n = '' then return jsonb_build_object('status', 'not_found', 'lat', null, 'lng', null, 'matched', null); end if;
  select * into g from public.hub_ontime_geocodes x where x.norm = n;
  if g.norm is null then return jsonb_build_object('status', 'pending', 'lat', null, 'lng', null, 'matched', null); end if;
  return jsonb_build_object('status', g.status, 'lat', g.lat, 'lng', g.lng, 'matched', g.matched);
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_geo_request(p_address text)
returns text language plpgsql security definer set search_path = '' as $$
declare n text := hub_private.ontime_norm(p_address); st text;
begin
  if n = '' then return null; end if;
  insert into public.hub_ontime_geocodes (norm, address) values (n, left(btrim(p_address), 300)) on conflict (norm) do nothing;
  select g.status into st from public.hub_ontime_geocodes g where g.norm = n;
  return st;
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_with_geo(a jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when a is null then null else a || (select jsonb_build_object('lat', g -> 'lat', 'lng', g -> 'lng',
    'geo_status', g ->> 'status', 'matched', g ->> 'matched') from (select hub_private.ontime_geo(a ->> 'address') as g) z) end;
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_fj_manager(p_uid uuid, p_day date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('source', f.source, 'address', f.address, 'start', f.start_time, 'job_ref', f.job_ref, 'set_at', f.set_at)
    from public.hub_ontime_first_jobs f
   where f.staff_id = p_uid and f.day = p_day
   order by (f.source = 'manual') desc
   limit 1;
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_fj_serviceminder(p_uid uuid, p_day date)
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
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_first_job(p_uid uuid, p_day date, p_live boolean default false)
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
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_test_first_job(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when tj.lat is not null
    then jsonb_build_object('source', 'test', 'address', coalesce(nullif(btrim(tj.address), ''), 'Test job'), 'start', null,
           'job_ref', null, 'lat', tj.lat, 'lng', tj.lng, 'geo_status', 'manual', 'matched', null)
    else hub_private.ontime_with_geo(jsonb_build_object('source', 'test', 'address', tj.address, 'start', null, 'job_ref', null)) end
    from public.hub_ontime_test_jobs tj where tj.staff_id = p_uid;
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_snapshot(p_day date, p_uid uuid default null)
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
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_target(p_uid uuid, p_day date, p_test boolean default false)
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
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_day_json(d public.hub_ontime_days)
returns jsonb language sql stable set search_path = '' as $$
  select case when d.id is null then null else jsonb_build_object(
    'result', d.result, 'source', d.source, 'checkin_at', d.checkin_at,
    'at_local', to_char(d.at_local, 'YYYY-MM-DD"T"HH24:MI'), 'time_label', ltrim(to_char(d.at_local, 'HH12:MI AM'), '0'),
    'target_type', d.target_type, 'target_label', d.target_label, 'target_address', d.target_address,
    'target_source', d.target_source, 'distance_m', d.distance_m, 'minutes_late', d.minutes_late,
    'accuracy_m', round(d.accuracy_m::numeric), 'start_time', d.start_time, 'is_test', d.is_test, 'shadow', d.shadow,
    'excuse_reason', d.excuse_reason) end;
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_check_in_at(p_uid uuid, p_at timestamp, p_lat double precision,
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
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_geo_kick()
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
end $$$mig$;
  execute $mig$create or replace function hub_private.ontime_tick(p_now timestamptz default now())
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
end $$$mig$;
  execute $mig$revoke execute on function hub_private.ontime_norm(text) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_geo(text) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_geo_request(text) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_with_geo(jsonb) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_fj_manager(uuid, date) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_fj_serviceminder(uuid, date) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_first_job(uuid, date, boolean) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_test_first_job(uuid) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_snapshot(date, uuid) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_target(uuid, date, boolean) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_day_json(public.hub_ontime_days) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_check_in_at(uuid, timestamp, double precision, double precision, double precision, boolean) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_geo_kick() from public, anon, authenticated, service_role$mig$;
  execute $mig$revoke execute on function hub_private.ontime_tick(timestamptz) from public, anon, authenticated, service_role$mig$;
  execute $mig$create or replace function public.hub_ontime_board(p_day date default null, p_show_test boolean default false)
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
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_first_jobs(p_day date default null)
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
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_first_job_set(p_staff uuid, p_day date, p_address text, p_start text default null)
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
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_first_jobs_import(p_rows jsonb, p_save boolean default false)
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
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_geocode_set(p_address text, p_lat double precision default null, p_lng double precision default null)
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
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_test_job()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.hub_is_admin() then raise exception 'Only an admin can use Test Mode'; end if;
  return hub_private.ontime_test_first_job(auth.uid());
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_test_job_set(p_address text, p_lat double precision default null, p_lng double precision default null)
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
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_geo_srv_auth(p_secret text, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (p_secret is not null and coalesce(hub_private.setting('ontime_geo_auth'), '') <> '' and p_secret = hub_private.setting('ontime_geo_auth'))
    or exists (select 1 from public.hub_staff s where s.user_id = p_user and s.active and s.role in ('admin', 'manager')),
    false);
$$$mig$;
  execute $mig$create or replace function public.hub_ontime_geo_srv_todo(p_limit int default 25)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('norm', g.norm, 'address', g.address) order by g.requested_at), '[]'::jsonb)
    from (select * from public.hub_ontime_geocodes x
           where x.status = 'pending'
              or (x.status = 'error' and x.tries < 3 and coalesce(x.geocoded_at, x.requested_at) < now() - interval '15 minutes')
           order by x.requested_at limit least(greatest(coalesce(p_limit, 25), 1), 50)) g;
$$$mig$;
  execute $mig$create or replace function public.hub_ontime_geo_srv_save(p_rows jsonb)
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
end $$$mig$;
  execute $mig$revoke execute on function public.hub_ontime_first_jobs(date) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_first_job_set(uuid, date, text, text) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_first_jobs_import(jsonb, boolean) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_geocode_set(text, double precision, double precision) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_test_job() from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_test_job_set(text, double precision, double precision) from public, anon$mig$;
  execute $mig$grant execute on function public.hub_ontime_first_jobs(date) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_first_job_set(uuid, date, text, text) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_first_jobs_import(jsonb, boolean) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_geocode_set(text, double precision, double precision) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_test_job() to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_test_job_set(text, double precision, double precision) to authenticated$mig$;
  execute $mig$revoke execute on function public.hub_ontime_geo_srv_auth(text, uuid) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function public.hub_ontime_geo_srv_todo(int) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function public.hub_ontime_geo_srv_save(jsonb) from public, anon, authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_geo_srv_auth(text, uuid) to service_role$mig$;
  execute $mig$grant execute on function public.hub_ontime_geo_srv_todo(int) to service_role$mig$;
  execute $mig$grant execute on function public.hub_ontime_geo_srv_save(jsonb) to service_role$mig$;
  execute $mig$revoke execute on function public.hub_ontime_board(date, boolean) from public, anon$mig$;
  execute $mig$grant execute on function public.hub_ontime_board(date, boolean) to authenticated$mig$;
  execute $mig$select cron.schedule('hub-ontime-tick', '1 * * * *', 'select hub_private.ontime_tick()')$mig$;
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-ot2-admin@hero-hub.test', 'authenticated', 'authenticated'),
    (m,  'zz-ot2-mgr@hero-hub.test',   'authenticated', 'authenticated'),
    (t,  'zz-ot2-tech@hero-hub.test',  'authenticated', 'authenticated'),
    (t2, 'zz-ot2-tech2@hero-hub.test', 'authenticated', 'authenticated'),
    (t3, 'zz-ot2-tech3@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-ot2-admin@hero-hub.test', 'Zzadmin Testperson', 'admin',   true),
    (m,  'zz-ot2-mgr@hero-hub.test',   'Zzmgr Testperson',   'manager', true),
    (t,  'zz-ot2-tech@hero-hub.test',  'Zzalpha Testperson', 'field',   true),
    (t2, 'zz-ot2-tech2@hero-hub.test', 'Zzbravo Testperson', 'field',   true),
    (t3, 'zz-ot2-tech3@hero-hub.test', 'Zzbravo Otherperson','field',   true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;
  update public.hub_ontime_settings set report_to = array['none','office','first_job','office','first_job','office','none'],
    job_radius_m = 200, grace_min = 0, min_accuracy_m = 100 where id = 1;

  -- Made-up ServiceMinder agents: t's own agent, t2's own agent (on no jobs), a truck (t2's home truck), a quotes calendar.
  insert into public.hub_sm_agents (id, name, kind, user_id, truck) values
    (990000001, 'ZZ Agent Alpha', 'person', t, null),
    (990000002, 'ZZ Agent Bravo', 'person', t2, null),
    (990000003, 'ZZ Truck Test', 'truck', null, 'ZZ Truck'),
    (990000004, 'ZZ Quotes Calendar', 'calendar', null, null);
  insert into public.hub_sm_home_trucks (user_id, agent_id) values (t2, 990000003);
  -- d1 (Tue): t at 8:30 and 10:00; earlier jobs that must not count: a calendar (estimate) job, a removed job, a queued job.
  insert into public.hub_sm_jobs (id, status, start_at, agent_ids, cust_name, cust_street, cust_city, cust_zip, removed) values
    (990000101, 1, '2027-04-13 08:30'::timestamp at time zone 'America/New_York', '{990000001}', 'ZZ Cust', '100 Example Test Rd', 'Testville', '27999', false),
    (990000102, 1, '2027-04-13 10:00'::timestamp at time zone 'America/New_York', '{990000001}', 'ZZ Cust', '200 Sample Test Ave', 'Testville', '27999', false),
    (990000103, 1, '2027-04-13 07:45'::timestamp at time zone 'America/New_York', '{990000004,990000001}', 'ZZ Cust', '300 Made Up Test Ln', 'Testville', '27999', false),
    (990000104, 1, '2027-04-13 07:00'::timestamp at time zone 'America/New_York', '{990000001}', 'ZZ Cust', '300 Made Up Test Ln', 'Testville', '27999', true),
    (990000105, 0, '2027-04-13 07:30'::timestamp at time zone 'America/New_York', '{990000001}', 'ZZ Cust', '300 Made Up Test Ln', 'Testville', '27999', false),
    (990000106, 1, '2027-04-13 09:00'::timestamp at time zone 'America/New_York', '{990000003}', 'ZZ Cust', '1 Nowhere Test Way', 'Nowhereville', '00000', false);

  -- ===== ServiceMinder source =====
  r := hub_private.ontime_first_job(t, d1);
  res := res || case when r ->> 'source' = 'serviceminder' and r ->> 'start' = '08:30' and r ->> 'job_ref' = '990000101'
    and r ->> 'address' = addr_a then 'PASS ServiceMinder: earliest job on the tech''s own agent (8:30); estimate, removed and queued jobs skipped'
    else 'FAIL sm first: ' || coalesce(r::text, 'null') end;
  r := hub_private.ontime_first_job(t2, d1);
  res := res || case when r ->> 'job_ref' = '990000106' then 'PASS ServiceMinder: a job on the tech''s home truck counts'
    else 'FAIL home truck: ' || coalesce(r::text, 'null') end;
  r := hub_private.ontime_target(t3, d1, false);
  res := res || case when not (r ->> 'expected')::boolean and r ->> 'reason' = 'no_first_job' then 'PASS no first job anywhere: not expected (no_first_job)'
    else 'FAIL t3: ' || r::text end;
  r := hub_private.ontime_check_in_at(t3, '2027-04-13 07:50', jlat, jlng, 10, false);
  res := res || case when r ->> 'state' = 'not_expected' and r ->> 'reason' = 'no_first_job'
    and not exists (select 1 from public.hub_ontime_taps where staff_id = t3) and not exists (select 1 from public.hub_ontime_days where staff_id = t3)
    then 'PASS no-first-job tap: nothing saved, no location stored' else 'FAIL t3 tap: ' || r::text end;

  -- ===== geocode cache =====
  r := hub_private.ontime_target(t, d1, false);
  res := res || case when (r ->> 'expected')::boolean and r ->> 'reason' = 'target_unknown' and r #>> '{target,geo_status}' = 'pending'
    then 'PASS before geocoding: expected, target unknown (pending)' else 'FAIL pending: ' || r::text end;
  perform hub_private.ontime_tick('2027-04-12 22:01+00');   -- Monday 6:01 PM Eastern: queues today's and tomorrow's first jobs
  select count(*) into n from public.hub_ontime_geocodes where norm in (hub_private.ontime_norm(addr_a), hub_private.ontime_norm('1 Nowhere Test Way, Nowhereville, 00000'));
  perform hub_private.ontime_tick('2027-04-12 23:01+00');
  perform hub_private.ontime_geo_request('  100 EXAMPLE TEST RD,   Testville. 27999 ');
  select count(*) into n2 from public.hub_ontime_geocodes where norm like '%example test rd%' or norm like '%nowhere test way%';
  res := res || case when n = 2 and n2 = 2 then 'PASS the eve tick queued both addresses once; a later tick and a differently typed copy add nothing'
    else 'FAIL cache rows ' || n || '/' || n2 end;
  -- (t3's 7:50 tap above already took t3's own snapshot; the 6 PM ticks must add none.)
  res := res || case when not exists (select 1 from public.hub_ontime_snapshots where day in ('2027-04-12', d1) and staff_id <> t3)
    then 'PASS a 6 PM tick takes no snapshot' else 'FAIL snapshot at 6 PM' end;
  r := public.hub_ontime_geo_srv_todo(50);
  res := res || case when jsonb_array_length(r) >= 2 and r @> jsonb_build_array(jsonb_build_object('norm', hub_private.ontime_norm(addr_a)))
    then 'PASS the geocode queue lists them' else 'FAIL todo: ' || r::text end;
  n := public.hub_ontime_geo_srv_save(jsonb_build_array(
    jsonb_build_object('norm', hub_private.ontime_norm(addr_a), 'status', 'ok', 'lat', jlat, 'lng', jlng, 'matched', 'ZZ MATCH'),
    jsonb_build_object('norm', hub_private.ontime_norm('1 Nowhere Test Way, Nowhereville, 00000'), 'status', 'not_found')));
  r := hub_private.ontime_first_job(t, d1);
  res := res || case when n = 2 and r ->> 'geo_status' = 'ok' and (r ->> 'lat')::float8 = jlat
    and not exists (select 1 from jsonb_array_elements(public.hub_ontime_geo_srv_todo(50)) x where x ->> 'norm' = hub_private.ontime_norm(addr_a))
    then 'PASS geocoded once: OK with coordinates, off the queue' else 'FAIL geo save: ' || coalesce(r::text, 'null') end;

  -- ===== check-in at the first job, and target unknown =====
  r := hub_private.ontime_check_in_at(t, '2027-04-13 07:54', jlat + 150 / 111320.0, jlng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' and r #>> '{counted,target_label}' = 'First Job'
    and r #>> '{counted,target_address}' = addr_a and r #>> '{counted,target_source}' = 'serviceminder'
    and (r #>> '{counted,distance_m}')::int between 140 and 160
    then 'PASS Tuesday 7:54, 150 m from the first job: On Time at First Job (' || (r #>> '{counted,distance_m}') || ' m)' else 'FAIL t on time: ' || r::text end;
  res := res || case when exists (select 1 from public.hub_ontime_snapshots where staff_id = t and day = d1 and sm ->> 'job_ref' = '990000101')
    then 'PASS a check-in after 7:00 took the missing 7:00 snapshot first' else 'FAIL lazy snapshot' end;
  r := hub_private.ontime_check_in_at(t2, '2027-04-13 07:56', 35.9, -78.9, 500, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'needs_review' and r #>> '{counted,distance_m}' is null
    and r #>> '{counted,target_address}' like '1 Nowhere Test Way%'
    then 'PASS address not found: the tap is saved as Needs Review (no distance, no GPS retry)' else 'FAIL needs review: ' || r::text end;

  -- ===== job radius (Thu d2) =====
  insert into public.hub_sm_jobs (id, status, start_at, agent_ids, cust_street, cust_city, cust_zip) values
    (990000201, 1, '2027-04-15 08:00'::timestamp at time zone 'America/New_York', '{990000001}', '100 Example Test Rd', 'Testville', '27999'),
    (990000202, 1, '2027-04-15 08:00'::timestamp at time zone 'America/New_York', '{990000003}', '100 example test rd', 'testville', '27999');
  r := hub_private.ontime_check_in_at(t, '2027-04-15 07:50', jlat + 300 / 111320.0, jlng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'wrong_location'
    and (select radius_m from public.hub_ontime_days where staff_id = t and day = d2) = 200
    then 'PASS 300 m from the job with a 200 m job radius: Wrong Location' else 'FAIL radius 200: ' || r::text end;
  select count(*) into n from public.hub_ontime_geocodes where norm like '%example test rd%';
  update public.hub_ontime_settings set job_radius_m = 400 where id = 1;
  r := hub_private.ontime_check_in_at(t2, '2027-04-15 07:50', jlat + 300 / 111320.0, jlng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' and n = 1
    then 'PASS job radius 400: 300 m is On Time (and the same address, typed differently, used the one cached geocode)' else 'FAIL radius 400: ' || r::text || ' rows ' || n end;
  r := hub_private.ontime_check_in_at(a, '2027-04-15 07:50', 35.932084, -78.817660, 12, false);
  res := res || case when r ->> 'reason' = 'not_field' then 'PASS an admin outside Test Mode is not expected' else 'FAIL admin real: ' || r::text end;
  update public.hub_ontime_settings set job_radius_m = 200 where id = 1;

  -- ===== source priority (Tue d3) and the CSV import =====
  insert into public.hub_sm_jobs (id, status, start_at, agent_ids, cust_street, cust_city, cust_zip) values
    (990000301, 1, '2027-04-20 08:00'::timestamp at time zone 'America/New_York', '{990000001}', '100 Example Test Rd', 'Testville', '27999');
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_first_jobs_import(jsonb_build_array(
    jsonb_build_object('line', 2, 'who', 'ZZ-OT2-TECH@hero-hub.test', 'day', d3, 'start', '09:00', 'address', addr_c),
    jsonb_build_object('line', 3, 'who', 'zzalpha testperson', 'day', d3, 'start', '07:30', 'address', addr_b),
    jsonb_build_object('line', 4, 'who', 'Zzbravo', 'day', d3, 'start', '08:00', 'address', addr_b),
    jsonb_build_object('line', 5, 'who', 'Nobody Zz Here', 'day', d3, 'start', '08:00', 'address', addr_b),
    jsonb_build_object('line', 6, 'who', 'Zzmgr Testperson', 'day', d3, 'start', '08:00', 'address', addr_b),
    jsonb_build_object('line', 7, 'who', 'Zzalpha', 'day', 'not a date', 'start', '08:00', 'address', addr_b),
    jsonb_build_object('line', 8, 'who', 'Zzalpha', 'day', d3, 'start', '25:99', 'address', addr_b),
    jsonb_build_object('line', 9, 'who', 'Zzalpha', 'day', d3, 'start', '08:00', 'address', '')), false);
  ok := (r ->> 'errors')::int = 6 and (r ->> 'saved')::int = 0
    and (select x ->> 'error' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 4) like 'More than one person%'
    and (select x ->> 'error' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 5) like 'No tech matches%'
    and (select x ->> 'error' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 6) like '%isn''t a field tech'
    and (select x ->> 'error' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 7) = 'Date not understood'
    and (select x ->> 'error' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 8) = 'Start time not understood'
    and (select x ->> 'error' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 9) = 'Address missing'
    and (select (x ->> 'first')::boolean from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 3)
    and not (select (x ->> 'first')::boolean from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 2)
    and (select x ->> 'staff_id' from jsonb_array_elements(r -> 'rows') x where (x ->> 'line')::int = 2) = t::text;
  res := res || case when ok then 'PASS CSV preview: email and full-name match, 7:30 row picked over 9:00, 6 row errors (ambiguous first name, no match, not a field tech, bad date, bad time, no address), nothing saved'
    else 'FAIL import preview: ' || r::text end;
  r := public.hub_ontime_first_jobs_import(jsonb_build_array(
    jsonb_build_object('line', 2, 'who', 'zz-ot2-tech@hero-hub.test', 'day', d3, 'start', '09:00', 'address', addr_c),
    jsonb_build_object('line', 3, 'who', 'Zzalpha Testperson', 'day', d3, 'start', '07:30', 'address', addr_b),
    jsonb_build_object('line', 4, 'who', 'Nobody Zz Here', 'day', d3, 'start', '08:00', 'address', addr_b)), true);
  execute 'reset role';
  r := hub_private.ontime_first_job(t, d3);
  res := res || case when r ->> 'source' = 'csv' and r ->> 'address' = addr_b and r ->> 'start' = '07:30'
    and (select count(*) from public.hub_ontime_first_jobs where day = d3) = 1
    then 'PASS CSV beats ServiceMinder (saved only the first good row)' else 'FAIL csv: ' || coalesce(r::text, 'null') end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_first_job_set(t, d3, addr_c, '07:15');
  res := res || case when r ->> 'source' = 'manual' and r ->> 'address' = addr_c then 'PASS a manual override beats the CSV' else 'FAIL manual: ' || coalesce(r::text, 'null') end;
  r := public.hub_ontime_first_job_set(t, d3, '', null);
  res := res || case when r ->> 'source' = 'csv' then 'PASS clearing the override falls back to the CSV' else 'FAIL clear: ' || coalesce(r::text, 'null') end;
  r := public.hub_ontime_first_jobs_import(jsonb_build_array(
    jsonb_build_object('line', 2, 'who', 'zzbravo testperson', 'day', d3, 'start', '08:00', 'address', addr_a)), true);
  r := public.hub_ontime_first_jobs(d3);
  ok := (select x #>> '{job,source}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text) = 'serviceminder'
    and (select x #>> '{job,source}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t2::text) = 'csv'
    and (select x #>> '{job,geo_status}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t2::text) = 'ok'
    and (select x ->> 'reason' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t3::text) = 'no_first_job'
    and r ->> 'report_to' = 'first_job';
  res := res || case when ok then 'PASS a new upload replaces that day''s CSV: t back on ServiceMinder, t2 on the CSV (cached geocode OK), t3 no first job'
    else 'FAIL first jobs list: ' || r::text end;
  begin
    perform public.hub_ontime_first_job_set(m, d3, addr_a, null);
    res := res || 'FAIL override for a manager'::text;
  exception when others then res := res || 'PASS an override needs a field tech'::text; end;
  -- Fix the not-found address by hand.
  r := public.hub_ontime_geocode_set('1 Nowhere Test Way, Nowhereville, 00000', 35.91, -78.91);
  execute 'reset role';
  r := hub_private.ontime_target(t2, d1, false);
  res := res || case when r ->> 'reason' is null and r #>> '{target,geo_status}' = 'manual' and (r #>> '{target,lat}')::float8 = 35.91
    then 'PASS a manager types the lat/lng for a flagged address: target known' else 'FAIL manual geo: ' || r::text end;
  n := public.hub_ontime_geo_srv_save(jsonb_build_array(jsonb_build_object('norm', hub_private.ontime_norm('1 Nowhere Test Way, Nowhereville, 00000'), 'status', 'not_found')));
  res := res || case when n = 0 and (hub_private.ontime_geo('1 Nowhere Test Way, Nowhereville, 00000') ->> 'status') = 'manual'
    then 'PASS the geocoder never overwrites a manual location' else 'FAIL manual overwritten' end;

  -- ===== the 7:00 snapshot (Thu d4) =====
  insert into public.hub_sm_jobs (id, status, start_at, agent_ids, cust_street, cust_city, cust_zip) values
    (990000401, 1, '2027-04-22 08:30'::timestamp at time zone 'America/New_York', '{990000001}', '100 Example Test Rd', 'Testville', '27999'),
    (990000411, 1, '2027-04-22 08:30'::timestamp at time zone 'America/New_York', '{990000003}', '100 Example Test Rd', 'Testville', '27999');
  r := hub_private.ontime_target(t, d4, false);
  insert into public.hub_sm_jobs (id, status, start_at, agent_ids, cust_street, cust_city, cust_zip) values
    (990000402, 1, '2027-04-22 07:30'::timestamp at time zone 'America/New_York', '{990000001}', '200 Sample Test Ave', 'Testville', '27999');
  res := res || case when hub_private.ontime_first_job(t, d4) ->> 'job_ref' = '990000402' and r #>> '{target,address}' = addr_a
    then 'PASS before 7:00 the answer is live (a job added at 6:30 becomes first)' else 'FAIL live before 7' end;
  perform hub_private.ontime_tick('2027-04-22 10:01+00');   -- 6:01 AM EDT
  res := res || case when not exists (select 1 from public.hub_ontime_snapshots where day = d4) then 'PASS the 6:01 AM tick takes no snapshot' else 'FAIL 6 AM snapshot' end;
  perform hub_private.ontime_tick('2027-04-22 11:01+00');   -- 7:01 AM EDT
  select count(*) into n from public.hub_ontime_snapshots where day = d4;
  res := res || case when n = (select count(*) from public.hub_staff where active and role = 'field')
    then 'PASS the 7:01 AM tick (EDT, 11:01 UTC) snapshots every active field tech (' || n || ')' else 'FAIL 7 AM snapshot ' || n end;
  update public.hub_sm_jobs set removed = true where id = 990000402;
  insert into public.hub_sm_jobs (id, status, start_at, agent_ids, cust_street, cust_city, cust_zip) values
    (990000403, 1, '2027-04-22 07:15'::timestamp at time zone 'America/New_York', '{990000001}', '300 Made Up Test Ln', 'Testville', '27999');
  r := hub_private.ontime_first_job(t, d4);
  res := res || case when r ->> 'job_ref' = '990000402' and r ->> 'frozen_at' is not null
    and hub_private.ontime_first_job(t, d4, true) ->> 'job_ref' = '990000403'
    then 'PASS after 7:00 the frozen 7:00 job stays the target though ServiceMinder changed (live now says 7:15 job)' else 'FAIL frozen: ' || coalesce(r::text, 'null') end;
  r := hub_private.ontime_check_in_at(t, '2027-04-22 07:40', 35.9, -78.9, 12, false);
  res := res || case when r #>> '{counted,target_address}' = addr_b then 'PASS a 7:40 check-in uses the snapshot''s address' else 'FAIL snapshot check-in: ' || r::text end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_first_job_set(t2, d4, addr_c, null);
  res := res || case when r ->> 'source' = 'manual' and r ->> 'address' = addr_c then 'PASS a manual override made after 7:00 replaces the snapshot' else 'FAIL post-7 manual' end;
  r := public.hub_ontime_first_job_set(t2, d4, '', null);
  res := res || case when r ->> 'job_ref' = '990000411' and r ->> 'frozen_at' is not null then 'PASS clearing it goes back to the frozen 7:00 job' else 'FAIL post-7 clear: ' || coalesce(r::text, 'null') end;
  execute 'reset role';
  -- EST: 11:01 UTC is 6:01 AM (no snapshot), 12:01 UTC is 7:01 AM (snapshot). 2027-01-12 is a Tuesday.
  perform hub_private.ontime_tick('2027-01-12 11:01+00');
  n := (select count(*) from public.hub_ontime_snapshots where day = '2027-01-12');
  perform hub_private.ontime_tick('2027-01-12 12:01+00');
  n2 := (select count(*) from public.hub_ontime_snapshots where day = '2027-01-12');
  res := res || case when n = 0 and n2 > 0 then 'PASS in EST the 11:01 UTC tick skips and the 12:01 UTC tick (7:01 AM) snapshots' else 'FAIL EST ticks ' || n || '/' || n2 end;
  r := to_jsonb(hub_private.ontime_tick('2027-04-21 11:01+00'));   -- Wednesday 7:01: an office day
  res := res || case when not exists (select 1 from public.hub_ontime_snapshots where day = '2027-04-21') and r::text like '%kick%'
    then 'PASS no snapshot on an office day; tick says ' || (r #>> '{}') else 'FAIL wed snapshot' end;

  -- ===== the board =====
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_board(d1, false);
  ok := (select x #>> '{day_row,result}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t2::text) = 'needs_review'
    and (select x #>> '{day_row,target_address}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text) = addr_a
    and (select x ->> 'reason' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t3::text) = 'no_first_job';
  r := public.hub_ontime_board(d3, false);
  ok := ok and (select x #>> '{target,address}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t2::text) = addr_a
    and (select x #>> '{target,source}' from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t2::text) = 'csv';
  res := res || case when ok then 'PASS board: first-job address on cards, Needs Review row, no-first-job tech not expected' else 'FAIL board: ' || r::text end;
  begin
    perform public.hub_ontime_test_job_set(null, 35.9, -78.9);
    res := res || 'FAIL manager set a test job'::text;
  exception when others then res := res || 'PASS a manager can''t use Test Mode jobs'::text; end;
  execute 'reset role';

  -- ===== a tech =====
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_today();
  res := res || case when r ? 'expected' then 'PASS tech today still works' else 'FAIL tech today' end;
  begin perform public.hub_ontime_first_jobs(d1); res := res || 'FAIL tech listed first jobs'::text;
  exception when others then res := res || 'PASS tech can''t list first jobs'::text; end;
  begin perform public.hub_ontime_first_job_set(t, d1, addr_a, null); res := res || 'FAIL tech set an override'::text;
  exception when others then res := res || 'PASS tech can''t set an override'::text; end;
  begin perform public.hub_ontime_first_jobs_import('[]'::jsonb, false); res := res || 'FAIL tech imported'::text;
  exception when others then res := res || 'PASS tech can''t import'::text; end;
  begin perform public.hub_ontime_geocode_set(addr_a, 1, 1); res := res || 'FAIL tech set a location'::text;
  exception when others then res := res || 'PASS tech can''t set a location'::text; end;
  begin perform public.hub_ontime_geo_srv_save('[]'::jsonb); res := res || 'FAIL tech ran the geocode save'::text;
  exception when others then res := res || 'PASS tech can''t call the geocoder''s functions'::text; end;
  begin perform 1 from public.hub_ontime_geocodes; res := res || 'FAIL tech read geocodes'::text;
  exception when others then res := res || 'PASS tech can''t read the geocode, first-job or snapshot tables'::text; end;
  begin perform 1 from public.hub_sm_jobs; res := res || 'FAIL tech read hub_sm_jobs'::text;
  exception when others then res := res || 'PASS ServiceMinder tables stay closed to a tech'::text; end;
  res := res || case when public.hub_sm_jobs(d1, d1, null) = '[]'::jsonb and not public.hub_sm_can()
    then 'PASS the Jobs pilot gate is intact (a tech not on the list gets no jobs)' else 'FAIL pilot gate' end;
  execute 'reset role';
  r := hub_private.ontime_target(t, d3, false);
  res := res || case when not (r::text ~* 'cust|ZZ Cust|job_ref|phone') and r #>> '{target,address}' = addr_a
    then 'PASS what a tech is told: their own first job''s street address only (no customer name, phone or job id)' else 'FAIL tech target: ' || r::text end;

  -- ===== admin Test Mode =====
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_today(true, '2027-04-13 07:50');
  res := res || case when r ->> 'reason' = 'no_test_job' and not (r ->> 'expected')::boolean then 'PASS Test Mode on a first-job day without a test job: says so' else 'FAIL no test job: ' || r::text end;
  r := public.hub_ontime_test_job_set('ZZ test spot', 35.97, -78.87);
  r := public.hub_ontime_check_in(35.97 + 30 / 111320.0, -78.87, 10, true, '2027-04-13 07:52');
  res := res || case when r #>> '{counted,result}' = 'on_time' and (r #>> '{counted,is_test}')::boolean and r #>> '{counted,target_label}' = 'First Job'
    then 'PASS Test Mode at the test first job: On Time, stored as a test' else 'FAIL test at job: ' || r::text end;
  r := public.hub_ontime_check_in(35.97 + 500 / 111320.0, -78.87, 10, true, '2027-04-15 07:52');
  res := res || case when r #>> '{counted,result}' = 'wrong_location' then 'PASS Test Mode 500 m from the test job: Wrong Location' else 'FAIL test away: ' || r::text end;
  r := public.hub_ontime_test_job_set(addr_a, null, null);
  res := res || case when r ->> 'geo_status' = 'ok' then 'PASS a test job by address uses the geocode cache' else 'FAIL test job addr: ' || coalesce(r::text, 'null') end;
  r := public.hub_ontime_test_job_set('', null, null);
  res := res || case when r is null and public.hub_ontime_test_job() is null then 'PASS clearing the test job' else 'FAIL clear test job' end;
  execute 'reset role';
  res := res || case when not exists (select 1 from public.hub_ontime_snapshots where staff_id = a)
    then 'PASS Test Mode never takes a snapshot' else 'FAIL test snapshot' end;

  raise exception E'ROLLBACK (expected). Results:\n%', array_to_string(res, E'\n');
end $test$;
