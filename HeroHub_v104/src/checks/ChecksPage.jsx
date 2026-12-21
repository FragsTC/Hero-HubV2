// The Checks page (More > Checks) in React. Techs log checks collected at jobs; the office marks them received.
//
// Laid out like an inbox. One card holds a toolbar (tech, period, what is still out, Monday Summary, Log a Check) and
// every check in three groups you can fold: Overdue, Still out, Received. On a laptop a picked check opens in a
// second card that slides in on the right and pushes the list narrower (Drawer.jsx), with tabs for the checks opened
// lately. Phones and the Duo: the blue page header (window.hqHero) with what is still out, the same groups, and a
// check opens in a bottom sheet.
//
// One light card surface, hairlines, no idle or looping animation and no blur (Home's rules). Motion only marks
// something that happened: a row arriving or leaving, the drawer coming in.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HeroFrom } from '../chrome/PageHero.jsx';
import { AnimatePresence, LayoutGroup } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../home/data/resource.js';
import { snack } from '../home/data/legacy.js';
import { Button, Icon, SPRING } from '../home/ui/index.jsx';
import { Sheet } from './Sheet.jsx';
import { Avatar, Detail, Status } from './Detail.jsx';
import { Drawer } from './Drawer.jsx';
import { CheckForm } from './CheckForm.jsx';
import { SummarySheet } from './SummarySheet.jsx';
import { useMedia } from './useMedia.js';
import { KIT, Swap, useKit } from '../lib/motion-kit.jsx';
import { bridge } from './bridge.js';
import {
  PERIODS, cap, checkSettings, checksAll, errText, first, fmtDate, fmtShort, key, money, moneyShort,
  overdue, periodStart, plural, receive, recvKey, remind, remove, shortName, staff as staffRes, stateOf, sumOf, today
} from './data.js';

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
  const [tech, setTech] = useState('');            // managers: one tech's checks, '' for everyone
  const [folded, setFolded] = useState({});        // group id -> folded
  const [tabs, setTabs] = useState([]);            // laptops: checks opened lately, newest first (drawer tabs)
  const [pick, setPick] = useState(null);
  const [sheet, setSheet] = useState(false);       // phones: the picked check is open in a sheet
  const [form, setForm] = useState(null);          // null closed, { edit } open
  const [summary, setSummary] = useState(false);
  const [gone, setGone] = useState(() => new Set(deleting.keys()));
  const [busy, setBusy] = useState(null);
  const kit = useKit();   // the motion kit trial (src/lib/motion-kit.jsx); off with ?motion=old

  // New user on this device: start from scratch.
  const who = useRef(uid);
  useEffect(() => { if (who.current !== uid) { who.current = uid; setPeriod('week'); setTech(''); setFolded({}); setTabs([]); setPick(null); setSheet(false); setForm(null); } }, [uid]);

  const rows = state.data;
  const all = useMemo(() => (rows || []).filter(r => (mgr || r.created_by === uid) && !gone.has(r.id)), [rows, mgr, uid, gone]);
  const outs = useMemo(() => all.filter(r => r.status === 'out'), [all]);
  const late = useMemo(() => outs.filter(r => overdue(r, t)), [outs, t]);
  const from = periodStart(period);
  // Managers can narrow to one tech; the groups then hold only that tech's checks.
  const techs = useMemo(() => {
    const seen = {}, out = [];
    all.forEach(r => { const k = r.created_by || r.created_by_name; if (k && !seen[k]) { seen[k] = 1; out.push({ k, name: r.created_by_name || 'Unknown' }); } });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [all]);
  const mine = r => !tech || (r.created_by || r.created_by_name) === tech;
  const byNew = (a, b) => String(b.created_at).localeCompare(String(a.created_at));
  // Three groups, like an inbox you can fold: what needs the office now, what is still with a tech, what came in.
  const groups = [
    { id: 'overdue', label: 'Overdue', empty: 'Nothing overdue.', rows: outs.filter(r => mine(r) && overdue(r, t)).sort((a, b) => String(a.remind_on).localeCompare(String(b.remind_on)) || byNew(a, b)) },
    { id: 'out', label: mgr ? 'Still out' : 'With you', empty: mgr ? 'No other checks are out.' : 'Nothing else with you.', rows: outs.filter(r => mine(r) && !overdue(r, t)).sort(byNew) },
    { id: 'received', label: 'Received', empty: 'Nothing received ' + (period === 'week' ? 'this week.' : period === 'month' ? 'this month.' : 'in 90 days.'), rows: all.filter(r => mine(r) && r.status === 'received' && recvKey(r) >= from).sort((a, b) => String(b.received_at).localeCompare(String(a.received_at))) }
  ];
  const shown = groups.reduce((n, g) => n.concat(g.rows), []);
  const sel = pick ? all.find(r => r.id === pick) || null : null;

  // Outside asks (notification '#checks:<id>', the phone FAB, the Add sheet, Home's "Open this check").
  const ready = rows !== undefined;
  useEffect(() => {
    bridge.attach({
      open(id) {
        const r = (state.data || []).find(x => x.id === id);
        if (!r) return false;
        if (r.status === 'received' && recvKey(r) < periodStart(period)) setPeriod('90');
        setTech(''); setFolded({}); open_(id);
        return true;
      },
      form() { setForm({ edit: null }); },
      rows: () => state.data || []
    });
  });
  useEffect(() => { if (ready) bridge.ready(); }, [ready]);
  useEffect(() => () => bridge.detach(), []);

  // Opening a check: on a laptop it joins the drawer's tabs (newest first, four at most); on a phone it opens a sheet.
  function open_(id) { setPick(id); setSheet(true); setTabs(x => [id].concat(x.filter(y => y !== id)).slice(0, 4)); }
  function choose(r) { open_(r.id); }
  function closeTab(id) {
    const n = tabs.filter(y => y !== id);
    setTabs(n);
    if (pick === id) setPick(n[0] || null);
  }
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
    hide(true); setPick(null); setSheet(false); setTabs(x => x.filter(y => y !== r.id));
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
  const drawer = !phone && !!sel;
  return (
    <div className={'rh rc' + (mgr ? ' is-mgr' : ' is-tech')} data-no-tc data-rc-page>
      {phone && <PhoneHero outs={outs} late={late} mgr={mgr} all={all} loading={first_ && !failed} failed={failed} t={t} />}
      <div className={'rc-shell' + (drawer ? ' has-drawer' : '')}>
        <section className="rc-card rc-list" aria-label="Checks">
          <header className="rc-top">
            <h1 className="rc-title">Checks</h1>
            <div className="rc-tools">
              {mgr && techs.length > 1 && (
                <label className="rc-select"><Icon name="users" size={16} />
                  <select value={tech} onChange={e => setTech(e.target.value)} aria-label="Collected by">
                    <option value="">All techs</option>
                    {techs.map(x => <option key={x.k} value={x.k}>{x.name}</option>)}
                  </select><Icon name="chevron-down" size={14} />
                </label>
              )}
              <label className="rc-select is-soft"><Icon name="filter" size={16} />
                <select id="rc-period" value={period} onChange={e => setPeriod(e.target.value)} aria-label="Received in">
                  {PERIODS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select><Icon name="chevron-down" size={14} />
              </label>
              <span className="rc-tools-gap" />
              {!first_ && !failed && <Swap className="rc-outline" data-rc-out={outs.length} n={sumOf(outs)} text={outs.length ? moneyShort(sumOf(outs)) + (mgr ? ' still out' : ' with you') : 'Every check is in'} />}
              {mgr && !phone && <button type="button" className="rh-btn is-ghost rc-sum" onClick={() => setSummary(true)} title={'Monday summary goes to ' + summaryNames} aria-label="Monday summary"><Icon name="bell" size={15} /><span>Monday summary</span></button>}
              {!phone && <Button icon="plus" onClick={() => setForm({ edit: null })}>Log a check</Button>}
            </div>
          </header>
          {mgr && !first_ && !failed && <Holders outs={outs} t={t} tech={tech} onTech={setTech} />}

          {failed ? (
            <div className="rc-state" role="alert">
              <Icon name="alert-triangle" size={22} />
              <div><b>Couldn’t load checks</b><small>{navigator.onLine === false ? 'You’re offline. Checks will load when you’re back online.' : 'Check your connection and try again.'}</small></div>
              <Button kind="ghost" icon="refresh" onClick={() => reload(checksAll)}>Try again</Button>
            </div>
          ) : first_ ? (
            <div className="rc-state" aria-busy="true"><div className="rh-loading" aria-label="Loading checks"><span style={{ width: '60%' }} /><span style={{ width: '80%' }} /><span style={{ width: '45%' }} /></div></div>
          ) : !shown.length ? <Empty mgr={mgr} period={period} /> : (
            <m.div className="rc-table" {...(kit ? KIT.reveal : {})}>
              <div className={'rc-row rc-th' + (mgr ? '' : ' no-by')} aria-hidden="true">{mgr && <span>Collected by</span>}<span>Check</span><span>Status</span><span className="rc-amt">Amount</span><span className="rc-when">Logged</span></div>
              <LayoutGroup>
              {groups.map(g => (
                <m.div key={g.id} className={'rc-group is-' + g.id} data-rc-group={g.id} role="group" aria-label={g.label} layout={kit ? 'position' : false} transition={KIT.row.layout}>
                  <button type="button" className="rc-gh" aria-expanded={!folded[g.id]} onClick={() => setFolded(f => Object.assign({}, f, { [g.id]: !f[g.id] }))}>
                    <Icon name="chevron-down" size={16} className="rc-chev" />
                    <i className="rc-gdot" />
                    <b>{g.label}</b>
                    <Swap className="rc-gn" n={g.rows.length} text={String(g.rows.length)} />
                    <Swap className="rc-gt" n={sumOf(g.rows)} text={moneyShort(sumOf(g.rows))} />
                  </button>
                  <AnimatePresence initial={false}>
                  {!folded[g.id] && (
                    <m.div role="list" key="list" {...(kit ? KIT.fold : {})}>
                      {!g.rows.length && <p className="rc-gempty">{g.empty}</p>}
                      <AnimatePresence initial={false}>
                        {g.rows.map(r => {
                          const on = !!sel && sel.id === r.id && !phone;
                          const logged = cap(fmtShort(key(new Date(r.created_at))));
                          const sub = ['#' + r.check_no, r.address || ''].filter(Boolean).join(', ');
                          return (
                            <m.div key={r.id} role="listitem" layout="position" {...(kit
                              ? { initial: KIT.row.initial, animate: KIT.row.animate, exit: KIT.row.exit, transition: KIT.row.layout }
                              : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, x: 24, transition: { duration: 0.16 } }, transition: SPRING })}>
                              <button type="button" className={'rc-row' + (mgr ? '' : ' no-by') + (on ? ' is-on' : '') + ' is-' + stateOf(r, t)} data-rc-row={r.id} aria-pressed={on}
                                onClick={() => choose(r)} aria-label={[r.customer, money(r.amount), mgr ? shortName(r.created_by_name) : '', sub, 'logged ' + logged.toLowerCase(), stateOf(r, t) === 'out' ? 'still out' : stateOf(r, t)].filter(Boolean).join(', ')}>
                                {mgr && <span className="rc-by"><Avatar name={r.created_by_name} /><span>{shortName(r.created_by_name)}</span></span>}
                                <span className="rc-tx"><b>{r.customer}</b> <small>{sub}</small></span>
                                <span className="rc-stc"><Status r={r} t={t} mgr={mgr} /></span>
                                <span className="rc-amt">{money(r.amount)}</span>
                                <span className="rc-when">{logged}</span>
                              </button>
                            </m.div>
                          );
                        })}
                      </AnimatePresence>
                    </m.div>
                  )}
                  </AnimatePresence>
                </m.div>
              ))}
              </LayoutGroup>
            </m.div>
          )}
          {mgr && phone && !first_ && (
            <p className="rc-setting"><Icon name="bell" size={16} /><span>Monday summary of checks not turned in goes to <b>{summaryNames}</b></span>
              <button type="button" className="rh-link" onClick={() => setSummary(true)}>Change</button></p>
          )}
        </section>

        <AnimatePresence>
          {drawer && (
            <Drawer key="drawer" sel={sel} tabs={tabs.map(id => all.find(r => r.id === id)).filter(Boolean)} t={t} mgr={mgr} busy={busy === sel.id}
              canEdit={canEdit(sel)} onPick={id => setPick(id)} onCloseTab={closeTab} onClose={() => { setPick(null); setTabs([]); }}
              onReceive={() => doReceive(sel)} onRemind={d => doRemind(sel, d)} onEdit={() => setForm({ edit: sel })} onDelete={() => doDelete(sel)} />
          )}
        </AnimatePresence>
      </div>

      {phone && (
        <Sheet open={sheet && !!sel} title={sel ? sel.customer : ''} onClose={close} footer={sel ? actions(sel) : null}>
          {sel && <Detail r={sel} t={t} mgr={mgr} busy={busy === sel.id} onRemind={d => doRemind(sel, d)} onReceive={() => doReceive(sel)} phone />}
        </Sheet>
      )}
      <CheckForm open={!!form} edit={form && form.edit} uid={uid} mgr={mgr} onClose={() => setForm(null)} onSaved={() => reload(checksAll)} snack={snack} />
      {mgr && <SummarySheet open={summary} staff={people.data} chosen={summaryTo} onClose={() => setSummary(false)} snack={snack}
        onSaved={ids => mutate(checkSettings, d => Object.assign({}, d, { summary_to: ids }))} />}
    </div>
  );
}

