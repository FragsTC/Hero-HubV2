# Company Calendar week view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Company Calendar month grid (dashboard card and Calendar page) with the Mon to Fri week time-grid Tim approved, with timed and colored events, people on blocks, named colors, and a hook for Outlook meetings.

**Architecture:** A new pure model file (`js/cal-model.js`) does all date, layout and color math and is tested in Node. `js/company-calendar.js` is rewritten as the view: it keeps its loader (events, time off, staff names, live updates) and draws Week / Day / Month into `.hq-cal-card` roots, in a `dash` mode (dashboard card) or `page` mode (Calendar page). The add-event dialog in `js/timeoff.js` grows times, all day, color, people, and an edit mode. One small migration adds the company-wide color names.

**Tech Stack:** Vanilla JS PWA (`HeroHub_v104`), Supabase (`nppnaqupnfxxfbnihcoy`), Playwright UI tests with the faked `HubDB` (`signedInPage` from `tests/boards/ui-test.js`), plain Node asserts for the model, rolled-back SQL test.

**Spec:** `docs/superpowers/specs/2026-12-15-calendar-week-view-design.md` (Tim "go" 2026-12-15 11:47 AM ET). Approved look: `docs/mockups/calendar-week/index.html`; copy its CSS values (sizes, radii, colors, spacing) rather than re-inventing them.

## Global Constraints

- Mon to Fri only. Hours 7 AM to 6 PM, 72px per hour, grid scrolls. Days and times are Eastern.
- Everyone reads events. Only `admin`/`manager` add, edit, delete, recolor, name colors. Techs never see Outlook meetings or the My Outlook toggle.
- Techs keep seeing who's out by name (as today). Managers also see pending time off in the pending style (as today).
- 8 swatches (light / dark): blue `#0074BA`/`#0a84d0`, sky `#1E7FBF`/`#2A9FE0`, navy `#10202E`/`#5A6F8A`, teal `#0B7A65`/`#14907a`, green `#2F7D3E`/`#3f9a50`, gold `#A86E00`/`#c08a1a`, coral `#C8384F`/`#e0566b`, slate `#5F6B76`/`#6f7d8a`. Type defaults: event blue, meeting navy, training teal, other slate, outlook sky. No purple, no gradients, no glow.
- Profile photos are out of scope; avatars are colored initials, but the avatar helper takes an optional photo URL.
- Old events with no `start` keep working and show in the All day row. Every existing reader of `hub_calendar_events` keeps working.
- Migration: `docs/migrations/YYYYMMDDHHMMSS_name.sql`, rolled-back DB test, applied to live only with Tim's OK at his desk.
- Version bump everywhere `8.76.102` appears (index.html, service-worker.js, tv.html, js/asset-scan.js) to `8.76.103`.

## Review Focus

1. **An old event with no times** (and a holiday) shows in All day, never at midnight or 7 AM; its pop-out says "All day".
2. **An event outside 7 AM to 6 PM** (6:30 AM huddle, 7 PM party) is clamped to the grid edge with its real time in the label, never hidden.
3. **Three events at the same time in a narrow column** stay readable (cascade), and the pop-out opens the one tapped.
4. **A week crossing a month** (Mon Dec 28 to Fri Jan 1) shows the right days, mini month and month label ("Dec 2026 – Jan 2027").
5. **A tech** sees no "+", no empty-hour tile, no swatches or edit buttons, no Outlook toggle, and a read-only pop-out.

---

### Task 1: Calendar model

**Files:**
- Create: `HeroHub_v104/js/cal-model.js` (attaches `window.hqCalModel`; also `module.exports` when `module` exists, for Node)
- Test: `tests/calendar/model-test.js` (Node asserts; run `node tests/calendar/model-test.js`)

**Interfaces:**
- Produces:
  - `PAL` `{ key: [name, light, dark] }` and `TYPE_COLOR` `{ event:'blue', meeting:'navy', training:'teal', other:'slate', outlook:'sky' }`
  - `colorOf(ev, dark:boolean) -> hex` (uses `ev.color`, else the type default, else blue)
  - `toMin('HH:MM') -> number|null`; `evTimes(ev) -> { allDay:boolean, s:number, e:number }` (no/invalid `start` or `allDay:true` -> allDay; missing `end` -> s+60; end<=start -> s+30)
  - `range(s, e) -> string` ("9 – 10 AM", "8:30 – 9:15 AM", "11 AM – 12 PM")
  - `monday(dayKey) -> dayKey`, `weekDays(mondayKey) -> [5 dayKeys]`, `addDays(dayKey, n)`, `weekLabel(mondayKey) -> "December 2026" | "Dec 2026 – Jan 2027"`
  - `layoutDay(items:[{id,s,e}], opts:{ h0:420, h1:1080, hourPx:72, cascade:boolean }) -> [{ id, top, height, col, cols, left, width, clampedStart, clampedEnd }]` (`left`/`width` are CSS strings; side by side when `cascade` false, else 18px steps)
  - `initials(name) -> 'TC'`

