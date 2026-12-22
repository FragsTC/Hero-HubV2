// The supply room (Equipment > Supply room). On computers a manager sees the real room: a row of 55 gal drums, steel
// shelving with every supply and product on it, a clipboard with what to reorder, and the cart that tops up a truck.
// On phones, and for techs, it is "What did you take?": tap the supply, tap how many.
//
// Everything is drawn from the counts Hero HQ already keeps: supplies (js/supplies.js, rows of the asset log) and
// product stock (js/products.js). A supply is drawn as drums, jugs, a bin and so on from its "Kept in" choice, or a
// guess from its name and unit (shelf.js). A change here is the same save as on the supply cards.
import React, { useEffect, useMemo, useState } from 'react';
import * as m from 'motion/react-m';
import { Sheet, Empty, SPRING, useKeep } from './parts.jsx';
import { openDialog, closeDialog } from './dialogs.js';
import { SUP, changed, snack, plural } from './data.js';
import { useVersion as useProducts, snapshot, P, F } from '../products/data.js';
import { DRUM, kindOf, fill, drums, drumCount, stateOf, buyLine, pack, shelfName, amounts, amount, unitWord } from './shelf.js';
import { ArtDefs, Drum, DrumSpot, Stock, Mini, Beam, Posts, Cart } from './supply-art.jsx';
import './supply-room.css';

const fq = n => SUP().fmtQty(n);
export const SH_PRESET = { item: 'Sodium Hypochlorite 12.5%', cat: 'chemicals', unit: 'gal', qty: '', threshold: String(DRUM * 2), par: String(DRUM * 5), notes: '', container: 'drum' };

// ---------- the drums ----------
function DrumRow({ s, qty, step }) {
  const list = s ? drums(s, qty) : [0, 0, 0, 0, 0], n = list.length, W = n * 251 + 24;
  const st = s ? stateOf(s, qty) : 'ok', open = qty % DRUM;
  return (
    <section className="sr-navy" aria-label={s ? s.item : 'Drums'} data-sr-drums={s ? s.key : ''}>
      <div className="sr-head">
        <div>
          <h2>{s ? <button type="button" className="sr-name" onClick={() => openDialog('supply', { key: s.key })}>{s.item}</button> : 'Sodium hypochlorite drums'}</h2>
          {s ? <p><b data-sr-drum-qty>{fq(qty)} of {fq(s.par)} gal</b><span>{drumCount(s, qty)}</span><span className={'sr-is-' + st}>{st === 'low' ? 'On the reorder list' : s.threshold ? 'Reorder at ' + (s.threshold % DRUM ? fq(s.threshold) + ' gal' : plural(s.threshold / DRUM, 'drum')) : 'No reorder level set'}</span></p>
            : <p>Room for five 55 gal drums. Add them with what is really in the shop today.</p>}
        </div>
        {s ? <div className="sr-acts">
          <button type="button" className="sr-btn is-main" disabled={qty <= 0} onClick={() => step(s.key, -Math.min(5, qty))} data-sr-take5>Took 5 gal</button>
          <button type="button" className="sr-btn" onClick={() => step(s.key, 5)}>Put 5 back</button>
          <button type="button" className="sr-btn" disabled={qty <= 0} onClick={() => step(s.key, -(open || DRUM))} data-sr-finish>Finished a drum</button>
          <button type="button" className="sr-btn" onClick={() => openDialog('restock', { key: s.key })} data-sr-drums-in>Drums came in</button>
        </div> : <div className="sr-acts"><button type="button" className="sr-btn is-main" onClick={() => openDialog('supply', { preset: SH_PRESET })} data-sr-add-drums>Add the SH drums</button></div>}
      </div>
      <div className="sr-scroll sr-floor">
        <svg viewBox={'0 0 ' + W + ' 440'} role="img" style={{ minWidth: n * 176, maxWidth: n * 290 }} aria-label={s ? list.map((g, i) => 'Drum ' + (i + 1) + ': ' + g + ' gallons').join(', ') : 'Five empty drum spots'}>
          {list.map((g, i) => (s ? <Drum key={i} x={22 + i * 251} gal={g} n={i + 1} name={s.item} /> : <DrumSpot key={i} x={22 + i * 251} n={i + 1} />))}
        </svg>
      </div>
    </section>
  );
}

