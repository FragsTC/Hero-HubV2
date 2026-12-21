// Small parts the Forms page and the customer view share: the app's icons as the legacy page drew them, the photo
// tiles (read-only, with labels) and the large photo view.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';

const EASE = [0.22, 1, 0.36, 1];
// The app's icons as the legacy page drew them (the svg sits straight in its parent's layout).
export function Ic({ n, s = 20 }) {
  const html = typeof window.hhIcon === 'function' ? window.hhIcon(n, s) : '';
  return <span className="rfm-i" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
// ---------- photos (read-only tiles, and the large view) ----------
export function Tiles({ list, onZoom }) {
  return (
    <ul className="fm-tiles">
      {list.map((p, i) => (
        <li key={i}>
          <button type="button" className="fm-tile" data-zoom={i} aria-label={'Show photo ' + (i + 1) + (p.label ? ': ' + p.label : '') + ' larger'} onClick={() => { if (p.url) onZoom({ url: p.url, label: p.label, i }); }}>
            {p.url ? <m.img src={p.url} alt="" decoding="async" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} /> : <span className="fm-ph-load">Photo {i + 1}</span>}
          </button>
          <span className="fm-tile-l">{p.label ? p.label : <span className="fx-muted">Photo {i + 1}</span>}</span>
        </li>
      ))}
    </ul>
  );
}
export function Zoom({ z, onClose }) {
  const btn = useRef(null);
  useEffect(() => {
    if (!z) return undefined;
    const prev = document.activeElement;
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', key, true);
    setTimeout(() => btn.current && btn.current.focus(), 0);
    return () => { document.removeEventListener('keydown', key, true); if (prev && prev.focus && prev.isConnected) try { prev.focus({ preventScroll: true }); } catch (e) { /* gone */ } };
  }, [z]);
  const stop = e => e.stopPropagation();
  return createPortal(
    <AnimatePresence>
      {z && (
        <m.div key="z" className="fm-zoom" role="dialog" aria-modal="true" aria-label={'Photo ' + (z.i + 1)} onClick={onClose} onTouchStart={stop} onTouchEnd={stop}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <button ref={btn} type="button" className="fm-zoom-x" aria-label="Close photo"><Ic n="x" s={26} /></button>
          <m.figure initial={{ scale: 0.96 }} animate={{ scale: 1 }} exit={{ scale: 0.98 }} transition={{ duration: 0.25, ease: EASE }}>
            <img src={z.url} alt={'Photo ' + (z.i + 1)} /><figcaption>{z.label || ('Photo ' + (z.i + 1))}</figcaption>
          </m.figure>
        </m.div>
      )}
    </AnimatePresence>, document.body);
}
