-- Workspace projects and goals (docs/migrations/20261215170000_workspace_projects.sql).
-- Build: node tests/workspace/projects-db-build.js -> projects-db-test.run.sql. Run that file as one statement
-- (Supabase MCP execute_sql). It always ends by raising, so the migration and every row roll back.
-- Made-up @hero-hub.test users and a throwaway board only.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000f0101';  -- fake admin
  m1 uuid := '00000000-0000-4000-8000-0000000f0102';  -- fake manager one
  m2 uuid := '00000000-0000-4000-8000-0000000f0103';  -- fake manager two
  t  uuid := '00000000-0000-4000-8000-0000000f0104';  -- fake tech
  bd uuid; it uuid; pj uuid; g uuid; n int; ok boolean; v text; res text[] := '{}';
begin
  -- @@MIGRATION@@
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-pj-admin@hero-hub.test', 'authenticated', 'authenticated'),
    (m1, 'zz-pj-mgr1@hero-hub.test',  'authenticated', 'authenticated'),
    (m2, 'zz-pj-mgr2@hero-hub.test',  'authenticated', 'authenticated'),
    (t,  'zz-pj-tech@hero-hub.test',  'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-pj-admin@hero-hub.test', 'ZZ Pj Admin', 'admin', true),
    (m1, 'zz-pj-mgr1@hero-hub.test',  'ZZ Pj Mgr One', 'manager', true),
    (m2, 'zz-pj-mgr2@hero-hub.test',  'ZZ Pj Mgr Two', 'manager', true),
    (t,  'zz-pj-tech@hero-hub.test',  'ZZ Pj Tech', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;
  insert into public.hub_boards (owner, owner_name, name) values (m1, 'ZZ Mgr One', 'ZZ projects test') returning id into bd;
  insert into public.hub_board_items (board_id, title, created_by) values (bd, 'ZZ project item', m1) returning id into it;

  -- manager one: create, tag own item, read back
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  pj := public.hub_project_save(null, '  ZZ Spring HOA push ', null, array[m2], current_date + 30, null);
  select name into v from public.hub_projects where id = pj;
  res := res || case when v = 'ZZ Spring HOA push' then 'PASS manager creates a project (name trimmed, lead defaults to self)' else 'FAIL create: ' || coalesce(v, 'null') end;
  perform public.hub_board_set(it, 'project', to_jsonb(pj::text));
  select count(*) into n from public.hub_board_items where id = it and project_id = pj;
  res := res || case when n = 1 then 'PASS manager tags own task with the project' else 'FAIL tag' end;
  ok := false; begin perform public.hub_board_set(it, 'project', to_jsonb('not-a-uuid'::text)); exception when others then ok := true; end;
  res := res || case when ok then 'PASS a bad project id is refused' else 'FAIL bad id accepted' end;
  ok := false; begin insert into public.hub_projects (name) values ('ZZ direct'); exception when insufficient_privilege then ok := true; end;
  res := res || case when ok then 'PASS no direct table writes' else 'FAIL direct insert allowed' end;
  g := public.hub_goal_save(null, 'ZZ Revenue', current_date, 60000, 12500, '$');
  select count(*) into n from public.hub_goals where id = g and month = date_trunc('month', current_date)::date;
  res := res || case when n = 1 then 'PASS manager saves a goal for this month' else 'FAIL goal save' end;
  ok := false; begin perform public.hub_goal_save(null, 'ZZ Bad', current_date, 0, 0, null); exception when others then ok := true; end;
  res := res || case when ok then 'PASS a goal with target 0 is refused' else 'FAIL target 0 accepted' end;
  execute 'reset role';

  -- manager two: can read, cannot edit or delete m1's project, cannot tag m1's item
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.hub_projects where id = pj;
  res := res || case when n = 1 then 'PASS other manager reads the project' else 'FAIL read' end;
  ok := false; begin perform public.hub_project_save(pj, 'ZZ hijack', null, null, null, null); exception when others then ok := true; end;
  res := res || case when ok then 'PASS other manager cannot edit someone else''s project' else 'FAIL edit allowed' end;
  ok := false; begin perform public.hub_project_delete(pj); exception when others then ok := true; end;
  res := res || case when ok then 'PASS other manager cannot delete it' else 'FAIL delete allowed' end;
  ok := false; begin perform public.hub_board_set(it, 'project', 'null'::jsonb); exception when others then ok := true; end;
  res := res || case when ok then 'PASS other manager cannot retag someone else''s task' else 'FAIL retag allowed' end;
  execute 'reset role';

  -- tech: no read, no write
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.hub_projects;
  res := res || case when n = 0 then 'PASS tech sees no projects' else 'FAIL tech sees ' || n end;
  select count(*) into n from public.hub_goals;
  res := res || case when n = 0 then 'PASS tech sees no goals' else 'FAIL tech sees goals' end;
  ok := false; begin perform public.hub_project_save(null, 'ZZ tech', null, null, null, null); exception when others then ok := true; end;
  res := res || case when ok then 'PASS tech cannot create a project' else 'FAIL tech created' end;
  execute 'reset role';

  -- admin: can edit, archived project cannot take new tasks, delete clears the tag
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.hub_project_save(pj, 'ZZ Spring HOA push', m1, array[m2], null, 'archived');
  select status into v from public.hub_projects where id = pj;
  res := res || case when v = 'archived' then 'PASS admin edits any project' else 'FAIL admin edit' end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  ok := false; begin perform public.hub_board_set(it, 'project', to_jsonb(pj::text)); exception when others then ok := true; end;
  res := res || case when ok then 'PASS an archived project takes no new tasks' else 'FAIL archived accepted' end;
  perform public.hub_project_delete(pj);
  select count(*) into n from public.hub_board_items where id = it and project_id is null;
  res := res || case when n = 1 then 'PASS deleting a project keeps its tasks and clears the tag' else 'FAIL delete left tag' end;
  perform public.hub_board_set(it, 'title', to_jsonb('ZZ still edits'::text));
  select count(*) into n from public.hub_board_items where id = it and title = 'ZZ still edits';
  res := res || case when n = 1 then 'PASS other task fields still save' else 'FAIL title' end;
  execute 'reset role';

  raise exception E'REPORT (rolled back)\n%', array_to_string(res, E'\n');
end $test$;
