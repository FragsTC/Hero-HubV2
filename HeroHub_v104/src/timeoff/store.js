// The Time off page's data: one small store the page reads with useTimeOff(). Every read goes through the one
// HubDB (src/lib/hubdb.js), the same tables and calls js/timeoff.js uses, and it reloads when the database says a
// table changed (HubDB.subscribe), when the page comes back into view and when the connection returns.
//
// The legacy file keeps running underneath (other screens read window.whTimeOffStats, the menu count, Home's
// Approve); it reloads itself from the same realtime events, so both sides always agree.
import { useEffect, useSyncExternalStore } from 'react';
import { hubdb } from '../lib/hubdb.js';
import * as M from './model.js';

const EMPTY = { requests: [], staff: [], balances: {}, events: [], team: [], teamSpans: [], hidden: new Set(), me: { uid: '', role: '', name: '' }, ready: false, error: null, at: 0 };
let state = EMPTY;
const subs = new Set();
function set(patch) { state = { ...state, ...patch }; subs.forEach(fn => fn()); }
export function getState() { return state; }

function me() {
  const u = window.authUser || null;
  return { uid: (u && u.uid) || '', role: String((u && u.role) || '').toLowerCase(), name: (u && u.username) || '' };
}
const snapKey = () => 'hq-rtimeoff:' + (me().uid || 'none');
function readSnap() {
  try { const s = JSON.parse(localStorage.getItem(snapKey()) || 'null'); return s && s.v === 1 ? s : null; } catch (e) { return null; }
}
function writeSnap() {
  try { localStorage.setItem(snapKey(), JSON.stringify({ v: 1, requests: state.requests, staff: state.staff, balances: state.balances, events: state.events, at: state.at })); } catch (e) { /* storage full: next visit loads fresh */ }
}

async function loadStaff() {
  const rows = await hubdb().staff();
  return rows.map(x => ({ id: x.user_id, name: x.display_name || (x.email || '').split('@')[0] || 'Staff', active: !!x.active, role: String(x.role || '').toLowerCase() }));
}
async function loadRequests(staff, who) {
  const db = hubdb();
  const res = await db.client.from('hub_time_off_requests').select('id, status, data, created_at').order('created_at', { ascending: false });
  if (res.error) throw res.error;
  const out = (res.data || []).map(r => M.fromRow(r, staff)).filter(r => r.status);
  // Staff read only their own requests; everyone else's approved days come from hub_team_time_off (names and dates).
  if (!['admin', 'manager'].includes(who.role)) {
    try {
      const tk = M.todayKey();
      const tr = await db.client.rpc('hub_team_time_off', { p_from: M.addDays(tk, -35), p_to: M.addDays(tk, 360) });
      if (tr && !tr.error && Array.isArray(tr.data)) {
        const mine = new Set(out.map(r => r.id));
        tr.data.forEach(x => {
          if (x.kind !== 'off' || mine.has(x.ref) || (x.staff_id && x.staff_id === who.uid)) return;
          const dates = (x.dates || []).map(String);
          const s = staff.find(p => p.id === x.staff_id);
          out.push({ id: 'team-' + x.ref, teamOnly: true, staff_id: x.staff_id || '', employee: (s && s.name) || x.name || '', status: 'approved', dates, date: dates[0], hours: dates.length * 8, note: '' });
        });
      }
    } catch (e) { console.warn('Hero HQ: team time off unavailable', e); }
  }
  return out;
}
async function loadEvents() {
  const rows = await hubdb().list('hub_calendar_events');
  return rows.map(r => ({ id: r.id, title: r.title, date: r.date, type: r.type, note: r.note, scope: r.scope }));
}

