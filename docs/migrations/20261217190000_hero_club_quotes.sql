-- Personal Hero Club quote pages.
--
-- A manager makes a quote in Hero HQ (Hero Club page, under the Custom Plan
-- Calculator). It is saved here with a random 10-character code, and the
-- customer opens heroclub-membership.netlify.app/q/<code>, which loads it with
-- hero_club_quote_get. Customer details live only here, never in a repo.
--
-- Public (anon) access is two functions that take the code: get (also marks
-- the quote opened) and mark_submitted. Nothing lets anyone list quotes.

create table if not exists public.hub_hc_quotes (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$'),
  name          text not null check (char_length(name) between 1 and 100),
  phone         text check (char_length(phone) <= 30),
  email         text check (char_length(email) <= 120),
  address       text check (char_length(address) <= 150),
  city          text check (char_length(city) <= 80),
  state         text check (char_length(state) <= 2),
  zip           text check (char_length(zip) <= 10),
  note          text check (char_length(note) <= 500),
  size          text not null check (size in ('small', 'medium', 'large')),
  visit_prices  jsonb,                -- large homes: { gutters, ext, int, hw } per visit
  plans         jsonb not null,       -- { bronze|silver|gold: { annual, down, monthly } }
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '30 days',
  active        boolean not null default true,
  opened_at     timestamptz,
  open_count    int not null default 0,
  submitted_at  timestamptz,
  submitted_plan text
);
create index if not exists hub_hc_quotes_created_idx on public.hub_hc_quotes (created_at desc);

alter table public.hub_hc_quotes enable row level security;
revoke all on public.hub_hc_quotes from anon;
drop policy if exists "managers read quotes" on public.hub_hc_quotes;
create policy "managers read quotes" on public.hub_hc_quotes for select to authenticated using (public.hub_is_manager());

-- Each tier must add up: down + 12 x monthly = annual, all whole dollars above 0.
create or replace function hub_private.hc_plans_ok(p jsonb)
returns boolean language sql immutable set search_path to '' as $$
  select coalesce(bool_and(
           jsonb_typeof(p -> t) = 'object'
       and (p -> t ->> 'annual') ~ '^\d{1,6}$' and (p -> t ->> 'down') ~ '^\d{1,6}$' and (p -> t ->> 'monthly') ~ '^\d{1,6}$'
       and (p -> t ->> 'monthly')::int > 0 and (p -> t ->> 'down')::int > 0
       and (p -> t ->> 'down')::int + 12 * (p -> t ->> 'monthly')::int = (p -> t ->> 'annual')::int), false)
  from unnest(array['bronze', 'silver', 'gold']) t;
$$;

create or replace function hub_private.hc_new_code()
returns text language plpgsql volatile set search_path to '' as $$
declare
  a text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  b bytea := extensions.gen_random_bytes(10);
  s text := '';
begin
  for i in 0..9 loop s := s || substr(a, 1 + (get_byte(b, i) % 31), 1); end loop;
  return s;
end $$;

create or replace function public.hero_club_quote_create(
  p_name text, p_size text, p_plans jsonb, p_visit_prices jsonb default null,
  p_phone text default null, p_email text default null, p_address text default null,
  p_city text default null, p_state text default null, p_zip text default null,
  p_note text default null, p_days int default 30)
