// Puts the React Field Reports page inside the legacy screen (#reports > .tool-body), the way On-Time sits in #ontime.
// It is not a routed page, so goTo('reports'), the menu, search, screen restore and the '#reports:<tab>' notification
// links behave as before; js/lazy.js still loads js/reports.js on first open, and that file keeps the data and the
// saves (window.hqReports). The page draws only while the screen is open; its sheets stay mounted so a dialog asked
// for from elsewhere can open.
//
// Per-device fallback for one release: ?reports=old shows the previous page, ?reports=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { ReportsPage } from './ReportsPage.jsx';
import { ui } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './reports.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

// True while #reports is the screen showing (the app marks it .active).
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
          <ReportsPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountReports() {
  if (root) return true;
  const screen = document.getElementById('reports');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  window.hqReportsUI = ui;
  const el = document.createElement('div'); el.id = 'hq-reports-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  return true;
}
