// Everything the Trucks page reads and writes. The rules stay where they were, in the legacy files the rest of the app
// also uses, so this page and Home, the menu counts and Start my day can never disagree:
//   js/field-data.js    window.HQField   the fleet (hub_content truck.fleet), a truck's state, readings, dates
//   js/truck-repairs.js window.HQRepairs repairs from failed checks (hub_truck_repairs), its detail dialog
//   js/truck-maint.js   window.HQMaint   the maintenance schedule (hub_truck_maintenance), its dialogs
//   js/today.js         window.hqTruckWeek  this week's Monday rule (Done Mon / Late / Failed / Missed / Due)
//   js/app.js           TRUCK_CHECKS, truckInspectionOutcome, truckSaveInspection (the save, through the offline outbox)
// Inspections and PW hours are read with HubDB.getMap, so an inspection saved with no signal (still waiting in the
// outbox) shows straight away.
import { useEffect, useSyncExternalStore } from 'react';
import { hubdb } from '../lib/hubdb.js';

export const F = () => window.HQField;
export const R = () => window.HQRepairs;
export const MT = () => window.HQMaint;
export const CHANGED = 'hq:trucks-changed';

export function say(detail) { try { document.dispatchEvent(new CustomEvent(CHANGED, { detail: detail || {} })); } catch (e) { /* nothing listening */ } }

// Inspections, PW hours, and the legacy modules' own data loaded alongside.
export const trucksRes = {
  key: 'trucks-page', tables: ['hub_truck_inspections', 'hub_pw_logs'], events: [CHANGED, 'hh-outbox-changed'], keep: false, maxAge: 30000,
  async load() {
    const H = hubdb();
    const [im, pm] = await Promise.all([
      H.getMap('hub_truck_inspections'),
      H.getMap('hub_pw_logs').catch(() => ({})),
      F() ? F().loadFleet().catch(() => null) : null,
      R() ? R().load().catch(() => null) : null,
      MT() ? MT().load().catch(() => null) : null
    ]);
    const insp = Object.values(im || {}).filter(Boolean).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const pw = Object.values(pm || {}).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    // The legacy page kept its list in truckRows; "your truck" on Equipment and Start my day still reads it.
    try { window.truckRows = insp.slice(); } catch (e) { /* not there */ }
    return { insp, pw };
  }
};

// The legacy modules keep their own data (fleet, repairs, maintenance, the checklist) and say when it changes. One
// counter that moves on any of those, so the page draws again.
let ver = 0;
const subs = new Set();
function bump() { ver++; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
let wired = false;
function wire() {
  if (wired) return; wired = true;
  try { if (F()) F().onChange(bump); } catch (e) { /* no fleet module */ }
  try { if (R()) R().onChange(bump); } catch (e) { /* no repairs module */ }
  try { if (MT()) MT().onChange(bump); } catch (e) { /* no maintenance module */ }
  // js/truck-checklist.js calls this after an admin saves the checklist (and when it first loads it).
  const prev = window.hqOnChecklistChange;
  window.hqOnChecklistChange = function () { if (prev) try { prev.apply(this, arguments); } catch (e) { /* legacy page off */ } bump(); };
}
export function useLegacyVersion() {
  useEffect(wire, []);
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => ver);
}
export { bump as legacyChanged };

