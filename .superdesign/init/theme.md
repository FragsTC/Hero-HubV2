# Theme: Hero HQ (vanilla CSS custom properties)

Stack: static vanilla HTML/JS/CSS (no framework, no Tailwind, no build step). Tokens are CSS custom properties, mostly in
`HeroHub_v104/css/materialm.css`. Dark theme is `html[data-theme="dark"]`; light is the default (`data-theme="light"` is set
before first paint in `index.html`). The phone Home (`#mdash`) adds its own local `--md-*` tokens (css/mob-dash.css).

## Part 1: Compact token summary

### Colour (light / dark)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--m-primary` | `#0074BA` | `#0074BA` | Brand blue: page header, primary buttons, FAB, selected states. White text on it. |
| `--m-primary-dark` | `#00639F` | `#00639F` | Primary hover |
| `--m-primary-light` | `#E5F1F8` | `#1C324A` | Primary tint (chips, tags, info) |
| `--m-primary-text` | `#0067A6` | `#5AB8F0` | Blue used as text |
| `--m-secondary` / `-light` | `#47D7BC` / `#EDFBF7` | `#47D7BC` / `#0C4339` | Teal accent (charts, decoration only) |
| `--m-success` / `-light` | `#00CEB6` / `#E6FFFA` | `#13DEB9` / `#1B3C48` | Success fill / tint |
| `--m-warning` / `-light` | `#FFAE1F` / `#FEF5E5` | `#FFAE1F` / `#4D3A2A` | Warning fill / tint |
| `--m-error` / `-light` | `#FF6692` / `#FDEDE8` | `#FF6692` / `#4B313D` | Error fill / tint |
| `--m-info` / `-light` | `#46CAEB` / `#EBF3FE` | `#3CACC8` / `#274A60` | Info fill / tint |
| `--m-bg` | `#EEF2F7` | `#111A28` | Page background; also the colour of the header notch cut-outs |
| `--m-surface` | `#FFFFFF` | `#1E2A3E` | Cards, sheets, menus |
| `--m-surface-2` | `#F2F6FB` | `#283650` | Rows inside cards |
| `--m-hover` | `#EAF1F8` | `#2E3D5A` | Hover on rows/chips |
| `--m-grey100` | `#EAEFF4` | `#333F55` | Progress tracks |
| `--m-border` / `-strong` | `#DFE6EE` / `#D3DCE6` | `#33435E` / `#3B4D6B` | Card edges / field borders |
| `--m-text` | `#111C2D` | `#EAEFF4` | Headings, key figures |
| `--m-text-2` | `#4A6172` | `#A3B3CC` | Body copy |
| `--m-text-3` | `#5F6B76` | `#9AABC6` | Hints, timestamps |
| `--m-on-tint-*` | primary `#0067A6`, secondary `#0B7A65`, success `#00806F`, warning `#9A5B00`, error `#B8285F` | `#6CC8FF`, `#47D7BC`, `#4FE3D0`, `#FFC65C`, `#FF8FB0` | Text on the matching tint |
| `--m-icon` | `rgba(17,28,45,.5)` | `rgba(234,239,244,.5)` | Resting toolbar icons |
| hq-navy (literal) | `#10202E` | `#0B1520` (+ inset `#24344A` 1px ring) | Manager/admin Home hero (`.md-hero.is-dark`, `.pgh.is-dark`), trend tile |
| hq-tabbar (literal) | `#10202E` | `#1F2D3E` | Phone pill tab bar; current tab = white pill with navy text |
| hq-dot (literal) | `#E0533D` | `#E0533D` | Unread dot on bell |
| hq-snack (literal) | `#283240` on `#F2F5F8` | `#EAEFF4` on `#111C2D` | Snackbar (inverted) |

Phone Home local tokens (`#mdash`, css/mob-dash.css):

| Token | Light | Dark |
|---|---|---|
| `--md-blue` | `#0074BA` | `#0074BA` |
| `--md-ink` / `--md-ink2` / `--md-ink3` | `#10202E` / `#4B5B6B` / `#6B7A88` | `#E8EEF4` / `#B3C0CC` / `#93A2B0` |
| `--md-bg` | `var(--m-bg)` | `var(--m-bg)` |
| `--md-card` / `--md-line` | `#FFFFFF` / `#E3E8EE` | `#1B2737` / `#2A3747` |
| `--md-sky` (blue tint) | `#DCEBF7` | `#2B5280` |
| `--md-mint` (green tint) | `#DCF2E8` | `#1F5C47` |
| `--md-peach` | `#FBE4D6` | `#73402B` |
| `--md-butter` (yellow tint) | `#FAF0CC` | `#66531C` |
| `--md-bad` | `#E0533D` | `#E0533D` |

