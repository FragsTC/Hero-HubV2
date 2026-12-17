// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (drawn by js/app.js and js/hc-quotes.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Hero Club page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rheroclub');
  try {
    if (window.hqHeroClub && window.hqHeroClub.drawLegacy) window.hqHeroClub.drawLegacy();
    if (typeof window.hcqRender === 'function') window.hcqRender();
  } catch (x) { /* it draws the next time something changes */ }
}
export function startHeroClub(shell) {
  shell.heroclub = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountHeroClub()) throw new Error('no #heroclub screen'); }).catch(fallBack);
}
