-- Hero Club member list.
-- APPLIED to Hero HQ on 2026-12-21 (Tim said "Build it").
--
-- One row per membership (one home, one plan year). Hero HQ is the only place the list lives.
-- A row starts as a 'request' (it came in from the Hero Club site, or a manager typed it in) and becomes
-- 'active' when a manager confirms it is signed and paid. 'ended' keeps the history.
--
-- Link to the customer: sm_acct ('d' Durham office, 'c' Cary office) + sm_contact_id, the same pair the
-- job tables (hub_sm_history, hub_sm_jobs, hub_sm_cary_jobs) and the customer galaxy use. It can be empty:
-- a gift recipient may not be a customer yet.
--
-- Adds: 1 table, 6 functions. Changes no existing table or function.
-- To undo: drop the 6 functions, then drop table public.hub_hc_members.

create table if not exists public.hub_hc_members (
  id             uuid primary key default gen_random_uuid(),
  status         text not null default 'request' check (status in ('request', 'active', 'ended')),
  plan           text not null check (plan in ('bronze', 'silver', 'gold')),
  name           text not null check (char_length(name) between 1 and 100),
  phone          text check (char_length(phone) <= 30),
  email          text check (char_length(email) <= 120),
  address        text check (char_length(address) <= 150),
  city           text check (char_length(city) <= 80),
  state          text check (char_length(state) <= 2),
  zip            text check (char_length(zip) <= 10),
  size           text check (size in ('small', 'medium', 'large')),
  -- money, whole dollars. pay = how they pay: 'monthly' (down + 12 monthly) or 'year' (one payment).
  pay            text check (pay in ('monthly', 'year')),
  year_price     int check (year_price between 0 and 99999),
  down           int check (down between 0 and 99999),
  monthly        int check (monthly between 0 and 9999),
  -- the plan year
  start_on       date,
  ends_on        date,
  check (ends_on is null or start_on is null or ends_on > start_on),
  check (status <> 'active' or start_on is not null),
  -- the customer in ServiceMinder
  sm_acct        text check (sm_acct in ('d', 'c')),
  sm_contact_id  bigint,
  check ((sm_acct is null) = (sm_contact_id is null)),
  -- where it came from
  source         text not null default 'manual' check (source in ('manual', 'site', 'quote', 'gift', 'holiday')),
  gift_from      text check (char_length(gift_from) <= 100),       -- the buyer, when it is a gift
  gift_contact   text check (char_length(gift_contact) <= 160),    -- the buyer's phone and email
  hold_until     date,                                             -- gift: do not contact the member before this day
  quote_code     text check (quote_code is null or quote_code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$'),
  note           text check (char_length(note) <= 1000),
  ended_on       date,
  ended_why      text check (char_length(ended_why) <= 200),
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- One open membership per ServiceMinder customer.
create unique index if not exists hub_hc_members_open_contact
  on public.hub_hc_members (sm_acct, sm_contact_id) where status in ('request', 'active') and sm_contact_id is not null;
create index if not exists hub_hc_members_status_idx on public.hub_hc_members (status, ends_on);

alter table public.hub_hc_members enable row level security;
revoke all on public.hub_hc_members from anon;
drop policy if exists "managers read members" on public.hub_hc_members;
create policy "managers read members" on public.hub_hc_members for select to authenticated using (public.hub_is_manager());
-- No insert/update/delete policy: every change goes through the functions below.

-- Every job Hero HQ keeps, one shape. Private helper for the functions below.
create or replace function hub_private.hc_jobs()
returns table (acct text, id bigint, contact_id bigint, start_at timestamptz, status int, service text,
               cust_name text, cust_street text, cust_city text, cust_phone text)
language sql stable set search_path to '' as $$
  select 'd', h.id, h.contact_id, h.start_at, h.status::int, h.service, h.cust_name, null::text, h.cust_city, null::text
    from public.hub_sm_history h
  union all
  select 'd', j.id, j.contact_id, j.start_at, j.status::int, j.service, j.cust_name, j.cust_street, j.cust_city, j.cust_phone
    from public.hub_sm_jobs j where not coalesce(j.removed, false)
  union all
  select 'c', c.id, c.contact_id, c.start_at, c.status::int, c.service, c.cust_name, c.cust_street, c.cust_city, c.cust_phone
    from public.hub_sm_cary_jobs c;
$$;

-- Add or change a member. p is a JSON object of the fields to set; p_id null = add.
-- Managers only. Setting status 'active' without dates starts the year today; ends_on defaults to one year on.
create or replace function public.hero_club_member_save(p_id uuid, p jsonb)
returns public.hub_hc_members
language plpgsql security definer set search_path to '' as $$
declare
  r public.hub_hc_members;
  t text;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can change the member list.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to save.'; end if;

  if p_id is null then
    if nullif(trim(coalesce(p->>'name', '')), '') is null then raise exception 'Enter the member''s name.'; end if;
    if coalesce(p->>'plan', '') not in ('bronze', 'silver', 'gold') then raise exception 'Choose a plan.'; end if;
    insert into public.hub_hc_members (name, plan, source)
    values (left(trim(p->>'name'), 100), p->>'plan', 'manual') returning * into r;
  else
    select * into r from public.hub_hc_members m where m.id = p_id for update;
    if r.id is null then raise exception 'That member is no longer on the list.'; end if;
  end if;

  -- text fields: a key that is present sets the field; an empty value clears it
  if p ? 'name' and nullif(trim(p->>'name'), '') is not null then r.name := left(trim(p->>'name'), 100); end if;
  if p ? 'plan' then
    if p->>'plan' not in ('bronze', 'silver', 'gold') then raise exception 'Choose a plan.'; end if;
    r.plan := p->>'plan';
  end if;
  if p ? 'phone'   then r.phone   := nullif(left(trim(coalesce(p->>'phone', '')), 30), ''); end if;
  if p ? 'email'   then r.email   := nullif(left(trim(coalesce(p->>'email', '')), 120), ''); end if;
  if p ? 'address' then r.address := nullif(left(trim(coalesce(p->>'address', '')), 150), ''); end if;
  if p ? 'city'    then r.city    := nullif(left(trim(coalesce(p->>'city', '')), 80), ''); end if;
  if p ? 'state'   then r.state   := nullif(upper(left(trim(coalesce(p->>'state', '')), 2)), ''); end if;
  if p ? 'zip'     then r.zip     := nullif(left(trim(coalesce(p->>'zip', '')), 10), ''); end if;
  if p ? 'note'    then r.note    := nullif(left(trim(coalesce(p->>'note', '')), 1000), ''); end if;
  if p ? 'gift_from'    then r.gift_from    := nullif(left(trim(coalesce(p->>'gift_from', '')), 100), ''); end if;
  if p ? 'gift_contact' then r.gift_contact := nullif(left(trim(coalesce(p->>'gift_contact', '')), 160), ''); end if;
  if p ? 'size' then
    t := nullif(p->>'size', '');
    if t is not null and t not in ('small', 'medium', 'large') then raise exception 'Choose a home size.'; end if;
    r.size := t;
  end if;
  if p ? 'pay' then
    t := nullif(p->>'pay', '');
    if t is not null and t not in ('monthly', 'year') then raise exception 'Choose how they pay.'; end if;
    r.pay := t;
  end if;
  if p ? 'year_price' then r.year_price := nullif(p->>'year_price', '')::int; end if;
  if p ? 'down'       then r.down       := nullif(p->>'down', '')::int; end if;
  if p ? 'monthly'    then r.monthly    := nullif(p->>'monthly', '')::int; end if;
  if p ? 'start_on'   then r.start_on   := nullif(p->>'start_on', '')::date; end if;
  if p ? 'ends_on'    then r.ends_on    := nullif(p->>'ends_on', '')::date; end if;
  if p ? 'hold_until' then r.hold_until := nullif(p->>'hold_until', '')::date; end if;

  -- the ServiceMinder customer: send both, or sm_contact_id null to unlink
  if p ? 'sm_contact_id' then
    r.sm_contact_id := nullif(p->>'sm_contact_id', '')::bigint;
    r.sm_acct := case when r.sm_contact_id is null then null else nullif(p->>'sm_acct', '') end;
    if r.sm_contact_id is not null and coalesce(r.sm_acct, '') not in ('d', 'c') then raise exception 'Pick the customer again.'; end if;
    if r.sm_contact_id is not null and not exists (
         select 1 from hub_private.hc_jobs() j where j.acct = r.sm_acct and j.contact_id = r.sm_contact_id) then
      raise exception 'That customer has no jobs in Hero HQ.';
    end if;
  end if;

  if p ? 'status' then
    if p->>'status' not in ('request', 'active', 'ended') then raise exception 'Unknown status.'; end if;
    r.status := p->>'status';
    if r.status = 'ended' then
      r.ended_on := coalesce(nullif(p->>'ended_on', '')::date, r.ended_on, (now() at time zone 'America/New_York')::date);
      r.ended_why := nullif(left(trim(coalesce(p->>'ended_why', r.ended_why, '')), 200), '');
    else
      r.ended_on := null; r.ended_why := null;
    end if;
  end if;
  if r.status = 'active' then
    r.start_on := coalesce(r.start_on, (now() at time zone 'America/New_York')::date);
    r.ends_on := coalesce(r.ends_on, (r.start_on + interval '1 year')::date);
  end if;
  if r.start_on is not null and r.ends_on is not null and r.ends_on <= r.start_on then
    raise exception 'The plan year has to end after it starts.';
  end if;

  if r.sm_contact_id is not null and r.status in ('request', 'active') and exists (
       select 1 from public.hub_hc_members m
        where m.id <> r.id and m.sm_acct = r.sm_acct and m.sm_contact_id = r.sm_contact_id and m.status in ('request', 'active')) then
    raise exception 'That customer is already on the member list.';
  end if;

  update public.hub_hc_members m set
    status = r.status, plan = r.plan, name = r.name, phone = r.phone, email = r.email, address = r.address,
    city = r.city, state = r.state, zip = r.zip, size = r.size, pay = r.pay, year_price = r.year_price,
    down = r.down, monthly = r.monthly, start_on = r.start_on, ends_on = r.ends_on, sm_acct = r.sm_acct,
    sm_contact_id = r.sm_contact_id, gift_from = r.gift_from, gift_contact = r.gift_contact,
    hold_until = r.hold_until, note = r.note, ended_on = r.ended_on, ended_why = r.ended_why, updated_at = now()
  where m.id = r.id returning * into r;
  return r;
end $$;

-- Remove a row for good (a test or a duplicate). Ending a membership is status 'ended', not this.
create or replace function public.hero_club_member_delete(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.hub_is_manager() then raise exception 'Only managers can change the member list.'; end if;
  delete from public.hub_hc_members m where m.id = p_id;
end $$;

-- The Members page: every member, with what Hero HQ knows about their jobs.
--   done     completed visits inside the plan year so far
--   last     most recent completed visit (any time)
--   next     next booked visit
--   maybe    for a member with no customer linked: up to 3 customers with the same name or phone
create or replace function public.hero_club_members_list()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare out jsonb;
begin
  if not public.hub_is_manager() then raise exception 'The member list is for managers.'; end if;
  with u as (select distinct on (j.acct, j.id) j.* from hub_private.hc_jobs() j where j.contact_id is not null
             order by j.acct, j.id, j.start_at desc),
  cust as (
    select u.acct, u.contact_id,
      (array_agg(u.cust_name order by u.start_at desc) filter (where u.cust_name is not null))[1] as name,
      (array_agg(u.cust_street order by u.start_at desc) filter (where u.cust_street is not null))[1] as street,
      (array_agg(u.cust_city order by u.start_at desc) filter (where u.cust_city is not null))[1] as city,
      (array_agg(regexp_replace(u.cust_phone, '\D', '', 'g') order by u.start_at desc) filter (where u.cust_phone is not null))[1] as phone,
      max(u.start_at) filter (where u.status = 3 and u.start_at <= now()) as last_done
    from u group by u.acct, u.contact_id),
  mm as (
    select m.*,
      (select count(*) from u where u.acct = m.sm_acct and u.contact_id = m.sm_contact_id and u.status = 3
          and u.start_at <= now() and m.start_on is not null
          and (u.start_at at time zone 'America/New_York')::date >= m.start_on
          and (m.ends_on is null or (u.start_at at time zone 'America/New_York')::date < m.ends_on)) as done,
      (select (max(u.start_at) at time zone 'America/New_York')::date from u
        where u.acct = m.sm_acct and u.contact_id = m.sm_contact_id and u.status = 3 and u.start_at <= now()) as last,
      (select (min(u.start_at) at time zone 'America/New_York')::date from u
        where u.acct = m.sm_acct and u.contact_id = m.sm_contact_id and u.status not in (3, 4) and u.start_at > now()) as next,
      (select c.name from cust c where c.acct = m.sm_acct and c.contact_id = m.sm_contact_id) as sm_name,
      case when m.sm_contact_id is null then (
        select coalesce(jsonb_agg(jsonb_build_object('acct', x.acct, 'id', x.contact_id, 'name', x.name,
                 'street', x.street, 'city', x.city, 'last', (x.last_done at time zone 'America/New_York')::date)), '[]'::jsonb)
        from (select c.* from cust c
               where lower(trim(c.name)) = lower(trim(m.name))
                  or (length(regexp_replace(coalesce(m.phone, ''), '\D', '', 'g')) >= 10
                      and right(c.phone, 10) = right(regexp_replace(m.phone, '\D', '', 'g'), 10))
               order by c.last_done desc nulls last limit 3) x) end as maybe
    from public.hub_hc_members m)
  select coalesce(jsonb_agg(to_jsonb(mm) - 'created_by' order by mm.created_at desc), '[]'::jsonb) into out from mm;
  return out;
end $$;

-- Find a ServiceMinder customer to link, by name, street or phone. Up to 12, most recent first.
create or replace function public.hero_club_customer_search(p_q text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  q text := lower(trim(coalesce(p_q, '')));
  d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
  out jsonb;
begin
  if not public.hub_is_manager() then raise exception 'The member list is for managers.'; end if;
  if char_length(q) < 3 then return '[]'::jsonb; end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  with c as (
    select j.acct, j.contact_id,
      (array_agg(j.cust_name order by j.start_at desc) filter (where j.cust_name is not null))[1] as name,
      (array_agg(j.cust_street order by j.start_at desc) filter (where j.cust_street is not null))[1] as street,
      (array_agg(j.cust_city order by j.start_at desc) filter (where j.cust_city is not null))[1] as city,
      max(j.start_at) filter (where j.status = 3 and j.start_at <= now()) as last_at,
      bool_or(lower(j.cust_name) like '%' || q || '%' or lower(j.cust_street) like '%' || q || '%'
              or (length(d) >= 7 and regexp_replace(coalesce(j.cust_phone, ''), '\D', '', 'g') like '%' || d || '%')) as hit
    from hub_private.hc_jobs() j where j.contact_id is not null group by j.acct, j.contact_id)
  select coalesce(jsonb_agg(jsonb_build_object('acct', x.acct, 'id', x.contact_id, 'name', x.name, 'street', x.street,
           'city', x.city, 'last', (x.last_at at time zone 'America/New_York')::date,
           'member', exists (select 1 from public.hub_hc_members m where m.sm_acct = x.acct
                              and m.sm_contact_id = x.contact_id and m.status in ('request', 'active')))), '[]'::jsonb)
    into out from (select * from c where c.hit order by c.last_at desc nulls last limit 12) x;
  return out;
end $$;

-- The Hero Club site calls this when a signup or an order comes in, next to hero_club_intake (which still puts
-- the item on Tim's board). Same secret key. It only ever adds a 'request' row; a manager makes it active.
-- p: { form: 'lead'|'gift', plan, name, phone, email, address, city, state, zip, size: 's'|'m'|'l',
--      price, own_home: bool, gift_from, gift_contact, hold_until, quote, note }
create or replace function public.hero_club_member_request(p_key text, p jsonb)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  iid uuid;
  pl text := lower(split_part(trim(coalesce(p->>'plan', '')), ' ', 1));
  nm text := left(trim(coalesce(p->>'name', '')), 100);
  src text;
  hold date;
begin
  if p_key is null or char_length(p_key) < 32 or not exists (
      select 1 from hub_private.intake_keys k
      where k.name = 'hero-club-site' and k.key_sha256 = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')) then
    raise exception 'Not allowed.';
  end if;
  if pl not in ('bronze', 'silver', 'gold') or nm = '' then return null; end if;   -- the board item still has it
  src := case when p->>'form' = 'gift' and coalesce((p->>'own_home')::boolean, false) then 'holiday'
              when p->>'form' = 'gift' then 'gift'
              when coalesce(p->>'quote', '') ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then 'quote'
              else 'site' end;
  if coalesce(p->>'hold_until', '') ~ '^\d{4}-\d{2}-\d{2}$' then hold := (p->>'hold_until')::date; end if;
  insert into public.hub_hc_members (status, plan, name, phone, email, address, city, state, zip, size, source,
                                     gift_from, gift_contact, hold_until, quote_code, note, created_by)
  values ('request', pl, nm,
    nullif(left(trim(coalesce(p->>'phone', '')), 30), ''), nullif(left(trim(coalesce(p->>'email', '')), 120), ''),
    nullif(left(trim(coalesce(p->>'address', '')), 150), ''), nullif(left(trim(coalesce(p->>'city', '')), 80), ''),
    nullif(upper(left(trim(coalesce(p->>'state', '')), 2)), ''), nullif(left(trim(coalesce(p->>'zip', '')), 10), ''),
    case lower(coalesce(p->>'size', '')) when 's' then 'small' when 'm' then 'medium' when 'l' then 'large' end,
    src,
    case when src = 'gift' then nullif(left(trim(coalesce(p->>'gift_from', '')), 100), '') end,
    case when src = 'gift' then nullif(left(trim(coalesce(p->>'gift_contact', '')), 160), '') end,
    case when src = 'gift' then hold end,
    case when src = 'quote' then upper(p->>'quote') end,
    nullif(left(trim(concat_ws(' / ', nullif(trim(coalesce(p->>'price', '')), ''), nullif(trim(coalesce(p->>'note', '')), ''))), 1000), ''),
    null)
  returning id into iid;
  return iid;
end $$;

revoke all on function hub_private.hc_jobs() from public, anon, authenticated;
revoke all on function public.hero_club_member_save(uuid, jsonb), public.hero_club_member_delete(uuid),
  public.hero_club_members_list(), public.hero_club_customer_search(text) from public, anon;
grant execute on function public.hero_club_member_save(uuid, jsonb), public.hero_club_member_delete(uuid),
  public.hero_club_members_list(), public.hero_club_customer_search(text) to authenticated;
revoke all on function public.hero_club_member_request(text, jsonb) from public;
grant execute on function public.hero_club_member_request(text, jsonb) to anon, authenticated;
