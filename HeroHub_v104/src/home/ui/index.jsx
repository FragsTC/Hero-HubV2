// The small set of parts every Home widget is built from. Motion rules for all of them:
//  - only transform, opacity and SVG stroke are animated, except the short height change when a row opens;
//  - springs, not timed eases, so a tap that interrupts an animation picks up from where it was;
//  - people who ask their phone for less motion get the end state straight away (MotionConfig in Home.jsx
//    handles transforms; the height and number animations check useReducedMotion themselves).
import React, { useEffect, useRef } from 'react';
import { AnimatePresence, useReducedMotion, useSpring } from 'motion/react';
import * as m from 'motion/react-m';
import { KEEP, useSizes } from '../sizes.jsx';

export const SPRING = KIT.move;
export const SOFT = KIT.settle;

export function Icon({ name, size = 20, className }) {
  const html = typeof window.hhIcon === 'function' ? window.hhIcon(name, size) : '';
  return <span className={'rh-ic' + (className ? ' ' + className : '')} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}

const cardIn = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: SOFT } };
// One bento card. `area` names it: that sets where it sits, and which size (S / M / L) the person chose for it.
// While Home is being edited, the header shows the three sizes (the highlight slides between them) and Hide.
export function Card({ area, title, icon, count, tone, note, action, children, className, label }) {
  const { size, setSize, hide, edit } = useSizes();
  const sz = size(area);
  return (
    <m.section layout="position" className={'rh-card rh-a-' + area + ' rh-s-' + sz + (tone ? ' is-' + tone : '') + (className ? ' ' + className : '')} variants={cardIn}
      transition={SPRING} aria-label={label || title} data-rh-card={area} data-rh-size={sz}>
      <span className="rh-card-tex" aria-hidden="true" />
      {/* Sweeps across once when the card changes size or its count changes; never on a loop. */}
      <m.span key={sz + ':' + (count || 0)} className="rh-card-flash" aria-hidden="true" initial={{ opacity: 0.55, x: '-40%' }} animate={{ opacity: 0, x: '60%' }} transition={{ duration: 0.7, ease: 'easeOut' }} />
      <header className="rh-card-head">
        <div className="rh-card-title">
          {icon && <Icon name={icon} size={20} />}
          <h2>{title}</h2>
          <AnimatePresence initial={false}>
            {count > 0 && <m.span key="n" className="rh-count" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={SPRING}>{count}</m.span>}
          </AnimatePresence>
        </div>
        {edit ? <div className="rh-edit"><Pills id={'size-' + area} label={'Size of ' + (label || title)} value={sz} onChange={s => setSize(area, s)} options={[{ id: 's', label: 'S' }, { id: 'm', label: 'M' }, { id: 'l', label: 'L' }]} />
          {KEEP.indexOf(area) < 0 && <HideButton name={label || title} onClick={() => hide(area)} />}</div> : action}
      </header>
      {note && <p className="rh-card-note">{note}</p>}
      {children}
    </m.section>
  );
}
// Takes a card off Home. It goes to the Hidden list at the top, and so does the keyboard's place.
export function HideButton({ name, onClick }) {
  const press = () => { onClick(); requestAnimationFrame(() => { const b = document.querySelector('[data-rh-hidden] button:last-child'); if (b) b.focus({ preventScroll: true }); }); };
  return <button type="button" className="rh-hide" onClick={press} aria-label={'Hide ' + name} data-rh-hide><Icon name="eye-off" size={16} /><span>Hide</span></button>;
}
export function LinkButton({ children, onClick, icon }) {
  return <button type="button" className="rh-link" onClick={onClick}>{children}<Icon name={icon || 'chevron-right'} size={16} /></button>;
}
export function Button({ children, onClick, kind = 'primary', busy, icon, label }) {
  return (
    <m.button type="button" className={'rh-btn is-' + kind} onClick={onClick} disabled={busy} aria-label={label} whileTap={{ scale: 0.97 }} transition={KIT.press}>
      {icon && <Icon name={icon} size={15} />}<span>{children}</span>{kind === 'link' && <Icon name="chevron-right" size={15} />}
    </m.button>
  );
}

