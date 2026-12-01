# Uniform Allotment and Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff order uniforms from an admin-approved catalog against a yearly dollar allotment; overages become authorized payroll deductions the admin tracks.

**Architecture:** Four typed Supabase tables plus a one-row settings table, all writes through security-definer RPCs (prices, balances and authorization computed server-side under a per-person lock), images in a private bucket. Two new front-end files: `js/uniforms.js` (staff page) and `js/uniforms-admin.js` (admin tabs), mounted on a new `#uniforms` screen.

**Tech Stack:** Postgres/Supabase (RLS, plpgsql, storage), vanilla JS (`HubDB.client` = supabase-js), MaterialM CSS, Playwright for UI checks.

**Spec:** `HeroHub_v104/docs/superpowers/specs/2026-12-01-uniform-catalog-design.md`

## Global Constraints

- Repos: app `/home/user/hero-hubv2/HeroHub_v104` (branch `claude/materialm-redesign`). Migrations `/home/user/drone-quote-calculator/supabase/migrations` (branch `claude/gifted-tesla-uzxcq3`), applied with `mcp__Supabase__apply_migration` to project `nppnaqupnfxxfbnihcoy`.
- Every security-definer function: `set search_path = ''`, fully qualified names, `revoke all … from public, anon` and grant execute only to `authenticated` where clients call it. `hub_private.*` helpers are not granted to anyone.
- RLS on every new table. Direct `insert/update/delete` on orders and lines is not granted to `authenticated`; only RPCs write them.
- Money is `numeric(10,2)` and shown as `$12.00`. "Year" means the calendar year in `America/New_York`.
- Default allotment $250. Quantity per line 1–10. At most 20 lines per order.
- Authorization wording (built by the server, stored verbatim): `I authorize Window Hero to deduct $<overage> from my paycheck for this uniform order.`
- Notifications only via `hub_private.notify(recipients, kind, title, body, url, ref)`, url `#uniforms`. Kinds: `uniform_order` (to admins), `uniform_update` (to the employee).
- Tests never touch real staff. SQL tests create `@hero-hub.test` users inside a transaction that ends with `raise exception 'ROLLBACK: …'`.
- Version string bumps from `8.32.2-materialm` to `8.33.0-materialm` in `index.html`, `service-worker.js`, `js/asset-scan.js`.
- Push to the preview branch only. Merge to production only after the owner says "merge it".
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_014kkYjJ6VGFAhdij2iHCXHV`.

## Review Focus

1. **Prices change, or an item is hidden, while it sits in someone's cart.** The employee must never authorize an amount different from what they saw. The RPC takes `p_expected_total` and refuses on mismatch with "Prices changed. Review your order." (test in Task 2).
2. **Double-tap on Place order, or two devices at once.** Exactly one order is created or both are correctly split. Per-person advisory lock (Task 2 test: second order sees reduced remaining). The button is disabled while the request is in flight (Task 4 test).
3. **Admin lowers someone's allotment below what they already used.** Remaining shows $0, never negative, and past orders are untouched (Task 2 test).
4. **Order placed late on Dec 31 Eastern time.** It counts toward that year, not the next (Task 2 test on `hub_private.uniform_year`).
5. **Catalog item deleted after it was ordered.** Order history still shows the item name, size and price from snapshots (Task 2 test).

---

### Task 1: Schema, RLS and image bucket

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/migrations/20261202120000_hub_uniforms.sql`
- Test: `/home/user/drone-quote-calculator/supabase/tests/hub_uniforms_test.sql`

