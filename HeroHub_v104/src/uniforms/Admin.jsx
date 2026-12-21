// Manage uniforms (admins) in React: Orders, Catalog, Deductions and Allotments. The data and every write stay in
// js/uniforms-admin.js (window.hqUniformAdmin: items, categories) and js/uniforms-admin-ops.js (window.hqUniformOps:
// order status and deductions through their RPCs, allotments); this draws them. Every dialog is a sheet
// (./AdminSheets.jsx); "Are you sure?" is the app's one confirm (window.hqConfirm).
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Avatar, Button, Icon, SOFT } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { snack } from '../home/data/legacy.js';
import { CategoriesSheet, ItemSheet, NoteSheet } from './AdminSheets.jsx';
import { Err, IconBtn, Tag, rowIn } from './parts.jsx';
import { A, O, STATUS, errText, fmt, fmtDate, orderLines, plural } from './data.js';

export const ADMIN_TABS = [['orders', 'Orders'], ['catalog', 'Catalog'], ['deductions', 'Deductions'], ['allotments', 'Allotments']];

function Who({ name, when }) {
  return <span className="uf-who"><Avatar name={name || 'Someone'} /><span><b>{name || 'Someone'}</b><small>{fmtDate(when)}</small></span></span>;
}
function LoadErr({ text, onRetry }) {
  return <div className="uf-loaderr" role="alert"><Icon name="alert-triangle" size={16} /><span>{text}</span><Button kind="ghost" onClick={onRetry}>Try again</Button></div>;
}
const Wait = ({ children }) => <p className="uf-wait" role="status">{children || 'Loading…'}</p>;

// ---------------------------------------------------------------------------------------------------------------------
const FILTERS = [['all', 'All'], ['pending', 'Pending'], ['ordered', 'Ordered'], ['delivered', 'Delivered'], ['declined', 'Declined']];
const EMPTY = { all: 'No uniform orders yet.', pending: 'No orders waiting. New orders show up here.', ordered: 'Nothing on order right now.', delivered: 'No delivered orders yet.', declined: 'No declined orders.' };

function OrderRow({ o, kind, busy, onAct, onDeduct, rowErr }) {
  const ops = O(), gone = o.status === 'declined' || o.status === 'cancelled', st = STATUS[o.status] || [o.status, ''];
  const acts = kind === 'orders' ? ops.actionsFor(o) : [];
  const amount = kind === 'orders' ? o.total : o.overage;
  return (
    <m.li className="uf-row uf-oprow" data-uf-op-order={o.id} layout="position" {...rowIn} transition={SOFT}>
      <div className="uf-main">
        <div className="uf-head"><Who name={o.employee} when={o.created_at} /><Tag tone={st[1]}>{st[0]}</Tag><span className="uf-amt">{fmt(amount)}</span></div>
        <p className="uf-text">{orderLines(o)}</p>
        {kind !== 'orders' && <p className="uf-mut">Order {fmt(o.total)}, {fmt(o.allotment_used)} from the allotment, {fmt(o.overage)} payroll deduction</p>}
        {kind === 'orders' && (!gone && o.overage > 0 || o.deducted_at) && <div className="uf-meta">
          {!gone && o.overage > 0 && <Tag tone="warn">{fmt(o.overage)} payroll</Tag>}
          {o.deducted_at && <span className="uf-done"><Icon name="check" size={15} />Deducted {fmtDate(o.deducted_at)}</span>}
        </div>}
        {kind === 'done' && <p className="uf-done"><Icon name="check" size={15} />Deducted {fmtDate(o.deducted_at)}{o.deduction_note ? ', ' + o.deduction_note : ''}</p>}
        {o.note && <p className="uf-mut"><b>Note:</b> {o.note}</p>}
        <Err text={rowErr} />
        {acts.length > 0 && <div className="uf-acts">
          {acts.map(a => a[0] === 'declined'
            ? <Button key={a[0]} kind="ghost" busy={busy} onClick={() => onAct(o, a[0])} label={'Decline: ' + (o.employee || '') + ', ' + fmt(o.total)}>Decline</Button>
            : <Button key={a[0]} busy={busy} onClick={() => onAct(o, a[0])} label={'Mark as ' + a[1].toLowerCase() + ': ' + (o.employee || '') + ', ' + fmt(o.total)}>{a[1]}</Button>)}
        </div>}
        {kind === 'todo' && <div className="uf-acts"><Button busy={busy} onClick={() => onDeduct(o)} label={'Mark ' + fmt(o.overage) + ' deducted for ' + (o.employee || '')}>Mark deducted</Button></div>}
      </div>
    </m.li>
  );
}

