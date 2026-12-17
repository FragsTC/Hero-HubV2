// Small helpers the chrome parts share.
import { useSyncExternalStore, useMemo } from 'react';

// The legacy files say "something changed" with these events; the chrome reads their data again when one fires.
const EVENTS = ['hq:chrome', 'hq:nav', 'hh-notify-change', 'hh-theme-change', 'hq:auth-changed', 'hq:signed-in'];
function subscribeLegacy(fn) {
  EVENTS.forEach(n => document.addEventListener(n, fn));
  window.addEventListener('hashchange', fn); window.addEventListener('resize', fn);
  return () => { EVENTS.forEach(n => document.removeEventListener(n, fn)); window.removeEventListener('hashchange', fn); window.removeEventListener('resize', fn); };
}
// read() returns plain data (no functions). The part redraws only when that data really changes.
export function useLegacy(read) {
  const key = useSyncExternalStore(subscribeLegacy, () => { try { return JSON.stringify(read()); } catch (e) { return 'null'; } });
  return useMemo(() => JSON.parse(key), [key]);
}

// A tiny store for state the legacy API calls push in (hhSnack, hhSheet, hqMenu ...).
export function createStore(initial) {
  let state = initial; const subs = new Set();
  return {
    get: () => state,
    set(next) { state = typeof next === 'function' ? next(state) : next; subs.forEach(f => f()); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); }
  };
}
export function useStore(store) { return useSyncExternalStore(store.subscribe, store.get); }

export function icon(name, size) { return typeof window.hhIcon === 'function' ? window.hhIcon(name, size || 22) : ''; }
export function call(fn) { try { return fn(); } catch (e) { if (window.console) console.error(e); return undefined; } }
export const SPRING = { type: 'spring', stiffness: 460, damping: 36, mass: 0.8 };
export const POP = { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 };
// Focus without scrolling the page (old Safari ignores the option).
export function focus(el) { if (el && el.focus) try { el.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
// Takes over a window.* function now and again once the page has loaded (a legacy file that runs after the shell
// would otherwise put its own back). A later assignment (a test stub) is left alone.
export function takeOver(name, make) {
  const install = () => {
    const legacy = window[name];
    if (legacy && legacy.react) return;
    const fn = make(legacy); fn.react = true;
    if (typeof legacy === 'function') window[name + 'Legacy'] = legacy;
    window[name] = fn;
  };
  install();
  if (document.readyState !== 'complete') window.addEventListener('load', install, { once: true });
}
