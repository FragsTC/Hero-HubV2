// Puts the React Weekly summary inside the legacy screen: it draws straight into #digest-root, so the page keeps the
// class names (dg-*, pgm, pc) and the CSS the previous page was tuned with, phone layout included. It is not a routed
// page: goTo('digest'), the menu and the '#digest:<week>' notification links behave as before; js/lazy.js still loads
// js/digest.js on first open, and that file keeps the data and the saves (window.hqDigest). The page draws only while
// the screen is open.
//
// Per-device fallback for one release: ?digest=old shows the previous page, ?digest=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { DigestPage } from './DigestPage.jsx';
import { fallBack, setUnmount } from './start.js';
import './digest.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}
// True while #digest is the screen showing (the app marks it .active).
function useOpen(el) {
  return useSyncExternalStore(fn => {
    const mo = new MutationObserver(fn); mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, () => el.classList.contains('active'));
}
function App({ screen, host }) {
  const open = useOpen(screen);
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <DigestPage open={open} host={host} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountDigest() {
  if (root) return true;
  const screen = document.getElementById('digest'), host = document.getElementById('digest-root');
  if (!screen || !host) return false;
  window.hqDigestUI = { on: true };
  host.innerHTML = '';
  host.classList.add('rdg');
  root = createRoot(host);
  root.render(<App screen={screen} host={host} />);
  setUnmount(() => { root.unmount(); root = null; host.classList.remove('rdg', 'pgm-open'); });
  return true;
}
