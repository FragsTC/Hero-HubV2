-- Time off: who approves what, who hears about it, and no weekends (owner's decisions, Dec 2026).
-- The app (js/timeoff.js) writes hub_time_off_requests directly; these rules live in the database so every client,
-- the live 8.76.74 app included, gets them. Additive: no column, policy or RPC the live app relies on changes shape.
--   1. Approval rules (BEFORE trigger hub_validate, runs after hub_stamp and hub_subject, which fire alphabetically):
--      - An admin files a request (for themselves or anyone): it is saved approved at once, no pending step.
--      - A manager's (or admin's) request can only be approved or declined by an admin.
--      - Field techs' (and sales') requests: managers and admins decide, as before.
--      - Nobody but an admin changes the status of their own request.
--      Sick days are a manager's mark, not a request, so the decide rules leave them alone (Take Back still works).
--   2. A new INSERT policy lets admins save a request already approved (the trigger does it for them).
--   3. Weekends: Saturday and Sunday are dropped from a request's dates (sick days too) whenever the dates are
--      written; hours follow (8 a day). A request with only weekend days is refused. Rows already saved keep their
--      dates until someone changes them.
--   4. Notifications (hub_private.on_time_off): a decision goes to the person the request is for and to whoever filed
--      it (once if that's the same person, never to the one who decided). An admin's request filed for someone else
--      tells that person it's approved; an admin's own request notifies nobody. A manager's or admin's pending
--      request goes to the admins only (they're the ones who can decide it).

-- ---------- 1 + 3. the rules ----------
create or replace function hub_private.time_off_rules()
 returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare
  me uuid := auth.uid();
  my_role text;
  sick boolean := coalesce(new.data ->> 'type', '') = 'sick';
  ds jsonb; kept jsonb; n_in int; n_kept int; hrs text;
  subj text; old_subj text; subj_role text; old_role text; who text;
begin
  -- The service role and SQL run as nobody: no app rules for them.
  if me is null then return new; end if;
  my_role := public.hub_role();
  new.data := coalesce(new.data, '{}'::jsonb);

  -- Weekends: only when the dates are being written (a status change leaves older rows as they are).
  if tg_op = 'INSERT' or (new.data -> 'dates') is distinct from (old.data -> 'dates')
     or (new.data ->> 'date') is distinct from (old.data ->> 'date') then
    ds := case when jsonb_typeof(new.data -> 'dates') = 'array' then new.data -> 'dates'
               when coalesce(new.data ->> 'date', '') <> '' then jsonb_build_array(new.data ->> 'date')
               else '[]'::jsonb end;
    n_in := jsonb_array_length(ds);
    select coalesce(jsonb_agg(x order by x), '[]'::jsonb) into kept
    from jsonb_array_elements_text(ds) x
    where not (x ~ '^\d{4}-\d{2}-\d{2}$' and extract(isodow from x::date) in (6, 7));
    n_kept := jsonb_array_length(kept);
    if n_in > 0 and n_kept = 0 then
      raise exception 'Time off is for weekdays only. Pick Monday to Friday.' using errcode = '22023';
    end if;
    if n_kept < n_in or (n_kept > 0 and jsonb_typeof(new.data -> 'dates') is distinct from 'array') then
      hrs := coalesce(new.data ->> 'hours', '');
      new.data := new.data || jsonb_build_object('dates', kept, 'date', kept ->> 0,
        'hours', case when hrs ~ '^\s*0+(\.0*)?\s*$' then 0 else n_kept * 8 end);
    end if;
  end if;

  subj := lower(nullif(btrim(coalesce(new.data ->> 'staff_id', '')), ''));
  if subj ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select s.role into subj_role from public.hub_staff s where s.user_id = subj::uuid;
  end if;

  if tg_op = 'INSERT' then
    -- An admin is the approver: what they file is approved straight away.
    if my_role = 'admin' and new.status = 'pending' and not sick then
      select s.display_name into who from public.hub_staff s where s.user_id = me;
      new.status := 'approved';
      new.data := new.data || jsonb_build_object('autoApproved', true, 'decidedBy', coalesce(who, 'Admin'),
        'decidedById', me::text, 'decidedAt', floor(extract(epoch from now()) * 1000)::bigint);
    end if;
    return new;
  end if;

  -- UPDATE: deciding (any change of status) on a request, not a sick mark.
  if new.status is distinct from old.status and not sick and coalesce(old.data ->> 'type', '') <> 'sick'
     and coalesce(my_role, '') <> 'admin' then
    old_subj := lower(nullif(btrim(coalesce(old.data ->> 'staff_id', '')), ''));
    if old_subj ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select s.role into old_role from public.hub_staff s where s.user_id = old_subj::uuid;
    end if;
    if subj = me::text or old_subj = me::text then
      raise exception 'You can''t approve or decline your own time off. An admin decides it.' using errcode = '42501';
    end if;
    if subj_role in ('admin', 'manager') or old_role in ('admin', 'manager') then
      raise exception 'Only an admin can approve or decline a manager''s time off.' using errcode = '42501';
    end if;
    if coalesce(my_role, '') <> 'manager' then
      raise exception 'Only managers and admins decide time off.' using errcode = '42501';
    end if;
  end if;
  return new;
end $function$;
revoke all on function hub_private.time_off_rules() from public, anon, authenticated;

drop trigger if exists hub_validate on public.hub_time_off_requests;
create trigger hub_validate before insert or update on public.hub_time_off_requests
  for each row execute function hub_private.time_off_rules();

-- ---------- 2. admins may save a request already approved ----------
drop policy if exists "admin files approved" on public.hub_time_off_requests;
create policy "admin files approved" on public.hub_time_off_requests for insert
  with check (public.hub_is_admin());

-- ---------- 4. notifications ----------
create or replace function hub_private.on_time_off()
 returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare who text; dates text; sid text; subj uuid; subj_role text; word text; to_whom uuid[];
begin
  begin
    who := coalesce(nullif(trim(new.data ->> 'employee'), ''), nullif(new.created_by_name, ''), 'Someone');
    dates := hub_private.fmt_dates(new.data -> 'dates', new.data ->> 'date');
    sid := new.data ->> 'staff_id';
    if sid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      subj := sid::uuid;
      select s.role into subj_role from public.hub_staff s where s.user_id = subj;
    end if;
    if coalesce(new.data ->> 'type', '') = 'sick' then
      if tg_op = 'INSERT' and new.status = 'approved' and subj is not null and subj is distinct from auth.uid() then
        perform hub_private.notify(array[subj], 'pto_decided', 'Marked out sick',
          'You''re marked out sick for ' || dates || case when coalesce(new.data ->> 'usePto', 'false') = 'true' then '. It comes out of your PTO.' else '. It doesn''t come out of your PTO.' end || ' Feel better!', '#timeoff', new.id);
      end if;
    elsif tg_op = 'INSERT' and new.status = 'pending' then
      -- A manager's or admin's request: only admins can decide it, so only they hear about it.
      if subj_role in ('admin', 'manager') then
        select coalesce(array_agg(s.user_id), '{}') into to_whom from public.hub_staff s
        where s.active and s.role = 'admin' and s.user_id is distinct from new.created_by and s.user_id is distinct from subj;
      else
        to_whom := hub_private.managers(new.created_by);
      end if;
      perform hub_private.notify(to_whom, 'pto_request',
        'Time off request from ' || who, dates || coalesce(nullif(': ' || left(trim(new.data ->> 'note'), 140), ': '), ''),
        '#timeoff:review', new.id);
    elsif tg_op = 'INSERT' and new.status = 'approved' then
      -- An admin filed it (approved at once): tell the person it's for, unless that's the admin.
      if subj is not null and subj is distinct from auth.uid() then
        perform hub_private.notify(array[subj], 'pto_decided', 'Time Off Approved',
          'Your time off for ' || dates || ' was approved.', '#timeoff', new.id);
      end if;
    elsif tg_op = 'UPDATE' and new.status in ('approved', 'denied') and old.status is distinct from new.status then
      -- The person it's for, and whoever filed it for them (once when that's the same person), never the decider.
      word := case when new.status = 'approved' then 'approved' else 'declined' end;
      if subj is not null and subj is distinct from auth.uid() then
        perform hub_private.notify(array[subj], 'pto_decided',
          'Time Off ' || initcap(word), 'Your time off for ' || dates || ' was ' || word || '.', '#timeoff', new.id);
      end if;
      if new.created_by is not null and new.created_by is distinct from auth.uid() and new.created_by is distinct from subj then
        perform hub_private.notify(array[new.created_by], 'pto_decided',
          'Time Off ' || initcap(word), 'The time off you filed for ' || who || ' (' || dates || ') was ' || word || '.', '#timeoff', new.id);
      end if;
    end if;
  exception when others then
    raise warning 'hub notifications (time off %): %', new.id, sqlerrm;
  end;
  return null;
end $function$;
