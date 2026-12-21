// The motion kit: one set of timings and moves for the things that open, close, arrive, leave and change.
//
// The numbers follow the Transitions.dev motion tokens (transitions.dev, by Jakub Antalik; free for commercial use,
// see CREDITS.md), rebuilt here with motion/react instead of pasting its CSS. Two house rules win where the two
// differ (DESIGN.md, Motion): only transform and opacity move, so its blur is left out, and nothing bounces.
//
// What it changes from the older page-by-page motion:
// - one easing for everything that moves (a quick start and a long, soft landing);
// - opening is slower than closing (a sheet takes 400ms to arrive and 250ms to leave), so a new thing has time to
//   be read and a dismissed thing gets out of the way;
// - small things move a small distance (4px for a row or a figure, 8px for a panel's content).
//
// Trial: on for the Checks page only. ?motion=old in the address puts the previous motion back on this device,
// ?motion=new turns the kit on again (src/lib/page-mode.js).
import React, { createContext, useContext, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { pageMode } from './page-mode.js';

export const motionMode = pageMode('motion', 'hq-motion-kit');

export const EASE = [0.22, 1, 0.36, 1];
// Seconds. The names are the Transitions.dev token names.
export const DUR = { stagger: 0.04, micro: 0.08, quick: 0.15, fast: 0.25, medium: 0.35, slow: 0.4 };

const tw = (duration, ease) => ({ type: 'tween', duration, ease: ease || EASE });

export const KIT = {
  // Drawer / sheet: in from its edge in 400ms, out in 250ms. The scrim fades with it, a little quicker.
  sheet: { open: tw(DUR.slow), close: tw(DUR.fast) },
  scrim: { open: tw(DUR.fast, 'easeOut'), close: tw(DUR.quick, 'easeOut') },
  // List row enter and exit: rises 4px in 250ms, leaves with a 150ms fade; the rows below close up in 200ms.
  row: {
    initial: { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0, transition: tw(DUR.fast) },
    exit: { opacity: 0, transition: tw(DUR.quick) },
    layout: tw(0.2)
  },
  // A folding group's rows: same move as a row, as one block.
  fold: {
    initial: { opacity: 0, y: -4 },
    animate: { opacity: 1, y: 0, transition: tw(DUR.fast) },
    exit: { opacity: 0, transition: tw(DUR.quick) }
  },
  // Page side-by-side: the next page's content comes in from 8px to the right in 250ms; the old one fades first.
  page: {
    initial: { opacity: 0, x: 8 },
    animate: { opacity: 1, x: 0, transition: tw(DUR.fast) },
    exit: { opacity: 0, transition: tw(DUR.micro, 'easeOut') }
  },
  // Skeleton reveal: loaded content fades in over 400ms.
  reveal: { initial: { opacity: 0 }, animate: { opacity: 1, transition: tw(DUR.slow, 'easeInOut') } },
  // Tabs sliding: the active mark slides to the picked tab in 250ms.
  tabs: tw(DUR.fast)
};

// Is the kit on for this part of the app? A page turns it on by wrapping itself in <MotionKit>.
const Ctx = createContext(false);
export const useKit = () => useContext(Ctx);
export function MotionKit({ children }) {
  return <Ctx.Provider value={motionMode.reactOn()}>{children}</Ctx.Provider>;
}

// Text states swap / number subtle change: when the text changes, the old one fades out as the new one comes in
// 4px from below (or from above when a figure went down). `n` is the figure behind the text, when there is one.
export function Swap({ text, n, className, ...rest }) {
  const kit = useKit();
  const last = useRef({ text, n, dir: 1 });
  if (last.current.text !== text) {
    const dir = typeof n === 'number' && typeof last.current.n === 'number' && n < last.current.n ? -1 : 1;
    last.current = { text, n, dir };
  }
  if (!kit) return <span className={className} {...rest}>{text}</span>;
  const dir = last.current.dir;
  return (
    <span className={(className ? className + ' ' : '') + 'mk-swap'} {...rest}>
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <m.span key={text} className="mk-swap-in" custom={dir} variants={SWAP} initial="from" animate="on" exit="to">{text}</m.span>
      </AnimatePresence>
    </span>
  );
}
const SWAP = {
  from: dir => ({ opacity: 0, y: 4 * dir }),
  on: { opacity: 1, y: 0, transition: tw(DUR.fast) },
  to: dir => ({ opacity: 0, y: -4 * dir, transition: tw(DUR.quick, 'easeInOut') })
};
