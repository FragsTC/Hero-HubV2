// The steps' content. Laptops show one pane per step inside the wizard card (the same classes the previous page used,
// so css/page-field.css, css/hq-calm.css and the Christmas theme style it as before). Phones get the approved phone
// steps: truck rows, an hour stepper, then the same gear and review panes.
//
// No idle or looping animation. Motion marks a change you made: a pick's tick, the hour reading's bump, a returned
// tool leaving the list.
import React, { useEffect, useRef } from 'react';
import { AnimatePresence, useAnimate, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { api, F, MT, chosen, norm, num, fmtH, fmtHc, clock, first, initials, hoursCheck, tileState, plural, CONDS } from './data.js';

const Html = ({ html, className }) => <span className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html || '' }} />;
const Tick = ({ on, size = 14 }) => (
  <AnimatePresence initial={false}>
    {on && <m.span key="t" className="myr-tick" initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={SPRING}><Icon name="tick" size={size} /></m.span>}
  </AnimatePresence>
);

// ---------- who it's for ----------
export function PersonBox({ f, me, mgr, staff, onPerson }) {
  const p = f.person, you = !p.staff_id || p.staff_id === me.uid;
  const opts = [{ v: me.uid || '', n: (me.username || 'Me') + ' (me)' }].concat((staff || []).filter(s => s.user_id !== me.uid).map(s => ({ v: s.user_id, n: s.display_name })));
  return (
    <div className="md-who">
      <span className="fx-av">{initials(p.employee)}</span>
      <div><small>Who is this for?</small><strong>{p.employee || '—'}{you && <span className="fx-muted"> (you)</span>}</strong></div>
      {mgr && (
        <label className="md-who-change">Change <Icon name="chevron-down" size={14} />
          <select id="myr-person" aria-label="Who is this for?" value={p.staff_id || ''} onChange={e => onPerson(e.target.value)}>
            {opts.map(o => <option key={o.v} value={o.v}>{o.n}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

export function ModeSwitch({ mode, onMode }) {
  return (
    <div className="fx-seg fo-mode-seg" role="tablist" aria-label="Start or end">
      {[['start', 'sunrise', 'Start my day'], ['end', 'sunset', 'End my day']].map(([k, ic, label]) => (
        <button key={k} type="button" role="tab" className={mode === k ? 'on' : ''} aria-selected={mode === k} onClick={() => onMode(k)}>
          <Icon name={ic} size={18} /><span>{label}</span>
        </button>
      ))}
    </div>
  );
}

// ---------- step 1: trucks ----------
function OtherVehicle({ f, set }) {
  const other = f.truck === '__other', ref = useRef(null);
  useEffect(() => { if (other && ref.current && !f.otherTruck) ref.current.focus(); }, [other]);
  return <>
    <button type="button" className={'tk-other' + (other ? ' on' : '')} role="radio" aria-checked={other} onClick={() => set({ truck: '__other' })}>
      <span className="tk-plus"><Icon name="plus" size={22} /></span><span><strong>Other vehicle</strong><small>Maverick, a rental, a personal truck…</small></span>
    </button>
    {other && (
      <m.div className="fx-field tk-other-name" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
        <label htmlFor="myr-other-truck">Vehicle name</label>
        <input ref={ref} className="fx-input" id="myr-other-truck" maxLength={40} value={f.otherTruck} placeholder="e.g. Maverick" onChange={e => set({ otherTruck: e.target.value })} />
      </m.div>
    )}
  </>;
}

export function Miles({ f, set }) {
  const t = chosen(f), M = MT(), lm = t && M ? M.current(t, api().insp ? api().insp() : []) : null;
  return (
    <div className="fx-field tk-miles">
      <label htmlFor="myr-miles">Truck mileage <span className="fx-muted">· optional{lm ? ', last ' + M.miles(lm.miles) + ' mi' : ''}</span></label>
      <span className="fx-suffix">
        <input className="fx-input" id="myr-miles" inputMode="numeric" autoComplete="off" placeholder={lm ? M.miles(lm.miles) : 'Odometer reading'} value={f.miles}
          onChange={e => set({ miles: M ? M.cleanMileage(e.target.value) : e.target.value })} /><span>mi</span>
      </span>
      <small className="fx-muted">From the dashboard odometer. It keeps oil changes and tire rotations on schedule.</small>
    </div>
  );
}

function TruckRow({ t, f, usual, onPick }) {
  const a = api(), fd = F(), st = a.truckState(t), d = st.detail || { kind: 'pickup' }, on = f.truck === t, off = !!st.shop;
  const lr = fd.lastResult(st.last), lastBy = st.last ? (a.mine(st.last, f.person) ? 'You' : first(st.last.employee)) : '';
  let today;
  if (st.oos) today = [<b key="b"><span className="fx-dot bad" />In the shop</b>, <em key="e">Since {fd.when(st.oos.date)}</em>];
  else if (st.inactive) today = [<b key="b"><span className="fx-dot bad" />In the shop</b>, <em key="e">Marked by a manager</em>];
  else if (st.inUse && a.mine(st.inUse, f.person)) today = [<b key="b"><span className="fx-dot ok" />On the road</b>, <em key="e">With you since {clock(st.inUse.ts)}</em>];
  else if (st.inUse) today = [<b key="b"><span className="fx-dot warn" />On the road</b>, <em key="e">With {st.inUse.employee || 'someone'}</em>];
  else today = [<b key="b"><span className="fx-dot idle" />In the yard</b>, <em key="e">Available</em>];
  let tag = null;
  if (st.oos) tag = <span className="fx-pill bad"><span className="d" />Out of service{(st.oos.groundingFailed || [])[0] ? ', ' + String(st.oos.groundingFailed[0]).toLowerCase().replace(/ inspected$| working$/, '') + ' failed' : ''}</span>;
  else if (st.inactive) tag = <span className="fx-pill bad"><span className="d" />In the shop</span>;
  else if (st.inUse && !a.mine(st.inUse, f.person)) tag = <span className="fx-pill warn"><span className="d" />Out with {st.inUse.employee || 'someone'}</span>;
  else if (usual && norm(usual) === norm(t)) tag = <span className="fx-pill pri"><Icon name="history" size={13} />Your usual truck</span>;
  const sub = fd.subtitle(d);
  return (
    <button type="button" className={'tk-row' + (on ? ' on' : '') + (off ? ' off' : '')} role="radio" aria-checked={on} aria-disabled={off || undefined} data-truck={t} onClick={() => onPick(t)}>
      <Html className="tk-art" html={fd.truckArt(t, d.kind, 84)} />
      <span className="tk-id"><strong>{t}</strong>{sub && <small>{sub}</small>}{tag}</span>
      <span className="tk-sts">
        <span className="tk-st"><small>Engine hours</small><b>{st.hours ? fmtHc(st.hours.value) + ' h' : '—'}</b><em>{st.hours ? fd.when(st.hours.date, st.hours.ts, true) : 'No reading yet'}</em></span>
        <span className="tk-st"><small>Last inspection</small><b><span className={'fx-dot ' + lr.dot} />{st.last ? fd.when(st.last.date, st.last.date === window.assetToday() ? st.last.ts : 0) : 'None'}</b><em>{lr.text}{lastBy ? ', ' + lastBy : ''}</em></span>
        <span className="tk-st"><small>Today</small>{today}</span>
      </span>
      <span className="tk-radio"><Tick on={on} /></span>
    </button>
  );
}

export function TruckPane({ f, set, onPick, usual, who }) {
  const list = api().trucks();
  const o = f.mode === 'end' ? api().openShift(f.person) : null;
  return <>
    <h2 className="fx-h2">{f.mode === 'start' ? 'Which truck are you taking?' : 'Which truck are you bringing back?'}</h2>
    <p className="fx-help">{f.mode === 'start' ? 'Your usual truck is picked for you. A truck that’s out of service can’t be picked until a manager clears it.'
      : o ? <>You started on <strong>{o.truck}</strong> at {fmtHc(num(o.start))} h today.</> : 'No start-of-day reading for you today. Pick the truck you used.'}</p>
    {who}
    <div className="tk-list" role="radiogroup" aria-label="Truck">
      {list.map(t => <TruckRow key={t} t={t} f={f} usual={f.mode === 'start' ? usual : ''} onPick={onPick} />)}
      <OtherVehicle f={f} set={set} />
    </div>
    {f.mode === 'start' && <Miles f={f} set={set} />}
  </>;
}

const TRUCK_SVG = <svg className="myd-trsvg" width="44" height="26" viewBox="0 0 44 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M2 5h24v14H2zM26 9h9l6 6v4H26" /><circle cx="10" cy="20" r="3" /><circle cx="33" cy="20" r="3" /></svg>;

// Phones: drawn truck rows, the usual one first; three show and the rest fold under "Show N more trucks".
export function PhoneTrucks({ f, set, onPick, usual }) {
  const list = api().trucks().slice(), SHOW = 3;
  const u = f.mode === 'start' ? usual : '';
  if (u) { const ui = list.findIndex(t => norm(t) === norm(u)); if (ui > 0) list.unshift(list.splice(ui, 1)[0]); }
  const extra = Math.max(0, list.length - SHOW), open = f.trkAll || list.indexOf(f.truck) >= SHOW;
  const row = t => {
    const st = api().truckState(t), on = f.truck === t, off = !!st.shop, s = tileState(t, f.person), isU = u && norm(u) === norm(t);
    return (
      <button key={t} type="button" className={'myd-tr tk-row' + (on ? ' on' : '') + (off ? ' off' : '')} role="radio" aria-checked={on} aria-disabled={off || undefined} data-truck={t} onClick={() => onPick(t)}>
        {TRUCK_SVG}
        <span className="myd-trm"><b><span className="hq-plate">{t}</span></b><small>{isU ? 'Your usual, ' + s.charAt(0).toLowerCase() + s.slice(1) : s}</small></span>
        <span className="myd-trr" aria-hidden="true"><AnimatePresence initial={false}>{on && <m.i key="d" className="myr-dot" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={SPRING} />}</AnimatePresence></span>
      </button>
    );
  };
  return <>
    <div className="myd-trk myd-trl" role="radiogroup" aria-label="Truck">
      {list.slice(0, SHOW).map(row)}
      <AnimatePresence initial={false}>
        {extra > 0 && open && <m.div key="more" className="myd-trx" id="myr-trk-more" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>{list.slice(SHOW).map(row)}</m.div>}
      </AnimatePresence>
    </div>
    {extra > 0 && !open && <button type="button" className="myd-trshow" aria-controls="myr-trk-more" aria-expanded="false" onClick={() => set({ trkAll: true })}>Show {plural(extra, 'more truck')}</button>}
  </>;
}

// ---------- step 2: engine hours ----------
function Meter({ f, last, onHours }) {
  const v = String(f.hours || ''), ph = !v && last ? fmtH(last.value) : '', s = v || ph || '0.0';
  const parts = s.split('.'), ints = parts[0].replace(/\D/g, '').split(''), dec = parts.length > 1 ? parts[1].replace(/\D/g, '').slice(0, 1) : '';
  const cls = v ? '' : 'ph';
  return (
    <div className="eh-meter" id="myr-hours-meter">
      {ints.map((d, i) => <span key={i} className={cls + (v && i === ints.length - 1 && parts.length < 2 ? ' cur' : '')} aria-hidden="true">{d}</span>)}
      <i aria-hidden="true">.</i><span className={'dec ' + cls + (v && parts.length > 1 ? ' cur' : '')} aria-hidden="true">{dec || (v ? '\u00a0' : '0')}</span><u aria-hidden="true">h</u>
      <input id="myr-hours" type="text" inputMode="decimal" autoComplete="off" aria-label={(f.mode === 'start' ? 'Starting' : 'Ending') + ' engine hours'} value={v}
        onChange={e => onHours(e.target.value)} onFocus={e => e.target.parentNode.classList.add('focus')} onBlur={e => e.target.parentNode.classList.remove('focus')} />
    </div>
  );
}
export function CheckLine({ f, phone }) {
  const c = hoursCheck(f);
  if (!c.text) return phone ? null : <span>{c.help}</span>;
  return <>
    <span className={'fx-pill' + (c.tone ? ' ' + c.tone : '')}>{c.tone === 'ok' ? <Icon name="tick" size={13} /> : c.tone ? <Icon name="alert-triangle" size={13} /> : null}{c.text}</span>
    {c.help && <span>{c.help}</span>}
  </>;
}
export function HoursPane({ f, onHours }) {
  const t = chosen(f), fd = F(), lr = api().lastReading(t), rd = api().readings(t).slice(0, 3);
  return <>
    <h2 className="fx-h2">Engine hours, {t}</h2>
    <p className="fx-help">{f.mode === 'start' ? 'Read the hour meter on the dash before your first job. It goes on the PW Hours log as your start reading.' : 'Read the hour meter now. It goes on the PW Hours log as your end reading.'}</p>
    <div className="eh">
      <div className="eh-box">
        <label htmlFor="myr-hours"><Icon name="gauge" size={18} />{f.mode === 'start' ? 'Starting' : 'Ending'} engine hours</label>
        <Meter f={f} last={lr} onHours={onHours} />
        <div className="eh-ok" id="myr-used" aria-live="polite"><CheckLine f={f} /></div>
      </div>
      <div className="eh-ref">
        <h4><Icon name="history" size={16} />Recent readings, {t}</h4>
        {rd.length ? rd.map((r, i) => (
          <div key={i}><span>{fd.when(r.date)}, {r.kind}</span><b>{fmtHc(r.value)} h</b><small>{r.who || '—'}{r.ts ? ', ' + clock(r.ts) : ''}</small></div>
        )) : <p>No readings for this truck yet.</p>}
      </div>
    </div>
  </>;
}
export function PhoneHours({ f, onHours }) {
  const t = chosen(f), lr = api().lastReading(t), reduce = useReducedMotion();
  const [scope, animate] = useAnimate();
  function bump(d) {
    const n = num(f.hours), base = f.hours !== '' && isFinite(n) ? n : (lr ? lr.value : 0);
    onHours(Math.max(0, base + d).toFixed(1));
    if (!reduce && scope.current) animate(scope.current, { scale: [1, 1.12, 1] }, { duration: 0.35, ease: [0.3, 1.6, 0.5, 1] });
  }
  return <>
    <div className="pc-top myd-ch"><h3 className="pc-l">Engine hours, {t}</h3><span>{lr ? 'last ' + fmtH(lr.value) : 'no reading yet'}</span></div>
    <div className="myd-stp">
      <m.button type="button" whileTap={{ scale: 0.94 }} transition={SPRING} onClick={() => bump(-0.5)} aria-label="Half an hour less">−</m.button>
      <input ref={scope} id="myr-hours" type="text" inputMode="decimal" autoComplete="off" aria-label={(f.mode === 'start' ? 'Starting' : 'Ending') + ' engine hours'} value={f.hours}
        placeholder={lr ? fmtH(lr.value) : '0.0'} onChange={e => onHours(e.target.value)} />
      <m.button type="button" whileTap={{ scale: 0.94 }} transition={SPRING} onClick={() => bump(0.5)} aria-label="Half an hour more">+</m.button>
    </div>
    <p className="myd-muted">Read it off the hour meter on the dash.</p>
    <div className="myd-chk" id="myr-used" aria-live="polite"><CheckLine f={f} phone /></div>
  </>;
}

// ---------- step 3 (start): gear to take ----------
export function GearPane({ f, set }) {
  const a = api(), fd = F(), t = chosen(f), gear = a.availableGear(), q = norm(f.gearQuery), on = a.onTruck(t), G = a.GROUPS;
  const counts = {}; gear.forEach(i => { const g = a.groupOf(i); counts[g] = (counts[g] || 0) + 1; });
  const shown = gear.filter(i => (!f.gearCat || a.groupOf(i) === f.gearCat) && (!q || norm([i.tag, i.asset, i.category].join(' ')).indexOf(q) >= 0));
  const toggle = tag => set({ gear: Object.assign({}, f.gear, { [tag]: !f.gear[tag] }) });
  return <>
    <h2 className="fx-h2">Gear for today</h2>
    <p className="fx-help">{on.length ? 'What lives on ' + t + ' is already counted. ' : ''}Tap anything else you’re taking; it’s checked out to you when you submit.</p>
    {on.length > 0 && (
      <div className="gr-on"><div><h4>Already on {t}</h4><p>Stays with the truck, no check-out</p></div>
        <ul>{on.map(i => <li key={i.tag}><Icon name={fd.itemIcon(i)} size={18} />{i.asset || i.tag} <em>{i.tag}</em></li>)}</ul></div>
    )}
    <div className="gr-bar"><div className="fx-search"><Icon name="search" size={18} />
      <input className="fx-input" id="myr-gear-q" type="search" placeholder="Search gear or type a tag" aria-label="Search gear" value={f.gearQuery} onChange={e => set({ gearQuery: e.target.value })} /></div></div>
    {gear.length > 0 && (
      <div className="gr-chips" role="group" aria-label="Filter gear">
        <button type="button" className={'fx-chip' + (!f.gearCat ? ' on' : '')} aria-pressed={!f.gearCat} onClick={() => set({ gearCat: '' })}>All <b>{gear.length}</b></button>
        {Object.keys(G).filter(g => counts[g]).map(g => (
          <button key={g} type="button" className={'fx-chip' + (f.gearCat === g ? ' on' : '')} aria-pressed={f.gearCat === g} onClick={() => set({ gearCat: g })}>
            <Icon name={g} size={16} />{G[g]} <b>{counts[g]}</b></button>
        ))}
      </div>
    )}
    <div className="gr-list">
      {!gear.length ? <div className="fx-empty"><strong>No gear is available right now</strong>Everything is checked out or in repair.</div> : <>
        {shown.map(i => {
          const sel = !!f.gear[i.tag];
          return (
            <label key={i.tag} className={'gr-row' + (sel ? ' on' : '')}>
              <input type="checkbox" className="fo-gear-cb" value={i.tag} checked={sel} onChange={() => toggle(i.tag)} />
              <span className="gr-cb" aria-hidden="true"><Tick on={sel} size={13} /></span>
              <span className="gr-ic"><Icon name={fd.itemIcon(i)} size={22} /></span>
              <span><strong>{i.asset || i.tag}</strong><small>{i.tag}, {i.condition || 'Good'}</small></span>
              <span className="r">{a.location(i)}</span>
            </label>
          );
        })}
        {!shown.length && <div className="fx-empty">No gear matches.</div>}
      </>}
    </div>
  </>;
}

// ---------- step 3 (end): gear check ----------
// Every tool still checked out, each with one tap: Return (with its condition) or Leave on the truck. Each tap saves.
export function GearCheck({ f, me, compact, onGear, onCond, onGo }) {
  const a = api(), fd = F(), gear = a.myGear(f.person), t = chosen(f), n = gear.length;
  const who = f.person.staff_id && f.person.staff_id !== me.uid ? f.person.employee : '';
  const done = f.gearDone.length ? (
    <ul className="gc-done" aria-label="Done today">
      <AnimatePresence initial={false}>{f.gearDone.map(g => (
        <m.li key={g.tag} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}><Icon name="tick" size={14} />
          <span>{g.act === 'truck' ? g.name + ' left on ' + g.truck : g.name + ' returned' + (g.cond && g.cond !== 'Good' ? ' (' + g.cond + ')' : '')}</span></m.li>
      ))}</AnimatePresence>
    </ul>
  ) : null;
  if (!n) return <>
    <p className={'gc-ok' + (compact ? ' is-compact' : '')}><Icon name="check-circle" size={18} /><span>All {who ? who + '’s' : 'your'} gear is returned{f.gearDone.length ? '.' : ', nothing is checked out.'}</span></p>
    {!compact && done}
  </>;
  const head = (
    <div className="gc-head"><span className="gc-n">{n}</span><div>
      <strong>{who ? who + ' still has ' : 'You still have '}{plural(n, 'tool')} checked out</strong>
      <span>{compact ? gear.map(i => i.asset || i.tag).join(', ') + '. You can end your day now; ' + (n === 1 ? 'it stays' : 'they stay') + ' checked out to ' + (who || 'you') + '.'
        : 'Return each one, or leave it on ' + (t || 'the truck') + ' for tomorrow. You can end your day either way.'}</span>
    </div></div>
  );
  if (compact) return <div className="gc is-compact">{head}<button type="button" className="fx-link" onClick={() => onGo(3)}>Sort out gear</button></div>;
  return <>
    <div className="gc">{head}
      <ul className="gc-list">
        <AnimatePresence initial={false}>
          {gear.map(i => {
            const busy = f.gearBusy[i.tag], cond = f.cond[i.tag] || 'Good', name = i.asset || i.tag;
            return (
              <m.li key={i.tag} className="gc-row" exit={{ opacity: 0, x: 40, transition: { duration: 0.25 } }}>
                <span className="gr-ic"><Icon name={fd ? fd.itemIcon(i) : 'tool'} size={22} /></span>
                <span className="gc-name"><strong>{name}</strong><small>{i.tag}{i.status === 'Needs Repair' ? ', reported for repair' : ''}</small></span>
                <span className="gc-acts">
                  <select className="fx-input gc-cond" aria-label={'Condition of ' + name} value={cond} disabled={!!busy} onChange={e => onCond(i.tag, e.target.value)}>
                    {CONDS.map(c => <option key={c}>{c}</option>)}
                  </select>
                  <button type="button" className="fx-btn primary" disabled={!!busy} onClick={() => onGear(i.tag, 'return')}>{busy === 'return' ? 'Saving…' : <><Icon name="swap" size={16} />Return</>}</button>
                  {t && <button type="button" className="fx-btn" disabled={!!busy} onClick={() => onGear(i.tag, 'truck')}>{busy === 'truck' ? 'Saving…' : <><Icon name="pickup" size={16} />Leave on {t}</>}</button>}
                </span>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
    {done}
  </>;
}

// ---------- step 4: review ----------
export function Review({ f, me, set, onGo, onGear, onCond }) {
  const t = chosen(f), a = api();
  const Row = ({ k, v, step }) => <div><span>{k}</span><b>{v}</b>{step ? <button type="button" className="fx-link" onClick={() => onGo(step)}>Edit</button> : <span />}</div>;
  const notes = (
    <div className="fx-field myr-notes">
      <label htmlFor="myr-notes">Notes <span className="fx-muted">Optional</span></label>
      <textarea className="fx-input" id="myr-notes" rows={2} placeholder={f.mode === 'start' ? 'Saved with your PW Hours start' : 'Anything the next shift should know?'} value={f.notes} onChange={e => set({ notes: e.target.value })} />
    </div>
  );
  if (f.mode === 'start') {
    const sel = Object.keys(f.gear).filter(k => f.gear[k]), inv = a.inventory(), plate = a.plate(t), mil = MT() ? MT().parseMileage(f.miles) : null;
    return <>
      <h2 className="fx-h2">Ready to roll</h2><p className="fx-help">One submit logs your start on PW Hours and checks out your gear.</p>
      <div className="rv">
        <Row k="Truck" v={t + (plate ? ', ' + plate : '')} step={1} />
        <Row k="Who" v={f.person.employee} step={1} />
        <Row k="Starting engine hours" v={fmtHc(num(f.hours)) + ' h'} step={2} />
        {mil ? <Row k="Truck mileage" v={MT().miles(mil) + ' mi'} step={1} /> : null}
        <Row k="Gear checked out" v={sel.length ? sel.map(tg => tg + ' ' + String((inv[tg] && inv[tg].asset) || '').split(/[ ,]/).slice(-1)[0]).join(', ') : 'None'} step={3} />
      </div>
      {notes}
    </>;
  }
  const s = a.startToday(t), used = s ? num(f.hours) - num(s.start) : null;
  return <>
    <h2 className="fx-h2">Wrap up</h2><p className="fx-help">One submit logs your end reading on PW Hours.</p>
    <div className="rv">
      <Row k="Truck" v={t} step={1} />
      <Row k="Who" v={f.person.employee} step={1} />
      <Row k="Ending engine hours" v={fmtHc(num(f.hours)) + ' h'} step={2} />
      <Row k="Used today" v={used != null && used >= 0 ? fmtHc(used) + ' h' : '—'} step={0} />
    </div>
    <GearCheck f={f} me={me} compact onGear={onGear} onCond={onCond} onGo={onGo} />
    {notes}
  </>;
}

// ---------- the summary beside the wizard (laptops) ----------
export function Receipt({ f }) {
  const t = chosen(f), a = api(), lr = t ? a.lastReading(t) : null, plate = t ? a.plate(t) : '';
  const hours = isFinite(num(f.hours)) && f.hours !== '' ? fmtHc(num(f.hours)) + ' h' : null;
  let items;
  if (f.mode === 'start') {
    const sel = Object.keys(f.gear).filter(k => f.gear[k]).length, ot = t ? a.onTruck(t).length : 0;
    items = [['Truck', t ? t + (plate ? ', ' + plate : '') : 'Pick a truck', ''], ['Engine hours', hours || (lr ? 'Last: ' + fmtHc(lr.value) + ' h' : 'Read the hour meter'), ''],
      ['Gear', sel ? plural(sel, 'item') + ' to check out' : (ot ? ot + ' on the truck, extras optional' : 'Extras optional'), '']];
  } else {
    const s = t ? a.startToday(t) : null, still = a.myGear(f.person).length;
    items = [['Truck', t ? t + (plate ? ', ' + plate : '') : 'Pick a truck', ''],
      ['Engine hours', hours ? hours + (s ? ', used ' + fmtHc(num(f.hours) - num(s.start)) + ' h' : '') : (s ? 'Started at ' + fmtHc(num(s.start)) + ' h' : 'Read the hour meter'), ''],
      ['Gear check', still ? plural(still, 'tool') + ' still with you' : (f.gearDone.length ? 'All returned' : 'Nothing checked out'), still && f.step > 3 ? 'warn' : '']];
  }
  return (
    <aside className="md-rc fx-card" aria-label="Summary">
      <h3>{f.mode === 'start' ? 'Today’s start' : 'Today’s end'}</h3>
      <p>{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, {f.person.employee || ''}</p>
      <ol>{items.map((x, i) => {
        const k = i + 1; let c = k < f.step ? 'done' : k === f.step ? 'cur' : 'todo';
        if (x[2] && k < f.step) c = x[2];
        return <li key={k} className={c}><span className="st">{c === 'done' ? <Icon name="tick" size={13} /> : c === 'warn' ? '!' : k}</span><div><strong>{x[0]}</strong><span>{x[1]}</span></div></li>;
      })}</ol>
      <div className="md-rc-note"><Icon name="info" size={18} /><span>{f.mode === 'start' ? 'Submitting logs your PW Hours start and checks out your gear in one go.' : 'Submitting logs your PW Hours end. Gear you return or leave on the truck is saved as you tap.'}</span></div>
    </aside>
  );
}

// The line between Back and Next on laptops.
export function FootSum({ f }) {
  const t = chosen(f), a = api(), lr = t ? a.lastReading(t) : null, sel = Object.keys(f.gear).filter(k => f.gear[k]).length;
  if (f.mode === 'end') {
    if (f.step === 1) { const s = t ? a.startToday(t) : null; return t ? <><b>{t}</b>{s ? ', started at ' + fmtHc(num(s.start)) + ' h' : ''}</> : 'Pick the truck you used'; }
    if (f.step === 2) return isFinite(num(f.hours)) ? <>Reading <b>{fmtHc(num(f.hours))} h</b></> : 'Read the hour meter';
    if (f.step === 3) { const b = a.myGear(f.person).length; return b ? <><b>{plural(b, 'tool')}</b> still checked out</> : 'All your gear is returned'; }
    return t + ', ' + fmtHc(num(f.hours)) + ' h';
  }
  if (f.step === 1) return t ? <><b>{t}</b>{lr ? ', ' + fmtHc(lr.value) + ' h last reading' : ''}</> : 'Pick a truck';
  if (f.step === 2) return isFinite(num(f.hours)) ? <>Reading <b>{fmtHc(num(f.hours))} h</b></> : (lr ? 'Last reading ' + fmtHc(lr.value) + ' h' : 'Read the hour meter');
  if (f.step === 3) return <><b>{plural(sel, 'item')}</b> to check out</>;
  return t + ', ' + fmtHc(num(f.hours)) + ' h, ' + plural(sel, 'item');
}
