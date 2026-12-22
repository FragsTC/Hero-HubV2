// Puts the React Trucks page inside the legacy Trucks screen (#truckinspect > .tool-body), the way Home sits inside
// #employee-dashboard. It is not a routed page, so goTo('truckinspect'), the menu, the dock, screen restore and the
// '#truckinspect:<id>' notification links behave exactly as before.
//
// The legacy files that hold the rules keep running: js/app.js (checklist, save, resolve dialog), js/field-data.js
// (fleet), js/truck-repairs.js, js/truck-maint.js, js/truck-checklist.js. Only js/field-inspect.js, the old drawing,
// stands aside while this page is on.
//
// Per-device fallback for one release: ?trucks=old shows the previous page, ?trucks=new turns this one back on
// (src/trucks/mode.js). If this file fails to load, the previous page draws instead.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { TrucksPage } from './TrucksPage.jsx';
import { bridge } from './bridge.js';
import { say } from './data.js';
import '../home/home.css';
import '../checks/checks.css';
import './trucks.css';
import './board.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) {
    console.warn('Hero HQ: the new Trucks page hit an error; the previous page is showing', e);
    document.documentElement.classList.remove('hq-rtrucks');
    try { if (typeof window.fiStartLegacy === 'function') window.fiStartLegacy(); } catch (x) { /* it starts on the next open */ }
  }
  render() { return this.state.failed ? null : this.props.children; }
}

function App() {
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <TrucksPage />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

// What other code calls. js/field-inspect.js defined these first; while the React page is on, they lead here.
function wireGlobals() {
  const on = () => document.documentElement.classList.contains('hq-rtrucks');
  const take = (name, fn) => {
    const prior = window[name];
    window[name] = function () { return on() ? fn.apply(this, arguments) : prior && prior.apply(this, arguments); };
  };
  take('fiInspect', t => bridge.ask('inspect', t || ''));
  take('truckNewInspection', () => bridge.ask('inspect', ''));
  take('fiView', id => bridge.ask('view', id));
  take('fiReview', id => bridge.ask('review', id));
  take('fiRepairsFor', t => bridge.ask('repairs', t || ''));
  take('fiOpenRepairs', () => bridge.ask('repairs', ''));
  take('fiOpenRepair', id => bridge.ask('repair', id));
  take('fiMaintFor', t => bridge.ask('maint', t || ''));
  take('fiOpenMaint', () => bridge.ask('maint', ''));
  take('fiHistory', f => bridge.ask('history', f || ''));
  take('truckSetFilter', f => bridge.ask('history', f || ''));
  // Opening the screen, a resolve, a fixed repair and the live channel all call this; the React page reads again.
  const load = window.truckLoadInspections;
  window.truckLoadInspections = function () {
    if (on()) say({ fn: 'truckLoadInspections' });
    return load ? load.apply(this, arguments) : undefined;
  };
  if (typeof window.hhFab === 'function') window.hhFab('truckinspect', { label: 'New inspection', icon: 'plus', show: on, run: () => bridge.ask('inspect', '') });
}

export function mountTrucks() {
  if (root) return true;
  const screen = document.getElementById('truckinspect');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-trucks-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App /></AuthProvider>);
  wireGlobals();
  return true;
}
