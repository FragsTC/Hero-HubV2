# Hero Hub v83 - Mobile Draggable Quick Actions Button

## Proposed Change
Make the mobile floating quick-action button draggable so users can move it away from content that it may cover.

## Files Affected
- `css/main.css`
- `js/app.js`
- `service-worker.js`
- `RELEASE_NOTES_v83.md`

## Details
- Mobile-only enhancement for the existing v77 quick-action FAB.
- Users can drag the button to a preferred location on the screen.
- The saved position persists locally with `localStorage`.
- Position is clamped inside safe screen bounds so the button cannot be dragged off-screen.
- The quick-action menu flips below/above and left/right when needed to reduce clipping.
- Desktop UI is intentionally unchanged.

## Regression Risk
Low. This is isolated to the mobile FAB and uses local browser storage only. No Firebase schema, role, permission, or routing changes.

## Validation Checklist
- Confirm desktop does not show or change the mobile FAB.
- Confirm mobile users can drag the FAB.
- Confirm tapping still opens the quick-action menu when not dragging.
- Confirm dragging does not accidentally open the menu.
- Confirm saved FAB position survives page refresh.
- Confirm FAB remains on-screen after orientation change or resize.
