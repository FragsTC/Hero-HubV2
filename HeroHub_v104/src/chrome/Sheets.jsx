// hhSheet(opts): one panel for forms and details, from the bottom on a phone and from the right on a laptop. Same call
// as js/m3.js, drawn on the shared React sheet (src/checks/Sheet.jsx), so legacy pages get the same sheet as React ones.
//   opts: { title, body (html string or element), actions: [{ label, kind: 'filled'|'outlined'|'danger'|'text',
//           run(sheet) -> false keeps it open, or a promise }], onClose, wide }
//   returns { el, body, close(), setBusy(on), cancelled } straight away: the body is in the page when it returns.
import React from 'react';
import { flushSync } from 'react-dom';
import { Sheet } from '../checks/Sheet.jsx';
import { createStore, useStore, call } from './store.js';

const sheets = createStore([]);
let seq = 0;
const KIND = { filled: 'is-primary', outlined: 'is-ghost', text: 'is-ghost', danger: 'is-ghost is-danger' };
const isCancel = a => !!(a && (a.cancel || /^(cancel|close|not now)$/i.test(String(a.label || '').trim())));

function patch(id, p) { sheets.set(list => list.map(s => (s.id === id ? Object.assign({}, s, p) : s))); }

export function openSheet(opts) {
  opts = opts || {};
  const id = ++seq;
  let closed = false;
  const api = { el: null, body: null, cancelled: false, close, setBusy };
  const entry = { id, open: true, busy: false, title: opts.title || '', actions: opts.actions || [], wide: !!opts.wide, api, ref: null };
  function close() {
    if (closed) return; closed = true;
    if (sheets.get().some(s => s.id === id && s.busy)) api.cancelled = true;
    patch(id, { open: false });
    // Gone from the list once its slide out has finished.
    setTimeout(() => sheets.set(list => list.filter(s => s.id !== id)), 400);
    if (opts.onClose) call(opts.onClose);
  }
  function setBusy(on) { patch(id, { busy: !!on }); }
  entry.run = a => {
    if (closed) return;
    const cur = sheets.get().find(s => s.id === id);
    // Cancel mid-save just closes; the running save can't apply twice.
    if (cur && cur.busy) { if (isCancel(a)) close(); return; }
    const r = a.run ? call(() => a.run(api)) : undefined;
    if (r && typeof r.then === 'function') {
      setBusy(true);
      r.then(v => { if (closed) return; if (v !== false) close(); else setBusy(false); }, () => { if (!closed) setBusy(false); });
    } else if (r !== false) close();
  };
  entry.ref = el => { if (el && !api.body) { api.body = el; api.el = el.closest('.rc-sheet') || el; } };
  // Drawn now, so callers can fill and query api.body as soon as this returns.
  flushSync(() => sheets.set(list => list.concat([entry])));
  if (typeof opts.body === 'string') api.body.innerHTML = opts.body; else if (opts.body) api.body.appendChild(opts.body);
  return api;
}

function One({ s }) {
  const foot = s.actions.length ? (
    <div className="rc-acts rcs-acts">
      {s.actions.map((a, i) => {
        const cancel = isCancel(a);
        return <button key={i} type="button" className={'rh-btn ' + (KIND[a.kind || 'filled'] || 'is-primary')} data-cancel={cancel ? '' : undefined}
          disabled={s.busy && !cancel} onClick={() => s.run(a)}>{a.label}</button>;
      })}
    </div>
  ) : null;
  return (
    <Sheet open={s.open} title={s.title} onClose={s.api.close} footer={foot} wide={s.wide} className="rcs-legacy">
      <div ref={s.ref} className="rcs-body" data-hh-sheet={s.id} />
    </Sheet>
  );
}

export function Sheets() {
  const list = useStore(sheets);
  return <>{list.map(s => <One key={s.id} s={s} />)}</>;
}
