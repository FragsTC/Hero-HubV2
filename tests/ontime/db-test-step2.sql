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
  -- @@MIGRATION@@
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