- [ ] **Step 1: Write the failing tests** for: `evTimes({date,title})` is allDay; `evTimes({start:'07:30',end:'08:00'})` -> s 450, e 480; `range(540,600)==='9 – 10 AM'`, `range(510,555)==='8:30 – 9:15 AM'`, `range(660,720)==='11 AM – 12 PM'`; `monday('2026-12-20')==='2026-12-14'`; `weekLabel('2026-12-28')==='Dec 2026 – Jan 2027'`; `layoutDay` with 780–900 and 840–900, cascade false -> cols 2, widths `calc(50% - 4px)`; cascade true -> second left `20px`; an item 390–450 (6:30 AM) -> top 0 and `clampedStart` true; `colorOf({type:'training'},false)==='#0B7A65'`, `colorOf({type:'event',color:'gold'},true)==='#c08a1a'`.
- [ ] **Step 2: Run** `node tests/calendar/model-test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `cal-model.js` (port `layout`, `tr`, `monOf` from the mockup's script).
- [ ] **Step 4: Run** the test. Expected: all PASS.
- [ ] **Step 5: Commit** `Calendar model: times, layout, colors`.

### Task 2: Color names (migration)

**Files:**
- Create: `docs/migrations/20261215190000_calendar_color_names.sql`
- Test: `tests/calendar/db-test.sql` (same pattern as `tests/ontime/db-test.sql`: migration inlined at `-- @@MIGRATION@@`, fake users, ends by raising a PASS/FAIL report)

**Interfaces:**
- Produces: table `public.hub_calendar_settings (id int primary key default 1 check (id = 1), color_names jsonb not null default '{}', updated_at timestamptz default now(), updated_by uuid)`; RLS: select for `public.hub_is_staff()`, insert/update for `public.hub_is_manager()`; seeded row with `{"blue":"Company events","sky":"Outlook meetings","navy":"Huddles","teal":"Training","coral":"Team events","slate":"Trucks and gear"}`. Realtime publication added like other hub tables.

- [ ] **Step 1: Write the DB test** checks: tech reads row; tech update affects 0 rows / is refused; manager updates `color_names`; second row insert refused (check constraint).
- [ ] **Step 2: Run** it with the migration marker empty. Expected: FAIL (relation does not exist).
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** the built test via Supabase `execute_sql`. Expected: final raise lists all PASS (and everything rolled back).
- [ ] **Step 5: Commit.** Do NOT apply to live; it is shown to Tim with the PR.

### Task 3: Add / edit event dialog

**Files:**
- Modify: `HeroHub_v104/js/timeoff.js` (`window.addCompanyEvent`)
- Modify: `HeroHub_v104/css/company-calendar.css` (swatch and switch styles)
- Test: `tests/calendar/ui-test.js` (new; cases `add-timed`, `add-allday`, `edit-delete`)

**Interfaces:**
- Consumes: `hqCalModel.PAL`, `TYPE_COLOR`, `colorOf`
- Produces: `window.addCompanyEvent(opts?: { date?:dayKey, start?:'HH:MM', id?:string })`. With `id` it opens in edit mode (title "Edit event", values filled, a Delete button with the existing confirm copy). Saved record keys: `id,title,date,type,note,start,end,allDay,color,people` (`people` = staff user ids, `[]` = Everyone).

- [ ] **Step 1: Write failing UI tests:** `add-timed` fills title, 12/17, Starts 07:30, Ends 08:00, picks gold, saves -> stored record has `start:'07:30', end:'08:00', allDay:false, color:'gold'`; `add-allday` turns All day on -> Starts/Ends hidden, record `allDay:true`, no `start`; Holiday type forces All day; `edit-delete` opens an existing event by id, changes the end, saves the same id; Delete removes it.
- [ ] **Step 2: Run** `BASE=http://127.0.0.1:8805/ node tests/calendar/ui-test.js add-timed,add-allday,edit-delete`. Expected: FAIL.
- [ ] **Step 3: Implement.** Fields in mockup order: What is it, Date, Type, All day switch, Starts, Ends, Color (8 swatches + name line, default from type, follows type changes until the user picks one), Who's coming (Everyone, or tap staff names), Note. Ends must be after Starts ("End time has to be after the start."). Keep the existing year checks and past-date confirm.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Week and Day grid (dashboard card)

**Files:**
- Modify (rewrite render path): `HeroHub_v104/js/company-calendar.js`
- Modify: `HeroHub_v104/css/company-calendar.css`
- Modify: `HeroHub_v104/index.html` (`#hq-cal-card` header markup: stepper, Today, Open calendar, Week/Day switch, + Event; load `js/cal-model.js` before `company-calendar.js`)
- Test: `tests/calendar/ui-test.js` cases `week-grid`, `overlap`, `weather`, `tech`

**Interfaces:**
- Consumes: Task 1 model; Task 3 `addCompanyEvent(opts)`
- Produces: per-root state `{ view:'week'|'day'|'month', mon, sel, mode:'dash'|'page' }`; `hqCal.renderAll()`; blocks are `button.hq-ev[data-ev=<id>]`; empty-slot tile `button.hq-slot[data-slot="<day>|<min>"]`.