returns public.hub_hc_quotes
language plpgsql security definer set search_path to '' as $$
declare
  r public.hub_hc_quotes;
  c text;
  tries int := 0;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can make quote pages.'; end if;
  if nullif(trim(coalesce(p_name, '')), '') is null then raise exception 'Enter the customer''s name.'; end if;
  if p_size not in ('small', 'medium', 'large') then raise exception 'Choose a home size.'; end if;
  if not hub_private.hc_plans_ok(p_plans) then raise exception 'The plan prices do not add up.'; end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'Pick between 1 and 365 days.'; end if;
  loop
    c := hub_private.hc_new_code();
    exit when not exists (select 1 from public.hub_hc_quotes q where q.code = c);
    tries := tries + 1;
    if tries > 5 then raise exception 'Could not make a link code. Try again.'; end if;
  end loop;
  insert into public.hub_hc_quotes (code, name, phone, email, address, city, state, zip, note, size, visit_prices, plans, expires_at)
  values (c, left(trim(p_name), 100),
    nullif(left(trim(coalesce(p_phone, '')), 30), ''), nullif(left(trim(coalesce(p_email, '')), 120), ''),
    nullif(left(trim(coalesce(p_address, '')), 150), ''), nullif(left(trim(coalesce(p_city, '')), 80), ''),
    nullif(upper(left(trim(coalesce(p_state, '')), 2)), ''), nullif(left(trim(coalesce(p_zip, '')), 10), ''),
    nullif(left(trim(coalesce(p_note, '')), 500), ''), p_size,
    case when p_size = 'large' then p_visit_prices end,
    jsonb_build_object(
      'bronze', jsonb_build_object('annual', (p_plans->'bronze'->>'annual')::int, 'down', (p_plans->'bronze'->>'down')::int, 'monthly', (p_plans->'bronze'->>'monthly')::int),
      'silver', jsonb_build_object('annual', (p_plans->'silver'->>'annual')::int, 'down', (p_plans->'silver'->>'down')::int, 'monthly', (p_plans->'silver'->>'monthly')::int),
      'gold',   jsonb_build_object('annual', (p_plans->'gold'->>'annual')::int,   'down', (p_plans->'gold'->>'down')::int,   'monthly', (p_plans->'gold'->>'monthly')::int)),
    now() + make_interval(days => p_days))
  returning * into r;
  return r;
end $$;

create or replace function public.hero_club_quote_set_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.hub_is_manager() then raise exception 'Only managers can change quote pages.'; end if;
  update public.hub_hc_quotes set active = coalesce(p_active, false),
    expires_at = case when p_active and expires_at < now() then now() + interval '30 days' else expires_at end
  where id = p_id;
end $$;

-- Public: what the customer page shows. Only an active, unexpired quote.
create or replace function public.hero_club_quote_get(p_code text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.hub_hc_quotes;
begin
  if p_code is null or upper(p_code) !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then return null; end if;
  update public.hub_hc_quotes q
     set opened_at = coalesce(q.opened_at, now()), open_count = q.open_count + 1
   where q.code = upper(p_code) and q.active and q.expires_at > now()
  returning * into r;
  if r.id is null then return null; end if;
  return jsonb_build_object('code', r.code, 'name', r.name, 'phone', r.phone, 'email', r.email,
    'address', r.address, 'city', r.city, 'state', r.state, 'zip', r.zip, 'note', r.note,
    'size', r.size, 'plans', r.plans, 'expires_at', r.expires_at);
end $$;

create or replace function public.hero_club_quote_mark_submitted(p_code text, p_plan text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_code is null or upper(p_code) !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then return; end if;
  update public.hub_hc_quotes q set submitted_at = now(), submitted_plan = left(coalesce(p_plan, ''), 20)
   where q.code = upper(p_code) and q.active and q.expires_at > now();
end $$;

revoke all on function hub_private.hc_plans_ok(jsonb), hub_private.hc_new_code() from public;
revoke all on function public.hero_club_quote_create(text, text, jsonb, jsonb, text, text, text, text, text, text, text, int) from public, anon;
revoke all on function public.hero_club_quote_set_active(uuid, boolean) from public, anon;
grant execute on function public.hero_club_quote_create(text, text, jsonb, jsonb, text, text, text, text, text, text, text, int) to authenticated;
grant execute on function public.hero_club_quote_set_active(uuid, boolean) to authenticated;
revoke all on function public.hero_club_quote_get(text), public.hero_club_quote_mark_submitted(text, text) from public;
grant execute on function public.hero_club_quote_get(text), public.hero_club_quote_mark_submitted(text, text) to anon, authenticated;
