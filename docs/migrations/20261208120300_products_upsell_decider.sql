-- Product upsells, part 4: who decided. hub_upsell_status (and a manager-logged hub_upsell_log) write
-- data.decidedBy = the deciding manager's uid, data.decidedByName = their name, data.decidedAt = now (epoch ms),
-- data.managerNote only when p_note is given. Back to 'submitted' removes all four.

create or replace function public.hub_upsell_status(p_id text, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.hub_upsells; d jsonb; old_st text; lines jsonb := '[]'::jsonb; l jsonb; moved int; short text[] := '{}';
        nowms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can approve or decline upsells.'; end if;
  if p_status is null or p_status not in ('approved', 'declined', 'submitted') then raise exception 'Pick approve, decline or undo.'; end if;
  select * into r from public.hub_upsells where id = p_id for update;
  if not found then raise exception 'That upsell wasn''t found. Refresh and try again.'; end if;
  old_st := coalesce(r.data ->> 'status', 'submitted');
  d := r.data || jsonb_build_object('status', p_status);
  if p_status = 'submitted' then
    d := d - 'decidedBy' - 'decidedByName' - 'decidedAt' - 'managerNote';
  else
    d := d || jsonb_build_object('decidedBy', auth.uid()::text, 'decidedByName', coalesce(hub_private.staff_name(auth.uid()), ''),
      'decidedAt', nowms);
    if btrim(coalesce(p_note, '')) <> '' then d := d || jsonb_build_object('managerNote', left(btrim(p_note), 500)); end if;
  end if;
  if p_status = 'approved' and (d -> 'rate') is null then d := d || jsonb_build_object('rate', 0.10); end if;

  if jsonb_array_length(hub_private.upsell_lines(r.data)) > 0 and (p_status = 'declined') <> (old_st = 'declined') then
    for l in select * from jsonb_array_elements(hub_private.upsell_lines(r.data)) loop
      if p_status = 'declined' then
        perform hub_private.hub_stock_move((l ->> 'product_id')::uuid, null, coalesce(l ->> 'place', r.data ->> 'place'),
          coalesce((l ->> 'taken')::int, 0), 'Upsell declined', p_id);
        l := l || jsonb_build_object('taken', 0);
      else
        moved := hub_private.hub_stock_move((l ->> 'product_id')::uuid, coalesce(l ->> 'place', r.data ->> 'place'), null,
          (l ->> 'qty')::int, 'Decline undone', p_id);
        if moved < (l ->> 'qty')::int then short := short || ((l ->> 'name') || ': sold ' || (l ->> 'qty') || ', had ' || moved); end if;
        l := l || jsonb_build_object('taken', moved);
      end if;
      lines := lines || jsonb_build_array(l);
    end loop;
    d := d || jsonb_build_object('products', lines);
  end if;

  perform set_config('hub.upsell_rpc', 'on', true);
  update public.hub_upsells set data = d where id = p_id;
  perform set_config('hub.upsell_rpc', '', true);
  perform hub_private.upsell_short(p_id, d, short);
end $$;
revoke execute on function public.hub_upsell_status(text, text, text) from public, anon;
grant execute on function public.hub_upsell_status(text, text, text) to authenticated;

-- Manager-logged (auto-approved) records get the same decider fields.
do $$
declare src text := pg_get_functiondef('public.hub_upsell_log(jsonb)'::regprocedure);
        old_line text := 'rec := rec || jsonb_build_object(''decidedBy'', coalesce(hub_private.staff_name(me), ''''), ''decidedAt'', nowms);';
        new_line text := 'rec := rec || jsonb_build_object(''decidedBy'', me::text, ''decidedByName'', coalesce(hub_private.staff_name(me), ''''), ''decidedAt'', nowms);';
begin
  if position(old_line in src) = 0 then raise exception 'hub_upsell_log decider line not found'; end if;
  execute replace(src, old_line, new_line);
end $$;
