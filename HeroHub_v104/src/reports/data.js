// Everything the Field Reports page reads. The data and every save stay in js/reports.js (window.hqReports), the file
// the previous page used: tables hub_incidents, hub_callbacks, hub_expenses, photos and receipts in the private bucket
// hub-asset-uploads. The database notifies managers on its own. That file says hq:reports-changed when there is
// something new; this file only turns its answers into what the page draws.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:reports-changed';
export const R = () => window.hqReports || null;

// js/reports.js loads the first time the page opens (js/lazy.js). The page asks for it too, in case it opened another way.
let loading = null;
export function api() {
  if (R()) return Promise.resolve(R());
  if (!loading) {
    loading = (typeof window.hqNeed === 'function' ? window.hqNeed('reports') : Promise.reject(new Error('no loader')))
      .then(() => { if (!R()) throw new Error('Field Reports did not load'); return R(); })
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
  const r = R(), s = r && r.state ? r.state() : null;
  return s || { tab: 'incidents', mgr: false, uid: '', incidents: [], callbacks: [], expenses: [], loaded: {}, missing: true };
}

export const KINDS = [['damage', 'Property damage', 'alert-triangle'], ['injury', 'Injury', 'user'], ['vehicle', 'Vehicle accident', 'truck'], ['other', 'Other', 'clipboard-check']];
export const CATS = [['supplies', 'Supplies'], ['fuel', 'Fuel (not on the fuel card)'], ['equipment', 'Equipment / parts'], ['training', 'Training / certification'], ['other', 'Other']];
export const TABS = [['incidents', 'Damage & injury'], ['callbacks', 'Touch-Ups'], ['expenses', 'Expenses']];
// status -> [word, tone]. Done is green; waiting is amber; declined and someone hurt are red.
export const EXP = { submitted: ['Waiting', 'warn'], approved: ['Approved', 'pri'], paid: ['Paid', 'ok'], declined: ['Declined', 'bad'] };

export function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function today() { return key(new Date()); }
export function fmt(k) { return k ? new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
export function money(n) { return '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export function name(list, k) { const x = list.find(i => i[0] === k); return x ? x[1] : ''; }
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
export function errText(e) { return String((e && (e.message || e.error_description)) || e || '').replace(/^.*?:\s*(?=[A-Z])/, ''); }
// Now, as the value of a datetime-local field.
export function nowLocal() { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }

export const expStatus = x => x.status || 'submitted';
export const isOpen = x => x.status !== 'resolved';

export function incidentSummary(list) {
  const open = list.filter(isOpen).length, hurt = list.filter(x => x.hurt && isOpen(x)).length;
  return { open, hurt, resolved: list.length - open };
}
export function expenseSummary(list) {
  const by = s => list.filter(x => expStatus(x) === s);
  return { owed: by('approved').reduce((n, x) => n + (Number(x.amount) || 0), 0), approved: by('approved').length, waiting: by('submitted').length, paid: by('paid').length, declined: by('declined').length };
}

// Files the person picked: photos (and PDFs for receipts), 15 MB at most each. Answers { ok, bad } where bad is the
// message to show, or ''.
export function checkFiles(files, pdf) {
  const ok = [], big = [], wrong = [];
  Array.from(files || []).forEach(f => {
    if (!/^image\//.test(f.type) && !(pdf && f.type === 'application/pdf')) wrong.push(f.name);
    else if (f.size > 15 * 1024 * 1024) big.push(f.name);
    else ok.push(f);
  });
  const bad = big.length ? '“' + big.join('”, “') + '” ' + (big.length > 1 ? 'are' : 'is') + ' too big (over 15 MB).'
    : wrong.length ? (pdf ? 'The receipt needs to be a photo or a PDF.' : 'Photos only, please.') : '';
  return { ok, bad };
}
