-- A full ServiceMinder sync takes about 12 seconds and pg_net's default timeout is 5, so the tick asks for 120 seconds.
create or replace function hub_private.sm_tick(p_now timestamptz default now())
returns text language plpgsql security definer set search_path = '' as $$
declare lt timestamp := p_now at time zone 'America/New_York'; k text := 'none'; url text;
begin
  if extract(hour from lt) = 2 and extract(minute from lt) < 20 then k := 'full';
  elsif extract(isodow from lt) between 1 and 6 and lt::time >= time '06:00' and lt::time <= time '20:00' then k := 'incremental';
  end if;
  if k <> 'none' then
    url := hub_private.setting('sm_sync_url');
    if coalesce(url, '') <> '' then
      perform net.http_post(url := url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-sm-sync', coalesce(hub_private.setting('sm_sync_auth'), '')),
        body := jsonb_build_object('kind', k),
        timeout_milliseconds := 120000);
    end if;
  end if;
  return k;
end $$;

revoke execute on function hub_private.sm_tick(timestamptz) from public, anon, authenticated, service_role;
