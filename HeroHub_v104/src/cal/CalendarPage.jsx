// Calendar page: week, day and month of company events, weather calls, holidays, a manager's own Outlook meetings and
// who is off. Week and day are the shared time grid; the side panel (mini month, today, who's out, which calendars)
// shows when the page is wide enough. Managers add (button, or tap an empty time), edit, recolour, note and delete;
// everyone else reads. Every save goes through window.hqCal (js/company-calendar.js), so the rules stay in one place.
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../shell/AuthContext.jsx';
import { go } from '../home/data/legacy.js';
import { Button, Icon, Pills } from '../home/ui/index.jsx';
import { ScheduleView, accent, lengthText, longDay, spanText, startsWord, useScheduleNav, useWidth } from '../home/ui/ScheduleView.jsx';
import { firstName, fromYmd, plural } from '../home/util.js';

const M = () => window.hqCalModel;
const cal = () => window.hqCal;
let snap = { v: 0 };
const sub = fn => { const on = () => { snap = { v: snap.v + 1 }; fn(); }; document.addEventListener('hq:cal', on); document.addEventListener('hh-theme-change', on); return () => { document.removeEventListener('hq:cal', on); document.removeEventListener('hh-theme-change', on); }; };
const VIEWS = [{ id: 'week', label: 'Week' }, { id: 'day', label: 'Day' }, { id: 'month', label: 'Month' }];
const hm = min => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
const t12 = min => { const h = Math.floor(min / 60), mm = min % 60; return (h % 12 || 12) + (mm ? ':' + String(mm).padStart(2, '0') : '') + (h >= 12 ? ' PM' : ' AM'); };
const monthName = k => fromYmd(k).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const firstWorkday = (k, n) => { const d = fromYmd(k), a = new Date(d.getFullYear(), d.getMonth() + n, 1), w = a.getDay(); a.setDate(a.getDate() + (w === 6 ? 2 : w === 0 ? 1 : 0)); return M().key(a); };
const monthWeeks = k => { const d = fromYmd(k), y = d.getFullYear(), mo = d.getMonth(), last = M().key(new Date(y, mo + 1, 0)), out = []; let c = M().monday(M().key(new Date(y, mo, 1))); while (c <= last) { out.push(M().weekDays(c)); c = M().addDays(c, 7); } return out; };

// Everything on one day, in the shape the grid wants. `src` remembers what each block came from for the pop-out.
function dayOf(k, d, show, mgr, src) {
  const top = [], items = [], names = d.colorNames || {}, label = d.typeLabel;
  if (show.co) d.events.forEach(e => {
    if (e.date !== k) return;
    const id = 'ev-' + e.id;
    if (e.type === 'weather') { src.set(id, { kind: 'wx', e }); top.push({ id, title: cal().weatherLine(e), color: accent('wx') }); return; }
    const t = M().evTimes(e), ck = M().colorKey(e), title = e.title || label[e.type] || 'Event';
    if (t.allDay || e.type === 'holiday') { src.set(id, { kind: 'ev', e, allDay: true }); top.push({ id, title, color: accent(e.type === 'holiday' ? 'hol' : ck) }); return; }
    src.set(id, { kind: 'ev', e });
    items.push({ id, s: t.s, e: t.e, title, sub: e.place || e.note || '', chip: names[ck] || label[e.type] || '', color: accent(ck) });
  });
  if (show.ol && mgr) d.meetings.forEach(mt => {
    if (mt.date !== k) return;
    const id = 'mt-' + mt.id; src.set(id, { kind: 'ol', e: mt });
    items.push({ id, s: mt.s, e: mt.e, title: mt.title, sub: mt.place || '', chip: 'Outlook', color: accent(M().colorKey(mt)) });
  });
  d.reqs.forEach(r => {
    if (r.dates.indexOf(k) < 0) return;
    const id = 'off-' + k + '-' + r.id, who = d.names[r.staff_id] || r.employee || 'Someone';
    src.set(id, { kind: 'off', r, who, date: k });
    top.push({ id, title: (r.status === 'pending' ? 'Pending: ' : 'Out: ') + firstName(who), color: accent('off'), tone: r.status === 'pending' ? 'dashed' : 'off' });
  });
  return { top, items };
}

function Swatches({ value, onPick, hint }) {
  const P = M().PAL, names = cal().colorNames || {};
  return (
    <div className="cp-sw">
      <small>Color {hint}</small>
      <div role="group" aria-label="Color">
        {Object.keys(P).map(k => <button key={k} type="button" aria-pressed={k === value} aria-label={P[k][0] + (names[k] ? ': ' + names[k] : '')} title={P[k][0] + (names[k] ? ': ' + names[k] : '')} style={{ '--c': accent(k) }} onClick={() => onPick(k)} />)}
      </div>
    </div>
  );
}

