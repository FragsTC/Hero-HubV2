-- Time off approval rules, notifications and weekends (docs/migrations/20261213120000_timeoff_approval_rules.sql).
-- Build the runnable file first: node tests/timeoff/db-test-build.js  ->  tests/timeoff/db-test.run.sql, which puts the
-- migration's statements inside this DO block (the marker line below), so the run needs nothing applied beforehand.
-- Run db-test.run.sql as one statement (Supabase MCP execute_sql). It always ends by raising, so everything, the
-- migration included, rolls back. Made-up @hero-hub.test users only; push sending is off for the duration.
-- The final error message is the report: one PASS/FAIL line per check.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000f0001';  -- fake admin
  a2 uuid := '00000000-0000-4000-8000-0000000f0002';  -- second fake admin
  m1 uuid := '00000000-0000-4000-8000-0000000f0003';  -- fake manager (like Ryan)
  m2 uuid := '00000000-0000-4000-8000-0000000f0004';  -- second fake manager
  t  uuid := '00000000-0000-4000-8000-0000000f0005';  -- fake field tech
  res text[] := '{}'; n int; st text; d jsonb; ok boolean;
  -- weekdays and a weekend in Jan 2027: Fri 8, Sat 9, Sun 10, Mon 11
  fri text := '2027-01-08'; sat text := '2027-01-09'; sun text := '2027-01-10'; mon text := '2027-01-11';