// ---------- the shelving ----------
function Shelving({ rows, sel, onPick }) {
  const H = rows[rows.length - 1].y + 40, pct = (v, of) => (v / of * 100).toFixed(3) + '%';
  return (
    <section className="sr-navy sr-shelves sr-scroll" aria-label="Shelves">
      <div className="sr-rack">
        <svg viewBox={'0 0 760 ' + (H + 44)} aria-hidden="true">
          <rect y={H} width="760" height="44" fill="#0B1726" /><rect y={H - 4} width="760" height="4" fill="#1D3352" />
          <Posts h={H - 2} />
          {rows.map((r, i) => <g key={i}>
            {r.items.map(it => <g key={it.id} transform={'translate(' + (39 + it.x) + ' ' + r.y + ')'}>
              {it.level > 0 || it.kind === 'bin' ? <Stock kind={it.kind} level={it.level} slots={it.slots} name={it.name} hue={it.hue} />
                : <g><rect x="2" y={-Math.min(it.h, 84)} width={it.w - 4} height={Math.min(it.h, 84) - 2} rx="8" fill="none" stroke="#5C7391" strokeWidth="2" strokeDasharray="8 8" /><text x={it.w / 2} y={-Math.min(it.h, 84) / 2 + 5} textAnchor="middle" fontSize="15" fontWeight="600" fill="#A9BBD0">Out</text></g>}
            </g>)}
            <Beam y={r.y} />
          </g>)}
        </svg>
        {rows.map((r, i) => r.items.map(it => (
          <button key={it.id} type="button" className={'sr-slot is-' + it.state} aria-pressed={sel === it.id} onClick={() => onPick(it.id)} data-sr-slot={it.id}
            aria-label={it.name + ', ' + (it.s ? amount(it.qty, it.unit) : it.count + ' in the shop') + (it.state === 'low' ? ', reorder' : '') + ', ' + shelfName(i, rows.length).toLowerCase()}
            style={{ left: pct(39 + it.x, 760), width: pct(it.w, 760), top: pct(r.y - it.h, H + 44), height: pct(it.h + 44, H + 44) }}>
            <span className="sr-tag"><span>{it.name}</span><b>{it.count}</b></span>
          </button>)))}
      </div>
    </section>
  );
}

// ---------- the picked item ----------
function ItemCard({ it, step }) {
  if (!it) return null;
  const s = it.s, p = it.p, low = it.state === 'low';
  const days = s && s.perDay > 0 ? it.qty / s.perDay : null;
  return (
    <section className="sr-card" aria-label={it.name} data-sr-card={it.id}>
      <p className="sr-where">{it.where}</p>
      <h2>{it.name}</h2>
      <p className={'sr-qty is-' + it.state}><m.span key={it.qty} initial={{ opacity: 0.4, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} data-sr-qty>{fq(it.qty)}</m.span><small>{s ? ('of ' + fq(s.par) + ' ' + unitWord(s.par, s.unit)).trim() : 'in the shop'}</small></p>
      <p className={'sr-say is-' + it.state}>{!it.re ? 'No reorder level set.' : low ? 'At its reorder level of ' + fq(it.re) + '. It is on the reorder list.' : (it.state === 'warn' ? 'Getting close. ' : 'Fine for now. ') + 'Reorder at ' + fq(it.re) + '.'}</p>
      {s ? <p className="sr-pace">{it.qty <= 0 ? 'Nothing left on the shelf.' : days == null ? 'No use logged in 30 days, so there is no estimate of how long it lasts.' : days < 1 ? 'Less than a day left at the rate it has been going.' : 'About ' + plural(Math.round(days), 'day') + ' left at the rate it has been going.'}</p>
        : <p className="sr-pace">{plural(F().total(p.id) - it.qty, 'unit')} on the trucks. Each truck carries {fq(p.carry || 0)}.</p>}
      {s ? <div className="sr-acts">
        <button type="button" className="rh-btn is-primary" disabled={it.qty <= 0} onClick={() => step(s.key, -Math.min(1, it.qty))} data-sr-take><span>Took 1</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => step(s.key, 1)} data-sr-put><span>Put 1 back</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('restock', { key: s.key })}><span>Delivery came in</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('supply', { key: s.key })} data-sr-edit><span>Edit</span></button>
      </div> : <div className="sr-acts">
        <button type="button" className="rh-btn is-primary" onClick={() => { if (window.hqProductsUI) window.hqProductsUI.adjust(p.id, 'shop'); else P().open(); }} data-sr-count><span>Change the count</span></button>
      </div>}
    </section>
  );
}

