-- Team Chat: edit and delete messages (8.77).
--   1. hub_messages, hub_direct_messages and hub_group_messages gain edited_at, deleted_at and deleted_by.
--   2. A delete is soft: the row stays (so replies, pins and read markers don't point at nothing) but its text and
--      attachments are blanked, its reactions and pins go, and its notifications say "Message Deleted" and count as read.
--      The text checks now allow an empty message once it is deleted.
--   3. Two rpcs do the work; the tables still have no UPDATE policy, so nobody can change a message any other way:
--        hub_chat_edit(p_kind, p_id, p_text)  your own message only, not a deleted one, 1 to 4000 characters
--                                             (or empty when it has photos), not in an archived project
--        hub_chat_delete(p_kind, p_id)        your own message, or anyone's if you are an admin (only messages you
--                                             can read: every channel, your DMs, groups you are in)
--      p_kind is 'channel' (team and project channels, hub_messages), 'dm' or 'group'.
--   4. Edits and deletes reach other open apps through the existing realtime publication (UPDATE events).
-- Additive and backward compatible: the live app (8.76.74) selects named columns and never sees the new ones; a deleted
-- message reaches it as an empty row.

alter table public.hub_messages add column if not exists edited_at timestamptz;
alter table public.hub_messages add column if not exists deleted_at timestamptz;
alter table public.hub_messages add column if not exists deleted_by uuid;
alter table public.hub_direct_messages add column if not exists edited_at timestamptz;
alter table public.hub_direct_messages add column if not exists deleted_at timestamptz;
alter table public.hub_direct_messages add column if not exists deleted_by uuid;
alter table public.hub_group_messages add column if not exists edited_at timestamptz;
alter table public.hub_group_messages add column if not exists deleted_at timestamptz;
alter table public.hub_group_messages add column if not exists deleted_by uuid;

-- The same checks as before, except that a deleted message may be empty.
alter table public.hub_messages drop constraint if exists hub_messages_text_check;
alter table public.hub_messages add constraint hub_messages_text_check check (
  length(coalesce(text, '')) <= 4000 and jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 10
  and (deleted_at is not null or length(trim(coalesce(text, ''))) >= 1 or jsonb_array_length(attachments) > 0));
alter table public.hub_direct_messages drop constraint if exists hub_direct_messages_text_check;
alter table public.hub_direct_messages add constraint hub_direct_messages_text_check check (
  length(text) <= 4000 and jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 10
  and (deleted_at is not null or length(trim(text)) >= 1 or jsonb_array_length(attachments) > 0));
alter table public.hub_group_messages drop constraint if exists hub_group_messages_text_check;
alter table public.hub_group_messages add constraint hub_group_messages_text_check check (
  length(text) <= 4000 and jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 10
  and (deleted_at is not null or length(trim(text)) >= 1 or jsonb_array_length(attachments) > 0));

-- New rows never arrive edited or deleted, whatever the browser sends.
create or replace function hub_private.chat_fresh_row()
 returns trigger language plpgsql set search_path to ''
as $function$
begin
  new.edited_at := null; new.deleted_at := null; new.deleted_by := null;
  return new;
end $function$;
drop trigger if exists hub_chat_fresh on public.hub_messages;
create trigger hub_chat_fresh before insert on public.hub_messages for each row execute function hub_private.chat_fresh_row();
drop trigger if exists hub_chat_fresh on public.hub_direct_messages;
create trigger hub_chat_fresh before insert on public.hub_direct_messages for each row execute function hub_private.chat_fresh_row();
drop trigger if exists hub_chat_fresh on public.hub_group_messages;
create trigger hub_chat_fresh before insert on public.hub_group_messages for each row execute function hub_private.chat_fresh_row();

-- Finds one message the caller can read: its sender, whether it is deleted, its attachments and (channels) its channel.
create or replace function hub_private.chat_msg(p_kind text, p_id text,
  out hit boolean, out sender_id uuid, out deleted boolean, out attachments jsonb, out channel text)
 language plpgsql stable security definer set search_path to ''
