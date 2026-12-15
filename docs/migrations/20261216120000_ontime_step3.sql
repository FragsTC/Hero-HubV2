-- On-Time module, step 3 (docs/superpowers/specs/2026-12-14-ontime-design.md): the excuse flow, review results and the
-- monthly scorecard.
--
-- Excuse. A manager excuses one tech's day with a reason (weather, job_changed, appointment, gps_issue, other; shown as
-- Weather Day, First Job Canceled or Moved, Approved Appointment, GPS or App Issue, Other) and a note (required). The
-- existing hub_ontime_days.excuse_* columns (step 1) hold it: excuse_reason, excuse_note, excused_by, excused_at. An
-- excused day never counts. Un-excusing clears those columns. Every excuse, un-excuse and review is also written to
-- hub_ontime_day_log (who, when, what), so the history survives later changes.
-- A day with no row yet (nobody checked in: a missed day, or a known appointment set ahead of time) can be excused
-- too: the excuse creates the row with source 'manual' and result 'no_checkin'. Only for a tech who is expected that
-- day (not on a day off, time off or holiday), up to 31 days ahead. If the tech checks in later that day, the tap takes
-- over that manual row (its location, time and result) and the excuse stays on it (hub_private.ontime_check_in_at is
-- replaced for just that; everything else in it is unchanged). Un-excusing a manual row that never got a tap deletes
-- it when the day is today or later (nothing has happened yet), and keeps it as a No Check-In for a past day.
-- A manager can't excuse or review their own real day. Test rows (is_test, admins' Test Mode) can be excused and
-- reviewed like real ones, but only rows that exist (no manual test rows), and they never count anywhere.
--
-- Review. A Needs Review or Low GPS day (needs_review, low_accuracy) can be settled with a result, On Time or Late,
-- and a note (required): review_result, review_note, reviewed_by, reviewed_at. The original result stays in `result`.
-- Clearing the review puts the day back to Needs Review. The result that counts is coalesce(review_result, result).
--
-- Counting rule (the scorecard): per tech and month, real rows only (never is_test). Excused days count only as
-- Excused. Of the rest, by the counted result: On Time; Late; Wrong Location; No Check-In; Needs Review (needs_review
-- and low_accuracy not yet reviewed, combined). Late starts = Late + Wrong Location + No Check-In (not excused).
-- Needs Review days are not late starts until a manager settles them. The bonus flag (late starts >= late_limit) is
-- step 4; the scorecard returns late_limit and shadow so the screen can label it "Shadow, Not Counting".
--
-- Functions (managers; set search_path = ''; revoked from public and anon, granted to authenticated):
--   hub_ontime_excuse(p_staff, p_day, p_reason, p_note, p_test)          excuse (or change the excuse on) a day
--   hub_ontime_unexcuse(p_staff, p_day, p_test)                          remove the excuse
--   hub_ontime_review(p_staff, p_day, p_result, p_note, p_test)          settle a review day (p_result null clears)
--   hub_ontime_scorecard(p_month)                                        the month's counts per tech
--   hub_ontime_tech_month(p_staff, p_month)                              one tech's days in a month
-- hub_private.ontime_day_json is replaced (same signature, every old key kept) to add the excuse note and who, the
-- review, the counted result and whether it is a late start. The note and names go to managers only; a tech sees
-- their own excuse reason and the counted result.
-- Additive: new columns, a new log table, new functions; two replaced functions keep their signatures.

-- ---------- columns and the log ----------
alter table public.hub_ontime_days add column if not exists review_result text;
alter table public.hub_ontime_days drop constraint if exists hub_ontime_days_review_result_check;
alter table public.hub_ontime_days add constraint hub_ontime_days_review_result_check
  check (review_result is null or review_result in ('on_time', 'late'));
alter table public.hub_ontime_days add column if not exists review_note text;
alter table public.hub_ontime_days add column if not exists reviewed_by uuid;
alter table public.hub_ontime_days add column if not exists reviewed_at timestamptz;

