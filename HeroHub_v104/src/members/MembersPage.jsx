// The Hero Club Members page: who is on a plan, who asked to join, and whose plan year is about to end.
// Managers and admins only. Built on the same flow as Upsells and Announcements (Tim, Dec 21):
//
//   header: the title, a live line ("4 to confirm"), and Add member;
//   computers: a line of totals, then every request and member as a holo card in the Team Directory's carousel, with
//     what you can do under the middle card (Tim, Dec 21; MemberDeck.jsx);
//   phones: a band with the one big number, the plan counts and the "next visit booked" ring, then the request that
//     needs you, with Confirm, Remove and a customer to link (like the Announcements confirm card);
//   list: hairline rows with a segmented filter (All / Requests / Active / Renewing / Ended) and a search;
//   rail: the member you picked, docked on wide screens, a sheet on laptops and phones.
//
// A request is not a member until a manager confirms it (signed and paid). The customer link is always a manager's
// tap: Hero HQ only suggests. Visits come from the ServiceMinder jobs Hero HQ already keeps.
//
// Motion comes from the kit (src/lib/motion-kit.jsx): rows rise 4px and fade, the request card swaps to the next one,
// the ring and figures settle once, the filter thumb and the selected-row mark slide. Transform and opacity only.
import { useLegacy } from '../chrome/store.js';
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, Pills, Ticker } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { useMedia } from '../checks/useMedia.js';
import { KIT, Swap } from '../lib/motion-kit.jsx';
import { load, remove, save, snapshot, subscribe } from './data.js';
import { addYear, day, filters, matches, money, planName, priceLine, sourceLine, summary, phoneText, tagOf, today, yearProgress } from './model.js';
import { MemberDeck } from './MemberDeck.jsx';
import { ConfirmSheet, LinkSheet, MemberSheet } from './Sheets.jsx';

const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);
function unreadBell() { try { return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; } catch (e) { return 0; } }

