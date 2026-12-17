// The Field Reports page in React: damage and injury reports, a pointer to Touch-Ups (callbacks moved there) and
// expenses. Laid out like Checks and Touch-Ups: straight on the page, a one-line summary instead of a big card, hairline
// rows, square buttons, no bar graphs. Every dialog is a sheet (./sheets.jsx). Motion only on something that just
// happened: a row arriving or leaving, the tab highlight sliding, a checkbox ticking.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { snack } from '../home/data/legacy.js';
import { useMedia } from '../checks/useMedia.js';
import { bridge } from './bridge.js';
import { DeclineSheet, ExpenseSheet, IncidentSheet, ResolveSheet } from './sheets.jsx';
import { EXP, KINDS, R, TABS, api, errText, expStatus, expenseSummary, fmt, incidentSummary, isOpen, money, name, plural, snapshot, useVersion } from './data.js';

function Tag({ tone, children }) {
  return <span className={'rrp-st' + (tone ? ' is-' + tone : '')}><i aria-hidden="true" />{children}</span>;
}
function Hero({ o }) {
  if (typeof window.hqHero !== 'function') return null;
  return <div className="rrp-hero" dangerouslySetInnerHTML={{ __html: window.hqHero(o) }} />;
}
function Files({ paths, label }) {
  if (!Array.isArray(paths) || !paths.length) return null;
  const openFile = p => {
    Promise.resolve(R().fileUrl(p)).then(u => { if (u) window.open(u, '_blank', 'noopener'); else snack('That file couldn’t be opened. Refresh and try again.', { kind: 'error' }); })
      .catch(() => snack('That file couldn’t be opened. Refresh and try again.', { kind: 'error' }));
  };
  return (
    <div className="rrp-files">
      {paths.map((p, i) => <button key={p + i} type="button" className="rrp-file" onClick={() => openFile(p)}><Icon name="camera" size={15} />{label || 'Photo'}{paths.length > 1 ? ' ' + (i + 1) : ''}</button>)}
    </div>
  );
}
const rowIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } }, transition: SOFT };

function Row({ id, icon, tone, title, status, meta, amount, children, acts }) {
  return (
    <m.li className={'rrp-row' + (tone ? ' is-' + tone : '')} data-rrp-row={id} layout="position" {...rowIn}>
      <span className="rrp-ic" aria-hidden="true"><Icon name={icon} size={20} /></span>
      <div className="rrp-main">
        <div className="rrp-head">
          <b className="rrp-title">{title}</b>
          {amount && <span className="rrp-amt">{amount}</span>}
        </div>
        <div className="rrp-meta">{status}{meta && <span>{meta}</span>}</div>
        {children}
        {acts && <div className="rrp-acts">{acts}</div>}
      </div>
    </m.li>
  );
}

function Incidents({ list, mgr, onResolve }) {
  return (
    <m.ul className="rrp-list" aria-label="Damage and injury reports">
      <AnimatePresence initial={false}>
        {list.map(x => {
          const kind = name(KINDS, x.kind) || 'Incident', op = isOpen(x);
          const by = mgr && x.byName ? 'Reported by ' + x.byName : '';
          const told = x.customerTold ? (by ? 'the customer has been told' : 'The customer has been told') : '';
          return (
            <Row key={x.id} id={x.id} icon={x.kind === 'injury' ? 'user' : x.kind === 'vehicle' ? 'truck' : 'alert-triangle'} tone={op ? (x.hurt ? 'bad' : 'warn') : ''}
              title={x.where || kind}
              status={<>{op ? <Tag tone="warn">Open</Tag> : <Tag tone="ok">Resolved</Tag>}{x.hurt && op && <Tag tone="bad">Someone hurt</Tag>}</>}
              meta={[kind, fmt(x.when || x.at)].filter(Boolean).join(', ')}
              acts={mgr && op ? <Button kind="ghost" onClick={() => onResolve(x)} label={'Resolve: ' + (x.where || kind)}>Resolve</Button> : null}>
              {x.what && <p className="rrp-text">{x.what}</p>}
              {(by || told) && <p className="rrp-mut">{[by, told].filter(Boolean).join(', ')}</p>}
              <Files paths={x.photos} />
              {x.resolution && <p className="rrp-mut">Resolved{x.resolvedBy ? ' by ' + x.resolvedBy : ''}: {x.resolution}</p>}
            </Row>
          );
        })}
      </AnimatePresence>
    </m.ul>
  );
}

