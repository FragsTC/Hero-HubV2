-- Announcements edit + reactions database tests (docs/migrations/20261213120100_hub_announcement_edit_reactions.sql).
-- Run the whole file as one statement (Supabase MCP execute_sql) against the live database: the block first applies
-- the migration (each statement through execute, copied from the migration file without its comments), then runs the
-- checks as made-up @hero-hub.test users, and always ends by raising, so the migration and every test row roll back.
-- Push sending is off for the duration. The final error message is the report: one PASS/FAIL line per check.
-- If the migration file changes, copy its statements into the execute $mN$ lines below.
do $test$
declare
  a  uuid := '00000000-0000-4000-8000-0000000a0e01';  -- fake admin
  m1 uuid := '00000000-0000-4000-8000-0000000a0e02';  -- fake manager (poster)
  m2 uuid := '00000000-0000-4000-8000-0000000a0e03';  -- fake second manager
  t  uuid := '00000000-0000-4000-8000-0000000a0e04';  -- fake tech
  res text[] := '{}'; d jsonb; d0 jsonb; n int; n0 int; ca timestamptz; ra timestamptz; ok boolean;
begin
  -- the migration, applied inside this block so it rolls back with everything else
  execute $m0$create or replace function hub_private.announcement_guard() returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare
  keys text[] := array['title', 'body', 'priority', 'requireAck', 'expiresTs', 'target', 'author'];
  changed boolean := false; k text; who text; me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.data := coalesce(new.data, '{}'::jsonb) - 'editedAt' - 'editedBy';
    return new;
  end if;
  foreach k in array keys loop
    if coalesce(new.data -> k, 'null'::jsonb) is distinct from coalesce(old.data -> k, 'null'::jsonb) then changed := true; end if;
  end loop;
  if changed then
    if me is not null and not (public.hub_role() = 'admin' or (public.hub_is_manager() and old.created_by = me)) then
      raise exception 'Only the person who posted this announcement, or an admin, can edit it' using errcode = '42501';
    end if;
    select s.display_name into who from public.hub_staff s where s.user_id = me;
    new.data := new.data || jsonb_build_object('editedAt', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'editedBy', coalesce(who, ''));
  else
    new.data := new.data - 'editedAt' - 'editedBy';
    if old.data ? 'editedAt' then new.data := new.data || jsonb_build_object('editedAt', old.data -> 'editedAt'); end if;
    if old.data ? 'editedBy' then new.data := new.data || jsonb_build_object('editedBy', old.data -> 'editedBy'); end if;
  end if;
  return new;
end $function$$m0$;
  execute $m1$drop trigger if exists hub_ann_guard on public.hub_announcements$m1$;
  execute $m2$create trigger hub_ann_guard before insert or update on public.hub_announcements
  for each row execute function hub_private.announcement_guard()$m2$;
  execute $m3$create or replace function public.hub_announcement_edit(p_id text, p_patch jsonb)
 returns jsonb language plpgsql security invoker set search_path to ''
as $function$
declare
  clean jsonb := '{}'::jsonb; k text; out jsonb;
begin
  if not public.hub_is_manager() then
    raise exception 'Only managers can edit announcements' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Nothing to change' using errcode = '22023'; end if;
  foreach k in array array['title', 'body', 'priority', 'requireAck', 'expiresTs', 'pinned'] loop
    if p_patch ? k then clean := clean || jsonb_build_object(k, p_patch -> k); end if;
  end loop;
  if clean ? 'title' then
    if coalesce(btrim(clean ->> 'title'), '') = '' then raise exception 'Add a title' using errcode = '22023'; end if;
    clean := jsonb_set(clean, '{title}', to_jsonb(left(btrim(clean ->> 'title'), 200)));
  end if;
  if clean ? 'body' then
    if coalesce(btrim(clean ->> 'body'), '') = '' then raise exception 'Add a message' using errcode = '22023'; end if;
    clean := jsonb_set(clean, '{body}', to_jsonb(left(btrim(clean ->> 'body'), 5000)));
  end if;
  if clean ? 'priority' and coalesce(clean ->> 'priority', '') not in ('normal', 'important', 'urgent') then
    raise exception 'Priority must be normal, important or urgent' using errcode = '22023';
  end if;
  if clean ? 'requireAck' and jsonb_typeof(clean -> 'requireAck') <> 'boolean' then raise exception 'requireAck must be true or false' using errcode = '22023'; end if;
  if clean ? 'pinned' and jsonb_typeof(clean -> 'pinned') <> 'boolean' then raise exception 'pinned must be true or false' using errcode = '22023'; end if;
  if clean ? 'expiresTs' and jsonb_typeof(clean -> 'expiresTs') not in ('number', 'null') then raise exception 'expiresTs must be a time in ms or null' using errcode = '22023'; end if;
  update public.hub_announcements set data = data || clean where id = p_id returning data into out;
  if out is null then raise exception 'Announcement not found' using errcode = 'P0002'; end if;
  return out;
