// Checks against the real database, run from the status page (#/__shell) on a preview or a phone. Each one returns
// { label, ok, value }. They only read, except the preferences check, which saves one throwaway key and removes it.
import { hubdb, supabase } from './hubdb.js';
import { prefs } from './prefs.js';

const OUTBOX_TABLES = ['hub_pw_logs', 'hub_truck_inspections', 'hub_asset_events'];
const said = e => (e && (e.message || e.error_description || String(e))) || 'Unknown error';
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('No answer in ' + ms / 1000 + ' seconds')), ms))]);

async function session() {
  const r = await supabase().auth.getSession();
  if (r.error) throw r.error;
  const s = r.data && r.data.session;
  if (!s) return { ok: false, value: 'No session on this device' };
  const mins = Math.round((s.expires_at * 1000 - Date.now()) / 60000);
  const same = !window.authUser || window.authUser.uid === s.user.id;
  return { ok: same, value: same ? 'Active, renews in ' + mins + ' min' : 'Session and signed-in person do not match' };
}
async function prefsRoundTrip() {
  const stamp = Date.now();
  await prefs.set('_shellcheck', stamp);
  const back = await prefs.get('_shellcheck', true);
  const others = Object.keys(await prefs.all()).filter(k => k !== '_shellcheck');
  await prefs.set('_shellcheck', null);
  const gone = (await prefs.get('_shellcheck', true)) === undefined;
  return { ok: back === stamp && gone, value: back === stamp && gone ? 'Saved, read back, removed' + (others.length ? ' (kept ' + others.join(', ') + ')' : '') : 'Did not read back what was saved' };
}
async function outboxReads() {
  const H = hubdb(), parts = [];
  for (const t of OUTBOX_TABLES) parts.push(Object.keys(await H.getMap(t) || {}).length);
  return { ok: true, value: parts.join(' / ') + ' rows' };
}
function realtime() {
  const c = supabase(), rt = c.realtime;
  const chans = typeof c.getChannels === 'function' ? c.getChannels() : [];
  const joined = chans.filter(ch => ch.state === 'joined').length;
  const up = !!(rt && typeof rt.isConnected === 'function' && rt.isConnected());
  return { ok: up && joined > 0, value: up ? joined + ' of ' + chans.length + ' channels live' : 'Not connected' };
}
function outboxQueue() {
  const O = window.HQOutbox;
  if (!O) return { ok: false, value: 'Outbox not loaded' };
  const n = O.count();
  return { ok: true, value: n ? n + ' waiting to send' : 'Nothing waiting' };
}
async function worker() {
  if (!('serviceWorker' in navigator)) return { ok: false, value: 'Not supported here' };
  const r = await navigator.serviceWorker.getRegistration();
  if (!r) return { ok: false, value: 'Not registered' };
  const ctl = !!navigator.serviceWorker.controller;
  return { ok: ctl && !r.waiting, value: (ctl ? 'In control' : 'Installed, takes over on next open') + (r.waiting ? ', an update is waiting' : '') };
}
function installed() {
  const yes = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  return { ok: true, value: yes ? 'Opened from the Home Screen' : 'Opened in a browser tab' };
}

const CHECKS = [
  ['Network', () => ({ ok: navigator.onLine, value: navigator.onLine ? 'Online' : 'Offline' })],
  ['Session', session],
  ['Save a preference', prefsRoundTrip],
  ['Start My Day, inspections, tool scans', outboxReads],
  ['Live updates', realtime],
  ['Offline outbox queue', outboxQueue],
  ['Service worker', worker],
  ['Installed', installed]
];
export async function runLiveChecks(onRow) {
  const out = [];
  for (const [label, fn] of CHECKS) {
    let row;
    try { row = Object.assign({ label }, await within(Promise.resolve().then(fn), 12000)); }
    catch (e) { row = { label, ok: false, value: said(e) }; }
    out.push(row);
    if (onRow) onRow(out.slice());
  }
  return out;
}
