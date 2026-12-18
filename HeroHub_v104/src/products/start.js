// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/products.js) draws after all.
import { reactOn, mode, setMode } from './mode.js';

let unmount = null;
export function setUnmount(fn) { unmount = fn; }
export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Products page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-rproducts');
  window.hqProductsUI = null;
  // React lets go of #products-root first, then the legacy file draws into it.
  setTimeout(() => {
    try { if (unmount) unmount(); } catch (x) { /* already gone */ }
    unmount = null;
    try { if (window.hqProducts && window.hqProducts.drawLegacy) window.hqProducts.drawLegacy(); } catch (x) { /* it draws the next time the screen opens */ }
  }, 0);
}
export function startProducts(shell) {
  shell.products = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountProducts()) throw new Error('no #products-root'); }).catch(fallBack);
}