export function MembersPage({ open }) {
  const s = useSyncExternalStore(subscribe, snapshot);
  const wide = useMedia('(min-width: 1180px)');
  const phone = useMedia('(max-width: 1023px)');
  const bell = useLegacy(unreadBell);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState(null);
  const [railSheet, setRailSheet] = useState(false);
  const [sheet, setSheet] = useState(null);     // { kind: 'add' | 'edit' | 'confirm' | 'link', id }
  const [skip, setSkip] = useState(0);          // "Next" on the request card

  // Read the list each time the page is opened, so a request from the site shows without a reload.
  useEffect(() => { if (open) load(s.status === 'ready').catch(() => {}); }, [open]);

  const list = s.list, now = today();
  const sum = useMemo(() => summary(list), [list]);
  const opts = useMemo(() => filters(list), [list]);
  const cur = opts.find(o => o.id === filter) || opts[0];
  const shown = list.filter(cur.keep).filter(x => matches(x, q));
  const requests = list.filter(x => x.status === 'request');
  const need = requests.length ? requests[skip % requests.length] : null;
  // On a computer the cards and the list share one pick. Nothing picked yet means the first card.
  const cards = phone ? [] : list.filter(x => x.status !== 'ended');
  const sel = list.find(x => x.id === selId) || cards[0] || null;
  const lastAt = useRef(0);
  const found = sel ? cards.findIndex(x => x.id === sel.id) : -1;
  if (found >= 0) lastAt.current = found;
  const at = Math.min(lastAt.current, Math.max(0, cards.length - 1));
  const target = sheet && sheet.id ? list.find(x => x.id === sheet.id) || null : null;

  const select = id => { setSelId(id); if (!wide) setRailSheet(true); };
  const close = () => setSheet(null);

  // One-tap changes, each with a sentence back.
  const act = {
    confirm: x => setSheet({ kind: 'confirm', id: x.id }),
    edit: x => { setRailSheet(false); setSheet({ kind: 'edit', id: x.id }); },
    find: x => { setRailSheet(false); setSheet({ kind: 'link', id: x.id }); },
    link: (x, c) => save(x.id, { sm_acct: c.acct, sm_contact_id: c.id })
      .then(() => snack(x.name + ' linked to ' + c.name), e => snack(e.message, { kind: 'error' })),
    unlink: x => save(x.id, { sm_contact_id: null })
      .then(() => snack('Customer link removed'), e => snack(e.message, { kind: 'error' })),
    remove: x => remove(x.id).then(() => { if (selId === x.id) setSelId(null); setRailSheet(false); snack(x.name + ' removed from the list'); },
      e => snack(e.message, { kind: 'error' })),
    renew: x => {
      const from = x.ends_on && x.ends_on > now ? x.ends_on : now;
      return save(x.id, { status: 'active', start_on: from, ends_on: addYear(from) })
        .then(() => snack(x.name + ' renewed to ' + day(addYear(from), now)), e => snack(e.message, { kind: 'error' }));
    },
    end: x => save(x.id, { status: 'ended' })
      .then(() => snack(x.name + '’s membership ended', { action: 'Undo', onAction: () => save(x.id, { status: 'active' }).catch(e => snack(e.message, { kind: 'error' })) }),
        e => snack(e.message, { kind: 'error' })),
    reopen: x => save(x.id, { status: 'active' }).then(() => snack(x.name + ' is active again'), e => snack(e.message, { kind: 'error' }))
  };

  const cls = 'rh rmb' + (phone ? ' is-phone' : ' is-desk') + (wide ? ' is-wide' : '');
  if (s.status !== 'ready') return <div className={cls} data-no-tc><Head phone={phone} bell={bell} sum={null} /><Waiting status={s.status} onRetry={() => load(true).catch(() => {})} /></div>;

  return (
    <div className={cls} data-no-tc data-rmb-ready>
      <Head phone={phone} bell={bell} sum={sum} onAdd={() => setSheet({ kind: 'add' })} />
      {list.length === 0 ? <Empty onAdd={() => setSheet({ kind: 'add' })} /> : (
        <>
          {!phone && <Strip sum={sum} />}
          {cards.length > 0 && <MemberDeck list={cards} at={at} now={now} onPick={setSelId} panel={x => <Under x={x} act={act} />} />}
          {phone && <div className="rmb-band">
            <Totals sum={sum} />
            <Need x={need} n={requests.length} at={requests.length ? (skip % requests.length) + 1 : 0} now={now} act={act} onNext={() => setSkip(k => k + 1)} sum={sum} />
          </div>}
          <div className="rmb-low">
            <section className="rmb-list" aria-label="Members">
              <header className="rmb-lhead">
                <h3 className="rmb-lh">{cur.id === 'all' ? 'All members' : cur.label}</h3>
                <label className="rmb-search"><Icon name="search" size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, street or phone" aria-label="Search members" /></label>
                <Pills id="rmb-filter" label="Show" value={cur.id} onChange={setFilter}
                  options={opts.filter(o => !phone || o.id !== 'renewing').map(o => ({ id: o.id, label: phone && o.short ? o.short : o.label, n: o.n }))} />
              </header>
              <ul className="rmb-rows">
                <AnimatePresence initial={false} mode="popLayout">
                  {shown.map(x => <Row key={x.id} x={x} now={now} phone={phone} selected={!!sel && sel.id === x.id && wide} onSelect={() => select(x.id)} act={act} />)}
                </AnimatePresence>
              </ul>
              {shown.length === 0 && <p className="rmb-none">{q ? 'Nobody matches “' + q + '”.' : 'Nobody here right now.'}</p>}
            </section>
            {wide && (
              <aside className="rmb-rail" aria-label="Member">
                <AnimatePresence mode="wait" initial={false}>
                  {sel
                    ? <m.div key={sel.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={KIT.press}><Rail x={sel} now={now} act={act} /></m.div>
                    : <m.p key="none" className="rmb-rail-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={KIT.press}>Pick a member to see their plan year, visits and customer link.</m.p>}
                </AnimatePresence>
              </aside>
            )}
          </div>
        </>
      )}
      {!wide && (
        <Sheet open={railSheet && !!sel && !wide} title={sel ? sel.name : 'Member'} sub={sel ? planName(sel.plan) + ' · ' + tagOf(sel, now) : ''} onClose={() => setRailSheet(false)} className="rmb-rail-sheet">
          {sel && <div className="rh rmb rmb-in-sheet"><Rail x={sel} now={now} act={act} inSheet /></div>}
        </Sheet>
      )}
      <MemberSheet open={!!sheet && (sheet.kind === 'add' || sheet.kind === 'edit')} member={sheet && sheet.kind === 'edit' ? target : null} onClose={close}
        onSaved={row => { if (row && row.id) setSelId(row.id); }} />
      <ConfirmSheet open={!!sheet && sheet.kind === 'confirm'} member={target} onClose={close} onSaved={row => { if (row && row.id) setSelId(row.id); }} />
      <LinkSheet open={!!sheet && sheet.kind === 'link'} member={target} onClose={close} />
    </div>
  );
}

function Head({ phone, bell, sum, onAdd }) {
  const n = sum ? sum.requests : 0;
  return (
    <header className="rmb-top">
      <div className="rmb-tl">
        <h2 className="rmb-h">Members</h2>
        {sum && (
          <span className="rmb-live" aria-live="polite">
            <i aria-hidden="true" />
            <span>Hero Club{n > 0 ? <> · <b>{n} to confirm</b></> : sum.renewing > 0 ? <> · <b>{sum.renewing} renewing</b></> : ' · all caught up'}</span>
          </span>
        )}
      </div>
      <div className="rmb-tr">
        {phone && (<>
          <m.button type="button" className="rmb-ib" data-pgh="search" aria-label="Search" whileTap={{ scale: 0.92 }} transition={KIT.press}><Icon name="search" size={20} /></m.button>
          <m.button type="button" className="rmb-ib" data-pgh="bell" aria-label={'Notifications' + (bell ? ', ' + bell + ' unread' : '')} whileTap={{ scale: 0.92 }} transition={KIT.press}>
            <Icon name="bell" size={20} />{bell > 0 && <i className="rmb-dot" aria-hidden="true" />}
          </m.button>
        </>)}
        {onAdd && (
          <m.button type="button" className="rmb-btn is-sky" data-rmb-add onClick={onAdd} whileHover={{ y: -1 }} whileTap={{ scale: 0.96 }} transition={KIT.press}>
            <Icon name="plus" size={15} /><span>Add member</span>
          </m.button>
        )}
      </div>
    </header>
  );
}

// Computers: the totals as one line of figures over the cards.
function Strip({ sum }) {
  const open = sum.active - sum.booked;
  return (
    <dl className="rmb-strip" aria-label="Totals">
      <div className="is-main"><dd data-rmb-active={sum.active}><Ticker value={sum.active} /></dd><dt>Active members</dt></div>
      {['gold', 'silver', 'bronze'].map(p => <div key={p} data-rmb-tier={p}><dd className={'rmb-c-' + p}><Swap text={String(sum.tiers[p] || 0)} n={sum.tiers[p] || 0} /></dd><dt>{planName(p)}</dt></div>)}
      <div><dd>{sum.value > 0 ? money(sum.value) : '–'}</dd><dt>In plans this year</dt></div>
      <div><dd>{sum.booked} of {sum.active}</dd><dt className={open > 0 ? 'is-warn' : ''}>{open > 0 ? 'Next visit booked, ' + open + ' to book' : 'Next visit booked'}</dt></div>
    </dl>
  );
}

// Under the middle card: the customer link, then what you can do next.
function Under({ x, act }) {
  const [sure, setSure] = useState(false);
  const req = x.status === 'request';
  return (
    <div className="rmb-under" data-rmb-need={req ? x.id : undefined}>
      {(req || x.sm_contact_id == null) && <CustomerLine x={x} act={act} />}
      <div className="rmb-under-acts">
        {sure ? (<>
          <span className="rmb-sure">Remove this request?</span>
          <button type="button" className="rmb-btn is-rose" data-rmb-remove-yes onClick={() => act.remove(x)}>Yes, remove</button>
          <button type="button" className="rmb-btn is-line" onClick={() => setSure(false)}>Keep</button>
        </>) : req ? (<>
          <m.button type="button" className="rmb-btn is-sky" data-rmb-confirm onClick={() => act.confirm(x)} whileTap={{ scale: 0.96 }} transition={KIT.press}><Icon name="check-circle" size={16} /><span>Confirm member</span></m.button>
          <button type="button" className="rmb-btn is-rose" data-rmb-remove onClick={() => setSure(true)}>Remove</button>
        </>) : (<>
          {x.phone && <a className="rmb-btn is-sky" href={'tel:' + String(x.phone).replace(/[^0-9+]/g, '')}>Call {phoneText(x.phone)}</a>}
          <button type="button" className="rmb-btn is-line" onClick={() => act.edit(x)}>Edit member</button>
        </>)}
      </div>
      {x.kind === 'hold' && <p className="rmb-hint">A gift. Talk only to {x.gift_from || 'the buyer'} until {day(x.hold_until)}.</p>}
      {x.kind === 'request' && <p className="rmb-hint">Confirm once they have signed and paid.</p>}
    </div>
  );
}

// Phones: the big number, what the plans are worth, the three plans, and the booked ring.
function Totals({ sum }) {
  const pct = sum.active > 0 ? sum.booked / sum.active : 0, size = 84, stroke = 8, r = (size - stroke) / 2;
  return (
    <section className="rmb-sum" aria-label="Totals">
      <div className="rmb-sum-top">
        <div>
          <p className="rmb-cap">Active members</p>
          <p className="rmb-big" data-rmb-active={sum.active}><Ticker value={sum.active} /></p>
          <p className="rmb-sub">{sum.value > 0 ? <><b>{money(sum.value)}</b> in plans this year</> : 'No plan prices entered yet'}</p>
        </div>
        <div className="rmb-pring">
          <div className="rmb-ring" style={{ width: size, height: size }} role="img" aria-label={sum.booked + ' of ' + sum.active + ' active members have their next visit booked'}>
            <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size} aria-hidden="true">
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="rmb-ring-track" />
              {sum.active > 0 && <m.circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="rmb-ring-fill"
                transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'} initial={{ pathLength: 0 }} animate={{ pathLength: Math.max(0.001, pct) }} transition={KIT.settle} />}
            </svg>
            <b>{sum.active > 0 ? Math.round(pct * 100) + '%' : '–'}</b>
          </div>
          <small>Next visit booked</small>
        </div>
      </div>
      <dl className="rmb-trio">
        {['gold', 'silver', 'bronze'].map(p => (
          <div key={p}><dd className={'rmb-c-' + p}><Swap text={String(sum.tiers[p] || 0)} n={sum.tiers[p] || 0} /></dd><dt>{planName(p)}</dt></div>
        ))}
      </dl>
    </section>
  );
}

// Phones: the request that needs a manager, one at a time. When there are none it says so.
function Need({ x, n, at, now, act, onNext, sum }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); }, [x && x.id]);
  return (
    <section className="rmb-need" aria-label="Requests to confirm">
      <p className={'rmb-need-h' + (n ? '' : ' is-clear')}><i aria-hidden="true" />{n ? n + (n === 1 ? ' needs you' : ' need you') : 'Nothing needs you'}</p>
      <AnimatePresence mode="wait" initial={false}>
        {x ? (
          <m.article key={x.id} className="rmb-card" data-rmb-need={x.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0, transition: KIT.move }} exit={{ opacity: 0, transition: KIT.press }}>
            <span className={'rmb-tagbox' + (x.kind === 'hold' ? ' is-hold' : '')}>{x.kind === 'hold' ? tagOf(x, now) : 'New request'}</span>
            <h4>{x.name}</h4>
            <p className="rmb-card-meta">{[planName(x.plan), x.city, sourceLine(x, now)].filter(Boolean).join(' · ')}</p>
            {x.note && <p className="rmb-card-note">{x.note}</p>}
            {x.kind === 'hold' && <p className="rmb-card-note is-hold">A gift. Talk only to {x.gift_from || 'the buyer'}{x.gift_contact ? ' (' + x.gift_contact + ')' : ''} until {day(x.hold_until, now)}.</p>}
            <CustomerLine x={x} act={act} />
            <div className="rmb-card-acts">
              {sure ? (<>
                <span className="rmb-sure">Remove this request?</span>
                <button type="button" className="rmb-btn is-rose" data-rmb-remove-yes onClick={() => act.remove(x)}>Yes, remove</button>
                <button type="button" className="rmb-btn is-line" onClick={() => setSure(false)}>Keep</button>
              </>) : (<>
                <m.button type="button" className="rmb-btn is-sky" data-rmb-confirm onClick={() => act.confirm(x)} whileTap={{ scale: 0.96 }} transition={KIT.press}><Icon name="check-circle" size={16} /><span>Confirm member</span></m.button>
                <button type="button" className="rmb-btn is-rose" data-rmb-remove onClick={() => setSure(true)}>Remove</button>
                {n > 1 && <button type="button" className="rmb-next" onClick={onNext} aria-label="Next request">{at} of {n}<Icon name="chevron-right" size={16} /></button>}
              </>)}
            </div>
          </m.article>
        ) : (
          <m.div key="clear" className="rmb-clear" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={KIT.move}>
            <Icon name="check-circle" size={22} />
            <div><b>No requests waiting</b><span>{sum.renewing > 0 ? sum.renewing + (sum.renewing === 1 ? ' plan year ends' : ' plan years end') + ' in the next 60 days. See Renewing below.' : 'New signups and orders from the Hero Club site show up here.'}</span></div>
          </m.div>
        )}
      </AnimatePresence>
      {x && <p className="rmb-hint">Confirm once they have signed and paid. It asks for the start date, the price and monthly or yearly.</p>}
    </section>
  );
}

