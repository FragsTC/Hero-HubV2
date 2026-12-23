// The Supply Room, Garage, Lockers and Sales.
import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { KIT } from '../../lib/motion-kit.jsx';
import { go } from '../data/legacy.js';
import { money } from '../util.js';
import { OVER, stockImg } from './images.js';
import { SHELF, first, paged, plural, shelve, slotX } from './model.js';
import { Over, Pager, Paper, X, box } from './parts.jsx';

// ---------- supply room ----------
export function SupplyRoom({ s, mgr }) {
  const [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const v = shelve(s.items, s.order, page), it = open && open !== 'list' ? s.items.find(i => i.id === open) : null;
  return (
    <>
      {v.placed.map(({ it: i, slot: [r, b, w] }) => {
        const x = slotX(b), top = SHELF.top[r], from = SHELF.from[r];
        return (
          <React.Fragment key={i.id}>
            {i.level != null && (w === 3 ? <Over src={stockImg('drum', 0)} at={[x, from, i.drumW, top - from]} /> : <Over src={stockImg(i.kind, i.level)} at={[x, from, 180, top - from]} />)}
            <button type="button" className="sf-hot" style={box(x + 2, from, 180 * w - 4, top - from + 40)} aria-label={i.name + ', ' + i.line + (i.low ? ', reorder' : '')} onClick={() => setOpen(i.id)} data-sf-supply={i.id} />
            <div className="sf-tag" style={box(x, top, 180 * w, 40)}>
              <span><b title={i.name}>{i.name}</b><small className={i.low || i.qty <= 0 ? 'is-bad' : ''}>{i.line}</small></span>
              {i.low && mgr && <button type="button" className="sf-btn is-small" aria-label={'Order ' + i.name} onClick={() => setOpen('list')} data-sf-order={i.id}>Order</button>}
            </div>
          </React.Fragment>
        );
      })}
      {s.ready && !s.items.length && <p className="sf-bare" style={box(100, 300, 1080, 60)}>Nothing is on the shelves yet. Each supply shows up here once it is added.</p>}
      <Pager page={v.page} pages={v.pages} set={setPage} back="Shelves before" next="More shelves" label={'Shelves ' + (v.page + 1) + ' of ' + v.pages} style={{ left: X(640), top: '92%' }} />
      {it && <ItemPaper it={it} s={s} mgr={mgr} onClose={() => setOpen(null)} />}
      {open === 'list' && <OrderPaper s={s} onClose={() => setOpen(null)} />}
    </>
  );
}
function ItemPaper({ it, s, mgr, onClose }) {
  const [busy, setBusy] = useState(false);
  const step = async d => { if (busy) return; setBusy(true); try { await s.step(it, d); } finally { setBusy(false); } };
  const days = it.s && it.s.perDay > 0 && it.qty > 0 ? Math.round(it.qty / it.s.perDay) : 0;
  return (
    <Paper title={it.name} sub={it.line} onClose={onClose} tone={it.low ? 'bad' : 'ok'}
      note={it.low ? 'Time to reorder.' + (it.buy ? ' Buy ' + it.buy + ' to fill the shelf.' : '') : it.s && !(it.s.threshold > 0) ? '' : 'Enough for now.'}
      actions={it.s ? <>
        <button type="button" className="sf-btn" disabled={busy || it.qty <= 0} onClick={() => step(-1)} data-sf-take>Took 1</button>
        {mgr && <button type="button" className="sf-btn is-quiet" disabled={busy} onClick={() => step(1)} data-sf-put>Put 1 back</button>}
        {mgr && <button type="button" className="sf-btn is-quiet" onClick={() => go('assets', () => window.hqSupplyRestock && window.hqSupplyRestock(it.id))}>Delivery came in</button>}
      </> : mgr ? <button type="button" className="sf-btn" onClick={() => go('products', () => window.hqProductsUI && window.hqProductsUI.adjust(it.p.id, 'shop'))}>Change the count</button> : null}>
      {days > 0 && <p>About {plural(days, 'day')} left at the rate it has been going.</p>}
    </Paper>
  );
}
function OrderPaper({ s, onClose }) {
  return (
    <Paper title="Reorder list" sub={plural(s.low.length, 'thing') + ' to buy'} onClose={onClose}
      actions={<><button type="button" className="sf-btn" onClick={s.copy} data-sf-copy>Copy list</button><a className="sf-btn is-quiet" href={'sms:?&body=' + encodeURIComponent(s.text)}>Text it</a></>}>
      <ul className="sf-list">{s.low.map(i => <li key={i.id}><span><b>{i.name}</b><small>have {i.have}</small></span><strong>{i.buy ? 'buy ' + i.buy : 'reorder'}</strong></li>)}</ul>
    </Paper>
  );
}

// ---------- garage ----------
const bayX = i => 640 + (i - 2.5) * 198.9;
export function Garage({ t }) {
  const [page, setPage] = useState(0), v = paged(t.list, 6, page), n = v.items.length;
  return (
    <>
      {n < 6 && <Over src={OVER.emptyBay} at={[bayX(n) - 99.45, 0, 1280 - (bayX(n) - 99.45), 730]} />}
      {v.items.map((x, i) => (
        <React.Fragment key={x.name}>
          <button type="button" className="sf-hot" style={box(bayX(i) - 90, 392, 180, 204)} aria-label={x.name + ', ' + x.text + '. Open it'} onClick={() => t.show(x.name)} data-sf-bay={x.name} />
          <div className="sf-truck" style={box(bayX(i) - 88.5, 271, 177, 118)} data-sf-truck={x.name}>
            <p><b>{x.name}</b><span>{x.who}</span></p>
            <strong className={'is-' + x.tone}><i className={'sf-dot is-' + x.tone} />{x.text}</strong>
            {x.act && <button type="button" className="sf-btn" onClick={() => t.act(x)} data-sf-act={x.act[0]}>{x.act[1]}</button>}
          </div>
        </React.Fragment>
      ))}
      {t.ready && !n && <p className="sf-bare" style={box(100, 440, 1080, 60)}>No trucks yet. An admin adds them on the Trucks page.</p>}
      <Pager page={v.page} pages={v.pages} set={setPage} back="Bays before" next="More bays" label={'Bays ' + (v.page + 1) + ' of ' + v.pages} style={{ left: X(640), top: '92%' }} />
    </>
  );
}

// ---------- lockers ----------
const LX = 106.4, LS = 133.4;
export function Lockers({ c }) {
  const [page, setPage] = useState(0), [open, setOpen] = useState({}), v = paged(c.list, 8, page);
  return (
    <>
      {v.items.map((p, i) => {
        const x = LX + i * LS, on = !!open[p.id];
        return (
          <React.Fragment key={p.id}>
            <AnimatePresence initial={false}>{on && <m.div key="o" className="sf-fill" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={KIT.move}><Over src={OVER.openLocker} at={[x, 172, LS, 451]} /></m.div>}</AnimatePresence>
            <div className="sf-plate" style={box(x + 3, 106, LS - 6, 74)} data-sf-locker={p.id}>
              <b>{p.short}</b>
              {on ? <><span>{p.truck || 'No truck set'}</span>{p.jobs != null && <span>{p.jobs ? plural(p.jobs, 'job') + ' today' : 'No jobs today'}</span>}</>
                : <span><i className={'sf-dot is-' + p.tone} /><em>{p.state}</em></span>}
            </div>
            <button type="button" className="sf-hot" style={box(x + 2, 106, LS - 4, on ? 452 : 494)} aria-expanded={on} aria-label={(on ? 'Close ' : 'Open ') + p.name + '’s locker. ' + p.state} onClick={() => setOpen({ ...open, [p.id]: !on })} data-sf-lk={p.id} />
            {on && <button type="button" className="sf-btn sf-lk-more" style={{ left: X(x + LS / 2), top: (586 / 7.3).toFixed(2) + '%' }} aria-label={'Open ' + p.name + '’s card'} onClick={() => c.show(p.name)}>See card</button>}
          </React.Fragment>
        );
      })}
      <Pager page={v.page} pages={v.pages} set={setPage} back="Lockers before" next="More lockers" label={'Lockers ' + (v.page + 1) + ' of ' + v.pages} style={{ left: X(640), top: '92%' }} />
    </>
  );
}

// ---------- sales ----------
export function Sales({ q }) {
  return (
    <>
      <div className="sf-board" style={box(100, 86, 680, 410)} tabIndex={0} role="region" aria-label="Quotes" data-sf-quotes={q.cards.length}>
        {q.cards.length > 0 && <h3>Last 60 days<span>{plural(q.cards.length, 'quote')}, {money(q.cards.reduce((a, c) => a + c.q.total, 0))}</span></h3>}
        <ul>{q.cards.map(c => (
          <li key={c.q.id} data-sf-quote={c.q.id}>
            <strong className={'is-' + c.tone}>{c.label}</strong>
            <b title={c.q.title}>{c.q.title}</b>
            <span className="sf-clip2">{money(c.q.total)}</span>
            {c.q.place && <span className="sf-clip2" title={c.q.place}>{c.q.place}</span>}
            <span className="sf-clip2">Saved {c.age}{c.q.who ? ' by ' + first(c.q.who) : ''}</span>
            <button type="button" className="sf-btn" aria-label={'Open quote for ' + c.q.title} onClick={() => q.open(c.q)}>Open quote</button>
          </li>
        ))}</ul>
        {q.ready && !q.cards.length && <p className="sf-none"><b>No quotes out right now</b>Quotes you save show up here for 60 days.</p>}
        {q.error && !q.cards.length && <p className="sf-none"><b>Couldn’t load the quotes</b>Check your signal. Home tries again on its own.</p>}
      </div>
      <p className="sf-label" style={box(866, 300, 306, 26)} aria-hidden="true">Customer Galaxy</p>
      <button type="button" className="sf-hot" style={box(866, 111, 306, 182)} aria-label="Open Customer Galaxy" onClick={() => go('galaxy')} data-sf-galaxy />
    </>
  );
}
