# Product upsells with truck stock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Products with stock counted per place (shop, trucks), sold through the existing upsell form, with morning top-up, low alerts, and an office Service Minder list.

**Architecture:** Supabase tables + security definer RPCs own every count change (one movement row per change, never below zero). js/upsells.js gains product lines and routes status changes through an RPC. A new js/products.js page holds products, stock, moves and the Service Minder list, plus a Home top-up card.

**Tech Stack:** Supabase Postgres (project nppnaqupnfxxfbnihcoy), vanilla JS PWA (HeroHub_v104), Playwright for screenshots.

**Spec:** docs/superpowers/specs/2026-12-08-product-upsells-design.md

## Global Constraints

- DESIGN.md rules: Hero HQ blue #0074BA, no violet, Inter, Solar icons via hhIcon(), var(--m-*) tokens, sentence case, no emoji, no exclamation marks, calm motion, dark and Shop themes.
- Viewports: 390x844, 453x667 (Duo folded, side dock), 1000x703 (right inset 84), 820x1180, 1440x900. Duo side dock unchanged.
- Never sign in as or modify real staff; DB tests run in a transaction that is rolled back. No secrets in client code, no Supabase secrets set.
- Existing hub_upsells records without `products` keep working unchanged (amount, 10% rate, approval, leaderboard).
- Product price is locked; each sale stores unit price and unit earning at time of sale.
- Syntax-check JS with esbuild from HeroHub_v104. Version bump to the next X-materialm in index.html, service-worker.js, tv.html, js/asset-scan.js.

## Review Focus

- Logging more units than the truck holds: sale saves, truck goes to 0, managers notified of the shortfall (Task 1 test `t_sell_shortfall`).
- Decline -> undo decline -> delete in a row: truck count ends where it started (Task 1 test `t_status_roundtrip`).
- Loaded when the shop is short: moves only what exists, card still shows the rest (Task 1 test `t_topup_short`).
- Two techs logging at once on the same truck: counts stay right (row lock `for update` in hub_stock_move; Task 1 test `t_concurrent_lock` asserts the lock clause exists).
- Old upsell records (no products) approve, decline and delete exactly as before (Task 2 stub check `old_record_flow`).

---

### Task 1: Database (backend agent)

**Files:** Supabase migrations via MCP apply_migration: `products_tables`, `products_rpcs`, `products_upsell_link`.

