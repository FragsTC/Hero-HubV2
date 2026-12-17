// Everything the Equipment page reads and writes. The rules stay where they were, in the legacy files the rest of
// the app also uses, so this page, Home, Start my day and the menu counts can never disagree:
//   js/app.js            the asset log (hub_asset_events) read with HubDB.getMap, so a save still waiting in the
//                        offline outbox shows straight away; assetBuildInventory, assetSaveEntry, window.assetData
//                        (add, edit, assign, maintenance), assetMaintenanceDueItems, assetOpenFile, fieldStaffList
//   js/field-tools.js    window.fdToolsData   check out / return, where a tool is kept, "with you today"
//   js/asset-trucks.js   window.assetTruckData the truck list and putting a tool on a truck
//   js/fieldops.js       window.foQrData      scanned-sticker check out / in and damage reports
//   js/equip-requests.js window.hqEquip       equipment requests (hub_equipment_requests and its rpcs)
//   js/supplies.js       window.hqSupplyData  supply levels (Consumable rows of the asset log)
//   js/asset-labels.js   window.HHLabels      tag numbers and the QR labels
//   js/asset-scan.js     window.HHScan        reading a QR label from the camera
//   js/field-data.js     window.HQField       icons, dates, the fleet
// The legacy code calls assetRenderAll after every load and save; this page counts those calls and draws again.
import { useEffect, useSyncExternalStore } from 'react';

export const F = () => window.HQField;
export const EQ = () => window.hqEquip;
export const SUP = () => window.hqSupplyData;
export const LABELS = () => window.HHLabels;

let ver = 0;
const subs = new Set();
export function bump() { ver++; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
let wired = false;
function wire() {
  if (wired) return; wired = true;
  const prev = window.assetRenderAll;
  if (typeof prev === 'function') {
    const w = function () { let r; try { r = prev.apply(this, arguments); } finally { bump(); } return r; };
    Object.keys(prev).forEach(k => { w[k] = prev[k]; });
    window.assetRenderAll = w;
  }
  try { if (EQ() && EQ().onChange) EQ().onChange(bump); } catch (e) { /* no requests module */ }
  try { if (F() && F().onChange) F().onChange(bump); } catch (e) { /* no fleet module */ }
}
export function useVersion() {
  wire();
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => ver);
}
// Starts the legacy live asset log (one load, then a reload whenever any asset record changes).
export function useLive(on) {
  useEffect(() => {
    if (!on) return;
    try { if (typeof window.assetStartLive === 'function') window.assetStartLive(); } catch (e) { /* tries again on the next open */ }
    try { if (EQ() && EQ().reload) EQ().reload(); } catch (e) { /* requests load on sign-in too */ }
  }, [on]);
}
export const loaded = () => window.assetLatestData != null;
// After a save: let the legacy views, Home and this page catch up.
export function changed() {
  try { if (typeof window.assetRenderAll === 'function') window.assetRenderAll(); } catch (e) { bump(); }
  try { if (window.hqShell && window.hqShell.refreshHome) window.hqShell.refreshHome(); } catch (e) { /* Home catches up */ }
}

