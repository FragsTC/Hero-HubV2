# Workspace step 1 (Today, Tasks, task screen) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Boards page into the Workspace's Today and Tasks views (phone and desktop) with one task screen, on the existing `hub_board_*` data.

**Architecture:** A new pure model file turns every manager's board (items, columns, groups, activity) into one flat task list with due buckets, priority rank, owner and "new" state. A new view file renders Today and Tasks from that list into the Boards screen; the existing board view stays reachable as the Projects tab until step 2. Writes (done, due date, seen) go through small functions exported from `boards.js`, so the Done-section move, Undo and repeat behaviour stay the same as today. The existing item panel (`boards-item.js`) is restyled into the task screen.

**Tech Stack:** Vanilla JS PWA (`HeroHub_v104`), Supabase (project `nppnaqupnfxxfbnihcoy`), Playwright UI tests with a faked `HubDB`, plain Node asserts for the model.

**Spec:** `docs/superpowers/specs/2026-12-15-boards-workspace-design.md` (Desktop section approved by Tim 2026-12-15). Mockup: https://claude.ai/artifact/Q5mM4cQf3e2hKQqZYSTDWY

## What the live data says (checked 2026-12-15)

- 2 active boards, 274 items, 208 open. Loading every board at once is fine.
- Items already have `checklist` (jsonb `[{id, t, done}]`): these are the Steps. **No `hub_board_steps` table** (spec call changed; say so in the PR).
- Status labels already include **Stuck** (`Not started`, `Working on it`, `Stuck`, `Done` with `done:true`). Stuck = a status label whose name matches `/stuck|blocked/i`. No new flag.
- Priority labels are `Urgent`, `High`, `Medium`, `Low`. Use the board's own label names (the mockup's "Normal" is "Medium").
- `hub_board_activity(item_id, board_id, actor, actor_name, kind, data, created_at)` kinds: created, done, undone, due, moved, priority, status, step_added, step_done, title, cover.
- Each board has its own column ids, so every lookup goes through that board's columns.

## Global Constraints

- Users: `admin` and `manager` roles only (`allowed()` in `boards.js`). Techs never see it.
- Follow DESIGN.md: no pills, sentence case, Solar icons, one motion curve, 200 ms. Flat Hero blue `#0074BA` (dark `#2A9FE0` for chart marks), late red `#E5484D` (dark `#F0676B`). No gradients except the phone header card. No glow shadows, dot grids, big-number tiles, or coloured side bars over 1px.
- No second dock. Workspace lives in the dock's Boards slot; label it "Workspace". The existing m3 + is the add button.
- Never lose or rewrite existing items, comments, activity, labels or the monday import. Claude check-ins writing to Tim's board must keep working.
- Migrations: a file in `docs/migrations/YYYYMMDDHHMMSS_name.sql`, a rolled-back DB test, and applied to the live DB **only after Tim reviews it**.
- Version bump to `8.76.93-materialm` everywhere the build version appears.

## Review Focus

1. **An item with no due date** lands in Tasks under "No date" (after Later), never on the timeline, and never counts as late.
2. **A board whose status column is hidden or has no done label:** the check circle and Mark done are disabled with the reason "This board has no Done status", not a silent no-op.
3. **A repeating item marked done** still creates its next occurrence exactly like ticking it on the board today.
4. **An item on another manager's board that I can't edit** (`canEdit` false) opens read-only; swipe and check are disabled, with "Only Ryan can change this" style copy.
5. **Very long titles and 50+ open items in one group** truncate with an ellipsis on chips and rows, and desktop card rows keep snapping (no overlap, no inner scroll).

---

### Task 1: `hub_board_seen` migration

**Files:**
- Create: `docs/migrations/20261215160000_board_seen.sql`
- Test: `tests/workspace/seen-db-test.sql`

**Interfaces:**
- Produces: table `public.hub_board_seen(user_id uuid not null, item_id uuid not null references hub_board_items(id) on delete cascade, seen_at timestamptz not null default now(), primary key (user_id, item_id))`. RLS on: a user may select, insert and update only rows where `user_id = auth.uid()`; no delete policy.

- [ ] **Step 1:** Write the DB test (inside `begin; ... rollback;`): as user A insert a row and read it back; as user B, `select` returns 0 rows for A's row and `insert` with `user_id = A` fails.
- [ ] **Step 2:** Write the migration. Index on `(user_id)`.
- [ ] **Step 3:** Run the test against a branch or with `execute_sql` inside the rolled-back transaction. Expected: all checks pass, nothing persists.
- [ ] **Step 4:** Commit. **Do not apply to live until Tim says so.**

