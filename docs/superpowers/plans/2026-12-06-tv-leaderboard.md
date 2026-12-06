# Shop TV Leaderboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A view-only animated points board for the shop TV (`tv.html`), one shared points formula for the TV and the in-app Leaderboard, and the Hero HQ pieces around it: Log a win, points guide, cheers, Shop TV settings and a shout-out switch.

**Architecture:**
- **Database.** Postgres functions do all the scoring. `hub_points()` gives per-person totals. `hub_tv_board(code)` builds the whole TV payload, with no dollar, customer or address fields.
- **TV feed.** A `tv-board` edge function checks the code through that function, signs profile photo URLs and returns the JSON.
- **TV page.** `tv.html` is a standalone page built from the approved mockup that polls the feed every 15 s.
- **Hero HQ.** The app calls `hub_points()` and small manager-only RPCs.

**Tech Stack:**
- Postgres/Supabase: plpgsql, RLS, pgcrypto, storage signed URLs
- Deno edge function
- Vanilla JS and MaterialM CSS
- Playwright tests with the existing HubDB stub harness

**Spec:** `docs/superpowers/specs/2026-12-06-tv-leaderboard-design.md`
**Mockup source:** `/tmp/claude-0/-home-user/192fa0f4-13fb-5ad3-90ce-1e812e5169d9/scratchpad/tv4.src.html`, published at https://claude.ai/artifact/KcSrjdy7GLpH1vMTAE8Mt6. Copy the scratchpad file into `docs/mockups/tv-board-mockup.src.html` in Task 7, step 1, because the scratchpad can be cleared.

## Global Constraints

**Repos and deploy**
- App repo `/home/user/hero-hubv2`, branch `claude/materialm-redesign`, app in `HeroHub_v104/`.
- Migrations and edge functions go in `/home/user/drone-quote-calculator/supabase/` on branch `claude/gifted-tesla-uzxcq3`.
- Apply migrations with `mcp__Supabase__apply_migration` and deploy edge functions with `mcp__Supabase__deploy_edge_function`, both to project `nppnaqupnfxxfbnihcoy`. Additive changes only.

**Access and security**
- Management means `public.hub_is_manager()` (an active admin or manager). Only management can:
  - log wins
  - log touch-ups (existing Callbacks)
  - change TV settings, send TV commands, make TV codes
- Security-definer functions use `set search_path = ''` and fully qualified names, and revoke from public and anon.
  - `hub_points` is granted to `authenticated, service_role`.
  - `hub_tv_board` is granted to `service_role` only.
- No secret or service key in client code or the repo. The edge function uses `SUPABASE_SERVICE_ROLE_KEY`, which Supabase provides. Do not call MCP tools that store secrets.
- Test users are `@hero-hub.test` only. SQL tests run in rolled-back `do $$ … raise exception 'ROLLBACK: ok' $$` blocks. Never sign in as or change real staff.

**Points and periods**
- Points:
  - approved upsell **3**
  - **1 per full $100** of the period's summed approved upsell `amount`, rounded down after summing
  - five-star review **5**
  - asked for by name **5**
  - no touch-ups all week **5**
  - photo or video used **3**
  - customer compliment **2**
- Time zone `America/New_York`.
  - Week: Monday 00:00 to Sunday 23:59.
  - Month: from the 1st.
  - An upsell counts at its approval time, `data->>'decidedAt'` (ms epoch), falling back to `updated_at`.
- Ledger categories in `hub_leaderboard.data->>'category'`: `star5`, `asked`, `photo`, `compliment`.
  - Old manual `upsells`/`revenue` rows with no `source` still count (all-time).
  - Rows with `source = 'upsell'` (written by `hub_private.on_upsell`) are skipped, because `hub_upsells` is the source of truth.
- No touch-ups bonus, per person, for each ended week:
  - they have **≥ 3 distinct dates** with a `hub_pw_logs` row where `type = 'Start'` that week, and
  - their user id is in **no** `hub_callbacks.data->'crew'` whose `jobDate` falls in that week.
  - The bonus is dated Sunday of that week. It is computed on read, never stored.

