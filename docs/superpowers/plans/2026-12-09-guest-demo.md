# Guest Demo Mode (`?demo`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `<app host>/?demo` opens the real Hero HQ as a made-up location, "Window Hero Demo", running entirely on in-browser fake data, with zero contact with the live Supabase project.

**Architecture:** A tiny boot script, loaded right after `js/vendor/supabase.min.js` and before `js/config.js`, does nothing unless the URL has `demo`. In demo mode it swaps `window.supabase.createClient` for a fake client backed by an in-memory store, replaces `localStorage`/`sessionStorage` with in-memory copies, removes `indexedDB`, and blocks network calls to non-allowed hosts. `js/hub-db.js` and every page then run unchanged on top of the fake client. Sample data comes from per-area seed files that each also register the rpc handlers for their area.

**Tech Stack:** Vanilla JS (no build), Playwright for tests (already installed), Node for the pure-JS client test.

**Spec:** `docs/superpowers/specs/2026-12-09-guest-demo-design.md`

## Global Constraints

- Demo mode must never contact `nppnaqupnfxxfbnihcoy.supabase.co`, through any path: auth, reads, writes, realtime, edge functions or storage. A leak fails even if the page looks right.
- Normal use (no `demo` in the URL) must be unchanged: the boot script returns on its first line.
- Fake names only. Reuse the Shop TV demo crew in `HeroHub_v104/js/tv.js` (`DEMO_RAW`, line ~1342). Never use real staff names; also never reuse the names in tests/touchups (Dylan Harris, Ryan Sheridan, Tim Cook).
- Location name: "Window Hero Demo".
- Banner copy, exactly: `Demo: sample data. Nothing you do here is saved.`
- Server-only actions show the snack `Not available in the demo`.
- All dates are generated relative to today.
- DESIGN.md look, Hero HQ blue `#0074BA`, no violet, Title Case for headings, buttons, tabs and menus.
- Every new file is listed in `HeroHub_v104/service-worker.js`. Bump the version everywhere (index.html, service-worker.js, tv.html, js/asset-scan.js) to the next number after whatever main has.
- Syntax-check every JS file: from `HeroHub_v104`, run `npx esbuild <file> --log-level=error >/dev/null`.
- The Duo side dock and bottom nav must not be covered.

## Review Focus

1. **Real storage leaking into or out of demo.** A visitor who later opens the real app in the same browser must not see demo data. Demo must not read their real `hero-hub-auth` session or cached profiles. Pinned by `storage_isolated` (Task 1).
2. **A page calling a Supabase builder method the fake lacks** (`.filter`, `.match`, `.textSearch`, `.csv`, and so on). It should get an empty result plus a warning, not a crash. Pinned by `unknown_method_is_safe` (Task 1).
3. **Week and month edges.** On a Monday or the 1st of a month, "this week" and "this month" must still show activity on the leaderboard, upsells and checks. Pinned by `seed_fills_this_week` (Task 2).
4. **Banner overlap** with the top bar, bottom nav or Duo dock at 390, 453x667, 1000x703 (right inset 84) and 1440. Pinned by `banner_clear` (Task 3).
5. **A write that should show up live** (an announcement, a board item, a cheer) only appears after a manual reload. Fake realtime must fire listeners on local writes. Pinned by `local_write_is_live` (Task 1).

---

### Task 1: Demo boot, fake client and network guard

**Files:**
- Create: `HeroHub_v104/js/demo/demo-boot.js`
- Create: `HeroHub_v104/js/demo/demo-client.js`
- Modify: `HeroHub_v104/index.html`. Add two `defer` script tags right after `js/vendor/supabase.min.js` (line ~54), in this order: `demo-boot.js`, then `demo-client.js`.
- Test: `tests/demo/client-test.js` (Node, no browser)

**Interfaces:**
- Produces `window.HQDemo`, present only in demo mode:
  - `HQDemo.active: true`
  - `HQDemo.persona: 'manager' | 'tech'`, from `?demo` or `?demo=tech`
  - `HQDemo.store: { [table]: Row[] }`
  - `HQDemo.seeders: Array<(ctx) => void>`
  - `HQDemo.rpcs: { [name]: (args, ctx) => any }`
  - `HQDemo.blocked: string[]`
  - `HQDemo.unavailable(what?: string): void` shows the snack via `pwShowToast` if present, else `hhNotice`.
  - `HQDemo.emit(table, eventType, newRow, oldRow)`
