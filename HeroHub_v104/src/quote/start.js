// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/page-quote.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Residential Quote page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rquote');
  try { if (window.hqQuote && window.hqQuote.drawLegacy) window.hqQuote.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
}
export function startQuote(shell) {
  shell.quote = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountQuote()) throw new Error('no #pricing screen'); }).catch(fallBack);
}
