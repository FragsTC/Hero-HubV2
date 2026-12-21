// The Products page in React: the things Hero sells on jobs, counted per place (the shop and each truck).
//  Managers: Stock (each product, its total, the shop and a count per truck; tap a count to change it, the product to
//    edit it; top up any truck), Service Minder (product sales to type into the work order, tick when entered, with
//    Undo) and History (every movement, by product and place).
//  Techs: their truck's counts, and from midnight to noon the morning top-up card.
// Same words, layout and class names as the page it replaces (css/products.css), so phones and laptops look as they
// did. Every dialog is a React sheet (./sheets.jsx). Motion only on something that just happened: the tab's rows
// arriving, a count that changed, a ticked sale leaving the list, the top-up card coming or going.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { HqEmpty, PageHero } from '../lib/legacy-parts.jsx';
import { bridge } from './bridge.js';
import { AdjustSheet, EditorSheet, TopupSheet } from './sheets.jsx';
import { Thumb } from './parts.jsx';
import { F, P, esc, fmtDay, fmtTime, key, money, num, plural, pluralName, snapshot, useVersion } from './data.js';

const EASE = [0.22, 1, 0.36, 1];
const rowIn = i => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.15 } }, transition: { duration: 0.35, ease: EASE, delay: Math.min(i, 8) * 0.03 } });

// A figure that settles in when it changes (a count saved, a truck loaded).
function Fig({ v }) {
  return <AnimatePresence initial={false} mode="popLayout"><m.b key={v} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.25, ease: EASE }}>{v}</m.b></AnimatePresence>;
}
function Card({ children, className, label }) {
  return <m.section className={'pr-card' + (className ? ' ' + className : '')} aria-label={label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE }}>{children}</m.section>;
}
function SetupNote() {
  return <Card><HqEmpty title="Products aren’t set up yet" text="The stock tables are still being added. Check back after the next update." /></Card>;
}
function Skel({ n = 2 }) {
  return <Card><div className="pr-skel" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} />)}</div></Card>;
}

// ---------- the phone page header ----------
function heroHtml(S, f, smTodo) {
  if (typeof window.hqHero !== 'function' || !f) return '';
  if (S.mgr) {
    const list = f.active(), units = list.reduce((t, p) => t + f.total(p.id), 0);
    const low = list.filter(p => f.shopLow(p)).length, todo = smTodo;
    let body;
    if (S.missing) body = '<div class="pgh-big pr-calm">Not set up yet</div><p class="pgh-sub">Stock shows here once the products tables are in.</p>';
    else if (units) {
      // Lead with the job: what to reorder or enter, then the stock count.
      body = (low ? '<div class="pgh-big">' + low + '<u>' + (low === 1 ? 'product to reorder' : 'products to reorder') + '</u></div>'
          : todo ? '<div class="pgh-big">' + todo + '<u>' + (todo === 1 ? 'sale to enter' : 'sales to enter') + '</u></div>'
          : '<div class="pgh-big">' + units + '<u>' + (units === 1 ? 'unit in stock' : 'units in stock') + '</u></div>') +
        '<p class="pgh-sub">' + (low || todo ? units + (units === 1 ? ' unit' : ' units') + ' in stock' + (low && todo ? ', ' + todo + ' to enter in Service Minder' : '') : 'Nothing to reorder or enter') + '</p>' +
        (low || todo ? '<div class="pgh-acts">' + (low ? '<button type="button" data-pr-tab="stock">Reorder</button>' : '') + (todo ? '<button type="button" data-pr-tab="sm">Enter sales</button>' : '') + '</div>' : '');
    } else body = '<div class="pgh-big pr-calm">' + (S.products.length ? 'Nothing in stock' : 'No products yet') + '</div><p class="pgh-sub">' + (S.products.length ? 'Adjust the shop count when a delivery comes in.' : 'Add the products techs sell on jobs, with their price and what techs earn.') + '</p>';
    return window.hqHero({ icon: 'tag', title: 'Products', sub: list.length ? plural(list.length, 'product') + ' on sale' : 'Shop and truck stock', body, cls: 'pgx-pr' });
  }
  const t = f.myTruck(), n = t ? f.active().reduce((s, p) => s + f.qty(p.id, t), 0) : 0;
  return window.hqHero({ icon: 'truck', title: 'Products', sub: t ? 'On ' + t : 'No truck yet',
    body: S.missing ? '<div class="pgh-big pr-calm">Not set up yet</div><p class="pgh-sub">Your truck’s products show here soon.</p>' : t ? (n ? '<div class="pgh-big">' + n + '<u>' + (n === 1 ? 'unit on your truck' : 'units on your truck') + '</u></div>' : '<div class="pgh-big pr-calm">Your truck is empty</div><p class="pgh-sub">Load products from the shop in the morning.</p>')
      : '<div class="pgh-big pr-calm">You’re not on a truck</div><p class="pgh-sub">A manager sets your truck in the Team Directory.</p>', cls: 'pgx-pr' });
}

