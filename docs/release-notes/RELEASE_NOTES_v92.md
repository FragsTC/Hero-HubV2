# HeroHub v92 - Mobile Command Center Redesign

## Proposed Change
- Redesigned the mobile dashboard into a cleaner command-center hierarchy.
- Added compact accordion summaries for Live Forecast, Operations Weather, Manager Command Center, and Admin Summary.
- Fixed expanded accordion surfaces so headers and content read as a single continuous card.
- Removed the duplicate mobile metric strip from the dashboard view to reduce clutter.
- Standardized mobile dashboard spacing, card surfaces, card radius, and priority ordering.
- Reduced bottom dock visual dominance and refined active-state glow.
- Reduced/anchored the mobile quick action button while preserving existing drag and persistence behavior.
- Bumped service worker cache references for Safari refresh behavior.

## Files Affected
- index.html: no structural module changes.
- js/app.js: mobile accordion header summary support.
- css/main.css: mobile-only dashboard command center styling.
- service-worker.js, firebase-messaging-sw.js: cache/version bump.

## Regression Risk
Medium-High. This is a broad mobile dashboard visual redesign, but it is CSS/DOM-behavior focused and keeps desktop untouched.

## Validation Checklist
- Confirm mobile dashboard no longer feels like a random vertical stack of cards.
- Confirm collapsed accordions show summary information.
- Confirm expanded accordions render as one connected card surface.
- Confirm Operations Weather, Live Forecast, Manager Command Center, and Admin Summary still open/close.
- Confirm bottom navigation tabs remain clickable.
- Confirm quick action button still opens, drags, and persists position.
- Confirm Safari scrolling remains smooth.
- Confirm desktop dashboard remains unchanged.
