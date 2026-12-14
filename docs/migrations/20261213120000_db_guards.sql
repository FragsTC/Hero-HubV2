-- DB guards: the same limits Hero HQ 8.76.74 already enforces in the browser, now also in the database, so a stale
-- client or a direct API call can't save them. Each guard raises a short Title Case sentence (P0001) the app shows
-- as is. No CHECK constraints: older rows are never re-validated, the rules only apply to new writes (and, on an
-- edit, only to the value that changed). Every RPC keeps its signature; bodies are the live ones plus the guards.
--
--   Checks (hub_check_create / hub_check_update)   amount $0.01 to $999,999.99; date on the check at most 180 days
--                                                  ahead of today (America/New_York). js/checks.js MAX_AHEAD = 180.
--   Upsells (hub_upsell_log, + upsell_guard trigger for direct table writes)
--                                                  service amount $0.01 to $999,999.99 when a service is logged;
--                                                  whole upsell (service + products) $999,999.99 or less.
--   Engine hours (hub_pw_logs, written straight to the table by HubDB.put, so a BEFORE INSERT/UPDATE trigger)
--                                                  readings 0 to 99,999; a Start can't be lower than the truck's last
--                                                  reading on or before that day; no second Start for the same truck and
--                                                  day until an End has been logged after it (as js/app.js pwSaveStart).
--   Equipment requests (hub_equip_request_update)  a changed needed-by date can't be before today (create already
--                                                  refuses a past date).

-- ---------- shared helpers ----------
create or replace function hub_private.check_guard(p_amount numeric, p_check_date date)
returns void language plpgsql stable set search_path to '' as $$
begin
  if p_amount is not null and (round(p_amount, 2) < 0.01 or round(p_amount, 2) > 999999.99) then
    raise exception 'Amount Must Be $0.01 To $999,999.99';
  end if;
  if p_check_date is not null and p_check_date > hub_private.today_et() + 180 then
    raise exception 'Check Date Can''t Be More Than 180 Days Ahead';
  end if;
end $$;
revoke all on function hub_private.check_guard(numeric, date) from public, anon, authenticated;

