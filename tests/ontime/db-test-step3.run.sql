-- On-Time step 3 rules (docs/migrations/20261216120000_ontime_step3.sql): excuse (reason and note required, who and
-- when), un-excuse, excusing a day with no row (and a tap taking it over), the review result for Needs Review / Low
-- GPS days, the scorecard's counting rule (excused and test rows never count), one tech's month, and who can call what.
-- Build: node tests/ontime/db-test-build.js step3  ->  tests/ontime/db-test-step3.run.sql (step 3's statements inside
-- the DO block; steps 1 and 2 are live). Run that file as one statement (Supabase MCP execute_sql). It always ends by
-- raising, so everything rolls back. Made-up @hero-hub.test users only. Days are in November 2026 (in the past, so the
-- 31-days-ahead rule doesn't get in the way) plus a few days after the real today.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000f3001';  -- fake admin
  m  uuid := '00000000-0000-4000-8000-0000000f3002';  -- fake manager
  t  uuid := '00000000-0000-4000-8000-0000000f3003';  -- fake tech
  t2 uuid := '00000000-0000-4000-8000-0000000f3004';  -- fake tech with nothing that month
  olat float8; olng float8;
  mon date := '2026-11-02'; wed date := '2026-11-04'; fri date := '2026-11-06'; mon2 date := '2026-11-09';
  wed2 date := '2026-11-11'; fri2 date := '2026-11-13'; sun date := '2026-11-01'; mon3 date := '2026-11-16';
  today date := (now() at time zone 'America/New_York')::date; ahead date;
  res text[] := '{}'; r jsonb; p jsonb; n int; ok boolean;
begin
  -- the migration, applied inside this block (rolled back with it)
  execute $mig$alter table public.hub_ontime_days add column if not exists review_result text$mig$;
  execute $mig$alter table public.hub_ontime_days drop constraint if exists hub_ontime_days_review_result_check$mig$;
  execute $mig$alter table public.hub_ontime_days add constraint hub_ontime_days_review_result_check
  check (review_result is null or review_result in ('on_time', 'late'))$mig$;
  execute $mig$alter table public.hub_ontime_days add column if not exists review_note text$mig$;
  execute $mig$alter table public.hub_ontime_days add column if not exists reviewed_by uuid$mig$;
  execute $mig$alter table public.hub_ontime_days add column if not exists reviewed_at timestamptz$mig$;
  execute $mig$create table if not exists public.hub_ontime_day_log (
  id bigserial primary key,
  staff_id uuid not null,
  day date not null,
  is_test boolean not null default false,
  action text not null check (action in ('excuse', 'unexcuse', 'review', 'clear_review')),
  reason text,
  note text,
  result text,
  by_user uuid,
  at timestamptz not null default now()
)$mig$;
  execute $mig$create index if not exists hub_ontime_day_log_staff_day_idx on public.hub_ontime_day_log (staff_id, day)$mig$;
  execute $mig$alter table public.hub_ontime_day_log enable row level security$mig$;
  execute $mig$revoke all on public.hub_ontime_day_log from anon, authenticated$mig$;
  execute $mig$grant select on public.hub_ontime_day_log to authenticated$mig$;
  execute $mig$revoke all on sequence public.hub_ontime_day_log_id_seq from anon, authenticated$mig$;
  execute $mig$drop policy if exists "ontime day log read" on public.hub_ontime_day_log$mig$;
  execute $mig$create policy "ontime day log read" on public.hub_ontime_day_log for select to authenticated using (public.hub_is_manager())$mig$;
  execute $mig$create or replace function hub_private.ontime_final(d public.hub_ontime_days)
returns text language sql immutable set search_path = '' as $$
  select case when d.id is null then null
    when d.excuse_reason is not null then 'excused'
    when coalesce(d.review_result, d.result) in ('needs_review', 'low_accuracy') then 'review'
    else coalesce(d.review_result, d.result) end;
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_day_json(d public.hub_ontime_days)
returns jsonb language sql stable set search_path = '' as $$
  select case when d.id is null then null else jsonb_build_object(
    'result', d.result, 'source', d.source, 'checkin_at', d.checkin_at,
    'at_local', to_char(d.at_local, 'YYYY-MM-DD"T"HH24:MI'), 'time_label', ltrim(to_char(d.at_local, 'HH12:MI AM'), '0'),
    'target_type', d.target_type, 'target_label', d.target_label, 'target_address', d.target_address,
    'target_source', d.target_source, 'distance_m', d.distance_m, 'minutes_late', d.minutes_late,
    'accuracy_m', round(d.accuracy_m::numeric), 'start_time', d.start_time, 'is_test', d.is_test, 'shadow', d.shadow,
    'excuse_reason', d.excuse_reason,
    'day', d.day, 'review_result', d.review_result,
    'final', hub_private.ontime_final(d),
    'late_start', not d.is_test and hub_private.ontime_final(d) in ('late', 'wrong_location', 'no_checkin'))
    || case when public.hub_is_manager() then jsonb_build_object(
      'excuse_note', d.excuse_note, 'excused_at', d.excused_at,
      'excused_by_name', (select s.display_name from public.hub_staff s where s.user_id = d.excused_by),
      'review_note', d.review_note, 'reviewed_at', d.reviewed_at,
      'reviewed_by_name', (select s.display_name from public.hub_staff s where s.user_id = d.reviewed_by))
      else '{}'::jsonb end
  end;
$$$mig$;
  execute $mig$create or replace function hub_private.ontime_may_settle(p_staff uuid, p_day date, p_test boolean)
returns date language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.hub_is_manager() then raise exception 'Only managers can excuse or review a day'; end if;
  if p_staff is null or p_day is null then raise exception 'Pick a tech and a day.'; end if;
  if not coalesce(p_test, false) and p_staff = auth.uid() then raise exception 'Someone else has to excuse or review your own day.'; end if;
  return (now() at time zone 'America/New_York')::date;
end $$$mig$;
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

  -- Step 3: a manual No Check-In row with no tap yet is taken over by this tap (the excuse stays).
  if prior.id is not null and prior.source = 'manual' and prior.tap_id is null and prior.result = 'no_checkin' and res <> 'retry' then
    update public.hub_ontime_days set result = res, source = 'tap', tap_id = tap, checkin_at = now(), at_local = p_at,
      lat = p_lat, lng = p_lng, accuracy_m = p_accuracy, target_type = tg ->> 'type', target_label = tg ->> 'label',
      target_address = tg ->> 'address', target_source = tg ->> 'source', target_lat = (tg ->> 'lat')::float8,
      target_lng = (tg ->> 'lng')::float8, radius_m = (tg ->> 'radius_m')::int, distance_m = dist, minutes_late = late,
      start_time = t ->> 'start_time', grace_min = (t ->> 'grace_min')::int, updated_at = now()
    where id = prior.id and tap_id is null
    returning * into v_row;
    if v_row.id is not null then
      update public.hub_ontime_taps set counted = true where id = tap;
      return jsonb_build_object('state', 'saved', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(v_row));
    end if;
    select * into prior from public.hub_ontime_days d where d.staff_id = p_uid and d.day = v_day and d.is_test = p_test;
  end if;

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
  execute $mig$revoke execute on function hub_private.ontime_final(public.hub_ontime_days) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_day_json(public.hub_ontime_days) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_may_settle(uuid, date, boolean) from public, anon, authenticated$mig$;
  execute $mig$revoke execute on function hub_private.ontime_check_in_at(uuid, timestamp, double precision, double precision, double precision, boolean) from public, anon, authenticated$mig$;
  execute $mig$create or replace function public.hub_ontime_excuse(p_staff uuid, p_day date, p_reason text, p_note text, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date; v_test boolean := coalesce(p_test, false); v_note text := left(btrim(coalesce(p_note, '')), 500);
  d public.hub_ontime_days; t jsonb; s public.hub_ontime_settings;
begin
  v_today := hub_private.ontime_may_settle(p_staff, p_day, v_test);
  if p_reason is null or p_reason not in ('weather', 'job_changed', 'appointment', 'gps_issue', 'other') then
    raise exception 'Pick a reason.';
  end if;
  if v_note = '' then raise exception 'Add a note.'; end if;
  select * into d from public.hub_ontime_days x where x.staff_id = p_staff and x.day = p_day and x.is_test = v_test for update;
  if d.id is null then
    if v_test then raise exception 'There is no test check-in on that day.'; end if;
    if p_day > v_today + 31 then raise exception 'You can excuse a day up to 31 days ahead.'; end if;
    t := hub_private.ontime_target(p_staff, p_day, false);
    if not (t ->> 'expected')::boolean then raise exception 'That tech isn''t expected to check in that day.'; end if;
    select * into s from public.hub_ontime_settings where id = 1;
    insert into public.hub_ontime_days (staff_id, day, is_test, result, source, target_type, target_label, target_address,
      target_source, start_time, grace_min, shadow, excuse_reason, excuse_note, excused_by, excused_at)
    values (p_staff, p_day, false, 'no_checkin', 'manual', t #>> '{target,type}', t #>> '{target,label}',
      t #>> '{target,address}', t #>> '{target,source}', t ->> 'start_time', (t ->> 'grace_min')::int, s.shadow_mode,
      p_reason, v_note, auth.uid(), now())
    on conflict (staff_id, day, is_test) do nothing
    returning * into d;
    if d.id is null then raise exception 'That day just changed. Try again.'; end if;
  else
    update public.hub_ontime_days set excuse_reason = p_reason, excuse_note = v_note, excused_by = auth.uid(),
      excused_at = now(), updated_at = now()
    where id = d.id returning * into d;
  end if;
  insert into public.hub_ontime_day_log (staff_id, day, is_test, action, reason, note, result, by_user)
  values (p_staff, p_day, v_test, 'excuse', p_reason, v_note, d.result, auth.uid());
  return hub_private.ontime_day_json(d);
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_unexcuse(p_staff uuid, p_day date, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_today date; v_test boolean := coalesce(p_test, false); d public.hub_ontime_days; old_reason text;
begin
  v_today := hub_private.ontime_may_settle(p_staff, p_day, v_test);
  select * into d from public.hub_ontime_days x where x.staff_id = p_staff and x.day = p_day and x.is_test = v_test for update;
  if d.id is null or d.excuse_reason is null then raise exception 'That day isn''t excused.'; end if;
  old_reason := d.excuse_reason;
  insert into public.hub_ontime_day_log (staff_id, day, is_test, action, reason, result, by_user)
  values (p_staff, p_day, v_test, 'unexcuse', old_reason, d.result, auth.uid());
  if d.source = 'manual' and d.tap_id is null and p_day >= v_today then
    delete from public.hub_ontime_days where id = d.id;   -- set ahead and nothing happened yet: back to no row
    return null;
  end if;
  update public.hub_ontime_days set excuse_reason = null, excuse_note = null, excused_by = null, excused_at = null,
    updated_at = now()
  where id = d.id returning * into d;
  return hub_private.ontime_day_json(d);
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_review(p_staff uuid, p_day date, p_result text, p_note text default null, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_today date; v_test boolean := coalesce(p_test, false); v_note text := left(btrim(coalesce(p_note, '')), 500); d public.hub_ontime_days;
begin
  v_today := hub_private.ontime_may_settle(p_staff, p_day, v_test);
  select * into d from public.hub_ontime_days x where x.staff_id = p_staff and x.day = p_day and x.is_test = v_test for update;
  if d.id is null then raise exception 'Nothing to review on that day.'; end if;
  if d.result not in ('needs_review', 'low_accuracy') then raise exception 'Only a Needs Review or Low GPS day can be given a result.'; end if;
  if p_result is null then
    update public.hub_ontime_days set review_result = null, review_note = null, reviewed_by = null, reviewed_at = null, updated_at = now()
    where id = d.id returning * into d;
    insert into public.hub_ontime_day_log (staff_id, day, is_test, action, result, by_user)
    values (p_staff, p_day, v_test, 'clear_review', d.result, auth.uid());
    return hub_private.ontime_day_json(d);
  end if;
  if p_result not in ('on_time', 'late') then raise exception 'Pick On Time or Late.'; end if;
  if v_note = '' then raise exception 'Add a note.'; end if;
  update public.hub_ontime_days set review_result = p_result, review_note = v_note, reviewed_by = auth.uid(),
    reviewed_at = now(), updated_at = now()
  where id = d.id returning * into d;
  insert into public.hub_ontime_day_log (staff_id, day, is_test, action, note, result, by_user)
  values (p_staff, p_day, v_test, 'review', v_note, p_result, auth.uid());
  return hub_private.ontime_day_json(d);
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_scorecard(p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from date; v_to date; s public.hub_ontime_settings; people jsonb;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can see the scorecard'; end if;
  v_from := date_trunc('month', coalesce(p_month, (now() at time zone 'America/New_York')::date))::date;
  v_to := (v_from + interval '1 month')::date - 1;
  select * into s from public.hub_ontime_settings where id = 1;
  with rows as (
    select d.staff_id, hub_private.ontime_final(d) f from public.hub_ontime_days d
    where d.day between v_from and v_to and not d.is_test
  ), who as (
    select st.user_id from public.hub_staff st where st.active and st.role = 'field'
    union select distinct staff_id from rows
  ), c as (
    select w.user_id,
      count(*) filter (where r.f = 'on_time') on_time, count(*) filter (where r.f = 'late') late,
      count(*) filter (where r.f = 'wrong_location') wrong_location, count(*) filter (where r.f = 'no_checkin') no_checkin,
      count(*) filter (where r.f = 'review') review, count(*) filter (where r.f = 'excused') excused,
      count(r.f) days
    from who w left join rows r on r.staff_id = w.user_id group by w.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', c.user_id, 'name', coalesce(st.display_name, 'Someone'),
      'active', coalesce(st.active and st.role = 'field', false),
      'on_time', c.on_time, 'late', c.late, 'wrong_location', c.wrong_location, 'no_checkin', c.no_checkin,
      'review', c.review, 'excused', c.excused, 'days', c.days,
      'late_starts', c.late + c.wrong_location + c.no_checkin)
    order by coalesce(st.display_name, 'Someone')), '[]'::jsonb) into people
  from c left join public.hub_staff st on st.user_id = c.user_id;
  return jsonb_build_object('month', v_from, 'from', v_from, 'to', v_to,
    'today', (now() at time zone 'America/New_York')::date, 'shadow', s.shadow_mode, 'late_limit', s.late_limit,
    'people', people);
end $$$mig$;
  execute $mig$create or replace function public.hub_ontime_tech_month(p_staff uuid, p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from date; v_to date; days jsonb; nm text;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can see the scorecard'; end if;
  v_from := date_trunc('month', coalesce(p_month, (now() at time zone 'America/New_York')::date))::date;
  v_to := (v_from + interval '1 month')::date - 1;
  select display_name into nm from public.hub_staff where user_id = p_staff;
  select coalesce(jsonb_agg(hub_private.ontime_day_json(d) order by d.day), '[]'::jsonb) into days
  from public.hub_ontime_days d where d.staff_id = p_staff and d.day between v_from and v_to and not d.is_test;
  return jsonb_build_object('staff_id', p_staff, 'name', coalesce(nm, 'Someone'), 'month', v_from,
    'today', (now() at time zone 'America/New_York')::date, 'days', days);
end $$$mig$;
  execute $mig$revoke execute on function public.hub_ontime_excuse(uuid, date, text, text, boolean) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_unexcuse(uuid, date, boolean) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_review(uuid, date, text, text, boolean) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_scorecard(date) from public, anon$mig$;
  execute $mig$revoke execute on function public.hub_ontime_tech_month(uuid, date) from public, anon$mig$;
  execute $mig$grant execute on function public.hub_ontime_excuse(uuid, date, text, text, boolean) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_unexcuse(uuid, date, boolean) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_review(uuid, date, text, text, boolean) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_scorecard(date) to authenticated$mig$;
  execute $mig$grant execute on function public.hub_ontime_tech_month(uuid, date) to authenticated$mig$;
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-ot3-admin@hero-hub.test', 'authenticated', 'authenticated'),
    (m,  'zz-ot3-mgr@hero-hub.test',   'authenticated', 'authenticated'),
    (t,  'zz-ot3-tech@hero-hub.test',  'authenticated', 'authenticated'),
    (t2, 'zz-ot3-tech2@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-ot3-admin@hero-hub.test', 'Zzadmin Testperson', 'admin',   true),
    (m,  'zz-ot3-mgr@hero-hub.test',   'Zzmgr Testperson',   'manager', true),
    (t,  'zz-ot3-tech@hero-hub.test',  'Zzalpha Testperson', 'field',   true),
    (t2, 'zz-ot3-tech2@hero-hub.test', 'Zzbravo Testperson', 'field',   true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;
  update public.hub_ontime_settings set report_to = array['none','office','first_job','office','first_job','office','none'],
    grace_min = 0, min_accuracy_m = 100, office_radius_m = 150 where id = 1;
  select office_lat, office_lng into olat, olng from public.hub_ontime_settings where id = 1;
  -- The next Monday at least 3 days after today (an office day ahead), for setting an excuse before the day.
  ahead := today + 3; while extract(dow from ahead) <> 1 loop ahead := ahead + 1; end loop;

  -- Taps (as the system, real rows): Mon late, Wed on time, Fri wrong location, Mon2 low GPS (two weak tries), Wed2 late.
  perform hub_private.ontime_check_in_at(t, (mon + time '08:12')::timestamp, olat, olng, 10, false);
  perform hub_private.ontime_check_in_at(t, (wed + time '07:55')::timestamp, olat, olng, 10, false);
  perform hub_private.ontime_check_in_at(t, (fri + time '07:58')::timestamp, olat + 600 / 111320.0, olng, 10, false);
  perform hub_private.ontime_check_in_at(t, (mon2 + time '07:59')::timestamp, olat, olng, 400, false);
  perform hub_private.ontime_check_in_at(t, (mon2 + time '08:00')::timestamp, olat, olng, 400, false);
  perform hub_private.ontime_check_in_at(t, (wed2 + time '08:20')::timestamp, olat, olng, 10, false);
  -- An admin Test Mode check-in in the same month (never counts, never shows on the scorecard).
  perform hub_private.ontime_check_in_at(a, (mon + time '08:30')::timestamp, olat, olng, 10, true);
  res := res || case when (select count(*) from public.hub_ontime_days where staff_id = t) = 5
    and (select result from public.hub_ontime_days where staff_id = t and day = mon2) = 'low_accuracy'
    then 'PASS setup: five real days for the tech (late, on time, wrong location, low GPS, late)' else 'FAIL setup ' end;

  -- ===== excuse as a manager =====
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.hub_ontime_excuse(t, mon, 'weather', '   '); res := res || 'FAIL excused with an empty note'::text;
  exception when others then res := res || case when sqlerrm = 'Add a note.' then 'PASS an empty note is refused ("Add a note.")' else 'FAIL empty note msg: ' || sqlerrm end; end;
  begin perform public.hub_ontime_excuse(t, mon, 'snow', 'note'); res := res || 'FAIL odd reason'::text;
  exception when others then res := res || 'PASS a reason outside the five is refused'::text; end;
  r := public.hub_ontime_excuse(t, mon, 'weather', 'Ice storm, office closed until 10');
  res := res || case when r ->> 'excuse_reason' = 'weather' and r ->> 'final' = 'excused' and r ->> 'result' = 'late'
    and r ->> 'excuse_note' = 'Ice storm, office closed until 10' and r ->> 'excused_by_name' = 'Zzmgr Testperson'
    and r ->> 'excused_at' is not null and not (r ->> 'late_start')::boolean
    then 'PASS excuse: reason, note, who and when recorded; the original result (Late) kept; not a late start' else 'FAIL excuse: ' || r::text end;
  res := res || case when exists (select 1 from public.hub_ontime_days where staff_id = t and day = mon and excused_by = m and excused_at is not null)
    then 'PASS excused_by and excused_at on the row' else 'FAIL excuse columns' end;
  begin perform public.hub_ontime_excuse(m, mon, 'other', 'my own'); res := res || 'FAIL manager excused own day'::text;
  exception when others then res := res || 'PASS a manager can''t excuse their own day'::text; end;
  -- No row: a past expected day with no check-in (Fri2) becomes a manual No Check-In, excused.
  r := public.hub_ontime_excuse(t, fri2, 'appointment', 'Dentist, approved last week');
  res := res || case when r ->> 'result' = 'no_checkin' and r ->> 'source' = 'manual' and r ->> 'final' = 'excused'
    then 'PASS a day with no row: created as a manual No Check-In, excused' else 'FAIL no-row excuse: ' || coalesce(r::text, 'null') end;
  begin perform public.hub_ontime_excuse(t, sun, 'other', 'x'); res := res || 'FAIL excused a day off'::text;
  exception when others then res := res || 'PASS a day the tech isn''t expected (Sunday) can''t be excused'::text; end;
  begin perform public.hub_ontime_excuse(t, today + 40, 'other', 'x'); res := res || 'FAIL 40 days ahead'::text;
  exception when others then res := res || 'PASS more than 31 days ahead is refused'::text; end;
  begin perform public.hub_ontime_excuse(a, mon3, 'other', 'x', true); res := res || 'FAIL manual test row'::text;
  exception when others then res := res || 'PASS no manual test rows (a test day must exist)'::text; end;
  -- Excused ahead of time, then un-excused before the day: the row goes away.
  r := public.hub_ontime_excuse(t, ahead, 'appointment', 'Doctor');
  r := public.hub_ontime_unexcuse(t, ahead);
  res := res || case when r is null and not exists (select 1 from public.hub_ontime_days where staff_id = t and day = ahead)
    then 'PASS un-excusing a day set ahead (nothing happened yet) removes the row' else 'FAIL ahead unexcuse: ' || coalesce(r::text, 'null') end;
  -- Excused ahead, then the tech checks in late that day: the tap takes over the row, the excuse stays.
  r := public.hub_ontime_excuse(t, mon3, 'appointment', 'Approved doctor visit');
  execute 'reset role';
  r := hub_private.ontime_check_in_at(t, (mon3 + time '10:05')::timestamp, olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'late' and r #>> '{counted,source}' = 'tap'
    and r #>> '{counted,excuse_reason}' = 'appointment' and r #>> '{counted,final}' = 'excused'
    and (select tap_id from public.hub_ontime_days where staff_id = t and day = mon3) is not null
    then 'PASS a tap on a day excused ahead takes over the row (Late, 10:05) and the excuse stays' else 'FAIL takeover: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, (mon3 + time '10:30')::timestamp, olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'already' then 'PASS a second tap that day is logged only' else 'FAIL second tap: ' || r::text end;
  -- What a tech sees of their own excused day: the reason, never the note or who.
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  select hub_private.ontime_day_json(d) into r from public.hub_ontime_days d where staff_id = t and day = mon;
  res := res || case when r ->> 'excuse_reason' = 'weather' and not (r ? 'excuse_note') and not (r ? 'excused_by_name')
    then 'PASS a tech sees their excuse reason only (no note, no manager name)' else 'FAIL tech json: ' || r::text end;

  -- ===== review a Low GPS day =====
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.hub_ontime_review(t, mon2, 'on_time', ''); res := res || 'FAIL review without a note'::text;
  exception when others then res := res || 'PASS a review result needs a note'::text; end;
  begin perform public.hub_ontime_review(t, wed2, 'on_time', 'nope'); res := res || 'FAIL reviewed a late day'::text;
  exception when others then res := res || 'PASS only Needs Review or Low GPS days take a result (Late can''t be changed)'::text; end;
  r := public.hub_ontime_review(t, mon2, 'on_time', 'Truck GPS shows the office lot at 7:58');
  res := res || case when r ->> 'result' = 'low_accuracy' and r ->> 'review_result' = 'on_time' and r ->> 'final' = 'on_time'
    and r ->> 'reviewed_by_name' = 'Zzmgr Testperson' and r ->> 'reviewed_at' is not null
    then 'PASS review: counted as On Time, the original Low GPS result kept, who and when recorded' else 'FAIL review: ' || r::text end;
  r := public.hub_ontime_review(t, mon2, null, null);
  res := res || case when r ->> 'final' = 'review' and r ->> 'review_result' is null then 'PASS clearing the review puts it back to Needs Review' else 'FAIL clear review: ' || r::text end;
  r := public.hub_ontime_review(t, mon2, 'late', 'Came in after 8 per the shop camera');

  -- ===== un-excuse =====
  r := public.hub_ontime_unexcuse(t, fri2);
  res := res || case when r ->> 'final' = 'no_checkin' and r ->> 'excuse_reason' is null and (r ->> 'late_start')::boolean
    then 'PASS un-excusing a past manual day keeps it as a No Check-In (a late start)' else 'FAIL unexcuse past: ' || coalesce(r::text, 'null') end;
  begin perform public.hub_ontime_unexcuse(t, wed); res := res || 'FAIL unexcused a day that wasn''t'::text;
  exception when others then res := res || 'PASS un-excusing a day that isn''t excused is refused'::text; end;
  execute 'reset role';
  select count(*) into n from public.hub_ontime_day_log where staff_id = t and by_user = m;
  res := res || case when n = 9 and exists (select 1 from public.hub_ontime_day_log where staff_id = t and day = fri2 and action = 'unexcuse' and by_user = m)
    then 'PASS the log has every excuse, un-excuse and review with who (' || n || ' entries)' else 'FAIL log count ' || n end;

  -- ===== the scorecard (November) =====
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_scorecard('2026-11-20');
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text;
  -- t: mon late (excused), wed on time, fri wrong location, mon2 low GPS reviewed Late, wed2 late, fri2 no check-in, mon3 late (excused)
  res := res || case when r ->> 'month' = '2026-11-01' and (p ->> 'on_time')::int = 1 and (p ->> 'late')::int = 2
    and (p ->> 'wrong_location')::int = 1 and (p ->> 'no_checkin')::int = 1 and (p ->> 'review')::int = 0
    and (p ->> 'excused')::int = 2 and (p ->> 'late_starts')::int = 4 and (p ->> 'days')::int = 7
    then 'PASS scorecard: On Time 1, Late 2, Wrong Location 1, No Check-In 1, Excused 2; late starts 4 (excused days don''t count)'
    else 'FAIL scorecard tech: ' || coalesce(p::text, 'null') end;
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t2::text;
  res := res || case when p is not null and (p ->> 'days')::int = 0 and (p ->> 'late_starts')::int = 0
    then 'PASS an active field tech with no days is listed with zeros' else 'FAIL empty tech: ' || coalesce(p::text, 'null') end;
  res := res || case when not exists (select 1 from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = a::text)
    then 'PASS test check-ins never appear on the scorecard' else 'FAIL test row on scorecard' end;
  res := res || case when r ? 'shadow' and (r ->> 'late_limit')::int >= 1 then 'PASS the scorecard says whether shadow mode is on and the late limit' else 'FAIL shadow key' end;
  r := public.hub_ontime_tech_month(t, '2026-11-01');
  res := res || case when jsonb_array_length(r -> 'days') = 7 and r #>> '{days,0,day}' = mon::text and r #>> '{days,0,excuse_note}' is not null
    and r ->> 'name' = 'Zzalpha Testperson'
    then 'PASS one tech''s month: 7 days in order, with the excuse note' else 'FAIL tech month: ' || r::text end;
  r := public.hub_ontime_tech_month(a, '2026-11-01');
  res := res || case when jsonb_array_length(r -> 'days') = 0 then 'PASS a tech''s month leaves out test rows' else 'FAIL tech month test rows' end;
  execute 'reset role';

  -- ===== Test Mode rows: an admin can excuse their own test day; it still never counts =====
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_excuse(a, mon, 'gps_issue', 'Testing the excuse', true);
  res := res || case when r ->> 'final' = 'excused' and (r ->> 'is_test')::boolean and not (r ->> 'late_start')::boolean
    then 'PASS an admin can excuse their own test check-in' else 'FAIL test excuse: ' || r::text end;
  r := public.hub_ontime_unexcuse(a, mon, true);
  res := res || case when r ->> 'final' = 'late' and not (r ->> 'late_start')::boolean then 'PASS an un-excused test day is still never a late start' else 'FAIL test unexcuse: ' || coalesce(r::text, 'null') end;
  begin perform public.hub_ontime_excuse(a, mon, 'other', 'own real day'); res := res || 'FAIL admin excused own real day'::text;
  exception when others then res := res || 'PASS an admin can''t excuse their own real day'::text; end;
  execute 'reset role';

  -- ===== who can call what =====
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.hub_ontime_excuse(t, wed, 'other', 'me'); res := res || 'FAIL tech excused'::text;
  exception when others then res := res || 'PASS a tech can''t excuse'::text; end;
  begin perform public.hub_ontime_unexcuse(t, mon); res := res || 'FAIL tech unexcused'::text;
  exception when others then res := res || 'PASS a tech can''t un-excuse'::text; end;
  begin perform public.hub_ontime_review(t, mon2, 'on_time', 'x'); res := res || 'FAIL tech reviewed'::text;
  exception when others then res := res || 'PASS a tech can''t set a review result'::text; end;
  begin perform public.hub_ontime_scorecard(null); res := res || 'FAIL tech scorecard'::text;
  exception when others then res := res || 'PASS a tech can''t see the scorecard'::text; end;
  begin perform public.hub_ontime_tech_month(t, null); res := res || 'FAIL tech month'::text;
  exception when others then res := res || 'PASS a tech can''t see a month''s days'::text; end;
  select count(*) into n from public.hub_ontime_day_log;
  res := res || case when n = 0 then 'PASS a tech can''t read the excuse log' else 'FAIL tech read log ' || n end;
  execute 'reset role';
  execute 'set local role anon';
  begin perform public.hub_ontime_scorecard(null); res := res || 'FAIL anon scorecard'::text;
  exception when others then res := res || 'PASS anon can''t call the scorecard'::text; end;
  execute 'reset role';

  -- ===== step 1 and 2 behavior unchanged: a plain tap with no manual row =====
  r := hub_private.ontime_check_in_at(t2, (wed + time '07:50')::timestamp, olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'on_time' and r #>> '{counted,final}' = 'on_time'
    and r #> '{counted,time_label}' is not null then 'PASS an ordinary tap still saves On Time (old keys and the new final)' else 'FAIL plain tap: ' || r::text end;

  raise exception E'ROLLBACK (expected). Results:\n%', array_to_string(res, E'\n');
end $test$;
