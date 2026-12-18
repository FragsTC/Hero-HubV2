-- Announcements: confirmations carry the post's version, and managers can nudge whoever hasn't confirmed
-- (src/announcements, js/preload.js). NOT APPLIED until Tim reviews it.
--   1. hub_announcement_receipts gains ack_version (the version a confirmation was given on), nudged_at and
--      nudge_count. Existing confirmations become version 1, which every existing post is.
--   2. A post's version lives in data.version (missing = 1). hub_announcement_edit takes one more patch key,
--      reconfirm (true): when the words change on a post that asks for confirmations, the version goes up and earlier
--      confirmations stop counting, so everyone confirms the new words. Without it an edit keeps confirmations, as now.
--   3. hub_announcement_nudge(p_id): managers only. Sends a bell notification and phone push (kind
--      'announcement_nudge', link '#announcements:<id>') to every active staff member, not the poster, who hasn't
--      confirmed this version (or, on a post that doesn't ask for confirmations, hasn't seen it), skipping anyone
--      nudged in the last 30 minutes. Stamps nudged_at. Returns how many it reminded.
-- Additive only: no column dropped, no policy changed. The app before this release ignores the new columns, and the
-- new release falls back to the old columns until this is applied.

-- ---------- 1. receipts ----------
alter table public.hub_announcement_receipts add column if not exists ack_version integer;
alter table public.hub_announcement_receipts add column if not exists nudged_at timestamptz;
alter table public.hub_announcement_receipts add column if not exists nudge_count integer not null default 0;
update public.hub_announcement_receipts set ack_version = 1 where acked_at is not null and ack_version is null;

-- A person sets their own read/ack; nudged_at and nudge_count only change through hub_announcement_nudge (security
-- definer). This trigger keeps a person's own upsert from clearing or faking them.
create or replace function hub_private.receipt_guard() returns trigger
 language plpgsql security definer set search_path to ''
as $function$
begin
  if current_setting('hub.nudging', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.nudged_at := null; new.nudge_count := 0;
  else
    new.nudged_at := old.nudged_at; new.nudge_count := old.nudge_count;
  end if;
  if new.acked_at is not null and new.ack_version is null then new.ack_version := 1; end if;
  return new;
end $function$;
drop trigger if exists hub_receipt_guard on public.hub_announcement_receipts;
create trigger hub_receipt_guard before insert or update on public.hub_announcement_receipts
  for each row execute function hub_private.receipt_guard();

-- ---------- 2. edit with reconfirm ----------
create or replace function public.hub_announcement_edit(p_id text, p_patch jsonb)
 returns jsonb language plpgsql security invoker set search_path to ''
as $function$
declare
  clean jsonb := '{}'::jsonb; k text; out jsonb; cur jsonb;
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
  -- Ask everyone to confirm again: only when the words change on a post that (still) asks for confirmations.
  if coalesce((p_patch ->> 'reconfirm')::boolean, false) and (clean ? 'title' or clean ? 'body') then
    select a.data into cur from public.hub_announcements a where a.id = p_id;
    if coalesce((coalesce(clean -> 'requireAck', cur -> 'requireAck') #>> '{}')::boolean, false) then
      clean := clean || jsonb_build_object('version', greatest(1, coalesce((cur ->> 'version')::int, 1)) + 1);
    end if;
  end if;
  update public.hub_announcements set data = data || clean where id = p_id returning data into out;
  if out is null then raise exception 'Announcement not found' using errcode = 'P0002'; end if;
  return out;
end $function$;
revoke all on function public.hub_announcement_edit(text, jsonb) from public, anon;
grant execute on function public.hub_announcement_edit(text, jsonb) to authenticated;

-- ---------- 3. nudge ----------
create or replace function public.hub_announcement_nudge(p_id text)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare
  ann public.hub_announcements%rowtype; ver int; ask boolean; who uuid[]; n int;
begin
  if not public.hub_is_manager() then
    raise exception 'Only managers can send reminders' using errcode = '42501';
  end if;
  select * into ann from public.hub_announcements where id = p_id;
  if not found then raise exception 'Announcement not found' using errcode = 'P0002'; end if;
  ver := greatest(1, coalesce((ann.data ->> 'version')::int, 1));
  ask := coalesce((ann.data ->> 'requireAck')::boolean, false);
  select coalesce(array_agg(s.user_id), '{}') into who
  from public.hub_staff s
  left join public.hub_announcement_receipts r on r.announcement_id = p_id and r.user_id = s.user_id
  where s.active and s.user_id is not null and s.user_id is distinct from ann.created_by and s.user_id is distinct from auth.uid()
    and (case when ask then r.acked_at is null or coalesce(r.ack_version, 1) < ver else r.read_at is null end)
    and (r.nudged_at is null or r.nudged_at < now() - interval '30 minutes');
  n := coalesce(array_length(who, 1), 0);
  if n = 0 then return 0; end if;
  perform hub_private.notify(who, 'announcement_nudge',
    case when ask then 'Please confirm: ' else 'Please read: ' end || coalesce(nullif(trim(ann.data ->> 'title'), ''), 'Announcement'),
    left(coalesce(ann.data ->> 'body', ''), 200), '#announcements:' || p_id, p_id);
  perform set_config('hub.nudging', 'on', true);
  insert into public.hub_announcement_receipts (announcement_id, user_id, user_name, nudged_at, nudge_count)
  select p_id, s.user_id, s.display_name, now(), 1 from public.hub_staff s where s.user_id = any (who)
  on conflict (announcement_id, user_id) do update set nudged_at = excluded.nudged_at,
    nudge_count = public.hub_announcement_receipts.nudge_count + 1;
  perform set_config('hub.nudging', 'off', true);
  return n;
end $function$;
revoke all on function public.hub_announcement_nudge(text) from public, anon;
grant execute on function public.hub_announcement_nudge(text) to authenticated;