**Interfaces:**
- Produces tables:
  - `public.hub_uniform_settings(id boolean pk default true check (id), default_allotment numeric(10,2) not null default 250 check (>= 0), updated_at)`, seeded with one row.
  - `public.hub_uniform_items(id uuid pk default gen_random_uuid(), name text not null check (char_length between 1 and 80), description text not null default '' check (<= 300), image_path text, price numeric(10,2) not null check (>= 0), sizes jsonb not null default '[]'` (array of `{"label": text, "price": numeric|null}`, where `[]` means one size), `active boolean not null default true, sort int not null default 0, created_at, updated_at)`.
  - `public.hub_uniform_allotments(staff_id uuid pk references auth.users on delete cascade, yearly numeric(10,2) null, year_amount numeric(10,2) null, year_amount_year int null, updated_at, updated_by uuid)`.
  - `public.hub_uniform_orders(id uuid pk default gen_random_uuid(), staff_id uuid not null references auth.users, employee text not null, year int not null, status text not null default 'pending' check in ('pending','ordered','delivered','declined','cancelled'), allotment numeric(10,2) not null, total numeric(10,2) not null, allotment_used numeric(10,2) not null, overage numeric(10,2) not null, auth_text text, auth_at timestamptz, note text not null default '', decided_by uuid, decided_at timestamptz, deducted_at timestamptz, deducted_by uuid, deduction_note text not null default '', created_at, updated_at)`. Index on `(staff_id, year)`.
  - `public.hub_uniform_order_lines(id bigint generated always as identity pk, order_id uuid not null references hub_uniform_orders on delete cascade, item_id uuid references hub_uniform_items on delete set null, item_name text not null, size text not null default '', qty int not null check (between 1 and 10), unit_price numeric(10,2) not null, line_total numeric(10,2) not null)`.
  - Bucket `hub-uniform-media`: private, 10 MB, `image/jpeg, image/png, image/webp`.
- RLS (select only, unless stated):
  - settings: staff read, admin update.
  - items: staff read `active`; admins read all and insert/update/delete.
  - allotments: own row or admin read; admin insert/update/delete.
  - orders: own or admin read.
  - lines: read when the parent order is readable.
  - bucket: staff read; admin insert/update/delete.
- Realtime publication: items, orders.

- [ ] **Step 1: Write the failing test.** In `hub_uniforms_test.sql`, write a `do $$ … $$` block that inserts two test users (`u1@hero-hub.test` field tech, `a1@hero-hub.test` admin) into `auth.users` and `hub_staff` (active), seeds one item and one order row as `postgres`, then switches with `set local role authenticated` plus `set_config('request.jwt.claims', …)` and asserts:
  - `rls_items_staff_read_active`: u1 sees 1 active item and 0 after the admin sets `active=false`.
  - `rls_items_staff_cannot_write`: u1 insert into items raises insufficient_privilege / RLS violation.
  - `rls_orders_own_only`: a second field tech `u2` sees 0 of u1's orders, and admin sees all.
  - `rls_orders_no_direct_insert`: u1 `insert into hub_uniform_orders` fails.
  - `rls_allotments_own_or_admin`: u2 sees 0 rows for u1.
  - It ends with `raise exception 'ROLLBACK: uniforms rls ok'`.
- [ ] **Step 2: Run it** with `mcp__Supabase__execute_sql`. Expected: fails with "relation … hub_uniform_items does not exist".
- [ ] **Step 3: Write the migration** with the tables, checks, `hub_stamp`-style `updated_at` triggers, policies, grants, bucket and storage policies above. Apply it with `mcp__Supabase__apply_migration` (name `hub_uniforms`).
- [ ] **Step 4: Run the test again.** Expected: the only error is `ROLLBACK: uniforms rls ok`. Then run `mcp__Supabase__get_advisors` (security). Expected: no new warnings for the `hub_uniform_*` tables.
- [ ] **Step 5: Commit** both files in the calculator repo: `feat(hub): uniform catalog tables and RLS`.