**What the TV shows**
- **Never on the TV:** dollar amounts, customer names, addresses or phone numbers. The TV payload carries no `amount`, `customer`, `address` or `phone` key at any depth.
- After-hours: business hours are Monday to Saturday, 07:00 to 18:00 ET.
- The week / month view changes only when someone picks; there is no timer.
- Tech of the Month is last month's `hub_points()` total.

**Look and tests**
- Text from users is escaped with `window.hhEsc`.
- Hero HQ blue `#0074BA`. No violet. Inter. Solar icons via `data-hh-icon`.
- Hero HQ screens are checked at:
  - phone 390
  - iPhone Duo folded 453x667 and unfolded about 1000x703
  - iPad 820–1180
  - desktop 1300+
- The TV is checked at 1920x1080 only.
- Version bump `8.75.6-materialm` → `8.76.0-materialm` in `index.html`, `service-worker.js` (including the precache list) and `js/asset-scan.js`. Add `tv.html`, `js/tv.js`, `css/tv.css`, `js/page-points.js` to the build.

**Git**
- Commit trailers:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_014kkYjJ6VGFAhdij2iHCXHV`
- Preview only. Merge happens only when Tim says "merge it".

## Review Focus

1. **Week edges in Eastern time.** An upsell approved Sunday 23:30 ET (Monday 04:30 UTC) belongs to the ending week, and one at Monday 00:05 ET belongs to the new week. Task 2 test `week_edge_et`.
2. **Upsell rejected after approval.** The person's total drops by exactly that upsell's points, with the dollar rounding recomputed on the remaining sum. Task 2 test `rejected_later`.
3. **A callback logged late.** It is logged a week after the job date and takes away that past week's bonus. Someone in two crews loses it once, not twice. Task 2 tests `late_callback` and `two_crews`.
4. **The TV with a wrong or old code, or the network down.**
   - A wrong code gets 401 and no data.
   - After a code rotation, the TV shows "This TV link has expired" instead of stale numbers.
   - A dropped network shows Reconnecting after 45 s.
   - Tests: Task 3 `wrong_code_401`, Task 7 `expired_link` and `reconnecting`.
5. **Payload leaks money or customer data.** This includes a ledger note that contains a dollar figure. Notes are never sent. Task 3 test `no_money_keys` walks the whole JSON.

---

### Task 1: Schema — cheers, TV settings, ledger guard, TV RPCs

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/migrations/20261210000000_hub_tv_board.sql`
- Test: SQL blocks run through `mcp__Supabase__execute_sql`, kept in `/home/user/drone-quote-calculator/supabase/tests/hub_tv_board_schema.sql`

**Interfaces:**
- Produces:
  - **Tables.**
    - `public.hub_cheers (id text pk, data jsonb, created_by uuid, created_by_name text, created_at, updated_at)`. `data = {staff_id, target, ts}`, where `target` is `'upsell:<id>'` or `'win:<id>'`. Unique on `(data->>'staff_id', data->>'target')`.
    - `public.hub_tv (id text pk default 'tv', data jsonb, updated_at)`. `data = {token_hash, mode:'w'|'m', command:{kind,id,at}|null, shout:{staff_id,text,from}|null}`. One row, id `'tv'`.
  - **RPCs:**
    - `public.hub_cheer_toggle(p_target text) returns boolean`: true when now cheered. It refuses a cheer on your own upsell or win.
    - `public.hub_tv_set_mode(p_mode text) returns void`: manager only.
    - `public.hub_tv_command(p_kind text, p_staff_id text default null, p_text text default null) returns void`: manager only.
      - `p_kind` is `'huddle'` or `'shout'`.
      - The text is trimmed and at most 120 characters.
      - It sets `command = {kind, id: gen_random_uuid(), at: now ms}`, and for a shout also sets `shout`.
    - `public.hub_tv_new_code() returns text`: manager only.
      - It returns a new 24-character code from `[A-Za-z0-9]` built with `extensions.gen_random_bytes`.
      - It stores `encode(extensions.digest(code,'sha256'),'hex')` in `token_hash`.

