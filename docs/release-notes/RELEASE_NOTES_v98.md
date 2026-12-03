# HeroHub v98 - Manager Command Center Layout Cleanup

## Proposed Change
Redesigned the Manager Command Center layout so the expanded mobile panel reads as a clean, compact command card instead of a mixed set of rectangular and circular widgets.

## Files Affected
- `css/main.css`
- `index.html`
- `RELEASE_NOTES_v98.md`

## Changes Made
- Removed the oval/circle rendering from Manager Action Center, Equipment Issues, and Birthdays & Anniversaries cards.
- Standardized Manager Command Center metric cards to a compact rectangular card system.
- Preserved theme-safe metric colors: white in dark mode and navy blue in light mode.
- Converted Today and Next Up into compact bordered cards instead of loose body text.
- Reduced vertical space in the expanded Manager Command Center panel.
- Condensed action buttons into a cleaner two-column mobile layout with Add Event spanning full width.
- Added mobile-only layout overrides so desktop stays stable.
- Bumped cache/version references to force Safari/Firebase Hosting refresh.

## Regression Risk
Low to Medium. The change is scoped to Manager Command Center visual layout and theme-aware metric colors.

## Validation Checklist
- Open Manager Command Center on iPhone Safari.
- Confirm secondary cards are rectangular, not circular/oval.
- Confirm top KPI grid aligns evenly in two columns on mobile.
- Confirm dark mode metric values are white.
- Confirm light mode metric values are navy blue.
- Confirm Today and Next Up are compact cards.
- Confirm Review PTO, Team Calendar, and Add Event buttons remain tappable.
- Confirm bottom dock does not block the action buttons.
- Confirm desktop Manager Command Center still renders correctly.
