# ServiceMinder Jobs (Step 1, Owner-Only Pilot) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hero HQ copies jobs from ServiceMinder on a schedule and shows them on a Jobs page, visible only to the owner until he opens it to others.

**Architecture:** A Supabase Edge Function (`hub-sm-sync`) holds the ServiceMinder key, pages `appointments/query`, maps each appointment with a pure JS module, and hands rows to service-role-only database functions that upsert jobs and agents and record each run. One pg_cron job ticks every 20 minutes and a database function decides whether that tick is an incremental run, the nightly full run, or nothing. The app reads only through security definer functions that first check the pilot list; the tables have no client grants at all.

**Tech Stack:** Postgres (RLS, security definer functions, pg_cron, pg_net), Deno Edge Function, vanilla JS/CSS (no build, no new dependencies), Playwright and Node for tests.

**Spec:** `docs/superpowers/specs/2026-12-13-serviceminder-jobs-design.md`

**Scope:** This plan covers the pilot and step 1 (jobs). Step 2 (tools on jobs) gets its own plan after step 1 is live and agents are linked. It depends on real part IDs that only exist once the sync has run.

## Global Constraints

- Supabase project `nppnaqupnfxxfbnihcoy`. Apply migrations with `mcp__Supabase__apply_migration`, deploy the function with `mcp__Supabase__deploy_edge_function`. Additive changes only.
- This repo is public. No customer data, staff names, keys, user IDs or account specifics in code, tests, fixtures, docs or commit messages. Tests use made-up data only. Never reuse the names in `tests/touchups`.
- The ServiceMinder key lives only in the function secret `SERVICEMINDER_API_KEY`. It is never logged, returned, stored in a table or sent to the browser. Full raw ServiceMinder responses are never logged or stored. Do not call MCP tools that store secrets.
- Nothing is ever written to ServiceMinder. The only ServiceMinder endpoints called are `appointments/query` and, if Task 4's probe requires it, `contacts/locate`.
- No call to ServiceMinder is triggered by a screen load.
- ServiceMinder pacing: one request at a time, at least 1 second apart, `Take` 500, stop the run on any error or non-zero `ResultCode`, no retry inside a run.
- Sync window: scheduled date from 90 days back to 90 days ahead. Local zone is `America/New_York`.
- Never multiply `Quantity` by `UnitPrice`. A job's total is ServiceMinder's `Total`. Trim agent, service and part names before storing or comparing.
- Pilot: a person not on the access list gets no rows and no successful call from any `hub_sm_*` function, whatever their role, and sees no Jobs page, no Jobs in the bottom bar and no ServiceMinder panel.
- Customer details never reach the TV board function, the guest demo (`?demo`), or the service worker's shared cache.
- `DESIGN.md` governs every screen: Title Case for headings, buttons and tabs, sentence case elsewhere, no emoji, no exclamation marks, no ALL CAPS, `m-*` tokens, Hero HQ blue `#0074BA`, 44px tap targets, no violet. No em dashes in copy.
- Every new JS and CSS file is listed in `HeroHub_v104/service-worker.js`. Bump the version everywhere (`index.html`, `service-worker.js`, `tv.html`, `js/asset-scan.js`) to the next number after whatever main has.
- Syntax-check every JS file: from `HeroHub_v104`, run `npx esbuild <file> --log-level=error >/dev/null`.
- Migrations go in `docs/migrations/` named `YYYYMMDDHHMMSS_sm_<part>.sql`. Edge Function source goes in `docs/edge-functions/hub-sm-sync/`.
- The mockup at `/home/user/m` (`js/smjobs-mock.js`, `css/smjobs.css`) is a throwaway reference for look and layout only. Do not copy its data, its Home timeline hook or its tool kit code.

## Review Focus

1. **A manager or second admin who is not on the pilot list calls a read function directly.** They must get nothing, not all jobs. Pinned by `not_on_list_gets_nothing` (Task 1) and `manager_off_list` (Task 2).
2. **An incremental run returns zero appointments, or a partial page before an error.** Stored jobs must stay as they are; nothing is marked removed except by a full run that finished without error. Pinned by `failed_full_run_removes_nothing` (Task 3).
3. **An appointment with the person as primary agent and the truck as additional, or with no agents at all.** The tech still sees the first; the second appears under "Needs a Look" and crashes nothing. Pinned by `agent_order_ignored` and `no_agents_job` (Tasks 2 and 6).
4. **A job at 11:30 PM Eastern, and a job on the day clocks change.** It must show on the right local day at the right local time on a phone set to any time zone. Pinned by `late_night_job_right_day` (Tasks 3 and 5).
5. **A phone that signs out, or a person removed from the pilot list, with jobs cached on the device.** The cache must be gone and the page must not render stale customer details. Pinned by `cache_cleared_on_sign_out` and `removed_from_list_clears_cache` (Task 7).

