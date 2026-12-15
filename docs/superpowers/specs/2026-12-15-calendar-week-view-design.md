# Company Calendar: week time-grid redesign

Date: 2026-12-15. Status: draft for Tim's OK. No build until Tim says "go" / "build it".
Approved look: docs/mockups/calendar-week/index.html (live copy: https://claude.ai/artifact/2LcmTgAtsnMneSzf4yyZdG). Tim approved it 11:42 AM ET: "I like how it looks on the mockup, on all of it."

## Why
The Company Calendar (dashboard card and Calendar page) is a month grid of truncated chips. Tim wants to see the week's plans at a glance, laid out like his reference shot (dark "Calmendar" iPad calendar): a week of hour rows with colored blocks, mini month on the left, day tabs, and a pop-out when you tap a block.

## Goals
- Week time-grid, Mon to Fri, 7 AM to 6 PM (scrolls), with Week / Day / Month views. Month view only on the Calendar page.
- Company events get a start and end time, and can still be all day.
- Managers' own Outlook meetings show on the same grid once workspace step 3 (Schedule, Outlook sync, `hub_meetings`) is live. Techs never see meetings.
- Any event or meeting can have one of 8 colors, picked by a manager; managers can name the colors and the names are the legend.
- People shown on blocks (who is coming) as colored initials. Profile photos are a later, separate piece (Tim, 2026-12-15: "I'll do it later"); the avatar code should take a photo URL when one exists so photos drop in later.
- Matches the mockup in light and dark, desktop and phone.

## Non-goals
- ServiceMinder jobs on the grid (too many per day; Tim chose events + meetings only).
- Weekends. Mon to Fri only, matching the workspace Schedule rule.
- Recurring company events, drag to move/resize blocks, reminders for company events.
- Outlook sync itself (that is workspace step 3; this design only draws `hub_meetings` rows when they exist).

## Anti-goals (fails even if it works)
- A congested grid: overlapping faces, slivers you can't read, chips cut off. Tim rejected this explicitly.
- A dashboard card so tall it pushes the rest of the dashboard down.
- Colors that mean nothing.
- Any purple; gradients, glows. (DESIGN.md rules; gold is allowed in Hero HQ.)

## Approaches considered
1. **Replace the current calendar (picked, pending Tim's tap on the card).** company-calendar.js draws the new grid for both the dashboard card and the Calendar page; one code path, one look. Meetings plug in when Schedule lands.
2. Add Week beside the old month grid. Less risk, but two looks to maintain and the month grid Tim disliked stays the default somewhere.
3. Fold into the workspace Schedule tab only. Techs would lose the dashboard calendar entirely and the dashboard keeps the old look.

## What people see (decided with Tim; see mockup)

### Dashboard card (all roles)
- Header: "Company Calendar", month name, back/next stepper, Today, Open calendar, Week/Day switch, "+ Event" (managers).
- Day tabs Mon to Fri: solid dark tabs, selected day white, small blue dot under today.
- All day row: weather calls, holidays, who's out, and any event marked all day.
- Grid about 420px tall, opens scrolled to one hour before now. No now-line (Tim's earlier week-view rule).
- Legend under the grid: named colors, plus the Outlook mail icon for managers.

### Calendar page
Same as the card plus the left column: mini month with its own arrows (selected week banded, today filled), Today list (time ranges, "View day"), Who's out this week (names for everyone, as today; managers also see PTO/sick and pending), Calendars toggles (Company events, My Outlook + "Synced N min ago", managers only). Week / Day / Month.

### Phone
Day tabs pick one day; one-day timeline; no side panels; Week/Day switch hidden. "+ Event" managers only (existing FAB rule).

### Blocks
- Solid fill in the event's color, white text, 10px radius. Title (2 lines max), compact time ("9 – 10 AM", "8:30 – 9:15 AM"), then people.
- People row: 20px circles, 4px apart (no overlap), thin white ring, at most 3 then a "+N" pill. Shown only when the block is about an hour or taller and wide enough; otherwise just the title. Tap for everyone.
- Under ~45 minutes: one line, title + start time. Narrow columns: title only.
- Overlaps: side by side when columns are wide; when a column is narrower than ~230px, later blocks cascade 18px to the right on top with a 2px surface-colored edge so both titles stay readable.
- Outlook meetings: same solid style, small mail icon top-right.
- Weather call day: the whole column is tinted (weather color, ~10%) with a "Late start" / "Weather day" label at the top.

### Pop-out (tap a block)
Title; pencil (edit) and close. Date row. Start / end dropdowns (15-minute steps) managers can change in place; read-only times for techs. Place row; for Outlook meetings a "Join Teams meeting" row when there is a link. Note row. Tags: type + "Everyone" (company) or "Only you" (Outlook). People. Color swatches (managers) with "Color (everyone sees it)" or "(only you see it)" and the color's name. Full-width button: "Add a note for the team" (company events) or "Open in Outlook" (meetings). Delete moves into the edit (pencil) view. Techs: read-only, no swatches, no buttons.

### Adding an event (managers)
"+ Event" or click an empty half hour (a dashed "+" tile appears; clicking it opens the form with that day and time filled). Form: What is it, Date, Type, All day switch, Starts, Ends, Color (starts with the type's color), Note. Holiday type is always all day.

### Colors
8 swatches: Hero blue #0074BA, Sky #1E7FBF, Navy #10202E, Teal #0B7A65, Green #2F7D3E, Gold #A86E00, Coral #C8384F, Slate #5F6B76 (dark theme uses the lighter values in the mockup). Defaults by type: event blue, meeting navy, training teal, other slate, Outlook sky. A company event's color is the same for everyone; an Outlook meeting's color is per manager. "Name colors" (managers) names each swatch company-wide, e.g. "Gold = HOA and commercial walks"; named colors make the legend.

## Data
- `hub_calendar_events` is `id` + `data` jsonb. Add keys, no column change: `start` and `end` ("HH:MM", Eastern, optional; missing = all day), `allDay` bool, `color` (swatch key), `people` (staff user ids, optional; "Everyone" when empty for company events). Old events without times keep working as all day. Check every reader of `hub_calendar_events` (mob-dash.js, weather-days.js, timeoff.js, TV spotlight SQL in 20261207190000_tv_hq_spotlight.sql, On-Time migrations) still works with the new keys.
- `hub_meetings` (from workspace step 3): add `color` text null. Until step 3 ships, the My Outlook toggle and Outlook blocks are hidden.
- Color names: one company-wide record managers can write and everyone can read. Builder's call where (a small settings table or row following the hub_ontime_settings pattern).
- Profile photos: not in this build.

## Constraints
- Vanilla JS PWA, files in HeroHub_v104; follow DESIGN.md tokens and the toolbar kit; Inter; nothing under 13px except the avatar initials and 11-12px labels already used in the mockup.
- RLS: only managers/admins write events, colors and color names; everyone reads events; techs never read `hub_meetings`.
- Migrations: shown to Tim, rolled-back DB test first, applied to live only with his OK at his desk.
- Version bump in the usual 4 files; draft PR; Tim tests on the Vercel preview on his phone.
- Days and times are Eastern.

## Calls made while writing (Claude's, check these)
- "Add a note for the team" edits the event's existing `note` (one note per event, no thread, no notification). Readers of `note` are unchanged.
- Pending time off keeps showing to managers in the pending style, as today.
- Techs keep seeing who's out by name everywhere, as today (Tim, 2026-12-15: "keep names"). The mockup's "1 person out" for techs is dropped.

## Left to the builder
- Exact pixel sizes beyond the mockup, animation, how the grid is virtualized (if at all).
- How the pop-out edit (pencil) view looks, following the existing add-event dialog.
- Order of work, and splitting the profile-photo piece into its own step if it grows.

## Open with Tim
- Build approach card: "Replace the current calendar" assumed.
- Can techs pick colors? Assumed managers only.
