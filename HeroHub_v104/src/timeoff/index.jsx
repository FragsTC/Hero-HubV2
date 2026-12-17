// Puts the React Time off page inside the legacy Time off screen (#timeoff > .tool-body), the way Home sits inside
// #employee-dashboard. It is not a routed page, so goTo('timeoff'), the menu, the phone header, notifications and
// every link to it behave as before. js/timeoff.js keeps running underneath, hidden: other screens still read it
// (window.whTimeOffStats, the menu's review count, Home's Approve, the Calendar's "Add event").
//
// One switch per device brings back the previous page: add ?timeoff=old to the address (?timeoff=new turns the
// React page back on), or window.hqShell.timeoff.set('old').
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { on, SIGNED_IN, AUTH_CHANGED } from '../lib/events.js';
import { TimeOff, OPEN_REQUEST, OPEN_PANE } from './TimeOff.jsx';
import { onAuth } from './store.js';
import '../home/home.css';
import './timeoff.css';

const KEY = 'hq-timeoff', CLS = 'hq-rtimeoff';
let root = null, host = null;

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('timeoff');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) {
    console.warn('Hero HQ: the new Time off page hit an error; the previous page is showing', e);
    document.documentElement.classList.remove(CLS);
  }
  render() { return this.state.failed ? null : this.props.children; }
}

const isMgr = () => ['admin', 'manager'].includes(String((window.authUser && window.authUser.role) || '').toLowerCase());
const say = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

// The legacy entry points other code calls, sent to the React page while it is on.
function bridge() {
  const wrap = (name, fn) => {
    const prior = window[name];
    if (prior && prior.__rt) return;
    const w = function () { return mode() === 'new' && root ? fn.apply(this, arguments) : prior && prior.apply(this, arguments); };
    w.__rt = true;
    window[name] = w;
  };
  wrap('hqOpenTimeoffRequest', () => { if (document.getElementById('timeoff').style.display === 'none' && typeof window.goTo === 'function') window.goTo('timeoff'); say(OPEN_REQUEST); });
  wrap('hqOpenTimeoffReview', () => { if (typeof window.goTo === 'function') window.goTo('timeoff'); say(OPEN_PANE, isMgr() ? 'review' : 'mine'); });
  wrap('hqTimeoffPane', p => say(OPEN_PANE, p));
  wrap('showManagerEntry', () => say(OPEN_PANE, 'review'));
  // The phone's + button: Request time off, except on Review.
  const fab = () => { if (typeof window.hhFab === 'function') window.hhFab('timeoff', { label: 'Request Time Off', icon: 'plus', run: () => window.hqOpenTimeoffRequest(), show: () => (window.hqShell && window.hqShell.timeoff && window.hqShell.timeoff.pane) !== 'review' }); };
  fab();
}

export function startTimeOff() {
  const api = { mode, pane: 'mine', on: () => mode() === 'new' && !!root,
    set(next) { try { if (next === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ } location.reload(); } };
  if (mode() === 'old') return api;
  const screen = document.getElementById('timeoff'), body = screen && screen.querySelector('.tool-body');
  if (!body) return api;
  host = document.createElement('div'); host.id = 'hq-timeoff-root';
  body.insertBefore(host, body.firstChild);
  document.documentElement.classList.add(CLS);
  root = createRoot(host);
  root.render(
    <Guard>
      <AuthProvider>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="user"><TimeOff /></MotionConfig>
        </LazyMotion>
      </AuthProvider>
    </Guard>
  );
  bridge();
  on(SIGNED_IN, onAuth); on(AUTH_CHANGED, onAuth);
  onAuth();
  return api;
}
