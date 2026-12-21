// The snackbar: one short message at a time, at the bottom, with an optional action ("Undo", "Retry").
//   hhSnack(msg, { kind: 'ok' | 'error' | 'info', action, onAction, ms, close }) -> { dismiss() }
// Same call and same look as js/m3.js (its class names and css/m3.css), drawn here with motion. hhToast (js/ui.js) and
// pwShowToast (js/app.js) already come through hhSnack, so every message in the app uses this one.
import React, { useEffect, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { createStore, useStore, icon, call, SPRING } from './store.js';

const snacks = createStore(null);
let seq = 0;

export function snack(msg, opts) {
  opts = opts || {};
  const kind = opts.kind || 'ok', id = ++seq;
  const cur = snacks.get(); if (cur) cur.done = true;
  const item = { id, kind, text: String(msg == null ? '' : msg).replace(/^✓\s*/, ''), action: opts.action, onAction: opts.onAction,
    close: !!(opts.close || kind === 'error' || opts.action), ms: opts.ms || (opts.action ? 7000 : kind === 'error' ? 8000 : 4000), done: false };
  const api = { dismiss() { if (item.done) return; item.done = true; if (snacks.get() === item) snacks.set(null); } };
  item.api = api;
  snacks.set(item);
  return api;
}

function Snack({ item }) {
  const timer = useRef(0);
  const arm = () => { clearTimeout(timer.current); timer.current = setTimeout(() => item.api.dismiss(), item.ms); };
  const hold = () => clearTimeout(timer.current);
  useEffect(() => { arm(); return hold; }, [item.id]);
  const ic = item.kind === 'error' ? 'alert-triangle' : item.kind === 'info' ? 'info' : 'check-circle';
  return (
    <m.div layout className={'m3-snack is-' + item.kind} data-hq-snack={item.kind} onMouseEnter={hold} onMouseLeave={arm} onFocus={hold}
      initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, transition: { duration: 0.15 } }} transition={SPRING}>
      <span className="m3-snack-ic" dangerouslySetInnerHTML={{ __html: icon(ic, 22) }} />
      <span className="m3-snack-t">{item.text}</span>
      {item.action && <button type="button" className="m3-snack-a" onClick={() => { item.api.dismiss(); if (item.onAction) call(item.onAction); }}>{item.action}</button>}
      {item.close && <button type="button" className="m3-snack-x" aria-label="Dismiss" onClick={() => item.api.dismiss()} dangerouslySetInnerHTML={{ __html: icon('x', 20) }} />}
    </m.div>
  );
}

export function Toasts() {
  const item = useStore(snacks);
  return (
    <div className="m3-snack-host" role="status" aria-live="polite">
      <AnimatePresence mode="wait">{item && <Snack key={item.id} item={item} />}</AnimatePresence>
    </div>
  );
}