// ---------- the reorder clipboard ----------
function Clipboard({ lines }) {
  const text = 'Window Hero supply order ' + new Date().toLocaleDateString('en-US') + '\n' + lines.map(l => '• ' + l.name + ': ' + l.buy + ' (have ' + l.have + ')').join('\n');
  async function copy() { try { await navigator.clipboard.writeText(text); snack('Reorder list copied.'); } catch (e) { snack('Couldn’t copy. Use Text it instead.', { kind: 'error' }); } }
  return (
    <section className="sr-clip" aria-label="Reorder list" data-sr-clip={lines.length}>
      <span className="sr-clip-plate" aria-hidden="true" /><span className="sr-clip-lever" aria-hidden="true" />
      <div className="sr-paper">
        <div className="sr-paper-h"><h2>Reorder list</h2><p>{lines.length ? lines.length + ' to buy' : 'All stocked'}</p></div>
        {lines.length ? <ul>{lines.map(l => <li key={l.id}><i aria-hidden="true" /><span><b>{l.name}</b><small>have {l.have}</small></span><strong>{l.buy}</strong></li>)}</ul>
          : <p className="sr-paper-none">Nothing to reorder. Everything with a reorder level is above it.</p>}
        {lines.length > 0 && <div className="sr-acts">
          <button type="button" className="sr-pbtn is-main" onClick={copy} data-sr-copy>Copy list</button>
          <a className="sr-pbtn" href={'sms:?&body=' + encodeURIComponent(text)}>Text it</a>
        </div>}
      </div>
    </section>
  );
}

// ---------- the truck cart (products only: supplies are not counted per truck) ----------
function TruckCart() {
  const f = F(), trucks = f.trucks(), used = trucks.filter(t => f.drivers(t).length);
  const show = used.length ? used : trucks;
  const [pick, setPick] = useState(''), [busy, setBusy] = useState(false);
  const truck = show.indexOf(pick) >= 0 ? pick : show.find(t => f.needs(t).length) || show[0];
  if (!truck) return null;
  const rows = f.active().filter(p => Number(p.carry) > 0).map(p => { const have = f.qty(p.id, truck), want = Math.max(0, p.carry - have); return { p, have, want, can: Math.min(want, f.qty(p.id, 'shop')) }; });
  const total = rows.reduce((t, r) => t + r.can, 0), want = rows.reduce((t, r) => t + r.want, 0);
  async function load() { if (busy || !total) return; setBusy(true); try { await P().loadTruck(truck); } finally { setBusy(false); } }
  return (
    <section className="sr-card sr-cart" aria-label="Truck top-up cart" data-sr-cart={truck}>
      <Cart boxes={rows.filter(r => r.can > 0).map(r => ({ id: truck + r.p.id, n: r.can }))} label={'A cart holding ' + plural(total, 'unit') + ' for ' + truck} />
      <div className="sr-cart-b">
        <h2>Truck top-up cart</h2>
        <p className="sr-pace">{!want ? truck + ' is carrying everything it should.' : !total ? truck + ' needs ' + plural(want, 'unit') + ', but the shop has none to load.' : truck + ' needs ' + plural(want, 'unit') + ' to get back to what it carries.' + (total < want ? ' The shop can cover ' + total + '.' : '')}</p>
        <div className="rx-chips" role="group" aria-label="Truck">{show.map(t => <button key={t} type="button" className={'rx-chip' + (t === truck ? ' is-on' : '')} aria-pressed={t === truck} onClick={() => setPick(t)}>{t}{f.drivers(t).length ? <b>{f.drivers(t).join(', ')}</b> : null}</button>)}</div>
        <ul>{rows.map(r => <li key={r.p.id}><span><b>{r.p.name}</b><small>truck has {r.have} of {fq(r.p.carry)}</small></span><strong className={r.can < r.want ? 'is-short' : ''}>{!r.want ? 'full' : r.can < r.want ? (r.can ? 'load ' + r.can + ', ' : '') + 'short ' + (r.want - r.can) : 'load ' + r.can}</strong></li>)}</ul>
        <div className="sr-acts"><button type="button" className="rh-btn is-primary" disabled={!total || busy} onClick={load} data-sr-load><span>{busy ? 'Loading…' : total ? 'Loaded on ' + truck : 'Nothing to load'}</span></button>
          <p className="sr-pace">Moves these off the shop count and onto the truck.</p></div>
      </div>
    </section>
  );
}