Hero accents on navy/blue: done `#5EE3A1`, working `#3FA2E8`, stuck `#FF6B55`, not started `rgba(255,255,255,.35)`,
amber dot `#FFD166`, priority high `#FFC23D`. Pills on light: red `#FBE0DA`/`#9A2F1E`, yellow `#FBEFD0`/`#7A5600`,
green `#DCF2E8`/`#11603F`, blue `#DCEBF7`/`#0A4F80`. Avatar tints cycle `#CFE5F6 #FBE4D6 #DCF2E8 #FAF0CC #DCEBF7`.
No violet or purple anywhere.

### Typography

- Family: `--m-font: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif`. Self-hosted
  variable woff2 (`assets/fonts/inter-latin-var.woff2`, 400-700). Figures use `font-feature-settings: 'tnum' 1` (Home adds `'cv11' 1`).

| Style | Size / line-height | Weight | Where |
|---|---|---|---|
| hero-number | 46px / 1, -0.03em | 800 | `.pgh-big`, wide goal value |
| clock | 62px / 1, -0.045em | 650 | `.md-clock` |
| hero title | 30px / 1.05, -0.025em | 700 | `.md-htitle` |
| empty-headline | 27px / 1.08-1.15, -0.02em | 800 | `.md-htitle.is-calm` |
| big figure | 30-32px, -0.03em | 650 | `.md-t .n`, `.md-ck .v`, `.md-goal .v` |
| stat tile figure | 22px, -0.02em | 650 | `.md-seg3 b` |
| page-title / greeting / section head | 19px / 1.2, -0.01em | 700 | `.pgh-title`, `.md-who b`, `.md-sh h3` |
| card-title | 18px / 1.3 | 600 | `.m-card-title` |
| hero-button | 16px | 700 | `.md-hbtn`, `.pgh-btn` |
| row title | 15px | 600 | `.md-rt b` |
| body | 14px / 1.5 | 400 | default |
| small | 13px / 1.35 | 600 | sub lines, `.md-act`, `.btn-primary` |
| pill/badge | 12-12.5px | 600-700 | `.md-pill`, `.md-spill`, `.md-seg3 span` |
| tab-bar-label | 12px / 1.1 | 600 (700 current) | phone pill tab bar |

### Spacing

Card padding 24px (`space-card`), 20px under 600px; row gap 16px; group gap 12px; inline 8px; tight 6px; tap min 44px.
Phone Home: page padding `12px 14px` (+120px bottom for the tab bar); hero padding 16px; section head margin `22px 6px 10px`;
tile gap 10px; stat tile gap 6px; wide phones page padding 18px, column gap 14px.
Desktop shell: icon rail `--m-mini-w` 75px + menu panel `--m-sidebar-w` 270px, top bar 70px. Tablet rail `--m3-rail-w` 88px.

### Radii

`--m-radius` 24px (cards, tiles), header/hero 30px, Home cards 24-26px (`.md-card` 24, `.md-ck`/`.md-goal` 26),
notch inner curve 26px, `--m-radius-lg` 16px (FAB, stat tiles, item row), `--m-radius-md` 12px, `--m-radius-sm` 8px (fields),
`--m-pill` 9999px (badges, tab bar, buttons; Home uses 99px).

### Shadows

| Token | Light | Dark |
|---|---|---|
| `--m-shadow` | `0 1px 2px rgba(17,28,45,.06), 0 6px 18px rgba(17,28,45,.06)` | `0 1px 0 rgba(255,255,255,.04) inset, 0 8px 22px rgba(0,0,0,.38)` |
| `--m-shadow-lift` | `rgba(145,158,171,.2) 0 0 2px 0, rgba(145,158,171,.12) 0 12px 24px -4px` | `0 12px 30px rgba(0,0,0,.35)` |
| hq-lift (hover) | `0 1px 2px rgba(17,28,45,.05), 0 8px 24px rgba(17,28,45,.10)` | `0 1px 2px rgba(0,0,0,.3), 0 8px 24px rgba(0,0,0,.4)` |
| pill tab bar | `0 12px 30px rgba(16,32,46,.28)` | `0 12px 30px rgba(0,0,0,.5), inset 0 0 0 1px #2E3E52` |

Phone Home cards are flat (no shadow, no border): white `--md-card` on `--m-bg`.

### Breakpoints

