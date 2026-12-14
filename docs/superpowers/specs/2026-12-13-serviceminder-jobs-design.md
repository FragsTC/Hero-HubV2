# ServiceMinder jobs in Hero HQ: design

Date: 2026-12-13
Status: approved 2026-12-13

## Intent

Hero HQ has never held job data. Jobs and customers live in ServiceMinder, and every link between the two systems is a person typing. This project makes the first real connection: Hero HQ copies jobs from ServiceMinder on a schedule and shows each tech the jobs they are on.

It is deliberately the smallest useful slice. It changes nothing in ServiceMinder, and it puts job data in Hero HQ's database so later ideas (credit per job, upsells tied to a job, touch-ups linked to the original visit, auto-entering product sales) have something to build on.

This reverses an earlier boundary ("Hero HQ never shows a job list"). ServiceMinder stays the system of record. Hero HQ shows a read-only copy and says when it was last updated.

## Goals

- A tech opens Hero HQ on a phone and sees their jobs for today and the next 14 days.
- Managers and admins see every truck's jobs, 90 days back and 90 days ahead.
- An admin links each ServiceMinder agent to a Hero HQ truck or person once, and can see that the sync is healthy.
- Jobs that are set up wrong in ServiceMinder (no truck, no tech, unlinked agent) are visible to managers instead of silently missing.

## Non-goals

- Writing anything to ServiceMinder (booking, moving, notes, line items, product sales).
- Instant updates. ServiceMinder Drip Rule posts can be added later on top of this.
- Credit, points or pay per job.
- Notifications when a schedule changes.
- Linking touch-ups, upsells or checks to a job. The data model should not block these, but no screen changes for them.
- Cleaning up ServiceMinder data. That is manual work in ServiceMinder, tracked outside this repo.

## Anti-goals

- Hero HQ becoming a second scheduler. No field on a job is editable in Hero HQ.
- Customer details showing anywhere they should not: the shop TV board, the guest demo, another crew's phone, or a signed-out phone.
- Hammering ServiceMinder's API. No call to ServiceMinder is ever triggered by a screen load.
- The API key reaching the browser, the repo or a log.

## Constraints

These come from ServiceMinder's API documentation and from a read-only check of the live account.

- Every call is `POST https://serviceminder.com/api/{controller}/{action}` with a JSON body, and the key goes in the body as `ApiKey`. Errors usually return HTTP 200 with `ResultCode` other than 0, so `ResultCode` must be checked.
- `appointments/query` takes `FromDate`, `ThroughDate`, `UpdatedFrom`, `UpdatedThrough`, `Skip`, `Take` (max 500, silently clamped). It returns `Count` and `Appointments`.
- An appointment has one primary agent (`ServiceAgentId`, `ServiceAgentName`) and an `AdditionalServiceAgents` array (`ServiceAgent.Id`, `ServiceAgent.Name`). Normally the truck is primary and the techs are additional, but not always. Position must not be used to tell truck from person.
- There is no agent type field. Agent emails come back blank inside appointments. `serviceagents/all` returns only some agents. Agents must be discovered from appointments and matched by agent ID.
- Agent, service and part names can carry stray spaces. Trim before storing or comparing.
- Lines are in `AddOnParts` (`Id`, `PartId`, `Name`, `Quantity`, `UnitPrice`). `Quantity` is often the home's square footage and `UnitPrice` is the whole line price. Never multiply them. Discounts are lines with a negative price. A "Surcharge" line is the card fee and is not included in the appointment `Total`.
- `DateTime` is a string in the organization's local time (`M/D/YYYY h:mm:ss AM/PM`). There is no end time: use `DateTime` plus `Duration` in minutes. Treat the local zone as America/New_York.
- There is no updated timestamp and no notes field on the appointment object.
- Added 2026-12-14: descriptions and notes live on proposals, read with `proposal/details`. The job's own proposal (`ProposalId`) has `ProposalLines` whose `Id` equals the `AddOnParts` `Id`, each with `LineDescription` and `Notes`. Customer notes (`CustomerNotes`) and internal notes (`ProposalNotes`) are on the proposal the customer accepted (`RootProposalId`). `proposal/query` does not return the job's own proposals, so there is no bulk call for line descriptions.
- `Status` is an undocumented integer. Observed: 0 queued or unscheduled, 1 scheduled, 3 completed, 4 most likely canceled. 2 was not seen.
- ServiceMinder asks integrators not to poll on short intervals, not to burst, to page sequentially, to use `UpdatedFrom` for incremental sync, and to back off on errors.
- Volume is small: about 300 appointments in an eight-week window.

