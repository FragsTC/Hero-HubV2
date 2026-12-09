# Hero HQ guest demo (`?demo`) — design

Approved by the owner 2026-12-09.

## Intent
Let another Window Hero location look around Hero HQ to see what it does. Look only: they will not use it for their own team.
The owner's own data (staff, customers, addresses, check amounts) must never be visible to them.

## Goals
- A link, `<app host>/?demo`, opens the real app as a made-up location "Window Hero Demo", with every page working.
- Lands as the manager (owner's view), with a "View as Tech" switch in the demo banner to see the tech side (Start My Day, upsells, phone dashboard).
- A slim banner on every page: "Demo: sample data. Nothing you do here is saved."
- ~12 fake people (reuse the Shop TV demo names) with about a month of believable history in every area: boards, checks, touch-ups, upsells and products, time off, truck inspections, leaderboard and points, weather, calendar, announcements, equipment, uniforms, forms.
- Adding and changing things works on screen, kept in that browser's memory only; reloading resets to the sample company.
- Shop TV: `tv.html?demo` already exists; link to it from the demo.

## Non-goals / anti-goals
- No guest accounts, no second database, no multi-location support.
- In demo mode the app must never contact the live Supabase project: no sign-in, no reads, no writes, no realtime, no edge functions, no storage. Any leak is a failure even if the page looks right.
- Normal (non-demo) use must be unchanged.

## Constraints
- Vanilla JS PWA (HeroHub_v104). Data goes through `HubDB` (js/db.js) and `HubDB.client` (Supabase JS) plus `.rpc()` calls; tests already swap these for fixtures (tests/boards/ui-test.js `signedInPage`).
- Service worker caches by version; demo files must be listed and the version bumped.
- DESIGN.md look, Title Case rules, no violet.

## Approach (chosen: A)
- **A — in-browser fake company (chosen).** A demo module loads only when `?demo` is present, before any data call. It replaces `HubDB` / `HubDB.client` (from/select/insert/update/upsert/delete, rpc, storage, channels/subscribe, auth) with an in-memory store seeded from a generated sample company. Cheap, zero data risk, always current because it is the same app.
- B — a second Supabase project with seeded data and a guest login. Most realistic but doubles infrastructure and every migration; rejected for a look-only need.
- C — guest role on the live app. Exposes real data; rejected.

## Decided details
- Things that need a real server (push, notifications to others, realtime between devices, passkeys, email/SMS, file upload) show a short snack "Not available in the demo" instead of failing.
- Network guard: in demo mode, block requests to the Supabase host (and any other API host the app calls) and report them; weather may use canned sample weather.
- Dates in the sample data are generated relative to today so it always looks current.
- A test opens every page in demo mode (manager and tech, desktop and phone) and fails on any request to the Supabase host or any page error.

## Left to the builder
- Exact sample data volumes and names (fake only; never real staff names).
- How each module's rpc calls are emulated (return shapes must match what the page expects).
- Where the banner sits per viewport (must not cover the Duo side dock or bottom nav).