// Who is holding checks that are not turned in: one plain entry per tech (name, count, total, overdue in red),
// largest total first. Clicking one narrows the list to that tech; clicking it again shows everyone.
function Holders({ outs, t, tech, onTech }) {
  const H = useMemo(() => {
    const by = {}, out = [];
    outs.forEach(r => {
      const k = r.created_by || r.created_by_name;
      if (!by[k]) { by[k] = { k, name: r.created_by_name || 'Unknown', amt: 0, n: 0, od: 0 }; out.push(by[k]); }
      by[k].amt += Number(r.amount || 0); by[k].n++; if (overdue(r, t)) by[k].od++;
    });
    return out.sort((a, b) => b.amt - a.amt);
  }, [outs, t]);
  if (!H.length) return null;
  return (
    <div className="rc-holders" role="group" aria-label="Who’s holding checks">
      <span className="rc-holders-h">Holding checks</span>
      {H.map(h => (
        <button key={h.k} type="button" className={'rc-holder' + (tech === h.k ? ' is-on' : '') + (h.od ? ' has-late' : '')} aria-pressed={tech === h.k}
          onClick={() => onTech(tech === h.k ? '' : h.k)} data-rc-holder={h.k}
          aria-label={shortName(h.name) + ', ' + plural(h.n, 'check') + ', ' + moneyShort(h.amt) + (h.od ? ', ' + h.od + ' overdue' : '')}>
          <b>{shortName(h.name)}</b>
          <span>{plural(h.n, 'check')}{h.od ? <em>, {h.od} overdue</em> : null}</span>
          <strong>{moneyShort(h.amt)}</strong>
        </button>
      ))}
    </div>
  );
}

function Empty({ mgr, period }) {
  const per = period === 'week' ? 'this week' : period === 'month' ? 'this month' : 'in the last 90 days';
  return <div className="rc-empty"><Icon name="cheque" size={24} /><b>{mgr ? 'No checks ' + per : 'You’re not holding any checks'}</b>
    <small>{mgr ? 'When a tech logs a check at a job, you’ll get a notification and it shows up here.' : 'Got a check at a job? Tap Log a check so the office knows it’s coming.'}</small></div>;
}

// Phones: the blue page header every phone page opens on (js/page-hero.js), with what is still out.
function PhoneHero({ outs, late, mgr, all, loading, failed, t }) {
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
  return <HeroFrom o={o} className="rc-hero" />;
}