function Orders({ D, onAct, onDeduct, busy }) {
  const [filter, setFilter] = useState('pending');
  if (!D.loaded) return <Wait />;
  const counts = {}; D.list.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1; });
  const list = filter === 'all' ? D.list : D.list.filter(o => o.status === filter);
  const pend = counts.pending || 0;
  return (
    <div className="uf-tab" data-uf-tab="orders">
      {D.err && <LoadErr text={'Couldn’t load uniform orders: ' + D.err} onRetry={() => O().loadOrders()} />}
      <div className="uf-top">
        <HaloToggleGroup id="uf-opf" label="Show orders" value={filter} onChange={setFilter} options={FILTERS.map(f => ({ id: f[0], label: f[1], n: f[0] === 'all' ? 0 : counts[f[0]] || 0 }))} />
      </div>
      <p className="uf-sum-line">{pend ? <span className="uf-sum-c is-warn"><b>{pend}</b> waiting for you</span> : <span className="uf-sum-c is-ok"><Icon name="check" size={16} />Nothing waiting</span>}</p>
      {list.length
        ? <ul className="uf-list"><AnimatePresence initial={false}>{list.map(o => <OrderRow key={o.id} o={o} kind="orders" busy={busy === String(o.id)} rowErr={D.rowErr[o.id]} onAct={onAct} />)}</AnimatePresence></ul>
        : !D.err && <p className="uf-mut uf-none" data-uf-none>{EMPTY[filter]}</p>}
    </div>
  );
}

function Deductions({ D, onDeduct, busy }) {
  const [hist, setHist] = useState(false);
  if (!D.loaded) return <Wait />;
  const todo = [], upcoming = [], done = [];
  D.list.forEach(o => { if (o.overage > 0 && o.deducted_at) done.push(o); });
  D.open.forEach(o => { if (o.status === 'ordered' || o.status === 'delivered') todo.push(o); else if (o.status === 'pending') upcoming.push(o); });
  done.sort((a, b) => String(b.deducted_at).localeCompare(String(a.deducted_at)));
  const sum = l => l.reduce((s, o) => s + Math.round(o.overage * 100), 0) / 100;
  return (
    <div className="uf-tab" data-uf-tab="deductions">
      {D.err && <LoadErr text={'Couldn’t load uniform orders: ' + D.err} onRetry={() => O().loadOrders()} />}
      <section className="uf-group" data-uf-group="todo" aria-labelledby="uf-todo-h">
        <h3 className="uf-h3" id="uf-todo-h">To deduct <span className="uf-h3-n">{todo.length ? fmt(sum(todo)) : 'All taken'}</span></h3>
        <p className="uf-mut">{todo.length ? plural(todo.length, 'order') + ' ordered or delivered and not yet taken from payroll. Mark each one once payroll has run it.' : 'Nothing to take from payroll right now.'}</p>
        {todo.length > 0 && <ul className="uf-list"><AnimatePresence initial={false}>{todo.map(o => <OrderRow key={o.id} o={o} kind="todo" busy={busy === String(o.id)} rowErr={D.rowErr[o.id]} onDeduct={onDeduct} />)}</AnimatePresence></ul>}
      </section>
      <section className="uf-group" data-uf-group="upcoming" aria-labelledby="uf-up-h">
        <h3 className="uf-h3" id="uf-up-h">Upcoming <span className="uf-h3-n">{upcoming.length ? fmt(sum(upcoming)) + ' in pending orders' : 'None'}</span></h3>
        {!upcoming.length && <p className="uf-mut">No pending orders go over an allotment.</p>}
        {upcoming.length > 0 && <ul className="uf-list"><AnimatePresence initial={false}>{upcoming.map(o => <OrderRow key={o.id} o={o} kind="upcoming" />)}</AnimatePresence></ul>}
      </section>
      <section className="uf-group" data-uf-group="done">
        <button type="button" className="uf-disc" aria-expanded={hist} onClick={() => setHist(h => !h)}>
          <span className="uf-h3">Deducted</span><span className="uf-h3-n">{done.length}</span>
          <m.span className="uf-caret" animate={{ rotate: hist ? 180 : 0 }} transition={SOFT}><Icon name="chevron-down" size={18} /></m.span>
        </button>
        <AnimatePresence initial={false}>
          {hist && <m.div key="h" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15 }}>
            {done.length ? <ul className="uf-list">{done.map(o => <OrderRow key={o.id} o={o} kind="done" />)}</ul> : <p className="uf-mut">No deductions marked yet.</p>}
          </m.div>}
        </AnimatePresence>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
