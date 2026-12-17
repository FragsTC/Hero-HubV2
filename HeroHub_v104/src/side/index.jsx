// The desktop sidebar (1180px and up, signed in). The legacy menu (js/layout.js #hh-desktop-sidebar) stays in the
// page and keeps working: it is still the drawer on phones, tablets and the Duo, and it still owns the pages, role
// rules, counts and pins, which this sidebar reads through window.hqNav. Here only the desktop column is replaced.
// One switch per device turns it off: add ?nav=old to the address (?nav=new turns it back on).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { Sidebar } from './Sidebar.jsx';
import './side.css';

const KEY = 'hq-nav';
let root = null, tries = 0;

function mode() {
  try {
    const q = new URLSearchParams(location.search).get('nav');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
function apply(m) {
  document.documentElement.classList.toggle('hq-rside', m === 'new');
  if (m !== 'new' || root) return;
  // js/layout.js can still be starting: look again shortly rather than give up (the old menu stays until then).
  if (!window.hqNav) { if (tries++ < 80) setTimeout(() => apply(mode()), 250); return; }
  const el = document.createElement('div'); el.id = 'hq-side-root';
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(
    <AuthProvider>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user"><Sidebar /></MotionConfig>
      </LazyMotion>
    </AuthProvider>
  );
}
export function startSide() {
  apply(mode());
  return { mode, set(m) { try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ } apply(m === 'old' ? 'old' : 'new'); } };
}
