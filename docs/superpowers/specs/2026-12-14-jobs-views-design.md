# Jobs page: Day, Week and Month views (desktop)

Status: approved in conversation 2026-12-14 (layouts shown as sketches; Day view option 1, time grid, chosen).

## Why

The all-trucks Jobs view shows one day as a list of cards. That is fine for reading a day but poor for planning:
it does not show gaps, overlaps, or how the week and month are filling up across trucks.

## Goals

- Three views of the same jobs, with a Day / Week / Month switch.
- Day: a time grid. Trucks are columns, hours run down the side, each job is a block as tall as its length.
- Week: trucks down the side, days across. An empty truck day reads "Open".
- Month: a calendar grid with job count, dollars booked and a needs-a-look flag per day.
- Clicking a job opens the existing job sheet. Clicking a day (week heading, month cell) opens that day in Day view.

## Non-goals

- No change to the database, the sync, the pilot lock, or what anyone is allowed to read.
- No change to the tech ("mine") view or the owner's "View Jobs As" preview.
- No drag and drop, no editing. Hero HQ stays read-only for ServiceMinder data.
- No tools on jobs (separate step).

## Anti-goals

- Customer details must not appear anywhere new: not in the device cache, not in the URL, not in the guest demo.
- The switch must not appear for anyone who is not in the all-trucks view.

## Who sees it

Only the all-trucks view (`isAll()`): managers and admins on the access list, not previewing. On narrow screens
(under 900px) the switch is hidden and the page shows the current card list, since truck columns do not fit a phone.

## Approaches considered

1. Extend `js/smjobs.js` with three renderers and a view state (chosen). Same data call, same gate, same sheet.
2. A calendar library. Rejected: the app is plain JS with no build step, and the views are simple grids.
3. Reuse the company calendar page. Rejected: it mixes customer jobs into a page everyone can see.

Day view: time grid (chosen by the owner) over keeping the card list.

## Design

### Shared

- Switch: a three-button group, Day / Week / Month, next to the date controls. Title Case, 44px targets, `aria-pressed`.
- The chosen view is remembered per device in `localStorage` under `hh-smjobs-view` (the view name only).
- Back and Next move by one day, one week or one month. Today returns to the range holding today.
- One `hub_sm_jobs(from, to)` call per visible range. The range is clipped to today minus 90 through today plus 90;
  Back and Next are disabled when the next range would be fully outside it. Days outside the window are dimmed.
- The page header numbers cover the visible range: jobs, dollars booked, count to look at.
- "Booked" keeps today's rule: not canceled, not needing a look, on a truck (calendar groups carry no dollar total).
- Show Canceled works in every view; canceled jobs show struck through and never count toward totals.
- "Updated ... ago", the stale note and the failed-refresh note stay as they are.
- Grouping is unchanged: trucks first in natural order, then calendar groups (quotes, location manager) by name.

### Day (time grid)

- Columns: one per truck or calendar group that has a job that day. Column head: name, job count, dollars booked.
- Rows: hours from 7 AM to 6 PM Eastern, stretched earlier or later to fit the day's jobs.
- A job is a block from its start time, as tall as its duration (30 minutes minimum height). It shows time and
  length, customer name and city, and the total. Jobs that overlap in one column sit side by side.
- On today, a line marks the current time.
- "Needs a Look" stays as the card above the grid, exactly as now (those jobs have no usable truck).
- A day with nothing booked shows the existing "Nothing booked" card.

### Week

- Columns Monday to Saturday. Sunday is added only when it has a job.
- Rows: each truck, then each calendar group, then a "Needs a Look" row when the week has any.
- A cell lists its jobs (start time and customer name), then job count and dollars. An empty truck cell reads "Open".
- Row end: the truck's week total. Bottom row: each day's total.
- The day heading is a button that opens that day in Day view. Today's column is marked.

### Month

- A calendar grid, weeks Sunday to Saturday, showing the whole weeks that cover the month.
- Each day: day number, job count, dollars booked, and a warning chip with the count that needs a look.
- Days outside the month are dimmed. Today is marked. A day cell is a button that opens that day in Day view.

## Left to the builder

Exact class names, spacing and colors within `DESIGN.md` and the `m-*` tokens, light and dark. Whether the three
renderers live in `smjobs.js` or a small sibling file.

## Testing

Extend `tests/smjobs/smjobs-test.js` (fixtures only, made-up names): the switch is absent for a tech, for a preview,
and under 900px; each view renders the right jobs and totals; range navigation and the 90-day clip; day drill-in from
Week and Month; canceled handling; the remembered view; one data call per range.