function Expenses({ list, mgr, onDecline, onSet, busy }) {
  return (
    <m.ul className="rrp-list" aria-label="Expenses">
      <AnimatePresence initial={false}>
        {list.map(x => {
          const s = expStatus(x), st = EXP[s] || [s, ''];
          const acts = !mgr ? null : s === 'submitted' ? <>
            <Button kind="ghost" busy={busy === x.id} onClick={() => onDecline(x)} label={'Decline ' + (x.what || 'expense')}>Decline</Button>
            <Button busy={busy === x.id} onClick={() => onSet(x, 'approved')} label={'Approve ' + (x.what || 'expense')}>Approve</Button>
          </> : s === 'approved' ? <Button kind="ghost" busy={busy === x.id} onClick={() => onSet(x, 'paid')} label={'Mark paid: ' + (x.what || 'expense')}>Mark paid</Button> : null;
          return (
            <Row key={x.id} id={x.id} icon="dollar" tone={s === 'submitted' ? 'warn' : ''} title={x.what || 'Expense'} amount={money(x.amount)}
              status={<Tag tone={st[1]}>{st[0]}</Tag>} meta={fmt(x.date)} acts={acts}>
              {mgr && x.byName && <p className="rrp-mut">From {x.byName}</p>}
              <Files paths={x.receipt} label="Receipt" />
              {x.managerNote && <p className="rrp-mut">{x.managerNote}</p>}
            </Row>
          );
        })}
      </AnimatePresence>
    </m.ul>
  );
}

const EMPTY = {
  incidents: ['No damage or injuries reported', 'If something breaks or someone gets hurt on a job, report it here the same day.'],
  expenses: ['No expenses yet', 'Get approval first, then send the receipt here to be paid back.']
};

