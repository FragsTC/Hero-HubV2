// My Day (Operations > My Day) in React: Start my day and End my day.
//
// Start my day is one stepper: (On-Time check-in first, when today asks for one) truck, engine-hour reading (the PW
// Hours "Start" entry, with the optional truck mileage), gear to check out, then one submit. End my day mirrors it:
// truck (today's by default), the end reading, check gear back in (each tap saves), notes, submit. The person comes
// from the sign-in; managers may file for someone else. It never files a truck inspection: managers do those weekly
// on the Trucks page. The data and the saves stay in js/fieldops.js (window.foApi).
//
// No idle or looping animation, no blur. Steps slide in from the side you're heading; reduced motion gets the end
// state straight away (MotionConfig in index.jsx).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { reload, useResource } from '../home/data/resource.js';
import { snack } from '../home/data/legacy.js';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { Confirm } from './Confirm.jsx';
import { bridge } from './bridge.js';
import { api, mydayRes, STEPS, SHORT, HEADS, chosen, norm, check, cleanHours, nowLine, timeOf, afterSave, errText } from './data.js';
import { CheckIn, CheckedChip, gateNeeded } from './CheckIn.jsx';
import { Hero, Big, HeroSteps, LiveClock } from './Hero.jsx';
import { PersonBox, ModeSwitch, TruckPane, PhoneTrucks, Miles, HoursPane, PhoneHours, GearPane, GearCheck, Review, Receipt, FootSum } from './Panes.jsx';
import { Result } from './Result.jsx';

function blank(mode, person) {
  return { mode, step: 1, truck: '', otherTruck: '', hours: '', miles: '', notes: '', gear: {}, cond: {}, gearCat: '', gearQuery: '', person, gearDone: [], gearBusy: {}, trkAll: false };
}
function useStaff(on) {
  const [rows, setRows] = useState(() => window.fieldStaffCache || null);
  useEffect(() => {
    if (!on || typeof window.fieldStaffList !== 'function') return;
    let live = true;
    window.fieldStaffList().then(r => { if (live) setRows(r || []); }).catch(() => {});
    return () => { live = false; };
  }, [on]);
  return rows || [];
}
// The usual truck when it isn't in the shop.
function usualPick(f) {
  if (f.truck || f.mode !== 'start') return f.truck;
  const u = api().usual(f.person); if (!u) return '';
  const hit = api().trucks().find(t => norm(t) === norm(u));
  return hit && !api().truckState(hit).shop ? hit : '';
}

