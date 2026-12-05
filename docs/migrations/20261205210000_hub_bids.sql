-- Bids (Hero HQ > Bids): public bids, RFPs and posted work the weekday scan finds, plus ones a manager adds by hand.
-- Managers and admins only. The page reads the table (RLS) and writes through the hub_bid_* functions.
-- The scan writes through hub_bids_checkin_* (not callable from the app).
create table public.hub_bids (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  agency text not null default '',
  solicitation_no text not null default '',
  services text[] not null default '{}',
  area text not null default '',
  due_date date,
  site_visit date,
  site_visit_note text not null default '',
  url text not null default '',
  summary text not null default '',
  source text not null default '',
  status text not null default 'new' check (status in ('new', 'reviewing', 'bidding', 'submitted', 'won', 'lost', 'passed')),
  owner uuid references auth.users(id) on delete set null,
  owner_name text not null default '',
  notes text not null default '',
  amount numeric(12, 2),
  found_by text not null default 'scan' check (found_by in ('scan', 'manual')),
  scan_note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status_at timestamptz not null default now()
);
create index hub_bids_due_idx on public.hub_bids (due_date);
create index hub_bids_status_idx on public.hub_bids (status);
alter table public.hub_bids enable row level security;
create policy "managers read bids" on public.hub_bids for select to authenticated using (public.hub_is_manager());
revoke all on public.hub_bids from anon;
revoke insert, update, delete, truncate on public.hub_bids from authenticated;
alter publication supabase_realtime add table public.hub_bids;

create or replace function hub_private.bid_services(p jsonb) returns text[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(distinct s order by s), '{}')
  from (select lower(btrim(x)) s from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x) t
  where s in ('windows', 'pressure', 'gutters', 'janitorial');
$$;

create or replace function hub_private.bid_date(p text) returns date
language plpgsql immutable set search_path to '' as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  if btrim(p) !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Dates must look like 2026-12-31'; end if;
  return btrim(p)::date;
end $$;

create or replace function hub_private.bid_url(p text) returns text
language plpgsql immutable set search_path to '' as $$
declare u text := left(btrim(coalesce(p, '')), 600);
begin
  if u = '' then return ''; end if;
  if u !~* '^https?://[^\s<>"'']+$' then raise exception 'The link must start with http:// or https://'; end if;
  return u;
end $$;

-- A manager adds a bid (p_id null) or edits one. p holds any of: title, agency, solicitation_no, services (array),
-- area, due_date, site_visit, site_visit_note, url, summary, notes, amount, status, owner (user id or '').
create or replace function public.hub_bid_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path to '' as $$
declare r public.hub_bids; me text; o uuid; st text;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can change bids'; end if;
  p := coalesce(p, '{}'::jsonb);
  me := hub_private.staff_name(auth.uid());
  if p_id is null then
    if btrim(coalesce(p ->> 'title', '')) = '' then raise exception 'Give the bid a title'; end if;
    insert into public.hub_bids (title, found_by, created_by, created_by_name, source)
    values (left(btrim(p ->> 'title'), 200), 'manual', auth.uid(), coalesce(me, ''), 'Added by ' || coalesce(nullif(me, ''), 'a manager'))
    returning * into r;
  else
    select * into r from public.hub_bids where id = p_id for update;
    if not found then raise exception 'That bid is gone'; end if;
  end if;
  if p ? 'title' and btrim(coalesce(p ->> 'title', '')) = '' then raise exception 'Give the bid a title'; end if;
  st := coalesce(p ->> 'status', r.status);
  if st not in ('new', 'reviewing', 'bidding', 'submitted', 'won', 'lost', 'passed') then raise exception 'Unknown status'; end if;
  if p ? 'owner' then
    o := nullif(btrim(coalesce(p ->> 'owner', '')), '')::uuid;
    if o is not null and not exists (select 1 from public.hub_staff s where s.user_id = o and s.active and s.role in ('admin', 'manager')) then
      raise exception 'Pick a manager';
    end if;
  else o := r.owner; end if;
  update public.hub_bids b set
    title = case when p ? 'title' then left(btrim(p ->> 'title'), 200) else b.title end,
    agency = case when p ? 'agency' then left(btrim(coalesce(p ->> 'agency', '')), 160) else b.agency end,
    solicitation_no = case when p ? 'solicitation_no' then left(btrim(coalesce(p ->> 'solicitation_no', '')), 80) else b.solicitation_no end,
    services = case when p ? 'services' then hub_private.bid_services(p -> 'services') else b.services end,
    area = case when p ? 'area' then left(btrim(coalesce(p ->> 'area', '')), 120) else b.area end,
    due_date = case when p ? 'due_date' then hub_private.bid_date(p ->> 'due_date') else b.due_date end,
    site_visit = case when p ? 'site_visit' then hub_private.bid_date(p ->> 'site_visit') else b.site_visit end,
    site_visit_note = case when p ? 'site_visit_note' then left(btrim(coalesce(p ->> 'site_visit_note', '')), 200) else b.site_visit_note end,
    url = case when p ? 'url' then hub_private.bid_url(p ->> 'url') else b.url end,
    summary = case when p ? 'summary' then left(btrim(coalesce(p ->> 'summary', '')), 1500) else b.summary end,
    notes = case when p ? 'notes' then left(coalesce(p ->> 'notes', ''), 4000) else b.notes end,
    amount = case when p ? 'amount' then nullif(btrim(coalesce(p ->> 'amount', '')), '')::numeric else b.amount end,
    status = st,
    status_at = case when st is distinct from b.status then now() else b.status_at end,
    owner = o,
    owner_name = case when o is null then '' else coalesce(hub_private.staff_name(o), '') end,
    updated_at = now()
  where b.id = r.id;
  return r.id;
