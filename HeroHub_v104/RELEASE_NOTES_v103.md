# HeroHub v103

## Fixes
- Improved login input contrast in light mode so typed text and placeholders are readable on mobile Safari.
- Added stronger theme-safe input and autofill colors for the login screen.
- Preserved dark mode input contrast.
- Bumped service worker/cache references to v103.

## Regression Risk
Low. CSS-only login screen contrast fix plus cache bump.

## Validation Checklist
- Light mode login email/username text is readable.
- Light mode password placeholder/text is readable.
- Dark mode login text remains readable.
- Safari autofill text remains readable.
- Dashboard and dock are unchanged.
