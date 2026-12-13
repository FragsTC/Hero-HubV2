-- Announcements: edit a post, and react to it (js/preload.js, js/page-announcements.js).
--   1. Editing. Whoever can post (hub_is_manager: admins and managers) can change the words of their own post; admins
--      can change any post. The rule lives in a BEFORE trigger on hub_announcements, so it holds for every way in
--      (the new hub_announcement_edit RPC, a plain update, or the old app's whole-record upsert). Pin and unpin stay
--      open to every manager on every post, as today. When the words change the trigger stamps data.editedAt (ms) and
--      data.editedBy; otherwise it keeps the old values, so nobody can fake or clear "Edited".
--      An edit is an UPDATE: the urgent-post notification (hub_notify) runs AFTER INSERT only, created_at and data.ts
--      stay as they were (the unread badge and the TV both go by ts), and hub_announcement_receipts is not touched,
--      so nobody is notified again and read / confirmed state is kept.
--   2. Reactions. public.hub_announcement_reactions: one row per person per emoji per post (primary key), the same
--      12 emoji as Team Chat (hub_message_reactions), stamped by the same trigger (hub_stamp_reaction), readable by
--      staff, added and removed only by the reacting person, gone with the post. Published for realtime.
-- Additive only: no column dropped, no existing RPC or policy changed. The live app (8.76.74) keeps working: it never
-- changes the words of a post, and its pin toggle leaves them as they are.

-- ---------- 1. edit ----------
create or replace function hub_private.announcement_guard() returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare
  keys text[] := array['title', 'body', 'priority', 'requireAck', 'expiresTs', 'target', 'author'];
  changed boolean := false; k text; who text; me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    -- A new post is never "edited".
    new.data := coalesce(new.data, '{}'::jsonb) - 'editedAt' - 'editedBy';
    return new;
  end if;
  foreach k in array keys loop
    -- A missing key and a JSON null mean the same thing (no expiry, no flag).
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
end $function$;

drop trigger if exists hub_ann_guard on public.hub_announcements;
create trigger hub_ann_guard before insert or update on public.hub_announcements
  for each row execute function hub_private.announcement_guard();

-- Change a post's words (and optionally its pin). p_patch keys: title, body, priority (normal | important | urgent),
-- requireAck (boolean), expiresTs (ms, or null to keep it up), pinned (boolean). Other keys are ignored. Runs as the
-- caller, so the table's policies and the guard above decide who may. Returns the saved record (data).
create or replace function public.hub_announcement_edit(p_id text, p_patch jsonb)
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
end $function$;
revoke all on function public.hub_announcement_edit(text, jsonb) from public, anon;
grant execute on function public.hub_announcement_edit(text, jsonb) to authenticated;

-- ---------- 2. reactions ----------
create table if not exists public.hub_announcement_reactions (
  announcement_id text not null references public.hub_announcements(id) on delete cascade,
  emoji text not null check (emoji = any (array['👍', '👎', '❤️', '😂', '🔥', '✅', '😮', '🙌', '💪', '👀', '😢', '🎉'])),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  user_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (announcement_id, emoji, user_id)
);
create index if not exists hub_announcement_reactions_user on public.hub_announcement_reactions (user_id);
alter table public.hub_announcement_reactions enable row level security;
revoke all on public.hub_announcement_reactions from anon;
grant select, insert, delete on public.hub_announcement_reactions to authenticated;

drop policy if exists "staff read" on public.hub_announcement_reactions;
create policy "staff read" on public.hub_announcement_reactions for select to authenticated using (public.hub_is_staff());
-- Only on a post the reacting person can see (techs don't see expired posts), and only as themselves.
drop policy if exists "own reaction add" on public.hub_announcement_reactions;
create policy "own reaction add" on public.hub_announcement_reactions for insert to authenticated
  with check (public.hub_is_staff() and user_id = auth.uid()
    and exists (select 1 from public.hub_announcements a where a.id = announcement_id));
drop policy if exists "own reaction remove" on public.hub_announcement_reactions;
create policy "own reaction remove" on public.hub_announcement_reactions for delete to authenticated using (user_id = auth.uid());

-- Who reacted comes from the staff record, never from what the browser sent (same trigger as chat reactions).
drop trigger if exists hub_stamp_reaction on public.hub_announcement_reactions;
create trigger hub_stamp_reaction before insert on public.hub_announcement_reactions
  for each row execute function public.hub_stamp_reaction();

do $pub$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_announcement_reactions') then
    alter publication supabase_realtime add table public.hub_announcement_reactions;
  end if;
end $pub$;