### Task 2: Workspace model (pure functions)

**Files:**
- Create: `HeroHub_v104/js/workspace-model.js` (UMD: `window.hqWsModel` in the browser, `module.exports` in Node)
- Test: `tests/workspace/model-test.js` (plain `node`, `assert`)

**Interfaces:**
- Produces:
  - `toTasks({ boards, columns, groups, items, me, today }) -> Task[]`, where `Task = { id, boardId, ownerUid, ownerName, groupId, project, title, due /* 'YYYY-MM-DD' | '' */, bucket /* 'late'|'today'|'week'|'later'|'none' */, daysLate, pri /* 0 Urgent..3 Low, 4 none */, priName, stuck, done, steps: { done, total }, repeat, raw }`. Owner = the item's first person-column value if set, else the board owner.
  - `bucketOf(due, today) -> bucket`. "week" = after today, up to and including this Sunday.
  - `sortTasks(tasks) -> Task[]`: bucket order late, today, week, later, none; then pri; then due; then title.
  - `topTask(tasks, me) -> Task|null`: my open tasks, stuck first, then `sortTasks`.
  - `newFor({ me, tasks, activity, seen, now }) -> [{ task, why, at }]`: on tasks I own, the latest activity row per item where `actor !== me`, newer than my `seen_at`, within 14 days; plus `checkin_new` items. `why` comes from `hqBoardsItem.describeActivity` in the browser, or `actor_name + ' ' + kind` in Node.
  - `weekLanes(tasks, weekStart) -> [{ task, day /* 0..6 */, lane }]`: open tasks due this week (late ones go to Monday); each chip spans 2 days; greedy lane fill, the lowest free lane.
  - `doneThisWeek(tasks, weekStart) -> [{ pri, priName, done, open }]`, for the 4 priority ranks.
  - `projectStats(groups, tasks) -> [{ groupId, name, pct, open, late, ownerUids }]`: skips the inbox and Done sections. `pct = done / all` rounded.

- [ ] **Step 1: Write failing tests** with a two-board fixture (Tim and Ryan, different column ids). Assertions:
  - `bucketOf('2026-12-14','2026-12-15') === 'late'`, `('2026-12-20', same) === 'week'`, `('2026-12-21', same) === 'later'`, `('', same) === 'none'`
  - `toTasks` maps Ryan's priority label via Ryan's columns. A `Stuck` label gives `stuck:true`. The done label gives `done:true`.
  - `topTask` returns my stuck Urgent item over my non-stuck Urgent item.
  - `newFor` ignores my own activity, ignores rows older than `seen_at`, keeps one row per item, and includes `checkin_new`.
  - `weekLanes` puts two Tuesday items in lanes 0 and 1, and a Thursday item back in lane 0.
  - `projectStats` gives a section with 1 done of 4 `pct === 25`.
- [ ] **Step 2:** Run `node tests/workspace/model-test.js`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the functions above.
- [ ] **Step 4:** Run again. Expected: all pass.
- [ ] **Step 5:** Commit.

### Task 3: Shared writes in `boards.js`

**Files:**
- Modify: `HeroHub_v104/js/boards.js` (export on `window.hqBoards`)
- Test: `tests/workspace/writes-test.js` (Playwright, uses the faked `HubDB` from `tests/boards/ui-test.js`. Move `signedInPage` into `tests/boards/lib.js` and require it from both.)

**Interfaces:**
- Produces:
  - `hqBoards.markDone(itemId, done /* bool */) -> Promise<{ undo: () => Promise }|{ error: string }>`. Works for an item on any loaded board: loads that board's columns and groups if they're not loaded. Sets the done label (or the previous status when `done` is false), moves it to the Done section exactly like `tickItem`/`toDone`, and keeps repeat behaviour. No animation or snackbar inside; the caller shows them.
  - `hqBoards.setDue(itemId, ymd /* '' clears */) -> Promise<{ undo }|{ error }>`
  - `hqBoards.markSeen(itemIds: string[]) -> Promise<void>`: upserts `hub_board_seen` and clears `checkin_new` on my own items (reuse `markSeen`).
- `tickItem` and the panel's done path call `markDone`, so there is one code path.

