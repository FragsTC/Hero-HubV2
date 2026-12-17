// The one "Are you sure?" for Hero HQ, in React with motion. It takes over window.hqConfirm once the shell starts,
// so every page (React or not) gets the same dialog:  hqConfirm(message, { title, ok, cancel, danger }) -> Promise<boolean>
// The first line or sentence of the message is the title when no title is given. A card in the middle of the screen,
// a sheet from the bottom on phones. Escape and the scrim cancel. Only transform and opacity move; no blur.
// The old dialog's class names (hq-dlg-scrim, hq-dlg, hq-dlg-ok, hq-dlg-no) stay on as hooks for js/hq-touch.js and the tests.
// The old dialog stays as window.hqConfirmLegacy and is used if this one cannot draw.
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';
import './confirm.css';

const DANGER = /\b(delete|remove|turn off|leave|archive|discard)\b/i;
const SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.9 };

// Same reading of the message as the old dialog, so no caller has to change.
export function parse(message, o) {
  o = o || {};
  const msg = String(message == null ? '' : message);
  let title = o.title, body = msg;
  if (!title) {
    const parts = msg.split(/\n\s*\n/); title = parts.shift(); body = parts.join('\n\n');
    const s = /^(.{8,120}?[?.!])\s+([\s\S]+)$/.exec(title);
    if (s) { title = s[1]; body = s[2] + (body ? '\n\n' + body : ''); }
  } else if (body === title) body = '';
  const danger = o.danger != null ? !!o.danger : DANGER.test(title);
  const ok = o.ok || (danger ? (title.match(DANGER) || ['OK'])[0].replace(/^./, c => c.toUpperCase()) : 'OK');
  return { title, body, danger, ok, cancel: o.cancel || 'Cancel' };
}

let queue = [], listeners = new Set(), seq = 0;
const emit = () => listeners.forEach(f => f());
const subscribe = f => { listeners.add(f); return () => listeners.delete(f); };
const current = () => queue[0] || null;
function settle(id, v) {
  const q = queue.find(x => x.id === id); if (!q) return;
  queue = queue.filter(x => x.id !== id); emit(); q.resolve(v);
}

function Host() {
  const ask = useSyncExternalStore(subscribe, current);
  const okRef = useRef(null), noRef = useRef(null), box = useRef(null);
  const id = ask ? ask.id : 0;
  useEffect(() => {
    if (!ask) return undefined;
    const back = document.activeElement;
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); settle(ask.id, false); }
      else if (e.key === 'Tab' && box.current) {
        const f = box.current.querySelectorAll('button'), a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        else if (!box.current.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
      }
    };
    // On window, capturing: ahead of any open sheet's own Escape handling.
    window.addEventListener('keydown', key, true);
    // Danger: focus Cancel so Enter never deletes by accident.
    const t = setTimeout(() => { const el = ask.danger ? noRef.current : okRef.current; if (el) try { el.focus({ preventScroll: true }); } catch (e) { /* fine */ } }, 30);
    return () => {
      clearTimeout(t); window.removeEventListener('keydown', key, true);
      if (back && back.focus && back.isConnected) try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    };
  }, [id]);
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {ask && (
            <div className="rh hqc hq-dlg-scrim" key={ask.id} data-no-tc data-hq-confirm>
              <m.div className="hqc-scrim" onClick={() => settle(ask.id, false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} />
              <m.section ref={box} className={'hqc-box hq-dlg' + (ask.danger ? ' is-danger' : '')} role="alertdialog" aria-modal="true" aria-labelledby="hqc-t" aria-describedby={ask.body ? 'hqc-p' : undefined}
                initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 8, transition: { duration: 0.12 } }} transition={SPRING}>
                <h2 id="hqc-t">{ask.title}</h2>
                {ask.body && <p id="hqc-p">{ask.body}</p>}
                <footer>
                  <button ref={noRef} type="button" className="hqc-btn hq-dlg-no" onClick={() => settle(ask.id, false)} data-hq-confirm-no>{ask.cancel}</button>
                  <button ref={okRef} type="button" className="hqc-btn is-ok hq-dlg-ok" onClick={() => settle(ask.id, true)} data-hq-confirm-ok>{ask.ok}</button>
                </footer>
              </m.section>
            </div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </LazyMotion>
  );
}

let mounted = false;
function mount() {
  if (mounted) return;
  const el = document.createElement('div'); el.id = 'hq-confirm-root';
  document.body.appendChild(el);
  createRoot(el).render(<Host />);
  mounted = true;
}

export function confirm(message, o) {
  return new Promise(resolve => {
    queue = queue.concat([Object.assign({ id: ++seq, resolve }, parse(message, o))]);
    emit();
  });
}

// Replaces window.hqConfirm. Any failure to draw falls back to the old dialog. js/hq-ui.js can run after the shell
// starts and put its own hqConfirm back, so this takes the name once more when the page has finished loading.
// After that a later assignment (a test stub, say) is left alone.
export function startConfirm() {
  const install = () => {
    const legacy = window.hqConfirm;
    if (legacy && legacy.react) return;
    const fn = function (message, o) {
      try { mount(); return confirm(message, o); }
      catch (e) { console.warn('Hero HQ: the confirm dialog could not draw; using the old one', e); return typeof legacy === 'function' ? legacy(message, o) : Promise.resolve(window.confirm(String(message))); }
    };
    fn.react = true;
    if (typeof legacy === 'function') window.hqConfirmLegacy = legacy;
    window.hqConfirm = fn;
  };
  install();
  if (document.readyState !== 'complete') window.addEventListener('load', install, { once: true });
}
