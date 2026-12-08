-- Touch-ups hub database tests (docs/migrations/2026-12-08-touchup-problems.sql). Run the whole file as one statement
-- (Supabase MCP execute_sql). One DO block that always ends by raising, so everything rolls back. Made-up
-- @hero-hub.test users only; push sending is off for the duration. The final error message is the report.
do $test$
declare
  m uuid := '00000000-0000-4000-8000-0000000c0001';  -- fake manager
  t uuid := '00000000-0000-4000-8000-0000000c0002';  -- fake tech
  pid uuid; pid2 uuid; n int; res text[] := '{}'; d jsonb;
begin
  execute 'alter table public.hub_notifications disable trigger hub_push';
  insert into auth.users (id, email, aud, role) values
    (m, 'zz-tu-mgr@hero-hub.test', 'authenticated', 'authenticated'),
    (t, 'zz-tu-tech@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (m, 'zz-tu-mgr@hero-hub.test', 'ZZ Touchup Manager', 'manager', true),
    (t, 'zz-tu-tech@hero-hub.test', 'ZZ Touchup Tech', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;

  -- the manager logs two touch-ups (the page's existing insert, as the authenticated role under RLS)
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_callbacks (id, data) values
    ('zz-tu-1', jsonb_build_object('customer', 'ZZ One', 'address', '1 Test St', 'miss', jsonb_build_array('sills'), 'crew', jsonb_build_array(t::text), 'status', 'open', 'reported', '2026-12-01')),
    ('zz-tu-2', jsonb_build_object('customer', 'ZZ Two', 'address', '1 test st.', 'miss', jsonb_build_array('sills'), 'crew', jsonb_build_array(t::text), 'status', 'open', 'reported', '2026-12-03'));
  -- cost fields via the existing manager update
  update public.hub_callbacks set data = data || '{"costMin": 90, "costPeople": 2, "costRefund": 50}' where id = 'zz-tu-1';
  res := res || case when (select data ->> 'costMin' from public.hub_callbacks where id = 'zz-tu-1') = '90' then 'PASS manager saves cost fields' else 'FAIL cost fields' end;
  -- labor rate in app_settings (manager)
  insert into public.app_settings (key, value) values ('touchup_labor_rate', '{"rate": 35}')
    on conflict (key) do update set value = excluded.value;
  res := res || case when (select (value ->> 'rate')::numeric from public.app_settings where key = 'touchup_labor_rate') = 35 then 'PASS manager sets labor rate' else 'FAIL labor rate' end;

  -- create a problem and link both touch-ups
  pid := public.hub_touchup_problem_save(null, jsonb_build_object('title', 'ZZ sills on crew', 'cause', 'sills', 'scope_crew', 'durham',
    'why', 'Rushed end of day', 'fix', 'Sills line on the check', 'owner', m::text, 'status', 'measuring', 'fix_date', '2026-12-02',
    'review_date', '2027-01-13', 'link', jsonb_build_array('zz-tu-1', 'zz-tu-2')));
  res := res || case when (select owner_name from public.hub_touchup_problems where id = pid) = 'ZZ Touchup Manager'
      and (select count(*) from public.hub_callbacks where data ->> 'problemId' = pid::text) = 2
    then 'PASS create problem, owner name, 2 touch-ups linked' else 'FAIL create problem' end;
  -- update keeps the link, sets result
  perform public.hub_touchup_problem_save(pid, jsonb_build_object('title', 'ZZ sills on crew', 'cause', 'sills', 'status', 'worked', 'result_note', 'Down by half'));
  res := res || case when (select status || '/' || result_note from public.hub_touchup_problems where id = pid) = 'worked/Down by half'
    then 'PASS update result to worked' else 'FAIL update' end;
  -- bad input
  begin perform public.hub_touchup_problem_save(null, '{"title":""}'); res := res || 'FAIL empty title allowed'::text;
  exception when others then res := res || ('PASS empty title: ' || sqlerrm); end;
  begin perform public.hub_touchup_problem_save(null, '{"title":"x","status":"done"}'); res := res || 'FAIL bad status allowed'::text;
  exception when others then res := res || ('PASS bad status: ' || sqlerrm); end;
  begin perform public.hub_touchup_problem_save(null, '{"title":"x","cause":"windows"}'); res := res || 'FAIL bad cause allowed'::text;
  exception when others then res := res || ('PASS bad cause: ' || sqlerrm); end;
  begin perform public.hub_touchup_problem_save(null, jsonb_build_object('title', 'x', 'owner', gen_random_uuid()::text)); res := res || 'FAIL unknown owner allowed'::text;
  exception when others then res := res || ('PASS unknown owner: ' || sqlerrm); end;
  -- direct write to the table is refused even for a manager
  begin insert into public.hub_touchup_problems (title) values ('direct'); res := res || 'FAIL direct insert allowed'::text;
  exception when others then res := res || ('PASS direct insert refused: ' || sqlerrm); end;

  -- the tech: reads problems, can't write them, can't touch the rate
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  select count(*) into n from public.hub_touchup_problems where id = pid;
  res := res || case when n = 1 then 'PASS tech reads problems' else 'FAIL tech read' end;
  begin perform public.hub_touchup_problem_save(null, '{"title":"tech"}'); res := res || 'FAIL tech created problem'::text;
  exception when others then res := res || ('PASS tech create refused: ' || sqlerrm); end;
  begin perform public.hub_touchup_problem_delete(pid); res := res || 'FAIL tech deleted problem'::text;
  exception when others then res := res || ('PASS tech delete refused: ' || sqlerrm); end;
  begin update public.hub_touchup_problems set status = 'worked' where id = pid; get diagnostics n = row_count; res := res || ('FAIL tech direct update ran, rows ' || n);
  exception when others then res := res || ('PASS tech direct update refused: ' || sqlerrm); end;
  update public.app_settings set value = '{"rate": 1}' where key = 'touchup_labor_rate'; get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS tech cannot change labor rate' else 'FAIL tech changed rate' end;
  update public.hub_callbacks set data = data || '{"costRefund": 0}' where id = 'zz-tu-1'; get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS tech cannot change cost' else 'FAIL tech changed cost' end;

  -- anon can't call the RPCs
  execute 'reset role';
  res := res || case when not has_function_privilege('anon', 'public.hub_touchup_problem_save(uuid, jsonb)', 'execute')
      and not has_function_privilege('anon', 'public.hub_touchup_problem_delete(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.hub_touchup_problem_save(uuid, jsonb)', 'execute')
      and not has_table_privilege('anon', 'public.hub_touchup_problems', 'select')
    then 'PASS grants: authenticated only' else 'FAIL grants' end;

  -- the manager deletes: links cleared
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.hub_touchup_problem_delete(pid);
  res := res || case when not exists (select 1 from public.hub_touchup_problems where id = pid)
      and not exists (select 1 from public.hub_callbacks where id in ('zz-tu-1', 'zz-tu-2') and data ? 'problemId')
    then 'PASS delete clears links' else 'FAIL delete' end;
  execute 'reset role';

  raise exception E'TEST REPORT (rolled back)\n%', array_to_string(res, E'\n');
end $test$;
