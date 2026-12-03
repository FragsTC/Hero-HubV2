# Hero Hub v74 - Mobile Dashboard UI Modernization

Mobile-only UI pass based on v73 baseline.

## Changes
- Added a compact mobile account header so the top account tile uses less vertical space.
- Added a mobile Today's Operations snapshot card using existing dashboard values only.
- Hid the older mobile stat-card row when the snapshot card is active.
- Added mobile progressive-disclosure toggles for major dashboard sections.
- Kept desktop dashboard/UI unchanged.

## Risk
Low to medium. This is a mobile layout/UI update only. No Firebase schema changes and no new reads/writes were added.

## Validation
- Confirm desktop layout is unchanged.
- Confirm mobile account card is smaller in light and dark mode.
- Confirm Today's Operations values update from existing dashboard data.
- Confirm collapsible sections open/close and persist locally.
- Confirm bottom nav remains usable on iOS Safari/PWA.
