# HeroHub v96 - Auth Link Safeguard

## Proposed Change
Add Firebase Auth UID safeguards so Realtime Database user records are less likely to lose their auth link during admin edits or legacy migration flows.

## Files Affected
- `js/auth.js`
- `css/main.css`
- `service-worker.js`

## Changes
- Added support for both `users/{firebaseUid}` and legacy `users/{username}` records with `uid`, `firebaseUid`, or `authUid` fields.
- Added safe user write helper that preserves protected fields during full user-record saves.
- Added Admin Panel auth link badges: `AUTH LINKED` or `UID MISSING`.
- Preserved key fields including UID, email, role, username/name, active status, and created timestamps during admin-created user writes.
- Bumped service worker cache for deployment freshness.

## Regression Risk
Medium-low. Auth lookup behavior was expanded and admin user writes now preserve more fields. Existing legacy login behavior remains in place.

## Validation Checklist
- Log in with Firebase Auth user whose UID is stored under `users/tim/uid`.
- Log in with Firebase Auth user whose record is keyed as `users/{firebaseUid}`.
- Confirm Admin Panel shows `AUTH LINKED` for users with UID fields.
- Confirm Admin Panel shows `UID MISSING` for legacy users without UID fields.
- Change a user role and verify `uid` remains intact.
- Toggle user modules and verify `uid` remains intact.
- Reset a temporary password and verify `uid` remains intact.
