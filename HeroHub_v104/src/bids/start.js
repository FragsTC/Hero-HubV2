// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/bids.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Bids page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rbids');
  try { window.hqBidsUI = null; if (window.hqBids && window.hqBids.drawLegacy) window.hqBids.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startBids(shell) {
  shell.bids = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountBids()) throw new Error('no #bids screen'); }).catch(fallBack);
}