| Range | Behaviour | Where |
|---|---|---|
| < 1024px (`max-width: 1023px`) | "Phone": page header card (`.pgh`), phone Home `#mdash` replaces the desktop dashboard | js/mob-dash.js `PHONE`, css/page-hero.css, css/mob-dash.css |
| 720-1023px | Wide phone / foldable inner screen: `body.mdash-wide`, two cards across the top + two columns | js/mob-dash.js `WIDE`, css/mob-dash.css "Wide phones" |
| < 768px (`max-width: 767px`) | Dark pill tab bar CSS (`.m3-nav.md-pillnav`) and the foldable side dock (`body.hq-side`) | css/mob-dash.css, css/pgx-polish.css |
| < 700px | js/m3.js `mode()==='phone'`: builds the pill bar (`md-pillnav`), sets `body.m3-bnav` | js/m3.js `PHONE = 700` |
| 700-1179px | Navigation rail (`body.m3-rail`, 88px) | js/m3.js, css/m3.css |
| 641-1179px | Tablet tweaks in materialm.css (chat list sizing etc.) | css/materialm.css:606 |
| >= 1180px | Desktop sidebar shell (icon rail + menu panel + 70px top bar) | js/layout.js `desktop()` |
| < 600 / < 640px | Card padding 20px; some page grids collapse | css/materialm.css |

### Motion

Hover 150ms in / 120ms out, press 90ms (`scale(.98)` on Home buttons), panels 200ms, sliding indicators 240ms; easing
`cubic-bezier(.2,.8,.2,1)`. Header enters with `pgh-in` (.34s, translateY 8px). Respect `prefers-reduced-motion`.

### Window Hero sparkle motif

`--hq-sparkles` (css/page-hero.css:135) is an inline SVG of four four-pointed stars (white, 11-16% opacity), placed
`right 6px top 64px`, size `164px 64px`, no-repeat, on every `.pgh` and `.md-hero` (blue and navy), just under the
search/bell notch.

## Part 2: Raw source

`css/materialm.css` lines 1-62

```css
/* Hero HQ — the one stylesheet. The look is MaterialM's (BLUE_THEME light, DARK_BLUE_THEME dark), with the values
   taken from the template's theme files (theme/LightTheme.ts, DarkTheme.ts), its SCSS (assets/scss) and the Vuetify
   defaults it sets (plugins/vuetify.ts): Inter, 14px body, 8px root radius, 24px cards, 30px pill buttons, 70px header,
   an 80px icon rail plus a 240px menu panel. Older markup still names a few colours as var(--navy) etc.; those names
   are mapped to the MaterialM tokens at the end of the token block so they follow the theme. */
/* Inter, served from this site (one variable file covers weights 400-700) so the first paint needs no Google Fonts
   round trips. Latin only, the same subset Google served. Inter is SIL Open Font License 1.1 (see CREDITS.md). */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
  src: url("../assets/fonts/inter-latin-var.woff2") format("woff2");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

/* =========================================================== tokens */
:root {
  --m-font: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
  /* AQUA_THEME (template theme/LightTheme.ts) */
  --m-primary: #0074BA; --m-primary-light: #E5F1F8; --m-primary-dark: #00639F;
  --m-secondary: #47D7BC; --m-secondary-light: #EDFBF7;
  --m-success: #00CEB6; --m-success-light: #E6FFFA;
  --m-warning: #FFAE1F; --m-warning-light: #FEF5E5;
  --m-error: #FF6692; --m-error-light: #FDEDE8;
  --m-info: #46CAEB; --m-info-light: #EBF3FE;
  /* primary as text: a shade darker so it passes 4.5:1 on the light tints too */
  --m-primary-text: #0067A6;
  --m-surface: #FFFFFF; --m-grey100: #EAEFF4;
  /* textPrimary and textSecondary (the muted body-copy colour, --m-text-2, is set in the light/dark depth blocks near the end) */
  --m-text: #111C2D; --m-text-3: #5F6B76;
  --m-icon: rgba(17, 28, 45, .5);
  /* readable text on the light tints (the theme colours themselves are too pale for small text) */
  --m-on-tint-primary: #0067A6; --m-on-tint-secondary: #0B7A65; --m-on-tint-success: #00806F; --m-on-tint-warning: #9A5B00; --m-on-tint-error: #B8285F;
  /* Vuetify rounded: sm 4, default 8, md 12, lg 16, xl 24 */
  --m-radius: 24px; --m-radius-lg: 16px; --m-radius-md: 12px; --m-radius-sm: 8px; --m-pill: 9999px;
  --m-shadow-lift: rgba(145, 158, 171, .2) 0 0 2px 0, rgba(145, 158, 171, .12) 0 12px 24px -4px; /* elevation-3 */
  --m-mini-w: 75px; --m-sidebar-w: 270px; --m-topbar-h: calc(70px + env(safe-area-inset-top, 0px));
  color-scheme: light;
}
html[data-theme="dark"] {
  /* DARK_AQUA_THEME (template theme/DarkTheme.ts) */
  --m-primary-light: #1C324A; --m-secondary: #47D7BC; --m-secondary-light: #0C4339; --m-success: #13DEB9; --m-success-light: #1B3C48;
  --m-warning-light: #4D3A2A; --m-error-light: #4B313D; --m-info: #3CACC8; --m-info-light: #274A60;
  /* #0074BA is too dark to read on the dark surfaces, so primary text is lightened */
  --m-primary-text: #5AB8F0;
  --m-surface: #1F2A3D; --m-grey100: #333F55;
  --m-text: #EAEFF4; --m-text-3: #7C8FAC;
  --m-icon: rgba(234, 239, 244, .5);
  --m-on-tint-primary: #6CC8FF; --m-on-tint-secondary: #47D7BC; --m-on-tint-success: #4FE3D0; --m-on-tint-warning: #FFC65C; --m-on-tint-error: #FF8FB0;
  --m-shadow-lift: 0 12px 30px rgba(0, 0, 0, .35);
  color-scheme: dark;
}
/* Names used by older markup and scripts. */
:root, html[data-theme="dark"] {
  --navy: var(--m-text);
  --grey: var(--m-text-3); --off: var(--m-surface-2);
  --border: var(--m-border); --border2: var(--m-border-strong);
  --text: var(--m-text); --text2: var(--m-text-2); --text-muted: var(--m-text-3);
  --green: var(--m-on-tint-success); --red: var(--m-on-tint-error);
  --m-primary-soft: var(--m-primary-light); --m-secondary-soft: var(--m-secondary-light); --m-success-soft: var(--m-success-light); --m-warning-soft: var(--m-warning-light); --m-error-soft: var(--m-error-light);
}
```

