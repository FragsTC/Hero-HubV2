// Everything the Bids page reads. The data and every save stay in js/bids.js (window.hqBids), the file the previous
// page used: table hub_bids and the hub_bid_* functions. That file says hq:bids-changed when there is something new;
// this file only turns its rows into what the page draws (the same wording and order as the previous page).
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:bids-changed';
export const B = () => window.hqBids || null;

// js/bids.js loads the first time the page opens (js/lazy.js). The page asks for it too, in case it opened another way.
let loading = null;
export function api() {
  if (B() && B().state) return Promise.resolve(B());
  if (!loading) {
    loading = (typeof window.hqNeed === 'function' ? window.hqNeed('bids') : Promise.reject(new Error('no loader')))
      .then(() => { if (!B() || !B().state) throw new Error('Bids did not load'); return B(); })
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
  const b = B(), s = b && b.state ? b.state() : null;
  return s || { rows: [], loaded: false, loading: true, error: '', filter: 'open', mgr: false, missing: true };
}

export const STATUS = [['new', 'New'], ['reviewing', 'Reviewing'], ['bidding', 'Bidding'], ['submitted', 'Submitted'], ['won', 'Won'], ['lost', 'Lost'], ['passed', 'Passed']];
export const SERVICES = [['windows', 'Windows'], ['pressure', 'Pressure washing'], ['gutters', 'Gutters'], ['janitorial', 'Janitorial']];
export const TABS = [['open', 'Open'], ['new', 'New'], ['submitted', 'Submitted'], ['closed', 'Closed']];
// status -> tag tone
export const TONE = { new: 'pri', reviewing: 'warn', bidding: 'warn', submitted: '', won: 'ok', lost: '', passed: '' };

export function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function today() { return key(new Date()); }
export function daysTo(k) { return Math.round((new Date(k + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5); }
export function fmtDate(k) { return new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
export function label(st) { const s = STATUS.find(x => x[0] === st); return s ? s[1] : st; }
export function svcName(k) { const s = SERVICES.find(x => x[0] === k); return s ? s[1] : k; }
export const closed = r => r.status === 'won' || r.status === 'lost' || r.status === 'passed';
export const isOpen = r => !closed(r);
export const todo = r => r.status === 'new' || r.status === 'reviewing' || r.status === 'bidding';
export const pastDue = r => todo(r) && r.due_date && daysTo(r.due_date) < 0;
export const dueSoon = r => todo(r) && r.due_date && daysTo(r.due_date) >= 0 && daysTo(r.due_date) <= 7;
export function safeUrl(u) { return /^https?:\/\/[^\s<>"']+$/i.test(String(u || '')) ? String(u) : ''; }
export function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
const rank = r => closed(r) ? 3 : pastDue(r) ? 2 : r.status === 'submitted' ? 1 : 0;
export function byDue(a, b) { return (a.due_date || '9999').localeCompare(b.due_date || '9999') || String(b.created_at).localeCompare(String(a.created_at)); }
export function sub(r) { return [r.agency, r.area && r.area.toLowerCase() !== String(r.agency || '').toLowerCase() ? r.area : ''].filter(Boolean).join(', ') || 'No agency listed'; }
export function money(n) { return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
export function errText(e) { return String((e && (e.message || e.error_description)) || e || '').replace(/^.*?:\s*(?=[A-Z])/, ''); }
export function initials(n) { return String(n || '').trim().split(/\s+/).map(p => p.charAt(0)).join('').slice(0, 2).toUpperCase() || '?'; }

export function matches(r, filter) {
  if (filter === 'all') return true;
  if (filter === 'open') return isOpen(r);
  if (filter === 'working') return r.status === 'reviewing' || r.status === 'bidding';
  if (filter === 'closed') return closed(r);
  return r.status === filter;
}
// The tab's list in the previous page's order: what still needs us (soonest due first), then sent in, then deadline
// passed, then closed; the Closed tab newest first.
export function listFor(rows, filter) {
  const list = rows.filter(r => matches(r, filter));
  return filter === 'closed' ? list.slice().sort((a, b) => String(b.status_at).localeCompare(String(a.status_at)))
    : list.slice().sort((a, b) => (rank(a) - rank(b)) || byDue(a, b));
}
// The due date as words and a tone: red when it's close or gone, amber within the week.
export function dueText(r) {
  if (!r.due_date) return ['No due date', 'mut'];
  const d = daysTo(r.due_date);
  if (closed(r) || r.status === 'submitted') return [(d < 0 ? 'Was due ' : 'Due ') + fmtDate(r.due_date), 'mut'];
  if (d < 0) return ['Closed ' + fmtDate(r.due_date), 'bad'];
  return [(d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : 'Due ' + fmtDate(r.due_date)) + (d > 1 ? ', ' + d + ' days' : ''), d <= 2 ? 'bad' : d <= 7 ? 'warn' : 'mut'];
}
export function counts(rows) {
  const yr = String(new Date().getFullYear());
  return {
    open: rows.filter(isOpen).length,
    soon: rows.filter(dueSoon).length,
    fresh: rows.filter(r => r.status === 'new').length,
    freshLive: rows.filter(r => r.status === 'new' && !pastDue(r)).length,
    sent: rows.filter(r => r.status === 'submitted').length,
    won: rows.filter(r => r.status === 'won' && String(r.status_at || '').slice(0, 4) === yr).length,
    closed: rows.filter(closed).length,
    past: rows.filter(pastDue).length
  };
}
export function nextDue(rows) { return rows.filter(r => todo(r) && r.due_date && daysTo(r.due_date) >= 0).sort(byDue)[0] || null; }
