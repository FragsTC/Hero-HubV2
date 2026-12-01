# Asset Labels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, user asked for speed). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Auto-fill new-asset details (tag by line of work) and produce printable/shareable 24 mm QR labels, single and batch.
**Architecture:** New `js/asset-labels.js` (pure helpers + canvas label renderer + dialogs) on top of the existing asset entries in `js/app.js`; QR from vendored `js/vendor/qrcode.js`; Industry glyphs pre-baked as path data (no font file shipped); WH monogram SVG asset.
**Tech Stack:** static HTML/JS PWA, canvas, Web Share API, hidden-iframe print, Playwright for checks.
**Spec:** docs/superpowers/specs/2026-12-01-asset-labels-design.md

## Global Constraints
- Prefixes: Window cleaning WC, Pressure washing PW, Gutter cleaning GC, Gutter guards GG, Tools & equipment TOOL; 3-digit numbers.
- QR payload unchanged: `location.origin + location.pathname + '#asset=' + encodeURIComponent(tag)`.
- Label 68 mm × 24 mm, black on white, rendered at 360 dpi (2× the PT-P710BT's 180 dpi).
- Never rename existing tags. No external QR service.

## Review Focus
- Existing tags like `LADDER-001` or lowercase/odd tags: nextTag ignores non-matching prefixes; label falls back to Arial for glyphs Industry table lacks.
- Long names: wrap to 2 lines, ellipsis after.
- Popup blockers: print through a hidden iframe, not window.open.
- Phones without file sharing: fall back to downloading the PNG(s).
- Tag typed manually: stop auto-replacing once the user edits the tag field.

### Task 1: Helpers + renderer (`js/asset-labels.js`, `js/vendor/qrcode.js`, `assets/window-hero-monogram.svg`)
- Produces: `HHLabels.LINES` ([{id,label,prefix,category}]), `HHLabels.nextTag(prefix, tags[]) -> 'WC-001'`, `HHLabels.render(item) -> Promise<HTMLCanvasElement>`, `HHLabels.open(items[])` (preview dialog with Print / Share-Save), `HHLabels.print(items[])`, `HHLabels.share(items[])`, `HHLabels.openBatch()`.
- [ ] nextTag tests in Playwright: `nextTag('WC',[])==='WC-001'`, `nextTag('PW',['PW-001','PW-009','pw-010','PWX-50'])==='PW-011'`.
- [ ] Implement, verify, commit.

### Task 2: Add Asset form + inventory wiring (`index.html`, `js/app.js`, `css/materialm.css`)
- [ ] "Used for" select first in General card; tag auto-fills via nextTag until edited; category suggested; entry stores `usedFor`.
- [ ] After Register → `HHLabels.open([item])`. Row-menu/card "QR code" → `HHLabels.open`. Inventory toolbar "Print labels" → `HHLabels.openBatch()` (search, category filter, select all, Print / Share).
- [ ] Playwright: register WC asset → tag WC-00N, label dialog shows canvas 68×24 ratio, QR decodes to `#asset=` URL; batch print with 3 ticked renders 3 pages.
- [ ] Bump version 8.9.0-materialm, SW asset list, commit, push preview.