// ---------- Stock ----------
function Stock({ S, f, onEdit, onAdjust, onNew }) {
  if (S.missing) return <SetupNote />;
  if (!S.products.length) return <Card><HqEmpty title="No products yet" text="Add a product with its price, what a tech earns per unit and how many each truck carries." action={{ label: 'Add product', onClick: onNew }} /></Card>;
  const ts = f.trucks(), list = S.products.slice().sort((a, b) => (a.active === false) - (b.active === false) || num(a.pos) - num(b.pos) || String(a.name).localeCompare(String(b.name)));
  return (
    <Card className="pr-stock" label="Stock">
      {list.map((p, i) => {
        const off = p.active === false, shop = f.qty(p.id, 'shop');
        return (
          <m.article key={p.id} className={'pr-prod' + (off ? ' is-off' : '')} data-pr-prod={p.id} {...rowIn(i)}>
            <button type="button" className="pr-ph" aria-label={'Edit ' + p.name} onClick={() => onEdit(p)}>
              <Thumb p={p} />
              <span className="pr-nm"><b>{p.name}</b><small>{money(p.price) + ' each, tech earns ' + money(p.earn) + ', carry ' + num(p.carry) + (off ? ', hidden from the form' : '')}</small></span>
              <span className="pr-tot"><Fig v={f.total(p.id)} /><small>total</small></span>
              <Icon name="chevron-right" size={16} />
            </button>
            <div className="pr-cnts">
              <button type="button" className={'pr-cnt is-shop' + (f.shopLow(p) && !off ? ' is-low' : '')} data-place="shop" aria-label={'Shop: ' + shop + ', adjust'} onClick={() => onAdjust(p, 'shop')}><span>Shop</span><Fig v={shop} /></button>
              {ts.map(t => {
                const n = f.qty(p.id, t), low = !off && f.truckLow(p, t);
                return <button key={t} type="button" className={'pr-cnt' + (low ? ' is-low' : '') + (n ? '' : ' is-zero')} data-place={t} aria-label={t + ': ' + n + (low ? ', low' : '') + ', adjust'} onClick={() => onAdjust(p, t)}><span>{t}</span><Fig v={n} /></button>;
              })}
            </div>
          </m.article>
        );
      })}
      <p className="pr-foot"><Icon name="info" size={16} /><span>Tap a count to change it. Amber means a truck is at its low alert or the shop is at its reorder level.</span></p>
    </Card>
  );
}

