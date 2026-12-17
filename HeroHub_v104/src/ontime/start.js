// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/ontime.js) is told to draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  console.warn('Hero HQ: the new On-Time page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rontime');
  try { if (typeof window.otStartLegacy === 'function') window.otStartLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startOnTime(shell) {
  shell.ontime = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountOnTime()) throw new Error('no #ontime screen'); }).catch(fallBack);
}