function Catalog({ C, onEdit, onAdd, onCats }) {
  const a = A();
  if (!C.loaded) return <Wait>Loading the catalog…</Wait>;
  const list = C.items;
  const act = (p, failMsg) => Promise.resolve(p).catch(e => snack(failMsg + errText(e), { kind: 'error' }));
  return (
    <div className="uf-tab" data-uf-tab="catalog">
      <div className="uf-top">
        <p className="uf-mut uf-lead">Staff see shown items in this order. Prices should include tax.</p>
        <span className="uf-gap" />
        <Button kind="ghost" icon="tag" onClick={onCats}>Categories</Button>
        {list.length > 0 && <span data-uf-add-item><Button icon="plus" onClick={onAdd}>Add item</Button></span>}
      </div>
      {C.err && list.length > 0 && <LoadErr text={'Couldn’t refresh the catalog: ' + C.err} onRetry={() => a.loadCatalog()} />}
      {C.err && !list.length
        ? <div className="rc-empty uf-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load the catalog</b><small>{C.err}</small><Button kind="ghost" onClick={() => a.loadCatalog()}>Try again</Button></div>
        : !list.length
          ? <div className="rc-empty uf-empty" data-uf-empty="admin-catalog"><Icon name="shirt" size={24} /><b>No items in the catalog</b><small>Upload a mockup and set the price and sizes; staff can order it right away.</small><Button icon="plus" onClick={onAdd}>Add your first item</Button></div>
          : <ul className="uf-list">
            <AnimatePresence initial={false}>
              {list.map((it, i) => {
                const busy = !!C.busy[it.id], hidden = it.active === false, url = a.thumb(it.image_path), cat = String(it.category || '').trim();
                return (
                  <m.li key={it.id} className={'uf-row uf-crow' + (hidden ? ' is-hidden' : '')} data-uf-admin-item={it.id} layout="position" {...rowIn} transition={SOFT}>
                    <Thumb path={it.image_path} url={url} />
                    <div className="uf-main">
                      <div className="uf-head">
                        <b className="uf-title">{it.name}</b>
                        {hidden && <Tag>Hidden</Tag>}
                        {cat && <Tag tone="pri">{cat}</Tag>}
                        {it.back_image_path && <span className="uf-mut uf-fbtag"><Icon name="camera" size={14} />Front + back</span>}
                      </div>
                      <div className="uf-meta"><b className="uf-amt">{fmt(it.price)}</b><span>{a.sizesSummary(it)}</span></div>
                      {it.description && <p className="uf-mut">{it.description}</p>}
                      <div className="uf-acts">
                        <IconBtn icon="chevron-down" className="is-up" label={'Move ' + it.name + ' up'} disabled={i === 0 || busy} onClick={() => act(a.move(it.id, -1), 'Couldn’t reorder: ')} />
                        <IconBtn icon="chevron-down" label={'Move ' + it.name + ' down'} disabled={i === list.length - 1 || busy} onClick={() => act(a.move(it.id, 1), 'Couldn’t reorder: ')} />
                        <Button kind="ghost" icon="edit" busy={busy} onClick={() => onEdit(it)} label={'Edit ' + it.name}>Edit</Button>
                        <Button kind="ghost" busy={busy} onClick={() => act(a.setActive(it.id, hidden), '')} label={(hidden ? 'Show ' : 'Hide ') + it.name}>{hidden ? 'Show' : 'Hide'}</Button>
                        <span className="uf-danger-ghost"><Button kind="ghost" icon="trash" busy={busy} onClick={() => act(a.remove(it.id), '')} label={'Delete ' + it.name}>Delete</Button></span>
                      </div>
                    </div>
                  </m.li>
                );
              })}
            </AnimatePresence>
          </ul>}
    </div>
  );
}
function Thumb({ path, url }) {
  useEffect(() => { if (path && !url) A().sign(path); }, [path, url]);
  return <span className="uf-thumb" aria-hidden="true">{url ? <m.img src={url} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} /> : <Icon name="shirt" size={24} />}</span>;
}

