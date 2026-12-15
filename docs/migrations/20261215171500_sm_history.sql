-- ServiceMinder job history for the widget board (Due for a repeat, new vs repeat customers).
-- A separate table so the live sync (hub_sm_jobs, hub-sm-sync) and every Hero HQ page that reads it are untouched.
-- Filled once by the edge function hub-sm-history (read-only toward ServiceMinder): jobs from 2 years ago up to the
-- day before hub_sm_jobs' own history starts. No phones, no street addresses: name, town, service, total, date only.

create table if not exists public.hub_sm_history (
  id          bigint primary key,          -- ServiceMinder AppointmentId
  contact_id  bigint,
  start_at    timestamptz not null,
  status      smallint,                    -- 0 unscheduled, 1 scheduled, 2 on site, 3 completed, 4 cancelled
  service     text,
  total       numeric,
  agent_ids   bigint[] not null default '{}',
  cust_name   text,
  cust_city   text,
  pulled_at   timestamptz not null default now()
);
create index if not exists hub_sm_history_contact on public.hub_sm_history (contact_id, start_at desc);

-- Same lock-down as hub_sm_jobs: RLS on, no policies, no grants to app roles. Only the service role and the
-- database owner (Tim's Supabase connector) read it.
alter table public.hub_sm_history enable row level security;
revoke all on public.hub_sm_history from anon, authenticated;

-- The edge function proves it was called by the database scheduler secret, the same one hub-sm-sync uses.
create or replace function public.hub_sm_history_ok(p_secret text)
returns boolean language sql security definer set search_path = '' as $$
  select coalesce(hub_private.setting('sm_sync_auth'), '') <> '' and p_secret = hub_private.setting('sm_sync_auth');
$$;
revoke all on function public.hub_sm_history_ok(text) from public, anon, authenticated;
grant execute on function public.hub_sm_history_ok(text) to service_role;

-- Rows in, from the edge function only. Upsert by AppointmentId, so a second run changes nothing.
create or replace function public.hub_sm_history_apply(p_jobs jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.hub_sm_history (id, contact_id, start_at, status, service, total, agent_ids, cust_name, cust_city)
  select (j->>'id')::bigint, nullif(j->>'contact_id','')::bigint,
         ((j->>'start_local')::timestamp at time zone 'America/New_York'),
         nullif(j->>'status','')::smallint, j->>'service', nullif(j->>'total','')::numeric,
         coalesce((select array_agg((a->>'id')::bigint) from jsonb_array_elements(coalesce(j->'agents','[]')) a), '{}'),
         nullif(j->>'name',''), nullif(j->>'city','')
    from jsonb_array_elements(coalesce(p_jobs, '[]')) j
   where j->>'id' is not null and j->>'start_local' is not null
  on conflict (id) do update set contact_id = excluded.contact_id, start_at = excluded.start_at, status = excluded.status,
    service = excluded.service, total = excluded.total, agent_ids = excluded.agent_ids, cust_name = excluded.cust_name,
    cust_city = excluded.cust_city, pulled_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.hub_sm_history_apply(jsonb) from public, anon, authenticated;
grant execute on function public.hub_sm_history_apply(jsonb) to service_role;