export function SupplyRoom({ all, pend, step }) {
  const pver = useProducts(), ps = snapshot();
  const [sel, setSel] = useState('');
  // Product counts load when the Products page opens; ask for them here too.
  useEffect(() => { if (P() && !snapshot().loaded) P().refresh(); }, []);
  const prods = ps.loaded && !ps.missing && F() ? F().active() : [];
  const now = s => Math.max(0, Math.round((s.qty + (pend[s.key] || 0)) * 100) / 100);
  const drumSup = all.filter(s => kindOf(s) === 'drum'), shelf = all.filter(s => kindOf(s) !== 'drum');
  const items = useMemo(() => shelf.slice().sort((a, b) => a.item.localeCompare(b.item)).map((s, i) => {
    const qty = now(s), kind = kindOf(s);
    return Object.assign({ id: s.key, s, name: s.item, unit: s.unit, qty, re: s.threshold, kind, hue: i, count: fq(qty), state: stateOf(s, qty) }, fill(kind, s, qty));
  }).concat(prods.map((p, i) => {
    const qty = F().qty(p.id, 'shop'), re = p.reorder_at == null ? 0 : Number(p.reorder_at);
    return { id: 'product-' + p.id, p, name: p.name, unit: 'in the shop', qty, re, kind: 'product', hue: i, count: fq(qty), state: F().shopLow(p) ? 'low' : 'ok', slots: 1, level: qty > 0 ? 1 : 0 };
  })), [all, pend, pver]);
  const rows = useMemo(() => pack(items), [items]);
  const placed = rows.flatMap((r, i) => r.items.map(it => Object.assign({ where: shelfName(i, rows.length) }, it)));
  const cur = placed.find(i => i.id === sel) || placed.find(i => i.state === 'low') || placed[0];
  const lines = all.map(s => ({ s, qty: now(s) })).filter(x => stateOf(x.s, x.qty) === 'low').map(x => ({ id: x.s.key, name: x.s.item, have: amount(x.qty, x.s.unit), buy: 'buy ' + buyLine(x.s, x.qty) }))
    .concat(prods.filter(p => F().shopLow(p)).map(p => ({ id: 'product-' + p.id, name: p.name, have: F().qty(p.id, 'shop') + ' in the shop', buy: 'reorder' })));
  return (
    <div className="sr" data-sr-room>
      <ArtDefs />
      {drumSup.length ? drumSup.map(s => <DrumRow key={s.key} s={s} qty={now(s)} step={step} />) : <DrumRow />}
      <div className="sr-mid">
        <Shelving rows={rows} sel={cur && cur.id} onPick={setSel} />
        <div className="sr-side">
          {cur ? <ItemCard it={cur} step={step} /> : <section className="sr-card"><h2>The shelves are empty</h2><p className="sr-pace">Add soap, gloves, squeegee rubber and the rest, and each one shows up here at its real level.</p></section>}
          <Clipboard lines={lines} />
        </div>
      </div>
      {prods.length > 0 && <TruckCart />}
    </div>
  );
}