Hero HQ side:

- Plain HTML, CSS and JS with Supabase (row level security, security definer functions, pg_cron, Edge Functions). No framework and no new dependencies.
- `DESIGN.md` governs every screen: colours, buttons, copy voice, empty and error states.
- This repo is public. No customer data, staff names, keys or account specifics go into code, tests, fixtures or docs.

## Approaches

1. **Scheduled copy (chosen).** A server-side job asks ServiceMinder what changed on a schedule and stores jobs in Hero HQ's database. The app reads only from that database. This is the pattern ServiceMinder recommends, matches how Hero HQ already runs scheduled work, is fast on a phone and still shows the last copy with weak signal. Cost: a change in ServiceMinder can take up to the sync interval to appear.
2. **Live lookup.** Hero HQ asks ServiceMinder each time a screen opens. Always fresh, but it is what ServiceMinder says not to do, it is slower, and it shows nothing without signal.
3. **ServiceMinder pushes changes.** Drip Rules post to Hero HQ when a job changes. Near instant, but posts are sent once with no retry, the payload is undocumented, and a scheduled copy is still needed to catch misses.

Tim picked approach 1. Approach 3 stays open as a later add-on.

## What Tim decided

- Build order: jobs view first, read-only.
- A tech sees, for each job: customer name, address (opens in maps), phone (tap to call), line items, and price.
- A tech sees only jobs they are on or their truck is on, for today and the next 14 days.
- Managers and admins see every truck's jobs, as far out as is practical.
- Jobs live on their own view. They do not appear on the Home screen.
- On a phone, Jobs takes the Time Off spot in the bottom bar. Time Off moves under More.
- Pilot first: the whole ServiceMinder area (Jobs, tools on jobs, the ServiceMinder panel) is visible to the owner only until he opens it to others.
- Jobs connect to tools: each job shows the tools it needs, and check out and check in tie to it. This is step 2, built after jobs show up.
- The tools a job needs come from a kit set once per line item, not picked by a manager for every job. A manager can add or remove a tool on a single job.

## Design

### Parts

1. **Sync function** (Supabase Edge Function, `hub-sm-sync`). Holds the ServiceMinder key as a function secret (`SERVICEMINDER_API_KEY`). Calls ServiceMinder, writes to the database with the service role, records each run. Not callable by the public: it accepts only a shared secret sent by the scheduler, or a signed-in admin for "Sync now".
2. **Schedule** (pg_cron calling the function through pg_net, the shared secret kept in `hub_private`).
3. **Tables and functions** in the database.
4. **Screens**: Jobs (techs and managers) and a ServiceMinder panel in admin Settings. Home does not change.
5. **Tools on jobs** (step 2, see its own section): kits per line item, shown on each job and checked out per day.

### Sync rules

- **Window:** scheduled date from 90 days back to 90 days ahead.
- **Incremental run:** every 20 minutes from 6 AM to 8 PM Eastern, Monday to Saturday. Asks `appointments/query` for the window with `UpdatedFrom` set to the start of the last successful run minus 10 minutes of overlap.
- **Full run:** once a night. Pulls the whole window with no `UpdatedFrom`, upserts everything, and marks any stored job in the window that ServiceMinder no longer returns as removed. This is the safety net for anything the incremental runs miss, including deleted appointments.
- **Customer details:** the sync needs name, address and phone for each job. First choice is the contact returned with the appointment (`IncludeContact` on the query). If that is not available, fetch contacts by ID with `contacts/locate`, only for contact IDs not already stored or on jobs that changed, sequentially.
- **Pacing:** one request at a time, at least 1 second apart, pages of 500. On an error or a non-zero `ResultCode`, stop the run, record the message and let the next scheduled run try again. No retry loops inside a run.
- **Overlap guard:** a run does not start if another run began in the last 10 minutes and has not finished.
- **Never logged or stored:** the key, and full raw responses.

### Data

Names are the builder's to finalize. Shape:

