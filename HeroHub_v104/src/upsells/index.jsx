// Puts the React Upsells page inside the Upsells screen (#upsells > #up-body). It is not a routed page: goTo('upsells'),
// the menu, the top bar (with its "Log an upsell" button), screen restore and the #upsells notification links all
// behave exactly as before. js/upsells.js stops drawing into #up-body while window.hqUpsells.on() is true, but keeps
// the menu's waiting count and window.hqUpsellLog, which opens the React log sheet below (window.hqUpsellLogSheet)
// from anywhere in the app: the top bar, the quick action, the Leaderboard. Its own legacy dialog is for ?upsells=old.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider, useAuth } from '../shell/AuthContext.jsx';
import { UpsellsPage } from './UpsellsPage.jsx';
import { LogSheet } from './LogSheet.jsx';
import '../home/home.css';
import '../checks/checks.css';
import './upsells.css';

let root = null;

// The page only starts reading once the screen has been opened, and stays mounted after that.
function isOpen() { const s = document.getElementById('upsells'); return !!s && s.classList.contains('active'); }
// The log sheet is ready as soon as this file has loaded, whether or not the Upsells screen has been opened.
function LogHost() {
  const { user, isManager } = useAuth();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    window.hqUpsellLogSheet = () => { setOpen(true); };
    return () => { if (window.hqUpsellLogSheet) delete window.hqUpsellLogSheet; };
  }, []);
  if (!user) return null;
  return <LogSheet open={open} onClose={() => setOpen(false)} user={user} mgr={!!isManager} />;
}
function Motion({ children }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
function App() {
  const [seen, setSeen] = useState(isOpen);
  useEffect(() => {
    if (seen) return undefined;
    const s = document.getElementById('upsells'); if (!s) return undefined;
    const mo = new MutationObserver(() => { if (isOpen()) setSeen(true); });
    mo.observe(s, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, [seen]);
  return (
    <Motion>
      <LogHost />
      {seen && <UpsellsPage />}
    </Motion>
  );
}

export function mountUpsells() {
  if (root) return;
  const host = document.getElementById('up-body'); if (!host) return;
  // Anything the legacy page drew before this file arrived goes.
  host.innerHTML = '';
  host.classList.remove('up-anim', 'pgm-open');
  const el = document.createElement('div'); el.id = 'hq-up-root';
  host.appendChild(el);
  root = createRoot(el);
  root.render(<AuthProvider><App /></AuthProvider>);
}
