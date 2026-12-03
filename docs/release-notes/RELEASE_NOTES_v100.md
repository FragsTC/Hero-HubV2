# HeroHub v100 - Light Mode Dock Contrast Fix

## Proposed Change
Fixed the mobile bottom dock label/icon contrast in light mode while preserving the dark mode dock behavior.

## Files Affected
- css/main.css
- index.html
- service-worker.js

## Regression Risk
Low. Scoped to mobile bottom dock light mode styling and cache/version strings.

## Validation Checklist
- Light mode: inactive dock labels are readable dark slate/navy.
- Light mode: inactive dock icons are readable.
- Light mode: active dock tab remains white text/icon on blue.
- Dark mode: dock styling remains unchanged.
- All dock tabs remain tappable.
- Safari/PWA cache refreshes to v100.