- **Jobs** (`hub_sm_jobs`): ServiceMinder appointment ID (primary key), contact ID, service ID and trimmed name, status code, start (timestamptz), duration in minutes, total, lines (array of part ID, name, price), agent IDs (integer array, primary and additional together), customer (name, street, city, postal code, phone), proposal ID, rework-for appointment ID, removed flag, first seen, last synced.
- **Home trucks:** for each Hero HQ person, the truck agent an admin has set as theirs (optional).
- **Agents** (`hub_sm_agents`): ServiceMinder agent ID (primary key), trimmed name, kind (`truck`, `person`, `calendar`, `unknown`), linked Hero HQ user ID (for a person), linked Hero HQ truck name (for a truck), first and last seen. New agents are added by the sync as they appear on jobs. Kind is guessed once on insert (name contains "truck" means truck, otherwise unknown) and is then only changed by an admin. A `calendar` agent is a placeholder schedule that is neither a truck nor a person (for example a quotes calendar). It links to nothing, and a job on a calendar agent is not treated as missing a truck.
- **Sync runs** (`hub_private`): started, finished, kind (incremental, full, manual), ok, jobs upserted, jobs removed, error message. Keep 30 days.

Money: a job's displayed total is ServiceMinder's `Total`. Lines show name and `UnitPrice` only. Quantity is not stored for display and never multiplied. The "Surcharge" card fee line is stored but not shown on job cards, so the lines a tech sees add up to the total.

Customer name: the full name as ServiceMinder has it. The "J. Smith" in the sketch below is only a made-up example.

### Who can read what

- No client can write to any of these tables. Only the sync function writes jobs; agent links are written through an admin-only function.
- Managers and admins can read all jobs in the window and all agents.
- Everyone else (field and sales roles alike) reads jobs only through a security definer function that returns jobs where the agent IDs include an agent linked to them, or their home truck's agent, with a start from today to 14 days ahead, not removed, and status scheduled or completed.
- A person's home truck for this purpose is set by an admin in the ServiceMinder panel and stored with the agent links. It is not read from the Team Directory truck field, because people can edit their own profile and that field would then decide whose customer details they can see.
- Sync run history is readable by admins only, through a function.
- The TV board function and the guest demo never query these tables. The demo shows made-up jobs from the existing demo data layer.

### Screens

All copy and styling follow `DESIGN.md`.

**Jobs (tech, phone).** A day strip for today plus 14 days, then that day's jobs in time order. Each job card:

```
10:00 AM · 2 hours                 Truck 3
J. Smith
123 Oak St, Durham            [Map] [Call]
Gutter Leaf Removal              $245.00
Discount 10%                     -$24.50
Total                            $220.50
With you: Gus
```

- Map opens the address in the phone's maps app. Call is a `tel:` link. Hide either button when the data is missing.
- Completed jobs stay on the day with a "Done" chip. Canceled and removed jobs are not shown to techs.
- A line under the header says when the copy was last updated ("Updated 12 min ago"). If the last successful sync is more than 2 hours old during working hours, say so plainly and point to ServiceMinder as the source of truth.
- Empty day: an `empty-headline` such as "Nothing booked" with one line saying jobs come from ServiceMinder.
- Not linked yet: if the signed-in person has no linked agent and no linked truck, say that an admin needs to link them, instead of showing an empty schedule.

**Home (tech, phone).** No change. Jobs are not added to the Home timeline or the "Up next" area. On a phone, Jobs replaces Time Off in the bottom bar for everyone who can open it; Time Off stays reachable under More and as a pin.

**Jobs (manager and admin).** Same screen, with a wider date range (90 days each way), jobs grouped by truck for the chosen day, and canceled jobs shown struck through. Jobs whose only non-person agent is a `calendar` agent (estimates, for the most part) sit in their own group under the trucks, named after the calendar. A "Needs a look" group lists jobs on that day with no linked person, with neither a truck nor a calendar agent, with an agent whose kind is still unknown or that is a truck or person not yet linked, or with an unknown status code. Those are the jobs someone will not see.

**Settings, ServiceMinder panel (admin).** Last sync time and result, a "Sync now" button (disabled while a run is in progress), and the agent list: each ServiceMinder agent with its kind (truck, person, calendar) and, for a truck or person, a picker to link it to a Hero HQ truck or person. Unlinked agents that appeared on a job in the last 30 days sort to the top. The same panel sets each person's home truck.

### Pilot: owner only at first

