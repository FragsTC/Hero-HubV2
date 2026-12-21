// The Weekly summary in React (managers and admins): a week's numbers, worked out live by the database with the same
// function the Monday 8:00 notification uses. Same layout, words and class names as the page it replaces (dg-*, and
// on phones the blue page header, the week chips and the week card), so css/page-digest.css and css/pgx-money.css
// still style it. Motion only on something that just happened: the week's cards arriving, the figures counting up
// once, a washer that was just saved settling in. Nothing loops, nothing blurs, only transform and opacity move.
import React, { useEffect, useRef, useState } from 'react';
import { animate } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, Ticker } from '../home/ui/index.jsx';
import { snack } from '../home/data/legacy.js';
import { useMedia } from '../checks/useMedia.js';
import {
  D, WD7, addDays, and, api, daysBetween, esc, hrs, initials, lastMonday, money, num, parse, plural, pwCounts, pwState,
  range, runLabel, runs, short, shortName, snapshot, thisMonday, today, useVersion, wd, weekTiles
} from './data.js';

const EASE = [0.22, 1, 0.36, 1];
const rise = i => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, ease: EASE, delay: i * 0.04 } });
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

function Empty({ icon, title, text }) {
  if (typeof window.hqEmpty === 'function') return <div className="rdg-empty" dangerouslySetInnerHTML={{ __html: window.hqEmpty({ icon, compact: true, title, text }) }} />;
  return <p className="dg-empty">{title}</p>;
}
function Pill({ tone, children }) { return <span className={'dg-pill ' + tone}>{children}</span>; }

// ---------------- phones: the blue page header ----------------
function heroHtml(w, we, d, kt, up, still) {
  if (typeof window.hqHero !== 'function') return '';
  const cls = ' pgh-still pgx-still';
  const ups = (d && d.upsells) || {}, days = up && up.days ? up.days.slice(0, 5) : [0, 0, 0, 0, 0], mx = Math.max.apply(null, days.concat([1]));
  const bars = '<div class="hq-daynums pgm-hb" role="img" aria-label="' + esc('Approved upsells by the day they were logged: ' + WD7.slice(0, 5).map((x, i) => x + ' ' + money(days[i])).join(', ')) + '">'
    + WD7.slice(0, 5).map((x, i) => '<div class="' + (days[i] && days[i] === mx ? 'is-top' : '') + '"><b>' + (days[i] ? money(days[i]) : '–') + '</b><small>' + x + '</small></div>').join('') + '</div>';
  // A week with no approved upsells says so in one sentence over a flat Monday-to-Friday strip, not an empty chart.
  if (d && !Number(ups.amount) && !Number(ups.approved)) {
    const flat = '<div class="pgx-days" aria-hidden="true">' + WD7.slice(0, 5).map(x => '<div><i></i>' + x + '</div>').join('') + '</div>';
    return window.hqHero({ icon: 'activity', title: 'Summary', sub: 'Weekly, sent Mondays 8:00', label: 'Weekly Summary', cls: 'pgx-dg is-quiet' + cls,
      body: '<div class="pgx-small">' + esc(range(w, we)) + '</div><div class="pgx-say">A quiet week</div><p class="pgh-sub">No upsells were approved, so there’s nothing to chart.</p>' + flat });
  }
  // Lead with what needs someone this week (red first, then amber), then the upsells chart.
  const need = kt.filter(k => k.dot === 'is-r').concat(kt.filter(k => k.dot === 'is-y'))[0];
  const body = (need ? '<div class="pgx-need">' + esc(need.lg) + '</div>' : '') + '<div class="pgh-sub pgx-lbl">' + esc(range(w, we)) + ', upsells</div>' +
    (d ? '<div class="pgh-big pgx-tight"><span id="dg-hn">' + money(Number(ups.amount) || 0) + '</span></div>' : '<div class="pgh-big pgx-tight pgx-wait" aria-hidden="true">&nbsp;</div>') + bars;
  return window.hqHero({ icon: 'activity', title: 'Summary', sub: 'Weekly, sent Mondays 8:00', label: 'Weekly Summary', cls: 'pgx-dg' + cls, body });
}
function Hero({ html, week, amount }) {
  const box = useRef(null), counted = useRef('');
  // The week's upsells count up once per week shown (motion's animate; people who ask for less motion see the figure).
  useEffect(() => {
    const n = box.current && box.current.querySelector('#dg-hn');
    if (!n || !amount || counted.current === week) return undefined;
    counted.current = week;
    if (reduced()) return undefined;
    const c = animate(0, amount, { duration: 0.9, ease: EASE, onUpdate: v => { n.textContent = money(Math.round(v)); } });
    return () => c.stop();
  }, [html, week, amount]);
  if (!html) return null;
  return <m.div ref={box} className="rdg-hero" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }} dangerouslySetInnerHTML={{ __html: html }} />;
}

