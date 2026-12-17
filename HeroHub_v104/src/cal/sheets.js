// Which Calendar sheet is open. The event form and the weather call used to be legacy dialogs (js/timeoff.js
// addCompanyEvent, js/weather-days.js callWeatherDay); on the React Calendar they open these sheets instead, and the
// legacy files keep the rules and the saves (window.hqEventData, window.hqWeatherData).
import { useSyncExternalStore } from 'react';

let state = { ev: { open: false, n: 0, opts: {} }, wx: { open: false, n: 0 } };
const subs = new Set();
const set = next => { state = Object.assign({}, state, next); subs.forEach(f => f()); };
const subscribe = f => { subs.add(f); return () => subs.delete(f); };

export const useSheets = () => useSyncExternalStore(subscribe, () => state);
// opts: { date, start } prefill a new event; { id } edits that one.
export function openEvent(opts) { set({ ev: { open: true, n: state.ev.n + 1, opts: opts || {} } }); }
export function closeEvent() { set({ ev: Object.assign({}, state.ev, { open: false }) }); }
export function openWeather() { set({ wx: { open: true, n: state.wx.n + 1 } }); }
export function closeWeather() { set({ wx: Object.assign({}, state.wx, { open: false }) }); }

// A short line at the bottom after a save, through the app's own toast.
export function toast(msg) {
  if (typeof window.showToast === 'function') window.showToast(msg);
  else if (typeof window.hhNotice === 'function') window.hhNotice(msg, 'success');
}