end $function$$m3$;
  execute $m4$revoke all on function public.hub_announcement_edit(text, jsonb) from public, anon$m4$;
  execute $m5$grant execute on function public.hub_announcement_edit(text, jsonb) to authenticated$m5$;
  execute $m6$create table if not exists public.hub_announcement_reactions (
  announcement_id text not null references public.hub_announcements(id) on delete cascade,
  emoji text not null check (emoji = any (array['👍', '👎', '❤️', '😂', '🔥', '✅', '😮', '🙌', '💪', '👀', '😢', '🎉'])),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  user_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (announcement_id, emoji, user_id)
)$m6$;
  execute $m7$create index if not exists hub_announcement_reactions_user on public.hub_announcement_reactions (user_id)$m7$;
  execute $m8$alter table public.hub_announcement_reactions enable row level security$m8$;
  execute $m9$revoke all on public.hub_announcement_reactions from anon$m9$;
  execute $m10$grant select, insert, delete on public.hub_announcement_reactions to authenticated$m10$;
  execute $m11$drop policy if exists "staff read" on public.hub_announcement_reactions$m11$;
  execute $m12$create policy "staff read" on public.hub_announcement_reactions for select to authenticated using (public.hub_is_staff())$m12$;
  execute $m13$drop policy if exists "own reaction add" on public.hub_announcement_reactions$m13$;
  execute $m14$create policy "own reaction add" on public.hub_announcement_reactions for insert to authenticated
  with check (public.hub_is_staff() and user_id = auth.uid()
    and exists (select 1 from public.hub_announcements a where a.id = announcement_id))$m14$;
  execute $m15$drop policy if exists "own reaction remove" on public.hub_announcement_reactions$m15$;
  execute $m16$create policy "own reaction remove" on public.hub_announcement_reactions for delete to authenticated using (user_id = auth.uid())$m16$;
  execute $m17$drop trigger if exists hub_stamp_reaction on public.hub_announcement_reactions$m17$;
  execute $m18$create trigger hub_stamp_reaction before insert on public.hub_announcement_reactions
  for each row execute function public.hub_stamp_reaction()$m18$;
  execute $m19$do $pub$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_announcement_reactions') then
    alter publication supabase_realtime add table public.hub_announcement_reactions;
  end if;
