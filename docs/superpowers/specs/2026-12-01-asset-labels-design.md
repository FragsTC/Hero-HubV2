# Asset labels & auto-filled asset details — design (approved 2026-12-01)

## Intent
Adding an asset today means typing every field and then opening a separate QR pop-up. The owner wants Hero HQ to
fill in the details and produce a printable, weatherproof QR label instead. No AI.

## Goals
- Pick **Used for** + type a short name; everything else fills itself (editable).
- Tag prefixes by line of work: WC (window cleaning), PW (pressure washing), GC (gutter cleaning),
  GG (gutter guards), TOOL (ladders, trucks, drone, safety gear, manuals, anything shared). Next free number, 3 digits.
- Auto: purchase date = today, condition = New, status = Available; category suggested from Used for (optional).
- Label made in-app: 24 mm Brother TZe tape (PT-P710BT, 180 dpi), QR + tag (Industry font) + name + category + WH monogram, black on white.
- QR generated locally (no external API, works offline); same `#asset=TAG` link so existing stickers keep working.
- Computer: **Print** (print dialog sized to the tape). Phone: **Share / Save** PNG (Web Share with file, else download) for the Brother app.
- Inventory: **Print labels** batch picker (tick tools or a whole category); untagged tools get a new tag on print.

## Non-goals / anti-goals
- No AI, no photo/receipt parsing, no direct printer driver (Brother SDK is native-only).
- Existing tags are never renamed.

## Approaches considered
1. **In-app label image + print dialog / share sheet (chosen)** — works on both computer and phone, offline.
2. Brother developer SDK — Windows/native only, unusable from a web app.
3. Keep external QR website + nicer pop-up — no offline, no tape sizing, third-party dependency.

## Builder's calls
- QR library: vendored qrcode-generator (MIT) in js/vendor.
- Label size 24 mm × ~68 mm; PNG at 180 dpi ×2 for crispness.
