-- ServiceMinder jobs, part 2: read and admin functions.
-- Every function is security definer, pins search_path, checks hub_sm_can() (the pilot list) before touching anything,
-- and is granted to authenticated only. The tables stay closed to clients.

-- Hardening carried from part 1: the private tables get RLS on and no client grants.
alter table hub_private.sm_runs enable row level security;
alter table hub_private.sm_access enable row level security;
revoke all on hub_private.sm_runs, hub_private.sm_access from anon, authenticated;

-- Who am I here? {"can": false} for anyone not on the list.
create or replace function public.hub_sm_me()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); home bigint; tr text; lnk boolean; last_ok timestamptz;
begin
  if not public.hub_sm_can() then return jsonb_build_object('can', false); end if;
  select h.agent_id into home from public.hub_sm_home_trucks h where h.user_id = uid;
  select coalesce(btrim(a.truck), '') into tr from public.hub_sm_agents a where a.id = home;
  lnk := home is not null or exists (select 1 from public.hub_sm_agents a where a.user_id = uid);
  select max(r.started_at) into last_ok from hub_private.sm_runs r where r.ok;
  return jsonb_build_object('can', true, 'owner', hub_private.sm_is_owner(), 'admin', public.hub_is_admin(),
    'view', case when public.hub_is_manager() then 'all' else 'mine' end,
    'linked', lnk, 'truck', coalesce(tr, ''), 'last_ok', last_ok);
end $$;

-- Jobs between two Eastern days. Managers and admins see everything in a wide window with "needs a look" flags;
-- everyone else sees their own upcoming jobs (their linked agents plus their home truck). Agent order never matters.
create or replace function public.hub_sm_jobs(p_from date, p_to date, p_as uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare today date := hub_private.today_et(); who uuid; ids bigint[]; mine boolean; lo date; hi date; out jsonb;
begin
  if not public.hub_sm_can() then return '[]'::jsonb; end if;
  if p_as is not null and not hub_private.sm_is_owner() then
    raise exception 'Only the owner can preview another person.';
  end if;
  who := coalesce(p_as, auth.uid());
  mine := p_as is not null or not public.hub_is_manager();
  if mine then
    lo := greatest(coalesce(p_from, today), today);
    hi := least(coalesce(p_to, today + 14), today + 14);
    select coalesce(array_agg(x), '{}') into ids from (
      select a.id as x from public.hub_sm_agents a where a.user_id = who
      union
      select h.agent_id from public.hub_sm_home_trucks h where h.user_id = who) z;
  else
    lo := greatest(coalesce(p_from, today - 90), today - 90);
    hi := least(coalesce(p_to, today + 90), today + 90);
  end if;

  select coalesce(jsonb_agg(q.j order by q.start_at, q.id), '[]'::jsonb) into out from (
    select j.id, j.start_at, jsonb_build_object(
      'id', j.id, 'start', j.start_at, 'dur', j.duration_min, 'status', j.status, 'service', j.service, 'total', j.total,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('name', l.e ->> 'name', 'price', l.e -> 'price') order by l.ord)
                           from jsonb_array_elements(j.lines) with ordinality l(e, ord)
                          where lower(btrim(coalesce(l.e ->> 'name', ''))) <> 'surcharge'), '[]'::jsonb),
      'cust', jsonb_build_object('name', j.cust_name, 'street', j.cust_street, 'city', j.cust_city, 'zip', j.cust_zip,
                                 'phone', j.cust_phone),
      'agents', ag.agents,
      'look', case when mine then '[]'::jsonb else to_jsonb(array_remove(array[
          case when not ag.has_person then 'no_person' end,
          case when not ag.has_truck then 'no_truck' end,
          case when ag.has_unlinked then 'unlinked' end,
          case when ag.has_unknown then 'unknown_kind' end,
          case when coalesce(j.status, -1) not in (0, 1, 3, 4) then 'status' end], null)) end) as j
    from public.hub_sm_jobs j
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'kind', a.kind, 'user_id', a.user_id,
               'truck', a.truck, 'linked', lk.linked) order by u.ord), '[]'::jsonb) as agents,
             coalesce(bool_or(a.kind = 'person'), false) as has_person,
             coalesce(bool_or(a.kind in ('truck', 'calendar')), false) as has_truck,
             coalesce(bool_or(a.kind in ('truck', 'person') and not lk.linked), false) as has_unlinked,
             coalesce(bool_or(a.kind = 'unknown'), false) as has_unknown
        from unnest(j.agent_ids) with ordinality u(id, ord)
        join public.hub_sm_agents a on a.id = u.id
        cross join lateral (select (a.kind = 'calendar'
                                    or (a.kind = 'truck' and btrim(coalesce(a.truck, '')) <> '')
                                    or (a.kind = 'person' and a.user_id is not null)) as linked) lk
    ) ag
    where not j.removed
      and (j.start_at at time zone 'America/New_York')::date between lo and hi
      and (not mine or (j.status in (1, 3) and j.agent_ids && ids))
  ) q;
  return out;
end $$;

