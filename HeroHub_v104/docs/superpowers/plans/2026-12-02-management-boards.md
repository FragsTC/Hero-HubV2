# Management Boards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** monday.com-style boards inside Hero HQ for the management team (one customizable board per admin/manager, items sent between boards, comments, notifications), Tim's monday Work Board imported, and the five check-in routines switched over.

**Architecture:** Typed Supabase tables (boards, groups, columns, items with a per-column `vals` jsonb, comments) guarded by RLS + security-definer RPCs for every write that has rules (per-field value writes, sending, moving). Front end is two new files, `js/boards.js` (page, table, cards, item panel, comments) and `js/boards-admin.js` (board settings: sections, columns, labels), mounted on a new `#boards` screen. Notifications use the existing `hub_private.notify`.

**Tech Stack:** Postgres/Supabase (RLS, plpgsql, storage, pg_cron), vanilla JS (`HubDB.client`), MaterialM CSS, Playwright tests with the existing HubDB stub harness.

**Spec:** `HeroHub_v104/docs/superpowers/specs/2026-12-02-management-boards-design.md`

## Global Constraints

- Repos: app `/home/user/hero-hubv2` (branch `claude/materialm-redesign`, app in `HeroHub_v104/`); migrations `/home/user/drone-quote-calculator/supabase/migrations` (branch `claude/gifted-tesla-uzxcq3`), applied with `mcp__Supabase__apply_migration` to project `nppnaqupnfxxfbnihcoy`. Additive changes only.
- Management = `public.hub_is_manager()` (active admin or manager). Everything board-related is invisible and refused for anyone else (RLS on every table, RPCs check it).
- Security-definer functions: `set search_path = ''`, fully qualified names, revoke from public/anon, grant to authenticated only where the app calls them. Check-in functions are granted to nobody but the owner (postgres); routines call them through the Supabase connector's `execute_sql`.
- Permissions (verbatim from spec): own board: full control. Item someone sent you: you and the sender can edit it (moving between your sections is yours only). Someone else's board: read everything, comment on any item, add items (they land in that board's From others section); no rearranging, no column/section edits, no editing items you didn't send. Delete item: board owner, or the sender for an item they sent. Deactivated/demoted manager: board stays readable by managers, admins can move/archive its items; their sender rights end; no notifications to them.
- Every board: pinned `From others` group (kind `inbox`, can't be renamed/deleted, always first). Built-in columns `status`, `priority`, `due`, `notes` (title lives on the item) can be renamed/hidden, not deleted. Status labels carry `done: true|false`.
- Custom column types: `text`, `longtext`, `label`, `dropdown`, `person`, `date`, `daterange`, `number`, `checkbox`, `link`.
- Value shapes in `vals` (key = column id): text/longtext → string; label → label id string; dropdown → array of label ids; person → user uuid string; date → `YYYY-MM-DD`; daterange → `{"from":"YYYY-MM-DD","to":"YYYY-MM-DD"}`; number → number; checkbox → boolean; link → `{"url":..., "text":...}`. Missing key = empty.
- Notification kinds: `board_item` (added to your board), `board_comment`, `board_done` (an item you sent is marked done), `board_due` (daily digest ~7:30 AM ET weekdays). URL `#boards?item=<item id>`.
- Default new board: groups `From others` (inbox), `To do`, `Done`; Status labels Not started (grey #757575), Working on it (#fdab3d), Stuck (#df2f4a), Done (#00c875, done); Priority labels Urgent (#bb3354), High (#ff6d3b), Medium (#ffcb00), Low (#a1e3f6). Board name `<First name>'s board`.
- Filters on the page: All / From others / Sent to others. No "Mine".
- Text from users is escaped with `window.hhEsc`. MaterialM tokens, light + dark, phone 390, iPad 820–1180, desktop 1300+.
- Tests: SQL checks in rolled-back `do $$ … raise exception 'ROLLBACK: …'` blocks with `@hero-hub.test` users only; UI tests in `tests/boards/` with the Playwright + HubDB stub pattern from `tests/uniforms/ui-test.js`.
- Version bumps go `8.36.2-materialm` → `8.37.0-materialm` (index.html, service-worker.js incl. precache list, js/asset-scan.js). Preview only; live after Tim says "merge it".
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_014kkYjJ6VGFAhdij2iHCXHV`.

## Review Focus

1. Two managers editing different cells of the same item at once: neither edit is lost (per-field RPC, not whole-row save) — Task 2 test `concurrent_fields_kept`.
2. A field tech (or sales) calls any board table or RPC directly: zero rows / refused — Task 1 test `non_manager_blocked`.
3. Deleting a label or column that items still use: items keep working, the value shows empty, nothing crashes — Task 5 test `delete_used_label`.
4. Long titles, emoji in section names, 150+ items on a board: table stays usable (no horizontal page scroll on phone, sticky title column, render under ~300 ms with 150 items) — Task 3 test `big_board_renders`.
5. A check-in tries to change a Done item or an item on another board: refused — Task 2 test `checkin_respects_done_and_board`.

---

### Task 1: Schema, RLS, storage

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/migrations/20261202190000_hub_boards.sql`
- Test: `/home/user/drone-quote-calculator/supabase/tests/hub_boards_test.sql`

**Interfaces — Produces:**
- `public.hub_boards(id uuid pk default gen_random_uuid(), owner uuid references auth.users on delete set null` (unique index where owner is not null), `owner_name text`, `name text not null check (char_length between 1 and 60)`, `archived boolean default false`, `created_at`, `updated_at`).
- `public.hub_board_groups(id uuid pk, board_id uuid references hub_boards on delete cascade, name text 1–60, color text, kind text check in ('inbox','normal') default 'normal', pos double precision, collapsed_default boolean default false)`; unique (board_id) where kind='inbox'.
- `public.hub_board_columns(id uuid pk, board_id … cascade, builtin text null check in ('status','priority','due','notes'), type text check in (the 10 custom types + 'label' for status/priority, 'date' for due, 'longtext' for notes), title text 1–40, settings jsonb default '{}' (labels: [{id,name,color,done}]), pos double precision, hidden boolean default false)`; unique (board_id, builtin) where builtin is not null.
- `public.hub_board_items(id uuid pk, board_id … cascade, group_id uuid references hub_board_groups on delete set null, title text 1–200, vals jsonb not null default '{}' (object), pos double precision, created_by uuid references auth.users on delete set null, created_by_name text, done_at timestamptz, created_at, updated_at, updated_by uuid)`; index (board_id, group_id, pos), index (created_by).
- `public.hub_board_comments(id uuid pk, item_id … references hub_board_items on delete cascade, author uuid default auth.uid(), author_name text, body text ≤ 4000, attachments jsonb default '[]', mentions uuid[] default '{}', created_at, edited_at)`.
- RLS select: managers read all five tables. Direct insert/update/delete: boards/groups/columns — owner only; items — none (RPCs only); comments — insert by managers with author = auth.uid(), update/delete own only.
- Private bucket `hub-board-media` (10 MB, jpeg/png/webp/heic), managers read, managers insert under `<item id>/…`, author deletes own.
- Realtime publication: hub_board_items, hub_board_groups, hub_board_columns, hub_board_comments, hub_boards.

- [ ] **Step 1:** Write `hub_boards_test.sql` block `rls` with users: two managers m1 (owner of board B1), m2, admin a1, field tech f1 (all `@hero-hub.test`). Assertions: `non_manager_blocked` (f1 sees 0 rows in all five tables, insert into hub_board_comments fails); `managers_read_all` (m2 reads B1's groups/columns/items); `owner_only_structure` (m2 update of B1 group name affects 0 rows; m1's succeeds); `items_no_direct_write` (m1 direct insert into hub_board_items fails); `inbox_unique` (second inbox group on B1 fails). Ends `raise exception 'ROLLBACK: boards rls ok'`.
- [ ] **Step 2:** Run via `mcp__Supabase__execute_sql`; expect "relation … does not exist".
- [ ] **Step 3:** Write and apply migration `hub_boards`.
- [ ] **Step 4:** Re-run; expect only `ROLLBACK: boards rls ok`. Run `get_advisors` security; no new warnings on hub_board_*.
- [ ] **Step 5:** Commit in the calculator repo: `feat(hub): management boards tables and RLS`.

### Task 2: RPCs, notifications, due digest, check-in functions

**Files:**
- Create: `/home/user/drone-quote-calculator/supabase/migrations/20261202200000_hub_board_rpcs.sql`
- Modify: `/home/user/drone-quote-calculator/supabase/tests/hub_boards_test.sql` (new block)

**Interfaces — Produces (all security definer):**
- `hub_board_mine() returns uuid` — caller's board id; creates it with the default groups/columns/labels (Global Constraints) if missing. Managers only.
- `hub_board_add_item(p_board uuid, p_title text, p_group uuid default null, p_vals jsonb default '{}') returns uuid` — owner: into p_group (default first non-inbox group); non-owner: always into the board's inbox group, `created_by`=caller, only built-in column keys accepted in p_vals. Notifies owner `board_item` "<Name> added: <title>" when caller ≠ owner.
- `hub_board_set(p_item uuid, p_field text, p_value jsonb) returns void` — p_field is `'title'` or a column id; allowed for board owner or item's `created_by` (if still an active manager); writes only that key (`vals = vals || jsonb_build_object(...)` / `vals - key` for null); validates value shape against column type; sets `done_at` when a status label with done=true is set (clears when not); on done transition and created_by ≠ owner → `board_done` to created_by.
- `hub_board_move(p_item uuid, p_group uuid, p_pos double precision) returns void` — board owner only (or admin when owner is inactive); target group must be on the same board.
- `hub_board_delete_item(p_item uuid) returns void` — owner or created_by.
- Comment trigger: after insert on hub_board_comments → `board_comment` to board owner, item created_by and `mentions` (minus author, minus inactive). Title "<Author> commented on <item title>", body first 140 chars.
- `hub_private.board_due_digest() returns void` scheduled with pg_cron (`create extension if not exists pg_cron`) at `30 12 * * 1-5` UTC (7:30 AM EST; note DST drift accepted): per active manager whose board has items with due ≤ today (ET) not done → one `board_due` "N items due today" (+ "M overdue").
- Check-in (granted to nobody; callable by postgres only):
  - `hub_board_checkin_read(p_owner_email text default 'tim.cook@windowhero.com') returns jsonb` — {board, groups, columns(with labels), items[{id,title,group,vals,done}]}.
  - `hub_board_checkin_upsert(p_item uuid, p_group_name text, p_title text, p_vals jsonb, p_owner_email text default 'tim.cook@windowhero.com') returns uuid` — p_item null → create in the named group (exact name, case-insensitive; error if not found); else update listed fields of that item; refuses if the item isn't on that owner's board or its status is a done label; `vals` keys may be column ids or column titles (case-insensitive) and label values may be label names (mapped to ids). Writes `updated_by` null and records `created_by_name = 'Claude (check-in)'` on new items; notifications as owner-authored (none to owner).

- [ ] **Step 1:** Add block `rpcs` asserting: `mine_creates_defaults` (3 groups incl. inbox, 4 built-ins, Status has a done label); `owner_add_lands_in_group`; `other_add_lands_in_inbox_and_notifies` (m2 adds to B1 → item in inbox, m1 has 1 `board_item` notification, m2 none); `sender_can_edit_own_sent`; `third_party_cannot_edit` (a1 editing m2's sent item on B1 → error 'not allowed'); `concurrent_fields_kept` (set status then set due separately; both present); `done_notifies_sender` (m1 sets status Done on m2's item → m2 gets `board_done`; done_at set); `move_owner_only`; `delete_rules`; `comment_notifies` (m2 comments on m1's item with mention a1 → m1 and a1 notified, m2 not); `checkin_respects_done_and_board` (upsert on a done item → error; upsert with an item from another board → error; create by group name works; label name "High" maps to the Priority label id); `due_digest` (item due today not done → one `board_due` for owner). Rollback message `ROLLBACK: boards rpcs ok`.
- [ ] **Step 2:** Run; expect "function … does not exist".
- [ ] **Step 3:** Write and apply migration `hub_board_rpcs`.
- [ ] **Step 4:** Re-run both blocks; only ROLLBACK messages. Verify nothing persisted (no `@hero-hub.test` users).
- [ ] **Step 5:** Commit `feat(hub): board RPCs, notifications, due digest, check-in functions`.

### Task 3: Boards page — shell, nav, read-only table and phone cards

**Files:**
- Create: `HeroHub_v104/js/boards.js`, `HeroHub_v104/css/boards.css`, `tests/boards/ui-test.js`
- Modify: `HeroHub_v104/index.html` (screen `<div id="boards" class="screen tool-screen">` with `tool-topbar` name "Boards" and `<div id="boards-root"></div>`; css + `defer` script tags), `HeroHub_v104/js/auth.js` (add `'boards'` to admin and manager ROLE_TILES and ALL_TILES), `HeroHub_v104/js/layout.js` (NAV Apps entry `['operations','boards','Boards','layout-kanban']` after Uniforms; SCREEN_WORDS), `HeroHub_v104/js/notify.js` (ROUTE add `boards`; KIND_TONE/KIND_ICON for the four kinds), `HeroHub_v104/js/icons.js` (add `layout-kanban` in the existing format if missing)

**Interfaces — Produces `window.hqBoards`:** `open(boardId?)`, `load()`, `render()`, `state` (read-only: boards, current, groups, columns, items, comments), `fmtValue(column, value) → html`, `onChange(fn)`. Opening `#boards?item=<id>` selects the item's board and opens its panel (Task 4).

- [ ] **Step 1:** Tests (`node tests/boards/ui-test.js <case>|all`, stubs for `hub_boards/…` selects and `rpc`): `nav_managers_only` (admin/manager see Boards; field tech doesn't and `goTo('boards')` shows nothing); `mine_first` (calls `hub_board_mine`, switcher lists own board first then others by owner name); `groups_and_columns` (inbox section first labelled "From others", sections in pos order, hidden columns not shown, label cells show name with label colour); `filter_from_others_sent` (From others filter shows only inbox items; Sent to others lists items with created_by = me on other boards with the board owner's name); `phone_cards` (390px: cards with title, status, due, priority; no page horizontal scroll); `big_board_renders` (150 items render < 300 ms; title column sticky on 820px).
- [ ] **Step 2:** Run; FAIL.
- [ ] **Step 3:** Implement. Realtime: subscribe to the five tables and reload the current board (debounced 250 ms).
- [ ] **Step 4:** PASS at 390 / 820 / 1300, light + dark, no console errors.
- [ ] **Step 5:** Commit `feat: boards page, navigation and table view`.

### Task 4: Editing, item panel and comments

**Files:** Modify `HeroHub_v104/js/boards.js`, `HeroHub_v104/css/boards.css`, `tests/boards/ui-test.js`

**Interfaces:** Consumes Task 2 RPCs. Produces `hqBoards.openItem(id)`, `hqBoards.addItem(groupId)`.

- [ ] **Step 1:** Tests: `inline_edit_calls_set` (editing a label cell calls `hub_board_set` with (item, column id, label id) only; date → `"2026-12-10"`; checkbox → true); `add_item_in_section`; `move_item` (drag and the "Move to…" menu both call `hub_board_move`; menu works by keyboard); `cannot_edit_others` (on another manager's board, cells are read-only except items I sent; "+ Add item" visible); `item_panel_fields_and_comments` (panel shows every visible column, "Sent by"; posting a comment inserts into hub_board_comments with mentions from `@Name` autocomplete; photo upload path `<item id>/<ts>.jpg` in `hub-board-media`); `deep_link_opens_item` (`#boards?item=x`); `delete_item_confirm`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (reuse `hqChatMedia`-style resize for photos). **Step 4:** PASS + existing cases. **Step 5:** Commit `feat: board editing, item panel and comments`.

### Task 5: Board settings — sections, columns, labels

**Files:** Create `HeroHub_v104/js/boards-admin.js`; modify `index.html` (script tag), `css/boards.css`, `tests/boards/ui-test.js`

**Interfaces:** Consumes direct owner writes to hub_board_groups / hub_board_columns / hub_boards (RLS owner-only). Produces `hqBoardsAdmin.open()` (owner only; button "Board settings" in the board header).

- [ ] **Step 1:** Tests: `rename_board`; `sections_crud` (add, rename, colour, reorder, delete moves its items to the first normal section after confirm; inbox can't be renamed/deleted); `columns_crud` (add each of the 10 types; rename; hide; reorder; delete custom asks to confirm; built-ins can't be deleted); `labels_editor` (add/rename/recolour/reorder labels; toggle "counts as done" for Status); `delete_used_label` (items using it render empty, no errors); `non_owner_no_settings`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit `feat: board settings`.

### Task 6: Send to others + Sent to others + command palette

**Files:** Modify `boards.js`, `HeroHub_v104/js/layout.js` (palette actions "Add to <name>'s board" for each other manager), tests.

- [ ] **Step 1:** Tests: `add_to_person` ("+ Add to… ▾" → pick Dylan → form with title, priority, due, notes → `hub_board_add_item(dylan board, title, null, {status?…})` only built-in keys); `sent_view_live` (Sent to others shows status/due and updates on realtime change; done rows collapse with a tick); `palette_add_to`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit `feat: send items to other boards`.

### Task 7: Import Tim's monday board (controller, after Tasks 1–2 are live)

- [ ] **Step 1:** Read monday board 18440537723 (`get_board_info`, `get_board_items_page` limit 500 includeColumns, and updates per item via `get_updates` where present).
- [ ] **Step 2:** As postgres, in one transaction: ensure Tim's board (`hub_board_mine` semantics for Tim's user id), rename sections to monday's 8 groups in order (keep inbox first), map built-ins (Status→status with labels Working on it/Done(done)/Stuck/Scheduled/Waiting on customer/Not started and their hex colours; Priority; Due date→due; Next step→notes, titled "Next step"), create label columns Location, Type, Ball is with, Source with same labels/colours, daterange "Work window", text "Customer / contact"; insert all 140 items with values and original created_at; insert monday updates as comments by Tim with original dates.
- [ ] **Step 3:** Verify: item count per section equals monday's; spot-check 10 items field by field; label colours. Record results.

### Task 8: Version, preview, screenshots (then routines after merge)

- [ ] **Step 1:** Bump to `8.37.0-materialm`, add boards.js/boards-admin.js/boards.css to the SW precache, run both test suites (boards + uniforms), push preview, send Tim screenshots (his imported board desktop + iPad + phone, item panel, settings, Add to…).
- [ ] **Step 2 (after "merge it"):** Switch the five routines (Response clock, Promise tracker, Quote chase, Friday summary, Day log): read each with `get_trigger`, rewrite only the monday steps to use `execute_sql` calling `hub_board_checkin_read()` / `hub_board_checkin_upsert(...)` with the "only these two functions, never any other SQL" rule, keep everything else verbatim, update with `update_trigger`; if a routine can't reach the Supabase connector, recreate it with the same schedule. Leave monday read-only; tell Tim to cancel monday after 2 weeks.
