-- Hero Club gift envelope links. A gift bought for someone else gets a private link,
-- heroclub-membership.netlify.app/g/<code>, that opens an animated envelope and presents
-- the gift certificate. Only what the certificate shows is stored: two names, the plan
-- and the message. No address or contact details.

create table public.hub_hc_gifts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  to_name text not null,
  from_name text,
  plan text not null check (plan in ('bronze', 'silver', 'gold')),
  message text,
  give_on date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 year'),
  active boolean not null default true,
  opened_at timestamptz,
  open_count integer not null default 0
);

alter table public.hub_hc_gifts enable row level security;
create policy "managers read gifts" on public.hub_hc_gifts for select to authenticated using (public.hub_is_manager());

-- Public lookup for the envelope page. Returns only what the certificate shows.
create function public.hero_club_gift_get(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare r public.hub_hc_gifts;
begin
  if p_code is null or upper(p_code) !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then return null; end if;
  update public.hub_hc_gifts g
     set opened_at = coalesce(g.opened_at, now()), open_count = g.open_count + 1
   where g.code = upper(p_code) and g.active and g.expires_at > now()
  returning * into r;
  if r.id is null then return null; end if;
  return jsonb_build_object('to', r.to_name, 'from', r.from_name, 'plan', r.plan, 'message', r.message);
end $function$;

-- Managers make a gift link. It lasts one year past the give-on date (or past today).
create function public.hero_club_gift_create(p_to text, p_plan text, p_from text default null, p_message text default null, p_give_on date default null)
returns public.hub_hc_gifts
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r public.hub_hc_gifts;
  c text;
  tries int := 0;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can make gift links.'; end if;
  if nullif(trim(coalesce(p_to, '')), '') is null then raise exception 'Enter who the gift is for.'; end if;
  if p_plan is null or p_plan not in ('bronze', 'silver', 'gold') then raise exception 'Choose a plan.'; end if;
  loop
    c := hub_private.hc_new_code();
    exit when not exists (select 1 from public.hub_hc_gifts g where g.code = c)
          and not exists (select 1 from public.hub_hc_quotes q where q.code = c);
    tries := tries + 1;
    if tries > 5 then raise exception 'Could not make a link code. Try again.'; end if;
  end loop;
  insert into public.hub_hc_gifts (code, to_name, from_name, plan, message, give_on, expires_at)
  values (c, left(trim(p_to), 80), nullif(left(trim(coalesce(p_from, '')), 80), ''), p_plan,
    nullif(left(trim(coalesce(p_message, '')), 200), ''), p_give_on,
    (greatest(coalesce(p_give_on, current_date), current_date) + interval '1 year'))
  returning * into r;
  return r;
end $function$;

create function public.hero_club_gift_set_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.hub_is_manager() then raise exception 'Only managers can change gift links.'; end if;
  update public.hub_hc_gifts set active = coalesce(p_active, false) where id = p_id;
end $function$;

revoke execute on function public.hero_club_gift_get(text) from public;
revoke execute on function public.hero_club_gift_create(text, text, text, text, date) from public, anon;
revoke execute on function public.hero_club_gift_set_active(uuid, boolean) from public, anon;
grant execute on function public.hero_club_gift_get(text) to anon, authenticated, service_role;
grant execute on function public.hero_club_gift_create(text, text, text, text, date) to authenticated, service_role;
grant execute on function public.hero_club_gift_set_active(uuid, boolean) to authenticated, service_role;
