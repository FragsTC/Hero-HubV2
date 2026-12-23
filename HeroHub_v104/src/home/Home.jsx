// The Home screen. Which cards show, and where, is decided by role here; each card looks after its own data.
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { LayoutGroup, LazyMotion, MotionConfig, domMax } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { refreshAll } from './data/resource.js';
import { Icon } from './ui/index.jsx';
import { NeedsYou } from './widgets/NeedsYou.jsx';
import { Upsells } from './widgets/Upsells.jsx';
import { Checks } from './widgets/Checks.jsx';
import { Schedule } from './widgets/Schedule.jsx';
import { JobsCal } from './widgets/JobsCal.jsx';
import { Weather } from './widgets/Weather.jsx';
import { MyDay } from './widgets/MyDay.jsx';
import { WeekPulse } from './widgets/WeekPulse.jsx';
import { Pipeline } from './widgets/Pipeline.jsx';
import { QuickLaunch } from './widgets/QuickLaunch.jsx';
import { HolidayRush } from './widgets/HolidayRush.jsx';
import { Scorecard } from './widgets/Scorecard.jsx';
import { useResource } from './data/resource.js';
import { HOLIDAY_END, boardPriority, checksOut, weekJobs } from './data/loaders.js';
import { firstName, greeting, ymd } from './util.js';
import { SizeProvider, useSizes } from './sizes.jsx';
import { useFill } from './fill.js';

// The walk-in shop: computers only, loaded on its own so a phone never downloads it. If it can't load or hits an error,
// Home is simply its cards.
const Shop = lazy(() => import('./shop/Shop.jsx'));
class Quiet extends React.Component {
  constructor(p) { super(p); this.state = { off: false }; }
  static getDerivedStateFromError() { return { off: true }; }
  componentDidCatch(e) { console.error('The shop on Home did not load', e); }
  render() { return this.state.off ? null : this.props.children; }
}
const DESK = '(min-width: 1024px)';
function useDesk() {
  const read = () => window.matchMedia(DESK).matches && !document.body.classList.contains('hq-side');
  const [on, setOn] = useState(read);
  useEffect(() => {
    const q = window.matchMedia(DESK), up = () => setOn(read()), mo = new MutationObserver(up);
    q.addEventListener('change', up); mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => { q.removeEventListener('change', up); mo.disconnect(); };
  }, []);
  return on;
}

const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };

function Top() {
  const { user } = useAuth();
  const [spin, setSpin] = useState(false);
  const { edit, setEdit, reset, changed } = useSizes();
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  function refresh() {
    setSpin(true); refreshAll();
    try { if (typeof window.employeeDashboardLoad === 'function') window.employeeDashboardLoad('tick'); } catch (e) { /* weather and counts catch up on their own */ }
    setTimeout(() => setSpin(false), 900);
  }
  return (
    <header className="rh-top">
      <div><small>{today}</small><h1>{greeting()}{user.username ? ', ' + firstName(user.username) : ''}</h1></div>
      <div className="rh-top-acts">
        {edit && changed && <button type="button" className="rh-icon-btn" onClick={reset}>Reset</button>}
        <button type="button" className={'rh-icon-btn' + (edit ? ' is-on' : '')} onClick={() => setEdit(!edit)} aria-pressed={edit} data-rh-sizes>
          <Icon name={edit ? 'check' : 'layout-grid'} size={18} /><span className="rh-hide-sm">{edit ? 'Done' : 'Card sizes'}</span></button>
        {!edit && <button type="button" className="rh-icon-btn" onClick={() => { if (window.HHScan) window.HHScan.open('sheet'); }}><Icon name="qr-code" size={18} /><span className="rh-hide-sm">Scan tool</span></button>}
        <button type="button" className={'rh-icon-btn is-round' + (spin ? ' is-spin' : '')} onClick={refresh} aria-label="Refresh home"><Icon name="refresh" size={18} /></button>
      </div>
    </header>
  );
}

function Hint() {
  const { edit } = useSizes();
  if (!edit) return null;
  return <p className="rh-hint" role="status">Pick Small, Medium or Large on each card. Your choices are saved to your account and follow you to every device.</p>;
}

// The wide menu's red counts for managers: checks waiting at the office and overdue Workspace items. Home already
// loads both lists for its cards, so the menu (js/layout.js hhNavDeskCount) is fed from the same data.
function useMenuCounts(on) {
  const checks = useResource(on ? checksOut : null);
  const board = useResource(on ? boardPriority : null);
  const nChecks = checks.data ? checks.data.length : null;
  const nLate = board.data && typeof board.data.lateAll === 'number' ? board.data.lateAll : null;
  useEffect(() => {
    if (!on || typeof window.hhNavDeskCount !== 'function') return;
    if (nChecks != null) window.hhNavDeskCount('checks', nChecks);
    if (nLate != null) window.hhNavDeskCount('boards', nLate);
  }, [on, nChecks, nLate]);
}

export function Home() {
  const { signedIn, isManager } = useAuth();
  useMenuCounts(signedIn && isManager);
  // Week Pulse is revenue, so it only exists for people whose Jobs access covers the whole company.
  const jobs = useResource(signedIn && isManager ? weekJobs : null);
  const pulse = !!(isManager && jobs.data && jobs.data.can && jobs.data.all);
  const [grid, setGrid] = useState(null);   // a state, not a ref: the grid only exists once someone is signed in
  useFill(grid);
  const desk = useDesk();
  if (!signedIn) return null;
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <LayoutGroup id="rh">
          <SizeProvider role={isManager ? (pulse ? 'manager' : 'manager-lite') : 'tech'}>
            <div className={'rh ' + (isManager ? 'rh-mgr' : 'rh-tech')}>
              <Top />
              <Hint />
              {desk && <Quiet><Suspense fallback={<div className="rh-shop-wait" aria-hidden="true" />}><Shop pulse={pulse} /></Suspense><h2 className="rh-cards-h">Your cards</h2></Quiet>}
              {/* Source order is the reading order on a phone. On wider screens each card takes 4, 8 or 12 of 12 columns; wide monitors fit more per row (home.css, fill.js). */}
              <m.div ref={setGrid} className="rh-grid" variants={stagger} initial="hidden" animate="show">
                {/* Hero Club Holiday Rush: managers only, gone on its own after Jan 5, 2027. */}
                {isManager && ymd() <= HOLIDAY_END && <HolidayRush area="holiday" />}
                {pulse && <WeekPulse area="pulse" />}
                {isManager && pulse && <Weather area="weather" />}
                {isManager && <Scorecard area="score" jobsToo={pulse} />}
                {!isManager && <MyDay area="myday" />}
                <NeedsYou area="needs" />
                {!isManager && <QuickLaunch area="launch" />}
                {isManager && !pulse && <Weather area="weather" />}
                {isManager && <Upsells area="ups" />}
                {isManager && <Pipeline area="pipe" />}
                {isManager && <QuickLaunch area="launch" />}
                {isManager && pulse && <Schedule area="sched" />}
                {isManager && pulse && <JobsCal area="jobs" />}
                {isManager && <Checks area="checks" />}
                {!pulse && <Schedule area="sched" />}
                {!pulse && <JobsCal area="jobs" />}
                {!isManager && <Weather area="weather" />}
                {!isManager && <Upsells area="ups" />}
                {!isManager && <Checks area="checks" />}
              </m.div>
            </div>
          </SizeProvider>
        </LayoutGroup>
      </MotionConfig>
    </LazyMotion>
  );
}
