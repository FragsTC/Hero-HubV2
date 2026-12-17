// The few places the React Home still leans on the legacy app. Each one is a bridge to remove when its screen moves.
import { useEffect, useState, useSyncExternalStore } from 'react';

// Opens a legacy screen the way the old dashboard did, then runs `then` once it is showing.
export function go(screen, then) {
  try { if (typeof window.hubSwitchTab === 'function') window.hubSwitchTab('operations'); } catch (e) { /* older builds */ }
  setTimeout(() => {
    if (typeof window.goTo === 'function') window.goTo(screen);
    if (then) setTimeout(() => { try { then(); } catch (e) { /* the screen is open either way */ } }, 250);
  }, 120);
}
// The app's own snack bar: snack('Saved'), snack('Could not save', { kind: 'error' }), snack('Done', { action: 'Undo', onAction }).
export function snack(msg, o) {
  if (typeof window.hhSnack === 'function') return window.hhSnack(msg, o || {});
  if (typeof window.pwShowToast === 'function') window.pwShowToast(msg);
  return null;
}
// js/today.js works out trucks, inspections, tools and who is off once for the whole app (window.hqTodayData) and
// says so with hq:today. It reads pump logs and inspections through HubDB.getMap, so saves still in the outbox count.
function subToday(fn) { document.addEventListener('hq:today', fn); return () => document.removeEventListener('hq:today', fn); }
export function useToday() { return useSyncExternalStore(subToday, () => window.hqTodayData || null); }

// Announcement counts (js/preload.js works them out): { unread, urgent, ack }. ack = posts that still need this
// person's acknowledgement. The 'hq:ann-count' event fires whenever one of the three changes.
const NO_COUNTS = { unread: 0, urgent: 0, ack: 0 };
let annSnap = NO_COUNTS;
function readAnn() {
  let c = null;
  try { c = typeof window.hhAnnCounts === 'function' ? window.hhAnnCounts() : null; } catch (e) { c = null; }
  if (!c) return annSnap;
  if (c.unread !== annSnap.unread || c.urgent !== annSnap.urgent || c.ack !== annSnap.ack) annSnap = { unread: c.unread || 0, urgent: c.urgent || 0, ack: c.ack || 0 };
  return annSnap;
}
function subAnn(fn) { document.addEventListener('hq:ann-count', fn); return () => document.removeEventListener('hq:ann-count', fn); }
export function useAnnCounts() { return useSyncExternalStore(subAnn, readAnn); }
// True while the Home screen is the one showing. Widgets stop animating and refreshing when it is not.
export function useHomeVisible() {
  const read = () => { const h = document.getElementById('home'); return !!h && h.style.display !== 'none' && document.visibilityState === 'visible'; };
  const [v, setV] = useState(read);
  useEffect(() => {
    const h = document.getElementById('home'), up = () => setV(read());
    const mo = new MutationObserver(up);
    if (h) mo.observe(h, { attributes: true, attributeFilter: ['style', 'class'] });
    document.addEventListener('visibilitychange', up);
    up();
    return () => { mo.disconnect(); document.removeEventListener('visibilitychange', up); };
  }, []);
  return v;
}

// The forecast the legacy weather code last fetched (it keeps fetching and caching it; Home only draws it).
// { p, offline } where p is the saved payload, or null before the first forecast arrives.
function subWeather(fn) { document.addEventListener('hq:weather', fn); return () => document.removeEventListener('hq:weather', fn); }
let wxKey = '', wxVal = null;
function readWeather() {
  let cur = null;
  try { cur = window.hqWeatherCard ? window.hqWeatherCard.current() : null; } catch (e) { cur = null; }
  const p = cur && cur.p, key = p ? String(p.savedAt || '') + '|' + (cur.offline ? 1 : 0) + '|' + Math.floor(Date.now() / 600000) : '';
  if (key !== wxKey) {
    wxKey = key;
    try { wxVal = p ? { model: window.hqWeatherCard.model(p), sub: window.hqWeatherCard.sub(p, cur.offline), offline: !!cur.offline, humidity: Math.round(Number((p.current || {}).relative_humidity_2m)) } : null; } catch (e) { wxVal = null; }
  }
  return wxVal;
}
export function useWeather() { return useSyncExternalStore(subWeather, readWeather); }

// The service areas the weather card can switch between. Picking one uses the same per-device setting as the
// weather settings sheet (a saved place), so the legacy weather code keeps fetching and caching as before.
export const WX_PLACES = [
  { id: 'Durham', lat: 35.994, lon: -78.8986 }, { id: 'Chapel Hill', lat: 35.9132, lon: -79.0558 },
  { id: 'Cary', lat: 35.7915, lon: -78.7811 }, { id: 'Raleigh', lat: 35.7796, lon: -78.6382 }
];
const WX_CACHE = 'wh-ops-weather-cache', wxStash = id => 'hq-rhome-wx:' + id;
// Switch the forecast to another place. The forecast on screen is put aside under its own place first, and the last
// forecast saved for the new place (if there is one) is shown straight away, so switching also works with no signal.
export function setWeatherPlace(place) {
  try {
    const cur = JSON.parse(localStorage.getItem(WX_CACHE) || 'null');
    const from = cur && String(cur.locationLabel || '').split(',')[0].trim();
    if (cur && WX_PLACES.some(x => x.id === from)) localStorage.setItem(wxStash(from), JSON.stringify(cur));
    const kept = localStorage.getItem(wxStash(place.id));
    if (!kept && navigator.onLine === false) { snack('No signal, and no forecast saved for ' + place.id + ' on this device yet.'); return Promise.resolve(false); }
    const c = { lat: place.lat, lon: place.lon, label: place.id + ', NC', manual: true, savedAt: Date.now() };
    localStorage.setItem('wh-ops-weather-manual-coords', JSON.stringify(c));
    localStorage.setItem('wh-ops-weather-location-label', JSON.stringify({ lat: c.lat, lon: c.lon, label: c.label, savedAt: Date.now() }));
    // With nothing saved for the new place the forecast on screen stays until the new one arrives.
    if (kept) { localStorage.setItem(WX_CACHE, kept); window.hqWeatherCard.paint(JSON.parse(kept), navigator.onLine === false); }
  } catch (e) { /* storage is full or blocked: the fetch below still runs */ }
  if (typeof window.hh541LoadOperationsWeather !== 'function') return Promise.resolve(false);
  return Promise.resolve(window.hh541LoadOperationsWeather(true, false, true)).catch(() => false);
}

// Approve a time off request with the Time Off screen's own code (same rules, same notification, same Undo bar).
// Resolves true when that code was there to run.
export async function approveTimeOff(id) {
  if (typeof window.approveReq !== 'function') return false;
  try { if (typeof window.loadRequests === 'function') await window.loadRequests(); } catch (e) { /* approveReq reports what it cannot do */ }
  await window.approveReq(id);
  return true;
}
