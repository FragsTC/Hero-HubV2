// The single owner of a person's hub_user_prefs row.
//
// The row is one JSON object (`data`) that several features keep a key in: `dash` (desktop Home layout), `tiles`
// (At a glance tiles), the phone Home layout key. Each of those used to read the whole object and write it back on
// its own, so two saves close together could undo each other. Now every read and write goes through here: writes
// run one at a time, and each one re-reads the row first and changes only its own key.
//
// Legacy screens use window.hqPrefs (set at the bottom); React uses usePref() in src/shell/hooks.js.
import { hubdb } from './hubdb.js';

const TABLE = 'hub_user_prefs';
let uid = null, data = null, loading = null, queue = Promise.resolve();
const listeners = new Set();

function me() { return (window.authUser && window.authUser.uid) || null; }
function changed() { listeners.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
function forget() { uid = me(); data = null; loading = null; }

async function fetchRow() {
  const id = me();
  if (!id) return {};
  const res = await hubdb().client.from(TABLE).select('data').eq('user_id', id).maybeSingle();
  if (res.error) throw res.error;
  return (res.data && res.data.data) || {};
}
// Everything saved for the signed-in person. Read once, then kept; `fresh` reads it again (the legacy Home
// screens ask for fresh on every sign-in, as they always have, so a layout changed on another device shows up).
export async function all(fresh) {
  if (uid !== me()) forget();
  if (!uid) return {};
  if (data && !fresh) return data;
  // A fresh read that arrives while one is already on its way shares it, so sign-in costs one read, not three.
  if (!loading) {
    const forUid = uid;
    loading = fetchRow().then(d => { if (forUid === uid) { data = d; changed(); } return d; }).finally(() => { loading = null; });
  }
  return loading;
}
export async function get(key, fresh) { return (await all(fresh))[key]; }
// What is known right now without waiting (undefined until the first read finishes).
export function peek(key) { return uid === me() && data ? data[key] : undefined; }

// Saves one key (undefined or null removes it). Pass a function to change only part of a key: it gets what the
// server has now and returns what to save, so two features sharing a key never write over each other.
// Rejects if the save fails, so the caller can tell the person.
export function set(key, value) {
  const run = async () => {
    if (uid !== me()) forget();
    const id = uid;
    if (!id) throw new Error('Not signed in');
    const cur = Object.assign({}, await fetchRow());
    const next = typeof value === 'function' ? value(cur[key]) : value;
    if (next === undefined || next === null) delete cur[key]; else cur[key] = next;
    const res = await hubdb().client.from(TABLE).upsert({ user_id: id, data: cur, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (res.error) throw res.error;
    if (id === uid) { data = cur; changed(); }
    return cur;
  };
  const p = queue.then(run, run);
  queue = p.catch(() => null);
  return p;
}
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export const prefs = { all, get, peek, set, subscribe };
window.hqPrefs = prefs;