// ---------- small helpers ----------
export const norm = v => String(v || '').trim().toLowerCase();
export const tag = v => String(v || '').trim().toUpperCase();
export const today = () => (typeof window.assetToday === 'function' ? window.assetToday() : new Date().toISOString().split('T')[0]);
export const checks = () => (Array.isArray(window.TRUCK_CHECKS) ? window.TRUCK_CHECKS : []);
export const checkName = l => (typeof window.hqCheckName === 'function' ? window.hqCheckName(l) : String(l == null ? '' : l));
export const checkHint = l => (typeof window.hqCheckHint === 'function' ? window.hqCheckHint(l) : '');
export function num(v) { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : NaN; }
export const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
export function first(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
export function shortName(name) { const p = String(name || '').trim().split(/\s+/); return p[0] + (p[1] ? ' ' + p[1].charAt(0) + '.' : ''); }
export function errText(e) { return String((e && (e.message || e.details)) || e || 'unknown error'); }

// This week's status per truck by the dashboard's rule (window.hqTruckWeek in js/today.js), keyed by lower-case name.
export function weekRows(list, insp, pw) {
  const out = {}, W = window.hqTruckWeek;
  if (W && W.compute) W.compute(list.map(d => ({ name: d.name, active: d.active })), insp, pw, today()).forEach(r => { out[norm(r.truck)] = r; });
  return out;
}
export const inspectedThisWeek = wk => !!wk && (wk.key === 'done' || wk.key === 'late' || wk.key === 'failed');
export function weekSummary(wks, listLen) {
  const rows = Object.keys(wks).map(k => wks[k]);
  if (window.hqTruckWeek && window.hqTruckWeek.summary && rows.length) return window.hqTruckWeek.summary(rows);
  return { done: rows.filter(inspectedThisWeek).length, need: listLen };
}

// A truck's status line on the fleet list, the same wording the legacy page used.
// tone: ok | bad | warn | pri | idle
export function truckStatus(st, wk) {
  if (st.oos) return { tone: 'bad', text: 'Out of service' };
  if (st.inactive) return { tone: 'bad', text: 'In the shop' };
  if (wk && wk.key === 'done') return { tone: 'ok', text: 'Inspected Mon' };
  if (wk && wk.key === 'late') return { tone: 'ok', text: wk.label.replace('Late, ', 'Inspected ') };
  if (wk && wk.key === 'failed') return { tone: 'warn', text: 'Needs review' };
  if (wk && wk.key === 'missed') return { tone: 'bad', text: 'Missed Monday' };
  if (wk && wk.key === 'due') return { tone: 'warn', text: 'Due today' };
  if (wk && wk.key === 'idle') return { tone: 'idle', text: 'Not due' };
  return { tone: 'idle', text: 'Not yet this week' };
}

// Unanswered checks are saved as not passed; a must-pass one grounds the truck (truckInspectionOutcome in app.js).
export function outcomeOf(ck, notes) {
  const passed = checks().filter(c => ck[c.label] === 'pass').map(c => c.label);
  return typeof window.truckInspectionOutcome === 'function' ? window.truckInspectionOutcome(passed, notes)
    : { checks: passed, failedItems: [], groundingFailed: [], grounded: false, status: 'Complete' };
}

// ---------- saving an inspection ----------
// Photos go up first (to hub-asset-uploads; the outbox keeps them on the phone with no signal), then the record goes
// through truckSaveInspection, which applies the must-pass rule, writes the Maintenance entry for failures and (via
// js/truck-repairs.js) opens a repair per failed check. With no signal the outbox queues all of it.
export async function uploadPhotos(id, truck, photos, ck) {
  const out = {}, base = String(tag(truck) || 'TRUCK').replace(/[^A-Za-z0-9_-]+/g, '-') + '/insp-' + id + '/';
  const safe = n => (typeof window.assetSafeName === 'function' ? window.assetSafeName(n) : String(n).replace(/[^\w.-]+/g, '-'));
  for (const l of Object.keys(photos)) {
    if (ck[l] !== 'issue') continue;
    const list = photos[l] || [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i], path = base + Date.now() + '-' + i + '-' + safe(f.name || 'photo.jpg');
      const saved = await hubdb().upload('hub-asset-uploads', path, f);
      (out[l] = out[l] || []).push({ name: f.name || 'photo', type: f.type || '', size: f.size || 0, bucket: 'hub-asset-uploads', path: saved, uploadedAt: Date.now() });
    }
  }
  return out;
}
export async function saveInspection(rec) {
  if (typeof window.truckSaveInspection !== 'function') throw new Error('the inspection save is not loaded');
  const saved = await window.truckSaveInspection(rec);
  try { if (typeof window.truckOutcomeToast === 'function') window.truckOutcomeToast(saved); } catch (e) { /* the list still shows it */ }
  return saved;
}
export function newId() { const H = hubdb(); return typeof H.newId === 'function' ? H.newId() : 'ti-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function fileUrl(bucket, path) {
  const H = window.HubDB;
  if (!H || typeof H.fileUrl !== 'function' || !path) return Promise.resolve('');
  return Promise.resolve(H.fileUrl(bucket || 'hub-asset-uploads', path)).catch(() => '');
}

