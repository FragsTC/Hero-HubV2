-- Touch-ups hub: Problems and Fixes (js/touchups.js, "Problems and Fixes" card).
--   1. public.hub_touchup_problems: one row per problem a manager is chasing (a cause, maybe scoped to a crew or a
--      tech), why it happens, the fix, who owns it, and how it went: investigating -> measuring -> worked | didnt_work.
--      Every staff member reads; writes only through the manager-only RPCs below (same shape as hub_checks).
--   2. Touch-ups link to a problem by data.problemId in public.hub_callbacks (written by the save RPC's "link" list,
--      or by the page's existing manager update). Deleting a problem clears the link.
--   3. Cost of a touch-up lives on the touch-up itself (data.costMin, data.costPeople, data.costRefund, written by the
--      existing manager update) and the labor rate in public.app_settings key 'touchup_labor_rate' ({"rate": 35}),
--      managers only by that table's existing policies. Cost = minutes / 60 x people x rate + refund.
-- Applied as migration "hub_touchup_problems".

create table if not exists public.hub_touchup_problems (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  cause text not null default '' check (cause in ('', 'streaks', 'missed', 'screens', 'back', 'sills', 'gutters', 'pw', 'other')),
  scope_crew text not null default '',
  scope_tech text not null default '',
  why text not null default '' check (char_length(why) <= 1000),
  fix text not null default '' check (char_length(fix) <= 1000),
  owner uuid,
  owner_name text not null default '',
  status text not null default 'investigating' check (status in ('investigating', 'measuring', 'worked', 'didnt_work')),
  fix_date date,
  review_date date,
  result_note text not null default '' check (char_length(result_note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

alter table public.hub_touchup_problems enable row level security;
drop policy if exists "staff read touchup problems" on public.hub_touchup_problems;
create policy "staff read touchup problems" on public.hub_touchup_problems for select to authenticated using (public.hub_is_staff());
revoke all on public.hub_touchup_problems from public, anon, authenticated;
grant select on public.hub_touchup_problems to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_touchup_problems') then
    alter publication supabase_realtime add table public.hub_touchup_problems;
  end if;
end $$;

-- Create (p_id null) or update one problem. p: {title, cause, scope_crew, scope_tech, why, fix, owner, status,
-- fix_date, review_date, result_note, link: [touch-up ids to point at this problem]}. Returns the problem's id.
create or replace function public.hub_touchup_problem_save(p_id uuid, p jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  me uuid := auth.uid(); rid uuid := p_id; t text := btrim(coalesce(p ->> 'title', ''));
  st text := coalesce(nullif(p ->> 'status', ''), 'investigating'); ow uuid; own_name text := '';
  fd date; rd date; lk text[];
begin
  if me is null or not public.hub_is_manager() then raise exception 'Only managers can log problems.'; end if;
  if t = '' then raise exception 'Give the problem a short title.'; end if;
  if char_length(t) > 120 then raise exception 'Keep the title under 120 characters.'; end if;
  if st not in ('investigating', 'measuring', 'worked', 'didnt_work') then raise exception 'That result isn''t one of the choices.'; end if;
  if coalesce(p ->> 'cause', '') not in ('', 'streaks', 'missed', 'screens', 'back', 'sills', 'gutters', 'pw', 'other') then raise exception 'Pick a cause from the list.'; end if;
  begin
    fd := nullif(p ->> 'fix_date', '')::date; rd := nullif(p ->> 'review_date', '')::date;
  exception when others then raise exception 'That date doesn''t look right.'; end;
  if nullif(p ->> 'owner', '') is not null then
    begin ow := (p ->> 'owner')::uuid; exception when others then raise exception 'Pick the owner from the team.'; end;
    select s.display_name into own_name from public.hub_staff s where s.user_id = ow and s.active;
    if not found then raise exception 'Pick the owner from the team.'; end if;
  end if;
  if rid is null then
    insert into public.hub_touchup_problems (title, cause, scope_crew, scope_tech, why, fix, owner, owner_name, status, fix_date, review_date, result_note, created_by)
    values (t, coalesce(p ->> 'cause', ''), left(btrim(coalesce(p ->> 'scope_crew', '')), 60), left(btrim(coalesce(p ->> 'scope_tech', '')), 60),
      left(btrim(coalesce(p ->> 'why', '')), 1000), left(btrim(coalesce(p ->> 'fix', '')), 1000), ow, coalesce(own_name, ''), st, fd, rd,
      left(btrim(coalesce(p ->> 'result_note', '')), 1000), me)
    returning id into rid;
  else
    update public.hub_touchup_problems set title = t, cause = coalesce(p ->> 'cause', ''),
      scope_crew = left(btrim(coalesce(p ->> 'scope_crew', '')), 60), scope_tech = left(btrim(coalesce(p ->> 'scope_tech', '')), 60),
      why = left(btrim(coalesce(p ->> 'why', '')), 1000), fix = left(btrim(coalesce(p ->> 'fix', '')), 1000),
      owner = ow, owner_name = coalesce(own_name, ''), status = st, fix_date = fd, review_date = rd,
      result_note = left(btrim(coalesce(p ->> 'result_note', '')), 1000), updated_at = now()
    where id = rid;
    if not found then raise exception 'That problem is gone.'; end if;
  end if;
  if jsonb_typeof(p -> 'link') = 'array' then
    select array_agg(x) into lk from jsonb_array_elements_text(p -> 'link') x;
    if cardinality(lk) > 500 then raise exception 'Link at most 500 touch-ups at a time.'; end if;
    update public.hub_callbacks set data = data || jsonb_build_object('problemId', rid::text) where id = any(lk);
  end if;
  return rid;
end $function$;

create or replace function public.hub_touchup_problem_delete(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if auth.uid() is null or not public.hub_is_manager() then raise exception 'Only managers can delete problems.'; end if;
  update public.hub_callbacks set data = data - 'problemId' where data ->> 'problemId' = p_id::text;
  delete from public.hub_touchup_problems where id = p_id;
end $function$;

revoke execute on function public.hub_touchup_problem_save(uuid, jsonb) from public, anon;
revoke execute on function public.hub_touchup_problem_delete(uuid) from public, anon;
grant execute on function public.hub_touchup_problem_save(uuid, jsonb) to authenticated;
grant execute on function public.hub_touchup_problem_delete(uuid) to authenticated;
