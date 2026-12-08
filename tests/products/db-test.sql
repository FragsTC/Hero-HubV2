-- Product upsells database tests (Task 1). Run the whole file as one statement (Supabase MCP execute_sql).
-- Everything happens inside one DO block that always ends by raising, so the transaction rolls back and nothing is
-- left behind. Uses made-up auth users / staff only; push sending is switched off for the duration.
-- The final error message is the report: one PASS/FAIL line per check.
do $test$
declare
  m uuid := '00000000-0000-4000-8000-00000000a001';  -- fake manager
  t uuid := '00000000-0000-4000-8000-00000000a002';  -- fake tech on ZZ Test Truck
  t2 uuid := '00000000-0000-4000-8000-00000000a003'; -- fake tech with no truck
  truck text := 'ZZ Test Truck';
  p1 uuid; p2 uuid; v_id text; v_id2 text; n int; j jsonb; d jsonb; res text[] := '{}'; err text; today text;
begin
  execute 'alter table public.hub_notifications disable trigger hub_push';
  today := to_char(hub_private.today_et(), 'YYYY-MM-DD');
  insert into auth.users (id, email, aud, role) values
    (m, 'zz-mgr@products.test', 'authenticated', 'authenticated'),
    (t, 'zz-tech@products.test', 'authenticated', 'authenticated'),
    (t2, 'zz-tech2@products.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (m, 'zz-mgr@products.test', 'ZZ Test Manager', 'manager', true),
    (t, 'zz-tech@products.test', 'ZZ Test Tech', 'field', true),
    (t2, 'zz-tech2@products.test', 'ZZ Test Tech Two', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true; -- auth trigger made them

  -- as the fake manager
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.hub_profiles (id, data) values
    ('login-' || t, jsonb_build_object('name', 'ZZ Test Tech', 'truck', truck, 'staffId', t::text)),
    ('login-' || t2, jsonb_build_object('name', 'ZZ Test Tech Two', 'truck', '', 'staffId', t2::text));
  p1 := public.hub_product_save(null, '{"name":"ZZ faucet cover","price":25,"earn":5,"carry":4,"low_at":1,"reorder_at":2}');
  p2 := public.hub_product_save(null, '{"name":"ZZ downspout filter","price":40,"earn":8,"carry":3,"low_at":0,"reorder_at":0}');
  res := res || case when (select count(*) from public.hub_stock where product_id in (p1, p2) and place = 'shop') = 2
    then 'PASS product_save creates shop rows' else 'FAIL product_save shop rows' end;
  begin perform public.hub_product_save(null, '{"name":"zz FAUCET cover","price":1}'); res := res || 'FAIL duplicate name allowed'::text;
  exception when others then res := res || ('PASS duplicate name: ' || sqlerrm); end;
  begin perform public.hub_product_save(null, '{"name":"x","price":0}'); res := res || 'FAIL zero price allowed'::text;
  exception when others then res := res || ('PASS zero price: ' || sqlerrm); end;

  -- t_sell_shortfall: truck holds 2, tech logs 3 -> saves, truck 0, managers told.
  perform public.hub_stock_adjust(p1, truck, 2, 'test count');
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  v_id := public.hub_upsell_log(jsonb_build_object('service', 'None', 'customer', 'ZZ Customer', 'address', '1 Test St',
    'date', today, 'products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 3))));
  select data into d from public.hub_upsells where hub_upsells.id = v_id;
  res := res || case when (select qty from public.hub_stock where product_id = p1 and place = truck) = 0
      and d ->> 'status' = 'submitted' and (d ->> 'amount')::numeric = 75 and d ->> 'place' = truck
      and (d -> 'products' -> 0 ->> 'taken')::int = 2 and (d -> 'products' -> 0 ->> 'qty')::int = 3
      and d ->> 'staff_id' = t::text
      and exists (select 1 from public.hub_notifications x where x.user_id = m and x.kind = 'stock_short' and x.ref = v_id)
    then 't_sell_shortfall PASS (' || (select title || ' / ' || body from public.hub_notifications x where x.user_id = m and x.kind = 'stock_short' and x.ref = v_id) || ')' else 't_sell_shortfall FAIL ' || d::text end;
  res := res || case when hub_private.upsell_earned(d) = 15 then 'PASS earnings product only = 15'
    else 'FAIL earnings ' || hub_private.upsell_earned(d) end;
  res := res || ('record: ' || d::text);

  -- guard: direct writes to a product record are refused; tech direct delete refused
  begin delete from public.hub_upsells where hub_upsells.id = v_id; res := res || 'FAIL guard delete'::text;
  exception when others then res := res || ('PASS guard delete: ' || sqlerrm); end;
  begin update public.hub_upsells set data = data || '{"status":"approved"}' where hub_upsells.id = v_id; res := res || 'FAIL guard update'::text;
  exception when others then res := res || ('PASS guard update: ' || sqlerrm); end;
  begin insert into public.hub_upsells (id, data) values ('zz-direct', jsonb_build_object('products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1)))); res := res || 'FAIL guard insert'::text;
  exception when others then res := res || ('PASS guard insert: ' || sqlerrm); end;
  -- tech can't approve
  begin perform public.hub_upsell_status(v_id, 'approved'); res := res || 'FAIL tech approved'::text;
  exception when others then res := res || ('PASS tech approve refused: ' || sqlerrm); end;

  -- t_status_roundtrip: decline -> undo -> decline -> delete, truck ends where it started.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.hub_stock_adjust(p1, truck, 4, 'test count');
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  v_id2 := public.hub_upsell_log(jsonb_build_object('service', 'Screen detailing', 'amount', 100, 'customer', 'ZZ Customer',
    'address', '1 Test St', 'date', today, 'products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 2))));
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  err := '';
  err := err || (select qty from public.hub_stock where product_id = p1 and place = truck)::text;
  perform public.hub_upsell_status(v_id2, 'declined', 'not on invoice');
  err := err || ',' || (select qty from public.hub_stock where product_id = p1 and place = truck)::text;
  perform public.hub_upsell_status(v_id2, 'submitted');
  err := err || ',' || (select qty from public.hub_stock where product_id = p1 and place = truck)::text;
  perform public.hub_upsell_status(v_id2, 'declined');
  err := err || ',' || (select qty from public.hub_stock where product_id = p1 and place = truck)::text;
  perform public.hub_upsell_delete(v_id2);
  err := err || ',' || (select qty from public.hub_stock where product_id = p1 and place = truck)::text;
  res := res || case when err = '2,4,2,4,4' and not exists (select 1 from public.hub_upsells where hub_upsells.id = v_id2)
    then 't_status_roundtrip PASS (' || err || ')' else 't_status_roundtrip FAIL ' || err end;
  -- delete of a waiting record returns its units; approve keeps them off
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  v_id2 := public.hub_upsell_log(jsonb_build_object('service', 'Screen detailing', 'amount', 100, 'customer', 'ZZ Customer',
    'address', '1 Test St', 'date', today, 'products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1))));
  perform public.hub_upsell_delete(v_id2);  -- the tech deletes his own waiting record
  res := res || case when (select qty from public.hub_stock where product_id = p1 and place = truck) = 4
    then 'PASS tech delete of waiting record returns units' else 'FAIL tech delete' end;
  v_id2 := public.hub_upsell_log(jsonb_build_object('service', 'Screen detailing', 'amount', 100, 'customer', 'ZZ Customer',
    'address', '1 Test St', 'date', today, 'products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1))));
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.hub_upsell_status(v_id2, 'approved');
  select data into d from public.hub_upsells where hub_upsells.id = v_id2;
  res := res || case when (select qty from public.hub_stock where product_id = p1 and place = truck) = 3
      and exists (select 1 from public.hub_leaderboard where hub_leaderboard.id = 'upsell-' || v_id2)
      and hub_private.upsell_earned(d) = 15 and (d ->> 'amount')::numeric = 125
      and (select e.usd from hub_private.earned_rows(now() - interval '1 day', now() + interval '1 day') e where e.staff_id = t::text) = 15
      and exists (select 1 from public.hub_notifications x where x.user_id = t and x.kind = 'upsell' and x.ref = v_id2 and x.body like '%You earn $15.00.%')
    then 'PASS approve mixed sale: amount 125, earns 15 (10% of 100 + 1 x 5), leaderboard row' else 'FAIL approve mixed ' || d::text end;
  perform public.hub_upsell_delete(v_id2);
  res := res || case when (select qty from public.hub_stock where product_id = p1 and place = truck) = 4
    then 'PASS delete approved returns units' else 'FAIL delete approved' end;

  -- t_topup_short: shop has 1 of p1 (wants 4) and 5 of p2 (wants 2).
  perform public.hub_stock_adjust(p1, truck, 0, 'test');
  perform public.hub_stock_adjust(p1, 'shop', 1, 'test');
  perform public.hub_stock_adjust(p2, 'shop', 5, 'test');
  perform public.hub_stock_adjust(p2, truck, 1, 'test');
  delete from public.hub_notifications where user_id = m and kind = 'stock_short';
  perform set_config('request.jwt.claims', json_build_object('sub', t2, 'role', 'authenticated')::text, true);
  begin perform public.hub_stock_topup(truck); res := res || 'FAIL other tech topped up'::text;
  exception when others then res := res || ('PASS other tech topup refused: ' || sqlerrm); end;
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  j := public.hub_stock_topup('zz test truck');
  res := res || case when (select e ->> 'missing' from jsonb_array_elements(j) e where e ->> 'product_id' = p1::text) = '3'
      and (select e ->> 'moved' from jsonb_array_elements(j) e where e ->> 'product_id' = p1::text) = '1'
      and (select e ->> 'missing' from jsonb_array_elements(j) e where e ->> 'product_id' = p2::text) = '0'
      and (select e ->> 'moved' from jsonb_array_elements(j) e where e ->> 'product_id' = p2::text) = '2'
      and (select qty from public.hub_stock where product_id = p1 and place = 'shop') = 0
      and (select qty from public.hub_stock where product_id = p1 and place = truck) = 1
      and (select qty from public.hub_stock where product_id = p2 and place = truck) = 3
      and exists (select 1 from public.hub_notifications x where x.user_id = m and x.kind = 'stock_short')
    then 't_topup_short PASS ' || j::text || ' (' || (select title || ' / ' || body from public.hub_notifications x where x.user_id = m and x.kind = 'stock_short') || ')' else 't_topup_short FAIL ' || coalesce(j::text, 'null') end;
  j := public.hub_stock_topup(truck);
  res := res || case when jsonb_array_length(j) = 1 and (j -> 0 ->> 'moved') = '0' then 'PASS second topup moves nothing more' else 'FAIL second topup ' || j::text end;

  -- t_concurrent_lock: the count rows are locked before they change.
  res := res || case when pg_get_functiondef('hub_private.hub_stock_move(uuid,text,text,integer,text,text)'::regprocedure) ~* 'for\s+update'
    then 't_concurrent_lock PASS' else 't_concurrent_lock FAIL' end;

  -- t_old_record: a record without products approves, declines and deletes as before (direct insert like today).
  insert into public.hub_upsells (id, data) values ('zz-old-1', jsonb_build_object('service', 'Screen detailing', 'amount', 200,
    'customer', 'ZZ Old', 'address', '2 Test St', 'date', today, 'rate', 0.1, 'status', 'submitted', 'ts', 1));
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.hub_upsell_status('zz-old-1', 'approved');
  select data into d from public.hub_upsells where hub_upsells.id = 'zz-old-1';
  err := case when exists (select 1 from public.hub_leaderboard where hub_leaderboard.id = 'upsell-zz-old-1')
     and hub_private.upsell_earned(d) = 20 and d ? 'decidedAt' and d ->> 'staff_id' = t::text then 'a' else 'x' end;
  perform public.hub_upsell_status('zz-old-1', 'declined', 'no invoice');
  select data into d from public.hub_upsells where hub_upsells.id = 'zz-old-1';
  err := err || case when not exists (select 1 from public.hub_leaderboard where hub_leaderboard.id = 'upsell-zz-old-1')
     and d ->> 'managerNote' = 'no invoice' then 'd' else 'x' end;
  perform public.hub_upsell_status('zz-old-1', 'submitted');
  select data into d from public.hub_upsells where hub_upsells.id = 'zz-old-1';
  err := err || case when not (d ? 'decidedAt') and not (d ? 'managerNote') then 'u' else 'x' end;
  update public.hub_upsells set data = data || '{"status":"approved"}' where hub_upsells.id = 'zz-old-1'; -- direct, as old client
  err := err || case when exists (select 1 from public.hub_leaderboard where hub_leaderboard.id = 'upsell-zz-old-1') then 'D' else 'x' end;
  perform public.hub_upsell_delete('zz-old-1');
  err := err || case when not exists (select 1 from public.hub_upsells where hub_upsells.id = 'zz-old-1')
     and not exists (select 1 from public.hub_leaderboard where hub_leaderboard.id = 'upsell-zz-old-1') then 'r' else 'x' end;
  res := res || case when err = 'aduDr' then 't_old_record PASS' else 't_old_record FAIL ' || err end;

  -- t_low_alert: truck at 3, low_at 1: selling 2 tells the truck's tech; shop dropping to reorder_at tells managers.
  perform public.hub_stock_adjust(p1, truck, 3, 'test');
  perform public.hub_stock_adjust(p1, 'shop', 5, 'test');
  delete from public.hub_notifications where user_id in (m, t);
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  v_id := public.hub_upsell_log(jsonb_build_object('service', '', 'customer', 'ZZ Customer', 'address', '1 Test St',
    'products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1))));
  n := (select count(*) from public.hub_notifications x where x.user_id = t and x.kind = 'stock_low');
  v_id := public.hub_upsell_log(jsonb_build_object('service', '', 'customer', 'ZZ Customer', 'address', '1 Test St',
    'products', jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1))));
  res := res || case when n = 0 and (select count(*) from public.hub_notifications x where x.user_id = t and x.kind = 'stock_low' and x.ref = p1::text) = 1
    then 't_low_alert PASS (' || (select title || ' / ' || body from public.hub_notifications x where x.user_id = t and x.kind = 'stock_low') || ')'
    else 't_low_alert FAIL n=' || n end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.hub_stock_topup(truck);  -- shop 5 -> 2 (reorder_at 2)
  res := res || case when exists (select 1 from public.hub_notifications x where x.user_id = m and x.kind = 'stock_reorder' and x.ref = p1::text)
    then 'PASS reorder alert (' || (select title || ' / ' || body from public.hub_notifications x where x.user_id = m and x.kind = 'stock_reorder') || ')'
    else 'FAIL reorder alert' end;

  -- place rules: tech without a truck must say where; manager logging for him is approved and may pick the shop.
  perform set_config('request.jwt.claims', json_build_object('sub', t2, 'role', 'authenticated')::text, true);
  begin perform public.hub_upsell_log(jsonb_build_object('service', '', 'customer', 'C', 'address', 'A',
    'products', jsonb_build_array(jsonb_build_object('product_id', p2, 'qty', 1)))); res := res || 'FAIL no place allowed'::text;
  exception when others then res := res || ('PASS no place: ' || sqlerrm); end;
  n := (select qty from public.hub_stock where product_id = p2 and place = 'shop');
  v_id := public.hub_upsell_log(jsonb_build_object('service', '', 'customer', 'C', 'address', 'A', 'place', 'Shop',
    'products', jsonb_build_array(jsonb_build_object('product_id', p2, 'qty', 1))));
  res := res || case when (select qty from public.hub_stock where product_id = p2 and place = 'shop') = n - 1
     and (select data ->> 'place' from public.hub_upsells where hub_upsells.id = v_id) = 'shop'
    then 'PASS tech without truck sells from the shop' else 'FAIL shop sale' end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  v_id := public.hub_upsell_log(jsonb_build_object('staff_id', t::text, 'service', 'Gutter cleaning', 'amount', 50, 'customer', 'C',
    'address', 'A', 'place', 'shop', 'products', jsonb_build_array(jsonb_build_object('product_id', p2, 'qty', 1))));
  select data into d from public.hub_upsells where hub_upsells.id = v_id;
  res := res || case when d ->> 'status' = 'approved' and d ->> 'staff_id' = t::text and d ->> 'place' = 'shop' and d ? 'decidedAt'
      and exists (select 1 from public.hub_leaderboard where hub_leaderboard.id = 'upsell-' || v_id)
    then 'PASS manager-logged is approved, place honoured' else 'FAIL manager log ' || d::text end;
  begin perform public.hub_upsell_log(jsonb_build_object('service', '', 'customer', 'C', 'address', 'A')); res := res || 'FAIL empty allowed'::text;
  exception when others then res := res || ('PASS nothing sold: ' || sqlerrm); end;
  begin perform public.hub_upsell_log(jsonb_build_object('service', '', 'customer', 'C', 'address', 'A',
    'products', jsonb_build_array(jsonb_build_object('product_id', gen_random_uuid(), 'qty', 1)))); res := res || 'FAIL unknown product'::text;
  exception when others then res := res || ('PASS unknown product: ' || sqlerrm); end;

  -- Service Minder tick
  perform public.hub_upsell_sm_tick(v_id, true);
  err := case when (select data ? 'sm_entered_at' and data ->> 'sm_entered_by' = 'ZZ Test Manager' from public.hub_upsells where hub_upsells.id = v_id) then 't' else 'x' end;
  perform public.hub_upsell_sm_tick(v_id, false);
  err := err || case when (select not (data ? 'sm_entered_at') and not (data ? 'sm_entered_by') from public.hub_upsells where hub_upsells.id = v_id) then 'u' else 'x' end;
  res := res || case when err = 'tu' then 'PASS sm_tick' else 'FAIL sm_tick ' || err end;

  -- RLS as a signed-in tech: reads products and stock, sees only his truck's moves, can't write.
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  n := (select count(*) from public.hub_stock_moves where product_id in (p1, p2));
  err := case when (select count(*) from public.hub_products where id in (p1, p2)) = 2
    and (select count(*) from public.hub_stock where product_id in (p1, p2)) >= 4
    and n > 0 and not exists (select 1 from public.hub_stock_moves where product_id in (p1, p2)
                              and coalesce(from_place, '') <> truck and coalesce(to_place, '') <> truck) then 'r' else 'x' end;
  begin update public.hub_stock set qty = 99 where product_id = p1; err := err || 'W';
  exception when others then err := err || 'w'; end;
  perform set_config('role', 'none', true);
  res := res || case when err = 'rw' and (select qty from public.hub_stock where product_id = p1 and place = truck) <> 99
    then 'PASS RLS tech read/no write' else 'FAIL RLS ' || err end;

  raise exception 'TEST RESULTS (rolled back):%', E'\n' || array_to_string(res, E'\n');
end $test$;

-- Decider fields (hub_upsell_status p_note / decidedBy uid / decidedByName) and manager direct updates under RLS.
-- Run as its own statement; also always rolls back.
-- (Same fixtures as above; see the session report for the exact block that was run.)
