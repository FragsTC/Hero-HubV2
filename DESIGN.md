# Hero HQ design

How Hero HQ looks, reads and behaves. Use it when you change or add any screen in `HeroHub_v104/`. Every value here is the one the app uses; the CSS custom properties (`var(--m-primary)` and so on) are the source of truth, mostly in `css/materialm.css`.

The browsable version, with live previews of every part, the icon set and the logos, is the Hero HQ design system: https://claude.ai/artifact/UT1LJLWRuVVMTLGnX7mU2C

Hero HQ is the staff app for Window Hero Triangle: techs clock in, check out gear, log hours and see their board on a phone in the truck; managers run the day from a laptop. Every screen is a tool someone uses mid-job, so it reads at a glance, says plainly what is going on, and never makes anyone guess.

## Voice and copy

- Write like a shift lead talking to the crew: short, plain, second person. "You're all clear", "Couldn't load checks", "Check your signal, then try again."
- Sentence case for everything: headings, buttons, tabs, menus, field labels and chips ("Add item", "Log an upsell", "Request time off"). Capitalise only names: page names in the menu (Time Off, Team Directory, My Day), Hero HQ, Hero Club, ServiceMinder, truck numbers, people and places. Labels show as written; js/title-case.js only tidies names typed as data. No ALL CAPS labels, no emoji, no exclamation marks.
- Buttons name the action: "Request time off", "Start my day", "Try again", "Log hours". The snackbar that follows uses the same verb ("Request sent", with Undo).
- A zero is a sentence, not a number. When every figure in a page header is 0, show an `empty-headline` ("Nothing open", "A quiet week", "No tools added yet") and one `body` sub line that says how things get there. When only some counts are above 0, show only those.
- Errors say what failed and what to do next, and always offer a way back ("Try again").
- Form hints describe the field ("Customer's name", "Street and city"), never a fake filled-in value.
- Jobs and customers live in ServiceMinder; Hero HQ refers to them, it doesn't own them.

## Colour