Everything in this design ships hidden from the team. One admin setting, "Who can see ServiceMinder", holds a list of people. It starts with the owner's account only, and only that account can change it.

- **Enforced in the database, not just the menu.** People who are not on the list get no rows from the jobs, agents, kits or sync tables and cannot call their functions, whatever their role. Hiding the menu item alone is not enough, because customer details are involved.
- **For everyone else nothing changes.** No Jobs page, no Jobs in the bottom bar (they keep Time Off there), no ServiceMinder panel, no new notifications.
- **The sync still runs** during the pilot, so the owner sees real data and can link agents and set kits.
- **Preview as a tech.** While the pilot is on, the owner can view Jobs as any linked person or truck, to check what that tech would see before opening it up.
- **Opening up** is adding people or roles to the list: one truck's crew first, then everyone. Removing someone hides it again at once.

### Step 2: tools on jobs

Built after step 1 is live and agents are linked. It reuses the equipment list and the check out and check in that Hero HQ already has. It does not replace them.

- **Kits.** An admin sets, once per ServiceMinder line item (part), the tools that line needs. A kit item is a kind of tool ("Extension Ladder"), not one numbered item. About two dozen line items are in real use, so this is a one-time setup. Line items with no kit are listed so they can be filled in. Kits are keyed by the ServiceMinder part ID, since part names have duplicates.
- **On a job.** Each job card shows a "Bring" list: the kits of its line items merged, with no repeats. A manager can add or remove a tool on one job; that change stays with the job through later syncs. Estimates show no list.
- **Per day, not per job (my call).** A tech loads the truck once in the morning, so the Jobs page for today starts with "Tools for Today": every tool today's jobs need, how many jobs need each, and whether it is checked out. "Check Out" on a row and "Check Out All" use the existing check-out, so the same items show as out everywhere else in Hero HQ. At the end of the day the same card offers check in. Future days show the list without the buttons.
- **Job cards reflect it.** A tool on a job's "Bring" list is marked once it is checked out to that tech or their truck today.
- **Equipment requests.** The existing "bring these items" request stays for one-off asks. When a manager creates one from a job, it carries the job, not a typed job name.
- **Not in step 2:** blocking a job when a tool is missing, tool conflicts between trucks, or stock counts for supplies.

### Customer details on the phone

- Jobs are fetched when the screen opens and when the app returns to the foreground. No realtime subscription.
- The last fetched jobs for today and tomorrow may be cached on the device so the screen works with weak signal. The cache is cleared on sign-out and is never written by the service worker's shared cache.
- A nightly step blanks the phone number on jobs more than 90 days old.

### Setup steps that need Tim

- Create a fresh ServiceMinder API key and save it as the function secret in the Supabase dashboard. The key used for the data check should be deleted. This has to happen before the build starts, because the first build step is a real call to confirm the open API questions below.
- Link agents to trucks and people in the new Settings panel after the first sync.

## Left to the builder

- Table, column and function names, indexes, and the migration layout (follow `docs/migrations/`).
- Where the Edge Function source is kept in this repo and how it is deployed.
- Whether `IncludeContact` works on `appointments/query`. Confirm with one real call before building the contact path, and confirm the meaning of status 2 and 4 if the data allows.
- How Hero HQ truck names are normalized for linking (there is no truck table today; trucks are names).
- The icon for Jobs, and where Jobs sits in the desktop menu.
- Step 2: how a kit item (a kind of tool) maps to the numbered items in the existing equipment list, and which item a "Check Out" tap picks when several match (pick list or scan, following the existing flow).
- Tests, following the existing `tests/` layout, using made-up data only.

## Open risks

- **Kits depend on clean line items.** Duplicate and inactive parts in ServiceMinder mean one service can arrive under more than one part. Kits are per part ID, so a duplicate part with no kit shows a job with no tools. The "no kit" list is the mitigation.
- **Bad data upstream.** About 1 in 4 appointments in the checked window was not a clean truck-plus-techs job (estimates on placeholder calendars, jobs with no tech, unassigned jobs). "Needs a look" makes these visible but does not fix them.
- **Undocumented status codes.** If the mapping is wrong, canceled jobs could show as live. Unknown codes are flagged to managers.
- **Freshness.** A job moved in ServiceMinder can be wrong in Hero HQ for up to 20 minutes. The "Updated" line is the mitigation.