---

### Task 1: Pilot access list, tables and lockdown

**Files:**
- Create: `docs/migrations/20261214100000_sm_tables.sql`
- Test: `tests/smjobs/db-test.sql` (same style as `tests/products/db-test.sql`: one DO block, fake `auth.users` and `hub_staff` rows, ends by raising a PASS/FAIL report so it rolls back)

**Interfaces:**
- Produces tables: `public.hub_sm_jobs` (`id bigint pk`, `contact_id bigint`, `service_id bigint`, `service text`, `status int`, `start_at timestamptz`, `duration_min int`, `total numeric(10,2)`, `lines jsonb` as `[{part_id, name, price}]`, `agent_ids bigint[]`, `cust_name`, `cust_street`, `cust_city`, `cust_zip`, `cust_phone` all `text not null default ''`, `proposal_id bigint`, `rework_of bigint`, `removed boolean default false`, `first_seen`, `synced_at`); `public.hub_sm_agents` (`id bigint pk`, `name text`, `kind text check in ('truck','person','calendar','unknown')`, `user_id uuid`, `truck text`, `first_seen`, `last_seen`); `public.hub_sm_home_trucks` (`user_id uuid pk`, `agent_id bigint references hub_sm_agents`); `hub_private.sm_runs` (`id bigserial pk`, `started_at`, `finished_at`, `kind text check in ('incremental','full','manual')`, `ok boolean`, `upserted int`, `removed int`, `error text`); `hub_private.sm_access` (`user_id uuid pk`).
- Produces settings keys in `hub_private.settings`: `sm_owner` (a user ID), `sm_everyone` (`'1'` or `''`), `sm_sync_url`, `sm_sync_auth`.
- Produces: `public.hub_sm_can() returns boolean` (true when `auth.uid()` is an active staff member and is in `hub_private.sm_access`, or `sm_everyone = '1'`); `hub_private.sm_is_owner() returns boolean` (`auth.uid()::text = hub_private.setting('sm_owner')`).

- [ ] **Step 1: Write the failing tests** in `tests/smjobs/db-test.sql`: `tables_have_no_client_grants` (as a fake `authenticated` user, `select` on each of the three public tables raises permission denied), `not_on_list_gets_nothing` (fake admin not in `sm_access`: `hub_sm_can()` is false), `on_list_can` (insert the fake user into `sm_access`: true), `everyone_switch` (`sm_everyone = '1'`: a fake field user gets true; an inactive staff row gets false).
- [ ] **Step 2: Run it** with `mcp__Supabase__execute_sql`. Expected: fails on a missing relation.
- [ ] **Step 3: Write the migration.** Enable RLS on the three public tables with no policies; `revoke all` on them from `anon, authenticated`. Indexes: `hub_sm_jobs (start_at)`, GIN on `hub_sm_jobs (agent_ids)`. Insert `sm_everyone = ''` and `sm_sync_auth = encode(extensions.gen_random_bytes(32), 'hex')` with `on conflict do nothing`. Do not insert `sm_owner` or any `sm_access` row in the file.
- [ ] **Step 4: Apply the migration, run the tests.** Expected: every line PASS.
- [ ] **Step 5: Commit.** `git add docs/migrations/20261214100000_sm_tables.sql tests/smjobs/db-test.sql && git commit -m "ServiceMinder jobs: tables and pilot access list"`

### Task 2: Read and admin functions

**Files:**
- Create: `docs/migrations/20261214100100_sm_rpcs.sql`
- Modify: `tests/smjobs/db-test.sql`

