// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/digest.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

let unmount = null;
export function setUnmount(fn) { unmount = fn; }
export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Weekly summary page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rdigest');
  window.hqDigestUI = null;
  // React lets go of #digest-root first, then the legacy file draws into it.
  setTimeout(() => {
    try { if (unmount) unmount(); } catch (x) { /* already gone */ }
    unmount = null;
    try { if (window.hqDigest && window.hqDigest.drawLegacy) window.hqDigest.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
  }, 0);
}
export function startDigest(shell) {
  shell.digest = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountDigest()) throw new Error('no #digest-root'); }).catch(fallBack);
}
