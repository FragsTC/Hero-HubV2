// Supplies: the Supply room tab (the room itself is SupplyRoom.jsx), and the cards view: a card per supply with a tank that fills and drains, − / + that save after a short pause,
// Restock with quick amounts, "about N days left" from real use, a reorder list to copy or text, and an Add / edit
// sheet with the supply's recent changes. Each change is still one "Consumable" row of the asset log, written by
// js/supplies.js (window.hqSupplyData.save), so the managers' low-supply notification works as before.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Sheet, Icon, Field, FormSheet, InfoSheet, Seg, useKeep, SPRING, Empty } from './parts.jsx';
import { closeDialog, openDialog } from './dialogs.js';
import { SUP, changed, snack, plural } from './data.js';
import { DRUM, KINDS, kindOf, buyLine, amount } from './shelf.js';
import { SupplyRoom, TakePanel } from './SupplyRoom.jsx';

const fq = n => (SUP() ? SUP().fmtQty(n) : String(n));
function leftText(s) { return s.daysLeft == null ? 'No use logged in 30 days' : s.daysLeft < 1 ? 'Less than a day left' : '≈ ' + plural(Math.round(s.daysLeft), 'day') + ' left'; }

// Taps count on screen straight away; 600 ms after the last tap they save as one change.
function useSteps() {
  const [pend, setPend] = useState({});
  const timers = useRef({}), busy = useRef({}), pendRef = useRef({});
  pendRef.current = pend;
  async function flush(k) {
    if (busy.current[k]) { clearTimeout(timers.current[k]); timers.current[k] = setTimeout(() => flush(k), 300); return; }
    const d = pendRef.current[k] || 0; if (!d) return;
    const s = SUP().find(k); if (!s) { setPend(p => Object.assign({}, p, { [k]: 0 })); return; }
    busy.current[k] = 1;
    try {
      const e = await SUP().save(s, { qty: s.qty + d });
      if (d < 0 && e.status === 'Needs Reorder' && s.state !== 'low') snack(s.item + ' is at its reorder level. Managers have been told.');
    } catch (err) { snack('Couldn’t update ' + s.item + ': ' + ((err && err.message) || ''), { kind: 'error' }); }
    busy.current[k] = 0;
    setPend(p => { const x = Object.assign({}, p); x[k] = (x[k] || 0) - d; return x; });
    changed();
  }
  function step(k, d) {
    setPend(p => Object.assign({}, p, { [k]: (p[k] || 0) + d }));
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(() => flush(k), 600);
  }
  // Leaving the app saves any taps still waiting.
  useEffect(() => {
    const h = () => { if (document.hidden) Object.keys(pendRef.current).forEach(k => { if (pendRef.current[k]) { clearTimeout(timers.current[k]); flush(k); } }); };
    document.addEventListener('visibilitychange', h);
    return () => { document.removeEventListener('visibilitychange', h); h(); };
  }, []);
  return [pend, step];
}

function Tank({ s, qty }) {
  const pct = Math.max(0, Math.min(1, s.par ? qty / s.par : 0)), mark = s.par && s.threshold ? Math.min(100, s.threshold / s.par * 100) : 0;
  return (
    <div className={'rx-tank is-' + s.state} role="img" aria-label={s.item + ': ' + fq(qty) + ' ' + s.unit + ' of about ' + fq(s.par)}>
      <m.i className="rx-tank-fill" initial={false} animate={{ scaleY: pct }} transition={SPRING} />
      {mark > 0 && <b className="rx-tank-mark" style={{ bottom: mark.toFixed(1) + '%' }} />}
    </div>
  );
}

