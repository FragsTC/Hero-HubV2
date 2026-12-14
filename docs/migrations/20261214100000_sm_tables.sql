-- ServiceMinder jobs (docs/superpowers/specs/2026-12-13-serviceminder-jobs-design.md), part 1: tables and pilot access list.
-- A read-only copy of ServiceMinder appointments. The three public tables have RLS on, no policies and no client grants:
-- the app reads only through security definer functions that first check hub_sm_can().
-- hub_private.sm_access is the pilot list; sm_owner (a user id) is set by hand after applying, never in this file.

create table if not exists public.hub_sm_agents (
  id bigint primary key,
  name text not null default '',
  kind text not null default 'unknown' check (kind in ('truck', 'person', 'calendar', 'unknown')),
  user_id uuid,
  truck text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists public.hub_sm_jobs (
  id bigint primary key,
  contact_id bigint,
  service_id bigint,
  service text not null default '',
  status int,
  start_at timestamptz,
  duration_min int,
  total numeric(10,2),
  lines jsonb not null default '[]'::jsonb,
  agent_ids bigint[] not null default '{}',
  cust_name text not null default '',
  cust_street text not null default '',
  cust_city text not null default '',
  cust_zip text not null default '',
  cust_phone text not null default '',
  proposal_id bigint,
  rework_of bigint,
  removed boolean not null default false,
  first_seen timestamptz not null default now(),
  synced_at timestamptz not null default now()
);
create index if not exists hub_sm_jobs_start_idx on public.hub_sm_jobs (start_at);
create index if not exists hub_sm_jobs_agents_idx on public.hub_sm_jobs using gin (agent_ids);

create table if not exists public.hub_sm_home_trucks (
  user_id uuid primary key,
  agent_id bigint not null references public.hub_sm_agents(id)
);

create table if not exists hub_private.sm_runs (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  kind text not null check (kind in ('incremental', 'full', 'manual')),
  ok boolean,
  upserted int not null default 0,
  removed int not null default 0,
  error text
);

create table if not exists hub_private.sm_access (
  user_id uuid primary key
);

alter table public.hub_sm_jobs enable row level security;
alter table public.hub_sm_agents enable row level security;
alter table public.hub_sm_home_trucks enable row level security;
revoke all on public.hub_sm_jobs, public.hub_sm_agents, public.hub_sm_home_trucks from anon, authenticated;

insert into hub_private.settings (key, value) values ('sm_everyone', '') on conflict do nothing;
insert into hub_private.settings (key, value) values ('sm_sync_auth', encode(extensions.gen_random_bytes(32), 'hex')) on conflict do nothing;

create or replace function hub_private.sm_is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid()::text = hub_private.setting('sm_owner'), false);
$$;
revoke execute on function hub_private.sm_is_owner() from public, anon;
grant execute on function hub_private.sm_is_owner() to authenticated;

create or replace function public.hub_sm_can()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    exists (select 1 from public.hub_staff s where s.user_id = auth.uid() and s.active)
    and (coalesce(hub_private.setting('sm_everyone'), '') = '1'
         or exists (select 1 from hub_private.sm_access a where a.user_id = auth.uid())),
    false);
$$;
revoke execute on function public.hub_sm_can() from public, anon;
grant execute on function public.hub_sm_can() to authenticated;
