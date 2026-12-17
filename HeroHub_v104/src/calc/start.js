// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous
// cover and buttons (js/calc.js) draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Commercial & Drone Quote page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rcalc');
  try { if (window.hqCalc && window.hqCalc.drawLegacy) window.hqCalc.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startCalc(shell) {
  shell.calc = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountCalc()) throw new Error('no #calc screen'); }).catch(fallBack);
}
