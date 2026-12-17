// The Home screen. Which cards show, and where, is decided by role here; each card looks after its own data.
import React, { useState } from 'react';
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
import { useResource } from './data/resource.js';
import { weekJobs } from './data/loaders.js';
import { firstName, greeting } from './util.js';
import { SizeProvider, useSizes } from './sizes.jsx';

const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };

function Top() {
  const { user } = useAuth();
  const [spin, setSpin] = useState(false);
  const { edit, setEdit, reset, changed } = useSizes();
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  function refresh() {
    setSpin(true); refreshAll();
    try { if (typeof window.refreshEmployeeDashboard === 'function') window.refreshEmployeeDashboard(); } catch (e) { /* legacy counts catch up on their own */ }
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
        <button type="button" className={'rh-icon-btn is-round' + (spin ? ' is-spin' : '')} onClick={refresh} aria-label="Refresh Home"><Icon name="refresh" size={18} /></button>
      </div>
    </header>
  );
}

function Hint() {
  const { edit } = useSizes();
  if (!edit) return null;
  return <p className="rh-hint" role="status">Pick Small, Medium or Large on each card. Your choices are saved to your account and follow you to every device.</p>;
}

export function Home() {
  const { signedIn, isManager } = useAuth();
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
              <Hint />
              {/* Source order is the reading order on a phone. On wider screens each card takes 4, 8 or 12 of 12 columns. */}
              <m.div className="rh-grid" variants={stagger} initial="hidden" animate="show">
                {pulse && <WeekPulse area="pulse" />}
                {isManager && pulse && <Weather area="weather" />}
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
