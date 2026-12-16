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

// A number the legacy Home still works out and writes into its (now hidden) markup, e.g. announcements to read.
export function useLegacyCount(id) {
  const read = () => { const el = document.getElementById(id); const n = el ? parseInt(String(el.textContent || '').replace(/[^\d-]/g, ''), 10) : NaN; return isNaN(n) ? null : n; };
  const [n, setN] = useState(read);
  useEffect(() => {
    const el = document.getElementById(id); if (!el) return undefined;
    const mo = new MutationObserver(() => setN(read()));
    mo.observe(el, { childList: true, characterData: true, subtree: true });
    setN(read());
    return () => mo.disconnect();
  }, [id]);
  return n;
}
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
    try { wxVal = p ? { model: window.hqWeatherCard.model(p), sub: window.hqWeatherCard.sub(p, cur.offline), offline: !!cur.offline } : null; } catch (e) { wxVal = null; }
  }
  return wxVal;
}
export function useWeather() { return useSyncExternalStore(subWeather, readWeather); }
