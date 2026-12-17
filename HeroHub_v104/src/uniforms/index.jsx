// Puts the React Uniforms page inside the legacy screen (#uniforms > .tool-body), the way Field Reports sits in
// #reports. It is not a routed page, so goTo('uniforms'), the menu, search, screen restore and the profile card's Edit
// link behave as before. js/uniforms.js still loads the data when the screen opens (its goTo hook) and keeps the cart
// and the saves; the two admin files keep theirs. The page draws only while the screen is open; its sheets stay
// mounted so a dialog asked for from elsewhere can open.
//
// Per-device fallback for one release: ?uniforms=old shows the previous page, ?uniforms=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { UniformsPage } from './UniformsPage.jsx';
import { ui } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './uniforms.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

// True while #uniforms is the screen showing (the app marks it .active).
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
          <UniformsPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountUniforms() {
  if (root) return true;
  const screen = document.getElementById('uniforms');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  window.hqUniformsUI = ui;
  const el = document.createElement('div'); el.id = 'hq-uniforms-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  return true;
}
