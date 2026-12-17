// "Are you sure" in React, in place of the legacy hqConfirm popup: a small card in the middle of the screen (a sheet
// from the bottom on phones). Escape and the scrim cancel; the confirm button has focus. Only transform and opacity
// move, no blur.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { SPRING } from '../home/ui/index.jsx';

export function Confirm({ ask, onCancel, onOk }) {
  const ok = useRef(null);
  useEffect(() => {
    if (!ask) return undefined;
    const back = document.activeElement;
    const k = e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } };
    document.addEventListener('keydown', k, true);
    const t = setTimeout(() => { if (ok.current) try { ok.current.focus({ preventScroll: true }); } catch (e) { /* fine */ } }, 40);
    return () => { clearTimeout(t); document.removeEventListener('keydown', k, true); if (back && back.focus && back.isConnected) try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } };
  }, [!!ask]);
  return createPortal(
    <AnimatePresence>
      {ask && (
        <div className="rh myr-ask" key="ask" data-no-tc>
          <m.div className="myr-ask-scrim" onClick={onCancel} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} />
          <m.section className="myr-ask-box" role="alertdialog" aria-modal="true" aria-labelledby="myr-ask-t" aria-describedby="myr-ask-msg"
            initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 8, transition: { duration: 0.12 } }} transition={SPRING}>
            <h2 id="myr-ask-t">Check this first</h2>
            <p id="myr-ask-msg" className="myr-ask-msg">{ask.msg}</p>
            <footer>
              <button type="button" className="rh-btn is-ghost" onClick={onCancel}><span>Cancel</span></button>
              <button ref={ok} type="button" className="rh-btn is-primary" onClick={onOk}><span>{ask.ok}</span></button>
            </footer>
          </m.section>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