### Task 2: Order, balance and admin RPCs with notifications

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/migrations/20261202130000_hub_uniform_rpcs.sql`
- Modify: `/home/user/drone-quote-calculator/supabase/tests/hub_uniforms_test.sql` (add an RPC block)

**Interfaces:**
- Consumes the Task 1 tables.
- Produces:
  - `hub_private.uniform_year(ts timestamptz) returns int`: year of `ts at time zone 'America/New_York'`.
  - `hub_private.admins(except_user uuid) returns uuid[]`: active `hub_staff` with role `admin`.
  - `public.hub_uniform_balance(p_staff uuid default auth.uid()) returns table(year int, allotment numeric, used numeric, remaining numeric)`. Self or admin, otherwise it raises `not allowed`. The allotment is `year_amount` when `year_amount_year` = this year, else `yearly`, else `default_allotment`. `used` sums `allotment_used` of this year's orders whose status is not `declined` or `cancelled`. `remaining = greatest(allotment - used, 0)`.
  - `public.hub_uniform_order(p_lines jsonb, p_expected_total numeric, p_authorize boolean) returns uuid`. Lines are `[{"item_id": uuid, "size": text, "qty": int}]`. Steps:
    1. Take `pg_advisory_xact_lock(hashtext('hub_uniform:' || auth.uid()))`.
    2. Validate: staff only; 1–20 lines; each item active; the size matches a label (or `''` when sizes is `[]`); qty 1–10.
    3. Price each line from the size price, falling back to the item price.
    4. If the total ≠ `p_expected_total`, raise `Prices changed. Review your order.`
    5. Split: `allotment_used = least(total, remaining)`, `overage = total - allotment_used`.
    6. If overage > 0 and not `p_authorize`, raise `Your order is $<overage> over your uniform allotment. Tick the box to authorize the payroll deduction.`
    7. Insert the order (with `auth_text` and `auth_at` when there is an overage) and its lines.
    8. Notify `hub_private.admins(auth.uid())` with kind `uniform_order`. Title: `Uniform order from <employee>`. Body: lines as `2× Crew tee (L), 1× Hoodie (XL)` + ` · $<total>` + (` · $<overage> payroll deduction` if any), truncated by `notify`.
  - `public.hub_uniform_cancel(p_order uuid) returns void`: the owner only, status `pending` → `cancelled`.
  - `public.hub_uniform_set_status(p_order uuid, p_status text, p_note text default '') returns void`: admin only. Allowed transitions: `pending→ordered|declined`, `ordered→delivered|declined`, `delivered→declined`. Declining is refused when `deducted_at is not null`, with the message `This deduction was already taken. Handle the refund outside the app.` The function sets `decided_by` and `decided_at`, and notifies the employee (unless the employee is the caller) with kind `uniform_update`, title `Uniform order <status>`, body the line summary plus the note.
  - `public.hub_uniform_mark_deducted(p_order uuid, p_note text default '') returns void`: admin only. Requires `overage > 0`, status `ordered|delivered` and `deducted_at is null`. Sets `deducted_at`, `deducted_by` and `deduction_note`.

- [ ] **Step 1: Write the failing tests** (a new `do $$` block in the same file, same rollback pattern; the item is $34, sizes `[{"label":"L"},{"label":"2XL","price":37}]`; u1 allotment set via a `yearly` of 50):
  - `order_within_allotment`: order 1×L with expected total 34 → allotment_used 34, overage 0, auth_text null. The admin has 1 `uniform_order` notification whose body contains `1× ` and `$34.00`.
  - `order_over_needs_auth`: order 1×2XL with expected 37, authorize false → error contains `$21.00 over`. With authorize true → overage 21.00, allotment_used 16.00, and auth_text = `I authorize Window Hero to deduct $21.00 from my paycheck for this uniform order.`
  - `multi_line_order`: one order with lines 2×L + 1×2XL → total 105.00, with 2 rows in lines.
  - `price_changed_refused`: expected total 30 → `Prices changed. Review your order.`
  - `inactive_item_refused`: hide the item, then order → error mentions the item name.
  - `balance_never_negative`: after spending 50, the admin sets yearly 20 → `hub_uniform_balance(u1).remaining = 0`.
  - `year_amount_this_year_only`: `year_amount 125` for this year → allotment 125. With `year_amount_year` = last year → allotment = yearly.
  - `year_boundary`: `hub_private.uniform_year('2026-01-01 04:30+00')` = 2025.
  - `decline_refunds`: decline a pending order → balance `used` drops by its allotment_used, and u1 gets a `uniform_update` notification.
  - `no_decline_after_deduction`: deliver, mark deducted, then decline → `already taken` error.
  - `cancel_own_pending_only`: u2 cancelling u1's order → error. u1 cancelling an `ordered` order → error.
  - `field_tech_cannot_admin`: u1 calling `hub_uniform_set_status` → `not allowed`.
  - `snapshot_survives_delete`: delete the item, then the line still has `item_name` and `unit_price`, with item_id null.
- [ ] **Step 2: Run it.** Expected: it fails because `hub_uniform_order` does not exist.
- [ ] **Step 3: Write and apply the migration** (`hub_uniform_rpcs`) implementing the functions above. Grant execute on the four `public` RPCs and `hub_uniform_balance` to `authenticated`.
- [ ] **Step 4: Run all test blocks.** Expected: each ends only with its `ROLLBACK: … ok` message.
- [ ] **Step 5: Commit**: `feat(hub): uniform order RPCs and notifications`.

### Task 3: Screen shell, navigation, permissions, icon, notification styling

**Files:**
- Modify: `js/auth.js:13-38` (add `'uniforms'` to every `ROLE_TILES` list, and `{id:'uniforms', label:'Uniforms'}` to `ALL_TILES`)
- Modify: `js/layout.js:58` (Apps group: `['operations','uniforms','Uniforms','shirt']` after Time Off). Also `SCREEN_WORDS.uniforms = 'uniform shirt hoodie jacket clothing order allotment'` and a command-palette action "Order uniforms".
- Modify: `js/icons.js` (add a `shirt` icon in the file's existing format, using the Tabler "shirt" outline path)
- Modify: `js/notify.js:225-226` (`uniform_order: 'is-primary'` / icon `shirt`, `uniform_update: 'is-success'` / icon `shirt`)
- Modify: `index.html` (add `<div id="uniforms" class="screen tool-screen">` with a page header "Uniforms", `<div id="uni-root"></div>` and `<div id="uni-admin-root"></div>`; add script tags for `js/uniforms.js` and `js/uniforms-admin.js` with `defer`, and a CSS link for `css/uniforms.css`, all with the version query)
- Create: `css/uniforms.css` (empty shell for Tasks 4–6)
- Test: `/tmp/claude-0/-home-user/192fa0f4-13fb-5ad3-90ce-1e812e5169d9/scratchpad/uniforms/ui-test.js` (Playwright with the HubDB stubs used by earlier tasks, served by `python3 -m http.server 8791` from the app folder)

**Interfaces:**
- Produces the DOM mount points `#uni-root` and `#uni-admin-root`. Shows the screen via `goTo('uniforms')`, which fires the existing screen-change hook. Notifications link to `#uniforms`.