// Phones: last week / the week before, the week as one card, Tech of the week, and the More row for the rest.
function PhoneTop({ w, d, kt, up, more, onMore, onWeek }) {
  const lw = lastMonday(), wb = addDays(lw, -7);
  return (
    <div className="pgm">
      <div className="pgm-chips" role="group" aria-label="Week">
        <button type="button" className={w === lw ? 'on' : ''} aria-pressed={w === lw} onClick={() => onWeek(lw)}>Last week</button>
        <button type="button" className={w === wb ? 'on' : ''} aria-pressed={w === wb} onClick={() => onWeek(wb)}>Week before</button>
        {w !== lw && w !== wb && <button type="button" className="on" aria-pressed="true">{range(w, addDays(w, 6))}</button>}
      </div>
      {d && kt.length > 0 && (
        <m.section className="pc pc-b dg-pc-wk" aria-label="This week’s trucks" {...rise(1)}>
          <div className="pc-top"><span className="pc-l">{range(w, addDays(w, 6))}</span></div>
          <div className="pc-h">{kt[0].head}{kt[0].l ? <> <small>{kt[0].l}</small></> : null}</div>
          <div className="pc-lg">{kt.filter(k => k.lg).map((k, i) => <span key={i}><i className={'pc-d ' + k.dot} />{k.lg}</span>)}</div>
        </m.section>
      )}
      {d && kt.length > 0 && up && up.top && (
        <m.section className="pc pc-g dg-pc-tech" aria-label="Tech of the week" {...rise(2)}>
          <div className="pc-top"><span className="pc-l">Tech of the week</span></div>
          <div className="pc-rows"><div className="pc-r">
            <span className="pc-ic dg-pc-av" aria-hidden="true">{initials(up.top.name)}</span>
            <span className="pc-t"><b>{shortName(up.top.name)}</b><span>Most in upsells</span></span>
            <span className="pc-amt">{money(up.top.amt)}</span>
            <span className="dg-pc-cup" aria-hidden="true"><Icon name="trophy" size={20} /></span>
          </div></div>
        </m.section>
      )}
      <button type="button" className="pc pc-b pgm-morebtn" aria-expanded={more} onClick={onMore}>
        <span className="pc-ic" aria-hidden="true"><Icon name="activity" size={20} /></span>
        <span className="pc-t"><b>More this week</b><span>Other weeks, truck inspections, washer service, time off and tools</span></span>
        <Icon name="chevron-down" size={20} />
      </button>
    </div>
  );
}

// ---------------- cards ----------------
function Kpi({ o, i }) {
  return (
    <m.section className={'fx-card dg-card dg-kpi' + (o.cls ? ' ' + o.cls : '')} {...rise(i)}>
      <div className="dg-kh"><span className="dg-kl"><span className={'dg-ico ' + (o.tone || '')}><Icon name={o.icon} size={18} /></span><span className="dg-lbl">{o.label}</span></span></div>
      <div className="dg-kv">
        <Ticker className="dg-big" value={Number(o.value) || 0} format={v => (o.money ? money(Math.round(v)) : num(Math.round(v)))} />
        {o.pill && <Pill tone={o.pill[0]}>{o.pill[1]}</Pill>}
      </div>
      <div className="dg-mut dg-kd">{o.sub}</div>
    </m.section>
  );
}

