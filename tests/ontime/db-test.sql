-- On-Time step 1 rules (docs/migrations/20261214120000_ontime_step1.sql).
-- Build the runnable file first: node tests/ontime/db-test-build.js  ->  tests/ontime/db-test.run.sql, which puts the
-- migration's statements inside this DO block (the marker line below), so the run needs nothing applied beforehand.
-- Run db-test.run.sql as one statement (Supabase MCP execute_sql). It always ends by raising, so everything, the
-- migration included, rolls back. Made-up @hero-hub.test users only.
-- Tech taps on chosen days go through hub_private.ontime_check_in_at (the server clock stand-in); the app's own
-- functions are called signed in as the fake users. The final error message is the report: one PASS/FAIL per check.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000e0001';  -- fake admin
  m  uuid := '00000000-0000-4000-8000-0000000e0002';  -- fake manager
  t  uuid := '00000000-0000-4000-8000-0000000e0003';  -- fake field tech
  t2 uuid := '00000000-0000-4000-8000-0000000e0004';  -- second fake field tech
  -- office (the migration default) and two points: ~44 m north (inside 150 m) and ~500 m north (outside)
  olat float8 := 35.932084; olng float8 := -78.817660;
  ilat float8 := 35.932484; xlat float8 := 35.936584;
  res text[] := '{}'; r jsonb; n int; ok boolean;
