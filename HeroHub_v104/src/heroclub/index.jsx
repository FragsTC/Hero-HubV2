// Puts the React Hero Club page inside the legacy screen (#heroclub, after its top bar), the way the other React
// pages sit in theirs. It is not a routed page, so goTo('heroclub'), the menu, search and the Residential Quote's
// "Show the plans" link behave as before. js/app.js keeps the plans, the picks and the custom quote's sums
// (window.hqHeroClub); js/hc-quotes.js keeps the personal quote pages (window.hqHcQuotes). The page draws only while
// the screen is open.
//
// Per-device fallback for one release: ?heroclub=old shows the previous page, ?heroclub=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { HeroClubPage } from './HeroClubPage.jsx';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import '../lib/sheet-parts.css';
import './heroclub.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}
function useOpen(el) {
  return useSyncExternalStore(fn => {
    const mo = new MutationObserver(fn); mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, () => el.classList.contains('active'));
}
function App({ screen }) {
  const open = useOpen(screen);
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <HeroClubPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountHeroClub() {
  if (root) return true;
  const screen = document.getElementById('heroclub');
  if (!screen) return false;
  const el = document.createElement('div'); el.id = 'hq-heroclub-root'; el.className = 'tool-body';
  const top = screen.querySelector('.tool-topbar');
  if (top && top.nextSibling) screen.insertBefore(el, top.nextSibling); else screen.appendChild(el);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  // The personal-page list loads once someone who may send pages is signed in.
  try { if (typeof window.hcqRender === 'function') window.hcqRender(); } catch (e) { /* it loads on the next change */ }
  try { document.dispatchEvent(new CustomEvent('hq:heroclub-changed')); } catch (e) { /* first draw comes with the data */ }
  return true;
}