const ST = {
  passed: { t: 'ok', ic: 'check', l: 'Passed' }, late: { t: 'warn', ic: 'clock-hour-4', l: 'Late' }, failed: { t: 'err', ic: 'x', l: 'Failed' },
  missed: { t: 'err', ic: 'alert-triangle', l: 'Missed' }, due: { t: 'due', ic: 'clock-hour-4', l: 'Due Monday' }, idle: { t: 'n', ic: 'minus', l: 'Didn’t run' }
};
const SQ = { passed: 'Passed', late: 'Late', failed: 'Failed', missed: 'Missed', idle: 'Didn’t run', due: 'Not inspected yet' };
function chipSub(t) {
  const by = t.by ? ', ' + t.by : '';
  if (t.status === 'passed' || t.status === 'failed') return (t.date ? wd(t.date) : 'This week') + by;
  if (t.status === 'late') return (t.date ? wd(t.date) + ', ' : '') + 'was due Monday' + by;
  if (t.status === 'missed') return 'Ran with no inspection';
  if (t.status === 'due') return 'Not inspected yet';
  return 'No inspection needed';
}
function Inspections({ ins, w }) {
  const trucks = ins.trucks || [], needed = Number(ins.needed) || 0, done = Number(ins.done) || 0;
  const right = needed ? num(done) + ' of ' + num(needed) + ' done' : trucks.length ? 'No trucks ran' : '';
  return (
    <m.section className="fx-card dg-card dg-c7 dg-wide" {...rise(4)}>
      <div className="dg-ch"><span className="dg-ico"><Icon name="clipboard-check" size={18} /></span><h3>Truck inspections</h3><span className="dg-sub">Once a week, due Monday</span>
        {right && <span className="dg-r dg-mut">{right}</span>}</div>
      {!trucks.length ? <Empty icon="truck" title="No trucks to show" text="No truck logged washer hours or an inspection this week or the 8 weeks before." /> : <>
        <div className="dg-tiw">
          <span className="dg-th">Truck</span><span className="dg-th">This week</span><span className="dg-th dg-tih">8 weeks before</span>
          {trucks.map((t, r) => {
            const s = ST[t.status] || ST.idle, hist = (t.history || []).slice(-8);
            while (hist.length < 8) hist.unshift('idle');
            return (
              <React.Fragment key={t.truck}>
                <span className="dg-tn">{t.truck}</span>
                <span className={'dg-tst ' + s.t}>{s.ic === 'minus' ? <span className="dg-dash" aria-hidden="true" /> : <Icon name={s.ic} size={16} />}<span><b>{s.l}</b><span className="dg-mut">{chipSub(t)}</span></span></span>
                <span className="dg-tih dg-h8" role="img" aria-label={t.truck + ', 8 weeks before: ' + hist.map(h => SQ[h] || h).join(', ')}>
                  {hist.map((h, i) => {
                    const wk = addDays(w, -7 * (8 - i));
                    return <m.i key={i} className={h} title={t.truck + ', week of ' + short(wk) + ', ' + (SQ[h] || h)}
                      initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, ease: EASE, delay: 0.22 + (r * 8 + i) * 0.012 }} />;
                  })}
                </span>
              </React.Fragment>
            );
          })}
        </div>
        <div className="dg-legend dg-mut"><span><i className="dg-lg passed" />Passed</span><span><i className="dg-lg late" />Late</span><span><i className="dg-lg failed" />Failed</span><span><i className="dg-lg missed" />Missed</span><span><i className="dg-lg idle" />Didn’t run</span></div>
      </>}
    </m.section>
  );
}

