// Who is signed in, for React. In this step the legacy sign-in (js/auth.js) still owns it: it sets window.authUser,
// and this store follows. React reads the store (useAuth) and never writes window.authUser itself.
import { AUTH_CHANGED, SIGNED_IN, emit, whenLegacyReady } from './events.js';
import { hubdbReady, supabase } from './hubdb.js';

let user = null;
const listeners = new Set();

function read() { return window.authUser || null; }
function same(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.uid === b.uid && a.role === b.role && a.username === b.username && String(a.tiles || '') === String(b.tiles || '');
}
// Looks at window.authUser again and tells React if it changed.
export function syncAuth() {
  const next = read();
  if (same(user, next)) return user;
  user = next;
  listeners.forEach(fn => { try { fn(); } catch (e) { /* one bad listener must not stop the rest */ } });
  emit(AUTH_CHANGED, { user });
  return user;
}
export function getUser() { return user; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function canOpen(u, screen) {
  if (!u) return screen === 'login';
  if (String(u.role || '').toLowerCase() === 'admin') return true;
  if (screen === 'home' || screen === 'login' || screen === 'settings') return true;
  return (u.tiles || []).indexOf(screen) >= 0;
}

let installed = false;
export function installAuthBridge() {
  if (installed) return; installed = true;
  whenLegacyReady(() => {
    // js/auth.js calls hhAfterSignIn() once someone is in. Twenty legacy files already add their own step to it by
    // wrapping it; this adds one more, last, and leaves the chain as it was.
    const prior = window.hhAfterSignIn;
    window.hhAfterSignIn = function () {
      let r;
      try { r = typeof prior === 'function' ? prior.apply(this, arguments) : undefined; }
      finally { syncAuth(); emit(SIGNED_IN, { user: getUser() }); }
      return r;
    };
    window.hhAfterSignIn.__hqShell = true;
    // Supabase tells us about sign-out, token refresh and password recovery. window.authUser is updated by js/auth.js
    // around the same moment, so look again shortly after.
    try {
      if (hubdbReady()) supabase().auth.onAuthStateChange(() => { setTimeout(syncAuth, 0); setTimeout(syncAuth, 400); });
    } catch (e) { /* demo client or an old browser: the checks below still run */ }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncAuth(); });
    // A saved session can finish restoring before or after this point.
    syncAuth();
    [300, 1200, 3000].forEach(ms => setTimeout(syncAuth, ms));
  });
}
