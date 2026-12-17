// Puts the React Pressure washer hours page inside the legacy screen (#pwlog > .tool-body), the way Field Reports sits
// in #reports. It is not a routed page, so goTo('pwlog'), the menu, search, screen restore and '#pwlog' notification
// links behave as before. js/app.js keeps the data and the save (window.hqPw). The page draws only while the screen
// is open; its sheet stays mounted so a "Log hours" asked for from elsewhere can open it.
//
// Per-device fallback for one release: ?pwlog=old shows the previous page, ?pwlog=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { PwPage } from './PwPage.jsx';
import { bridge } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './pwlog.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

// True while #pwlog is the screen showing (the app marks it .active).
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
          <PwPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

// What other code calls. js/app.js defined these first; while the React page is on, they lead here.
function wireGlobals() {
  const on = () => document.documentElement.classList.contains('hq-rpwlog');
  const prior = window.pwTab;
  window.pwTab = function (tab) {
    if (!on()) return prior && prior.apply(this, arguments);
    if (tab === 'log') bridge.ask('close'); else bridge.ask('log', tab === 'end' ? 'End' : tab === 'start' ? 'Start' : '');
    return undefined;
  };
  if (typeof window.hhFab === 'function') window.hhFab('pwlog', { label: 'Log hours', icon: 'plus', show: on, run: () => bridge.ask('log', '') });
}

export function mountPwLog() {
  if (root) return true;
  const screen = document.getElementById('pwlog');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-pwlog-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  wireGlobals();
  return true;
}
