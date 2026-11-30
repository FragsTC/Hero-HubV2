# HeroHub v93 - Theme-Safe Dashboard Cleanup + Bottom Dock Redesign

## Summary
This release cleans up the v92 mobile dashboard redesign so it works correctly in both light and dark mode, and replaces the oversized glowing bottom dock with a lower-profile, theme-safe navigation bar.

## Changes
- Added a final mobile-only v93 theme layer for the dashboard.
- Replaced hardcoded dark dashboard surfaces with light/dark adaptive variables.
- Improved text contrast across dashboard cards, accordions, weather panels, Hero Spotlight, and command-center content.
- Removed the decorative Hero Spotlight glow that caused poor light-mode readability.
- Tightened Operations Weather metric sizing and spacing.
- Improved accordion header/content connection in both themes.
- Redesigned the bottom dock with a smaller height, softer shadow, reduced glow, and cleaner active tab treatment.
- Repositioned the default quick-action button above the redesigned dock.
- Reset the saved FAB position key for v93 so users do not inherit old overlapping positions from previous builds.
- Increased mobile FAB drag bounds bottom safety to reduce overlap with the dock and Safari toolbar.
- Bumped service worker/cache version to force Safari to fetch updated CSS/JS.

## Regression Risk
Medium. This is a mobile visual/theme polish release that touches dashboard, dock, accordion, and FAB styling. Desktop-specific styles are not intentionally changed.

## Validation Checklist
- Test dashboard in light mode.
- Test dashboard in dark mode.
- Confirm Operations Weather text is readable in both themes.
- Confirm Hero Spotlight text and CTA are readable in both themes.
- Confirm Manager Command Center and Admin Summary accordions are readable in both themes.
- Confirm expanded accordion headers and content look connected.
- Confirm bottom dock is lower-profile and all tabs are tappable.
- Confirm dock icons remain consistent on first load and after tab changes.
- Confirm FAB defaults above the dock and does not cover card titles.
- Confirm FAB drag still works and remains within safe screen bounds.
- Confirm Safari scrolling remains smooth.
- Confirm desktop layout remains unchanged.
