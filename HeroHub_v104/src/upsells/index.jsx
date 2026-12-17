// Puts the React Upsells page inside the Upsells screen (#upsells > #up-body). It is not a routed page: goTo('upsells'),
// the menu, the top bar (with its "Log an upsell" button), screen restore and the #upsells notification links all
// behave exactly as before. js/upsells.js stops drawing into #up-body while window.hqUpsells.on() is true, but keeps
// the menu's waiting count and the log dialog (window.hqUpsellLog).
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { UpsellsPage } from './UpsellsPage.jsx';
import '../home/home.css';
import './upsells.css';

let root = null;

// The page only starts reading once the screen has been opened, and stays mounted after that.
function isOpen() { const s = document.getElementById('upsells'); return !!s && s.classList.contains('active'); }
function App() {
  const [seen, setSeen] = useState(isOpen);
  useEffect(() => {
    if (seen) return undefined;
    const s = document.getElementById('upsells'); if (!s) return undefined;
    const mo = new MutationObserver(() => { if (isOpen()) setSeen(true); });
    mo.observe(s, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, [seen]);
  if (!seen) return null;
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <UpsellsPage />
      </MotionConfig>
    </LazyMotion>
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
