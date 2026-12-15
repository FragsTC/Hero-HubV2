# On-Time module: design

Date: 2026-12-14
Status: approved by the owner 2026-12-14 (plan approved; build step by step, stopping after each step for the owner to test). Steps 1 to 4 built.

## Goal
Track whether each field tech starts the day on time, at the right place, using a one-tap phone check-in with location. Roll the results into a monthly late-start count per tech that feeds bonus eligibility on the tech career ladder.

## The standard
- Start time: 9:00 am in January, February, March. 8:00 am April through December.
- Monday, Wednesday, Friday: report to the office (2206 Page Road, Durham, NC 27703).
- Tuesday, Thursday: report to the tech's first job of the day.
- "On time" means checked in, inside the geofence, at or before the start time (plus grace).

## Settings (admin screen, never hard-coded)
- Start time by month range
- Report-to location by weekday (office, first job, or none)
- Office location (lat/lng) and geofence radius (default 150 m)
- Job site geofence radius (default 200 m)
- Grace window in minutes (default 0)
- Minimum GPS accuracy to accept a check-in (default 100 m)
- Shadow mode on/off (default ON)
- Late starts per month that cost bonus eligibility (default 2)
These are settings because the company may move to a 4-day rotation with Saturday coverage (so weekday rules must allow Saturday too).

## Tech check-in
- It is the first thing the existing "Start My Day" button (js/fieldops.js, Home card `#fo-myday-card`) does: the tap reads the location once, shows the result, then continues into the existing truck / engine-hours stepper unchanged. One button, not two.
- Read the location once (navigator.geolocation.getCurrentPosition, enableHighAccuracy). No background or all-day tracking. Never store a location outside a check-in tap.
- The check-in screen says in plain words that location is read only at the moment of the tap.
- Work out today's target: the office, or today's first job.
- Measure the distance to the target and compare the time to start time plus grace.
- Save: tech, date, check-in time, lat/lng, GPS accuracy, target type, target address, distance, minutes late, result.
- Results: ON TIME, LATE, WRONG LOCATION (outside the geofence), NO CHECK-IN (auto, if nothing by start + 60 min; step 4), LOW ACCURACY.
- GPS accuracy worse than the minimum: ask the tech to try again. After 2 tries, save as LOW ACCURACY for a manager to review instead of blocking.
- Clear result screen: green "On time, 7:54 at Office" or red "Late, 8:12".
- Only one counted check-in per tech per day. Later taps are logged but don't change the result.

## First job addresses (Tue/Thu) (step 2)
- Swappable source behind one interface. Sources:
  1. ServiceMinder jobs already synced into hub_sm_jobs (live; agents linked to people/trucks in hub_sm_agents) — the default.
  2. Manual: CSV upload of tomorrow's schedule, or a manager screen to set each tech's first job address (overrides).
  3. Later: a direct ServiceMinder API connector.
- Geocode each address once (US Census geocoder via an Edge Function) and save it. If it fails, flag it for the manager.
- If the first job changes, the target is whichever job is first as of 7:00 am that day (snapshot at 7:00 am).
- The ServiceMinder pilot gate (owner only) must stay intact: techs never see other customers' details; the lookup runs inside the database.