- Produces `HQDemo.makeClient(store, me) -> fakeClient` with this surface, matching how `js/hub-db.js` and pages call Supabase:
  - **`from(t)`** builder:
    - Reads: `select(cols, {count, head})`.
    - Writes: `insert`, `update`, `upsert(rows, {onConflict})`, `delete`.
    - Filters: `eq`, `neq`, `in`, `gt`, `gte`, `lt`, `lte`, `is`, `not(col, op, val)`, `like`, `ilike`, `contains`, and `or('a.eq.x,b.is.null')`. Columns may be `data->>key`.
    - Shaping: `order(col, {ascending})`, `limit`, `range`, `single`, `maybeSingle`.
    - It is thenable and resolves `{data, error, count}`.
    - Unknown methods return the builder and `console.warn` once. Build it with a `Proxy`.
  - **Rows:** inserts fill `id` (uuid), `created_at` (now, ISO), `created_by` (`me.user_id`) and `created_by_name`.
  - **`rpc(name, args)`** resolves `{data: HQDemo.rpcs[name](args, ctx)}`. An unknown name resolves `{data: null, error: {message: 'Not available in the demo'}}` and calls `HQDemo.unavailable()`.
  - **`auth`:**
    - `getSession()` returns `{data: {session: {user: {id: me.user_id, email: me.email}}}}`.
    - `getUser()` returns the same user.
    - `onAuthStateChange(cb)` calls `cb('SIGNED_IN', session)` on a microtask and returns `{data: {subscription: {unsubscribe(){}}}}`.
    - `signInWithPassword` succeeds.
    - `signOut()` reloads to `location.pathname + '?demo'`.
    - `updateUser` and `resetPasswordForEmail` return `{error: {message: 'Not available in the demo'}}`.
  - **Realtime:** `channel(n).on('postgres_changes', {table}, fn).subscribe()` registers `fn`. Every fake write calls it with `{eventType, new, old, table}`. `removeChannel` is a no-op.
  - **Storage:**
    - `storage.from(b).upload` returns an unavailable error.
    - `createSignedUrl` and `getPublicUrl` return a 1x1 transparent `data:` URL.
  - **Functions:** `functions.invoke` returns `{error: {message: 'Not available in the demo'}}`.
- `ctx` passed to rpcs and seeders is `{store, me, staff, rnd, day(n) -> 'YYYY-MM-DD', iso(n, hour?) -> ISO string, pick(arr), id()}`.

- [ ] **Step 1: Write the failing test.** Make `demo-client.js` loadable in Node: wrap it in `(function(root){...})(typeof window !== 'undefined' ? window : globalThis)` and have it attach `root.HQDemo` when absent. Cases, each asserting with `assert`:
  - `select_filters`: rows A/B/C in `hub_checks` with `data.status` set to open/received/open. `from('hub_checks').select('*').eq('data->>status','open').order('created_at',{ascending:false})` returns 2 rows, newest first.
  - `insert_fills_fields`: `insert({data:{x:1}}).select().single()` returns a row with `id`, `created_at` and `created_by === me.user_id`.
  - `unknown_method_is_safe`: `from('hub_checks').textSearch('a','b').select('*')` resolves `{error: null}` with an array.
  - `rpc_unknown`: `rpc('nope')` resolves `error.message === 'Not available in the demo'`.
  - `local_write_is_live`: a channel listener on `hub_announcements` is called once after `insert`, with `eventType: 'INSERT'`.
  - `maybe_single_empty`: `.eq('id','zzz').maybeSingle()` returns `{data: null, error: null}`.
  - `count_head`: `select('*', {count:'exact', head:true})` returns `count === 3` and `data === null`.