- Hero HQ blue `m-primary` (#0074BA) is the brand. It fills the phone page header, primary buttons, the FAB and selected states. No violet or purple, anywhere.
- One button rule. Primary (the main thing to do on a row or card, Approve included): filled `m-primary`, white text. Secondary: outlined, `m-border-strong` edge, `m-primary-text` label. Destructive (Decline, Deny, Delete): outlined with `m-on-tint-error` text, never filled. No black or navy filled buttons; only the white and blue buttons inside the page headers differ. Page-local buttons take the `--hq-btn-*` tokens in `css/materialm.css`; the React pages' shared `.rh-btn.is-primary` (src/home/home.css) is the same blue fill.
- On phones, content sits on `m-surface` cards with a 1px `m-border` edge and `m-shadow`, over `m-bg`; rows inside a card use `m-surface-2`. On computers it sits straight on `m-bg`, with no card around it (see Layout).
- Text: `m-text` for headings and key figures, `m-text-2` for body copy, `m-text-3` for hints and timestamps. Blue text is always `m-primary-text`, never `m-primary`.
- State colours come in pairs: a tint for the ground (`m-success-light`, `m-warning-light`, `m-error-light`, `m-primary-light`) and an `m-on-tint-*` for the text on it. The saturated fills (`m-success`, `m-warning`, `m-error`, `m-secondary`, `m-info`) are for dots, bars and chart marks, never for small text.
- The phone tab bar is `hq-tabbar` with white icons; the current tab is a white pill with `hq-tabbar` text. The dark page header variant is `hq-navy`. It is used on one page only: the phone Home header for managers and admins. Techs' Home header stays `m-primary` blue, so at a glance the two dashboards read as different roles. Every other page header is blue for everyone.
- Dark theme is the same layout at night: set `data-theme="dark"` on `<html>`; every token above has a dark value, so never hard-code a light colour.

## Type

- One family: Inter (`HeroHub_v104/assets/fonts/inter-latin-var.woff2`, weights 400–700, served from the site). Weight 800 in the display styles renders as the heaviest available.
- One scale: 12, 13, 14, 15, 16, 18, 20, 24, 28, 36 and 46px. Never a size in between (12.5, 13.5, 17, 22). Numbers and times are Inter with tabular figures, never a monospace face (only error text and copied spreadsheet data keep one). Outside the scale: Announcements, Upsells, Members and the Shop TV, which have their own look, and words drawn inside a picture (lockers, trucks, the shop, holiday art).
- Use the styles as named: `hero-number` for the one big figure in a header, `empty-headline` for the zero sentence, `page-title` for the header title (20px in the top bar on computers), `card-title` for cards, `body` for text, `label` for field labels, `small` for badges, chips and compact buttons.
- Nothing below 13px except `tab-bar-label` (12px) and, where the space is fixed, 12px for calendar hour labels, month-grid chips, count bubbles and initials in small avatars. Figures in headers and tables use tabular numerals (`font-feature-settings: 'tnum' 1`).

## Shape and space

- Toolbars (date pickers, view switches, filters, sync lines) use the toolbar kit, never pills: 10px buttons, a joined stepper for back and next, a segmented switch with a sliding white thumb, a labelled switch for any on/off setting, and one blue accent at most. See Toolbar controls under Parts.
- Cards `m-radius` (24px); the phone page header `hq-radius-hero` (30px) with a concave notch cut in `m-bg` that holds the search and bell buttons; fields `m-radius-sm`; badges, tags, chips' counts and the tab bar `m-pill`.
- Card padding `space-card`, `space-card-phone` under 600px. Form rows `space-row` apart, label to field `space-tight`.
- Every tappable thing is at least `tap-min` (44px) tall on touch screens, segmented switches and header buttons included; with a mouse, toolbar controls stay 36px. List rows carry status as a badge or dot, never as a coloured left edge (calendar and schedule blocks keep their colour edge).

## Motion

- Calm and quick, from one kit (`HeroHub_v104/src/lib/motion-kit.jsx`, timings after Transitions.dev): steps of 80, 150, 250, 350 and 400ms on one easing, `cubic-bezier(.22,1,.36,1)`. Opening is slower than closing: sheets and drawers 400ms in and 250ms out, menus and dialogs 250ms in and 150ms out, rows 250ms in and 150ms out. Sliding indicators 250ms, press 150ms. Small things move a small distance (4px for a row or figure, 8px for a panel's content). Only transform and opacity move; no blur, no bounce or overshoot. New React motion uses `KIT` presets, not its own numbers. (The shop TV has its own motion rules; see Shop TV.)
- Buttons step up 1px on hover and sink 1px on press; hover effects only for a mouse.
- Changing page is one 200ms crossfade on `--hq-ease` (View Transitions, `js/hq-pagefade.js`). The header, menu and tab bar hold still. No slide, rise or card stagger on top of it. Reduced motion, or a browser without View Transitions, switches at once.
- One exception, the Team Directory locker (`src/profiles/Locker.jsx`, computers only): the shirt and jacket swing once when the locker opens or the mouse brushes them, and a birthday or work anniversary today throws confetti once. Then it hangs still.
- Focus rings never animate. Respect `prefers-reduced-motion`.

## Layout

- Phones (under 1024px): each page opens with the blue page header (`PageHero`), cards stacked below, the floating `TabBar` at the bottom, a `FAB` for the page's main action.
- Page parts: the leaderboard header shows the top three as a `Podium`; the Residential Quote header shows `QuoteSteps`; short tasks open in a `BottomSheet` (a side sheet on desktop); dates and ranges are picked on a `RangeCalendar`.
- Supply room (Equipment, `src/assets/SupplyRoom.jsx`): on computers, supplies are drawn as what they are kept in (drums, jugs, bins) at their real level, on a navy panel that is the same in both themes. Draw new containers from real sizes in `supply-art.jsx` and check every joint at 4x. Phones and techs get the two-tap list instead.
- The shop on Home (`src/home/shop`, computers only; rules in its `README.md`): rendered rooms that look the same in both themes. Signs and screens are blank in the picture and every word and number is live text on top; anything that changes is a second picture clipped to its spot. Never put a number in a picture, a made-up item on a shelf, or Needs you in the scene.
- Foldable iPhone (the status bar runs down one side): the tab bar becomes a side dock of dark navy capsules in both themes, like Instagram's. A small capsule holds Add (a sheet of things to start: the page's own action first, then quote, time off, check, equipment request) and the bell; the dock below holds the pages, the current one in a darker circle with no name, counts as red bubbles, and your initials last for the menu. There the FAB and the header bell give way to the dock.
- On the page, not in a tile (`css/on-page.css`, 1024px and up): a page's information has no card fill, edge, shadow or corners around it. One section has nothing around it; several each get a hairline on top and 32 to 48px between them; side columns get a hairline on their left. Boxes are for things you pick or press, drawn things, pop-outs, and Home, whose cards are moved and sized one by one. A new page adds its section class to that file.
- Every page fills the window's width, with no maximum, and follows it as it is resized. The Calendar fills the height too (`fit` on `ScheduleView`). Only running text is held to a readable line (90ch).
- One title per page: on computers the top bar says the page's name (no "Hero HQ /" in front), and the page does not repeat it. On phones the blue header says it. That header holds one number (`hero-number`) or one sentence (`empty-headline`); a step such as "Pick your truck" is a sentence.
- Desktop: a 75px icon rail (`m-mini-w`) plus a 270px menu panel (`m-sidebar-w`), a 70px top bar. The page header is phone-only; desktop must look unchanged when phone headers change.

## Iconography

- Solar icons by 480 Design (CC BY 4.0), line-duotone: 1.5px strokes, the second tone at 50% opacity, drawn in `currentColor` so they take the text colour. `HeroHub_v104/js/icons.js` holds all 89 (call `hhIcon('name')`), by the app's own names (`w-*` are the weather icons; `washer`, `ladder`, `pole`, `squeegee`, `hose`, `gutter`, `harness`, `generator` are the gear icons).
- Icons sit 20px in rows and buttons, 22px in the page header icon circle, 21px in the tab bar. No emoji or Unicode glyphs as icons.

## Logos

- `HeroHub_v104/assets/hero-hq-icon.svg` is the app icon. `hero-hq-mark-white.svg` and `window-hero-wordmark-white.svg` are white: place them only on `m-primary` or `hq-navy`. `window-hero-monogram.svg` is the parent company's mark.

## Shop TV

The leaderboard TV (`HeroHub_v104/tv.html`, `css/tv.css`, `js/tv.js`) is not a tool: it hangs in the shop on a 4K screen, nobody touches it, and people read it from across the room. Its job is to make wins visible and get the crew competing. These rules apply to the TV only; where they differ from the rest of this file, they win there. The app on phones and desktops keeps every rule above.

Look
- A dark navy board (its own palette in css/tv.css). Gold, silver and bronze mark 1st, 2nd and 3rd; green `#5EE6A8` is money ("$434 earned"); Hero HQ blue for everything else. Still no violet or purple.
- Cards and panels have real depth: a solid navy fill, a 1px top highlight and a shadow from the shadow scale (Open Props' dark set), the leader's card highest. A faint grain over the dark gradients is allowed, so they do not band on a 4K panel. Podium cards take their medal colour on the top of their edge.
- Corners: 24px cards and panels, 16px rows.
- Sizes are set on a 1920 x 1080 stage that scales to the screen. Names, points, dollars and headings are large enough to read across the shop (19px and up on the stage).

Motion
- At rest the board is still. Only the Live dot, the ticker and the slow background drift loop; no looping shines, spinning rings or pulsing glows.
- Motion marks something that happened: a win landing, a rank change, a new leader, a tab switch. These moments may:
  - take longer than the app: moves 400–1200ms, numbers roll for about 1.2s;
  - land softly, with one small overshoot (GSAP `back.out(1.4)` or Open Props `--ease-spring-2`), for the crown, the coin and a card settling into a new rank. Nothing wobbles or bounces more than once;
  - bring the headline in letter by letter, send a coin along a path from the ticker into the card, lift "+3 pts +$45" off the card, trace a light once around the card, and dim the rest of the board a little.
- One moment at a time, about 3 seconds, then back to rest; later ones wait their turn. A new leader is the only full takeover.
- Only transform and opacity move (one traced outline is the exception); nothing that changes layout. Numbers start rolling once the board has stopped moving. Check every new moment at 4K with the CPU slowed before shipping.
- `tv.html?lite`, and the low-power check that turns it on, swap moments for an instant change and a short fade.
- GSAP (`js/vendor/`) runs the moments: a timeline per moment, Flip for rank changes, SplitText for the headline, MotionPath for the coin.

Copy
- Same voice as the app: sentence case, no emoji, no exclamation marks. The moment headline is large and letter-spaced but still sentence case: "Maria takes the lead".

## Colour tokens

Light values on `:root`, dark values under `html[data-theme="dark"]`. Tokens named `m-*` are CSS custom properties (`--m-primary`); the `hq-*` colours are written as literals in their stylesheets (page header, tab bar, snackbar).

| Token | Light | Dark | Use |
|---|---|---|---|
| `m-primary` | `#0074ba` | `#0074ba` | Brand blue (Hero HQ blue). Primary buttons, the phone page header, the FAB, focus rings, selected states. White text on it. |
| `m-primary-dark` | `#00639f` | `#00639f` | Primary button hover. |
| `m-primary-light` | `#e5f1f8` | `#1c324a` | Primary tint: selected chips, info alerts, tag pills, icon chips. Text on it is m-primary-text. |
| `m-primary-text` | `#0067a6` | `#5ab8f0` | Blue used as text and outlined-button labels; passes 4.5:1 on m-surface and m-primary-light in both themes. |
| `m-secondary` | `#47d7bc` | `#47d7bc` | Teal accent for decoration and charts only; never text. |
| `m-secondary-light` | `#edfbf7` | `#0c4339` | Teal tint behind m-on-tint-secondary text. |
| `m-success` | `#00ceb6` | `#13deb9` | Success fill (done dots, ok marks). Text on success tints is m-on-tint-success. |
| `m-success-light` | `#e6fffa` | `#1b3c48` | Success tint: ok badges and alerts. |
| `m-warning` | `#ffae1f` | `#ffae1f` | Warning fill for dots and bars; never text. |
| `m-warning-light` | `#fef5e5` | `#4d3a2a` | Warning tint: warn badges and alerts. |
| `m-error` | `#ff6692` | `#ff6692` | Error fill: tab count bubbles, chart marks (never a button fill). Text on error tints is m-on-tint-error. |
| `m-error-light` | `#fdede8` | `#4b313d` | Error tint: bad badges and alerts, chip counts. |
| `m-info` | `#46caeb` | `#3cacc8` | Info fill for charts and weather. |
| `m-info-light` | `#ebf3fe` | `#274a60` | Info tint. |
| `m-bg` | `#eef2f7` | `#111a28` | Page background behind cards; also the notch colour cut into the page header. |
| `m-surface` | `#ffffff` | `#1e2a3e` | Cards, fields, sheets, menus. |
| `m-surface-2` | `#f2f6fb` | `#283650` | Inner rows on a card, disabled fields, neutral badges. |
| `m-hover` | `#eaf1f8` | `#2e3d5a` | Hover on chips, list rows and steppers. |
| `m-grey100` | `#eaeff4` | `#333f55` | Neutral track behind progress bars. |
| `m-border` | `#dfe6ee` | `#33435e` | Card edges, tab underline, dividers. |
| `m-border-strong` | `#d3dce6` | `#3b4d6b` | Field and chip borders. |
| `m-text` | `#111c2d` | `#eaeff4` | Main text and headings on m-surface and m-bg. |
| `m-text-2` | `#4a6172` | `#a3b3cc` | Body copy and secondary text; unselected tabs and chips. |
| `m-text-3` | `#5f6b76` | `#9aabc6` | Muted text: hints, timestamps, placeholders. |
| `m-on-tint-primary` | `#0067a6` | `#6cc8ff` | Text on m-primary-light. |
| `m-on-tint-secondary` | `#0b7a65` | `#47d7bc` | Text on m-secondary-light. |
| `m-on-tint-success` | `#00806f` | `#4fe3d0` | Text on m-success-light. |
| `m-on-tint-warning` | `#9a5b00` | `#ffc65c` | Text on m-warning-light. |
| `m-on-tint-error` | `#b8285f` | `#ff8fb0` | Text on m-error-light; destructive (outlined) buttons. |
| `m-icon` | `rgba(17, 28, 45, .5)` | `rgba(234, 239, 244, .5)` | Resting icon colour in toolbars. |
| `hq-navy` | `#10202e` | `#0b1520` | Navy: the dark variant of the page header (.pgh.is-dark). |
| `hq-tabbar` | `#10202e` | `#1f2d3e` | Phone tab bar ground; the current tab is a white pill with hq-navy text. |
| `hq-snack` | `#283240` | `#eaeff4` | Snackbar ground (inverted against the theme). |
| `hq-snack-text` | `#f2f5f8` | `#111c2d` | Snackbar text. |
| `hq-dot` | `#e0533d` | `#e0533d` | Unread dot on the header bell. |

## Text styles

Inter for everything (`--m-font`). Sizes in px.

| Style | Size / line height | Weight | Example | Use |
|---|---|---|---|---|
| `hero-number` | 46px / 1, -0.03em | 800 | 38.5 hrs | The one big figure in a phone page header, white on m-primary. |
| `empty-headline` | 28px / 1.15, -0.02em | 800 | You're all clear | The sentence that replaces zeros in a page header. |
| `page-title` | 18px / 1.2, -0.01em | 700 | Time Off | Title row of the page header. |
| `card-title` | 18px / 1.3 | 600 | Trucks today | Card heading (.m-card-title). |
| `hero-button` | 16px / 1.2 | 700 | Start my day | White button inside the page header. |
| `button` | 15px / 1 | 600 | Request time off | m3-btn and FAB labels. |
| `tab` | 14px / 1 | 600 | Requests | m3-tab labels. |
| `body` | 14px / 1.5 | 400 | Ladder 2 is due back at the shop by 5 PM. | Default text, fields, alerts. |
| `label` | 14px / 1.3 | 600 | Customer's name | Field labels. |
| `small` | 13px / 1.35 | 600 | Due today | Badges, chips, table headers, timestamps, page-header sub line, compact buttons (.btn-primary is 13px 600). |
| `tab-bar-label` | 12px / 1.1 | 600 | Home | Phone tab bar labels only; the smallest text in the app. |

## Spacing

`m-mini-w` and `m-sidebar-w` are CSS custom properties; the other steps are the values the stylesheets use.

| Token | Value | Use |
|---|---|---|
| `space-card` | 24px | Card padding and gap between cards on tablet and desktop. |
| `space-card-phone` | 20px | Card padding under 600px. |
| `space-row` | 16px | Gap between form rows; page-header padding; screen edge to tab bar. |
| `space-group` | 12px | Gap inside a card head, alert padding. |
| `space-inline` | 8px | Gap between chips, icon and label, buttons in a row. |
| `space-tight` | 6px | Label to field, tags in a tag input. |
| `tap-min` | 44px | Minimum height of anything tappable on a touch screen. |
| `m-mini-w` | 75px | Desktop icon rail width. |
| `m-sidebar-w` | 270px | Desktop menu panel width. |

## Corners

`m-radius*` and `m-pill` are CSS custom properties; 30px is written directly on the page header and `.btn-primary`.

| Token | Value | Use |
|---|---|---|
| `m-radius` | 24px | Cards and sheets. |
| `hq-radius-hero` | 30px | Phone page header. |
| `m-radius-lg` | 16px | FAB, large tiles. |
| `m-radius-md` | 12px | Alerts, snackbar, icon chips, the segmented switch track. |
| `hq-radius-ctl` | 10px | Toolbar buttons and the joined stepper (written directly in css/hq-ui.css); the segmented thumb is 9px. |
| `m-radius-sm` | 8px | Fields and tag inputs. |
| `m-pill` | 9999px | Badges, tags, tab bar, header buttons. |

## Shadows

| Token | Light | Dark | Use |
|---|---|---|---|
| `m-shadow` | `0 1px 2px rgba(17, 28, 45, .06), 0 6px 18px rgba(17, 28, 45, .06)` | `0 1px 0 rgba(255,255,255,.04) inset, 0 8px 22px rgba(0,0,0,.38)` | Every card, with a 1px m-border edge. |
| `m-shadow-lift` | `rgba(145, 158, 171, .2) 0 0 2px 0, rgba(145, 158, 171, .12) 0 12px 24px -4px` | `0 12px 30px rgba(0, 0, 0, .35)` | Menus and popovers above the page. |
| `hq-lift` | `0 1px 2px rgba(17, 28, 45, .05), 0 8px 24px rgba(17, 28, 45, .10)` | `0 1px 2px rgba(0, 0, 0, .3), 0 8px 24px rgba(0, 0, 0, .4)` | A card under a mouse hover. |

## Parts

Each part's class names and the file that styles it. Previews of all of them are on the design-system page.

| Part | Classes | Styles |
|---|---|---|
| Button | `.btn-primary`, `.btn-secondary`, `.m3-btn.is-filled/.is-outlined/.is-text`, `.btn-approve`, `.btn-deny` | `css/materialm.css`, `css/m3.css`, `css/hq-ui.css` |
| Card | `.m-card`, `.m-card-head`, `.m-card-title`, icon chip `.m-chip` | `css/materialm.css` |
| Field | `.field-row`, `.field-label`, `.field-input`, `.row2` | `css/materialm.css` |
| Tabs | `.m3-tabs`, `.m3-tab[aria-selected]`, `.m3-tab-n` | `css/m3.css` |
| Chip | `.m3-chips`, `.m3-chip[aria-pressed]`, `.m3-chip-n` | `css/m3.css` |
| Status badge | `.hq-dot-badge.is-ok/.is-warn/.is-bad/.is-info` | `css/hq-ui.css` |
| Alert | `.hq-alert.is-info/.is-warn/.is-bad/.is-ok` | `css/hq-ui.css` |
| Tag input | `.hq-tags`, `.hq-tag` | `css/hq-ui.css` |
| Snackbar | `window.hhSnack(msg, opts)` → `.m3-snack` | `css/m3.css` |
| FAB | `window.hhFab(screen, opts)` → `.m3-fab` | `css/m3.css` |
| Bottom / side sheet | `window.hhSheet(opts)` → `.m3-sheet.is-bottom` / `.is-side` | `css/m3.css` |
| Range calendar | `window.hhDateRange(el, opts)` → `.m3-cal` | `js/m3.js`, `css/m3.css` |
| Page header (phones) | `window.hqHero({icon, title, sub, cls, body})` → `.pgh` | `js/page-hero.js`, `css/page-hero.css`, `css/pgx-*.css` |
| Tab bar (phones) | `.m3-nav.md-pillnav` | `css/mob-dash.css`, `css/pgx-polish.css` |
| Menu card (phones, Duo) | `window.hhMenuCard.open(anchor)` → `#m-menu-card .mc-card`: account, Needs you (pages with a count), pins, a search bar that turns the card into search over every page and action | `js/layout.js`, `css/materialm.css` |
| Leaderboard podium | `.pgx-pod`, `.pgx-pc(.is-open)`, `.pgx-rise`, `.pgx-seg` | `js/page-leaderboard.js`, `css/pgx-money.css` |
| Quote steps | `.rqh-steps`, `.rqh-step.is-on/.is-done` | `js/page-quote.js`, `css/pgx-work.css` |
| Toolbar controls | `.hq-tbtn` (Today), `.hq-step` (joined back and next arrows), `.hq-seg` with `--n` and `--i` (segmented view switch; the thumb slides when `--i` changes), `.hq-toggle[role=switch][aria-checked]` holding a `.sb-switch`, `.hq-vr` divider, `.hq-live` (sync line, `.is-stale` turns the dot amber) with an `.hq-ibtn` refresh, `.hq-flag` (count badge with a dot). 36px with a mouse, 44px on touch. First used on Jobs. | `css/hq-ui.css` |
| Workspace (Today, Tasks) | `#ws-root.ws`, tabs `.ws-tabs [data-ws-tab]`, cards `.ws-card`, rows `.ws-row` / `.ws-nrow`, week timeline `.ws-tl` with `.ws-chip(.is-top/.is-late)`, desktop table `.ws-table`, sheets `.ws-sheet` | `js/workspace.js`, `css/workspace.css` |
| Task screen | `#bd-panel` (440px on desktop, bottom sheet under 700px): `.bdi-grid` (Due, Priority, Project, Who's on it), `.bdi-status(.is-stuck)`, Steps, `.bdi-done-btn` (Mark done / Reopen), `details.bdi-more` (More fields) | `js/boards-item.js`, `css/boards-item.css` |

### Workspace rules

- Late and Stuck are red `#E5484D` (dark `#F0676B`). Hero blue `#0074BA` marks today and the one "Do this first" card; chart marks in dark use `#2A9FE0`.
- No pills, no big-number tiles, no coloured side bars over 1px. Counts sit inline after a card title.
- Desktop cards in one row share one height. Heights snap to 60px steps with a 360px minimum (`hqWs.snapRows`), so rows never stagger; a card's content scrolls inside it only past that height.
- Every task opens the same task screen, from Today, Tasks or a board.

### Team Chat rules

- Every channel is a room in the shop, and the open conversation sits under its picture: General the shop front (day or night with the theme), Jobs the garage, Scheduling the front office, Sales the sales room, Supplies the stocked shelves, Touch up a photo of a brush on glass. Groups are in the break room. A project shows the newest photo posted in it. A direct message shows the person's own colour and initials.
- A person has one colour everywhere in chat. Only your own messages are blue, on the right.
- The picture runs edge to edge, behind the status bar and the Duo's dock. Text, the message box and buttons stay clear of both.
- Code is in `src/chat`; sending, unread counts and live updates are still `js/app.js` (`window.hqChatEngine`). `?chat=old` brings the old page back on one device. Test: `tests/chat/react-chat-test.js`.

## Shipping a change

- New stylesheets load as `<link rel="stylesheet" href="…" media="print" onload="this.media='all'">` with a `<noscript>` copy, and go in the `service-worker.js` cache list.
- Phone header changes stay under 1024px; check desktop at 1440px is unchanged.
- Check light and dark at 390px before shipping, and keep the page's tests in `tests/` passing.
- Bump the version in `index.html`, `service-worker.js` and `js/asset-scan.js` together.

## Mockups

Every phone mockup also shows the iPhone Duo, using the layouts already built for it:
- Folded (outer screen, 453 x 667 with the status bar down the right side): no bottom tab bar; the glass side dock stands in that strip (css/mob-dash.css, "Side dock"), and holding it opens the Ticker. Content stops at the strip.
- Unfolded (inner screen, about 1000 x 703): the same glass side dock as the folded screen, low in the right status strip (no left rail), two cards across the top (the hero and the team upsells card, with corners cut out for the account button and for search and the bell), and two columns below on the same 1.1 : 1 split. Manager sections are headed panels: each card's top is a band in its own colour (green Checks to collect, blue Today's schedule, amber Recent quotes, peach Gear for tomorrow). See css/mob-dash.css "Inner screen, manager Home" and docs/mockups/duo-dock/.

## Parked ideas

- Two-tone phone header (not built yet): a full-width band (navy on the manager/admin Home, blue elsewhere) holding the title, the key number and the tabs, with the light sheet curving into it. Mockups for regular phones and the iPhone Duo are in docs/mockups/two-tone/.
