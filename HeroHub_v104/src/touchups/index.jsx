// Puts the React Touch-Ups pages inside their legacy screens, the way Home sits inside #employee-dashboard:
//   #touchups > .tool-body   the Touch-Ups hub (#hq-touchups-root)
//   #touchup  > .tool-body   the Touch-Up Quote (#hq-touchup-root)
// They are not routed pages, so goTo('touchups' | 'touchup'), the menu, the dock, screen restore and the
// '#touchups:<id>' notification links behave exactly as before.
//
// js/touchups.js keeps running: it loads the touch-ups, problems, crews, revenue and labor rate, follows the live
// channel, keeps the menu count and does every save. While this page is on it draws nothing and hands its dialogs here
// (window.hqTouchupsUI). Per-device fallback for one release: ?touchups=old (src/touchups/mode.js).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { TouchupsPage } from './TouchupsPage.jsx';
import { Quote } from './Quote.jsx';
import { bridge, ui } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './touchups.css';

const roots = [];

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) {
    console.warn('Hero HQ: the new Touch-Ups page hit an error; the previous page is showing', e);
    fallBack();
  }
  render() { return this.state.failed ? null : this.props.children; }
}

function App({ children }) {
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

function mountIn(screenId, rootId, node) {
  const screen = document.getElementById(screenId);
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = rootId;
  body.insertBefore(el, body.firstChild);
  const root = createRoot(el);
  root.render(<AuthProvider><App>{node}</App></AuthProvider>);
  roots.push(root);
  return true;
}

export function mountTouchups() {
  if (roots.length) return true;
  // The dialogs js/touchups.js would open (FAB, Home, notifications) open here instead.
  window.hqTouchupsUI = ui;
  const hub = mountIn('touchups', 'hq-touchups-root', <TouchupsPage />);
  mountIn('touchup', 'hq-touchup-root', <Quote />);
  if (!hub) { window.hqTouchupsUI = null; return false; }
  // The legacy page drew from the data it had; now that this page is on, draw what is there.
  try { document.dispatchEvent(new CustomEvent('hq:touchups-changed')); } catch (e) { /* first draw comes with the data */ }
  return true;
}
export { bridge };
