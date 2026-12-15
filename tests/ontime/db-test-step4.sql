-- On-Time step 4 rules (docs/migrations/20261217120000_ontime_step4.sql): the automatic No Check-In (due at start + 60,
-- not before; only for expected active field techs; idempotent; never before ontime_auto_from; a late tap takes the
-- auto row over and keeps an excuse; time off approved later removes it), the bonus flag (never while shadow mode is
-- on; days recorded under shadow never count; true at the limit when off; excused auto rows don't count), the Test
-- Mode run (test rows only, admins only), and the hourly tick still doing step 2's work.
-- Build: node tests/ontime/db-test-build.js step4  ->  tests/ontime/db-test-step4.run.sql (step 4's statements inside
-- the DO block; steps 1 to 3 are live). Run that file as one statement (Supabase MCP execute_sql). It always ends by
-- raising, so everything rolls back. Made-up @hero-hub.test users only; assertions look only at their rows.
-- Days are in November 2026 (8:00 start): Mon 2, Tue 3, Wed 4, Thu 5, Fri 6, Sun 8, Mon 9, Tue 10, Wed 11, Thu 12,
-- Fri 13, Mon 16. The go-live date is set to Wed Nov 4 inside the block.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000f4001';  -- fake admin
  m  uuid := '00000000-0000-4000-8000-0000000f4002';  -- fake manager (not field)
  t  uuid := '00000000-0000-4000-8000-0000000f4003';  -- fake tech
  t2 uuid := '00000000-0000-4000-8000-0000000f4004';  -- fake tech: time off Mon 9, a first job on Thu 5 the map can't place
  t3 uuid := '00000000-0000-4000-8000-0000000f4005';  -- fake tech, inactive
  fakes uuid[];
  olat float8; olng float8;
  mon date := '2026-11-02'; tue date := '2026-11-03'; wed date := '2026-11-04'; thu date := '2026-11-05'; fri date := '2026-11-06';
  sun date := '2026-11-08'; mon2 date := '2026-11-09'; tue2 date := '2026-11-10'; wed2 date := '2026-11-11';
  fri2 date := '2026-11-13'; mon3 date := '2026-11-16';
  res text[] := '{}'; r jsonb; p jsonb; n int; n2 int; txt text;
begin
  -- @@MIGRATION@@
  fakes := array[a, m, t, t2, t3];
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-ot4-admin@hero-hub.test', 'authenticated', 'authenticated'),
    (m,  'zz-ot4-mgr@hero-hub.test',   'authenticated', 'authenticated'),
    (t,  'zz-ot4-tech@hero-hub.test',  'authenticated', 'authenticated'),
    (t2, 'zz-ot4-tech2@hero-hub.test', 'authenticated', 'authenticated'),
    (t3, 'zz-ot4-tech3@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-ot4-admin@hero-hub.test', 'Zzadmin Testperson', 'admin',   true),
    (m,  'zz-ot4-mgr@hero-hub.test',   'Zzmgr Testperson',   'manager', true),
    (t,  'zz-ot4-tech@hero-hub.test',  'Zzalpha Testperson', 'field',   true),
    (t2, 'zz-ot4-tech2@hero-hub.test', 'Zzbravo Testperson', 'field',   true),
    (t3, 'zz-ot4-tech3@hero-hub.test', 'Zzcharlie Testperson', 'field', false)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = excluded.active;
  update public.hub_ontime_settings set report_to = array['none','office','first_job','office','first_job','office','none'],
    start_times = array['09:00','09:00','09:00','08:00','08:00','08:00','08:00','08:00','08:00','08:00','08:00','08:00'],
    grace_min = 0, min_accuracy_m = 100, office_radius_m = 150, shadow_mode = true, late_limit = 2 where id = 1;
  select office_lat, office_lng into olat, olng from public.hub_ontime_settings where id = 1;
  res := res || case when hub_private.setting('ontime_auto_from') = ((now() at time zone 'America/New_York')::date)::text
    then 'PASS the migration sets ontime_auto_from to its own Eastern date' else 'FAIL go-live date: ' || coalesce(hub_private.setting('ontime_auto_from'), 'null') end;
  update hub_private.settings set value = wed::text where key = 'ontime_auto_from';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-ot4-off', 'approved', jsonb_build_object('staff_id', t2::text, 'dates', jsonb_build_array(mon2::text), 'date', mon2::text, 'hours', 8));
  insert into public.hub_ontime_first_jobs (staff_id, day, source, address, start_time) values (t2, thu, 'manual', 'ZZ 1 Nowhere Test Rd, Durham, NC', '08:00');

  -- ===== catch-up and the go-live date =====
  n := hub_private.ontime_auto_mark(timestamp '2026-11-09 08:59' at time zone 'America/New_York');
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id = any(fakes) and day < wed)
    then 'PASS nothing before the go-live date (Mon 2, Tue 3) is back-filled' else 'FAIL back-filled before go-live' end;
  res := res || case when (select array_agg(day order by day) from public.hub_ontime_days where staff_id = t) = array[wed, fri]
    and not exists (select 1 from public.hub_ontime_days where staff_id = t and day = mon2)
    then 'PASS catch-up: Wed 4 and Fri 6 marked for the tech; Thu 5 (no first job) and Sun 8 not; Mon 9 not yet at 8:59'
    else 'FAIL catch-up: ' || coalesce((select string_agg(day::text, ',') from public.hub_ontime_days where staff_id = t), 'none') end;
  select to_jsonb(d) into p from public.hub_ontime_days d where staff_id = t and day = wed;
  res := res || case when p ->> 'result' = 'no_checkin' and p ->> 'source' = 'auto' and p ->> 'tap_id' is null and not (p ->> 'is_test')::boolean
    and p ->> 'target_type' = 'office' and p ->> 'start_time' = '08:00' and (p ->> 'grace_min')::int = 0 and (p ->> 'shadow')::boolean
    then 'PASS the auto row: No Check-In, source auto, target, start, grace and shadow filled' else 'FAIL auto row: ' || coalesce(p::text, 'null') end;
  select to_jsonb(d) into p from public.hub_ontime_days d where staff_id = t2 and day = thu;
  res := res || case when p ->> 'source' = 'auto' and p ->> 'target_type' = 'first_job' and p ->> 'target_lat' is null
    then 'PASS a first job the map can''t place (target_unknown) still counts as expected' else 'FAIL target_unknown: ' || coalesce(p::text, 'null') || ' ' || hub_private.ontime_target(t2, thu, false)::text end;
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id in (t3, m, a))
    then 'PASS never for an inactive tech, a manager (not field) or an admin' else 'FAIL marked someone not expected' end;

  -- ===== due at start + 60, not before; through the hourly tick =====
  txt := hub_private.ontime_tick(timestamp '2026-11-09 09:00' at time zone 'America/New_York');
  res := res || case when exists (select 1 from public.hub_ontime_days where staff_id = t and day = mon2 and source = 'auto')
    and txt like 'snapshot %, no check-in %, kick %'
    then 'PASS the tick at 9:00 (start 8:00 + 60) marks Mon 9 (' || txt || ')' else 'FAIL tick at 9:00: ' || coalesce(txt, 'null') end;
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id = t2 and day = mon2)
    then 'PASS not for a tech with approved time off' else 'FAIL time off marked' end;
  select count(*) into n from public.hub_ontime_days where staff_id = any(fakes);
  perform hub_private.ontime_tick(timestamp '2026-11-09 10:01' at time zone 'America/New_York');
  n2 := hub_private.ontime_auto_mark(timestamp '2026-11-09 11:01' at time zone 'America/New_York');
  res := res || case when (select count(*) from public.hub_ontime_days where staff_id = any(fakes)) = n
    then 'PASS idempotent: later ticks add nothing (' || n || ' rows)' else 'FAIL not idempotent' end;
  -- Grace longer than an hour: due at start + grace.
  update public.hub_ontime_settings set grace_min = 90 where id = 1;
  perform hub_private.ontime_auto_mark(timestamp '2026-11-16 09:20' at time zone 'America/New_York');
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id = t and day = mon3)
    then 'PASS with 90 grace minutes nothing is marked at 9:20' else 'FAIL grace' end;
  update public.hub_ontime_settings set grace_min = 0 where id = 1;
  -- A Wednesday holiday: not marked; and a holiday added after the mark removes the untouched auto row.
  insert into public.hub_calendar_events (id, data) values ('zz-ot4-holiday', jsonb_build_object('type', 'holiday', 'title', 'ZZ Holiday', 'date', wed::text));
  perform hub_private.ontime_auto_mark(timestamp '2026-11-11 09:30' at time zone 'America/New_York');
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id = t and day = wed)
    and exists (select 1 from public.hub_ontime_days where staff_id = t and day = wed2 and source = 'auto')
    then 'PASS a holiday approved after the mark removes that auto row; the next day is still marked' else 'FAIL holiday later' end;
  insert into public.hub_calendar_events (id, data) values ('zz-ot4-holiday2', jsonb_build_object('type', 'holiday', 'title', 'ZZ Holiday 2', 'date', wed2::text));
  perform hub_private.ontime_auto_mark(timestamp '2026-11-11 10:30' at time zone 'America/New_York');
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id = t and day in (wed, wed2))
    then 'PASS not for a company holiday (Wed 4, Wed 11)' else 'FAIL holiday marked' end;
  -- Go-live not set: nothing.
  delete from hub_private.settings where key = 'ontime_auto_from';
  delete from public.hub_ontime_days where staff_id = t and day = fri;
  n := hub_private.ontime_auto_mark(timestamp '2026-11-09 12:00' at time zone 'America/New_York');
  res := res || case when n = 0 and not exists (select 1 from public.hub_ontime_days where staff_id = t and day = fri)
    then 'PASS with no ontime_auto_from nothing is ever marked' else 'FAIL no go-live: ' || n end;
  insert into hub_private.settings (key, value) values ('ontime_auto_from', wed::text);
  perform hub_private.ontime_auto_mark(timestamp '2026-11-09 12:00' at time zone 'America/New_York');

  -- ===== a late tap takes over the auto row and keeps an excuse =====
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_excuse(t, mon2, 'weather', 'Flooded road on the way in');
  res := res || case when r ->> 'source' = 'auto' and r ->> 'final' = 'excused'
    then 'PASS a manager can excuse an auto No Check-In' else 'FAIL excuse auto: ' || r::text end;
  execute 'reset role';
  r := hub_private.ontime_check_in_at(t, (mon2 + time '09:20')::timestamp, olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'late' and r #>> '{counted,source}' = 'tap'
    and (r #>> '{counted,minutes_late}')::int = 80 and r #>> '{counted,excuse_reason}' = 'weather' and r #>> '{counted,final}' = 'excused'
    and (select tap_id from public.hub_ontime_days where staff_id = t and day = mon2) is not null
    then 'PASS a tap at 9:20 takes over the auto row: Late, 80 min, the excuse stays' else 'FAIL takeover: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, (fri + time '10:00')::timestamp, olat + 600 / 111320.0, olng, 10, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'wrong_location' and r #>> '{counted,final}' = 'wrong_location'
    then 'PASS a far-away tap takes over an auto row as Wrong Location' else 'FAIL takeover wrong place: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, (fri + time '10:30')::timestamp, olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'already' then 'PASS the next tap is logged only' else 'FAIL second tap: ' || r::text end;
  r := hub_private.ontime_check_in_at(t2, (thu + time '09:40')::timestamp, olat, olng, 400, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'needs_review'
    then 'PASS a tap takes over an auto row on a first-job day with no map location (Needs Review)' else 'FAIL t2 takeover: ' || r::text end;
  -- A tap with weak GPS first try: asks again, the auto row stays until a real result.
  perform hub_private.ontime_auto_mark(timestamp '2026-11-13 09:05' at time zone 'America/New_York');
  r := hub_private.ontime_check_in_at(t, (fri2 + time '09:10')::timestamp, olat, olng, 400, false);
  res := res || case when r ->> 'state' = 'try_again' and (select source from public.hub_ontime_days where staff_id = t and day = fri2) = 'auto'
    then 'PASS a weak-GPS first try asks again and leaves the auto row' else 'FAIL weak try: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, (fri2 + time '09:11')::timestamp, olat, olng, 10, false);
  res := res || case when r #>> '{counted,result}' = 'late' then 'PASS the good try then takes it over (Late)' else 'FAIL good try: ' || r::text end;

  -- ===== the bonus flag =====
  -- So far for t in November (all recorded with shadow on): Thu 5 not expected; Fri 6 Wrong Location; Mon 9 Late excused;
  -- Fri 13 Late. Mark Mon 16 too (shadow on).
  perform hub_private.ontime_auto_mark(timestamp '2026-11-16 09:05' at time zone 'America/New_York');
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_scorecard('2026-11-01');
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text;
  res := res || case when (p ->> 'late_starts')::int = 3 and (p ->> 'excused')::int = 1 and (p ->> 'no_checkin')::int = 1
    and not (p ->> 'bonus_flag')::boolean and not (r ->> 'bonus_on')::boolean and (r ->> 'shadow')::boolean
    and r ? 'late_limit' and r ? 'month' and p ? 'review' and p ? 'days' and p ? 'active'
    then 'PASS shadow on: 3 late starts (the excused auto day doesn''t count), over the limit, but no bonus flag; old keys kept'
    else 'FAIL shadow on: ' || coalesce(p::text, 'null') || ' ' || (r - 'people')::text end;
  execute 'reset role';
  update public.hub_ontime_settings set shadow_mode = false where id = 1;
  execute 'set local role authenticated';
  r := public.hub_ontime_scorecard('2026-11-01');
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text;
  res := res || case when (p ->> 'late_starts')::int = 3 and (p ->> 'counted_late_starts')::int = 0 and not (p ->> 'bonus_flag')::boolean and (r ->> 'bonus_on')::boolean
    then 'PASS shadow off: days recorded under shadow don''t count toward the flag (0 counted, no flag)' else 'FAIL shadow rows counted: ' || coalesce(p::text, 'null') end;
  execute 'reset role';
  -- Two late starts recorded with shadow off: Tue 17 is a first-job day with no job, so use the next office days.
  delete from public.hub_ontime_days where staff_id = t and day = mon3;   -- re-marked with shadow off
  perform hub_private.ontime_auto_mark(timestamp '2026-11-16 09:05' at time zone 'America/New_York');
  perform hub_private.ontime_auto_mark(timestamp '2026-11-18 09:05' at time zone 'America/New_York');
  res := res || case when (select count(*) from public.hub_ontime_days where staff_id = t and day in (mon3, '2026-11-18') and not shadow and source = 'auto') = 2
    then 'PASS rows marked while shadow mode is off are recorded shadow = false' else 'FAIL shadow off rows' end;
  execute 'set local role authenticated';
  r := public.hub_ontime_scorecard('2026-11-01');
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text;
  res := res || case when (p ->> 'counted_late_starts')::int = 2 and (p ->> 'bonus_flag')::boolean
    then 'PASS shadow off: 2 counted late starts reach the limit of 2, bonus flag set' else 'FAIL flag at limit: ' || coalesce(p::text, 'null') end;
  r := public.hub_ontime_excuse(t, mon3, 'other', 'Truck would not start, called in at 7:30');
  r := public.hub_ontime_scorecard('2026-11-01');
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text;
  res := res || case when (p ->> 'counted_late_starts')::int = 1 and not (p ->> 'bonus_flag')::boolean
    then 'PASS excusing an auto No Check-In takes it off the count, flag cleared' else 'FAIL excused auto counts: ' || coalesce(p::text, 'null') end;
  r := public.hub_ontime_unexcuse(t, mon3);
  res := res || case when r ->> 'source' = 'auto' and r ->> 'final' = 'no_checkin'
    then 'PASS removing the excuse keeps the auto row (only manual rows set ahead are deleted)' else 'FAIL unexcuse auto: ' || coalesce(r::text, 'null') end;
  execute 'reset role';
  update public.hub_ontime_settings set shadow_mode = true where id = 1;
  execute 'set local role authenticated';
  r := public.hub_ontime_scorecard('2026-11-01');
  select x into p from jsonb_array_elements(r -> 'people') x where x ->> 'staff_id' = t::text;
  res := res || case when (p ->> 'counted_late_starts')::int = 2 and not (p ->> 'bonus_flag')::boolean
    then 'PASS shadow back on: the flag is never set, even at the limit' else 'FAIL shadow on again: ' || coalesce(p::text, 'null') end;
  execute 'reset role';

  -- ===== Test Mode =====
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_test_autocheck('2026-11-09 08:30');
  res := res || case when r ->> 'state' = 'not_yet' and r ->> 'due_at' = '2026-11-09T09:00'
    then 'PASS Test Mode at 8:30: not yet, due 9:00' else 'FAIL test not yet: ' || r::text end;
  r := public.hub_ontime_test_autocheck('2026-11-09 09:05');
  res := res || case when r ->> 'state' = 'marked' and r #>> '{counted,result}' = 'no_checkin' and r #>> '{counted,source}' = 'auto' and (r #>> '{counted,is_test}')::boolean
    then 'PASS Test Mode at 9:05: the admin''s own test day marked No Check-In' else 'FAIL test mark: ' || r::text end;
  r := public.hub_ontime_test_autocheck('2026-11-09 09:10');
  res := res || case when r ->> 'state' = 'already' then 'PASS running it again says already' else 'FAIL test again: ' || r::text end;
  r := public.hub_ontime_test_autocheck('2026-11-08 10:00');
  res := res || case when r ->> 'state' = 'not_expected' and r ->> 'reason' = 'day_off' then 'PASS Test Mode on a Sunday: not expected' else 'FAIL test sunday: ' || r::text end;
  execute 'reset role';
  res := res || case when not exists (select 1 from public.hub_ontime_days where staff_id = a and not is_test)
    and (select count(*) from public.hub_ontime_days where is_test and staff_id = any(fakes)) = 1
    then 'PASS Test Mode never creates a real row, and the tick never marks test rows' else 'FAIL test rows' end;
  r := hub_private.ontime_check_in_at(a, '2026-11-09 09:15', olat, olng, 10, true);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'late' and (r #>> '{counted,is_test}')::boolean
    then 'PASS a test check-in takes over the test auto row (Late)' else 'FAIL test takeover: ' || r::text end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.hub_ontime_test_autocheck('2026-11-09 09:05'); res := res || 'FAIL manager ran test autocheck'::text;
  exception when others then res := res || 'PASS a manager (not admin) can''t run the Test Mode check'::text; end;
  begin perform hub_private.ontime_auto_mark(now()); res := res || 'FAIL app called the marker'::text;
  exception when others then res := res || 'PASS the app can''t call the marker directly'::text; end;
  execute 'reset role';
  execute 'set local role anon';
  begin perform public.hub_ontime_test_autocheck('2026-11-09 09:05'); res := res || 'FAIL anon test autocheck'::text;
  exception when others then res := res || 'PASS anon can''t call the Test Mode check'::text; end;
  execute 'reset role';

  -- ===== step 1 to 3 behavior unchanged: a plain tap and a manual takeover =====
  r := hub_private.ontime_check_in_at(t2, '2026-11-20 07:50', olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'on_time' and r #>> '{counted,source}' = 'tap'
    then 'PASS an ordinary tap with no row still saves On Time' else 'FAIL plain tap: ' || r::text end;

  raise exception E'ROLLBACK (expected). Results:\n%', array_to_string(res, E'\n');
end $test$;
