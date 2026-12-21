// The staff side of Uniforms in React: the allotment, the catalog (category tabs on laptops), the order (a panel beside
// the catalog on laptops; a bar and a sheet on phones), the review before ordering and My orders. The cart, the prices,
// the balance and the order and cancel calls all stay in js/uniforms.js (window.hqUniforms); this only draws them.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT, SPRING } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { snack } from '../home/data/legacy.js';
import { Sheet } from '../checks/Sheet.jsx';
import { Check, Err, IconBtn, Roll, Tag, rowIn } from './parts.jsx';
import { STATUS, U, cents, errText, fmt, fmtDate, fmtW, orderLines, plural } from './data.js';

const TAB_KEY = 'hh-uniform-tab';
const SWATCH = ['sky', 'mint', 'butter', 'peach'];

// ---------------------------------------------------------------------------------------------------------------------
// The allotment: what's left after the order in the cart, the year's amount and what's used. No bar: the numbers say it.
export function Allotment({ S, total }) {
  const b = S.bal, u = U();
  if (!b) {
    return (
      <div className="uf-bal is-err" role="alert" data-uf-bal="err">
        <Icon name="alert-triangle" size={18} />
        <span><b>Couldn’t load your uniform balance.</b> {S.balErr && !/couldn/i.test(S.balErr) ? S.balErr : 'Check your signal, then try again.'}</span>
        <Button kind="ghost" onClick={() => u.reload()}>Try again</Button>
      </div>
    );
  }
  const sp = u.split(total, b.remaining), after = Math.max(0, cents(b.remaining) - cents(total)) / 100;
  return (
    <p className={'uf-bal' + (sp.overage > 0 ? ' is-over' : '')} data-uf-bal="ok">
      <span className="uf-bal-c"><b><Roll value={fmt(after)} /></b> left{total > 0 ? ' after this order' : ''}</span>
      <span className="uf-bal-c">of {fmt(b.allotment)} for {b.year}</span>
      <span className="uf-bal-c">{fmt(b.used)} used</span>
      <AnimatePresence initial={false}>
        {sp.overage > 0 && <m.span key="o" className="uf-bal-c is-warn" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={SOFT}><b>{fmt(sp.overage)}</b> from payroll</m.span>}
      </AnimatePresence>
      <span className="uf-bal-c uf-mut">Resets January 1</span>
    </p>
  );
}

// The phone hero (js/page-hero.js): a ring of what's left after the order, as the legacy page had.
export function heroHtml(S, total) {
  const b = S.bal, u = U();
  if (typeof window.hqHero !== 'function') return '';
  if (!b) return window.hqHero({ icon: 'shirt', title: 'Uniforms', sub: 'Your allotment', body: '<p class="pgh-sub">Couldn’t load your balance. Check your signal, then try again.</p>' });
  const RING = 2 * Math.PI * 29, left = Math.max(0, cents(b.remaining) - cents(total)) / 100;
  const off = b.allotment > 0 ? RING * (1 - Math.min(1, left / Number(b.allotment))) : RING;
  return window.hqHero({ icon: 'shirt', title: 'Uniforms', sub: 'Resets January 1', cls: 'gx-hero',
    body: '<div class="gx-al"><svg class="gx-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" class="tr"/><circle cx="32" cy="32" r="29" class="fg" transform="rotate(-90 32 32)" style="stroke-dasharray:' + RING.toFixed(2) + ';stroke-dashoffset:' + off.toFixed(2) + '"/></svg>'
      + '<div><div class="pgh-big gx-al-n"><span data-uf-hero-left>' + u.fmtW(left) + '</span></div><div class="pgh-sub">left of ' + u.fmtW(b.allotment) + (total > 0 ? ' after this order' : '') + '</div></div></div>' });
}

