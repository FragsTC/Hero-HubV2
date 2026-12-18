// "Log an upsell" in React. Same fields, rules and messages as the legacy dialog in js/upsells.js, which stays for
// ?upsells=old: who sold it (managers), the service and its amount and / or products at their set price, the customer,
// the job date, the address and a note. Products come off the truck of the person it's for; when they have no truck in
// the Team Directory, or a manager logs it for someone else, "Came from" asks which truck (or the shop).
// Saving goes through window.hqUpsellData.save (js/upsells.js, no DOM), so both dialogs write exactly the same record.
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { money, money2, svcTitle } from './data.js';

const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const api = () => window.hqUpsellData || null;
const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : typeof window.hhNotice === 'function' ? window.hhNotice(msg, (o && o.kind) || 'success') : null);
const MINUS = <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12h12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const PLUS = <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 6v12M6 12h12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;

function Field({ id, label, children, className }) {
  return <label className={'rc-field' + (className ? ' ' + className : '')} htmlFor={id}><span>{label}</span>{children}</label>;
}

// One product with its photo (filled in once the link arrives) and a quantity stepper.
function Product({ p, n, setN }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true; const D = api();
    if (p.photo && D) D.photoUrl(p.photo).then(u => { if (live && u) setSrc(u); });
    return () => { live = false; };
  }, [p.photo]);
  return (
    <li className={'ru-p' + (n > 0 ? ' is-on' : '')} data-ru-pid={p.id}>
      <span className="ru-p-img" aria-hidden="true">
        {src ? <m.img src={src} alt="" decoding="async" initial={{ opacity: 0 }} animate={{ opacity: 1 }} /> : <Icon name="tag" size={20} />}
      </span>
      <span className="ru-p-t"><b>{p.name}</b><small>{money2(p.price)} each</small></span>
      <span className="ru-step" role="group" aria-label={p.name + ' quantity'}>
        <m.button type="button" className="ru-step-b" data-ru-dec aria-label={'One fewer ' + p.name} disabled={n <= 0} onClick={() => setN(n - 1)} whileTap={{ scale: 0.9 }} transition={SPRING}>{MINUS}</m.button>
        <output className="ru-step-n" aria-live="polite" aria-label={p.name + ' quantity'}>
          <m.span key={n} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>{n}</m.span>
        </output>
        <m.button type="button" className="ru-step-b" data-ru-inc aria-label={'One more ' + p.name} disabled={n >= 99} onClick={() => setN(n + 1)} whileTap={{ scale: 0.9 }} transition={SPRING}>{PLUS}</m.button>
      </span>
    </li>
  );
}