// "Is this the customer?" for a member with no link yet; the linked customer otherwise.
function CustomerLine({ x, act, rail }) {
  if (x.sm_contact_id != null) {
    return (
      <div className="rmb-cust is-linked">
        <div><b>{x.sm_name || 'ServiceMinder customer'}</b><small>Linked · {x.sm_acct === 'c' ? 'Cary office' : 'Durham office'}</small></div>
        {rail && <button type="button" className="rmb-btn is-line is-sm" onClick={() => act.unlink(x)}>Unlink</button>}
      </div>
    );
  }
  const c = x.maybe && x.maybe[0];
  return (
    <div className="rmb-cust">
      {c ? <div><span>Is this the customer? </span><b>{c.name}</b><small>{[c.street, c.city, c.last ? 'last visit ' + day(c.last) : 'no visit yet'].filter(Boolean).join(', ')}</small></div>
        : <div><b>No customer linked</b><small>{x.source === 'gift' ? 'A gift recipient may not be a customer yet.' : 'Nobody in ServiceMinder has this name or phone.'}</small></div>}
      <span className="rmb-cust-acts">
        {c && <button type="button" className="rmb-btn is-line is-sm" data-rmb-link onClick={() => act.link(x, c)}>Link</button>}
        <button type="button" className="rmb-btn is-line is-sm" data-rmb-find onClick={() => act.find(x)}>{c ? 'Someone else' : 'Find customer'}</button>
      </span>
    </div>
  );
}

