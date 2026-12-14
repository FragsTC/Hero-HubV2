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

  -- more checks go here

  raise exception E'SMJOBS TEST REPORT\n%', array_to_string(res, E'\n');
end
$test$;
