// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous Team
// Directory (js/app.js empProfileRender) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Team Directory did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rprofiles');
  try { if (window.__hqProfilesLegacy) window.__hqProfilesLegacy(); if (window.empProfileRender) window.empProfileRender(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startProfiles(shell) {
  shell.profiles = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountProfiles(shell)) throw new Error('no #profiles screen'); }).catch(fallBack);
}
