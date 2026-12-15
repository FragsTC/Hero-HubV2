-- Workspace "seen" table (docs/migrations/20261215160000_board_item_seen.sql).
-- Build: node tests/workspace/seen-db-build.js -> seen-db-test.run.sql. Run that file as one statement
-- (Supabase MCP execute_sql). It always ends by raising, so the migration and every row roll back.
-- Made-up @hero-hub.test users and a throwaway board only.
do $test$
declare
  a uuid := '00000000-0000-4000-8000-0000000f0001';  -- fake manager A
  b uuid := '00000000-0000-4000-8000-0000000f0002';  -- fake manager B
  bd uuid; it uuid; n int; ok boolean; res text[] := '{}';
begin
  execute $mig$create table if not exists public.hub_board_item_seen (
  user_id uuid not null default auth.uid(),
  item_id uuid not null references public.hub_board_items(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (user_id, item_id)
)$mig$;
  execute $mig$create index if not exists hub_board_item_seen_user on public.hub_board_item_seen (user_id)$mig$;
  execute $mig$create index if not exists hub_board_item_seen_item on public.hub_board_item_seen (item_id)$mig$;
  execute $mig$alter table public.hub_board_item_seen enable row level security$mig$;
  execute $mig$drop policy if exists hub_board_item_seen_select on public.hub_board_item_seen$mig$;
  execute $mig$create policy hub_board_item_seen_select on public.hub_board_item_seen
  for select to authenticated using (user_id = (select auth.uid()))$mig$;
  execute $mig$drop policy if exists hub_board_item_seen_insert on public.hub_board_item_seen$mig$;
  execute $mig$create policy hub_board_item_seen_insert on public.hub_board_item_seen
  for insert to authenticated with check (user_id = (select auth.uid()))$mig$;
  execute $mig$drop policy if exists hub_board_item_seen_update on public.hub_board_item_seen$mig$;
  execute $mig$create policy hub_board_item_seen_update on public.hub_board_item_seen
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$mig$;
  execute $mig$revoke all on public.hub_board_item_seen from anon, authenticated$mig$;
  execute $mig$grant select, insert, update on public.hub_board_item_seen to authenticated$mig$;
  insert into auth.users (id, email, aud, role) values
    (a, 'zz-ws-a@hero-hub.test', 'authenticated', 'authenticated'),
    (b, 'zz-ws-b@hero-hub.test', 'authenticated', 'authenticated');
  insert into public.hub_boards (owner, owner_name, name) values (a, 'ZZ A', 'ZZ seen test') returning id into bd;
  insert into public.hub_board_items (board_id, title) values (bd, 'ZZ seen item') returning id into it;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_board_item_seen (item_id) values (it);
  select count(*) into n from public.hub_board_item_seen where item_id = it and user_id = a;
  res := res || case when n = 1 then 'PASS A writes and reads own seen row (user_id defaults to A)' else 'FAIL A own row: ' || n end;
  insert into public.hub_board_item_seen (item_id, seen_at) values (it, now() + interval '1 minute')
    on conflict (user_id, item_id) do update set seen_at = excluded.seen_at;
  res := res || 'PASS A upserts own row'::text;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.hub_board_item_seen where item_id = it;
  res := res || case when n = 0 then 'PASS B cannot see A''s row' else 'FAIL B sees ' || n end;
  ok := false;
  begin
    insert into public.hub_board_item_seen (user_id, item_id) values (a, it);
  exception when insufficient_privilege or check_violation then ok := true;
  end;
  res := res || case when ok then 'PASS B cannot write a row as A' else 'FAIL B wrote as A' end;
  update public.hub_board_item_seen set seen_at = now() where user_id = a;
  get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS B cannot update A''s row' else 'FAIL B updated ' || n end;
  ok := false;
  begin
    delete from public.hub_board_item_seen where user_id = b;
  exception when insufficient_privilege then ok := true;
  end;
  res := res || case when ok then 'PASS no delete for users' else 'FAIL delete allowed' end;
  execute 'reset role';

  delete from public.hub_board_items where id = it;
  select count(*) into n from public.hub_board_item_seen where item_id = it;
  res := res || case when n = 0 then 'PASS rows go with the item' else 'FAIL rows left: ' || n end;

  raise exception E'REPORT (rolled back)\n%', array_to_string(res, E'\n');
end $test$;
