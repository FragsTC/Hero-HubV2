// Review (admins and managers): requests waiting on you first, each opening in place with coverage, the handbook
// flags, a note for the person and Decline / Approve. Then every request (sick days can be taken back), PTO balances
// and the weather-day tracker.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Avatar, HaloToggleGroup, Icon, LinkButton, Reveal, SPRING } from '../home/ui/index.jsx';
import { Card, BalanceBar, Badge, Empty, Sheet, MonthStep, stepMonth } from './ui.jsx';
import * as M from './model.js';
import { decide, markSick, setAnnual, sickTakeBack, snack } from './actions.js';

const byDate = (a, b) => (M.datesOf(a).slice().sort()[0] || '').localeCompare(M.datesOf(b).slice().sort()[0] || '');

function Decision({ S, r }) {
  const [note, setNote] = useState(''), [busy, setBusy] = useState('');
  const flags = (r.flags || []).filter(f => M.FLAG_TEXT[f]), cov = M.coverageLine(S, r), b = M.balance(S, r.staff_id, r.employee);
  const go = async st => { setBusy(st); const ok = await decide(r.id, st, note.trim()); if (!ok) setBusy(''); };
  return (
    <div className="rt-drawer">
      <dl className="rh-kv">
        <div><dt>Days</dt><dd>{M.datesOf(r).slice().sort().map(M.fmtDate).join(', ')}</dd></div>
        <div><dt>PTO left</dt><dd>{b.available} hrs</dd></div>
        {M.kindWord(r) && <div><dt>Type</dt><dd>{M.kindWord(r)}</dd></div>}
        {r.note && <div><dt>Their note</dt><dd>{r.note}</dd></div>}
      </dl>
      <p className={'rt-cov is-' + cov.risk} data-rt-cov={cov.risk}><Icon name={cov.risk === 'low' ? 'check-circle' : 'alert-triangle'} size={16} />
        <span>{cov.risk === 'low' ? 'Coverage clear: nobody else is off those days.' : (cov.risk === 'high' ? 'High' : 'Medium') + ' coverage risk. ' + cov.text}</span></p>
      {flags.length > 0 && <p className="rt-flagline">Approving overrides the handbook rule ({flags.map(f => M.FLAG_TEXT[f].toLowerCase()).join(', ')}).</p>}
      <label className="rt-field"><span className="rt-label">Note to {r.employee.split(' ')[0] || 'them'} (optional)</span>
        <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} data-rt-dnote /></label>
      <div className="rh-acts">
        <button type="button" className="rh-btn is-ghost rt-deny" onClick={() => go('denied')} disabled={!!busy} data-rt-deny>{busy === 'denied' ? 'Declining…' : 'Decline'}</button>
        <button type="button" className="rh-btn is-primary rt-approve" onClick={() => go('approved')} disabled={!!busy} data-rt-approve><Icon name="check" size={15} /><span>{busy === 'approved' ? 'Approving…' : 'Approve'}</span></button>
      </div>
    </div>
  );
}

