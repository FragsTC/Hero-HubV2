# On-Time module: design

Date: 2026-12-14
Status: approved by the owner 2026-12-14 (plan approved; build step by step, stopping after each step for the owner to test)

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