-- Admin setup screen: recent runs, agents to link, home trucks, staff, trucks, the pilot list.
create or replace function public.hub_sm_setup()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare today timestamptz := now();
begin
  if not (public.hub_sm_can() and public.hub_is_admin()) then raise exception 'Not available.'; end if;
  return jsonb_build_object(
    'runs', coalesce((select jsonb_agg(jsonb_build_object('started_at', r.started_at, 'finished_at', r.finished_at,
        'kind', r.kind, 'ok', r.ok, 'upserted', r.upserted, 'removed', r.removed, 'error', r.error)
        order by r.started_at desc, r.id desc)
      from (select * from hub_private.sm_runs order by started_at desc, id desc limit 10) r), '[]'::jsonb),
    'running', exists (select 1 from hub_private.sm_runs r where r.finished_at is null and r.started_at > today - interval '15 minutes'),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'kind', z.kind, 'user_id', z.user_id,
        'truck', z.truck, 'jobs_30d', z.jobs_30d)
        order by (case when z.kind in ('truck', 'person') and z.jobs_30d > 0 and not z.linked then 0 else 1 end), z.name, z.id)
      from (select a.*, (select count(*) from public.hub_sm_jobs j
                          where not j.removed and j.start_at >= today - interval '30 days' and j.start_at <= today
                            and a.id = any (j.agent_ids))::int as jobs_30d,
                   (a.kind = 'calendar' or (a.kind = 'truck' and btrim(coalesce(a.truck, '')) <> '')
                    or (a.kind = 'person' and a.user_id is not null)) as linked
              from public.hub_sm_agents a) z), '[]'::jsonb),
    'homes', coalesce((select jsonb_agg(jsonb_build_object('user_id', h.user_id, 'agent_id', h.agent_id)) from public.hub_sm_home_trucks h), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', s.display_name) order by s.display_name)
      from public.hub_staff s where s.active), '[]'::jsonb),
    'trucks', coalesce((select jsonb_agg(tk ->> 'name' order by tk ->> 'name')
      from public.hub_content c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'trucks') = 'array' then c.data -> 'trucks' else '[]'::jsonb end) tk
      where c.id = 'truck.fleet' and coalesce((tk ->> 'active')::boolean, true) and btrim(coalesce(tk ->> 'name', '')) <> ''), '[]'::jsonb),
    'access', jsonb_build_object('everyone', coalesce(hub_private.setting('sm_everyone'), '') = '1',
      'users', coalesce((select jsonb_agg(a.user_id) from hub_private.sm_access a), '[]'::jsonb)),
    'owner', hub_private.setting('sm_owner'));
end $$;

-- Link an agent to a person or a truck (or mark it a calendar / unknown, which need no link).
create or replace function public.hub_sm_agent_set(p_id bigint, p_kind text, p_user uuid, p_truck text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.hub_sm_can() and public.hub_is_admin()) then raise exception 'Not available.'; end if;
  if p_kind is null or p_kind not in ('truck', 'person', 'calendar', 'unknown') then raise exception 'Pick a kind.'; end if;
  update public.hub_sm_agents set kind = p_kind,
    user_id = case when p_kind = 'person' then p_user end,
    truck = case when p_kind = 'truck' then nullif(btrim(coalesce(p_truck, '')), '') end
   where id = p_id;
  if not found then raise exception 'That agent wasn''t found.'; end if;
end $$;

-- A person's home truck: p_agent null removes it, otherwise it must be a truck agent.
create or replace function public.hub_sm_home_set(p_user uuid, p_agent bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.hub_sm_can() and public.hub_is_admin()) then raise exception 'Not available.'; end if;
  if p_agent is null then
    delete from public.hub_sm_home_trucks where user_id = p_user;
    return;
  end if;
  if not exists (select 1 from public.hub_sm_agents a where a.id = p_agent and a.kind = 'truck') then
    raise exception 'Pick a truck.';
  end if;
  insert into public.hub_sm_home_trucks (user_id, agent_id) values (p_user, p_agent)
  on conflict (user_id) do update set agent_id = excluded.agent_id;
end $$;

-- The pilot list. Only the owner changes it, and the owner always stays on it.
create or replace function public.hub_sm_access_set(p_users uuid[], p_everyone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not hub_private.sm_is_owner() then raise exception 'Only the owner can change who sees ServiceMinder.'; end if;
  delete from hub_private.sm_access;
  insert into hub_private.sm_access (user_id)
  select distinct u from unnest(coalesce(p_users, '{}') || array[auth.uid()]) u where u is not null;
  insert into hub_private.settings (key, value) values ('sm_everyone', case when coalesce(p_everyone, false) then '1' else '' end)
  on conflict (key) do update set value = excluded.value;
end $$;

revoke execute on function public.hub_sm_me() from public, anon;
revoke execute on function public.hub_sm_jobs(date, date, uuid) from public, anon;
revoke execute on function public.hub_sm_setup() from public, anon;
revoke execute on function public.hub_sm_agent_set(bigint, text, uuid, text) from public, anon;
revoke execute on function public.hub_sm_home_set(uuid, bigint) from public, anon;
revoke execute on function public.hub_sm_access_set(uuid[], boolean) from public, anon;
grant execute on function public.hub_sm_me() to authenticated;
grant execute on function public.hub_sm_jobs(date, date, uuid) to authenticated;
grant execute on function public.hub_sm_setup() to authenticated;
grant execute on function public.hub_sm_agent_set(bigint, text, uuid, text) to authenticated;
grant execute on function public.hub_sm_home_set(uuid, bigint) to authenticated;
grant execute on function public.hub_sm_access_set(uuid[], boolean) to authenticated;
