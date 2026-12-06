# Shop TV leaderboard

Date: 2026-12-06
Status: design, waiting for approval
Mockup: https://claude.ai/artifact/KcSrjdy7GLpH1vMTAE8Mt6 (version 14; buttons under the TV play every moment)

## Goal

A large animated points board on the shop TV that makes upsells (and the service behind them) a friendly competition. It runs all day without anyone touching it, shows live changes within seconds, and never shows a dollar amount.

## Who uses it

| Person | What they do |
|---|---|
| Techs | Glance at the TV in the shop. Scan a QR code for their own stats or for how points work. Tap Cheer on a teammate's upsell in Hero HQ. |
| Managers | Approve upsells (already done today). Log five-star reviews, compliments, photos used and asked-for-by-name in Hero HQ. Log touch-ups (the existing Callbacks log). Send a shout-out or start the morning huddle on the TV. |
| Owner | Sets up the TV once with a view-only link. Can switch the board between the week and the month. |

## Scoring

One scoring rule, used by both the TV and the Leaderboard page in Hero HQ, so the two never disagree.

| What | Points | Where it comes from |
|---|---|---|
| Approved upsell | 3 | `hub_upsells` with status `approved` |
| Upsell dollars | 1 per full $100 | Sum of that person's approved upsell `amount` for the period, then rounded down. $250 + $250 = 5 points. |
| Five-star review | 5 | Manager logs it (Log a win) |
| Asked for by name | 5 | Manager or office logs it (Log a win) |
| No touch-ups all week | 5 | Worked out on its own (see below) |
| Photo or video used online | 3 | Manager logs it (Log a win) |
| Customer compliment | 2 | Manager logs it (Log a win) |

Rules:

- **Periods.** The weekly board runs Monday 00:00 to Sunday 23:59 (America/New_York). The monthly race runs from the 1st. The same points count in both.
- **When an upsell counts.** It counts when it is approved, in the week and month of its approval time (`decidedAt`), not the job date.
- **Rejected later.** If an approved upsell is changed to anything else, its points disappear on the next refresh, with no animation.
- **Shared jobs.** Points go to the person on the upsell (`staff_id`), which is whoever logged it.
- **Ties.** Equal points share a rank, shown as "T-8". The line under a tied name reads "Tied with Luis".
- **No dollars anywhere on the TV.** Dollars only feed the points maths. The TV gets no dollar values at all (see Data access).
- **Manual upsells and revenue end.** The Log a win sheet today has Upsell and Revenue choices. From launch, upsells come only from approvals, so those two choices are removed. Rows already logged keep counting for the all-time view. Today there is one such row.

### No touch-ups all week

Touch-ups are the existing Callbacks log (Field Reports > Callbacks). A manager already logs the customer, the issue, the original job date and the original crew.

At the end of each week (Sunday 23:59), each tech gets 5 points when both are true:

1. They worked at least 3 days that week. A work day is a day with a Start entry in `hub_pw_logs`, the same data the Team today card uses.
2. They are not in the crew of any callback whose original job date falls in that week.

If a callback is logged late (the following week) for a job in a week that was already paid out, the bonus for that week is taken back, and the board drops by 5 on the next refresh. The bonus row is dated Sunday of its week, so it belongs to the week it was earned and to that month's race. On Monday the new weekly board starts at 0, and the Monday screen lists who earned it.

The bonus is computed when the board is read, not stored. That way a late callback corrects it automatically.

## Data model

All new tables follow the existing `hub_` pattern (`id`, `data jsonb`, `created_by`, `created_by_name`, `created_at`, `updated_at`), with row-level security like the other hub tables.

1. **`hub_leaderboard` (existing).** New `category` values: `compliment`, `photo`, `asked`. `star5` stays. Each row keeps `staff_id`, `employee`, `value` (a count, normally 1), `date`, `ts` and an optional `note`. Only managers can insert or delete.
2. **`hub_cheers` (new).** `{ staff_id (who cheered), target: 'upsell:<id>' | 'win:<id>', ts }`. One cheer per person per target; a second tap removes it. Any signed-in staff member can cheer, but not on their own upsell.
3. **`hub_tv` (new, one row).** TV settings and commands:
   - `token_hash`: SHA-256 of the view-only code
   - `mode`: `w` or `m`
   - `command`: `{ kind: 'huddle' | 'shout', id, at }`
   - `shout`: `{ staff_id, text, from }`
   - `quiet_hours`

   Only managers can write it. Nobody can read `token_hash` from the client.
