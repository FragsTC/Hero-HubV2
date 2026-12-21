// Form pieces every Boards sheet uses: one main button that runs the save, shows what went wrong and closes when it
// worked. Sheets are src/checks/Sheet.jsx (from the bottom on phones, from the right on laptops).
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Sheet } from '../checks/Sheet.jsx';
import { Button } from '../home/ui/index.jsx';

const FADE = { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.15 } };

export function Err({ text }) {
  return <AnimatePresence initial={false}>{text ? <m.p key={text} className="rc-err" role="alert" {...FADE}>{text}</m.p> : null}</AnimatePresence>;
}

// run() resolves an error string ('' or nothing means it worked) or throws.
export function FormSheet({ open, title, sub, ok, run, onClose, left, danger, wide, children, name, okBusy = 'Saving…' }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { if (open) { setBusy(false); setErr(''); } }, [open]);
  async function go() {
    if (busy) return;
    setBusy(true); setErr('');
    let e = '';
    try { e = await run(); } catch (x) { e = (x && x.message) || 'Something went wrong. Try again.'; }
    setBusy(false);
    if (e) setErr(e); else onClose();
  }
  return (
    <Sheet open={open} title={title} sub={sub} onClose={onClose} wide={wide} className="rb-layer" label={title}
      footer={<div className="rb-foot"><Err text={err} />
        <div className="rc-acts">{left}<Button kind="ghost" onClick={onClose}>Cancel</Button>
          <button type="button" className={'rh-btn is-primary' + (danger ? ' rb-danger' : '')} onClick={go} disabled={busy} data-rb-ok><span>{busy ? okBusy : ok}</span></button></div></div>}>
      <form className="rc-form rb-form" data-rb-form={name} onSubmit={e => { e.preventDefault(); go(); }}>{children}<button type="submit" hidden aria-hidden="true" tabIndex={-1} /></form>
    </Sheet>
  );
}

export function Field({ label, children, wide }) {
  return <label className={'rc-field' + (wide ? ' rb-wide' : '')}><span>{label}</span>{children}</label>;
}

// Radio chips (Due, Priority).
export function Chips({ name, items, value, onPick, label }) {
  return (
    <fieldset className="rb-chips"><legend>{label}</legend>
      <div className="rb-chiprow">{items.map(x => (
        <label key={x[0] || 'none'} className={'rb-chip' + (value === x[0] ? ' is-on' : '')}>
          <input type="radio" name={name} value={x[0]} checked={value === x[0]} onChange={() => onPick(x[0])} /><span>{x[1]}</span>
        </label>
      ))}</div>
    </fieldset>
  );
}

// A list of choices that each act at once (Change date, Change status).
export function Opts({ children }) { return <div className="rb-opts">{children}</div>; }
export function Opt({ onClick, on, children, data }) {
  return <m.button type="button" className={'rb-opt' + (on ? ' is-on' : '')} aria-pressed={on ? 'true' : undefined} onClick={onClick} whileTap={{ scale: 0.98 }} {...(data || {})}>{children}</m.button>;
}

export const confirmIt = (msg, o) => (typeof window.hqConfirm === 'function' ? window.hqConfirm(msg, o) : Promise.resolve(window.confirm(msg)));