// The Supply room tab. Managers on a computer get the room (SupplyRoom.jsx) or the cards below; phones and techs get
// "What did you take?". The choice is remembered on the device.
const VIEW = 'hq-supply-view';
function savedView() { try { return localStorage.getItem(VIEW) === 'cards' ? 'cards' : 'room'; } catch (e) { return 'room'; } }
export function SuppliesPanel({ ver, mgr, phone }) {
  const [view, setView] = useState(savedView);
  const [pend, step] = useSteps();
  const all = useMemo(() => (SUP() ? SUP().list() : []), [ver]);
  if (!SUP()) return <Empty icon="waterdrops" title="Supplies aren’t available" sub="Refresh the app and try again." />;
  const pick = v => { setView(v); try { localStorage.setItem(VIEW, v); } catch (e) { /* this visit only */ } };
  const low = all.filter(s => s.state === 'low').length, warn = all.filter(s => s.state === 'warn').length;
  return (
    <div className="rx-panel" data-rx-panel="supplies">
      {mgr && <div className="rx-bar">
        <p className="rx-sum"><b>{all.length}</b> {all.length === 1 ? 'supply' : 'supplies'}
          <span className={low ? 'rx-bad-t' : 'rx-sum-d'}>{low} to reorder now</span>
          <span className="rx-sum-d">{warn} getting low</span></p>
        <span className="rx-gap" />
        <Seg name="view" label="View" value={view} onChange={pick} options={[['room', phone ? 'Log what you took' : 'Room'], ['cards', 'Cards']]} />
        {(phone || view === 'cards') && <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('reorder')} data-rx-reorder><Icon name="clipboard-check" size={15} /><span>Reorder list{low + warn ? ' (' + (low + warn) + ')' : ''}</span></button>}
        <button type="button" className="rh-btn is-primary" onClick={() => openDialog('supply', {})} data-rx-add-supply><Icon name="plus" size={15} /><span>Add supply</span></button>
      </div>}
      {!mgr || (phone && view === 'room') ? <TakePanel all={all} /> : view === 'room' ? <SupplyRoom all={all} pend={pend} step={step} /> : <Cards all={all} pend={pend} step={step} />}
    </div>
  );
}

