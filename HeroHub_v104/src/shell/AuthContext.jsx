// The signed-in person for React pages: const { user, signedIn, isAdmin, isManager, canOpen } = useAuth();
// It mirrors window.authUser, which the legacy sign-in still sets (src/lib/auth-store.js).
import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { canOpen, getUser, subscribe } from '../lib/auth-store.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const user = useSyncExternalStore(subscribe, getUser);
  const value = useMemo(() => {
    const role = String((user && user.role) || '').toLowerCase();
    return {
      user,
      signedIn: !!user,
      role,
      isAdmin: role === 'admin',
      isManager: role === 'admin' || role === 'manager',
      canOpen: screen => canOpen(user, screen)
    };
  }, [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth() must be used inside <AuthProvider>');
  return v;
}
