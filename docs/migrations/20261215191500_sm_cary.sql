-- Cary's ServiceMinder jobs for the ServiceMinder widgets (Tim, 2026-12-15: "factor in the Cary serviceminder API").
-- A separate table, so the Durham sync (hub_sm_jobs, hub-sm-sync) and every Hero HQ page that reads it are untouched.
-- Filled by the edge function hub-sm-history with "account":"cary" (read-only toward ServiceMinder):
-- once for the last 2 years, then every 20 minutes for last month through 60 days ahead.
-- No phones, no street addresses: name, town, service, total, date, status, crew only.

create table if not exists public.hub_sm_cary_jobs (
  id           bigint primary key,          -- ServiceMinder AppointmentId (Cary account)
  contact_id   bigint,
  start_at     timestamptz not null,
  status       smallint,                    -- 0 unscheduled, 1 scheduled, 2 on site, 3 completed, 4 cancelled
  service      text,
  total        numeric,
  agent_ids    bigint[] not null default '{}',
  agent_names  text[] not null default '{}', -- to spot Cary's estimate ("QUOTES") calendar by name
  cust_name    text,
  cust_city    text,
  pulled_at    timestamptz not null default now()
);
create index if not exists hub_sm_cary_jobs_start on public.hub_sm_cary_jobs (start_at);
create index if not exists hub_sm_cary_jobs_contact on public.hub_sm_cary_jobs (contact_id, start_at desc);

-- Same lock-down as hub_sm_jobs: RLS on, no policies, no grants to app roles.
alter table public.hub_sm_cary_jobs enable row level security;
revoke all on public.hub_sm_cary_jobs from anon, authenticated;

-- Rows in, from the edge function only. Upsert by AppointmentId. When p_from/p_through are given (a full window
-- pull), jobs in that window that ServiceMinder no longer returns are deleted (removed or moved out of the window).
create or replace function public.hub_sm_cary_apply(p_jobs jsonb, p_from date default null, p_through date default null)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.hub_sm_cary_jobs (id, contact_id, start_at, status, service, total, agent_ids, agent_names, cust_name, cust_city)
  select (j->>'id')::bigint, nullif(j->>'contact_id','')::bigint,
         ((j->>'start_local')::timestamp at time zone 'America/New_York'),
         nullif(j->>'status','')::smallint, j->>'service', nullif(j->>'total','')::numeric,
         coalesce((select array_agg((a->>'id')::bigint) from jsonb_array_elements(coalesce(j->'agents','[]')) a), '{}'),
         coalesce((select array_agg(a->>'name') from jsonb_array_elements(coalesce(j->'agents','[]')) a), '{}'),
         nullif(j->>'name',''), nullif(j->>'city','')
    from jsonb_array_elements(coalesce(p_jobs, '[]')) j
   where j->>'id' is not null and j->>'start_local' is not null
  on conflict (id) do update set contact_id = excluded.contact_id, start_at = excluded.start_at, status = excluded.status,
    service = excluded.service, total = excluded.total, agent_ids = excluded.agent_ids, agent_names = excluded.agent_names,
    cust_name = excluded.cust_name, cust_city = excluded.cust_city, pulled_at = now();
  get diagnostics n = row_count;
  if p_from is not null and p_through is not null then
    delete from public.hub_sm_cary_jobs c
     where (c.start_at at time zone 'America/New_York')::date between p_from and p_through
       and not exists (select 1 from jsonb_array_elements(coalesce(p_jobs, '[]')) j where (j->>'id')::bigint = c.id);
  end if;
  return n;
end $$;
revoke all on function public.hub_sm_cary_apply(jsonb, date, date) from public, anon, authenticated;
grant execute on function public.hub_sm_cary_apply(jsonb, date, date) to service_role;

-- Every 20 minutes: last month through 60 days ahead, Cary account.
select cron.schedule('hub-sm-cary-sync', '7,27,47 * * * *', $cron$
  select net.http_post(
    url := 'https://nppnaqupnfxxfbnihcoy.supabase.co/functions/v1/hub-sm-history',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sm-sync', hub_private.setting('sm_sync_auth')),
    body := jsonb_build_object('kind', 'sync', 'account', 'cary',
      'from', to_char(date_trunc('month', now() at time zone 'America/New_York') - interval '1 month', 'YYYY-MM-DD'),
      'through', to_char((now() at time zone 'America/New_York') + interval '60 days', 'YYYY-MM-DD')),
    timeout_milliseconds := 60000);
$cron$);
