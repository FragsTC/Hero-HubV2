// Small parts the rooms share.
import React, { useEffect, useRef } from 'react';
import * as m from 'motion/react-m';
import { KIT } from '../../lib/motion-kit.jsx';

export const VH = 730;
const pc = (v, t) => (v / t * 100).toFixed(3) + '%';
export const X = v => pc(v, 1280), Y = v => pc(v, VH);
// A box on the picture, in its own units (1280 across, 730 down).
export const box = (x, y, w, h) => ({ left: X(x), top: Y(y), width: X(w), height: Y(h) });
// The same box as a cut-out, for showing one part of a second picture over the first.
export const cut = (x, y, w, h) => ({ clipPath: 'inset(' + Y(y) + ' ' + X(1280 - x - w) + ' ' + Y(VH - y - h) + ' ' + X(x) + ')' });

export function Over({ src, at, style }) { return <img className="sf-pic sf-over" src={src} alt="" style={{ ...cut(...at), ...style }} />; }
export function Chev({ back }) {
  return <svg className="sf-chev" viewBox="0 0 16 16" aria-hidden="true"><path d={back ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function Pager({ page, pages, set, back, next, style, label }) {
  if (pages < 2) return null;
  return (
    <span className={'sf-pager' + (label ? ' is-long' : '')} style={style}>
      <button type="button" className="sf-ib" aria-label={back} disabled={page <= 0} onClick={() => set(page - 1)}><Chev back /></button>
      {label && <span>{label}</span>}
      <button type="button" className="sf-ib" aria-label={next} disabled={page >= pages - 1} onClick={() => set(page + 1)}><Chev /></button>
    </span>
  );
}

// A sheet of paper held up in front of the room. Escape or a click beside it puts it down; focus stays on it and goes
// back to what opened it.
export function Paper({ title, sub, onClose, children, actions, note, tone }) {
  const ref = useRef(null);
  useEffect(() => {
    const was = document.activeElement, el = ref.current;
    if (el) el.focus({ preventScroll: true });
    return () => { if (was && was.isConnected && was.focus) was.focus({ preventScroll: true }); };
  }, []);
  // A button that turns off once pressed drops the focus out of the sheet; Escape still has to close it.
  const shut = useRef(onClose); shut.current = onClose;
  useEffect(() => {
    const k = e => { if (e.key === 'Escape' && ref.current && !ref.current.contains(document.activeElement)) { e.stopPropagation(); shut.current(); } };
    document.addEventListener('keydown', k, true); return () => document.removeEventListener('keydown', k, true);
  }, []);
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const f = [...ref.current.querySelectorAll('button:not(:disabled), a[href]')]; if (!f.length) return;
    const a = document.activeElement, last = f[f.length - 1];
    if (e.shiftKey && (a === f[0] || a === ref.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); f[0].focus(); }
  };
  return (
    <div className="sf-hold" onKeyDown={key}>
      <m.button type="button" className="sf-dim" tabIndex={-1} aria-label="Close" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: KIT.scrim.open }} />
      <m.div ref={ref} className="sf-paper" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} data-sf-paper initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: KIT.move }}>
        <h3>{title}</h3>
        {sub && <p className="sf-paper-sub">{sub}</p>}
        {children && <div className="sf-paper-b">{children}</div>}
        {note && <p className={'sf-paper-note is-' + (tone || 'pri')}>{note}</p>}
        <div className="sf-paper-acts">{actions}<button type="button" className="sf-btn is-quiet" onClick={onClose}>Close</button></div>
      </m.div>
    </div>
  );
}
