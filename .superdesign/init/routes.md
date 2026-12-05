# Routes: Hero HQ screens

No router or URLs per page. `HeroHub_v104/index.html` holds every page as `<div class="screen" id="ID">` (they are
`div`s, not `section`s); `goTo(ID)` (js/app.js:74, wrapped by js/auth.js:443, js/m3.js, js/mob-dash.js) shows one.
`hubSwitchTab('home')` returns to Home. The open page is remembered in `sessionStorage['hq-screen']` across reloads.
Shell on every screen: see layouts.md (phone pill tab bar or side dock, rail at 700-1179px, `.pgh` page header on phones).
Menu groups and labels come from `NAV` in js/layout.js:71-78.

| Screen id | index.html line | Menu label | Renders |
|---|---|---|---|
| `login` | 139 | (sign in) | "Welcome to Hero HQ" sign-in, passkeys (js/auth.js, js/passkey.js) |
| **`home`** | 220 | Dashboard / Home | **KEY PAGE.** Phones (< 1024px): js/mob-dash.js injects `#mdash` at the top of `#employee-dashboard` and hides the desktop widgets. Managers/admins get the navy hero (board this week + top item), Checks to collect, Gear for tomorrow, Recent quotes, Team upsells. Techs get the blue hero (morning checklist or live clock), week strip, timeline, At a glance tiles. Desktop: widget grid (js/dashboard.js, js/dash-desk.js) |
| `teamchat` | 1354 | Chat | Channels, DMs, groups, projects; list then conversation on phones |
| `timeoff` | 1739 | Time Off | Request time off; managers review (`#view-manager`) |
| `uniforms` | 613 | Uniforms | Uniform allotment and orders |
| `boards` | 662 | Boards | Monday-style work boards (managers/admins) |
| `announcements` | 2100 | Announcements / News | Company posts, composer |
| `calendar` | 1911 | Calendar | Company calendar (events, weather calls, who is off) |
| `myday` | 2027 | Start / End Day | Start my day / End my day steps (js/fieldops.js) |
| `assets` | 993 | Tools & Equipment | Gear check-out, my tools, equipment requests |
| `truckinspect` | 1955 | Truck Inspections | Weekly truck inspection checklist, repairs, maintenance |
| `reports` | 1939 | Field Reports | Damage and injury, callbacks, expenses |
| `forms` | 639 | Forms | Customer forms signed on the phone (damage waiver) |
| `checks` | 651 | Checks | Checks collected at jobs; office marks them received |
| `pwlog` | 675 | Pressure Washer Hours | Engine start/end hour log |
| `profiles` | 1459 | Team Directory | Staff list and profiles |
| `leaderboard` | 2039 | Leaderboard | Monthly points, top three podium, shout outs |
| `digest` | 627 | Weekly summary | Weekly digest |
| `heroclub` | 799 | Hero Club | Membership sales tool |
| `upsells` | 1930 | Upsells | Log and approve upsells, team goal |
| `pricing` | 785 | Residential Quote | Residential quote builder with steps |
| `calc` | 1332 | Commercial & Drone Quote | Commercial window and drone calculator |
| `touchup` | 525 | Touch-Up Quote | Touch-up paint calculator |
| `settings` | 1444 | Settings | Theme, notifications, profile, version |
| `admin` | 1606 | Admin Panel | Admin tools (users, roles) |

## Home on phones (the key page)

- Screen `#home` > `#employee-dashboard` > `#mdash` (built by js/mob-dash.js, styled by css/mob-dash.css).
- Shown when `matchMedia('(max-width: 1023px)')` and signed in; `body.mdash-on`, plus `body.mdash-home` while Home is
  visible (hides `#m-topbar`). `body.mdash-wide` at 720-1023px.
- Role split: `isMgr()` = role `manager` or `admin` -> navy hero and the manager sections. See pages.md.
- Tab bar: Home, Chat, Boards, Time Off (first 4 allowed of js/m3.js `DEST`) + More.