- [ ] **Step 1: Write the failing SQL tests**

  In rolled-back blocks with test users `mgr@hero-hub.test` (manager) and `tech@hero-hub.test` (field):
  - `cheer_roundtrip`: a tech cheers another tech's upsell (true), toggles it again (false), and is refused on their own upsell.
  - `tv_manager_only`:
    - A tech's `hub_tv_set_mode('m')` and `hub_tv_new_code()` raise.
    - A manager's `hub_tv_new_code()` returns a 24-character `[A-Za-z0-9]` code, and `token_hash` equals the sha256 hex of that code.
  - `token_hidden`: `select data->'token_hash' from public.hub_tv` as an authenticated tech returns no rows (RLS).
  - `ledger_manager_insert`: a tech inserting into `hub_leaderboard` is refused, and a manager inserting is allowed.
- [ ] **Step 2: Run the tests and see them fail** with errors like "function public.hub_cheer_toggle does not exist".
- [ ] **Step 3: Write the migration.**
  - RLS on both new tables.
    - Cheers: staff can read; writes go only through the RPC.
    - TV: no client select at all. Managers read mode through the `hub_tv_status()` RPC below.
  - Add `public.hub_tv_status() returns jsonb` (`{mode, has_code}`), manager only.
  - On `hub_leaderboard`, if the insert/delete policy isn't already `hub_is_manager()`, replace it with one that is. Read the current policy first with `pg_policies`.
  - Seed the row `('tv', '{"mode":"w"}')`.
  - Add `hub_cheers` and `hub_tv` to the realtime publication.
- [ ] **Step 4: Apply the migration and run the tests** until each block ends in `ROLLBACK: ok`.
- [ ] **Step 5: Commit** the migration and test file in the drone-quote-calculator repo, then push.

