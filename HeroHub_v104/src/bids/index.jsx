// Puts the React Bids page inside the legacy screen (#bids > .tool-body), the way Field Reports sits in #reports.
// It is not a routed page, so goTo('bids'), the menu, search, screen restore and notification links behave as before;
// js/lazy.js still loads js/bids.js on first open, and that file keeps the data, the live updates and the saves
// (window.hqBids). The page draws only while the screen is open; its sheets stay mounted so a bid asked for from
// elsewhere (hqBids.open, the FAB) can open.
//
// Per-device fallback for one release: ?bids=old shows the previous page, ?bids=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { BidsPage } from './BidsPage.jsx';
import { ui } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './bids.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}
// True while #bids is the screen showing (the app marks it .active).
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
          <BidsPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountBids() {
  if (root) return true;
  const screen = document.getElementById('bids');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  window.hqBidsUI = ui;
  const el = document.createElement('div'); el.id = 'hq-bids-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  // js/bids.js may have loaded and drawn before this page mounted: draw what it has.
  try { document.dispatchEvent(new CustomEvent('hq:bids-changed')); } catch (e) { /* first draw comes with the data */ }
  return true;
}