- [ ] **Step 1: Write the failing UI test** `nav_shows_uniforms`. Signed in as a stubbed field tech:
  - the sidebar has a `[data-go="uniforms"]` button with the text "Uniforms";
  - clicking it makes `#uniforms` the active screen.
- [ ] **Step 2: Run** `node …/uniforms/ui-test.js nav`. Expected: FAIL, "no [data-go=uniforms]".
- [ ] **Step 3: Make the edits listed above.**
- [ ] **Step 4: Run again.** Expected: PASS, and the console shows no errors.
- [ ] **Step 5: Commit** in the app repo: `feat: uniforms screen shell and navigation`.

### Task 4: Staff page (balance, catalog, cart, checkout, my orders)

**Files:**
- Create: `js/uniforms.js`
- Modify: `css/uniforms.css`
- Test: `scratchpad/uniforms/ui-test.js` (add cases)

**Interfaces:**
- Consumes: the Task 2 RPCs via `HubDB.client.rpc(...)`; table reads via `HubDB.client.from('hub_uniform_items' | 'hub_uniform_orders').select(...)` (orders with `hub_uniform_order_lines(*)`); images via `HubDB.fileUrl('hub-uniform-media', path)`.
- Produces `window.hqUniforms`:
  - `load(): Promise<void>`
  - `render(): void`
  - `priceFor(item, size): number`
  - `split(total, remaining): {fromAllotment, overage}`, rounded to cents
  - `cart: {add(itemId, size, qty), set(index, qty), remove(index), clear(), lines(): Array<{item_id, size, qty, name, unit}>, total(): number}`
  - `place(authorize: boolean): Promise<string>`, which returns the order id
  - `cancel(orderId): Promise<void>`
  - `fmt(n): string`, formatted as `$1,234.00`
  - `onChange(fn)`, called after reloads, used by Task 6
