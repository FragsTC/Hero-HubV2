# Hero Hub v76 - Mobile Bottom Navigation Badges

## Scope
Mobile-only UI update. Desktop layout and desktop navigation are unchanged.

## Changes
- Added notification badges to the mobile bottom navigation for Chat, Operations, and Admin.
- Chat badge reflects unread chat plus active alert/acknowledgement count where available.
- Operations badge reflects existing dashboard counts for PTO, assets out, and equipment issues.
- Admin badge reflects existing manager action count.
- Badge counts reuse already-loaded dashboard data and do not introduce new Firebase reads.

## Files Changed
- `index.html`
- `css/main.css`
- `js/app.js`
- `service-worker.js`

## Regression Risk
Low. Changes are isolated to mobile bottom navigation markup, styling, and count synchronization.

## Validation Checklist
- Desktop bottom navigation remains hidden/unchanged.
- Mobile badges appear only when the count is greater than zero.
- Light mode badge border matches the light dock.
- Dark mode badge border matches the dark dock.
- Existing dashboard cards and module navigation still work.
