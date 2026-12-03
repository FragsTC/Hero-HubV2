# HeroHub_v99

## Manager Command Center final mobile layout fix

- Fixed v98 mobile override conflict where lower Manager Command Center cards still rendered as oval/pill widgets.
- Forced Manager Command Center grids to real CSS grid on mobile instead of horizontal/flex carryover behavior.
- Standardized MCC metric/action cards to compact rectangular cards with 16px radius.
- Preserved dark/light mode metric color behavior: white in dark mode, navy in light mode.
- Bumped index and service worker cache strings to `6.1.99-v99-mcc-final-layout`.

## Validation

- Mobile Manager Command Center expanded view should show rectangular cards, not ovals.
- Bottom dock and FAB behavior unchanged.
- Desktop untouched by mobile-scoped rules.