- [ ] **Step 2: Run it and confirm it fails.** `node tests/demo/client-test.js`. Expected: FAIL, because `HQDemo.makeClient` is not a function.
- [ ] **Step 3: Implement `demo-client.js`** with the surface above.
- [ ] **Step 4: Implement `demo-boot.js`.**
  - First line: `if(!/[?&]demo(?:[=&]|$)/.test(location.search)) return;` inside an IIFE.
  - Then:
    - Replace `localStorage` and `sessionStorage` with in-memory `Storage`-like objects (`getItem`, `setItem`, `removeItem`, `clear`, `key`, `length`) via `Object.defineProperty(window, name, {value, configurable: true})`.
    - Set `indexedDB` to `undefined` the same way.
    - Wrap `fetch`, `XMLHttpRequest.prototype.open`, `WebSocket`, `EventSource` and `navigator.sendBeacon`.
  - Allowed hosts: same origin, `api.weather.gov`, `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `fonts.googleapis.com`, `fonts.gstatic.com`.
  - Anything else is pushed to `HQDemo.blocked`, logged with `console.warn('Hero HQ demo: blocked ' + url)`, and rejected (fetch rejects with `TypeError('Blocked in the demo')`).
  - Then set `window.supabase.createClient = function(){ return HQDemo.makeClient(HQDemo.store, HQDemo.me) }`.
  - `HQDemo.store` is built lazily on the first `createClient` call by running every `HQDemo.seeders` entry.
- [ ] **Step 5: Add the `storage_isolated` case to the browser smoke test** in `tests/demo/demo-test.js`. Run it at desktop only for now, using the same server and `chromium` pattern as `tests/touchups/touchups-test.js`.
  1. Open `/` (no demo) and set `localStorage['hero-hub-auth'] = 'REAL'`.
  2. Open `/?demo` in the same context.
  3. Assert `page.evaluate(() => localStorage.getItem('hero-hub-auth')) === null`.
  4. Run `localStorage.setItem('x','demo')` in the demo page.
  5. Reopen `/` and assert `localStorage.getItem('x') === null` and `localStorage.getItem('hero-hub-auth') === 'REAL'`.
- [ ] **Step 6: Run `node tests/demo/client-test.js`, then the browser case.** Expected: all PASS.
- [ ] **Step 7: Commit.** `git add` the demo JS files, `index.html` and `tests/demo`, then `git commit -m "Demo mode: boot, fake Supabase client, storage and network guard"`.

### Task 2: Sample company core (people and helpers)

**Files:**
- Create: `HeroHub_v104/js/demo/demo-seed.js`. Load it after `demo-client.js` and before the area seed files.
- Test: `tests/demo/client-test.js` (add cases)

**Interfaces:**
- Consumes `HQDemo.seeders` and `ctx` from Task 1.
- Produces:
  - The first seeder, which fills `hub_staff` with 12 people as `{user_id, email, display_name, role, active: true, created_at, title}`. Emails are `@demo.hero-hub.test`.
  - Roles:
    - 1 `admin` (the manager persona; title "Manager"; a name not in `DEMO_RAW`)
    - 1 `manager`
    - 1 `sales`
    - 9 `field` taken from `DEMO_RAW`
  - `HQDemo.me` is the admin when the persona is `manager`, and the first `field` person when it is `tech`.
  - `ctx.staff` (array), `ctx.techs` (the field people), `ctx.manager`.
  - A seeded RNG, `rnd()`, using a fixed seed so every reload looks the same.
  - `hub_profiles` for each person (`name`, `staffId`, `hireDate`, `role`, `truck`, `skills`, `homeVisibility: 'show'`).
  - `hub_user_prefs` for `me`.
  - `hub_staff_signins` and `hub_points` rpcs.
  - A `HQDemo.seedFor(dateOverride)` test hook.

- [ ] **Step 1: Write the failing tests.**
  - `seed_people`: `HQDemo.seedFor(new Date())` gives 12 `hub_staff` rows, exactly 1 admin, and no `display_name` matching `/Dylan Harris|Ryan Sheridan|Tim Cook/`.
  - `seed_fills_this_week`: once Tasks 4–9 exist, the same assertion runs against a Monday and the 1st of a month. Write it now with `seedFor(new Date(2027, 1, 1))`. Assert that at least one `hub_leaderboard`/`hub_upsells`/`hub_checks` row is dated on or after that Monday, skipping tables that are still empty. Tasks 4–9 make it bite.
- [ ] **Step 2: Run it and confirm it fails.** `node tests/demo/client-test.js seed_people` fails because `seedFor` is not a function.
- [ ] **Step 3: Implement `demo-seed.js`.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `Demo mode: sample crew and seed helpers`.

### Task 3: Banner, persona switch and page guards

**Files:**
- Create: `HeroHub_v104/js/demo/demo-ui.js` and `HeroHub_v104/css/demo.css`, loaded only when `HQDemo` exists. `demo-boot.js` injects the `<link>`, and `demo-ui.js` is a normal `defer` tag that returns early.
- Modify: `HeroHub_v104/js/calc.js`. When `window.HQDemo`, render a card ("The Pricing Calculator Isn't Part of the Demo") instead of the calculator iframe.
- Test: `tests/demo/demo-test.js`

**Interfaces:**
- Consumes `HQDemo.persona` and `HQDemo.unavailable`.
- Produces `#hq-demo-banner`. It contains:
  - the banner copy
  - a button, "View as Tech" or "View as Manager", that navigates to `?demo=tech` or `?demo` (a reload, so state resets)
  - a link, "Shop TV", to `tv.html?demo`, opening in a new tab