### Step 2 as built (2026-12-15)
- One interface, `hub_private.ontime_first_job(uid, day)`: manager override, then the uploaded CSV, then ServiceMinder (`hub_private.ontime_fj_serviceminder`: the earliest job that day, status scheduled or completed, not removed, on the tech's own agent or their home truck, no calendar agent). A later direct ServiceMinder API connector replaces that one function.
- 7:00 am snapshot: an hourly pg_cron tick (minute 1, so 7:01 Eastern in EST and EDT) freezes the ServiceMinder answer per tech in `hub_ontime_snapshots`; a check-in after 7:00 takes it first if missing. Overrides and CSV uploads always win, whenever made (manager intent wins); clearing an override falls back to the CSV or the frozen 7:00 job.
- Geocoding: the `hub-geocode` Edge Function (US Census geocoder, Public_AR_Current) works a queue in `hub_ontime_geocodes`, keyed by normalized address, so each address is geocoded once. A manager can type a lat/lng for an address the map can't find.
- No first job: not expected (reason `no_first_job`).
- A first job whose address can't be placed (reason `target_unknown`): the tech still checks in; the tap is saved with a new result, NEEDS REVIEW, with the location and minutes late but no distance. Not WRONG LOCATION (that would blame the tech for a bad address) and not LOW ACCURACY (the GPS was fine). Step 3's excuse flow is where a manager settles it.
- Test Mode: an admin sets a test first job (address or lat/lng); presets At the First Job and 500 m Away From the Job.

## Manager screens
1. Today board (step 1): each expected tech as a card, green / red / gray, with check-in time, place, distance. Works on a phone.
2. Excuse (step 3): reasons weather day, first job canceled or moved, approved appointment, GPS or app issue, other. Note required. Record who and when. Excused days don't count.
3. Monthly scorecard (step 3): per tech counts of on time, late, wrong location, no check-in, excused (and low accuracy), plus a flag when late starts reach the bonus limit (step 4: Loses Bonus, only with shadow mode off). Export CSV.
4. Settings screen for everything above (step 1).

### Step 3 as built (2026-12-16)
Migration `docs/migrations/20261216120000_ontime_step3.sql`; UI in `js/ontime.js` (Today cards, new Scorecard tab); demo in `js/demo/seed-ontime.js`; tests `tests/ontime/db-test-step3.sql`, `tests/ontime/scorecard-test.js`.
- **Excuse** (`hub_ontime_excuse`): managers only. Reasons exactly Weather Day, First Job Canceled or Moved, Approved Appointment, GPS or App Issue, Other (stored as weather, job_changed, appointment, gps_issue, other in the step 1 `excuse_reason` column). A note is required (refused when blank, 500 characters at most). Who and when go in `excused_by` / `excused_at`. Changing an excuse overwrites it. The original result is never changed. A manager can't excuse or review their own real day.
- **Remove Excuse** (`hub_ontime_unexcuse`): clears the excuse. Every excuse, removal and review is also written to a new log, `hub_ontime_day_log` (who, when, reason, note, result; managers read it), so who removed an excuse and when is kept.
- **A day with no row** (nobody checked in, or an appointment known ahead): Excuse creates the row with source `manual`, result `no_checkin`, excused. Only for a tech expected that day (not a day off, time off or holiday) and up to 31 days ahead. If the tech then checks in that day, the tap takes over the row (time, place, result) and the excuse stays (`ontime_check_in_at` replaced for only that). Removing the excuse from a manual row with no tap deletes it when the day is today or later (nothing happened yet) and keeps it as a No Check-In for a past day. Step 4's auto No Check-In will skip days that already have a row.
- **Needs Review and Low GPS** (`hub_ontime_review`): a manager can excuse the day, or set the result it counts as, On Time or Late, with a required note (`review_result`, `review_note`, `reviewed_by`, `reviewed_at`). The original result stays in `result`. Clear Result puts it back to Needs Review. Only these two results take a review; Late or Wrong Location can only be excused.
- **Test check-ins** (is_test, admin Test Mode) can be excused and reviewed from the Today board with Show Test Check-Ins on (only rows that exist; no manual test rows). They never count and never appear on the scorecard.
- **Counting rule** (scorecard, per tech per calendar month, real rows only): an excused day counts only as Excused. Otherwise, by the counted result (`coalesce(review_result, result)`): On Time, Late, Wrong Location, No Check-In, or Needs Review (needs_review and low_accuracy not yet settled, shown as one column). **Late starts = Late + Wrong Location + No Check-In, not excused.** Needs Review days are not late starts until a manager settles them. The bonus flag (late starts at or over the limit, default 2) is step 4; the scorecard shows the count and colors it red at the limit.
- **Scorecard tab**: month arrows and This Month; one row per active field tech (plus anyone with days that month, marked Inactive); a table on laptops, cards on phones. "Shadow, Not Counting" banner while shadow mode is on. Tap a tech for their days (date, result, time, place, distance, minutes late, excuse with note, who and when) with Excuse, Change Excuse, Remove Excuse and Set Result. A day with nothing recorded is excused from the Today tab (day arrows).
- **CSV**: Export CSV (one row per tech: Tech, Month, On Time, Late, Wrong Location, No Check-In, Needs Review, Excused, Late Starts, Late Start Limit, Days Recorded, Shadow Mode) and Export Days (one row per recorded day with the excuse and review details), as Blob downloads named `on-time-scorecard-YYYY-MM.csv` / `on-time-days-YYYY-MM.csv`. Cells that start like a formula are prefixed with an apostrophe.
- **Privacy**: `ontime_day_json` (replaced, every old key kept) adds the counted result (`final`), `late_start`, `review_result`; the excuse note and the manager names go to managers only. A tech sees only their own excuse reason ("Excused by your manager: Weather Day." on the check-in result).
- No notification to the tech when a day is excused (left out on purpose while shadow mode runs).

### Step 4 as built (2026-12-17)
Migration `docs/migrations/20261217120000_ontime_step4.sql` (not applied yet); UI in `js/ontime.js` (Scorecard, Test Mode) and `js/ontime-checkin.js`; demo in `js/demo/seed-ontime.js`; tests `tests/ontime/db-test-step4.sql`, `tests/ontime/autocheck-test.js`.
- **Auto No Check-In** (`hub_private.ontime_auto_mark`, run by the hourly tick `hub_private.ontime_tick`, which keeps all of step 2's work): every active field tech who is expected that day (`ontime_target` expected; `target_unknown` counts) and has no row by start time + 60 minutes Eastern gets a row with result `no_checkin`, source `auto`, and the target, start time, grace and the current shadow setting filled in like the manual path. When the grace is longer than an hour the mark waits for start + grace. The tick runs at minute 1, so it lands at 9:01 for an 8:00 start and 10:01 for 9:00. Insert only (on conflict do nothing): idempotent, and it never touches a tap, a manual excuse or an earlier auto row. Test rows are never auto-marked.
- **Catch-up and go-live**: each tick looks at today and the 7 days before, but never before `ontime_auto_from` in `hub_private.settings`, which the migration sets once to its own Eastern date. History is never back-filled. With the setting missing nothing is marked.
- **Time off or a holiday approved later**: inside that 7-day window an auto row with no tap and no excuse is deleted again when the day turns out to be approved time off or a company holiday (never a No Check-In). Other later changes (a first job removed, a tech made inactive) leave the row for a manager to excuse.
- **A late tap takes over the auto row**, like step 3's manual takeover (`ontime_check_in_at` replaced): the tap's time, place and result (normally Late or Wrong Location) go on the row, source becomes `tap`, and an excuse already on it stays. A tap that loses an insert race to the tick takes the new auto row over too. A weak-GPS first try on such a day gets the usual Try Again (step 3 answered "already" there; fixed). On the phone, Start My Day still shows the check-in on a day marked No Check-In, with a line saying why. Removing an excuse from an auto row keeps it as a No Check-In.
- **Bonus flag rule** (`hub_ontime_scorecard` replaced, every old key kept; new `counted_late_starts`, `bonus_flag` per tech and `bonus_on` at the top): `bonus_flag` = shadow mode is off now AND the tech's late starts that month recorded with `shadow = false` (not excused, real rows) >= `late_limit`. Days recorded while shadow mode was on never count toward the bonus, even after shadow mode is turned off. While shadow mode is on the flag is always false and the "Shadow, Not Counting" label stays.
- **Scorecard**: a Bonus column on laptops (Loses Bonus, On Track, or Not Counting while shadow mode is on), a Loses Bonus badge on phone cards, a red line at the top naming how many techs lose the bonus, a Loses Bonus line in the tech's month (or "N of L late starts counted"), and "Recorded in shadow mode, doesn't count toward the bonus" on such days. Auto days read "No check-in within an hour of the 8:00 AM start · Marked Automatically". Export CSV has a Loses Bonus column (after Late Start Limit); Export Days adds How Recorded (Check-In, Automatic, Manager) and Recorded in Shadow Mode.
- **Test Mode**: Run No Check-In Check (`hub_ontime_test_autocheck(p_fake_at)`, admins only) runs the same check for the admin themself at the Test Mode fake date and time, against test rows only (it never reads or writes a real row, so a fake time can never create a real one). It answers Not Yet (with the time it would mark), Marked, Already, or why nothing is expected. Then Try the Check-In shows a late tap taking the test row over.
- **No notifications**: neither managers nor techs are notified of an auto No Check-In (the Today board shows it).
- **Demo** (`?demo`): no hourly tick. Earlier days this month carry sample auto rows and are recorded with shadow mode off, so switching Shadow Mode off in Settings shows Loses Bonus on the Scorecard.

## Shadow mode
While on, record everything and show it to managers, but label the scorecard "Shadow, not counting" and never set the bonus flag. Run 3 to 4 weeks first.

## Who is expected
Active field-role staff. Approved time off and company holidays are never a NO CHECK-IN. On a first-job day, a tech with no first job isn't expected.

## Time zone
America/New_York throughout.

## Style and copy
Match Hero HQ (DESIGN.md). Window Hero brand colors already in the app; no gold, no violet. Plain language. No em dashes in UI text. Title Case labels per app convention.

## Testing
Admin-only Test Mode (in On-Time settings): fake time, date, and location (presets: at the office, 500 m away, poor GPS; custom lat/lng). Test check-ins are flagged `is_test` and never count on scorecards or the Today board's real view. Plus demo mode support and automated tests.

## Build order
1. Settings, data model, the check-in for office days, and the Today board.
2. Tue/Thu first-job targets with the daily import screen.
3. Excuse flow and the monthly scorecard with CSV export.
4. Auto NO CHECK-IN marking and the bonus flag (respecting shadow mode).