// ---------- Service Minder ----------
function StPill({ x }) {
  const s = x.status || 'submitted';
  return s === 'approved' ? <span className="hq-dot-badge is-ok">Approved</span> : s === 'declined' ? <span className="hq-dot-badge is-bad">Declined</span> : <span className="hq-dot-badge is-warn">Waiting</span>;
}
function Chips({ label, list, value, onPick }) {
  return (
    <div className="m3-chips pr-smv" role="group" aria-label={label}>
      {list.map(c => {
        const on = value === c[0];
        return (
          <button key={c[0]} type="button" className="m3-chip" aria-pressed={on} onClick={() => onPick(c[0])}>
            <AnimatePresence initial={false}>{on && <m.span key="ck" className="m3-chip-ck" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.15 }}><Icon name="check" size={16} /></m.span>}</AnimatePresence>
            {c[1]}{c[2] ? <> <span className="m3-chip-n">{c[2]}</span></> : null}
          </button>
        );
      })}
    </div>
  );
}
function ServiceMinder({ S, f }) {
  if (S.missing) return <SetupNote />;
  if (!S.salesLoaded) return <Skel />;
  const todo = f.smTodo(), done = S.smView === 'done', list = done ? f.smDone() : todo;
  const head = <Chips label="Show" value={S.smView} onPick={v => P().setView(v)} list={[['todo', 'To enter', todo.length], ['done', 'Entered', 0]]} />;
  if (!list.length) return <Card>{head}<HqEmpty compact title={done ? 'Nothing ticked yet' : 'All entered'} text={done ? 'Sales you tick show here.' : 'When a tech logs a product sale, it shows here until it’s on the work order.'} /></Card>;
  const groups = {}, order = [];
  list.forEach(x => { const k = done ? String(x.sm_entered_at).slice(0, 10) : String(x.date || x.at || '').slice(0, 10); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(x); });
  if (!done) order.sort();
  return (
    <Card className="pr-sm" label="To enter in Service Minder">
      {head}
      {!done && <p className="pr-lead">Add each sale to the job in Service Minder, then tick it.</p>}
      {order.map(k => (
        <React.Fragment key={k}>
          <h3 className="pr-gh">{done ? 'Ticked ' + (/^(Today|Yesterday)$/.test(fmtDay(k)) ? fmtDay(k).toLowerCase() : fmtDay(k)) : fmtDay(k)}</h3>
          <div className="pr-rows">
            <AnimatePresence initial={false}>
              {groups[k].map((x, i) => (
                <m.div key={x.id} className={'pr-smr' + (done ? ' is-done' : '')} data-pr-sale={x.id} layout="position" {...rowIn(i)}>
                  <label className="pr-tick">
                    <input type="checkbox" checked={done} aria-label={(done ? 'Entered: ' : 'Mark entered: ') + (x.customer || 'sale')} onChange={e => P().tick(x.id, e.target.checked)} />
                    <span aria-hidden="true"><Icon name="check" size={18} /></span>
                  </label>
                  <div className="pr-smt"><b>{x.customer || 'Customer not given'}</b><span className="pr-sml">{f.lineText(x)}</span><span className="pr-smm">{[x.address, x.employee || x.byName].filter(Boolean).join(', ')}</span></div>
                  <StPill x={x} />
                </m.div>
              ))}
            </AnimatePresence>
          </div>
        </React.Fragment>
      ))}
    </Card>
  );
}

