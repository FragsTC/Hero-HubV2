# Boards becomes the Workspace: design

Date: 2026-12-15. App: Hero HQ (HeroHub_v104, vanilla JS PWA, Supabase project nppnaqupnfxxfbnihcoy).
Builds on: `2026-12-02-management-boards-design.md` (data model, permissions, check-ins). Everything there stays true unless this doc changes it.

Clickable prototype Tim approved the direction of: https://claude.ai/artifact/Q5mM4cQf3e2hKQqZYSTDWY (file copy: `/mnt/project-files/boards-redesign/workspace-v2.html`).

## Why

Tim says Boards "just doesn't look right" and "everything is all over the place". Drag and drop works (tests pass); the problem is that he cannot see at a glance **what needs doing, what is new, and what is priority**. Cards truncate titles, there are too many chips, the Done column clips at 1440 px, and about one item fits on a phone screen.

He wants a calm, modern task workspace for the management team: projects, managing them, scheduling meetings, tracking goals and staying connected, in Hero HQ blue, following the app's light/dark theme.

## Who

Any active `hub_staff` with role `admin` or `manager` (Tim, 2026-12-15). Techs and sales never see it. This is the same rule Boards already uses (`hub_is_manager()`), so no permission change.

## Goals

- One phone-first screen, **Workspace**, in the Boards slot of the existing dock. No second dock.
- Four sections in a sliding switch under the header: **Today, Tasks, Projects, Schedule**.
- **Today** is the morning run-down, in this order:
  1. **Do this first**: the single most important open item on my board (Urgent before High before Normal, then overdue before today). Tap opens it.
  2. **New for you**: items added to my board by someone else, and changes to my items by someone else, that I have not opened yet. Opening one, swiping it, or "Clear all" marks it seen.
  3. **Due today and late** (mine), with "Move late to today".
  4. **Today's schedule**: today's jobs and meetings.
- **Tasks**: one switch, **Mine / Team**. Fixed order: Overdue, Today, This week, Later; most urgent first inside each group. "Move all to today" on Overdue. No other sort or filter (Tim: "we don't need that many ways to filter").
- **Projects**: this month's goals (bars, same as on Today) on top, projects below with progress, people, late count and new count. Tap a project to see its tasks.
- **Schedule**: a 6-day strip and the day's agenda: ServiceMinder jobs, meetings, and items due that day.
- **One task screen** (bottom sheet) that opens from everywhere: title, Due, Priority, Project, Who's on it, Steps (checklist), Comments, Mark done.
- **The existing + (m3 FAB)** opens New task directly; "or add a meeting, project, goal" links sit under the Add task button.
- **Gestures with visible alternatives**: swipe right to finish, swipe left to change the date (Today, Tomorrow, This week, Next week). Swipe a New item to clear it. The check circle and the task screen do the same things without swiping.
- **Feel**: finishing pops the check, fades the row, closes the gap and shows Undo for 4 s. One motion curve, 200 ms (Hero HQ page fade). Sheet drags down to close. Reduced motion turns it off.
- Works on phone, iPad and desktop. Desktop: the side menu stays, the task screen opens as a right-side panel, and the page is laid out as below.

## Desktop (approved by Tim, 2026-12-15)

Mockup: https://claude.ai/artifact/Q5mM4cQf3e2hKQqZYSTDWY (switch to Desktop).

- **Page head is one slim row:** Today, Tasks, Projects, Schedule as plain text tabs with a 2px blue underline on the current one; the date on the right, bold. No greeting, no counts next to the date, no pill or gradient tab switch.
- **New task** is a flat Hero blue button in the top bar.
- **Today**, top to bottom:
  1. **This week** timeline, full width. Mon to Sun columns with thin day lines, today's date filled blue with a line down its column. Each open item sits on its due day as a chip: owner avatar, title, project (or "2 days late" in red), and its steps done. The Do this first item is the one blue chip. Meetings and jobs show as grey chips. Left of the grid: "7 due this week, 2 later" and the Do this first card. Chips stack in lanes; the timeline grows to fit.
  2. Row of three: **Due today and late** (all of them, count matches the header), **New for you**, **Done this week** (one inline "59% done, 13 of 22 team tasks" and a bar per priority).
  3. Row of three: **December goals** (a bar per goal), **Today's schedule**, **Project progress** (each project: percent, bar, people, open count or "Has late work", due date).