export function MyDayPage({ screen }) {
  const { user } = useAuth();
  const me = useMemo(() => ({ uid: (user && user.uid) || '', username: (user && user.username) || '' }), [user]);
  const phone = useMedia('(max-width: 1023px)');
  const state = useResource(me.uid ? mydayRes : null);
  const mgr = !!(api() && api().isMgr());
  const staff = useStaff(mgr && !!me.uid);
  const [phase, setPhase] = useState('loading');      // loading | error | checkin | steps | done
  const [f, setF] = useState(() => blank('start', { employee: me.username, staff_id: me.uid || undefined }));
  const [dir, setDir] = useState(1);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);                // { msg, ok, go }
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);          // { mode, ok, title, lines, offline, truck, since }
  const [counted, setCounted] = useState(null);
  const [hero, setHero] = useState({ big: 'Check In', sub: 'Check in first' });
  const [moreOpen, setMoreOpen] = useState(false);
  const tok = useRef(0), phaseRef = useRef(phase), fRef = useRef(f); phaseRef.current = phase; fRef.current = f;
  const set = patch => { setErr(''); setF(x => Object.assign({}, x, typeof patch === 'function' ? patch(x) : patch)); };
  const ready = !!(state.data && api() && api().loaded());

  // Opening the screen (or Start / End My Day from Home or the palette) starts the flow. With no mode it picks End when
  // there's an open shift today. A result on screen stays when the screen is opened again with no mode.
  async function init(reqMode) {
    if (!reqMode && phaseRef.current === 'done') return;
    const token = ++tok.current;
    setPhase('loading'); setErr(''); setAsk(null); setResult(null); setMoreOpen(false); setCounted(null);
    try { await reload(mydayRes); } catch (e) { /* the state says so */ }
    if (token !== tok.current) return;
    if (!api() || !api().loaded()) { setPhase('error'); return; }
    const cur = fRef.current.person, isMgr = !!(api() && api().isMgr());
    const person = cur && isMgr && cur.employee ? cur : { employee: me.username, staff_id: me.uid || undefined };
    const mode = reqMode || (api().openShift(person) ? 'end' : 'start');
    const next = blank(mode, person);
    if (mode === 'end') { const o = api().openShift(person); if (o) next.truck = o.truck; }
    if (mode === 'start' && gateNeeded()) { setF(next); setHero({ big: 'Check In', sub: 'Checking today…' }); setPhase('checkin'); return; }
    next.truck = usualPick(next);
    setF(next); setDir(1); setPhase('steps');
  }
  function passGate(c) {
    setCounted(c || null);
    setF(x => Object.assign({}, x, { truck: usualPick(x) }));
    setPhase('steps');
  }
  function leaveGate() { if (typeof window.goTo === 'function') window.goTo('ontime'); }

  useEffect(() => {
    bridge.attach({ open: mode => init(mode || null) });
    return () => bridge.detach();
  });
  // The screen opening (menu, dock, a restored screen) starts it, like the legacy page's observer did.
  useEffect(() => {
    if (!screen) return undefined;
    let was = screen.classList.contains('active');
    if (was) init(bridge.pending());
    const ob = new MutationObserver(() => { const on = screen.classList.contains('active'); if (on && !was) init(bridge.pending()); was = on; });
    ob.observe(screen, { attributes: true, attributeFilter: ['class'] });
    return () => ob.disconnect();
  }, [screen, me.uid]);

  // ---------- actions ----------
  function setMode(mode) {
    if (mode === f.mode && phase === 'steps') return;
    if (mode === 'start' && gateNeeded() && !mgr) { init('start'); return; }   // through the On-Time check-in, like Start My Day
    const next = blank(mode, mgr ? f.person : { employee: me.username, staff_id: me.uid || undefined });
    if (mode === 'end') { const o = api().openShift(next.person); if (o) next.truck = o.truck; }
    next.truck = usualPick(next);
    setErr(''); setDir(mode === 'end' ? 1 : -1); setF(next); setPhase('steps'); setResult(null);
  }
  function setPerson(uid) {
    let person = { employee: me.username, staff_id: me.uid || undefined };
    if (uid && uid !== me.uid) { const s = staff.find(r => r.user_id === uid); if (s) person = { employee: s.display_name, staff_id: s.user_id }; }
    set(x => {
      const n = { person, gear: {}, cond: {}, gearDone: [] };
      if (x.mode === 'end') { const o = api().openShift(person); n.truck = o ? o.truck : x.truck; }
      else n.truck = usualPick(Object.assign({}, x, { person, truck: '' }));
      return n;
    });
  }
  function pick(t) {
    if (t !== '__other' && api().truckState(t).shop) { setErr(t + ' is in the shop. Pick another truck.'); return; }
    set({ truck: t });
  }
  const onHours = v => set({ hours: cleanHours(v) });
  function go(n) { setDir(n > f.step ? 1 : -1); set({ step: Math.max(1, Math.min(STEPS[f.mode].length, n)) }); }
  function step(delta) {
    if (delta < 0) return go(f.step - 1);
    const c = check(f);
    if (c.error) { setErr(c.error); return; }
    if (c.ask) { setAsk(Object.assign({}, c.ask, { go: () => go(f.step + 1) })); return; }
    go(f.step + 1);
  }
  // Focus the reading when its step opens empty, and keep the top of the card in view.
  const top = useRef(null);
  useEffect(() => {
    if (phase !== 'steps') return;
    const t = setTimeout(() => { const el = document.getElementById('myr-hours'); if (el && !el.value) try { el.focus({ preventScroll: true }); } catch (e) { /* fine */ } }, 60);
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
    return () => clearTimeout(t);
  }, [f.step, phase]);

  async function gearTap(tag, act) {
    if (f.gearBusy[tag]) return;
    const t = chosen(f);
    if (act === 'truck' && !t) { setErr('Pick the truck first.'); return; }
    set(x => ({ gearBusy: Object.assign({}, x.gearBusy, { [tag]: act }) }));
    try {
      const g = await api().saveGear({ person: f.person, tag, act, truck: t, cond: f.cond[tag] || 'Good' });
      set(x => { const b = Object.assign({}, x.gearBusy); delete b[tag]; return { gearBusy: b, gearDone: x.gearDone.concat([g]) }; });
      snack(act === 'truck' ? g.name + ' is on ' + g.truck + '.' : g.name + ' returned' + (g.cond !== 'Good' ? ', flagged for repair.' : '.'));
      afterSave();
    } catch (e) {
      set(x => { const b = Object.assign({}, x.gearBusy); delete b[tag]; return { gearBusy: b }; });
      setErr('Couldn’t save ' + tag + ': ' + errText(e));
    }
  }
  const setCond = (tag, c) => set(x => ({ cond: Object.assign({}, x.cond, { [tag]: c }) }));

  async function submit() {
    const a = api(), t = chosen(f), start = f.mode === 'start';
    const c = check(Object.assign({}, f, { step: 2 }));
    if (!t || c.error) { setErr(c.error || 'Truck and engine hours are needed.'); return; }
    if (start && f.truck !== '__other' && a.truckState(t).shop) { setErr(t + ' is out of service. Pick another truck.'); go(1); return; }
    setSaving(true); setErr('');
    let r;
    try {
      r = start ? await a.saveStart({ person: f.person, truck: t, hours: f.hours, miles: f.miles, notes: f.notes, gear: Object.keys(f.gear).filter(k => f.gear[k]) })
        : await a.saveEnd({ person: f.person, truck: t, hours: f.hours, notes: f.notes, gearDone: f.gearDone });
    } catch (e) { setSaving(false); setErr('Couldn’t save the ' + (start ? 'start' : 'end') + ' hours: ' + errText(e)); return; }
    setSaving(false);
    setResult({ mode: f.mode, ok: !r.failed, offline: r.offline, lines: r.lines, truck: t, since: start ? (r.pw && r.pw.ts) || Date.now() : 0,
      title: start ? (r.failed ? 'Day started, with problems' : 'You’re set for the day') : (r.failed ? 'Day ended, with problems' : 'Day ended') });
    setPhase('done');
    afterSave();
  }
  function restart() { if (result && result.mode === 'end') { setResult(null); setPhase('loading'); if (window.goHome) window.goHome(); return; } setResult(null); init('start'); }

  // ---------- drawing ----------
  const names = STEPS[f.mode], last = names.length;
  let heroEl = null;
  if (phone) {
    const o = ready && phase !== 'loading' ? api().openShift(f.person) : null;
    if (phase === 'checkin') heroEl = <Hero icon="clock-hour-4" sub="Check in first"><Big>{hero.big}</Big>{hero.sub && <p className="pgh-sub">{hero.sub}</p>}</Hero>;
    else if (phase === 'done' && result) {
      heroEl = result.mode === 'start' && result.ok
        ? <Hero icon="sun" sub="On the clock"><LiveClock since={(o && o.ts) || result.since} line={(result.truck || (o && o.truck) || '') + ', started ' + timeOf((o && o.ts) || result.since)} /></Hero>
        : <Hero icon={result.mode === 'end' ? 'sunset' : 'sun'} sub={result.mode === 'end' ? 'Day done' : 'Day started'}><Big>{result.mode === 'end' ? 'See you tomorrow' : 'Check the list below'}</Big></Hero>;
    } else if (phase === 'steps') {
      const sub = o && o.ts ? 'On the clock since ' + timeOf(o.ts) : f.mode === 'end' ? 'Ending your day' : 'Not started';
      heroEl = <Hero icon={f.mode === 'end' ? 'sunset' : 'sun'} sub={sub}><Big>{HEADS[f.mode][f.step - 1]}</Big><HeroSteps names={names} short={SHORT[f.mode]} step={f.step} /></Hero>;
    } else heroEl = <Hero icon="sun" sub={phase === 'error' ? 'Not loaded' : 'Loading your day…'}><Big>{phase === 'error' ? 'Couldn’t load' : 'My Day'}</Big></Hero>;
  }

  const errEl = (
    <AnimatePresence>{err && <m.p key={err} className="myr-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}><Icon name="alert-triangle" size={16} />{err}</m.p>}</AnimatePresence>
  );
  const who = <PersonBox f={f} me={me} mgr={mgr} staff={staff} onPerson={setPerson} />;
  const slide = { initial: { opacity: 0, x: 24 * dir }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 * dir, transition: { duration: 0.15 } }, transition: SPRING };
  const pane = () => {
    if (f.step === 1) return f.mode === 'end' ? <TruckPane f={f} set={set} onPick={pick} usual="" who={who} /> : <TruckPane f={f} set={set} onPick={pick} usual={api().usual(f.person)} who={who} />;
    if (f.step === 2) return <HoursPane f={f} onHours={onHours} />;
    if (f.step === 3) return f.mode === 'start' ? <GearPane f={f} set={set} /> : <><h2 className="fx-h2">Gear check</h2><GearCheck f={f} me={me} onGear={gearTap} onCond={setCond} onGo={go} /></>;
    return <Review f={f} me={me} set={set} onGo={go} onGear={gearTap} onCond={setCond} />;
  };
  const submitBtn = cls => (
    <m.button type="button" className={cls} id="myr-submit" disabled={saving} whileTap={{ scale: 0.97 }} transition={SPRING} onClick={submit}>
      {saving ? 'Saving…' : f.mode === 'start' ? 'Start my day' : 'End my day'}{!saving && !phone && <Icon name="check" size={18} />}
    </m.button>
  );
  const stepsBar = (
    <div className="md-steps">
      <div className="md-steps-h"><strong>{names[f.step - 1]}</strong><span>Step {f.step} of {last}</span></div>
      <ol className="md-seg" style={{ '--n': last }} aria-label={(f.mode === 'start' ? 'Start my day' : 'End my day') + ' steps'}>
        {names.map((s, i) => {
          const k = i + 1, c = k < f.step ? 'done' : k === f.step ? 'cur' : '';
          return <li key={s} className={c} aria-current={k === f.step ? 'step' : undefined}><i><m.b initial={false} animate={{ scaleX: k <= f.step ? 1 : 0 }} transition={SPRING} /></i><span>{k < f.step && <Icon name="tick" size={13} />}{s}</span></li>;
        })}
      </ol>
    </div>
  );

  let body;
  if (phase === 'loading') body = <div className="fx-card myr-state"><div className="rh-loading" aria-label="Loading your day"><span style={{ width: '70%' }} /><span style={{ width: '85%' }} /><span style={{ width: '55%' }} /></div><div className="fx-empty">Loading your day…</div></div>;
  else if (phase === 'error') body = <div className="fx-card myr-state"><div className="fx-empty"><strong>Couldn’t load today’s records</strong>Check your connection and try again.</div>
    <button type="button" className="fx-btn primary" onClick={() => init(f.mode)}>Try again</button></div>;
  else if (phase === 'checkin') body = <CheckIn onPass={passGate} onLeave={leaveGate} onHero={setHero} />;
  else if (phase === 'done' && result) body = <Result r={result} onRestart={restart} />;
  else if (phone) {
    const t = chosen(f);
    let card;
    if (f.step === 1) card = <>
      <div className="pc-top myd-ch"><h3 className="pc-l">{f.mode === 'start' ? 'Which truck are you taking?' : 'Which truck are you bringing back?'}</h3></div>
      <div className="pc-h myd-pick" aria-live="polite">{t || (f.truck === '__other' ? 'Other vehicle' : 'Pick a truck')}</div>
      <PhoneTrucks f={f} set={set} onPick={pick} usual={f.mode === 'start' ? api().usual(f.person) : ''} />
    </>;
    else if (f.step === 2) card = <PhoneHours f={f} onHours={onHours} />;
    else card = <div className="myd-pane">{pane()}</div>;
    body = (
      <div className="myd-p" data-mode={f.mode}>
        {stepsBar}
        <section className="pc pc-b myd-card">
          <AnimatePresence mode="wait" initial={false}><m.div key={f.mode + f.step} {...slide}>{card}</m.div></AnimatePresence>
        </section>
        {errEl}
        <div className="myd-foot">
          {f.step > 1 && <m.button type="button" className="myd-back" whileTap={{ scale: 0.94 }} transition={SPRING} onClick={() => step(-1)} aria-label="Back"><Icon name="chevron-left" size={22} /></m.button>}
          {f.step < last ? <m.button type="button" className="myd-go" id="myr-next" whileTap={{ scale: 0.98 }} transition={SPRING} onClick={() => step(1)}>Next</m.button> : submitBtn('myd-go fo-submit')}
        </div>
        {f.step === 1 && (
          <div className="myd-more myr-more">
            <button type="button" className="myr-more-h" aria-expanded={moreOpen || f.truck === '__other'} aria-controls="myr-more-b" onClick={() => setMoreOpen(o => !(o || f.truck === '__other'))}>
              More options<m.span className="myr-chev" animate={{ rotate: moreOpen || f.truck === '__other' ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={18} /></m.span>
            </button>
            <AnimatePresence initial={false}>
              {(moreOpen || f.truck === '__other') && (
                <m.div key="b" id="myr-more-b" className="myd-more-b" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }} transition={SPRING}>
                  <ModeSwitch mode={f.mode} onMode={setMode} />
                  {who}
                  <button type="button" className={'tk-other' + (f.truck === '__other' ? ' on' : '')} role="radio" aria-checked={f.truck === '__other'} onClick={() => pick('__other')}>
                    <span className="tk-plus"><Icon name="plus" size={22} /></span><span><strong>Other vehicle</strong><small>Maverick, a rental, a personal truck…</small></span>
                  </button>
                  {f.truck === '__other' && <div className="fx-field tk-other-name"><label htmlFor="myr-other-truck">Vehicle name</label>
                    <input className="fx-input" id="myr-other-truck" maxLength={40} value={f.otherTruck} placeholder="e.g. Maverick" autoFocus onChange={e => set({ otherTruck: e.target.value })} /></div>}
                  {f.mode === 'start' && <Miles f={f} set={set} />}
                </m.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    );
  } else {
    body = (
      <div className="md-grid">
        <section className="md-wiz fx-card" data-mode={f.mode}>
          <div className="md-head"><ModeSwitch mode={f.mode} onMode={setMode} /><span className="md-date">{nowLine()}</span></div>
          {stepsBar}
          <div className="md-pane fo-pane">
            <AnimatePresence mode="wait" initial={false}><m.div key={f.mode + f.step} {...slide}>{pane()}</m.div></AnimatePresence>
          </div>
          {errEl}
          <footer className="md-foot">
            <button type="button" className="fx-btn ghost" onClick={() => step(-1)} disabled={f.step === 1} aria-label="Back"><Icon name="chevron-left" size={18} /><span className="lbl">Back</span></button>
            <span className="md-foot-sum" id="myr-foot-sum"><FootSum f={f} /></span>
            {f.step < last
              ? <m.button type="button" className="fx-btn primary lg" id="myr-next" whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => step(1)}>Next: {names[f.step]}<Icon name="chevron-right" size={18} /></m.button>
              : submitBtn('fx-btn primary lg fo-submit')}
          </footer>
        </section>
        <Receipt f={f} />
      </div>
    );
  }

  return (
    <div className="myr" ref={top} data-myr-phase={phase} data-no-tc>
      {heroEl}
      {phase === 'steps' && <CheckedChip c={counted} />}
      {body}
      <Confirm ask={ask} onCancel={() => setAsk(null)} onOk={() => { const a = ask; setAsk(null); if (a && a.go) a.go(); }} />
    </div>
  );
}
