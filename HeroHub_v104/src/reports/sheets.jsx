// The Field Reports dialogs, all in React, all in the app's sheet (from the bottom on a phone, from the right on a
// laptop): Report damage or an injury, Add an expense, Resolve a report and Decline an expense (these two replace the
// browser's prompt boxes). Same fields, rules and messages as the legacy dialogs in js/reports.js; the saves are still
// that file's (window.hqReports), so the rules live in one place. Errors show inside the sheet, not as toasts.
import React, { useEffect, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence } from 'motion/react';
import { Button, Icon, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { CATS, KINDS, R, checkFiles, errText, fmt, money, nowLocal, today } from './data.js';

export function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
function Field({ label, req, htmlFor, children }) {
  return (
    <div className="rc-field rrp-field">
      <label className="rrp-fl" htmlFor={htmlFor}>{label}{req && <i className="rrp-req" aria-hidden="true"> *</i>}</label>
      {children}
    </div>
  );
}
// One choice out of a few, as square buttons.
function Choice({ id, label, list, value, onChange }) {
  return (
    <div className="rc-field rrp-field">
      <span className="rrp-fl" id={id + '-lab'}>{label}</span>
      <div className="rrp-opts" role="radiogroup" aria-labelledby={id + '-lab'} data-rrp-choice={id}>
        {list.map(x => (
          <m.button key={x[0]} type="button" role="radio" aria-checked={value === x[0]} data-v={x[0]} className={'rrp-opt' + (value === x[0] ? ' is-on' : '')}
            onClick={() => onChange(x[0])} whileTap={{ scale: 0.97 }} transition={SPRING}>
            {x[2] && <Icon name={x[2]} size={16} />}<span>{x[1]}</span>
          </m.button>
        ))}
      </div>
    </div>
  );
}
function Check({ id, checked, onChange, children }) {
  return (
    <label className="rrp-check" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="rrp-box" aria-hidden="true">
        <AnimatePresence initial={false}>{checked && <m.span key="t" className="rrp-tick" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={SPRING}><Icon name="check" size={14} /></m.span>}</AnimatePresence>
      </span>
      <span>{children}</span>
    </label>
  );
}
// A file picker that looks like the rest of the app: a dashed box, then the names of what was picked.
function Files({ id, label, req, files, onPick, pdf, multi, hint }) {
  const input = useRef(null);
  return (
    <div className="rc-field rrp-field">
      <span className="rrp-fl" id={id + '-lab'}>{label}{req && <i className="rrp-req" aria-hidden="true"> *</i>}</span>
      <label className="rc-addphoto rrp-pick" htmlFor={id}>
        <Icon name="camera" size={22} />
        <span><b>{files.length ? (multi ? files.length + (files.length === 1 ? ' photo' : ' photos') + ' added' : 'Receipt added') : multi ? 'Add photos' : 'Add the receipt'}</b><small>{files.length ? files.map(f => f.name).join(', ') : hint}</small></span>
        <input ref={input} id={id} type="file" className="rrp-file-in" accept={pdf ? 'image/*,application/pdf' : 'image/*'} capture="environment" multiple={!!multi} aria-labelledby={id + '-lab'}
          onChange={e => { onPick(Array.from(e.target.files || [])); }} />
      </label>
      {files.length > 0 && <button type="button" className="rrp-link" onClick={() => { onPick([]); if (input.current) input.current.value = ''; }}>Clear</button>}
    </div>
  );
}
function useSave(onClose, snack) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(fn, done) {
    setBusy(true); setErr('');
    try { await fn(); if (done) snack(done); onClose(); }
    catch (e) { setErr('Couldn’t save: ' + errText(e)); }
    finally { setBusy(false); }
  }
  return { err, setErr, busy, setBusy, run };
}
function Foot({ onClose, busy, label, onSave }) {
  return (
    <div className="rc-acts">
      <Button kind="ghost" onClick={onClose}>Cancel</Button>
      <Button busy={busy} onClick={onSave}>{busy ? 'Saving…' : label}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
export function IncidentSheet({ open, onClose, snack }) {
  const [v, setV] = useState({});
  const [files, setFiles] = useState([]);
  const S = useSave(onClose, snack);
  useEffect(() => { if (open) { setV({ kind: 'damage', where: '', when: nowLocal(), what: '', hurt: false, customerTold: false }); setFiles([]); S.setErr(''); } }, [open]);
  const set = (k, x) => { S.setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  function save() {
    const where = (v.where || '').trim(), what = (v.what || '').trim();
    if (!where || !what) { S.setErr('Add where it happened and what happened.'); return; }
    const f = checkFiles(files, false);
    if (f.bad) { S.setErr(f.bad); return; }
    S.run(() => R().addIncident({ kind: v.kind, where, when: v.when, what, hurt: v.hurt, customerTold: v.customerTold }, f.ok), 'Report sent. Managers have been notified.');
  }
  return (
    <Sheet open={open} title="Report damage or an injury" onClose={onClose} className="rrp-layer" footer={<Foot onClose={onClose} busy={S.busy} label="Send report" onSave={save} />}>
      <form className="rc-form rrp-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rrp-form="incident">
        <p className="rrp-help">Report it the same day. Being honest about damage is never punished; hiding it is.</p>
        <Choice id="rrp-kind" label="What kind" list={KINDS} value={v.kind} onChange={x => set('kind', x)} />
        <div className="rrp-two">
          <Field label="Where" req htmlFor="rrp-where"><input id="rrp-where" maxLength={120} placeholder="Customer or address" value={v.where || ''} onChange={e => set('where', e.target.value)} data-rc-autofocus /></Field>
          <Field label="When" htmlFor="rrp-when"><input id="rrp-when" type="datetime-local" value={v.when || ''} onChange={e => set('when', e.target.value)} /></Field>
        </div>
        <Field label="What happened" req htmlFor="rrp-what"><textarea id="rrp-what" rows={3} maxLength={1000} placeholder="What happened, and what was damaged or how someone was hurt" value={v.what || ''} onChange={e => set('what', e.target.value)} /></Field>
        <div className="rrp-checks">
          <Check id="rrp-hurt" checked={!!v.hurt} onChange={x => set('hurt', x)}>Someone was hurt</Check>
          <Check id="rrp-told" checked={!!v.customerTold} onChange={x => set('customerTold', x)}>The customer has been told</Check>
        </div>
        <Files id="rrp-photos" label="Photos" files={files} onPick={x => { S.setErr(''); setFiles(x); }} multi hint="Take them now or pick from your phone." />
        <p className="rrp-help">Managers are notified as soon as you send it. If anyone is in danger, call 911 first.</p>
        <Err text={S.err} />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
export function ExpenseSheet({ open, onClose, snack }) {
  const [v, setV] = useState({});
  const [files, setFiles] = useState([]);
  const S = useSave(onClose, snack);
  useEffect(() => { if (open) { setV({ amount: '', date: today(), what: '', category: 'supplies', approvedBy: '' }); setFiles([]); S.setErr(''); } }, [open]);
  const set = (k, x) => { S.setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  function save() {
    const amt = Number(v.amount), what = (v.what || '').trim();
    if (!(amt > 0) || amt > 5000) { S.setErr('Enter the amount (up to $5,000).'); return; }
    if (!what) { S.setErr('Add what the expense was for.'); return; }
    if (!files.length) { S.setErr('Add a photo of the receipt.'); return; }
    const f = checkFiles(files, true);
    if (f.bad) { S.setErr(f.bad); return; }
    S.run(() => R().addExpense({ amount: amt, what, date: v.date, category: v.category, approvedBy: v.approvedBy }, f.ok), 'Expense sent for approval.');
  }
  return (
    <Sheet open={open} title="Add an expense" onClose={onClose} className="rrp-layer" footer={<Foot onClose={onClose} busy={S.busy} label="Send expense" onSave={save} />}>
      <form className="rc-form rrp-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rrp-form="expense">
        <div className="rrp-two">
          <Field label="Amount" req htmlFor="rrp-amount">
            <span className="rrp-money"><i aria-hidden="true">$</i><input id="rrp-amount" type="number" inputMode="decimal" min="0.01" max="5000" step="0.01" placeholder="0.00" value={v.amount || ''} onChange={e => set('amount', e.target.value)} data-rc-autofocus /></span>
          </Field>
          <Field label="Date" htmlFor="rrp-date"><input id="rrp-date" type="date" value={v.date || ''} max={today()} onChange={e => set('date', e.target.value)} /></Field>
        </div>
        <Field label="What for" req htmlFor="rrp-for"><input id="rrp-for" maxLength={160} placeholder="e.g. Squeegee rubbers from Home Depot" value={v.what || ''} onChange={e => set('what', e.target.value)} /></Field>
        <Choice id="rrp-cat" label="Category" list={CATS} value={v.category} onChange={x => set('category', x)} />
        <Field label="Who approved it" htmlFor="rrp-ok"><input id="rrp-ok" maxLength={80} placeholder="Your lead or the office" value={v.approvedBy || ''} onChange={e => set('approvedBy', e.target.value)} /></Field>
        <Files id="rrp-receipt" label="Receipt photo" req files={files} onPick={x => { S.setErr(''); setFiles(x.slice(0, 1)); }} pdf hint="A photo or a PDF." />
        <p className="rrp-help">Expenses need approval before you buy, and a receipt. Approved expenses are paid back on the next payroll.</p>
        <Err text={S.err} />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// A manager closes a damage or injury report, with an optional note.
export function ResolveSheet({ row, onClose, snack }) {
  const [note, setNote] = useState('');
  const S = useSave(onClose, snack);
  const id = row ? row.id : '';
  useEffect(() => { setNote(''); S.setErr(''); }, [id]);
  const save = () => S.run(() => R().resolveIncident(row.id, note), 'Marked resolved.');
  return (
    <Sheet open={!!row} title="Resolve this report" sub={row ? row.where : ''} onClose={onClose} className="rrp-layer" footer={<Foot onClose={onClose} busy={S.busy} label="Mark resolved" onSave={save} />}>
      {row && <form className="rc-form rrp-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rrp-form="resolve">
        {row.what && <p className="rrp-quote">{row.what}</p>}
        <Field label="How was it resolved? (optional)" htmlFor="rrp-res"><textarea id="rrp-res" rows={3} maxLength={500} value={note} onChange={e => { S.setErr(''); setNote(e.target.value); }} data-rc-autofocus /></Field>
        <Err text={S.err} />
      </form>}
    </Sheet>
  );
}

// A manager declines an expense and says why. The person sees the reason.
export function DeclineSheet({ row, onClose, snack }) {
  const [note, setNote] = useState('');
  const S = useSave(onClose, snack);
  const id = row ? row.id : '';
  useEffect(() => { setNote(''); S.setErr(''); }, [id]);
  const save = () => S.run(() => R().setExpense(row.id, 'declined', note), 'Declined.');
  return (
    <Sheet open={!!row} title="Decline this expense" sub={row ? money(row.amount) + ', ' + (row.what || '') + (row.date ? ', ' + fmt(row.date) : '') : ''} onClose={onClose} className="rrp-layer"
      footer={<Foot onClose={onClose} busy={S.busy} label="Decline" onSave={save} />}>
      {row && <form className="rc-form rrp-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rrp-form="decline">
        <Field label="Why is it declined? They’ll see this." htmlFor="rrp-why"><textarea id="rrp-why" rows={3} maxLength={500} value={note} onChange={e => { S.setErr(''); setNote(e.target.value); }} data-rc-autofocus /></Field>
        <Err text={S.err} />
      </form>}
    </Sheet>
  );
}
