// On-Time check-in, the first thing Start my day does (docs/superpowers/specs/2026-12-14-ontime-design.md). The same
// screen js/ontime-checkin.js drew, in React: ask the database what today needs; when a check-in is due show the
// privacy line and one Check In button that reads the location once, then the result and Continue. The calls and
// the words come from window.hqOnTime, so the On-Time page and this screen say the same thing.
//
// Test Mode (admins, set on the On-Time page) never opens the real Start My Day steps: every way out goes back to the
// On-Time page, so a test can't save real truck or engine-hour records.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { OT } from './data.js';

// Does today ask this person for a check-in at all? Only field techs (and admins in Test Mode).
export function gateNeeded() {
  const O = OT();
  if (!O || typeof O.today !== 'function' || !O.ready()) return false;
  return O.role() === 'field' || O.testOn();
}

const TEST_WHY = { no_test_job: 'This is a first-job day and you haven’t set a test first job. Set one on the Test Mode tab.', no_first_job: 'No first job this day.',
  day_off: 'This day has no check-in.', holiday: 'This day is a company holiday.', time_off: 'You have approved time off this day.' };

function TestBar() {
  const O = OT();
  if (!O.testOn()) return null;
  const c = O.testCfg();
  const day = c.date ? new Date(c.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Today';
  return <div className="ot-testbar" role="status"><Icon name="alert-triangle" size={18} /><span><b>Test Mode.</b> {day} at {O.clock(c.time || '')}, {c.label || 'custom location'}. Saved as a test, never counted.</span></div>;
}

// onHero({ big, sub }) sets the phone header; onPass(counted) opens the steps; onLeave() goes back to On-Time.
export function CheckIn({ onPass, onLeave, onHero }) {
  const O = OT(), testing = useRef(O.testOn()).current;
  const [s, setS] = useState({ k: 'wait' });
  const today = useRef(null), live = useRef(true), btn = useRef(null);
  useEffect(() => () => { live.current = false; }, []);
  const out = c => (testing ? onLeave() : onPass(c || null));
  const fail = (msg, retry) => { onHero({ big: 'Check In', sub: 'Not saved yet' }); setS({ k: 'fail', msg, retry }); };
  const isOpen = c => c.result === 'no_checkin' && (c.source === 'auto' || c.source === 'manual');

  async function load() {
    setS({ k: 'wait' });
    const res = await O.today();
    if (!live.current) return;
    if (res.error) return O.missing(res.error) ? out() : fail('Couldn’t reach Hero HQ to check you in. Check your signal, then try again.', load);
    const t = today.current = res.data;
    if (!t || typeof t !== 'object') return out();
    if (t.counted && !isOpen(t.counted)) return testing ? show(t.counted, true) : onPass(t.counted);
    if (!t.expected || !t.target) {
      if (!testing) return onPass(null);
      onHero({ big: 'Check In', sub: 'Test Mode' });
      return setS({ k: 'skip', why: TEST_WHY[t.reason] || 'Nothing to check in for this day.' });
    }
    ask();
  }
  function ask(note) {
    const t = today.current.target || {};
    onHero({ big: 'Check In', sub: t.label + ', start ' + O.clock(today.current.start_time) });
    setS({ k: 'ask', note });
  }
  async function tap() {
    setS(x => Object.assign({}, x, { busy: true }));
    let loc;
    try { loc = await O.readLocation(); } catch (e) { if (live.current) fail(O.locError(e), () => ask()); return; }
    if (!live.current) return;
    const res = await O.checkIn(loc);
    if (!live.current) return;
    if (res.error) return O.missing(res.error) ? out() : fail('Couldn’t save your check-in. Check your signal, then try again.', () => ask());
    const r = res.data || {};
    if (r.state === 'try_again') return ask('Your phone’s location was only accurate to ' + O.meters(r.accuracy_m) + '. Step outside or away from buildings, then tap Check In again.');
    if ((r.state === 'saved' || r.state === 'already') && r.counted) return show(r.counted, r.state === 'already');
    out();
  }
  function show(c, already) {
    const r = O.sayResult(c);
    onHero({ big: { ok: 'On Time', bad: c.result === 'late' ? 'Late' : 'Wrong Location', warn: 'For Review', info: 'Checked In' }[r.tone] || 'Checked In', sub: c.is_test ? 'Test check-in saved' : 'Tap Continue to start your day' });
    setS({ k: 'result', c, r, already });
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { if (s.k === 'result' && btn.current) try { btn.current.focus({ preventScroll: true }); } catch (e) { /* fine */ } }, [s.k]);

  const t = today.current || {}, target = t.target || {}, job = target.type === 'first_job';
  let body;
  if (s.k === 'wait') body = <div className="ot-wait" role="status"><Icon name="clock-hour-4" size={22} /><span>Checking today…</span></div>;
  else if (s.k === 'skip') body = <>
    <div className="hq-alert is-info ot-note"><Icon name="info" size={18} /><span>{s.why}</span></div>
    <button type="button" className="m3-btn is-filled ot-go" onClick={onLeave}><span>Back to Test Mode</span><Icon name="chevron-right" size={20} /></button>
  </>;
  else if (s.k === 'ask') body = <>
    <div className="ot-head"><span className="ot-ic"><Icon name="clock-hour-4" size={26} /></span><div>
      <h2 className="ot-title" data-no-tc>Check in first</h2>
      <p className="ot-sub">Today you report to {job ? <>your <b>first job</b></> : <>the <b>{String(target.label || 'office').toLowerCase()}</b></>} by <b>{O.clock(t.start_time)}</b>.</p>
    </div></div>
    {job && <div className="ot-place" data-ot-place><Icon name="map-point" size={20} /><div><b>{target.address || 'Address not set'}</b>{target.job_start && <small>Job scheduled {O.clock(target.job_start)}</small>}</div></div>}
    {job && t.reason === 'target_unknown' && <div className="hq-alert is-info ot-note"><Icon name="info" size={18} /><span>This address couldn’t be found on the map, so your check-in will be saved for a manager to review.</span></div>}
    {t.counted && t.counted.source === 'auto' && <div className="hq-alert is-warn ot-note" data-ot-autonote><Icon name="alert-triangle" size={18} /><span>Today is marked No Check-In because nothing was recorded within an hour of the start time. Check in now to record when you got here.</span></div>}
    {s.note && <m.div className="hq-alert is-warn ot-note" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}><Icon name="alert-triangle" size={18} /><span>{s.note}</span></m.div>}
    <p className="ot-privacy"><Icon name="lock" size={16} /><span>{O.PRIVACY}</span></p>
    <m.button type="button" className="m3-btn is-filled ot-go" data-ot-checkin disabled={!!s.busy} whileTap={{ scale: 0.97 }} transition={SPRING} onClick={tap}>
      <Icon name={s.busy ? 'clock-hour-4' : 'check-circle'} size={20} /><span>{s.busy ? 'Finding you…' : 'Check in'}</span>
    </m.button>
  </>;
  else if (s.k === 'result') body = <>
    <div className={'ot-result is-' + s.r.tone} data-ot-result={s.c.result}>
      <m.span className="ot-ric" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}><Icon name={s.r.icon} size={34} /></m.span>
      <h2 className="ot-rtitle" data-no-tc>{s.r.title}</h2><p className="ot-rsub">{s.r.sub}</p>
      {s.already && <p className="ot-rsub ot-muted">You had already checked in today, so this tap didn’t change it.</p>}
    </div>
    <button ref={btn} type="button" className="m3-btn is-filled ot-go" data-ot-continue onClick={() => (s.c.is_test || testing ? onLeave() : onPass(s.c))}>
      <span>{s.c.is_test || testing ? 'Done, back to Test Mode' : 'Continue to Start my day'}</span><Icon name="chevron-right" size={20} />
    </button>
  </>;
  else if (s.k === 'fail') body = <>
    <div className="hq-alert is-bad ot-note"><Icon name="alert-triangle" size={18} /><span>{s.msg}</span></div>
    <p className="ot-privacy"><Icon name="lock" size={16} /><span>{O.PRIVACY}</span></p>
    <div className="ot-btns">
      <button type="button" className="m3-btn is-filled" data-ot-retry onClick={() => { setS({ k: 'wait' }); s.retry(); }}><Icon name="refresh" size={20} /><span>Try again</span></button>
      <button type="button" className="m3-btn is-outlined" data-ot-skip onClick={() => out()}><span>Skip for now</span></button>
    </div>
  </>;
  const tone = s.k === 'result' ? s.r.tone : '';
  return (
    <section className={'ot-card' + (tone ? ' is-' + tone : '')} aria-live="polite" data-myr-checkin={s.k}>
      <TestBar />
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={s.k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }} transition={SPRING}>{body}</m.div>
      </AnimatePresence>
    </section>
  );
}

// Today's result, small, above the steps.
export function CheckedChip({ c }) {
  const O = OT();
  if (!c || !O) return null;
  const r = O.sayResult(c);
  return (
    <m.div id="ot-today-chip" className={'ot-chip is-' + r.tone} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
      <Icon name={r.icon} size={18} /><span><b>Checked In:</b> {r.title}{c.is_test && <> <em className="ot-testtag">Test</em></>}</span>
    </m.div>
  );
}