- Sign-in screen: in demo mode it never shows. `auth.js` already signs in through `getSession`; verify this.
- Sign Out becomes "Exit Demo" and reloads to `?demo`.

- [ ] **Step 1: Write the failing test `banner_clear`.** For each viewport (390x844, 453x667, 1000x703 with `--hh-safe-right: 84px` set the same way the existing Duo tests do, and 1440x900), at `/?demo`:
  - `#hq-demo-banner` is visible.
  - Its text includes the exact banner copy.
  - Its rect does not intersect the bottom nav, the Duo dock or the top bar, using the same selectors the existing mobdash and nav tests use.
- [ ] **Step 2: Run it and confirm it fails.** `BASE=http://127.0.0.1:8821/ node tests/demo/demo-test.js banner_clear` fails because there is no `#hq-demo-banner`.
- [ ] **Step 3: Implement `demo-ui.js`, `demo.css` and the `calc.js` guard.**
- [ ] **Step 4: Add `persona_switch`.** Click "View as Tech" and assert the URL search is `?demo=tech`, the phone dashboard shows "Start My Day" at 390, and the banner button now reads "View as Manager".
- [ ] **Step 5: Run both cases.** Expected: PASS. Look at the 390 and 1000x703 screenshots once.
- [ ] **Step 6: Commit** with the message `Demo mode: banner, persona switch, page guards`.

### Tasks 4–9: Area seeds (parallel, one subagent each)

Each task creates one file, `HeroHub_v104/js/demo/seed-<area>.js`. Each file:
- pushes one seeder onto `HQDemo.seeders`
- registers its area's `HQDemo.rpcs`
- is loaded after `demo-seed.js`

**For each table, read the page code that reads it** (grep for the table name in `HeroHub_v104/js`) and write rows of the exact shape those readers expect. For `data` tables, the row is `{id, data: {...}, created_by, created_by_name, created_at}`.

Volume target: about a month of history dated with `ctx.day(-n)`. Include some items dated this week and today, a few open, overdue and pending items, and every status each page has a chip for.

Rpc handlers return the shape their callers read (grep `rpc('<name>'`) and also mutate `ctx.store`, so the page shows the change.

Each task adds one browser case to `tests/demo/demo-test.js`, named after the area. At 1440, it opens each page in the area at `/?demo` (via `goTo('<page id>')`) and asserts:
- no `pageerror`
- no console line matching `/Hero HQ: .* failed|Hero HQ demo: blocked/`
- the page's main list or grid has at least one item (choose the selector from the page code)
- no text matching `/Couldn.t|Not signed in|Try again/`

Run each case: it fails before the seed file exists and passes after. Commit per task.

