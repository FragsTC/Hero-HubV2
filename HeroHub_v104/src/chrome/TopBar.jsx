// The top bar: menu button, the page you are on, search, theme, the bell and your initials, with the account menu.
// Same ids and class names as js/layout.js drew (css/materialm.css styles them; js/outbox.js, js/page-hero.js and the
// tests find them by id). js/layout.js keeps the rules (window.hqTopbar): the page name, role names, what the menu
// button does, and it still moves a page's own buttons into #m-crumb-actions on wide screens.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useLegacy, createStore, useStore, icon, focus, POP } from './store.js';
import { palette, usePaletteOpen } from './Palette.jsx';

const TB = () => window.hqTopbar;
function theme() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
function annUnread() { try { return window.hhNotify && window.hhNotify.annUnread ? window.hhNotify.annUnread() : (window.hhAnnUnread ? window.hhAnnUnread() : 0); } catch (e) { return 0; } }
function read() {
  const t = TB(), u = window.authUser;
  if (!t || !u || !t.signedIn()) return null;
  let chat = 0; try { chat = window.hqNav ? window.hqNav.count('teamchat').n : 0; } catch (e) { /* none */ }
  return {
    crumb: t.crumb(), dark: theme() === 'dark', ini: t.initials(u.username), name: u.username || '', email: u.email || '', role: t.roleLabel(u.role),
    mac: t.isMac(), desk: t.desktop(), menuOpen: t.menuOpen(), notes: window.hhNotify ? window.hhNotify.count() : 0, ann: annUnread(), chat: chat > 0
  };
}

// ---------- account menu ----------
const acct = createStore(null);
let aseq = 0;
export const account = {
  open(anchor) { if (!anchor) anchor = document.getElementById('m-account-btn'); if (anchor) acct.set({ id: ++aseq, anchor }); },
  close() { if (acct.get()) acct.set(null); },
  toggle(anchor) { const a = acct.get(); if (a && (!anchor || a.anchor === anchor)) account.close(); else account.open(anchor); },
  isOpen() { return !!acct.get(); }
};

function MenuItem({ id, ic, tone, title, sub, onClick, pop, go }) {
  return (
    <button type="button" role="menuitem" id={id} data-go={go} onClick={onClick}>
      <span className={'m-menu-ic' + (tone ? ' is-' + tone : '')} dangerouslySetInnerHTML={{ __html: icon(ic, 24) }} />
      <span className="m-menu-item-text"><strong data-pop={pop}>{title}</strong><span>{sub}</span></span>
    </button>
  );
}

