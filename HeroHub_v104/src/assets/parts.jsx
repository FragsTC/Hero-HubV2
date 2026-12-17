// Small parts the Equipment page and its sheets share. Buttons and chips are 8px-radius rectangles (no pills);
// motion only marks something that happened (a row arriving, an error appearing), never loops, never blurs.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { closeDialog } from './dialogs.js';
import { errText, itemIcon, statusOf, plural } from './data.js';

export { Icon, Sheet, SPRING };
export const FADE = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } }, transition: SPRING };
// A sheet keeps drawing while it slides away, so it holds on to the last thing it showed.
export function useKeep(v) { const r = useRef(v); if (v) r.current = v; return r.current; }

export function Field({ label, hint, children, className, as }) {
  const Tag = as || 'label';
  return <Tag className={'rc-field' + (className ? ' ' + className : '')}><span>{label}{hint ? <em> · {hint}</em> : null}</span>{children}</Tag>;
}
export function Err({ text }) {
  return <AnimatePresence initial={false}>{text ? <m.p key={text} className="rc-err" role="alert" {...FADE}>{text}</m.p> : null}</AnimatePresence>;
}
export function Status({ s }) {
  const [tone, label] = statusOf(s);
  return <span className={'rx-st is-' + tone}><i />{label}</span>;
}
export function Tile({ item, size }) {
  const g = itemIcon(item);
  return <span className={'rx-tile is-' + g} aria-hidden="true"><Icon name={g} size={size || 20} /></span>;
}
// One choice out of a few, as a row of square buttons (role radio).
export function Seg({ label, value, options, onChange, name }) {
  return (
    <div className="rx-seg" role="radiogroup" aria-label={label} data-rx-seg={name}>
      {options.map(o => {
        const [v, text, dis] = Array.isArray(o) ? o : [o, o];
        const on = value === v;
        return <button key={v} type="button" role="radio" aria-checked={on} className={on ? 'is-on' : ''} disabled={!!dis} onClick={() => onChange(on && name === 'truck' ? '' : v)}>{text}</button>;
      })}
    </div>
  );
}
// Photos or files to send with a save. The chosen File objects are kept in state; nothing reads the input later.
export function PhotoPick({ files, onChange, label, need, accept, capture, multiple }) {
  const url = useMemo(() => { try { return files[0] && /^image\//.test(files[0].type || '') ? URL.createObjectURL(files[0]) : ''; } catch (e) { return ''; } }, [files]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return (
    <label className={'rx-photo' + (files.length ? ' has-file' : '')}>
      <input type="file" accept={accept || 'image/*'} multiple={!!multiple} {...(capture ? { capture: 'environment' } : {})}
        onChange={e => onChange(Array.from(e.target.files || []).slice(0, 6))} />
      {url ? <img src={url} alt="" /> : <Icon name={accept && !/^image/.test(accept) ? 'paperclip' : 'camera'} size={20} />}
      <span>{files.length ? (files.length === 1 ? files[0].name || 'Photo added' : plural(files.length, 'file') + ' added') : label}
        <small>{files.length ? 'Tap to change' : need ? 'Needed when something’s off' : 'Optional'}</small></span>
    </label>
  );
}

// A form in a sheet: one main button that runs the save, shows what went wrong, and closes when it worked.
export function FormSheet({ open, title, sub, ok, run, onDone, left, danger, wide, children, name, cancel, noFoot }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { if (open) { setBusy(false); setErr(''); } }, [open]);
  async function go() {
    if (busy) return;
    setBusy(true); setErr('');
    try { const res = await run(); setBusy(false); if (res !== false) (onDone || closeDialog)(res); }
    catch (e) { setBusy(false); setErr(errText(e)); }
  }
  return (
    <Sheet open={open} title={title} sub={sub} onClose={closeDialog} wide={wide} className="rx-layer" label={title}
      footer={noFoot ? null : <div className="rx-foot"><Err text={err} />
        <div className="rc-acts">{left}<button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>{cancel || 'Cancel'}</span></button>
          <m.button type="button" className={'rh-btn is-primary' + (danger ? ' rx-danger' : '')} onClick={go} disabled={busy} data-rx-ok whileTap={{ scale: 0.97 }} transition={SPRING}>
            <span>{busy ? 'Saving…' : ok}</span></m.button></div></div>}>
      <form className="rx-form" data-rx-dialog={name} onSubmit={e => { e.preventDefault(); go(); }}>{children}<button type="submit" hidden aria-hidden="true" tabIndex={-1} /></form>
    </Sheet>
  );
}
// A sheet that only shows things, with one Close button.
export function InfoSheet({ open, title, sub, children, name, foot, wide }) {
  return (
    <Sheet open={open} title={title} sub={sub} onClose={closeDialog} wide={wide} className="rx-layer" label={title}
      footer={<div className="rx-foot"><div className="rc-acts">{foot}<button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Close</span></button></div></div>}>
      <div className="rx-form" data-rx-dialog={name}>{children}</div>
    </Sheet>
  );
}
export function Empty({ icon, title, sub, children }) {
  return <div className="rx-empty"><Icon name={icon || 'tool'} size={24} /><b>{title}</b>{sub && <small>{sub}</small>}{children}</div>;
}