// A progress ring. Past 100% it closes and turns green: over goal is good news.
export function Ring({ value, max, size = 112, stroke = 10, color, children, label }) {
  const pct = max > 0 ? value / max : 0, over = pct >= 1;
  const r = (size - stroke) / 2;
  return (
    <div className={'rh-ring' + (over ? ' is-over' : '')} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="rh-ring-track" />
        <m.circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="rh-ring-fill"
          style={color && !over ? { stroke: color } : undefined} transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
          initial={{ pathLength: 0 }} animate={{ pathLength: Math.max(0.001, Math.min(1, pct)) }} transition={{ type: 'spring', stiffness: 60, damping: 18 }} />
      </svg>
      <div className="rh-ring-mid">{children}</div>
    </div>
  );
}

// A number that counts to its value instead of jumping. It writes straight to the DOM, so nothing re-renders per frame.
export function Ticker({ value, format, className }) {
  const ref = useRef(null), reduce = useReducedMotion();
  const fmt = format || (n => Math.round(n).toLocaleString('en-US'));
  const spring = useSpring(0, { stiffness: 90, damping: 22 });
  useEffect(() => spring.on('change', v => { if (ref.current) ref.current.textContent = fmt(v); }), [spring]);
  useEffect(() => { if (reduce) { spring.jump(value); if (ref.current) ref.current.textContent = fmt(value); } else spring.set(value); }, [value, reduce]);
  return <span ref={ref} className={className} aria-label={fmt(value)}>{fmt(reduce ? value : 0)}</span>;
}

// Segmented choice. The highlight is one element that slides between the options (a shared layoutId).
export { HaloToggleGroup, HaloToggleGroup as Pills } from './HaloToggleGroup.jsx';
import { HaloToggleGroup as Pills } from './HaloToggleGroup.jsx';
import { KIT } from '../../lib/motion-kit.jsx';

// The part of a row that opens underneath it.
// It fades and settles in (opacity and transform); the rows below slide down by their own layout transform, so no
// height is animated.
export function Reveal({ open, children }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div className="rh-reveal" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
          <div className="rh-reveal-in">{children}</div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function Row({ id, open, onToggle, lead, title, meta, end, tone, children }) {
  return (
    <m.li className={'rh-row' + (open ? ' is-open' : '') + (tone ? ' is-' + tone : '')} layout="position" transition={SPRING}
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }} data-rh-row={id}>
      <button type="button" className="rh-row-top" onClick={onToggle} aria-expanded={children ? !!open : undefined}>
        {lead}
        <span className="rh-row-text"><b>{title}</b>{meta && <small>{meta}</small>}</span>
        {end}
        {children && <m.span className="rh-row-caret" animate={{ rotate: open ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span>}
      </button>
      {children && <Reveal open={open}>{children}</Reveal>}
    </m.li>
  );
}
export function Chip({ children, tone, color }) {
  return <span className={'rh-chip' + (tone ? ' is-' + tone : '')} style={color ? { '--rh-chip': color } : undefined}>{children}</span>;
}
export function Avatar({ name }) {
  const s = String(name || '').trim().split(/\s+/).map(p => p.charAt(0)).join('').slice(0, 2).toUpperCase() || '?';
  return <span className="rh-avatar" aria-hidden="true">{s}</span>;
}
// What a card says when it has nothing to list.
export function Calm({ children, sub }) {
  return <div className="rh-calm"><Icon name="check-circle" size={22} /><div><b>{children}</b>{sub && <small>{sub}</small>}</div></div>;
}
// First load, before there is anything to show (not even a copy kept on the device).
export function Loading({ rows = 3 }) {
  return <div className="rh-loading" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <span key={i} style={{ width: (88 - i * 14) + '%' }} />)}</div>;
}
// Shown under a card's content when the last refresh failed and the card is showing what it had.
export function Stale({ state }) {
  if (!state || !state.error) return null;
  const when = state.at ? new Date(state.at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  return <p className="rh-stale"><Icon name="info" size={14} />{state.at ? 'Showing what this device had ' + when + '.' : 'Couldn\u2019t load. Check your signal.'}</p>;
}