export function WaitingCard({ S, focus }) {
  const pend = M.waitingOnMe(S).sort(byDate), others = M.adminOnly(S).sort(byDate);
  const [open, setOpen] = useState(() => (pend[0] ? pend[0].id : ''));
  useEffect(() => { if (focus) setOpen(focus); }, [focus]);
  return (
    <Card id="waiting" title="Waiting on you" icon="check-circle" count={pend.length}>
      {!pend.length && !others.length ? <Empty title="All caught up" sub="New requests show up here, and you get a notification." /> : (
        <ul className="rt-rows">
          <AnimatePresence initial={false}>
            {pend.map(r => {
              const on = open === r.id, flags = (r.flags || []).filter(f => M.FLAG_TEXT[f]);
              return (
                <m.li key={r.id} className={'rt-row is-x' + (on ? ' is-open' : '')} data-rt-req={r.id} layout="position" transition={SPRING}
                  exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}>
                  <button type="button" className="rt-row-btn" aria-expanded={on} onClick={() => setOpen(on ? '' : r.id)}>
                    <Avatar name={r.employee} />
                    <span className="rt-row-t"><b>{r.employee}</b><small>{M.datesTitle(M.datesOf(r))}, {M.hoursOf(r)} hrs{M.kindWord(r) ? ', ' + M.kindWord(r) : ''}</small></span>
                    {flags.map(f => <span key={f} className="rh-tag">{M.FLAG_TEXT[f]}</span>)}
                    <m.span className="rh-row-caret" animate={{ rotate: on ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span>
                  </button>
                  <Reveal open={on}><Decision S={S} r={r} /></Reveal>
                </m.li>
              );
            })}
          </AnimatePresence>
          {others.map(r => (
            <li key={r.id} className="rt-row is-x is-admin" data-rt-admin={r.id}>
              <div className="rt-row-btn is-static"><Avatar name={r.employee} />
                <span className="rt-row-t"><b>{r.employee}</b><small>{M.datesTitle(M.datesOf(r))}, {M.hoursOf(r)} hrs</small></span>
                <span className="rt-wait">{M.adminDecidesText(S, r)}</span></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const SHOW = [{ id: 'upcoming', label: 'Upcoming' }, { id: 'all', label: 'All' }, { id: 'sick', label: 'Sick days' }];
export function AllCard({ S, onSick }) {
  const [show, setShow] = useState('upcoming'), [more, setMore] = useState(false), tk = M.todayKey();
  let list = M.live(S).filter(r => !r.teamOnly);
  if (show === 'upcoming') list = list.filter(r => r.status !== 'denied' && M.datesOf(r).some(dk => dk >= tk));
  if (show === 'sick') list = list.filter(M.isSick);
  list = list.slice().sort(show === 'upcoming' ? byDate : (a, b) => byDate(b, a));
  const shown = more ? list : list.slice(0, 12);
  return (
    <Card id="all" title="All requests" icon="history"
      action={<button type="button" className="rh-btn is-ghost" onClick={onSick} data-rt-sick-open><Icon name="plus" size={15} /><span>Mark out sick</span></button>}>
      <HaloToggleGroup id="rt-all-show" label="Show" value={show} onChange={v => { setShow(v); setMore(false); }} options={SHOW} />
      {!list.length ? <Empty title={show === 'sick' ? 'No sick days' : 'No requests'} sub={show === 'sick' ? 'Sick days don’t come out of PTO unless you say so.' : 'Requests show up here as people send them.'} icon="calendar-event" /> : (
        <ul className="rt-rows">
          {shown.map(r => (
            <li key={r.id} className="rt-row" data-rt-all={r.id}>
              <Avatar name={r.employee} />
              <span className="rt-row-t"><b>{r.employee}</b>
                <small>{M.datesTitle(M.datesOf(r))}, {M.isSick(r) ? (r.usePto ? M.hoursOf(r) + ' hrs PTO' : 'not PTO') : M.hoursOf(r) + ' hrs'}{r.managerNote ? ', manager: ' + r.managerNote : r.note ? ', ' + r.note : ''}</small></span>
              <Badge status={r.status}>{M.CHIP[r.status] || r.status}</Badge>
              {M.isSick(r) && <button type="button" className="rh-btn is-ghost rt-cancel" onClick={() => sickTakeBack(r.id)} data-rt-takeback={r.id}>Take back</button>}
            </li>
          ))}
        </ul>
      )}
      {list.length > shown.length && <LinkButton onClick={() => setMore(true)} icon="chevron-down">Show {list.length - shown.length} more</LinkButton>}
    </Card>
  );
}

export function BalancesCard({ S }) {
  const people = M.activeStaff(S);
  const [who, setWho] = useState(''), [edit, setEdit] = useState(null), [busy, setBusy] = useState(false);
  const id = people.some(p => p.id === who) ? who : (people[0] || {}).id || '';
  if (!id) return null;
  const b = M.balance(S, id), sick = M.sickDaysThisYear(S, id);
  const save = async () => { setBusy(true); const ok = await setAnnual(id, Number(edit)); setBusy(false); if (ok) setEdit(null); };
  return (
    <Card id="balances" title="PTO balances" icon="sun">
      <label className="rt-field"><span className="rt-label">Person</span>
        <span className="rt-sel"><Icon name="user" size={18} />
          <select value={id} onChange={e => { setWho(e.target.value); setEdit(null); }} data-rt-bal-who>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></span></label>
      <div className="rt-fig"><strong>{b.available}</strong><span>hrs left</span></div>
      <BalanceBar b={b} />
      <dl className="rt-legend">
        <div><dt>Year</dt><dd>{b.annual}</dd></div><div><dt><i className="u" />Used</dt><dd>{b.used}</dd></div>
        <div><dt><i className="p" />Pending</dt><dd>{b.pending}</dd></div><div><dt>Sick days</dt><dd>{sick}</dd></div>
      </dl>
      {edit == null
        ? <LinkButton onClick={() => setEdit(String(b.annual))} icon="edit">Edit annual hours</LinkButton>
        : (
          <div className="rt-edit">
            <label className="rt-field"><span className="rt-label">Annual PTO hours</span>
              <input type="number" min="0" step="1" inputMode="numeric" value={edit} onChange={e => setEdit(e.target.value)} data-rt-annual
                onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(null); }} /></label>
            <div className="rh-acts"><button type="button" className="rh-btn is-ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button type="button" className="rh-btn is-primary" onClick={save} disabled={busy} data-rt-annual-save>{busy ? 'Saving…' : 'Save'}</button></div>
          </div>
        )}
    </Card>
  );
}

// The weather-day tracker stays in js/weather-days.js: its box is lent to this card while Review shows, and goes back
// to the legacy page when it doesn't, so the tracker keeps drawing into it either way.
export function WeatherCard() {
  const slot = useRef(null);
  useLayoutEffect(() => {
    const box = document.getElementById('hq-weather-days'); if (!box || !slot.current) return undefined;
    const home = box.parentNode, next = box.nextSibling;
    slot.current.appendChild(box);
    return () => { try { home.insertBefore(box, next && next.parentNode === home ? next : null); } catch (e) { /* the page went away */ } };
  }, []);
  return (
    <Card id="weather" title="Weather days" icon="cloud-rain"
      action={<LinkButton onClick={() => { if (typeof window.goTo === 'function') window.goTo('calendar'); }}>Calendar</LinkButton>}>
      <div ref={slot} className="rt-wx" />
    </Card>
  );
}

// Mark out sick: who, the first and last day (weekdays only), and whether it comes out of PTO.
export function SickSheet({ S, open, onClose }) {
  const tk = M.todayKey(), [who, setWho] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [pto, setPto] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const [at, setAt] = useState(() => stepMonth({}, 0));
  useEffect(() => { if (open) { setWho(''); setFrom(M.isWeekend(tk) ? '' : tk); setTo(M.isWeekend(tk) ? '' : tk); setPto(false); setNote(''); setAt(stepMonth({}, 0)); } }, [open]);
  const days = from && to && to >= from ? M.weekdaysBetween(from, to) : [];
  const tap = dk => { if (M.isWeekend(dk)) return; if (!from || (from && to && from !== to) || dk < from) { setFrom(dk); setTo(dk); } else setTo(dk); };
  const save = async () => {
    if (!who) { snack('Pick who is out sick.', { kind: 'error' }); return; }
    if (!days.length) { snack('Pick at least one weekday. Weekends don’t count.', { kind: 'error' }); return; }
    if (days.length > 30) { snack('Mark up to 30 weekdays at a time.', { kind: 'error' }); return; }
    setBusy(true); const ok = await markSick({ staffId: who, dates: days, usePto: pto, note: note.trim() }); setBusy(false);
    if (ok) onClose();
  };
  const first = new Date(at.y, at.m, 1).getDay(), n = new Date(at.y, at.m + 1, 0).getDate(), cells = [];
  for (let i = 0; i < first; i++) cells.push(<span key={'e' + i} className="rt-d is-empty" />);
  for (let d = 1; d <= n; d++) {
    const dk = M.dateKey(at.y, at.m, d), wk = M.isWeekend(dk), inR = from && to && dk >= from && dk <= to && !wk;
    const cls = ['rt-d']; if (wk) cls.push('is-wk'); if (dk === tk) cls.push('is-today'); if (inR) cls.push('is-sel'); if (dk === from || dk === to) cls.push('is-end');
    cells.push(<button key={dk} type="button" className={cls.join(' ')} aria-disabled={wk ? 'true' : undefined} aria-pressed={!!inR} aria-label={M.fmtFull(dk)} onClick={() => tap(dk)} data-dk={dk}><b>{d}</b></button>);
  }
  return (
    <Sheet open={open} onClose={onClose} id="rt-sick" title="Mark out sick"
      foot={<><div className="rt-total">{days.length ? <><b>{days.length} weekday{days.length === 1 ? '' : 's'}</b>{pto ? ', ' + days.length * 8 + ' hrs PTO' : ''}</> : 'Pick the days'}</div>
        <button type="button" className="rh-btn is-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="rh-btn is-primary" onClick={save} disabled={busy} data-rt-sick-save>{busy ? 'Saving…' : 'Mark out sick'}</button></>}>
      <label className="rt-field"><span className="rt-label">Who</span>
        <span className="rt-sel"><Icon name="user" size={18} /><select value={who} onChange={e => setWho(e.target.value)} data-rt-sick-who>
          <option value="">Pick a person</option>{M.activeStaff(S).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></span></label>
      <MonthStep id="rt-sick-month" y={at.y} mo={at.m} MONTHS={M.MONTHS} onStep={dir => setAt(c => stepMonth(c, dir))} />
      <div className="rt-grid" role="group" aria-labelledby="rt-sick-month">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => <span key={'w' + i} className="rt-dow">{x}</span>)}{cells}</div>
      <p className="rt-hint">Tap the first day, then the last. Weekends don’t count.</p>
      <label className="rt-check"><input type="checkbox" checked={pto} onChange={e => setPto(e.target.checked)} data-rt-sick-pto /><span>Use their PTO for this (8 hours a day)</span></label>
      <label className="rt-field"><span className="rt-label">Note (optional)</span><input type="text" maxLength={120} value={note} onChange={e => setNote(e.target.value)} placeholder="When they called in" /></label>
      <p className="rt-hint">Shows as Sick on the calendar and in Team today, and they get a notification. It only comes out of their PTO if you tick the box.</p>
    </Sheet>
  );
}
