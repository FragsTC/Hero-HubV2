-- Shop TV demo mode (8.76.66). Migration name: tv_demo_mode.
-- A manager switch in Settings > Shop TV. When it is on, the TV (tv.html#<code>) swaps the real board for fake people
-- that it makes up in the browser, and every feature plays on a loop. Nothing fake is ever written to the database:
-- the only thing stored is the boolean hub_tv.data.demo.
--   hub_tv_set_demo(p_on)  managers only (hub_private.tv_allowed, like hub_tv_set_mode); stores data.demo.
--   hub_tv_status()        gains `demo` (boolean) so the Settings switch shows where it stands.
--   hub_tv_board(code)     gains `settings: { demo }`; the tv-board edge function passes it through unchanged.
-- The other hub_tv writers merge into data (||, jsonb_set, -), so they keep the demo key.

create or replace function public.hub_tv_set_demo(p_on boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not hub_private.tv_allowed() then raise exception 'Only managers can change the TV'; end if;
  if p_on is null then raise exception 'Demo is on or off'; end if;
  insert into public.hub_tv (id, data) values ('tv', jsonb_build_object('mode', 'w', 'demo', p_on))
  on conflict (id) do update set data = jsonb_set(public.hub_tv.data, '{demo}', to_jsonb(p_on)), updated_at = now();
end $$;
revoke all on function public.hub_tv_set_demo(boolean) from public, anon;
grant execute on function public.hub_tv_set_demo(boolean) to authenticated, service_role;

create or replace function public.hub_tv_status()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $$
declare d jsonb;
begin
  if not public.hub_is_manager() then raise exception 'Only managers can see TV settings'; end if;
  select data into d from public.hub_tv where id = 'tv';
  return jsonb_build_object('mode', coalesce(d ->> 'mode', 'w'), 'has_code', coalesce(d ->> 'token_hash', '') <> '',
    'connected_at', d ->> 'connected_at', 'connected_by', nullif(d ->> 'connected_by', ''),
    'demo', coalesce(d ->> 'demo', 'false') = 'true');
end $$;
revoke all on function public.hub_tv_status() from public, anon;
grant execute on function public.hub_tv_status() to authenticated, service_role;

-- Unchanged from 20261207190000_tv_hq_spotlight.sql apart from the `settings` key.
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
    'settings', jsonb_build_object('demo', coalesce(tv ->> 'demo', 'false') = 'true'),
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
      'label_last', to_char(pms at time zone tz, 'FMMonth')))
    || hub_private.tv_extras(tv -> 'goal');
end $function$;
-- hub_tv_board stays service_role only (the tv-board edge function); the TV code is its credential.
revoke all on function public.hub_tv_board(text) from public, anon, authenticated;
grant execute on function public.hub_tv_board(text) to service_role;