function Row({ x, now, phone, selected, onSelect, act }) {
  const isReq = x.status === 'request', price = priceLine(x);
  const meta = isReq ? [planName(x.plan), x.city, sourceLine(x, now)]
    : x.status === 'ended' ? [x.city, x.ended_on ? 'ended ' + day(x.ended_on, now) : '', x.ended_why]
      : [x.city, x.done + (x.done === 1 ? ' visit done' : ' visits done'), x.start_on ? 'since ' + day(x.start_on, now) : ''];
  return (
    <m.li layout="position" className={'rmb-row' + (selected ? ' is-sel' : '')} data-rmb-row={x.id} data-rmb-kind={x.kind}
      initial={KIT.row.initial} animate={KIT.row.animate} exit={KIT.row.exit} transition={KIT.row.layout}>
      {selected && <m.span layoutId="rmb-sel-bar" className="rmb-sel-bar" transition={KIT.move} aria-hidden="true" />}
      <button type="button" className="rmb-row-main" onClick={onSelect} aria-label={x.name + ', ' + planName(x.plan) + ', ' + tagOf(x, now)}>
        <span className="rmb-row-t">
          {!isReq && <span className={'rmb-plan rmb-c-' + x.plan}>{planName(x.plan)}</span>}
          <b>{x.name}</b>
          <span className={'rmb-st is-' + x.kind}>{tagOf(x, now)}</span>
        </span>
        <span className="rmb-row-m">{meta.filter(Boolean).join(' · ')}</span>
      </button>
      {isReq ? (
        <span className="rmb-row-acts">
          <m.button type="button" className={'rmb-btn is-sm ' + (phone ? 'is-em' : 'is-sky')} onClick={() => act.confirm(x)} whileTap={{ scale: 0.96 }} transition={KIT.press}>Confirm</m.button>
        </span>
      ) : x.status === 'active' ? (
        <span className="rmb-row-amt"><b>{price || '–'}</b><small className={x.next ? 'is-ok' : 'is-warn'}>{x.next ? 'Next visit ' + day(x.next, now) : x.sm_contact_id == null ? 'No customer linked' : 'Nothing booked'}</small></span>
      ) : <span className="rmb-row-amt"><b>{price || '–'}</b></span>}
    </m.li>
  );
}