create table if not exists public.hub_ontime_day_log (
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
);
create index if not exists hub_ontime_day_log_staff_day_idx on public.hub_ontime_day_log (staff_id, day);
alter table public.hub_ontime_day_log enable row level security;
revoke all on public.hub_ontime_day_log from anon, authenticated;
grant select on public.hub_ontime_day_log to authenticated;
revoke all on sequence public.hub_ontime_day_log_id_seq from anon, authenticated;
drop policy if exists "ontime day log read" on public.hub_ontime_day_log;
create policy "ontime day log read" on public.hub_ontime_day_log for select to authenticated using (public.hub_is_manager());

-- ---------- helpers ----------
create or replace function hub_private.ontime_final(d public.hub_ontime_days)
returns text language sql immutable set search_path = '' as $$
  select case when d.id is null then null
    when d.excuse_reason is not null then 'excused'
    when coalesce(d.review_result, d.result) in ('needs_review', 'low_accuracy') then 'review'
    else coalesce(d.review_result, d.result) end;
$$;

-- Replaces step 2's: every old key, plus the excuse and review details, the counted result ('final': on_time, late,
-- wrong_location, no_checkin, review or excused) and late_start. Notes and names only for managers.
create or replace function hub_private.ontime_day_json(d public.hub_ontime_days)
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
$$;

-- Who may act on whose day (raises with a plain message). Returns the Eastern today.
create or replace function hub_private.ontime_may_settle(p_staff uuid, p_day date, p_test boolean)
returns date language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.hub_is_manager() then raise exception 'Only managers can excuse or review a day'; end if;
  if p_staff is null or p_day is null then raise exception 'Pick a tech and a day.'; end if;
  if not coalesce(p_test, false) and p_staff = auth.uid() then raise exception 'Someone else has to excuse or review your own day.'; end if;
  return (now() at time zone 'America/New_York')::date;
end $$;

-- The tap (replaces step 2's). One change: a manual No Check-In row (an excuse set before any tap) is taken over by
-- the tap: the tap's time, place and result go on it and the excuse stays. Everything else is step 2's code.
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
end $$;

revoke execute on function hub_private.ontime_final(public.hub_ontime_days) from public, anon, authenticated;
revoke execute on function hub_private.ontime_day_json(public.hub_ontime_days) from public, anon, authenticated;
revoke execute on function hub_private.ontime_may_settle(uuid, date, boolean) from public, anon, authenticated;
revoke execute on function hub_private.ontime_check_in_at(uuid, timestamp, double precision, double precision, double precision, boolean) from public, anon, authenticated;

-- ---------- the app's functions ----------
create or replace function public.hub_ontime_excuse(p_staff uuid, p_day date, p_reason text, p_note text, p_test boolean default false)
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
end $$;

create or replace function public.hub_ontime_unexcuse(p_staff uuid, p_day date, p_test boolean default false)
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
end $$;

create or replace function public.hub_ontime_review(p_staff uuid, p_day date, p_result text, p_note text default null, p_test boolean default false)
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
end $$;

-- The month's counts per tech (real rows only). Everyone active in the field, plus anyone with rows that month.
create or replace function public.hub_ontime_scorecard(p_month date default null)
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
end $$;

-- One tech's days in a month (real rows only), oldest first.
create or replace function public.hub_ontime_tech_month(p_staff uuid, p_month date default null)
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
end $$;

revoke execute on function public.hub_ontime_excuse(uuid, date, text, text, boolean) from public, anon;
revoke execute on function public.hub_ontime_unexcuse(uuid, date, boolean) from public, anon;
revoke execute on function public.hub_ontime_review(uuid, date, text, text, boolean) from public, anon;
revoke execute on function public.hub_ontime_scorecard(date) from public, anon;
revoke execute on function public.hub_ontime_tech_month(uuid, date) from public, anon;
grant execute on function public.hub_ontime_excuse(uuid, date, text, text, boolean) to authenticated;
grant execute on function public.hub_ontime_unexcuse(uuid, date, boolean) to authenticated;
grant execute on function public.hub_ontime_review(uuid, date, text, text, boolean) to authenticated;
grant execute on function public.hub_ontime_scorecard(date) to authenticated;
grant execute on function public.hub_ontime_tech_month(uuid, date) to authenticated;
