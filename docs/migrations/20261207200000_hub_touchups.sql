-- Touch-ups: the Touch-ups page (js/touchups.js) tracks each return visit in public.hub_callbacks (same table the old
-- Field Reports > Callbacks tab used). data gains: miss[] (what was missed), source (cc | call | text | mail), smJob
-- (ServiceMinder job number), status open | scheduled | fixed, schedDate, verdict ('' | our | not | good), photos[].
--   1. Techs read only the touch-ups they were on; managers read all (was: every staff member read all).
--   2. The no touch-ups bonus is lost only for "Our miss" or a touch-up with no verdict yet.
--   3. The crew notification opens the Touch-ups page.
--   4. Weekdays at 8 AM ET managers hear about touch-ups still without a date 2+ days after they were reported.

drop policy if exists "read" on public.hub_callbacks;
create policy "read" on public.hub_callbacks for select using (
  public.hub_is_manager() or (public.hub_is_staff() and coalesce(data -> 'crew', '[]'::jsonb) ? (auth.uid())::text));

create or replace function hub_private.clean_weeks(p_from timestamp with time zone, p_to timestamp with time zone)
 returns table(staff_id text, week_start timestamp with time zone)
 language sql stable security definer set search_path to ''
as $function$
  with w as (
    select g::date as d0
    from generate_series((public.hub_week_start(p_from) at time zone 'America/New_York')::date - 7,
                         (public.hub_week_start(p_to) at time zone 'America/New_York')::date, interval '7 days') g
  ), wk as (
    select d0, to_char(d0, 'YYYY-MM-DD') as a, to_char(d0 + 6, 'YYYY-MM-DD') as b
    from w
    where ((d0 + 7)::timestamp at time zone 'America/New_York') <= now()
      and ((d0 + 6) + time '12:00') at time zone 'America/New_York' >= p_from
      and ((d0 + 6) + time '12:00') at time zone 'America/New_York' < p_to
  ), worked as (
    select lower(btrim(l.data ->> 'staff_id')) as sid, wk.d0, wk.a, wk.b
    from wk
    join public.hub_pw_logs l on l.data ->> 'type' = 'Start' and l.data ->> 'date' between wk.a and wk.b
    where coalesce(btrim(l.data ->> 'staff_id'), '') <> ''
    group by 1, 2, 3, 4
    having count(distinct l.data ->> 'date') >= 3
  )
  select k.sid, (k.d0::timestamp at time zone 'America/New_York')
  from worked k
  where not exists (
    select 1 from public.hub_callbacks c
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(c.data -> 'crew') = 'array' then c.data -> 'crew' else '[]'::jsonb end) m(uid)
    where c.data ->> 'jobDate' between k.a and k.b and lower(btrim(m.uid)) = k.sid
      and coalesce(c.data ->> 'verdict', '') not in ('not', 'good'));
$function$;

create or replace function hub_private.on_callback() returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare ids uuid[]; what text;
begin
  begin
    select coalesce(array_agg(x::uuid), '{}') into ids from jsonb_array_elements_text(coalesce(new.data -> 'crew', '[]'::jsonb)) x
      where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and x::uuid is distinct from auth.uid();
    select string_agg(v, ', ') into what from jsonb_array_elements_text(case when jsonb_typeof(new.data -> 'missNames') = 'array' then new.data -> 'missNames' else '[]'::jsonb end) v;
    if cardinality(ids) > 0 then
      perform hub_private.notify(ids, 'callback', 'Touch-up: ' || coalesce(nullif(trim(new.data ->> 'customer'), ''), 'a customer'),
        coalesce(nullif(concat_ws(' · ', nullif(what, ''), nullif(left(trim(new.data ->> 'issue'), 140), '')), ''), 'A customer asked for a touch-up.'),
        '#touchups:' || new.id, new.id);
    end if;
  exception when others then raise warning 'hub notifications (touch-up %): %', new.id, sqlerrm; end;
  return null;
end $function$;

create or replace function hub_private.touchup_reminders(p_now timestamp with time zone default now())
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare
  local_ts timestamp := p_now at time zone 'America/New_York';
  today text := to_char(local_ts, 'YYYY-MM-DD');
  cutoff text := to_char(local_ts::date - 2, 'YYYY-MM-DD');
  n int; lines text; first_c text; claimed text;
begin
  if extract(hour from local_ts) <> 8 or extract(isodow from local_ts) > 5 then return 0; end if;
  select count(*), string_agg(coalesce(nullif(trim(c.data ->> 'customer'), ''), 'A customer') || ', reported ' ||
           to_char((c.data ->> 'reported')::date, 'Mon FMDD'), E'\n' order by c.data ->> 'reported'),
         min(coalesce(nullif(trim(c.data ->> 'customer'), ''), 'A customer'))
    into n, lines, first_c
  from public.hub_callbacks c
  where coalesce(c.data ->> 'status', 'open') = 'open'
    and (c.data ->> 'reported') ~ '^\d{4}-\d{2}-\d{2}$' and c.data ->> 'reported' <= cutoff;
  if coalesce(n, 0) = 0 then return 0; end if;
  insert into hub_private.settings (key, value) values ('touchup_overdue_sent', today)
  on conflict (key) do update set value = excluded.value where hub_private.settings.value is distinct from excluded.value
  returning value into claimed;
  if claimed is null then return 0; end if;
  perform hub_private.notify(hub_private.managers(null), 'touchup_overdue',
    case when n = 1 then 'Touch-up for ' || first_c || ' still needs a date' else n || ' touch-ups still need a date' end,
    lines, '#touchups', 'touchup-overdue-' || today);
  return n;
end $function$;
revoke all on function hub_private.touchup_reminders(timestamp with time zone) from public, anon, authenticated;

select cron.schedule('hub-touchup-overdue', '3 * * * *', 'select hub_private.touchup_reminders()');
