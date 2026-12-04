# DESIGN.md: Hero HQ workspace direction

A dense, layered desktop workspace direction (dark and light) for Hero HQ, derived from one reference:
Shakuro's "Team Management UI Design Concept"
(https://layers.to/layers/clus1z4o8000gl60c7e6vg193-team-management-ui-design-concept).

**Status: proposal. Nothing in `HeroHub_v104/css` has been changed.** The values below are
written against the existing `--m-*` token names so they can be dropped into
the light and dark depth blocks at the end of `css/materialm.css` when approved.

How the values were obtained: colours were sampled from the single angled mockup image, then
nudged to pass contrast. Sizes and spacing are read by eye from the same image. Treat hex
values as accurate to the reference's feel, not pixel-exact. No other sites were compared.

What is borrowed: layout, density, surface layering, the single-accent discipline, card anatomy.
The accent itself is Hero blue, not the reference's violet. The light theme has no reference
image; it is the dark theme's structure carried onto Hero HQ's existing light palette.
What is not: the reference's product name, logo, copy and avatars.

## 1. Principles

1. **Layered surfaces, not shadows.** Depth comes from four surface steps (navy in dark,
   cool grey to white in light). No drop shadows inside the app frame.
2. **One accent, used for "where you are".** Hero blue marks the current nav item, the current
   tab and the one card in focus. It is not decoration, and never a gradient.
3. **Dense but calm.** 14px body, tight cards, generous gutters between panels. Labels are
   small uppercase; content is medium weight.
4. **Borders are whispers.** 1px hairlines separate panels and columns.
5. **Finished work recedes.** Done items drop to muted text with a strikethrough ID instead
   of gaining a green badge.

## 2. Colour

Two matching themes. Hero blue stays the brand colour in both; the reference's violet is not
used. Token names are the same in each theme, so components never branch on theme.

### Surfaces

| Token | Dark | Light | Role |
|---|---|---|---|
| `--m-bg` | `#0D1625` | `#EEF2F7` | App background, sidebar, global search fill |
| `--m-surface` | `#131F3A` | `#FFFFFF` | Panels: page header, side details panel |
| `--m-surface-2` | `#182341` | `#F6F8FC` | Raised panel: board area, tab strip container |
| `--m-surface-3` (new) | `#262D4F` | `#FFFFFF` | Cards, inputs inside panels |
| `--m-surface-4` (new) | `#323A60` | `#E8EEF6` | Card hover, chips, count badges |
| `--m-border` | `rgba(255,255,255,.08)` | `#DFE6EE` | Hairlines between panels, columns, rows |
| `--m-border-strong` | `rgba(255,255,255,.16)` | `#C9D3DF` | Input and outlined-button borders |

Dark layers get lighter as they rise. Light can't do that (white is the ceiling), so in light
theme cards are white on the `#F6F8FC` board with a 1px `--m-border`; in dark the card border
is transparent. That one border is the only per-theme difference in the components.

### Text

| Token | Dark | Light | Role |
|---|---|---|---|
| `--m-text` | `#F2F4FB` | `#111C2D` | Titles, card titles, active nav |
| `--m-text-2` | `#B4BBD3` | `#4A6172` | Body, nav items, people names |
| `--m-text-3` | `#939CBA` | `#5F6F7D` | Labels, IDs, placeholders, done items |
| `--m-icon` | `rgba(242,244,251,.6)` | `rgba(17,28,45,.55)` | Line icons at rest |

All three text colours are chosen to clear 4.5:1 on the card surface of their theme. Light
`--m-text-3` is darker than today's `#7B8893`, which is about 3.6:1 on white.

### Accent and status

| Token | Dark | Light | Role |
|---|---|---|---|
| `--m-primary` | `#0074BA` | `#0074BA` | Fills only: active nav pill, active tab, focused card, primary button. White text on it is about 5:1 |
| `--m-primary-dark` | `#00639F` | `#00639F` | Hover/pressed fill for the above |
| `--m-primary-text` | `#5AB8F0` | `#0067A6` | Blue as text or outline: links, outlined-button label and border, focus ring |
| `--m-primary-light` | `#1C324A` | `#E5F1F8` | Tint behind a selected row or hovered quiet button |
| `--m-on-tint-success` | `#3DD6A3` | `#00806F` | Completed, approved |
| `--m-on-tint-warning` | `#F5B74E` | `#9A5B00` | Due soon, needs attention |
| `--m-on-tint-error` | `#FF6B8B` | `#C9306A` | Overdue, denied, destructive |
| `--m-info` | `#5CC3F2` | `#0B7FA8` | Neutral notices |

Rules:
- Never use `--m-primary` as text on a dark surface; it is too dark to read. Use `--m-primary-text`.
- One blue-filled card per view at most (the item in focus). Everything else stays on the surface scale.
- Status colours appear as a 6px dot or as text, not as filled cards.

## 3. Typography

Family: **Inter** (already loaded as `--m-font`). One family, no display face. Use
`font-variant-numeric: tabular-nums` for IDs, dates and counts.

| Style | Size / line | Weight | Use |
|---|---|---|---|
| Page title | 24 / 32 | 600 | Project or page name in the header panel |
| Stat | 22 / 28 | 500 | Today's date, headline numbers |
| Section | 16 / 24 | 600 | Group headers ("Contact manager improvements") |
| Card title | 15 / 22 | 500 | Task/job card title, max 3 lines |
| Body | 14 / 20 | 400 | Nav items, names, form values |
| Meta | 13 / 18 | 400 | IDs, secondary lines, helper text |
| Label | 13 / 18 | 600, uppercase, `letter-spacing: .04em` | Column heads (TO DO), field groups (DETAILS), captions (TODAY'S DATE) |

13px is the floor for all text, uppercase labels included (the same rule as `hq-ui.css`).
Labels stay quiet through colour (`--m-text-3`) and tracking, not through size.

## 4. Spacing and layout

4px base scale: `4, 8, 12, 16, 20, 24, 32, 40`.

- Card padding 16. Gap between cards in a column 12. Gap between columns 12.
- Panel padding 24. Gap between panels 16.
- Sidebar item height 40, icon-to-label gap 12, item inset 12.

Desktop frame (1280 and up), three zones:

| Zone | Width | Contents |
|---|---|---|
| Sidebar | 256 (existing `--m-sidebar-w` 270 is fine) | Logo, primary nav, then a "TEAMS" group with collapsible sections and indented children joined by a 1px tree line |
| Main | fluid | Global search (full width, 48 high) > header panel > content panel |
| Details | 320, optional | Label/value rows grouped under uppercase headings; comments at the bottom |

Header panel, left to right: back link (label style) over page title; a labelled stat
(caption over value); a labelled avatar stack (5 shown, then `+N`); primary action pinned
right.

Content panel: tab strip on top; a filter row (search field left, quiet filter buttons
right); then the board. Below 1024 the details zone becomes a drawer; below 768 use the
existing mobile shell unchanged.

## 5. Shape and depth

| Token | Value | Use |
|---|---|---|
| `--m-radius-sm` | 8px | Chips, badges, small buttons |
| `--m-radius-md` | 12px | Cards, inputs, nav pill, tabs, buttons |
| `--m-radius-lg` | 16px | Panels |
| `--m-pill` | 9999px | Avatars, count badges |

Depth: none inside the frame; use the surface steps. One shadow only, for things that float
above the frame (menus, dialogs, dragged cards): `0 12px 32px rgba(3, 8, 20, .5)` in dark,
`0 12px 32px rgba(17, 28, 45, .14)` in light.

## 6. Components

**Sidebar nav item.** 40 high, radius 12, icon 20 + label 14/400 in `--m-text-2`.
Hover: `--m-surface` fill, text `--m-text`. Active: `--m-primary` fill, white text and icon,
500 weight. Sub-items indent 28 with a 1px `--m-border` tree line; no icon.

**Tabs (pill style).** Text-only, 14/500, padding 10 x 16, radius 12. Rest: `--m-text-2`, no
fill. Hover: `--m-text`. Selected: `--m-primary` fill, white text. Keyboard focus: 2px
`--m-primary-text` outline, 2px offset. This replaces the underline tab on desktop boards.

**Buttons.**
- Primary: `--m-primary` fill, white label, 40 high, radius 12. Hover `--m-primary-dark`.
- Outlined (the reference's "Create Task"): transparent, 1px `--m-primary-text` border,
  label and leading icon in `--m-primary-text`. Hover: `--m-primary-light` fill.
- Quiet (filters: "My tasks", "Recent", "All filters"): icon + label in `--m-text-2`, no
  border. Hover: `--m-surface-3` fill, text `--m-text`.
- Disabled, all kinds: 40% opacity, no hover, `cursor: not-allowed`.
- Keep the existing motion: 1px rise on hover, 1px sink on press, no bounce.

**Search field.** 48 high (global) or 40 (in-panel), `--m-bg` fill, 1px `--m-border`, radius
12, leading search icon, placeholder in `--m-text-3`. Focus: border `--m-primary-text` plus
the existing `--hq-ring`.

**Board.** A group header row (chevron, ID, title in Section style, count in `--m-text-3`,
status chip), then columns. Column head is Label style, left-aligned, 12 below it. Columns
are separated by a 1px `--m-border` line, not by boxes.

**Card.** `--m-surface-3`, radius 12, padding 16, 1px `--m-card-border` (visible in light, transparent in dark).
1. ID in Meta style, `--m-text-3`, with a `...` menu button top right (32px hit area).
2. Title in Card title style, `--m-text`.
3. Footer: 24px avatar + name in Meta style, `--m-text-2`.

States: hover `--m-surface-4`; focused/selected `--m-primary` fill with all text white; done
ID struck through and title in `--m-text-3`; dragging adds the float shadow.

**Status chip.** 13/600 uppercase, padding 2 x 8, radius 8, `--m-surface-4` fill,
`--m-text-2` text.

**Avatar stack.** 32px circles, 2px ring in the panel colour, overlap 8, max 5 then a `+N`
circle in `--m-surface-4`.

**Details panel.** Uppercase Label headings; rows of `Label:` in `--m-text-3` and value in
`--m-text`, 36 high; 1px `--m-border` between groups.

## 7. Icons and imagery

- Icons: the existing line set in `js/icons.js`, 20px in nav and buttons, 16px inline,
  1.5px stroke, `currentColor`. No emoji, no filled or two-tone icons.
- People: round photo avatars; fall back to initials on `--m-surface-4`.
- No illustrations, gradients, glass blur or glow in this direction. Flat surfaces.

## 8. Token block (ready to apply, not applied)

```css
html[data-theme="dark"] {
  --m-bg: #0D1625;
  --m-surface: #131F3A; --m-surface-2: #182341; --m-surface-3: #262D4F; --m-surface-4: #323A60;
  --m-card-border: transparent;
  --m-border: rgba(255, 255, 255, .08); --m-border-strong: rgba(255, 255, 255, .16);
  --m-text: #F2F4FB; --m-text-2: #B4BBD3; --m-text-3: #939CBA;
  --m-icon: rgba(242, 244, 251, .6);
  --m-primary: #0074BA; --m-primary-dark: #00639F; --m-primary-text: #5AB8F0; --m-primary-light: #1C324A;
  --m-on-tint-success: #3DD6A3; --m-on-tint-warning: #F5B74E; --m-on-tint-error: #FF6B8B;
  --m-info: #5CC3F2;
  --m-shadow-lift: 0 12px 32px rgba(3, 8, 20, .5);
}
:root { /* light */
  --m-bg: #EEF2F7;
  --m-surface: #FFFFFF; --m-surface-2: #F6F8FC; --m-surface-3: #FFFFFF; --m-surface-4: #E8EEF6;
  --m-card-border: var(--m-border);
  --m-border: #DFE6EE; --m-border-strong: #C9D3DF;
  --m-text: #111C2D; --m-text-2: #4A6172; --m-text-3: #5F6F7D;
  --m-icon: rgba(17, 28, 45, .55);
  --m-primary: #0074BA; --m-primary-dark: #00639F; --m-primary-text: #0067A6; --m-primary-light: #E5F1F8;
  --m-on-tint-success: #00806F; --m-on-tint-warning: #9A5B00; --m-on-tint-error: #C9306A;
  --m-info: #0B7FA8;
  --m-shadow-lift: 0 12px 32px rgba(17, 28, 45, .14);
}
/* both themes */
:root { --m-radius-lg: 16px; --m-radius-md: 12px; --m-radius-sm: 8px; }
```

`--m-radius` (24px, used by today's large cards) is left alone; panels in this direction use
`--m-radius-lg`.

## 9. Decisions

| Question | Decision |
|---|---|
| Accent | Keep Hero blue `#0074BA`. No violet. |
| Themes | Dark and a matching light theme, same token names. |
| Smallest text | 13px everywhere, uppercase labels included. |
| First page | **Boards.** It is the closest match to the reference (grouped work items, status columns, an item side panel), so it tests the cards, pill tabs, filter row and details panel in one place. |

Rollout order after Boards: desktop shell (sidebar, search, page header), then Team
Directory, which reuses the details panel and avatar stack. Surface and text tokens are
global, so applying section 8 shifts every page slightly; do it in the Boards release and
check the other pages in both themes before shipping.