-- ---------- checks ----------
CREATE OR REPLACE FUNCTION public.hub_check_create(p_customer text, p_address text, p_phone text, p_amount numeric, p_check_no text, p_check_date date, p_photo text DEFAULT NULL::text, p_note text DEFAULT ''::text, p_force boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.hub_checks; me text;
begin
  if not public.hub_is_staff() then raise exception 'Only staff can log checks'; end if;
  perform hub_private.check_clean(p_customer, p_amount, p_check_no, p_check_date);
  perform hub_private.check_guard(p_amount, p_check_date);
  if p_photo is not null and split_part(p_photo, '/', 1) <> auth.uid()::text then raise exception 'That photo isn''t yours'; end if;
  if not coalesce(p_force, false) and exists (select 1 from public.hub_checks c
      where lower(btrim(c.check_no)) = lower(btrim(p_check_no)) and lower(btrim(c.customer)) = lower(btrim(p_customer))) then
    raise exception 'DUPLICATE: Check #% from % is already logged', btrim(p_check_no), btrim(p_customer);
  end if;
  me := hub_private.staff_name(auth.uid());
  insert into public.hub_checks (created_by, created_by_name, customer, address, phone, amount, check_no, check_date, photo, note, remind_on)
  values (auth.uid(), me, left(btrim(p_customer), 120), left(btrim(coalesce(p_address, '')), 200), left(btrim(coalesce(p_phone, '')), 40),
    round(p_amount, 2), left(btrim(p_check_no), 30), p_check_date, nullif(p_photo, ''), left(coalesce(p_note, ''), 500), hub_private.today_et() + 2)
  returning * into r;
  perform hub_private.notify(hub_private.check_office(auth.uid()), 'check',
    coalesce(nullif(me, ''), 'Someone') || ' logged a ' || hub_private.money(r.amount) || ' check',
    r.customer || ' · #' || r.check_no || case when r.address <> '' then ' · ' || r.address else '' end, '#checks:' || r.id, r.id::text);
  return r.id;
end $function$;

CREATE OR REPLACE FUNCTION public.hub_check_update(p_id uuid, p_customer text, p_address text, p_phone text, p_amount numeric, p_check_no text, p_check_date date, p_photo text DEFAULT NULL::text, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.hub_checks;
begin
  select * into r from public.hub_checks where id = p_id for update;
  if not found then raise exception 'That check is gone'; end if;
  if not (public.hub_is_manager() or (r.created_by = auth.uid() and r.status = 'out' and public.hub_is_staff())) then
    raise exception 'Only the office can change a check once it''s received';
  end if;
  perform hub_private.check_clean(p_customer, p_amount, p_check_no, p_check_date);
  -- Only what this edit changes is held to the new limits, so an older check can still be edited as it is.
  perform hub_private.check_guard(case when round(p_amount, 2) is distinct from r.amount then p_amount end,
                                  case when p_check_date is distinct from r.check_date then p_check_date end);
  if p_photo is not null and p_photo is distinct from r.photo and split_part(p_photo, '/', 1) <> auth.uid()::text then raise exception 'That photo isn''t yours'; end if;
  update public.hub_checks set customer = left(btrim(p_customer), 120), address = left(btrim(coalesce(p_address, '')), 200),
    phone = left(btrim(coalesce(p_phone, '')), 40), amount = round(p_amount, 2), check_no = left(btrim(p_check_no), 30),
    check_date = p_check_date, photo = nullif(p_photo, ''), note = left(coalesce(p_note, ''), 500), updated_at = now()
  where id = p_id;
end $function$;

-- ---------- upsells ----------
CREATE OR REPLACE FUNCTION public.hub_upsell_log(p_data jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- DB guard: the service amount the form allows ($0.01 to $999,999.99).
  if svc <> '' and (svc_amt < 0.01 or svc_amt > 999999.99) then raise exception 'Amount Must Be $0.01 To $999,999.99'; end if;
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

  -- DB guard: the whole upsell (service + products at today's prices) stays under $1,000,000, as the form checks,
  -- before any stock moves.
  if svc_amt + coalesce((select sum((want ->> x.id::text)::int * x.price) from public.hub_products x where x.id::text in (select jsonb_object_keys(want))), 0) > 999999.99 then
    raise exception 'Upsell Total Must Be $999,999.99 Or Less';
  end if;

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
end $function$;

-- Direct writes to hub_upsells (the pre-products fallback insert, or an API call) skip hub_upsell_log, so the
-- existing guard trigger also holds a new or changed amount to $0.01 to $999,999.99. Rows written by the RPC, and
-- edits that leave the amount alone (approve, decline, notes), pass as before.
CREATE OR REPLACE FUNCTION hub_private.upsell_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare had boolean; has boolean; a numeric;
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
  if tg_op = 'INSERT' or old.data -> 'amount' is distinct from new.data -> 'amount' then
    a := hub_private.jnum(new.data ->> 'amount');
    if a is null or round(a, 2) < 0.01 or round(a, 2) > 999999.99 then raise exception 'Amount Must Be $0.01 To $999,999.99'; end if;
  end if;
  return new;
end $function$;

-- ---------- engine hours (pressure washer log) ----------
-- Records are { type: 'Start' | 'End', truck, date: 'YYYY-MM-DD', start, end, ts } written by HubDB.put (an upsert on
-- id). An upsert of an id that already exists (an outbox resend, a manager's edit) is checked against what is
-- stored, so a resend of a saved reading is never refused and only a changed reading is checked.
create or replace function hub_private.pw_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  d jsonb := new.data; o jsonb; typ text; tk text; dt text; v numeric; raw text; last_v numeric; open_ts numeric;
begin
  if tg_op = 'UPDATE' then o := old.data;
  else select l.data into o from public.hub_pw_logs l where l.id = new.id;
  end if;
  if o is not null and o = d then return new; end if;

  typ := d ->> 'type';
  tk := upper(btrim(coalesce(d ->> 'truck', '')));
  dt := d ->> 'date';

  -- Readings 0 to 99,999 (whichever the record holds, when new or changed).
  foreach raw in array array[
      case when o is null or hub_private.jnum(o ->> 'start') is distinct from hub_private.jnum(d ->> 'start') then d ->> 'start' end,
      case when o is null or hub_private.jnum(o ->> 'end') is distinct from hub_private.jnum(d ->> 'end') then d ->> 'end' end] loop
    continue when raw is null or btrim(raw) = '';
    v := hub_private.jnum(raw);
    if v is null or v < 0 or v > 99999 then raise exception 'Engine Hours Must Be 0 To 99,999'; end if;
  end loop;

  -- A Start: only when it is new, or its truck, day or reading changed.
  if typ = 'Start' and tk <> '' and dt is not null and (o is null
      or o ->> 'type' is distinct from typ or upper(btrim(coalesce(o ->> 'truck', ''))) <> tk
      or o ->> 'date' is distinct from dt or hub_private.jnum(o ->> 'start') is distinct from hub_private.jnum(d ->> 'start')) then
    perform pg_advisory_xact_lock(hashtext('hub_pw_logs:' || tk));
    v := hub_private.jnum(d ->> 'start');

    -- One open Start per truck and day: a second one needs an End logged after the first.
    select coalesce(hub_private.jnum(l.data ->> 'ts'), extract(epoch from l.created_at) * 1000) into open_ts
      from public.hub_pw_logs l
      where l.id <> new.id and l.data ->> 'type' = 'Start' and upper(btrim(coalesce(l.data ->> 'truck', ''))) = tk and l.data ->> 'date' = dt
      order by coalesce(hub_private.jnum(l.data ->> 'ts'), extract(epoch from l.created_at) * 1000) desc limit 1;
    if open_ts is not null and not exists (select 1 from public.hub_pw_logs l
        where l.id <> new.id and l.data ->> 'type' = 'End' and upper(btrim(coalesce(l.data ->> 'truck', ''))) = tk and l.data ->> 'date' = dt
          and coalesce(hub_private.jnum(l.data ->> 'ts'), extract(epoch from l.created_at) * 1000) > open_ts) then
      raise exception 'This Truck Already Has Starting Hours For That Day. Log The End Of Day First.';
    end if;

    -- The meter only goes up: not below the truck's last reading on or before that day.
    if v is not null then
      select hub_private.jnum(case when l.data ->> 'type' = 'End' then l.data ->> 'end' else l.data ->> 'start' end) into last_v
        from public.hub_pw_logs l
        where l.id <> new.id and upper(btrim(coalesce(l.data ->> 'truck', ''))) = tk and coalesce(l.data ->> 'date', '') <= dt
          and hub_private.jnum(case when l.data ->> 'type' = 'End' then l.data ->> 'end' else l.data ->> 'start' end) is not null
        order by l.data ->> 'date' desc, coalesce(hub_private.jnum(l.data ->> 'ts'), extract(epoch from l.created_at) * 1000) desc limit 1;
      if last_v is not null and v < last_v then
        raise exception 'Starting Hours Can''t Be Lower Than This Truck''s Last Reading (% h)', trim_scale(last_v);
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function hub_private.pw_guard() from public, anon, authenticated;

drop trigger if exists hub_pw_guard on public.hub_pw_logs;
create trigger hub_pw_guard before insert or update on public.hub_pw_logs
  for each row execute function hub_private.pw_guard();

-- ---------- equipment requests ----------
CREATE OR REPLACE FUNCTION public.hub_equip_request_update(p_id uuid, p_items jsonb, p_job text, p_date date, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.hub_equipment_requests; its jsonb; changed boolean;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can edit equipment requests'; end if;
  select * into r from public.hub_equipment_requests where id = p_id for update;
  if not found or r.status = 'cancelled' then raise exception 'That request is gone'; end if;
  if btrim(coalesce(p_job, '')) = '' then raise exception 'Add the job'; end if;
  if p_date is null then raise exception 'Pick a date'; end if;
  -- A new date can't be in the past; an edit may keep the date it already has (as js/equip-requests.js).
  if p_date <> r.job_date and p_date < hub_private.today_et() then raise exception 'Needed-By Date Can''t Be In The Past'; end if;
  its := hub_private.equip_items(p_items);
  changed := (select array_agg(x->>'name' order by x->>'name') from jsonb_array_elements(its) x) is distinct from
             (select array_agg(x->>'name' order by x->>'name') from jsonb_array_elements(r.items) x)
             or left(btrim(p_job), 120) <> r.job or p_date <> r.job_date;
  update public.hub_equipment_requests set items = its, job = left(btrim(p_job), 120), job_date = p_date, note = left(coalesce(p_note, ''), 500),
    status = case when changed then 'waiting' else status end, seen_at = case when changed then null else seen_at end,
    reminded_at = case when changed then null else reminded_at end, updated_at = now()
  where id = p_id returning * into r;
  if changed then
    perform hub_private.notify(array[r.assignee], 'equipment', 'Equipment request changed', hub_private.equip_summary(r), '#assets:' || r.id, r.id::text);
  end if;
end $function$;
