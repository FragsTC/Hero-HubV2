# On-Time module: design

Date: 2026-12-14
Status: approved by the owner 2026-12-14 (plan approved; build step by step, stopping after each step for the owner to test). Steps 1 to 3 built.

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
3. Monthly scorecard (step 3): per tech counts of on time, late, wrong location, no check-in, excused (and low accuracy), plus a flag when late starts reach the bonus limit. Export CSV.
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
