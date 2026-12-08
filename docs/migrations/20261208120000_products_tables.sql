-- Product upsells with truck stock (docs/superpowers/specs/2026-12-08-product-upsells-design.md), part 1: tables.
-- Products, a count per place ('shop' or a truck name as js/asset-trucks.js uses it) and one movement row per change.
-- Staff read products and counts; managers read every movement, a tech the movements of his own truck.
-- Nobody writes directly: every change goes through the security definer RPCs in products_rpcs / products_upsell_link.

create table if not exists public.hub_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  photo text not null default '',
  price numeric(10,2) not null check (price > 0),
  earn numeric(10,2) not null default 0 check (earn >= 0),
  carry int not null default 0 check (carry between 0 and 999),
  low_at int not null default 0 check (low_at between 0 and 999),
  reorder_at int not null default 0 check (reorder_at between 0 and 999),
  active boolean not null default true,
  pos int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hub_stock (
  product_id uuid not null references public.hub_products(id) on delete cascade,
  place text not null check (length(btrim(place)) between 1 and 40),
  qty int not null default 0 check (qty >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, place)
);

create table if not exists public.hub_stock_moves (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.hub_products(id),
  from_place text,
  to_place text,
  qty int not null check (qty > 0),
  reason text not null default '',
  upsell_id text,
  actor uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  at timestamptz not null default now(),
  check (from_place is not null or to_place is not null)
);
create index if not exists hub_stock_moves_at_idx on public.hub_stock_moves (at desc);
create index if not exists hub_stock_moves_product_idx on public.hub_stock_moves (product_id, at desc);
create index if not exists hub_stock_moves_upsell_idx on public.hub_stock_moves (upsell_id) where upsell_id is not null;

alter table public.hub_products enable row level security;
alter table public.hub_stock enable row level security;
alter table public.hub_stock_moves enable row level security;

revoke insert, update, delete, truncate on public.hub_products, public.hub_stock, public.hub_stock_moves from anon, authenticated;
revoke select on public.hub_products, public.hub_stock, public.hub_stock_moves from anon;
grant select on public.hub_products, public.hub_stock, public.hub_stock_moves to authenticated;

-- The caller's Team Directory truck (hub_profiles.data.truck on the profile that is theirs), or null.
create or replace function hub_private.staff_truck(u uuid)
returns text language sql stable security definer set search_path = '' as $$
  select btrim(p.data ->> 'truck') from public.hub_profiles p
  where u is not null and btrim(coalesce(p.data ->> 'truck', '')) <> ''
    and (p.id = 'login-' || u::text
         or lower(btrim(coalesce(p.data ->> 'staffId', ''))) = u::text
         or lower(btrim(coalesce(p.data ->> 'userId', ''))) = u::text)
  order by (p.id = 'login-' || u::text) desc, p.updated_at desc
  limit 1;
$$;

create or replace function public.hub_my_truck()
returns text language sql stable security definer set search_path = '' as $$
  select case when public.hub_is_staff() then hub_private.staff_truck(auth.uid()) end;
$$;
revoke execute on function public.hub_my_truck() from public, anon;
grant execute on function public.hub_my_truck() to authenticated;

drop policy if exists "staff read products" on public.hub_products;
create policy "staff read products" on public.hub_products for select to authenticated using (public.hub_is_staff());
drop policy if exists "staff read stock" on public.hub_stock;
create policy "staff read stock" on public.hub_stock for select to authenticated using (public.hub_is_staff());
drop policy if exists "stock moves read" on public.hub_stock_moves;
create policy "stock moves read" on public.hub_stock_moves for select to authenticated using (
  public.hub_is_manager()
  or (public.hub_is_staff() and lower(public.hub_my_truck()) in (lower(from_place), lower(to_place))));

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'hub_products') then
      alter publication supabase_realtime add table public.hub_products; end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'hub_stock') then
      alter publication supabase_realtime add table public.hub_stock; end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'hub_stock_moves') then
      alter publication supabase_realtime add table public.hub_stock_moves; end if;
  end if;
end $$;
