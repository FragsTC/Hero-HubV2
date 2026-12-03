# Hero Hub v73 - Baseline File Cleanup

## Summary
- Treated HeroHub_v72 as the new baseline input.
- Removed old, non-runtime release note files from the deploy package.
- Kept required runtime files, Firebase/service worker files, CSS/JS bundles, app assets, PWA icons, and iOS splash screens.
- Updated cache-busting/version strings to v73 so browsers fetch the cleaned package assets.

## Removed
- Historical release notes v18 through v71, except v72. These are documentation-only files and are not referenced by the runtime app.

## Kept
- index.html
- manifest.json
- netlify.toml
- firebase.json
- _redirects
- service-worker.js
- firebase-messaging-sw.js
- css/
- js/
- assets/
- RELEASE_NOTES_v72.md

## Regression Risk
Very low. This cleanup does not change application logic.