**Interfaces:**
- Consumes: Task 1 tables, `hub_sm_can()`, `hub_private.sm_is_owner()`, existing `public.hub_is_manager()`, `public.hub_is_admin()`, `hub_private.today_et()`.
- Produces (all `security definer`, `set search_path = ''`, granted to `authenticated` only):
  - `public.hub_sm_me() returns jsonb`: `{"can": false}` when `hub_sm_can()` is false; otherwise `{can, owner, admin, view: 'all'|'mine', linked, truck, last_ok}`. `view` is `'all'` for managers and admins. `linked` is true when an agent is linked to the caller or the caller has a home truck. `truck` is the home truck agent's linked truck name or `''`. `last_ok` is the `started_at` of the newest run with `ok`.
  - `public.hub_sm_jobs(p_from date, p_to date, p_as uuid default null) returns jsonb`: an array ordered by `start_at`. Each job: `{id, start, dur, status, service, total, lines: [{name, price}], cust: {name, street, city, zip, phone}, agents: [{id, name, kind, user_id, truck, linked}], look: [..]}`. Lines whose trimmed name is `Surcharge` (case-insensitive) are left out.
    - Caller not `hub_sm_can()`: returns `[]`.
    - `p_as` not null: allowed only when `hub_private.sm_is_owner()`, otherwise raise `Only the owner can preview another person.`; the result is the "mine" view computed for `p_as`.
    - "all" view (manager or admin, `p_as` null): dates clamped to today minus 90 through today plus 90 (Eastern), `removed = false`, every status. `look` holds any of `no_person` (no agent of kind person), `no_truck` (no agent of kind truck or calendar), `unlinked` (a truck or person agent with no link), `unknown_kind`, `status` (status not in 0, 1, 3, 4).
    - "mine" view: dates clamped to today through today plus 14, `removed = false`, `status in (1, 3)`, and `agent_ids` overlaps the set of agents linked to that user plus their home truck agent. `look` is always `[]`.
  - `public.hub_sm_setup() returns jsonb` (caller must be `hub_sm_can()` and admin, else raise `Not available.`): `{runs: [last 10 of {started_at, finished_at, kind, ok, upserted, removed, error}], running, agents: [{id, name, kind, user_id, truck, jobs_30d}] with unlinked truck or person agents that have jobs_30d > 0 first, homes: [{user_id, agent_id}], staff: [{user_id, name}] active only, trucks: [name] from hub_content 'truck.fleet' active trucks, access: {everyone, users: [user_id]}, owner}`.
  - `public.hub_sm_agent_set(p_id bigint, p_kind text, p_user uuid, p_truck text) returns void` (same guard): kind `calendar` or `unknown` clears both links; `truck` keeps only `p_truck` (trimmed); `person` keeps only `p_user`.
  - `public.hub_sm_home_set(p_user uuid, p_agent bigint) returns void` (same guard): `p_agent` null deletes the row; otherwise the agent must have kind `truck`, else raise `Pick a truck.`
  - `public.hub_sm_access_set(p_users uuid[], p_everyone boolean) returns void`: only `hub_private.sm_is_owner()`, else raise `Only the owner can change who sees ServiceMinder.` Replaces the list; always keeps the owner on it.

