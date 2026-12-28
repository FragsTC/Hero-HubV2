// The Jobs page's Day view (all trucks, 900px and wider), drawn on the same time grid as the Calendar page and Home's
// Jobs calendar card. The legacy file (js/smjobs.js) still owns the page: the access gate, the fetch, the bar, Week,
// Month and the job sheet. Each time it draws a day it leaves an empty slot (#hq-sj-grid) and calls
// hqJobsGrid.attach(data) with plain columns; the same React root is moved into the new slot. Nothing is stored here.
// A job click (grid, Week row, Month) opens the React job sheet (JobSheet.jsx) with the content hqSm.jobView gives.
// The Wall view (wall/Wall.jsx, clipboards by truck) works the same way: slot #hq-sj-wall, hqJobsGrid.attachWall(data).
// One switch per device turns both off: add ?jobs=old to the address (?jobs=new turns it back on).
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { ScheduleView, accent } from '../home/ui/ScheduleView.jsx';
import { JobSheet } from './JobSheet.jsx';
import { Wall } from './wall/Wall.jsx';
import '../home/home.css';
import '../checks/checks.css';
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

// The clipboard wall. Its own root, moved into each new slot like the grid, so a taken-down clipboard stays down when a
// refresh redraws the page behind it.
let wallHost = null, wallSnap = { data: null };
const wallSubs = new Set();
function WallRoot() {
  const s = useSyncExternalStore(fn => { wallSubs.add(fn); return () => wallSubs.delete(fn); }, () => wallSnap);
  return s.data ? <Wall data={s.data} /> : null;
}
function attachWall(data) {
  const slot = document.getElementById('hq-sj-wall');
  if (!slot || !data) return false;
  if (!wallHost) {
    wallHost = document.createElement('div'); wallHost.id = 'hq-sj-wall-root';
    createRoot(wallHost).render(<LazyMotion features={domMax} strict><MotionConfig reducedMotion="user"><WallRoot /></MotionConfig></LazyMotion>);
  }
  slot.appendChild(wallHost);
  wallSnap = { data }; wallSubs.forEach(fn => fn());
  return true;
}
// Once per device, someone who had picked Day before the wall existed is shown the wall. After that their pick stands.
function introWall() {
  try {
    if (localStorage.getItem('hq-jobs-wall-seen')) return;
    localStorage.setItem('hq-jobs-wall-seen', '1');
    if (localStorage.getItem('hh-smjobs-view') === 'day' && window.hqSm && window.hqSm.showWall) window.hqSm.showWall();
  } catch (e) { /* no storage: the wall is the first view anyway */ }
}

// The job sheet has its own root (the sheet itself portals into <body>). The job is read again on each draw, so a
// refresh while it is open shows the new data; a job that drops out of the loaded range closes the sheet.
let sheetHost = null, sheetSnap = { id: null, v: 0 };
const sheetSubs = new Set();
function setSheet(id) { sheetSnap = { id, v: sheetSnap.v + 1 }; sheetSubs.forEach(fn => fn()); }
function SheetRoot() {
  const s = useSyncExternalStore(fn => { sheetSubs.add(fn); return () => sheetSubs.delete(fn); }, () => sheetSnap);
  const job = s.id && window.hqSm && window.hqSm.jobView ? window.hqSm.jobView(s.id) : null;
  const close = () => { setSheet(null); if (window.hqSm && window.hqSm.sheetClosed) window.hqSm.sheetClosed(); };
  return <JobSheet job={job} onClose={close} />;
}
function openSheet(id) {
  if (!sheetHost) {
    sheetHost = document.createElement('div'); sheetHost.id = 'hq-sj-sheet'; document.body.appendChild(sheetHost);
    createRoot(sheetHost).render(<LazyMotion features={domMax} strict><MotionConfig reducedMotion="user"><SheetRoot /></MotionConfig></LazyMotion>);
  }
  setSheet(String(id));
}
function closeSheet() { if (sheetSnap.id) setSheet(null); }

export function startJobs() {
  const api = window.hqJobsGrid = { on: () => mode() === 'new', mode, attach, attachWall, openSheet, closeSheet };
  if (api.on()) introWall();
  // A day that was already showing when this file finished loading is redrawn so the grid takes it.
  try { if (api.on() && window.hqSm && window.hqSm.repaint) window.hqSm.repaint(); } catch (e) { /* the legacy day stays */ }
  return api;
}
