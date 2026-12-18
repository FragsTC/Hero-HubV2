// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/forms.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

let unmount = null;
export function setUnmount(fn) { unmount = fn; }
export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Forms page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rforms');
  window.hqFormsUI = null;
  // React lets go of #forms-root first, then the legacy file draws into it.
  setTimeout(() => {
    try { if (unmount) unmount(); } catch (x) { /* already gone */ }
    unmount = null;
    try { if (window.hqForms && window.hqForms.drawLegacy) window.hqForms.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
  }, 0);
}
export function startForms(shell) {
  shell.forms = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountForms()) throw new Error('no #forms-root'); }).catch(fallBack);
}
