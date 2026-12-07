-- Board items Claude's check-in routines add: top of their section, tagged New until the board's owner opens them.
-- Applied to project nppnaqupnfxxfbnihcoy on 2026-12-07 as four migrations:
-- board_checkin_new_on_top, board_touch_ignores_checkin_new, board_checkin_new_restore_updated_at, board_checkin_new_move_to_top.

alter table public.hub_board_items add column if not exists checkin_new boolean not null default false;

create or replace function hub_private.board_top_pos(p_board uuid, p_group uuid)
returns double precision language sql stable security definer set search_path to '' as $$
  select coalesce(min(i.pos), 1) - 1 from public.hub_board_items i where i.board_id = p_board and i.group_id is not distinct from p_group;
$$;
revoke all on function hub_private.board_top_pos(uuid, uuid) from public, anon, authenticated;

-- hub_board_checkin_upsert: inserts use hub_private.board_top_pos (not board_next_pos) and set checkin_new = true;
-- an update that moves an item to another section also puts it at the top. Everything else is unchanged.

-- The board's owner opening an item clears its New tag.
create or replace function public.hub_board_seen(p_item uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.hub_board_items i set checkin_new = false
  from public.hub_boards b
  where i.id = p_item and b.id = i.board_id and b.owner = auth.uid() and i.checkin_new;
end $$;
revoke all on function public.hub_board_seen(uuid) from public, anon;
grant execute on function public.hub_board_seen(uuid) to authenticated;

-- hub_board_touch: clearing checkin_new alone does not change updated_at.
CREATE OR REPLACE FUNCTION public.hub_board_touch()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'hub_board_items' and (to_jsonb(new) - 'checkin_new' - 'updated_at') = (to_jsonb(old) - 'checkin_new' - 'updated_at') then
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.updated_at := now();
  return new;
end $function$;

-- One-off data step: open routine items from the last 7 days were tagged New and moved to the top of their sections, newest first.
