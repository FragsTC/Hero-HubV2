// The phone tab bar (dark pill bar), the tablet rail, the page's + button and its list. Same buttons, class names and
// data-m3-go hooks as js/m3.js (css/dock.css and css/m3.css still style them); js/m3.js keeps the rules: which pages,
// their badges, the page's main action (hhFab) and what + can start (window.hqTabs). The foldable iPhone's side dock
// stays in js/m3.js. The current tab's white pill glides to the next tab; a badge pops in; + fans its list out.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useLegacy, createStore, useStore, icon, call, focus, SPRING, POP } from './store.js';

const T = () => window.hqTabs;
function read() {
  const t = T(); if (!t || !t.signedIn()) return null;
  const mode = t.mode();
  if (mode === 'desk' || t.side()) return null;
  const f = t.fab();
  return {
    mode, cur: t.current(),
    picks: t.picks().map(p => ({ id: p.id, label: p.label, icon: p.icon, badge: t.badge(p.id) || '' })),
    fab: f ? { label: f.label, icon: f.icon || 'plus', direct: !!f.direct } : null
  };
}

// ---------- the + list ----------
const dial = createStore(null);
let dseq = 0;
export function toggleDial(anchor) {
  if (dial.get()) { closeDial(); return; }
  const t = T(); if (!t) return;
  const items = t.addItems();
  if (!items.length) { if (window.hhSnack) window.hhSnack('Nothing to add from here.'); return; }
  if (items.length === 1) { call(items[0].run); return; }
  dial.set({ id: ++dseq, anchor: anchor || document.querySelector('.m3-fab'), items });
}
export function closeDial(silent) {
  const d = dial.get(); if (!d) return;
  dial.set(null);
  if (!silent) focus(d.anchor);
}
window.addEventListener('hashchange', () => closeDial(true));

function Dial({ d }) {
  const list = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const a = d.anchor, vw = window.innerWidth, vh = window.innerHeight;
    const r = a && a.getClientRects().length ? a.getBoundingClientRect() : null;
    // icons line up on the button's centre (48px icons over the 56px +)
    setPos(r ? { right: Math.max(12, Math.round(vw - r.right + Math.max(0, (r.width - 48) / 2))), bottom: Math.round(vh - r.top + 14) } : { right: 16, bottom: 96 });
    document.body.classList.add('hq-sd-open');
    if (a && !a.classList.contains('m3-fab')) { a.classList.add('is-sd'); a.setAttribute('aria-expanded', 'true'); }
    return () => {
      document.body.classList.remove('hq-sd-open');
      if (a && !a.classList.contains('m3-fab')) { a.classList.remove('is-sd'); a.setAttribute('aria-expanded', 'false'); }
    };
  }, [d.id]);
  useEffect(() => {
    const t = setTimeout(() => focus(list.current && list.current.querySelector('.hq-sd-i')), 30);
    return () => clearTimeout(t);
  }, [d.id]);
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDial(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const bs = Array.prototype.slice.call(list.current.querySelectorAll('.hq-sd-i')), i = bs.indexOf(document.activeElement);
      e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus();
    }
  };
  return (
    <div className="hq-sd is-open" onKeyDown={key} data-hq-dial>
      <m.div className="hq-sd-scrim" onClick={() => closeDial()} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} />
      <div ref={list} className="hq-sd-list" role="dialog" aria-modal="true" aria-label="Add" style={pos || { visibility: 'hidden' }}>
        {d.items.map((it, n) => (
          <m.button key={it.key} type="button" className={'hq-sd-i' + (it.key === 'page' ? ' is-page' : '')} data-k={it.key}
            initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1, transition: Object.assign({ delay: n * 0.03 }, POP) }}
            exit={{ opacity: 0, y: 6, scale: 0.98, transition: { duration: 0.1 } }}
            onClick={() => { closeDial(true); setTimeout(() => call(it.run), 60); }}>
            <span className="hq-sd-l">{it.label}</span><span className="hq-sd-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(it.icon, 22) }} />
          </m.button>
        ))}
      </div>
    </div>
  );
}

