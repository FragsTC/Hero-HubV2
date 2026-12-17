// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/reports.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Field Reports page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rreports');
  try { window.hqReportsUI = null; if (window.hqReports && window.hqReports.drawLegacy) window.hqReports.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startReports(shell) {
  shell.reports = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountReports()) throw new Error('no #reports screen'); }).catch(fallBack);
}
