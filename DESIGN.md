# DESIGN.md: Hero HQ, "Night Shift" direction

A dark, dense desktop workspace direction for Hero HQ, derived from one reference:
Shakuro's "Team Management UI Design Concept"
(https://layers.to/layers/clus1z4o8000gl60c7e6vg193-team-management-ui-design-concept).

**Status: proposal. Nothing in `HeroHub_v104/css` has been changed.** The values below are
written against the existing `--m-*` token names so they can be dropped into
`html[data-theme="dark"]` in `css/materialm.css` when approved.

How the values were obtained: colours were sampled from the single angled mockup image, then
nudged to pass contrast. Sizes and spacing are read by eye from the same image. Treat hex
values as accurate to the reference's feel, not pixel-exact. No other sites were compared.

What is borrowed: layout, density, surface layering, the single violet accent, card anatomy.
What is not: the reference's product name, logo, copy and avatars.

## 1. Principles

1. **Layered navy, not black.** Depth comes from four steps of blue-navy surface, each one
   slightly lighter than the one below it. No drop shadows inside the app frame.
2. **One accent, used for "where you are".** Violet marks the current nav item, the current
   tab and the one card in focus. It is not decoration, and never a gradient.
3. **Dense but calm.** 14px body, tight cards, generous gutters between panels. Labels are
   small uppercase; content is medium weight.
4. **Borders are whispers.** 1px hairlines at about 8% white separate panels and columns.
5. **Finished work recedes.** Done items drop to muted text with a strikethrough ID instead
   of gaining a green badge.

## 2. Colour

Dark is the primary theme for this direction. The existing light theme stays as it is.

### Surfaces

| Token | Value | Role |
|---|---|---|
| `--m-bg` | `#0D1625` | App background, sidebar, search field fill |
| `--m-surface` | `#131F3A` | Panels: page header, side details panel |
| `--m-surface-2` | `#182341` | Raised panel: board area, tab strip container |
| `--m-surface-3` (new) | `#262D4F` | Cards, column wells, inputs inside panels |
| `--m-surface-4` (new) | `#323A60` | Card hover, chips, count badges |
| `--m-border` | `rgba(255,255,255,.08)` | Hairlines between panels, columns, rows |
| `--m-border-strong` | `rgba(255,255,255,.16)` | Input and outlined-button borders |

### Text

| Token | Value | Role | Contrast on `#262D4F` |
|---|---|---|---|
| `--m-text` | `#F2F4FB` | Titles, card titles, active nav | 12.3:1 |
| `--m-text-2` | `#B4BBD3` | Body, nav items, people names | 7.1:1 |
| `--m-text-3` | `#939CBA` | Labels, IDs, placeholders, done items | 4.9:1 |
| `--m-icon` | `rgba(242,244,251,.6)` | Line icons at rest | n/a |

### Accent and status

| Token | Value | Role |
|---|---|---|
| `--m-primary` | `#7B5EEA` | Fills only: active nav pill, active tab, focused card, primary button. White text on it is 4.5:1 |
| `--m-primary-dark` | `#6A4CDB` | Hover/pressed fill for the above |
| `--m-primary-text` | `#A99AF7` | Violet as text or outline on dark: links, outlined-button label and border, focus ring |
| `--m-primary-light` | `#221F4A` | Tint behind a selected row or hovered ghost button |
| `--m-success` / `--m-on-tint-success` | `#3DD6A3` | Completed, approved |
| `--m-warning` / `--m-on-tint-warning` | `#F5B74E` | Due soon, needs attention |
| `--m-error` / `--m-on-tint-error` | `#FF6B8B` | Overdue, denied, destructive |
| `--m-info` | `#5CC3F2` | Neutral notices |

Rules:
- Never use `--m-primary` (`#7B5EEA`) as text on navy; it is only 4.0:1. Use `--m-primary-text`.
- One violet-filled card per view at most (the item in focus). Everything else stays navy.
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
| Label | 11 / 16 | 600, uppercase, `letter-spacing: .06em` | Column heads (TO DO), field groups (DETAILS), captions (TODAY'S DATE) |

13px is the floor for anything a person has to read; the 11px label style is for short
uppercase captions only (this matches the "nothing smaller than 13px" rule in `hq-ui.css`,
with captions as the single exception; drop the exception if that rule should stay absolute).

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
above the frame (menus, dialogs, dragged cards): `0 12px 32px rgba(3, 8, 20, .5)`.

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

**Card.** `--m-surface-3`, radius 12, padding 16, no border.
1. ID in Meta style, `--m-text-3`, with a `...` menu button top right (32px hit area).
2. Title in Card title style, `--m-text`.
3. Footer: 24px avatar + name in Meta style, `--m-text-2`.

States: hover `--m-surface-4`; focused/selected `--m-primary` fill with all text white; done
ID struck through and title in `--m-text-3`; dragging adds the float shadow.

**Status chip.** 11/600 uppercase, padding 2 x 8, radius 8, `--m-surface-4` fill,
`--m-text-2` text.

**Avatar stack.** 32px circles, 2px ring in the panel colour, overlap 8, max 5 then a `+N`
circle in `--m-surface-4`.

**Details panel.** Uppercase Label headings; rows of `Label:` in `--m-text-3` and value in
`--m-text`, 36 high; 1px `--m-border` between groups.

## 7. Icons and imagery

- Icons: the existing line set in `js/icons.js`, 20px in nav and buttons, 16px inline,
  1.5px stroke, `currentColor`. No emoji, no filled or two-tone icons.
- People: round photo avatars; fall back to initials on `--m-surface-4`.
- No illustrations, gradients, glass blur or glow in this direction. Flat navy surfaces.

## 8. Token block (ready to apply, not applied)

```css
html[data-theme="dark"] {
  --m-bg: #0D1625;
  --m-surface: #131F3A; --m-surface-2: #182341; --m-surface-3: #262D4F; --m-surface-4: #323A60;
  --m-border: rgba(255, 255, 255, .08); --m-border-strong: rgba(255, 255, 255, .16);
  --m-text: #F2F4FB; --m-text-2: #B4BBD3; --m-text-3: #939CBA;
  --m-icon: rgba(242, 244, 251, .6);
  --m-primary: #7B5EEA; --m-primary-dark: #6A4CDB; --m-primary-text: #A99AF7; --m-primary-light: #221F4A;
  --m-on-tint-primary: #A99AF7;
  --m-success: #3DD6A3; --m-on-tint-success: #3DD6A3;
  --m-warning: #F5B74E; --m-on-tint-warning: #F5B74E;
  --m-error: #FF6B8B;   --m-on-tint-error: #FF6B8B;
  --m-info: #5CC3F2;
  --m-radius: 16px; --m-radius-lg: 16px; --m-radius-md: 12px; --m-radius-sm: 8px;
  --m-shadow-lift: 0 12px 32px rgba(3, 8, 20, .5);
}
```

## 9. Open decisions

1. **Accent colour.** This document follows the reference's violet. Hero HQ's current
   primary is blue `#0074BA`. Either adopt violet in dark mode, or keep Hero blue and take
   only the layout, surfaces and card anatomy (swap `--m-primary` for `#2E9BE0` fill and
   `#6CC8FF` text and everything else here still holds).
2. **Scope.** Dark theme only (as written), or also a matching light theme.
3. **Where it lands first.** Boards is the closest match to the reference; Team Directory
   and the desktop shell are the other candidates.
4. **11px uppercase labels.** Allowed as the one exception to the 13px floor, or bumped to 13.