function Cards({ all, pend, step }) {
  const [filter, setFilter] = useState('all'), [q, setQ] = useState('');
  // Cards keep the order they were first shown in while the page is open, so a card never jumps away mid-tap.
  const order = useRef([]);
  all.forEach(s => { if (order.current.indexOf(s.key) < 0) order.current.push(s.key); });
  const sorted = all.slice().sort((a, b) => order.current.indexOf(a.key) - order.current.indexOf(b.key));
  const shown = sorted.filter(s => (filter === 'all' || (filter === 'low' ? s.state !== 'ok' : s.cat[0] === filter)) && (!q || s.item.toLowerCase().indexOf(q.toLowerCase()) >= 0));
  const chips = [['all', 'All'], ['low', 'Needs reorder']].concat(SUP().CATS.map(c => [c[0], c[1]])).filter(f => f[0] === 'all' || f[0] === 'low' || all.some(s => s.cat[0] === f[0]));
  return (
    <>
      {all.length > 0 && <div className="rx-filters">
        <div className="rx-chips" role="group" aria-label="Show">{chips.map(([k, l]) => (
          <button key={k} type="button" className={'rx-chip' + (filter === k ? ' is-on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)} data-rx-sup-filter={k}>{l}</button>))}</div>
        <label className="rx-search"><Icon name="search" size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a supply" aria-label="Find a supply" /></label>
      </div>}
      {!all.length ? <Empty icon="waterdrops" title="Nothing on the shelf yet" sub="Add the supplies you go through: SH, soap, gloves, squeegee rubbers, hoses. Then tap − as you use them and Hero HQ tells you when to reorder.">
        <button type="button" className="rh-btn is-primary" onClick={() => openDialog('supply', {})}><Icon name="plus" size={15} /><span>Add your first supply</span></button></Empty>
        : !shown.length ? <Empty icon="search" title="No supplies match" sub="Try another filter or search." />
        : <div className="rx-sup-grid">
          {shown.map(s => {
            const qty = Math.max(0, s.qty + (pend[s.key] || 0)), dl = s.last && s.last.delta != null ? Number(s.last.delta) : null;
            return (
              <m.article key={s.key} className={'rx-sup is-' + s.state} data-rx-sup={s.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
                <Tank s={s} qty={qty} />
                <div className="rx-sup-b">
                  <button type="button" className="rx-sup-t" onClick={() => openDialog('supply', { key: s.key })} aria-label={s.item + ': details and history'}>
                    <span className="rx-sup-cat"><Icon name={s.cat[2]} size={14} />{s.cat[1]}</span><b>{s.item}</b></button>
                  <div className="rx-sup-n"><m.span key={qty} className="rx-sup-num" initial={{ opacity: 0.4, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} data-rx-qty>{fq(qty)}</m.span><span>{s.unit}</span>
                    {s.state === 'low' ? <span className="rx-st is-bad"><i />Reorder</span> : s.state === 'warn' ? <span className="rx-st is-warn"><i />Getting low</span> : null}</div>
                  <p className="rx-sup-m">{s.threshold ? 'Reorder at ' + fq(s.threshold) + ', ' : ''}{leftText(s)}</p>
                  {s.last && s.last.ts ? <p className="rx-sup-m">{(s.last.createdBy || '') + (dl ? ' ' + (dl > 0 ? '+' : '') + fq(dl) : '') + ', ' + SUP().ago(s.last.ts)}</p> : null}
                  <div className="rx-sup-acts">
                    <button type="button" className="rx-step" aria-label={'Used one ' + s.unit + ' of ' + s.item} disabled={qty <= 0} onClick={() => step(s.key, -1)} data-rx-minus>−</button>
                    <button type="button" className="rx-step" aria-label={'Add one ' + s.unit + ' of ' + s.item} onClick={() => step(s.key, 1)} data-rx-plus>+</button>
                    <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('restock', { key: s.key })} data-rx-restock><span>Restock</span></button>
                  </div>
                </div>
              </m.article>
            );
          })}
        </div>}
    </>
  );
}

// ---------- add or edit a supply ----------
export function SupplySheet({ d }) {
  const open = !!d && d.kind === 'supply';
  const live = open && d.key && SUP() ? SUP().find(d.key) || null : null;
  const s = open ? live : null;
  const isNew = open && !d.key;
  const keep = useKeep(open ? { s, isNew } : null) || { s: null, isNew: true };
  const [f, setF] = useState({});
  const set = (k, v) => setF(x => Object.assign({}, x, { [k]: v }));
  useEffect(() => {
    if (!open) return;
    const fmt = n => (n || n === 0 ? fq(n) : '');
    setF(s ? { item: s.item, cat: s.cat[0], unit: s.unit, qty: fmt(s.qty), threshold: fmt(s.threshold), par: s.last && Number(s.last.par) ? fmt(s.last.par) : '', notes: s.notes, container: s.container || '' }
      : Object.assign({ item: '', cat: 'chemicals', unit: 'gal', qty: '', threshold: '', par: '', notes: '', container: '' }, d.preset));
  }, [open && d.at]);
  if (!SUP()) return <Sheet open={false} title="" onClose={closeDialog} />;
  const S = SUP(), x = keep.s;
  const units = S.UNITS.concat(f.unit && S.UNITS.indexOf(f.unit) < 0 ? [f.unit] : []);
  async function run() {
    const name = String(f.item || '').trim();
    if (!name) { const e = new Error('Add the supply’s name.'); e.plain = true; throw e; }
    const vals = { item: name, category: f.cat, unit: f.unit, qty: S.num(f.qty), threshold: S.num(f.threshold), par: S.num(f.par), notes: String(f.notes || '').trim(), container: f.container || '' };
    if (keep.isNew) {
      if (S.find(S.keyOf(name))) { const e = new Error(name + ' is already tracked. Tap it to change it.'); e.plain = true; throw e; }
      await S.save({ key: S.keyOf(name), item: name, unit: vals.unit, qty: 0, threshold: 0, notes: '', cat: S.catOf(vals.category), last: {} }, vals, { note: 'Added' });
    } else await S.save(x, vals);
    changed(); snack((keep.isNew ? 'Added ' : 'Saved ') + name + '.');
  }
  async function remove() {
    if (!(await window.hqConfirm('Stop tracking ' + x.item + '? Its history stays in the log.', { ok: 'Stop tracking', danger: true }))) return;
    try { await S.save(x, { removed: true }); closeDialog(); changed(); snack('Stopped tracking ' + x.item + '.'); }
    catch (e) { snack('Couldn’t remove it: ' + ((e && e.message) || ''), { kind: 'error' }); }
  }
  // Use over the last 6 weeks, from real drops only.
  let used = 0;
  if (x) { let prev = null; const cut = Date.now() - 42 * 864e5; x.history.forEach(e => { if (prev && (e.ts || 0) >= cut) { const dd = S.num(prev.qty) - S.num(e.qty); if (dd > 0) used += dd; } prev = e; }); }
  return (
    <FormSheet open={open} title={keep.isNew ? 'Add a supply' : x ? x.item : ''} ok={keep.isNew ? 'Add supply' : 'Save'} run={run} name="supply" wide={!keep.isNew}
      left={!keep.isNew && x ? <button type="button" className="rh-btn is-ghost rx-danger-t" onClick={remove} data-rx-remove><span>Stop tracking</span></button> : null}>
      <Field label="Name"><input className="rx-input" value={f.item || ''} onChange={e => set('item', e.target.value)} maxLength={60} placeholder="e.g. SH (sodium hypochlorite)" data-rc-autofocus data-rx-sup-name /></Field>
      <Field label="Kind" as="div"><Seg name="cat" label="Kind" value={f.cat} onChange={v => set('cat', v)} options={S.CATS.map(c => [c[0], c[1]])} /></Field>
      <Field label="Counted in" as="div"><Seg name="unit" label="Counted in" value={f.unit} onChange={v => set('unit', v)} options={units} /></Field>
      <div className="rx-3">
        <Field label="On hand"><input className="rx-input" type="number" inputMode="decimal" min="0" step="0.5" value={f.qty} onChange={e => set('qty', e.target.value)} placeholder="0" data-rx-sup-qty /></Field>
        <Field label="Reorder at"><input className="rx-input" type="number" inputMode="decimal" min="0" step="0.5" value={f.threshold} onChange={e => set('threshold', e.target.value)} placeholder="e.g. 5" data-rx-sup-thr /></Field>
        <Field label="Full at" hint="Optional"><input className="rx-input" type="number" inputMode="decimal" min="0" step="0.5" value={f.par} onChange={e => set('par', e.target.value)} /></Field>
      </div>
      <Field label="Kept in" hint="How it looks in the supply room"><select className="rx-input" value={f.container || ''} onChange={e => set('container', e.target.value)} data-rx-sup-kept>
        <option value="">Pick for me</option>{KINDS.map(k => <option key={k[0]} value={k[0]}>{k[1]}</option>)}</select></Field>
      <Field label="Notes" hint="Optional"><input className="rx-input" value={f.notes || ''} onChange={e => set('notes', e.target.value)} maxLength={160} placeholder="Where it’s kept, where to buy it" /></Field>
      <p className="rx-help">Managers get a notification when it drops to the reorder level. “Full at” sets how full the tank looks.</p>
      {x && <div className="rx-hist"><h3>Recent changes</h3>
        <p className="rx-help">{used > 0 ? 'About ' + fq(used / 6) + ' ' + x.unit + ' used a week over the last 6 weeks.' : 'No use logged in the last 6 weeks.'}</p>
        <ol>{x.history.slice(-8).reverse().map((e, k) => {
          const dd = e.delta != null ? S.num(e.delta) : null;
          return <li key={e.id || k}><b className={dd > 0 ? 'is-up' : dd < 0 ? 'is-down' : ''}>{dd == null ? fq(e.qty) + ' ' + (e.unit || '') : (dd > 0 ? '+' : '') + fq(dd) + ', now ' + fq(e.qty)}</b><span>{(e.createdBy || 'Someone') + ', ' + S.ago(e.ts)}</span></li>;
        })}</ol></div>}
    </FormSheet>
  );
}

// ---------- restock ----------
export function RestockSheet({ d }) {
  const open = !!d && d.kind === 'restock';
  const s = useKeep(open && SUP() ? SUP().find(d.key) || null : null);
  const [add, setAdd] = useState('5'), [typed, setTyped] = useState(''), [exact, setExact] = useState('');
  const drum = !!s && kindOf(s) === 'drum';
  // Drums come whole: fill up means as many full drums as fit under the full level.
  const need = !s ? 0 : drum ? Math.max(0, Math.floor((s.par - s.qty) / DRUM + 0.001)) * DRUM : Math.max(0, Math.ceil(s.par - s.qty));
  useEffect(() => { if (open && s) { setAdd(need > 0 ? String(need) : drum ? String(DRUM) : '5'); setTyped(''); setExact(''); } }, [open && d.at]);
  if (!s) return <Sheet open={false} title="" onClose={closeDialog} />;
  const S = SUP();
  const quick = drum ? [1, 2, 3, 4, 5].filter(n => n <= Math.max(2, need / DRUM)).map(n => [String(n * DRUM), plural(n, 'drum')])
    : [['1', '+1'], ['5', '+5'], ['10', '+10']].concat(need > 0 && [1, 5, 10].indexOf(need) < 0 ? [[String(need), '+' + need + ' (fill up)']] : []);
  async function run() {
    const qty = exact !== '' ? S.num(exact) : s.qty + (typed !== '' ? S.num(typed) : S.num(add));
    if (qty < 0) { const e = new Error('The count can’t be below 0.'); e.plain = true; throw e; }
    await S.save(s, { qty }, { note: 'Restocked' });
    changed(); snack(s.item + ': ' + fq(qty) + ' ' + s.unit + ' on hand.');
  }
  return (
    <FormSheet open={open} title={'Restock ' + s.item} sub={'On hand now: ' + fq(s.qty) + ' ' + s.unit + (need ? '. Full is about ' + fq(s.par) + ' ' + s.unit + '.' : '')} ok="Restock" run={run} name="restock">
      <Field label="How much did you add?" as="div"><Seg name="add" label="How much did you add?" value={add} onChange={v => { setAdd(v); setTyped(''); setExact(''); }} options={quick} /></Field>
      <div className="rx-2">
        <Field label="Or type an amount"><input className="rx-input" type="number" inputMode="decimal" min="0" step="0.5" value={typed} onChange={e => setTyped(e.target.value)} placeholder="e.g. 12" data-rx-typed /></Field>
        <Field label="Or set the exact count"><input className="rx-input" type="number" inputMode="decimal" min="0" step="0.5" value={exact} onChange={e => setExact(e.target.value)} placeholder={fq(s.qty)} data-rx-exact /></Field>
      </div>
    </FormSheet>
  );
}

// ---------- the reorder list ----------
export function ReorderSheet({ d, ver }) {
  const open = !!d && d.kind === 'reorder';
  const lines = useMemo(() => (open && SUP() ? SUP().list().filter(s => s.state !== 'ok').map(s => { const buy = buyLine(s, s.qty); return { s, buy, text: s.item + ': ' + buy + ' (have ' + amount(s.qty, s.unit) + ')' }; }) : []), [open, ver]);
  const text = 'Window Hero supply order ' + new Date().toLocaleDateString('en-US') + '\n' + lines.map(l => '• ' + l.text).join('\n');
  async function copy() { try { await navigator.clipboard.writeText(text); snack('Reorder list copied.'); } catch (e) { snack('Couldn’t copy. Select the list and copy it instead.', { kind: 'error' }); } }
  return (
    <InfoSheet open={open} title="Reorder list" name="reorder"
      foot={lines.length ? <>
        <a className="rh-btn is-ghost" href={'sms:?&body=' + encodeURIComponent(text)}><Icon name="send" size={15} /><span>Text it</span></a>
        <button type="button" className="rh-btn is-primary" onClick={copy} data-rx-copy><Icon name="document" size={15} /><span>Copy list</span></button></> : null}>
      {lines.length ? <>
        <p className="rx-help">Everything at or near its reorder level, with how much gets it back to full.</p>
        <ul className="rx-order">{lines.map(l => <li key={l.s.key} className={'is-' + l.s.state}><span><Icon name={l.s.cat[2]} size={16} />{l.s.item}</span><b>{l.buy}</b><small>have {fq(l.s.qty)}</small></li>)}</ul>
      </> : <Empty icon="check-circle" title="Nothing to reorder" sub="Every supply is above its reorder level." />}
    </InfoSheet>
  );
}
