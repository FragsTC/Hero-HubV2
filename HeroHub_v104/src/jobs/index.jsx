// The Jobs page's Day view (all trucks, 900px and wider), drawn on the same time grid as the Calendar page and Home's
// Jobs calendar card. The legacy file (js/smjobs.js) still owns the page: the access gate, the fetch, the bar, Week,
// Month and the job sheet. Each time it draws a day it leaves an empty slot (#hq-sj-grid) and calls
// hqJobsGrid.attach(data) with plain columns; the same React root is moved into the new slot. Nothing is stored here.
// One switch per device turns it off: add ?jobs=old to the address (?jobs=new turns it back on).
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { ScheduleView, accent } from '../home/ui/ScheduleView.jsx';
import '../home/home.css';
import './jobs.css';

const KEY = 'hq-jobs-grid', CREW = ['blue', 'teal', 'gold', 'coral', 'navy', 'green', 'slate', 'sky'];
let host = null, snap = { data: null, v: 0 };
const subs = new Set();
function mode() {
  try {
    const q = new URLSearchParams(location.search).get('jobs');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}

function Day() {
  const s = useSyncExternalStore(fn => { subs.add(fn); const t = () => fn(); document.addEventListener('hh-theme-change', t); return () => { subs.delete(fn); document.removeEventListener('hh-theme-change', t); }; }, () => snap);
  const d = s.data; if (!d) return null;
  // A truck keeps one colour down its column; calendars (estimates, office) are the quiet grey.
  let n = 0;
  const cols = d.cols.map(c => {
    const color = c.cal ? accent('off') : accent(CREW[n++ % CREW.length]);
    return { key: c.name, name: c.name, small: c.name, note: c.note, line: d.today, items: c.items.map(i => Object.assign({}, i, { color })) };
  });
  return (
    <div className="rh sj">
      <ScheduleView id="jobs-day" bare view="day" cols={cols} swapKey={d.day} hour={64} nowMin={d.nowMin} detail={() => ({})}
        onPick={i => window.hqSm && window.hqSm.openJob && window.hqSm.openJob(i.id)} onStep={() => {}} />
    </div>
  );
}

function attach(data) {
  const slot = document.getElementById('hq-sj-grid');
  if (!slot || !data) return false;
  if (!host) {
    host = document.createElement('div'); host.id = 'hq-sj-root';
    createRoot(host).render(<LazyMotion features={domMax} strict><MotionConfig reducedMotion="user"><Day /></MotionConfig></LazyMotion>);
  }
  slot.appendChild(host);
  snap = { data, v: snap.v + 1 };
  subs.forEach(fn => fn());
  return true;
}

export function startJobs() {
  const api = window.hqJobsGrid = { on: () => mode() === 'new', mode, attach };
  // A day that was already showing when this file finished loading is redrawn so the grid takes it.
  try { if (api.on() && window.hqSm && window.hqSm.repaint) window.hqSm.repaint(); } catch (e) { /* the legacy day stays */ }
  return api;
}