function RingFig({ frac, tone, children }) {
  const R = 33, C = 2 * Math.PI * R, f = Math.max(0, Math.min(1, frac || 0));
  return (
    <m.span className={'dg-ring is-' + tone} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35, ease: EASE }}>
      <svg viewBox="0 0 76 76" width="76" height="76" aria-hidden="true">
        <circle className="t" cx="38" cy="38" r={R} />
        {f > 0 && <circle className="v" cx="38" cy="38" r={R} strokeDasharray={C.toFixed(2)} strokeDashoffset={(C * (1 - f)).toFixed(2)} />}
      </svg>
      <span className="dg-ring-in">{children}</span>
    </m.span>
  );
}
function Washer({ w, busy, edit, onEdit, onCancel, onSave, onService, err, setErr, flash }) {
  const c = pwState(w), iv = Number(w.interval) || 0, s = w.since == null ? null : Number(w.since) || 0;
  const [val, setVal] = useState(iv ? String(iv) : '');
  const inp = useRef(null);
  useEffect(() => { if (edit) { setVal(iv ? String(iv) : ''); setTimeout(() => { if (inp.current) { inp.current.focus(); try { inp.current.select(); } catch (e) { /* number field */ } } }, 0); } }, [edit]);
  useEffect(() => { if (edit && err && inp.current) inp.current.focus(); }, [err]);
  let inner, frac = 0;
  if (c === 'n') inner = <><b>—</b><small>no interval</small></>;
  else if (c === 'none') inner = <><b>—</b><small>no hours</small></>;
  else { const left = Math.round((iv - s) * 10) / 10; frac = s / iv; inner = <><b>{hrs(Math.abs(left))}</b><small>{left > 0 ? 'to service' : 'over'}</small></>; }
  const meta = w.meter == null ? 'No hours logged yet' : 'Meter ' + hrs(w.meter) + ', ' + (w.has_service && w.serviced_on ? 'serviced ' + short(w.serviced_on) : 'no service logged');
  const tone = c === 'err' ? 'err' : c === 'warn' ? 'warn' : c === 'ok' ? 'ok' : 'n';
  const status = c === 'err' ? 'Overdue' : c === 'warn' ? 'Due soon' : c === 'n' ? 'Needs an interval' : c === 'none' ? 'No hours logged yet' : 'OK';
  return (
    <m.div key={flash} className={'dg-pw is-' + tone} data-k={w.truck} aria-label={w.truck + ': ' + status}
      initial={flash ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      <RingFig frac={frac} tone={tone}>{inner}</RingFig>
      <div className="dg-pw-b">
        <b className="dg-pw-t">{w.truck}</b>
        <div className="dg-mut">{meta}</div>
        {edit ? (
          <span className="dg-pwin" data-k={w.truck}>
            <label>Every <input ref={inp} type="number" min="1" max="9999" step="1" inputMode="numeric" value={val} placeholder="50" aria-label={'Hours between oil changes for ' + w.truck}
              className={err ? 'bad' : undefined} aria-invalid={err ? 'true' : undefined} disabled={!!busy}
              onChange={e => { setVal(e.target.value); if (err) setErr(''); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onSave(val); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } }} /> h</label>
            <button type="button" className="fx-btn primary sm" disabled={!!busy} onClick={() => onSave(val)}>Save</button>
            <button type="button" className="fx-btn ghost sm" onClick={onCancel}>Cancel</button>
            {err && <span className="dg-pwerr" role="alert">{err}</span>}
          </span>
        ) : (
          <button type="button" className={'dg-pwi' + (iv ? '' : ' is-set')} data-k={w.truck} aria-label={(iv ? 'Change' : 'Set') + ' oil change interval for ' + w.truck} onClick={onEdit}>
            {iv ? 'Every ' + num(iv) + ' h' : 'Set interval'}<Icon name="edit" size={13} />
          </button>
        )}
        {(c === 'err' || c === 'warn') && (
          <button type="button" className={'fx-btn sm ' + (c === 'err' ? 'primary' : '') + ' dg-svc'} data-k={w.truck} disabled={!!busy} onClick={onService}><Icon name="check" size={16} />Log service</button>
        )}
      </div>
    </m.div>
  );
}
function PwNote({ pw }) {
  const o = pwCounts(pw), none = (pw || []).filter(w => pwState(w) === 'none');
  const un = o.unset.length ? and(o.unset) + (o.unset.length > 1 ? ' have' : ' has') + ' no oil change interval yet.' : '';
  if (!o.overdue.length && !o.soon.length) {
    if (o.unset.length) return <><Pill tone="n">Needs setup</Pill><span>{un}</span></>;
    if (none.length === (pw || []).length) return <><Pill tone="n">No hours yet</Pill><span>Engine hours show here once they’re logged.</span></>;
    return <><Pill tone="ok">All good</Pill><span>No washer is close to an oil change.</span></>;
  }
  const due = o.overdue.concat(o.soon);
  return <>
    {o.overdue.length > 0 && <Pill tone="err">{o.overdue.length} overdue</Pill>}
    {o.soon.length > 0 && <Pill tone="warn">{o.soon.length} due soon</Pill>}
    <span>{and(due) + (due.length > 1 ? ' need' : ' needs') + ' an oil change.' + (un ? ' ' + un : '')}</span>
  </>;
}
function Washers({ S, edit, setEdit, editErr, setEditErr, flash, onSave, onService }) {
  let body;
  if (S.pwErr && !S.pw) body = <div className="dg-inline-err"><span>Couldn’t load washer service. {S.pwErr}</span><button type="button" className="fx-btn sm" onClick={() => D() && D().loadPw()}>Try again</button></div>;
  else if (!S.pw) body = <div className="dg-pws" aria-busy="true"><div className="dg-skel" style={{ height: 84 }} /><div className="dg-skel" style={{ height: 84 }} /></div>;
  else if (!S.pw.length) body = <Empty icon="washer" title="No washers yet" text="Washers show up here once engine hours are logged for a truck." />;
  else body = <>
    <div className="dg-pws">{S.pw.map(w => (
      <Washer key={w.truck} w={w} busy={S.pwBusy} edit={edit === w.truck} err={edit === w.truck ? editErr : ''} setErr={setEditErr}
        flash={flash.truck === w.truck ? flash.n : 0}
        onEdit={() => { setEdit(w.truck); setEditErr(''); }} onCancel={() => { setEdit(''); setEditErr(''); focusLater('.dg-pwi[data-k="' + cssEsc(w.truck) + '"]'); }}
        onSave={v => onSave(w, v)} onService={() => onService(w)} />
    ))}</div>
    <div className="dg-note" id="dg-pw-note"><PwNote pw={S.pw} /></div>
  </>;
  return (
    <m.section className="fx-card dg-card dg-c5 dg-wide" id="dg-pw-card" {...rise(5)}>
      <div className="dg-ch"><span className="dg-ico"><Icon name="gauge" size={18} /></span><h3>Pressure washer service</h3><span className="dg-r dg-mut">Oil change interval set per washer</span></div>
      {body}
    </m.section>
  );
}
function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'); }
function focusLater(sel) { setTimeout(() => { const t = document.querySelector('#digest-root ' + sel); if (t) t.focus(); }, 0); }

