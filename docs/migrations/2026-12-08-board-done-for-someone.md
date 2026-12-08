# board_done_for_someone (applied 2026-12-08)

Adds hub_board_items.done_by, done_by_name, done_prev; RPCs public.hub_board_done_for(p_item, p_note) and public.hub_board_done_undo(p_item); quiet-comment guard in hub_private.board_on_comment; done_at trigger clears done_by fields when reopened. Notifies the owner (board_done_for) and the other party on undo (board_done_undo).
