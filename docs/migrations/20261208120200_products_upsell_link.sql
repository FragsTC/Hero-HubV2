-- Product upsells with truck stock, part 3: product sales inside hub_upsells.
-- A record may carry data.products = [{product_id, name, qty, price, earn, place, taken}] and data.place; amount is
-- service_amount + products_total. Earnings = rate (10%) of the service part + sum(qty * earn). Points keep using amount.
-- Logging, approving/declining/undo, deleting and the Service Minder tick go through RPCs that also move stock.
-- Records without products keep working exactly as before (direct writes stay allowed for them).

create or replace function hub_private.upsell_lines(d jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(d -> 'products') = 'array' then d -> 'products' else '[]'::jsonb end;
$$;

-- What the tech earns on an approved record.
create or replace function hub_private.upsell_earned(d jsonb)
returns numeric language sql immutable set search_path = '' as $$
  select round(greatest(hub_private.num(d ->> 'amount') - coalesce(pt.total, 0), 0)
               * coalesce(nullif(least(greatest(hub_private.num(d ->> 'rate'), 0), 1), 0), 0.10)
               + coalesce(pt.earn, 0), 2)
  from (select sum(hub_private.num(l ->> 'qty') * hub_private.num(l ->> 'price')) as total,
               sum(hub_private.num(l ->> 'qty') * hub_private.num(l ->> 'earn')) as earn
        from jsonb_array_elements(hub_private.upsell_lines(d)) l) pt;
$$;

-- "Faucet cover × 3, Gutter stick × 1", or null.
create or replace function hub_private.upsell_products_text(d jsonb)
returns text language sql immutable set search_path = '' as $$
  select string_agg((l ->> 'name') || ' × ' || (l ->> 'qty'), ', ') from jsonb_array_elements(hub_private.upsell_lines(d)) l;
$$;

-- Payroll / TV earnings: same rows as before, per-unit earnings for product lines.
create or replace function hub_private.earned_rows(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(staff_id text, ts timestamp with time zone, kind text, usd numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select lower(btrim(u.data ->> 'staff_id')), hub_private.upsell_at(u.data, u.updated_at), 'up',
         hub_private.upsell_earned(u.data)
  from public.hub_upsells u
  where u.data ->> 'status' = 'approved' and coalesce(btrim(u.data ->> 'staff_id'), '') <> ''
    and hub_private.upsell_at(u.data, u.updated_at) >= p_from and hub_private.upsell_at(u.data, u.updated_at) < p_to
  union all
  select lower(btrim(l.data ->> 'staff_id')), coalesce(hub_private.ms_ts(l.data ->> 'ts'), l.created_at), l.data ->> 'category',
         case l.data ->> 'category'
           when 'star5' then 15 * v.q
           when 'hc_bronze' then 40 * v.q
           when 'hc_silver' then 60 * v.q
           when 'hc_gold' then 90 * v.q
           when 'referral' then 50 * v.q
           when 'newhire' then 250 * v.q
           when 'commercial' then least(round(greatest(v.val, 0) * 0.05, 2), 500)
           else 0 end
  from public.hub_leaderboard l
  cross join lateral (select case when l.data ? 'value' then hub_private.num(l.data ->> 'value') else 1 end as val) v0
  cross join lateral (select v0.val, greatest(round(v0.val), 0)::int as q) v
  where coalesce(l.data ->> 'source', '') <> 'upsell'
    and l.data ->> 'category' in ('star5', 'hc_bronze', 'hc_silver', 'hc_gold', 'referral', 'newhire', 'commercial')
    and coalesce(btrim(l.data ->> 'staff_id'), '') <> ''
    and coalesce(hub_private.ms_ts(l.data ->> 'ts'), l.created_at) >= p_from
    and coalesce(hub_private.ms_ts(l.data ->> 'ts'), l.created_at) < p_to;
$function$;

-- Approval trigger: unchanged leaderboard entry; the "You earn" line and the title use the product rule / lines.
create or replace function hub_private.on_upsell()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare st text; old_st text; amt text; sid text; who text; what text;
begin
  begin
    if tg_op = 'DELETE' then
      delete from public.hub_leaderboard where id = 'upsell-' || old.id;
      return null;
    end if;
    st := coalesce(new.data ->> 'status', 'submitted');
    if st = 'approved' then
      insert into public.hub_leaderboard (id, data) values ('upsell-' || new.id, jsonb_build_object(
        'id', 'upsell-' || new.id, 'staff_id', new.data ->> 'staff_id', 'employee', coalesce(new.data ->> 'employee', ''),
        'category', 'upsells', 'value', 1, 'date', coalesce(nullif(new.data ->> 'date', ''), to_char(now(), 'YYYY-MM-DD')),
        'ts', (extract(epoch from now()) * 1000)::bigint, 'source', 'upsell', 'upsell_id', new.id))
      on conflict (id) do update set data = excluded.data;
    else
      delete from public.hub_leaderboard where id = 'upsell-' || new.id;
    end if;
  exception when others then raise warning 'hub upsell leaderboard (%): %', coalesce(new.id, old.id), sqlerrm; end;

  begin
    amt := '$' || to_char(coalesce(nullif(new.data ->> 'amount', '')::numeric, 0), 'FM999,990.00');
    sid := new.data ->> 'staff_id';
    who := coalesce(nullif(new.data ->> 'employee', ''), nullif(new.created_by_name, ''), 'Someone');
    what := coalesce(nullif(trim(new.data ->> 'service'), ''), hub_private.upsell_products_text(new.data), 'an upsell')
            || coalesce(' for ' || nullif(trim(new.data ->> 'customer'), ''), '');
    old_st := case when tg_op = 'UPDATE' then coalesce(old.data ->> 'status', 'submitted') else null end;
    if tg_op = 'INSERT' and st = 'submitted' then
      perform hub_private.notify(hub_private.managers(new.created_by), 'upsell', 'Upsell to approve: ' || amt || ' from ' || who, left(what, 200), '#upsells', new.id);
    elsif st in ('approved', 'declined') and st is distinct from old_st
          and sid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and sid::uuid is distinct from auth.uid() then
      perform hub_private.notify(array[sid::uuid], 'upsell',
        case st when 'approved' then 'Upsell approved: ' || amt else 'Upsell declined: ' || amt end,
        case st when 'approved' then left(what, 160) || '. You earn ' || '$' || to_char(hub_private.upsell_earned(new.data), 'FM999,990.00') || '.'
          else coalesce(nullif(trim(new.data ->> 'managerNote'), ''), 'Ask a manager about it.') end,
        '#upsells', new.id);
    end if;
  exception when others then raise warning 'hub notifications (upsell %): %', new.id, sqlerrm; end;
  return null;
end $function$;

-- Records with products only change through the RPCs below (they set hub.upsell_rpc for their own writes), so a
-- count can't drift from its record. Old records (no products) are not touched by this guard.
create or replace function hub_private.upsell_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare had boolean; has boolean;
begin
  if coalesce(current_setting('hub.upsell_rpc', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  had := tg_op <> 'INSERT' and jsonb_array_length(hub_private.upsell_lines(old.data)) > 0;
  has := tg_op <> 'DELETE' and jsonb_array_length(hub_private.upsell_lines(new.data)) > 0;
  if tg_op = 'INSERT' and has then raise exception 'Log product sales with the upsell form.'; end if;
  if tg_op = 'DELETE' then
    if had then raise exception 'Delete product sales from the upsell list.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (had or has) and (
       old.data -> 'products' is distinct from new.data -> 'products'
    or old.data -> 'place' is distinct from new.data -> 'place'
    or old.data -> 'amount' is distinct from new.data -> 'amount'
    or coalesce(old.data ->> 'status', 'submitted') is distinct from coalesce(new.data ->> 'status', 'submitted')) then
    raise exception 'Change product sales from the upsell list.';
  end if;
  return new;
end $$;
drop trigger if exists hub_products_guard on public.hub_upsells;
create trigger hub_products_guard before insert or update or delete on public.hub_upsells
  for each row execute function hub_private.upsell_guard();

-- Tell managers a sale took more than the place had.
create or replace function hub_private.upsell_short(p_id text, d jsonb, p_short text[])
returns void language sql security definer set search_path = '' as $$
  select hub_private.notify(hub_private.managers(auth.uid()), 'stock_short',
    coalesce(d ->> 'place', 'A truck') || ' was short for a sale',
    coalesce(nullif(d ->> 'employee', ''), 'Someone') || ' logged more than ' || coalesce(d ->> 'place', 'the truck') || ' had: '
      || array_to_string(p_short, '; ') || coalesce(' (' || nullif(btrim(d ->> 'customer'), '') || ')', '')
      || '. They may have come from the shop. Check the counts.',
    '#products', p_id)
  where cardinality(p_short) > 0;
$$;

-- Log an upsell. p_data as js/upsells.js builds it (staff_id, employee, service, amount = the service part, customer,
-- address, date, notes) plus products: [{product_id, qty}] and optional place. Returns the new record id.
create or replace function public.hub_upsell_log(p_data jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  d jsonb := coalesce(p_data, '{}'::jsonb); mgr boolean := public.hub_is_manager(); me uuid := auth.uid();
  subj uuid; svc text; svc_amt numeric; cust text; addr text; dt text; st text; nowms bigint;
  e jsonb; pid uuid; q numeric; want jsonb := '{}'::jsonb; pr public.hub_products;
  lines jsonb := '[]'::jsonb; ptotal numeric := 0; pearn numeric := 0; pl text; truck text;
  moved int; short text[] := '{}'; new_id text; rec jsonb;
begin
  if not public.hub_is_staff() then raise exception 'Sign in to log an upsell.'; end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'Bad upsell.'; end if;

  -- Who it's for: same rule as the hub_set_subject trigger.
  if not mgr then subj := me;
  else subj := coalesce(hub_private.try_uuid(lower(btrim(d ->> 'staff_id'))), public.hub_staff_by_name(d ->> 'employee'), me);
  end if;
  if not exists (select 1 from public.hub_staff s where s.user_id = subj) then raise exception 'That person isn''t on the staff list.'; end if;

  svc := left(btrim(coalesce(d ->> 'service', '')), 80);
  if lower(svc) = 'none' then svc := ''; end if;
  svc_amt := case when svc = '' then 0 else round(coalesce(hub_private.jnum(d ->> 'amount'), 0), 2) end;

  if jsonb_typeof(d -> 'products') = 'array' then
    for e in select * from jsonb_array_elements(d -> 'products') loop
      q := hub_private.jnum(e ->> 'qty');
      if q is null or q <> trunc(q) or q < 0 or q > 999 then raise exception 'Enter how many of each product, 1 to 999.'; end if;
      continue when q = 0;
      pid := hub_private.try_uuid(e ->> 'product_id');
      if pid is null or not exists (select 1 from public.hub_products x where x.id = pid and x.active) then
        raise exception 'That product isn''t for sale anymore. Refresh and try again.';
      end if;
      want := want || jsonb_build_object(pid::text, coalesce((want ->> pid::text)::int, 0) + q::int);
      if (want ->> pid::text)::int > 999 then raise exception 'Enter how many of each product, 1 to 999.'; end if;
    end loop;
  end if;

  if svc = '' and want = '{}'::jsonb then raise exception 'Pick what you sold.'; end if;
  if svc <> '' and svc_amt <= 0 then raise exception 'Enter the upsell amount in dollars.'; end if;
  if svc_amt >= 1000000 then raise exception 'Enter an amount under $1,000,000.'; end if;
  cust := left(btrim(coalesce(d ->> 'customer', '')), 120);
  addr := left(btrim(coalesce(d ->> 'address', '')), 200);
  if cust = '' then raise exception 'Add the customer’s name so a manager can check the invoice.'; end if;
  if addr = '' then raise exception 'Add the customer’s address so a manager can match it to the job.'; end if;

  if want <> '{}'::jsonb then
    truck := hub_private.staff_truck(subj);
    if mgr and btrim(coalesce(d ->> 'place', '')) <> '' then pl := hub_private.stock_place(d ->> 'place');
    elsif truck is not null then pl := hub_private.stock_place(truck);
    else pl := hub_private.stock_place(d ->> 'place');
    end if;
    if pl is null then raise exception 'Pick where the products came from.'; end if;
  end if;

  dt := case when coalesce(d ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' then d ->> 'date' else to_char(hub_private.today_et(), 'YYYY-MM-DD') end;
  nowms := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  new_id := nowms::text || '-' || substr(md5(gen_random_uuid()::text), 1, 8);
  st := case when mgr then 'approved' else 'submitted' end;

  -- Units leave the place now (clamped at zero); the record keeps what was really taken per line.
  for pr in select x.* from public.hub_products x where x.id::text in (select jsonb_object_keys(want)) order by x.pos, x.name loop
    q := (want ->> pr.id::text)::int;
    moved := hub_private.hub_stock_move(pr.id, pl, null, q::int, 'Sold', new_id);
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'qty', q::int,
      'price', pr.price, 'earn', pr.earn, 'place', pl, 'taken', moved));
    ptotal := ptotal + q * pr.price;
    pearn := pearn + q * pr.earn;
    if moved < q then short := short || (pr.name || ': sold ' || q::int || ', had ' || moved); end if;
  end loop;

  rec := jsonb_build_object('staff_id', subj::text, 'employee', coalesce(hub_private.staff_name(subj), ''),
    'service', svc, 'service_amount', svc_amt, 'amount', svc_amt + ptotal, 'customer', cust, 'address', addr,
    'date', dt, 'notes', left(btrim(coalesce(d ->> 'notes', '')), 1000), 'rate', 0.10, 'status', st, 'ts', nowms);
  if mgr then rec := rec || jsonb_build_object('decidedBy', me::text, 'decidedByName', coalesce(hub_private.staff_name(me), ''), 'decidedAt', nowms); end if;
  if lines <> '[]'::jsonb then
    rec := rec || jsonb_build_object('products', lines, 'place', pl, 'products_total', ptotal, 'products_earn', pearn);
  end if;

  perform set_config('hub.upsell_rpc', 'on', true);
  insert into public.hub_upsells (id, data) values (new_id, rec);
  perform set_config('hub.upsell_rpc', '', true);
  perform hub_private.upsell_short(new_id, rec, short);
  return new_id;
end $$;

-- Approve / decline / undo (p_status 'submitted'). Declining puts the units back where they came from; undoing a
-- decline takes them off again (clamped, shortfall tells managers). p_note is the decline reason the tech sees.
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
    d := d - 'decidedBy' - 'decidedAt' - 'managerNote';
  else
    d := d || jsonb_build_object('decidedBy', coalesce(hub_private.staff_name(auth.uid()), ''), 'decidedAt', nowms);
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

-- Delete an upsell (managers, or the tech who logged it while it's still waiting). Units go back unless it was declined.
create or replace function public.hub_upsell_delete(p_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.hub_upsells; l jsonb;
begin
  if not public.hub_is_staff() then raise exception 'Sign in to delete an upsell.'; end if;
  select * into r from public.hub_upsells where id = p_id for update;
  if not found then raise exception 'That upsell wasn''t found. Refresh and try again.'; end if;
  if not public.hub_is_manager()
     and not (r.created_by = auth.uid() and coalesce(r.data ->> 'status', 'submitted') = 'submitted') then
    raise exception 'Only a manager can delete this upsell.';
  end if;
  if coalesce(r.data ->> 'status', 'submitted') <> 'declined' then
    for l in select * from jsonb_array_elements(hub_private.upsell_lines(r.data)) loop
      perform hub_private.hub_stock_move((l ->> 'product_id')::uuid, null, coalesce(l ->> 'place', r.data ->> 'place'),
        coalesce((l ->> 'taken')::int, 0), 'Upsell deleted', p_id);
    end loop;
  end if;
  perform set_config('hub.upsell_rpc', 'on', true);
  delete from public.hub_upsells where id = p_id;
  perform set_config('hub.upsell_rpc', '', true);
end $$;

-- Service Minder list: tick (p_done true) stamps data.sm_entered_at (epoch ms), sm_entered_by (name), sm_entered_by_id.
create or replace function public.hub_upsell_sm_tick(p_id text, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.hub_upsells; d jsonb;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can tick the Service Minder list.'; end if;
  select * into r from public.hub_upsells where id = p_id for update;
  if not found then raise exception 'That upsell wasn''t found. Refresh and try again.'; end if;
  if coalesce(p_done, false) then
    d := r.data || jsonb_build_object('sm_entered_at', (extract(epoch from clock_timestamp()) * 1000)::bigint,
      'sm_entered_by', coalesce(hub_private.staff_name(auth.uid()), ''), 'sm_entered_by_id', auth.uid()::text);
  else
    d := r.data - 'sm_entered_at' - 'sm_entered_by' - 'sm_entered_by_id';
  end if;
  update public.hub_upsells set data = d where id = p_id;
end $$;

revoke execute on function public.hub_upsell_log(jsonb) from public, anon;
revoke execute on function public.hub_upsell_status(text, text, text) from public, anon;
revoke execute on function public.hub_upsell_delete(text) from public, anon;
revoke execute on function public.hub_upsell_sm_tick(text, boolean) from public, anon;
grant execute on function public.hub_upsell_log(jsonb) to authenticated;
grant execute on function public.hub_upsell_status(text, text, text) to authenticated;
grant execute on function public.hub_upsell_delete(text) to authenticated;
grant execute on function public.hub_upsell_sm_tick(text, boolean) to authenticated;
