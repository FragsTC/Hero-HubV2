-- Shop TV demo mode database tests (8.76.66). Run the whole file as one statement (Supabase MCP execute_sql).
-- One DO block that always ends by raising, so the transaction rolls back and nothing is left behind. Made-up
-- @hero-hub.test users only. The board check uses a made-up code whose hash exists only inside this rolled-back
-- transaction; no real TV code is read, made or used. The final error message is the report: one line per check.
do $test$
declare
  m uuid := '00000000-0000-4000-8000-00000000d001';  -- fake manager
  t uuid := '00000000-0000-4000-8000-00000000d002';  -- fake tech
  fake_code constant text := 'zz-demo-test-code-not-a-real-tv';
  res text[] := '{}'; j jsonb; b jsonb;
begin
  insert into auth.users (id, email, aud, role) values
    (m, 'zz-tv-mgr@hero-hub.test', 'authenticated', 'authenticated'),
    (t, 'zz-tv-tech@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (m, 'zz-tv-mgr@hero-hub.test', 'ZZ TV Manager', 'manager', true),
    (t, 'zz-tv-tech@hero-hub.test', 'ZZ TV Tech', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;

  -- grants: authenticated may call set_demo and status; anon and public may not; the board stays service_role only
  res := res || case when has_function_privilege('authenticated', 'public.hub_tv_set_demo(boolean)', 'execute')
      and not has_function_privilege('anon', 'public.hub_tv_set_demo(boolean)', 'execute')
      and not has_function_privilege('anon', 'public.hub_tv_status()', 'execute')
      and not has_function_privilege('authenticated', 'public.hub_tv_board(text)', 'execute')
      and not has_function_privilege('anon', 'public.hub_tv_board(text)', 'execute')
    then 'PASS grants' else 'FAIL grants' end;
  res := res || case when (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.hub_tv_set_demo(boolean)'::regprocedure)
    then 'PASS set_demo security definer, empty search_path' else 'FAIL set_demo definer/search_path' end;

  -- a tech can't switch demo, or see the status
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  begin perform public.hub_tv_set_demo(true); res := res || 'FAIL tech set demo'::text;
  exception when others then res := res || ('PASS tech set demo refused: ' || sqlerrm); end;
  begin perform public.hub_tv_status(); res := res || 'FAIL tech status'::text;
  exception when others then res := res || ('PASS tech status refused: ' || sqlerrm); end;

  -- the manager switches it on and off; the rest of the TV settings stay as they were
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  j := (select data from public.hub_tv where id = 'tv');
  perform public.hub_tv_set_demo(true);
  res := res || case when (public.hub_tv_status() ->> 'demo')::boolean
      and (select data - 'demo' from public.hub_tv where id = 'tv') is not distinct from (coalesce(j, '{"mode":"w"}'::jsonb) - 'demo')
    then 'PASS manager demo on, other keys kept' else 'FAIL demo on ' || (public.hub_tv_status())::text end;
  perform public.hub_tv_set_mode('m');
  res := res || case when (public.hub_tv_status() ->> 'demo')::boolean and public.hub_tv_status() ->> 'mode' = 'm'
    then 'PASS set_mode keeps demo' else 'FAIL set_mode dropped demo' end;
  begin perform public.hub_tv_set_demo(null); res := res || 'FAIL null allowed'::text;
  exception when others then res := res || ('PASS null refused: ' || sqlerrm); end;

  -- the board carries settings.demo (service role, as the tv-board edge function calls it)
  perform set_config('request.jwt.claims', '', true);
  update public.hub_tv set data = data || jsonb_build_object('token_hash', encode(extensions.digest(fake_code, 'sha256'), 'hex')) where id = 'tv';
  b := public.hub_tv_board(fake_code);
  res := res || case when b -> 'settings' ->> 'demo' = 'true' then 'PASS board settings.demo true' else 'FAIL board demo true: ' || coalesce(b -> 'settings', 'null')::text end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.hub_tv_set_demo(false);
  perform set_config('request.jwt.claims', '', true);
  b := public.hub_tv_board(fake_code);
  res := res || case when b -> 'settings' ->> 'demo' = 'false' and b ? 'week' and b ? 'month' and b ? 'hq'
    then 'PASS board settings.demo false, rest of the board intact' else 'FAIL board demo false' end;
  res := res || case when public.hub_tv_board('zz-wrong-code') is null then 'PASS wrong code still null' else 'FAIL wrong code' end;

  -- nothing fake in the points tables: demo mode writes only the boolean
  res := res || case when not exists (select 1 from public.hub_staff where display_name in ('Maria Lopez', 'Jake Miller', 'Dana Reed'))
    then 'PASS no demo names in hub_staff' else 'FAIL demo names found in hub_staff' end;

  raise exception E'TV DEMO DB TESTS (rolled back)\n%', array_to_string(res, E'\n');
end $test$;
