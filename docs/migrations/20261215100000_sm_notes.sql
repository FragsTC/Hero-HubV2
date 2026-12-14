-- ServiceMinder jobs: line descriptions, line notes, customer notes and internal notes on the job view.
-- An appointment carries none of these. They come from proposal/details: the job's own proposal (line descriptions and
-- line notes, matched to the job's lines by line id) and the proposal the customer accepted (customer notes and
-- internal notes). The Edge Function fetches them for the jobs hub_sm_srv_notes_todo lists, a few per run.
-- Techs see internal notes (Tim's decision, 2026-12-14).
-- Additive: three new columns, two new service_role functions, and three replaced functions. Safe to run again.
--
--   hub_sm_jobs.notes     {"lines": {"<line id>": {"desc": text, "notes": text}}, "cust": text, "internal": [text]}, null until fetched
--   hub_sm_jobs.notes_at  when notes were last fetched; null means "fetch them" (also set to null when a job's lines change)
--   hub_sm_jobs() adds:   lines[].desc, lines[].notes (only when there is text), cust_notes, int_notes

alter table public.hub_sm_jobs add column if not exists root_proposal_id bigint;
alter table public.hub_sm_jobs add column if not exists notes jsonb;
alter table public.hub_sm_jobs add column if not exists notes_at timestamptz;

-- Upsert a batch of jobs (as in the sync guards migration), now also keeping the accepted proposal's id and asking
-- for the notes again whenever a job's lines or proposals change.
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
                                       agent_ids, proposal_id, root_proposal_id, rework_of, removed, synced_at)
  select s.id, (s.e ->> 'contact_id')::bigint, (s.e ->> 'service_id')::bigint, btrim(coalesce(s.e ->> 'service', '')),
         (s.e ->> 'status')::int, ((s.e ->> 'start_local')::timestamp at time zone 'America/New_York'),
         (s.e ->> 'duration_min')::int, (s.e ->> 'total')::numeric,
         case when jsonb_typeof(s.e -> 'lines') = 'array' then s.e -> 'lines' else '[]'::jsonb end,
         coalesce((select array_agg((a.e ->> 'id')::bigint order by a.ord)
                     from jsonb_array_elements(case when jsonb_typeof(s.e -> 'agents') = 'array' then s.e -> 'agents' else '[]'::jsonb end)
                          with ordinality a(e, ord)
                    where a.e ->> 'id' is not null and (a.e ->> 'id')::bigint > 0), '{}'::bigint[]),
         (s.e ->> 'proposal_id')::bigint, (s.e ->> 'root_proposal_id')::bigint, (s.e ->> 'rework_of')::bigint, false, now()
    from (select distinct on ((j.e ->> 'id')::bigint) (j.e ->> 'id')::bigint as id, j.e
            from jsonb_array_elements(p_jobs) with ordinality j(e, ord) where j.e ->> 'id' is not null
           order by (j.e ->> 'id')::bigint, j.ord desc) s
  on conflict (id) do update set contact_id = excluded.contact_id, service_id = excluded.service_id,
    service = excluded.service, status = excluded.status, start_at = excluded.start_at,
    duration_min = excluded.duration_min, total = excluded.total, lines = excluded.lines,
    agent_ids = excluded.agent_ids, proposal_id = excluded.proposal_id, rework_of = excluded.rework_of,
    root_proposal_id = coalesce(excluded.root_proposal_id, t.root_proposal_id),
    notes_at = case when t.lines is distinct from excluded.lines or t.proposal_id is distinct from excluded.proposal_id
                      or t.root_proposal_id is distinct from coalesce(excluded.root_proposal_id, t.root_proposal_id)
                    then null else t.notes_at end,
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

-- The jobs whose descriptions and notes the running sync should fetch, most urgent first:
--   0  never fetched, on a tech's screen (today to 14 days ahead)
--   1  today or tomorrow, fetched more than 3 hours ago
--   2  never fetched, 15 to 30 days ahead (the manager view)
--   3  today to 14 days ahead, fetched more than a day ago
-- Canceled and removed jobs are skipped, and so are past days: nothing is backfilled (Tim, 2026-12-14).
create or replace function public.hub_sm_srv_notes_todo(p_run bigint, p_limit int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare today date := hub_private.today_et(); out jsonb;
begin
  if not exists (select 1 from hub_private.sm_runs r where r.id = p_run and r.finished_at is null) then
    raise exception 'No such open run.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'proposal_id', z.proposal_id, 'root_proposal_id', z.root_proposal_id)
                            order by z.pri, z.ord, z.id), '[]'::jsonb) into out
    from (select q.* from (
            select j.id, j.proposal_id, j.root_proposal_id,
                   case when j.notes_at is null and d.day between today and today + 14 then 0
                        when j.notes_at < now() - interval '3 hours' and d.day between today and today + 1 then 1
                        when j.notes_at is null then 2
                        when j.notes_at < now() - interval '1 day' and d.day between today and today + 14 then 3 end as pri,
                   case when j.notes_at is null then j.start_at else j.notes_at end as ord
              from public.hub_sm_jobs j
              cross join lateral (select (j.start_at at time zone 'America/New_York')::date as day) d
             where not j.removed and coalesce(j.status, -1) <> 4 and d.day between today and today + 30) q
           where q.pri is not null
           order by q.pri, q.ord, q.id
           limit greatest(least(coalesce(p_limit, 60), 200), 0)) z;
  return out;