// ---------- maintenance wording (same as js/truck-maint.js, which keeps these inside) ----------
const SOON_DAYS = 14, SOON_MILES = 500;
function mnum(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s$]/g, '')); return isFinite(n) ? n : NaN; }
export function pos(v) { const n = mnum(v); return isFinite(n) && n > 0 ? n : null; }
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
export const miles = n => Math.round(n).toLocaleString('en-US');
export const longDate = d => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
export function every(r) {
  if (r.kind === 'date') return pos(r.everyMonths) ? (pos(r.everyMonths) === 12 ? 'Yearly' : 'Every ' + pos(r.everyMonths) + ' months') + ', by date' : 'By date';
  const p = [];
  if (pos(r.everyMiles)) p.push(miles(pos(r.everyMiles)) + ' mi');
  if (pos(r.everyMonths)) p.push(pos(r.everyMonths) === 12 ? '12 months' : plural(pos(r.everyMonths), 'month'));
  return p.length ? 'Every ' + p.join(' or ') : 'No schedule';
}
export function lastText(r) {
  if (!isDate(r.lastDate) && !pos(r.lastMiles)) return 'Not logged';
  const sd = F() ? F().shortDate(r.lastDate) : r.lastDate;
  return [isDate(r.lastDate) ? sd + (r.lastDate.slice(0, 4) !== today().slice(0, 4) ? ', ' + r.lastDate.slice(0, 4) : '') : '', pos(r.lastMiles) ? miles(pos(r.lastMiles)) + ' mi' : ''].filter(Boolean).join(', ');
}
export function dueText(s) {
  const p = [];
  if (s.dueDate) p.push(longDate(s.dueDate));
  if (s.dueMiles != null) p.push(miles(s.dueMiles) + ' mi');
  return p.join(' or ') || '\u2014';
}
export function leftText(s) {
  const p = []; let d = s.daysLeft, m = s.milesLeft;
  if (s.state === 'overdue') { if (d != null && d >= 0) d = null; if (m != null && m > 0) m = null; }
  else if (s.state === 'soon') { if (d != null && d > SOON_DAYS) d = null; if (m != null && m > SOON_MILES) m = null; }
  if (d != null) p.push(d < 0 ? plural(-d, 'day') + ' late' : d === 0 ? 'due today' : 'in ' + plural(d, 'day'));
  if (m != null) p.push(m <= 0 ? miles(-m) + ' mi over' : miles(m) + ' mi to go');
  return p.join(', ');
}
export const MT_STATE = { overdue: ['bad', 'Overdue'], soon: ['warn', 'Due soon'], ok: ['ok', 'OK'], none: ['idle', 'Not set'] };
export function curSub(cur, mgr) {
  if (!cur) return mgr ? 'Set it here, or it comes from the next inspection or Start my day.' : 'It comes from the next inspection or Start my day.';
  return (cur.src === 'inspection' ? 'From an inspection' : cur.src === 'start' ? 'From Start my day' : cur.src === 'manual' ? 'Set by ' + (cur.who || 'a manager') : 'At the last ' + String(cur.who || 'service').toLowerCase()) +
    (cur.date ? ', ' + (F() ? F().when(cur.date) : cur.date) : '');
}
// Every truck the maintenance card offers: the fleet, plus any truck that only shows up on a due item.
export function maintTrucks(insp, attn) {
  const seen = {}, out = [];
  const add = n => { if (n && !seen[tag(n)]) { seen[tag(n)] = 1; out.push(n); } };
  (F() ? F().trucks(insp) : []).forEach(t => add(t.name));
  (attn || []).forEach(x => add(x.r.truck));
  return out;
}
