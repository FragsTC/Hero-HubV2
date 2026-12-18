// The phone tab bar (dark pill bar) and the tablet rail. Same buttons, class names and data-m3-go hooks as js/m3.js
// (css/dock.css and css/m3.css still style them; the Quick button reads the .m3-nav top for its drag lane); js/m3.js
// keeps the rules: which pages and their badges (window.hqTabs). The foldable iPhone's side dock stays in js/m3.js.
// The current tab's white pill glides to the next tab; a badge pops in. There is no + button: the Quick button
// (src/quick) is the one way to start something.
import React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useLegacy, icon, SPRING, POP } from './store.js';

const T = () => window.hqTabs;
function read() {
  const t = T(); if (!t || !t.signedIn()) return null;
  const mode = t.mode();
  if (mode === 'desk' || t.side()) return null;
  return { mode, cur: t.current(), picks: t.picks().map(p => ({ id: p.id, label: p.label, icon: p.icon, badge: t.badge(p.id) || '' })) };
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
  if (!st) return null;
  const pill = st.mode === 'phone';
  const inPicks = st.picks.some(p => p.id === st.cur);
  const go = id => { const t = T(); if (t) t.go(id); };
  const more = { id: 'more', label: 'More', icon: 'apps', badge: '' };
  const moreOn = st.cur === '\u0000menu' || (!inPicks && st.cur !== 'login');
  return (
    <>
      <nav className={'m3-nav' + (pill ? ' md-pillnav' : '')} aria-label="Main" data-hq-tabbar>
        <button type="button" className="m3-nav-logo" data-m3-go="home" aria-label="Hero HQ dashboard" onClick={() => go('home')}><img src="assets/hero-hq-icon.svg" alt="" /></button>
        {st.picks.map(p => <Tab key={p.id} p={p} on={p.id === st.cur} pill={pill} onGo={go} />)}
        <Tab p={more} on={moreOn} pill={pill} onGo={go} />
      </nav>
    </>
  );
}
