// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous Admin
// page draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Admin page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-radmin');
  try {
    window.hqWordingUI = null;
    if (window.hhWordingMode && window.hqWording) window.hhWordingMode(window.hqWording.editMode());
    const a = document.getElementById('admin');
    if (a && a.classList.contains('active') && window.adminDashboardLoad) window.adminDashboardLoad();
  } catch (x) { /* it draws the next time the screen opens */ }
}
export function startAdmin(shell) {
  shell.admin = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountAdmin()) throw new Error('no #admin screen'); }).catch(fallBack);
}
