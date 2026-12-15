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
  execute $m0$create table if not exists public.hub_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  owner uuid not null default auth.uid(),
  members uuid[] not null default '{}',
  due date,
  status text not null default 'active' check (status in ('active', 'done', 'archived')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)$m0$;
  execute $m1$create index if not exists hub_projects_status on public.hub_projects (status)$m1$;
  execute $m2$alter table public.hub_board_items add column if not exists project_id uuid references public.hub_projects(id) on delete set null$m2$;
  execute $m3$create index if not exists hub_board_items_project on public.hub_board_items (project_id) where project_id is not null$m3$;
  execute $m4$create table if not exists public.hub_goals (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  month date not null check (extract(day from month) = 1),
  target numeric not null check (target > 0),
  current numeric not null default 0 check (current >= 0),
  unit text check (unit is null or char_length(unit) <= 12),
  source text not null default 'manual',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)$m4$;
  execute $m5$create index if not exists hub_goals_month on public.hub_goals (month)$m5$;
  execute $m6$alter table public.hub_projects enable row level security$m6$;
  execute $m7$alter table public.hub_goals enable row level security$m7$;
  execute $m8$drop policy if exists hub_projects_select on public.hub_projects$m8$;
  execute $m9$create policy hub_projects_select on public.hub_projects for select to authenticated using ((select public.hub_is_manager()))$m9$;
  execute $m10$drop policy if exists hub_goals_select on public.hub_goals$m10$;
  execute $m11$create policy hub_goals_select on public.hub_goals for select to authenticated using ((select public.hub_is_manager()))$m11$;
  execute $m12$revoke all on public.hub_projects, public.hub_goals from anon, authenticated$m12$;
  execute $m13$grant select on public.hub_projects, public.hub_goals to authenticated$m13$;
  execute $m14$create or replace function public.hub_project_save(p_id uuid, p_name text, p_owner uuid, p_members uuid[], p_due date, p_status text)
returns uuid language plpgsql security definer set search_path to '' as $fn$
declare me uuid := auth.uid(); p public.hub_projects; n text := trim(coalesce(p_name, '')); nid uuid;
begin
  if me is null or not public.hub_is_manager() then raise exception 'Projects are for the management team.'; end if;
  if char_length(n) < 1 then raise exception 'Give the project a name.'; end if;
  if char_length(n) > 80 then raise exception 'Keep the project name under 80 characters.'; end if;
  if coalesce(p_status, 'active') not in ('active', 'done', 'archived') then raise exception 'That status isn''t allowed.'; end if;
  if p_id is null then
    insert into public.hub_projects (name, owner, members, due, status, created_by)
    values (n, coalesce(p_owner, me), coalesce(p_members, '{}'), p_due, coalesce(p_status, 'active'), me)
    returning id into nid;
    return nid;
  end if;
  select * into p from public.hub_projects where id = p_id for update;
  if not found then raise exception 'That project doesn''t exist.'; end if;
  if p.owner is distinct from me and p.created_by is distinct from me and not public.hub_is_admin() then
    raise exception 'Only the project lead, whoever started it, or an admin can change this project.';
  end if;
  update public.hub_projects set name = n, owner = coalesce(p_owner, p.owner), members = coalesce(p_members, '{}'),
    due = p_due, status = coalesce(p_status, p.status), updated_at = now() where id = p_id;
  return p_id;