### Task 2: Scoring — `hub_points()` and the TV payload function

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/migrations/20261210010000_hub_points.sql`
- Test: `/home/user/drone-quote-calculator/supabase/tests/hub_points.sql`

**Interfaces:**
- Consumes: the tables from Task 1, plus the existing `hub_upsells`, `hub_leaderboard`, `hub_callbacks`, `hub_pw_logs`, `hub_staff`, `hub_profiles`.
- Produces:
  - `public.hub_points(p_from timestamptz, p_to timestamptz) returns table(staff_id text, name text, upsells int, dollar_pts int, reviews int, asked int, photos int, compliments int, clean_weeks int, total int)`.
    - People with total 0 are left out.
    - It returns no dollar values.
  - `public.hub_week_start(p_at timestamptz) returns timestamptz`: Monday 00:00 ET of that week, as a timestamptz.
  - `public.hub_tv_board(p_code text) returns jsonb`. It returns null when the code's hash doesn't match. Otherwise it returns:

    ```
    { now, mode, command, shout, open: bool (business hours),
      week:  { start, end, people: [P], events: [E], pace: [7 ints], champion_last: {staff_id, total}|null, clean_last: [staff_id] },
      month: { start, end, people: [P], events: [E], pace: [days-in-month ints], label_last: 'November' } }

    P = { staff_id, name, photo_path|null, total, upsells, reviews, by: {upsell, dollar, star5, asked, photo, compliment, clean},
          days: [cumulative total per day of period up to today], streak, best_week, cheers_today }

    E = { ts, staff_id, kind: 'up'|'star5'|'asked'|'photo'|'compliment', points, service|null }   // last 20, newest first
    ```

    - `pace` is the running total of the previous period's winner.
    - `streak` is the number of consecutive work days, ending with the latest work day, that each had at least one approved upsell.
    - `best_week` is the highest weekly total in the previous 26 weeks.
    - `cheers_today` is today's count of cheers on that person's targets.
    - An `up` event's `points` is `3 + floor((before + amount)/100) - floor(before/100)`, where `before` is that person's summed amount earlier in the same week.

- [ ] **Step 1: Write the failing SQL tests**

  Fixtures are test users in rolled-back blocks.
  - `rounding_after_sum`: two $250 approved upsells in one week give 2×3 + 5 = 11 points.
  - `week_edge_et`:
    - an approval at `2026-12-13 23:30 America/New_York` counts in the week starting 2026-12-07;
    - one at `2026-12-14 00:05` counts in the week starting 2026-12-14.
  - `rejected_later`:
    - $650 + $250 approved gives 3+3+9 = 15;
    - setting the $250 to `declined` gives 3+6 = 9.
  - `ledger_kinds`:
    - one each of `star5`, `asked`, `photo`, `compliment` gives 5+5+3+2 = 15;
    - a `source='upsell'` ledger row adds 0;
    - a manual `revenue` row of 300 with no source adds 3.
  - `clean_week`:
    - 3 Start dates and no callback give `clean_weeks = 1` (+5) for an ended week;
    - 2 Start dates give 0;
    - the current, unended week gives 0.
  - `late_callback`: the same fixture, then a callback inserted later with `jobDate` in that week and the user in `crew`, gives 0.
  - `two_crews`: the user is in two callbacks that week; the result is 0 bonus, never negative.
  - `tie_ok`: two people on equal totals are both returned with the same total. Ranking is done in the client.
  - `tv_board_code`:
    - a wrong code returns null;
    - the right code returns `week.people` sorted by total desc;
    - an upsell event has `points` per the formula and `service` set.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Write the migration**, with three helper functions in `hub_private`:
  - `hub_private.points_rows(p_from, p_to)`: a union of upsell rows, ledger rows and clean-week rows, one row per event `(staff_id, ts, kind, pts_raw, amount)`.
  - `hub_private.clean_weeks(p_from, p_to)`: one row per (staff_id, week start) that earned the bonus.
  - `hub_private.tv_people(p_from, p_to)`: builds the `P` objects.

  Then grants as in the Global Constraints.
- [ ] **Step 4: Apply and run the tests** until every block reports `ROLLBACK: ok`. Then check `select count(*) from public.hub_points(now()-interval '7 days', now())` runs in under 200 ms on live data, using `explain analyze`.
- [ ] **Step 5: Commit and push** (drone-quote-calculator).

### Task 3: `tv-board` edge function

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/functions/tv-board/index.ts`
- Test: `/home/user/hero-hubv2/tests/tv/tv-board-check.js` (node; runs against the deployed function)

**Interfaces:**
- Consumes: `public.hub_tv_board(p_code text)` from Task 2.
- Produces: `GET https://nppnaqupnfxxfbnihcoy.supabase.co/functions/v1/tv-board?code=<code>` returns 200 with the `hub_tv_board` JSON. Each `photo_path` is replaced by `photo` (a signed URL from bucket `hub-profile-photos`, `createSignedUrl(path, 3600, { transform: { width: 256, height: 256 } })`). Other responses:
  - wrong or missing code: 401 `{"error":"expired"}`
  - anything else: 500 `{"error":"unavailable"}`
  - CORS `Access-Control-Allow-Origin: *`, GET and OPTIONS only, `Cache-Control: no-store`
  - Deploy with `verify_jwt: false`.

- [ ] **Step 1: Write `tests/tv/tv-board-check.js`.**
  - Inputs: `TV_CODE` and `TV_URL` environment variables.
  - Cases:
    - `wrong_code_401`: `?code=nope` gives 401 with body `{"error":"expired"}`.
    - `ok_shape`: 200, and `week.people` and `month.people` are arrays.
    - `no_money_keys`: walk every object in the response; fail if any key matches `/^(amount|customer|address|phone|note|notes)$/i`, or if any string matches `/\$\s?\d/`.
- [ ] **Step 2: Run it before the function exists**. Expect 404 or a failure on the first case.
- [ ] **Step 3: Write and deploy the function.**
  - It calls the RPC with the service role key through the REST endpoint `/rest/v1/rpc/hub_tv_board`.
  - It signs photos in one `createSignedUrls` call.
  - It never logs the code.
