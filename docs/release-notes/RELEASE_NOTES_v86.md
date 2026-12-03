# Hero Hub v86 - Mobile Stability Rollback

## Purpose
Restore the stable mobile feel after the v84/v85 visual polish caused scroll, tap, Safari share, and performance issues.

## Changes
- Rolled back the heavy v84/v85 mobile visual layers.
- Removed frosted dock blur, SVG mask dock icons, dynamic weather glow layers, and the mobile notification overlay from the deploy build.
- Preserved the stable v83 baseline, including draggable Quick Actions.
- Updated service worker cache name so devices pull the stabilized package.

## Regression Risk
Low. This is a stabilization rollback to the last known smooth mobile build.

## Validation Checklist
- Mobile scrolling is smooth.
- Bottom navigation tabs respond normally.
- Safari browser share button is not obstructed by app overlays.
- Quick Actions draggable button still works.
- Desktop remains unchanged.
