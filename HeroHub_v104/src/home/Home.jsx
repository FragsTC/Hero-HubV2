// The Home screen. Which cards show, and where, is decided by role here; each card looks after its own data.
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { LayoutGroup, LazyMotion, MotionConfig, domMax } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { refreshAll } from './data/resource.js';
import { HideButton, Icon } from './ui/index.jsx';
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
  const { edit, setEdit } = useSizes();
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
        <button type="button" className={'rh-icon-btn' + (edit ? ' is-on' : '')} onClick={() => setEdit(!edit)} aria-label={edit ? 'Done editing Home' : 'Edit Home'} data-rh-sizes>
          <Icon name={edit ? 'check' : 'layout-grid'} size={18} /><span className="rh-hide-sm">{edit ? 'Done' : 'Edit Home'}</span></button>
        {!edit && <button type="button" className="rh-icon-btn" onClick={() => { if (window.HHScan) window.HHScan.open('sheet'); }}><Icon name="qr-code" size={18} /><span className="rh-hide-sm">Scan tool</span></button>}
        <button type="button" className={'rh-icon-btn is-round' + (spin ? ' is-spin' : '')} onClick={refresh} aria-label="Refresh home"><Icon name="refresh" size={18} /></button>
      </div>
    </header>
  );
}

// While editing: what to do, and every hidden card as a button that puts it back.
function EditBar({ hidden }) {
  const { edit, show, reset, changed } = useSizes();
  if (!edit) return null;
  return (
    <div className="rh-hint">
      <p role="status"><span className="rh-hide-sm">Pick a size for each card, or hide the ones you don{'\u2019'}t use.</span><span className="rh-only-sm">Hide the cards you don{'\u2019'}t use.</span> Your Home is saved to your account and follows you to every device.</p>
      {(hidden.length > 0 || changed) && <div className="rh-hidden">
        {hidden.length > 0 && <b>Hidden</b>}
        <div className="rh-hidden-list" data-rh-hidden>{hidden.map(c => <button key={c.area} type="button" className="rh-put" onClick={() => show(c.area)} aria-label={'Show ' + c.name} data-rh-show={c.area}><Icon name="plus" size={16} />{c.name}</button>)}</div>
        {changed && <button type="button" className="rh-link" onClick={reset}>Reset Home</button>}
      </div>}
    </div>
  );
}

function ShopTop({ pulse }) {
  const { edit, hide } = useSizes();
  return (
    <Quiet>
      {edit && <div className="rh-shop-edit"><b>The shop</b><HideButton name="the shop" onClick={() => hide('shop')} /></div>}
      <Suspense fallback={<div className="rh-shop-wait" aria-hidden="true" />}><Shop pulse={pulse} /></Suspense>
      <h2 className="rh-cards-h">Your cards</h2>
    </Quiet>
  );
}

// The cards a person can have, in reading order (that order is what a phone shows). On wider screens each card takes
// 4, 8 or 12 of 12 columns; wide monitors fit more per row (home.css, fill.js).
function cardsFor(isManager, pulse) {
  const C = (area, name, el) => ({ area, name, el });
  const sched = C('sched', 'Team calendar', <Schedule area="sched" />), jobs = C('jobs', 'Jobs calendar', <JobsCal area="jobs" />);
  const weather = C('weather', 'Work weather', <Weather area="weather" />), needs = C('needs', 'Needs you', <NeedsYou area="needs" />);
  const ups = C('ups', 'Upsells', <Upsells area="ups" />), launch = C('launch', 'Quick launch', <QuickLaunch area="launch" />);
  if (!isManager) return [C('myday', 'My day', <MyDay area="myday" />), needs, launch, sched, jobs, weather, ups, C('checks', 'My checks', <Checks area="checks" />)];
  const score = C('score', 'Scorecard', <Scorecard area="score" jobsToo={pulse} />), pipe = C('pipe', 'Pipeline', <Pipeline area="pipe" />), checks = C('checks', 'Checks', <Checks area="checks" />);
  // Hero Club Holiday Rush: managers only, gone on its own after Jan 5, 2027.
  const holiday = ymd() <= HOLIDAY_END ? [C('holiday', 'Holiday Rush', <HolidayRush area="holiday" />)] : [];
  return holiday.concat(pulse
    ? [C('pulse', 'Revenue', <WeekPulse area="pulse" />), weather, score, needs, ups, pipe, launch, sched, jobs, checks]
    : [score, needs, weather, ups, pipe, launch, checks, sched, jobs]);
}

// Everything under the header. A hidden card is not drawn at all, so it does no work either.
function Body({ isManager, pulse }) {
  const { isHidden, edit, setEdit } = useSizes();
  const [grid, setGrid] = useState(null);   // a state, not a ref, so useFill runs once it is on the page
  useFill(grid);
  const desk = useDesk();
  const cards = cardsFor(isManager, pulse), on = cards.filter(c => !isHidden(c.area)), noShop = desk && isHidden('shop');
  return (
    <>
      <EditBar hidden={(noShop ? [{ area: 'shop', name: 'The shop' }] : []).concat(cards.filter(c => isHidden(c.area)))} />
      {desk && !noShop && <ShopTop pulse={pulse} />}
      <m.div ref={setGrid} className="rh-grid" variants={stagger} initial="hidden" animate="show">
        {on.map(c => <React.Fragment key={c.area}>{c.el}</React.Fragment>)}
      </m.div>
      {/* Shown by home.css only when the grid is empty: a card left on can still draw nothing (Jobs calendar without Jobs access). */}
      {!edit && <div className="rh-none"><p>All your cards are hidden.</p><button type="button" className="rh-icon-btn" onClick={() => setEdit(true)}>Edit Home</button></div>}
    </>
  );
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
  if (!signedIn) return null;
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <LayoutGroup id="rh">
          <SizeProvider role={isManager ? (pulse ? 'manager' : 'manager-lite') : 'tech'}>
            <div className={'rh ' + (isManager ? 'rh-mgr' : 'rh-tech')}>
              <Top />
              <Body isManager={isManager} pulse={pulse} />
            </div>
          </SizeProvider>
        </LayoutGroup>
      </MotionConfig>
    </LazyMotion>
  );
}