export function LogSheet({ open, onClose, user, mgr }) {
  const uid = (user && user.uid) || '', name = (user && user.username) || '';
  const D = api();
  const blank = () => ({ staff: uid, svc: '', other: '', amt: '', cust: '', date: today(), addr: '', notes: '', from: '' });
  const [v, setV] = useState(blank);
  const [qty, setQty] = useState({});
  const [prods, setProds] = useState([]);
  const [staff, setStaff] = useState([]);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  // Fresh form, products and (for managers) the team each time it opens.
  useEffect(() => {
    if (!open || !D) return undefined;
    let live = true;
    setV(blank()); setQty({}); setErr(null); setBusy(false);
    D.loadProducts().then(l => { if (live) setProds((l || []).slice()); }).catch(() => {});
    if (mgr) D.staff().then(l => { if (!live) return; const list = (l || []).slice(); if (!list.some(s => s.user_id === uid)) list.unshift({ user_id: uid, display_name: name }); setStaff(list); });
    return () => { live = false; };
  }, [open]);

  const set = k => e => { const x = e.target.value; setErr(null); setV(o => Object.assign({}, o, { [k]: x })); };
  const hasP = prods.length > 0, none = v.svc === '__none';
  const svcAmount = (() => { if (none) return 0; const n = D ? D.parseMoney(v.amt) : NaN; return isNaN(n) ? 0 : n; })();
  const units = prods.reduce((t, p) => t + (qty[p.id] || 0), 0);
  const pTotal = prods.reduce((t, p) => t + (qty[p.id] || 0) * (Number(p.price) || 0), 0);
  const pEarn = prods.reduce((t, p) => t + (qty[p.id] || 0) * (Number(p.earn) || 0), 0);
  const staffId = mgr ? v.staff || uid : uid;
  const rate = D ? D.RATE : 0.1;

  // "Came from": only with products, and only when the person has no truck or a manager logs for someone else.
  const truck = D ? D.truckOf(staffId) : '';
  const needFrom = units > 0 && (!truck || (mgr && staffId !== uid));
  const places = useMemo(() => {
    if (!D) return [];
    return (truck ? [truck] : []).concat(['shop']).concat(D.truckNames().filter(t => t.toLowerCase() !== String(truck).toLowerCase()));
  }, [truck, open]);
  const from = v.from && places.indexOf(v.from) >= 0 ? v.from : truck || '';

  const total = svcAmount + pTotal, earn = svcAmount * rate + pEarn, them = mgr && staffId !== uid;
  const parts = pTotal > 0 && svcAmount > 0 ? ' (' + money2(svcAmount) + ' service + ' + money2(pTotal) + ' products)' : '';

  function fail(msg, field) {
    setErr(msg);
    if (field) setTimeout(() => { const el = document.getElementById(field); if (el) try { el.focus(); } catch (e) { /* gone */ } }, 0);
  }

  async function save() {
    if (!D || busy) return;
    const service = none ? '' : v.svc === 'Other' ? v.other.trim() : v.svc;
    const picked = prods.filter(p => (qty[p.id] || 0) > 0);
    const amtRaw = none ? '' : v.amt.trim(), amtVal = D.parseMoney(amtRaw);
    if (none && !picked.length) return fail('Add at least one product, or pick the service you sold.', 'ru-log-svc');
    if (!none && !service) return fail(v.svc === 'Other' ? 'Say what you sold.' : 'Pick what you sold.', v.svc === 'Other' ? 'ru-log-other' : 'ru-log-svc');
    if (!none && !amtRaw) return fail(hasP ? 'Enter the service amount in dollars.' : 'Enter the upsell amount in dollars.', 'ru-log-amt');
    if (!none && isNaN(amtVal)) return fail('Type the amount in dollars and cents, like 250.00.', 'ru-log-amt');
    if (!none && amtVal < 0.01) return fail('The amount has to be at least $0.01.', 'ru-log-amt');
    if (svcAmount + pTotal >= D.MAX_AMOUNT) return fail('That amount looks too big. An upsell has to be under ' + money(D.MAX_AMOUNT) + '.', 'ru-log-amt');
    if (!v.cust.trim()) return fail('Add the customer\u2019s name so a manager can check the invoice.', 'ru-log-cust');
    if (!v.addr.trim()) return fail('Add the customer\u2019s address so a manager can match it to the job.', 'ru-log-addr');
    const place = needFrom ? from : '';
    if (picked.length && needFrom && !place) return fail('Pick where the products came from.', 'ru-log-from');
    const s = mgr ? staff.find(x => x.user_id === staffId) : null;
    const staffName = mgr ? (s && s.display_name) || name : name;
    const data = { staff_id: staffId, employee: staffName, service, amount: svcAmount, customer: v.cust.trim(), address: v.addr.trim(),
      date: v.date || today(), notes: v.notes.trim(), rate, status: mgr ? 'approved' : 'submitted', ts: Date.now() };
    if (mgr) { data.decidedBy = name; data.decidedAt = Date.now(); }
    setErr(null); setBusy(true);
    try {
      await D.save(data, picked.map(p => ({ id: p.id, name: p.name, price: p.price, earn: p.earn, qty: qty[p.id] })), place);
      snack(mgr ? 'Saved and approved. ' + staffName + ' earns ' + money2(earn) + '.' : 'Sent to a manager for approval. You\u2019ll get a notification when it\u2019s decided.');
      setBusy(false);
      onClose();
    } catch (e) { setBusy(false); fail((e && e.message) || 'That didn\u2019t save. Check your signal and try again.'); }
  }

  if (!D) return null;
  return (
    <Sheet open={open} title="Log an upsell" onClose={onClose} className="ru-log"
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button busy={busy} onClick={save}>{busy ? 'Saving\u2026' : mgr ? 'Save upsell' : 'Send for approval'}</Button></>}>
      <form className="rc-form" onSubmit={e => { e.preventDefault(); save(); }} noValidate data-ru-log>
        {mgr && (
          <Field id="ru-log-staff" label="Who sold it?">
            <select id="ru-log-staff" data-rc-autofocus value={staffId} onChange={set('staff')}>
              {staff.map(s => <option key={s.user_id} value={s.user_id}>{s.display_name}{s.user_id === uid ? ' (you)' : ''}</option>)}
            </select>
          </Field>
        )}
        <div className="rc-two">
          <Field id="ru-log-svc" label="What did you sell?">
            <select id="ru-log-svc" data-rc-autofocus={mgr ? undefined : true} value={v.svc} onChange={e => { const x = e.target.value; setErr(null); setV(o => Object.assign({}, o, { svc: x, amt: x === '__none' ? '' : o.amt })); }}>
              <option value="" disabled>Choose a service</option>
              {hasP && <option value="__none">None, products only</option>}
              {D.SERVICES.map(s => <option key={s} value={s}>{svcTitle(s)}</option>)}
            </select>
            {v.svc === 'Other' && <input id="ru-log-other" type="text" maxLength={80} placeholder="What was it?" value={v.other} onChange={set('other')} autoFocus />}
          </Field>
          {!none && (
            <Field id="ru-log-amt" label={hasP ? 'Service amount' : 'Upsell amount'}>
              <span className="ru-amt"><i aria-hidden="true">$</i><input id="ru-log-amt" type="text" inputMode="decimal" autoComplete="off" maxLength={16} placeholder="0" value={v.amt} onChange={set('amt')} /></span>
            </Field>
          )}
        </div>
        {hasP && (
          <fieldset className="ru-prods">
            <legend>Products <small>(set price)</small></legend>
            <ul className="ru-pl">
              {prods.map(p => <Product key={p.id} p={p} n={qty[p.id] || 0} setN={n => { setErr(null); setQty(q => Object.assign({}, q, { [p.id]: Math.max(0, Math.min(99, n)) })); }} />)}
            </ul>
          </fieldset>
        )}
        {needFrom && (
          <Field id="ru-log-from" label="Came from">
            <select id="ru-log-from" value={from} onChange={set('from')}>
              {!truck && <option value="" disabled>Pick a truck or the shop</option>}
              {places.map(o => <option key={o} value={o}>{o === 'shop' ? 'Shop' : o}{o === truck ? ' (their truck)' : ''}</option>)}
            </select>
            <small className="ru-help">{truck ? 'The units come off this place. They go back if it\u2019s declined.' : 'No truck in the Team Directory for them, so say where the units came from.'}</small>
          </Field>
        )}
        <AnimatePresence initial={false}>
          {total > 0 && (
            <m.p key="pv" className="ru-preview" aria-live="polite" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING} data-ru-preview>
              <Icon name="dollar" size={16} />
              <span>
                {pTotal > 0 && <>Total <b>{money2(total)}</b>{parts}. </>}
                {them ? 'They earn ' : 'You earn '}<b>{money2(earn)}</b>{pTotal > 0 ? '' : ' (' + Math.round(rate * 100) + '%)'}{mgr ? '' : ' once a manager approves it'}.
              </span>
            </m.p>
          )}
        </AnimatePresence>
        <div className="rc-two">
          <Field id="ru-log-cust" label="Customer name"><input id="ru-log-cust" type="text" maxLength={80} placeholder={'Customer\u2019s name'} value={v.cust} onChange={set('cust')} autoComplete="off" autoCapitalize="words" aria-required="true" /></Field>
          <Field id="ru-log-date" label="Job date"><input id="ru-log-date" type="date" max={today()} value={v.date} onChange={set('date')} /></Field>
        </div>
        <Field id="ru-log-addr" label="Customer address"><input id="ru-log-addr" type="text" maxLength={120} placeholder="Street and city" value={v.addr} onChange={set('addr')} autoComplete="off" aria-required="true" /></Field>
        <Field id="ru-log-notes" label="Notes (optional)"><textarea id="ru-log-notes" rows={2} maxLength={400} placeholder="Anything the manager should know, like the invoice number" value={v.notes} onChange={set('notes')} /></Field>
        {err && <p className="rc-err" role="alert" data-ru-log-err><Icon name="alert-triangle" size={16} />{err}</p>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}
