// Puts the React Checks page inside the legacy Checks screen (#checks > .tool-body), the way Home sits inside
// #employee-dashboard. It is not a routed page, so goTo('checks'), the menu, the dock, screen restore and the
// '#checks:<id>' notification links behave exactly as before.
//
// Per-device fallback for one release: ?checks=old shows the previous page (js/checks.js), ?checks=new turns this
// one back on (src/checks/mode.js). If this file fails to load, the previous page draws instead.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { ChecksPage } from './ChecksPage.jsx';
import { bridge } from './bridge.js';
import { MotionKit } from '../lib/motion-kit.jsx';
import '../home/home.css';
import './checks.css';

let root = null;

function App() {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <MotionKit><ChecksPage /></MotionKit>
      </MotionConfig>
    </LazyMotion>
  );
}

export function mountChecks() {
  if (root) return true;
  const screen = document.getElementById('checks');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-checks-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App /></AuthProvider>);

  // What legacy code calls. js/checks.js defined these first; while the React page is on, they lead here.
  const prev = window.hqChecks || {};
  window.hqChecks = Object.assign({}, prev, {
    react: true,
    open: id => bridge.open(id),
    rows: () => bridge.rows(),
    reload: () => { try { document.dispatchEvent(new CustomEvent('hq:checks-changed', { detail: { fn: 'reload' } })); } catch (e) { /* nothing listening */ } }
  });
  window.hqLogCheck = () => bridge.form();
  if (typeof window.hhFab === 'function') window.hhFab('checks', { label: 'Log a check', icon: 'plus', run: () => bridge.form() });
  return true;
}