- [ ] **Step 1: Failing tests:**
  - `markDone` on an item on Ryan's board writes his status column with his done label id, and moves the item to his Done section.
  - `undo()` restores the status and position.
  - A board with no done label returns `{ error: 'This board has no Done status' }`.
  - A repeating item writes the next occurrence (same calls the board tick makes today; assert on `window.__bdCalls`).
- [ ] **Step 2:** Run `node tests/workspace/writes-test.js all`. Expected: FAIL.
- [ ] **Step 3:** Implement by lifting the bodies of `tickItem`/`toDone`/`setField` into board-agnostic helpers that take `{ columns, groups }`.
- [ ] **Step 4:** Run the new tests and `node tests/boards/ui-test.js all`. Expected: both pass (the board behaves as before).
- [ ] **Step 5:** Commit.

### Task 4: Data loader and Workspace shell

**Files:**
- Create: `HeroHub_v104/js/workspace.js`, `HeroHub_v104/css/workspace.css`
- Modify: `HeroHub_v104/index.html` (script and css tags, `#ws-root` above `#boards-root`), `HeroHub_v104/js/m3.js` (dock label "Workspace", FAB entry "New task")
- Test: `tests/workspace/ui-test.js`

**Interfaces:**
- Consumes: `hqWsModel.*`, `hqBoards.markDone/setDue/markSeen/openItem/onChange`
- Produces: `window.hqWs = { show(tab), refresh(), state }`, where `state = { tasks, newItems, tab: 'today'|'tasks'|'projects', mine: 'me'|'team' }`.
- Loads in parallel: `hub_boards` (not archived), `hub_board_columns`, `hub_board_groups`, `hub_board_items` (open, or done in the last 7 days), `hub_board_activity` (last 14 days), and my `hub_board_seen`. Refreshes on `hqBoards.onChange`, when the screen is shown, and every 60 s while visible.
- Tabs: Today, Tasks, Projects. **Projects shows the existing board view (`#boards-root`) until step 2.** No Schedule tab until step 3.
  - Phone: the blue header card keeps its shape (title "Workspace", line "N new, N due today, N late") with the `.hq-seg` switch under it.
  - Desktop (≥1024px): one slim row with underline tabs left and the bold date right; "New task" is a flat button in the top bar.
- The + opens New task: title, a due choice (Today / Tomorrow / This week / Pick a date), priority, and owner (me or another manager). It saves to the chosen manager's first non-inbox section (another manager's inbox when the owner isn't me, like Add to… today).

- [ ] **Step 1: Failing UI tests:**
  - A tech role sees no Workspace.
  - A manager sees the Today, Tasks and Projects tabs.
  - Projects shows the old board.
  - The desktop head has no greeting and shows the date.
  - New task with owner Ryan inserts into Ryan's inbox.
