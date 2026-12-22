// Puts the React My Day page inside the legacy My Day screen (#myday > .tool-body), the way Home sits inside
// #employee-dashboard. It is not a routed page, so goTo('myday'), the menu, the dock and screen restore behave exactly
// as before. js/fieldops.js keeps running for its data and saves (window.foApi) and the asset QR sticker sheet; it
// draws nothing on this screen while html.hq-rmyday is set. js/ontime-checkin.js keeps the check-in calls.
//
// Per-device fallback for one release: ?myday=old shows the previous page, ?myday=new turns this one back on
// (src/myday/mode.js). If this file fails to load, or the page hits an error, the previous page draws instead.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { MyDayPage } from './MyDayPage.jsx';
import { bridge } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './myday.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) {
    console.warn('Hero HQ: the new My Day page hit an error; the previous page is showing', e);
    fallBack();
  }
  render() { return this.state.failed ? null : this.props.children; }
}

function App({ screen }) {
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <MyDayPage screen={screen} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

// Start / End My Day from Home, the command palette and On-Time's Test Mode. js/fieldops.js defined it first.
function wireGlobals(screen) {
  const on = () => document.documentElement.classList.contains('hq-rmyday');
  const prior = window.foOpenMyDay;
  window.foOpenMyDay = function (mode) {
    if (!on()) return prior && prior.apply(this, arguments);
    if (screen.classList.contains('active')) { bridge.ask('open', mode || null); return; }
    bridge.want(mode || null);
    if (typeof window.goTo === 'function') window.goTo('myday');
  };
}

export function mountMyDay() {
  if (root) return true;
  const screen = document.getElementById('myday');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-myday-root'; el.className = 'fo-myday-root';
  const legacy = document.getElementById('fo-myday-root');
  body.insertBefore(el, legacy || null);
  // The page's styles hang off .fd, so it goes on at once; js/field-data.js (which adds the width classes) can load after this.
  el.classList.add('fd');
  const watch = () => { try { if (window.HQField) window.HQField.watch(el); } catch (e) { /* widths fall back to the defaults */ } return !!window.HQField; };
  if (!watch()) window.addEventListener('load', watch, { once: true });
  wireGlobals(screen);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  return true;
}
