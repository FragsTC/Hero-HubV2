-- Workspace step 2: real projects and monthly goals.
-- hub_projects: a project any task can belong to (hub_board_items.project_id). Lists stay as they are.
-- hub_goals: a monthly goal with a target and a typed-in current value.
-- Managers and admins read both. Every write goes through the RPCs below (no direct table writes).

create table if not exists public.hub_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  owner uuid not null default auth.uid(),
  members uuid[] not null default '{}',
  due date,
  status text not null default 'active' check (status in ('active', 'done', 'archived')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hub_projects_status on public.hub_projects (status);

alter table public.hub_board_items add column if not exists project_id uuid references public.hub_projects(id) on delete set null;
create index if not exists hub_board_items_project on public.hub_board_items (project_id) where project_id is not null;

create table if not exists public.hub_goals (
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
);
create index if not exists hub_goals_month on public.hub_goals (month);

alter table public.hub_projects enable row level security;
alter table public.hub_goals enable row level security;
drop policy if exists hub_projects_select on public.hub_projects;
create policy hub_projects_select on public.hub_projects for select to authenticated using ((select public.hub_is_manager()));
drop policy if exists hub_goals_select on public.hub_goals;
create policy hub_goals_select on public.hub_goals for select to authenticated using ((select public.hub_is_manager()));
revoke all on public.hub_projects, public.hub_goals from anon, authenticated;
grant select on public.hub_projects, public.hub_goals to authenticated;

-- Create (p_id null) or edit a project. Any manager creates; the lead, the creator or an admin edits.
create or replace function public.hub_project_save(p_id uuid, p_name text, p_owner uuid, p_members uuid[], p_due date, p_status text)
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
end $fn$;

-- Delete a project. Its tasks stay; they just lose the tag (on delete set null).
create or replace function public.hub_project_delete(p_id uuid)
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
end $fn$;

-- Create (p_id null) or edit a goal. Any manager.
create or replace function public.hub_goal_save(p_id uuid, p_title text, p_month date, p_target numeric, p_current numeric, p_unit text)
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
end $fn$;

create or replace function public.hub_goal_delete(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $fn$
begin
  if auth.uid() is null or not public.hub_is_manager() then raise exception 'Goals are for the management team.'; end if;
  delete from public.hub_goals where id = p_id;
end $fn$;

-- hub_board_set learns one more field: 'project' (a project id, or null to clear it).
create or replace function public.hub_board_set(p_item uuid, p_field text, p_value jsonb)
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
end $function$;

revoke all on function public.hub_project_save(uuid, text, uuid, uuid[], date, text), public.hub_project_delete(uuid),
  public.hub_goal_save(uuid, text, date, numeric, numeric, text), public.hub_goal_delete(uuid) from public, anon;
grant execute on function public.hub_project_save(uuid, text, uuid, uuid[], date, text), public.hub_project_delete(uuid),
  public.hub_goal_save(uuid, text, date, numeric, numeric, text), public.hub_goal_delete(uuid) to authenticated;
