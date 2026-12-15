# Edge Functions

Source for every Supabase Edge Function in project `nppnaqupnfxxfbnihcoy`. Each folder is what is deployed under that
name. Keep this folder and the live functions the same: change the file here, then deploy it.

| Function | verify_jwt | Called by | API keys |
| --- | --- | --- | --- |
| hub-sm-sync | off | pg_cron (x-sm-sync secret), admins | new keys (legacy fallback) |
| hub-geocode | off | pg_cron (x-ontime-geo secret), managers | new keys (legacy fallback) |
| hub-push | off | database trigger via pg_net (x-hub-push-secret), signed-in staff (GET key) | new keys (legacy fallback) |
| hub-passkey | off | sign-in screen, Settings | new keys (legacy fallback) |
| hub-calc-login | off | signed-in admins and managers | new keys (legacy fallback) |
| hub-create-user | off | signed-in admins | new keys (legacy fallback) |
| tv-board | off | shop TV (x-tv-code) | new keys (legacy fallback) |
| hub-sm-history | off | SQL via pg_net (x-sm-sync secret), run by hand: one-time pull of older jobs into hub_sm_history, and read-only API probes | new keys (legacy fallback) |
| sm-board | off | not used yet: for hosting the ServiceMinder widget board outside Claude (x-board-pin = BOARD_PIN secret, not set) | new keys (legacy fallback) |

## Moving off the legacy keys

Supabase is retiring the legacy `anon` and `service_role` keys. Functions should read the new keys:

```ts
const secretKey = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const publishableKey = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default;
```

The new keys are not JWTs: send them on the `apikey` header only, and deploy with `verify_jwt` off (the built-in check
only understands the legacy keys), authorizing in code. hub-push today relies on `verify_jwt` and on the database sending
the legacy anon key as `Authorization: Bearer` (setting `push_auth`) used to be how hub-push got past `verify_jwt`.
Since docs/migrations/20261215140000_push_new_keys.sql the trigger sends only its own secret, and hub-push runs with
`verify_jwt` off. Every function reads the new keys first; the legacy fallback can be deleted once the legacy keys are off.
