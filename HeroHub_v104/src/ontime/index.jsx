// Puts the React On-Time page inside the legacy screen (#ontime > .tool-body), the way Trucks sits in #truckinspect.
// It is not a routed page, so goTo('ontime'), the menu, search and screen restore behave as before; js/lazy.js still
// loads js/ontime.js on first open, and that file keeps the data calls (window.hqOnTimeApi). The page draws only
// while the screen is open, so nothing is read for a screen nobody is looking at.
//
// Per-device fallback for one release: ?ontime=old shows the previous page, ?ontime=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { OnTimePage } from './OnTimePage.jsx';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './ontime.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

// True while #ontime is the screen showing (the app marks it .active).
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
          {open && <OnTimePage />}
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountOnTime() {
  if (root) return true;
  const screen = document.getElementById('ontime');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-ontime-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  return true;
}
