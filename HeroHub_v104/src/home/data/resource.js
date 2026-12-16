// One small cache for everything Home reads. Each widget asks for a resource by key; widgets that ask for the same key
// share one request. A resource reloads when another screen says Home changed (hq:home-refresh), when one of its
// tables changes (HubDB.subscribe, the same live channels the legacy screens use), when the app comes back to the
// front, and when the signal returns. The last good answer is kept on the device so Home opens with something to show
// in a dead zone. Pass keep:false for anything that must never be stored on the phone (job totals, customer details).
import { useEffect, useSyncExternalStore } from 'react';
import { on, HOME_REFRESH } from '../../lib/events.js';
import { hubdb, hubdbReady } from '../../lib/hubdb.js';
import { getUser, subscribe as subscribeAuth } from '../../lib/auth-store.js';

const EMPTY = Object.freeze({ data: undefined, error: null, loading: false, at: 0, fromDevice: false });
const entries = new Map();
const tableStops = new Map();
let owner = null;

function uid() { const u = getUser(); return (u && u.uid) || ''; }
function snapKey(key) { return 'hq-rhome:' + uid() + ':' + key; }
function readSnap(key) {
  try { const s = JSON.parse(localStorage.getItem(snapKey(key)) || 'null'); return s && s.at ? s : null; } catch (e) { return null; }
}
function writeSnap(key, data) {
  try { localStorage.setItem(snapKey(key), JSON.stringify({ at: Date.now(), data })); } catch (e) { /* storage full or off */ }
}
function set(e, patch) { e.state = Object.assign({}, e.state, patch); e.subs.forEach(fn => { try { fn(); } catch (x) { /* keep going */ } }); }

function entryFor(res) {
  let e = entries.get(res.key);
  if (!e) {
    e = { res, state: EMPTY, subs: new Set(), promise: null, timer: null };
    entries.set(res.key, e);
    if (res.keep !== false) { const s = readSnap(res.key); if (s) e.state = Object.assign({}, EMPTY, { data: s.data, at: s.at, fromDevice: true }); }
  }
  return e;
}
function follow(res) {
  (res.tables || []).forEach(table => {
    if (tableStops.has(table) || !hubdbReady()) return;
    // Only tables in the realtime publication can be followed (HubDB.isLive); the rest rely on the other refreshes.
    if (typeof hubdb().isLive === 'function' && !hubdb().isLive(table)) return;
    try {
      tableStops.set(table, hubdb().subscribe(table, () => {
        entries.forEach(e => { if ((e.res.tables || []).indexOf(table) >= 0 && e.subs.size) soon(e); });
      }));
    } catch (x) { /* live updates are a bonus; the other refresh paths still run */ }
  });
  // DOM events a legacy screen sends when it changes this data (e.g. hq:checks-changed).
  (res.events || []).forEach(name => {
    if (tableStops.has('event:' + name)) return;
    tableStops.set('event:' + name, on(name, () => {
      entries.forEach(e => { if ((e.res.events || []).indexOf(name) >= 0 && e.subs.size) soon(e, 300); });
    }));
  });
}
function soon(e, ms) { clearTimeout(e.timer); e.timer = setTimeout(() => reload(e.res), ms == null ? 600 : ms); }

export function reload(res) {
  const e = entryFor(res);
  if (e.promise) return e.promise;
  if (!uid()) return Promise.resolve();
  const who = uid();
  set(e, { loading: true });
  e.promise = Promise.resolve().then(() => res.load(getUser(), e.state.data)).then(data => {
    if (who !== uid()) return;
    set(e, { data, error: null, loading: false, at: Date.now(), fromDevice: false });
    if (res.keep !== false) writeSnap(res.key, data);
  }).catch(error => {
    if (who !== uid()) return;
    // Keep what is on screen; the widget shows a small "couldn't refresh" note instead of going blank.
    set(e, { error, loading: false });
  }).finally(() => { e.promise = null; });
  return e.promise;
}
// Changes what a widget shows straight away (after a tap), before the server answers.
export function mutate(res, fn) {
  const e = entryFor(res);
  if (e.state.data === undefined) return;
  set(e, { data: fn(e.state.data) });
}
export function refreshAll(maxAgeMs) {
  entries.forEach(e => { if (e.subs.size && (!maxAgeMs || Date.now() - e.state.at > maxAgeMs)) reload(e.res); });
}

let wired = false;
function wire() {
  if (wired) return; wired = true;
  owner = uid();
  on(HOME_REFRESH, () => refreshAll());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshAll(30000); });
  window.addEventListener('online', () => refreshAll());
  // The offline outbox queued or sent something: anything built on its tables is read again.
  try { if (window.HQOutbox && window.HQOutbox.onChange) window.HQOutbox.onChange(() => document.dispatchEvent(new CustomEvent('hh-outbox-changed'))); } catch (e) { /* no outbox in this build */ }
  setInterval(() => { if (document.visibilityState === 'visible') refreshAll(180000); }, 60000);
  // Someone else signed in on this device: drop what the last person saw.
  subscribeAuth(() => {
    if (uid() === owner) return;
    owner = uid();
    entries.forEach(e => { clearTimeout(e.timer); e.state = EMPTY; });
    entries.forEach(e => {
      if (e.res.keep !== false) { const s = readSnap(e.res.key); if (s) e.state = Object.assign({}, EMPTY, { data: s.data, at: s.at, fromDevice: true }); }
      e.subs.forEach(fn => fn());
      if (e.subs.size && owner) reload(e.res);
    });
  });
}

// const { data, error, loading, fromDevice, reload } = useResource(checksOut);  Pass null to read nothing.
export function useResource(res) {
  const e = res ? entryFor(res) : null;
  const state = useSyncExternalStore(
    fn => { if (!e) return () => {}; e.subs.add(fn); return () => e.subs.delete(fn); },
    () => (e ? e.state : EMPTY)
  );
  useEffect(() => {
    if (!res) return;
    wire(); follow(res);
    const cur = entryFor(res).state;
    if (!cur.at || cur.fromDevice || Date.now() - cur.at > (res.maxAge || 60000)) reload(res);
  }, [res]);
  return Object.assign({}, state, { reload: () => (res ? reload(res) : Promise.resolve()) });
}
