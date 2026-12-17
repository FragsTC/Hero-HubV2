// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells them to stand aside while the React page is on. The page loads as its own file;
// if it cannot load, the legacy page is told to draw after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(why) {
  console.warn('Hero HQ: the new Equipment page ' + why + '; the previous page is showing');
  document.documentElement.classList.remove('hq-rassets');
  try { if (typeof window.assetTab === 'function' && window.assetTab.legacy) window.assetTab = window.assetTab.legacy; } catch (e) { /* fine */ }
  try { if (typeof window.assetRenderAll === 'function') window.assetRenderAll(); } catch (e) { /* it draws on the next open */ }
}

export function startAssets(shell) {
  shell.assets = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(a => { if (!a.mountAssets()) throw new Error('no #assets screen'); })
    .catch(e => fallBack('did not load (' + (e && e.message) + ')'));
}