4. **Scoring function.** A Postgres function `hub_points(from timestamptz, to timestamptz)` returns one row per person: points by type, upsell count, review count and total. It returns no dollars. The Leaderboard page and the TV both call it.

## Data access for the TV

The TV is not signed in. It opens `https://hero-hub-window-hero-rdu1.vercel.app/tv.html#<code>`.

- **One edge function, `tv-board`.**
  - It takes the code, hashes it and compares it with `hub_tv.token_hash`.
  - If the code is wrong, it returns 401 and nothing else.
  - It reads with the service role key that Supabase already provides inside edge functions. No key goes in the page or the repo.
- **What it returns, and nothing more:**
  - People: id, first and last name, signed photo URLs (from the private `hub-profile-photos` bucket, valid 1 hour), points per type, rank, upsell and review counts, streak, personal best.
  - The last 20 events for the ticker: who, what kind, points, service name only.
  - Mode, any pending command, and the server time.
  - **No amounts, customers or addresses.**
- **Updates.** The TV asks every 15 seconds. That's roughly 5,800 calls a day, well inside the free edge function allowance.
- **Changing the code.** A manager can make a new code in Settings > Shop TV. The old link stops working on its next refresh.

## The TV page (`tv.html`)

A standalone page, separate from the app shell. It's built from the approved mockup, with sample data swapped for `tv-board` responses.

**Layout** (1920 x 1080 stage, scaled to the screen):

- **Header:** the Hero HQ mark, "Upsell standings", and the week / month switch.
  - The switch changes only when someone picks; it never switches on a timer.
  - It changes from a manager (Hero HQ > Shop TV), or on the TV with the remote's left and right buttons.
  - The choice is saved in `hub_tv.mode`, so it survives a restart.
- **Live tag and countdown** to the reset.
- **Podium** for the top three: photo, points, upsells, reviews, the gap to the next person, badges (streak, best week).
- **The chase:** ranks 4 to 8, then 9 to 12 every 8 seconds (paging pauses while a pop-up is showing).
- **Points race chart:** the top five through the period, with a dotted line for last period's best and a line saying how far ahead of or behind it the leader is.
- **Spotlight panel** rotating every 9 seconds: most five-star reviews, closest race, Tech of the Month.
- **Bottom ticker** of the latest events, and two QR codes:
  - "Scan for your stats" opens the existing Leaderboard page, which already shows "your points" and rank.
  - "How to earn points" opens the new points guide.

**Moments:**

| Moment | When |
|---|---|
| Points fly in from the ticker to the card, then the number rolls up | Every new event |
| Overtake card (two people swap places) | Someone passes the person above them |
| Big moment (full screen) | Every third event, a personal best or a big jump |
| Cheers (hearts rise from the card) | Someone taps Cheer in Hero HQ |
| Manager shout-out (full screen) | A manager sends one to the TV |
| Morning huddle (three screens, 20 seconds each): yesterday, this week's standings with how points work, races to watch | When the board first opens each day, and whenever a manager taps Start huddle |
| Monday 7 AM "New week. The board is open." with last week's champion and the no-touch-up list | Monday until the first approved upsell |
| After hours (dimmed summary) | Outside business hours (`quiet_hours`) |
| Reconnecting: amber Live tag, board dims, "Showing results from 8:41 AM" | When `tv-board` can't be reached for 45 seconds |

Pop-ups never overlap. While one is showing, new events wait and play after it closes. Points chips sit behind pop-ups and fade if a pop-up opens mid-flight.

**Never on the TV:** dollar amounts, customer names, addresses, phone numbers.

## Hero HQ changes

1. **Log a win sheet (Leaderboard page, managers).**
   - Choices: Five-star review, Asked for by name, Photo or video used, Customer compliment. Upsell and Revenue are removed.
   - Each needs a person, and has an optional note ("Google review from the Smith job").
   - **Undo** on the snackbar.
