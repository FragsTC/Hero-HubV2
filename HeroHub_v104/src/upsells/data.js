// What the Upsells page reads and writes, and the money rules, ported as they are from js/upsells.js so the React page
// and the legacy page (still there per device with ?upsells=old) always agree on every dollar.
//
// Table hub_upsells: techs see their own rows, managers see and decide everyone's (row level security). Every write goes
// through the hub_upsell_* functions on the server; before the products migration they did not exist, and the legacy
// page fell back to direct writes. Those functions have been live since Dec 2026, so this page only uses them.
import { supabase } from '../lib/hubdb.js';
import { emit, HOME_REFRESH } from '../lib/events.js';

export const TABLE = 'hub_upsells';
export const RATE = 0.10;
export const CHANGED = 'hq:upsells-changed';   // a screen logged, decided or deleted an upsell

function rows(r) { if (r && r.error) throw r.error; return (r && r.data) || []; }
function one(r) { if (r && r.error) throw r.error; return r ? r.data : null; }

// ---------- reads ----------
// The same read as the legacy page: newest first, the last 1,000. Customer names and addresses are in here, so nothing
// is kept on the device (keep: false).
export const upsellRows = {
  key: 'upsells-page', tables: [TABLE], events: [CHANGED], keep: false, maxAge: 30000,
  async load() {
    const list = rows(await supabase().from(TABLE).select('id, data, created_by, created_by_name, created_at')
      .order('created_at', { ascending: false }).limit(1000));
    return list.map(x => Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }));
  }
};
// One team goal a month (hub_upsell_goal): { goal | null, sold, set_in }. Techs only see their own rows, so the team
// total comes from the server, never from the rows above. One resource per month, made once.
const goalRes = new Map();
export function goalFor(month) {
  if (!month) return null;
  if (!goalRes.has(month)) {
    goalRes.set(month, {
      key: 'upsell-goal:' + month, tables: [TABLE], events: [CHANGED], keep: false,
      async load() {
        const d = one(await supabase().rpc('hub_upsell_goal', { p_month: month })) || {};
        const v = Array.isArray(d) ? d[0] || {} : d;
        return { goal: v.goal == null ? null : Number(v.goal), sold: Number(v.sold) || 0, setIn: v.set_in || null };
      }
    });
  }
  return goalRes.get(month);
}

