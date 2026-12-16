// Puts the React Home inside the legacy Home screen (#home > #employee-dashboard). It is not a routed page, so
// goTo('home'), the menu, the dock, screen restore and every deep link behave exactly as before.
// One switch per device turns it off: add ?home=old to the address (or use Settings > About), ?home=new turns it back on.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { Home } from './Home.jsx';
import './home.css';

const KEY = 'hq-home';
let root = null;

export function homeMode() {
  try {
    const q = new URLSearchParams(location.search).get('home');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function setHomeMode(mode) {
  try { if (mode === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  apply(mode === 'old' ? 'old' : 'new');
}
function apply(mode) {
  document.documentElement.classList.toggle('hq-rhome', mode === 'new');
  if (mode === 'new' && !root) {
    const host = document.getElementById('employee-dashboard'); if (!host) return;
    const el = document.createElement('div'); el.id = 'hq-home-root'; el.className = 'mdash-keep';
    host.insertBefore(el, host.firstChild);
    root = createRoot(el);
    root.render(<AuthProvider><Home /></AuthProvider>);
  }
}
export function mountHome() { apply(homeMode()); return homeMode(); }