**Interfaces (Produces):**
- Tables: `hub_products(id uuid pk, name text, photo text, price numeric(10,2), earn numeric(10,2), carry int, low_at int, reorder_at int, active bool, pos int, created_at, updated_at)`; `hub_stock(product_id uuid, place text, qty int check (qty >= 0), primary key(product_id, place))` where place is `'shop'` or a truck name exactly as js/asset-trucks.js uses it; `hub_stock_moves(id uuid pk, product_id, from_place text, to_place text, qty int, reason text, upsell_id text, actor uuid, actor_name text, at timestamptz)`. RLS: staff select products and stock; managers select moves; no direct writes.
- `hub_product_save(p_id uuid, p jsonb) returns uuid` (managers; null id creates).
- `hub_stock_adjust(p_product uuid, p_place text, p_qty int, p_reason text) returns int` (managers; sets count, writes a move).
- `hub_stock_topup(p_truck text) returns jsonb` -> `[{product_id, wanted, moved, missing}]`; allowed for managers or the tech whose Team Directory truck is p_truck; moves min(wanted, shop) per product; notifies managers when any missing > 0.
- `hub_upsell_log(p_data jsonb) returns text` -> upsell id; p_data as js/upsells.js builds it today plus `products: [{product_id, qty}]` and optional `place`. Server fills name, unit price, unit earning, place (tech's truck, else p_data.place, else error "Pick where the products came from."), computes amount = service amount + sum(qty*price), moves stock (clamped at 0, shortfall notifies managers), returns the id. Manager-logged stays auto-approved as today.
- `hub_upsell_status(p_id text, p_status text) returns void` (managers): 'approved' | 'declined' | 'submitted' (undo); declining returns units to the stored place, un-declining takes them off again.
- `hub_upsell_delete(p_id text) returns void`: returns units if not declined, then deletes.
- `hub_upsell_sm_tick(p_id text, p_done bool) returns void` (managers) sets data.sm_entered_at / sm_entered_by.
- Low alerts: after any move out of a truck, if qty <= low_at, notify that truck's assigned tech(s); after any move out of shop, if shop qty <= reorder_at, notify managers. Use the same notification insert the equipment-request RPCs use.
- Earnings: commission of a record = 10% of (amount - products total) + sum(qty*earn). Whatever the approval trigger does for leaderboard points keeps using `amount`.

- [ ] Step 1: Read hub_equip_request_* and the hub_upsells approval trigger, hub_is_manager, hub_is_staff, notification table; match style.
- [ ] Step 2: Write SQL tests (begin ... rollback): `t_sell_shortfall`, `t_status_roundtrip`, `t_topup_short`, `t_concurrent_lock`, `t_old_record` (record without products approves/declines unchanged), `t_low_alert` (notification row for the truck's tech at low_at).
- [ ] Step 3: Run them; expect failure (functions missing).
- [ ] Step 4: Apply the migrations.
- [ ] Step 5: Run tests; all pass; get_advisors security shows nothing new.
- [ ] Step 6: Report exact signatures, error texts and the notification kinds used.

### Task 2: Upsell form and list (frontend agent A)

**Files:** Modify `HeroHub_v104/js/upsells.js`, `HeroHub_v104/css/upsells.css` (or the file that styles the upsell page; find it).

**Interfaces (Consumes):** Task 1 RPCs `hub_upsell_log`, `hub_upsell_status`, `hub_upsell_delete`; `hub_products` select (active, order by pos).

- [ ] Step 1: Form: under the service picker, a Products section listing active products with photo, name, locked price and a − / qty / + stepper (0 by default). Total line updates live: service + products. Service may be "None" when products > 0. A "Came from" picker shows only when the selected tech has no truck or a manager logs for someone else.
- [ ] Step 2: Save through `hub_upsell_log` (replace the direct insert for every new record). Approve, decline, undo decline and delete go through `hub_upsell_status` / `hub_upsell_delete` for every record.
- [ ] Step 3: List rows show product lines ("Faucet cover × 3"); earnings use the per-unit rule; payroll totals use it too.
- [ ] Step 4: Verify in a Playwright page with a stubbed HubDB (no real sign-in): `old_record_flow` (approve/decline/delete an old record), product sale with service None, mixed sale. Screenshots at the five viewports, light/dark/Shop. esbuild passes.

### Task 3: Products page, Service Minder list, top-up card (frontend agent B)

**Files:** Create `HeroHub_v104/js/products.js`, `HeroHub_v104/css/products.css`. Modify only the Home card hook point in `HeroHub_v104/js/mob-dash.js` (one call `window.hqProducts && hqProducts.homeCard(el)`) and the desktop dashboard equivalent if a card slot exists.

**Interfaces (Consumes):** Task 1 tables and RPCs. **Produces:** `window.hqProducts = { open(), homeCard(el), refresh() }`.

- [ ] Step 1: Page "Products" (managers): tabs Stock / Service Minder / History. Stock: per product row with photo, name, total, shop count, a chip per truck count; tap a count to adjust (sheet: new count + reason). Product editor sheet: name, photo upload (private bucket, reuse the existing photo compression helper), price, earn per unit, carry, low alert at, reorder at, active.
- [ ] Step 2: Service Minder tab: unticked product sales grouped by date: customer, address, tech, products, approval status; tick marks entered (`hub_upsell_sm_tick`) with Undo snackbar.
- [ ] Step 3: History tab: hub_stock_moves newest first, filter by product and place.
- [ ] Step 4: Tech view of the page: his truck's counts only. Home card (techs with a truck, until loaded or noon): "Top up Truck 2" with "Add 3 downspout filters" lines and a Loaded button -> `hub_stock_topup`; shows what's still missing when the shop is short. Hidden when nothing is needed.
- [ ] Step 5: Verify with stubbed HubDB: screenshots at the five viewports, light/dark/Shop, the short-shop case. esbuild passes.

### Task 4: Integrate and ship (orchestrator)

**Files:** `HeroHub_v104/js/lazy.js` (products page), nav list in `HeroHub_v104/js/layout.js` (Products under Sales, managers + techs), `index.html` (screen + css links), `service-worker.js` (cache list), version files.

- [ ] Step 1: Wire files, bump version, esbuild all touched JS.
- [ ] Step 2: Screenshot pass at the five viewports.
- [ ] Step 3: Commit and push to claude/materialm-redesign. No merge without the merge word.