2. **Leaderboard page.**
   - Uses `hub_points()`.
   - The "How points work" legend lists all six ways to score.
   - The points split bar gets the new colours (from the existing palette; no violet).
3. **Points guide** (`#points`).
   - A page with the six cards, the worked example ($650 gutter cleaning = 9, with a review = 14) and the fine print, as in the mockup.
   - A "See my stats" button goes to the Leaderboard page.
4. **Cheer.**
   - A heart button on each approved upsell and logged win in the activity feed and on the Leaderboard page.
   - It shows the count and who cheered.
5. **Shop TV settings (managers)**, under Settings:
   - Week / month switch.
   - **Start huddle** and **Send a shout-out** (person + one-line reason, up to 120 characters).
   - **Show the TV link** (QR + copy) and **Make a new code**.
   - Business hours for after-hours mode.
6. **Shout-outs.** The existing Shout-out sheet gets a "Show on the shop TV" switch for managers.
7. **Profile photos.** Already supported: managers upload in the profile editor. The TV shows initials until someone has a photo. Ask managers to add a photo for every tech before launch.
8. **Notifications.** None new. Cheers don't notify, so phones don't buzz all day.

## Hardware and setup

- **Device:** Google TV Streamer (about $99), wired to the shop network with Ethernet if possible. Avoid Fire TV sticks on the newer Vega OS: they can't run a full browser kiosk.
- **Browser:** Fully Kiosk Browser (one-time licence, about $10). Settings:
  - Start URL is the TV link.
  - Launch on boot, keep the screen on.
  - Disable the screensaver, Ambient mode and Google TV auto-sleep (Settings > System > Energy, set to Never).
  - Reload when the page fails, and every night at 3 AM to clear memory.
- **TV:** turn off its own sleep timer and eco dimming. Set the HDMI input as the start-up input. Use a CEC on/off schedule, or a smart plug, for shop hours.
- **Apple TV:** it can't run a web page full screen without an app, so it isn't used for this.

## Performance on the Streamer

- **One page, no framework.** All motion is transform and opacity only. No blur filters on large areas.
- **Two-tier glow.** The big background glows are static gradients, not animated.
- **Animation budget.** At most one pop-up and two points chips animate at once. Odometer digits only roll on the numbers that changed.
- **Photos.** Downloaded once per hour (signed URLs) at 256 px, decoded before display.
- **Low-power mode.** If frames drop below 40 per second for 10 seconds, it turns off the ambient background motion and the chart line drawing. It's checked with `requestAnimationFrame` timing.
- **Launch check.** Test on the actual Streamer before launch. Leave it running 8 hours and check memory doesn't climb.

## Build order

1. `hub_points()` function, the new `hub_leaderboard` categories, `hub_cheers`, `hub_tv`, and tests for the scoring rules:
   - rounding after summing
   - week and month edges in Eastern time
   - rejected-later upsells
   - ties
   - no-touch-up with 2 days worked, 3 days worked, a late callback, and someone in two crews
2. `tv-board` edge function (code check, response shape, no dollars), with a test that the response contains no `amount`, customer or address fields.
3. Hero HQ:
   - Log a win changes
   - Leaderboard page on `hub_points()`
   - Points guide
   - Shop TV settings
   - Shout-out switch
   - Cheer button
4. `tv.html` from the mockup, wired to `tv-board`. Includes the reconnecting state and low-power mode.
5. Test on phone, iPad, iPhone Duo (folded and open) for the Hero HQ parts, and at 1920 x 1080 for the TV. Then an 8-hour soak on the Streamer.

## Decided

- Revenue on its own doesn't count; upsell dollars count at 1 per $100, summed then rounded down.
- Weekly reset on Monday and a monthly race.
- Touch-ups are logged by a manager in Hero HQ, using the existing Callbacks log.
- Rejected-later upsells lose their points. Shared jobs go to whoever logged them.
- The week / month view changes only when someone picks.
- Morning recap and morning huddle are one thing: the huddle.
- The TV view is TV-only; no phone layout for the board itself.

## Open questions

- Business hours for after-hours mode (default: Monday to Saturday, 7 AM to 6 PM).
- Who besides managers can log "asked for by name" (default: managers and anyone with the office role).
- Whether Tech of the Month on the TV should follow the new points (default: yes, last month's total from `hub_points()`).
