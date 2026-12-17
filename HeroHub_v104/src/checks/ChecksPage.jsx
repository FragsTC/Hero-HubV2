// The Checks page (More > Checks) in React. Techs log checks collected at jobs; the office marks them received.
//
// Laptops: a header with the period switch, Monday summary and Log a Check; thin figures for what came in and what is
// still out; every check in one list, and beside it either the picked check (inspector) or who is holding checks
// and what came in by week. Phones and the Duo: the blue page header (window.hqHero, like every phone page) with
// what is still out, then the same list; a check opens in a bottom sheet.
//
// One light card surface, hairlines, no idle or looping animation and no blur (Home's rules). Motion only marks
// something that happened: a row arriving or leaving, the picked row's tint, the lead figure counting once.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../home/data/resource.js';
import { snack } from '../home/data/legacy.js';
import { Button, Icon, Pills, SPRING, Ticker } from '../home/ui/index.jsx';
import { Sheet } from './Sheet.jsx';
import { Detail, Status } from './Detail.jsx';
import { CheckForm } from './CheckForm.jsx';
import { SummarySheet } from './SummarySheet.jsx';
import { useMedia } from './useMedia.js';
import { bridge } from './bridge.js';
import {
  PERIODS, addDays, cap, checkSettings, checksAll, daysOut, errText, first, fmtDate, fmtShort, key, money, moneyRound, moneyShort,
  nyKey, overdue, periodStart, plural, receive, recvKey, recvLabel, remind, remove, shortName, staff as staffRes, stateOf, sumOf, today, weekStart
} from './data.js';

const FILTERS = [{ id: 'all', label: 'All' }, { id: 'out', label: 'Still out' }, { id: 'overdue', label: 'Overdue' }, { id: 'received', label: 'Received' }];
const UNDO_MS = 6500;
const deleting = new Map();   // id -> timer: deleted for real once its Undo has gone
function flushDeletes() { deleting.forEach((tm, id) => { clearTimeout(tm); remove(id).catch(() => {}); }); deleting.clear(); }
window.addEventListener('pagehide', flushDeletes);

// Overdue flips at midnight without a database change: the page reads the day again every minute.
function useToday() {
  const [t, setT] = useState(today);
  useEffect(() => { const i = setInterval(() => setT(today()), 60000); return () => clearInterval(i); }, []);
  return t;
}

