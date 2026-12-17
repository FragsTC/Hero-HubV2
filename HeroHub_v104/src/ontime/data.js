// Everything the On-Time page reads and writes. The rpcs and the CSV rules stay in js/ontime.js (window.hqOnTimeApi),
// the file the previous page used, and the check-in words (clock, meters, test mode on this device) stay in
// js/ontime-checkin.js (window.hqOnTime). This file only waits for them and turns their answers into what the page draws.
//
// Database (unchanged): hub_ontime_board, hub_ontime_settings(_set), hub_ontime_scorecard, hub_ontime_tech_month,
// hub_ontime_excuse / _unexcuse / _review, hub_ontime_first_jobs, hub_ontime_first_job_set, hub_ontime_geocode_set,
// hub_ontime_first_jobs_import, hub_ontime_test_job(_set), hub_ontime_clear_my_tests, hub_ontime_test_autocheck and the
// hub-geocode Edge Function. First jobs come from either ServiceMinder account (Durham and Cary) on the database side.
import { reload } from '../home/data/resource.js';

export const CHANGED = 'hq:ontime-changed';
export function say() { try { document.dispatchEvent(new CustomEvent(CHANGED)); } catch (e) { /* nothing listening */ } }

// js/ontime.js loads on first open (js/lazy.js). The page asks for it before its first read.
let loading = null;
export function api() {
  if (window.hqOnTimeApi) return Promise.resolve(window.hqOnTimeApi);
  if (!loading) {
    loading = (typeof window.hqNeed === 'function' ? window.hqNeed('ontime') : Promise.reject(new Error('no loader')))
      .then(() => { if (!window.hqOnTimeApi) throw new Error('On-Time did not load'); return window.hqOnTimeApi; })
      .catch(e => { loading = null; throw e; });
  }
  return loading;
}
// Runs one call and throws its error, so a resource shows it.
export async function ask(name, ...args) {
  const a = await api();
  const r = await a[name](...args);
  if (r && r.error) throw r.error;
  return r ? r.data : null;
}
// The same, for a save: answers { data, error } and never throws.
export async function save(name, ...args) {
  try { const a = await api(); return await a[name](...args); } catch (error) { return { data: null, error }; }
}

const OT = () => window.hqOnTime || {};
export const clock = t => (OT().clock ? OT().clock(t) : String(t || ''));
export const meters = n => (OT().meters ? OT().meters(n) : Math.round(n) + ' m');
export const testCfg = () => (OT().testCfg ? OT().testCfg() : {});
export const setTestCfg = c => { if (OT().setTestCfg) OT().setTestCfg(c); };

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const REPORT = [['office', 'Office'], ['first_job', 'First job'], ['none', 'No check-in']];
export const EXCUSES = [['weather', 'Weather day'], ['job_changed', 'First job canceled or moved'], ['appointment', 'Approved appointment'], ['gps_issue', 'GPS or app issue'], ['other', 'Other']];
export const EXCUSE_LABEL = Object.fromEntries(EXCUSES);
export const FINAL = { on_time: 'On time', late: 'Late', wrong_location: 'Wrong location', no_checkin: 'No check-in', review: 'Needs review', excused: 'Excused' };
export const RESULT = { on_time: 'On time', late: 'Late', wrong_location: 'Wrong location', low_accuracy: 'Low GPS', no_checkin: 'No check-in', needs_review: 'Needs review' };
export const REASONS = { time_off: 'Time off', holiday: 'Company holiday', day_off: 'No check-in this day', no_first_job: 'No first job this day', first_job_pending: 'First-job day', not_field: 'Not a field tech', not_staff: 'Not active' };
export const SRC = { serviceminder: 'ServiceMinder', csv: 'CSV', manual: 'Manual', test: 'Test' };
export const GEO = { ok: ['ok', 'Location OK'], manual: ['pri', 'Set by hand'], not_found: ['bad', 'Not found'], error: ['bad', 'Not found'], pending: ['warn', 'Finding location'] };
export const COLS = [['on_time', 'On time'], ['late', 'Late'], ['wrong_location', 'Wrong location'], ['no_checkin', 'No check-in'], ['review', 'Needs review'], ['excused', 'Excused']];

