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
  -- @@MIGRATION@@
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