function TimeOff({ d, cur }) {
  const off = d.time_off || [], ns = d.next_start;
  const title = ns === cur ? 'Off this week' : ns === addDays(cur, 7) ? 'Off next week' : 'Off the week after';
  return (
    <m.section className="fx-card dg-card dg-c7 dg-off" {...rise(6)}>
      <div className="dg-ch"><span className="dg-ico warn"><Icon name="calendar-event" size={18} /></span><h3>{title}</h3><span className="dg-r dg-mut">{range(ns, d.next_end)}</span></div>
      {!off.length ? <Empty icon="calendar-event" title="Nobody’s off" text="No approved time off that week." /> : <>
        <div className="dg-gantt">
          <div className="dg-axis"><span />{WD7.map((x, i) => <span key={x}>{x} {parse(addDays(ns, i)).getDate()}</span>)}</div>
          {off.map((p, i) => {
            const rs = runs(p.dates).filter(r => { const a = daysBetween(ns, r[0]); return a >= 0 && a < 7; });
            return (
              <div className="dg-lane" key={p.name + i}>
                <span className="dg-who"><span className="dg-av">{initials(p.name)}</span><span className="dg-nm">{p.name}</span></span>
                <div className="dg-bars">{rs.map(r => {
                  const a = daysBetween(ns, r[0]), n = Math.min(r.length, 7 - a);
                  return <m.i key={r[0]} className="dg-bar" style={{ left: 'calc(' + a + ' * 100% / 7 + 2px)', width: 'calc(' + n + ' * 100% / 7 - 4px)', originX: 0 }} title={p.name + ', ' + runLabel(r)}
                    initial={{ opacity: 0, scaleX: 0 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ duration: 0.5, ease: EASE, delay: (i + 2) * 0.06 }}><span>{n > 1 ? runLabel(r) : 'Off'}</span></m.i>;
                })}</div>
              </div>
            );
          })}
        </div>
        <ul className="dg-list dg-offl">{off.map((p, i) => (
          <li key={p.name + i}><span className="dg-av">{initials(p.name)}</span><div className="dg-li"><div className="dg-tt">{p.name}</div><div className="dg-mut">{runs(p.dates).map(runLabel).join(', ')}</div></div><Pill tone="warn">{plural((p.dates || []).length, 'day')}</Pill></li>
        ))}</ul>
      </>}
    </m.section>
  );
}
function Tools({ d }) {
  const list = (d.tools || {}).list || [], t0 = today();
  return (
    <m.section className="fx-card dg-card dg-c5" {...rise(7)}>
      <div className="dg-ch"><span className="dg-ico warn"><Icon name="tool" size={18} /></span><h3>Tools still out</h3><span className="dg-r dg-mut">Checked out before {short(d.next_start)}</span></div>
      {!list.length ? <Empty icon="tool" title="Every tool is back" text="Nothing checked out is still out." /> : (
        <ul className="dg-list">{list.map((t, i) => {
          const n = t.since ? Math.max(0, daysBetween(t.since, t0)) : null;
          return (
            <li key={(t.tag || '') + i}><span className="dg-av">{t.employee ? initials(t.employee) : '?'}</span>
              <div className="dg-li"><div className="dg-tt">{[t.tag, t.asset].filter(Boolean).join(', ')}</div><div className="dg-mut">{(t.employee || 'No one named') + (t.since ? ', since ' + short(t.since) : '')}</div></div>
              {n != null && <Pill tone={n >= 7 ? 'err' : 'warn'}>{plural(n, 'day')}</Pill>}
            </li>
          );
        })}</ul>
      )}
    </m.section>
  );
}