Depth blocks (these override the `:root` / dark values above for bg, surface, borders, text-2/3, shadow):

`css/materialm.css` lines 2308-2336

```css
/* ===== Dark mode depth: deeper page, raised cards, lighter inner rows, readable secondary text ===== */
html[data-theme="dark"] {
  --m-bg: #111A28;
  --m-surface: #1E2A3E;
  --m-surface-2: #283650;
  --m-hover: #2E3D5A;
  --m-border: #33435E; --m-border-strong: #3B4D6B;
  --m-text-2: #A3B3CC; --m-text-3: #9AABC6;
  --m-shadow: 0 1px 0 rgba(255,255,255,.04) inset, 0 8px 22px rgba(0,0,0,.38);
}
html[data-theme="dark"] body { background: var(--m-bg); }
/* Every dashboard card gets the same edge in dark mode */
html[data-theme="dark"] .hq-w > :not(.hq-w-ctl), html[data-theme="dark"] #m-widgets > .m-card,
html[data-theme="dark"] .hq-w .ed-grid > .ed-card, html[data-theme="dark"] .hq-w .hh75-action-card { border: 1px solid var(--m-border) !important; box-shadow: var(--m-shadow) !important; }
html[data-theme="dark"] .hq-w > #m-widgets, html[data-theme="dark"] .hq-w > .ed-grid, html[data-theme="dark"] .hq-w > .hh75-action-cards { border: 0 !important; box-shadow: none !important; }
/* Weather (Small): never cut off the "Updated …" line */
.hq-w.sz-s .hh-wx-card #ow-updated { max-width: none; overflow: visible; }
.hq-w.sz-s .hh-wx-card .ow-main { flex-wrap: wrap; row-gap: 4px; }

/* ===== Light mode depth (same idea as dark): soft grey-blue page, white cards with a clear edge and shadow,
   inner rows a light tint, slightly stronger secondary text ===== */
html:not([data-theme="dark"]) {
  --m-bg: #EEF2F7;
  --m-surface-2: #F2F6FB;
  --m-hover: #EAF1F8;
  --m-border: #DFE6EE; --m-border-strong: #D3DCE6;
  --m-text-2: #4A6172;
  --m-shadow: 0 1px 2px rgba(17, 28, 45, .06), 0 6px 18px rgba(17, 28, 45, .06);
}
```

Phone Home local tokens:

`css/mob-dash.css` lines 10-20

```css
#mdash {
  --md-blue: #0074BA; --md-ink: #10202E; --md-ink2: #4B5B6B; --md-ink3: #6B7A88; --md-bg: var(--m-bg, #EEF2F6);
  --md-card: #fff; --md-sky: #DCEBF7; --md-mint: #DCF2E8; --md-peach: #FBE4D6; --md-butter: #FAF0CC; --md-line: #E3E8EE;
  --md-bad: #E0533D;
  padding: 12px 14px calc(120px + env(safe-area-inset-bottom, 0px)); color: var(--md-ink);
  font-family: var(--m-font, Inter, system-ui, sans-serif); font-feature-settings: 'tnum' 1, 'cv11' 1;
}
[data-theme="dark"] #mdash, .dark #mdash {
  --md-ink: #E8EEF4; --md-ink2: #B3C0CC; --md-ink3: #93A2B0; --md-card: #1B2737; --md-line: #2A3747;
  --md-sky: #2B5280; --md-mint: #1F5C47; --md-peach: #73402B; --md-butter: #66531C;
}
```

Sparkle motif token:

`css/page-hero.css` lines 133-136

```css
```

