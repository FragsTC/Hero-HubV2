// The Bids page in React (managers and admins): public bids the weekday scan finds, tracked to submitted, won or lost.
// Laid out like Field Reports and Checks: straight on the page, a one-line summary instead of big cards, hairline rows,
// square buttons, no bar graphs. Every dialog is a sheet (./sheets.jsx). Motion only on something that just happened:
// a row arriving or leaving, the tab highlight sliding, the list changing tab.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { snack } from '../home/data/legacy.js';
import { useMedia } from '../checks/useMedia.js';
import { PageHero, esc } from '../lib/PageHero.jsx';
import { bridge } from './bridge.js';
import { BidSheet, FormSheet } from './sheets.jsx';
import { B, TABS, TONE, api, counts, daysTo, dueText, errText, fmtDate, label, listFor, money, nextDue, plural, snapshot, sub, useVersion, pastDue } from './data.js';

const rowIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } }, transition: SOFT };

function Tag({ tone, children }) {
  return <span className={'rbq-st' + (tone ? ' is-' + tone : '')}><i aria-hidden="true" />{children}</span>;
}
function Row({ r, onOpen }) {
  const due = dueText(r);
  return (
    <m.li className={'rbq-row' + (pastDue(r) ? ' is-past' : '')} data-rbq-row={r.id} layout="position" {...rowIn}>
      <button type="button" className="rbq-rowbtn" onClick={() => onOpen(r)}>
        <span className="rbq-main">
          <b className="rbq-title">{r.title}</b>
          <span className="rbq-meta"><em className={'is-' + due[1]}>{due[0]}</em><span>{sub(r)}</span>{r.owner_name && <span>{r.owner_name.split(' ')[0]}</span>}</span>
        </span>
        <span className="rbq-end">
          {r.amount != null && <span className="rbq-amt">{money(r.amount)}</span>}
          <Tag tone={TONE[r.status]}>{label(r.status)}</Tag>
        </span>
        <Icon name="chevron-right" size={16} className="rbq-chev" />
      </button>
    </m.li>
  );
}

