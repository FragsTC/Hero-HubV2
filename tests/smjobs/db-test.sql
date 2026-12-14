-- ServiceMinder jobs database tests. Run the whole file as one statement (Supabase MCP execute_sql).
-- Everything happens inside one DO block that always ends by raising, so the transaction rolls back and nothing is
-- left behind. Uses made-up auth users / staff only. The final error message is the report: one PASS/FAIL line per check.
-- Later tasks append their checks at the marker near the end ("-- more checks go here").
do $test$
declare
  a uuid := '00000000-0000-4000-8000-0000000b0001';  -- fake admin, not on the pilot list
  f uuid := '00000000-0000-4000-8000-0000000b0002';  -- fake field user
  x uuid := '00000000-0000-4000-8000-0000000b0003';  -- fake inactive staff
  res text[] := '{}'; r boolean; tn text; ok boolean;
  m uuid := '00000000-0000-4000-8000-0000000b0004';  -- fake manager, never on the list
  o uuid := '00000000-0000-4000-8000-0000000b0005';  -- fake owner (admin)
  b uuid := '00000000-0000-4000-8000-0000000b0006';  -- fake second admin, on the list
  t uuid := '00000000-0000-4000-8000-0000000b0007';  -- fake technician, on the list
  v jsonb; s text; msg text; n int;
  rid bigint; w jsonb; sec text; base_removed int; d0 date := hub_private.today_et();