- [ ] **Step 1: Write the failing tests**, seeding fake jobs and agents directly in the DO block: `manager_off_list` (fake manager not on the list: `hub_sm_jobs` returns `[]`, `hub_sm_setup` raises, `hub_sm_me` is exactly `{"can": false}`), `tech_sees_own_and_truck` (linked person agent on job A, home truck agent on job B, unrelated job C: gets A and B only), `agent_order_ignored` (person as primary, truck as additional: still returned), `tech_window_and_status` (jobs at today minus 1, today plus 15, status 4, removed: none returned), `surcharge_hidden`, `no_agents_job` ("all" view returns it with `look` containing `no_person` and `no_truck`), `calendar_job_not_missing_truck`, `preview_owner_only` (non-owner admin passing `p_as` raises; owner gets that tech's jobs), `access_set_owner_only`, `access_set_keeps_owner`, `home_truck_must_be_truck`, `anon_cannot_execute` (role `anon` calling `hub_sm_jobs` raises permission denied).
- [ ] **Step 2: Run.** Expected: fails on a missing function.
- [ ] **Step 3: Write the migration** with the functions above. `revoke execute ... from public, anon` on each, then `grant execute ... to authenticated`.
- [ ] **Step 4: Apply and run the tests.** Expected: every line PASS.
- [ ] **Step 5: Commit.** `git commit -m "ServiceMinder jobs: read and admin functions"`

### Task 3: Sync functions in the database and the schedule

**Files:**
- Create: `docs/migrations/20261214100200_sm_sync.sql`
- Modify: `tests/smjobs/db-test.sql`

**Interfaces:**
- Produces (all `security definer`, `revoke execute from public, anon, authenticated`, `grant execute to service_role`):
  - `public.hub_sm_srv_begin(p_kind text, p_secret text, p_user uuid) returns jsonb`. Allowed when `p_secret = hub_private.setting('sm_sync_auth')`, or when `p_user` is an active admin on the access list (then kind is forced to `'manual'`). Otherwise `{"denied": true}`. If a run started in the last 10 minutes has no `finished_at`: `{"skip": "running"}`. Otherwise inserts a run and returns `{run_id, from_date, through_date, updated_from}`: dates are Eastern today minus 90 and plus 90 as `YYYY-MM-DD`; `updated_from` is null for `full`, and for `incremental` and `manual` is the newest ok run's `started_at` minus 10 minutes as an Eastern local `YYYY-MM-DD HH24:MI:SS` string (null if there is no ok run yet, which makes the run a full pull without the removal step).
  - `public.hub_sm_srv_apply(p_run bigint, p_jobs jsonb) returns int`. `p_jobs` is an array of `{id, contact_id, service_id, service, status, start_local, duration_min, total, lines, agents: [{id, name}], cust: {name, street, city, zip, phone} or null, proposal_id, rework_of}`. Upserts each job: `start_at = (start_local::timestamp at time zone 'America/New_York')`, `agent_ids` from `agents`, `removed = false`, `synced_at = now()`; a null `cust` keeps the stored customer columns. Upserts each agent: insert with `kind = 'truck'` when the lowercased name contains `truck`, else `'unknown'`; on conflict update only `name` and `last_seen`. Adds the count to the run's `upserted`. Returns the count.
  - `public.hub_sm_srv_finish(p_run bigint, p_ok boolean, p_error text, p_seen bigint[]) returns jsonb`. Sets `finished_at`, `ok`, `error` (first 300 characters). Only when `p_ok` and the run's kind is `full`: marks `removed = true` on stored jobs whose `start_at` is inside the run's window and whose `id` is not in `p_seen`, and records the count. Returns `{upserted, removed}`.
  - `hub_private.sm_tick(p_now timestamptz default now()) returns text` (not granted to anyone): in Eastern time, `'full'` when the hour is 2 and the minute is under 20; `'incremental'` when the day is Monday to Saturday and the time is 06:00 through 20:00; otherwise `'none'`. When not `'none'` and `sm_sync_url` is set, calls `net.http_post` to that URL with header `x-sm-sync: <sm_sync_auth>` and body `{"kind": <kind>}`. Returns the kind.
  - `hub_private.sm_nightly() returns void`: deletes runs older than 30 days; sets `cust_phone = ''` on jobs with `start_at` more than 90 days old.
- Produces cron jobs: `hub-sm-tick` at `*/20 * * * *` running `select hub_private.sm_tick()`, and `hub-sm-nightly` at `41 7 * * *` running `select hub_private.sm_nightly()`.

- [ ] **Step 1: Write the failing tests:** `begin_denies_wrong_secret`, `begin_skips_when_running`, `begin_incremental_overlap` (`updated_from` is 10 minutes before the last ok run, as Eastern local text), `apply_upserts_and_trims_nothing_twice` (same job applied twice: one row), `late_night_job_right_day` (`start_local` `2027-03-13 23:30:00` stores as `2027-03-14 04:30:00+00`; `2027-03-14 23:30:00`, after the clocks change, stores as `2027-03-15 03:30:00+00`), `apply_null_cust_keeps_customer`, `agent_guess_once` (new agent named `Zz Truck 9` gets kind truck; after an admin sets it to calendar, a later apply does not change it back), `full_run_marks_removed`, `failed_full_run_removes_nothing` (finish with `p_ok false` leaves `removed` false everywhere), `incremental_never_removes`, `tick_kinds` (with `sm_sync_url` empty: Tuesday 10:20 ET gives incremental, Sunday 10:20 ET gives none, any day 02:00 ET gives full, Tuesday 20:20 ET gives none), `nightly_blanks_old_phones`.
- [ ] **Step 2: Run.** Expected: fails on a missing function.
- [ ] **Step 3: Write the migration.** Schedule the two cron jobs with `cron.schedule`. Leave `sm_sync_url` unset in the file; Task 4 sets it.
- [ ] **Step 4: Apply and run the tests.** Expected: every line PASS.
- [ ] **Step 5: Commit.** `git commit -m "ServiceMinder jobs: sync functions and schedule"`

### Task 4: The sync function

**Files:**
- Create: `docs/edge-functions/hub-sm-sync/sm-map.js` (pure, no Deno or Node APIs, ES module)
- Create: `docs/edge-functions/hub-sm-sync/index.ts`
- Test: `tests/smjobs/sm-map-test.mjs` (Node), `tests/smjobs/sync-check.js` (Node, against the deployed function)

**Interfaces:**
- Consumes: Task 3 `hub_sm_srv_begin`, `hub_sm_srv_apply`, `hub_sm_srv_finish`.
- Produces: `export function startLocal(s)` turns `'3/9/2027 1:05:00 PM'` into `'2027-03-09 13:05:00'` and returns null for anything it cannot parse; `export function mapAppointment(a)` returns one `p_jobs` element or null when `a.Id` or the start is missing; `export function mapContact(c)` returns `{name, street, city, zip, phone}` or null.
- Produces: `POST /functions/v1/hub-sm-sync` with JSON `{"kind": "incremental"|"full"|"manual"|"probe"}`. Auth is either header `x-sm-sync` (the scheduler) or a signed-in user's `Authorization: Bearer` token (verified with `auth.getUser`, then passed as `p_user`). Responses: `401 {"error":"denied"}`, `200 {"skip":"running"}`, `200 {"ok":true,"upserted":n,"removed":n}`, `200 {"ok":false,"error":"<short message>"}`. `verify_jwt` is off, since the function does its own check.
- `probe` (owner or scheduler only, one ServiceMinder call with `Take: 5`, writes nothing): returns only shapes, never values: `{"appointment_keys":[...], "contact_present": bool, "contact_keys":[...], "status_counts": {"1": n, ...}}`.

- [ ] **Step 1: Write `sm-map-test.mjs`** with made-up appointments: `start_local_parses` (the example above, plus `12:00:00 AM` gives `00:00:00` and `12:30:00 PM` gives `12:30:00`), `bad_date_is_null`, `names_trimmed` (agent ` Zz Truck 1 ` and service with trailing spaces), `agents_primary_plus_additional_deduped`, `no_agents_gives_empty_array`, `lines_keep_unit_price_not_quantity` (a line with `Quantity` 2400 and `UnitPrice` 245 maps to price 245), `negative_line_kept`, `total_is_total`, `missing_id_is_null`.
- [ ] **Step 2: Run** `node tests/smjobs/sm-map-test.mjs`. Expected: fails, module not found.
- [ ] **Step 3: Write `sm-map.js`.** Fields read from an appointment: `Id`, `ContactId`, `ServiceId`, `ServiceName`, `Status`, `DateTime`, `Duration`, `Total`, `ProposalId`, `ReworkForAppointmentId`, `ServiceAgentId`, `ServiceAgentName`, `AdditionalServiceAgents[].ServiceAgent.Id/.Name`, `AddOnParts[].PartId/.Name/.UnitPrice`. `mapAppointment` sets `cust` from `mapContact(a.Contact)`.
- [ ] **Step 4: Run the map tests.** Expected: all pass.
- [ ] **Step 5: Write `sync-check.js`:** `no_auth_is_401` (POST with no headers), `wrong_secret_is_401`, `anon_key_is_401` (Bearer with the publishable key only), and `response_has_no_key` (no response body contains the text `ApiKey`).
- [ ] **Step 6: Write `index.ts`.** Flow for a run: `begin`; loop pages of `appointments/query` with `FromDate`, `ThroughDate`, `UpdatedFrom` (when present), `IncludeContact: true`, `Skip`, `Take: 500`, waiting 1 second between requests and stopping when a page returns fewer than 500; map, `apply` each page, collect IDs; `finish` with the IDs. Any thrown error, non-200 or non-zero `ResultCode`: `finish(false, <message>)` and return `ok: false`. The message is the ServiceMinder `Message` text or the HTTP status, never the request body. Import `sm-map.js` by relative path.
- [ ] **Step 7: Confirm with the user that the secret `SERVICEMINDER_API_KEY` is saved** in the Supabase dashboard for this project. Stop here if it is not.
- [ ] **Step 8: Deploy** with `mcp__Supabase__deploy_edge_function` (both files). Set `sm_sync_url` in `hub_private.settings` to the function URL with `mcp__Supabase__execute_sql` (not in a migration file). Run `node tests/smjobs/sync-check.js`. Expected: all pass.
- [ ] **Step 9: Run the probe** through `net.http_post` from SQL with the `x-sm-sync` header, and read the result from `net._http_response`. Record in this plan, under this step, three facts only: whether `contact_present` is true, the contact key names, and the status codes seen.
  - If the contact is present: set `mapContact` to those key names and add `contact_shape` to `sm-map-test.mjs` with made-up values.
  - If not: add `public.hub_sm_srv_missing_contacts(p_ids bigint[]) returns bigint[]` (service role only; the IDs with no stored customer name) to a new migration `20261214100300_sm_contacts.sql`, and have a run call `contacts/locate` one at a time, 1 second apart, for only those IDs, mapping the result with `mapContact`. Add `missing_contacts_only` to `db-test.sql`.
  - **Probe result (2026-12-14):** `contact_present` is true, so `contacts/locate` is not needed. Contact keys used by `mapContact`: `Name` (fallback `Company`), `Address1`, `Address2`, `City`, `Zip`, `Phone` (fallback `AltPhone`); other contact keys (email, notes, payment and marketing fields) are not read. Status codes seen: 0, 1, 3, 4. Also found: appointments carry their ID as `AppointmentId` (no `Id` key), and ServiceMinder echoes an `ApiKey` field back in responses, so that field name is never read, stored or returned.
- [ ] **Step 10: Redeploy if Step 9 changed code, then trigger one `full` run** the same way and check `hub_private.sm_runs`: newest row `ok = true`, `upserted` above zero. Check `select count(*), count(*) filter (where cust_name <> '') from public.hub_sm_jobs` shows customers filled in. Do not print customer rows.
- [ ] **Step 11: Commit.** `git commit -m "ServiceMinder jobs: sync function"`

### Task 5: Jobs page for a tech, behind the pilot gate

**Files:**
- Create: `HeroHub_v104/js/smjobs.js`, `HeroHub_v104/css/smjobs.css`
- Modify: `HeroHub_v104/index.html` (screen `<div id="smjobs" class="screen tool-screen">` with `#smjobs-root` beside the Products screen, the CSS link, the script tag), `HeroHub_v104/js/layout.js` (`NAV` Operations gains `['operations', 'smjobs', 'Jobs', 'calendar-event']`; `WORK` gains `'smjobs'` after `'teamchat'`), `HeroHub_v104/js/auth.js` (`ALL_TILES` gains `{id:'smjobs', label:'Jobs'}`; do not add it to `ROLE_TILES`), `HeroHub_v104/js/m3.js` (`DEST`), `HeroHub_v104/service-worker.js`
- Test: `tests/smjobs/smjobs-test.js` (Playwright, using `signedInPage` and `VP` from `tests/boards/ui-test.js`, RPC fixtures for `hub_sm_me` and `hub_sm_jobs`)

**Interfaces:**
- Consumes: `hub_sm_me`, `hub_sm_jobs`.
- Produces: `window.hqSm = { me, can(), refresh(), open(), jobsFor(fromKey, toKey, asUser) }`. On `hh:signed-in` it calls `hub_sm_me`; when `can` is true it adds `'smjobs'` to `authUser.tiles` and repaints the menu and bottom bar; when false it removes it. Task 6 and Task 7 use `hqSm.me` and `hqSm.jobsFor`.
- `DEST` in `m3.js`: insert `['smjobs', 'Jobs', 'calendar-event']` before `timeoff`, and when `allowed('smjobs')` is true leave `timeoff` out of the picks. People who cannot open Jobs keep today's bar unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `hidden_when_not_allowed`: `hub_sm_me` returns `{can:false}`; no Jobs item in the menu, the phone bar still shows Time Off, and `goTo('smjobs')` renders no job data.
  - `shown_when_allowed`: phone viewport, field role, `can:true, view:'mine', linked:true`; the bar shows Jobs and not Time Off; Time Off is still reachable under More.
  - `day_strip_15_days`: 15 day buttons, today pressed, each with an `aria-label` that includes the job count.
  - `job_card_contents`: fixture job with two lines 245 and -24.5, total 220.5; the card shows time and duration, customer name, street and city, both lines, `Total` `$220.50`, and `With you:` listing the other person agents by name.
  - `map_and_call`: Map link `href` starts with `https://maps.google.com/?q=`; Call `href` is `tel:` plus digits; a job with empty phone has no Call button, one with empty street and city has no Map button.
  - `done_chip`: status 3 shows a `Done` chip.
  - `late_night_job_right_day`: page time zone set to `America/Los_Angeles`, job `start` `2027-03-14T04:30:00Z`; it shows under March 13 at `11:30 PM`.
  - `empty_day`: headline `Nothing booked`, line `Jobs come from ServiceMinder.`
  - `not_linked`: `linked:false` shows `An admin needs to link you to your ServiceMinder name before jobs show here.` and no day list.
  - `stale_notice`: `last_ok` three hours ago on a weekday at noon Eastern shows `This copy is more than 2 hours old. Check ServiceMinder for the latest.`; ten minutes ago shows `Updated 10 min ago` and no notice.
  - `home_unchanged`: no element from `smjobs.css` appears on the Home screen.
  - `no_overflow_390`: at 390 wide, `document.documentElement.scrollWidth` equals the viewport width.
- [ ] **Step 2: Run** `BASE=http://127.0.0.1:8821/ node tests/smjobs/smjobs-test.js` with a static server on `HeroHub_v104`. Expected: fails.
- [ ] **Step 3: Build the page** following `js/products.js` for structure (`hqHero` header, `goTo` hook, `hh:signed-in` listener, `rpc` helper that throws on error). All times and days are shown in `America/New_York` with `Intl.DateTimeFormat`, whatever the device zone. Fetch on open and on `visibilitychange` to visible; no realtime. An RPC error shows the standard error state with a `Try Again` button, never a blank page.
- [ ] **Step 4: Run the tests and the esbuild syntax check.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "ServiceMinder jobs: Jobs page for techs behind the pilot gate"`

### Task 6: Jobs page for managers and admins

**Files:**
- Modify: `HeroHub_v104/js/smjobs.js`, `HeroHub_v104/css/smjobs.css`, `tests/smjobs/smjobs-test.js`

**Interfaces:**
- Consumes: `hqSm.me.view === 'all'`, `hub_sm_jobs` "all" view with `look` and `agents[].kind`.

- [ ] **Step 1: Write the failing tests:**
  - `grouped_by_truck`: one card per linked truck name with its jobs in time order and a dollar total that leaves out canceled jobs.
  - `calendar_group`: a job whose only non-person agent has kind `calendar` sits in a group named after that agent, below the trucks, with no dollar total.
  - `needs_a_look`: jobs with a non-empty `look` appear only in a `Needs a Look` card at the top, each with a chip: `no_person` gives `No tech`, `no_truck` gives `No truck`, `unlinked` gives `Not linked`, `unknown_kind` gives `Agent not set up`, `status` gives `Unknown status`.
  - `no_agents_job`: a job with `agents: []` renders under Needs a Look and throws nothing.
  - `canceled_toggle`: status 4 jobs are hidden until `Show Canceled` is pressed, then shown struck through.
  - `day_nav_clamped`: `Back` and `Next` move one day and call `hub_sm_jobs` for that day; both stop at 90 days from today; `Today` returns.
  - `job_sheet`: tapping a row opens `hhSheet` with the full card.
  - `mgr_phone_layout`: at 390 wide the groups stack in one column with no overflow.
- [ ] **Step 2: Run.** Expected: the new cases fail.
- [ ] **Step 3: Build the manager view** in the same file; the group a job belongs to is its first linked truck agent, else its first calendar agent.
- [ ] **Step 4: Run all `smjobs-test.js` cases and the syntax check.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "ServiceMinder jobs: manager view with Needs a Look"`

### Task 7: Device cache, sign-out and the guest demo

**Files:**
- Modify: `HeroHub_v104/js/smjobs.js`, `HeroHub_v104/js/auth.js` (both sign-out paths), `HeroHub_v104/js/demo/demo-client.js`, `tests/smjobs/smjobs-test.js`
- Test: `tests/demo/guard-test.js` (add one case)

**Interfaces:**
- Produces: `window.hqSm.clearCache()`; localStorage key `hh-smjobs:<uid>` holding `{at, jobs}` for today and tomorrow in the "mine" view only.

- [ ] **Step 1: Write the failing tests:** `cache_used_when_offline` (first load succeeds, second `hub_sm_jobs` call errors: today's jobs still render with `Showing the last copy saved on this phone.`), `cache_only_today_tomorrow` (a job three days out is not in storage), `manager_view_not_cached`, `cache_cleared_on_sign_out` (after sign-out no `hh-smjobs:` key remains), `removed_from_list_clears_cache` (`hub_sm_me` flips to `{can:false}` on refresh: key gone, page shows nothing), and in `tests/demo/guard-test.js` `demo_has_no_jobs` (`?demo` and `?demo=tech`: no Jobs item, `hub_sm_me` answered locally with `{can:false}`, no request leaves the page).
- [ ] **Step 2: Run.** Expected: fails.
- [ ] **Step 3: Implement.** The demo client answers `hub_sm_me` with `{can:false}`; no made-up jobs are added to the demo while the pilot is on.
- [ ] **Step 4: Run `smjobs-test.js`, `tests/demo/guard-test.js` and the syntax check.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "ServiceMinder jobs: device cache rules and demo guard"`

### Task 8: ServiceMinder panel in Settings

**Files:**
- Create: `HeroHub_v104/js/smjobs-setup.js`
- Modify: `HeroHub_v104/js/settings.js` (render the section after App Errors when `hqSm.me.can && hqSm.me.admin`), `HeroHub_v104/css/smjobs.css`, `HeroHub_v104/index.html`, `HeroHub_v104/service-worker.js`, `HeroHub_v104/js/smjobs.js` (preview)
- Test: `tests/smjobs/setup-test.js` (Playwright, same harness)

**Interfaces:**
- Consumes: `hub_sm_setup`, `hub_sm_agent_set`, `hub_sm_home_set`, `hub_sm_access_set`, `hqSm.jobsFor(from, to, asUser)`, and `HubDB.client.functions.invoke('hub-sm-sync', { body: { kind: 'manual' } })`.
- Produces: `window.hqSmSetup = { sectionHtml(), bind(rootEl), load() }` used by `settings.js` through its existing `section(id, icon, tone, title, sub, body, head)` helper, with id `sm` and title `ServiceMinder`.

- [ ] **Step 1: Write the failing tests:**
  - `panel_hidden`: not shown for `can:false`, and not shown for a manager with `can:true`.
  - `sync_status`: shows the newest run's time and `Healthy`; a failed newest run shows `Last sync failed` and its error text.
  - `sync_now`: the button is disabled while `running` is true; pressing it invokes the function once with `kind: 'manual'`, then reloads setup; a `{skip:'running'}` reply shows `A sync is already running.`; `{ok:false}` shows `Sync failed: ` plus the message.
  - `agents_sorted_and_counted`: unlinked agents with recent jobs first; headline `2 Agents Need Linking`, `1 Agent Needs Linking`, `Every Agent Is Linked`.
  - `agent_set`: picking kind Truck and a truck calls `hub_sm_agent_set` with `p_kind 'truck'`, that `p_truck` and `p_user null`; kind Calendar disables the link picker and sends both links null.
  - `home_truck`: calls `hub_sm_home_set`; choosing `No home truck` sends `p_agent null`.
  - `access_owner_only`: the `Who Can See ServiceMinder` block renders only when `me.owner`; saving calls `hub_sm_access_set` with the checked user IDs and the `Everyone` switch value.
  - `preview_as`: owner picks a person in `View Jobs As`; the Jobs page opens in the tech layout, calls `hub_sm_jobs` with `p_as`, and shows a banner `Viewing as <name>` with a `Stop` button that returns to the owner's own view.
  - `rpc_error_shown`: an error from any save shows a snack with the message and leaves the control at its old value.
- [ ] **Step 2: Run** `node tests/smjobs/setup-test.js`. Expected: fails.
- [ ] **Step 3: Build the panel.** Selects and switches only, no free text. Row layout as in the mockup's setup sheet.
- [ ] **Step 4: Run both Playwright files and the syntax check.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "ServiceMinder jobs: Settings panel, linking, pilot list and preview"`

### Task 9: Release as an owner-only pilot

**Files:**
- Modify: version strings in `HeroHub_v104/index.html`, `service-worker.js`, `tv.html`, `js/asset-scan.js`; `HeroHub_v104/service-worker.js` asset list
- Create: `docs/release-notes/` entry following the existing files there

- [ ] **Step 1: Seed the pilot.** Ask the user which Hero HQ account is the owner. With `mcp__Supabase__execute_sql` (not a migration file, nothing committed): set `sm_owner` to that account's user ID and insert it into `hub_private.sm_access`. Check `select count(*) from hub_private.sm_access` is 1 and `sm_everyone` is `''`.
- [ ] **Step 2: Run every test:** `tests/smjobs/db-test.sql`, `node tests/smjobs/sm-map-test.mjs`, `node tests/smjobs/sync-check.js`, `node tests/smjobs/smjobs-test.js`, `node tests/smjobs/setup-test.js`, `node tests/demo/guard-test.js`, plus `node tests/demo/demo-test.js` and `node tests/boards/ui-test.js` as regressions for the menu and bottom bar. Expected: all pass.
- [ ] **Step 3: Check the security advisors** with `mcp__Supabase__get_advisors` (security). Expected: no new finding that names a `hub_sm_*` table or function.
- [ ] **Step 4: Check the schedule ran.** After the next 20-minute mark inside working hours, `hub_private.sm_runs` has a new `incremental` row with `ok = true`.
- [ ] **Step 5: Bump the version, list the new files in the service worker, write the release note** (no customer or staff names).
- [ ] **Step 6: Commit and push.** `git commit -m "ServiceMinder jobs: owner-only pilot release"`
- [ ] **Step 7: Hand over to the user** with what he does next in the app: open Settings, link each agent, set home trucks, use View Jobs As to check a tech's view, then add people under Who Can See ServiceMinder.
