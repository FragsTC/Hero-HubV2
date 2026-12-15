-- On-Time module, step 4 (docs/superpowers/specs/2026-12-14-ontime-design.md): automatic NO CHECK-IN and the bonus flag.
--
-- Auto No Check-In. hub_private.ontime_auto_mark(p_now) looks at every active field tech for today and the 7 days
-- before (never before the go-live date, setting 'ontime_auto_from', which this migration sets once to its own Eastern
-- date, so history is never back-filled). A tech who is expected that day (hub_private.ontime_target expected = true;
-- target_unknown counts) and has no row for it by start time + 60 minutes (Eastern; or start + grace when the grace is
-- longer than an hour) gets a row: result 'no_checkin', source 'auto', with the target, start time, grace and the
-- current shadow setting filled in like the manual path. Insert only, on conflict do nothing, so it is idempotent and
-- never touches a row that exists (a tap, a manual excuse, an earlier auto row). Never a test row.
-- If time off or a company holiday is approved afterwards for a day inside the window, the auto row (no tap, not
-- excused) is deleted again: approved time off and holidays are never a No Check-In.
-- The hourly tick (hub_private.ontime_tick, cron 'hub-ontime-tick' at minute 1, replaced here with every step 2 part
-- unchanged) runs it, so the mark lands at the first tick at or after start + 60 (9:01 for an 8:00 start, 10:01 for
-- 9:00), and a missed tick is caught up by the next one.
--
-- Late tap after the auto mark. hub_private.ontime_check_in_at (replaced; everything else unchanged) lets a tap take
-- over an auto No Check-In row with no tap, exactly like step 3's manual takeover: the tap's time, place and result
-- (normally Late or Wrong Location) go on the row, source becomes 'tap', and an excuse already on it stays. A tap that
-- loses an insert race to the tick takes the new auto row over too. A weak-GPS first try on such a day gets the usual
-- Try Again (the row stays until a real result).
--
-- Bonus flag (hub_ontime_scorecard, replaced, every old key kept). Per tech per month:
--   counted_late_starts = late starts (Late + Wrong Location + No Check-In, not excused, real rows) recorded with
--                         shadow = false. Days recorded while shadow mode was on never count toward the bonus, even
--                         after shadow mode is turned off.
--   bonus_flag          = shadow mode is off now AND counted_late_starts >= late_limit. While shadow mode is on it is
--                         always false (the screen keeps the "Shadow, Not Counting" label).
-- New top-level key bonus_on (= not shadow_mode).
--
-- Test Mode. public.hub_ontime_test_autocheck(p_fake_at) (admins): runs the same check for the admin themself only, on
-- the fake Eastern date and time, against test rows only (is_test = true). It never reads or writes a real row.
--
-- Additive: one setting, one new private function, one new app function; replaced functions keep their signatures.

insert into hub_private.settings (key, value)
values ('ontime_auto_from', ((now() at time zone 'America/New_York')::date + 1)::text)   -- from the next day: it goes live with the app, after today's start
on conflict do nothing;

-- ---------- the marker ----------
-- When a day's No Check-In is due (Eastern wall clock): start + greatest(60, grace) minutes.
create or replace function hub_private.ontime_auto_due(p_day date, p_start text, p_grace int)
returns timestamp language sql immutable set search_path = '' as $$
  select p_day + p_start::time + make_interval(mins => greatest(60, coalesce(p_grace, 0)));
$$;