// ---------------------------------------------------------------------------------------------------------------------
function Photo({ it, idx, face }) {
  const u = U(), path = face === 'back' ? it.back_image_path : it.image_path, url = path ? u.imageUrl(path) : '';
  useEffect(() => { if (path && !url) u.signImage(path); }, [path, url]);
  const alt = it.name + (it.back_image_path ? (face === 'back' ? ', back' : ', front') : '');
  return (
    <div className="uf-media">
      <AnimatePresence initial={false} mode="wait">
        {url
          ? <m.img key={face + url} src={url} alt={alt} loading="lazy" decoding="async" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} exit={{ scaleX: 0, transition: { duration: 0.15, ease: 'easeIn' } }} transition={{ duration: 0.15, ease: 'easeOut' }} />
          : <m.span key={'ph' + face} className={'uf-ph is-' + SWATCH[idx % 4]} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Icon name="shirt" size={44} /></m.span>}
      </AnimatePresence>
    </div>
  );
}

// One button set where the highlight is one element that slides to the picked button (a shared layoutId).
function Seg({ id, label, list, value, onPick, className, keys }) {
  return (
    <div className={'uf-seg ' + (className || '')} role="group" aria-label={label} data-uf-seg={id} onKeyDown={keys} style={{ '--n': Math.min(list.length, 5) }}>
      {list.map(x => {
        const on = x.id === value;
        return (
          <button key={x.id} type="button" className={on ? 'is-on' : ''} aria-pressed={on} data-v={x.id} onClick={() => onPick(x.id)}>
            {on && <m.i layoutId={'uf-seg-' + id} className="uf-seg-hl" aria-hidden="true" transition={SPRING} />}
            <span>{x.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function cardPrice(it, size, phone) {
  const u = U(), sz = u.sizesOf(it), f = phone ? fmtW : fmt;
  if (size || !sz.length) return f(u.priceFor(it, size));
  const p = sz.map(z => cents(u.priceFor(it, z.label))), lo = Math.min(...p), hi = Math.max(...p);
  return lo === hi ? f(lo / 100) : f(lo / 100) + '–' + f(hi / 100);
}

function ItemCard({ it, idx, pick, setPick, face, setFace, phone }) {
  const u = U(), sizes = u.sizesOf(it);
  const [hint, setHint] = useState(0);
  const [added, setAdded] = useState(0);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const size = pick.chosen ? pick.size : (u.preferredSize(it) || '');
  const valid = !sizes.length || sizes.some(z => z.label === size);
  function add() {
    if (sizes.length && !valid) { setHint(h => h + 1); return; }
    try { u.cart.add(it.id, sizes.length ? size : '', 1); }
    catch (e) { snack(errText(e), { kind: 'error' }); return; }
    setHint(0);
    setAdded(a => a + 1);
    clearTimeout(timer.current); timer.current = setTimeout(() => setAdded(0), 1400);
  }
  const faceKeys = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); const f = e.key === 'ArrowRight' ? 'back' : 'front'; setFace(f);
    const b = e.currentTarget.querySelector('[data-v="' + f + '"]'); if (b) b.focus();
  };
  return (
    <m.article layout="position" className="uf-card" data-uf-item={it.id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }} transition={SOFT}>
      <Photo it={it} idx={idx} face={face} />
      {it.back_image_path && <Seg id={'fb-' + it.id} className="uf-fb" label={'Photo of ' + it.name} value={face} onPick={setFace} keys={faceKeys} list={[{ id: 'front', label: 'Front' }, { id: 'back', label: 'Back' }]} />}
      <div className="uf-card-body">
        <div className="uf-card-head">
          <h3 className="uf-card-name">{it.name}</h3>
          <span className="uf-card-price" data-uf-price><Roll value={cardPrice(it, valid ? size : '', phone)} /></span>
        </div>
        {it.description && <p className="uf-card-desc">{it.description}</p>}
        {sizes.length
          ? <m.div key={hint} animate={hint ? { x: [0, 5, -5, 4, -3, 0] } : { x: 0 }} transition={{ duration: 0.32 }}>
            <Seg id={'sz-' + it.id} className="uf-sz" label={'Size for ' + it.name} value={valid ? size : ''} onPick={s => { setHint(0); setPick({ size: s, chosen: true }); }}
              list={sizes.map(z => ({ id: z.label, label: z.label }))} />
          </m.div>
          : <span className="uf-onesize">One size</span>}
        <AnimatePresence initial={false}>
          {hint > 0 && <m.p key="h" className="uf-hint uf-pick-hint" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>Pick a size first.</m.p>}
        </AnimatePresence>
        <m.button type="button" className={'uf-add' + (added ? ' is-added' : '')} data-uf-add onClick={add} aria-label={'Add ' + it.name + ' to order'}
          whileTap={{ scale: 0.96 }} transition={SPRING}>
          <AnimatePresence initial={false} mode="popLayout">
            {added
              ? <m.span key={'a' + added} className="uf-add-in" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={SPRING}>
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <m.path d="M3.5 8.5l3 3 6-6.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.05 }} />
                </svg>Added</m.span>
              : <m.span key="add" className="uf-add-in" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={SPRING}>Add</m.span>}
          </AnimatePresence>
        </m.button>
      </div>
    </m.article>
  );
}

function readTab() { try { return localStorage.getItem(TAB_KEY) || ''; } catch (e) { return ''; } }
function catKey(it) { return String(it && it.category || '').trim().toLowerCase() || 'other'; }

export function Catalog({ S, phone, admin, onAddFirst }) {
  const u = U();
  const [picks, setPicks] = useState({});
  const [faces, setFaces] = useState({});
  const [tab, setTabRaw] = useState(readTab);
  const tabs = phone ? [] : u.catTabs();
  const cur = tabs.some(t => t.key === tab) ? tab : '';
  const setTab = k => { setTabRaw(k); try { localStorage.setItem(TAB_KEY, k); } catch (e) { /* this visit only */ } };

  if (S.loadErr && !S.items.length) {
    return <div className="rc-empty uf-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load the catalog</b><small>{S.loadErr}</small><Button kind="ghost" onClick={() => u.reload()}>Try again</Button></div>;
  }
  if (!S.items.length) {
    return (
      <div className="rc-empty uf-empty" data-uf-empty="catalog">
        <Icon name="shirt" size={24} /><b>No uniform items yet</b>
        <small>{admin ? 'Add shirts, hoodies and jackets so the team can order them.' : 'Your manager will add uniform items soon.'}</small>
        {admin && <Button icon="plus" onClick={onAddFirst}>Add your first item</Button>}
      </div>
    );
  }
  const shown = S.items.filter(it => !cur || catKey(it) === cur);
  return (
    <>
      {tabs.length > 0 && <div className="uf-cats"><HaloToggleGroup id="uf-cat" label="Categories" value={cur} onChange={setTab} options={tabs.map(t => ({ id: t.key, label: t.label }))} /></div>}
      <div className="uf-grid" role={tabs.length ? 'tabpanel' : undefined} aria-label={tabs.length ? (tabs.find(t => t.key === cur) || {}).label : undefined}>
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map(it => (
            <ItemCard key={it.id} it={it} idx={S.items.indexOf(it)} phone={phone}
              pick={picks[it.id] || { size: '', chosen: false }} setPick={p => setPicks(o => Object.assign({}, o, { [it.id]: p }))}
              face={it.back_image_path && faces[it.id] === 'back' ? 'back' : 'front'} setFace={f => setFaces(o => Object.assign({}, o, { [it.id]: f }))} />
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The order: its lines with a quantity stepper, the total, the payroll note and Place order.
export function CartBody({ S, lines, total }) {
  const u = U(), b = S.bal, sp = b ? u.split(total, b.remaining) : null;
  return (
    <div className="uf-cart-body">
      {lines.length
        ? <ul className="uf-lines" aria-label="Your order">
          <AnimatePresence initial={false}>
            {lines.map((l, i) => (
              <m.li key={l.item_id + '|' + l.size} className="uf-line" data-uf-line={l.item_id + '|' + l.size} layout="position" initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 14, transition: { duration: 0.15 } }} transition={SPRING}>
                <div className="uf-line-main"><b>{l.name}</b><small>{(l.size ? l.size + ', ' : '') + fmt(l.unit) + ' each'}</small></div>
                <div className="uf-qty" role="group" aria-label={'Quantity of ' + l.name}>
                  <IconBtn text="−" label="One fewer" disabled={l.qty <= 1} onClick={() => u.cart.set(i, l.qty - 1)} />
                  <Roll value={l.qty} className="uf-qty-n" />
                  <IconBtn text="+" label="One more" disabled={l.qty >= u.MAX_QTY} onClick={() => u.cart.set(i, l.qty + 1)} />
                </div>
                <span className="uf-line-total">{fmt(cents(l.unit) * l.qty / 100)}</span>
                <IconBtn icon="trash" label={'Remove ' + l.name} onClick={() => u.cart.remove(i)} />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
        : <p className="uf-cart-empty">Your order is empty. Pick a size and tap “Add”.</p>}
      {S.notice && <p className="uf-notice" role="status">{S.notice}</p>}
      <div className="uf-sum"><span>Total</span><b data-uf-total><Roll value={fmt(total)} /></b></div>
      <AnimatePresence initial={false}>
        {sp && sp.overage > 0 && <m.p key="o" className="uf-over" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{fmt(sp.overage)} over your allotment. You’ll be asked to authorize a payroll deduction.</m.p>}
      </AnimatePresence>
      <Err text={S.cartErr} />
    </div>
  );
}
export function PlaceButton({ lines }) {
  const u = U(), busy = u.reviewing();
  return <span className="uf-place" data-uf-place><Button busy={busy || !lines.length} onClick={() => { u.clearCartErr(); u.startReview(); }}>{busy ? 'Checking your balance…' : 'Place order'}</Button></span>;
}

// Phones: a bar over the catalog once something is in the order; it opens the order as a sheet.
export function CartBar({ count, total, onOpen }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <m.button key="bar" type="button" className="uf-bar" data-uf-bar onClick={onOpen} initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={SPRING} whileTap={{ scale: 0.98 }}>
          <Icon name="shirt" size={20} />
          <span>Review order (<Roll value={count} />)</span>
          <b><Roll value={fmt(total)} /></b>
        </m.button>
      )}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Review your order: the lines, the split between the allotment and payroll (from the balance fetched just now), the
// payroll authorization when there is an overage, then Place order. Nothing is placed without this step.
export function ReviewSheet({ snap }) {
  const u = U();
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  const busy = u.busy();
  const key = snap ? snap.key + ':' + snap.total + ':' + snap.split.overage : '';
  useEffect(() => { setOk(false); setErr(''); }, [key]);
  const over = snap && snap.split.overage > 0;
  function close() { if (!u.busy()) u.closeReview(); }
  function place() {
    if (!snap || u.busy() || (over && !ok)) return;
    setErr('');
    u.submitReview(over && ok).then(r => { if (r === 'review') snack('Your order or balance changed. Look it over and place it again.', { kind: 'error' }); }, e => setErr(errText(e)));
  }
  return (
    <Sheet open={!!snap} title="Review your order" onClose={close} className="uf-layer"
      footer={<div className="rc-acts uf-foot"><Button kind="ghost" onClick={close}>Back</Button><span data-uf-confirm><Button busy={busy || (over && !ok)} onClick={place}>{busy ? 'Placing…' : 'Place order'}</Button></span></div>}>
      {snap && <div className="uf-review" data-uf-review>
        <ul className="uf-rlines">
          {snap.lines.map(l => <li key={l.item_id + '|' + l.size}><span>{l.qty}× {l.name}{l.size ? ' (' + l.size + ')' : ''}</span><b>{fmt(cents(l.unit) * l.qty / 100)}</b></li>)}
        </ul>
        <div className="uf-rtotal"><span>Order total</span><b>{fmt(snap.total)}</b></div>
        <div className="uf-split">
          <div className="uf-split-row"><span className="uf-split-ic is-ok"><Icon name="shirt" size={18} /></span><span><b>{fmt(snap.split.fromAllotment)}</b> from your allotment</span></div>
          {over && <div className="uf-split-row is-over"><span className="uf-split-ic is-warn"><Icon name="dollar" size={18} /></span><span><b>{fmt(snap.split.overage)}</b> payroll deduction</span></div>}
          <p className="uf-mut">{fmt(Math.max(snap.remaining - snap.split.fromAllotment, 0))} of your allotment will be left this year.</p>
        </div>
        {over && <Check id="uf-auth" checked={ok} disabled={busy} onChange={v => { setErr(''); setOk(v); }}>{snap.auth}</Check>}
        <Err text={err} />
      </div>}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// My orders: a one-line summary, then one row per order. A pending order can be cancelled.
export function MyOrders({ S }) {
  const u = U(), list = S.orders || [];
  const [busy, setBusy] = useState('');
  const c = { pending: 0, ordered: 0, delivered: 0, declined: 0 };
  list.forEach(o => { if (o.status in c) c[o.status]++; });
  async function cancel(o) {
    const ask = typeof window.hqConfirm === 'function' ? window.hqConfirm : (msg => Promise.resolve(window.confirm(msg)));
    const yes = await ask('Cancel this order? Anything it used goes back to your allotment.', { title: 'Cancel this order?', ok: 'Cancel order', cancel: 'Keep it', danger: true });
    if (!yes) return;
    setBusy(String(o.id));
    try { await u.cancel(o.id); snack('Order cancelled'); }
    catch (e) { snack(errText(e), { kind: 'error' }); }
    finally { setBusy(''); }
  }
  return (
    <section className="uf-sec" aria-labelledby="uf-orders-h" data-uf-orders>
      <h2 className="uf-h2" id="uf-orders-h">My orders</h2>
      {list.length
        ? <p className="uf-sum-line">
          {c.pending > 0 && <span className="uf-sum-c is-warn"><b>{c.pending}</b> waiting for approval</span>}
          {c.ordered > 0 && <span className="uf-sum-c is-pri"><b>{c.ordered}</b> on the way</span>}
          {c.delivered > 0 && <span className="uf-sum-c is-ok"><b>{c.delivered}</b> delivered</span>}
          {c.declined > 0 && <span className="uf-sum-c is-bad"><b>{c.declined}</b> declined</span>}
        </p>
        : <p className="uf-mut">No orders yet. Pick a size above and tap Add. Your orders show up here.</p>}
      {list.length > 0 && <ul className="uf-list">
        <AnimatePresence initial={false}>
          {list.map(o => {
            const st = STATUS[o.status] || [o.status, ''], over = Number(o.overage) || 0, gone = o.status === 'declined' || o.status === 'cancelled';
            const meta = !gone && over > 0 ? fmt(o.allotment_used) + ' from your allotment, ' + fmt(over) + ' payroll deduction' + (o.deducted_at ? ', deducted ' + fmtDate(o.deducted_at) : '') : '';
            return (
              <m.li key={o.id} className="uf-row" data-uf-order={o.id} layout="position" {...rowIn} transition={SOFT}>
                <span className="uf-ic" aria-hidden="true"><Icon name="shirt" size={20} /></span>
                <div className="uf-main">
                  <div className="uf-head"><b className="uf-title">{orderLines(o)}</b><span className="uf-amt">{fmt(o.total)}</span></div>
                  <div className="uf-meta"><Tag tone={st[1]}>{st[0]}</Tag><span>{fmtDate(o.created_at)}</span></div>
                  {meta && <p className="uf-mut">{meta}</p>}
                  {o.note && <p className="uf-mut"><b>Note:</b> {o.note}</p>}
                  {o.status === 'pending' && <div className="uf-acts"><Button kind="ghost" busy={busy === String(o.id)} onClick={() => cancel(o)} label={'Cancel order: ' + orderLines(o)}>Cancel</Button></div>}
                </div>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>}
    </section>
  );
}
export { plural };