// ---------------------------------------------------------------------------------------------------------------------
function Money({ id, label, value, onChange, onEnter, placeholder, srOnly }) {
  return (
    <span className="uf-mfield">
      <label htmlFor={id} className={srOnly ? 'uf-sr' : 'uf-fl'}>{label}</label>
      <span className="uf-money"><i aria-hidden="true">$</i><input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } }} /></span>
    </span>
  );
}
function StaffRow({ s, D, focus, onFocused }) {
  const ops = O(), id = s.user_id, row = D.rows[id] || {}, y = ops.year(), b = D.bal[id];
  const k = 'uf-al-' + String(id).replace(/[^A-Za-z0-9_-]/g, '');
  const startYearly = ops.amountText(ops.num(row.yearly));
  const startYear = row.year_amount != null && Number(row.year_amount_year) === y ? ops.amountText(ops.num(row.year_amount)) : '';
  const [yearly, setYearly] = useState(startYearly);
  const [year, setYear] = useState(startYear);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0);
  const el = useRef(null), t = useRef(null);
  useEffect(() => () => clearTimeout(t.current), []);
  useEffect(() => {
    if (!focus || !el.current) return;
    try { el.current.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.current.scrollIntoView(); }
    const inp = el.current.querySelector('input'); if (inp) inp.focus({ preventScroll: true });
    setFlash(f => f + 1); onFocused();
  }, [focus]);
  async function save() {
    setBusy(true); setMsg(null);
    try {
      const r = await ops.saveAllotment(id, yearly, year);
      if (r.error) setMsg({ text: r.error });
      else { setMsg({ ok: true, text: 'Saved' }); clearTimeout(t.current); t.current = setTimeout(() => setMsg(null), 2500); }
    } catch (e) { setMsg({ text: errText(e) }); }
    finally { setBusy(false); }
  }
  const role = ops.ROLE[s.role] || 'Team member', name = s.display_name || s.email || 'Unnamed';
  return (
    <m.li ref={el} className="uf-row uf-alrow" data-uf-staff={id} layout="position" {...rowIn} transition={SOFT}>
      <AnimatePresence>{flash > 0 && <m.span key={flash} className="uf-flash" aria-hidden="true" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.6, ease: 'easeOut' }} onAnimationComplete={() => setFlash(0)} />}</AnimatePresence>
      <span className="uf-who"><Avatar name={name} /><span><b>{name}</b><small>{role}</small></span></span>
      <Money id={k + '-yearly'} label="Yearly" value={yearly} onChange={v => { setMsg(null); setYearly(v); }} onEnter={save} placeholder="Default" />
      <Money id={k + '-year'} label="This year only" value={year} onChange={v => { setMsg(null); setYear(v); }} onEnter={save} placeholder="None" />
      <span className="uf-fig"><small>Used</small><b>{b ? fmt(b.used) : D.balErr[id] ? '—' : '…'}</b></span>
      <span className="uf-fig"><small>Left</small><b>{b ? fmt(b.remaining) : D.balErr[id] ? '—' : '…'}</b>{b && <em>of {fmt(b.allotment)}</em>}</span>
      <span data-uf-al-save><Button kind="ghost" busy={busy} onClick={save} label={'Save allotment for ' + name}>{busy ? 'Saving…' : 'Save'}</Button></span>
      <AnimatePresence initial={false}>
        {msg && <m.p key={msg.text} className={msg.ok ? 'uf-okmsg' : 'rc-err uf-err'} role={msg.ok ? 'status' : 'alert'} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{msg.ok && <Icon name="check" size={15} />}{msg.text}</m.p>}
      </AnimatePresence>
    </m.li>
  );
}
function Allotments({ D, focus, onFocused }) {
  const ops = O();
  const [def, setDef] = useState(null);
  const [defErr, setDefErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!D.loaded) return <Wait />;
  const defVal = def != null ? def : ops.amountText(D.def);
  async function saveDef() {
    setBusy(true); setDefErr('');
    try { const r = await ops.saveDefault(defVal); if (r.error) setDefErr(r.error); else setDef(null); }
    catch (e) { setDefErr(errText(e)); }
    finally { setBusy(false); }
  }
  const y = ops.year();
  return (
    <div className="uf-tab" data-uf-tab="allotments">
      {D.err && <LoadErr text={'Couldn’t load allotments: ' + D.err} onRetry={() => ops.loadAllotments()} />}
      <section className="uf-group" aria-labelledby="uf-def-h" data-uf-default>
        <h3 className="uf-h3" id="uf-def-h">Company default</h3>
        <p className="uf-mut">Everyone gets this each calendar year unless they have their own amount below.</p>
        <div className="uf-defrow">
          <Money id="uf-al-default" label="Default yearly allotment" srOnly value={defVal} onChange={v => { setDefErr(''); setDef(v); }} onEnter={saveDef} />
          <Button busy={busy} onClick={saveDef}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
        <Err text={defErr} />
      </section>
      <section className="uf-group" aria-labelledby="uf-people-h">
        <h3 className="uf-h3" id="uf-people-h">Per person, {y}</h3>
        <p className="uf-mut"><b>Yearly</b> replaces the default every year. <b>This year only</b> replaces both for {y} and falls away on Jan 1. Leave a field blank to clear it.</p>
        {D.staff.length
          ? <ul className="uf-list">{D.staff.map(s => <StaffRow key={s.user_id} s={s} D={D} focus={focus === String(s.user_id)} onFocused={onFocused} />)}</ul>
          : <p className="uf-mut">No active staff.</p>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
export function AdminPanel({ tab, setTab, focusStaff, onFocused, itemSheet, setItemSheet }) {
  const ops = O(), a = A();
  const [note, setNote] = useState(null);
  const [cats, setCats] = useState(false);
  const [busy, setBusy] = useState('');
  // Each tab asks for its data when it shows (the legacy tabs did the same on render).
  useEffect(() => {
    if (!ops || !a) return;
    if (tab === 'orders' || tab === 'deductions') ops.loadOrders();
    else if (tab === 'allotments') ops.loadAllotments();
    else if (tab === 'catalog') a.loadCatalog();
  }, [tab]);
  if (!ops || !a) return null;
  const D = ops.orders(), C = a.catalog(), AL = ops.allotments();
  const counts = { orders: D.list.filter(o => o.status === 'pending').length, deductions: D.open.filter(o => o.status === 'ordered' || o.status === 'delivered').length };

  function act(o, status) {
    if (status === 'declined') {
      setNote({ title: 'Decline order', danger: true, confirm: 'Decline order', label: 'Note to ' + (o.employee || 'the employee'), placeholder: 'e.g. Out of stock in that size',
        lead: (o.employee || 'This person') + '’s order (' + orderLines(o) + ', ' + fmt(o.total) + ') is declined and nothing is charged. They get a notification with your note.',
        run: n => ops.setStatus(o.id, 'declined', n).then(() => snack('Order declined')) });
      return;
    }
    setBusy(String(o.id));
    ops.setStatus(o.id, status, null).then(() => snack(status === 'ordered' ? 'Marked as ordered' : 'Marked as delivered'), e => snack(errText(e), { kind: 'error' })).finally(() => setBusy(''));
  }
  function deduct(o) {
    setNote({ title: 'Mark deducted', confirm: 'Mark deducted', label: 'Note', placeholder: 'e.g. split over 2 checks',
      lead: 'Payroll took ' + fmt(o.overage) + ' from ' + (o.employee || 'this person') + ' for this order (' + orderLines(o) + '). Once marked, the order can no longer be declined.',
      run: n => ops.markDeducted(o.id, n).then(() => snack('Marked deducted')) });
  }

  let body;
  if (tab === 'orders') body = <Orders D={D} onAct={act} busy={busy} />;
  else if (tab === 'deductions') body = <Deductions D={D} onDeduct={deduct} busy={busy} />;
  else if (tab === 'allotments') body = <Allotments D={AL} focus={focusStaff} onFocused={onFocused} />;
  else body = <Catalog C={C} onEdit={it => setItemSheet({ item: it })} onAdd={() => setItemSheet({ item: null })} onCats={() => setCats(true)} />;

  return (
    <section className="uf-admin" aria-labelledby="uf-admin-h" data-uf-admin>
      <div className="uf-admin-head">
        <h2 className="uf-h2" id="uf-admin-h">Manage uniforms</h2>
        <Tag tone="pri">Admin</Tag>
      </div>
      <div className="uf-top">
        <HaloToggleGroup id="uf-admin-tab" label="Uniform admin" value={tab} onChange={setTab} options={ADMIN_TABS.map(t => ({ id: t[0], label: t[1], n: counts[t[0]] || 0 }))} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
          {body}
        </m.div>
      </AnimatePresence>
      <NoteSheet o={note} onClose={() => setNote(null)} />
      <ItemSheet o={itemSheet} onClose={() => setItemSheet(null)} />
      <CategoriesSheet open={cats} onClose={() => setCats(false)} />
    </section>
  );
}
