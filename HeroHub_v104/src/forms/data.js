// What the Forms page reads. The forms, the signed forms and every save stay in js/forms.js (window.hqForms): tables
// hub_form_templates and hub_form_submissions, photos in the hub-form-files bucket, and the outbox for no signal. That
// file says hq:forms-changed when there is something new. js/lazy.js loads it the first time the page opens.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:forms-changed';
// The real file (not js/lazy.js's stand-in, which has no fn).
export const F = () => (window.hqForms && window.hqForms.fn ? window.hqForms : null);
export const fn = () => (F() ? F().fn : null);

let loading = null;
export function need() {
  if (F()) return Promise.resolve(F());
  if (!loading) {
    loading = (typeof window.hqNeed === 'function' ? window.hqNeed('forms') : Promise.reject(new Error('no loader')))
      .then(() => { if (!F()) throw new Error('Forms did not load'); return F(); })
      .catch(e => { loading = null; throw e; });
  }
  return loading;
}

let ver = 0;
const subs = new Set();
let wired = false;
function wire() {
  if (wired) return; wired = true;
  document.addEventListener(CHANGED, () => { ver++; subs.forEach(f => { try { f(); } catch (e) { /* keep going */ } }); });
}
export function useVersion() {
  wire();
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => ver);
}
export function snapshot() { return F() ? F().state : null; }
export const isMgr = () => { const r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; };
