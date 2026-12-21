// Loads and changes the Hero Club member list through the database functions in
// docs/migrations/20261221200000_hero_club_members.sql (managers and admins only). One small store the page reads.
import { hubdb } from '../lib/hubdb.js';
import { build } from './model.js';

let state = { status: 'idle', list: [], at: 0 };
const subs = new Set();
const set = next => { state = Object.assign({}, state, next); subs.forEach(fn => fn()); };
export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const snapshot = () => state;

// 'off' means the database part is not there yet, which is a setup step, not a fault.
function reason(error) {
  const msg = String((error && (error.message || error.code)) || error || '') + ' ' + ((error && error.code) || '');
  if (/PGRST202|could not find the function|does not exist|isn.t available in the demo|not available/i.test(msg)) return 'off';
  if (/for managers|only managers/i.test(msg)) return 'role';
  return 'error';
}
// The database's own sentence ("That customer is already on the member list.") is written for the person.
const say = e => String((e && e.message) || e || 'Something went wrong').replace(/^.*?:\s*(?=[A-Z])/, '');

async function rpc(name, args) {
  const res = await hubdb().client.rpc(name, args);
  if (res && res.error) { const e = new Error(res.error.message || 'Could not reach Hero HQ'); e.kind = reason(res.error); throw e; }
  return res ? res.data : null;
}

let loading = null;
export function load(force) {
  if (state.status === 'ready' && !force) return Promise.resolve(state.list);
  if (loading) return loading;
  if (state.status !== 'ready') set({ status: 'loading' });
  loading = rpc('hero_club_members_list')
    .then(rows => { set({ status: 'ready', list: build(rows), at: Date.now() }); return state.list; })
    .catch(e => {
      const kind = e.kind || reason(e);
      if (kind === 'error') console.warn('Hero HQ: the member list could not load', e);
      if (state.status !== 'ready') set({ status: kind });
      throw e;
    })
    .finally(() => { loading = null; });
  return loading;
}

// Every change saves, then reads the list again: visits and customer matches come from the database, not from here.
export async function save(id, fields) {
  try { const row = await rpc('hero_club_member_save', { p_id: id || null, p: fields }); await load(true).catch(() => {}); return row; }
  catch (e) { throw new Error(say(e)); }
}
export async function remove(id) {
  try { await rpc('hero_club_member_delete', { p_id: id }); await load(true).catch(() => {}); }
  catch (e) { throw new Error(say(e)); }
}
export async function searchCustomers(q) {
  if (String(q || '').trim().length < 3) return [];
  try { return (await rpc('hero_club_customer_search', { p_q: q })) || []; }
  catch (e) { throw new Error(say(e)); }
}
