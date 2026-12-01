# Uniform allotment and catalog: design

Date: 2026-12-01 · App: Hero HQ (static HTML/JS PWA in this folder, Supabase project nppnaqupnfxxfbnihcoy; migrations live in the drone-quote-calculator repo under `supabase/migrations/`).

## Why

Window Hero gives each employee a yearly uniform budget. Today ordering is informal. The owner (an admin) wants staff to pick from an approved catalog themselves, have the order reach him as a notification, and have every dollar tracked against the person's yearly allotment the same way PTO hours are tracked. Anything over the allotment is taken out of the employee's paycheck, so the app must keep a trustworthy record of the employee's agreement and of which deductions payroll has taken.

## Goals

- A yearly **dollar allotment** per employee, shown on their profile next to PTO. A company-wide default, overridable per person by an admin.
- An **approved catalog** only admins edit: item name, short description, mockup image (the owner is making mockups of the approved clothing), sizes, price.
- Staff browse the catalog, choose size and quantity, and **Order**. The admin gets a notification.
- **Over-allotment orders are allowed.** Before ordering, the employee sees the split ("$15 from your allotment, $19 payroll deduction") and must tick a box authorizing the deduction. The app stores who agreed, when, the amount and the exact wording shown.
- Admins move each order through **Pending → Ordered → Delivered**, or **Declined**. The employee is notified at each change.
- A **Payroll deductions** list for admins: every overage not yet taken, marked "Deducted" once payroll has run it, so nothing is missed or taken twice.

## Non-goals

- No payments, card checkout or vendor/supplier integration. The owner places the real order himself.
- No stock or inventory counts.
- No automatic payroll export. The deductions list is for a person to work from.

## Anti-goals (would be a failure even if it "works")

- An employee spending past their allotment without a recorded authorization.
- The remaining balance being computed only in the browser, so two quick orders or a tampered client could double-spend or skip the authorization.
- Changing an item's price later changing what past orders cost.
- One employee seeing another employee's orders, balance or deductions.

## Approaches considered

1. **Proper tables (chosen by the owner).** Catalog items and orders each get a table, images in a private storage bucket, order placement through a server-side function, notifications through `hub_private.notify`, like time off. This is the only approach with reliable history and a deductions trail.
2. Catalog as one admin-only settings entry in `hub_content` (like `truck.checklist`), orders in a table. Less work, but two admins editing would overwrite each other and per-item ordering/hiding is clumsy.
3. Order button just sends a notification. No balances or overage tracking: the owner would keep the books by hand. Rejected.

## Decided

**Money and allotment**
- Allotment is in dollars. Default $250/year unless the admin changes it (stored as a setting, e.g. `hub_content` key `uniform.allotment_default`).
- **Two per-person settings (owner's decision: "both")**, edited by an admin on the employee's profile next to annual PTO hours:
  - a **standing yearly amount** that replaces the company default every year until changed (blank = use the default);
  - an optional **this-year adjustment** that applies to one calendar year only and is stored with that year, so it falls away on Jan 1. It replaces the yearly amount for that year (it is not added to it), e.g. a mid-year hire set to $125 for 2026.
  - This year's allotment = this-year adjustment if set, else standing amount if set, else company default.
- The allotment resets every calendar year (Jan 1, America/New_York). Unused money does not roll over. *(Builder's call.)*
- Used this year = sum of the allotment portion of the person's orders this year that are not Declined or Cancelled. Left = allotment − used, never below $0.

**Placing an order**
- **An order is a cart of several lines (owner's decision)**: e.g. 2× crew tee (L), 1× hoodie (XL), 1× jacket (L). Each line holds item, size, quantity (1–10) and a snapshot of the item name and unit price for that size. Staff add lines from the catalog cards to a cart, review it, and submit once.
- Submitting goes through a security-definer RPC (e.g. `hub_uniform_order(lines jsonb, authorize_deduction boolean)`), not direct inserts. Within a per-person lock, the server reads current prices, computes the order `total`, `allotment_used = min(total, left)` and `overage = total − allotment_used` **for the whole order**, refuses if `overage > 0` without authorization, and saves the order (Pending) and its lines together. The authorization text and timestamp are stored on the order.
- Status, decline, cancel and deduction all apply to the **whole order**, not individual lines. If one item can't be supplied, the admin declines the order with a note and the employee re-orders the rest. *(Builder's call.)*
- The employee can cancel their own order while it is still Pending, which returns the money.

**Admin handling**
- New order → notification to every active admin (not managers), except the person who placed it: "Uniform order from {name}", body listing the lines ("2× Crew tee (L), 1× Hoodie (XL)") · ${total} plus " · ${overage} payroll deduction" when there is one. Clicking it opens the Uniforms admin Orders tab.
- Admin sets status Ordered / Delivered / Declined (optional note). Declining returns the money. Each change notifies the employee.
- An order can be declined only while its deduction (if any) has not been marked Deducted. After that, any refund is handled outside the app, so the payroll record never contradicts itself. *(Builder's call.)*
- Catalog prices are final. An order's total and overage are never edited after it is placed, because the employee authorized that exact amount. Prices should include tax. *(Builder's call.)*
- Payroll deductions list: orders with `overage > 0`, status Ordered or Delivered, not yet marked. "Mark deducted" records who and when, plus an optional note (e.g. "split over 2 checks"). There is no partial-payment tracking. *(Builder's call.)* Pending orders with an overage appear in a separate "Upcoming" group. A declined or cancelled order never needs a deduction.

**Who sees what (RLS)**
- Item pricing: each item has one price, and any size may carry its own price that overrides it (e.g. 2XL+ at +$3). The order RPC reads the price for the chosen size. *(Builder's call.)*
- Catalog: all active staff read active items. Only admins add, edit, hide or delete items and upload images.
- Orders: an employee reads only their own. Admins read and update all. Managers have no special access.
- Allotment overrides: an employee reads their own. Admins read and write all.
- Mockup images live in a new private bucket (e.g. `hub-uniform-media`, images only, about 10 MB max). Staff read through short-lived signed links. Only admins upload or delete.

**Screens**
- A **Uniforms** page in the main navigation for everyone. Top: "$X / year · $Y left". Below: a grid of catalog cards (mockup, name, price, size picker, quantity, Add to order), and an order summary/cart with a Place order button. Then "My orders" with statuses.
- The order confirmation shows the split and, when there is an overage, the authorization checkbox with the exact wording that gets saved, e.g. "I authorize Window Hero to deduct $19.00 from my paycheck for this uniform order."
- Admins also get tabs: **Orders** (filter by status), **Catalog** (add/edit/hide/reorder items, upload the mockup), **Deductions**.
- The employee profile shows the uniform allotment and what's left. Admins edit the per-person amount there, as with PTO.
- Follows the existing MaterialM look and components. No new design language.

**Shipping**
- Migrations go in the calculator repo and are applied through Supabase MCP. RLS is tested with rolled-back transactions using @hero-hub.test identities only.
- App version bump, preview on the `claude/materialm-redesign` branch, and merge only after the owner says "merge it".

## Left to the builder

- Exact table and column names, indexes, and realtime subscriptions (follow the existing `hub_` patterns).
- Card and dialog layout details within MaterialM.
- Empty states, for example an empty catalog: "No uniform items yet" for staff and "Add your first item" for admins.
- Whether item sizes are free-text chips or a fixed size list (S–3XL plus "One size" is a sensible default).
