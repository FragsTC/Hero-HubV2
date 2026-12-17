// What the Products page reads. The data and every save stay in js/products.js (window.hqProducts): tables hub_products,
// hub_stock, hub_stock_moves and hub_upsells.data.products, and the database functions that change counts. That file
// says hq:products-changed when there is something new; this file holds the wording the page uses.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:products-changed';
export const P = () => window.hqProducts || null;
export const F = () => (P() && P().fn) || null;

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
  const p = P(), s = p && p.state ? p.state() : null;
  return s || { loaded: false, err: '', missing: false, products: [], stock: [], moves: [], sales: [], movesLoaded: false, salesLoaded: false, tab: 'stock', smView: 'todo', hProduct: '', hPlace: '', mgr: false };
}

export function num(v) { const n = Number(v); return isFinite(n) ? n : 0; }
export function money(n) { n = Math.round(num(n) * 100) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
export function plural(n, a, b) { return n + ' ' + (n === 1 ? a : (b || a + 's')); }
// "Downspout filter" -> "Downspout filters" for a count other than one.
export function pluralName(name, n) { name = String(name || 'item'); if (n === 1 || /s$/i.test(name)) return name; return /[^aeiou]y$/i.test(name) ? name.slice(0, -1) + 'ies' : name + 's'; }
export function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function today() { return ymd(new Date()); }
export function fmtDay(k) {
  if (!k) return 'No date';
  const t = today(), d = new Date(String(k).slice(0, 10) + 'T12:00:00');
  if (String(k).slice(0, 10) === t) return 'Today';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (String(k).slice(0, 10) === ymd(y)) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function fmtTime(ts) { if (!ts) return ''; const d = new Date(ts); return (ymd(d) === today() ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ') + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
export const key = s => String(s || '').trim().toLowerCase();
export const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const REASONS = ['Delivery came in', 'Counted the shelf', 'Damaged', 'Other'];