// ---------- the + button (phones) ----------
const PLUS = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
function Fab({ f, screen }) {
  const d = useStore(dial);
  const [mini, setMini] = useState(false);
  const y = useRef(0);
  useEffect(() => { setMini(false); y.current = 0; }, [screen]);
  useEffect(() => {
    // Scrolling down shrinks it to its round icon; scrolling up, stopping near the end, or a new page brings the label back.
    const on = e => {
      const t = e.target, root = t === document || t === document.documentElement || t === document.body;
      const now = root ? (window.scrollY || 0) : (t.scrollTop || 0), max = root ? document.documentElement.scrollHeight - innerHeight : t.scrollHeight - t.clientHeight;
      const dy = now - y.current; y.current = now;
      if (now < 60 || max - now < 40 || dy < -6) setMini(false); else if (dy > 6) setMini(true);
    };
    document.addEventListener('scroll', on, { passive: true, capture: true });
    return () => document.removeEventListener('scroll', on, { capture: true });
  }, []);
  const click = e => {
    if (dial.get()) { closeDial(); return; }
    const t = T(); const items = t ? t.addItems() : [];
    if (items.length > 1 && !f.direct) toggleDial(e.currentTarget); else if (t) t.runFab();
  };
  const ic = !f.icon || f.icon === 'plus' ? PLUS : icon(f.icon, 24);
  return (
    <m.button type="button" className={'m3-fab' + (mini ? ' is-mini' : '') + (d ? ' is-sd' : '')} aria-haspopup="dialog" aria-expanded={d ? 'true' : 'false'}
      aria-label={f.label} title={f.label} onClick={click} data-hq-fab
      initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.12 } }} transition={POP}>
      <i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: ic }} /><span className="m3-fab-l">{f.label}</span>
    </m.button>
  );
}

// ---------- the bar ----------
function Tab({ p, on, pill, onGo }) {
  const label = p.badge ? p.label + ', ' + p.badge + ' new' : p.id === 'more' ? 'More pages' : undefined;
  return (
    <m.button layout="position" transition={SPRING} type="button" className="m3-nav-i" data-m3-go={p.id} data-name={p.label} data-ic={p.icon}
      aria-current={on ? 'page' : undefined} aria-label={label} onClick={() => onGo(p.id)}>
      {pill && on && <m.i layoutId="rch-tab-pill" className="rch-pill" style={{ borderRadius: 99 }} transition={SPRING} aria-hidden="true" />}
      <span className="m3-nav-ic">
        <i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon(p.icon, 24) }} />
        <AnimatePresence>
          {p.badge && <m.b key="b" className="m3-nav-badge" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0, transition: { duration: 0.14 } }} transition={POP}>{p.badge}</m.b>}
        </AnimatePresence>
      </span>
      <span className="rch-tab-t">{p.label}</span>
    </m.button>
  );
}

export function TabBar() {
  const st = useLegacy(read);
  const d = useStore(dial);
  if (!st) return <AnimatePresence>{d && <Dial key={d.id} d={d} />}</AnimatePresence>;
  const pill = st.mode === 'phone';
  const inPicks = st.picks.some(p => p.id === st.cur);
  const go = id => { const t = T(); if (t) t.go(id); };
  const more = { id: 'more', label: 'More', icon: 'apps', badge: '' };
  const moreOn = st.cur === '\u0000menu' || (!inPicks && st.cur !== 'login');
  return (
    <>
      <nav className={'m3-nav' + (pill ? ' md-pillnav' : '')} aria-label="Main" data-hq-tabbar>
        <button type="button" className="m3-nav-logo" data-m3-go="home" aria-label="Hero HQ dashboard" onClick={() => go('home')}><img src="assets/hero-hq-icon.svg" alt="" /></button>
        <button type="button" className="m3-nav-fab" id="m3-rail-fab" hidden={!st.fab} aria-label={st.fab ? st.fab.label : undefined} title={st.fab ? st.fab.label : undefined}
          onClick={() => { const t = T(); if (t) t.runFab(); }} dangerouslySetInnerHTML={{ __html: st.fab ? icon(st.fab.icon, 24) : '' }} />
        {st.picks.map(p => <Tab key={p.id} p={p} on={p.id === st.cur} pill={pill} onGo={go} />)}
        <Tab p={more} on={moreOn} pill={pill} onGo={go} />
      </nav>
      <AnimatePresence>{pill && st.fab && <Fab key="fab" f={st.fab} screen={st.cur} />}</AnimatePresence>
      <AnimatePresence>{d && <Dial key={d.id} d={d} />}</AnimatePresence>
    </>
  );
}
