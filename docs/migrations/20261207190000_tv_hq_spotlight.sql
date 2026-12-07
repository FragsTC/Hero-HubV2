-- Shop TV spotlight: Hero HQ items for the bottom-right card (latest announcement, recent shout-outs, coming up).
-- hub_tv_board(code) gains an `hq` object. Only company-wide items are included, since the TV is in the shop:
--   announcement: the newest one sent to everyone (target 'all' or none) that hasn't expired; body cut to 220 chars.
--   shouts:       up to 3 shout-outs from the last 14 days, newest first; reason cut to 160 chars.
--   upcoming:     up to 4 calendar events from today to 7 days out (America/New_York), soonest first.
create or replace function hub_private.tv_hq() returns jsonb
language sql stable security definer set search_path to '' as $$
  with t as (select (now() at time zone 'America/New_York')::date as d,
                    (extract(epoch from now()) * 1000)::bigint as ms)
  select jsonb_build_object(
    'announcement', (
      select jsonb_build_object('title', left(btrim(a.data ->> 'title'), 120),
               'body', left(btrim(a.data ->> 'body'), 220),
               'author', nullif(btrim(coalesce(a.data ->> 'author', a.created_by_name, '')), ''),
               'priority', a.data ->> 'priority',
               'ts', coalesce((a.data ->> 'ts')::bigint, (extract(epoch from a.created_at) * 1000)::bigint))
      from public.hub_announcements a, t
      where coalesce(a.data ->> 'target', 'all') = 'all'
        and coalesce(btrim(a.data ->> 'title'), '') <> ''
        and (a.data ->> 'expiresTs' is null or (a.data ->> 'expiresTs')::bigint > t.ms)
      order by coalesce((a.data ->> 'ts')::bigint, (extract(epoch from a.created_at) * 1000)::bigint) desc
      limit 1),
    'shouts', coalesce((
      select jsonb_agg(x order by x ->> 'ts' desc) from (
        select jsonb_build_object('to', left(btrim(r.data ->> 'to'), 60), 'to_id', nullif(r.data ->> 'to_id', ''),
                 'from', nullif(left(btrim(coalesce(r.data ->> 'from', r.created_by_name, '')), 60), ''),
                 'reason', left(btrim(r.data ->> 'reason'), 160),
                 'ts', lpad(coalesce((r.data ->> 'ts'), (extract(epoch from r.created_at) * 1000)::bigint::text), 15, '0')) x
        from public.hub_recognition r
        where coalesce(btrim(r.data ->> 'to'), '') <> '' and coalesce(btrim(r.data ->> 'reason'), '') <> ''
          and r.created_at > now() - interval '14 days'
        order by r.created_at desc limit 3) s), '[]'::jsonb),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object('title', left(btrim(e.data ->> 'title'), 80), 'date', e.data ->> 'date',
               'type', e.data ->> 'type') order by e.data ->> 'date', e.created_at)
      from (select * from public.hub_calendar_events e, t
            where (e.data ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$'
              and (e.data ->> 'date')::date between t.d and t.d + 7
              and coalesce(btrim(e.data ->> 'title'), '') <> ''
            order by e.data ->> 'date', e.created_at limit 4) e), '[]'::jsonb))
  from t;
$$;
revoke all on function hub_private.tv_hq() from public, anon, authenticated;

-- hub_tv_board: unchanged apart from the new 'hq' key.
create or replace function public.hub_tv_board(p_code text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare tz constant text := 'America/New_York';
        tv jsonb; loc timestamp := now() at time zone 'America/New_York';
        wd date; ws timestamptz; we timestamptz; pws timestamptz;
        md date; ms timestamptz; me timestamptz; pms timestamptz; mdays int;
        champ record; mchamp record; shout jsonb;
begin
  if coalesce(p_code, '') = '' then return null; end if;
  select data into tv from public.hub_tv where id = 'tv';
  if coalesce(tv ->> 'token_hash', '') = '' or tv ->> 'token_hash' <> encode(extensions.digest(p_code, 'sha256'), 'hex') then
    return null;
  end if;

  wd := (public.hub_week_start(now()) at time zone tz)::date;
  ws := wd::timestamp at time zone tz;
  we := (wd + 7)::timestamp at time zone tz;
  pws := (wd - 7)::timestamp at time zone tz;
  md := date_trunc('month', loc)::date;
  ms := md::timestamp at time zone tz;
  me := (md + interval '1 month')::date::timestamp at time zone tz;
  pms := (md - interval '1 month')::date::timestamp at time zone tz;
  mdays := ((md + interval '1 month')::date - md);

  select p.staff_id, p.name, p.total into champ from public.hub_points(pws, ws) p order by p.total desc, p.name, p.staff_id limit 1;
  select p.staff_id, p.name, p.total into mchamp from public.hub_points(pms, ms) p order by p.total desc, p.name, p.staff_id limit 1;

  shout := tv -> 'shout';
  if jsonb_typeof(shout) = 'object' then
    shout := shout || jsonb_build_object('name', (
      select coalesce(nullif(btrim(s.display_name), ''), 'Unknown') from public.hub_staff s
      where lower(s.user_id::text) = lower(btrim(shout ->> 'staff_id')) limit 1));
  end if;

  return jsonb_build_object(
    'now', (extract(epoch from now()) * 1000)::bigint,
    'mode', coalesce(tv ->> 'mode', 'w'),
    'command', tv -> 'command',
    'shout', shout,
    'hq', hub_private.tv_hq(),
    'open', extract(isodow from loc) between 1 and 6 and loc::time >= time '07:00' and loc::time < time '18:00',
    'week', jsonb_build_object(
      'start', (extract(epoch from ws) * 1000)::bigint,
      'end', (extract(epoch from we) * 1000)::bigint,
      'people', hub_private.tv_people(ws, we),
      'events', hub_private.tv_events(ws, we),
      'pace', hub_private.cum_days(champ.staff_id, pws, ws, 7),
      'champion_last', case when champ.staff_id is null then null
                            else jsonb_build_object('staff_id', champ.staff_id, 'name', champ.name, 'total', champ.total) end,
      'clean_last', coalesce((
        select jsonb_agg(jsonb_build_object('staff_id', c.staff_id,
                 'name', coalesce(nullif(btrim(s.display_name), ''), 'Unknown')) order by c.staff_id)
        from hub_private.clean_weeks(pws, ws) c
        left join public.hub_staff s on s.user_id::text = c.staff_id), '[]'::jsonb)),
    'month', jsonb_build_object(
      'start', (extract(epoch from ms) * 1000)::bigint,
      'end', (extract(epoch from me) * 1000)::bigint,
      'people', hub_private.tv_people(ms, me),
      'events', hub_private.tv_events(ms, me),
      'pace', hub_private.cum_days(mchamp.staff_id, pms, ms, mdays),
      'champion_last', case when mchamp.staff_id is null then null
                            else jsonb_build_object('staff_id', mchamp.staff_id, 'name', mchamp.name, 'total', mchamp.total) end,
      'label_last', to_char(pms at time zone tz, 'FMMonth')));
end $function$;
