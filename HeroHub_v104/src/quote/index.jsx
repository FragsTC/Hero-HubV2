// Puts the React Residential Quote page inside the legacy screen (#pricing > .tool-body), the way Field Reports sits
// in #reports. It is not a routed page, so goTo('pricing'), the menu, search and screen restore behave as before;
// js/lazy.js still loads js/page-quote.js on first open, and that file keeps the quote, the prices, the saved list and
// every save (window.hqQuote). The page draws only while the screen is open.
//
// Per-device fallback for one release: ?pricing=old shows the previous page, ?pricing=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { QuotePage } from './QuotePage.jsx';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import '../lib/sheet-parts.css';
import './quote.css';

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
          <QuotePage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountQuote() {
  if (root) return true;
  const screen = document.getElementById('pricing');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-quote-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  try { document.dispatchEvent(new CustomEvent('hq:quote-changed')); } catch (e) { /* first draw comes with the data */ }
  return true;
}
