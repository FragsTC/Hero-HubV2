-- What each person earned in a period, in dollars, shown on the shop TV and the leaderboard next to their points.
-- Pay rules (from the owner, Dec 2026):
--   Upsell                      10% of the work (the upsell's own rate when it has one); counts when approved
--   5-star review naming tech   $15 each
--   Hero Club Bronze/Silver/Gold  $40 / $60 / $90  (logged once the first month's payment clears)
--   Neighbor or referral job    $50              (logged once the new customer's first job is paid)
--   Commercial lead             5% of the first job (the win's value), up to $500 (logged once the first invoice is paid)
--   New hire referral           $250             (logged once the new hire passes 90 days)
-- Asked for by name, photo, compliment and a no touch-ups week earn points only.

create or replace function hub_private.earned_rows(p_from timestamp with time zone, p_to timestamp with time zone)
 returns table(staff_id text, ts timestamp with time zone, kind text, usd numeric)
 language sql stable security definer set search_path to ''
as $function$
  select lower(btrim(u.data ->> 'staff_id')), hub_private.upsell_at(u.data, u.updated_at), 'up',
         round(greatest(hub_private.num(u.data ->> 'amount'), 0)
               * coalesce(nullif(least(greatest(hub_private.num(u.data ->> 'rate'), 0), 1), 0), 0.10), 2)
  from public.hub_upsells u
  where u.data ->> 'status' = 'approved' and coalesce(btrim(u.data ->> 'staff_id'), '') <> ''
    and hub_private.upsell_at(u.data, u.updated_at) >= p_from and hub_private.upsell_at(u.data, u.updated_at) < p_to
  union all
  select lower(btrim(l.data ->> 'staff_id')), coalesce(hub_private.ms_ts(l.data ->> 'ts'), l.created_at), l.data ->> 'category',
         case l.data ->> 'category'
           when 'star5' then 15 * v.q
           when 'hc_bronze' then 40 * v.q
           when 'hc_silver' then 60 * v.q
           when 'hc_gold' then 90 * v.q
           when 'referral' then 50 * v.q
           when 'newhire' then 250 * v.q
           when 'commercial' then least(round(greatest(v.val, 0) * 0.05, 2), 500)
           else 0 end
  from public.hub_leaderboard l
  cross join lateral (select case when l.data ? 'value' then hub_private.num(l.data ->> 'value') else 1 end as val) v0
  cross join lateral (select v0.val, greatest(round(v0.val), 0)::int as q) v
  where coalesce(l.data ->> 'source', '') <> 'upsell'
    and l.data ->> 'category' in ('star5', 'hc_bronze', 'hc_silver', 'hc_gold', 'referral', 'newhire', 'commercial')
    and coalesce(btrim(l.data ->> 'staff_id'), '') <> ''
    and coalesce(hub_private.ms_ts(l.data ->> 'ts'), l.created_at) >= p_from
    and coalesce(hub_private.ms_ts(l.data ->> 'ts'), l.created_at) < p_to;
$function$;
revoke all on function hub_private.earned_rows(timestamp with time zone, timestamp with time zone) from public, anon, authenticated;

-- tv_people gains 'earned' (whole dollars) per person; everything else is unchanged.
create or replace function hub_private.tv_people(p_from timestamp with time zone, p_to timestamp with time zone)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  with pts as materialized (select * from public.hub_points(p_from, p_to)),
  rows as materialized (
    select r.* from hub_private.points_rows(p_from, p_to) r where r.staff_id in (select staff_id from pts)
  ),
  earn as (
    select e.staff_id, round(sum(e.usd))::int as usd from hub_private.earned_rows(p_from, p_to) e group by e.staff_id
  ),
  d0 as (
    select (p_from at time zone 'America/New_York')::date as s,
           ((p_to at time zone 'America/New_York') - interval '1 microsecond')::date as e,
           (now() at time zone 'America/New_York')::date as today
  ),
  days as (select g::date as d from d0, generate_series(d0.s, least(d0.e, d0.today), interval '1 day') g),
  cum as (
    select p.staff_id, jsonb_agg(c.v order by dd.d) as arr
    from pts p cross join days dd
    cross join lateral (
      select (coalesce(sum(r.pts_raw), 0) + floor(coalesce(sum(r.amount), 0) / 100))::int as v
      from rows r where r.staff_id = p.staff_id and r.ts < ((dd.d + 1)::timestamp at time zone 'America/New_York')
    ) c
    group by p.staff_id
  ),
  by_kind as (
    select r.staff_id,
           coalesce(sum(r.pts_raw) filter (where r.kind in ('up', 'upsells')), 0)::int as upsell,
           coalesce(sum(r.pts_raw) filter (where r.kind = 'star5'), 0)::int as star5,
           coalesce(sum(r.pts_raw) filter (where r.kind = 'asked'), 0)::int as asked,
           coalesce(sum(r.pts_raw) filter (where r.kind = 'photo'), 0)::int as photo,
           coalesce(sum(r.pts_raw) filter (where r.kind = 'compliment'), 0)::int as compliment,
           coalesce(sum(r.pts_raw) filter (where r.kind = 'clean'), 0)::int as clean
    from rows r group by r.staff_id
  ),
  cur as (select (public.hub_week_start(now()) at time zone 'America/New_York')::date as wd),
  best as (
    select x.staff_id, max(x.t)::int as best
    from (
      select r.staff_id, public.hub_week_start(r.ts) as w, sum(r.pts_raw) + floor(sum(r.amount) / 100) as t
      from cur, hub_private.points_rows(((cur.wd - 182)::timestamp at time zone 'America/New_York'),
                                        (cur.wd::timestamp at time zone 'America/New_York')) r
      group by 1, 2
    ) x
    where x.staff_id in (select staff_id from pts)
    group by x.staff_id
  ),
  cheers as (
    select o.sid, count(*)::int as n
    from public.hub_cheers c, d0
    cross join lateral (
      select case
        when c.data ->> 'target' like 'upsell:%' then (select lower(btrim(u.data ->> 'staff_id')) from public.hub_upsells u where u.id = substr(c.data ->> 'target', 8))
        when c.data ->> 'target' like 'win:%' then (select lower(btrim(l.data ->> 'staff_id')) from public.hub_leaderboard l where l.id = substr(c.data ->> 'target', 5))
      end as sid
    ) o
    where c.created_at >= (d0.today::timestamp at time zone 'America/New_York')
    group by o.sid
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'staff_id', p.staff_id,
      'name', p.name,
      'photo_path', (select nullif(btrim(f.data ->> 'photo'), '') from public.hub_profiles f
                     where lower(btrim(f.data ->> 'staffId')) = p.staff_id and nullif(btrim(f.data ->> 'photo'), '') is not null
                     order by f.updated_at desc limit 1),
      'total', p.total,
      'upsells', p.upsells,
      'reviews', p.reviews,
      'earned', coalesce(ea.usd, 0),
      'by', jsonb_build_object('upsell', coalesce(b.upsell, 0), 'dollar', p.dollar_pts, 'star5', coalesce(b.star5, 0),
                               'asked', coalesce(b.asked, 0), 'photo', coalesce(b.photo, 0),
                               'compliment', coalesce(b.compliment, 0), 'clean', coalesce(b.clean, 0)),
      'days', coalesce(cm.arr, '[]'::jsonb),
      'streak', hub_private.upsell_streak(p.staff_id),
      'best_week', coalesce(bw.best, 0),
      'cheers_today', coalesce(ch.n, 0)
    ) order by p.total desc, p.name, p.staff_id), '[]'::jsonb)
  from pts p
  left join by_kind b on b.staff_id = p.staff_id
  left join earn ea on ea.staff_id = p.staff_id
  left join cum cm on cm.staff_id = p.staff_id
  left join best bw on bw.staff_id = p.staff_id
  left join cheers ch on ch.sid = p.staff_id;
$function$;
