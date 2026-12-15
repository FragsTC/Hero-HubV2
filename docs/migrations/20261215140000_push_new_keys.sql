-- Phone notifications off the legacy Supabase keys.
-- hub-push now runs with verify_jwt off and checks its own x-hub-push-secret (from Vault), so the trigger no longer
-- sends the legacy anon key as "Authorization: Bearer" (setting push_auth). Supabase is retiring the legacy keys;
-- with this change nothing in the database sends one. The push_auth setting is left in place, unused, and can be
-- deleted once the legacy keys are turned off.
create or replace function hub_private.on_notification()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare secret text;
begin
  begin
    if exists (select 1 from public.hub_push_subscriptions p where p.user_id = new.user_id) then
      select ds.decrypted_secret into secret from vault.decrypted_secrets ds where ds.name = 'hub_push_secret';
      perform net.http_post(
        url := hub_private.setting('push_url'),
        body := jsonb_build_object('id', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-hub-push-secret', secret),
        timeout_milliseconds := 10000);
    else
      update public.hub_notifications set push_state = 'no devices' where id = new.id;
    end if;
  exception when others then
    raise warning 'hub push (notification %): %', new.id, sqlerrm;
  end;
  return null;
end $function$;