- **Card rows never stagger:** cards in a row share one height. A row grows to its tallest card, rounded up to the next 60px step, 360px minimum. Cards never scroll inside.
- **Tasks** on desktop is a table: check, task (+ New), due, priority, project, owner; "Change date" shows on row hover. No swipe hint on desktop.
- **One number per thing:** project percent and goal progress come from one function each and show the same on Today and Projects.
- **Look:** flat. No gradients (except the phone header card Tim likes), no glow shadows, no dot grids, no big-number tiles, no thick colored side bars, one card radius. Chart colors: Hero blue (#0074BA light, #2A9FE0 dark) and red for late (#E5484D / #F0676B), both checked for color-blind separation.

## Non-goals (this version)

- Kanban columns, table view, custom sort and filter controls. (They go away from the main view; see "What happens to existing Boards features".)
- Outlook calendar sync. Meetings live in Hero HQ only. Revisit if Tim finds he enters them twice.
- Tech or sales access.
- Time tracking, dependencies, Gantt.

## Anti-goals

- Losing any existing Boards item, comment, activity row, label or the monday import.
- Breaking the Claude check-ins that write to Tim's board (`hub_board_*` functions they call must keep working unchanged).
- A second dock, or pill-shaped buttons (DESIGN.md, Tim's no-pills rule).
- Goals that silently go stale. Any goal that can count itself must.

## Approaches

1. **Reshape Boards in place (Tim picked this, 2026-12-15).** New screens over the existing `hub_board_*` tables. Sections become Projects; status labels collapse to open / stuck / done in the UI; check-ins and the monday import keep working. Least data risk.
2. **New module, retire Boards.** Clean new tables for tasks, projects, goals, meetings; one-time move of every Boards item; rewire check-ins. Cleanest model, most risk and work.
3. **Keep Boards, add a Today screen on top.** Smallest build, but Boards keeps its current look, so the "all over the place" problem stays.

## Decided (by Tim in this thread)

- Follow the app theme, Hero blue accents (#0074BA, flat; sky #33B5F5 gradient only on the phone header card), no green from the reference prompts, no gold except recognition (DESIGN.md).
- Workspace sits in the Boards slot of the existing pill dock; the existing + is the add button.
- Four sections, not five (Team folded in: goals live in Projects, people are the Mine/Team switch and avatars).
- Tasks: Mine / Team only, no sort button.
- Users: managers and admins only.
- Desktop layout and look as in the Desktop section (approved 2026-12-15).

## Calls I made (Tim can overrule)

- **Status**: the UI shows open, **Stuck**, and done. Stuck is a flag on the task screen and shows red on rows; it can be "Do this first" material. Existing status labels map: any label marked done = done; a label named like "stuck/blocked" = Stuck; everything else = open. The full label column stays in the database and on the task screen under "More fields".
- **Projects = sections.** Each board section becomes a project. Project progress = done items / all items in it. "From others" stays a hidden system section; its items show as New. A project can include items on other managers' boards later (not this version).
- **Steps**: a new simple checklist per item (`hub_board_steps`: item_id, text, done, sort). Not a full subitem.
- **New for you** comes from `hub_board_activity` rows on my items where `actor` is not me and newer than my last open of that item (new table `hub_board_seen`: user, item_id, seen_at).
- **Goals**: new `hub_goals` (title, month, target, current, source). `source` is `manual` or a counter (`quotes_closed`, `hoa_renewed`, ...). Counters are computed from existing data where it exists; the rest are typed in.
- **Meetings**: new `hub_meetings` (title, starts_at, minutes, place, people[], project_id null). Shown on Schedule and Today, with a push reminder 15 min before.
- **Jobs on Schedule** read from `hub_sm_jobs` (already synced every 20 min). Read only.
- Custom columns stay and show on the task screen under "More fields"; they are not shown on rows.

## Build order (test on Tim's phone after each)

1. **Today (phone and desktop, including the week timeline), Tasks and the task screen** on the existing Boards data: Mine/Team, New for you, Do this first, Stuck flag, Steps, swipe and Undo, quick add through the +.
2. **Projects and goals**: sections as projects, progress, goal bars (manual first, then counters).
3. **Schedule**: day strip, ServiceMinder jobs, meetings with reminders.

Each step: plan first, Tim's OK, migrations reviewed before they touch the live database, version bump, tests in `tests/boards/`.

## Left to the builder

- Exact empty, loading and offline states (follow the patterns in the prototype: "You're caught up", "Nothing scheduled, tap + to add a meeting").
- Desktop panel width and breakpoints (the mockup is 1280 wide), within DESIGN.md.
- Index and RLS details for the new tables, following the existing `hub_board_*` policies.

## Open

- Tim approved the mockup's look on 2026-12-15. Building waits for his "go" on this doc, then a plan per build step.
- Meetings: Hero HQ only for now (Outlook sync is a non-goal), unless Tim says otherwise.
