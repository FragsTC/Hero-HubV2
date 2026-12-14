-- ServiceMinder jobs database tests. Run the whole file as one statement (Supabase MCP execute_sql).
-- Everything happens inside one DO block that always ends by raising, so the transaction rolls back and nothing is
-- left behind. Uses made-up auth users / staff only. The final error message is the report: one PASS/FAIL line per check.
-- Later tasks append their checks at the marker near the end ("-- more checks go here").
do $test$
declare
  a uuid := '00000000-0000-4000-8000-0000000b0001';  -- fake admin, not on the pilot list
  f uuid := '00000000-0000-4000-8000-0000000b0002';  -- fake field user
  x uuid := '00000000-0000-4000-8000-0000000b0003';  -- fake inactive staff
  res text[] := '{}'; r boolean; t text; ok boolean;
  old_every text; old_owner text;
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
  foreach t in array array['hub_sm_jobs', 'hub_sm_agents', 'hub_sm_home_trucks'] loop
    ok := false;
    begin
      execute 'set local role authenticated';
      execute format('select 1 from public.%I limit 1', t);
    exception when insufficient_privilege then ok := true; when others then ok := false;
    end;
    execute 'reset role';
    res := res || case when ok then 'PASS tables_have_no_client_grants ' || t else 'FAIL tables_have_no_client_grants ' || t end;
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

  -- more checks go here

  raise exception E'SMJOBS TEST REPORT\n%', array_to_string(res, E'\n');
end
$test$;