function AccountMenu({ a, st }) {
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  const [push, setPush] = useState(null);
  useLayoutEffect(() => {
    const r = a.anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    const sc = document.querySelector('.screen.active'), cs = sc ? getComputedStyle(sc) : null;
    const padL = cs ? parseFloat(cs.marginLeft) || 0 : 0, padR = cs ? parseFloat(cs.marginRight) || 0 : 0;
    const w = Math.min(360, vw - padL - padR - 20);
    const p = { width: w, top: Math.round(r.bottom + 8), maxHeight: Math.max(200, vh - r.bottom - 18) };
    if (r.left + r.width / 2 < vw / 2) { p.left = Math.max(padL + 10, Math.min(Math.round(r.left), vw - padR - 10 - w)); p.originX = 0; }
    else { p.right = Math.max(padR + 10, Math.round(vw - r.right)); p.originX = 1; }
    setPos(p);
    try { a.anchor.setAttribute('aria-expanded', 'true'); } catch (e) { /* fine */ }
    return () => { try { a.anchor.setAttribute('aria-expanded', 'false'); } catch (e) { /* gone */ } };
  }, [a.id]);
  useEffect(() => {
    let live = true;
    const paint = () => {
      const N = window.hhNotify; if (!N) return;
      N.isOn().then(on => { if (live) setPush({ on, denied: N.permission() === 'denied', home: N.needsHomeScreen() }); }).catch(() => {});
    };
    paint();
    const t = setTimeout(() => focus(box.current && box.current.querySelector('[role="menuitem"]')), 30);
    const out = e => { if (box.current && !box.current.contains(e.target) && !a.anchor.contains(e.target)) account.close(); };
    const key = e => { if (e.key === 'Escape') { account.close(); focus(a.anchor); } };
    document.addEventListener('click', out); document.addEventListener('keydown', key); document.addEventListener('hh-notify-change', paint);
    return () => { live = false; clearTimeout(t); document.removeEventListener('click', out); document.removeEventListener('keydown', key); document.removeEventListener('hh-notify-change', paint); };
  }, [a.id]);
  const T = TB(), go = id => { account.close(); window.goTo(id); };
  const style = pos ? { position: 'fixed', top: pos.top, left: pos.left, right: pos.right, width: pos.width, maxHeight: pos.maxHeight, transformOrigin: (pos.originX ? '100%' : '0%') + ' 0%' } : { visibility: 'hidden' };
  const mail = String(st.email || '').split('@');
  return (
    <m.div ref={box} className="m-menu is-float" id="m-account-menu" role="menu" style={style} data-hq-account
      initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.15 } }} transition={POP}>
      <div className="m-menu-title">User Profile</div>
      <div className="m-menu-head">
        <span className="m-avatar is-xl" id="m-menu-initials">{st.ini}</span>
        <div><strong id="m-menu-name">{st.name}</strong><span id="m-menu-role">{st.role}</span>
          <span className="m-menu-mail"><i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon('mail', 18) }} /><span id="m-menu-meta">{mail[0]}{mail.length > 1 ? <><wbr />@{mail.slice(1).join('@')}</> : null}</span></span>
        </div>
      </div>
      <MenuItem go="profiles" ic="users" title="Team Directory" sub="Everyone's contact details" onClick={() => go('profiles')} />
      <MenuItem id="m-menu-dash" ic="layout-grid" tone="primary" title="Home card sizes" sub="Make each Home card small, medium or large" onClick={() => { account.close(); if (T) T.homeSizes(); }} />
      <MenuItem id="m-menu-settings" ic="settings" tone="secondary" title="Settings" sub="Theme, notifications, profile, version" onClick={() => go('settings')} />
      {/* js/notify.js answers this row's click itself (turns notifications on or off for this device). */}
      <MenuItem id="m-menu-notify" ic="bell" tone="warning" pop="Notifications" title={'Notifications: ' + (push && push.on ? 'On' : 'Off')}
        sub={!push ? '' : push.on ? 'Tap to turn off on this device' : push.home ? 'Add Hero HQ to your Home Screen first' : push.denied ? 'Blocked in this browser’s settings' : 'Tap to get them on this device'} />
      <MenuItem id="m-menu-theme" ic={st.dark ? 'sun' : 'moon'} tone="secondary" pop="Dark mode" title={st.dark ? 'Light mode' : 'Dark mode'} sub="Switch the color theme"
        onClick={e => { const p = T ? T.revealPoint(e) : null; account.close(); window.hhToggleTheme(p); }} />
      <button type="button" role="menuitem" className="m-menu-logout" id="m-menu-signout" onClick={() => { account.close(); if (typeof window.authSignOut === 'function') window.authSignOut(); }}>Sign out</button>
      <p className="m-menu-credit">Icons: Solar by 480 Design, CC BY 4.0</p>
    </m.div>
  );
}