export function DigestPage({ open, host }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  const [failed, setFailed] = useState('');
  const [edit, setEdit] = useState('');
  const [editErr, setEditErr] = useState('');
  const [flash, setFlash] = useState({ truck: '', n: 0 });
  const [more, setMore] = useState(false);
  const S = snapshot(), w = S.week, we = addDays(w, 6), cur = thisMonday(), d = S.data;

  // The page asks for js/digest.js when it opens (normally loaded by then) and loads the week and the washers.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    api().then(x => {
      if (!live) return; setFailed('');
      const s = x.state();
      if (!s.data && !s.busy) x.load(s.week);
      if (s.mgr && !s.pw && !s.pwErr) x.loadPw();
    }).catch(e => { if (live) setFailed((e && e.message) || 'Something went wrong.'); });
    return () => { live = false; };
  }, [open]);
  // Phones: the hero's day figures and Tech of the week, read once per week shown.
  useEffect(() => { if (open && phone && S.mgr && D()) D().loadUpDays(w); }, [open, phone, w, S.mgr, !!D()]);
  useEffect(() => { if (host) host.classList.toggle('pgm-open', more); }, [more, host]);
  useEffect(() => { setEdit(''); setEditErr(''); }, [w]);

  if (!open) return null;
  if (!S.mgr) return <div className="fx-card dg-msg"><strong>For managers</strong><span>The weekly summary is for managers and admins.</span></div>;

  const go = dir => { if (D()) { setEdit(''); setEditErr(''); D().go(dir); } };
  const pickWeek = k => { if (k !== w && D()) { setEdit(''); D().load(k); } };
  const label = w === lastMonday() ? 'Last week' : w === cur ? 'This week so far' : Math.round(daysBetween(w, cur) / 7) + ' weeks ago';
  const kt = weekTiles(d, S.pw), up = S.up && typeof S.up[w] === 'object' ? S.up[w] : null;

  async function saveInterval(wr, raw) {
    raw = String(raw == null ? '' : raw).trim();
    const v = Math.round(Number(raw)), k = wr.truck;
    if (!raw || !(v > 0) || v >= 10000) { setEditErr(!raw ? 'Enter the hours between oil changes.' : 'Enter hours between 1 and 9999.'); return; }
    const prev = wr.interval == null ? null : Number(wr.interval);
    if (prev === v) { setEdit(''); setEditErr(''); return; }
    setEditErr('');
    const ok = await D().save({ p_truck: k, p_interval: v, p_set_interval: true });
    if (!ok) return;
    setEdit(''); setFlash(f => ({ truck: k, n: f.n + 1 }));
    snack(k + ' oil change set to every ' + num(v) + ' h', { action: 'Undo', onAction: () => {
      D().save({ p_truck: k, p_interval: prev, p_set_interval: true }).then(r => { if (r) { setFlash(f => ({ truck: k, n: f.n + 1 })); snack(prev ? k + ' back to every ' + num(prev) + ' h' : k + ' interval cleared'); } });
    } });
  }
  async function logService(wr) {
    const k = wr.truck, prev = { on: wr.has_service ? wr.serviced_on : null, m: wr.has_service ? wr.serviced_meter : null };
    const ok = await D().save({ p_truck: k, p_log_service: true });
    if (!ok) return;
    setFlash(f => ({ truck: k, n: f.n + 1 }));
    snack(k + ' washer service logged', { action: 'Undo', onAction: () => {
      D().save({ p_truck: k, p_serviced_on: prev.on, p_serviced_meter: prev.m, p_set_service: true }).then(r => { if (r) { setFlash(f => ({ truck: k, n: f.n + 1 })); snack(k + ' service removed'); } });
    } });
  }

  const head = (
    <div className="dg-head">
      <div className="dg-week">
        <button type="button" className="dg-nav" aria-label="Earlier week" onClick={() => go(-1)}><Icon name="chevron-left" size={20} /></button>
        <div className="dg-week-t"><h2 id="dg-week-title">{range(w, we)}</h2><span>{label}</span></div>
        <button type="button" className="dg-nav" aria-label="Later week" disabled={w >= cur} onClick={() => go(1)}><Icon name="chevron-right" size={20} /></button>
        {w !== lastMonday() && <button type="button" className="fx-btn sm ghost" onClick={() => go(0)}>Last week</button>}
      </div>
      <span className="dg-pill n dg-sent"><Icon name="bell" size={15} />Sent to managers Monday 8:00</span>
    </div>
  );
  const top = <>
    <Hero html={heroHtml(w, we, d, kt, up)} week={w} amount={d ? Number((d.upsells || {}).amount) || 0 : 0} />
    <PhoneTop w={w} d={d} kt={kt} up={up} more={more} onMore={() => setMore(x => !x)} onWeek={pickWeek} />
    {head}
  </>;

  const err = failed || (S.err && !d ? S.err : '');
  if (err) return <>{top}<div className="fx-card dg-msg"><span className="dg-ico err"><Icon name="alert-triangle" size={18} /></span><strong>Couldn’t load the summary</strong><span>{err}</span>
    <button type="button" className="fx-btn sm" onClick={() => { setFailed(''); api().then(x => { x.load(x.state().week); if (!x.state().pw) x.loadPw(); }).catch(e => setFailed((e && e.message) || 'Something went wrong.')); }}>Try again</button></div></>;
  if (!d) return <>{top}<div className="dg-g" aria-busy="true"><span className="dg-sr">Loading the weekly summary</span>
    {[0, 1, 2, 3].map(i => <div key={i} className="dg-skel dg-kpi" />)}<div className="dg-skel dg-c7 dg-wide" style={{ height: 280 }} /><div className="dg-skel dg-c5 dg-wide" style={{ height: 280 }} /></div></>;

  const ups = d.upsells || {}, ins = d.inspections || {}, rep = d.repairs, trucks = ins.trucks || [];
  const needed = Number(ins.needed) || 0, done = Number(ins.done) || 0, failedN = Number(ins.failed) || 0;
  const notDone = trucks.filter(t => t.status === 'missed' || t.status === 'due').map(t => t.truck);
  let wc;
  if (S.pw) { const o = pwCounts(S.pw); wc = { overdue: o.overdue.length, soon: o.soon.length, unset: o.unset.length }; }
  else { const ws = d.washers || {}; wc = { overdue: Number(ws.overdue) || 0, soon: Number(ws.due_soon) || 0, unset: Number(ws.unset) || 0 }; }
  const noWashers = !!S.pw && !S.pw.length;
  const cards = [
    { cls: 'dg-kup', icon: 'dollar', tone: 'ok', label: 'Upsells approved', value: Number(ups.amount) || 0, money: true, sub: plural(ups.approved, 'upsell'),
      pill: Number(ups.pending) ? ['warn', num(ups.pending) + ' waiting'] : Number(ups.approved) ? ['ok', 'All decided'] : ['n', 'None yet'] },
    { cls: 'dg-kt', icon: 'truck', tone: '', label: 'Trucks inspected', value: done,
      sub: needed ? 'of ' + plural(needed, 'truck') + (notDone.length ? ', ' + and(notDone) + ' not done' : failedN ? ', ' + plural(failedN, 'failed', 'failed') : '') : 'No trucks ran',
      pill: !needed ? ['n', 'None needed'] : done < needed ? ['warn', (needed - done) + ' left'] : failedN ? ['err', failedN + ' failed'] : ['ok', 'All done'] },
    rep ? { cls: 'dg-kt', icon: 'tool', tone: 'warn', label: 'Open truck repairs', value: Number(rep.open) || 0,
      sub: Number(rep.open) ? 'Not marked fixed yet' : 'Nothing open', pill: Number(rep.open) ? ['warn', 'To fix'] : ['ok', 'None open'] } : null,
    { cls: 'dg-kt', icon: 'gauge', tone: wc.overdue ? 'err' : 'warn', label: 'Washer oil changes due', value: wc.overdue + wc.soon,
      sub: wc.overdue + wc.soon ? num(wc.overdue) + ' overdue, ' + num(wc.soon) + ' due soon' : wc.unset ? plural(wc.unset, 'washer') + ' with no interval' : noWashers ? 'No washers yet' : 'None due',
      pill: wc.overdue ? ['err', wc.overdue + ' overdue'] : wc.soon ? ['warn', wc.soon + ' due soon'] : wc.unset ? ['n', 'Needs setup'] : noWashers ? ['n', 'No washers'] : ['ok', 'All good'] }
  ].filter(Boolean);

  // Keyed by week, so a new week's cards arrive together; a washer save keeps the rest still.
  return <>
    {top}
    <div key={w} className={'dg-g' + (cards.length === 3 ? ' is-3' : '')} aria-busy={S.busy ? 'true' : undefined} data-rdg-week={w}>
      {cards.map((o, i) => <Kpi key={o.label} o={o} i={i} />)}
      <Inspections ins={ins} w={w} />
      <Washers S={S} edit={edit} setEdit={setEdit} editErr={editErr} setEditErr={setEditErr} flash={flash} onSave={saveInterval} onService={logService} />
      <TimeOff d={d} cur={cur} />
      <Tools d={d} />
    </div>
  </>;
}