end $fn$$m14$;
  execute $m15$create or replace function public.hub_project_delete(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $fn$
declare me uuid := auth.uid(); p public.hub_projects;
begin
  if me is null or not public.hub_is_manager() then raise exception 'Projects are for the management team.'; end if;
  select * into p from public.hub_projects where id = p_id;
  if not found then return; end if;
  if p.owner is distinct from me and p.created_by is distinct from me and not public.hub_is_admin() then
    raise exception 'Only the project lead, whoever started it, or an admin can delete this project.';
  end if;
  delete from public.hub_projects where id = p_id;
end $fn$$m15$;
  execute $m16$create or replace function public.hub_goal_save(p_id uuid, p_title text, p_month date, p_target numeric, p_current numeric, p_unit text)
returns uuid language plpgsql security definer set search_path to '' as $fn$
declare me uuid := auth.uid(); t text := trim(coalesce(p_title, '')); m date := date_trunc('month', coalesce(p_month, current_date))::date; nid uuid;
begin
  if me is null or not public.hub_is_manager() then raise exception 'Goals are for the management team.'; end if;
  if char_length(t) < 1 then raise exception 'Give the goal a name.'; end if;
  if char_length(t) > 80 then raise exception 'Keep the goal name under 80 characters.'; end if;
  if p_target is null or p_target <= 0 then raise exception 'Set a target above zero.'; end if;
  if coalesce(p_current, 0) < 0 then raise exception 'Progress can''t be below zero.'; end if;
  if p_id is null then
    insert into public.hub_goals (title, month, target, current, unit, created_by)
    values (t, m, p_target, coalesce(p_current, 0), nullif(trim(p_unit), ''), me) returning id into nid;
    return nid;
  end if;
  update public.hub_goals set title = t, month = m, target = p_target, current = coalesce(p_current, 0),
    unit = nullif(trim(p_unit), ''), updated_at = now() where id = p_id;
  if not found then raise exception 'That goal doesn''t exist.'; end if;
  return p_id;
end $fn$$m16$;
  execute $m17$create or replace function public.hub_goal_delete(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $fn$
begin
  if auth.uid() is null or not public.hub_is_manager() then raise exception 'Goals are for the management team.'; end if;
  delete from public.hub_goals where id = p_id;
end $fn$$m17$;
  execute $m18$create or replace function public.hub_board_set(p_item uuid, p_field text, p_value jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
declare me uuid := auth.uid(); it public.hub_board_items; own uuid; arch boolean; c public.hub_board_columns; nv jsonb; t text; pid uuid;
begin
  if me is null or not public.hub_is_manager() then raise exception 'Boards are for the management team.'; end if;
  select * into it from public.hub_board_items where id = p_item for update;
  if not found then raise exception 'That item doesn''t exist.'; end if;
  select b.owner, b.archived into own, arch from public.hub_boards b where b.id = it.board_id;
  if arch then raise exception 'This board is archived.'; end if;
  if own is distinct from me and it.created_by is distinct from me then
    raise exception 'You''re not allowed to edit this item: it''s on someone else''s board and you didn''t send it.';
  end if;
  if p_field = 'title' then
    if p_value is null or jsonb_typeof(p_value) <> 'string' then raise exception 'Give the item a title.'; end if;
    t := trim(p_value #>> '{}');
    if char_length(t) < 1 then raise exception 'Give the item a title.'; end if;
    if char_length(t) > 200 then raise exception 'Keep the title under 200 characters.'; end if;
    update public.hub_board_items set title = t, updated_by = me where id = p_item;
    return;
  end if;
  if p_field = 'project' then
    if p_value is null or jsonb_typeof(p_value) = 'null' then
      update public.hub_board_items set project_id = null, updated_by = me where id = p_item;
      return;
    end if;
    if jsonb_typeof(p_value) <> 'string' then raise exception 'Pick a project.'; end if;
    begin
      pid := (p_value #>> '{}')::uuid;
    exception when invalid_text_representation then raise exception 'Pick a project.';
    end;
    if not exists (select 1 from public.hub_projects where id = pid and status <> 'archived') then
      raise exception 'That project doesn''t exist or is archived.';
    end if;
    update public.hub_board_items set project_id = pid, updated_by = me where id = p_item;
    return;
  end if;
  if p_field = 'checklist' then
    update public.hub_board_items set checklist = hub_private.board_checklist(p_value), updated_by = me where id = p_item;
    return;
  end if;
  if p_field = 'repeat' then
    update public.hub_board_items set repeat = hub_private.board_repeat(p_value), updated_by = me where id = p_item;
    return;
  end if;
  if p_field = 'cover' then
    update public.hub_board_items set cover = hub_private.board_cover(p_item, p_value), updated_by = me where id = p_item;
    return;
  end if;
  c := hub_private.board_column(it.board_id, p_field, false);
  nv := hub_private.board_value(c, p_value, false);
  update public.hub_board_items
  set vals = case when nv is null then vals - c.id::text else vals || jsonb_build_object(c.id::text, nv) end,
      updated_by = me
  where id = p_item;
end $function$$m18$;
  execute $m19$revoke all on function public.hub_project_save(uuid, text, uuid, uuid[], date, text), public.hub_project_delete(uuid),
  public.hub_goal_save(uuid, text, date, numeric, numeric, text), public.hub_goal_delete(uuid) from public, anon$m19$;
  execute $m20$grant execute on function public.hub_project_save(uuid, text, uuid, uuid[], date, text), public.hub_project_delete(uuid),
  public.hub_goal_save(uuid, text, date, numeric, numeric, text), public.hub_goal_delete(uuid) to authenticated$m20$;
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
