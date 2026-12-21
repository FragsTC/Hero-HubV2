// Parts the Time off page is built from. They sit on Home's kit (src/home/ui): the same one light card surface,
// buttons, HaloToggleGroup and icons, so the two pages read as one app. Nothing here animates on its own: motion
// only answers a tap (a sheet opening, a row leaving), and MotionConfig reducedMotion="user" covers it.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SOFT } from '../home/ui/index.jsx';

export function Card({ id, title, icon, count, aside, action, children, className, label }) {
  return (
    <m.section className={'rh-card rt-card' + (className ? ' ' + className : '')} data-rt-card={id} aria-label={label || title}
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
      <span className="rh-card-tex" aria-hidden="true" />
      {(title || action) && (
        <header className="rh-card-head">
          <div className="rh-card-title">
            {icon && <Icon name={icon} size={20} />}
            <h2>{title}</h2>
            {count > 0 && <span className="rh-count">{count > 99 ? '99+' : count}</span>}
            {aside && <span className="rt-aside">{aside}</span>}
          </div>
          {action}
        </header>
      )}
      {children}
    </m.section>
  );
}

// "8 used, 4 pending, 28 left": one thin track in three parts. Never moves on its own.
export function BalanceBar({ b }) {
  const left = Math.max(0, b.annual - b.used - b.pending), tot = Math.max(1, b.annual, b.used + b.pending + left);
  const seg = (n, c) => (n > 0 ? <i className={c} style={{ width: (n / tot) * 100 + '%' }} /> : null);
  return <div className="rt-bar" role="img" aria-label={b.used + ' used, ' + b.pending + ' pending, ' + left + ' left of ' + b.annual + ' hours'}>{seg(b.used, 'u')}{seg(b.pending, 'p')}{seg(left, 'a')}</div>;
}

export function DateTile({ dk, MON }) {
  const [, mo, d] = dk.split('-').map(Number);
  return <span className="rt-tile" aria-hidden="true"><small>{MON[mo - 1]}</small><b>{d}</b></span>;
}

export function Badge({ status, children }) {
  const tone = { approved: 'ok', sick: 'info', pending: 'warn', denied: 'bad', closed: 'mute' }[status] || 'mute';
  return <span className={'rt-badge is-' + tone}><i />{children}</span>;
}

export function Empty({ title, sub, icon = 'check-circle' }) {
  return <div className="rh-calm rt-empty"><Icon name={icon} size={22} /><div><b>{title}</b>{sub && <small>{sub}</small>}</div></div>;
}

// A dialog in the middle of a wide screen, a sheet from the bottom on a phone (timeoff.css). Esc, the X and a tap
// outside close it; Tab stays inside; focus goes back to what opened it.
export function Sheet({ open, onClose, title, children, foot, id, wide }) {
  const card = useRef(null), back = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    back.current = document.activeElement;
    document.body.classList.add('sa-dialog-open');
    const t = setTimeout(() => { try { card.current && card.current.focus({ preventScroll: true }); } catch (e) { /* closed already */ } }, 30);
    return () => {
      clearTimeout(t);
      if (!document.querySelector('.sa-dialog:not([hidden]), .to-scrim:not([hidden]), .rt-scrim')) document.body.classList.remove('sa-dialog-open');
      const b = back.current; if (b && b.focus && document.contains(b)) try { b.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    };
  }, [open]);
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !card.current) return;
    const f = [...card.current.querySelectorAll('button:not([disabled]):not([aria-disabled="true"]), select:not([disabled]), textarea, input:not([disabled]), [tabindex="0"]')].filter(x => x.offsetParent);
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === a || document.activeElement === card.current)) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };
  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div key="s" className="rt-scrim rh rt" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={key}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.15 }}>
          <m.div ref={card} className={'rt-sheet' + (wide ? ' is-wide' : '')} role="dialog" aria-modal="true" aria-labelledby={id + '-t'} tabIndex={-1} data-rt-sheet={id}
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16, transition: { duration: 0.15 } }} transition={SOFT}>
            <div className="rt-grab" aria-hidden="true" />
            <header className="rt-sheet-head">
              <h2 id={id + '-t'}>{title}</h2>
              <button type="button" className="rt-x" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button>
            </header>
            <div className="rt-sheet-body">{children}</div>
            {foot && <footer className="rt-sheet-foot">{foot}</footer>}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// Back and next for a month, plus Today when it isn't this month.
export function MonthStep({ y, mo, onStep, MONTHS, id }) {
  const now = new Date(), isNow = y === now.getFullYear() && mo === now.getMonth();
  return (
    <div className="rt-step">
      <strong id={id} aria-live="polite">{MONTHS[mo]} {y}</strong>
      <span className="rt-step-btns">
        {!isNow && <button type="button" className="rt-today" onClick={() => onStep(0)}>Today</button>}
        <button type="button" className="rt-nav" onClick={() => onStep(-1)} aria-label="Previous month"><Icon name="chevron-left" size={18} /></button>
        <button type="button" className="rt-nav" onClick={() => onStep(1)} aria-label="Next month"><Icon name="chevron-right" size={18} /></button>
      </span>
    </div>
  );
}
export function stepMonth(cur, dir) {
  if (dir === 0) { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; }
  let y = cur.y, mo = cur.m + dir;
  if (mo > 11) { mo = 0; y++; } if (mo < 0) { mo = 11; y--; }
  return { y, m: mo };
}