export function ChecksPage() {
  const { user, isManager: mgr } = useAuth();
  const uid = (user && user.uid) || '';
  const phone = useMedia('(max-width: 1023px)');
  const t = useToday();
  const state = useResource(uid ? checksAll : null);
  const settings = useResource(uid && mgr ? checkSettings : null);
  const people = useResource(uid && mgr ? staffRes : null);
  const [period, setPeriod] = useState('week');
  const [filter, setFilter] = useState('all');
  const [pick, setPick] = useState(null);
  const [sheet, setSheet] = useState(false);       // phones: the picked check is open in a sheet
  const [form, setForm] = useState(null);          // null closed, { edit } open
  const [summary, setSummary] = useState(false);
  const [gone, setGone] = useState(() => new Set(deleting.keys()));
  const [busy, setBusy] = useState(null);

  // New user on this device: start from scratch.
  const who = useRef(uid);
  useEffect(() => { if (who.current !== uid) { who.current = uid; setPeriod('week'); setFilter('all'); setPick(null); setSheet(false); setForm(null); } }, [uid]);

  const rows = state.data;
  const all = useMemo(() => (rows || []).filter(r => (mgr || r.created_by === uid) && !gone.has(r.id)), [rows, mgr, uid, gone]);
  const outs = useMemo(() => all.filter(r => r.status === 'out'), [all]);
  const late = useMemo(() => outs.filter(r => overdue(r, t)), [outs, t]);
  const from = periodStart(period);
  const inPer = all.filter(r => r.status === 'out' || recvKey(r) >= from);
  const counts = { all: inPer.length, out: outs.length, overdue: late.length, received: inPer.filter(r => r.status === 'received').length };
  let list = inPer.filter(r => filter === 'all' || (filter === 'out' ? r.status === 'out' : stateOf(r, t) === filter));
  list = list.slice().sort(filter === 'out' || filter === 'overdue'
    ? (a, b) => (overdue(b, t) - overdue(a, t)) || String(a.created_at).localeCompare(String(b.created_at))
    : (a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const sel = pick ? all.find(r => r.id === pick) || null : null;

  // Outside asks (notification '#checks:<id>', the phone FAB, the Add sheet, Home's "Open this check").
  const ready = rows !== undefined;
  useEffect(() => {
    bridge.attach({
      open(id) {
        const r = (state.data || []).find(x => x.id === id);
        if (!r) return false;
        if (r.status === 'received') { setFilter('all'); setPeriod('90'); }
        setPick(id); setSheet(true);
        return true;
      },
      form() { setForm({ edit: null }); },
      rows: () => state.data || []
    });
  });
  useEffect(() => { if (ready) bridge.ready(); }, [ready]);
  useEffect(() => () => bridge.detach(), []);

  function choose(r) { setPick(r.id); if (phone) setSheet(true); }
  function close() { setSheet(false); if (phone) setPick(null); }

  async function doReceive(r) {
    setBusy(r.id);
    const before = rows;
    mutate(checksAll, d => d.map(x => (x.id === r.id ? Object.assign({}, x, { status: 'received', received_at: new Date().toISOString(), received_by_name: (window.authUser || {}).username || '' }) : x)));
    try {
      await receive(r.id);
      snack('Marked ' + money(r.amount) + ' from ' + r.customer + ' received', { action: 'Undo', onAction: () => {
        receive(r.id, true).then(() => reload(checksAll)).catch(e => snack('Couldn\u2019t undo: ' + errText(e), { kind: 'error' }));
      } });
      reload(checksAll);
    } catch (e) {
      mutate(checksAll, () => before);
      snack('Couldn\u2019t save that: ' + errText(e), { kind: 'error' });
    } finally { setBusy(null); }
  }
  async function doRemind(r, d) {
    const was = r.remind_on;
    setBusy(r.id);
    mutate(checksAll, x => x.map(y => (y.id === r.id ? Object.assign({}, y, { remind_on: d, reminded_on: null }) : y)));
    try { await remind(r.id, d); snack('We\u2019ll remind you ' + fmtDate(d).replace(/^(Today|Tomorrow)$/, x => x.toLowerCase()) + ' at 9 AM'); }
    catch (e) { mutate(checksAll, x => x.map(y => (y.id === r.id ? Object.assign({}, y, { remind_on: was }) : y))); snack('Couldn\u2019t set the reminder: ' + errText(e), { kind: 'error' }); }
    finally { setBusy(null); }
  }
  function doDelete(r) {
    const hide = on => setGone(g => { const n = new Set(g); if (on) n.add(r.id); else n.delete(r.id); return n; });
    hide(true); setPick(null); setSheet(false);
    deleting.set(r.id, setTimeout(() => {
      remove(r.id).then(() => { deleting.delete(r.id); return reload(checksAll); }).then(() => hide(false))
        .catch(e => { deleting.delete(r.id); hide(false); snack('Couldn\u2019t delete: ' + errText(e), { kind: 'error' }); });
    }, UNDO_MS));
    snack('Deleted the check from ' + r.customer, { action: 'Undo', onAction: () => { clearTimeout(deleting.get(r.id)); deleting.delete(r.id); hide(false); } });
  }
  const canEdit = r => mgr || (r.created_by === uid && r.status === 'out');
  function actions(r) {
    return (
      <div className="rc-acts">
        {r.status === 'out' && mgr && <Button icon="check" busy={busy === r.id} onClick={() => doReceive(r)}>Mark received</Button>}
        {canEdit(r) && <Button kind="ghost" onClick={() => { setSheet(false); setForm({ edit: r }); }}>Edit</Button>}
        {canEdit(r) && <button type="button" className="rh-btn is-ghost rc-danger" onClick={() => doDelete(r)}><span>Delete</span></button>}
      </div>
    );
  }

  const summaryTo = mgr && settings.data ? (settings.data.summary_to || []) : [];
  const nameOf = id => { const s = (people.data || []).find(x => x.user_id === id); return s ? s.display_name || s.email || '' : ''; };
  const summaryNames = summaryTo.map(id => nameOf(id) || 'someone').join(', ') || 'nobody';

  const first_ = rows === undefined;
  const failed = first_ && state.error;
  return (
    <div className={'rh rc' + (mgr ? ' is-mgr' : ' is-tech')} data-no-tc data-rc-page>
      {phone && <PhoneHero outs={outs} late={late} mgr={mgr} all={all} loading={first_ && !failed} failed={failed} t={t} />}
      <header className="rc-top">
        <h1 className="rc-title">Checks</h1>
        <div className="rc-top-r">
          <Pills id="rc-period" label="Period" options={PERIODS} value={period} onChange={setPeriod} />
          {mgr && !phone && <button type="button" className="rh-btn is-ghost" onClick={() => setSummary(true)} title={'Goes to ' + summaryNames}><Icon name="bell" size={15} /><span>Monday Summary</span></button>}
          {!phone && <Button icon="plus" onClick={() => setForm({ edit: null })}>Log a Check</Button>}
        </div>
      </header>

      {failed ? (
        <section className="rc-card rc-state" role="alert">
          <Icon name="alert-triangle" size={22} />
          <div><b>Couldn’t load checks</b><small>{navigator.onLine === false ? 'You’re offline. Checks will load when you’re back online.' : 'Check your connection and try again.'}</small></div>
          <Button kind="ghost" icon="refresh" onClick={() => reload(checksAll)}>Try Again</Button>
        </section>
      ) : first_ ? (
        <section className="rc-card rc-state" aria-busy="true"><div className="rh-loading" aria-label="Loading checks"><span style={{ width: '60%' }} /><span style={{ width: '80%' }} /><span style={{ width: '45%' }} /></div></section>
      ) : (
        <>
          {!phone && <Figures all={all} outs={outs} late={late} period={period} mgr={mgr} />}
          <div className={'rc-grid' + (sel && !phone ? ' has-sel' : '')}>
            <section className="rc-card rc-list" aria-label="All checks">
              <div className="rc-list-head">
                <Pills id="rc-filter" label="Show" value={filter} onChange={f => { setFilter(f); }} options={FILTERS.map(f => ({ id: f.id, label: f.label, n: f.id === 'all' ? 0 : counts[f.id] }))} />
                <span className="rc-count">{list.length === all.length ? plural(all.length, 'check') : 'Showing ' + list.length + ' of ' + all.length}</span>
              </div>
              {!list.length ? <Empty filter={filter} period={period} mgr={mgr} /> : (
                <div className="rc-table" role="list">
                  <div className="rc-row rc-th" aria-hidden="true"><span>Customer</span><span className="rc-when">Logged</span><span className="rc-amt">Amount</span><span className="rc-stc">Status</span></div>
                  <AnimatePresence initial={false}>
                    {list.map(r => {
                      const on = !!sel && sel.id === r.id && !phone;
                      const logged = cap(fmtShort(key(new Date(r.created_at))));
                      const sub = [mgr ? shortName(r.created_by_name) : '', '#' + r.check_no, r.address || ''].filter(Boolean).join(', ');
                      return (
                        <m.div key={r.id} role="listitem" layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }} transition={SPRING}>
                          <button type="button" className={'rc-row' + (on ? ' is-on' : '') + ' is-' + stateOf(r, t)} data-rc-row={r.id} aria-pressed={on}
                            onClick={() => choose(r)} aria-label={[r.customer, money(r.amount), sub, 'logged ' + logged.toLowerCase(), stateOf(r, t) === 'out' ? 'still out' : stateOf(r, t)].join(', ')}>
                            <span className="rc-tx"><b>{r.customer}</b><small>{sub}<span className="rc-subw">, {logged}</span></small></span>
                            <span className="rc-when">{logged}</span>
                            <span className="rc-amt">{money(r.amount)}</span>
                            <span className="rc-stc"><Status r={r} t={t} mgr={mgr} /></span>
                          </button>
                        </m.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </section>
            <div className="rc-side">
              {sel && !phone ? (
                <section className="rc-card rc-insp" aria-label={'Check from ' + sel.customer} key={sel.id}>
                  <div className="rc-insp-head">
                    <h2>{sel.customer}</h2>
                    <button type="button" className="rc-x" onClick={() => setPick(null)} aria-label="Close this check"><Icon name="x" size={18} /></button>
                  </div>
                  <Detail r={sel} t={t} mgr={mgr} busy={busy === sel.id} onRemind={d => doRemind(sel, d)} />
                  {actions(sel)}
                </section>
              ) : (
                <>
                  {mgr && <Holding outs={outs} t={t} onPick={choose} />}
                  <Weeks all={all} />
                </>
              )}
            </div>
          </div>
          {mgr && phone && (
            <p className="rc-setting"><Icon name="bell" size={16} /><span>Monday summary of checks not turned in goes to <b>{summaryNames}</b></span>
              <button type="button" className="rh-link" onClick={() => setSummary(true)}>Change</button></p>
          )}
        </>
      )}

      {phone && (
        <Sheet open={sheet && !!sel} title={sel ? sel.customer : ''} onClose={close} footer={sel ? actions(sel) : null}>
          {sel && <Detail r={sel} t={t} mgr={mgr} busy={busy === sel.id} onRemind={d => doRemind(sel, d)} />}
        </Sheet>
      )}
      <CheckForm open={!!form} edit={form && form.edit} uid={uid} mgr={mgr} onClose={() => setForm(null)} onSaved={() => reload(checksAll)} snack={snack} />
      {mgr && <SummarySheet open={summary} staff={people.data} chosen={summaryTo} onClose={() => setSummary(false)} snack={snack}
        onSaved={ids => mutate(checkSettings, d => Object.assign({}, d, { summary_to: ids }))} />}
    </div>
  );
}

// Thin figures: received in the period (the lead, counted up once), the other period, still out, overdue. Only
// figures above zero show; when none are, one sentence says so.
function Figures({ all, outs, late, period, mgr }) {
  const other = period === 'week' ? 'month' : 'week';
  const f = [period, other].map(p => { const l = all.filter(r => { const k = recvKey(r); return k && k >= periodStart(p); }); return { id: 'r-' + p, v: sumOf(l), n: l.length, t: recvLabel(p), lead: p === period }; });
  f.push({ id: 'out', v: sumOf(outs), n: outs.length, t: mgr ? 'Still out' : 'With you' });
  f.push({ id: 'late', v: sumOf(late), n: late.length, t: 'Overdue', bad: true });
  const on = f.filter(x => x.n > 0);
  if (!on.length) return (
    <section className="rc-figs is-none"><p className="rc-none-h">{mgr ? 'No checks yet' : 'You’re not holding any checks'}</p><p className="rc-none-s">When a tech logs a check at a job, it shows up here.</p></section>
  );
  return (
    <section className="rc-figs" aria-live="polite" aria-label="Checks summary">
      {on.map(x => (
        <div key={x.id} className={'rc-fig' + (x.lead ? ' is-lead' : '') + (x.bad ? ' is-bad' : '')} data-rc-fig={x.id}>
          {x.lead ? <Ticker value={x.v} format={moneyShort} className="rc-fig-n" /> : <b className="rc-fig-n">{moneyShort(x.v)}</b>}
          <small>{x.t}, {plural(x.n, 'check')}</small>
        </div>
      ))}
    </section>
  );
}

function Empty({ filter, period, mgr }) {
  const per = period === 'week' ? 'this week' : period === 'month' ? 'this month' : 'in 90 days';
  const title = filter === 'received' ? 'Nothing received ' + per : filter === 'overdue' ? 'Nothing overdue' : filter === 'out' ? (mgr ? 'Every check is in' : 'You’re not holding any checks') : 'No checks';
  const text = filter === 'overdue' ? 'Every check is still inside its reminder.' : filter === 'received' ? 'Pick a longer period to see more.'
    : mgr ? 'When a tech logs a check at a job, you’ll get a notification and it shows up here.' : 'Got a check at a job? Tap Log a check so the office knows it’s coming.';
  return <div className="rc-empty"><Icon name={filter === 'received' ? 'cheque' : 'check-circle'} size={24} /><b>{title}</b><small>{text}</small></div>;
}

// Who's holding checks: one row per tech with checks out, a thin track for their share, red while any is overdue.
function Holding({ outs, t, onPick }) {
  const H = useMemo(() => {
    const m_ = {}, out = [];
    outs.forEach(r => {
      const k = r.created_by || r.created_by_name;
      if (!m_[k]) { m_[k] = { k, name: r.created_by_name || 'Unknown', amt: 0, n: 0, od: 0, oldest: r }; out.push(m_[k]); }
      const h = m_[k]; h.amt += Number(r.amount || 0); h.n++; if (overdue(r, t)) h.od++; if (daysOut(r, t) > daysOut(h.oldest, t)) h.oldest = r;
    });
    return out.sort((a, b) => b.amt - a.amt);
  }, [outs, t]);
  const mx = Math.max(1, ...H.map(h => h.amt));
  return (
    <section className="rc-card rc-hold" aria-label="Who’s holding checks">
      <div className="rc-ch"><h2>Who’s Holding Checks</h2>{H.length > 0 && <span>{moneyShort(sumOf(outs))} out</span>}</div>
      {!H.length ? <p className="rc-quiet">No one is holding a check.</p> : (
        <ul className="rc-hl">
          {H.map(h => (
            <li key={h.k}>
              <button type="button" className="rc-hd" onClick={() => onPick(h.oldest)} aria-label={shortName(h.name) + ', ' + plural(h.n, 'check') + ', ' + moneyShort(h.amt) + (h.od ? ', ' + h.od + ' overdue' : '') + '. Open the oldest.'}>
                <span className="rc-hd-t"><b>{shortName(h.name)}</b><small>{plural(h.n, 'check')}{h.od ? <em>, {h.od} overdue</em> : null}</small></span>
                <b className="rc-hd-a">{moneyShort(h.amt)}</b>
                <i className="rc-track"><i className={h.od ? 'is-bad' : ''} style={{ width: (h.amt / mx * 100).toFixed(1) + '%' }} /></i>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Received by week: the last 8 weeks (Monday on) as a ledger with thin tracks; this week tinted.
function Weeks({ all }) {
  const cur = weekStart(nyKey(new Date()));
  const W = [];
  for (let i = 7; i >= 0; i--) W.push({ from: addDays(cur, -7 * i), v: 0, n: 0 });
  all.forEach(r => { const k = recvKey(r); if (!k) return; const w = W.find(x => k >= x.from && k < addDays(x.from, 7)); if (w) { w.v += Number(r.amount || 0); w.n++; } });
  const mx = Math.max(1, ...W.map(w => w.v));
  const avg = W.slice(0, 7).reduce((s, w) => s + w.v, 0) / 7;
  const md = k => new Date(k + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <section className="rc-card rc-weeks" aria-label="Received by week">
      <div className="rc-ch"><h2>Received by Week</h2><span>Average {moneyRound(avg)}</span></div>
      <ul className="rc-wl">
        {W.slice().reverse().map((w, i) => (
          <li key={w.from} className={i === 0 ? 'is-now' : ''}>
            <span className="rc-wl-l">{i === 0 ? 'This week' : 'Week of ' + md(w.from)}</span>
            <span className="rc-wl-n">{w.n ? plural(w.n, 'check') : ''}</span>
            <b className="rc-wl-v">{moneyShort(w.v)}</b>
            <i className="rc-track"><i style={{ width: (w.v / mx * 100).toFixed(1) + '%' }} /></i>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Phones: the blue page header every phone page opens on (js/page-hero.js), with what is still out.
function PhoneHero({ outs, late, mgr, all, loading, failed, t }) {
  if (typeof window.hqHero !== 'function') return null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let o;
  if (failed) o = { icon: 'cheque', title: 'Checks', sub: 'Not loaded', cls: 'pgx-ck', body: '<div class="pgx-say">Couldn’t load checks</div>' };
  else if (loading) o = { icon: 'cheque', title: 'Checks', sub: 'Loading…', cls: 'pgx-ck', body: '<p class="pgh-sub" role="status">Loading checks…</p>' };
  else if (outs.length) {
    const tot = sumOf(outs);
    o = { icon: 'cheque', title: 'Checks', sub: mgr ? 'Still out' : 'With you', cls: 'pgx-ck',
      body: '<div class="pgh-big">' + moneyShort(tot) + '</div><div class="pgh-chips"><span class="pgh-chip">' + plural(outs.length, 'check') + '</span>' +
        (late.length ? '<span class="pgh-chip red">' + late.length + ' overdue</span>' : '') + '</div>' +
        (mgr ? '' : '<p class="pgh-sub pgx-ck-note">Drop ' + (outs.length === 1 ? 'it' : 'them') + ' at the office. The office marks ' + (outs.length === 1 ? 'it' : 'them') + ' received.</p>') };
  } else {
    const last = all.filter(r => r.status === 'received' && r.received_at).sort((a, b) => String(b.received_at).localeCompare(String(a.received_at)))[0];
    o = { icon: 'cheque', title: 'Checks', sub: 'All turned in', cls: 'pgx-ck is-calm',
      body: '<div class="pgh-big pgx-calm">' + (mgr ? 'Every check is in' : 'You’re not holding any checks') + '</div><p class="pgh-sub">' +
        (last ? 'Last one turned in ' + esc(fmtShort(key(new Date(last.received_at)))) + (mgr && last.created_by_name ? ' by ' + esc(first(last.created_by_name)) : '') + '.' : mgr ? 'Nothing is waiting to come in.' : 'Got a check at a job? Tap Log a check.') + '</p>' };
  }
  return <div className="rc-hero" dangerouslySetInnerHTML={{ __html: window.hqHero(o) }} />;
}
