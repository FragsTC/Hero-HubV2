-- Cary jobs in Hero HQ (Tim, 2026-12-15: "go").
-- Cary is a separate ServiceMinder account worked by the same crews and trucks. Its agent ids are the same ids as
-- Durham's (hub_sm_agents), so truck, person and home-truck links apply as they are.
-- Needs 20261215191500_sm_cary (hub_sm_cary_jobs, hub_sm_cary_apply, the 20-minute Cary sync).
--
-- 1. hub_sm_cary_jobs keeps what the Jobs page shows a tech: street, zip, phone, duration, line items (and first_seen).
--    Phones only for jobs in the last 90 days; the nightly job clears older ones, the same rule as hub_sm_jobs.
-- 2. Cary agents the Durham sync has never seen are added to hub_sm_agents (kind 'unknown', or 'truck' by name),
--    so they show up in Jobs setup to be linked.
-- 3. hub_private.sm_all_jobs: Durham + Cary in one shape, with acct 'durham' or 'cary'. A Cary row whose id is also a
--    Durham id is left out (never seen so far; ids are ServiceMinder-wide).
-- 4. hub_sm_jobs (the app's job list), hub_sm_setup (jobs in the last 30 days per agent) and On-Time's first job
--    read sm_all_jobs. Who sees what does not change. Each job now carries 'acct'.
-- No customer notes for Cary (Tim: leave them off).

-- 1. Columns ---------------------------------------------------------------------------------------------------
alter table public.hub_sm_cary_jobs
  add column if not exists cust_street  text not null default '',
  add column if not exists cust_zip     text not null default '',
  add column if not exists cust_phone   text not null default '',
  add column if not exists duration_min int,
  add column if not exists lines        jsonb not null default '[]'::jsonb,
  add column if not exists first_seen   timestamptz not null default now();

-- 2. Store them (and the agents) ---------------------------------------------------------------------------------
create or replace function public.hub_sm_cary_apply(p_jobs jsonb, p_from date default null, p_through date default null)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' then raise exception 'Jobs must be an array.'; end if;

  -- Agents: new ids only. Names and kinds already set by the Durham sync or in Jobs setup are left alone.
  insert into public.hub_sm_agents (id, name, kind, last_seen)
  select distinct on (ag.id) ag.id, ag.name,
         case when lower(ag.name) like '%truck%' then 'truck' else 'unknown' end, now()
    from (select (a.e ->> 'id')::bigint as id, btrim(coalesce(a.e ->> 'name', '')) as name
            from jsonb_array_elements(p_jobs) j(e)
            cross join lateral jsonb_array_elements(case when jsonb_typeof(j.e -> 'agents') = 'array' then j.e -> 'agents' else '[]'::jsonb end) a(e)
           where a.e ->> 'id' is not null and (a.e ->> 'id')::bigint > 0) ag
   order by ag.id
  on conflict (id) do nothing;

  insert into public.hub_sm_cary_jobs as t (id, contact_id, start_at, status, service, total, agent_ids, agent_names,
                                            cust_name, cust_city, cust_street, cust_zip, cust_phone, duration_min, lines)
  select s.id, nullif(s.e->>'contact_id','')::bigint, s.start_at,
         nullif(s.e->>'status','')::smallint, s.e->>'service', nullif(s.e->>'total','')::numeric,
         coalesce((select array_agg((a->>'id')::bigint order by o) from jsonb_array_elements(coalesce(s.e->'agents','[]')) with ordinality x(a, o)), '{}'),
         coalesce((select array_agg(a->>'name' order by o) from jsonb_array_elements(coalesce(s.e->'agents','[]')) with ordinality x(a, o)), '{}'),
         nullif(s.e->>'name',''), nullif(s.e->>'city',''),
         btrim(coalesce(s.e->>'street', '')), btrim(coalesce(s.e->>'zip', '')),
         case when s.start_at >= now() - interval '90 days' then btrim(coalesce(s.e->>'phone', '')) else '' end,
         nullif(s.e->>'duration_min','')::int,
         case when jsonb_typeof(s.e->'lines') = 'array' then s.e->'lines' else '[]'::jsonb end
    from (select distinct on ((j->>'id')::bigint) (j->>'id')::bigint as id, j as e,
                 ((j->>'start_local')::timestamp at time zone 'America/New_York') as start_at
            from jsonb_array_elements(p_jobs) with ordinality q(j, ord)
           where j->>'id' is not null and j->>'start_local' is not null
           order by (j->>'id')::bigint, ord desc) s
  on conflict (id) do update set contact_id = excluded.contact_id, start_at = excluded.start_at, status = excluded.status,
    service = excluded.service, total = excluded.total, agent_ids = excluded.agent_ids, agent_names = excluded.agent_names,
    cust_name = excluded.cust_name, cust_city = excluded.cust_city,
    -- An older sync (no street/zip/phone/lines keys) must not wipe what a newer one stored.
    cust_street  = case when p_jobs -> 0 ? 'street' then excluded.cust_street else t.cust_street end,
    cust_zip     = case when p_jobs -> 0 ? 'street' then excluded.cust_zip else t.cust_zip end,
    cust_phone   = case when p_jobs -> 0 ? 'street' then excluded.cust_phone else t.cust_phone end,
    duration_min = case when p_jobs -> 0 ? 'street' then excluded.duration_min else t.duration_min end,
    lines        = case when p_jobs -> 0 ? 'street' then excluded.lines else t.lines end,
    pulled_at = now();
  get diagnostics n = row_count;
  if p_from is not null and p_through is not null then
    delete from public.hub_sm_cary_jobs c
     where (c.start_at at time zone 'America/New_York')::date between p_from and p_through
       and not exists (select 1 from jsonb_array_elements(p_jobs) j where (j->>'id')::bigint = c.id);
  end if;
  return n;
end $$;
revoke all on function public.hub_sm_cary_apply(jsonb, date, date) from public, anon, authenticated;
grant execute on function public.hub_sm_cary_apply(jsonb, date, date) to service_role;

-- 3. One shape for both accounts ----------------------------------------------------------------------------------
create or replace view hub_private.sm_all_jobs as
  select j.id, j.start_at, j.duration_min, j.status, j.service, j.total, j.lines, j.agent_ids,
         j.cust_name, j.cust_street, j.cust_city, j.cust_zip, j.cust_phone, j.notes, j.removed, j.first_seen,
         'durham'::text as acct
    from public.hub_sm_jobs j
  union all
  select c.id, c.start_at, c.duration_min, c.status::int, coalesce(c.service, ''), c.total, c.lines, c.agent_ids,
         coalesce(c.cust_name, ''), c.cust_street, coalesce(c.cust_city, ''), c.cust_zip, c.cust_phone, null::jsonb, false, c.first_seen,
         'cary'::text
    from public.hub_sm_cary_jobs c
   where not exists (select 1 from public.hub_sm_jobs d where d.id = c.id);
revoke all on hub_private.sm_all_jobs from public, anon, authenticated;

-- 4a. The app's job list -----------------------------------------------------------------------------------------
create or replace function public.hub_sm_jobs(p_from date, p_to date, p_as uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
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
      select h.agent_id from public.hub_sm_home_trucks h
        join public.hub_sm_agents ha on ha.id = h.agent_id and ha.kind = 'truck' where h.user_id = who) z;
  else
    lo := greatest(coalesce(p_from, today - 90), today - 90);
    hi := least(coalesce(p_to, today + 90), today + 90);
  end if;

  select coalesce(jsonb_agg(q.j order by q.start_at, q.id), '[]'::jsonb) into out from (
    select j.id, j.start_at, jsonb_build_object(
      'id', j.id, 'acct', j.acct, 'start', j.start_at, 'dur', j.duration_min, 'status', j.status, 'service', j.service, 'total', j.total,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('name', l.e ->> 'name', 'price', l.e -> 'price')
                                          || jsonb_strip_nulls(jsonb_build_object(
                                               'desc', nullif(j.notes #>> array['lines', l.e ->> 'id', 'desc'], ''),
                                               'notes', nullif(j.notes #>> array['lines', l.e ->> 'id', 'notes'], '')))
                                          order by l.ord)
                           from jsonb_array_elements(j.lines) with ordinality l(e, ord)
                          where lower(btrim(coalesce(l.e ->> 'name', ''))) <> 'surcharge'), '[]'::jsonb),
      'cust', jsonb_build_object('name', j.cust_name, 'street', j.cust_street, 'city', j.cust_city, 'zip', j.cust_zip,
                                 'phone', j.cust_phone),
      'cust_notes', coalesce(j.notes ->> 'cust', ''),
      'int_notes', case when jsonb_typeof(j.notes -> 'internal') = 'array' then j.notes -> 'internal' else '[]'::jsonb end,
      'agents', ag.agents,
      'look', case when mine then '[]'::jsonb else to_jsonb(array_remove(array[
          case when not ag.has_person then 'no_person' end,
          case when not ag.has_truck then 'no_truck' end,
          case when ag.has_unlinked then 'unlinked' end,
          case when ag.has_unknown then 'unknown_kind' end,
          case when coalesce(j.status, -1) not in (0, 1, 3, 4) then 'status' end], null)) end) as j
    from hub_private.sm_all_jobs j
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
end $function$;

-- 4b. On-Time: a tech's first job of the day, from either account --------------------------------------------------
create or replace function hub_private.ontime_fj_serviceminder(p_uid uuid, p_day date)
returns jsonb language sql stable security definer set search_path = '' as $function$
  select jsonb_build_object('source', 'serviceminder',
           'address', concat_ws(', ', nullif(btrim(j.cust_street), ''), nullif(btrim(j.cust_city), ''), nullif(btrim(j.cust_zip), '')),
           'start', to_char(j.start_at at time zone 'America/New_York', 'HH24:MI'), 'job_ref', j.id::text)
    from hub_private.sm_all_jobs j
   where not j.removed
     and j.status in (1, 3)
     and j.start_at >= (p_day::timestamp at time zone 'America/New_York')
     and j.start_at < ((p_day + 1)::timestamp at time zone 'America/New_York')
     and j.agent_ids && (select coalesce(array_agg(z.id), '{}'::bigint[]) from (
           select a.id from public.hub_sm_agents a where a.user_id = p_uid and a.kind = 'person'
           union
           select h.agent_id from public.hub_sm_home_trucks h
             join public.hub_sm_agents ha on ha.id = h.agent_id and ha.kind = 'truck'
            where h.user_id = p_uid) z)
     and not exists (select 1 from public.hub_sm_agents c where c.id = any (j.agent_ids) and c.kind = 'calendar')
   order by j.start_at, j.id
   limit 1;
$function$;

-- 4c. Jobs setup: count Cary jobs in each agent's "jobs in the last 30 days" ----------------------------------------
create or replace function public.hub_sm_setup()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare today timestamptz := now(); fleet jsonb;
begin
  if not (public.hub_sm_can() and public.hub_is_admin()) then raise exception 'Not available.'; end if;
  select coalesce(jsonb_agg(tk ->> 'name' order by tk ->> 'name'), '[]'::jsonb) into fleet
    from public.hub_content c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'trucks') = 'array' then c.data -> 'trucks' else '[]'::jsonb end) tk
   where c.id = 'truck.fleet' and coalesce((tk ->> 'active')::boolean, true) and btrim(coalesce(tk ->> 'name', '')) <> '';
  if jsonb_array_length(fleet) = 0 then
    -- No saved fleet (or it yields no trucks): the app's own fallback, Truck 1-5 plus any truck seen on a profile.
    select coalesce(jsonb_agg(z.n order by z.n collate "C"), '[]'::jsonb) into fleet from (
      select distinct on (lower(u.n)) u.n from (
        select 1 as pri, 'Truck ' || g as n from generate_series(1, 5) g
        union all
        select 2, btrim(p.data ->> 'truck') from public.hub_profiles p where btrim(coalesce(p.data ->> 'truck', '')) <> '') u
      order by lower(u.n), u.pri, u.n collate "C") z;
  end if;
  return jsonb_build_object(
    'runs', coalesce((select jsonb_agg(jsonb_build_object('started_at', r.started_at, 'finished_at', r.finished_at,
        'kind', r.kind, 'ok', r.ok, 'upserted', r.upserted, 'removed', r.removed, 'error', r.error)
        order by r.started_at desc, r.id desc)
      from (select * from hub_private.sm_runs order by started_at desc, id desc limit 10) r), '[]'::jsonb),
    'running', exists (select 1 from hub_private.sm_runs r where r.finished_at is null and r.started_at > today - interval '10 minutes'),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'kind', z.kind, 'user_id', z.user_id,
        'truck', z.truck, 'jobs_30d', z.jobs_30d)
        order by (case when z.kind in ('truck', 'person') and z.jobs_30d > 0 and not z.linked then 0 else 1 end), z.name, z.id)
      from (select a.*, (select count(*) from hub_private.sm_all_jobs j
                          where not j.removed and j.start_at >= today - interval '30 days' and j.start_at <= today
                            and a.id = any (j.agent_ids))::int as jobs_30d,
                   (a.kind = 'calendar' or (a.kind = 'truck' and btrim(coalesce(a.truck, '')) <> '')
                    or (a.kind = 'person' and a.user_id is not null)) as linked
              from public.hub_sm_agents a) z), '[]'::jsonb),
    'homes', coalesce((select jsonb_agg(jsonb_build_object('user_id', h.user_id, 'agent_id', h.agent_id))
      from public.hub_sm_home_trucks h join public.hub_sm_agents ha on ha.id = h.agent_id and ha.kind = 'truck'), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', s.display_name) order by s.display_name)
      from public.hub_staff s where s.active), '[]'::jsonb),
    'trucks', fleet,
    'access', jsonb_build_object('everyone', coalesce(hub_private.setting('sm_everyone'), '') = '1',
      'users', coalesce((select jsonb_agg(a.user_id) from hub_private.sm_access a), '[]'::jsonb)),
    'owner', hub_private.setting('sm_owner'));
end $function$;

-- 5. Nightly: Cary phones older than 90 days go too ---------------------------------------------------------------
create or replace function hub_private.sm_nightly()
returns void language plpgsql security definer set search_path = '' as $function$
begin
  delete from hub_private.sm_runs where started_at < now() - interval '30 days';
  update public.hub_sm_jobs set cust_phone = '' where start_at < now() - interval '90 days' and cust_phone <> '';
  update public.hub_sm_jobs set notes = null where start_at < now() - interval '90 days' and notes is not null;
  update public.hub_sm_cary_jobs set cust_phone = '' where start_at < now() - interval '90 days' and cust_phone <> '';
end $function$;