export function ReportsPage({ open }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  const [failed, setFailed] = useState('');
  const [sheet, setSheet] = useState('');
  const [resolving, setResolving] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [busy, setBusy] = useState('');
  const S = snapshot(), tab = S.tab, mgr = S.mgr;

  // The page asks for js/reports.js when it opens (it is normally loaded by then) and refreshes the tab.
  useEffect(() => {
    if (!open) return;
    let live = true;
    api().then(r => { if (live) { setFailed(''); r.reload(); } }).catch(e => { if (live) setFailed(errText(e)); });
    return () => { live = false; };
  }, [open]);

  // How the rest of the app (and the legacy names hqReportIncident, hqReportExpense...) opens these sheets.
  useEffect(() => {
    const find = (t, id) => (snapshot()[t] || []).find(x => x.id === id) || null;
    bridge.attach({
      incident: () => setSheet('incident'),
      expense: () => setSheet('expense'),
      resolve: id => { const x = find('incidents', id); if (x) setResolving(x); },
      decline: id => { const x = find('expenses', id); if (x) setDeclining(x); }
    });
    return () => bridge.detach();
  }, []);

  async function setExp(x, status) {
    setBusy(x.id);
    try { await R().setExpense(x.id, status, ''); snack(status === 'approved' ? 'Approved. It goes on the next payroll.' : 'Marked paid.'); }
    catch (e) { snack('Couldn’t update the expense: ' + errText(e), { kind: 'error' }); }
    finally { setBusy(''); }
  }

  const sheets = <>
    <IncidentSheet open={sheet === 'incident'} onClose={() => setSheet('')} snack={snack} />
    <ExpenseSheet open={sheet === 'expense'} onClose={() => setSheet('')} snack={snack} />
    <ResolveSheet row={resolving} onClose={() => setResolving(null)} snack={snack} />
    <DeclineSheet row={declining} onClose={() => setDeclining(null)} snack={snack} />
  </>;
  if (!open) return sheets;

  const list = S[tab], loaded = S.loaded && S.loaded[tab];
  const inc = incidentSummary(S.incidents || []), exp = expenseSummary(S.expenses || []);
  const counts = { incidents: inc.open, callbacks: 0, expenses: mgr ? exp.waiting : 0 };
  const add = tab === 'incidents' ? ['Report damage or an injury', () => setSheet('incident')] : tab === 'expenses' ? ['Add an expense', () => setSheet('expense')] : null;
  const sub = { incidents: mgr ? 'Everyone’s reports, newest first.' : 'Your reports. Managers see every report.', callbacks: '', expenses: mgr ? 'Approve, then mark paid once it’s on payroll.' : 'Your expenses. Get approval before you buy, and keep the receipt.' }[tab];

  let summary = null;
  if (Array.isArray(list) && list.length && tab === 'incidents') {
    summary = <p className="rrp-sum" data-rrp-sum="incidents">
      {inc.open ? <span className="rrp-sum-c"><b>{inc.open}</b> open</span> : <span className="rrp-sum-c is-ok"><Icon name="check" size={16} />All resolved</span>}
      {inc.hurt > 0 && <span className="rrp-sum-c is-bad"><b>{inc.hurt}</b> with someone hurt</span>}
      {inc.resolved > 0 && inc.open > 0 && <span className="rrp-sum-c is-ok"><b>{inc.resolved}</b> resolved</span>}
    </p>;
  } else if (Array.isArray(list) && list.length && tab === 'expenses') {
    summary = <p className="rrp-sum" data-rrp-sum="expenses">
      <span className="rrp-sum-c"><b>{money(exp.owed)}</b> approved, to pay back</span>
      {exp.waiting > 0 && <span className="rrp-sum-c is-warn"><b>{exp.waiting}</b> waiting for approval</span>}
      {exp.paid > 0 && <span className="rrp-sum-c is-ok"><b>{exp.paid}</b> paid</span>}
      {exp.declined > 0 && <span className="rrp-sum-c is-bad"><b>{exp.declined}</b> declined</span>}
    </p>;
  }

  let body;
  if (failed || S.missing) body = failed ? <div className="rc-empty rrp-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load Field Reports</b><small>{failed}</small></div> : <p className="rrp-wait" role="status">Loading…</p>;
  else if (tab === 'callbacks') body = (
    <div className="rc-empty rrp-empty" data-rrp-empty="callbacks">
      <Icon name="squeegee" size={24} /><b>Touch-Ups have their own page</b>
      <small>Log them, set the return visit, give the verdict and mark them fixed on the Touch-Ups page.</small>
      <Button onClick={() => window.goTo && window.goTo('touchups')} icon="squeegee">Open Touch-Ups</Button>
    </div>
  );
  else if (list === null) body = (
    <div className="rc-empty rrp-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load these</b><small>Check your signal, then try again.</small>
      <Button kind="ghost" onClick={() => R().reload(tab)}>Try again</Button></div>
  );
  else if (!loaded && !list.length) body = <p className="rrp-wait" role="status">Loading {tab === 'expenses' ? 'expenses' : 'reports'}…</p>;
  else if (!list.length) body = <div className="rc-empty rrp-empty" data-rrp-empty={tab}><Icon name={tab === 'expenses' ? 'dollar' : 'clipboard-check'} size={24} /><b>{EMPTY[tab][0]}</b><small>{EMPTY[tab][1]}</small></div>;
  else if (tab === 'incidents') body = <Incidents list={list} mgr={mgr} onResolve={setResolving} />;
  else body = <Expenses list={list} mgr={mgr} onDecline={setDeclining} onSet={setExp} busy={busy} />;

  const heroBody = tab === 'expenses' && !S.missing
    ? '<div class="pgh-big">' + money(exp.owed) + '<u>to pay back</u></div>' + (exp.waiting ? '<div class="pgh-chips"><span class="pgh-chip">' + plural(exp.waiting, 'waiting', 'waiting') + '</span></div>' : '')
    : inc.open ? '<div class="pgh-big">' + inc.open + '<u>open</u></div>' + (inc.hurt ? '<div class="pgh-chips"><span class="pgh-chip red">' + inc.hurt + ' with someone hurt</span></div>' : '')
      : '<p class="pgh-sub">Damage, injuries and expenses</p>';

  return (
    <div className="rh rrp" data-no-tc data-rrp-page={tab}>
      {phone && <Hero o={{ icon: 'clipboard-check', title: 'Field Reports', sub: 'Damage, injuries and expenses', body: heroBody }} />}
      <h1 className="rrp-h1">Field Reports</h1>
      <div className="rrp-top">
        <HaloToggleGroup id="rrp-tab" label="Report type" value={tab} onChange={t => R() && R().setTab(t)} options={TABS.map(t => ({ id: t[0], label: t[1], n: counts[t[0]] }))} />
        <span className="rrp-gap" />
        {add && <span className="rrp-add" data-rrp-add={tab}><Button icon="plus" onClick={add[1]}>{add[0]}</Button></span>}
      </div>
      {sub && <p className="rrp-sub">{sub}</p>}
      {summary}
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={tab} className="rrp-body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.18, ease: 'easeOut' }}>
          {body}
        </m.div>
      </AnimatePresence>
      {sheets}
    </div>
  );
}