as $function$
declare me uuid := auth.uid();
begin
  hit := false;
  if p_kind = 'channel' then
    select true, m.sender_id, m.deleted_at is not null, m.attachments, m.channel into hit, sender_id, deleted, attachments, channel
      from public.hub_messages m where m.id = p_id and public.hub_is_staff();
  elsif p_kind = 'dm' then
    select true, m.sender_id, m.deleted_at is not null, m.attachments, null into hit, sender_id, deleted, attachments, channel
      from public.hub_direct_messages m where m.id::text = p_id and public.hub_is_staff() and me in (m.sender_id, m.recipient_id);
  elsif p_kind = 'group' then
    select true, m.sender_id, m.deleted_at is not null, m.attachments, null into hit, sender_id, deleted, attachments, channel
      from public.hub_group_messages m where m.id::text = p_id and public.hub_in_group(m.group_id);
  else
    raise exception 'Unknown kind of message' using errcode = '22023';
  end if;
  hit := coalesce(hit, false);
end $function$;

create or replace function public.hub_chat_edit(p_kind text, p_id text, p_text text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare me uuid := auth.uid(); m record; t text := coalesce(p_text, '');
begin
  if me is null or not public.hub_is_staff() then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into m from hub_private.chat_msg(p_kind, p_id);
  if not m.hit then raise exception 'That message is no longer here' using errcode = 'P0002'; end if;
  if m.sender_id is distinct from me then raise exception 'You can only edit your own messages' using errcode = '42501'; end if;
  if m.deleted then raise exception 'That message was deleted' using errcode = '22023'; end if;
  if length(t) > 4000 then raise exception 'Keep it under 4,000 characters' using errcode = '22023'; end if;
  if length(trim(t)) = 0 and jsonb_array_length(coalesce(m.attachments, '[]'::jsonb)) = 0 then
    raise exception 'A message can''t be empty. Delete it instead.' using errcode = '22023'; end if;
  if m.channel like 'pj-%' and not exists (select 1 from public.hub_chat_projects p where 'pj-' || p.id::text = m.channel and p.status = 'active') then
    raise exception 'This project is archived' using errcode = '42501'; end if;
  if p_kind = 'channel' then
    update public.hub_messages set text = t, edited_at = now() where id = p_id and text is distinct from t;
  elsif p_kind = 'dm' then
    update public.hub_direct_messages set text = t, edited_at = now() where id::text = p_id and text is distinct from t;
  else
    update public.hub_group_messages set text = t, edited_at = now() where id::text = p_id and text is distinct from t;
  end if;
  -- Notifications about it show the new words.
  update public.hub_notifications n set body = left(hub_private.msg_preview(t, m.attachments), 500)
    where n.ref = p_id and n.kind in ('dm', 'group', 'mention', 'project');
end $function$;

create or replace function public.hub_chat_delete(p_kind text, p_id text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare me uuid := auth.uid(); m record;
begin
  if me is null or not public.hub_is_staff() then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into m from hub_private.chat_msg(p_kind, p_id);
  if not m.hit then raise exception 'That message is no longer here' using errcode = 'P0002'; end if;
  if m.deleted then return; end if;
  if m.sender_id is distinct from me and not public.hub_is_admin() then
    raise exception 'You can only delete your own messages' using errcode = '42501'; end if;
  if p_kind = 'channel' then
    update public.hub_messages set text = '', attachments = '[]'::jsonb, deleted_at = now(), deleted_by = me where id = p_id;
    delete from public.hub_message_reactions where message_id = p_id;
  elsif p_kind = 'dm' then
    update public.hub_direct_messages set text = '', attachments = '[]'::jsonb, deleted_at = now(), deleted_by = me,
      read_at = coalesce(read_at, now()) where id::text = p_id;
  else
    update public.hub_group_messages set text = '', attachments = '[]'::jsonb, deleted_at = now(), deleted_by = me where id::text = p_id;
  end if;
  delete from public.hub_chat_pins where message_id = p_id;
  update public.hub_notifications n set body = 'Message Deleted', read_at = coalesce(n.read_at, now())
    where n.ref = p_id and n.kind in ('dm', 'group', 'mention', 'project');
end $function$;

revoke all on function hub_private.chat_msg(text, text) from public, anon;
revoke all on function public.hub_chat_edit(text, text, text) from public, anon;
revoke all on function public.hub_chat_delete(text, text) from public, anon;
grant execute on function public.hub_chat_edit(text, text, text) to authenticated;
grant execute on function public.hub_chat_delete(text, text) to authenticated;