// ---------- the bar ----------
export function TopBar() {
  const st = useLegacy(read);
  const a = useStore(acct);
  const pal = usePaletteOpen();
  const [scrolled, setScrolled] = useState(false);
  const slot = useRef(null);
  useEffect(() => {
    const on = () => setScrolled((window.scrollY || document.documentElement.scrollTop) > 4);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  // The offline outbox button (js/outbox.js paints it; js/page-hero.js moves it into a page header on phones) is a
  // plain element this bar only gives a home to, so moving it never confuses React.
  useLayoutEffect(() => {
    let ob = document.getElementById('m-outbox');
    if (!ob) { ob = document.createElement('div'); ob.className = 'm-outbox'; ob.id = 'm-outbox'; ob.hidden = true; }
    if (!ob.isConnected && slot.current) slot.current.appendChild(ob);
    if (window.HQOutbox && window.HQOutbox.paint) try { window.HQOutbox.paint(); } catch (e) { /* paints on its own */ }
  }, []);
  useEffect(() => { if (!st) account.close(); }, [!st]);
  const T = TB();
  const crumb = st ? st.crumb : { hidden: true };
  const kbd = st && st.mac ? '\u2318K' : 'Ctrl K';
  const bellLabel = st && st.notes ? 'Notifications, ' + st.notes + ' unread' : 'Notifications';
  return (
    <>
      <header id="m-topbar" className={'m-topbar' + (!crumb.hidden ? ' has-crumb' : '') + (scrolled ? ' is-scrolled' : '')} hidden={!st} data-hq-topbar>
        <button type="button" className={'m-icon-btn m-menu-btn' + (st && st.chat ? ' has-unread' : '')} id="m-menu-btn" aria-controls="hh-desktop-sidebar"
          aria-expanded={st && st.menuOpen ? 'true' : 'false'} aria-label={st && st.desk ? (st.menuOpen ? 'Hide menu' : 'Show menu') : 'Open menu'}
          onClick={() => T && T.menu()} dangerouslySetInnerHTML={{ __html: icon('menu-2', 24) }} />
        <a className="m-topbar-brand" href="#" aria-label="Hero HQ home" onClick={e => { e.preventDefault(); if (T) T.goHome(); }}><img src="assets/hero-hq-icon.svg" alt="" /><span>Hero HQ</span></a>
        <div className="m-crumb" id="m-crumb" hidden={crumb.hidden}>
          <a className="m-crumb-root" href="#" onClick={e => { e.preventDefault(); if (T) T.goHome(); }}>Hero HQ</a>
          <span className="m-crumb-sep" aria-hidden="true">/</span>
          <AnimatePresence mode="popLayout" initial={false}>
            <m.span key={crumb.id + ':' + crumb.label} className="rch-crumb" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.08 } }} transition={POP}>
              <span className="m-crumb-ic" id="m-crumb-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: crumb.icon ? icon(crumb.icon, 20) : '' }} />
              <h1 className="m-crumb-title" id="m-crumb-title">{crumb.label}</h1>
            </m.span>
          </AnimatePresence>
          {/* js/layout.js moves the open page's own buttons in here on wide screens. */}
          <div className="m-crumb-actions" id="m-crumb-actions" />
        </div>
        <div className="m-topbar-right">
          <span ref={slot} className="rch-ob-slot" />
          <button type="button" className="m-search-pill" id="m-search-pill" aria-label="Search and commands" aria-haspopup="dialog" aria-expanded={pal ? 'true' : 'false'}
            aria-keyshortcuts={st && st.mac ? 'Meta+K' : 'Control+K'} onClick={() => palette.open()}>
            <i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon('search', 18) }} /><span>Search…</span><kbd>{kbd}</kbd>
          </button>
          <button type="button" className="m-icon-btn m-search-btn" id="m-search-btn" aria-label="Search and commands" aria-haspopup="dialog" aria-expanded={pal ? 'true' : 'false'}
            onClick={() => palette.open()} dangerouslySetInnerHTML={{ __html: icon('search', 22) }} />
          <button type="button" className="m-icon-btn" id="m-theme-btn" aria-label={st && st.dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={e => window.hhToggleTheme(e)}>
            <AnimatePresence mode="wait" initial={false}>
              <m.i key={st && st.dark ? 'sun' : 'moon'} style={{ display: 'grid' }} initial={{ opacity: 0, rotate: -40, scale: 0.7 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, rotate: 40, scale: 0.7, transition: { duration: 0.08 } }} transition={POP}
                dangerouslySetInnerHTML={{ __html: icon(st && st.dark ? 'sun' : 'moon', 22) }} />
            </AnimatePresence>
          </button>
          <button type="button" className={'m-icon-btn' + (st && st.notes ? ' has-count' : '')} id="m-bell-top" aria-label={bellLabel} aria-haspopup="true"
            onClick={e => { if (window.hhNotify) { e.stopPropagation(); window.hhNotify.togglePanel(); } else window.goTo('announcements'); }}>
            <i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon('bell', 22) }} />
            {st && st.ann > 0 && <span className="m-dot" />}
            <AnimatePresence>
              {st && st.notes > 0 && <m.span key="n" className="hh-bell-count" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={POP}>{st.notes > 9 ? '9+' : st.notes}</m.span>}
            </AnimatePresence>
          </button>
          <div className="m-account">
            <button type="button" className="m-account-btn" id="m-account-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Account"
              onClick={e => { e.stopPropagation(); account.toggle(e.currentTarget); }}>
              <span className="m-avatar" id="m-account-initials">{st ? st.ini : ''}</span>
            </button>
          </div>
        </div>
      </header>
      <AnimatePresence>{a && st && <AccountMenu key={a.id} a={a} st={st} />}</AnimatePresence>
    </>
  );
}