- [ ] **Step 1: Write failing tests** (desktop 1440 and 1100 widths, light and dark): `week-grid` 5 tabs Mon–Fri, selected tab white, today dot; a 7:30–8:00 event block top = 36px, label "Safety huddle"; an untimed event appears in `.hq-cal-allday`; 1-hour event with 3 people shows 3 `.av i` and "+N"; a 45-minute event shows no avatars. `overlap` at 1100px: 1–3 PM and 2–3 PM on the same day -> second block has class `casc` and both titles visible (not ellipsis-only). `weather` day column has class `wx`. `tech` (role field): no `.hq-slot` on click, no "+ Event", pop-out has no swatches or buttons. Dashboard card grid height 420px and `scrollTop` puts the hour before now at the top.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the dash mode from the mockup: header, day tabs, All day row (weather, holiday, who's out with names, all-day events), grid, blocks (title, `range`, mail icon for Outlook, avatars 20px 4px apart white ring max 3 + "+N", only when height >= 58 and width >= 84 and not cascaded-under), narrow/tight classes after render, weather tint + label, empty-half-hour "+" tile -> `addCompanyEvent({date,start})`, pop-out (date, start/end selects that save on change for managers, place, note, tags, people, swatches with name, "Add a note for the team" editing `note`, pencil -> edit mode). Escape and outside click close the pop-out. Keep live updates via the existing `HubDB.subscribe`.
- [ ] **Step 4: Run** tests. Expected: PASS. Also run `tests/dashboard/dashboard-test.js` (calendar widget is on it). Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 5: Calendar page (side panels, Month, named colors) and phone

**Files:**
- Modify: `HeroHub_v104/js/company-calendar.js`, `HeroHub_v104/css/company-calendar.css`, `HeroHub_v104/index.html` (`#calendar .hq-cal-card.is-page`)
- Modify: `HeroHub_v104/js/demo/seed-ops.js` (give demo events times, colors and people so the demo looks like the mockup)
- Test: `tests/calendar/ui-test.js` cases `page`, `month`, `names`, `phone`

**Interfaces:**
- Consumes: Task 2 `hub_calendar_settings.color_names`; Tasks 1, 3, 4
- Produces: `hqCal.colorNames` (cached, live-updated)

- [ ] **Step 1: Write failing tests:** `page` shows mini month with its own arrows (changing month does not move the grid), Today list with ranges and "View day", Who's out this week with names (tech too) and PTO/sick/pending tags for managers, Calendars toggles (My Outlook hidden until meetings exist). `month` Mon–Fri month grid, click a day -> Day view on that day. `names` manager renames gold to "HOA walks" -> legend and swatch name update, tech sees the new legend, tech has no "Name colors". `phone` 390px: tabs pick a day, one-day timeline, no side panels, no Week/Day switch, FAB "+ Event" for managers only (existing `hhFab`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** page mode, Month view (page only), legend from `colorNames` + "Name colors" dialog writing `hub_calendar_settings`, phone layout. Remove the old month-grid code paths and phone hero strip they replace; keep `hqDayPop`/`renderCalendar` wrappers in `timeoff.js` working or remove their calendar-only uses.
- [ ] **Step 4: Run** tests plus `tests/timeoff`, `tests/mobdash`, `tests/demo`. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 6: Outlook meetings hook, readers check, version, PR

**Files:**
- Modify: `HeroHub_v104/js/company-calendar.js` (meetings loader)
- Modify: version files (index.html, service-worker.js, tv.html, js/asset-scan.js)
- Check (no change unless broken): `js/mob-dash.js`, `js/weather-days.js`, `docs/migrations/20261207190000_tv_hq_spotlight.sql`, On-Time migrations that read `hub_calendar_events`
- Test: `tests/calendar/ui-test.js` case `meetings`

**Interfaces:**
- Consumes: `hub_meetings` (workspace step 3: `owner, title, starts_at, ends_at, all_day, place, people, deleted`, plus `color` added in that step)
- Produces: `loadMeetings() -> []` for managers; returns `[]` without error when the table does not exist (Postgres `42P01` / PostgREST `PGRST205`), and the My Outlook toggle stays hidden.

- [ ] **Step 1: Write failing test** `meetings`: with a faked `hub_meetings` table, a manager sees an outlined-icon sky block "Ops sync" with "Only you" tag and "Open in Outlook"; a tech sees nothing; with the table missing, the page loads with no error and no toggle.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the loader and merge meetings into the grid (type `outlook`); color change on a meeting writes `hub_meetings.color` for the owner only.
- [ ] **Step 4: Run** the full calendar test file and the readers' tests (`tests/mobdash`, `tests/tv`, `tests/ontime/ontime-test.js`). Expected: PASS. Grep confirms readers only use `date`, `title`, `type`, `note`, `scope`.
- [ ] **Step 5: Bump version to 8.76.103, commit, push, mark PR #157 ready** with the migration shown for Tim's OK. Tim tests the Vercel preview on his phone.
