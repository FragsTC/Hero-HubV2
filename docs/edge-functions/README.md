# Edge Functions

Source for every Supabase Edge Function in project `nppnaqupnfxxfbnihcoy`. Each folder is what is deployed under that
name. Keep this folder and the live functions the same: change the file here, then deploy it.

| Function | verify_jwt | Called by | API keys |
| --- | --- | --- | --- |
| hub-sm-sync | off | pg_cron (x-sm-sync secret), admins | new keys (legacy fallback) |
| hub-geocode | off | pg_cron (x-ontime-geo secret), managers | new keys (legacy fallback) |
| hub-push | on | database trigger via pg_net, signed-in staff (GET key) | legacy |
| hub-passkey | off | sign-in screen, Settings | legacy |
| hub-calc-login | on | signed-in admins and managers | legacy |
| hub-create-user | on | signed-in admins | legacy |
| tv-board | off | shop TV (x-tv-code) | legacy |

## Moving off the legacy keys

Supabase is retiring the legacy `anon` and `service_role` keys. Functions should read the new keys:

```ts
const secretKey = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const publishableKey = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default;
```

The new keys are not JWTs: send them on the `apikey` header only, and deploy with `verify_jwt` off (the built-in check
only understands the legacy keys), authorizing in code. hub-push today relies on `verify_jwt` and on the database sending
the legacy anon key as `Authorization: Bearer` (setting `push_auth`), so it needs both a function change and a database
change before the legacy keys are turned off.