- Behaviour: the cart persists in `localStorage` key `hh-uniform-cart` (try/catch). The size picker preselects the profile's `shirtSize`/`jacketSize` when the label matches. Realtime updates on items and orders call `load()`.

- [ ] **Step 1: Write failing tests**. Stubs: allotment 250, used 88, items Crew tee $18 (sizes S–2XL) and Hoodie $45 (2XL priced $48).
  - `balance_header`: shows `$250.00 / year` and `$162.00 left`.
  - `cart_multi_line`: adding 2× tee L and 1× hoodie XL makes the cart total `$81.00` and the button read `Place order`.
  - `split_preview_no_overage`: confirm shows `$81.00 from your allotment` and no checkbox.
  - `split_preview_overage`: with remaining 50 and the same cart, confirm shows `$50.00 from your allotment` and `$31.00 payroll deduction`. The Place order button stays disabled until the checkbox labelled `I authorize Window Hero to deduct $31.00 from my paycheck for this uniform order.` is ticked.
  - `rpc_args`: the stub records `hub_uniform_order` called with lines `[{item_id,size:'L',qty:2},{…size:'XL',qty:1}]`, `p_expected_total: 81`, `p_authorize: false`.
  - `double_tap`: two rapid clicks produce exactly 1 RPC call, and the button is disabled while it's pending.
  - `price_changed_message`: the stub RPC errors `Prices changed. Review your order.` → the message is shown, the cart is kept and the catalog is reloaded.
  - `my_orders_list`: shows the order lines summary, the total, a status chip (`Pending`, `Ordered`, `Delivered`, `Declined`, `Cancelled`) and a "Cancel" button only on pending orders.
  - `empty_catalog`: with no items it shows "No uniform items yet. Your manager will add them soon."
  - `split_rounding`: `split(10.005, 10)` → `{fromAllotment:10, overage:0.01}`.
- [ ] **Step 2: Run them.** Expected: FAIL, because `hqUniforms` is undefined.
- [ ] **Step 3: Implement `js/uniforms.js` and its styles.** Use MaterialM cards, chips and buttons (`m-card`, `m-chip`, `btn-primary`), and a confirm dialog styled like the existing `.sa-dialog`. Layout: a balance strip, a responsive grid of item cards (image 4:5, name, price, size select, qty stepper, "Add to order"), a sticky order summary on desktop or bottom sheet on phone, then "My orders".
- [ ] **Step 4: Run all cases at 1300×900 and 390×844.** Expected: PASS, no horizontal scroll at 390px, and no console errors.
- [ ] **Step 5: Commit**: `feat: uniform catalog, cart and ordering for staff`.

### Task 5: Admin catalog editor with mockup upload

**Files:**
- Create: `js/uniforms-admin.js`
- Modify: `css/uniforms.css`
- Test: `scratchpad/uniforms/ui-test.js`

**Interfaces:**
- Consumes: `hqUniforms.load/render/onChange`, `HubDB.upload('hub-uniform-media', path, blob)`, `HubDB.client.from('hub_uniform_items').insert/update/delete`.
- Produces `window.hqUniformAdmin = { render(): void, tab: 'orders'|'catalog'|'deductions'|'allotments' }`. It renders into `#uni-admin-root` only when `authUser.role === 'admin'`, as tabs Orders · Catalog · Deductions · Allotments, below the staff view.
- Image handling: resize in the browser to a max of 1200 px on the long edge, keeping the aspect ratio, saved as JPEG at 0.86 quality. The path is `items/<itemId>/<Date.now()>.jpg`. When an image is replaced, the old file is removed.

- [ ] **Step 1: Write failing tests:**
  - `admin_tabs_visible_only_for_admin`: a field tech sees no `#uni-admin-root` content, and an admin sees 4 tabs.
  - `add_item`: filling name "Crew tee", price 18, sizes `S, M, L, XL, 2XL:21` (a `label:price` override syntax in one text field), and an image file leads to `upload` called once, then an insert with `sizes=[{label:'S',price:null},…,{label:'2XL',price:21}]` and `image_path` set.
  - `hide_and_reorder`: "Hide" sends an update with `active=false`, and the up/down arrows swap `sort` values.
  - `delete_confirms`: "Delete" asks "Delete Crew tee? Past orders keep their details." before removing.
  - `validation`: an empty name or a price below 0 shows an inline error and nothing is saved.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the Catalog tab.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit**: `feat: admin uniform catalog editor`.

