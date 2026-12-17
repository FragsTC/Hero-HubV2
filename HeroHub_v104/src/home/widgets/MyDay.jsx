// My Day, for techs: the morning checklist before the shift, a live clock during it, and the wrap-up after.
// The shift comes from the pump and mileage log read through HubDB.getMap, so a Start or End saved with no signal
// (still in the outbox) shows here straight away. The buttons open the existing Start / End My Day forms.
import React, { useEffect, useRef } from 'react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { useResource } from '../data/resource.js';
import { myDay } from '../data/loaders.js';
import { useHomeVisible, useToday } from '../data/legacy.js';
import { Card, Icon, Loading, Ring, SPRING, Stale } from '../ui/index.jsx';
import { firstName } from '../util.js';

const hm = ts => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
function parts(ms) { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), String(Math.floor((s % 3600) / 60)).padStart(2, '0'), String(s % 60).padStart(2, '0')]; }
const openForm = mode => { if (typeof window.foOpenMyDay === 'function') window.foOpenMyDay(mode); };

// Ticks once a second while Home is showing, writing straight to the DOM (no re-render per tick).
function Clock({ since }) {
  const ref = useRef(null), visible = useHomeVisible();
  useEffect(() => {
    const paint = () => { if (!ref.current) return; const p = parts(Date.now() - since); ref.current.firstChild.textContent = p[0] + ':' + p[1]; ref.current.lastChild.textContent = ':' + p[2]; };
    paint();
    if (!visible) return undefined;
    const t = setInterval(paint, 1000);
    return () => clearInterval(t);
  }, [since, visible]);
  return <div className="rh-clock" ref={ref} aria-label="Time on the clock"><b>0:00</b><span>:00</span></div>;
}
function Step({ done, children, i }) {
  return (
    <m.li className={done ? 'is-done' : ''} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={Object.assign({}, SPRING, { delay: 0.08 * i })}>
      <span className="rh-step-mark">{done && <m.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={SPRING}><Icon name="check" size={14} /></m.span>}</span>{children}
    </m.li>
  );
}

export function MyDay({ area }) {
  const { user } = useAuth();
  const state = useResource(myDay);
  const today = useToday();
  const d = state.data;
  if (!d) return <Card area={area} className="rh-myday" title="My day" icon="sunrise"><Loading /><Stale state={state} /></Card>;
  const gear = !!(today && today.mine && today.mine.length);
  const truck = d.startTruck || d.truck;
  if (d.state === 'on') {
    const hours = (Date.now() - d.startTs) / 3600000;
    return (
      <Card area={area} className="rh-myday is-on" title="My day" icon="sunrise">
        <div className="rh-myday-row">
          <Ring value={Math.min(hours, 8)} max={8} size={132} stroke={10} color="var(--rh-ok)" label={'On the clock ' + Math.floor(hours) + ' hours'}>
            <Clock since={d.startTs} />
          </Ring>
          <div className="rh-myday-text">
            <span className="rh-live"><i />On the clock since {hm(d.startTs)}</span>
            <h3>{truck ? truck : firstName(user.username)}</h3>
            <m.button type="button" className="rh-hbtn" whileTap={{ scale: 0.96 }} transition={SPRING} onClick={() => openForm('end')}><Icon name="sunset" size={20} />End my day</m.button>
          </div>
        </div>
        <Stale state={state} />
      </Card>
    );
  }
  const steps = [['Truck inspected this week', d.inspected], ['Gear checked out', gear], ['Start my day', false]];
  const done = steps.filter(s => s[1]).length;
  const ended = d.state === 'ended';
  return (
    <Card area={area} className="rh-myday" title="My day" icon="sunrise">
      <div className="rh-myday-row">
        <Ring value={ended ? 3 : done} max={3} size={132} stroke={10} color="var(--rh-navy)" label={ended ? 'Day ended' : done + ' of 3 done'}>
          <b className="rh-ring-n">{ended ? <Icon name="tick" size={34} /> : done + '/3'}</b>
        </Ring>
        <div className="rh-myday-text">
          <span className="rh-live is-idle"><i />{ended ? 'Day ended at ' + hm(d.endTs) : 'Not started yet'}</span>
          <h3>{ended ? 'Nice work, ' + firstName(user.username) : truck ? truck + ' today' : 'Morning checklist'}</h3>
          {!ended && <ul className="rh-steps">{steps.map((s, i) => <Step key={s[0]} done={s[1]} i={i}>{s[0]}</Step>)}</ul>}
          {ended && <p className="rh-myday-sum">On the clock {hm(d.startTs)} to {hm(d.endTs)}, {parts(d.endTs - d.startTs)[0]} h {Number(parts(d.endTs - d.startTs)[1])} min.</p>}
          <m.button type="button" className={'rh-hbtn' + (ended ? ' is-quiet' : '')} whileTap={{ scale: 0.96 }} transition={SPRING} onClick={() => openForm('start')}><Icon name="sunrise" size={20} />{ended ? 'Start again' : 'Start my day'}</m.button>
        </div>
      </div>
      <Stale state={state} />
    </Card>
  );
}
