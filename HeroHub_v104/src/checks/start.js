// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells js/checks.js to stand aside while the React page is on. The page itself loads as
// its own file; if it cannot load, the legacy page is told to draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function startChecks(shell) {
  shell.checks = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(c => { if (!c.mountChecks()) throw new Error('no #checks screen'); })
    .catch(e => {
      console.warn('Hero HQ: the new Checks page did not load; the previous page is showing', e);
      document.documentElement.classList.remove('hq-rchecks');
      try { if (window.hqChecks && window.hqChecks.startLegacy) window.hqChecks.startLegacy(); } catch (x) { /* the legacy page starts on its next sign-in */ }
    });
}
