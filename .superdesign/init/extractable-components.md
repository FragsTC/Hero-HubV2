# Extractable components

Vanilla app: each "component" is a JS function returning an HTML string plus CSS classes. Source paths are
repository-relative (`HeroHub_v104/...`). Full code is in layouts.md and components.md; render code for Home is in pages.md.

## Layout components

## NavRail
- Source: `HeroHub_v104/js/m3.js` (`buildNav`, `paintNav`, lines 348-429; `DEST` 199-202), `HeroHub_v104/css/m3.css` (lines 31-42)
- Category: layout
- Description: Material 3 navigation rail down the left on 700-1179px (88px wide, white surface, 1px right border): app icon, optional FAB square, 4 destinations + More; current item gets a `--m-primary-light` pill behind its icon.
- Extractable props: activeItem (string, default "home"; one of home, teamchat, boards, timeoff, more), showFab (boolean, default false), badgeCounts (object of id -> count, default {})
- Hardcoded: app icon `assets/hero-hq-icon.svg`, destination labels/icons (Home/home, Chat/messages, Boards/layout-kanban, Time Off/calendar-event, More/apps), all CSS

## PillTabBar
- Source: `HeroHub_v104/js/m3.js` (`buildNav`), `HeroHub_v104/css/mob-dash.css` (lines 150-178), `HeroHub_v104/css/pgx-polish.css` (lines 7-15)
- Category: layout
- Description: Floating navy (`#10202E`; dark `#1F2D3E`) capsule tab bar on phones, 66px tall, 16px from the edges and 14px above the safe area; five items with 21px icon + 12px label; the current page is a white pill with navy text.
- Extractable props: activeItem (string, default "home"), badgeCounts (object, default {}), hidden (boolean, default false; slides down while typing)
- Hardcoded: Home, Chat, Boards, Time Off, More labels and icons, colours, shadow `0 12px 30px rgba(16,32,46,.28)`

## SideDock
- Source: `HeroHub_v104/css/mob-dash.css` (lines 186-298), `HeroHub_v104/js/m3.js` (`sideStrip` 466-480, `dockDecor` 238, `pillTo` 259, `dockGestures` 308)
- Category: layout
- Description: Foldable outer-screen replacement for the tab bar: a 52px-wide glass column in the status-bar strip (right or left), icons only, the current page in a navy pill (light) / white pill (dark) with its name in 9.5px under a filled icon; adds Checks and Calendar.
- Extractable props: side ("r" | "l", default "r"), activeItem (string, default "home"), badgeCounts (object, default {}), theme ("light" | "dark", default "light")
- Hardcoded: glass gradients and blur, 46x50 item size, filled icon set `DK_FILL`, Ticker hold animation

## PageHeroCard
- Source: `HeroHub_v104/js/page-hero.js` (`window.hqHero`, whole file), `HeroHub_v104/css/page-hero.css` (whole file)
- Category: layout
- Description: The blue (or navy) 30px-radius header card every phone page opens with: concave top-right notch in `--m-bg` with round search and bell buttons, 44px icon circle + 19px title + 13px sub line, then a body (46px/800 number, sub line, chips, white pill button); Window Hero sparkles under the notch.
- Extractable props: icon (string), title (string), sub (string), tone ("" | "dark", default ""), unreadCount (number, default 0; shows the red dot), body (slot)
- Hardcoded: notch geometry (118x62, 26px fillets), button sizes (52px), sparkle SVG, colours

## Basic components

## HomeHero
- Source: `HeroHub_v104/js/mob-dash.js` (`heroMgr` 203-225, `heroTechBefore` 176-186, `heroClock` 188-200, `notch` 161-165, `who` 166-171), `HeroHub_v104/css/mob-dash.css` (lines 30-72, 313-319, 338-339)
- Category: basic
- Description: The Home header card. Manager/admin: navy `#10202E` with greeting, "{Name}'s board, this week", "N of M done", segmented status bar + legend, the top board item, and "Open my board" / "Start day" buttons. Tech: blue `#0074BA` with status pill, "Morning checklist" segments and a white "Start my day" button, or a live clock with day bar and "End my day".
- Extractable props: variant ("manager" | "techBefore" | "techOnClock", default "manager"), greeting (string), dateLine (string), boardCounts ({done, working, stuck, todo}), topItem ({title, why, priority}), shiftOn (boolean, default false), wide (boolean, default false; moves the avatar into a top-left cut-out and the notch to the side card), unreadCount (number, default 0)
- Hardcoded: notch, sparkles, status colours (#5EE3A1, #3FA2E8, #FF6B55), button labels

## StatTile
- Source: `HeroHub_v104/js/mob-dash.js` (`quotesCard` 364-377, `gearCard` 352-363), `HeroHub_v104/css/mob-dash.css` (lines 132-136)
- Category: basic
- Description: One of three equal tinted tiles in a `.md-seg3` row (16px radius, 10x12 padding): a 22px/650 figure over a 12px caption, e.g. "9 This week" (sky), "$14.2k Quoted" (mint), "4 Over $1k" (butter); `.is-bad` red tint for Overdue.
- Extractable props: value (string), label (string), tone ("sky" | "mint" | "butter" | "peach" | "bad", default "sky")
- Hardcoded: font sizes, radius, tint values per theme

## QuoteRow
- Source: `HeroHub_v104/js/mob-dash.js` (`quotesCard` 372-376), `HeroHub_v104/css/mob-dash.css` (lines 116-128)
- Category: basic
- Description: A row inside a white `.md-card`: 40px rounded-square tinted icon (dollar; mint residential, sky commercial), 15px title with a Residential (blue) / Commercial (yellow) pill, "$total, who, when" sub line, navy "Open" pill button; 1px `--md-line` between rows.
- Extractable props: title (string), kind ("residential" | "commercial", default "commercial"), total (string), who (string), when (string)
- Hardcoded: dollar icon, "Open" label, pill colours

## SectionHeader
- Source: `HeroHub_v104/js/mob-dash.js` (`sh` line 173), `HeroHub_v104/css/mob-dash.css` (lines 82-86)
- Category: basic
- Description: Home section title row: 19px/700 heading on the left, optional 14px/600 blue text link on the right ("Checks", "Quotes", "Calendar"); margin 22px 6px 10px.
- Extractable props: title (string), linkLabel (string, optional), showLink (boolean, default true)
- Hardcoded: typography, link colour (#0074BA light, #6CB8EC dark)

## Also available (not in the requested set)
- ChecksSummaryCard: `checksCard` (mob-dash.js 333-346, `.md-ck` + `.md-row` + `.md-rcv`)
- TeamGoalCard: `goalCard` (mob-dash.js 378-385, `.md-goal`, butter tint, progress bar)
- BentoTile / TrendTile (techs): `.md-t`, `.md-trend` (mob-dash.js 263-330)
- MaterialCard / Buttons (other pages): `.m-card`, `.btn-primary` (css/materialm.css 213-245)
