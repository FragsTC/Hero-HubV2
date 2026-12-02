# Management Boards: design

Date: 2026-12-02 · App: Hero HQ (static HTML/vanilla-JS PWA in this folder, MaterialM design, Supabase project nppnaqupnfxxfbnihcoy; migrations live in the drone-quote-calculator repo under `supabase/migrations/`, applied with the Supabase MCP).

## Why

Tim (Director of Sales and Operations, admin in Hero HQ) runs his day from a monday.com board ("Tim's Work Board", 140 items) that is filled partly by hand and partly by five scheduled Claude check-ins that read his Outlook. He wants everything in one place: the board should live in Hero HQ, and the whole management/ownership team (Tim, Daniel James the owner, Dylan Harris and Ryan Sheridan; i.e. Hero HQ roles admin + manager) should each have their own board, see each other's, and hand work to each other. monday.com is then retired.

## Goals

- **One board per manager**, owned by that person, customizable by them: sections (groups), columns, status labels and colours.
- **Open within the management team**: any admin/manager can open and read any manager's board. Field techs and sales never see boards (not in the menu, blocked by the database).
- **Add to someone else's board**: from your board (and the command palette) "+ Add to… [person]" creates an item on their board. It lands in their **From others** section, they get a notification, and it is ONE shared item: the sender sees its live status in a **Sent to others** view on their own board.
- **Comment thread on every item** (like monday "Updates"): text, photos, @mentions, with notifications.
- **Table view first**, grouped by section, with an "All / From others / Sent to others" filter; works on phone, iPad and desktop.
- **Notifications**: someone adds an item to your board; someone comments on an item you're part of (board owner, sender, @mentioned); an item you sent is marked done; a daily "due today" reminder per person.
- **Move over from monday and retire it**: one-time import of Tim's Work Board (sections, labels, colours, values, Done items), then switch the five check-ins that write to monday to write to Tim's Hero HQ board instead.

## Non-goals (this version)

