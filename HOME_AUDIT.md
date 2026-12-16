# HOME_AUDIT.md: Home dashboard surface, read-only audit

Repo FragsTC/Hero-HubV2, `main` at `a004feb` (v8.76.110), app folder `HeroHub_v104/`. Audited 2026-12-16. No repo files were changed.

Scope: `js/dashboard.js` (355 lines), `js/dash-desk.js` (434), `js/mob-dash.js` (741), `js/today.js` (313), `js/weather-card.js` (194), `js/online-now.js` (109), and the Home blocks of `js/app.js` (4,301). Cross-checked against `js/preload.js`, `js/hub-db.js`, `js/outbox.js`, `js/notify.js`, `js/fieldops.js` and the Home markup in `index.html` (lines 275 to 494).

Method: code search plus reading each hit. Some table names are built at runtime, so treat this as close to complete, not guaranteed. The Step 1 demo-mode tests (`supabaseHits`) will catch anything missed.

---

## 0. Findings that change the plan

1. **`#truck` and `#eq` are not deep links.** No code reads them from the URL. They are only DOM ids (`#eq-who`, `#eq-q` and so on). The real deep links are `#asset=TAG`, `#points`, `#type=recovery`, `#boards?item=ID`, the notification routes `#<screen>` and `#<screen>:<id>` (for example `#truckinspect:maint`), and `/tv#CODE`. Section 5 has the full list.
2. **Home must keep reading three tables through `HubDB.getMap`, not through the Supabase client directly.** `js/outbox.js` wraps `HubDB.getMap` for `hub_pw_logs`, `hub_truck_inspections` and `hub_asset_events` and merges in saves that are still waiting to send. Home's Today card and trucks-out banner use those three. A React hook that reads them with `client.from()` would hide a tech's offline Start My Day or inspection until it syncs.
3. **The "Online now" sheet probably opens a blank screen.** `online-now.js:49` calls `goTo('chat')`, but the screen id is `teamchat`, and nothing maps `chat` to it. For non-admins `goTo` quietly blocks the call, since `chat` isn't in anyone's tiles. For admins it hides every screen and shows nothing. I haven't checked this in a browser. If it's confirmed, fix it in React (route to `teamchat`).
4. **Home only reaches `hqPointKinds` indirectly.** It reads points through `window.hqPoints` and `window.hqPointRange` (`preload.js`, RPC `hub_points`). The point values are also hard-coded in the live database function `hub_private.points_rows`. Its migration file isn't in `docs/migrations/`, so the live database holds the only copy.
5. **Three Home files write to `hub_user_prefs`.** `dashboard.js`, `dash-desk.js` and `mob-dash.js` each do their own read-then-upsert of the whole `data` object, under different keys (`dash`, `tiles`, `mdash`). Two writes at the same moment can overwrite each other. In React, one prefs hook should own that row.

---

## Step 0 constraint: how the legacy scripts run

Checked across `js/`, `index.html`, `tv.html` and `service-worker.js`. Step 0 (Vite + PWA) must not change any of this.

