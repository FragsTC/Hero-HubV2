// Puts the project flow inside the Workspace's project page. The legacy Workspace (js/workspace.js) still owns the
// page: each time it redraws, it leaves an empty slot (#hq-flow-slot) and calls hqFlow.attach(), and the same React
// root is moved into the new slot, so what was selected and where the board was scrolled to survive the redraw.
// One switch per device turns it off: add ?flow=old to the address (?flow=new turns it back on).
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { ProjectFlow } from './ProjectFlow.jsx';
import '../home/home.css';
import './flow.css';

const KEY = 'hq-flow';
let host = null, root = null, snap = { data: null, v: 0 };
const subs = new Set();

function mode() {
  try {
    const q = new URLSearchParams(location.search).get('flow');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}

function App() {
  const s = useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => snap);
  if (!s.data) return null;
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <ProjectFlow key={s.data.id} data={s.data} />
      </MotionConfig>
    </LazyMotion>
  );
}

function attach() {
  const slot = document.getElementById('hq-flow-slot');
  if (!slot || !window.hqWs || !window.hqWs.flow) return false;
  const data = window.hqWs.flow(slot.getAttribute('data-project'));
  if (!data) return false;
  if (!host) { host = document.createElement('div'); host.id = 'hq-flow-root'; root = createRoot(host); root.render(<AuthProvider><App /></AuthProvider>); }
  slot.appendChild(host);
  snap = { data, v: snap.v + 1 };
  subs.forEach(fn => fn());
  // A scrolled box forgets its place when it is moved in the page; put it back.
  [].forEach.call(host.querySelectorAll('[data-pf-scroll]'), el => { if (el._pfx) el.scrollLeft = el._pfx; if (el._pfy) el.scrollTop = el._pfy; });
  return true;
}

export function startFlow() {
  const api = window.hqFlow = { on: () => mode() === 'new', mode, attach, dragging: false, missed: false,
    set(m) { try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ } if (window.hqWs && window.hqWs.repaint) window.hqWs.repaint(); } };
  // A project that was already open when this file finished loading is redrawn so the flow takes its page.
  try { if (api.on() && window.hqWs && window.hqWs.state && window.hqWs.state.proj && document.getElementById('ws-root') && !document.getElementById('ws-root').hidden) window.hqWs.repaint(); } catch (e) { /* the list view is showing */ }
  return api;
}