begin
  insert into auth.users (id, email, aud, role) values
    (a, 'zz-admin@smjobs.test', 'authenticated', 'authenticated'),
    (f, 'zz-field@smjobs.test', 'authenticated', 'authenticated'),
    (x, 'zz-gone@smjobs.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a, 'zz-admin@smjobs.test', 'ZZ Test Admin', 'admin', true),
    (f, 'zz-field@smjobs.test', 'ZZ Test Field', 'field', true),
    (x, 'zz-gone@smjobs.test', 'ZZ Test Gone', 'field', false)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = excluded.active;

  -- tables_have_no_client_grants: as authenticated, select on each public table is permission denied
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  foreach tn in array array['hub_sm_jobs', 'hub_sm_agents', 'hub_sm_home_trucks'] loop
    ok := false;
    begin
      execute 'set local role authenticated';
      execute format('select 1 from public.%I limit 1', tn);
    exception when insufficient_privilege then ok := true; when others then ok := false;
    end;
    execute 'reset role';
    res := res || case when ok then 'PASS tables_have_no_client_grants ' || tn else 'FAIL tables_have_no_client_grants ' || tn end;
  end loop;

  -- not_on_list_gets_nothing: admin not in sm_access, sm_everyone off
  insert into hub_private.settings (key, value) values ('sm_everyone', '')
    on conflict (key) do update set value = '';
  r := public.hub_sm_can();
  res := res || case when r is false then 'PASS not_on_list_gets_nothing' else 'FAIL not_on_list_gets_nothing ' || coalesce(r::text, 'null') end;

  -- on_list_can
  insert into hub_private.sm_access (user_id) values (a);
  r := public.hub_sm_can();
  res := res || case when r is true then 'PASS on_list_can' else 'FAIL on_list_can ' || coalesce(r::text, 'null') end;
  delete from hub_private.sm_access where user_id = a;

  -- everyone_switch: field user gets true, inactive staff gets false
  update hub_private.settings set value = '1' where key = 'sm_everyone';
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  r := public.hub_sm_can();
  res := res || case when r is true then 'PASS everyone_switch field user' else 'FAIL everyone_switch field user ' || coalesce(r::text, 'null') end;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  r := public.hub_sm_can();
  res := res || case when r is false then 'PASS everyone_switch inactive staff' else 'FAIL everyone_switch inactive staff ' || coalesce(r::text, 'null') end;
  update hub_private.settings set value = '' where key = 'sm_everyone';

  -- sm_is_owner follows the sm_owner setting
  insert into hub_private.settings (key, value) values ('sm_owner', a::text)
    on conflict (key) do update set value = excluded.value;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  res := res || case when hub_private.sm_is_owner() is true then 'PASS sm_is_owner true for owner' else 'FAIL sm_is_owner owner' end;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  res := res || case when hub_private.sm_is_owner() is not true then 'PASS sm_is_owner false for others' else 'FAIL sm_is_owner others' end;


  -- ===== Task 2: read and admin functions =====
  insert into auth.users (id, email, aud, role) values
    (m, 'zz-manager@smjobs.test', 'authenticated', 'authenticated'),
    (o, 'zz-owner@smjobs.test', 'authenticated', 'authenticated'),
    (b, 'zz-admin2@smjobs.test', 'authenticated', 'authenticated'),
    (t, 'zz-tech@smjobs.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (m, 'zz-manager@smjobs.test', 'ZZ Test Manager', 'manager', true),
    (o, 'zz-owner@smjobs.test', 'ZZ Test Owner', 'admin', true),
    (b, 'zz-admin2@smjobs.test', 'ZZ Test Admin Two', 'admin', true),
    (t, 'zz-tech@smjobs.test', 'ZZ Test Tech', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = excluded.active;
  update hub_private.settings set value = o::text where key = 'sm_owner';
  delete from hub_private.sm_access;
  insert into hub_private.sm_access (user_id) values (o), (b), (t);

  insert into public.hub_sm_agents (id, name, kind, user_id, truck) values
    (900000001, 'ZZ Person One', 'person', t, null),
    (900000002, 'ZZ Truck One', 'truck', null, 'ZZ Truck 1'),
    (900000003, 'ZZ Truck Loose', 'truck', null, null),
    (900000004, 'ZZ Calendar', 'calendar', null, null),
    (900000005, 'ZZ Person Loose', 'person', null, null),
    (900000006, 'ZZ Person Other', 'person', m, null),
    (900000007, 'ZZ Truck Other', 'truck', null, 'ZZ Truck 2');
  insert into public.hub_sm_home_trucks (user_id, agent_id) values (t, 900000002);
  insert into public.hub_content (id, data) values ('truck.fleet',
    '{"trucks":[{"name":"ZZ Truck 1","active":true},{"name":"ZZ Truck Old","active":false}]}'::jsonb)
    on conflict (id) do update set data = excluded.data;

  insert into public.hub_sm_jobs (id, service, status, start_at, duration_min, total, lines, agent_ids, cust_name, cust_street,
                                  cust_city, cust_zip, cust_phone, removed)
  select j.id, 'ZZ Test Service', j.st, ((hub_private.today_et() + j.d)::timestamp + time '12:00') at time zone 'America/New_York',
         60, 100.00, j.ln, j.ag, 'ZZ Test Customer', '1 Test St', 'Testville', '00000', '555-0100', j.rm
  from (values
    (910000001, 1, 1, array[900000001]::bigint[], false,
       '[{"name":"ZZ Part","price":40},{"name":" surcharge ","price":5}]'::jsonb),
    (910000002, 2, 3, array[900000002]::bigint[], false, '[]'::jsonb),
    (910000003, 3, 1, array[900000006, 900000007]::bigint[], false, '[]'::jsonb),
    (910000004, 4, 1, array[900000006, 900000002]::bigint[], false, '[]'::jsonb),
    (910000005, -1, 1, array[900000001]::bigint[], false, '[]'::jsonb),
    (910000006, 15, 1, array[900000001]::bigint[], false, '[]'::jsonb),
    (910000007, 5, 4, array[900000001]::bigint[], false, '[]'::jsonb),
    (910000008, 6, 1, array[900000001]::bigint[], true, '[]'::jsonb),
    (910000009, 7, 1, array[]::bigint[], false, '[]'::jsonb),
    (910000010, 8, 1, array[900000004, 900000006]::bigint[], false, '[]'::jsonb),
    (910000011, -2, 1, array[900000003, 900000005]::bigint[], false, '[]'::jsonb),
    (910000012, 9, 7, array[900000003, 900000005]::bigint[], false, '[]'::jsonb)
  ) as j(id, d, st, ag, rm, ln);

  -- manager_off_list
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  v := public.hub_sm_jobs(hub_private.today_et() - 10, hub_private.today_et() + 10);
  res := res || case when v = '[]'::jsonb then 'PASS manager_off_list jobs' else 'FAIL manager_off_list jobs ' || v::text end;
  msg := null;
  begin perform public.hub_sm_setup(); exception when others then msg := sqlerrm; end;
  res := res || case when msg is not null then 'PASS manager_off_list setup raises' else 'FAIL manager_off_list setup did not raise' end;
  v := public.hub_sm_me();
  res := res || case when v = '{"can": false}'::jsonb then 'PASS manager_off_list me' else 'FAIL manager_off_list me ' || v::text end;

  -- tech: own agent and home truck
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  v := public.hub_sm_jobs(hub_private.today_et() - 100, hub_private.today_et() + 100);
  select coalesce(string_agg(e->>'id', ',' order by (e->>'id')::bigint), '') into s
    from jsonb_array_elements(v) e where (e->>'id')::bigint between 910000000 and 910000999;
  res := res || case when s like '%910000001%' and s like '%910000002%' and s not like '%910000003%'
    then 'PASS tech_sees_own_and_truck' else 'FAIL tech_sees_own_and_truck ' || s end;
  res := res || case when s like '%910000004%' then 'PASS agent_order_ignored' else 'FAIL agent_order_ignored ' || s end;
  res := res || case when s = '910000001,910000002,910000004' then 'PASS tech_window_and_status' else 'FAIL tech_window_and_status ' || s end;
  select e into v from jsonb_array_elements(public.hub_sm_jobs(hub_private.today_et(), hub_private.today_et() + 14)) e
    where (e->>'id')::bigint = 910000001;
  res := res || case when jsonb_array_length(v->'lines') = 1 and v->'lines'->0->>'name' = 'ZZ Part'
    and v->'cust'->>'name' = 'ZZ Test Customer' and (v->>'total')::numeric = 100 and v->'look' = '[]'::jsonb
    then 'PASS surcharge_hidden' else 'FAIL surcharge_hidden ' || coalesce(v::text, 'null') end;
  v := public.hub_sm_me();
  res := res || case when v->>'can' = 'true' and v->>'view' = 'mine' and v->>'admin' = 'false' and v->>'owner' = 'false'
    and v->>'linked' = 'true' and v->>'truck' = 'ZZ Truck 1' then 'PASS me_tech' else 'FAIL me_tech ' || v::text end;

  -- admin (owner) sees everything in the wide window with look flags
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  v := public.hub_sm_jobs(hub_private.today_et() - 200, hub_private.today_et() + 200);
  select coalesce(string_agg(e->>'id', ',' order by (e->>'id')::bigint), '') into s
    from jsonb_array_elements(v) e where (e->>'id')::bigint between 910000000 and 910000999;
  res := res || case when s = '910000001,910000002,910000003,910000004,910000005,910000006,910000007,910000009,910000010,910000011,910000012'
    then 'PASS all_view_window' else 'FAIL all_view_window ' || s end;
  select e->'look' into v from jsonb_array_elements(v) e where (e->>'id')::bigint = 910000009;
  res := res || case when v @> '["no_person","no_truck"]'::jsonb then 'PASS no_agents_job' else 'FAIL no_agents_job ' || coalesce(v::text, 'null') end;
  select e->'look' into v from jsonb_array_elements(public.hub_sm_jobs(hub_private.today_et(), hub_private.today_et() + 20)) e where (e->>'id')::bigint = 910000010;
  res := res || case when not (v @> '["no_truck"]'::jsonb) then 'PASS calendar_job_not_missing_truck' else 'FAIL calendar_job_not_missing_truck ' || v::text end;
  select e->'look' into v from jsonb_array_elements(public.hub_sm_jobs(hub_private.today_et(), hub_private.today_et() + 20)) e where (e->>'id')::bigint = 910000012;
  res := res || case when v @> '["unlinked","status"]'::jsonb and not (v @> '["no_person"]'::jsonb)
    then 'PASS look_unlinked_and_status' else 'FAIL look_unlinked_and_status ' || coalesce(v::text, 'null') end;
  v := public.hub_sm_me();
  res := res || case when v->>'view' = 'all' and v->>'owner' = 'true' and v->>'admin' = 'true' then 'PASS me_owner' else 'FAIL me_owner ' || v::text end;

  -- preview_owner_only
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  msg := null;
  begin perform public.hub_sm_jobs(hub_private.today_et(), hub_private.today_et() + 14, t); exception when others then msg := sqlerrm; end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  v := public.hub_sm_jobs(hub_private.today_et(), hub_private.today_et() + 14, t);
  select coalesce(string_agg(e->>'id', ',' order by (e->>'id')::bigint), '') into s
    from jsonb_array_elements(v) e where (e->>'id')::bigint between 910000000 and 910000999;
  res := res || case when msg = 'Only the owner can preview another person.' and s = '910000001,910000002,910000004'
    then 'PASS preview_owner_only' else 'FAIL preview_owner_only ' || coalesce(msg, 'no error') || ' / ' || s end;

  -- setup: unlinked agents with recent jobs come first, only active trucks are offered
  v := public.hub_sm_setup();
  select coalesce(string_agg(e->>'id', ',' order by ord), '') into s
    from jsonb_array_elements(v->'agents') with ordinality as x(e, ord) where (e->>'id')::bigint between 900000000 and 900000999;
  res := res || case when s like '900000003,900000005,%' or s like '900000005,900000003,%'
    then 'PASS setup_unlinked_first' else 'FAIL setup_unlinked_first ' || s end;
  select (e->>'jobs_30d')::int into n from jsonb_array_elements(v->'agents') e where (e->>'id')::bigint = 900000003;
  res := res || case when n = 1 then 'PASS setup_jobs_30d' else 'FAIL setup_jobs_30d ' || coalesce(n::text, 'null') end;
  res := res || case when v->'trucks' = '["ZZ Truck 1"]'::jsonb and v->>'owner' = o::text
    and (v->'access'->'users') @> to_jsonb(array[t::text]) and jsonb_typeof(v->'runs') = 'array'
    and exists (select 1 from jsonb_array_elements(v->'staff') e where e->>'name' = 'ZZ Test Tech')
    and not exists (select 1 from jsonb_array_elements(v->'staff') e where e->>'name' = 'ZZ Test Gone')
    then 'PASS setup_shape' else 'FAIL setup_shape ' || v::text end;

  -- agent_set
  perform public.hub_sm_agent_set(900000003, 'truck', t, '  ZZ Truck 3 ');
  select (kind = 'truck' and truck = 'ZZ Truck 3' and user_id is null) into ok from public.hub_sm_agents where id = 900000003;
  r := ok;
  perform public.hub_sm_agent_set(900000003, 'person', t, 'ZZ Truck 3');
  select (kind = 'person' and truck is null and user_id = t) into ok from public.hub_sm_agents where id = 900000003;
  r := r and ok;
  perform public.hub_sm_agent_set(900000003, 'calendar', t, 'ZZ Truck 3');
  select (kind = 'calendar' and truck is null and user_id is null) into ok from public.hub_sm_agents where id = 900000003;
  res := res || case when r and ok then 'PASS agent_set_links' else 'FAIL agent_set_links' end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  msg := null;
  begin perform public.hub_sm_agent_set(900000003, 'unknown', null, null); exception when others then msg := sqlerrm; end;
  res := res || case when msg is not null then 'PASS agent_set_guarded' else 'FAIL agent_set_guarded' end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);

  -- home_truck_must_be_truck
  msg := null;
  begin perform public.hub_sm_home_set(t, 900000005); exception when others then msg := sqlerrm; end;
  res := res || case when msg = 'Pick a truck.' then 'PASS home_truck_must_be_truck' else 'FAIL home_truck_must_be_truck ' || coalesce(msg, 'no error') end;
  perform public.hub_sm_home_set(t, 900000007);
  select (agent_id = 900000007) into ok from public.hub_sm_home_trucks where user_id = t;
  perform public.hub_sm_home_set(t, null);
  res := res || case when ok and not exists (select 1 from public.hub_sm_home_trucks where user_id = t)
    then 'PASS home_set_and_clear' else 'FAIL home_set_and_clear' end;

  -- access_set_owner_only
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  msg := null;
  begin perform public.hub_sm_access_set(array[b], true); exception when others then msg := sqlerrm; end;
  res := res || case when msg = 'Only the owner can change who sees ServiceMinder.' then 'PASS access_set_owner_only'
    else 'FAIL access_set_owner_only ' || coalesce(msg, 'no error') end;

  -- access_set_keeps_owner: the list given leaves the owner out, the owner stays; everyone switch follows p_everyone
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform public.hub_sm_access_set(array[t], true);
  res := res || case when exists (select 1 from hub_private.sm_access where user_id = o)
    and exists (select 1 from hub_private.sm_access where user_id = t)
    and not exists (select 1 from hub_private.sm_access where user_id = b)
    and hub_private.setting('sm_everyone') = '1' then 'PASS access_set_keeps_owner' else 'FAIL access_set_keeps_owner' end;
  perform public.hub_sm_access_set(array[]::uuid[], false);
  res := res || case when (select count(*) from hub_private.sm_access) = 1 and hub_private.setting('sm_everyone') = ''
    then 'PASS access_set_empty_keeps_owner' else 'FAIL access_set_empty_keeps_owner' end;

  -- anon_cannot_execute
  foreach tn in array array['hub_sm_jobs', 'hub_sm_can'] loop
    ok := false;
    begin
      execute 'set local role anon';
      if tn = 'hub_sm_jobs' then perform public.hub_sm_jobs(current_date, current_date);
      else perform public.hub_sm_can(); end if;
    exception when insufficient_privilege then ok := true; when others then ok := false;
    end;
    execute 'reset role';
    res := res || case when ok then 'PASS anon_cannot_execute ' || tn else 'FAIL anon_cannot_execute ' || tn end;
  end loop;
  -- anon_cannot_execute, every public.hub_sm_* function (found by name, so new ones are covered too)
  n := 0;
  for tn in select p.oid::regprocedure::text from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
             where ns.nspname = 'public' and p.proname like 'hub\_sm\_%' order by 1 loop
    n := n + 1;
    res := res || case when not has_function_privilege('anon', tn::regprocedure, 'execute')
      then 'PASS anon_cannot_execute ' || tn else 'FAIL anon_cannot_execute ' || tn end;
  end loop;
  res := res || case when n >= 10 then 'PASS anon_cannot_execute found ' || n || ' functions' else 'FAIL anon_cannot_execute found only ' || n end;


  -- ===== Task 3: sync functions, schedule, and fixes carried from Task 2 =====
  delete from hub_private.sm_runs;
  sec := hub_private.setting('sm_sync_auth');

  -- fix 1: a home truck row is honored only while its agent is a truck
  insert into hub_private.sm_access (user_id) values (b), (t), (f) on conflict do nothing;  -- the access tests above left only the owner
  insert into public.hub_sm_home_trucks (user_id, agent_id) values (f, 900000002), (t, 900000002);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  v := public.hub_sm_me();
  res := res || case when v->>'linked' = 'true' and v->>'truck' = 'ZZ Truck 1' then 'PASS home_truck_me_while_truck' else 'FAIL home_truck_me_while_truck ' || v::text end;
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  select coalesce(string_agg(e->>'id', ',' order by (e->>'id')::bigint), '') into s
    from jsonb_array_elements(public.hub_sm_jobs(d0, d0 + 14)) e where (e->>'id')::bigint between 910000000 and 910000999;
  res := res || case when s = '910000001,910000002,910000004' then 'PASS home_truck_jobs_while_truck' else 'FAIL home_truck_jobs_while_truck ' || s end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform public.hub_sm_agent_set(900000002, 'calendar', null, null);
  res := res || case when not exists (select 1 from public.hub_sm_home_trucks where agent_id = 900000002)
    then 'PASS agent_set_clears_home_trucks' else 'FAIL agent_set_clears_home_trucks' end;
  insert into public.hub_sm_home_trucks (user_id, agent_id) values (f, 900000002), (t, 900000002);  -- stale rows
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  v := public.hub_sm_me();
  res := res || case when v->>'linked' = 'false' and v->>'truck' = '' then 'PASS stale_home_truck_me' else 'FAIL stale_home_truck_me ' || v::text end;
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  select coalesce(string_agg(e->>'id', ',' order by (e->>'id')::bigint), '') into s
    from jsonb_array_elements(public.hub_sm_jobs(d0, d0 + 14)) e where (e->>'id')::bigint between 910000000 and 910000999;
  res := res || case when s = '910000001' then 'PASS stale_home_truck_jobs' else 'FAIL stale_home_truck_jobs ' || s end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);

  -- fix 2: running uses a 10 minute cutoff
  insert into hub_private.sm_runs (started_at, kind) values (now() - interval '12 minutes', 'incremental');
  res := res || case when (public.hub_sm_setup()->>'running') = 'false' then 'PASS setup_running_cutoff_old' else 'FAIL setup_running_cutoff_old' end;
  delete from hub_private.sm_runs;
  insert into hub_private.sm_runs (started_at, kind) values (now() - interval '8 minutes', 'incremental');
  res := res || case when (public.hub_sm_setup()->>'running') = 'true' then 'PASS setup_running_cutoff_recent' else 'FAIL setup_running_cutoff_recent' end;
  delete from hub_private.sm_runs;

  -- fix 3: trucks fall back to Truck 1-5 plus profile trucks when there is no fleet row (or it yields none)
  res := res || case when public.hub_sm_setup()->'trucks' = '["ZZ Truck 1"]'::jsonb then 'PASS trucks_from_fleet_row' else 'FAIL trucks_from_fleet_row' end;
  insert into public.hub_profiles (id, data) values
    ('zz-sm-prof-1', '{"truck":" Zz Truck Prof "}'::jsonb), ('zz-sm-prof-2', '{"truck":"zz truck prof"}'::jsonb),
    ('zz-sm-prof-3', '{"truck":"  "}'::jsonb), ('zz-sm-prof-4', '{"truck":"Truck 2"}'::jsonb), ('zz-sm-prof-5', '{}'::jsonb);
  foreach tn in array array['missing', 'empty', 'inactive'] loop
    if tn = 'missing' then delete from public.hub_content where id = 'truck.fleet';
    else insert into public.hub_content (id, data) values ('truck.fleet',
           case when tn = 'empty' then '{}'::jsonb else '{"trucks":[{"name":"Zz Off","active":false}]}'::jsonb end)
         on conflict (id) do update set data = excluded.data; end if;
    v := public.hub_sm_setup()->'trucks';
    select count(*) into n from jsonb_array_elements_text(v) e;
    res := res || case when v @> '["Truck 1","Truck 2","Truck 3","Truck 4","Truck 5"]'::jsonb
      and (select count(*) from jsonb_array_elements_text(v) e where lower(e) = 'zz truck prof') = 1
      and v @> '["Zz Truck Prof"]'::jsonb and not v @> '[""]'::jsonb and not v @> '["Zz Off"]'::jsonb
      and (select count(distinct e) from jsonb_array_elements_text(v) e) = n
      and v = (select jsonb_agg(e order by e collate "C") from jsonb_array_elements_text(v) e)
      then 'PASS trucks_fallback ' || tn else 'FAIL trucks_fallback ' || tn || ' ' || v::text end;
  end loop;

  -- setup homes lists only rows whose agent is a truck (the stale rows from above point at a calendar agent)
  update public.hub_sm_home_trucks set agent_id = 900000007 where user_id = t;
  v := public.hub_sm_setup()->'homes';
  res := res || case when v @> jsonb_build_array(jsonb_build_object('user_id', t, 'agent_id', 900000007))
    and not exists (select 1 from jsonb_array_elements(v) e where (e->>'agent_id')::bigint = 900000002)
    then 'PASS setup_homes_trucks_only' else 'FAIL setup_homes_trucks_only ' || v::text end;

  -- begin: who may start a run
  w := public.hub_sm_srv_begin('incremental', 'not-the-secret', null);
  res := res || case when w = '{"denied": true}'::jsonb then 'PASS begin_denies_wrong_secret' else 'FAIL begin_denies_wrong_secret ' || w::text end;
  w := public.hub_sm_srv_begin('incremental', null, null);
  res := res || case when w = '{"denied": true}'::jsonb then 'PASS begin_denies_null_secret' else 'FAIL begin_denies_null_secret ' || w::text end;
  w := public.hub_sm_srv_begin('manual', 'not-the-secret', m);   -- manager: not an admin
  res := res || case when w = '{"denied": true}'::jsonb then 'PASS begin_denies_manager' else 'FAIL begin_denies_manager ' || w::text end;
  w := public.hub_sm_srv_begin('manual', 'not-the-secret', a);   -- admin, but not on the list
  res := res || case when w = '{"denied": true}'::jsonb then 'PASS begin_denies_admin_off_list' else 'FAIL begin_denies_admin_off_list ' || w::text end;
  w := public.hub_sm_srv_begin('full', 'not-the-secret', b);     -- admin on the list: allowed, kind forced to manual
  select kind into s from hub_private.sm_runs where id = (w->>'run_id')::bigint;
  res := res || case when w ? 'run_id' and s = 'manual' then 'PASS begin_admin_on_list_manual' else 'FAIL begin_admin_on_list_manual ' || w::text || coalesce(s, '') end;
  perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, '{}');

  -- begin: dates, overlap and the running guard (no ok run yet: updated_from is null)
  delete from hub_private.sm_runs;
  w := public.hub_sm_srv_begin('incremental', sec, null);
  res := res || case when w->>'from_date' = (d0 - 90)::text and w->>'through_date' = (d0 + 90)::text and w->'updated_from' = 'null'::jsonb
    and w->>'run_id' is not null then 'PASS begin_dates_no_ok_run' else 'FAIL begin_dates_no_ok_run ' || w::text end;
  rid := (w->>'run_id')::bigint;
  w := public.hub_sm_srv_begin('incremental', sec, null);
  res := res || case when w = '{"skip": "running"}'::jsonb then 'PASS begin_skips_when_running' else 'FAIL begin_skips_when_running ' || w::text end;
  update hub_private.sm_runs set started_at = now() - interval '11 minutes' where id = rid;
  w := public.hub_sm_srv_begin('incremental', sec, null);
  res := res || case when w ? 'run_id' then 'PASS begin_ignores_stale_unfinished' else 'FAIL begin_ignores_stale_unfinished ' || w::text end;
  delete from hub_private.sm_runs;
  insert into hub_private.sm_runs (started_at, finished_at, kind, ok) values
    ('2026-12-01 15:00:00+00', '2026-12-01 15:01:00+00', 'incremental', true),
    ('2026-12-02 15:00:00+00', '2026-12-02 15:01:00+00', 'incremental', false);
  w := public.hub_sm_srv_begin('incremental', sec, null);
  res := res || case when w->>'updated_from' = '2026-12-01 09:50:00' then 'PASS begin_incremental_overlap' else 'FAIL begin_incremental_overlap ' || w::text end;
  perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, '{}');
  w := public.hub_sm_srv_begin('full', sec, null);
  res := res || case when w->'updated_from' = 'null'::jsonb and w ? 'run_id' then 'PASS begin_full_no_updated_from' else 'FAIL begin_full_no_updated_from ' || w::text end;
  perform public.hub_sm_srv_finish((w->>'run_id')::bigint, false, 'x', '{}');

  -- apply: upsert, idempotence, local time to UTC, customer kept on null, agent guess made once
  delete from hub_private.sm_runs;
  w := public.hub_sm_srv_begin('incremental', sec, null);
  rid := (w->>'run_id')::bigint;
  n := public.hub_sm_srv_apply(rid, jsonb_build_array(
    jsonb_build_object('id', 920000001, 'contact_id', 1, 'service_id', 2, 'service', 'Zz Service', 'status', 1,
      'start_local', '2027-03-13 23:30:00', 'duration_min', 60, 'total', 123.45, 'lines', '[{"name":"Zz Part","price":9}]'::jsonb,
      'agents', jsonb_build_array(jsonb_build_object('id', 920900001, 'name', ' Zz Truck 9 '),
                                  jsonb_build_object('id', 920900002, 'name', 'Zz Person Nine')),
      'cust', jsonb_build_object('name', 'Zz Customer', 'street', '1 Zz St', 'city', 'Zzville', 'zip', '00000', 'phone', '555-0199'),
      'proposal_id', 7, 'rework_of', null),
    jsonb_build_object('id', 920000002, 'service', 'Zz Service', 'status', 1, 'start_local', '2027-03-14 23:30:00',
      'duration_min', 30, 'total', 10, 'lines', '[]'::jsonb, 'agents', '[]'::jsonb, 'cust', null)));
  res := res || case when n = 2 and (select upserted from hub_private.sm_runs where id = rid) = 2 then 'PASS apply_returns_count' else 'FAIL apply_returns_count ' || n::text end;
  perform public.hub_sm_srv_apply(rid, jsonb_build_array(jsonb_build_object('id', 920000001, 'service', 'Zz Service', 'status', 1,
      'start_local', '2027-03-13 23:30:00', 'duration_min', 60, 'total', 123.45, 'lines', '[]'::jsonb,
      'agents', jsonb_build_array(jsonb_build_object('id', 920900001, 'name', ' Zz Truck 9 ')), 'cust', null)));
  res := res || case when (select count(*) from public.hub_sm_jobs where id = 920000001) = 1
    and (select count(*) from public.hub_sm_agents where id in (920900001, 920900002)) = 2
    then 'PASS apply_upserts_and_trims_nothing_twice' else 'FAIL apply_upserts_and_trims_nothing_twice' end;
  res := res || case when (select start_at from public.hub_sm_jobs where id = 920000001) = '2027-03-14 04:30:00+00'::timestamptz
    and (select start_at from public.hub_sm_jobs where id = 920000002) = '2027-03-15 03:30:00+00'::timestamptz
    then 'PASS late_night_job_right_day' else 'FAIL late_night_job_right_day' end;
  res := res || case when exists (select 1 from public.hub_sm_jobs where id = 920000001 and cust_name = 'Zz Customer'
      and cust_phone = '555-0199' and agent_ids = array[920900001]::bigint[] and not removed and total = 123.45)
    then 'PASS apply_null_cust_keeps_customer' else 'FAIL apply_null_cust_keeps_customer' end;
  res := res || case when (select kind from public.hub_sm_agents where id = 920900001) = 'truck'
    and (select name from public.hub_sm_agents where id = 920900001) = 'Zz Truck 9'
    and (select kind from public.hub_sm_agents where id = 920900002) = 'unknown' then 'PASS agent_guess_truck_and_unknown' else 'FAIL agent_guess_truck_and_unknown' end;
  perform public.hub_sm_agent_set(920900001, 'calendar', null, null);
  perform public.hub_sm_srv_apply(rid, jsonb_build_array(jsonb_build_object('id', 920000001, 'service', 'Zz Service', 'status', 1,
      'start_local', '2027-03-13 23:30:00', 'agents', jsonb_build_array(jsonb_build_object('id', 920900001, 'name', 'Zz Truck 9 Renamed')), 'cust', null)));
  res := res || case when (select kind from public.hub_sm_agents where id = 920900001) = 'calendar'
    and (select name from public.hub_sm_agents where id = 920900001) = 'Zz Truck 9 Renamed' then 'PASS agent_guess_once' else 'FAIL agent_guess_once' end;

  -- finish: removal only after a good full run
  perform public.hub_sm_srv_finish(rid, true, null, '{}');
  select count(*) into base_removed from public.hub_sm_jobs where removed;
  insert into public.hub_sm_jobs (id, service, status, start_at) values
    (920000011, 'Zz Seen', 1, ((d0 + 5)::timestamp + time '12:00') at time zone 'America/New_York'),
    (920000012, 'Zz Unseen', 1, ((d0 + 6)::timestamp + time '12:00') at time zone 'America/New_York'),
    (920000013, 'Zz Outside', 1, ((d0 + 200)::timestamp + time '12:00') at time zone 'America/New_York');
  -- incremental never removes
  w := public.hub_sm_srv_begin('incremental', sec, null);
  perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, array[920000011]::bigint[]);
  res := res || case when (select count(*) from public.hub_sm_jobs where removed) = base_removed then 'PASS incremental_never_removes' else 'FAIL incremental_never_removes' end;
  -- failed full run removes nothing
  w := public.hub_sm_srv_begin('full', sec, null);
  v := public.hub_sm_srv_finish((w->>'run_id')::bigint, false, repeat('e', 400), array[920000011]::bigint[]);
  res := res || case when (select count(*) from public.hub_sm_jobs where removed) = base_removed
    and (select q.ok is false and length(q.error) = 300 and q.finished_at is not null from hub_private.sm_runs q where q.id = (w->>'run_id')::bigint)
    then 'PASS failed_full_run_removes_nothing' else 'FAIL failed_full_run_removes_nothing' end;
  -- a second finish on a closed run raises and changes nothing (even a good one after a failed full run)
  msg := null;
  begin perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, '{}'::bigint[]); exception when others then msg := sqlerrm; end;
  res := res || case when msg = 'No such open run.' and (select count(*) from public.hub_sm_jobs where removed) = base_removed
    and (select q.ok is false and q.removed = 0 from hub_private.sm_runs q where q.id = (w->>'run_id')::bigint)
    then 'PASS finish_refuses_closed_run' else 'FAIL finish_refuses_closed_run ' || coalesce(msg, 'no error') end;
  -- good full run
  -- (every other stored job counts as seen, so the removal cap below cannot stop this small removal)
  w := public.hub_sm_srv_begin('full', sec, null);
  v := public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null,
    array(select id from public.hub_sm_jobs where not removed and id <> 920000012));
  res := res || case when exists (select 1 from public.hub_sm_jobs where id = 920000012 and removed)
    and exists (select 1 from public.hub_sm_jobs where id = 920000011 and not removed)
    and exists (select 1 from public.hub_sm_jobs where id = 920000013 and not removed)
    and (v->>'removed')::int >= 1 and v ? 'upserted'
    and (select removed from hub_private.sm_runs where id = (w->>'run_id')::bigint) = (v->>'removed')::int
    then 'PASS full_run_marks_removed' else 'FAIL full_run_marks_removed ' || v::text end;
  -- a seen job comes back
  w := public.hub_sm_srv_begin('incremental', sec, null);
  perform public.hub_sm_srv_apply((w->>'run_id')::bigint, jsonb_build_array(jsonb_build_object('id', 920000012, 'service', 'Zz Unseen',
      'status', 1, 'start_local', (d0 + 6)::text || ' 12:00:00', 'agents', '[]'::jsonb, 'cust', null)));
  res := res || case when exists (select 1 from public.hub_sm_jobs where id = 920000012 and not removed) then 'PASS apply_restores_removed' else 'FAIL apply_restores_removed' end;
  perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, '{}');

  -- clients and anon cannot run the sync functions
  foreach tn in array array['authenticated', 'anon'] loop
    ok := false;
    begin
      execute format('set local role %I', tn);
      perform public.hub_sm_srv_begin('incremental', sec, null);
    exception when insufficient_privilege then ok := true; when others then ok := false;
    end;
    execute 'reset role';
    res := res || case when ok then 'PASS srv_begin_not_granted ' || tn else 'FAIL srv_begin_not_granted ' || tn end;
  end loop;

  -- function privileges
  foreach tn in array array['anon', 'authenticated'] loop
    res := res || case when not has_function_privilege(tn, 'public.hub_sm_srv_begin(text,text,uuid)', 'execute')
      and not has_function_privilege(tn, 'public.hub_sm_srv_apply(bigint,jsonb)', 'execute')
      and not has_function_privilege(tn, 'public.hub_sm_srv_finish(bigint,boolean,text,bigint[])', 'execute')
      then 'PASS srv_functions_not_granted ' || tn else 'FAIL srv_functions_not_granted ' || tn end;
  end loop;
  foreach tn in array array['anon', 'authenticated', 'service_role'] loop
    res := res || case when not has_function_privilege(tn, 'hub_private.sm_tick(timestamptz)', 'execute')
      and not has_function_privilege(tn, 'hub_private.sm_nightly()', 'execute')
      then 'PASS private_sm_functions_not_granted ' || tn else 'FAIL private_sm_functions_not_granted ' || tn end;
  end loop;

  -- tick_timeout: the post waits long enough for a full sync, and the privileges survived the redefinition
  res := res || case when pg_get_functiondef('hub_private.sm_tick(timestamptz)'::regprocedure) ilike '%timeout_milliseconds%'
    and not has_function_privilege('anon', 'hub_private.sm_tick(timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'hub_private.sm_tick(timestamptz)', 'execute')
    and not has_function_privilege('service_role', 'hub_private.sm_tick(timestamptz)', 'execute')
    then 'PASS tick_timeout' else 'FAIL tick_timeout' end;

  -- tick_kinds (sm_sync_url empty: nothing is posted)
  insert into hub_private.settings (key, value) values ('sm_sync_url', '') on conflict (key) do update set value = '';
  s := hub_private.sm_tick('2027-03-16 10:20:00-04'::timestamptz)   -- Tuesday
    || ',' || hub_private.sm_tick('2027-03-21 10:20:00-04'::timestamptz)   -- Sunday
    || ',' || hub_private.sm_tick('2027-03-17 02:00:00-04'::timestamptz)   -- Wednesday 2:00
    || ',' || hub_private.sm_tick('2027-03-21 02:10:00-04'::timestamptz)   -- Sunday 2:10
    || ',' || hub_private.sm_tick('2027-03-16 20:20:00-04'::timestamptz)   -- Tuesday 8:20 PM
    || ',' || hub_private.sm_tick('2027-03-16 20:00:00-04'::timestamptz)   -- Tuesday 8:00 PM
    || ',' || hub_private.sm_tick('2027-03-16 05:40:00-04'::timestamptz)   -- Tuesday 5:40 AM
    || ',' || hub_private.sm_tick('2027-03-20 06:00:00-04'::timestamptz)   -- Saturday 6:00 AM
    || ',' || hub_private.sm_tick('2027-03-16 02:20:00-04'::timestamptz);  -- 2:20 is past the full window
  res := res || case when s = 'incremental,none,full,full,none,incremental,none,incremental,none' then 'PASS tick_kinds' else 'FAIL tick_kinds ' || s end;

  -- schedule
  res := res || case when exists (select 1 from cron.job where jobname = 'hub-sm-tick' and schedule = '*/20 * * * *' and command ilike '%hub_private.sm_tick()%')
    and exists (select 1 from cron.job where jobname = 'hub-sm-nightly' and schedule = '41 7 * * *' and command ilike '%hub_private.sm_nightly()%')
    then 'PASS cron_jobs_scheduled' else 'FAIL cron_jobs_scheduled' end;

  -- nightly
  delete from hub_private.sm_runs;
  insert into hub_private.sm_runs (started_at, finished_at, kind, ok) values
    (now() - interval '40 days', now() - interval '40 days', 'full', true), (now() - interval '2 days', now() - interval '2 days', 'incremental', true);
  insert into public.hub_sm_jobs (id, service, status, start_at, cust_phone) values
    (920000021, 'Zz Old', 1, now() - interval '100 days', '555-0100'),
    (920000022, 'Zz Recent', 1, now() - interval '10 days', '555-0101');
  perform hub_private.sm_nightly();
  res := res || case when (select cust_phone from public.hub_sm_jobs where id = 920000021) = ''
    and (select cust_phone from public.hub_sm_jobs where id = 920000022) = '555-0101'
    and (select count(*) from hub_private.sm_runs) = 1 then 'PASS nightly_blanks_old_phones' else 'FAIL nightly_blanks_old_phones' end;


  -- ===== Final review fixes: removal cap and agent id 0 =====
  -- too_many_missing_skips_removal: a good full run that would remove more than 25 percent (and more than 20) of the
  -- stored jobs in its window removes nothing, and the run is recorded as not ok with the reason.
  insert into public.hub_sm_jobs (id, service, status, start_at)
  select 920000100 + g, 'Zz Cap', 1, ((d0 + 3)::timestamp + time '10:00') at time zone 'America/New_York' from generate_series(1, 30) g;
  select count(*) into base_removed from public.hub_sm_jobs where removed;
  w := public.hub_sm_srv_begin('full', sec, null);
  v := public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, array[920000101]::bigint[]);
  res := res || case when (v->>'skipped')::boolean and (v->>'removed')::int = 0
    and (select count(*) from public.hub_sm_jobs where removed) = base_removed
    and (select q.ok is false and q.removed = 0 and q.error = 'Removal skipped: too many jobs missing from ServiceMinder reply.'
           and q.finished_at is not null from hub_private.sm_runs q where q.id = (w->>'run_id')::bigint)
    then 'PASS too_many_missing_skips_removal' else 'FAIL too_many_missing_skips_removal ' || v::text end;
  -- the skipped run is closed: finishing it again still raises
  msg := null;
  begin perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, '{}'::bigint[]); exception when others then msg := sqlerrm; end;
  res := res || case when msg = 'No such open run.' and (select count(*) from public.hub_sm_jobs where removed) = base_removed
    then 'PASS skipped_run_cannot_finish_again' else 'FAIL skipped_run_cannot_finish_again ' || coalesce(msg, 'no error') end;
  -- small_removal_still_works: one missing job is removed by a good full run
  w := public.hub_sm_srv_begin('full', sec, null);
  v := public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null,
    array(select id from public.hub_sm_jobs where not removed and id <> 920000130));
  res := res || case when (v->>'removed')::int = 1 and not (v ? 'skipped')
    and exists (select 1 from public.hub_sm_jobs where id = 920000130 and removed)
    and (select q.ok and q.removed = 1 from hub_private.sm_runs q where q.id = (w->>'run_id')::bigint)
    then 'PASS small_removal_still_works' else 'FAIL small_removal_still_works ' || v::text end;
  -- agent_id_zero_not_stored: agent IDs of 0 or below are neither stored nor put on the job
  w := public.hub_sm_srv_begin('incremental', sec, null);
  perform public.hub_sm_srv_apply((w->>'run_id')::bigint, jsonb_build_array(jsonb_build_object('id', 920000201, 'service', 'Zz Agentless',
      'status', 1, 'start_local', (d0 + 2)::text || ' 09:00:00', 'cust', null,
      'agents', jsonb_build_array(jsonb_build_object('id', 0, 'name', ''), jsonb_build_object('id', -5, 'name', 'Zz Ghost'),
                                  jsonb_build_object('id', 920900003, 'name', 'Zz Tech Three')))));
  res := res || case when not exists (select 1 from public.hub_sm_agents where id in (0, -5))
    and exists (select 1 from public.hub_sm_agents where id = 920900003)
    and (select agent_ids from public.hub_sm_jobs where id = 920000201) = array[920900003]::bigint[]
    then 'PASS agent_id_zero_not_stored' else 'FAIL agent_id_zero_not_stored' end;
  perform public.hub_sm_srv_finish((w->>'run_id')::bigint, true, null, '{}');

  -- descriptions and notes (20261215100000_sm_notes.sql)
  w := public.hub_sm_srv_begin('incremental', sec, null); rid := (w->>'run_id')::bigint;
  v := jsonb_build_object('id', 920000301, 'service', 'Zz Notes', 'status', 1, 'start_local', (d0 + 1)::text || ' 09:00:00',
      'cust', null, 'proposal_id', 930000001, 'root_proposal_id', 930000002, 'agents', '[]'::jsonb,
      'lines', jsonb_build_array(jsonb_build_object('id', 940000001, 'name', 'Zz Misc', 'price', 0),
                                 jsonb_build_object('id', 940000002, 'name', 'Zz Plain', 'price', 10)));
  perform public.hub_sm_srv_apply(rid, jsonb_build_array(v,
      v || jsonb_build_object('id', 920000302, 'status', 4), v || jsonb_build_object('id', 920000303, 'start_local', (d0 + 60)::text || ' 09:00:00'),
      v || jsonb_build_object('id', 920000304, 'start_local', (d0 - 1)::text || ' 09:00:00')));
  w := public.hub_sm_srv_notes_todo(rid, 200);
  res := res || case when exists (select 1 from jsonb_array_elements(w) e where (e->>'id')::bigint = 920000301
      and (e->>'proposal_id')::bigint = 930000001 and (e->>'root_proposal_id')::bigint = 930000002)
    then 'PASS notes_todo_lists_new_job' else 'FAIL notes_todo_lists_new_job' end;
  res := res || case when not exists (select 1 from jsonb_array_elements(w) e where (e->>'id')::bigint in (920000302, 920000303, 920000304))
    then 'PASS notes_todo_skips_canceled_far_and_past' else 'FAIL notes_todo_skips_canceled_far_and_past' end;
  res := res || case when (select (e.e->>'id')::bigint from jsonb_array_elements(w) with ordinality e(e, o) order by o limit 1)
      in (select j.id from public.hub_sm_jobs j where j.notes_at is null)
    then 'PASS notes_todo_unfetched_first' else 'FAIL notes_todo_unfetched_first' end;
  n := public.hub_sm_srv_notes_apply(rid, jsonb_build_array(jsonb_build_object('id', 920000301, 'notes', jsonb_build_object(
      'lines', jsonb_build_object('940000001', jsonb_build_object('desc', 'Zz snake the drain', 'notes', 'Zz line note')),
      'cust', 'Zz customer note', 'internal', jsonb_build_array('Zz internal note'))),
      jsonb_build_object('id', 920000302, 'notes', 'not an object')));
  res := res || case when n = 2 and (select notes from public.hub_sm_jobs where id = 920000302) = '{}'::jsonb
    then 'PASS notes_apply_stores' else 'FAIL notes_apply_stores ' || n end;
  res := res || case when not exists (select 1 from jsonb_array_elements(public.hub_sm_srv_notes_todo(rid, 200)) e where (e->>'id')::bigint = 920000301)
    then 'PASS notes_todo_drops_fetched_job' else 'FAIL notes_todo_drops_fetched_job' end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select e into w from jsonb_array_elements(public.hub_sm_jobs(d0, d0 + 2)) e where (e->>'id')::bigint = 920000301;
  res := res || case when w #>> '{lines,0,desc}' = 'Zz snake the drain' and w #>> '{lines,0,notes}' = 'Zz line note'
      and w #>> '{lines,0,name}' = 'Zz Misc' and not ((w #> '{lines,1}') ? 'desc') and not ((w #> '{lines,1}') ? 'notes')
      and (w #> '{lines,1}') ? 'price' and w->>'cust_notes' = 'Zz customer note' and w->'int_notes' = '["Zz internal note"]'::jsonb
    then 'PASS notes_on_job' else 'FAIL notes_on_job ' || coalesce(w::text, 'null') end;
  select e into w from jsonb_array_elements(public.hub_sm_jobs(d0 + 59, d0 + 61)) e where (e->>'id')::bigint = 920000303;
  res := res || case when w->>'cust_notes' = '' and w->'int_notes' = '[]'::jsonb and not ((w #> '{lines,0}') ? 'desc')
    then 'PASS notes_empty_until_fetched' else 'FAIL notes_empty_until_fetched ' || coalesce(w::text, 'null') end;
  perform public.hub_sm_srv_apply(rid, jsonb_build_array(v));
  res := res || case when (select notes_at is not null from public.hub_sm_jobs where id = 920000301)
    then 'PASS notes_kept_when_job_unchanged' else 'FAIL notes_kept_when_job_unchanged' end;
  perform public.hub_sm_srv_apply(rid, jsonb_build_array(v || jsonb_build_object('lines',
      jsonb_build_array(jsonb_build_object('id', 940000001, 'name', 'Zz Misc', 'price', 25)))));
  res := res || case when (select notes_at is null and notes->>'cust' = 'Zz customer note' from public.hub_sm_jobs where id = 920000301)
      and exists (select 1 from jsonb_array_elements(public.hub_sm_srv_notes_todo(rid, 200)) e where (e->>'id')::bigint = 920000301)
    then 'PASS notes_asked_again_when_lines_change' else 'FAIL notes_asked_again_when_lines_change' end;
  perform public.hub_sm_srv_apply(rid, jsonb_build_array((v - 'root_proposal_id') || jsonb_build_object('lines',
      jsonb_build_array(jsonb_build_object('id', 940000001, 'name', 'Zz Misc', 'price', 25)))));
  res := res || case when (select root_proposal_id from public.hub_sm_jobs where id = 920000301) = 930000002
    then 'PASS root_proposal_kept_when_missing' else 'FAIL root_proposal_kept_when_missing' end;
  foreach tn in array array['hub_sm_srv_notes_todo', 'hub_sm_srv_notes_apply'] loop
    ok := false;
    begin
      execute 'set local role authenticated';
      if tn = 'hub_sm_srv_notes_todo' then perform public.hub_sm_srv_notes_todo(rid, 5);
      else perform public.hub_sm_srv_notes_apply(rid, '[]'::jsonb); end if;
    exception when insufficient_privilege then ok := true; when others then ok := false;
    end;
    execute 'reset role';
    res := res || case when ok then 'PASS notes_functions_closed_to_clients ' || tn else 'FAIL notes_functions_closed_to_clients ' || tn end;
  end loop;
  perform public.hub_sm_srv_finish(rid, true, null, '{}');
  msg := null;
  begin perform public.hub_sm_srv_notes_todo(rid, 5); exception when others then msg := sqlerrm; end;
  res := res || case when msg = 'No such open run.' then 'PASS notes_need_open_run' else 'FAIL notes_need_open_run ' || coalesce(msg, 'null') end;
  update public.hub_sm_jobs set start_at = now() - interval '100 days' where id = 920000301;
  perform hub_private.sm_nightly();
  res := res || case when (select notes is null from public.hub_sm_jobs where id = 920000301)
    then 'PASS notes_dropped_after_90_days' else 'FAIL notes_dropped_after_90_days' end;

  -- more checks go here

  raise exception E'SMJOBS TEST REPORT\n%', array_to_string(res, E'\n');
end
$test$;