- [ ] **Step 4: Make a test code and run the check.**
  - Make a temporary code with `select public.hub_tv_new_code()` run as the postgres role through `execute_sql`. That is allowed here: `auth.uid()` is null, so add `or current_user = 'postgres'` to the manager check, for setup only.
  - Run `TV_CODE=… node tests/tv/tv-board-check.js`. All three cases should pass.
  - Then make a new code again so the test code is dead.
- [ ] **Step 5: Commit and push** both repos.

### Task 4: Leaderboard page on `hub_points()`, new Log a win, Tech of the Month

**Files:**
- Modify:
  - `HeroHub_v104/js/page-leaderboard.js`: `tally()` and the points legends at lines 4, 13, 91, 106–107, 160, 178–180, 229
  - `HeroHub_v104/js/preload.js`: `lbAddEntry` at lines 54–100
  - `HeroHub_v104/index.html`: the `#lb-cat` options, lines 2081–2086
  - `HeroHub_v104/js/tech-month.js`
  - `HeroHub_v104/js/mob-dash.js`: the leaderboard read at line 96
- Test: `tests/leaderboard/leaderboard-test.js`, with new cases added

**Interfaces:**
- Consumes: `HubDB.client.rpc('hub_points', { p_from, p_to })` (Task 2).
- Produces:
  - `window.hqPoints(from: Date, to: Date) => Promise<Array<{staff_id, name, upsells, dollar_pts, reviews, asked, photos, compliments, clean_weeks, total}>>`, in `page-leaderboard.js`.
  - `window.hqPointKinds`: an ordered array of `[key, label, points, colorVar]`:

    ```
    [['upsell','Approved upsell',3],['dollar','Every $100 of upsell work',1],['star5','Five-star review',5],
     ['asked','Asked for by name',5],['clean','No touch-ups all week',5],['photo','Photo or video used',3],['compliment','Customer compliment',2]]
    ```

    Task 5 and Task 7 reuse this.

- [ ] **Step 1: Write the failing UI tests.**
  - Stub `rpc('hub_points')` in the HubDB stub with fixed rows.
  - `lb_totals_from_rpc`: the podium and list show the RPC totals.
  - `log_win_choices`: as a manager, the category select's option values are exactly `star5, asked, photo, compliment`, and there are no `upsells`, `revenue` or `jobs` options.
  - `log_win_undo`: saving inserts one `hub_leaderboard` row with `{category, value:1, staff_id, employee, date, ts, note}`, and Undo on the snackbar deletes it.
  - `field_cannot_log`: a field user sees no Log a win button.
  - `legend_six_ways`: the "How points work" legend lists the six ways from `hqPointKinds`, with upsell and dollar merged into one line "Approved upsell 3 + 1 per $100".
  - `tom_from_points`: Tech of the Month is the person with the top `hub_points` total for last month.
- [ ] **Step 2: Run** `BASE=http://127.0.0.1:8801/ node tests/leaderboard/leaderboard-test.js`. The new cases fail.
- [ ] **Step 3: Implement.**
  - Replace the ledger `tally()` with `hqPoints()`.
  - Log a win becomes a person picker plus a category and an optional note (up to 200 characters). The value is always 1.
  - Use the M3 sheet and snackbar from `js/m3.js`.
  - Copy for empty states: "Points come from approved upsells, five-star reviews, customers asking for you, clean weeks, photos and compliments."
- [ ] **Step 4: Run the tests until they pass.** Then screenshot phone 390, Duo 453x667 and 1000x703, and desktop 1440 into `tests/leaderboard/shots/`.
- [ ] **Step 5: Commit.**

### Task 5: Points guide page (`#points`)

**Files:**
- Create: `HeroHub_v104/js/page-points.js`
- Modify:
  - `HeroHub_v104/index.html`: add the `#points` screen and the script tag
  - `HeroHub_v104/js/auth.js`: add `points` to every role's page list
  - `HeroHub_v104/js/page-leaderboard.js`: the legend gets a "How points work" link to `#points`
