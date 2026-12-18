// Everything the Uniforms page reads. The data, the cart and every save stay in the legacy files: js/uniforms.js
// (window.hqUniforms: catalog, cart, balance, my orders, placing and cancelling through the hub_uniform_order /
// hub_uniform_cancel RPCs), js/uniforms-admin.js (window.hqUniformAdmin: the admin catalog and categories) and
// js/uniforms-admin-ops.js (window.hqUniformOps: orders, deductions, allotments). They say hq:uniforms-changed when
// there is something new; this file only turns their answers into what the page draws.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:uniforms-changed';
export const U = () => window.hqUniforms || null;
export const A = () => window.hqUniformAdmin || null;
export const O = () => window.hqUniformOps || null;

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
export function isAdmin() { return !!(window.authUser && window.authUser.role === 'admin'); }

export const fmt = n => (U() ? U().fmt(n) : '$' + (Number(n) || 0).toFixed(2));
export const fmtW = n => (U() && U().fmtW ? U().fmtW(n) : fmt(n));
export const cents = n => (U() && U().cents ? U().cents(n) : Math.round(Number(n) * 100) || 0);
export function fmtDate(iso) {
  try { return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) : ''; } catch (e) { return ''; }
}
export function errText(e) { return String((e && (e.message || e.error_description)) || e || 'Something went wrong'); }
// status -> [word, tone]. Delivered is green, waiting is amber, declined red.
export const STATUS = { pending: ['Pending', 'warn'], ordered: ['Ordered', 'pri'], delivered: ['Delivered', 'ok'], declined: ['Declined', 'bad'], cancelled: ['Cancelled', ''] };
export function orderLines(o) {
  return (o.hub_uniform_order_lines || []).map(l => l.qty + '× ' + l.item_name + (l.size ? ' (' + l.size + ')' : '')).join(', ');
}
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