-- One person, one day: insert the auto No Check-In when due. Returns the row's id, or null (not due, not expected,
-- a row exists). p_test: an admin's own Test Mode day (only hub_ontime_test_autocheck passes true).
create or replace function hub_private.ontime_auto_one(p_uid uuid, p_day date, p_at timestamp, p_test boolean)
returns bigint language plpgsql security definer set search_path = '' as $$
declare t jsonb; v_id bigint;
begin
  if exists (select 1 from public.hub_ontime_days d where d.staff_id = p_uid and d.day = p_day and d.is_test = p_test) then
    return null;
  end if;
  t := hub_private.ontime_target(p_uid, p_day, p_test);
  if not (t ->> 'expected')::boolean then return null; end if;
  if p_at < hub_private.ontime_auto_due(p_day, t ->> 'start_time', (t ->> 'grace_min')::int) then return null; end if;
  insert into public.hub_ontime_days (staff_id, day, is_test, result, source, target_type, target_label, target_address,
    target_source, target_lat, target_lng, radius_m, start_time, grace_min, shadow)
  values (p_uid, p_day, p_test, 'no_checkin', 'auto', t #>> '{target,type}', t #>> '{target,label}',
    t #>> '{target,address}', t #>> '{target,source}', (t #>> '{target,lat}')::float8, (t #>> '{target,lng}')::float8,
    (t #>> '{target,radius_m}')::int, t ->> 'start_time', (t ->> 'grace_min')::int, (t ->> 'shadow')::boolean)
  on conflict (staff_id, day, is_test) do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Everyone, today and the 7 days before (not before ontime_auto_from). Real rows only. Returns how many were marked.
create or replace function hub_private.ontime_auto_mark(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = '' as $$
declare
  lt timestamp := p_now at time zone 'America/New_York';
  v_from date; dd date; n int := 0; x bigint; who record;
begin
  v_from := nullif(hub_private.setting('ontime_auto_from'), '')::date;
  if v_from is null then return 0; end if;                     -- not live: never mark
  v_from := greatest(v_from, lt::date - 7);
  dd := v_from;
  while dd <= lt::date loop
    -- Time off or a holiday approved after the mark: the untouched auto row goes away again.
    delete from public.hub_ontime_days d
     where d.day = dd and not d.is_test and d.source = 'auto' and d.tap_id is null and d.excuse_reason is null
       and hub_private.ontime_target(d.staff_id, dd, false) ->> 'reason' in ('time_off', 'holiday');
    for who in
      select st.user_id from public.hub_staff st
       where st.active and st.role = 'field'
         and not exists (select 1 from public.hub_ontime_days d where d.staff_id = st.user_id and d.day = dd and not d.is_test)
    loop
      x := hub_private.ontime_auto_one(who.user_id, dd, lt, false);
      if x is not null then n := n + 1; end if;
    end loop;
    dd := dd + 1;
  end loop;
  return n;
end $$;

-- ---------- the tick (replaces step 2's; adds the auto mark, everything else unchanged) ----------
create or replace function hub_private.ontime_tick(p_now timestamptz default now())
returns text language plpgsql security definer set search_path = '' as $$
declare lt timestamp := p_now at time zone 'America/New_York'; s public.hub_ontime_settings; dd date; q int := 0; snap int := 0; kick boolean; marked int := 0;
begin
  select * into s from public.hub_ontime_settings where id = 1;
  foreach dd in array array[lt::date, lt::date + 1] loop
    if s.report_to[extract(dow from dd)::int + 1] = 'first_job' then
      select count(hub_private.ontime_geo_request(hub_private.ontime_first_job(st.user_id, dd) ->> 'address')) into q
        from public.hub_staff st where st.active and st.role = 'field';
    end if;
  end loop;
  if extract(hour from lt) between 7 and 11 then snap := hub_private.ontime_snapshot(lt::date); end if;
  -- Step 4: the snapshot first (a first-job day's target is the 7:00 job), then the auto No Check-In.
  begin
    marked := hub_private.ontime_auto_mark(p_now);
  exception when others then
    raise warning 'ontime_auto_mark failed: %', sqlerrm;   -- never stops the geocode kick
  end;
  kick := hub_private.ontime_geo_kick();
  return 'snapshot ' || snap || ', no check-in ' || marked || ', kick ' || kick;
end $$;

-- ---------- the tap (replaces step 3's) ----------
-- Changes: the row a tap may take over is a manual OR auto No Check-In with no tap (the excuse stays), also when the
-- tick's auto row wins an insert race against this tap; and a weak-GPS first try on such a day asks again (step 3
-- answered 'already' there, which left an excused-ahead tech no way to check in with weak GPS). Everything else is
-- step 3's code.
create or replace function hub_private.ontime_check_in_at(p_uid uuid, p_at timestamp, p_lat double precision,
  p_lng double precision, p_accuracy double precision, p_test boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date := p_at::date;
  t jsonb; tg jsonb; prior public.hub_ontime_days; v_row public.hub_ontime_days;
  dist int; late int; res text; tries int; tap bigint; start_at timestamp; min_acc int; unknown boolean; pass int;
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

  for pass in 1 .. 2 loop
    -- Steps 3 and 4: a manual or auto No Check-In row with no tap yet is taken over by this tap (the excuse stays).
    if prior.id is not null and prior.source in ('manual', 'auto') and prior.tap_id is null and prior.result = 'no_checkin' and res <> 'retry' then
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

    -- A weak-GPS first try on a day with only a manual or auto No Check-In asks again (the row waits for a real result).
    if res = 'retry' and (prior.id is null
        or (prior.source in ('manual', 'auto') and prior.tap_id is null and prior.result = 'no_checkin')) then
      return jsonb_build_object('state', 'try_again', 'day', v_day, 'is_test', p_test, 'tries', tries + 1,
        'accuracy_m', round(p_accuracy::numeric), 'min_accuracy_m', min_acc);
    end if;
    if prior.id is not null then
      return jsonb_build_object('state', 'already', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(prior));
    end if;

    insert into public.hub_ontime_days (staff_id, day, is_test, result, source, tap_id, checkin_at, at_local, lat, lng,
      accuracy_m, target_type, target_label, target_address, target_source, target_lat, target_lng, radius_m, distance_m,
      minutes_late, start_time, grace_min, shadow)
    values (p_uid, v_day, p_test, res, 'tap', tap, now(), p_at, p_lat, p_lng, p_accuracy, tg ->> 'type', tg ->> 'label',
      tg ->> 'address', tg ->> 'source', (tg ->> 'lat')::float8, (tg ->> 'lng')::float8, (tg ->> 'radius_m')::int, dist,
      late, t ->> 'start_time', (t ->> 'grace_min')::int, (t ->> 'shadow')::boolean)
    on conflict (staff_id, day, is_test) do nothing
    returning * into v_row;
    if v_row.id is not null then
      update public.hub_ontime_taps set counted = true where id = tap;
      return jsonb_build_object('state', 'saved', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(v_row));
    end if;
    -- Lost a race (another tap, or the tick's auto row): look again once.
    select * into prior from public.hub_ontime_days d where d.staff_id = p_uid and d.day = v_day and d.is_test = p_test;
  end loop;
  return jsonb_build_object('state', 'already', 'day', v_day, 'is_test', p_test, 'counted', hub_private.ontime_day_json(prior));
end $$;

revoke execute on function hub_private.ontime_auto_due(date, text, int) from public, anon, authenticated;
revoke execute on function hub_private.ontime_auto_one(uuid, date, timestamp, boolean) from public, anon, authenticated;
revoke execute on function hub_private.ontime_auto_mark(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function hub_private.ontime_tick(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function hub_private.ontime_check_in_at(uuid, timestamp, double precision, double precision, double precision, boolean) from public, anon, authenticated;

-- ---------- the app's functions ----------
-- The scorecard (replaces step 3's; every old key kept). Adds counted_late_starts and bonus_flag per person and
-- bonus_on at the top.
create or replace function public.hub_ontime_scorecard(p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from date; v_to date; s public.hub_ontime_settings; people jsonb;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can see the scorecard'; end if;
  v_from := date_trunc('month', coalesce(p_month, (now() at time zone 'America/New_York')::date))::date;
  v_to := (v_from + interval '1 month')::date - 1;
  select * into s from public.hub_ontime_settings where id = 1;
  with rows as (
    select d.staff_id, hub_private.ontime_final(d) f, d.shadow from public.hub_ontime_days d
    where d.day between v_from and v_to and not d.is_test
  ), who as (
    select st.user_id from public.hub_staff st where st.active and st.role = 'field'
    union select distinct staff_id from rows
  ), c as (
    select w.user_id,
      count(*) filter (where r.f = 'on_time') on_time, count(*) filter (where r.f = 'late') late,
      count(*) filter (where r.f = 'wrong_location') wrong_location, count(*) filter (where r.f = 'no_checkin') no_checkin,
      count(*) filter (where r.f = 'review') review, count(*) filter (where r.f = 'excused') excused,
      count(*) filter (where r.f in ('late', 'wrong_location', 'no_checkin') and not r.shadow) counted_late,
      count(r.f) days
    from who w left join rows r on r.staff_id = w.user_id group by w.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', c.user_id, 'name', coalesce(st.display_name, 'Someone'),
      'active', coalesce(st.active and st.role = 'field', false),
      'on_time', c.on_time, 'late', c.late, 'wrong_location', c.wrong_location, 'no_checkin', c.no_checkin,
      'review', c.review, 'excused', c.excused, 'days', c.days,
      'late_starts', c.late + c.wrong_location + c.no_checkin,
      'counted_late_starts', c.counted_late,
      'bonus_flag', not s.shadow_mode and c.counted_late >= s.late_limit)
    order by coalesce(st.display_name, 'Someone')), '[]'::jsonb) into people
  from c left join public.hub_staff st on st.user_id = c.user_id;
  return jsonb_build_object('month', v_from, 'from', v_from, 'to', v_to,
    'today', (now() at time zone 'America/New_York')::date, 'shadow', s.shadow_mode, 'late_limit', s.late_limit,
    'bonus_on', not s.shadow_mode, 'people', people);
end $$;

-- Test Mode: run the No Check-In check for the admin themself, on a fake Eastern date and time, test rows only.
-- Returns { state: marked | not_yet | already | not_expected, day, due_at, reason, counted }.
create or replace function public.hub_ontime_test_autocheck(p_fake_at timestamp)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_at timestamp; v_day date; t jsonb; d public.hub_ontime_days; due timestamp; x bigint;
begin
  if p_fake_at is null then raise exception 'Pick a fake date and time.'; end if;
  v_at := hub_private.ontime_clock(true, p_fake_at);   -- admins only
  v_day := v_at::date;
  select * into d from public.hub_ontime_days y where y.staff_id = auth.uid() and y.day = v_day and y.is_test;
  if d.id is not null then
    return jsonb_build_object('state', 'already', 'day', v_day, 'counted', hub_private.ontime_day_json(d));
  end if;
  t := hub_private.ontime_target(auth.uid(), v_day, true);
  if not (t ->> 'expected')::boolean then
    return jsonb_build_object('state', 'not_expected', 'day', v_day, 'reason', t ->> 'reason');
  end if;
  due := hub_private.ontime_auto_due(v_day, t ->> 'start_time', (t ->> 'grace_min')::int);
  x := hub_private.ontime_auto_one(auth.uid(), v_day, v_at, true);
  select * into d from public.hub_ontime_days y where y.staff_id = auth.uid() and y.day = v_day and y.is_test;
  return jsonb_build_object('state', case when x is not null then 'marked' when d.id is not null then 'already' else 'not_yet' end,
    'day', v_day, 'due_at', to_char(due, 'YYYY-MM-DD"T"HH24:MI'), 'counted', hub_private.ontime_day_json(d));
end $$;

revoke execute on function public.hub_ontime_scorecard(date) from public, anon;
revoke execute on function public.hub_ontime_test_autocheck(timestamp) from public, anon;
grant execute on function public.hub_ontime_scorecard(date) to authenticated;
grant execute on function public.hub_ontime_test_autocheck(timestamp) to authenticated;
