  -- ===== the test (runs after the migration above, still inside the same DO block) =====
  execute 'alter table public.hub_notifications disable trigger hub_push';
  today := hub_private.today_et();
  insert into auth.users (id, email, aud, role) values
    (m, 'zz-guard-mgr@hero-hub.test', 'authenticated', 'authenticated'),
    (t, 'zz-guard-tech@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (m, 'zz-guard-mgr@hero-hub.test', 'ZZ Guard Manager', 'manager', true),
    (t, 'zz-guard-tech@hero-hub.test', 'ZZ Guard Tech', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;

  execute $f$create function pg_temp.zz_try(lbl text, q text, expect text) returns text language plpgsql as $b$
  begin
    begin execute q;
    exception when others then
      if expect is not null and position(expect in sqlerrm) > 0 then return 'PASS ' || lbl || ' -> ' || sqlerrm; end if;
      return 'FAIL ' || lbl || ' -> unexpected error: ' || sqlerrm;
    end;
    if expect is null then return 'PASS ' || lbl || ' -> saved'; end if;
    return 'FAIL ' || lbl || ' -> saved, expected: ' || expect;
  end $b$$f$;

  -- ---------- checks, as the fake tech ----------
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  ck := 'select public.hub_check_create(''ZZ Guard Customer'', '''', '''', %s, %L, %L::date)';
  res := res || pg_temp.zz_try('check amount 0.004', format(ck, '0.004', 'ZZ1', today), 'Amount Must Be $0.01 To $999,999.99');
  res := res || pg_temp.zz_try('check amount 999999.996 (rounds to 1,000,000.00)', format(ck, '999999.996', 'ZZ2', today), 'Amount Must Be $0.01 To $999,999.99');
  res := res || pg_temp.zz_try('check amount 1000000', format(ck, '1000000', 'ZZ2', today), 'That amount looks too big');
  res := res || pg_temp.zz_try('check amount -5', format(ck, '-5', 'ZZ3', today), 'Add the amount');
  res := res || pg_temp.zz_try('check date +181 days', format(ck, '10', 'ZZ4', today + 181), 'Check Date Can''t Be More Than 180 Days Ahead');
  res := res || pg_temp.zz_try('check amount 0.01', format(ck, '0.01', 'ZZ5', today), null);
  res := res || pg_temp.zz_try('check amount 999999.99, date +180', format(ck, '999999.99', 'ZZ6', today + 180), null);
  res := res || pg_temp.zz_try('check old date (-400 days)', format(ck, '25', 'ZZ7', today - 400), null);
  select id into cid from public.hub_checks where check_no = 'ZZ5' and created_by = t;
  cu := 'select public.hub_check_update(%L::uuid, ''ZZ Guard Customer'', '''', '''', %s, %L, %L::date, null, %L)';
  res := res || pg_temp.zz_try('check update amount 0.001', format(cu, cid, '0.001', 'ZZ5', today, ''), 'Amount Must Be');
  res := res || pg_temp.zz_try('check update date +181', format(cu, cid, '0.01', 'ZZ5', today + 181, ''), 'Check Date Can''t');
  res := res || pg_temp.zz_try('check update amount 12.34', format(cu, cid, '12.34', 'ZZ5', today, ''), null);
  -- an older check already past the new limit can still be edited when the edit leaves amount and date alone
  insert into public.hub_checks (created_by, created_by_name, customer, address, phone, amount, check_no, check_date, note, remind_on)
    values (t, 'ZZ Guard Tech', 'ZZ Legacy', '', '', 5, 'ZZL', today + 400, '', today + 2) returning id into cid;
  res := res || pg_temp.zz_try('check legacy (+400 days) note edit', format(cu, cid, '5', 'ZZL', today + 400, 'note'), null);
  res := res || pg_temp.zz_try('check legacy date moved to +300', format(cu, cid, '5', 'ZZL', today + 300, 'note'), 'Check Date Can''t');

  -- ---------- upsells ----------
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  pid := public.hub_product_save(null, '{"name":"ZZ Guard Big Item","price":99999,"earn":0,"carry":0,"low_at":0,"reorder_at":0}');
  up := 'select public.hub_upsell_log(%L::jsonb)';
  res := res || pg_temp.zz_try('upsell service 0.004', format(up, jsonb_build_object('staff_id', t, 'service', 'Screens', 'amount', 0.004, 'customer', 'ZZ', 'address', 'ZZ St')), 'Enter the upsell amount');
  res := res || pg_temp.zz_try('upsell service 1000000', format(up, jsonb_build_object('staff_id', t, 'service', 'Screens', 'amount', 1000000, 'customer', 'ZZ', 'address', 'ZZ St')), 'Enter an amount under $1,000,000');
  res := res || pg_temp.zz_try('upsell total 1,099,990 (11 x 99,999 + 1)', format(up, jsonb_build_object('staff_id', t, 'service', 'Screens', 'amount', 1, 'customer', 'ZZ', 'address', 'ZZ St', 'place', 'shop',
    'products', jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 11)))), 'Upsell Total Must Be $999,999.99 Or Less');
  res := res || pg_temp.zz_try('upsell service 0.01', format(up, jsonb_build_object('staff_id', t, 'service', 'Screens', 'amount', 0.01, 'customer', 'ZZ', 'address', 'ZZ St')), null);
  res := res || pg_temp.zz_try('upsell total 100,000 (1 product)', format(up, jsonb_build_object('staff_id', t, 'service', 'Screens', 'amount', 1, 'customer', 'ZZ', 'address', 'ZZ St', 'place', 'shop',
    'products', jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 1)))), null);
  -- direct table writes (old fallback path / API) as the tech
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  ui := 'insert into public.hub_upsells (id, data) values (%L, %L::jsonb)';
  res := res || pg_temp.zz_try('upsell direct insert amount 0', format(ui, 'zz-up-1', jsonb_build_object('service', 'Screens', 'amount', 0, 'customer', 'ZZ', 'address', 'ZZ St', 'status', 'submitted')), 'Amount Must Be');
  res := res || pg_temp.zz_try('upsell direct insert amount 1000000', format(ui, 'zz-up-2', jsonb_build_object('service', 'Screens', 'amount', 1000000, 'customer', 'ZZ', 'address', 'ZZ St', 'status', 'submitted')), 'Amount Must Be');
  res := res || pg_temp.zz_try('upsell direct insert amount 75', format(ui, 'zz-up-3', jsonb_build_object('service', 'Screens', 'amount', 75, 'customer', 'ZZ', 'address', 'ZZ St', 'status', 'submitted')), null);
  -- a legacy row with a bad amount can still be approved (amount untouched)
  execute 'alter table public.hub_upsells disable trigger hub_products_guard';
  insert into public.hub_upsells (id, data) values ('zz-up-legacy', jsonb_build_object('service', 'Screens', 'amount', 0, 'customer', 'ZZ', 'address', 'ZZ St', 'status', 'submitted', 'staff_id', t));
  execute 'alter table public.hub_upsells enable trigger hub_products_guard';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  res := res || pg_temp.zz_try('upsell legacy amount 0, status change', $q$update public.hub_upsells set data = data || '{"status":"approved"}' where id = 'zz-up-legacy'$q$, null);
  res := res || pg_temp.zz_try('upsell legacy amount changed to -1', $q$update public.hub_upsells set data = data || '{"amount":-1}' where id = 'zz-up-legacy'$q$, 'Amount Must Be');

  -- ---------- engine hours (hub_pw_logs), as the tech ----------
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  pw := 'insert into public.hub_pw_logs (id, data) values (%L, %L::jsonb) on conflict (id) do update set data = excluded.data';
  res := res || pg_temp.zz_try('pw start -1', format(pw, 'zz-pw-a', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', -1, 'end', null, 'ts', 1000)), 'Engine Hours Must Be 0 To 99,999');
  res := res || pg_temp.zz_try('pw start 100000', format(pw, 'zz-pw-a', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', 100000, 'end', null, 'ts', 1000)), 'Engine Hours Must Be 0 To 99,999');
  res := res || pg_temp.zz_try('pw end 100000', format(pw, 'zz-pw-a', jsonb_build_object('type', 'End', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', null, 'end', 100000, 'ts', 1000)), 'Engine Hours Must Be 0 To 99,999');
  res := res || pg_temp.zz_try('pw start 100 (day -1)', format(pw, 'zz-pw-1', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', (today - 1)::text, 'start', 100, 'end', null, 'ts', 1000)), null);
  res := res || pg_temp.zz_try('pw end 108 (day -1)', format(pw, 'zz-pw-2', jsonb_build_object('type', 'End', 'truck', 'ZZ Guard Truck', 'date', (today - 1)::text, 'start', null, 'end', 108, 'ts', 2000)), null);
  res := res || pg_temp.zz_try('pw start 107 today (below 108)', format(pw, 'zz-pw-3', jsonb_build_object('type', 'Start', 'truck', 'zz guard truck ', 'date', today::text, 'start', 107, 'end', null, 'ts', 3000)), 'Starting Hours Can''t Be Lower Than This Truck''s Last Reading (108 h)');
  res := res || pg_temp.zz_try('pw start 108 today', format(pw, 'zz-pw-3', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', 108, 'end', null, 'ts', 3000)), null);
  res := res || pg_temp.zz_try('pw resend of the same start', format(pw, 'zz-pw-3', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', 108, 'end', null, 'ts', 3000)), null);
  res := res || pg_temp.zz_try('pw second open start today', format(pw, 'zz-pw-4', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', 109, 'end', null, 'ts', 4000)), 'This Truck Already Has Starting Hours For That Day');
  res := res || pg_temp.zz_try('pw end 112 today', format(pw, 'zz-pw-5', jsonb_build_object('type', 'End', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', null, 'end', 112, 'ts', 5000)), null);
  res := res || pg_temp.zz_try('pw second shift start 112 after an end', format(pw, 'zz-pw-6', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck', 'date', today::text, 'start', 112, 'end', null, 'ts', 6000)), null);
  res := res || pg_temp.zz_try('pw other truck start 5', format(pw, 'zz-pw-7', jsonb_build_object('type', 'Start', 'truck', 'ZZ Guard Truck 2', 'date', today::text, 'start', 5, 'end', null, 'ts', 7000)), null);
  -- legacy out-of-range reading: a manager can still edit its notes
  execute 'alter table public.hub_pw_logs disable trigger hub_pw_guard';
  insert into public.hub_pw_logs (id, data) values ('zz-pw-legacy', jsonb_build_object('type', 'End', 'truck', 'ZZ Guard Truck 3', 'date', (today - 30)::text, 'start', null, 'end', 250000, 'ts', 10));
  execute 'alter table public.hub_pw_logs enable trigger hub_pw_guard';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  res := res || pg_temp.zz_try('pw legacy 250000 notes edit', $q$update public.hub_pw_logs set data = data || '{"notes":"zz"}' where id = 'zz-pw-legacy'$q$, null);

  -- ---------- equipment requests, as the fake manager ----------
  eq := public.hub_equip_request_create(array[t], '[{"name":"ZZ Ladder"}]'::jsonb, 'ZZ Job', today + 1, '');
  eu := 'select public.hub_equip_request_update(%L::uuid, ''[{"name":"ZZ Ladder"}]''::jsonb, ''ZZ Job'', %L::date, %L)';
  res := res || pg_temp.zz_try('equip update date yesterday', format(eu, eq[1], today - 1, ''), 'Needed-By Date Can''t Be In The Past');
  res := res || pg_temp.zz_try('equip update date today', format(eu, eq[1], today, ''), null);
  res := res || pg_temp.zz_try('equip create date yesterday (existing rule)', format('select public.hub_equip_request_create(array[%L::uuid], ''[{"name":"ZZ Ladder"}]''::jsonb, ''ZZ Job'', %L::date, '''')', t, today - 1), 'Pick today or a later date');
  insert into public.hub_equipment_requests (created_by, created_by_name, assignee, assignee_name, items, job, job_date, note, status)
    values (m, 'ZZ Guard Manager', t, 'ZZ Guard Tech', '[{"name":"ZZ Ladder"}]', 'ZZ Old Job', today - 5, '', 'waiting') returning id into eid;
  res := res || pg_temp.zz_try('equip old request, date kept (note edit)', format('select public.hub_equip_request_update(%L::uuid, ''[{"name":"ZZ Ladder"}]''::jsonb, ''ZZ Old Job'', %L::date, ''zz note'')', eid, today - 5), null);
  res := res || pg_temp.zz_try('equip old request, moved to another past day', format('select public.hub_equip_request_update(%L::uuid, ''[{"name":"ZZ Ladder"}]''::jsonb, ''ZZ Old Job'', %L::date, '''')', eid, today - 4), 'Needed-By Date');

  select count(*) into n from unnest(res) x where x like 'FAIL%';
  raise exception E'DB GUARD TEST (rolled back) % of % passed\n%', cardinality(res) - n, cardinality(res), array_to_string(res, E'\n');
end $test$;