- Test: `tests/leaderboard/points-guide-test.js`

**Interfaces:**
- Consumes: `window.hqPointKinds` (Task 4).
- Produces: route `#points`. The TV QR code links to `https://hero-hub-window-hero-rdu1.vercel.app/#points`.

- [ ] **Step 1: Write the failing test** `guide_cards`. At 390 and at Duo 453x667, `#points` shows:
  - The heading "How to earn points".
  - Six cards in this order, with these badges:
    - "Approved upsell" with badge "3 + $"
    - "Asked for by name" 5
    - "Five-star review" 5
    - "No touch-ups all week" 5
    - "Photo or video used" 3
    - "Customer compliment" 2
  - The example text containing "9 points" and "14 points".
  - A "See my stats" button that navigates to `#leaderboard`.
  - No horizontal scroll.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Build the page.** Copy the card text verbatim from the mockup's `RULES` array in `tv4.src.html` (search `const RULES`) and its example and fine-print lines. Use the light MaterialM card style.
- [ ] **Step 4: Run it until it passes,** and take screenshots.
- [ ] **Step 5: Commit.**

### Task 6: Cheers, Shop TV settings, shout-out to TV

**Files:**
- Create: `HeroHub_v104/js/shop-tv.js`
- Modify:
  - `HeroHub_v104/js/page-leaderboard.js`: a heart button on recent entries
  - `HeroHub_v104/js/ui.js`: a heart on `hub_leaderboard` activity rows, near line 163
  - `HeroHub_v104/js/shoutout.js`: the switch
  - `HeroHub_v104/index.html`: the Settings section and the script tag
- Test: `tests/leaderboard/shop-tv-test.js`

**Interfaces:**
- Consumes: from Task 1, `rpc('hub_cheer_toggle',{p_target})`, `rpc('hub_tv_set_mode',{p_mode})`, `rpc('hub_tv_command',{p_kind,p_staff_id,p_text})`, `rpc('hub_tv_new_code')`, `rpc('hub_tv_status')`.
- Produces: `window.hqCheer(target: string) => Promise<boolean>`.

- [ ] **Step 1: Write the failing tests.**
  - `cheer_toggle`: tapping the heart calls `hub_cheer_toggle('upsell:up-1')` and the count goes 0→1→0. There's no heart on the viewer's own entries.
  - `tv_settings_manager_only`: a field user has no Shop TV section. A manager sees:
    - a Week | Month switch, which calls `hub_tv_set_mode`
    - a **Start huddle** button, which calls `hub_tv_command('huddle')`
    - **Send a shout-out**, a person and text up to 120 characters, which calls `hub_tv_command('shout', id, text)`
    - **Make a new code**, which asks first ("The TV will stop showing the board until you open the new link on it."), then shows the link `https://hero-hub-window-hero-rdu1.vercel.app/tv.html#<code>` with a QR code and Copy
  - `shoutout_to_tv`: the existing shout-out sheet shows a "Show on the shop TV" switch for managers only. When it's on, saving also calls `hub_tv_command('shout', …)`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** The QR uses the qrcode-generator already used by the mockup (cdnjs 1.4.4) or the app's existing QR helper if there is one; check `grep -rn qrcode js/` first. The code is shown once and never stored in the client.
- [ ] **Step 4: Run the tests until they pass.** Take screenshots at 390, the Duo sizes and 1440.
- [ ] **Step 5: Commit.**

### Task 7: The TV page

**Files:**
- Create:
  - `HeroHub_v104/tv.html`
  - `HeroHub_v104/js/tv.js`
  - `HeroHub_v104/css/tv.css`
  - `docs/mockups/tv-board-mockup.src.html` (a copy of the mockup)
- Modify:
  - `HeroHub_v104/_tools/build.js`: copy and minify the three new files
  - `HeroHub_v104/vercel.json`: `/tv.html` gets `Cache-Control: no-cache` and no `X-Frame-Options` change
- Test: `tests/tv/tv-page-test.js` (Playwright, 1920x1080, with `tv-board` responses served by `page.route`)

