# Hero Hub v91 - Mobile Dashboard Professional Polish

## Proposed Change
- Reworked the mobile dashboard visual system into a cleaner command-center layout.
- Normalized dashboard spacing, card padding, border radius, and card rhythm.
- Refined accordion sections so expanded headers and content read as intentional connected drawers.
- Added performance-safe premium styling using static gradients, typography, hierarchy, and spacing.
- Preserved desktop layout and avoided heavy blur/backdrop-filter effects.

## Files Affected
- `css/main.css`
- `index.html`
- `service-worker.js`

## Regression Risk
Medium. This is a broad mobile dashboard styling pass, but it is scoped to mobile and avoids JavaScript behavior changes.

## Validation Checklist
- Load dashboard on iPhone Safari and verify spacing feels consistent top to bottom.
- Expand Live Forecast and confirm header/content look connected.
- Expand Operations Weather and confirm no detached seam/cut-off appearance.
- Expand Manager Command Center and Admin Summary.
- Confirm FAB does not crowd the dashboard cards.
- Confirm bottom dock remains clickable and does not overlap content.
- Confirm scrolling remains smooth.
- Confirm desktop dashboard is unchanged.
