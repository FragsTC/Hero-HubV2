// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells js/touchups.js to stand aside while the React pages are on. The pages load as their
// own file; if it cannot load, the legacy pages draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function startTouchups(shell) {
  shell.touchups = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountTouchups()) throw new Error('no #touchups screen'); })
    .catch(e => {
      console.warn('Hero HQ: the new Touch-Ups pages did not load; the previous pages are showing', e);
      fallBack();
    });
}
// Hands both screens back to the legacy drawing: js/touchups.js draws again on its next redraw, and the Touch-Up
// Quote's form is still in the page underneath.
export function fallBack() {
  document.documentElement.classList.remove('hq-rtouchups');
  try { window.hqTouchupsUI = null; if (window.hqTouchups && window.hqTouchups.reload) window.hqTouchups.reload(); } catch (e) { /* it draws on the next open */ }
}
