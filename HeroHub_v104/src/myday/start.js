// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells js/fieldops.js to stand aside while the React page is on. The page loads as its
// own file; if it cannot load, the legacy page is told to draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack() {
  document.documentElement.classList.remove('hq-rmyday');
  try { if (typeof window.foStartLegacy === 'function') window.foStartLegacy(); } catch (x) { /* it starts the next time the screen opens */ }
}

export function startMyDay(shell) {
  shell.myday = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountMyDay()) throw new Error('no #myday screen'); })
    .catch(e => { console.warn('Hero HQ: the new My Day page did not load; the previous page is showing', e); fallBack(); });
}
