// Everything the Checks page reads and writes. Same tables and database functions as js/checks.js (hub_checks,
// hub_check_settings, hub_check_* in migration 20261207000000_hub_checks.sql), through the one HubDB client, so row
// level security and demo mode behave as before. Every write that changes a check sends 'hq:checks-changed' on
// document (detail.fn = the function that ran), which keeps Home's Checks card and the menu count in step.
import { hubdb, supabase } from '../lib/hubdb.js';

export const BUCKET = 'hub-check-photos';
export const MAX_AHEAD = 180;   // a post-dated check can be dated up to this many days ahead

function rows(r) { if (r && r.error) throw r.error; return (r && r.data) || []; }

// Hero HQ's day: America/New_York, whatever the device's own zone.
let NYF = null;
try { NYF = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { /* old browser: device day */ }
export function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function today() { return key(new Date()); }
export function addDays(k, n) { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
export function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
export function nyKey(ts) {
  const d = ts instanceof Date ? ts : new Date(ts);
  if (NYF && NYF.formatToParts) { try { const o = {}; NYF.formatToParts(d).forEach(x => { o[x.type] = x.value; }); if (o.year && o.month && o.day) return o.year + '-' + o.month + '-' + o.day; } catch (e) { /* fall through */ } }
  return key(d);
}
export function weekStart(k) { const wd = new Date(k + 'T12:00:00').getDay(); return addDays(k, -((wd + 6) % 7)); }

// Last 120 days plus every check still out, newest first. Customer names, addresses and phones: never kept on the
// device (keep:false).
export const checksAll = {
  key: 'checks-page', tables: ['hub_checks'], events: ['hq:checks-changed'], keep: false, maxAge: 30000,
  async load() {
    const since = new Date(); since.setDate(since.getDate() - 120);
    const list = rows(await supabase().from('hub_checks').select('*')
      .or('status.eq.out,created_at.gte.' + since.toISOString()).order('created_at', { ascending: false }).limit(500));
    return list.map(r => Object.assign({}, r, { amount: Number(r.amount || 0) }));
  }
};
// Who gets the Monday summary (managers only, by row level security).
export const checkSettings = {
  key: 'checks-settings', tables: ['hub_check_settings'], keep: false,
  async load(u) {
    if (!isMgr(u)) return { summary_to: [] };
    const r = await supabase().from('hub_check_settings').select('summary_to').eq('id', 1).maybeSingle();
    if (r && r.error) throw r.error;
    return (r && r.data) || { summary_to: [] };
  }
};
export const staff = {
  key: 'checks-staff', keep: false, maxAge: 600000,
  async load() {
    const st = typeof hubdb().staffDirectory === 'function' ? await hubdb().staffDirectory() : [];
    return (st || []).filter(s => s.active !== false && s.user_id);
  }
};
export function isMgr(u) { const r = String((u && u.role) || '').toLowerCase(); return r === 'admin' || r === 'manager'; }

export async function rpc(fn, args) {
  const res = await supabase().rpc(fn, args);
  if (res.error) throw res.error;
  if (fn !== 'hub_check_settings_set') {
    try { document.dispatchEvent(new CustomEvent('hq:checks-changed', { detail: { fn, id: (args && args.p_id) || null } })); } catch (e) { /* the menu count catches up on its own */ }
  }
  return res.data;
}
export const receive = (id, undo) => rpc('hub_check_receive', undo ? { p_id: id, p_undo: true } : { p_id: id });
export const remind = (id, date) => rpc('hub_check_remind', { p_id: id, p_date: date });
export const remove = id => rpc('hub_check_delete', { p_id: id });
export const create = a => rpc('hub_check_create', a);
export const update = a => rpc('hub_check_update', a);
export const setSummary = ids => rpc('hub_check_settings_set', { p_summary_to: ids });
export function photoUrl(path) { return typeof hubdb().fileUrl === 'function' ? hubdb().fileUrl(BUCKET, path) : Promise.resolve(''); }
export async function uploadPhoto(uid, blob) {
  const path = uid + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
  let file; try { file = new File([blob], 'check.jpg', { type: 'image/jpeg' }); } catch (e) { file = blob; }
  return hubdb().upload(BUCKET, path, file);
}
// A photo, made no wider or taller than 1800 px and saved as JPEG.
export function shrink(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const max = 1800, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
      const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => { URL.revokeObjectURL(u); b ? res(b) : rej(new Error('Couldn\u2019t read that photo.')); }, 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Couldn\u2019t read that photo.')); };
    img.src = u;
  });
}

// An amount typed as dollars: digits with an optional $ and commas only as thousands separators, at most two
// decimals. Anything else is NaN so the form can say what is wrong. (Same rule as js/checks.js.)
export function parseMoney(v) {
  const t = String(v == null ? '' : v).replace(/\s+/g, '').replace(/^\$/, '');
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return NaN;
  return Math.round(parseFloat(t.replace(/,/g, '')) * 100) / 100;
}
export function errText(e) {
  const m = (e && (e.message || e.error_description)) || String(e || '');
  return m.replace(/^DUPLICATE:\s*/, '').replace(/^.*?:\s*(?=[A-Z])/, '') || 'Check your signal and try again.';
}

// ---------- words ----------
export function money(n) { return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export function moneyShort(n) { n = Number(n || 0); return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
export function moneyRound(n) { return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
export function fmtDate(k) {
  const t = today();
  if (k === t) return 'Today'; if (k === addDays(t, 1)) return 'Tomorrow'; if (k === addDays(t, -1)) return 'Yesterday';
  return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function fmtShort(k) {
  const t = today();
  if (k === t) return 'today'; if (k === addDays(t, 1)) return 'tomorrow';
  const d = new Date(k + 'T12:00:00');
  return Math.abs(d - new Date()) < 6 * 864e5 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
export function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
export function fmtTime(ts) { const d = new Date(ts); return fmtDate(key(d)) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
export function shortName(n) { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : (p[0] || 'Unknown'); }
export function first(n) { return String(n || '').split(' ')[0]; }

// ---------- state of one check ----------
export const overdue = (r, t) => r.status === 'out' && !!r.remind_on && r.remind_on <= t;
export const stateOf = (r, t) => (r.status === 'received' ? 'received' : overdue(r, t) ? 'overdue' : 'out');
export const daysOut = (r, t) => Math.max(0, daysBetween(key(new Date(r.created_at)), t));
export const daysOver = (r, t) => (r.remind_on ? daysBetween(r.remind_on, t) : 0);
export const sumOf = a => a.reduce((s, r) => s + Number(r.amount || 0), 0);
export const recvKey = r => (r.status === 'received' && r.received_at ? nyKey(r.received_at) : '');

export const PERIODS = [{ id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: '90', label: 'Last 90 days' }];
export function periodStart(p) { const t = nyKey(new Date()); return p === 'week' ? weekStart(t) : p === 'month' ? t.slice(0, 8) + '01' : addDays(t, -89); }
export function monthName() { return new Date(nyKey(new Date()) + 'T12:00:00').toLocaleDateString('en-US', { month: 'long' }); }
export function recvLabel(p) { return p === 'week' ? 'Received this week' : p === 'month' ? 'Received in ' + monthName() : 'Received in the last 90 days'; }