end $$;

create or replace function public.hub_bid_delete(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.hub_is_manager() then raise exception 'Only managers can delete bids'; end if;
  delete from public.hub_bids where id = p_id;
end $$;

revoke all on function public.hub_bid_save(uuid, jsonb), public.hub_bid_delete(uuid) from public, anon;
grant execute on function public.hub_bid_save(uuid, jsonb), public.hub_bid_delete(uuid) to authenticated, service_role;

-- ---------- the scan ----------
-- What the scan reads first so it never adds a bid twice: every bid from the last 400 days.
create or replace function public.hub_bids_checkin_read()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'agency', b.agency, 'solicitation_no', b.solicitation_no,
    'due_date', b.due_date, 'site_visit', b.site_visit, 'url', b.url, 'status', b.status, 'found_by', b.found_by) order by b.created_at desc), '[]'::jsonb)
  from public.hub_bids b where b.created_at > now() - interval '400 days';
$$;

-- Adds a bid the scan found, or refreshes the posting details of one already there (matched by id, then by link,
-- then by agency + solicitation number). It never touches status, owner, notes or amount, and leaves bids that are
-- won, lost or passed alone. p_change is one short line on what changed in the posting (shown on the bid).
create or replace function public.hub_bids_checkin_upsert(p jsonb, p_change text default '')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.hub_bids; u text; ag text; sol text; t text; isnew boolean := false;
begin
  p := coalesce(p, '{}'::jsonb);
  u := hub_private.bid_url(p ->> 'url');
  ag := left(btrim(coalesce(p ->> 'agency', '')), 160);
  sol := left(btrim(coalesce(p ->> 'solicitation_no', '')), 80);
  t := left(btrim(coalesce(p ->> 'title', '')), 200);
  if nullif(p ->> 'id', '') is not null then
    select * into r from public.hub_bids where id = (p ->> 'id')::uuid for update;
    if not found then raise exception 'No bid has that id'; end if;
  else
    if u <> '' then select * into r from public.hub_bids b where lower(b.url) = lower(u) order by b.created_at limit 1 for update; end if;
    if r.id is null and sol <> '' and ag <> '' then
      select * into r from public.hub_bids b where lower(b.solicitation_no) = lower(sol) and lower(b.agency) = lower(ag) order by b.created_at limit 1 for update;
    end if;
  end if;
  if r.id is null then
    if t = '' then raise exception 'Give the bid a title'; end if;
    if ag = '' then raise exception 'Name the agency'; end if;
    if u = '' then raise exception 'Add the link to the posting'; end if;
    insert into public.hub_bids (title, agency, solicitation_no, services, area, due_date, site_visit, site_visit_note, url, summary, source, found_by, created_by_name)
    values (t, ag, sol, hub_private.bid_services(p -> 'services'), left(btrim(coalesce(p ->> 'area', '')), 120), hub_private.bid_date(p ->> 'due_date'),
      hub_private.bid_date(p ->> 'site_visit'), left(btrim(coalesce(p ->> 'site_visit_note', '')), 200), u, left(btrim(coalesce(p ->> 'summary', '')), 1500),
      left(btrim(coalesce(p ->> 'source', '')), 120), 'scan', 'Bid scan')
    returning * into r;
    isnew := true;
  else
    if r.status in ('won', 'lost', 'passed') then return jsonb_build_object('id', r.id, 'new', false, 'skipped', 'closed'); end if;
    update public.hub_bids b set
      title = case when r.found_by = 'scan' and t <> '' then t else b.title end,
      due_date = case when p ? 'due_date' then hub_private.bid_date(p ->> 'due_date') else b.due_date end,
      site_visit = case when p ? 'site_visit' then hub_private.bid_date(p ->> 'site_visit') else b.site_visit end,
      site_visit_note = case when p ? 'site_visit_note' then left(btrim(coalesce(p ->> 'site_visit_note', '')), 200) else b.site_visit_note end,
      summary = case when r.found_by = 'scan' and btrim(coalesce(p ->> 'summary', '')) <> '' then left(btrim(p ->> 'summary'), 1500) else b.summary end,
      url = case when u <> '' then u else b.url end,
      scan_note = case when btrim(coalesce(p_change, '')) <> '' then left(btrim(p_change), 300) else b.scan_note end,
      updated_at = now()
    where b.id = r.id;
  end if;
  return jsonb_build_object('id', r.id, 'new', isnew);
end $$;

-- Called once at the end of a scan that added bids: one notification to every active manager.
create or replace function public.hub_bids_checkin_done(p_new int, p_line text default '')
returns void language plpgsql security definer set search_path to '' as $$
begin
  if coalesce(p_new, 0) <= 0 then return; end if;
  perform hub_private.notify(
    (select array_agg(s.user_id) from public.hub_staff s where s.active and s.role in ('admin', 'manager') and s.user_id is not null),
    'bid_new', p_new || case when p_new = 1 then ' new bid to review' else ' new bids to review' end,
    left(btrim(coalesce(p_line, '')), 300), '#bids', 'scan-' || to_char(now(), 'YYYYMMDD'));
end $$;

revoke all on function public.hub_bids_checkin_read(), public.hub_bids_checkin_upsert(jsonb, text), public.hub_bids_checkin_done(int, text) from public, anon, authenticated;
