# Product upsells with truck stock

Date: 2026-12-08. Status: ready for approval.

## Why

Hero sells physical products on jobs: an outdoor faucet winter cover, a French drain filter for a downspout, and a
gutter stick that sits at the top of the downspout. More may follow. The company needs to know how many it has and
where they are (shop or which truck), techs need to log what they sold so it counts toward the upsell goal, the
leaderboard and their pay, and the office needs a reliable list of what to add to each work order in Service Minder.

## Goals

- A product list managers can edit: name, photo, sale price per unit, tech earnings per unit (a fixed dollar amount,
  not a percentage), how many each truck should carry, a truck low-alert level and a shop reorder level.
- Stock counted by place: the shop plus each truck. Total = shop + trucks.
- Morning top-up: leftovers stay on the truck overnight; each morning the tech assigned to the truck (Team Directory)
  sees a Home card "Top up Truck 2: add 3 downspout filters, 1 faucet cover" and taps Loaded, which moves those units
  from the shop to the truck.
- Selling: products are logged in the existing upsell form (approach A below). A tech picks product and quantity; the
  amount fills from the set price. The units come off his truck when he logs it.
- Approval, goal, leaderboard: unchanged flow. Product upsells need manager approval like service upsells; once
  approved they count toward the monthly upsell goal and leaderboard points like any upsell of the same dollar amount.
- Tech earnings: product lines earn the product's fixed dollar per unit; service lines keep 10%. Payroll totals use
  both.
- Declined or deleted: the units go back on the truck they came off.
- Alerts: the assigned tech is told when his truck drops to the product's low-alert level during the day. Managers are
  told when the shop count drops to the reorder level.
- Office "To enter in Service Minder" list: every product sale with job/customer, address, tech, product, quantity
  and date, with a tick once it's on the work order. Ticked rows leave the list (still visible in history).
- Manager stock view: per product, shop count, each truck's count and the total; adjust counts (received a delivery,
  counted the shelf, damaged) with a reason, and a history of every movement.

## Non-goals

- No link to Service Minder: the office types the sale in, the list just makes sure nothing is missed or doubled.
- No purchasing or supplier orders inside Hero HQ.
- No per-person stock: stock belongs to the company and sits in a place.
- No barcode scanning for now.

## Anti-goals

- Counts that can go wrong silently: every change to a count goes through one server function that writes a movement
  row, and counts can't go below zero.
- A second upsell system next to the first: product sales live in hub_upsells so goal, leaderboard and payroll have one
  source.

## Constraints

- Supabase (project nppnaqupnfxxfbnihcoy), hub_* tables with RLS, writes through security definer RPCs, the same
  style as hub_board_* and hub_equipment_requests. Push and in-app notifications through the existing notification
  path (as equipment requests use).
- Trucks are the trucks Hero HQ already knows (js/asset-trucks.js: defaults, Team Directory assignments, inspections).
  The assigned tech is the Team Directory profile whose truck matches.
- Existing upsells: hub_upsells (id text, data jsonb, ...), js/upsells.js, 10% stored per record as data.rate; the
  database adds the leaderboard entry on approval. Records already saved must keep working unchanged.
- App rules: DESIGN.md, Hero HQ blue #0074BA, no violet, tokens, calm motion, version bump, the five viewports, the
  Duo side dock unchanged. No secrets in client code.

## Approaches considered

- A. Products inside the existing upsell form (chosen). One list feeds approval, goal, leaderboard and payroll; stock
  moves are tied to the upsell record. Trade-off: product sales wait for manager approval like everything else.
- B. A separate "Products sold" log with its own goal/points/pay logic. Rejected: duplicates logic in two places that
  can drift apart.

The owner picked A, and said product earnings are a fixed dollar per unit (amounts to be supplied later; managers enter
them on the product).

## Decided by the owner

- Stock belongs to no one; it is counted per place (shop, Truck 1, Truck 2 ...).
- Leftovers stay on the truck; the morning top-up brings each product back to its carry amount.
- A tech is on one truck 99% of the time; low alerts go to the tech assigned to that truck.
- Product sales count toward the upsell goal and leaderboard points.
- Earnings per product unit are a fixed dollar amount set per product.
- Product prices are locked to the set price; techs can't change them when logging. The record stores the unit price
  at the time of sale so a later price change doesn't rewrite history.

## Builder's calls (proposed, owner can correct)

- One upsell record may hold a service and products together (a `products` array on the record: product id, name,
  quantity, unit price, unit earning, truck). Amount = service amount + products total. Earnings = 10% of the service
  part + sum of unit earnings.
- Units leave the truck when the upsell is logged (not on approval), so the truck count is right during the day.
- If the tech's truck has fewer units than he logs, the sale still saves, the truck goes to zero and the shortfall is
  flagged to managers (he may have used shop stock).
- Carry amount, low-alert level and reorder level are per product, same for every truck; a per-truck carry override
  can come later.
- The top-up card shows from midnight until loaded or noon; a manager can also top up any truck from the stock view.
- Every status change on an upsell with products (decline, undo decline, delete, approve) goes through a server
  function that also moves stock, never a direct table update. Undo decline takes the units off the same truck again.
- Units come off the truck of the tech the upsell is for. If he has no truck in the Team Directory, or a manager logs it,
  the form asks which place they came from (a truck or the shop).
- Loaded moves only what the shop has; the card then shows what is still missing and managers are alerted that the
  shop is short.
- Managers and admins (existing roles) tick the Service Minder list; techs can't see it.
- Product photos go in a private storage bucket like other Hero HQ photos.
- Tables (names indicative): hub_products, hub_stock (product, place, count), hub_stock_moves (product, from, to,
  quantity, reason, upsell id, actor, at). The Service Minder tick lives on the upsell record.

## Left to the builder

Exact table and RPC names, where the Products page sits in the nav (likely under Sales next to Upsells), the
notification wording, how points are computed (reuse whatever the approval trigger does today), screen layout within
the design rules, and tests.