// ---------- money rules (js/upsells.js) ----------
// A record may hold a service and products (data.products: product_id, name, qty, price, earn, place, as they were at
// the sale). amount = the service part plus the products. A tech earns data.rate (10%) of the service part plus each
// product's fixed earning per unit. Records from before products earn 10% of the amount.
export const status = x => x.status || 'submitted';
export const lines = x => (x && Array.isArray(x.products) ? x.products.filter(p => p && Number(p.qty) > 0) : []);
export const prodTotal = x => lines(x).reduce((t, p) => t + (Number(p.qty) || 0) * (Number(p.price) || 0), 0);
const prodEarn = x => lines(x).reduce((t, p) => t + (Number(p.qty) || 0) * (Number(p.earn) || 0), 0);
export const svcAmt = x => Math.max((Number(x.amount) || 0) - prodTotal(x), 0);
export const earnsOf = x => svcAmt(x) * (x.rate != null ? Number(x.rate) : RATE) + prodEarn(x);
export const earned = x => (status(x) === 'approved' ? earnsOf(x) : 0);
export const amt = x => Number(x.amount) || 0;
export const lineText = p => (p.name || 'Product') + ' \u00d7 ' + (Number(p.qty) || 0);
export const label = x => x.service || lines(x).map(lineText).join(', ') || 'Upsell';
export const who = x => x.employee || x.byName || 'Someone';
export const monthOf = x => String(x.date || x.at || '').slice(0, 7);
export const anyProducts = list => (list || []).some(x => lines(x).length > 0);
export const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
// Service names show with every word capitalised ("Gutter Guard Brush-Off"); the stored value stays as written.
export const svcTitle = t => String(t || '').replace(/(^|[\s\-\/(])([a-z])/g, (m, p, c) => p + c.toUpperCase());
export const placeName = pl => (pl === 'shop' ? 'the shop' : String(pl || ''));

// "What's selling" by type: dollars by service, product lines under "Products" (a mixed sale counts in both).
export function byType(list) {
  const by = {};
  const add = (k, a) => { const t = by[k] || (by[k] = { name: k, n: 0, amt: 0 }); t.n++; t.amt += a; };
  list.forEach(x => { const p = prodTotal(x); if (x.service || !p) add(x.service || 'Other', p ? svcAmt(x) : amt(x)); if (p) add('Products', p); });
  return Object.values(by).sort((a, b) => b.amt - a.amt || b.n - a.n || (a.name < b.name ? -1 : 1));
}
// Approved dollars per person, biggest first: [{ key, name, n, sold, earn }].
export function byTech(list) {
  const by = {};
  list.forEach(x => { const k = x.staff_id || who(x); const t = by[k] || (by[k] = { key: k, name: who(x), n: 0, sold: 0, earn: 0 }); t.n++; t.sold += amt(x); t.earn += earned(x); });
  return Object.values(by).sort((a, b) => b.sold - a.sold || (a.name < b.name ? -1 : 1));
}

// ---------- months ----------
export function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
export function shiftMonth(k, n) { const p = k.split('-'); return monthKey(new Date(+p[0], +p[1] - 1 + n, 1)); }
function mdate(k) { const p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1); }
export const monthName = k => mdate(k).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
export const longMonth = k => mdate(k).toLocaleDateString('en-US', { month: 'long' });
export const shortMonth = k => mdate(k).toLocaleDateString('en-US', { month: 'short' });
export function daysLeft(k) {
  if (k !== monthKey(new Date())) return 0;
  const d = new Date(), end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return end.getDate() - d.getDate() + 1;
}
export const fmtDay = k => (k ? new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '');

// ---------- formatting ----------
export function money(n) { n = Math.round((Number(n) || 0) * 100) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
export function money2(n) { return '$' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export function kMoney(n) { return n >= 1000 ? '$' + (Math.round(n / 100) / 10).toFixed(1) + 'k' : money(Math.round(n)); }
export function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
// A sentence the server raised on purpose (raise exception ... P0001), like "Pick where the products came from."
export function serverSays(err) { const m = String((err && err.message) || '').trim(); return err && err.code === 'P0001' && m && m.length < 160 ? m : ''; }
// Dollars as typed: an optional $, commas only as thousands separators, at most two decimals. NaN otherwise.
export function parseMoney(v) {
  const t = String(v == null ? '' : v).replace(/\s+/g, '').replace(/^\$/, '');
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return NaN;
  return Math.round(parseFloat(t.replace(/,/g, '')) * 100) / 100;
}

// ---------- writes ----------
// Every change tells the rest of the app: this page and Home read again, and the legacy menu count reloads its queue.
function changed(detail) { emit(CHANGED, detail); emit(HOME_REFRESH); }
// hub_upsell_status also moves product units (a decline puts them back on the place they came off; undoing it takes
// them off again) and writes who decided, when, and the note.
export async function setStatus(id, st, note) {
  one(await supabase().rpc('hub_upsell_status', { p_id: id, p_status: st, p_note: st === 'declined' && note ? note : null }));
  changed({ id, status: st });
}
// hub_upsell_delete puts product units back first (unless the upsell was declined).
export async function removeUpsell(id) {
  one(await supabase().rpc('hub_upsell_delete', { p_id: id }));
  changed({ id, deleted: true });
}
// Sets, changes or clears (amount null) the team goal from `month` onward. Returns { goal, sold, setIn }.
export async function saveGoal(month, amount) {
  const d = one(await supabase().rpc('hub_upsell_goal_save', { p_month: month, p_amount: amount })) || {};
  changed({ goal: month });
  return { goal: d.goal == null ? null : Number(d.goal), sold: Number(d.sold) || 0, setIn: d.set_in || null };
}