// ---------- History ----------
function History({ S, f }) {
  if (S.missing) return <SetupNote />;
  if (!S.movesLoaded) return <Skel />;
  const places = ['shop'].concat(f.trucks());
  const list = S.moves.filter(mv => (!S.hProduct || mv.product_id === S.hProduct) && (!S.hPlace || key(mv.from_place) === key(S.hPlace) || key(mv.to_place) === key(S.hPlace)));
  const filters = (
    <div className="pr-filters">
      <label className="m3-field"><span>Product</span><select value={S.hProduct} onChange={e => P().setFilter('product', e.target.value)}><option value="">All products</option>{S.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="m3-field"><span>Place</span><select value={places.find(p => key(p) === key(S.hPlace)) || ''} onChange={e => P().setFilter('place', e.target.value)}><option value="">Shop and trucks</option>{places.map(p => <option key={p} value={p}>{f.placeName(p)}</option>)}</select></label>
    </div>
  );
  if (!list.length) return <Card className="pr-hist">{filters}<HqEmpty compact title={S.moves.length ? 'Nothing matches' : 'No movements yet'} text={S.moves.length ? 'Pick another product or place.' : 'Every count change shows here: sales, top-ups and adjustments.'} /></Card>;
  return (
    <Card className="pr-hist" label="History">
      {filters}
      <div className="pr-rows">
        {list.map((mv, i) => {
          const p = f.prod(mv.product_id), out = mv.from_place && !mv.to_place, n = num(mv.qty);
          return (
            <m.div key={mv.id || i} className="pr-mv" {...rowIn(i)}>
              <Thumb p={p} cls="is-sm" />
              <div className="pr-mvt"><b>{(p ? p.name : 'Product') + ', ' + f.moveText(mv)}</b><span>{[mv.reason, mv.actor_name, fmtTime(mv.at)].filter(Boolean).join(', ')}</span></div>
              <span className={'pr-mvn' + (out ? ' is-out' : '')}>{(out ? '−' : mv.from_place ? '' : '+') + Math.abs(n)}</span>
            </m.div>
          );
        })}
      </div>
    </Card>
  );
}

// ---------- a tech's truck, and the morning top-up ----------
function Topup({ S, f, truck }) {
  const [busy, setBusy] = useState(false);
  let show = !!truck && S.loaded && !S.missing && !S.err && f.morning();
  const st = f.topState();
  if (show && st && key(st.truck) === key(truck) && st.full) show = false;
  const list = show ? f.needs(truck) : [];
  const short = !!(st && key(st.truck) === key(truck) && st.short);
  return (
    <AnimatePresence initial={false}>
      {list.length > 0 && (
        <m.section key="top" className={'pc pr-top is-page' + (short ? ' is-short pc-y' : '')} aria-label={(short ? 'Still missing on ' : 'Top up ') + truck}
          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }} transition={{ duration: 0.25, ease: EASE }}>
          <div className="pr-top-h"><span className="pr-top-ic" aria-hidden="true"><Icon name={short ? 'alert-triangle' : 'truck'} size={20} /></span>
            <span className="pr-top-t"><b>{short ? truck + ' is still short' : 'Top up ' + truck}</b><small>{short ? 'The shop ran out. Managers have been told.' : 'Load these from the shop before you head out.'}</small></span></div>
          <ul className="pr-top-l">{list.map(x => <li key={x.p.id}><b>{x.n}</b><span>{(short ? '' : 'Add ') + x.n + ' ' + pluralName(x.p.name, x.n) + (short ? ' still missing' : '')}</span></li>)}</ul>
          <button type="button" className={(short ? 'btn-secondary' : 'btn-primary') + ' pr-top-b'} disabled={busy} data-pr-load={truck}
            onClick={async () => { setBusy(true); const ok = await P().loadTruck(truck); if (!ok) setBusy(false); }}>{short ? 'Load again' : 'Loaded'}</button>
        </m.section>
      )}
    </AnimatePresence>
  );
}
function Tech({ S, f }) {
  if (S.missing) return <SetupNote />;
  const t = f.myTruck();
  if (!t) return <Card><HqEmpty title="You’re not on a truck yet" text="A manager sets your truck in the Team Directory. Then your truck’s products show here." /></Card>;
  const list = f.active();
  if (!list.length) return <Card><HqEmpty title="No products yet" text={'When a manager adds products, what’s on ' + t + ' shows here.'} /></Card>;
  return <>
    <Topup S={S} f={f} truck={t} />
    <Card className="pr-truck" label={t}>
      <div className="pr-ch"><span className="pr-ico" aria-hidden="true"><Icon name="truck" size={20} /></span><h3 className="m-card-title">{t}</h3></div>
      <div className="pr-rows">{list.map((p, i) => {
        const n = f.qty(p.id, t), low = f.truckLow(p, t);
        return (
          <m.div key={p.id} className="pr-tr" {...rowIn(i)}>
            <Thumb p={p} />
            <div className="pr-nm"><b>{p.name}</b><small>{money(p.price) + ' each, you earn ' + money(p.earn) + ', carry ' + num(p.carry)}</small></div>
            <span className={'pr-on' + (low ? ' is-low' : '')}><Fig v={n} /><small>{low ? 'low' : 'on truck'}</small></span>
          </m.div>
        );
      })}</div>
    </Card>
  </>;
}

