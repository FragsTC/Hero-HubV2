# Hero Hub v87 - Performance-Safe Mobile Polish

## Scope
Mobile-focused visual polish rebuilt from the v86 stability release.

## Changes
- Added a frosted-feel mobile bottom navigation using translucent backgrounds only.
- Avoided `backdrop-filter` and heavy blur layers to protect mobile Safari scroll performance.
- Refined mobile dock icons with lighter-weight built-in symbols.
- Added lightweight color-coded module card accents using existing `--card-accent` values.
- Added static dynamic weather ambience classes for sunny, rainy, cloudy, caution, and stop states.
- Added a mobile Notification Center button inside the dashboard header.
- Notification Center only renders as an active sheet when opened and does not float over scroll content while closed.

## Not Changed
- No Firebase schema changes.
- No desktop layout changes.
- No new external icon library.
- No persistent scroll overlays.

## Validation Checklist
- Mobile dock tabs switch correctly.
- Safari scrolling remains smooth.
- Safari Share/Add to Home Screen remains responsive.
- Notification bell does not cover scroll content.
- Weather card uses static ambience without animation or blur.
- Desktop UI remains unchanged.