// What a manager can change without opening the full form: the times, the colour and the note.
function QuickEdit({ e, timed }) {
  const t = M().evTimes(e);
  const [note, setNote] = useState(null);
  const opts = []; for (let x = 7 * 60; x <= 18 * 60; x += 15) opts.push(x);
  [t.s, t.e].forEach(v => { if (timed && opts.indexOf(v) < 0) opts.push(v); }); opts.sort((a, b) => a - b);
  const setTime = (which, v) => {
    let s = which === 's' ? v : t.s, en = which === 'e' ? v : t.e;
    if (en <= s) { if (which === 's') en = s + 30; else { if (window.hhNotice) window.hhNotice('End time has to be after the start.'); return; } }
    cal().save(e.id, { start: hm(s), end: hm(en), allDay: false });
  };
  return (
    <div className="cp-edit">
      {timed && (
        <div className="cp-times">
          <label><small>Starts</small><select value={t.s} onChange={x => setTime('s', +x.target.value)}>{opts.map(o => <option key={o} value={o}>{t12(o)}</option>)}</select></label>
          <label><small>Ends</small><select value={t.e} onChange={x => setTime('e', +x.target.value)}>{opts.map(o => <option key={o} value={o}>{t12(o)}</option>)}</select></label>
        </div>
      )}
      <Swatches value={M().colorKey(e)} hint="(everyone sees it)" onPick={k => cal().save(e.id, { color: k })} />
      {note == null
        ? <button type="button" className="cp-link" onClick={() => setNote(e.note || '')}>{e.note ? 'Change the note' : 'Add a note for the team'}</button>
        : <div className="cp-note"><textarea rows={2} maxLength={200} placeholder="Add a note" value={note} autoFocus onChange={x => setNote(x.target.value)} />
            <button type="button" className="cp-link" onClick={() => { cal().save(e.id, { note: note.trim() }); setNote(null); }}>Save note</button></div>}
    </div>
  );
}

function Side({ d, nav, show, setShow, mgr, src, onDay }) {
  const [mm, setMm] = useState(null);
  useEffect(() => { setMm(null); }, [nav.sel]);
  const at = mm || nav.sel, mo = fromYmd(at).getMonth(), wkEnd = M().addDays(nav.mon, 4);
  const today = dayOf(nav.today, d, show, mgr, new Map());
  const outs = []; M().weekDays(nav.mon).forEach(k => d.reqs.forEach(r => { if (r.dates.indexOf(k) >= 0) outs.push({ k, r }); }));
  const tag = r => (!mgr ? '' : r.status === 'pending' ? 'Pending' : r.sick ? 'Sick' + (r.usePto ? ', PTO' : '') : 'PTO');
  return (
    <aside className="cp-side">
      <section>
        <header><b>{monthName(at)}</b><span>
          <button type="button" className="rh-mini" aria-label="Month before" onClick={() => setMm(firstWorkday(at, -1))}><Icon name="chevron-left" size={16} /></button>
          <button type="button" className="rh-mini" aria-label="Month after" onClick={() => setMm(firstWorkday(at, 1))}><Icon name="chevron-right" size={16} /></button>
        </span></header>
        <div className="cp-mini">
          {['M', 'T', 'W', 'T', 'F'].map((x, n) => <i key={n}>{x}</i>)}
          {monthWeeks(at).map(w => w.map(k => {
            const dd = fromYmd(k), has = d.events.some(e => e.date === k);
            return <button key={k} type="button" onClick={() => onDay(k)} aria-label={longDay(k) + (has ? ', has events' : '')} aria-current={k === nav.today ? 'date' : undefined}
              className={(dd.getMonth() !== mo ? 'is-out ' : '') + (k === nav.today ? 'is-today ' : '') + (k >= nav.mon && k <= wkEnd ? 'is-week ' : '') + (has ? 'has' : '')}>{dd.getDate()}</button>;
          }))}
        </div>
      </section>
      <section>
        <header><b>Today</b><button type="button" className="cp-link" onClick={() => onDay(nav.today, 'day')}>View day</button></header>
        <ul className="cp-list">
          {today.top.map(i => <li key={i.id}><i style={{ background: i.color }} /><b>{i.title}</b><span>All day</span></li>)}
          {today.items.slice().sort((a, b) => a.s - b.s).map(i => <li key={i.id}><i style={{ background: i.color }} /><b>{i.title}</b><span>{spanText(i.s, i.e)}</span></li>)}
          {!today.top.length && !today.items.length && <li className="is-none">Nothing planned today.</li>}
        </ul>
      </section>
      <section>
        <header><b>Who’s out this week</b></header>
        <ul className="cp-list">
          {outs.map(o => <li key={o.k + o.r.id}><time>{fromYmd(o.k).toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + fromYmd(o.k).getDate()}</time><b>{d.names[o.r.staff_id] || o.r.employee || 'Someone'}</b>{tag(o.r) && <span>{tag(o.r)}</span>}</li>)}
          {!outs.length && <li className="is-none">Nobody’s out this week.</li>}
        </ul>
      </section>
      <section>
        <header><b>Calendars</b></header>
        <label className="cp-check"><input type="checkbox" checked={show.co} onChange={e => setShow({ co: e.target.checked, ol: show.ol })} />Company events</label>
        {mgr && d.meetingsOn && <label className="cp-check"><input type="checkbox" checked={show.ol} onChange={e => setShow({ co: show.co, ol: e.target.checked })} />My Outlook</label>}
      </section>
    </aside>
  );
}

