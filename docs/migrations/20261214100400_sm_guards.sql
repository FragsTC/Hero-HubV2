-- ServiceMinder jobs: sync guards.
-- 1. hub_sm_srv_finish: an ok full run that would mark more than 25 percent of the not-yet-removed jobs in its window
--    removed (and more than 20 jobs) marks nothing removed, records the run as not ok with a reason, and says so.
-- 2. hub_sm_srv_apply: agent IDs of 0 or below are not agents. They are not stored and not put on a job's agent_ids.
-- 3. Clean up: delete stored agents with an ID of 0 or below and take those IDs off jobs.
-- Additive or narrowly corrective only. Grants are unchanged (service_role only for the srv functions).

create or replace function public.hub_sm_srv_finish(p_run bigint, p_ok boolean, p_error text, p_seen bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r hub_private.sm_runs; rem int := 0; stored int := 0; d date; lo timestamptz; hi timestamptz;
begin
  update hub_private.sm_runs set finished_at = now(), ok = coalesce(p_ok, false), error = left(p_error, 300)
   where id = p_run and finished_at is null returning * into r;
  if not found then raise exception 'No such open run.'; end if;
  if coalesce(p_ok, false) and r.kind = 'full' then
    d := (r.started_at at time zone 'America/New_York')::date;
    lo := ((d - 90)::timestamp) at time zone 'America/New_York';
    hi := ((d + 91)::timestamp) at time zone 'America/New_York';
    select count(*), count(*) filter (where not (j.id = any (coalesce(p_seen, '{}'::bigint[]))))
      into stored, rem
      from public.hub_sm_jobs j
     where not j.removed and j.start_at >= lo and j.start_at < hi;
    if rem > 20 and rem * 4 > stored then
      update hub_private.sm_runs set ok = false, removed = 0,
             error = 'Removal skipped: too many jobs missing from ServiceMinder reply.'
       where id = p_run;
      return jsonb_build_object('upserted', r.upserted, 'removed', 0, 'skipped', true);
    end if;
    update public.hub_sm_jobs j set removed = true
     where not j.removed and j.start_at >= lo and j.start_at < hi and not (j.id = any (coalesce(p_seen, '{}'::bigint[])));
    get diagnostics rem = row_count;
    update hub_private.sm_runs set removed = rem where id = p_run;
  else
    rem := 0;
  end if;
  return jsonb_build_object('upserted', r.upserted, 'removed', rem);
end $$;

-- Upsert a batch of jobs and the agents on them. Customer columns are kept when cust is null.
-- Agent IDs of 0 or below (ServiceMinder's "no agent") are skipped.
create or replace function public.hub_sm_srv_apply(p_run bigint, p_jobs jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from hub_private.sm_runs r where r.id = p_run and r.finished_at is null) then
    raise exception 'No such open run.';
  end if;
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' then raise exception 'Jobs must be an array.'; end if;

  insert into public.hub_sm_agents (id, name, kind, last_seen)
  select distinct on (ag.id) ag.id, ag.name,
         case when lower(ag.name) like '%truck%' then 'truck' else 'unknown' end, now()
    from (select (a.e ->> 'id')::bigint as id, btrim(coalesce(a.e ->> 'name', '')) as name
            from jsonb_array_elements(p_jobs) j(e)
            cross join lateral jsonb_array_elements(case when jsonb_typeof(j.e -> 'agents') = 'array' then j.e -> 'agents' else '[]'::jsonb end) a(e)
           where a.e ->> 'id' is not null and (a.e ->> 'id')::bigint > 0) ag
   order by ag.id
  on conflict (id) do update set name = excluded.name, last_seen = now();

  insert into public.hub_sm_jobs as t (id, contact_id, service_id, service, status, start_at, duration_min, total, lines,
                                       agent_ids, proposal_id, rework_of, removed, synced_at)
  select s.id, (s.e ->> 'contact_id')::bigint, (s.e ->> 'service_id')::bigint, btrim(coalesce(s.e ->> 'service', '')),
         (s.e ->> 'status')::int, ((s.e ->> 'start_local')::timestamp at time zone 'America/New_York'),
         (s.e ->> 'duration_min')::int, (s.e ->> 'total')::numeric,
         case when jsonb_typeof(s.e -> 'lines') = 'array' then s.e -> 'lines' else '[]'::jsonb end,
         coalesce((select array_agg((a.e ->> 'id')::bigint order by a.ord)
                     from jsonb_array_elements(case when jsonb_typeof(s.e -> 'agents') = 'array' then s.e -> 'agents' else '[]'::jsonb end)
                          with ordinality a(e, ord)
                    where a.e ->> 'id' is not null and (a.e ->> 'id')::bigint > 0), '{}'::bigint[]),
         (s.e ->> 'proposal_id')::bigint, (s.e ->> 'rework_of')::bigint, false, now()
    from (select distinct on ((j.e ->> 'id')::bigint) (j.e ->> 'id')::bigint as id, j.e
            from jsonb_array_elements(p_jobs) with ordinality j(e, ord) where j.e ->> 'id' is not null
           order by (j.e ->> 'id')::bigint, j.ord desc) s
  on conflict (id) do update set contact_id = excluded.contact_id, service_id = excluded.service_id,
    service = excluded.service, status = excluded.status, start_at = excluded.start_at,
    duration_min = excluded.duration_min, total = excluded.total, lines = excluded.lines,
    agent_ids = excluded.agent_ids, proposal_id = excluded.proposal_id, rework_of = excluded.rework_of,
    removed = false, synced_at = now();
  get diagnostics n = row_count;

  update public.hub_sm_jobs j set
    cust_name = btrim(coalesce(s.e -> 'cust' ->> 'name', '')), cust_street = btrim(coalesce(s.e -> 'cust' ->> 'street', '')),
    cust_city = btrim(coalesce(s.e -> 'cust' ->> 'city', '')), cust_zip = btrim(coalesce(s.e -> 'cust' ->> 'zip', '')),
    cust_phone = btrim(coalesce(s.e -> 'cust' ->> 'phone', ''))
   from (select distinct on ((j.e ->> 'id')::bigint) (j.e ->> 'id')::bigint as id, j.e
            from jsonb_array_elements(p_jobs) with ordinality j(e, ord) where j.e ->> 'id' is not null
           order by (j.e ->> 'id')::bigint, j.ord desc) s
  where j.id = s.id and jsonb_typeof(s.e -> 'cust') = 'object';
  update hub_private.sm_runs set upserted = upserted + n where id = p_run;
  return n;
end $$;

revoke execute on function public.hub_sm_srv_apply(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.hub_sm_srv_finish(bigint, boolean, text, bigint[]) from public, anon, authenticated;
grant execute on function public.hub_sm_srv_apply(bigint, jsonb) to service_role;
grant execute on function public.hub_sm_srv_finish(bigint, boolean, text, bigint[]) to service_role;

-- Clean up agents with an ID of 0 or below (no home truck points at one; checked before this migration).
update public.hub_sm_jobs
   set agent_ids = coalesce(array(select x from unnest(agent_ids) with ordinality u(x, o) where x > 0 order by o), '{}'::bigint[])
 where 0 >= any (agent_ids);
delete from public.hub_sm_agents a
 where a.id <= 0
   and not exists (select 1 from public.hub_sm_home_trucks h where h.agent_id = a.id);
