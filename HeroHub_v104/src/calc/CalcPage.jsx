// Commercial & Drone Quote around the calculator. The calculator (its own app, its own prices) fills the frame;
// this draws Hero HQ's parts: the phone header, Full screen and New tab, the opening cover, the "couldn't open" card,
// Exit full screen and the demo card. Motion only when something changes: the cover fading off, the card arriving.
import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SOFT, SPRING } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { PageHero } from '../lib/PageHero.jsx';

let version = 0;
function useVersion() {
  return useSyncExternalStore(fn => {
    const on = () => { version++; fn(); };
    document.addEventListener('hq:calc-changed', on);
    return () => document.removeEventListener('hq:calc-changed', on);
  }, () => version);
}
const C = () => window.hqCalc;
function snap() {
  const c = C();
  if (c) return c.state();
  return { phase: 'loading', msg: 'Opening the calculator\u2026', why: '', demo: !!window.HQDemo, full: false };
}

// The legacy icons for these two buttons are drawn inline in index.html (no hhIcon names exist for them).
function FullIcon({ exit }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={exit ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
    </svg>
  );
}
function TabIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: 0.15 } }, transition: { duration: 0.25 } };
const rise = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.15 } }, transition: SOFT };

function Actions({ S }) {
  if (S.demo) return null;
  return (
    <>
      <m.button type="button" className="btn-secondary hq-calc-act rcalc-act" data-rcalc="full" aria-label="Full screen" whileTap={{ scale: 0.96 }} transition={SPRING} onClick={() => C() && C().full(true)}>
        <FullIcon /><span>Full screen</span>
      </m.button>
      <m.button type="button" className="btn-secondary hq-calc-act rcalc-act" data-rcalc="newtab" aria-label="Open in new tab" whileTap={{ scale: 0.96 }} transition={SPRING} onClick={() => C() && C().newTab()}>
        <TabIcon /><span>New tab</span>
      </m.button>
    </>
  );
}

function Overlay({ S }) {
  const exitRef = useRef(null), wasFull = useRef(S.full);
  // Moving into full screen puts the focus on Exit; leaving it puts it back on Full screen.
  useEffect(() => {
    if (S.full === wasFull.current) return;
    wasFull.current = S.full;
    const t = S.full ? exitRef.current : document.querySelector('[data-rcalc="full"]');
    if (t) t.focus();
  }, [S.full]);
  if (S.demo) {
    return (
      <m.div className="rcalc-demo" data-rcalc-demo {...rise}>
        <span className="rcalc-demo-ic"><Icon name="building-skyscraper" size={22} /></span>
        <h3>The pricing calculator isn{'\u2019'}t part of the demo</h3>
        <p>It runs as its own app with its own sign-in. Everything else in Hero HQ is open to try.</p>
      </m.div>
    );
  }
  return (
    <>
      <AnimatePresence>
        {S.phase === 'loading' && (
          <m.div key="cover" className="rcalc-cover" data-rcalc-cover role="status" {...fade}>
            <span className="rcalc-dots" aria-hidden="true"><i /><i /><i /></span>
            <span data-rcalc-msg>{S.msg}</span>
          </m.div>
        )}
        {S.phase === 'failed' && (
          <m.div key="fail" className="rcalc-fail" data-rcalc-fail role="alert" {...fade}>
            <m.div className="rcalc-fail-card" {...rise}>
              <span className="rcalc-fail-ic"><Icon name="alert-triangle" size={22} /></span>
              <strong>Couldn{'\u2019'}t open the calculator here</strong>
              <span data-rcalc-why>{S.why}</span>
              <div className="rcalc-fail-acts">
                <m.button type="button" className="rcalc-btn is-primary" whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => C() && C().retry()}>
                  <Icon name="refresh" size={16} /><span>Try again</span>
                </m.button>
                <m.button type="button" className="rcalc-btn" whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => C() && C().newTab()}>
                  <TabIcon /><span>Open in new tab</span>
                </m.button>
              </div>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {S.full && (
          <m.button key="exit" ref={exitRef} type="button" className="rcalc-exit" data-rcalc="exit"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }} transition={SOFT}
            onClick={() => C() && C().full(false)}>
            <FullIcon exit /><span>Exit full screen</span>
          </m.button>
        )}
      </AnimatePresence>
    </>
  );
}

export function CalcPage({ open, wrap, bar }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  const S = snap();
  // The frame fills the rest of the screen below the header: measure again once the header is drawn or goes.
  useLayoutEffect(() => { if (open && C() && C().fit) C().fit(); }, [open, phone, S.demo]);
  const pick = what => { if (what === 'full') C() && C().full(true); else if (what === 'newtab') C() && C().newTab(); };
  const hero = phone && !S.demo ? {
    icon: 'building-skyscraper', title: 'Commercial Quote', sub: 'Saved quotes and the 3D drone measure', label: 'Commercial & Drone Quote', cls: 'hq-calc-pgh',
    body: '<div class="pgh-chips"><button type="button" class="pgh-chip rcalc-chip" data-ph="full">Full screen</button>' +
      '<button type="button" class="pgh-chip rcalc-chip" data-ph="newtab">Open in new tab</button></div>'
  } : phone ? { icon: 'building-skyscraper', title: 'Commercial Quote', sub: 'Saved quotes and the 3D drone measure', label: 'Commercial & Drone Quote', cls: 'hq-calc-pgh' } : null;
  return (
    <>
      {hero && <PageHero o={hero} onPick={pick} className="rcalc-hero" />}
      {bar && createPortal(<Actions S={S} />, bar)}
      {wrap && createPortal(<div className="rcalc-layer" data-rcalc-layer><Overlay S={S} /></div>, wrap)}
    </>
  );
}