end $$;

-- Store fetched notes: [{"id": job id, "notes": {...}}]. Anything that is not an object, or is unreasonably large, is
-- stored as empty so the job is not asked for again straight away.
create or replace function public.hub_sm_srv_notes_apply(p_run bigint, p_notes jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from hub_private.sm_runs r where r.id = p_run and r.finished_at is null) then
    raise exception 'No such open run.';
  end if;
  if p_notes is null or jsonb_typeof(p_notes) <> 'array' then raise exception 'Notes must be an array.'; end if;
  update public.hub_sm_jobs j
     set notes = case when jsonb_typeof(s.e -> 'notes') = 'object' and length((s.e -> 'notes')::text) <= 40000
                      then s.e -> 'notes' else '{}'::jsonb end,
         notes_at = now()
    from (select distinct on ((x.e ->> 'id')::bigint) (x.e ->> 'id')::bigint as id, x.e
            from jsonb_array_elements(p_notes) with ordinality x(e, ord) where x.e ->> 'id' is not null
           order by (x.e ->> 'id')::bigint, x.ord desc) s
   where j.id = s.id;
  get diagnostics n = row_count;
  return n;
end $$;

-- Jobs between two Eastern days (as in part 3), now with each line's description and notes, the customer notes and
-- the internal notes. Access is unchanged: the same people see the same jobs.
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
      select h.agent_id from public.hub_sm_home_trucks h
        join public.hub_sm_agents ha on ha.id = h.agent_id and ha.kind = 'truck' where h.user_id = who) z;
  else
    lo := greatest(coalesce(p_from, today - 90), today - 90);
    hi := least(coalesce(p_to, today + 90), today + 90);
  end if;

  select coalesce(jsonb_agg(q.j order by q.start_at, q.id), '[]'::jsonb) into out from (
    select j.id, j.start_at, jsonb_build_object(
      'id', j.id, 'start', j.start_at, 'dur', j.duration_min, 'status', j.status, 'service', j.service, 'total', j.total,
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

-- Housekeeping: as before, and descriptions and notes are dropped once a job is more than 90 days old.
create or replace function hub_private.sm_nightly()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from hub_private.sm_runs where started_at < now() - interval '30 days';
  update public.hub_sm_jobs set cust_phone = '' where start_at < now() - interval '90 days' and cust_phone <> '';
  update public.hub_sm_jobs set notes = null where start_at < now() - interval '90 days' and notes is not null;
end $$;

revoke execute on function public.hub_sm_srv_apply(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.hub_sm_srv_notes_todo(bigint, int) from public, anon, authenticated;
revoke execute on function public.hub_sm_srv_notes_apply(bigint, jsonb) from public, anon, authenticated;
revoke execute on function hub_private.sm_nightly() from public, anon, authenticated, service_role;
grant execute on function public.hub_sm_srv_apply(bigint, jsonb) to service_role;
grant execute on function public.hub_sm_srv_notes_todo(bigint, int) to service_role;
grant execute on function public.hub_sm_srv_notes_apply(bigint, jsonb) to service_role;
revoke execute on function public.hub_sm_jobs(date, date, uuid) from public, anon;
grant execute on function public.hub_sm_jobs(date, date, uuid) to authenticated;