function Month({ d, nav, show, mgr, onDay }) {
  const mo = fromYmd(nav.sel).getMonth();
  return (
    <div className="cp-month">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(x => <i key={x}>{x}</i>)}
      {monthWeeks(nav.sel).map(w => w.map(k => {
        const it = dayOf(k, d, show, mgr, new Map()), dd = fromYmd(k);
        const rows = it.top.map(i => ({ id: i.id, t: i.title, c: i.color })).concat(it.items.slice().sort((a, b) => a.s - b.s).map(i => ({ id: i.id, t: t12(i.s).replace(' ', '').toLowerCase() + ' ' + i.title, c: i.color })));
        return (
          <button key={k} type="button" className={(k === nav.today ? 'is-today ' : '') + (dd.getMonth() !== mo ? 'is-out' : '')} onClick={() => onDay(k, 'day')} aria-label={longDay(k) + (rows.length ? ', ' + plural(rows.length, 'item') : '')}>
            <b>{dd.getDate()}</b>
            {rows.slice(0, 3).map(r => <span key={r.id} style={{ '--ev': r.c }}>{r.t}</span>)}
            {rows.length > 3 && <small>+{rows.length - 3} more</small>}
          </button>
        );
      }))}
    </div>
  );
}

export function CalendarPage() {
  const { isManager: mgr } = useAuth();
  useSyncExternalStore(sub, () => snap);
  const d = Object.assign({ typeLabel: cal().typeLabel }, cal().data());
  const [ref, w] = useWidth();
  const width = w || window.innerWidth, wide = width >= 700, withSide = width >= 980;
  const nav = useScheduleNav(wide);
  const [show, setShow] = useState({ co: true, ol: true });
  const month = wide && nav.view === 'month';
  useEffect(() => { cal().sel = nav.sel; }, [nav.sel]);
  const src = useMemo(() => new Map(), [snap.v, nav.mon, nav.sel, nav.view, show]);
  const names = d.colorNames || {};

  const onDay = (k, view) => { const dow = fromYmd(k).getDay(); if (dow === 0 || dow === 6) return; nav.pickDay(k); if (view) nav.setView(view); else if (nav.view === 'month') nav.setView('week'); };
  const step = n => (month ? nav.pickDay(firstWorkday(nav.sel, n)) : nav.step(n));
  const days = month ? [] : nav.view === 'week' ? M().weekDays(nav.mon) : [nav.sel];
  const cols = days.map(k => { const it = dayOf(k, d, show, mgr, src), dd = fromYmd(k); return { key: k, name: longDay(k), small: dd.toLocaleDateString('en-US', { weekday: 'short' }), big: String(dd.getDate()), now: k === nav.today, top: it.top, items: it.items }; });
  const total = cols.reduce((a, c) => a + c.items.length + c.top.length, 0);
  const legend = Object.keys(M().PAL).filter(k => names[k]);

  function detail(item) {
    const x = src.get(item.id) || {}, e = x.e || {};
    if (x.kind === 'off') {
      return { when: longDay(x.date), stats: [['Time off', x.r.status === 'pending' ? 'Pending' : 'Approved'], ['Who', x.who]].concat(mgr && x.r.status !== 'pending' ? [['Kind', x.r.sick ? 'Sick' : 'PTO']] : []),
        actions: [{ label: 'Open time off', run: () => go('timeoff') }] };
    }
    if (x.kind === 'wx') {
      return { when: longDay(e.date), rows: [['Reason', e.reasonLabel || 'Weather'], e.calledBy && ['Called by', firstName(e.calledBy)]].filter(Boolean), note: e.note || '',
        actions: mgr ? [{ label: 'Delete weather call', kind: 'ghost', run: () => del(e, 'the weather call on ' + longDay(e.date)) }] : [] };
    }
    const ol = x.kind === 'ol', timed = !x.allDay && e.type !== 'holiday', ppl = (e.people || []).filter(Boolean).map(id => d.names[id]).filter(Boolean);
    const ck = M().colorKey(e), edit = mgr && !ol;
    return {
      when: longDay(e.date) + (timed ? ' \u00b7 ' + spanText(item.s, item.e) : ' \u00b7 All day'),
      stats: [['Starts', startsWord(e.date, timed ? item.s : null, item.e)], ['Length', timed ? lengthText(item.e - item.s) : 'All day'], ['Type', names[ck] || d.typeLabel[e.type] || 'Event', accent(e.type === 'holiday' ? 'hol' : ck)]],
      rows: [e.place && ['Where', e.place], ppl.length && ['People', ppl.join(', ')], ol && ['Seen by', e.mine ? 'Only you' : 'Shared with you']].filter(Boolean),
      note: e.note || '',
      extra: edit ? <QuickEdit key={e.id} e={e} timed={timed} /> : ol && mgr ? <div className="cp-edit"><Swatches value={ck} hint="(only you see it)" onPick={k => cal().save(e.id, { color: k })} /></div> : null,
      actions: ol ? [e.webLink && { label: 'Open in Outlook', href: e.webLink }].filter(Boolean)
        : edit ? [{ label: 'Delete', kind: 'ghost', run: () => del(e, '\u201c' + (e.title || 'this event') + '\u201d') }, { label: 'Edit', run: () => window.addCompanyEvent && window.addCompanyEvent({ id: e.id }) }] : []
    };
  }
  async function del(e, what) {
    if (typeof window.hqConfirm === 'function' && !(await window.hqConfirm('Delete ' + what + '? It comes off everyone\u2019s calendar.'))) return;
    cal().remove(e.id);
  }

  if (d.failed) return <p className="cp-msg">The calendar couldn’t load. Check your signal and try again. <button type="button" className="cp-link" onClick={() => cal().reload()}>Try again</button></p>;
  if (!d.loaded) return <p className="cp-msg">Loading the calendar…</p>;
  const week = M().weekDays(nav.mon);
  return (
    <div ref={ref} className={'rh cp' + (withSide ? ' has-side' : '')}>
      {withSide && <Side d={d} nav={nav} show={show} setShow={setShow} mgr={mgr} src={src} onDay={onDay} />}
      <div className="cp-main">
        <ScheduleView id="calendar" view={nav.view} views={wide ? VIEWS : null} onView={nav.setView}
          label={month ? monthName(nav.sel) : nav.label} note={month ? '' : total ? plural(total, 'item') : 'Nothing planned. Everyone’s working.'}
          atHome={month ? fromYmd(nav.sel).getMonth() === fromYmd(nav.today).getMonth() && fromYmd(nav.sel).getFullYear() === fromYmd(nav.today).getFullYear() : nav.atHome}
          onToday={nav.toToday} onStep={step} stepName={month ? 'Month' : nav.stepName} todayName={month ? 'This month' : nav.todayName}
          swapKey={nav.view + (month ? nav.sel.slice(0, 7) : nav.view === 'week' ? nav.mon : nav.sel)} cols={cols} detail={detail} hour={wide ? 58 : 52} nowMin={nav.nowMin}
          body={month ? <Month d={d} nav={nav} show={show} mgr={mgr} onDay={onDay} /> : null}
          onSlot={mgr ? (k, min) => window.addCompanyEvent && window.addCompanyEvent({ date: k, start: hm(min) }) : null} slotName="Add an event"
          tabs={!wide && <Pills id="cal-days" label="Day" value={nav.sel} onChange={nav.pickDay} options={week.map(k => ({ id: k, label: fromYmd(k).toLocaleDateString('en-US', { weekday: 'narrow' }) + ' ' + fromYmd(k).getDate() }))} />}
          actions={mgr && wide ? <span className="cp-acts"><Button kind="ghost" onClick={() => window.callWeatherDay && window.callWeatherDay()}>Weather call</Button><Button icon="plus" onClick={() => window.addCompanyEvent && window.addCompanyEvent({ date: nav.sel, start: '09:00' })}>Event</Button></span> : null} />
        {(legend.length > 0 || mgr) && (
          <ul className="rh-sv-legend" aria-label="What the colors mean">
            {legend.map(k => <li key={k}><i style={{ background: accent(k) }} />{names[k]}</li>)}
            {mgr && <li><button type="button" className="cp-link" onClick={() => cal().nameColors()}>Name colors</button></li>}
          </ul>
        )}
      </div>
    </div>
  );
}
