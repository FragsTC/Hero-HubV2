-- ServiceMinder jobs, part 3: sync functions, the schedule, and fixes carried from part 2.
-- Everything here is create or replace / if not exists, so it is safe to run again. sm_sync_url is not set here (Task 4 sets it).
-- The srv functions are for the Edge Function (service_role) only; nothing here is granted to clients.

-- Fixes from part 2: a home truck counts only while its agent is a truck; running uses the same 10 minute cutoff as
-- hub_sm_srv_begin; the truck list falls back to Truck 1-5 plus profile trucks when there is no saved fleet.
create or replace function public.hub_sm_me()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); home bigint; tr text; lnk boolean; last_ok timestamptz;
begin
  if not public.hub_sm_can() then return jsonb_build_object('can', false); end if;
  select h.agent_id into home from public.hub_sm_home_trucks h
    join public.hub_sm_agents ha on ha.id = h.agent_id and ha.kind = 'truck' where h.user_id = uid;
  select coalesce(btrim(a.truck), '') into tr from public.hub_sm_agents a where a.id = home;
  lnk := home is not null or exists (select 1 from public.hub_sm_agents a where a.user_id = uid);
  select max(r.started_at) into last_ok from hub_private.sm_runs r where r.ok;
  return jsonb_build_object('can', true, 'owner', hub_private.sm_is_owner(), 'admin', public.hub_is_admin(),
    'view', case when public.hub_is_manager() then 'all' else 'mine' end,
    'linked', lnk, 'truck', coalesce(tr, ''), 'last_ok', last_ok);
end $$;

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

