// Hooks React pages use to reach the shared, legacy-owned parts of the app.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { prefs } from '../lib/prefs.js';
import { ensurePresence, getOnline, subscribe as subscribeOnline } from '../lib/presence.js';
import { useAuth } from './AuthContext.jsx';

// One key of the person's saved preferences: const [home, saveHome] = usePref('home');
// saveHome(cur => next) changes part of it, starting from what the server has now.
// `value` is undefined until the first read finishes. saveHome(next) returns a promise that rejects if it fails.
export function usePref(key) {
  const { user } = useAuth();
  const uid = user && user.uid;
  const value = useSyncExternalStore(prefs.subscribe, () => prefs.peek(key));
  useEffect(() => { if (uid) prefs.all().catch(() => null); }, [uid]);
  const save = useCallback(next => prefs.set(key, next), [key]);
  return [value, save];
}

// Everyone online right now: [{ uid, name }], the signed-in person included.
export function usePresence() {
  const { user } = useAuth();
  const uid = user && user.uid;
  const list = useSyncExternalStore(subscribeOnline, getOnline);
  useEffect(() => {
    if (!uid) return undefined;
    // Chat starts presence itself about a second after sign-in. Only step in if it still has not a while later.
    const t = setTimeout(() => { if (!getOnline().length) ensurePresence(); }, 6000);
    return () => clearTimeout(t);
  }, [uid]);
  return list;
}
