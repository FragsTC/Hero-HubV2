# HeroHub v102

## Mobile Dock Safe-Area Fix

- Lifted the mobile bottom dock above the iPhone curved-screen/home-indicator safe area.
- Applied the fix to both bottom dock implementations used by Hero Hub (`v2-bottom-nav` and `hub-bottom-tabs`).
- Added extra mobile bottom padding so page content does not sit behind the raised dock.
- Kept desktop layout untouched.
- Bumped cache/version strings to v102.

## Validation Checklist

- Open Hero Hub on iPhone Safari and as Home Screen app.
- Confirm bottom dock is not clipped by the curved screen/home indicator.
- Confirm dock remains tappable.
- Confirm page content has enough scroll padding above the dock.
- Confirm light and dark mode dock positioning is consistent.
