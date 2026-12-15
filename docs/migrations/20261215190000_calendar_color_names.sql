-- Company Calendar: company-wide names for the 8 event colors (legend + swatch names).
-- One row (id = 1). Everyone signed in reads it; managers and admins change it.
create table if not exists public.hub_calendar_settings (
  id int primary key default 1 check (id = 1),
  color_names jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.hub_calendar_settings enable row level security;

drop policy if exists hub_calendar_settings_select on public.hub_calendar_settings;
create policy hub_calendar_settings_select on public.hub_calendar_settings
  for select to authenticated using ((select public.hub_is_staff()));
drop policy if exists hub_calendar_settings_insert on public.hub_calendar_settings;
create policy hub_calendar_settings_insert on public.hub_calendar_settings
  for insert to authenticated with check ((select public.hub_is_manager()));
drop policy if exists hub_calendar_settings_update on public.hub_calendar_settings;
create policy hub_calendar_settings_update on public.hub_calendar_settings
  for update to authenticated using ((select public.hub_is_manager())) with check ((select public.hub_is_manager()));

grant select, insert, update on public.hub_calendar_settings to authenticated;

insert into public.hub_calendar_settings (id, color_names) values (1,
  '{"blue":"Company events","sky":"Outlook meetings","navy":"Huddles","teal":"Training","coral":"Team events","slate":"Trucks and gear"}'::jsonb)
on conflict (id) do nothing;

do $pub$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_calendar_settings') then
    alter publication supabase_realtime add table public.hub_calendar_settings;
  end if;
end $pub$;
