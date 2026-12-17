// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, js/settings.js
// draws the previous page after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Settings page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rsettings');
  try { const s = document.getElementById('settings'); if (s && s.classList.contains('active') && window.hqSettings) window.hqSettings.open(); } catch (x) { /* it draws the next time Settings opens */ }
}
export function startSettings(shell) {
  shell.settings = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountSettings(shell)) throw new Error('no #hq-settings'); }).catch(fallBack);
}
