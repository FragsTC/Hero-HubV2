// Everything the Residential Quote page reads. The quote, the prices, every sum and every save stay in
// js/page-quote.js (window.hqQuote), the file the previous page used: the rates (SVCS), lines(), total() and
// lineAmount(); saved quotes in hub_res_quotes. That file says hq:quote-changed when there is something new; this file
// only reads it.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:quote-changed';
export const Q = () => window.hqQuote || null;

// js/page-quote.js loads the first time the page opens (js/lazy.js). The page asks for it too, in case it opened
// another way.
let loading = null;
export function api() {
  if (Q()) return Promise.resolve(Q());
  if (!loading) {
    loading = (typeof window.hqNeed === 'function' ? window.hqNeed('pricing') : Promise.reject(new Error('no loader')))
      .then(() => { if (!Q()) throw new Error('The quote page did not load'); return Q(); })
      .catch(e => { loading = null; throw e; });
  }
  return loading;
}

let ver = 0;
const subs = new Set();
let wired = false;
function wire() {
  if (wired) return; wired = true;
  document.addEventListener(CHANGED, () => { ver++; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); });
}
export function useVersion() {
  wire();
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => ver);
}
export function snapshot() {
  const q = Q();
  return q ? q.state() : null;
}
