// The few DOM events the React shell and the legacy screens use to talk to each other.
// Legacy code can listen with document.addEventListener(name, ...) without knowing React exists.
export const SIGNED_IN = 'hq:signed-in';      // someone finished signing in (or a saved session was restored)
export const AUTH_CHANGED = 'hq:auth-changed'; // window.authUser was set, changed or cleared
export const HOME_REFRESH = 'hq:home-refresh'; // another screen changed something Home shows
export const ONLINE = 'hq-online';             // Team Chat presence changed (fired by js/app.js)

export function emit(name, detail) {
  try { document.dispatchEvent(new CustomEvent(name, { detail })); } catch (e) { /* never break the caller */ }
}
export function on(name, fn) {
  document.addEventListener(name, fn);
  return () => document.removeEventListener(name, fn);
}
// Runs fn once the legacy scripts have all executed (they are deferred, so that is DOMContentLoaded).
export function whenLegacyReady(fn) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn();
}
