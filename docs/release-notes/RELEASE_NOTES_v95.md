# Hero Hub v95 - Connected Accordion Repair

## Proposed Change
Repair the mobile dashboard dropdown/accordion surfaces so expanded sections feel like one continuous premium card instead of a separated header and content panel.

## Files Affected
- css/main.css
- js/app.js
- service-worker.js

## Regression Risk
Medium. This changes mobile dashboard accordion structure and visual styling only; desktop remains untouched.

## Validation Checklist
- Test dark mode and light mode.
- Expand/collapse Live Forecast, Operations Weather, Manager Command Center, and Admin Summary.
- Confirm header/content appear as one connected card.
- Confirm no detached bar/gap appears between dropdown header and content.
- Confirm collapsed accordions still show title and summary.
- Confirm bottom dock remains clickable.
- Confirm FAB does not block accordion controls.
- Confirm Safari scrolling remains smooth.