| Task | File | Tables | Rpcs | Pages |
|---|---|---|---|---|
| 4 | `seed-people.js` | `hub_leaderboard`, `hub_recognition`, `hub_cheers`, `hub_pw_logs`, `hub_profile_private`, `hub_announcements`, `hub_announcement_receipts`, `hub_calendar_events`, `hub_content` | — | leaderboard, points, heroclub, profiles, announcements, calendar, pwlog, digest |
| 5 | `seed-boards.js` | `hub_boards`, `hub_board_groups`, `hub_board_columns`, `hub_board_items`, `hub_board_comments`, `hub_board_activity` | every `hub_board_*` | boards |
| 6 | `seed-money.js` | `hub_checks`, `hub_check_settings`, `hub_callbacks`, `hub_touchup_problems`, `hub_upsells`, `hub_products`, `hub_bids`, `hub_res_quotes` | `hub_check_receive`, `hub_touchup_problem_save`/`_delete`, every `hub_upsell_*`, `hub_dash_priority_set` | checks, touchups, touchup, upsells, products, bids, reports |
| 7 | `seed-ops.js` | `hub_time_off_requests`, `hub_time_off_balances`, `hub_truck_inspections`, `hub_truck_repairs`, `hub_truck_maintenance`, `hub_asset_events`, `hub_equipment_requests`, `hub_stock`, `hub_stock_moves`, `hub_form_templates`, `hub_form_submissions` | `hub_team_time_off` | timeoff, truckinspect, assets, forms, myday |
| 8 | `seed-uniforms.js` | `hub_uniform_items`, `hub_uniform_orders`, `hub_uniform_settings`, `hub_uniform_allotments` | every `hub_uniform_*` | uniforms |
| 9 | `seed-chat.js` | `hub_messages`, `hub_message_reactions`, `hub_direct_messages`, `hub_group_messages`, `hub_chat_groups`, `hub_chat_group_members`, `hub_chat_pins`, `hub_chat_reads`, `hub_chat_projects`, `hub_chat_project_members`, `hub_notifications` | `hub_chat_mark_read`, `hub_dm_mark_read`, `hub_group_*`, `hub_project_save`, `hub_project_team`; `hub_push_subscribe` and `hub_delete_staff` call `HQDemo.unavailable()` | teamchat, dashboard (notification bell), admin |

Task 4 also owns making `seed_fills_this_week` pass for `hub_leaderboard`. Task 6 owns it for `hub_upsells` and `hub_checks`.

### Task 10: Whole-app sweep, wiring and version

**Files:**
- Modify: `HeroHub_v104/service-worker.js` (list every `js/demo/*.js` and `css/demo.css`, and bump the version).
- Modify: `HeroHub_v104/index.html`, `HeroHub_v104/tv.html` and `HeroHub_v104/js/asset-scan.js` (version only).
- Test: `tests/demo/demo-test.js`, case `sweep`

- [ ] **Step 1: Write the `sweep` case.**
  - For persona manager at 1440x900 and 390x844, and persona tech at 390x844 and 453x667, open the app with `?demo` (or `?demo=tech`).
  - Call `goTo(id)` for every page id that persona's `ROLE_TILES` entry lists (`HeroHub_v104/js/auth.js`, line 14). Wait 1.2s on each and screenshot to `tests/demo/shots/`.
  - Assert all of these:
    - (a) zero requests to any `*.supabase.co` or `drone-quote-calculator` host, recorded with `context.on('request')` across all frames
    - (b) no `pageerror`
    - (c) the banner is visible on every page
    - (d) `HQDemo.blocked` contains no supabase URL
  - Also add `reload_resets`:
    1. Add an announcement through the UI.
    2. Assert it shows.
    3. Reload.
    4. Assert it is gone.
  - Also add `normal_unchanged`: at `/` (no demo), assert `window.HQDemo === undefined` and that `window.supabase.createClient` is the vendor function (it has no `__demo` marker).
- [ ] **Step 2: Run `sweep`.** Fix every failure in the owning seed file or in `demo-client.js`. A missing rpc goes in the area file; a missing builder method goes in the client. Repeat until PASS.
- [ ] **Step 3: Run the existing suites that touch shared files,** to confirm normal use is unchanged: `tests/boards`, `tests/touchups`, `tests/checks`, `tests/dashboard`, `tests/mobdash`. Expected: the same pass/fail list as on main. The known older failures are "Start my day" in mobdash, manager_week/field/empty in dashboard, and the TV `#sub` cases.
- [ ] **Step 4: Bump the version and update the service worker list.** Syntax-check every changed JS file with esbuild.
- [ ] **Step 5: Look at the sweep screenshots.** Fix anything that looks broken or empty. Re-run `sweep`.
- [ ] **Step 6: Commit and push** `claude/materialm-redesign`. Do not merge until the owner says "merge".
