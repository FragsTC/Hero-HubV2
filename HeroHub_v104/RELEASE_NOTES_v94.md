# HeroHub v94 - Premium Design System + Theme-Safe Mobile Polish

## Summary
v94 upgrades the mobile Dashboard into a more premium, theme-safe command-center experience while preserving the approved module list and ServiceMinder system-of-record boundary.

## Changes
- Added a mobile-only premium design-system layer with consistent spacing, card radii, borders, shadows, and typography.
- Reorganized Dashboard visual hierarchy with section labels: Operations, Command Bar, Action Center, Intelligence, Engagement, and Workspace.
- Converted quick actions into a compact command-bar style without adding new modules.
- Standardized dashboard card surfaces and tile styling for both dark and light mode.
- Improved collapsed accordion summaries and expanded accordion continuity.
- Compressed forecast/weather density to reduce scroll depth.
- Redesigned Hero Spotlight to feel like a native card instead of a detached decorative element.
- Refined bottom navigation dock again with a lower profile, cleaner active pill, smaller glow, theme-safe surface, and consistent icon sizing.
- Added premium empty-state presentation for dashboard lists.
- Adjusted FAB placement and sizing to better coexist with the dock.
- Bumped service worker and asset query versions to force fresh Safari/PWA loading.

## Files Changed
- `css/main.css`
- `js/app.js`
- `index.html`
- `service-worker.js`
- `RELEASE_NOTES_v94.md`

## Regression Risk
Medium. Changes are mobile-dashboard and mobile-navigation focused, but touch broad visual styling. Desktop is intentionally untouched through mobile-only selectors.

## Validation Checklist
- Verify Dashboard in dark mode and light mode.
- Verify text contrast on Account, Operations, Action Center, Weather, Hero Spotlight, Manager Command Center, and Admin Summary.
- Verify bottom dock tabs remain clickable and icons remain consistent on first load and after navigation.
- Verify FAB does not block critical card content and opens the quick-actions menu.
- Verify accordions collapse/expand as single connected cards.
- Verify Safari scroll remains smooth with no backdrop-filter usage.
- Verify desktop layout is unchanged.