| Finding | Detail | What Step 0 must do |
|---|---|---|
| Exact deferred load order | `index.html` has 90 script tags: 85 classic scripts with `defer`, 1 `type="module"` (`js/timeoff.js`) and 4 inline. Files wrap each other's globals (`goTo` 15 times in 12 files, `hhAfterSignIn` in 20 files, `assetRenderAll`), so the order decides what runs | Keep every legacy script as a plain deferred global script, in the same order. Do not convert them to ES modules and do not bundle them together |
| Global functions | `app.js` alone has 246 top-level functions that are global today (`auth.js` 36, `preload.js` 53, `timeoff.js` 131) | Same: module scope would hide them |
| Global inline handlers | 214 `onclick`-style attributes in `index.html` plus about 224 built inside JS strings (438+). They call functions by global name (`goHome()`, `annOpenComposer()`) | Same: the names must stay on `window` |
| Bare `DOMContentLoaded` | 66 listeners in 45 files. 45 check `document.readyState` first. 21 are bare and only fire if registered before the page finishes parsing: 11 in `app.js` (including the Home refresh timers at 3336 and weather start at 3968), one each in `auth.js`, `layout.js`, `m3.js`, `ui.js`, `timeoff.js`, `fieldops.js`, `team-admin.js`, `page-announcements.js`, `hq-pagefade.js`, `demo-client.js` | Legacy scripts must still execute before `DOMContentLoaded` (that is what `defer` guarantees). Never load them later or asynchronously |
| `importScripts` | Not used. The service worker is one file. The only match is inside the vendored Supabase bundle | Nothing to carry over |
| `document.write` | One use, `app.js:1336`, into a popup window for a tool's QR code (fallback when the label screen is not loaded). Never on the main document | Nothing to carry over |
| Dynamic script loading | Only `js/lazy.js:41-48`. It adds script tags for Boards, Forms, Digest, Reports, Pricing, Bids, Leaderboard and On-Time on first open, by path plus `?v=<version>`, and can read a script's text from the service worker cache (`caches.match` on the same URL) when there is no signal. No `eval`, `new Function` or `import()` | The built files must keep their paths (`js/boards.js` and so on) and the service worker must keep caching them under the `?v=` URL |
| Version strings | The version (`8.76.110-materialm`) is in `index.html` (175 places), `tv.html`, `service-worker.js` (`CACHE_NAME`) and `js/asset-scan.js`. The service worker compares its cache name with `HERO HUB BUILD VERSION` in the page | Keep the comment in the built HTML and keep `CACHE_NAME` in step with it |

React code is the exception: it is new, lives in `src/`, and is the only part Vite bundles as modules.

---

## 1. Supabase tables and views

"HubDB" means the call goes through the `HubDB` helpers (shared read cache, record shape, and the outbox overlay where it applies). "Direct" means `HubDB.client.from()` or `.rpc()`. None of these read a view.

### Home files

