# Hero Hub v90 Release Notes

## Proposed Change
Stabilized the mobile bottom navigation dock icon system so the icons shown on initial page load match the icons shown after switching tabs.

## Files Affected
- `index.html`
- `js/app.js`
- `service-worker.js`

## Regression Risk
Low to Medium. The change is limited to bottom dock icon text and cache-busting version strings, but it affects the mobile navigation shell.

## Validation Checklist
- Fresh-load the app on iPhone Safari and confirm dock icons show consistently.
- Tap Home, Chat, Tools, Operations, and Admin; confirm icons do not change style after navigation.
- Confirm all dock tabs remain clickable.
- Confirm the active tab state still highlights correctly.
- Confirm the quick action button does not block dock taps.
- Confirm Safari reload/Share Sheet behavior remains normal after the service-worker cache bump.