begin
  -- @@MIGRATION@@
  execute 'alter table public.hub_notifications disable trigger hub_push';
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-to-admin@hero-hub.test',  'authenticated', 'authenticated'),
    (a2, 'zz-to-admin2@hero-hub.test', 'authenticated', 'authenticated'),
    (m1, 'zz-to-mgr1@hero-hub.test',   'authenticated', 'authenticated'),
    (m2, 'zz-to-mgr2@hero-hub.test',   'authenticated', 'authenticated'),
    (t,  'zz-to-tech@hero-hub.test',   'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-to-admin@hero-hub.test',  'ZZ TO Admin',    'admin',   true),
    (a2, 'zz-to-admin2@hero-hub.test', 'ZZ TO Admin Two','admin',   true),
    (m1, 'zz-to-mgr1@hero-hub.test',   'ZZ TO Manager',  'manager', true),
    (m2, 'zz-to-mgr2@hero-hub.test',   'ZZ TO Manager Two', 'manager', true),
    (t,  'zz-to-tech@hero-hub.test',   'ZZ TO Tech',     'field',   true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;

  -- ===== admin files =====
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-a-own', 'pending', jsonb_build_object('staff_id', a::text, 'dates', jsonb_build_array(fri), 'date', fri, 'hours', 8, 'kind', 'vacation')),
    ('zz-to-a-for-t', 'pending', jsonb_build_object('staff_id', t::text, 'dates', jsonb_build_array(mon), 'date', mon, 'hours', 8, 'kind', 'vacation'));
  execute 'reset role';
  select status, data into st, d from public.hub_time_off_requests where id = 'zz-to-a-own';
  res := res || case when st = 'approved' and (d ->> 'autoApproved')::boolean and d ->> 'decidedBy' = 'ZZ TO Admin'
    then 'PASS admin''s own request approved at once' else 'FAIL admin own: ' || coalesce(st, 'null') end;
  res := res || case when (select status from public.hub_time_off_requests where id = 'zz-to-a-for-t') = 'approved'
    then 'PASS admin filing for a tech: approved at once' else 'FAIL admin for tech' end;
  select count(*) into n from public.hub_notifications where ref = 'zz-to-a-own';
  res := res || case when n = 0 then 'PASS no notification for an admin''s own approved request' else 'FAIL admin own notified ' || n end;
  select count(*) into n from public.hub_notifications where ref = 'zz-to-a-for-t' and user_id = t and title = 'Time Off Approved';
  res := res || case when n = 1 and (select count(*) from public.hub_notifications where ref = 'zz-to-a-for-t') = 1
    then 'PASS tech told their admin-filed time off is approved (only them)' else 'FAIL admin-for-tech notify ' || n end;

  -- ===== manager's own request =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-m1', 'pending', jsonb_build_object('staff_id', m1::text, 'dates', jsonb_build_array(fri, mon), 'date', fri, 'hours', 16, 'kind', 'vacation'));
  -- trying to slip it in approved is refused by the policy
  begin
    insert into public.hub_time_off_requests (id, status, data) values ('zz-to-m1-sneak', 'approved', jsonb_build_object('staff_id', m1::text, 'dates', jsonb_build_array(fri)));
    res := res || 'FAIL manager inserted an approved request'::text;
  exception when others then res := res || ('PASS manager can''t insert approved: ' || sqlerrm); end;
  begin
    update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-m1';
    res := res || 'FAIL manager approved own request'::text;
  exception when others then res := res || ('PASS manager can''t approve own: ' || sqlerrm); end;
  execute 'reset role';
  res := res || case when (select status from public.hub_time_off_requests where id = 'zz-to-m1') = 'pending'
    then 'PASS manager''s own request stays pending' else 'FAIL manager own not pending' end;
  ok := exists (select 1 from public.hub_notifications where ref = 'zz-to-m1' and user_id = a and kind = 'pto_request')
    and exists (select 1 from public.hub_notifications where ref = 'zz-to-m1' and user_id = a2)
    and not exists (select 1 from public.hub_notifications where ref = 'zz-to-m1' and user_id in (m1, m2));
  res := res || case when ok then 'PASS manager''s request goes to admins only' else 'FAIL manager request recipients' end;

  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.hub_time_off_requests set status = 'denied' where id = 'zz-to-m1';
    res := res || 'FAIL another manager declined a manager''s request'::text;
  exception when others then res := res || ('PASS another manager can''t decide it: ' || sqlerrm); end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-m1';
  get diagnostics n = row_count;
  execute 'reset role';
  res := res || case when n = 1 and (select status from public.hub_time_off_requests where id = 'zz-to-m1') = 'approved'
    then 'PASS admin approves a manager''s request' else 'FAIL admin approve manager' end;
  select count(*) into n from public.hub_notifications where ref = 'zz-to-m1' and kind = 'pto_decided';
  res := res || case when n = 1 and exists (select 1 from public.hub_notifications where ref = 'zz-to-m1' and kind = 'pto_decided' and user_id = m1 and title = 'Time Off Approved')
    then 'PASS manager notified once (filed it themselves)' else 'FAIL manager decided notify count ' || n end;

  -- ===== a manager files for an admin: only an admin decides =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-for-a2', 'pending', jsonb_build_object('staff_id', a2::text, 'dates', jsonb_build_array(mon), 'date', mon, 'hours', 8));
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-for-a2';
    res := res || 'FAIL manager approved an admin''s request'::text;
  exception when others then res := res || ('PASS manager can''t approve an admin''s request: ' || sqlerrm); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.hub_time_off_requests set status = 'denied' where id = 'zz-to-for-a2';
  execute 'reset role';
  ok := (select status from public.hub_time_off_requests where id = 'zz-to-for-a2') = 'denied'
    and exists (select 1 from public.hub_notifications where ref = 'zz-to-for-a2' and user_id = a2 and title = 'Time Off Declined' and body like 'Your time off%')
    and exists (select 1 from public.hub_notifications where ref = 'zz-to-for-a2' and user_id = m1 and kind = 'pto_decided' and body like 'The time off you filed for ZZ TO Admin Two%')
    and not exists (select 1 from public.hub_notifications where ref = 'zz-to-for-a2' and user_id = a and kind = 'pto_decided');
  res := res || case when ok then 'PASS admin declines; the person it''s for and the filer both told, not the decider' else 'FAIL decline for admin notify' end;

  -- ===== tech requests: managers decide, notified =====
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-t', 'pending', jsonb_build_object('staff_id', t::text, 'dates', jsonb_build_array(fri, sat, sun, mon), 'date', fri, 'hours', 32, 'kind', 'vacation'));
  begin
    insert into public.hub_time_off_requests (id, status, data) values
      ('zz-to-t-wkend', 'pending', jsonb_build_object('staff_id', t::text, 'dates', jsonb_build_array(sat, sun), 'date', sat, 'hours', 16));
    res := res || 'FAIL weekend-only request saved'::text;
  exception when others then res := res || ('PASS weekend-only request refused: ' || sqlerrm); end;
  update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-t';
  get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS tech can''t approve (no rows)' else 'FAIL tech approved own' end;
  execute 'reset role';
  select status, data into st, d from public.hub_time_off_requests where id = 'zz-to-t';
  res := res || case when st = 'pending' and d -> 'dates' = jsonb_build_array(fri, mon) and (d ->> 'hours')::int = 16 and d ->> 'date' = fri
    then 'PASS weekend days dropped: Fri + Mon, 16 hrs' else 'FAIL weekend drop ' || coalesce(d::text, 'null') end;
  ok := exists (select 1 from public.hub_notifications where ref = 'zz-to-t' and user_id = m1 and kind = 'pto_request')
    and exists (select 1 from public.hub_notifications where ref = 'zz-to-t' and user_id = a and kind = 'pto_request');
  res := res || case when ok then 'PASS tech request goes to managers and admins' else 'FAIL tech request recipients' end;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-t';
  get diagnostics n = row_count;
  -- Undo (back to pending) and decide again also work for the manager
  update public.hub_time_off_requests set status = 'pending' where id = 'zz-to-t';
  update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-t';
  execute 'reset role';
  res := res || case when n = 1 and (select status from public.hub_time_off_requests where id = 'zz-to-t') = 'approved'
    then 'PASS manager approves a tech''s request (and Undo works)' else 'FAIL manager approve tech' end;
  res := res || case when (select count(*) from public.hub_notifications where ref = 'zz-to-t' and kind = 'pto_decided' and user_id = t) = 2
      and not exists (select 1 from public.hub_notifications where ref = 'zz-to-t' and kind = 'pto_decided' and user_id <> t)
    then 'PASS tech told on each approval, nobody else' else 'FAIL tech decided notify' end;

  -- ===== manager files for the tech, another manager declines: tech and filer told =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-m1-for-t', 'pending', jsonb_build_object('staff_id', t::text, 'dates', jsonb_build_array(mon), 'date', mon, 'hours', 8));
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.hub_time_off_requests set status = 'denied' where id = 'zz-to-m1-for-t';
  execute 'reset role';
  ok := exists (select 1 from public.hub_notifications where ref = 'zz-to-m1-for-t' and user_id = t and title = 'Time Off Declined')
    and exists (select 1 from public.hub_notifications where ref = 'zz-to-m1-for-t' and user_id = m1 and kind = 'pto_decided')
    and not exists (select 1 from public.hub_notifications where ref = 'zz-to-m1-for-t' and user_id = m2 and kind = 'pto_decided');
  res := res || case when ok then 'PASS decline goes to the tech and the manager who filed it' else 'FAIL filed-for decline notify' end;

  -- ===== sick days: weekends dropped, still marked approved, Take Back works =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-sick', 'approved', jsonb_build_object('type', 'sick', 'staff_id', t::text, 'dates', jsonb_build_array(fri, sat, sun, mon), 'date', fri, 'usePto', false, 'hours', 0));
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-sick-pto', 'approved', jsonb_build_object('type', 'sick', 'staff_id', t::text, 'dates', jsonb_build_array(sat, mon), 'date', sat, 'usePto', true, 'hours', 16));
  update public.hub_time_off_requests set status = 'denied' where id = 'zz-to-sick';
  get diagnostics n = row_count;
  execute 'reset role';
  select data into d from public.hub_time_off_requests where id = 'zz-to-sick';
  res := res || case when d -> 'dates' = jsonb_build_array(fri, mon) and (d ->> 'hours')::int = 0
    then 'PASS sick days skip the weekend (no PTO: 0 hrs)' else 'FAIL sick weekend ' || d::text end;
  select data into d from public.hub_time_off_requests where id = 'zz-to-sick-pto';
  res := res || case when d -> 'dates' = jsonb_build_array(mon) and (d ->> 'hours')::int = 8
    then 'PASS sick with PTO: weekend dropped, 8 hrs' else 'FAIL sick pto weekend ' || d::text end;
  res := res || case when n = 1 then 'PASS manager takes back a sick day' else 'FAIL sick take back' end;

  -- ===== an older row with a weekend day keeps it when only the status changes =====
  perform set_config('request.jwt.claims', '', true);
  insert into public.hub_time_off_requests (id, status, data) values
    ('zz-to-legacy', 'pending', jsonb_build_object('staff_id', t::text, 'dates', jsonb_build_array(fri, sat), 'date', fri, 'hours', 16));
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.hub_time_off_requests set status = 'approved' where id = 'zz-to-legacy';
  execute 'reset role';
  select status, data into st, d from public.hub_time_off_requests where id = 'zz-to-legacy';
  res := res || case when st = 'approved' and jsonb_array_length(d -> 'dates') = 2
    then 'PASS older row: status change leaves its dates alone' else 'FAIL legacy row ' || d::text end;

  -- ===== grants =====
  res := res || case when not has_function_privilege('authenticated', 'hub_private.time_off_rules()', 'execute')
      and not has_function_privilege('anon', 'hub_private.time_off_rules()', 'execute')
    then 'PASS rules function not callable by clients' else 'FAIL rules grants' end;

  raise exception E'TEST REPORT (rolled back)\n%', array_to_string(res, E'\n');
end $test$;
