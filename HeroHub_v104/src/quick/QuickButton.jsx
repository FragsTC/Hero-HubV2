// The Quick button: one round button that floats over every page on desktop (phones and the Duo keep their + button). Drag it anywhere: when it is
// let go it settles against the nearer side, at that height, and stays there for this person (saved in their
// settings). Tap it and one arc fans out toward the middle of the screen: the open page's main action first (blue),
// then the person's pages, always in the same spots. Picking one goes there and closes the arc; Escape or a tap
// outside closes it too. Pages and visibility are set in Settings > Quick button (QuickSettings.jsx).
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { animate, useMotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { prefs } from '../lib/prefs.js';
import { CircularMenu, useCircularMenu } from './CircularMenu.jsx';
import { KEY, read, save, allPages, canSee, current, go, pageAction } from './model.js';

const SIZE = 56, EDGE = 16;
const SNAP = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 };

export function Icon({ name, size = 22 }) {
  const html = typeof window.hhIcon === 'function' ? window.hhIcon(name, size) : '';
  return <span className="qb-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}

// The strip the button may sit in: clear of the sidebar and top bar on desktop, of the header and tab bar on phones.
function lane() {
  const w = window.innerWidth, h = window.innerHeight, b = document.body;
  const desk = b.classList.contains('hh-desktop-ui');
  let left = EDGE, top = 84, bottom = h - EDGE - SIZE;
  if (desk) {
    const sw = parseFloat(getComputedStyle(b).getPropertyValue('--m-sidebar-w')) || 270;
    left = sw + EDGE;
  } else {
    // The phone tab bar: the visible bar along the bottom (the Duo's side dock and hidden copies don't count).
    let tabTop = h;
    document.querySelectorAll('.m3-nav').forEach(n => { const r = n.getBoundingClientRect(); if (r.height && r.width > w / 2 && r.top > h / 2) tabTop = Math.min(tabTop, r.top); });
    bottom = Math.min(bottom, tabTop - 12 - SIZE);
    top = 96;
  }
  if (bottom < top) bottom = top;
  return { left, right: w - EDGE - SIZE, top, bottom, desk };
}
function spot(q) {
  const l = lane();
  return { x: q.side === 'left' ? l.left : l.right, y: Math.round(l.top + q.y * (l.bottom - l.top)) };
}

function usePref() {
  const v = useSyncExternalStore(prefs.subscribe, () => prefs.peek(KEY));
  const [ready, setReady] = useState(false);
  const { user } = useAuth();
  const uid = user && user.uid;
  useEffect(() => { setReady(false); if (!uid) return; prefs.all().then(() => setReady(true), () => setReady(true)); }, [uid]);
  return [read(v), ready];
}

// Re-reads the page and its action when the page changes (menu taps, goTo, the address, a sheet closing).
function usePage() {
  const [, bump] = useState(0);
  useEffect(() => {
    let t = 0;
    const look = () => { clearTimeout(t); t = setTimeout(() => bump(n => n + 1), 80); };
    document.addEventListener('hq:nav', look);
    window.addEventListener('hashchange', look);
    document.addEventListener('click', look, true);
    window.addEventListener('resize', look);
    return () => { clearTimeout(t); document.removeEventListener('hq:nav', look); window.removeEventListener('hashchange', look); document.removeEventListener('click', look, true); window.removeEventListener('resize', look); };
  }, []);
  return current();
}

function Handle({ q, onMoved }) {
  const { anchorRef, open, setOpen } = useCircularMenu();
  const x = useMotionValue(0), y = useMotionValue(0);
  const dragged = useRef(false), placed = useRef(false);

  // Sit at the saved spot (and stay in the lane when the window changes size).
  const place = useCallback((instant) => {
    const s = spot(q);
    if (instant) { x.set(s.x); y.set(s.y); } else { animate(x, s.x, SNAP); animate(y, s.y, SNAP); }
  }, [q.side, q.y]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { place(!placed.current); placed.current = true; }, [place]);
  useEffect(() => {
    const re = () => place(true);
    window.addEventListener('resize', re);
    return () => window.removeEventListener('resize', re);
  }, [place]);

  const end = () => {
    const l = lane(), cx = x.get() + SIZE / 2;
    const side = cx < (l.left + l.right + SIZE) / 2 ? 'left' : 'right';
    const yy = Math.min(l.bottom, Math.max(l.top, y.get()));
    const frac = l.bottom > l.top ? (yy - l.top) / (l.bottom - l.top) : 0;
    animate(x, side === 'left' ? l.left : l.right, SNAP);
    animate(y, yy, SNAP);
    onMoved({ side, y: Math.round(frac * 1000) / 1000 });
  };

  return (
    <m.button ref={anchorRef} type="button" className={'qb' + (open ? ' is-open' : '')} aria-label="Quick button" aria-expanded={open} aria-haspopup="menu"
      style={{ x, y }} drag dragMomentum={false} dragElastic={0}
      onPointerDown={() => { dragged.current = false; }}
      onDragStart={() => { dragged.current = true; setOpen(false); }}
      onDragEnd={end}
      whileTap={{ scale: 0.94 }}
      onClick={() => { if (dragged.current) { dragged.current = false; return; } setOpen(!open); }}>
      {/* Four dots (not a "+", which is the page's own add button on phones); they turn into a close mark when open. */}
      <m.span className="qb-glyph" initial={false} animate={{ opacity: open ? 0 : 1, scale: open ? 0.6 : 1, rotate: open ? 45 : 0 }} transition={SNAP} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><circle cx="7.5" cy="7.5" r="2.6" /><circle cx="16.5" cy="7.5" r="2.6" /><circle cx="7.5" cy="16.5" r="2.6" /><circle cx="16.5" cy="16.5" r="2.6" /></svg>
      </m.span>
      <m.span className="qb-glyph" initial={false} animate={{ opacity: open ? 1 : 0, scale: open ? 1 : 0.6, rotate: open ? 0 : -45 }} transition={SNAP} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
      </m.span>
    </m.button>
  );
}

// Desktop only (Tim, Dec 18): phones and the Duo keep their own bar and + button exactly as they were. The desktop
// layout is body.hh-desktop-ui (js/layout.js); the Duo's side dock is body.hq-side. Both change on resize.
function deskNow() { const b = document.body; return b.classList.contains('hh-desktop-ui') && !b.classList.contains('hq-side'); }
function useDesktop() {
  return useSyncExternalStore(cb => {
    const mo = new MutationObserver(cb);
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, deskNow);
}

export function QuickButton() {
  const { signedIn } = useAuth();
  const desk = useDesktop();
  const [saved, ready] = usePref();
  const [local, setLocal] = useState(null);   // where it was just dropped, until the save comes back
  const [open, setOpen] = useState(false);
  const cur = usePage();
  const q = local ? { ...saved, ...local } : saved;
  useEffect(() => { if (local && saved.side === local.side && saved.y === local.y) setLocal(null); }, [saved.side, saved.y]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setOpen(false); }, [cur]);

  const on = signedIn && ready && !q.hidden && desk;
  useEffect(() => {
    // The old + button (js/m3.js) and the side dock's + step aside while this shows (quick.css, paintFab).
    const paint = () => { try { if (window.hhFabPaint) window.hhFabPaint(); } catch (e) { /* m3 not loaded */ } };
    document.body.classList.toggle('hq-qb-on', !!on); paint();
    return () => { document.body.classList.remove('hq-qb-on'); paint(); };
  }, [on]);
  // Room to scroll past it: the open page gets enough bottom padding that its last row can sit above the button
  // (QA Dec 18: the last cheer heart on the Leaderboard was stuck under it on phones). Chat keeps its own composer.
  useEffect(() => {
    if (!on) return undefined;
    let t = 0;
    const fit = () => {
      // Capped at half the screen: a button dragged up high shouldn't leave a huge blank end (it can be moved).
      const clear = Math.min(window.innerHeight / 2, Math.max(0, window.innerHeight - spot(q).y + 12));
      document.querySelectorAll('.screen:not(#login):not(#teamchat)').forEach(el => {
        // The page's own padding, read once before this sets any (clearing it to re-read would jump the scroll).
        if (el.dataset.qbPad == null) el.dataset.qbPad = String(parseFloat(getComputedStyle(el).paddingBottom) || 0);
        const want = clear > Number(el.dataset.qbPad) ? Math.round(clear) + 'px' : '';
        if (el.style.paddingBottom !== want) el.style.paddingBottom = want;
      });
    };
    const later = () => { clearTimeout(t); t = setTimeout(fit, 120); };
    fit();
    window.addEventListener('resize', later);
    document.addEventListener('hq:nav', later);
    return () => {
      clearTimeout(t); window.removeEventListener('resize', later); document.removeEventListener('hq:nav', later);
      document.querySelectorAll('.screen').forEach(el => { if (el.dataset.qbPad != null) { el.style.paddingBottom = ''; delete el.dataset.qbPad; } });
    };
  }, [on, q.side, q.y, cur]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null;

  const byId = {}; allPages().forEach(p => { byId[p.id] = p; });
  const pages = q.pages.filter(id => byId[id] && canSee(id));
  const act = pageAction();
  const items = [];
  if (act) items.push({ id: '__action', label: act.label, icon: act.icon || 'plus', action: true, run: () => act.run() });
  pages.forEach(id => items.push({ id, label: byId[id].label, icon: byId[id].icon, current: id === cur, run: () => go(id) }));

  // The arc faces the middle of the page area from wherever the button sits.
  const s = spot(q), l = lane();
  const cx = (l.left + l.right + SIZE) / 2, cy = window.innerHeight / 2;
  const angle = Math.atan2(cy - (s.y + SIZE / 2), cx - (s.x + SIZE / 2));
  const n = items.length;
  // Touch screens have no hover, so every label shows as soon as it opens. For that to fit, phones and tablets get the
  // items in a column above the button (below it when the button is high up), labels toward the middle.
  const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;
  let stack;
  if (touch) {
    const by = s.y + SIZE / 2, up = by - 70, down = window.innerHeight - by - 90;
    const dir = up >= down ? -1 : 1, room = Math.max(up, down);
    const gap = Math.max(48, Math.min(56, n > 1 ? (room - 64) / (n - 1) : 56));
    stack = { dir, gap, first: 64, label: q.side === 'left' ? 'r' : 'l' };
  }

  return (
    <CircularMenu.Root open={open} onOpenChange={setOpen}>
      <Handle q={q} onMoved={p => { setLocal(p); save(p).catch(() => null); }} />
      <CircularMenu.Content angle={angle} radius={n > 4 ? 128 : 104} spread={n <= 1 ? 0 : Math.min(120, (n - 1) * 30)} stack={stack} aria-label="Quick actions" className="qb-arc">
        {items.map(it => (
          <CircularMenu.Item key={it.id} label={it.label} showLabel={touch} onSelect={it.run} data-qb={it.id}
            className={(it.action ? 'is-action' : '') + (it.current ? ' is-on' : '')} aria-current={it.current ? 'page' : undefined}>
            <Icon name={it.icon} />
          </CircularMenu.Item>
        ))}
      </CircularMenu.Content>
    </CircularMenu.Root>
  );
}