- [ ] **Step 2:** Run `node tests/workspace/ui-test.js shell`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS, with no console errors (filter the sandbox's `WebSocket connection` error locally only).
- [ ] **Step 5:** Commit.

### Task 5: Today (phone and desktop)

**Files:**
- Modify: `HeroHub_v104/js/workspace.js`, `HeroHub_v104/css/workspace.css`
- Test: `tests/workspace/ui-test.js` (case `today`)

**Interfaces:**
- Consumes: `topTask`, `newFor`, `sortTasks`, `weekLanes`, `doneThisWeek`, `projectStats`
- Phone, in order: Do this first card; New for you (Clear all, swipe to clear); Due today and late (all of mine, with "Move late to today", which calls `setDue` for each, with one Undo); Today's jobs, read only from the `hub_sm_jobs` RPC for today (as `smjobs.js` calls it, `p_from = p_to = today`).
- Desktop:
  - This week timeline, full width: Mon to Sun, thin day lines, today's column marked. A chip shows avatar, title, project or "N days late" in red, and steps "1/3" as text. The Do this first chip is solid blue. Left of the timeline: "N due this week, N later" and the Do this first card.
  - Row 2: Due today and late, New for you, Done this week (inline "59% done, 13 of 22 team tasks" plus one bar per priority).
  - Row 3: Today's jobs and Project progress. Goals are added in step 2.
- Row snapping: cards in a row share one height. The row = tallest card rounded up to the next 60px, min 360px. Recomputed on render, resize and font load. Cards never scroll inside.
- Empty states: "You're clear" (no top task), "You're caught up" (no new), "Nothing else due today", "No jobs today".

- [ ] **Step 1: Failing tests:**
  - With the fixture, "Due today and late" count equals the header's due + late.
  - Clear all empties New and writes `hub_board_seen`.
  - At 1300px, every card in row 2 has the same `offsetHeight`, and it is a multiple of 60.
  - Two chips on the same day sit in different lanes.
  - At 390px there is no timeline.
- [ ] **Step 2:** Run `node tests/workspace/ui-test.js today`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS. Screenshot phone and desktop in light and dark into `tests/workspace/shots/`.
- [ ] **Step 5:** Commit.

### Task 6: Tasks

**Files:**
- Modify: `HeroHub_v104/js/workspace.js`, `HeroHub_v104/css/workspace.css`
- Test: `tests/workspace/ui-test.js` (case `tasks`)

**Interfaces:**
- Mine / Team `.hq-seg` switch only. Groups: Overdue, Today, This week, Later, No date. Most urgent first inside each. "Move all to today" on Overdue. A "Done today" group at the bottom.
- Phone rows: swipe right to finish, swipe left to open the change-date sheet (Today, Tomorrow, This week = Friday, Next week = next Monday, Pick a date). Rubber band past 80px. Check circle as the visible alternative. Undo toast for 4 s.
- Desktop: a table with columns check, task (+ New), due, priority, project, owner. "Change date" shows on row hover and on focus. No swipe hint.
- Read-only rows (`canEdit` false): no swipe, disabled check, with a title giving the reason.

- [ ] **Step 1: Failing tests:**
  - Team shows Ryan's items and Mine hides them.
  - A no-date item shows under "No date".
  - Swiping right marks done, and Undo restores it.
  - The change-date sheet "Tomorrow" calls `setDue` with tomorrow's date.
  - The desktop table has 6 header cells and no swipe hint.
  - A read-only row's check is disabled.
- [ ] **Step 2:** Run `node tests/workspace/ui-test.js tasks`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 7: Task screen (restyle the item panel)

**Files:**
- Modify: `HeroHub_v104/js/boards-item.js`, `HeroHub_v104/css/boards-item.css`
- Test: `tests/workspace/ui-test.js` (case `panel`) and `node tests/boards/ui-test.js all`

**Interfaces:**
- Opens from any Workspace row or chip via `hqBoards.openItem(id)`. It must work for an item on another board (load that board quietly first; the board view isn't shown while on Today or Tasks).
- Layout, top to bottom:
  - Title.
  - A 2x2 field grid: Due, Priority, Project (section), Who's on it.
  - Status, where Stuck shows red.
  - Steps (existing checklist).
  - Comments.
  - Flat "Mark done" (or "Reopen") button that calls `markDone`.
  - "More fields" collapsed, holding the custom columns, repeat, cover and photos.
- Phone: bottom sheet that drags down to close. Desktop: a 440px right panel.
- Opening an item calls `markSeen([id])`.

- [ ] **Step 1: Failing tests:**
  - Opening a New item removes it from New for you.
  - Mark done in the panel moves the item to Done and closes the panel with Undo.
  - Custom columns are inside "More fields".
  - The desktop panel is 440px wide.
  - All existing board panel tests still pass.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run both suites. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 8: Finish and hand to Tim

**Files:**
- Modify: version strings (`index.html` build comment and `?v=`, service worker cache name), `DESIGN.md` (Workspace components, card row snapping rule)
- Test: `node tests/demo/sweep-test.js`, `node tests/workspace/ui-test.js all`, `node tests/boards/ui-test.js all`, `node tests/workspace/model-test.js`

- [ ] **Step 1:** Bump to `8.76.93-materialm`. Add demo seed rows for the Workspace in `js/demo/seed-boards.js` so `/?demo` shows it.
- [ ] **Step 2:** Run all four suites. Expected: PASS.
- [ ] **Step 3:** Check with reduced motion on: swipe and finish still work, nothing animates.
- [ ] **Step 4:** Commit and push to `claude/boards-workspace`. Mark PR #155 ready for review, with the spec deviations listed (no steps table, Stuck from status labels, Projects tab = old board until step 2, no Schedule tab until step 3).
- [ ] **Step 5:** Ask Tim to try the Vercel preview on his phone and desktop. **Writes from the preview hit the live database** (same Supabase project), so he tests on his own items. Apply the Task 1 migration only after his OK.
