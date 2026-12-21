// The Members page's three short tasks, each a sheet (from the right on a laptop, from the bottom on a phone):
//   ConfirmSheet  a request becomes a member: start date, how they pay, the price;
//   MemberSheet   add someone by hand (and link their customer in the same step), or edit a member;
//   LinkSheet     find the ServiceMinder customer for a member.
// Form parts are the shared ones (src/lib/SheetParts.jsx), so these read like the other pages' sheets.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Choice, Err, Field, Foot } from '../lib/SheetParts.jsx';
import { KIT } from '../lib/motion-kit.jsx';
import { save, searchCustomers } from './data.js';
import { PLANS, addYear, day, money, planName, today } from './model.js';

const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);
const PAY = [['monthly', 'Monthly'], ['year', 'One payment']];
const SIZES = [['small', 'Up to 2,500 sq ft'], ['medium', '2,501 to 3,500'], ['large', 'Over 3,500']];
const num = v => { const n = parseInt(String(v == null ? '' : v).replace(/[$,\s]/g, ''), 10); return n >= 0 ? n : null; };

// The standard plan prices, from the Hero Club page's own table (js/app.js PLANS), so there is one source.
function standard(size, plan) {
  try { const p = window.hqHeroClub.PLANS[size][plan]; return p ? { year: p.yearly, monthly: p.monthly, down: p.deposit } : null; } catch (e) { return null; }
}

function Money({ id, value, onChange, placeholder }) {
  return <span className="sp-money"><i>$</i><input id={id} inputMode="numeric" autoComplete="off" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} onFocus={e => e.target.select()} /></span>;
}

// How they pay, with the fields that go with it. Shared by Confirm and Add / Edit.
function PayFields({ id, f, set }) {
  return (<>
    <Choice id={id + '-pay'} label="How they pay" list={PAY} value={f.pay} onChange={v => set('pay', v)} />
    {f.pay === 'monthly' ? (
      <div className="sp-two">
        <Field label="Down payment" htmlFor={id + '-down'}><Money id={id + '-down'} value={f.down} onChange={v => set('down', v)} /></Field>
        <Field label="Each month" htmlFor={id + '-monthly'}><Money id={id + '-monthly'} value={f.monthly} onChange={v => set('monthly', v)} /></Field>
      </div>
    ) : (
      <Field label="Price for the year" htmlFor={id + '-year'}><Money id={id + '-year'} value={f.year_price} onChange={v => set('year_price', v)} /></Field>
    )}
  </>);
}
function payOut(f) {
  if (f.pay === 'monthly') {
    const down = num(f.down), monthly = num(f.monthly);
    if (!(monthly > 0)) return { err: 'Enter the monthly amount.' };
    return { pay: 'monthly', down: down || 0, monthly, year_price: (down || 0) + 12 * monthly };
  }
  const y = num(f.year_price);
  if (!(y > 0)) return { err: 'Enter the price for the year.' };
  return { pay: 'year', year_price: y, down: null, monthly: null };
}
function payIn(x, size, plan) {
  const st = standard(size || (x && x.size), plan || (x && x.plan)) || {};
  return {
    pay: (x && x.pay) || 'monthly',
    year_price: x && x.year_price != null ? String(x.year_price) : st.year ? String(st.year) : '',
    down: x && x.down != null ? String(x.down) : st.down ? String(st.down) : '',
    monthly: x && x.monthly != null ? String(x.monthly) : st.monthly ? String(st.monthly) : ''
  };
}