let loading = null, again = false;
// Loads everything. Several calls while one runs collapse into one more run after it.
export function reload() {
  if (!window.authUser || !window.HubDB) return Promise.resolve();
  if (loading) { again = true; return loading; }
  loading = (async () => {
    const who = me();
    try {
      const staff = await loadStaff().catch(e => { console.warn('Hero HQ: staff list unavailable', e); return state.staff; });
      const [requests, balances, events] = await Promise.all([loadRequests(staff, who), hubdb().getMap('hub_time_off_balances'), loadEvents()]);
      set({ staff, requests, balances: balances || {}, events, me: who, ready: true, error: null, at: Date.now(), team: [], teamSpans: [] });
      writeSnap();
    } catch (e) {
      console.warn('Hero HQ: time off did not load', e);
      set({ error: e, ready: true, me: who });
    }
  })().finally(() => { loading = null; if (again) { again = false; reload(); } });
  return loading;
}

// Who is off over a stretch of days (the Team tab, "Also off" in the request sheet). Loads a generous window around
// what was asked, so paging months rarely waits. Falls back to the requests already loaded, filtered the same way.
const teamLoads = {};
export const teamCovered = (from, to) => state.teamSpans.some(s => s[0] <= from && s[1] >= to);
export function ensureTeam(from, to) {
  if (teamCovered(from, to)) return Promise.resolve();
  const a = M.addDays(from, -45), b = M.daysBetween(a, to) < 300 ? M.addDays(a, 300) : to, k = a + '|' + b, at = state.at;
  if (!teamLoads[k]) teamLoads[k] = (async () => {
    let rows = null;
    try {
      const res = await hubdb().client.rpc('hub_team_time_off', { p_from: a, p_to: b });
      if (res && !res.error && Array.isArray(res.data)) rows = res.data;
    } catch (e) { console.warn('Hero HQ: team time off (using loaded requests instead)', e); }
    if (at !== state.at) return; // the data changed while this loaded; the reload starts a fresh window
    if (!rows) rows = M.localTeamRows(state, a, b);
    // Names always come from the staff list, so a rename shows straight away.
    rows = rows.map(r => ({ ...r, name: r.kind === 'off' ? M.staffName(state, r.staff_id, r.name) || r.name : r.name }));
    set({ team: M.mergeTeam(state.team.flatMap(t => [{ ...t, dates: [...t.dates] }]).concat(rows)), teamSpans: state.teamSpans.concat([[a, b]]) });
  })().finally(() => { delete teamLoads[k]; });
  return teamLoads[k];
}

// Cancels wait out their Undo time hidden; this keeps the set the rules read (model.live).
export function hide(id, on) {
  const h = new Set(state.hidden);
  if (on) h.add(id); else h.delete(id);
  set({ hidden: h });
}
export function patchBalance(id, rec) { set({ balances: { ...state.balances, [id]: rec } }); }

let started = false;
function start() {
  if (started) return;
  started = true;
  const snap = readSnap();
  if (snap) set({ requests: snap.requests || [], staff: snap.staff || [], balances: snap.balances || {}, events: snap.events || [], at: snap.at || 0, me: me(), ready: true });
  let t = null;
  const soon = () => { clearTimeout(t); t = setTimeout(reload, 250); };
  const hook = () => {
    try { ['hub_time_off_requests', 'hub_time_off_balances', 'hub_calendar_events'].forEach(tb => hubdb().subscribe(tb, soon)); } catch (e) { started = false; return; }
    reload();
  };
  if (window.authUser) hook(); else { started = false; return; }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - state.at > 60000) reload(); });
  window.addEventListener('online', soon);
  window.addEventListener('hh-outbox-sent', soon);
}
// After sign-in (or a switch of user), start again with that person's data.
export function onAuth() {
  const who = me();
  if (who.uid && (who.uid !== state.me.uid || who.role !== state.me.role)) {
    if (state.me.uid && who.uid !== state.me.uid) set({ ...EMPTY, hidden: new Set() });
    if (!started) start(); else reload();
  }
}

export function useTimeOff() {
  const s = useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, getState);
  useEffect(() => { start(); }, []);
  return s;
}