end $pub$$m19$;
  execute 'alter table public.hub_notifications disable trigger hub_push';
  insert into auth.users (id, email, aud, role) values
    (a,  'zz-ann-admin@hero-hub.test', 'authenticated', 'authenticated'),
    (m1, 'zz-ann-mgr1@hero-hub.test',  'authenticated', 'authenticated'),
    (m2, 'zz-ann-mgr2@hero-hub.test',  'authenticated', 'authenticated'),
    (t,  'zz-ann-tech@hero-hub.test',  'authenticated', 'authenticated');
  insert into public.hub_staff (user_id, email, display_name, role, active) values
    (a,  'zz-ann-admin@hero-hub.test', 'ZZ Ann Admin', 'admin', true),
    (m1, 'zz-ann-mgr1@hero-hub.test',  'ZZ Ann Mgr One', 'manager', true),
    (m2, 'zz-ann-mgr2@hero-hub.test',  'ZZ Ann Mgr Two', 'manager', true),
    (t,  'zz-ann-tech@hero-hub.test',  'ZZ Ann Tech', 'field', true)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = true;

  -- ---------- manager one posts (the app's upsert, as the authenticated role under RLS) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_announcements (id, data) values
    ('zz-ann-1', '{"id":"zz-ann-1","title":"ZZ One","body":"First","priority":"normal","pinned":false,"requireAck":true,"expiresTs":null,"author":"ZZ Ann Mgr One","target":"all","ts":1765000000000,"editedAt":1,"editedBy":"forged"}'),
    ('zz-ann-2', '{"id":"zz-ann-2","title":"ZZ Two","body":"Urgent one","priority":"urgent","pinned":false,"requireAck":false,"author":"ZZ Ann Mgr One","target":"all","ts":1765000001000}'),
    ('zz-ann-x', '{"id":"zz-ann-x","title":"ZZ Old","body":"Expired","priority":"normal","author":"ZZ Ann Mgr One","target":"all","ts":1700000000000,"expiresTs":1700000000001}');
  d := (select data from public.hub_announcements where id = 'zz-ann-1');
  res := res || case when not (d ? 'editedAt') and not (d ? 'editedBy') then 'PASS new post is never marked edited (forged editedAt stripped)' else 'FAIL insert kept editedAt' end;
  execute 'reset role';
  select count(*) into n0 from public.hub_notifications where ref = 'zz-ann-2';
  res := res || case when n0 >= 3 then 'PASS urgent post notified staff on insert (' || n0 || ')' else 'FAIL urgent insert notified ' || n0 end;

  -- the tech reads post 1 and confirms it
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_announcement_receipts (announcement_id, user_id, user_name, read_at, acked_at) values ('zz-ann-1', t, 'ZZ Ann Tech', now() - interval '1 hour', now() - interval '1 hour');
  execute 'reset role';
  select read_at into ra from public.hub_announcement_receipts where announcement_id = 'zz-ann-1' and user_id = t;
  select created_at into ca from public.hub_announcements where id = 'zz-ann-1';

  -- ---------- manager one edits their own post ----------
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  d := public.hub_announcement_edit('zz-ann-1', '{"title":"  ZZ One (edited)  ","body":"First, fixed","priority":"important","author":"Someone Else","ts":1}');
  res := res || case when d ->> 'title' = 'ZZ One (edited)' and d ->> 'body' = 'First, fixed' and d ->> 'priority' = 'important'
      and (d ->> 'editedAt')::bigint > 0 and d ->> 'editedBy' = 'ZZ Ann Mgr One' and d ->> 'author' = 'ZZ Ann Mgr One' and (d ->> 'ts')::bigint = 1765000000000
    then 'PASS manager edits own post: words saved, editedAt/editedBy stamped, author and ts kept' else 'FAIL own edit: ' || d::text end;
  -- the urgent post edited: no new notification
  perform public.hub_announcement_edit('zz-ann-2', '{"body":"Urgent one, updated"}');
  -- and a normal post turned urgent by an edit: no notification either (hub_notify is AFTER INSERT only)
  perform public.hub_announcement_edit('zz-ann-1', '{"priority":"urgent"}');
  execute 'reset role';
  select count(*) into n from public.hub_notifications where ref in ('zz-ann-1', 'zz-ann-2');
  res := res || case when n = n0 then 'PASS editing never re-notifies (' || n || ' notifications, same as after posting)' else 'FAIL edit notified: ' || n || ' vs ' || n0 end;
  res := res || case when (select read_at = ra and acked_at is not null from public.hub_announcement_receipts where announcement_id = 'zz-ann-1' and user_id = t)
      and (select created_at = ca from public.hub_announcements where id = 'zz-ann-1')
    then 'PASS edit keeps read/confirmed receipts and created_at' else 'FAIL receipts or created_at changed' end;
  d0 := (select data from public.hub_announcements where id = 'zz-ann-1');

  -- ---------- manager two: can pin, can't change the words ----------
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.hub_announcement_edit('zz-ann-1', '{"title":"Hijacked"}'); res := res || 'FAIL other manager edited via rpc'::text;
  exception when insufficient_privilege then res := res || ('PASS other manager edit via rpc refused: ' || sqlerrm); end;
  begin update public.hub_announcements set data = data || '{"body":"Hijacked"}' where id = 'zz-ann-1'; res := res || 'FAIL other manager edited via update'::text;
  exception when insufficient_privilege then res := res || ('PASS other manager plain update refused: ' || sqlerrm); end;
  d := public.hub_announcement_edit('zz-ann-1', '{"pinned":true}');
  res := res || case when (d ->> 'pinned')::boolean and d -> 'editedAt' = d0 -> 'editedAt' and d ->> 'editedBy' = 'ZZ Ann Mgr One'
    then 'PASS other manager pins (rpc), Edited stamp untouched' else 'FAIL other manager pin: ' || d::text end;
  -- the live app's pin toggle: whole-record upsert with the same words, and a forged editedAt
  insert into public.hub_announcements (id, data) values ('zz-ann-1', (d0 - 'editedAt') || '{"pinned":false,"editedAt":42,"editedBy":"forged"}')
    on conflict (id) do update set data = excluded.data;
  d := (select data from public.hub_announcements where id = 'zz-ann-1');
  res := res || case when not (d ->> 'pinned')::boolean and d -> 'editedAt' = d0 -> 'editedAt' and d ->> 'editedBy' = 'ZZ Ann Mgr One'
    then 'PASS old app pin toggle (upsert) still works; forged Edited stamp ignored' else 'FAIL upsert pin: ' || d::text end;
  execute 'reset role';

  -- ---------- admin edits anyone's post ----------
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  d := public.hub_announcement_edit('zz-ann-1', '{"title":"ZZ One by admin","expiresTs":null,"requireAck":false}');
  res := res || case when d ->> 'title' = 'ZZ One by admin' and d ->> 'editedBy' = 'ZZ Ann Admin' and (d ->> 'editedAt')::bigint >= (d0 ->> 'editedAt')::bigint
    then 'PASS admin edits another person''s post' else 'FAIL admin edit: ' || d::text end;
  begin perform public.hub_announcement_edit('zz-ann-1', '{"title":"  "}'); res := res || 'FAIL empty title allowed'::text;
  exception when others then res := res || ('PASS empty title refused: ' || sqlerrm); end;
  begin perform public.hub_announcement_edit('zz-ann-1', '{"priority":"loud"}'); res := res || 'FAIL bad priority allowed'::text;
  exception when others then res := res || ('PASS bad priority refused: ' || sqlerrm); end;
  begin perform public.hub_announcement_edit('zz-nope', '{"title":"x"}'); res := res || 'FAIL missing post allowed'::text;
  exception when others then res := res || ('PASS missing post: ' || sqlerrm); end;
  execute 'reset role';

  -- ---------- the tech can't edit ----------
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.hub_announcement_edit('zz-ann-1', '{"title":"Tech"}'); res := res || 'FAIL tech edited'::text;
  exception when insufficient_privilege then res := res || ('PASS tech edit refused: ' || sqlerrm); end;
  update public.hub_announcements set data = data || '{"title":"Tech"}' where id = 'zz-ann-1';
  get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS tech plain update changes nothing (RLS)' else 'FAIL tech updated' end;

  -- ---------- reactions ----------
  insert into public.hub_announcement_reactions (announcement_id, emoji, user_name) values ('zz-ann-1', '👍', 'Fake Name');
  res := res || case when (select user_name from public.hub_announcement_reactions where announcement_id = 'zz-ann-1' and emoji = '👍' and user_id = t) = 'ZZ Ann Tech'
    then 'PASS tech reacts; name stamped from staff record' else 'FAIL reaction stamp' end;
  begin insert into public.hub_announcement_reactions (announcement_id, emoji) values ('zz-ann-1', '👍'); res := res || 'FAIL duplicate reaction allowed'::text;
  exception when unique_violation then res := res || 'PASS one row per person per emoji (duplicate refused)'::text; end;
  begin insert into public.hub_announcement_reactions (announcement_id, emoji) values ('zz-ann-1', '🍕'); res := res || 'FAIL off-list emoji allowed'::text;
  exception when check_violation then res := res || 'PASS emoji outside the chat set refused'::text; end;
  insert into public.hub_announcement_reactions (announcement_id, emoji, user_id) values ('zz-ann-1', '❤️', m1);
  res := res || case when exists (select 1 from public.hub_announcement_reactions where emoji = '❤️' and user_id = t and announcement_id = 'zz-ann-1')
      and not exists (select 1 from public.hub_announcement_reactions where emoji = '❤️' and user_id = m1 and announcement_id = 'zz-ann-1')
    then 'PASS reacting as someone else is impossible (user_id forced to the caller)' else 'FAIL user_id spoof' end;
  begin insert into public.hub_announcement_reactions (announcement_id, emoji) values ('zz-ann-x', '👍'); res := res || 'FAIL tech reacted to an expired post'::text;
  exception when insufficient_privilege then res := res || 'PASS tech can''t react to a post they can''t see (expired)'::text; end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.hub_announcement_reactions (announcement_id, emoji) values ('zz-ann-1', '👍');
  select count(*) into n from public.hub_announcement_reactions where announcement_id = 'zz-ann-1';
  res := res || case when n = 3 then 'PASS staff read every reaction (3)' else 'FAIL read count ' || n end;
  delete from public.hub_announcement_reactions where announcement_id = 'zz-ann-1' and user_id = t;
  get diagnostics n = row_count;
  res := res || case when n = 0 then 'PASS can''t remove someone else''s reaction' else 'FAIL removed another''s reaction' end;
  delete from public.hub_announcement_reactions where announcement_id = 'zz-ann-1' and emoji = '👍' and user_id = m1;
  get diagnostics n = row_count;
  res := res || case when n = 1 then 'PASS remove your own reaction (toggle off)' else 'FAIL own remove ' || n end;
  -- a reaction doesn't mark the post edited or change it
  res := res || case when (select data ->> 'title' from public.hub_announcements where id = 'zz-ann-1') = 'ZZ One by admin' then 'PASS reactions leave the post as it is' else 'FAIL post changed' end;
  delete from public.hub_announcements where id = 'zz-ann-1';
  execute 'reset role';
  select count(*) into n from public.hub_announcement_reactions where announcement_id = 'zz-ann-1';
  res := res || case when n = 0 then 'PASS deleting the post removes its reactions' else 'FAIL reactions left: ' || n end;
  res := res || case when exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'hub_announcement_reactions')
    then 'PASS reactions table is in the realtime publication' else 'FAIL not published' end;
  select not has_table_privilege('anon', 'public.hub_announcement_reactions', 'select') into ok;
  res := res || case when ok then 'PASS anon has no access to reactions' else 'FAIL anon can read' end;

  raise exception 'TEST RESULTS (rolled back):%', E'\n' || array_to_string(res, E'\n');
end $test$;