create or replace function public.hub_sm_setup()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
      from (select a.*, (select count(*) from public.hub_sm_jobs j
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
end $$;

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
  -- A home truck must stay a truck: drop any home rows once the agent is something else.
  if p_kind <> 'truck' then delete from public.hub_sm_home_trucks where agent_id = p_id; end if;
end $$;

-- Start a run. Allowed with the shared secret, or for an active admin on the pilot list (then the run is manual).
create or replace function public.hub_sm_srv_begin(p_kind text, p_secret text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare sec text := hub_private.setting('sm_sync_auth'); k text := p_kind; rid bigint; last_ok timestamptz; today date; upd text;
begin
  if p_secret is not null and coalesce(sec, '') <> '' and p_secret = sec then
    null;
  elsif p_user is not null and exists (select 1 from public.hub_staff s
      join hub_private.sm_access a on a.user_id = s.user_id
     where s.user_id = p_user and s.active and s.role = 'admin') then
    k := 'manual';
  else
    return jsonb_build_object('denied', true);
  end if;
  if k is null or k not in ('incremental', 'full', 'manual') then raise exception 'Unknown run kind.'; end if;

  perform pg_advisory_xact_lock(hashtext('hub_sm_run'));
  if exists (select 1 from hub_private.sm_runs r where r.finished_at is null and r.started_at > now() - interval '10 minutes') then
    return jsonb_build_object('skip', 'running');
  end if;

  today := hub_private.today_et();
  select max(r.started_at) into last_ok from hub_private.sm_runs r where r.ok;
  if k <> 'full' and last_ok is not null then
    upd := to_char((last_ok - interval '10 minutes') at time zone 'America/New_York', 'YYYY-MM-DD HH24:MI:SS');
  end if;
  insert into hub_private.sm_runs (kind) values (k) returning id into rid;
  return jsonb_build_object('run_id', rid, 'from_date', to_char(today - 90, 'YYYY-MM-DD'),
    'through_date', to_char(today + 90, 'YYYY-MM-DD'), 'updated_from', upd);
end $$;

-- Upsert a batch of jobs and the agents on them. Customer columns are kept when cust is null.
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
           where a.e ->> 'id' is not null) ag
   order by ag.id
  on conflict (id) do update set name = excluded.name, last_seen = now();

  -- If a job appears twice in one batch the later copy wins.
  insert into public.hub_sm_jobs as t (id, contact_id, service_id, service, status, start_at, duration_min, total, lines,
                                       agent_ids, proposal_id, rework_of, removed, synced_at)
  select s.id, (s.e ->> 'contact_id')::bigint, (s.e ->> 'service_id')::bigint, btrim(coalesce(s.e ->> 'service', '')),
         (s.e ->> 'status')::int, ((s.e ->> 'start_local')::timestamp at time zone 'America/New_York'),
         (s.e ->> 'duration_min')::int, (s.e ->> 'total')::numeric,
         case when jsonb_typeof(s.e -> 'lines') = 'array' then s.e -> 'lines' else '[]'::jsonb end,
         coalesce((select array_agg((a.e ->> 'id')::bigint order by a.ord)
                     from jsonb_array_elements(case when jsonb_typeof(s.e -> 'agents') = 'array' then s.e -> 'agents' else '[]'::jsonb end)
                          with ordinality a(e, ord)
                    where a.e ->> 'id' is not null), '{}'::bigint[]),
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

  -- Customer details are replaced only when the batch carries them.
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

-- End a run. Only a good full run marks unseen jobs in its window as removed.
create or replace function public.hub_sm_srv_finish(p_run bigint, p_ok boolean, p_error text, p_seen bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r hub_private.sm_runs; rem int := 0; d date; lo timestamptz; hi timestamptz;
begin
  update hub_private.sm_runs set finished_at = now(), ok = coalesce(p_ok, false), error = left(p_error, 300)
   where id = p_run and finished_at is null returning * into r;
  if not found then raise exception 'No such open run.'; end if;
  if coalesce(p_ok, false) and r.kind = 'full' then
    d := (r.started_at at time zone 'America/New_York')::date;
    lo := ((d - 90)::timestamp) at time zone 'America/New_York';
    hi := ((d + 91)::timestamp) at time zone 'America/New_York';
    update public.hub_sm_jobs j set removed = true
     where not j.removed and j.start_at >= lo and j.start_at < hi and not (j.id = any (coalesce(p_seen, '{}'::bigint[])));
    get diagnostics rem = row_count;
    update hub_private.sm_runs set removed = rem where id = p_run;
  end if;
  return jsonb_build_object('upserted', r.upserted, 'removed', rem);
end $$;

-- The 20 minute tick: decide what kind of run this is, and ask the Edge Function to do it (when its URL is set).
create or replace function hub_private.sm_tick(p_now timestamptz default now())
returns text language plpgsql security definer set search_path = '' as $$
declare lt timestamp := p_now at time zone 'America/New_York'; k text := 'none'; url text;
begin
  if extract(hour from lt) = 2 and extract(minute from lt) < 20 then k := 'full';
  elsif extract(isodow from lt) between 1 and 6 and lt::time >= time '06:00' and lt::time <= time '20:00' then k := 'incremental';
  end if;
  if k <> 'none' then
    url := hub_private.setting('sm_sync_url');
    if coalesce(url, '') <> '' then
      perform net.http_post(url := url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-sm-sync', coalesce(hub_private.setting('sm_sync_auth'), '')),
        body := jsonb_build_object('kind', k));
    end if;
  end if;
  return k;
end $$;

-- Housekeeping: old run records go, and customer phone numbers are blanked once a job is more than 90 days old.
create or replace function hub_private.sm_nightly()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from hub_private.sm_runs where started_at < now() - interval '30 days';
  update public.hub_sm_jobs set cust_phone = '' where start_at < now() - interval '90 days' and cust_phone <> '';
end $$;

revoke execute on function public.hub_sm_srv_begin(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.hub_sm_srv_apply(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.hub_sm_srv_finish(bigint, boolean, text, bigint[]) from public, anon, authenticated;
revoke execute on function hub_private.sm_tick(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function hub_private.sm_nightly() from public, anon, authenticated, service_role;
grant execute on function public.hub_sm_srv_begin(text, text, uuid) to service_role;
grant execute on function public.hub_sm_srv_apply(bigint, jsonb) to service_role;
grant execute on function public.hub_sm_srv_finish(bigint, boolean, text, bigint[]) to service_role;

-- Re-assert the grants on the replaced part 2 functions (create or replace keeps them, this is belt and braces).
revoke execute on function public.hub_sm_me() from public, anon;
revoke execute on function public.hub_sm_jobs(date, date, uuid) from public, anon;
revoke execute on function public.hub_sm_setup() from public, anon;
revoke execute on function public.hub_sm_agent_set(bigint, text, uuid, text) from public, anon;
grant execute on function public.hub_sm_me() to authenticated;
grant execute on function public.hub_sm_jobs(date, date, uuid) to authenticated;
grant execute on function public.hub_sm_setup() to authenticated;
grant execute on function public.hub_sm_agent_set(bigint, text, uuid, text) to authenticated;

-- Schedule. cron.schedule with a name replaces the job of that name, so re-running changes nothing.
select cron.schedule('hub-sm-tick', '*/20 * * * *', 'select hub_private.sm_tick()');
select cron.schedule('hub-sm-nightly', '41 7 * * *', 'select hub_private.sm_nightly()');
