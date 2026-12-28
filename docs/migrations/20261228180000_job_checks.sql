-- Jobs clipboard wall: stops checked off by hand.
-- APPLIED to Hero HQ on 2026-12-28 as migration job_checks (Tim's OK: "Go live with check-off").
--
-- One row = a stop a manager checked off. Unchecking deletes the row. ServiceMinder's own "completed" status is read from
-- the jobs sync and needs no row here. Nothing in ServiceMinder changes.
--
-- job_id = the ServiceMinder appointment id, the same id hub_sm_jobs() returns (one id space for the Durham and Cary
-- accounts: hub_private.sm_all_jobs leaves out a Cary row whose id is already in the Durham table).
--
-- Adds: 1 table. Changes nothing that exists. To undo: drop table public.hub_job_checks.

create table public.hub_job_checks (
  job_id      bigint primary key,
  checked_at  timestamptz not null default now(),
  checked_by  uuid default auth.uid()
);

alter table public.hub_job_checks enable row level security;
revoke all on public.hub_job_checks from public, anon, authenticated;
grant select, insert, update, delete on public.hub_job_checks to authenticated;

-- Managers and admins who can open the Jobs page share one set of checks. Nobody else can see or change them.
create policy "managers read job checks" on public.hub_job_checks
  for select to authenticated using ((select public.hub_is_manager()) and (select public.hub_sm_can()));
create policy "managers check a stop" on public.hub_job_checks
  for insert to authenticated with check ((select public.hub_is_manager()) and (select public.hub_sm_can()));
create policy "managers check a stop again" on public.hub_job_checks
  for update to authenticated using ((select public.hub_is_manager()) and (select public.hub_sm_can()))
  with check ((select public.hub_is_manager()) and (select public.hub_sm_can()));
create policy "managers uncheck a stop" on public.hub_job_checks
  for delete to authenticated using ((select public.hub_is_manager()) and (select public.hub_sm_can()));