// ---------- "What did you take?" (phones and techs) ----------
export function TakePanel({ all }) {
  const list = all.slice().sort((a, b) => a.item.localeCompare(b.item));
  if (!list.length) return <Empty icon="waterdrops" title="Nothing on the shelf yet" sub="A manager adds the supplies first. Then you log what you take here." />;
  return (
    <div className="sr-take" data-sr-take-list>
      <ArtDefs />
      <p className="sr-ask">What did you take? Tap it, then tap how many.</p>
      <div className="sr-grid">{list.map((s, i) => {
        const st = stateOf(s, s.qty);
        return <button key={s.key} type="button" className={'sr-pick is-' + st} onClick={() => openDialog('take', { key: s.key })} data-sr-pick={s.key}>
          <Mini kind={kindOf(s)} name={s.item} hue={i} /><span><b>{s.item}</b><small>{s.qty <= 0 ? 'Out' : amount(s.qty, s.unit) + ' left' + (st === 'low' ? ', reorder' : '')}</small></span></button>;
      })}</div>
    </div>
  );
}

export function TakeSheet({ d }) {
  const open = !!d && d.kind === 'take';
  const s = useKeep(open && SUP() ? SUP().find(d.key) || null : null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setBusy(false); }, [open && d.at]);
  if (!s) return <Sheet open={false} title="" onClose={closeDialog} />;
  const kind = kindOf(s), drum = kind === 'drum', left = drum ? s.qty % DRUM || DRUM : 0;
  async function take(n) {
    if (busy) return; setBusy(true);
    // The newest count, in case someone else logged one while this sheet was open.
    const cur = SUP().find(s.key) || s, used = Math.min(n, cur.qty);
    try {
      const e = await SUP().save(cur, { qty: cur.qty - used }, { note: 'Taken from the supply room' });
      closeDialog(); changed();
      snack('Took ' + amount(used, s.unit) + ' of ' + s.item + '. ' + fq(e.qty) + ' left.' + (e.status === 'Needs Reorder' && stateOf(cur, cur.qty) !== 'low' ? ' Managers have been told to reorder.' : ''), { action: 'Undo', ms: 8000, onAction: () => undo(used) });
    } catch (err) { setBusy(false); snack('Couldn’t save that: ' + ((err && err.message) || ''), { kind: 'error' }); }
  }
  async function undo(n) {
    const cur = SUP().find(s.key); if (!cur) return;
    try { await SUP().save(cur, { qty: cur.qty + n }, { note: 'Put back' }); changed(); snack('Put back. ' + amount(cur.qty + n, s.unit) + ' of ' + s.item + ' on hand.'); }
    catch (err) { snack('Couldn’t undo that: ' + ((err && err.message) || ''), { kind: 'error' }); }
  }
  return (
    <Sheet open={open} title={s.item} sub={s.qty > 0 ? amount(s.qty, s.unit) + ' on hand. How ' + (s.unit === 'gal' ? 'many gallons' : 'many') + ' did you take?' : 'The count says this is out. If there is some left, ask a manager to fix the count.'} onClose={closeDialog} className="rx-layer" label={s.item}
      footer={<div className="rx-foot"><div className="rc-acts"><button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Cancel</span></button></div></div>}>
      <div className="rx-form" data-rx-dialog="take">
        <div className="sr-amts">{amounts(kind, s.qty).map(n => <button key={n} type="button" className="sr-amt" disabled={busy} onClick={() => take(n)} data-sr-amt={n} aria-label={'Took ' + amount(n, s.unit)}>{fq(n)}</button>)}</div>
        {drum && s.qty > 0 && <button type="button" className="rh-btn is-ghost sr-whole" disabled={busy} onClick={() => take(left)} data-sr-whole><span>Finished the drum ({fq(left)} gal)</span></button>}
      </div>
    </Sheet>
  );
}
