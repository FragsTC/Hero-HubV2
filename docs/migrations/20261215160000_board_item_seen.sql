-- Workspace step 1: what each manager has already seen, so "New for you" clears per person.
-- Named hub_board_item_seen (not hub_board_seen) because public.hub_board_seen(uuid) is already the
-- function that clears a check-in item's New tag (20261207170000_board_checkin_new.sql).
-- One row per (person, item). A person reads and writes only their own rows. Rows go when the item is deleted.

create table if not exists public.hub_board_item_seen (
  user_id uuid not null default auth.uid(),
  item_id uuid not null references public.hub_board_items(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index if not exists hub_board_item_seen_user on public.hub_board_item_seen (user_id);
create index if not exists hub_board_item_seen_item on public.hub_board_item_seen (item_id);

alter table public.hub_board_item_seen enable row level security;

drop policy if exists hub_board_item_seen_select on public.hub_board_item_seen;
create policy hub_board_item_seen_select on public.hub_board_item_seen
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists hub_board_item_seen_insert on public.hub_board_item_seen;
create policy hub_board_item_seen_insert on public.hub_board_item_seen
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists hub_board_item_seen_update on public.hub_board_item_seen;
create policy hub_board_item_seen_update on public.hub_board_item_seen
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.hub_board_item_seen from anon, authenticated;
grant select, insert, update on public.hub_board_item_seen to authenticated;
