// Puts the React parts of Commercial & Drone Quote inside the legacy screen (#calc). The calculator is its own app in
// an iframe, with its own prices; js/calc.js keeps the sign-in, the iframe and its messages (window.hqCalc). React
// draws everything Hero HQ shows around it: the phone header, the Full screen / New tab buttons, the opening cover,
// the "couldn't open" card, the exit button in full screen and the demo card.
//
// Per-device fallback for one release: ?calc=old shows the previous page, ?calc=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { CalcPage } from './CalcPage.jsx';
import { fallBack } from './start.js';
import '../home/home.css';
import './calc.css';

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
function App({ screen, wrap, bar }) {
  const open = useOpen(screen);
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <CalcPage open={open} wrap={wrap} bar={bar} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountCalc() {
  if (root) return true;
  const screen = document.getElementById('calc');
  const body = screen && screen.querySelector('.tool-body');
  const wrap = document.getElementById('hq-calc-wrap');
  if (!body || !wrap) return false;
  const bar = screen.querySelector('.hq-calc-actions');
  const el = document.createElement('div'); el.id = 'hq-calc-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<App screen={screen} wrap={wrap} bar={bar} />);
  return true;
}