// ---------- dates (Eastern) ----------
const pad = n => String(n).padStart(2, '0');
export function nyToday() {
  try { const o = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(x => { o[x.type] = x.value; }); return o.year + '-' + o.month + '-' + o.day; }
  catch (e) { return new Date().toISOString().slice(0, 10); }
}
export function addDays(k, n) { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function dayName(k, long) { return new Date(k + 'T12:00:00').toLocaleDateString('en-US', long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' }); }
export const dow = k => new Date(k + 'T12:00:00').getDay();
export const monthOf = k => String(k || nyToday()).slice(0, 7) + '-01';
export function addMonths(k, n) { const d = new Date(monthOf(k) + 'T12:00:00'); d.setMonth(d.getMonth() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01'; }
export const monthName = k => new Date(monthOf(k) + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
export function niceWhen(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
export function errText(e) { return String((e && (e.message || e.error_description)) || e || '').replace(/^.*?:\s*(?=[A-Z])/, ''); }
export function loadError(e, what) {
  return /could not find the function|does not exist|schema cache/i.test(errText(e)) ? what + ' isn’t set up in the database yet.'
    : navigator.onLine === false ? 'You’re offline. It loads when you’re back online.' : 'Check your connection and try again.';
}
export function initials(n) { const p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
export const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');

// ---------- what a person's day says ----------
// tone: ok | bad | warn | idle | off | exc
export function autoLine(r) { return 'No check-in within an hour of the ' + clock(r.start_time) + ' start · Marked automatically'; }
export function settledLine(r) {
  if (!r) return '';
  if (r.excuse_reason) return 'Excused: ' + (EXCUSE_LABEL[r.excuse_reason] || 'Other') + (r.excuse_note ? ' · ' + r.excuse_note : '') + (r.excused_by_name ? ' · by ' + r.excused_by_name : '');
  if (r.review_result) return 'Set to ' + RESULT[r.review_result] + (r.review_note ? ' · ' + r.review_note : '') + (r.reviewed_by_name ? ' · by ' + r.reviewed_by_name : '');
  return '';
}
export function stateOf(p, board) {
  const r = p.day_row;
  if (r) {
    let tone = { on_time: 'ok', late: 'bad', wrong_location: 'bad', low_accuracy: 'warn', no_checkin: 'bad', needs_review: 'warn' }[r.result] || 'idle';
    let label = RESULT[r.result] || r.result;
    let line = r.result === 'no_checkin' ? 'Nothing by ' + clock(r.start_time)
      : [String(r.time_label || ''), r.target_label || '', r.distance_m != null ? meters(r.distance_m) + ' away' : ''].filter(Boolean).join(' · ');
    if (r.result === 'late') line += ' · ' + r.minutes_late + ' min late';
    if (r.result === 'low_accuracy') line += ' · GPS within ' + meters(r.accuracy_m);
    if (r.result === 'needs_review') line += (r.minutes_late ? ' · ' + r.minutes_late + ' min late' : '') + ' · address not found on the map';
    if (r.result === 'no_checkin' && r.source === 'manual') line = 'Nothing recorded · start ' + clock(r.start_time);
    if (r.result === 'no_checkin' && r.source === 'auto') line = autoLine(r);
    if (r.review_result) { tone = r.review_result === 'on_time' ? 'ok' : 'bad'; label = RESULT[r.review_result] + ', reviewed'; }
    if (r.excuse_reason) { tone = 'exc'; label = 'Excused'; }
    return { tone, label, line, addr: r.target_type === 'first_job' ? r.target_address : '', note: settledLine(r) };
  }
  if (!p.expected) return { tone: 'off', label: 'Not expected', line: REASONS[p.reason] || '' };
  const tg = p.target || {}, start = clock(board && board.start_time);
  if (tg.type === 'first_job') return { tone: 'idle', label: 'Not yet', line: 'No check-in yet · start ' + start + (p.reason === 'target_unknown' ? ' · address not found on the map' : ''), addr: tg.address || '' };
  return { tone: 'idle', label: 'Not yet', line: 'No check-in yet · start ' + start };
}
// A day's actions: Excuse (or Change / Remove excuse); Set result for a Needs Review or Low GPS day.
export function actionsFor(r, canNew) {
  const a = [];
  if (r && r.excuse_reason) a.push('change', 'unexcuse');
  else if ((r && r.final !== 'on_time') || canNew) a.push('excuse');
  if (r && !r.excuse_reason && (r.result === 'needs_review' || r.result === 'low_accuracy')) a.push(r.review_result ? 'rechange' : 'review');
  return a;
}
export function whatHappened(r) {
  if (!r) return 'Nothing recorded yet.';
  if (r.result === 'no_checkin') return r.source === 'manual' ? 'Nothing recorded (excused ahead or after the day).' : r.source === 'auto' ? 'No check-in within an hour of the start time (marked automatically). If they check in later that day, the check-in replaces it and an excuse stays.' : 'No check-in by the start time.';
  return 'Recorded: ' + (RESULT[r.result] || r.result) + (r.time_label ? ', ' + r.time_label : '') + (r.distance_m != null ? ', ' + meters(r.distance_m) + ' from the ' + String(r.target_label || 'office').toLowerCase() : '') + '.';
}
export function dayWords(b) {
  if (!b) return '';
  if (b.report_to === 'office') return 'Office by ' + clock(b.start_time);
  if (b.report_to === 'first_job') return 'First job by ' + clock(b.start_time);
  return 'No check-in day';
}
export function counts(board) {
  const c = { all: 0, ok: 0, bad: 0, warn: 0, idle: 0, off: 0, exc: 0 };
  ((board && board.people) || []).forEach(p => { if (p.is_test) return; const s = stateOf(p, board); c[s.tone]++; if (s.tone !== 'off') c.all++; });
  return c;
}
export function dayItem(r) {
  const tone = { on_time: 'ok', late: 'bad', wrong_location: 'bad', no_checkin: 'bad', review: 'warn', excused: 'pri' }[r.final] || '';
  const line = r.result === 'no_checkin' ? (r.source === 'manual' ? 'Nothing recorded' : r.source === 'auto' ? autoLine(r) : 'No check-in by ' + clock(r.start_time))
    : [r.time_label, r.target_label, r.distance_m != null ? meters(r.distance_m) + ' away' : '', r.minutes_late ? r.minutes_late + ' min late' : '', r.result === 'low_accuracy' ? 'GPS within ' + meters(r.accuracy_m) : ''].filter(Boolean).join(' · ');
  const orig = (r.excuse_reason || r.review_result) && r.result !== 'no_checkin' ? 'Recorded as ' + (RESULT[r.result] || r.result) : '';
  return { tone, title: FINAL[r.final] || r.result, line: line + (orig ? ' · ' + orig : '') };
}

// ---------- first jobs ----------
export const flagged = j => !!j && (j.geo_status === 'not_found' || j.geo_status === 'error');
export function nextJobDay(k, settings) {
  const rep = (settings || {}).report_to; if (!rep) return k;
  for (let i = 0; i < 7; i++) { const d = addDays(k, i); if (rep[dow(d)] === 'first_job') return d; }
  return k;
}

// ---------- the resources (src/home/data/resource.js) ----------
// One object per day / month, kept, so the cache can share them. keep:false: names and addresses never stay on the phone.
const made = new Map();
function res(key, load, extra) {
  if (!made.has(key)) made.set(key, Object.assign({ key, keep: false, events: [CHANGED], maxAge: 30000, load }, extra || {}));
  return made.get(key);
}
export const settingsRes = () => res('ontime:settings', () => ask('settings'));
export const boardRes = (day, test) => res('ontime:board:' + (day || 'today') + ':' + (test ? 1 : 0), () => ask('board', day, test));
export const scoreRes = month => res('ontime:score:' + (month || 'now'), () => ask('scorecard', month));
export const techRes = (uid, month) => res('ontime:tech:' + uid + ':' + month, () => ask('techMonth', uid, month));
export const testJobRes = () => res('ontime:testjob', () => ask('testJob'));
// First jobs: with no day, today (or tomorrow from noon), moved on to the next first-job day.
export const jobsRes = day => res('ontime:jobs:' + (day || 'auto'), async () => {
  let d = await ask('firstJobs', day || null);
  if (!day && d && d.report_to !== 'first_job') {
    const s = await ask('settings').catch(() => null), nd = nextJobDay(d.day, s);
    if (nd !== d.day) d = await ask('firstJobs', nd);
  }
  return d;
});
// After a save: everything the page shows reads again.
export function changed() { say(); }
export { reload };

// ---------- show test check-ins (kept on this device, same key as the previous page) ----------
const SHOW_TEST_KEY = 'hh-ontime-show-test';
export function showTest() { try { return localStorage.getItem(SHOW_TEST_KEY) === '1'; } catch (e) { return false; } }
export function setShowTest(on) { try { localStorage.setItem(SHOW_TEST_KEY, on ? '1' : '0'); } catch (e) { /* this visit only */ } }

// ---------- test mode places ----------
export const PRESETS = [['office', 'At the office'], ['away', '500 m away'], ['job', 'At the first job'], ['jobaway', '500 m from the job'], ['poor', 'Poor GPS'], ['custom', 'Custom']];
export function presetLoc(k, s, tj) {
  const lat = +s.office_lat, lng = +s.office_lng;
  if (k === 'job' || k === 'jobaway') {
    if (!tj || tj.lat == null) return { lat: null, lng: null, acc: 12, label: 'no test first job yet' };
    return k === 'job' ? { lat: +(+tj.lat + 0.0002).toFixed(6), lng: +tj.lng, acc: 12, label: 'at the test first job' } : { lat: +(+tj.lat + 0.0045).toFixed(6), lng: +tj.lng, acc: 12, label: '500 m from the test first job' };
  }
  if (k === 'office') return { lat: +(lat + 0.0002).toFixed(6), lng, acc: 12, label: 'at the office' };
  if (k === 'away') return { lat: +(lat + 0.0045).toFixed(6), lng, acc: 12, label: '500 m away' };
  if (k === 'poor') return { lat, lng, acc: 250, label: 'poor GPS (250 m)' };
  return null;
}
export const testDefaults = () => ({ on: false, date: nyToday(), time: '07:55', preset: 'office' });
export function saveTest(patch, settings, tj) {
  const c = Object.assign(testDefaults(), testCfg(), patch || {});
  const p = presetLoc(c.preset, settings || {}, tj);
  if (p) { c.lat = p.lat; c.lng = p.lng; c.acc = p.acc; c.label = p.label; } else c.label = 'custom location';
  setTestCfg(c);
  return c;
}