### Task 6: Admin orders, deductions, allotments, and profile summary

**Files:**
- Modify: `js/uniforms-admin.js`, `css/uniforms.css`
- Modify: `js/app.js:3570` (in the profile card `extra` list, push `window.hqUniformProfileLine && hqUniformProfileLine(x)` when it returns non-empty)
- Test: `scratchpad/uniforms/ui-test.js`

**Interfaces:**
- Consumes: the `hub_uniform_set_status`, `hub_uniform_mark_deducted` and `hub_uniform_balance` RPCs; `hub_uniform_allotments` and `hub_uniform_settings` (upsert/update); `HubDB.staff()` for names.
- Produces `window.hqUniformProfileLine(profile): string`. It returns HTML `<div><strong>Uniforms:</strong> $162.00 left of $250.00</div>` for your own profile or for admins, and `''` otherwise. Admins also get an "Edit" link that opens the Allotments editor for that person.

- [ ] **Step 1: Write failing tests:**
  - `orders_tab_filters`: the chips All / Pending / Ordered / Delivered / Declined filter the list. Each row shows the employee, date, lines summary, total and overage badge (`$31.00 payroll`).
  - `status_actions`: a pending row offers Ordered and Decline; an ordered row offers Delivered and Decline. Decline asks for an optional note and calls `hub_uniform_set_status(id,'declined',note)`.
  - `decline_hidden_after_deduction`: a row with `deducted_at` set shows no Decline button.
  - `deductions_tab`:
    - "To deduct" lists orders with an overage, status ordered/delivered and not yet deducted, with a total of the amounts at the top.
    - "Upcoming" lists pending orders with an overage.
    - "Mark deducted" (with an optional note) calls the RPC, and the row moves to a collapsed "Deducted" history.
  - `allotments_tab`:
    - The default field (250) saves to settings.
    - Each staff row shows the yearly amount (placeholder "Default"), a "This year only" amount, used and left.
    - Saving a this-year amount writes `year_amount` and `year_amount_year = current year`.
    - Clearing a field writes null.
  - `profile_line_self`: your own profile card shows `Uniforms: $162.00 left of $250.00`, and another person's card shows nothing for a field tech.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the three tabs and `hqUniformProfileLine`.**
- [ ] **Step 4: Run every test, Tasks 3–6, at both viewport sizes, in light and dark mode.** Expected: PASS and no console errors.
- [ ] **Step 5: Commit**: `feat: uniform order handling, payroll deductions and allotments`.

### Task 7: Version bump, end-to-end check against the real database, preview

**Files:**
- Modify: `index.html`, `service-worker.js`, `js/asset-scan.js` (version `8.32.2-materialm` → `8.33.0-materialm`)

- [ ] **Step 1: Bump the version:**

```bash
grep -rl "8.32.2-materialm" index.html service-worker.js js/asset-scan.js | xargs sed -i 's/8.32.2-materialm/8.33.0-materialm/g'
```

Then run `grep -c 8.33.0-materialm index.html`. Expected: ≥ 1.
- [ ] **Step 2: Run the end-to-end check** in one rolled-back SQL transaction, as a `@hero-hub.test` field tech and admin. The sequence is a 3-line order with an overage, then the admin sets ordered, then delivered, then marks it deducted. Assert both `hub_notifications` rows and the final `hub_uniform_balance`. Expected: only `ROLLBACK: e2e ok`.
- [ ] **Step 3: Commit and push both repos** (app to `claude/materialm-redesign`, calculator to `claude/gifted-tesla-uzxcq3`). Wait for the Vercel preview, then curl it. Expected: `8.33.0-materialm` is present.
- [ ] **Step 4: Screenshot and send** the staff page (desktop and phone), the checkout with an overage, and the admin Orders and Deductions tabs, at deviceScaleFactor 2. Then tell the owner the preview is ready. Do not merge until he says "merge it".
