// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/app.js pwRender) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Pressure washer hours page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rpwlog');
  try { if (typeof window.pwRender === 'function') window.pwRender(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startPwLog(shell) {
  shell.pwlog = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountPwLog()) throw new Error('no #pwlog screen'); }).catch(fallBack);
}
