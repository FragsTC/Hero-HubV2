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
import { Weather } from './widgets/Weather.jsx';
import { MyDay } from './widgets/MyDay.jsx';
import { WeekPulse } from './widgets/WeekPulse.jsx';
import { useResource } from './data/resource.js';
import { weekJobs } from './data/loaders.js';
import { firstName, greeting } from './util.js';

const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };

function Top() {
  const { user } = useAuth();
  const [spin, setSpin] = useState(false);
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
        <button type="button" className="rh-icon-btn" onClick={() => { if (window.HHScan) window.HHScan.open('sheet'); }}><Icon name="qr-code" size={18} /><span className="rh-hide-sm">Scan tool</span></button>
        <button type="button" className={'rh-icon-btn is-round' + (spin ? ' is-spin' : '')} onClick={refresh} aria-label="Refresh Home"><Icon name="refresh" size={18} /></button>
      </div>
    </header>
  );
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
          <div className={'rh ' + (isManager ? 'rh-mgr' + (pulse ? '' : ' no-pulse') : 'rh-tech')}>
            <Top />
            <m.div className="rh-grid" variants={stagger} initial="hidden" animate="show">
              {pulse && <WeekPulse area="pulse" />}
              {!isManager && <MyDay area="myday" />}
              <NeedsYou area="needs" />
              {isManager && <Upsells area="ups" />}
              {isManager && <Checks area="checks" />}
              <Schedule area="sched" />
              <Weather area="weather" />
              {!isManager && <Upsells area="ups" />}
              {!isManager && <Checks area="checks" />}
            </m.div>
          </div>
        </LayoutGroup>
      </MotionConfig>
    </LazyMotion>
  );
}