// ---------- Confirm a request ----------
export function ConfirmSheet({ open, member, onClose, onSaved }) {
  const x = member;
  const [f, setF] = useState({ start_on: today(), pay: 'monthly', year_price: '', down: '', monthly: '' });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k, v) => { setF(o => Object.assign({}, o, { [k]: v })); setErr(''); };
  useEffect(() => {
    if (!open || !x) return;
    const t = today();
    setF(Object.assign({ start_on: x.start_on || (x.hold_until && x.hold_until > t ? x.hold_until : t) }, payIn(x), x.source === 'gift' || x.source === 'holiday' ? { pay: x.pay || 'year' } : {}));
    setErr(''); setBusy(false);
  }, [open, x && x.id]);

  async function submit() {
    if (!x) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start_on)) return setErr('Pick the day the plan year starts.');
    const p = payOut(f); if (p.err) return setErr(p.err);
    setBusy(true);
    try {
      const row = await save(x.id, Object.assign({ status: 'active', start_on: f.start_on, ends_on: addYear(f.start_on) }, p));
      snack(x.name + ' is a ' + planName(x.plan) + ' member');
      if (onSaved) onSaved(row);
      onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const ends = /^\d{4}-\d{2}-\d{2}$/.test(f.start_on) ? addYear(f.start_on) : null;
  const st = x ? standard(x.size, x.plan) : null;
  return (
    <Sheet open={open && !!x} title="Confirm member" sub={x ? x.name + ' · ' + planName(x.plan) : ''} onClose={onClose} className="rmb-sheet"
      footer={<Foot onClose={onClose} busy={busy} label="Confirm member" onSave={submit} />}>
      <form className="rc-form sp-form" onSubmit={e => { e.preventDefault(); submit(); }} noValidate data-rmb-confirm-form>
        <p className="rmb-help">Do this once they have signed and the first payment is in. The plan year runs 12 months from the start date.</p>
        <Field label="Plan year starts" htmlFor="rmb-cf-start" hint={ends ? 'Runs to ' + day(ends) + '.' : null}>
          <input id="rmb-cf-start" type="date" data-rc-autofocus value={f.start_on} onChange={e => set('start_on', e.target.value)} />
        </Field>
        <PayFields id="rmb-cf" f={f} set={set} />
        {st ? <p className="rmb-help">Standard {planName(x.plan)} for this home size: {money(st.monthly)} a month after {money(st.down)} down, or {money(st.year)} for the year.</p>
          : x && x.size === 'large' ? <p className="rmb-help">A home over 3,500 sq ft is quoted, so enter the price you agreed.</p> : null}
        <Err text={err} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}

// ---------- Find a customer ----------
// A search box and up to 12 customers. `picked` shows the choice; picking again swaps it.
function CustomerSearch({ id, picked, onPick, start }) {
  const [q, setQ] = useState(start || ''), [rows, setRows] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const turn = useRef(0);
  useEffect(() => { setQ(start || ''); }, [start]);
  useEffect(() => {
    const text = q.trim(), me = ++turn.current;
    if (text.length < 3) { setRows(null); setBusy(false); return undefined; }
    setBusy(true);
    const t = setTimeout(() => {
      searchCustomers(text).then(r => { if (turn.current === me) { setRows(r); setErr(''); } }, e => { if (turn.current === me) { setRows([]); setErr(e.message); } })
        .finally(() => { if (turn.current === me) setBusy(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="rmb-find" data-rmb-search>
      <Field label="ServiceMinder customer" htmlFor={id} hint="Name, street or phone. Three letters or more.">
        <input id={id} type="search" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} placeholder="Search customers" />
      </Field>
      {picked && <p className="rmb-picked"><Icon name="check-circle" size={16} /><span><b>{picked.name}</b>{[picked.street, picked.city].filter(Boolean).length ? ', ' + [picked.street, picked.city].filter(Boolean).join(', ') : ''}</span>
        <button type="button" className="rmb-btn is-line is-sm" onClick={() => onPick(null)}>Clear</button></p>}
      <Err text={err} />
      <ul className="rmb-found" aria-live="polite">
        <AnimatePresence initial={false}>
          {(rows || []).map(c => {
            const on = picked && picked.acct === c.acct && picked.id === c.id;
            return (
              <m.li key={c.acct + c.id} initial={KIT.row.initial} animate={KIT.row.animate} exit={KIT.row.exit}>
                <button type="button" className={'rmb-hit' + (on ? ' is-on' : '')} disabled={c.member && !on} onClick={() => onPick(c)} data-rmb-hit={c.id}>
                  <span><b>{c.name}</b><small>{[c.street, c.city, c.acct === 'c' ? 'Cary office' : 'Durham office'].filter(Boolean).join(' · ')}</small></span>
                  <em>{c.member ? 'Already a member' : c.last ? 'Last visit ' + day(c.last) : 'No visit yet'}</em>
                </button>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {rows && rows.length === 0 && !busy && !err && <p className="rmb-help">No customer matches that. Check the spelling, or try the street.</p>}
    </div>
  );
}

export function LinkSheet({ open, member, onClose }) {
  const x = member;
  const [pick, setPick] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setPick(null); setErr(''); setBusy(false); } }, [open, x && x.id]);
  async function submit() {
    if (!x) return;
    if (!pick) return setErr('Pick a customer from the list first.');
    setBusy(true);
    try { await save(x.id, { sm_acct: pick.acct, sm_contact_id: pick.id }); snack(x.name + ' linked to ' + pick.name); onClose(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open && !!x} title="Find the customer" sub={x ? x.name : ''} onClose={onClose} className="rmb-sheet"
      footer={<Foot onClose={onClose} busy={busy} label="Link customer" onSave={submit} />}>
      <div className="rc-form sp-form" data-rmb-link-form>
        <p className="rmb-help">Linking shows this member’s visits here and their plan colour in the customer galaxy.</p>
        <CustomerSearch id="rmb-lk-q" picked={pick} onPick={c => { setPick(c); setErr(''); }} start={x ? x.name : ''} />
        <Err text={err} />
      </div>
    </Sheet>
  );
}

// ---------- Add by hand, or edit ----------
const BLANK = { name: '', plan: 'silver', size: '', phone: '', email: '', address: '', city: '', zip: '', note: '', start_on: '', ends_on: '', pay: 'monthly', year_price: '', down: '', monthly: '' };

export function MemberSheet({ open, member, onClose, onSaved }) {
  const x = member, adding = !x;
  const [f, setF] = useState(BLANK);
  const [cust, setCust] = useState(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k, v) => { setF(o => Object.assign({}, o, { [k]: v })); setErr(''); };
  useEffect(() => {
    if (!open) return;
    setCust(null); setErr(''); setBusy(false);
    setF(x ? Object.assign({}, BLANK, {
      name: x.name || '', plan: x.plan, size: x.size || '', phone: x.phone || '', email: x.email || '', address: x.address || '', city: x.city || '', zip: x.zip || '',
      note: x.note || '', start_on: x.start_on || '', ends_on: x.ends_on || ''
    }, payIn(x), x.pay ? {} : { year_price: x.year_price != null ? String(x.year_price) : '', down: '', monthly: '' })
      : Object.assign({}, BLANK, { start_on: today() }));
  }, [open, x && x.id]);

  // Picking a plan or size on a new member fills in the standard price, until a price is typed.
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (open) setTouched(false); }, [open]);
  const setPrice = (k, v) => { setTouched(true); set(k, v); };
  useEffect(() => {
    if (!open || !adding || touched) return;
    const st = standard(f.size, f.plan);
    setF(o => Object.assign({}, o, st ? { year_price: String(st.year), down: String(st.down), monthly: String(st.monthly) } : { year_price: '', down: '', monthly: '' }));
  }, [f.plan, f.size, open, adding, touched]);

  async function submit() {
    const name = f.name.trim();
    if (!name) { setErr('Enter the member’s name.'); const el = document.getElementById('rmb-mf-name'); if (el) el.focus(); return; }
    const out = { name, plan: f.plan, size: f.size || '', phone: f.phone, email: f.email, address: f.address, city: f.city, zip: f.zip, note: f.note };
    const live = adding || (x && x.status === 'active');
    if (live) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start_on)) return setErr('Pick the day the plan year starts.');
      const end = adding ? addYear(f.start_on) : (/^\d{4}-\d{2}-\d{2}$/.test(f.ends_on) ? f.ends_on : addYear(f.start_on));
      if (end <= f.start_on) return setErr('The plan year has to end after it starts.');
      const p = payOut(f); if (p.err) return setErr(p.err);
      Object.assign(out, { start_on: f.start_on, ends_on: end }, p, adding ? { status: 'active' } : {});
    }
    if (adding && cust) Object.assign(out, { sm_acct: cust.acct, sm_contact_id: cust.id });
    setBusy(true);
    try {
      const row = await save(adding ? null : x.id, out);
      snack(adding ? name + ' added as a ' + planName(f.plan) + ' member' : 'Saved');
      if (onSaved) onSaved(row);
      onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const live = adding || (x && x.status === 'active');
  return (
    <Sheet open={open} title={adding ? 'Add member' : 'Edit member'} sub={adding ? 'Someone who joined by phone or in person' : x ? x.name : ''} onClose={onClose} wide className="rmb-sheet"
      footer={<Foot onClose={onClose} busy={busy} label={adding ? 'Add member' : 'Save'} onSave={submit} />}>
      <form className="rc-form sp-form" onSubmit={e => { e.preventDefault(); submit(); }} noValidate data-rmb-member-form>
        {adding && <CustomerSearch id="rmb-mf-q" picked={cust} onPick={c => {
          setCust(c);
          if (c) setF(o => Object.assign({}, o, { name: o.name.trim() ? o.name : c.name || '', address: o.address || c.street || '', city: o.city || c.city || '' }));
        }} />}
        <Field label="Member’s name" req htmlFor="rmb-mf-name"><input id="rmb-mf-name" data-rc-autofocus={adding ? undefined : ''} autoComplete="off" value={f.name} onChange={e => set('name', e.target.value)} /></Field>
        <Choice id="rmb-mf-plan" label="Plan" list={PLANS} value={f.plan} onChange={v => set('plan', v)} />
        <Choice id="rmb-mf-size" label="Home size" list={SIZES} value={f.size} onChange={v => set('size', f.size === v ? '' : v)} />
        {live && (<>
          <div className="sp-two">
            <Field label="Plan year starts" htmlFor="rmb-mf-start"><input id="rmb-mf-start" type="date" value={f.start_on} onChange={e => set('start_on', e.target.value)} /></Field>
            {adding ? <Field label="Runs to"><p className="rmb-static">{/^\d{4}-\d{2}-\d{2}$/.test(f.start_on) ? day(addYear(f.start_on)) : '–'}</p></Field>
              : <Field label="Plan year ends" htmlFor="rmb-mf-end"><input id="rmb-mf-end" type="date" value={f.ends_on} onChange={e => set('ends_on', e.target.value)} /></Field>}
          </div>
          <PayFields id="rmb-mf" f={f} set={setPrice} />
        </>)}
        <div className="sp-two">
          <Field label="Phone" htmlFor="rmb-mf-phone"><input id="rmb-mf-phone" type="tel" autoComplete="off" value={f.phone} onChange={e => set('phone', e.target.value)} /></Field>
          <Field label="Email" htmlFor="rmb-mf-email"><input id="rmb-mf-email" type="email" autoComplete="off" value={f.email} onChange={e => set('email', e.target.value)} /></Field>
        </div>
        <Field label="Street address" htmlFor="rmb-mf-addr"><input id="rmb-mf-addr" autoComplete="off" value={f.address} onChange={e => set('address', e.target.value)} /></Field>
        <div className="sp-two">
          <Field label="City" htmlFor="rmb-mf-city"><input id="rmb-mf-city" autoComplete="off" value={f.city} onChange={e => set('city', e.target.value)} /></Field>
          <Field label="ZIP" htmlFor="rmb-mf-zip"><input id="rmb-mf-zip" inputMode="numeric" autoComplete="off" value={f.zip} onChange={e => set('zip', e.target.value)} /></Field>
        </div>
        <Field label="Notes" htmlFor="rmb-mf-note"><textarea id="rmb-mf-note" rows={3} value={f.note} onChange={e => set('note', e.target.value)} /></Field>
        <Err text={err} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}