| File:line | Table | Op | Columns / filter / args | Path |
|---|---|---|---|---|
| dashboard.js:280 | hub_content | upsert (put) | id `dash.default.<role>`, `{ body: JSON layout }` | HubDB.put |
| dashboard.js:292 | hub_user_prefs | select | `data` where `user_id = me` (maybeSingle) | Direct |
| dashboard.js:295 | hub_user_prefs | upsert | `{ user_id, data (data.dash), updated_at }` onConflict user_id | Direct |
| dashboard.js:305 | hub_content | select | `id, data` where id like `dash.default.%` | Direct |
| dashboard.js:307 | hub_user_prefs | select | `data` where `user_id = me` | Direct |
| dash-desk.js:34 | hub_checks | select | `amount, remind_on, created_by` where `status = 'out'` | Direct |
| dash-desk.js:43 | hub_equipment_requests | select | `status, assignee` where `status = 'waiting'` | Direct |
| dash-desk.js:54 | hub_boards | select | `id, name, archived` | Direct |
| dash-desk.js:55 | hub_board_columns | select | `id, board_id, builtin, type, settings, pos` | Direct |
| dash-desk.js:56 | hub_board_groups | select | `id, name, board_id` | Direct |
| dash-desk.js:57 | hub_board_items | select | `id, board_id, group_id, title, vals, done_at, updated_at` where `done_at is null`, limit 3000 | Direct |
| dash-desk.js:58 | hub_staff | select | `user_id, display_name` | Direct |
| dash-desk.js:122 | hub_user_prefs | select | `data` (reads `data.tiles`) | Direct |
| dash-desk.js:134, 137 | hub_user_prefs | select + upsert | writes `data.tiles` | Direct |
| dash-desk.js:270 | hub_content | select | `data` where `id = 'dash.priority'` | Direct |
| mob-dash.js:84 | hub_calendar_events | select | all records | HubDB.list |
| mob-dash.js:97, 110 | hub_upsells | select | `id, data, created_by, created_at`, newest first, limit 1000 | Direct |
| mob-dash.js:120 | hub_boards | select | `id, name, archived` | Direct |
| mob-dash.js:121 | hub_board_columns | select | `id, board_id, builtin, type, settings, pos` | Direct |
| mob-dash.js:122 | hub_board_items | select | open items (`done_at is null`), limit 3000 | Direct |
| mob-dash.js:123 | hub_board_items | select | items done since Monday (`done_at >= mon`), limit 1000 | Direct |
| mob-dash.js:540, 543 | hub_user_prefs | select + upsert | writes `data.mdash` | Direct |
| mob-dash.js:551 | hub_user_prefs | select | `data` | Direct |
| today.js:82 | hub_time_off_requests | select | `id, status, data` where `status = 'approved'` (managers' full view) | Direct |
| today.js:86 | hub_staff | select | through `HubDB.staffDirectory()` | HubDB |
| today.js:87 | hub_asset_events | select | all records | HubDB.getMap (outbox overlay) |
| today.js:90 | hub_pw_logs | select | all records | HubDB.getMap (outbox overlay) |
| today.js:91 | hub_truck_inspections | select | all records | HubDB.getMap (outbox overlay) |
| weather-card.js | none | | Draws from app.js weather state | |
| online-now.js | none | | Reads Team Chat presence (section 2) | |

### Home code in app.js

| app.js line | Table | Op | Notes | Path |
|---|---|---|---|---|
| 1487 to 1495 (`hh51FetchJsonCached`) | any table passed in | select | Reads a whole table once per TTL, for the dashboards | HubDB.getMap |
| 3214 (employeeDashboardLoad) | hub_asset_events | select | via hh51FetchJsonCached, 30 s TTL | HubDB.getMap (outbox overlay) |
| 3232 | hub_truck_inspections | select | via hh51FetchJsonCached, 30 s TTL. Trucks-out banner | HubDB.getMap (outbox overlay) |
| 3315 | hub_asset_events | select | Hero feed, newest 20 | HubDB.getMap (outbox overlay) |
| 4258 to 4294 (`hhV18*`) | hub_recognition | select / upsert | Shout-out list and the Hero Club shout count | HubDB.getMap / put |

### Read through other screens' globals (not Home's own calls)

| Global | Owner | Tables / RPC behind it |
|---|---|---|
| hqChecks.rows(), .reload() | checks.js | hub_checks |
| hqEquip.rows() | equip-requests.js | hub_equipment_requests |
| hqRecentQuotes() | calc.js | hub_res_quotes, quotes |
| hqProducts.homeCard() | products.js | hub_products |
| hqPoints(from, to) | preload.js | rpc hub_points |
| annItems, hhAnnUnread() | preload.js / page-announcements.js | hub_announcements |
| whTimeOffStats(), hh54RenderManagerCommandCenter | timeoff.js | hub_time_off_requests, hub_time_off_balances, hub_sick_days |
| empProfileData | app.js (profiles block) | hub_profiles |
| hhMyTruck, HQField, fdToolsStatus | page-truck.js, field-data.js, field-tools.js | hub_pw_logs, hub_asset_events |
| Widgets drawn by other files | company-calendar.js, shoutout.js, upsells.js, fieldops.js | hub_calendar_events, hub_calendar_settings, hub_meetings, hub_recognition, hub_upsells, hub_products, hub_pw_logs |
| Dashboard hub preview (PR #162, not on main) | hq-hub.js | hub_sm_jobs |

---

## 2. RPCs, Realtime and presence

### RPCs called from Home

| RPC | File:line | Args | Purpose |
|---|---|---|---|
| hub_dash_priority_set | dash-desk.js:367 | `{ p_body: JSON }` | Saves the shared High priority settings ("Saved for everyone") |
| hub_check_receive | mob-dash.js:703 (undo 707) | `{ p_id }`, undo `{ p_id, p_undo: true }` | Marks checks received from the phone Home, with Undo |
| hub_team_time_off | mob-dash.js:85; today.js:83 | `{ p_from, p_to }` | Who is off this week / today, without names or reasons the viewer may not see |
| hub_upsell_goal | mob-dash.js:86 | `{ p_month: 'YYYY-MM' }` | Monthly upsell goal ring |
| hub_points | preload.js (hqPoints), called from mob-dash.js:96 and :269 | `{ p_from, p_to }` | Points this month, best first |

From widgets drawn by other files: hub_upsell_status, hub_upsell_log, hub_upsell_delete, hub_upsell_goal_save (upsells.js), and hub_meeting_set_color (company-calendar.js).

### Realtime (postgres_changes), all through HubDB.subscribe

| File:line | Tables | What it does |
|---|---|---|
| today.js:287 to 290 | hub_time_off_requests, hub_asset_events, hub_pw_logs, hub_truck_inspections | Redraws the Today and Team today cards (debounced) |
| company-calendar.js | hub_calendar_events, hub_calendar_settings | Calendar card |
| fieldops.js, ui.js | hub_pw_logs, hub_truck_inspections | My Day card and Activity feed |

`HubDB.subscribe` keeps one shared channel per table, and only tables in `LIVE_TABLES` (hub-db.js) actually stream. dashboard.js, dash-desk.js and mob-dash.js don't subscribe. They refresh when someone calls `employeeDashboardLoad`, through the `hhAfterSignIn` chain, or on their own timers.

### Presence (Online now)

- **Owner:** Team Chat in app.js. Line 2077 opens channel `hub-chat-presence` with `presence.key = authUser.uid` and tracks `{ name: tcUser }` once it reports SUBSCRIBED (2080).
- **Sync:** `tcPresenceSync` (2020) and `tcOnlineRefresh` (2026) add people right away but keep someone listed for 60 seconds after they drop (`TC_ONLINE_GRACE`), so the dots don't blink. `tcRenderOnline` (2009) fires the DOM event `hq-online`.
- **Home side:** online-now.js reads `window.tcOnlineList()` on each `hq-online` event and draws the overlapping faces, the green dots, the phone sheet and the desktop pop-over (`#hq-on-top`, `#hq-on-pop` next to `#m-bell-top`). Tapping a person calls `goTo('chat')` and then `_tcSetCh('dm-<uid>')` (see finding 3).
- **Startup dependency:** presence only starts when chat starts (`hhChatBackground` → `tcJoin` → `tcStartPolling`, called from `hhAfterSignIn` 800 ms after sign-in). For a React Home to show who's online, the shell has to start presence on its own (a `usePresence` hook on `hub-chat-presence`), or keep calling `hhChatBackground`.
- **Other chat channel:** `hub-chat-db` (app.js 2042) streams hub_messages, hub_message_reactions, hub_direct_messages and hub_chat_pins. It belongs to Team Chat only. Home reads it only indirectly, through the unread badge in `hubUpdateChatBadge`.

---

## 3. HQOutbox and offline paths

- Outbox tables (outbox.js:28): `hub_truck_inspections`, `hub_pw_logs`, `hub_asset_events`. Insert-only: `hub_form_submissions`. Buckets: asset and form uploads.
- **Home's own files write nothing through the outbox.** Their writes are `hub_user_prefs` and `hub_content` upserts and the RPCs above. Those fail outright with no signal and are never queued.
- **Home reads through the outbox overlay:** today.js:87, 90 and 91, plus app.js `hh51FetchJsonCached` for hub_asset_events and hub_truck_inspections. When the network fails, `getMap` returns the last good copy plus any saves waiting to send (outbox.js:203 to 213). That is why the Today card, trucks out and tools out stay right offline.
- **Offline writes started from Home:** the My Day card buttons (`#fo-dash-start`, `#fo-dash-end`, drawn by fieldops.js) open Start My Day / End Day. Those save `hub_pw_logs` through `HubDB.put`, which queues them offline. fieldops.js:618 uses `HQOutbox.queuedSince` to show "saved, will send". The top-bar "N waiting to send" control is layout.js:931 (`HQOutbox.paint`).
- **Sync hooks:** the outbox sends on the `online` event, when the app opens, when it comes back to the front, and every 30 seconds while anything is waiting. Home has no hooks of its own.
- **React rule:** read the three outbox tables through `HubDB.getMap`, not `client.from()`, and send any Start/End Day writes through `HubDB.put`.

---

## 4. window.* globals used by Home code

92 `window.*` names are read or written by Home code. Most-used ones first in each group.

### A. Candidate ES modules (pure data or helpers, no screen)

| Global | Defined in | Proposed module |
|---|---|---|
| hqPoints, hqPointRange (hqPointKinds indirectly) | preload.js | `src/lib/points.js` (+ `src/constants/pointKinds.js`) |
| hqDayLabel | preload.js | `src/lib/dates.js` |
| hqTitleCase | title-case.js | `src/lib/text.js` |
| hhIcon | icons.js | `src/components/Icon.jsx` (+ `src/icons/solar.js`) |
| hqEmpty | icons.js | `src/components/EmptyState.jsx` |
| hqHelp | hq-ui.js | `src/components/HelpHint.jsx` |
| hh36WeatherIconName, wh541WeatherCode, hqWeatherFromNws, hhWeatherFetchState, hhWeatherNextTry | app.js, weather-nws.js | `src/lib/weather.js` + `useWeather()` |
| TEAM_MEMBERS | timeoff.js | Replace with `useStaff()` |

### B. Shell bridge candidates (shared state and services; React provides them and keeps the window name in sync for old screens)

| Global | Defined in | Bridge |
|---|---|---|
| authUser, currentUser (+ hhStableCurrentUser) | auth.js, app.js | `AuthContext` / `useAuth()`. Keep window.authUser read-only, set by the context |
| HubDB | hub-db.js (wrapped by outbox.js) | `src/lib/hubdb.js` exports the same object. window.HubDB points at it |
| HQOutbox | outbox.js | Import as is |
| hhAfterSignIn | app.js, wrapped by 20 files | Shell fires one `hq:signed-in` event. Keep a stub for old screens |
| goTo, hubSwitchTab | app.js, wrapped 15× in 12 files | Router `navigate()`. Keep a `goTo` bridge that maps old screen ids to routes |
| hhSheet, hhSnack, pwShowToast | m3.js, app.js / outbox.js / ui.js | UI kit (Sheet, Snackbar provider). Keep window names pointing at the React versions |
| hhNotify, hhNavCount, hhNavDeskCount, hhLayoutTick, hhAccountMenu | notify.js, layout.js | Shell (top bar, nav badges) |
| annItems, hhAnnUnread | preload.js | `useAnnouncements()` |
| tcOnlineList, _tcSetCh (+ `hq-online` event) | app.js chat | `usePresence()`. Open a DM through a chat bridge until Chat moves |
| tcMessages, tcLastSeen, tcCurrentChannel, TC_CHANNELS_REF, tcDmList, tcGroupList, tcProjectList, tcChatVisible, tcUser, hhChatBackground | app.js chat | Only `hubUpdateChatBadge` uses these. Replace with a `useChatUnread()` count, or leave in Chat |
| hqChecks, hqEquip, hqBoards, hqProducts, hqRecentQuotes | checks.js, equip-requests.js, boards.js, products.js, calc.js | Data hooks (`useChecks`, `useEquipRequests`, `useBoardItems`, `useProducts`, `useRecentQuotes`) that read the tables directly, so Home doesn't depend on those screens being loaded |
| whTimeOffStats, hhStartTimeOff, TEAM_MEMBERS | timeoff.js | `useTimeOff()` |
| hhMyTruck, HQField, fdToolsStatus, assetBuildInventory, assetLatestData, assetToday | page-truck.js, field-data.js, field-tools.js, app.js | `useMyTruck()`, `useTools()` (through HubDB.getMap for the outbox) |
| empProfileData, empProfileLoad | app.js profiles block | `useProfiles()` |
| hqTodayData, hqTruckWeek | today.js | `useToday()` |

### C. Legacy DOM / screen hooks (go away with the React Home; ⚠ means other files call them, so a temporary stub is needed)

| Global | Set by | Called from outside Home? |
|---|---|---|
| employeeDashboardLoad | app.js:3198, wrapped by mob-dash.js:735 | ⚠ timeoff.js:34, ui.js:326, preload.js:252, app.js:2998, auth.js:261, 462. Stub fires `hq:home-refresh` |
| hh54RenderManagerCommandCenter | timeoff.js:1597 | ⚠ timeoff.js, app.js:4241. Same event |
| hhUpdateTeamToday | ui.js:292 | ⚠ timeoff.js:36, 83; ui.js:291 (`hq:today` event). Same event |
| hqMobDash | mob-dash.js | ⚠ online-now.js. Remove with Home |
| hqDashDesk | dash-desk.js | dashboard.js only |
| hqTodayRender | today.js | today.js only |
| hqWeatherCard, hqOnline | weather-card.js, online-now.js | ⚠ mob-dash.js (both). Remove with Home |
| hhDashAdd, hhDashEdit, hhDashReset, hhDashSaveDefault | dashboard.js | ⚠ inline `onclick` in index.html Home markup. Remove with markup |
| hh541LoadOperationsWeather, hh541ToggleWeatherExplain, hh41Open/Close/SaveWeatherZip/UseDeviceWeatherLocation, hh23UpdateWeatherSnapshot, hh36RenderForecast | app.js weather block | ⚠ auth.js:262, app.js:4242, weather-card.js, inline onclick. Move into `useWeather()` + Weather settings sheet |
| hhApplyManagerOverview, hhIsManagerRole, hhFillDashIcons | app.js | ⚠ fieldops.js, layout.js (hhFillDashIcons). Remove with Home |
| hh576PwaSafariParityRefresh | app.js:4227 | Home only. iOS PWA dashboard refresh guard, not needed in React |
| foOpenMyDay, foRenderMyDayCard | fieldops.js | Actions Home calls. Keep as action bridges until My Day moves |
| hqCalcOpen, hhShoutOpen, hhShoutRenderDash, hhShoutIdForName, hhShoutSave, showManagerEntry, assetTab | calc.js, shoutout.js, timeoff.js, app.js | Action bridges until those screens move |
| hhSkeletonClear | ui.js | Replaced by React loading state |

---

## 5. Deep links and DOM ids

### Hash and URL handlers (all must keep working)

| Link | Handled in | What it does |
|---|---|---|
| `#asset=TAG` (QR stickers; made in app.js:1332, asset-labels.js:34, asset-scan.js:97) | fieldops.js:735 to 760 (`hashTag`, `handleQr`); saved to sessionStorage `hh-pending-asset` until sign-in, then the hash is cleared | Opens check-out / return for that tool |
| `#points` (shop TV QR) | page-points.js:89; notify.js ROUTE after sign-in | Opens How to earn points |
| `#type=recovery` | auth.js:482 + `PASSWORD_RECOVERY` event | Set-password panel. Supabase `detectSessionInUrl` must stay on |
| `#boards?item=ID` | boards.js:2955, lazy.js:147, notify.js ROUTE | Opens a board item |
| `#<screen>` and `#<screen>:<id>` for timeoff, teamchat, announcements, truckinspect, assets, pwlog, profiles, heroclub, home, reports, leaderboard, points, uniforms, boards, digest, checks, touchups, bids, products, upsells | notify.js:15 to 23 (`ROUTE`, `pendingRoute`, opened after sign-in) | Push notification taps, for example `#truckinspect:maint` |
| `/tv` and `/tv#CODE` | vercel.json rewrite; tv.js:1769, 1782 | TV pairing code. Separate page |
| `?demo` | hub-db.js:13, demo-boot.js | Demo mode. Fails closed if demo files are missing |
| sessionStorage `hq-screen` | index.html:8 inline script, polish.js:88 | Refresh reopens the last screen. Skipped when a hash is present |
| `#truck`, `#eq` | none | Not deep links (finding 1) |

React Router in hash mode will own `#/...`. The links above aren't shaped like `#/path`, so the router needs a pre-router step that checks for these patterns first (or an `<InitialHashRedirect>` that turns `#points` into the route and `#asset=TAG` into the tool flow) before falling back to normal routing.

### Home DOM

Home markup is `index.html` lines 275 to 494 (`<div id="home" class="screen command-center-home">`), with 65 ids. The main containers, by widget:

`#hq-prio-card` / `#hq-prio-list` (dash-desk), `#fo-myday-card` / `#fo-dash-start` / `#fo-dash-end` (fieldops), `#hq-shoutouts` / `#hh-rec-list` (shoutout, app.js), `#hq-upsell-card` / `#hq-upq-list` (upsells), `#hq-today-card` / `#hq-today-list` (today), `#hq-cal-card` (company-calendar), `#hq-quotes-card` / `#hq-quotes-list` (calc), `#ops-weather-card` (weather), `#hh-manager-overview` (app.js + timeoff), `#hh-v23-cert-alerts`, `#hh-v23-hero-feed`, `#hh-v23-my-assets`, `#maintenance-alerts`, `#action-required`, `#employee-dashboard`, `#ed-greeting`, `#fo-oos-banner`, plus `.ed-grid`, `.hh75-action-cards`, `.hh-v35-alerts-row`, `.hh-v23-secondary-grid` (dashboard.js widget selectors, lines 9 to 28).

**Ids Home code expects outside the Home markup** (created at runtime or shared with the shell): `hq-team-card`, `hq-team-body`, `hq-team-sub`, `hq-today-week`, `hq-insp-week`, `hq-desk-head`, `hq-desk-hello`, `hq-desk-sub`, `hq-glance-tiles`, `hq-glance-edit`, `hq-dash-bar`, `hq-dash-sheet`, `m-widgets`, `recent-activity`, `hh-v23-attention-list`, `eq-home` (all made by Home JS); `hub-clock`, `hub-date`, `hub-greeting`, `home-chat-badge` (legacy, app.js 1579 to 1665); `ow-*` weather explain panel ids; shell ids `m-bell-top`, `m-menu-btn`, `m-search-pill`, `hq-on-top`, `hq-on-pop`; screen ids `login`, `teamchat`.

**CSS and tests that depend on these ids:** css/dashboard*, css/mob-dash*, css/dash-desk*, plus Playwright specs in `tests/dashboard`, `tests/mobdash`, `tests/demo` (`sweep-test.js`, `ops-test.js`) and `tests/nav`. Those specs will need rewriting for the React Home.

---

## 6. app.js split map

| Lines | Block | Owner |
|---|---|---|
| 10 to 20 | `hhGetBgColor` | Shared (theme background; used by goTo) |
| 22 to 74 | `hubSwitchTab`, `hubApplyRoleTabs` | Shared nav / Home (role tabs, 'home' opens dashboard) |
| 75 to 126 | `goTo`, `goHome` (base router + tile access check) | **Shared routing**. Replaced by the router + `RequireTile` |
| 127 to 443 | Touch-up calculator, PW log (`pw*`), `pwShowToast` (408) | Other screens (`pwShowToast` is shared UI) |
| 444 to 784 | Hero Club plans / calculator (`hc*`, `selectPlan`…) | Other screen |
| 785 to 1476 | Assets (`asset*`, `sa*`), incl. `assetBuildInventory`, `assetToday`, `assetTab`, QR link builder (1332) | Other screen. Home reads `assetBuildInventory`, `assetToday`, `assetTab` |
| 1477 to 1484, 1497 to 1565 | Admin dashboard (`adminDash*`, `adminDashboardLoad`) | Admin screen |
| **1485 to 1496** | `hh51FetchJsonCached`, `hh51ResetDashCache` | **Home** (shared cache; also used by admin) |
| 1566 to 1577 | `fixVH` (Safari viewport) | Shared shell |
| **1578 to 1619** | `hubClock`, `hhStableCurrentUser`, `hhStableCurrentName`, `hubGreeting` | **Home** (`hhStableCurrentUser` also used by chat) |
| 1620 to 1632 | Ripple on tile tap | Shared UI |
| 1633 to 1665 | `hubUpdateChatBadge` + 3 s interval | **Shared**: reads chat state, paints nav badge and Home's legacy `#home-chat-badge` |
| 1666 to 1675 | Init (touch-up calc, default dates) | Other screens |
| **1676 to 2949** | Team Chat IIFE: channels, DMs, groups, projects, reads/pins, messages, reactions, typing, presence (2009 to 2040, 2077), `hub-chat-db` realtime (2042), `tcJoin`, its own `goTo` wrapper (2929), `hhChatBackground` (2942) | **Team Chat only**. Home uses `tcOnlineList`, `_tcSetCh`, `hhChatBackground` and the badge globals |
| 2952 to 3003 | Asset maintenance + `assetRenderAll` wrapper that calls `employeeDashboardLoad` (2998) | Assets → Home refresh hook |
| **3004 to 3197** | `whTimeAgo`, milestones (`hh572*`), `hh23Dash*`, certs, weather snapshot/forecast helpers (`hh36*`), `hh23RenderDashboardOps`, `hhIsManagerRole`, `hhApplyManagerOverview`, `hhFillDashIcons` | **Home** (`whTimeAgo` shared) |
| **3198 to 3334** | `employeeDashboardLoad` | **Home** |
| 3352 to 3595 | Truck inspection (`truck*`, `field*`) | Other screen |
| 3596 to 3654 | `hh50ShowLogin`, `hh50ShowHub`, `hh50Boot` | Shared shell / auth |
| 3655 to 3677 | Team Chat layout | Team Chat only |
| **3678 to 3973** | Operations weather (`hh541*`, open-meteo, bigdatacloud, NWS via weather-nws.js; localStorage `wh-ops-weather-*`) | **Home** (weather) |
| **3974 to 4043** | Weather settings (`hh41*`, zippopotam zip lookup) | **Home** (weather) |
| 4044 to 4109 | 5.5.1a Team Chat repair (goTo wrapper, identity overlay) | Team Chat only |
| 4110 to 4208 | Employee profiles (`empProfile*`, `empStaffRemove`) | Profiles screen (Home reads `empProfileData`) |
| **4209 to 4256** | iOS PWA/Safari dashboard parity guard (`hh576PwaSafariParityRefresh`) | **Home** (drop in React) |
| 4257 to 4294 | Recognition / shout outs (`hhV18*`, hub_recognition) | Shared: Home shout-out list and Hero Club |
| 4295 to 4301 | `window.hhAfterSignIn` (chat background, announcements, time off, profiles, recognition) | **Shared shell startup** |

About 750 lines of app.js are Home-only (bold rows), about 1,300 are Team Chat-only, and the rest belong to other screens or the shared shell.

---

## What Step 1 needs before Home is rebuilt (summary)

1. `src/lib/hubdb.js`: one HubDB (outbox-wrapped) shared by React and window.HubDB.
2. `AuthContext` with read-only window.authUser kept in step.
3. A pre-router hash step for `#asset=`, `#points`, `#type=recovery`, `#boards?item=`, the notify routes and `?demo`.
4. One `hq:home-refresh` event behind stubs for `employeeDashboardLoad`, `hh54RenderManagerCommandCenter` and `hhUpdateTeamToday`.
5. `hq:signed-in` event plus the old `hhAfterSignIn` chain kept for unconverted screens.
6. Data hooks for prefs (one owner of `hub_user_prefs`), checks, equipment, boards, upsells, time off, today/trucks/tools (HubDB.getMap), points, announcements, quotes, products, profiles, weather and presence.
7. Action bridges: `foOpenMyDay`, `hqCalcOpen`, `hhShoutOpen`, `showManagerEntry`, `assetTab`, open DM (`_tcSetCh`).
8. UI kit: Icon, Sheet, Snackbar, EmptyState, HelpHint.
9. Demo client coverage for every table and RPC in sections 1 and 2 (check hub_sm_jobs if the new Home uses it).
