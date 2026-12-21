// A short task in a sheet: from the bottom on a phone, from the right on a laptop (DESIGN.md: "short tasks open in a
// BottomSheet, a side sheet on desktop"). Only transform and opacity move, no blur. Escape, the scrim and Cancel all
// close it. Focus goes into the sheet when it opens and back where it was when it closes.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { useMedia } from './useMedia.js';
import { KIT, useKit } from '../lib/motion-kit.jsx';

const SLIDE = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 };
// Sheets can stack (a checklist editor over the inspection form): only the top one answers Escape.
const stack = [];

export function Sheet({ open, title, sub, onClose, children, footer, label, wide, className }) {
  const phone = useMedia('(max-width: 1023px)');
  const kit = useKit();   // only pages inside <MotionKit> (the Checks trial); every other page keeps its motion
  const box = useRef(null), back = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    back.current = document.activeElement;
    const me = {}; stack.push(me);
    const k = e => { if (e.key === 'Escape' && stack[stack.length - 1] === me) { e.stopImmediatePropagation(); onClose(); } };
    document.addEventListener('keydown', k, true);
    const t = setTimeout(() => {
      const el = box.current && (box.current.querySelector('[data-rc-autofocus]') || box.current.querySelector('h2'));
      if (el) try { el.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
    }, 60);
    document.documentElement.classList.add('rc-sheet-open');
    return () => {
      clearTimeout(t); document.removeEventListener('keydown', k, true);
      const at = stack.indexOf(me); if (at >= 0) stack.splice(at, 1);
      if (!stack.length) document.documentElement.classList.remove('rc-sheet-open');
      const b = back.current; if (b && b.focus && b.isConnected) try { b.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    };
  }, [open]);
  const from = phone ? { y: '100%' } : { x: '100%' };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={'rh rc-layer' + (phone ? ' is-phone' : ' is-side') + (wide ? ' is-wide' : '') + (className ? ' ' + className : '')} data-no-tc key="layer">
          <m.div className="rc-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: kit ? KIT.scrim.close : { duration: 0.18 } }} transition={kit ? KIT.scrim.open : { duration: 0.18 }} />
          <m.section ref={box} className="rc-sheet" role="dialog" aria-modal="true" aria-label={label || title}
            initial={from} animate={{ x: 0, y: 0 }} exit={Object.assign({ transition: kit ? KIT.sheet.close : { duration: 0.18, ease: 'easeIn' } }, from)} transition={kit ? KIT.sheet.open : SLIDE}>
            {phone && <span className="rc-grab" aria-hidden="true" />}
            <header className="rc-sheet-head">
              <h2 tabIndex={-1}>{title}{sub ? <small className="rc-sheet-sub">{sub}</small> : null}</h2>
              <button type="button" className="rc-x" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
            </header>
            <div className="rc-sheet-body">{children}</div>
            {footer && <footer className="rc-sheet-foot">{footer}</footer>}
          </m.section>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
