-- Hero Club plan colours in the customer galaxy.
-- NOT APPLIED. Run this only after hub_customer_galaxy() itself is live (docs/migrations/20261221160000_customer_galaxy.sql).
-- It replaces that function so tier = the plan of the customer's ACTIVE, linked Hero Club membership.

-- ---------------------------------------------------------------------------------------------------------
-- Customer galaxy: fill the tier slot. This is the galaxy function from 20261221160000_customer_galaxy.sql
-- with one change: the last value is the customer's plan when they have an ACTIVE membership, else null.
-- Run this part only once the galaxy itself is switched on (it creates the function if it is not there).
-- ---------------------------------------------------------------------------------------------------------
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
  select coalesce(jsonb_agg(jsonb_build_array(c.acct, c.contact_id, c.name, c.city,
      (c.last_done at time zone 'America/New_York')::date, c.jobs, round(c.spend),
      (c.next_booked at time zone 'America/New_York')::date, c.commercial,
      (select m.plan from public.hub_hc_members m
        where m.sm_acct = c.acct and m.sm_contact_id = c.contact_id and m.status = 'active' limit 1))), '[]'::jsonb)
    into out from c where c.last_done is not null;
  return out;
end $function$;

revoke all on function public.hub_customer_galaxy() from public, anon;
grant execute on function public.hub_customer_galaxy() to authenticated;
