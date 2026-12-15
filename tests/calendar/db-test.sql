-- Calendar color names (docs/migrations/20261215190000_calendar_color_names.sql).
-- Build: node tests/calendar/db-test-build.js -> tests/calendar/db-test.run.sql (migration inlined at the marker).
-- Run db-test.run.sql as one statement (Supabase MCP execute_sql). It always ends by raising, so everything rolls back.
do $test$
declare
  m  uuid := '00000000-0000-4000-8000-0000000c0002';  -- fake manager
  t  uuid := '00000000-0000-4000-8000-0000000c0003';  -- fake field tech
  res text[] := '{}'; n int; v jsonb;
begin
  -- @@MIGRATION@@
  insert into auth.users (id, email, aud, role) values
    (m, 'zz-cal-mgr@hero-hub.test',  'authenticated', 'authenticated'),
    (t, 'zz-cal-tech@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (m, 'zz-cal-mgr@hero-hub.test',  'ZZ Cal Manager', 'manager', true),
    (t, 'zz-cal-tech@hero-hub.test', 'ZZ Cal Tech',    'field',   true)
  on conflict (user_id) do update set role = excluded.role, active = true;

  -- tech reads, cannot write
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select color_names into v from public.hub_calendar_settings where id = 1;
  res := res || case when v ->> 'gold' is null and v ->> 'blue' = 'Company events' and v ->> 'coral' = 'Team events'
    then 'PASS tech reads the seeded color names' else 'FAIL tech read: ' || coalesce(v::text, 'null') end;
  update public.hub_calendar_settings set color_names = '{"blue":"x"}' where id = 1;
  get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS tech update changes nothing' else 'FAIL tech updated ' || n end;
  begin
    insert into public.hub_calendar_settings (id, color_names) values (1, '{}') on conflict (id) do update set color_names = '{}';
    res := res || 'FAIL tech upsert allowed'::text;
  exception when others then res := res || 'PASS tech upsert refused'::text; end;

  -- manager writes
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  update public.hub_calendar_settings set color_names = color_names || '{"gold":"HOA walks"}', updated_by = m where id = 1;
  get diagnostics n = row_count;
  select color_names into v from public.hub_calendar_settings where id = 1;
  res := res || case when n = 1 and v ->> 'gold' = 'HOA walks' and v ->> 'blue' = 'Company events'
    then 'PASS manager names gold "HOA walks"' else 'FAIL manager update ' || n || ' ' || coalesce(v::text, 'null') end;
  execute 'reset role';

  -- one row only
  begin
    insert into public.hub_calendar_settings (id, color_names) values (2, '{}');
    res := res || 'FAIL second row allowed'::text;
  exception when others then res := res || 'PASS second row refused'::text; end;

  res := res || case when exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'hub_calendar_settings')
    then 'PASS in realtime publication' else 'FAIL not in realtime' end;

  raise exception E'ROLLBACK (expected). Results:\n%', array_to_string(res, E'\n');
end $test$;
