// Puts the React Admin page inside the legacy screen (#admin > .tool-body), like the Team Directory. It is not a
// routed page: goTo('admin') and the menu behave as before, and goTo('admin') still runs adminDashboardLoad, which
// now only works out the numbers (window.hqAdminDash) while html.hq-radmin is set. The wording Edit buttons on every
// page open this page's Edit sheet (window.hqWordingUI).
//
// Per-device fallback for one release: ?admin=old shows the previous page, ?admin=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AdminPage } from './AdminPage.jsx';
import { WordingSheet } from './WordingSheet.jsx';
import { wordingUi } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import '../profiles/profiles.css';
import './admin.css';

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
          {open && <AdminPage open={open} />}
          <WordingSheet />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountAdmin() {
  if (root) return true;
  const screen = document.getElementById('admin');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  window.hqWordingUI = { open: k => wordingUi.open(k) };
  const el = document.createElement('div'); el.id = 'hq-admin-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<App screen={screen} />);
  // Opened before this file loaded: work the numbers out now.
  if (screen.classList.contains('active') && window.adminDashboardLoad) window.adminDashboardLoad();
  return true;
}
