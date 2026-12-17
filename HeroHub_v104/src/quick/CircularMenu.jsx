// Circular context menu: a small arc of round actions that fans out from an anchor button. Ported from the component
// Tim sent (Root / Anchor / Content / Item) to plain CSS (dock.css) and LazyMotion `m` components. Same behaviour:
// controlled or uncontrolled open state, click-outside and Escape close it and hand focus back to the anchor, arrow
// keys move between items, each item springs out from the anchor with a short stagger and shows a label pill on
// hover or focus. Reduced motion: no travel, items just appear.
import React, { Children, cloneElement, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';

const ANGLES = { top: -Math.PI / 2, right: 0, bottom: Math.PI / 2, left: Math.PI };
const Ctx = createContext(null);
function useCtx() {
  const c = useContext(Ctx);
  if (!c) throw new Error('CircularMenu parts must be used inside CircularMenu.Root');
  return c;
}
// `angle` (radians, 0 = right, down is positive) overrides `placement`: the arc can face any way, e.g. toward the
// middle of the screen from wherever the anchor sits.
function pointsFor(placement, count, radius, spread, angle) {
  const dir = typeof angle === 'number' ? angle : ANGLES[placement];
  return Array.from({ length: count }, (_, i) => {
    const t = count <= 1 ? 0.5 : i / (count - 1);
    const a = dir + (t - 0.5) * (spread * Math.PI / 180);
    return { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
  });
}

function Root({ children, open, defaultOpen = false, onOpenChange, disabled = false }) {
  const [inner, setInner] = useState(defaultOpen);
  const rootRef = useRef(null), anchorRef = useRef(null), contentRef = useRef(null), itemRefs = useRef([]);
  const contentId = useId();
  const isOpen = open ?? inner;
  const setOpen = useCallback(next => {
    if (disabled) return;
    if (open === undefined) setInner(next);
    if (onOpenChange) onOpenChange(next);
  }, [disabled, onOpenChange, open]);

  useEffect(() => {
    if (!isOpen) return;
    const dismiss = e => { if (!rootRef.current?.contains(e.target) && !contentRef.current?.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key !== 'Escape') return; e.stopPropagation(); setOpen(false); anchorRef.current?.focus(); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', esc); };
  }, [isOpen, setOpen]);

  return (
    <Ctx.Provider value={{ anchorRef, contentRef, contentId, disabled, itemRefs, open: isOpen, setOpen }}>
      <span ref={rootRef} className="ccm-root">{children}</span>
    </Ctx.Provider>
  );
}

function Anchor({ children, className = '', onClick, onKeyDown, ...props }) {
  const { anchorRef, contentId, disabled, itemRefs, open, setOpen } = useCtx();
  return (
    <button ref={anchorRef} type="button" aria-controls={contentId} aria-expanded={open} aria-haspopup="menu"
      className={'ccm-anchor ' + className} disabled={disabled}
      onClick={e => { onClick?.(e); if (!e.defaultPrevented) setOpen(!open); }}
      onKeyDown={e => {
        onKeyDown?.(e);
        if ((e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp') && !e.defaultPrevented) {
          e.preventDefault(); setOpen(true); requestAnimationFrame(() => itemRefs.current[0]?.focus());
        }
      }}
      {...props}>{children}</button>
  );
}

function Content({ children, radius = 96, spread = 115, placement = 'left', angle, stack, 'aria-label': ariaLabel = 'Context actions', className = '' }) {
  const { anchorRef, contentId, contentRef, open, itemRefs } = useCtx();
  const [anchor, setAnchor] = useState(null);
  const reduce = useReducedMotion();
  const items = Children.toArray(children);
  itemRefs.current.length = items.length;

  const measure = useCallback(() => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (r) setAnchor({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }, [anchorRef]);
  useLayoutEffect(() => {
    if (!open) return;
    measure();
    const ro = new ResizeObserver(measure);
    if (anchorRef.current) ro.observe(anchorRef.current);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [measure, open, anchorRef]);

  // `stack` ({ dir: -1 up | 1 down, gap, first, label: 'l' | 'r' }) lines the items up in a column instead of an arc,
  // each label on the same side, so on a phone every label can show at once without covering another.
  const points = stack
    ? items.map((_, i) => ({ x: 0, y: stack.dir * (stack.first + i * stack.gap) }))
    : pointsFor(placement, items.length, radius, spread, angle);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence initial={false}>
      {open && anchor && (
        <m.div key="ccm" ref={contentRef} id={contentId} role="menu" aria-label={ariaLabel} className={'ccm ' + className}>
          {items.map((item, i) => cloneElement(item, { __anchor: anchor, __index: i, __point: points[i], __reduce: reduce, __label: stack ? stack.label : undefined }))}
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function Item({ children, className = '', destructive = false, label, showLabel = false, onClick, onKeyDown, onSelect,
  __index = 0, __anchor = { x: 0, y: 0 }, __point = { x: 0, y: 0 }, __reduce = false, __label, ...props }) {
  const { anchorRef, itemRefs, setOpen } = useCtx();
  const [hovered, setHovered] = useState(false);
  const half = 22, i = __index, reduce = __reduce;
  // The label pill sits on the item's far side from the anchor, so it never covers a neighbour in the arc.
  const dir = __label || (Math.abs(__point.x) > Math.abs(__point.y) * 0.6 ? (__point.x < 0 ? 'l' : 'r') : (__point.y < 0 ? 't' : 'b'));
  return (
    <m.button ref={node => { itemRefs.current[i] = node; }} type="button" role="menuitem"
      className={'ccm-item' + (destructive ? ' is-danger' : '') + (className ? ' ' + className : '')}
      initial={reduce ? false : { opacity: 0, scale: 0.72, x: __anchor.x - half, y: __anchor.y - half }}
      animate={{ opacity: 1, scale: 1, x: __anchor.x - half + __point.x, y: __anchor.y - half + __point.y,
        transition: reduce ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 34, mass: 0.7, delay: i * 0.035 } }}
      exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.72, x: __anchor.x - half, y: __anchor.y - half, transition: { duration: 0.16 } }}
      whileHover={reduce ? undefined : { scale: 1.06 }} whileTap={reduce ? undefined : { scale: 0.94 }}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)} onBlur={() => setHovered(false)}
      onClick={e => { onClick?.(e); if (!e.defaultPrevented) { setOpen(false); anchorRef.current?.focus(); onSelect?.(); } }}
      onKeyDown={e => {
        onKeyDown?.(e);
        if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) {
          e.preventDefault();
          const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1, n = itemRefs.current.length;
          itemRefs.current[(i + d + n) % n]?.focus();
        }
      }}
      {...props}>
      {children}
      {label && (
        <span className={'ccm-label-box is-' + dir}><AnimatePresence>
          {(hovered || showLabel) && (
            <m.span className="ccm-label" initial={reduce ? false : { opacity: 0, y: 4, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 3, scale: 0.96 }}
              transition={reduce ? { duration: 0 } : { duration: 0.14, ease: [0.22, 1, 0.36, 1] }}>{label}</m.span>
          )}
        </AnimatePresence></span>
      )}
      <span className="tdk-sr">{label}</span>
    </m.button>
  );
}

// For an anchor drawn by the caller (the Quick button is a draggable motion button): { anchorRef, open, setOpen, contentId }.
export const useCircularMenu = useCtx;
export const CircularMenu = { Root, Anchor, Content, Item };
export default CircularMenu;
