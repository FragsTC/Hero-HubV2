-- Customer galaxy: archived customers.
-- APPLIED to Hero HQ on 2026-12-28 as migration galaxy_archive (Tim's OK: "Build it, return if they book").
--
-- One row = a customer a manager archived, so they leave the galaxy, its counts and its call lists. Bringing them back
-- deletes the row. Nothing in ServiceMinder changes, and hub_customer_galaxy() is untouched: the page puts the two together.
--
-- last_done = the customer's last finished job on the day they were archived. The page shows a customer again by itself
-- when they have a visit booked or a finished job later than this (src/galaxy/model.js, stillArchived).
--
-- acct + contact_id is the same pair the galaxy uses ('d' Durham office, 'c' Cary office).
--
-- Adds: 1 table. Changes nothing that exists. To undo: drop table public.hub_galaxy_archive.

create table public.hub_galaxy_archive (
  acct         text not null check (acct in ('d', 'c')),
  contact_id   bigint not null,
  last_done    date not null,
  archived_at  timestamptz not null default now(),
  archived_by  uuid default auth.uid(),
  primary key (acct, contact_id)
);

alter table public.hub_galaxy_archive enable row level security;
revoke all on public.hub_galaxy_archive from public, anon, authenticated;
grant select, insert, update, delete on public.hub_galaxy_archive to authenticated;

-- Managers and admins share one archive. Nobody else can see or change it.
create policy "managers read the galaxy archive" on public.hub_galaxy_archive
  for select to authenticated using ((select public.hub_is_manager()));
create policy "managers archive" on public.hub_galaxy_archive
  for insert to authenticated with check ((select public.hub_is_manager()));
create policy "managers archive again" on public.hub_galaxy_archive
  for update to authenticated using ((select public.hub_is_manager())) with check ((select public.hub_is_manager()));
create policy "managers bring back" on public.hub_galaxy_archive
  for delete to authenticated using ((select public.hub_is_manager()));
