# Hero Hub v75

## Mobile Action Card Refresh

### Changed
- Refreshed mobile dashboard quick actions into modern action cards.
- Added mobile-only icons, clearer labels, and short helper text.
- Improved horizontal scrolling, spacing, depth, and touch targets.
- Preserved existing navigation behavior for Chat, PTO, Assets, PW Log, and Pricing.

### Scope
- Mobile dashboard only.
- Desktop UI intentionally unchanged.
- No Firebase schema, auth, permissions, or module logic changes.

### Validation Checklist
- Confirm desktop quick actions still match the previous v74 layout.
- Confirm mobile quick actions scroll horizontally and open the correct module.
- Confirm light and dark mode action cards have readable text.
- Confirm no bottom navigation or dashboard section collapse regressions.