// ---------- reading ----------
export const norm = v => String(v || '').trim().toLowerCase();
export const up = v => String(v || '').trim().toUpperCase();
export const today = () => (typeof window.assetToday === 'function' ? window.assetToday() : new Date().toISOString().split('T')[0]);
export function inventory() { try { return window.assetBuildInventory() || {}; } catch (e) { return {}; } }
// Every tool in use (not supplies, not retired), in tag order.
export function tools(inv) {
  return Object.values(inv || inventory()).filter(i => i.tag !== 'CONSUMABLE' && i.status !== 'Retired')
    .sort((a, b) => String(a.tag).localeCompare(String(b.tag), undefined, { numeric: true }));
}
export function entries() { try { return window.assetEntries() || []; } catch (e) { return []; } }
export function canManage() { try { return !!window.assetCanManageAssignments(); } catch (e) { return false; } }
export function me() { return window.authUser || {}; }
export function lastOf(item, types) { const h = (item && item.history) || []; for (let i = h.length - 1; i >= 0; i--) if (types.indexOf(h[i].type) >= 0) return h[i]; return null; }
export function isMe(name, sid) { const u = me(); return (!!sid && !!u.uid && sid === u.uid) || (!!name && norm(name) === norm(u.username)); }
export function withMe(i) { const co = lastOf(i, ['Check Out']); return isMe(i.employee, co && co.staff_id); }
export function keptAt(i) { try { return window.hqAssetLocation(i) || ''; } catch (e) { return ''; } }
export function itemIcon(i) { try { return F() ? F().itemIcon(i) : 'tool'; } catch (e) { return 'tool'; } }
export const clock = ts => (F() ? F().clock(ts) : new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
export const when = (d, ts, t) => (F() ? F().when(d, ts, t) : (d || ''));
export function shortDate(d) { return d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
export function first(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
export function shortName(n) { const p = String(n || '').trim().split(/\s+/); return p[0] + (p[1] ? ' ' + p[1].charAt(0) + '.' : ''); }
export const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : (ws || w + 's'));
export function errText(e) { return e && e.plain ? e.message : 'Couldn’t save: ' + String((e && (e.message || e.details)) || e || 'unknown error'); }
export function snack(msg, o) {
  if (typeof window.hhSnack === 'function') return window.hhSnack(msg, o || {});
  if (typeof window.pwShowToast === 'function') window.pwShowToast(msg, o && o.kind === 'error' ? 'red' : 'green');
  return null;
}

// The status of a tool, in the words the page uses, and its tone.
export const STATUS = {
  'Available': ['ok', 'Available'], 'Checked Out': ['warn', 'Checked out'], 'On Truck': ['pri', 'On a truck'],
  'Needs Repair': ['bad', 'Needs repair'], 'Retired': ['idle', 'Retired'], 'Unknown': ['idle', 'Unknown']
};
export const statusOf = s => STATUS[s] || ['pri', s || 'Unknown'];
// Kinds of tool for the filter, from the same icon rule the rest of the app uses.
export const GROUPS = [['washer', 'Pressure washers'], ['ladder', 'Ladders'], ['pole', 'Poles'], ['generator', 'Generators'], ['hose', 'Hoses'], ['squeegee', 'Squeegees'], ['gutter', 'Gutter'], ['harness', 'Safety'], ['tool', 'Other']];
export function group(i) { const g = itemIcon(i); return GROUPS.some(x => x[0] === g) ? g : 'tool'; }
export const CATEGORIES = ['Squeegee', 'Scrubber', 'Belt / BOAB', 'Ladder', 'Water Fed Pole', 'Pressure Washer', 'Gutter Cleaning', 'Gutter Guard', 'Drone', 'Truck / Vehicle', 'Safety Gear', 'Manual / Document', 'Other'];

// Who has a tool, or where it is, in one short line.
export function whereLine(i) {
  if (i.status === 'On Truck') return i.truck || 'A truck';
  if (i.status === 'Checked Out') return withMe(i) ? 'You' : (i.employee || 'Someone');
  if (i.status === 'Needs Repair') { const r = lastOf(i, ['Maintenance', 'Check In', 'Edit Asset']) || {}; return r.notes || i.condition || 'Needs repair'; }
  return keptAt(i) || 'Shop';
}
// Tools you have out (or out and broken).
export function mine(list) { return (list || tools()).filter(i => (i.status === 'Checked Out' || (i.status === 'Needs Repair' && i.employee)) && withMe(i)); }

// Staff for the pickers (managers): the legacy list, shared with Start my day.
let staffP = null;
export function loadStaff() {
  if (!staffP) staffP = Promise.resolve(typeof window.fieldStaffList === 'function' ? window.fieldStaffList() : []).then(r => r || []).catch(() => { staffP = null; return []; });
  return staffP;
}
// Pump logs and inspections for "Going on" (today's truck, trucks in the shop), read through HubDB.getMap.
export async function loadTrucks() {
  const H = window.HubDB;
  const [pm, im] = await Promise.all([
    H ? H.getMap('hub_pw_logs').catch(() => ({})) : {},
    H ? H.getMap('hub_truck_inspections').catch(() => ({})) : {},
    F() ? F().loadFleet().catch(() => null) : null
  ]);
  const pw = Object.values(pm || {}).filter(Boolean), insp = Object.values(im || {}).filter(Boolean);
  let list = [];
  try { list = F() ? F().trucks(insp).map(d => { const st = F().state(d.name, pw, insp); return { name: d.name, shop: !!(st && st.shop) }; }) : []; } catch (e) { list = []; }
  let todays = '';
  try { todays = window.fdToolsData ? window.fdToolsData.todaysTruck(pw) : ''; } catch (e) { todays = ''; }
  return { list, todays };
}
export function openFile(f) {
  if (!f) return;
  if (f.path && f.bucket && typeof window.assetOpenFile === 'function') return window.assetOpenFile(null, f.path);
  if (f.url) window.open(f.url, '_blank', 'noopener');
}
