// Two small shared parts, same calls as before:
//   hqMenu(anchorEl, [{ label, icon, danger, run }, '-' ...])  an action menu under a button (js/hq-ui.js)
//   hhToolbar([{ label, icon, run, danger }]) / hhToolbar(null)  the floating toolbar for selected items (js/m3.js)
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { createStore, useStore, icon, call, focus, POP, SPRING } from './store.js';

// ---------- action menu ----------
const menu = createStore(null);
let mseq = 0;
export function openMenu(anchor, items) {
  const cur = menu.get();
  if (cur && cur.anchor === anchor) { closeMenu(); return; }
  menu.set({ id: ++mseq, anchor, items: items || [] });
}
export function closeMenu(keepFocus) {
  const cur = menu.get(); if (!cur) return;
  menu.set(null);
  try { cur.anchor.setAttribute('aria-expanded', 'false'); if (!keepFocus) focus(cur.anchor); } catch (e) { /* anchor gone */ }
}

function MenuBox({ it }) {
  const box = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    const el = box.current, a = it.anchor; if (!el || !a) return;
    const r = a.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
    let top = r.bottom + 6; if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    setPos({ left, top, up: top < r.top });
    try { a.setAttribute('aria-haspopup', 'menu'); a.setAttribute('aria-expanded', 'true'); } catch (e) { /* fine */ }
    const first = el.querySelector('button'); focus(first);
  }, [it.id]);
  useEffect(() => {
    const out = e => { if (box.current && !box.current.contains(e.target) && !it.anchor.contains(e.target)) closeMenu(true); };
    const key = e => {
      const bs = Array.prototype.slice.call(box.current ? box.current.querySelectorAll('button') : []), i = bs.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
      else if (e.key === 'ArrowDown' && bs.length) { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      else if (e.key === 'ArrowUp' && bs.length) { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      else if (e.key === 'Tab') closeMenu(true);
    };
    const gone = () => closeMenu(true);
    document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); window.addEventListener('resize', gone);
    return () => { document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', gone); };
  }, [it.id]);
  return (
    <m.div ref={box} className="hq-menu" role="menu" data-hq-menu style={{ left: pos.left, top: pos.top }}
      initial={{ opacity: 0, scale: 0.96, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.08 } }} transition={POP}>
      {it.items.map((x, i) => x === '-' ? <hr key={i} /> : (
        <button key={i} type="button" role="menuitem" className={x.danger ? 'is-danger' : undefined}
          onClick={() => { closeMenu(); if (x.run) call(x.run); }}>
          {x.icon && <span className="hq-menu-ic" dangerouslySetInnerHTML={{ __html: icon(x.icon, 18) }} />}<span>{x.label}</span>
        </button>
      ))}
    </m.div>
  );
}
export function ActionMenu() {
  const it = useStore(menu);
  return <AnimatePresence>{it && <MenuBox key={it.id} it={it} />}</AnimatePresence>;
}

// ---------- floating toolbar ----------
const bar = createStore(null);
let tseq = 0;
export function setToolbar(items) { bar.set(items && items.length ? { id: ++tseq, items } : null); }
export function Toolbar() {
  const t = useStore(bar);
  return (
    <AnimatePresence>
      {t && (
        <m.div key="ftb" className="m3-ftb" role="toolbar" aria-label="Actions for selected items" data-hq-toolbar
          initial={{ opacity: 0, x: '-50%', y: 24 }} animate={{ opacity: 1, x: '-50%', y: 0 }} exit={{ opacity: 0, x: '-50%', y: 16, transition: { duration: 0.15 } }} transition={SPRING}>
          {t.items.map((x, i) => (
            <button key={t.id + ':' + i} type="button" className={'m3-ftb-b' + (x.danger ? ' is-danger' : '')} onClick={e => x.run && x.run(e, e.currentTarget)}>
              <i className="m3-ftb-ic" style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon(x.icon, 22) }} /><span>{x.label}</span>
            </button>
          ))}
        </m.div>
      )}
    </AnimatePresence>
  );
}