// The member you picked: plan year, money, visits, the customer link, and what you can do next.
function Rail({ x, now, act, inSheet }) {
  const yp = yearProgress(x, now);
  const [sure, setSure] = useState('');
  useEffect(() => { setSure(''); }, [x.id]);
  const rows = [
    ['Plan', <span className={'rmb-c-' + x.plan}>{planName(x.plan)}</span>],
    ['Pays', priceLine(x) || 'Not set yet'],
    x.status !== 'request' && ['Visits this year', x.done + ' done'],
    x.status === 'active' && ['Next visit', x.next ? day(x.next, now) : <span className="rmb-warn">Nothing booked</span>],
    x.last && ['Last visit', day(x.last, now)],
    ['Came from', sourceLine(x, now) || '–'],
    (x.address || x.city) && ['Home', [x.address, x.city].filter(Boolean).join(', ')],
    x.phone && ['Phone', phoneText(x.phone)],
    x.email && ['Email', x.email],
    x.gift_contact && ['Gift buyer', (x.gift_from ? x.gift_from + ', ' : '') + x.gift_contact]
  ].filter(Boolean);
  return (
    <div className="rmb-rail-in" data-rmb-rail={x.id}>
      {!inSheet && (<><p className="rmb-rcap">Member</p><h4 className="rmb-rail-h">{x.name}<span className={'rmb-st is-' + x.kind}>{tagOf(x, now)}</span></h4></>)}
      {yp ? (
        <div className="rmb-year">
          <p><span><b>{yp.gone}</b> of {yp.total} days</span><span>{day(x.start_on, now)} to {day(x.ends_on, now)}</span></p>
          <span className="rmb-track" aria-hidden="true"><m.i initial={false} animate={{ scaleX: yp.pct }} transition={KIT.settle} /></span>
        </div>
      ) : <p className="rmb-year-none">{x.status === 'request' ? 'The plan year starts when you confirm.' : 'No plan year dates set.'}</p>}
      <dl className="rmb-kv">{rows.map(r => <React.Fragment key={r[0]}><dt>{r[0]}</dt><dd>{r[1]}</dd></React.Fragment>)}</dl>
      {x.note && <p className="rmb-rnote">{x.note}</p>}
      <p className="rmb-rcap">Customer</p>
      <CustomerLine x={x} act={act} rail />
      <p className="rmb-rcap">Actions</p>
      <div className="rmb-rail-acts">
        {x.status === 'request' && <button type="button" className="rmb-btn is-sky" onClick={() => act.confirm(x)}>Confirm member</button>}
        {x.status === 'active' && <button type="button" className="rmb-btn is-line" data-rmb-renew onClick={() => act.renew(x)}>Renew for another year</button>}
        {x.status === 'ended' && <button type="button" className="rmb-btn is-line" onClick={() => act.reopen(x)}>Make active again</button>}
        <button type="button" className="rmb-btn is-line" data-rmb-edit onClick={() => act.edit(x)}>Edit member</button>
        {x.status === 'active' && <button type="button" className="rmb-btn is-rose" data-rmb-end onClick={() => act.end(x)}>End membership</button>}
        {x.status !== 'active' && (sure === 'remove'
          ? <span className="rmb-sure-row"><span className="rmb-sure">Remove for good?</span><button type="button" className="rmb-btn is-rose" onClick={() => act.remove(x)}>Yes, remove</button><button type="button" className="rmb-btn is-line" onClick={() => setSure('')}>Keep</button></span>
          : <button type="button" className="rmb-btn is-rose" onClick={() => setSure('remove')}>Remove from the list</button>)}
      </div>
    </div>
  );
}

function Empty({ onAdd }) {
  return (
    <div className="rmb-note">
      <h2>No members yet</h2>
      <p>Signups and orders from the Hero Club site land here as requests. You can also add someone who joined by phone or in person.</p>
      <button type="button" className="rmb-btn is-sky" onClick={onAdd}><Icon name="plus" size={15} /><span>Add member</span></button>
    </div>
  );
}
function Waiting({ status, onRetry }) {
  if (status === 'loading' || status === 'idle') return <div className="rmb-skel" aria-label="Loading"><span /><span /><span /></div>;
  const off = status === 'off', role = status === 'role';
  return (
    <div className="rmb-note" role={off || role ? 'note' : 'alert'}>
      <h2>{off ? 'Not switched on yet' : role ? 'For managers' : 'Couldn’t load the member list'}</h2>
      <p>{off ? 'The member list needs one database update before it can open. Nothing is wrong with your account.'
        : role ? 'The Hero Club member list is for managers and admins.' : 'Check your signal, then try again.'}</p>
      {!role && <button type="button" className="rmb-btn is-line" onClick={onRetry}>Try again</button>}
    </div>
  );
}
