-- Product upsells with truck stock, part 2: the one function that changes a count (hub_private.hub_stock_move),
-- low/reorder alerts, and the manager / tech RPCs: hub_product_save, hub_stock_adjust, hub_stock_topup.

-- Every active staff member whose Team Directory truck is p_truck.
create or replace function hub_private.truck_techs(p_truck text)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct s.user_id), '{}') from public.hub_staff s
  where s.active and btrim(coalesce(p_truck, '')) <> '' and lower(btrim(p_truck)) <> 'shop'
    and lower(coalesce(hub_private.staff_truck(s.user_id), '')) = lower(btrim(p_truck));
$$;

-- A place as stored in hub_stock: 'shop', or a truck spelled the way it already is (stock rows, then the Team
-- Directory), else as typed. Null when blank.
create or replace function hub_private.stock_place(p text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare t text := btrim(coalesce(p, '')); hit text;
begin
  if t = '' then return null; end if;
  if lower(t) = 'shop' then return 'shop'; end if;
  if length(t) > 40 then raise exception 'That place name is too long.'; end if;
  select z.x into hit from (
    select s.place as x, 1 as o from public.hub_stock s where lower(s.place) = lower(t)
    union all
    select btrim(f.data ->> 'truck'), 2 from public.hub_profiles f where lower(btrim(f.data ->> 'truck')) = lower(t)
  ) z order by z.o, z.x limit 1;
  return coalesce(hit, t);
end $$;

-- Move up to p_qty units of a product: p_from null = units come in (delivery, count up, returned sale),
-- p_to null = units go out (sold, count down). Never below zero: it moves what p_from has and returns that number.
-- Both counts are locked (for update, fixed order) so two people logging on the same truck at once queue up.
-- Writes one hub_stock_moves row. Alerts: a truck dropping to the product's low_at tells that truck's tech(s);
-- the shop dropping to reorder_at tells the managers.
create or replace function hub_private.hub_stock_move(p_product uuid, p_from text, p_to text, p_qty int,
  p_reason text, p_upsell text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare pr public.hub_products; have int; moved int; after_from int;
begin
  if p_qty is null or p_qty <= 0 then return 0; end if;
  if p_from is null and p_to is null then raise exception 'A stock move needs a place.'; end if;
  if p_from is not distinct from p_to then return 0; end if;
  select * into pr from public.hub_products where id = p_product;
  if not found then raise exception 'That product wasn''t found.'; end if;

  insert into public.hub_stock (product_id, place, qty)
  select p_product, x, 0 from unnest(array[p_from, p_to]) x where x is not null
  on conflict (product_id, place) do nothing;
  perform 1 from public.hub_stock s
   where s.product_id = p_product and s.place in (p_from, p_to)
   order by s.place
   for update;

  if p_from is not null then
    select s.qty into have from public.hub_stock s where s.product_id = p_product and s.place = p_from;
    moved := least(p_qty, have);
  else
    moved := p_qty;
  end if;
  if moved <= 0 then return 0; end if;

  if p_from is not null then
    update public.hub_stock set qty = qty - moved, updated_at = now() where product_id = p_product and place = p_from;
  end if;
  if p_to is not null then
    update public.hub_stock set qty = qty + moved, updated_at = now() where product_id = p_product and place = p_to;
  end if;
  insert into public.hub_stock_moves (product_id, from_place, to_place, qty, reason, upsell_id, actor, actor_name)
  values (p_product, p_from, p_to, moved, left(coalesce(p_reason, ''), 200), p_upsell, auth.uid(),
          coalesce(hub_private.staff_name(auth.uid()), ''));

  if p_from is not null and pr.active then
    after_from := have - moved;
    if p_from = 'shop' then
      if have > pr.reorder_at and after_from <= pr.reorder_at then
        perform hub_private.notify(hub_private.managers(null), 'stock_reorder', 'Time to reorder ' || pr.name,
          'The shop has ' || after_from || ' left (reorder at ' || pr.reorder_at || ').', '#products', pr.id::text);
      end if;
    elsif have > pr.low_at and after_from <= pr.low_at then
      perform hub_private.notify(hub_private.truck_techs(p_from), 'stock_low', p_from || ' is low on ' || pr.name,
        after_from || ' left on the truck.' || case when pr.carry > after_from
          then ' The morning top-up brings it back to ' || pr.carry || '.' else '' end, '#products', pr.id::text);
    end if;
  end if;
  return moved;
end $$;
revoke execute on function hub_private.hub_stock_move(uuid, text, text, int, text, text) from public, anon, authenticated;

-- Create (p_id null) or edit a product. Keys in p: name, photo, price, earn, carry, low_at, reorder_at, active, pos.
-- On edit only the keys present change.
create or replace function public.hub_product_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.hub_products; k text; v numeric;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can edit products.'; end if;
  p := coalesce(p, '{}'::jsonb);
  if jsonb_typeof(p) <> 'object' then raise exception 'Bad product.'; end if;
  if p_id is not null then
    select * into r from public.hub_products where id = p_id for update;
    if not found then raise exception 'That product wasn''t found.'; end if;
  else
    r.id := gen_random_uuid(); r.name := ''; r.photo := ''; r.price := null; r.earn := 0;
    r.carry := 0; r.low_at := 0; r.reorder_at := 0; r.active := true;
    select coalesce(max(x.pos), -1) + 1 into r.pos from public.hub_products x;
  end if;

  if p ? 'name' then r.name := left(btrim(coalesce(p ->> 'name', '')), 80); end if;
  if p ? 'photo' then r.photo := left(btrim(coalesce(p ->> 'photo', '')), 300); end if;
  if p ? 'price' then r.price := round(hub_private.jnum(p ->> 'price'), 2); end if;
  if p ? 'earn' then r.earn := round(coalesce(hub_private.jnum(p ->> 'earn'), case when btrim(coalesce(p ->> 'earn', '')) = '' then 0 end), 2); end if;
  foreach k in array array['carry', 'low_at', 'reorder_at'] loop
    if p ? k then
      v := hub_private.jnum(p ->> k);
      if v is null or v <> trunc(v) or v < 0 or v > 999 then
        raise exception 'Carry, low alert and reorder levels are whole numbers from 0 to 999.';
      end if;
      case k when 'carry' then r.carry := v::int; when 'low_at' then r.low_at := v::int; else r.reorder_at := v::int; end case;
    end if;
  end loop;
  if p ? 'active' then
    if lower(coalesce(p ->> 'active', '')) not in ('true', 'false') then raise exception 'Bad product.'; end if;
    r.active := (p ->> 'active')::boolean;
  end if;
  if p ? 'pos' then
    v := hub_private.jnum(p ->> 'pos');
    if v is null or v <> trunc(v) or abs(v) > 100000 then raise exception 'Bad product.'; end if;
    r.pos := v::int;
  end if;

  if r.name = '' then raise exception 'Add the product name.'; end if;
  if r.price is null or r.price <= 0 or r.price >= 100000 then raise exception 'Enter a price between $0.01 and $99,999.'; end if;
  if r.earn is null or r.earn < 0 or r.earn >= 100000 then raise exception 'Enter what the tech earns per unit, $0 or more.'; end if;
  if exists (select 1 from public.hub_products x where lower(btrim(x.name)) = lower(r.name) and x.id <> r.id) then
    raise exception 'There''s already a product called %.', r.name;
  end if;

  if p_id is null then
    insert into public.hub_products (id, name, photo, price, earn, carry, low_at, reorder_at, active, pos)
    values (r.id, r.name, r.photo, r.price, r.earn, r.carry, r.low_at, r.reorder_at, r.active, r.pos);
    insert into public.hub_stock (product_id, place, qty) values (r.id, 'shop', 0) on conflict do nothing;
  else
    update public.hub_products set name = r.name, photo = r.photo, price = r.price, earn = r.earn, carry = r.carry,
      low_at = r.low_at, reorder_at = r.reorder_at, active = r.active, pos = r.pos, updated_at = now()
    where id = r.id;
  end if;
  return r.id;
end $$;

-- Set a place's count (received a delivery, counted the shelf, damaged). Writes the difference as one move.
create or replace function public.hub_stock_adjust(p_product uuid, p_place text, p_qty int, p_reason text)
returns int language plpgsql security definer set search_path = '' as $$
declare pl text; have int; why text := left(btrim(coalesce(p_reason, '')), 200);
begin
  if not public.hub_is_manager() then raise exception 'Only managers can change stock counts.'; end if;
  if not exists (select 1 from public.hub_products where id = p_product) then raise exception 'That product wasn''t found.'; end if;
  pl := hub_private.stock_place(p_place);
  if pl is null then raise exception 'Pick a place.'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 99999 then raise exception 'Enter a count of 0 or more.'; end if;
  if why = '' then raise exception 'Add a reason, like a delivery or a shelf count.'; end if;
  insert into public.hub_stock (product_id, place, qty) values (p_product, pl, 0) on conflict do nothing;
  select s.qty into have from public.hub_stock s where s.product_id = p_product and s.place = pl for update;
  if p_qty > have then
    perform hub_private.hub_stock_move(p_product, null, pl, p_qty - have, why, null);
  elsif p_qty < have then
    perform hub_private.hub_stock_move(p_product, pl, null, have - p_qty, why, null);
  end if;
  return p_qty;
end $$;

-- Morning top-up: bring each active product on p_truck back to its carry amount from the shop. Moves only what the
-- shop has; returns [{product_id, name, wanted, moved, missing}] for each product that needed units, and tells the
-- managers when the shop was short. Managers, or the tech whose Team Directory truck is p_truck.
create or replace function public.hub_stock_topup(p_truck text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; pr public.hub_products; have int; wanted int; moved int; outj jsonb := '[]'::jsonb; short text[] := '{}';
begin
  if not public.hub_is_staff() then raise exception 'Sign in to top up a truck.'; end if;
  t := hub_private.stock_place(p_truck);
  if t is null or t = 'shop' then raise exception 'Pick a truck.'; end if;
  if not public.hub_is_manager() and lower(coalesce(hub_private.staff_truck(auth.uid()), '')) <> lower(t) then
    raise exception 'You can only top up your own truck.';
  end if;
  for pr in select * from public.hub_products where active and carry > 0 order by pos, name loop
    insert into public.hub_stock (product_id, place, qty) values (pr.id, 'shop', 0), (pr.id, t, 0) on conflict do nothing;
    perform 1 from public.hub_stock s where s.product_id = pr.id and s.place in ('shop', t) order by s.place for update;
    select s.qty into have from public.hub_stock s where s.product_id = pr.id and s.place = t;
    wanted := greatest(pr.carry - have, 0);
    continue when wanted = 0;
    moved := hub_private.hub_stock_move(pr.id, 'shop', t, wanted, 'Morning top-up', null);
    outj := outj || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name,
      'wanted', wanted, 'moved', moved, 'missing', wanted - moved));
    if moved < wanted then short := short || ((wanted - moved) || ' × ' || pr.name); end if;
  end loop;
  if cardinality(short) > 0 then
    perform hub_private.notify(hub_private.managers(auth.uid()), 'stock_short', 'The shop is short for the ' || t || ' top-up',
      'Still missing ' || array_to_string(short, ', ') || '.', '#products', t);
  end if;
  return outj;
end $$;

revoke execute on function public.hub_product_save(uuid, jsonb) from public, anon;
revoke execute on function public.hub_stock_adjust(uuid, text, int, text) from public, anon;
revoke execute on function public.hub_stock_topup(text) from public, anon;
grant execute on function public.hub_product_save(uuid, jsonb) to authenticated;
grant execute on function public.hub_stock_adjust(uuid, text, int, text) to authenticated;
grant execute on function public.hub_stock_topup(text) to authenticated;
