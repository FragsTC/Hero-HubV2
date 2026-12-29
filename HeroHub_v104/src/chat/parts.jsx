// Small shared pieces: a person's circle, an icon button, a popover, a photo that waits for its link.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { KIT } from '../lib/motion-kit.jsx';
import { colorOf, initials, media } from './data.js';

export function Face({ name, on, className }) {
  return <span className={'cht-av' + (on ? ' is-on' : '') + (className ? ' ' + className : '')} style={{ '--c': colorOf(name) }} aria-hidden="true">{initials(name)}</span>;
}
export const IconBtn = ({ icon, label, size = 20, className, children, ...rest }) => (
  <button type="button" className={'cht-ib' + (className ? ' ' + className : '')} aria-label={label} title={label} {...rest}><Icon name={icon} size={size} />{children}</button>
);

// Signed links are fetched together and kept by js/chat-media.js; this waits for one.
export function useUrl(att) {
  const [, again] = useState(0), url = media().url(att), path = att && att.path;
  useEffect(() => {
    if (!att || url || !path) return undefined;
    let on = true; media().signed([path]).then(() => { if (on) again(n => n + 1); });
    return () => { on = false; };
  }, [path, !!url]);
  return url;
}

export const rectOf = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, el }; };
// A popover under (or over) what opened it. Arrow keys move through its buttons; Escape, Tab out and a tap elsewhere close it.
export function Pop({ at, onClose, label, role = 'dialog', className, align = 'right', children }) {
  const box = useRef(null), [pos, setPos] = useState({ left: -9999, top: 0 });
  useLayoutEffect(() => {
    const el = box.current, w = el.offsetWidth, h = el.offsetHeight, W = window.innerWidth, H = window.innerHeight;
    let top = at.bottom + 6; if (top + h > H - 8) top = at.top - h - 6;
    const left = align === 'right' ? at.right - w : at.left;
    setPos({ left: Math.max(8, Math.min(left, W - w - 8)), top: Math.max(8, Math.min(top, H - h - 8)) });
    const f = el.querySelector('button'); if (f) f.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const back = () => { const b = at.el; onClose(); if (b && b.isConnected && b.focus) b.focus({ preventScroll: true }); };
    const out = e => { if (box.current && !box.current.contains(e.target) && !(at.el && at.el.tagName === 'BUTTON' && at.el.contains(e.target))) onClose(); };
    const key = e => {
      const b = Array.from(box.current.querySelectorAll('button')), i = b.indexOf(document.activeElement), n = b.length;
      const go = d => { e.preventDefault(); if (n) b[(d + n) % n].focus(); };
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === 'Home') go(0); else if (e.key === 'End') go(n - 1);
      else if (e.key === 'Tab') onClose();
    };
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true); window.addEventListener('resize', onClose);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', onClose); };
  }, [at]);
  return createPortal(
    <m.div ref={box} className={'cht-pop' + (className ? ' ' + className : '')} role={role} aria-label={label} style={pos} data-no-tc
      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={KIT.press}>{children}</m.div>, document.body);
}
