# Hero Hub v97

## Manager Command Center Metric Contrast

- Updated Manager Command Center metric/count values to use theme-aware colors.
- Dark mode metric numbers now render white for maximum readability.
- Light mode metric numbers now render navy blue for a premium, consistent look.
- Scoped the change to Manager Command Center so weather, forecast, and other dashboard metrics remain unchanged.
- Bumped the service worker cache/version string so browsers pull the updated CSS.

## Regression Risk

Low. CSS-only visual contrast update scoped to Manager Command Center.

## Validation Checklist

- Dark mode: Working Today, PTO This Week, Unread/Acknowledgements, Jobs At Risk, Manager Action Center, Equipment Issues, and Birthdays & Anniversaries values are white.
- Light mode: same values are navy blue.
- Labels and helper text remain readable.
- Other dashboard metric cards are not visually changed.
- Mobile Safari and desktop both load the updated stylesheet after deploy.