export function BidsPage({ open }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  const [failed, setFailed] = useState('');
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);   // null closed, { edit: row | null }
  const S = snapshot(), rows = S.rows || [], filter = S.filter || 'open';

  // The page asks for js/bids.js when it opens (it is normally loaded by then) and refreshes the list.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    api().then(b => { if (live) { setFailed(''); if (b.state().loaded || b.state().error) b.reload(); } }).catch(e => { if (live) setFailed(errText(e)); });
    return () => { live = false; };
  }, [open]);

  // How js/bids.js (notifications, search, the FAB, hqBids.add) opens these sheets.
  useEffect(() => {
    bridge.attach({
      open: id => setOpenId(id),
      form: id => { const r = id ? (snapshot().rows || []).find(x => x.id === id) : null; setOpenId(null); setForm({ edit: r || null }); }
    });
    return () => bridge.detach();
  }, []);

  const row = openId ? rows.find(x => x.id === openId) || null : null;
  const sheets = <>
    <BidSheet row={row} onClose={() => setOpenId(null)} snack={snack} onEdit={r => { setOpenId(null); setTimeout(() => setForm({ edit: r }), 200); }} />
    <FormSheet open={!!form} edit={form && form.edit} onClose={() => setForm(null)} snack={snack} />
  </>;
  if (!open) return sheets;

  const c = counts(rows), nx = nextDue(rows), setTab = t => B() && B().setFilter(t);
  const list = listFor(rows, filter);
  const add = () => setForm({ edit: null });

  // Phones: the blue header leads with the next deadline, then how many bids are open by stage (words, no bar).
  let hero;
  if (S.missing || (!S.loaded && !S.error && !failed)) hero = { icon: 'clipboard-check', title: 'Bids', sub: 'Loading…', cls: 'pgx-bq', body: '<p class="pgh-sub" role="status">Loading bids…</p>' };
  else if (failed || (S.error && !S.loaded)) hero = { icon: 'clipboard-check', title: 'Bids', sub: 'Not loaded', cls: 'pgx-bq', body: '<div class="pgh-big bq-calm">Couldn’t load bids</div><p class="pgh-sub">' + esc(failed || S.error) + '</p><button type="button" class="pgh-btn" data-ph="retry"><span>Try again</span></button>' };
  else if (c.open) {
    const nd = nx ? daysTo(nx.due_date) : 0;
    const stages = [[c.fresh, 'new'], [rows.filter(r => r.status === 'reviewing' || r.status === 'bidding').length, 'in progress'], [c.sent, 'submitted'], [c.past, 'deadline passed']].filter(x => x[0]);
    hero = { icon: 'clipboard-check', title: 'Bids', sub: c.soon ? c.soon + ' due this week' : 'Nothing due this week', cls: 'pgx-bq',
      body: (nx ? '<div class="bq-next"><small>Next due ' + esc(nd === 0 ? 'today' : nd === 1 ? 'tomorrow' : fmtDate(nx.due_date)) + '</small><button type="button" class="bq-nx" data-ph="next">' + esc(nx.title) + '</button></div>' +
        '<p class="pgh-sub">' + plural(c.open, 'open bid', 'open bids') + '</p>' : '<div class="pgh-big">' + c.open + '<u>' + (c.open === 1 ? 'open bid' : 'open bids') + '</u></div>') +
        '<div class="pgh-chips">' + stages.map(s => '<span class="pgh-chip">' + s[0] + ' ' + s[1] + '</span>').join('') + '</div>' };
  } else hero = { icon: 'clipboard-check', title: 'Bids', sub: 'All caught up', cls: 'pgx-bq', body: '<div class="pgh-big bq-calm">No open bids</div><p class="pgh-sub">The scan checks bid pages every weekday morning and adds what fits here.</p>' };
  const pick = what => { if (what === 'next' && nx) setOpenId(nx.id); else if (what === 'retry') { setFailed(''); api().then(b => b.reload()).catch(e => setFailed(errText(e))); } };

  let body;
  if (!S.mgr && !S.missing && S.signedIn) body = <div className="rc-empty rbq-empty"><Icon name="lock" size={24} /><b>Bids are for managers</b><small>Ask an admin if you need to see public bids.</small></div>;
  else if (failed || (S.error && !S.loaded)) body = (
    <div className="rc-empty rbq-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load bids</b><small>{failed || S.error}</small>
      <Button kind="ghost" icon="refresh" onClick={() => pick('retry')}>Try again</Button></div>
  );
  else if (S.missing || !S.loaded) body = <p className="rbq-wait" role="status" aria-busy="true">Loading bids…</p>;
  else if (!list.length) body = (
    <div className="rc-empty rbq-empty" data-rbq-empty={filter}><Icon name="clipboard-check" size={24} />
      <b>{!rows.length ? 'No bids yet' : filter === 'new' ? 'Nothing new' : filter === 'submitted' ? 'No bids out' : filter === 'closed' ? 'Nothing closed yet' : 'No open bids'}</b>
      <small>{!rows.length || filter === 'open' || filter === 'new' ? 'The scan checks state, federal, city, county and school bid pages every weekday morning. Anything in our scope shows up here.' : 'Bids move here as you update their status.'}</small></div>
  );
  else body = (
    <m.ul className="rbq-list" aria-label="Bids">
      <AnimatePresence initial={false}>{list.map(r => <Row key={r.id} r={r} onOpen={x => setOpenId(x.id)} />)}</AnimatePresence>
    </m.ul>
  );

  const ready = S.loaded && S.mgr;
  return (
    <div className="rh rbq" data-no-tc data-rbq-page={filter}>
      {phone && <PageHero o={hero} onPick={pick} />}
      <h1 className="rbq-h1">Bids</h1>
      {ready && <>
        <div className="rbq-top">
          <HaloToggleGroup id="rbq-tab" label="Show" value={filter} onChange={setTab} options={TABS.map(t => ({ id: t[0], label: t[1], n: t[0] === 'new' ? c.fresh : 0 }))} />
          <span className="rbq-gap" />
          <span className="rbq-add"><Button icon="plus" onClick={add}>Add a bid</Button></span>
        </div>
        <p className="rbq-sum" data-rbq-sum>
          {c.soon > 0 ? <button type="button" className="rbq-sum-c is-warn" onClick={() => setTab('open')}><b>{c.soon}</b> due in the next 7 days</button>
            : <span className="rbq-sum-c is-ok"><Icon name="check" size={16} />Nothing due this week</span>}
          {c.freshLive > 0 && <button type="button" className="rbq-sum-c" onClick={() => setTab('new')}><b>{c.freshLive}</b> new to review</button>}
          {c.sent > 0 && <button type="button" className="rbq-sum-c" onClick={() => setTab('submitted')}><b>{c.sent}</b> submitted, waiting to hear</button>}
          {c.won > 0 && <button type="button" className="rbq-sum-c is-ok" onClick={() => setTab('closed')}><b>{c.won}</b> won this year</button>}
        </p>
      </>}
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={ready ? filter : 'wait'} className="rbq-body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.18, ease: 'easeOut' }}>
          {body}
        </m.div>
      </AnimatePresence>
      {ready && <p className="rbq-foot"><Icon name="search" size={18} /><span>The scan looks every weekday morning for window cleaning, pressure washing, gutter and janitorial bids around the Triangle.</span></p>}
      {sheets}
    </div>
  );
}
