// The floating toolbar dock (desktop layout only: body.hh-desktop-ui, 1180px and up, signed in) and the W / C / U /
// T / K page keys. One switch per device turns both off: add ?dock=old to the address (?dock=new turns them back on).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { Dock } from './Dock.jsx';
import { installShortcuts, removeShortcuts } from './shortcuts.js';
import './dock.css';

const KEY = 'hq-dock';
let root = null, el = null, tries = 0;

function mode() {
  try {
    const q = new URLSearchParams(location.search).get('dock');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
function apply(m) {
  document.documentElement.classList.toggle('hq-dock', m === 'new');
  if (m !== 'new') { removeShortcuts(); return; }
  installShortcuts();
  if (root) return;
  if (!window.hqNav) { if (tries++ < 80) setTimeout(() => apply(mode()), 250); return; }
  el = document.createElement('div'); el.id = 'hq-dock-root';
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(
    <AuthProvider>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user"><Dock /></MotionConfig>
      </LazyMotion>
    </AuthProvider>
  );
}
export function startDock() {
  apply(mode());
  return { mode, set(m) { try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ } apply(m === 'old' ? 'old' : 'new'); } };
}
