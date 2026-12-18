// What the Weekly summary page reads. The week, the numbers (public.hub_weekly_digest), the washers
// (public.hub_pw_service_status) and the saves stay in js/digest.js (window.hqDigest); that file says
// hq:digest-changed when there is something new. This file holds the date and number wording the page uses.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:digest-changed';
export const D = () => window.hqDigest || null;

// js/digest.js loads the first time the page opens (js/lazy.js). The page asks for it too, in case it opened another way.
let loading = null;
export function api() {
  if (D()) return Promise.resolve(D());
  if (!loading) {
    loading = (typeof window.hqNeed === 'function' ? window.hqNeed('digest') : Promise.reject(new Error('no loader')))
      .then(() => { if (!D()) throw new Error('The weekly summary did not load'); return D(); })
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
  const d = D(), s = d && d.state ? d.state() : null;
  return s || { week: lastMonday(), data: null, err: '', busy: true, pw: null, pwErr: '', pwBusy: '', mgr: isMgr(), up: {}, missing: true };
}
export function isMgr() { const r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WD7 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DUE_SOON = 0.85;
export function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function parse(k) { const p = String(k).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
export function addDays(k, n) { const d = parse(k); d.setDate(d.getDate() + n); return key(d); }
export function monday(k) { const d = parse(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return key(d); }
export function today() { return key(new Date()); }
export function thisMonday() { return monday(today()); }
export function lastMonday() { return addDays(thisMonday(), -7); }
export function short(k) { const d = parse(k); return MON[d.getMonth()] + ' ' + d.getDate(); }
export function wd(k) { return WD[parse(k).getDay()]; }
export function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
export function range(a, b) {
  const x = parse(a), y = parse(b);
  const tail = y.getFullYear() !== new Date().getFullYear() ? ', ' + y.getFullYear() : '';
  return x.getMonth() === y.getMonth() ? MON[x.getMonth()] + ' ' + x.getDate() + ' – ' + y.getDate() + tail : short(a) + ' – ' + short(b) + tail;
}
// Consecutive days grouped into runs: [['2026-11-30','2026-12-01'], ['2026-12-03']]
export function runs(list) {
  const ds = (list || []).map(x => String(x).slice(0, 10)).sort(), out = [];
  ds.forEach(k => { const r = out[out.length - 1]; if (r && addDays(r[r.length - 1], 1) === k) r.push(k); else if (!r || r[r.length - 1] !== k) out.push([k]); });
  return out;
}
export function runLabel(r) { return r.length === 1 ? wd(r[0]) : wd(r[0]) + ' – ' + wd(r[r.length - 1]); }
export function money(n) { n = Number(n) || 0; return '$' + n.toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 }); }
export function num(n) { return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 1 }); }
export function hrs(n) { n = Math.round((Number(n) || 0) * 10) / 10; return num(n) + ' h'; }
export function plural(n, one, many) { return num(n) + ' ' + (Number(n) === 1 ? one : (many || one + 's')); }
export function and(list) { return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]; }
export function initials(name) { const p = String(name || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
export function shortName(n) { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : (p[0] || 'Someone'); }
export function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// Washers: 'n' no interval, 'none' no hours, 'err' overdue, 'warn' due soon, 'ok'.
export function pwState(w) {
  const iv = Number(w.interval) || 0; let s = w.since;
  if (!iv) return 'n';
  if (s == null) return 'none';
  s = Number(s) || 0;
  return s >= iv ? 'err' : s >= iv * DUE_SOON ? 'warn' : 'ok';
}
export function pwCounts(pw) {
  const o = { overdue: [], soon: [], unset: [] };
  (pw || []).forEach(w => { const c = pwState(w); if (c === 'err') o.overdue.push(w.truck); else if (c === 'warn') o.soon.push(w.truck); else if (c === 'n') o.unset.push(w.truck); });
  return o;
}

// The phone week card and the hero lead: trucks inspected, repairs (or upsells), oil changes. Each has a headline and
// a legend line, and a dot tone (is-r, is-y, is-g).
export function weekTiles(d, pw) {
  if (!d) return [];
  const ki = d.inspections || {}, kn = Number(ki.needed) || 0, kd = Number(ki.done) || 0, kf = Number(ki.failed) || 0, kr = d.repairs, ku = d.upsells || {};
  const kw = pw ? (o => ({ overdue: o.overdue.length, soon: o.soon.length }))(pwCounts(pw)) : { overdue: Number((d.washers || {}).overdue) || 0, soon: Number((d.washers || {}).due_soon) || 0 };
  const kt = [];
  kt.push({ l: kn ? 'trucks inspected' : '', head: kn ? num(kd) + ' of ' + num(kn) : 'No trucks ran',
    dot: !kn ? '' : kd < kn || kf ? 'is-y' : 'is-g', lg: !kn ? '' : kd < kn ? (kn - kd) + ' left to inspect' : kf ? kf + ' failed' : 'All inspected' });
  kt.push(kr ? { dot: Number(kr.open) ? 'is-r' : 'is-g', lg: Number(kr.open) ? plural(kr.open, 'open repair') : 'No open repairs' }
    : { dot: Number(ku.pending) ? 'is-y' : 'is-g', lg: Number(ku.pending) ? num(ku.pending) + ' upsells waiting' : plural(ku.approved, 'upsell') + ' approved' });
  kt.push({ dot: kw.overdue ? 'is-r' : kw.soon ? 'is-y' : 'is-g', lg: kw.overdue ? plural(kw.overdue, 'oil change') + ' overdue' + (kw.soon ? ', ' + kw.soon + ' due soon' : '') : kw.soon ? plural(kw.soon, 'oil change') + ' due soon' : 'Oil changes all good' });
  return kt;
}
