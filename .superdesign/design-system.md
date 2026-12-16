# Hero HQ design system (for Superdesign)

Derived from `DESIGN.md` (source of truth) and the tokens in `HeroHub_v104/css/materialm.css`, `css/mob-dash.css`,
`css/page-hero.css`. Full token tables: `.superdesign/init/theme.md`.

## Product

Hero HQ is the staff app for Window Hero Triangle (window cleaning). Techs use it on a phone in the truck (clock in, gear,
hours, their board); managers run the day from it. Every screen is a tool used mid-job: it reads at a glance and says
plainly what is going on. Jobs and customers live in ServiceMinder; Hero HQ never shows a job list.

## Voice

Short, plain, second person, like a shift lead. Sentence case everywhere; no ALL CAPS, emoji or exclamation marks.
Buttons name the action ("Start my day", "Mark received", "Open my board"). A zero is a sentence ("You're all clear",
"Every check has been handed in"), not a number. Errors say what failed and offer "Try again".

## Colour

- Brand: Hero HQ blue `#0074BA` (`--m-primary`). Phone page headers, the tech Home hero, primary buttons, FAB, focus rings,
  selected states. White text on it. Blue used as text is `#0067A6` (dark theme `#5AB8F0`).
- Navy `#10202E` (hq-navy; dark theme `#0B1520` with a 1px `#24344A` inner ring): ONLY the manager/admin Home hero,
  plus the pill tab bar, action pills ("Open"), the selected day and the trend tile. Techs' Home hero stays blue, so the
  two dashboards read as different roles. Every other page header is blue for everyone.
- Never violet or purple, anywhere.
- Page `#EEF2F7` (`--m-bg`; dark `#111A28`), cards `#FFFFFF` (`--m-surface`; dark `#1E2A3E`; Home cards `#1B2737`).
- Text `#111C2D` / `#4A6172` / `#5F6B76` (dark `#EAEFF4` / `#A3B3CC` / `#9AABC6`). Home ink `#10202E` / `#4B5B6B`.
- Home tints for tiles: sky `#DCEBF7`, mint `#DCF2E8`, butter `#FAF0CC`, peach `#FBE4D6` (dark: `#2B5280`, `#1F5C47`,
  `#66531C`, `#73402B`). Pills: red `#FBE0DA`/`#9A2F1E`, yellow `#FBEFD0`/`#7A5600`, green `#DCF2E8`/`#11603F`, blue `#DCEBF7`/`#0A4F80`.
- On the navy hero: done `#5EE3A1`, working `#3FA2E8`, stuck `#FF6B55`, not started white 35%; amber dot `#FFD166`.
- State fills (`#00CEB6` success, `#FFAE1F` warning, `#FF6692` error, `#47D7BC` teal) are for dots, bars and charts,
  never small text; text on tints uses the `--m-on-tint-*` colours. Unread dot `#E0533D`.

## Light and dark

Light mode is the default (`<html data-theme="light">`). Dark is the same layout at night via `data-theme="dark"`;
every token has a dark value, never hard-code a light colour. Mockups: light first; show dark when asked.

## Type

Inter only (self-hosted variable, 400-700; 800 renders as the heaviest). Tabular numerals on figures.
hero-number 46/800, clock 62/650, hero title 30/700, empty headline 27/800, big figures 30-32/650, page title and
section heads 19/700, card title 18/600, hero button 16/700, row title 15/600, body 14/400, small 13/600, pills 12/700,
tab-bar label 12/600. Nothing under 12px except the side dock label (9.5px).

## Shape, space, elevation

- Radii: header/hero cards 30px; cards and tiles 24px (Home summary cards 26px); stat tiles and item rows 16px;
  icon squares 13px; fields 8px; pills, buttons and the tab bar fully round.
- App cards (`.m-card`): white, 24px radius, 1px `#DFE6EE` edge, shadow `0 1px 2px rgba(17,28,45,.06), 0 6px 18px rgba(17,28,45,.06)`,
  padding 24px (20px under 600px). Home cards are flatter: white on `#EEF2F7`, no border or shadow, rows split by 1px `#E3E8EE`.
- Spacing: 16px rows and header padding, 12px groups, 8px inline, 6px tight; Home page gutter 14px, tile gap 10px.
- Tap targets at least 44px. Hero buttons 54px white pills; row action pills 8x14 padding.

## Headers and the Window Hero sparkle motif

- Phone page header (`.pgh`) and Home hero (`.md-hero`): 30px card in blue (or navy for manager/admin Home), 16px padding.
  The top-right corner has a concave notch (118x62, 26px fillets) cut out in the page colour, holding two 52px round
  white buttons: search and the bell (red unread dot). The title row: 44px translucent-white circle (icon or initials)
  + 19px title + 13px sub line.
- Window Hero sparkles: four-pointed stars (curved-sided, like the ones beside the Window Hero logo), white at 11-16%
  opacity, four of them in a 164x64 group tucked just under the notch (`right 6px top 64px`). Always on blue and navy
  header cards; never behind text or bars; never on white cards.
- White logos (`hero-hq-mark-white.svg`, `window-hero-wordmark-white.svg`) go only on blue or navy.

## Icons

Solar line-duotone (480 Design, CC BY 4.0): 1.5px strokes, second tone at 50% opacity, `currentColor`. 20px in rows and
buttons, 22px in header icon circles, 21px in the tab bar. No emoji or Unicode glyphs as icons.

## Navigation

- Phones (< 700px): floating navy pill tab bar, 66px tall, 16px from the sides; Home, Chat, Boards, Time Off, More with
  labels; current tab is a white pill with navy text. Content clears it (Home bottom padding 120px).
- 700-1179px: 88px white navigation rail on the left. >= 1180px: desktop sidebar (75px icon rail + 270px panel + 70px top bar);
  the phone header and Home are never shown there, and desktop must look unchanged.

## Motion

Calm and quick: 150ms hover in, 120ms out, 90ms press (`scale(.98)`), 200ms panels, 240ms sliding indicators,
`cubic-bezier(.2,.8,.2,1)`. Only transform and opacity animate; no bounce. Respect reduced motion.

## iPhone Duo rules (every phone mockup also shows both screens)

- Folded, outer screen (453 x 667, status bar down the right side): no bottom tab bar. The glass side dock (52px wide)
  stands in the status-bar strip, low for the thumb: frosted white glass in light mode with a navy pill on the current page
  (white filled icon, 9.5px name under it); smoked glass with a white pill in dark. Adds Checks and Calendar. Holding it
  opens the Ticker (a glass bump slides out with the page name). Content stops at the strip.
- Unfolded, inner screen (about 1000 x 703, `body.mdash-wide`, 720-1023px): the left rail; two cards across the top
  (the hero 1.1fr and the team goal (managers) or My upsells (techs) 1fr) with corners cut out: top-left of the hero for
  the 56px navy account button, top-right of the side card for search and the bell; then two columns below
  (manager: Checks to collect + Gear for tomorrow | Recent quotes). Page gutters 18px, gap 14px.

## Do not

Violet/purple; ALL CAPS; emoji; exclamation marks; job lists; hard-coded light colours in dark mode; shadows on Home
tint tiles; sparkles on white; text below 12px (except the dock label); a navy header anywhere but the manager/admin Home.
