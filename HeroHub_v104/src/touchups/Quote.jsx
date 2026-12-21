// The Touch-Up Quote (Tools > Touch-Up Quote) in React: what a return visit really costs once labor, driving, admin and
// lost revenue are counted, and a word on whether to send it. Same sliders, ranges and sums as tuCalc in js/app.js:
//   labor   = $200 an hour of revenue x hours x labor cost rate
//   vehicle = round-trip miles x cost per mile
//   admin   = admin minutes / 60 x $40
//   gap     = revenue an hour displaced x hours, only when the tech's day was partial (a full day displaces nothing)
// The service tracker counts touch-ups by service for this visit only, as before (nothing is saved).
import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SPRING, Ticker } from '../home/ui/index.jsx';
import { Seg } from './parts.jsx';
import { money } from './data.js';

export function calcQuote(v) {
  const labor = Math.round(200 * v.time * v.labor / 100), vehicle = Math.round(v.miles * v.mpm / 100), admin = Math.round(v.admin / 60 * 40), gap = v.full ? 0 : Math.round(v.rev * v.time);
  const total = labor + vehicle + admin + gap;
  const rec = total < 75 ? ['ok', 'Low cost touch-up. Send it without hesitation.'] : total < 150 ? ['warn', 'Moderate cost. Write down the root cause so it doesn’t happen again.'] : ['bad', 'High cost. Think about whether a redo at a discount is better.'];
  return { labor, vehicle, admin, gap, total, rec };
}

function Slider({ id, label, min, max, step, value, onChange, show }) {
  const pct = (value - min) / (max - min) * 100;
  return (
    <div className="rtq-sl">
      <div className="rtq-slh"><label htmlFor={id}>{label}</label><b>{show(value)}</b></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} style={{ '--fill': pct + '%' }} onChange={e => onChange(parseFloat(e.target.value))} aria-valuetext={show(value)} />
    </div>
  );
}

const SERVICES = ['Windows', 'Screens', 'Gutters', 'Soft wash'];

export function Quote() {
  const [v, setV] = useState({ full: true, rev: 200, time: 1.5, miles: 18, mpm: 75, labor: 18, admin: 20 });
  const [track, setTrack] = useState({});
  const set = k => x => setV(o => Object.assign({}, o, { [k]: x }));
  const q = calcQuote(v);
  const tracked = SERVICES.filter(s => track[s]);
  return (
    <div className="rh rtq" data-no-tc data-rtq-page>
      <h1 className="rtu-title">Touch-Up Quote</h1>
      <section className="rtq-card" aria-labelledby="rtq-h">
        <header className="rtq-head"><h2 id="rtq-h">Touch-up visit details</h2><p>What a return visit really costs once labor, driving, admin and lost revenue are counted.</p></header>
        <div className="rtq-cols">
          <div className="rtq-col">
            <h3>Schedule impact</h3>
            <span className="rtq-q" id="rtq-full-l">Is the tech’s day full?</span>
            <Seg id="rtq-full" label="Is the tech’s day full?" value={v.full ? 'full' : 'part'} onChange={x => set('full')(x === 'full')} options={[['full', 'Full day'], ['part', 'Partial day']]} />
            <AnimatePresence initial={false}>
              {!v.full && <m.div key="rev" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15 }}>
                <Slider id="rtq-rev" label="Revenue an hour displaced" min={100} max={350} step={10} value={v.rev} onChange={set('rev')} show={x => '$' + x + '/hr'} />
              </m.div>}
            </AnimatePresence>
          </div>
          <div className="rtq-col">
            <h3>Visit details</h3>
            <Slider id="rtq-time" label="Total time (drive and work)" min={0.5} max={4} step={0.5} value={v.time} onChange={set('time')} show={x => x + ' hrs'} />
            <Slider id="rtq-miles" label="Round trip miles" min={5} max={80} step={1} value={v.miles} onChange={set('miles')} show={x => x + ' mi'} />
            <Slider id="rtq-mpm" label="Vehicle cost per mile" min={50} max={120} step={5} value={v.mpm} onChange={set('mpm')} show={x => '$' + (x / 100).toFixed(2) + '/mi'} />
          </div>
          <div className="rtq-col">
            <h3>Labor and admin</h3>
            <Slider id="rtq-labor" label="Labor cost rate" min={14} max={30} step={1} value={v.labor} onChange={set('labor')} show={x => x + '%'} />
            <Slider id="rtq-admin" label="Admin time" min={5} max={60} step={5} value={v.admin} onChange={set('admin')} show={x => x + ' min'} />
          </div>
        </div>
        <div className="rtq-sum">
          <div className="rtq-rec">
            <h3>Recommendation</h3>
            <AnimatePresence initial={false} mode="popLayout">
              <m.p key={q.rec[0]} className={'rtq-recp is-' + q.rec[0]} data-rtq-rec={q.rec[0]} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SPRING}>
                <Icon name={q.rec[0] === 'ok' ? 'check-circle' : 'alert-triangle'} size={18} /><span>{q.rec[1]}</span>
              </m.p>
            </AnimatePresence>
          </div>
          <dl className="rtq-rows">
            <dt>Labor cost</dt><dd data-rtq="labor">{money(q.labor)}</dd>
            <dt>Vehicle cost</dt><dd data-rtq="vehicle">{money(q.vehicle)}</dd>
            <dt>Admin cost</dt><dd data-rtq="admin">{money(q.admin)}</dd>
            <dt>Revenue gap</dt><dd data-rtq="gap">{q.gap > 0 ? money(q.gap) : '$0 (full day)'}</dd>
            <dt className="is-total">Total touch-up cost</dt><dd className="is-total" data-rtq="total" data-value={q.total}><Ticker value={q.total} format={x => money(x)} /></dd>
          </dl>
        </div>
      </section>

      <section className="rtq-card" aria-labelledby="rtq-t">
        <header className="rtq-head"><h2 id="rtq-t">Service type tracker</h2><p>Tap the service each time a touch-up is booked to see where they come from. It resets when you leave the app.</p></header>
        <div className="rtq-track">
          {SERVICES.map(s => (
            <m.button key={s} type="button" className="rh-btn is-ghost" onClick={() => setTrack(t => Object.assign({}, t, { [s]: (t[s] || 0) + 1 }))} whileTap={{ scale: 0.96 }} transition={SPRING} data-rtq-svc={s}>
              <Icon name="plus" size={15} /><span>{s}</span>
            </m.button>
          ))}
          <span className="rtu-gap" />
          <button type="button" className="rh-btn is-ghost rtq-reset" onClick={() => setTrack({})} disabled={!tracked.length}>Reset tracker</button>
        </div>
        {tracked.length > 0 ? (
          <ul className="rtq-counts" aria-label="Touch-ups by service">
            <AnimatePresence initial={false}>
              {tracked.map(s => (
                <m.li key={s} layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
                  <span>{s}</span><b data-rtq-count={s}><Ticker value={track[s]} /></b>
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        ) : <p className="rtq-none">Nothing tracked yet.</p>}
      </section>
    </div>
  );
}
