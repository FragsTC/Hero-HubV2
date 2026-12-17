// Puts the React Team Directory inside the legacy screen (#profiles > .tool-body), the way Field Reports sits in
// #reports. It is not a routed page: goTo('profiles'), the menu, search and screen restore behave as before.
// js/app.js keeps the profiles and their saves (window.hqProfiles), js/team-admin.js the logins and access
// (window.hqTeamData); while html.hq-rprofiles is set they draw nothing. Every old way into the profile editor and
// Add person (empProfileEdit, empProfileEditMine, empProfileOpenEditor, hqTeamAdd, the phone's + button) opens the
// React sheet instead.
//
// Per-device fallback for one release: ?profiles=old shows the previous page, ?profiles=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { ProfilesPage } from './ProfilesPage.jsx';
import { Sheets } from './sheets.jsx';
import { ui } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './profiles.css';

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
          {open && <ProfilesPage open={open} />}
          <Sheets />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

// The old entry points, pointed at the React sheets. The originals come back if the page falls back.
function takeOver() {
  const keep = { edit: window.empProfileEdit, blank: window.empProfileOpenEditor, add: window.hqTeamAdd };
  window.empProfileEdit = id => ui.edit(id);
  window.empProfileOpenEditor = () => ui.blank();
  window.hqTeamAdd = () => ui.add();
  window.__hqProfilesLegacy = () => {
    if (keep.edit) window.empProfileEdit = keep.edit;
    if (keep.blank) window.empProfileOpenEditor = keep.blank;
    if (keep.add) window.hqTeamAdd = keep.add;
    ui.close();
  };
}

export function mountProfiles() {
  if (root) return true;
  const screen = document.getElementById('profiles');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  takeOver();
  const el = document.createElement('div'); el.id = 'hq-profiles-root';
  body.insertBefore(el, body.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  return true;
}