- Kanban, calendar or Gantt views; board automations; formulas; dependencies; subitems; time tracking; file columns; per-item activity history beyond comments; dashboards across boards. (Kanban and showing due dates on the Hero HQ Calendar are the likely next step.)
- Boards for field techs or sales.
- Sync with monday (it's a one-way, one-time import).

## Anti-goals

- A field tech or sales person ever reading a board, item or comment.
- A check-in routine able to touch anything other than items on Tim's board (it must not read or write chat, profiles, payroll, etc.).
- Losing data from the monday board in the move (every item, section, label, colour and value must come across; Done items included).
- Editing an item on someone else's board that you didn't send (see permissions).
- Two people editing at the same time silently overwriting each other's whole board (per-field writes, not whole-board saves).

## Approaches considered

1. **Built into Hero HQ (chosen by Tim).** Boards, sections, columns, items and comments in Hero HQ's own database (Supabase), same logins, notifications and permission model as the rest of the app. Check-ins write through one narrow database function. Most work up front; no monthly fee; only the features we build.
2. Keep monday underneath and show/edit it inside Hero HQ through monday's API (stored API key, edge function). Quicker and keeps every monday feature, but keeps paying monday for 4 seats, depends on monday being up, and doesn't retire it. Rejected.
3. Store each whole board as one JSON document (like `hub_content`). Simplest, but concurrent edits overwrite each other and sending items between boards is awkward. Rejected.

## Decided

### Who can do what (Tim confirmed exactly this)
- Management = active `hub_staff` with role `admin` or `manager` (`public.hub_is_manager()`).
- **Your own board**: full control: items, sections, columns, labels, order, board name.
- **An item someone sent you**: both you and the sender can edit it (any field, move it between your sections is yours only) and comment.
- **Someone else's board**: open and read everything, comment on any item, and **add items** to it (they arrive in that board's From others section). You cannot rearrange their board, edit their columns/sections, or edit their items you didn't send.
- Deleting an item: board owner, or the sender for an item they sent.
- **A manager who is deactivated or loses the manager role** *(builder's call)*: their board stays (readable by the remaining managers; admins can move/archive its items); items they sent stay on recipients' boards but they lose edit rights; they get no further notifications.

### Board structure
- Every manager gets a board automatically (created on first open, named "<First name>'s board"). Only one board per person in this version.
- **Sections** (groups): ordered, named (emoji allowed), collapsible, colour accent. Every board has a fixed **From others** section pinned to the top (can't be deleted or renamed; items move out of it when the owner drags/moves them). A **Done** section is just a normal section the owner may have.
- **Built-in item fields** on every board (can be renamed or hidden, not deleted), so items sent between boards and items from check-ins always have somewhere to land: Title, Status, Priority, Due date, Next step/notes (long text). Status and Priority are label columns whose labels the owner can edit; each Status label has a "counts as done" flag (like monday) used for the Done notification, the "Sent to others" done tick, and the check-ins' "never touch Done" rule.
- **Custom columns** the owner can add/rename/reorder/hide/delete, types: text, long text, label (single choice, custom labels + colours), dropdown (multiple choice), person (management member), date, date range, number, checkbox, link.
- Item values are stored per column, so adding/deleting a column never rewrites items.
- **"Sent to others"** is a view on the sender's board (not a section): all items the person created on other people's boards, with board owner, status, due date; done ones collapse.

### Sending an item
- From your board or the command palette ("Add to Dylan's board"): title (required), priority, due date, notes; optional values for the recipient's other columns are not offered (they don't exist on your board). The item gets `created_by` = sender and lives on the recipient's board in From others.
- The recipient gets a notification "Tim added: <title>" linking to the item.
- When the item's Status changes to a done label, the sender gets "Dylan finished: <title>".

### Comments
- Thread per item, newest at bottom, text + photos (same in-browser resize and private-bucket pattern as chat media), @mention any management member (autocomplete), edit/delete your own comment. Notifications to the board owner, the sender, and @mentioned people (never to yourself).

### Notifications
- Through the existing `hub_private.notify(...)` path (in-app list + push), new kinds `board_item` (added to your board), `board_comment`, `board_done`, `board_due`. URL `#boards?item=<id>` opens the board with that item open.
- Daily "due today" reminder: one notification per person listing how many items on their board are due today/overdue and not done, sent at about 7:30 AM ET on weekdays (Supabase pg_cron or an existing scheduler; builder's call on mechanism).

### Screens
- New **Boards** page in the menu (Apps section, icon `layout-kanban` or similar), visible only to admin/manager. Top bar shows the page name like other pages; a board switcher (your board first, then the others by name) and the filter (All / From others / Sent to others) sit at the top of the page. *(Builder's call: the "Mine" filter was dropped; a personal board is already yours.)*
- **Table view**: sections as collapsible blocks; rows with the title first, then columns; inline editing (click a cell: label picker, date picker, text); "+ Add item" at the bottom of each section; drag to reorder/move between sections (with keyboard/menu alternative); horizontal scroll inside the table on narrow screens with the title column sticky. Phones show each item as a compact card (title, status, due, priority) instead of a wide table.
- **Item panel** (side sheet on desktop/iPad, full-screen on phone): all fields, comment thread, "sent by", board, created/updated time.
- **Board settings** (owner only): rename board, manage sections, manage columns and labels.
- Follows MaterialM tokens, light and dark, the existing top-bar title pattern, and the app's dialog/sheet patterns.

### Move from monday (one-time, by the builder)
- Read Tim's Work Board (monday board 18440537723) with the monday MCP: 8 groups, 140 items, 11 columns (Status, Location, Type, Priority, Due date, Work window, Customer / contact, Next step, Ball is with, Source), including Done items and each label's colour and done flag, plus each item's updates (comments) if any.
- Create Tim's Hero HQ board with the same sections in the same order and the same columns: Status/Priority/Due date/Next step map to the built-ins; Location, Type, Ball is with, Source become label columns with the same labels and colours; Work window a date range; Customer / contact text.
- Import every item into its section with its values and original created date; monday updates become comments authored by Tim with their original dates.
- Verify counts (items per section, values) against monday before retiring it. Keep monday read-only for 2 weeks as a fallback, then Tim cancels it.

### Switching the check-ins
- Five scheduled routines currently write to the monday board: **Response clock, Promise tracker, Quote chase, Friday summary, Day log** (trigger ids trig_01GjbLfoLWLpVzBzpRPmUYVf, trig_01NAmQLjfyuFCnNxavhXwkti, trig_01URuvJzZGudPLA9GRoqVHSz, trig_01AkXbQjTJcvBQeiLxLkQWuk, trig_019814a72Fha1kBzhCtNKVyH). Each reads the board, updates matching items' Next step/Status/Due date or creates items in a named section, and never changes Done items.
- Add database functions they call instead (security definer, `search_path=''`), the only thing they may use: read Tim's board (sections, columns, labels, items with ids) and add-or-update an item on Tim's board. Updates take the item id the routine read first; a new item is created only when no existing item matches (routine decides by reading the board first, case-insensitive title/contact); the function refuses to change items whose Status is a done label. They write as "Claude (check-in)" so comments/notifications show where it came from. *(Builder's call on matching.)*
- **Fencing (Tim's decision, option 1):** routines reach these functions through the Supabase connector (`execute_sql`), and their prompts say to call only these two functions and nothing else. This is the same trust level as today (the monday connection could change anything in monday; the prompts keep it to the Work Board). The connector itself can technically reach all Hero HQ data. A locked-down alternative (an edge function with its own key that only accepts these two calls) was offered and not chosen for now; it can be added later without changing the board.
- If a routine can't reach the Supabase connector, recreate it with the same prompt (rewritten) and schedule; its run history starts fresh. *(Builder's call; check during the build.)*
- Rewrite each routine's prompt: swap the monday steps for these functions, keep everything else the same. Do this only after the import is verified, all five in one go, and keep monday read-only meanwhile.

### Shipping
- Usual Hero HQ flow: migrations applied to Supabase (additive), app work on the preview branch, screenshots to Tim, live only after he says "merge it".
- Tests: RLS/permission checks in rolled-back SQL transactions with `@hero-hub.test` users only; UI tests in `tests/` with the existing Playwright harness and HubDB stubs.

## Left to the builder

- Exact table/column names and indexes; how values are stored per column; realtime subscriptions.
- Visual details within MaterialM; empty states; the exact phone card layout.
- The daily reminder mechanism.
- Drag-and-drop implementation and its keyboard alternative.
- How the import script is run (one-off script vs. migration), as long as it's verified against monday before retiring it.