export function ProductsPage({ open }) {
  useVersion();
  const S = snapshot(), f = F();
  const [adjust, setAdjust] = useState(null);
  const [editing, setEditing] = useState(null);
  const [topup, setTopup] = useState(false);
  const tabsRef = useRef(null);

  // How the rest of the app (the phone's Add product button) opens these sheets.
  useEffect(() => {
    const find = id => (snapshot().products || []).find(p => p.id === id) || null;
    bridge.attach({
      edit: id => { if (snapshot().mgr) setEditing({ p: id ? find(id) : null }); },
      adjust: (id, place) => { const p = find(id); if (p && snapshot().mgr) setAdjust({ p, place }); },
      topup: () => { if (snapshot().mgr) setTopup(true); }
    });
    return () => bridge.detach();
  }, []);
  // The phone's floating Add product (managers, on Stock).
  useEffect(() => {
    if (typeof window.hhFab !== 'function') return;
    window.hhFab('products', { label: 'Add product', icon: 'plus', show: () => { const s = snapshot(); return s.mgr && s.tab === 'stock' && !s.missing; }, run: () => setEditing({ p: null }) });
  }, []);
  // The top-up card goes at noon without a database change: draw again each minute while open.
  const [, tick] = useState(0);
  useEffect(() => { if (!open) return undefined; const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, [open]);

  const sheets = <>
    <AdjustSheet row={adjust} onClose={() => setAdjust(null)} />
    <EditorSheet row={editing} onClose={() => setEditing(null)} />
    <TopupSheet open={topup} onClose={() => setTopup(false)} />
  </>;
  if (!open || !f) return <div className="pr-page">{sheets}</div>;
  const mgr = S.mgr, smTodo = S.salesLoaded || S.sales.length ? f.smTodo().length : 0;

  const setTab = t => { P().setTab(t); };
  // The header's Reorder / Enter sales buttons switch tabs.
  const heroClick = e => { const b = e.target.closest && e.target.closest('[data-pr-tab]'); if (b) { e.preventDefault(); setTab(b.getAttribute('data-pr-tab')); } };
  const hero = <PageHero html={heroHtml(S, f, smTodo)} onClick={heroClick} />;

  if (!S.loaded) return <div className={'pr-page' + (mgr ? ' is-mgr' : ' is-tech')}><div className="pr-skel" aria-hidden="true"><i /><i /><i /></div>{sheets}</div>;
  let body;
  if (S.err) body = <Card><HqEmpty title="Couldn’t load products" text={S.err} action={{ label: 'Try again', plus: false, onClick: () => P().retry() }} /></Card>;
  else if (mgr) body = <>
    <div className="pr-head" ref={tabsRef}>
      <HaloToggleGroup id="pr-tab" label="Products" value={S.tab} onChange={setTab}
        options={[{ id: 'stock', label: 'Stock' }, { id: 'sm', label: 'ServiceMinder', n: smTodo || undefined }, { id: 'history', label: 'History' }]} />
      {S.tab === 'stock' && !S.missing && (
        <div className="pr-acts">
          <button type="button" className="btn-secondary pr-btn" onClick={() => setTopup(true)}><Icon name="truck" size={18} /><span>Top up a truck</span></button>
          <button type="button" className="btn-primary pr-btn pr-add" onClick={() => setEditing({ p: null })}><Icon name="plus" size={18} /><span>Add product</span></button>
        </div>
      )}
    </div>
    <AnimatePresence mode="wait" initial={false}>
      <m.div key={S.tab} className="rpr-tab" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
        {S.tab === 'sm' ? <ServiceMinder S={S} f={f} /> : S.tab === 'history' ? <History S={S} f={f} /> : <Stock S={S} f={f} onEdit={p => setEditing({ p })} onAdjust={(p, place) => setAdjust({ p, place })} onNew={() => setEditing({ p: null })} />}
      </m.div>
    </AnimatePresence>
  </>;
  else body = <Tech S={S} f={f} />;
  return (
    <div className={'pr-page rh rpr-page' + (mgr ? ' is-mgr' : ' is-tech')} data-no-tc data-rpr-tab={mgr ? S.tab : 'tech'}>
      {hero}
      {body}
      {sheets}
    </div>
  );
}