begin
  -- @@MIGRATION@@
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-ot-admin@hero-hub.test', 'authenticated', 'authenticated'),
    (m,  'zz-ot-mgr@hero-hub.test',   'authenticated', 'authenticated'),
    (t,  'zz-ot-tech@hero-hub.test',  'authenticated', 'authenticated'),
    (t2, 'zz-ot-tech2@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-ot-admin@hero-hub.test', 'ZZ OT Admin',   'admin',   true),
    (m,  'zz-ot-mgr@hero-hub.test',   'ZZ OT Manager', 'manager', true),
    (t,  'zz-ot-tech@hero-hub.test',  'ZZ OT Tech',    'field',   true),
    (t2, 'zz-ot-tech2@hero-hub.test', 'ZZ OT Tech Two','field',   true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;

  -- ===== defaults =====
  ok := (select start_times[1] = '09:00' and start_times[3] = '09:00' and start_times[4] = '08:00' and start_times[12] = '08:00'
           and report_to = array['none','office','first_job','office','first_job','office','none'] and office_radius_m = 150
           and job_radius_m = 200 and grace_min = 0 and min_accuracy_m = 100 and shadow_mode and late_limit = 2
           and abs(office_lat - 35.932084) < 1e-6 and abs(office_lng + 78.817660) < 1e-6
         from public.hub_ontime_settings where id = 1);
  res := res || case when ok then 'PASS defaults: 9:00 Jan-Mar, 8:00 Apr-Dec, M/W/F office, Tu/Th first job, 150/200 m, grace 0, 100 m, shadow on, limit 2'
    else 'FAIL defaults' end;

  -- ===== 9:00 month (Mon 2027-01-11) =====
  r := hub_private.ontime_check_in_at(t, '2027-01-11 08:55', ilat, olng, 12, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'on_time' and r #>> '{counted,start_time}' = '09:00'
    and (r #>> '{counted,distance_m}')::int between 30 and 60 and r #>> '{counted,time_label}' = '8:55 AM'
    then 'PASS January 8:55 at the office: On Time (start 9:00, ' || (r #>> '{counted,distance_m}') || ' m)' else 'FAIL jan on time: ' || r::text end;
  r := hub_private.ontime_check_in_at(t2, '2027-01-11 09:05:40', olat, olng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'late' and (r #>> '{counted,minutes_late}')::int = 5
    then 'PASS January 9:05 at the office: Late, 5 minutes' else 'FAIL jan late: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-01-18 09:00:59', olat, olng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' then 'PASS January 9:00:59 counts as 9:00: On Time' else 'FAIL jan 9:00:59: ' || r::text end;

  -- ===== 8:00 month (Mon 2027-04-12) =====
  r := hub_private.ontime_check_in_at(t, '2027-04-12 08:05', ilat, olng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'late' and (r #>> '{counted,minutes_late}')::int = 5 and r #>> '{counted,start_time}' = '08:00'
    then 'PASS April 8:05 at the office: Late 5 (start 8:00)' else 'FAIL apr late: ' || r::text end;
  r := hub_private.ontime_check_in_at(t2, '2027-04-12 07:59', olat, olng, 12, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' then 'PASS April 7:59 at the office: On Time' else 'FAIL apr on time: ' || r::text end;

  -- ===== geofence (Wed 2027-04-14) and a second tap =====
  r := hub_private.ontime_check_in_at(t, '2027-04-14 07:50', xlat, olng, 15, false);
  res := res || case when r #>> '{counted,result}' = 'wrong_location' and (r #>> '{counted,distance_m}')::int between 480 and 520
    then 'PASS Wednesday 500 m away on time: Wrong Location (' || (r #>> '{counted,distance_m}') || ' m)' else 'FAIL outside: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-04-14 07:55', olat, olng, 15, false);
  res := res || case when r ->> 'state' = 'already' and r #>> '{counted,result}' = 'wrong_location'
    then 'PASS second tap the same day: logged, result stays Wrong Location' else 'FAIL second tap: ' || r::text end;
  select count(*) into n from public.hub_ontime_taps where staff_id = t and day = '2027-04-14';
  res := res || case when n = 2 and (select count(*) from public.hub_ontime_taps where staff_id = t and day = '2027-04-14' and counted) = 1
    and (select count(*) from public.hub_ontime_days where staff_id = t and day = '2027-04-14') = 1
    then 'PASS both taps logged, one counted, one day row' else 'FAIL tap log count ' || n end;
  r := hub_private.ontime_check_in_at(t2, '2027-04-14 07:50', 35.933384, olng, 15, false);   -- ~145 m: inside
  res := res || case when r #>> '{counted,result}' = 'on_time' then 'PASS 145 m from the office is inside the 150 m geofence' else 'FAIL 145 m: ' || r::text end;

  -- ===== low accuracy (Fri 2027-04-23) =====
  r := hub_private.ontime_check_in_at(t, '2027-04-23 07:50', olat, olng, 250, false);
  res := res || case when r ->> 'state' = 'try_again' and (r ->> 'tries')::int = 1
    and not exists (select 1 from public.hub_ontime_days where staff_id = t and day = '2027-04-23')
    then 'PASS poor GPS first try: Try Again, nothing counted' else 'FAIL low 1: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-04-23 07:51', olat, olng, 300, false);
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'low_accuracy'
    then 'PASS poor GPS second try: saved as Low Accuracy' else 'FAIL low 2: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-04-23 07:52', olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'already' and r #>> '{counted,result}' = 'low_accuracy'
    then 'PASS a good tap after that is logged only' else 'FAIL low 3: ' || r::text end;
  r := hub_private.ontime_check_in_at(t2, '2027-04-23 07:50', olat, olng, 250, false);
  r := hub_private.ontime_check_in_at(t2, '2027-04-23 07:52', olat, olng, 20, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' then 'PASS poor GPS then a good fix: On Time' else 'FAIL low then good: ' || r::text end;

  -- ===== who is expected =====
  insert into public.hub_calendar_events (id, data) values ('zz-ot-holiday', jsonb_build_object('type', 'holiday', 'title', 'ZZ Holiday', 'date', '2027-04-16'));
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-ot-off', 'approved', jsonb_build_object('staff_id', t::text, 'dates', jsonb_build_array('2027-04-21'), 'date', '2027-04-21', 'hours', 8));
  r := hub_private.ontime_check_in_at(t, '2027-04-13 07:50', olat, olng, 10, false);
  res := res || case when r ->> 'state' = 'not_expected' and r ->> 'reason' = 'first_job_pending' then 'PASS Tuesday (first job): not set up yet, nothing saved' else 'FAIL tue: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-04-17 07:50', olat, olng, 10, false);
  res := res || case when r ->> 'reason' = 'day_off' then 'PASS Saturday: no report-to target' else 'FAIL sat: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-04-16 07:50', olat, olng, 10, false);
  res := res || case when r ->> 'reason' = 'holiday' then 'PASS company holiday: not expected' else 'FAIL holiday: ' || r::text end;
  r := hub_private.ontime_check_in_at(t, '2027-04-21 07:50', olat, olng, 10, false);
  res := res || case when r ->> 'reason' = 'time_off' then 'PASS approved time off: not expected' else 'FAIL time off: ' || r::text end;
  r := hub_private.ontime_check_in_at(m, '2027-04-12 07:50', olat, olng, 10, false);
  res := res || case when r ->> 'reason' = 'not_field' then 'PASS a manager is not expected to check in' else 'FAIL mgr: ' || r::text end;
  res := res || case when not exists (select 1 from public.hub_ontime_taps where day in ('2027-04-13','2027-04-16','2027-04-17','2027-04-21') or staff_id = m)
    then 'PASS no location stored on a day without a check-in target' else 'FAIL stored a location without a target' end;
  -- Saturday coverage: make Saturday an office day (admin setting) and it is expected
  update public.hub_ontime_settings set report_to[7] = 'office' where id = 1;
  r := hub_private.ontime_check_in_at(t, '2027-04-17 07:50', olat, olng, 10, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' then 'PASS Saturday set to Office: expected and checked in' else 'FAIL sat office: ' || r::text end;
  update public.hub_ontime_settings set report_to[7] = 'none' where id = 1;

  -- ===== the tech through the app's functions =====
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_today();
  res := res || case when r ->> 'now_local' like to_char(now() at time zone 'America/New_York', 'YYYY-MM-DD') || '%' and r ? 'expected'
    then 'PASS tech today: server date ' || (r ->> 'day') || ', ' || (r ->> 'report_to') || ', expected ' || (r ->> 'expected') else 'FAIL today: ' || r::text end;
  r := public.hub_ontime_check_in(olat, olng, 10);
  res := res || case when (r ->> 'state' in ('saved', 'not_expected')) and (r ->> 'day')::date = (now() at time zone 'America/New_York')::date
    and coalesce((r #>> '{counted,is_test}')::boolean, false) = false
    then 'PASS tech check-in uses the server clock (' || (r ->> 'state') || ' ' || coalesce(r #>> '{counted,time_label}', r ->> 'reason') || ')' else 'FAIL tech now: ' || r::text end;
  begin
    r := public.hub_ontime_check_in(olat, olng, 10, false, '2027-04-12 07:30');
    res := res || 'FAIL tech set a fake time'::text;
  exception when others then res := res || ('PASS tech can''t fake the time: ' || sqlerrm); end;
  begin
    r := public.hub_ontime_check_in(olat, olng, 10, true, '2027-04-12 07:30');
    res := res || 'FAIL tech used Test Mode'::text;
  exception when others then res := res || ('PASS tech can''t use Test Mode: ' || sqlerrm); end;
  begin
    r := public.hub_ontime_today(true, null);
    res := res || 'FAIL tech today in Test Mode'::text;
  exception when others then res := res || 'PASS tech can''t read today in Test Mode'::text; end;
  select count(*) into n from public.hub_ontime_days;
  res := res || case when n = (select count(*) from public.hub_ontime_days where staff_id = t)
    then 'PASS a tech reads only their own results (' || n || ' rows)' else 'FAIL tech sees others' end;
  begin
    insert into public.hub_ontime_days (staff_id, day, result) values (t, '2027-05-03', 'on_time');
    res := res || 'FAIL tech wrote a result directly'::text;
  exception when others then res := res || 'PASS tech can''t write results directly'::text; end;
  begin
    perform public.hub_ontime_board(null, false);
    res := res || 'FAIL tech read the board'::text;
  exception when others then res := res || 'PASS tech can''t read the board'::text; end;
  begin
    perform public.hub_ontime_settings_set('{"grace_min": 30}'::jsonb);
    res := res || 'FAIL tech changed settings'::text;
  exception when others then res := res || 'PASS tech can''t change settings'::text; end;
  res := res || case when not exists (select 1 from public.hub_ontime_settings) then 'PASS tech can''t read settings' else 'FAIL tech reads settings' end;
  execute 'reset role';

  -- ===== manager =====
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  res := res || case when exists (select 1 from public.hub_ontime_settings) then 'PASS manager reads settings' else 'FAIL manager settings read' end;
  begin
    perform public.hub_ontime_settings_set('{"grace_min": 30}'::jsonb);
    res := res || 'FAIL manager changed settings'::text;
  exception when others then res := res || ('PASS manager can''t change settings: ' || sqlerrm); end;
  begin
    perform public.hub_ontime_check_in(olat, olng, 10, true, '2027-04-12 07:30');
    res := res || 'FAIL manager used Test Mode'::text;
  exception when others then res := res || 'PASS manager can''t use Test Mode'::text; end;
  r := public.hub_ontime_board('2027-04-12', false);
  ok := (select count(*) from jsonb_array_elements(r -> 'people') p where p ->> 'staff_id' in (t::text, t2::text)) = 2
    and (select p #>> '{day_row,result}' from jsonb_array_elements(r -> 'people') p where p ->> 'staff_id' = t::text) = 'late'
    and not exists (select 1 from jsonb_array_elements(r -> 'people') p where p ->> 'staff_id' in (a::text, m::text))
    and r ->> 'start_time' = '08:00' and r ->> 'report_to' = 'office';
  res := res || case when ok then 'PASS board: field techs only, with their result' else 'FAIL board: ' || r::text end;
  execute 'reset role';

  -- ===== admin Test Mode =====
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.hub_ontime_today();
  res := res || case when r ->> 'reason' = 'not_field' then 'PASS admin outside Test Mode: not expected' else 'FAIL admin today: ' || r::text end;
  r := public.hub_ontime_today(true, '2027-01-11 08:30');
  res := res || case when (r ->> 'expected')::boolean and r ->> 'start_time' = '09:00' and r ->> 'now_local' = '2027-01-11T08:30'
    then 'PASS admin Test Mode today: fake January Monday, expected at 9:00' else 'FAIL admin test today: ' || r::text end;
  r := public.hub_ontime_check_in(xlat, olng, 15, true, '2027-04-12 07:45');
  res := res || case when r ->> 'state' = 'saved' and r #>> '{counted,result}' = 'wrong_location' and (r #>> '{counted,is_test}')::boolean
    then 'PASS admin Test Mode check-in: fake time and place, stored is_test' else 'FAIL admin test: ' || r::text end;
  r := public.hub_ontime_check_in(olat, olng, 15, true, '2027-04-12 07:46');
  res := res || case when r ->> 'state' = 'already' then 'PASS admin second test tap: logged only' else 'FAIL admin test 2: ' || r::text end;
  r := public.hub_ontime_board('2027-04-12', false);
  res := res || case when not exists (select 1 from jsonb_array_elements(r -> 'people') p where (p ->> 'is_test')::boolean)
    then 'PASS board hides test check-ins by default' else 'FAIL board shows tests' end;
  r := public.hub_ontime_board('2027-04-12', true);
  res := res || case when exists (select 1 from jsonb_array_elements(r -> 'people') p where (p ->> 'is_test')::boolean and p ->> 'staff_id' = a::text)
    then 'PASS Show Test Check-Ins includes them' else 'FAIL board show tests' end;
  r := public.hub_ontime_settings_set('{"grace_min": 10, "start_times": ["09:00","09:00","09:00","08:00","08:00","08:00","08:00","08:00","08:00","08:00","08:00","08:00"]}'::jsonb);
  res := res || case when (r ->> 'grace_min')::int = 10 and (r ->> 'shadow_mode')::boolean then 'PASS admin changes grace to 10 (other settings kept)' else 'FAIL admin set: ' || r::text end;
  begin
    perform public.hub_ontime_settings_set('{"report_to": ["office","office"]}'::jsonb);
    res := res || 'FAIL bad report_to saved'::text;
  exception when others then res := res || 'PASS settings refuse a weekday list that isn''t 7 long'::text; end;
  n := public.hub_ontime_clear_my_tests();
  res := res || case when n = 1 and not exists (select 1 from public.hub_ontime_taps where staff_id = a)
    then 'PASS Clear My Test Check-Ins removed the test result and taps' else 'FAIL clear ' || n end;
  execute 'reset role';
  r := hub_private.ontime_check_in_at(t2, '2027-04-19 08:09', olat, olng, 10, false);
  res := res || case when r #>> '{counted,result}' = 'on_time' then 'PASS with grace 10, April 8:09 is On Time' else 'FAIL grace: ' || r::text end;
  r := hub_private.ontime_check_in_at(t2, '2027-04-26 08:11', olat, olng, 10, false);
  res := res || case when r #>> '{counted,result}' = 'late' and (r #>> '{counted,minutes_late}')::int = 11 then 'PASS with grace 10, April 8:11 is Late 11' else 'FAIL grace late: ' || r::text end;

  raise exception E'ROLLBACK (expected). Results:\n%', array_to_string(res, E'\n');
end $test$;
