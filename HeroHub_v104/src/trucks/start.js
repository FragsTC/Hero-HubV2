// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells js/field-inspect.js to stand aside while the React page is on. The page loads as
// its own file; if it cannot load, the legacy page is told to draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function startTrucks(shell) {
  shell.trucks = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountTrucks()) throw new Error('no #truckinspect screen'); })
    .catch(e => {
      console.warn('Hero HQ: the new Trucks page did not load; the previous page is showing', e);
      document.documentElement.classList.remove('hq-rtrucks');
      try { if (typeof window.fiStartLegacy === 'function') window.fiStartLegacy(); } catch (x) { /* it starts the next time the screen opens */ }
    });
}
