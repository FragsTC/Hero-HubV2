-- Customer galaxy (HeroHub_v104/src/galaxy): one row per ServiceMinder customer for managers and admins.
-- REPLACED: 20261221200500_customer_galaxy_tier.sql was applied instead (2026-12-21). Do not run this one.
--
-- Read-only. It adds one function and changes no table. It reads the three job tables Hero HQ already keeps
-- (hub_sm_history, hub_sm_jobs, hub_sm_cary_jobs) and returns, per customer, a compact array:
--   [acct, contact_id, name, city, last_done, done_jobs, done_spend, next_booked, commercial, tier]
-- acct is 'd' (Durham office) or 'c' (Cary office). Status 3 = completed, 4 = canceled. tier is null for now:
-- Hero HQ has no record of Hero Club members yet; when it does, fill the last slot with 'gold' | 'silver' | 'bronze'.
-- Customers with no completed job are left out. To undo: drop function public.hub_customer_galaxy();
create or replace function public.hub_customer_galaxy()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare out jsonb;
begin
  if not public.hub_is_manager() then raise exception 'The customer galaxy is for managers.'; end if;
  with j as (
    select 'd'::text acct, id, contact_id, start_at, status, service, total, cust_name, cust_city from public.hub_sm_history
    union all
    select 'd', id, contact_id, start_at, status, service, total, cust_name, cust_city from public.hub_sm_jobs where not coalesce(removed, false)
    union all
    select 'c', id, contact_id, start_at, status, service, total, cust_name, cust_city from public.hub_sm_cary_jobs
  ),
  u as (select distinct on (acct, id) * from j where contact_id is not null order by acct, id, start_at desc),
  c as (
    select acct, contact_id,
      (array_agg(cust_name order by start_at desc) filter (where cust_name is not null))[1] as name,
      (array_agg(cust_city order by start_at desc) filter (where cust_city is not null))[1] as city,
      max(start_at) filter (where status = 3 and start_at <= now()) as last_done,
      count(*) filter (where status = 3 and start_at <= now()) as jobs,
      coalesce(sum(total) filter (where status = 3 and start_at <= now()), 0) as spend,
      min(start_at) filter (where status not in (3, 4) and start_at > now()) as next_booked,
      bool_or(service ilike '%commercial%') as commercial
    from u group by acct, contact_id
  )
  select coalesce(jsonb_agg(jsonb_build_array(acct, contact_id, name, city,
      (last_done at time zone 'America/New_York')::date, jobs, round(spend),
      (next_booked at time zone 'America/New_York')::date, commercial, null)), '[]'::jsonb)
    into out from c where last_done is not null;
  return out;
end $function$;

revoke all on function public.hub_customer_galaxy() from public, anon;
grant execute on function public.hub_customer_galaxy() to authenticated;