**Interfaces:**
- Consumes: the `tv-board` response from Task 3; `window.hqPointKinds` labels are copied into `tv.js`, which does not load the app.
- Produces: `tv.html#<code>`.

- [ ] **Step 1: Copy the mockup** into `docs/mockups/tv-board-mockup.src.html`. Write the failing tests. Each test feeds fixture JSON.
  - `renders_board`:
    - the podium shows the top 3 by total;
    - the chase shows ranks 4–8;
    - tied totals show "T-n";
    - the page text contains no `$`.
  - `new_event_flies`: the second poll has one more `up` event for person X. A `.fly` chip with `+points` appears, and X's total updates.
  - `overtake_card`: the second poll swaps ranks 4 and 5, and the `#ovt.on` card shows "A passes B".
  - `no_overlap`: while any `.ov.on` or `#ovt.on` is showing, no `.fly:not(.gone)` exists. Sample every 300 ms for 10 s.
  - `mode_from_server`:
    - `mode:'m'` shows "December race";
    - the remote's ArrowLeft/ArrowRight change only the local view;
    - nothing switches on a timer (wait 30 s).
  - `huddle_command`: a new `command.id` with kind `huddle` plays the 3-step huddle. The same id on the next poll does not replay it.
  - `shout_command`: a new `command.id` with kind `shout` shows the full-screen shout-out with `shout.text` and that person's name, for 6.5 s.
  - `cheers_rise`: a rise in `cheers_today` for a person shows hearts on their card, and the ticker line "got N cheers from the crew".
  - `huddle_daily`: the first poll after 07:00 on a new day plays the huddle once. The date is stored in `localStorage`, `tvHuddle`.
  - `expired_link`: a 401 shows the full-screen "This TV link has expired. Ask a manager for the new link." There's no board.
  - `reconnecting`: after a good poll, failing polls for more than 45 s show the amber Live tag "Reconnecting" and "Showing results from <time>". The next good poll clears it.
  - `after_hours`: `open:false` shows the after-hours screen.
  - `monday_fresh`: on Monday, when `week.events` is empty, the "New week. The board is open." screen shows, with `champion_last` and `clean_last`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Build `tv.js` and `tv.css` from the mockup.**
  - Keep its markup, CSS and motion, but drop its demo buttons and notes.
  - Replace the sample data and `bump()` with polling:
    - fetch every 15 s;
    - diff the new events against the last-seen `ts`;
    - queue them;
    - play them one at a time through the existing moment gate (`quiet()`).
  - Keep the photos `<img>` with the mockup's grade.
  - QR codes link to `#leaderboard` and `#points`.
  - Low-power mode: if the median frame time is over 25 ms for 10 s, add `.lite` to `<html>`. `.lite` stops the ambient blobs and the chart line draw.
- [ ] **Step 4: Run the tests until they pass.** Take a 1920x1080 screenshot of each state into `tests/tv/shots/`.
- [ ] **Step 5: Commit.**

### Task 8: Version, preview, and device setup notes

**Files:**
- Modify:
  - `HeroHub_v104/index.html`
  - `HeroHub_v104/service-worker.js`
  - `HeroHub_v104/js/asset-scan.js`
  - `docs/release-notes/` (new file `8.76.0.md`)

- [ ] **Step 1: Bump the version** to `8.76.0-materialm` and add the new files to the precache list (not `tv.html`, which always loads fresh).
- [ ] **Step 2: Run every test suite touched** (leaderboard, points guide, shop TV, TV page, `tv-board-check`). Then run `npm run build` in `HeroHub_v104`.
- [ ] **Step 3: Write the release note.** It covers:
  - the Streamer setup from the spec's Hardware and setup section, verbatim;
  - how a manager makes the TV code and opens it on the TV;
  - a request to add a profile photo for every tech.
- [ ] **Step 4: Commit and push** the preview. Report the preview link. After "merge it", follow the merge flow, then the 8-hour soak on the Streamer is Tim's step.
