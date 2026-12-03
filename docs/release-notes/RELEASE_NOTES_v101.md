# HeroHub v101

## Push Subscription User Linking Fix

- Updated push notification subscription registration so saved subscriptions include Firebase UID, username, email, role, and a readable user label when available.
- Preserved the legacy `user` field for compatibility while adding structured `uid` and `username` fields.
- Prevents new iPhone/Home Screen push subscriptions from saving as `user: "unknown"` when a logged-in Firebase user is available.
- Bumped service worker/cache version to v101.

## Validation

1. Deploy v101.
2. Delete the existing `/push-subscriptions` node in Realtime Database.
3. Sign out of Hero Hub, close the app, reopen, and sign in.
4. Enable notifications from the Home Screen PWA.
5. Confirm the new subscription includes `uid` and/or `username`, not just `user: "unknown"`.
