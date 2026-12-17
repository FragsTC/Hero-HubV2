// Sidebar: the person, search, the main pages with their counts, the rest of the pages, and the team.
// The look follows Tim's reference: a floating rounded panel, round avatars, tall rounded rows, one solid blue row.
// Expanded (270px) or a 75px icon rail; which one is the same per-device setting the top bar's menu button flips.
// Motion: transform and opacity only. The blue highlight is one element that springs between rows (layoutId).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { usePresence } from '../shell/hooks.js';
import { NotifyPanel } from './NotifyPanel.jsx';

const SPRING = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 };
const nav = () => window.hqNav;

function Icon({ name, size = 20 }) {
  const html = typeof window.hhIcon === 'function' ? window.hhIcon(name, size) : '';
  return <span className="sd-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0).toUpperCase()).join('');
const roleWord = r => { const s = String(r || '').toLowerCase(); return s === 'admin' ? 'Admin' : s === 'manager' ? 'Manager' : s === 'tech' || s === 'technician' ? 'Tech' : s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
const short = n => (n > 99 ? '99+' : String(n));

// Redraws when the legacy menu says something changed (a count, the open page, pins) or the rail is folded.
function useNavTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const bump = () => set(v => v + 1);
    document.addEventListener('hq:nav', bump);
    const mo = new MutationObserver(bump); mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const mo2 = new MutationObserver(bump); const scr = document.querySelectorAll('.screen'); scr.forEach(s => mo2.observe(s, { attributes: true, attributeFilter: ['class'] }));
    return () => { document.removeEventListener('hq:nav', bump); mo.disconnect(); mo2.disconnect(); };
  }, []);
}

function useStaff(uid) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (!uid || !window.HubDB || typeof window.HubDB.staffDirectory !== 'function') return undefined;
    let live = true;
    const load = () => Promise.resolve(window.HubDB.staffDirectory()).then(r => { if (live) setRows((r || []).filter(p => p && p.display_name && p.active !== false)); }).catch(() => null);
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => { live = false; clearInterval(t); };
  }, [uid]);
  return rows;
}

// One floating label for the folded rail. It sits beside whatever is hovered or focused, outside the rail, so
// nothing clips it.
function useTip(on) {
  const [tip, setTip] = useState(null);
  const show = useCallback((e, text, sub) => { if (!on) return; const r = e.currentTarget.getBoundingClientRect(), rail = e.currentTarget.closest('.sd'); setTip({ text, sub, x: (rail ? rail.getBoundingClientRect().right : r.right) + 8, y: r.top + r.height / 2 }); }, [on]);
  const hide = useCallback(() => setTip(null), []);
  useEffect(() => { if (!on) setTip(null); }, [on]);
  const bind = (text, sub) => ({ onMouseEnter: e => show(e, text, sub), onMouseLeave: hide, onFocus: e => show(e, text, sub), onBlur: hide });
  return [tip, bind];
}

function Row({ id, icon, label, count, active, open, mini, onGo, add, addLabel, onAdd, pinned, onPin, tip }) {
  const n = count && count.n ? count.n : 0;
  const say = label + (n ? ', ' + n + ' ' + (count.words || '') : '');
  return (
    <div className={'sd-row' + (active ? ' is-on' : '') + (open ? ' is-open' : '')} data-sd-row={id}>
      {active && <m.span layoutId="sd-active" className="sd-row-bg" transition={SPRING} />}
      <m.button type="button" className="sd-row-b" onClick={onGo} aria-current={active ? 'page' : undefined} aria-expanded={open == null ? undefined : !!open} aria-label={say} whileTap={{ scale: 0.97 }} transition={SPRING} {...tip(label, n ? n + ' ' + (count.words || '') : '')}>
        <span className="sd-ic" aria-hidden="true"><Icon name={icon} size={22} />{n > 0 && count.urgent && <i className="sd-ping" />}</span>
        {!mini && <span className="sd-row-t">{label}</span>}
        {n > 0 && <b className={'sd-n' + (count.urgent ? ' is-urgent' : '')} aria-hidden="true">{short(n)}</b>}
      </m.button>
      {!mini && onPin && <m.button type="button" className={'sd-mini-b sd-pin' + (pinned ? ' is-on' : '')} onClick={onPin} aria-pressed={!!pinned} aria-label={(pinned ? 'Unpin ' : 'Pin ') + label} title={(pinned ? 'Unpin ' : 'Pin ') + label} whileTap={{ scale: 0.9 }} transition={SPRING}><Icon name="pin" size={14} /></m.button>}
      {!mini && add && <m.button type="button" className="sd-mini-b sd-add" onClick={onAdd} aria-label={addLabel} title={addLabel} whileTap={{ scale: 0.9 }} transition={SPRING}><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" /></svg></m.button>}
    </div>
  );
}

const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

// Folded rail only: a small arrow tab on the rail's top right edge. Hovering or focusing it shows a card beside it;
// either one expands the menu. The tab and the card share one wrapper, so the pointer never crosses a gap.
function Unfold({ onExpand }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const on = hover || focus;
  const btn = useRef(null);
  useEffect(() => {
    if (!on) return undefined;
    const key = e => { if (e.key === 'Escape') { setHover(false); setFocus(false); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [on]);
  return (
    <div className="sd-unfold-w" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <m.button ref={btn} type="button" className={'sd-unfold' + (on ? ' is-on' : '')} onClick={onExpand} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        aria-label="Expand sidebar" aria-expanded={false} aria-keyshortcuts={MAC ? 'Meta+\\' : 'Control+\\'} whileTap={{ scale: 0.9 }} transition={SPRING}>
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
      </m.button>
      <AnimatePresence>
        {on && (
          <m.button key="card" type="button" className="sd-unfold-card" tabIndex={-1} aria-hidden="true" onMouseDown={e => e.preventDefault()} onClick={onExpand}
            initial={{ opacity: 0, x: -6, scale: 0.97 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: -4, transition: { duration: 0.09 } }} transition={{ type: 'spring', stiffness: 520, damping: 34 }} whileTap={{ scale: 0.97 }}>
            <b>Expand sidebar</b><small>{MAC ? '⌘ \\' : 'Ctrl \\'}</small>
          </m.button>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Sidebar() {
  const auth = useAuth();
  useNavTick();
  // The legacy sign-in is the source of truth; read it directly too, so a late or missed auth event can't leave
  // this menu empty.
  const legacy = window.authUser && (window.authUser.uid || window.authUser.username) ? window.authUser : null;
  const user = auth.user || legacy;
  const signedIn = !!(user && (auth.signedIn || legacy));
  const online = usePresence();
  const staff = useStaff(user && user.uid);
  const [all, setAll] = useState(false);
  const N = nav();
  const mini = !!(N && N.mini());
  const [tip, bindTip] = useTip(mini);
  const who = useRef(null);
  const side = useRef(null);
  const [bell, setBell] = useState(false);
  const bellRow = useCallback(() => (side.current ? side.current.querySelector('[data-sd-row="__bell"]') : null), []);
  const closeBell = useCallback(back => { setBell(false); if (back) { const b = bellRow() && bellRow().querySelector('button'); if (b) b.focus({ preventScroll: true }); } }, [bellRow]);

  const onlineIds = useMemo(() => { const o = {}; (online || []).forEach(p => { o[p.uid] = true; }); return o; }, [online]);
  const ready = !!(signedIn && user && N);
  // The old menu is hidden only while this one is really drawn.
  useEffect(() => {
    document.documentElement.classList.toggle('hq-rside-on', ready);
    return () => document.documentElement.classList.remove('hq-rside-on');
  }, [ready]);
  // Ctrl or Cmd + backslash folds and expands the menu on the desktop layout.
  useEffect(() => {
    if (!ready) return undefined;
    const key = e => {
      if (e.key !== '\\' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (!document.body.classList.contains('hh-desktop-ui') || !window.hqNav) return;
      e.preventDefault(); window.hqNav.setMini(!window.hqNav.mini());
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ready]);
  // While this menu is on screen, the notifications list opens from its row (js/notify.js asks here first).
  useEffect(() => {
    if (!ready) return undefined;
    const fn = what => {
      if (!document.body.classList.contains('hh-desktop-ui') || !side.current || !side.current.getClientRects().length) return false;
      setBell(v => (what === 'toggle' ? !v : true)); return true;
    };
    window.hqSideNotify = fn;
    return () => { if (window.hqSideNotify === fn) delete window.hqSideNotify; };
  }, [ready]);
  if (!ready) return null;

  const cur = N.current();
  const pages = N.pages(), byId = {}; pages.forEach(p => { byId[p.id] = p; });
  const go = id => () => N.go(id);
  const bellN = window.hhNotify && typeof window.hhNotify.count === 'function' ? window.hhNotify.count() : 0;

  // The five rows that lead the menu. A page the person can't open is left out.
  const MAIN = ['boards', 'teamchat', 'announcements'];
  const lead = [{ id: 'home', label: 'Dashboard', icon: 'home', go: go('home') }];
  if (byId.boards) lead.push({ id: 'boards', label: byId.boards.label, icon: byId.boards.icon, go: go('boards'), add: true, addLabel: 'New task', onAdd: () => N.newTask() });
  lead.push({ id: '__bell', label: 'Notifications', icon: 'bell', go: () => setBell(v => !v), open: bell, count: { n: bellN, words: 'unread', urgent: bellN > 0 } });
  if (byId.teamchat) lead.push({ id: 'teamchat', label: byId.teamchat.label, icon: byId.teamchat.icon, go: go('teamchat'), add: true, addLabel: 'New message', onAdd: () => N.newMessage() });
  if (byId.announcements) lead.push({ id: 'announcements', label: byId.announcements.label, icon: byId.announcements.icon, go: go('announcements') });

  // Then the pages the person pinned. Everything else is one click away under All pages.
  const seen = {}; MAIN.forEach(k => { seen[k] = 1; });
  const pins = N.pins();
  const quick = [];
  pins.forEach(id => { if (byId[id] && !seen[id]) { seen[id] = 1; quick.push(byId[id]); } });
  const rest = pages.filter(p => !seen[p.id]);
  const groups = []; rest.forEach(p => { let g = groups.filter(x => x.name === p.group)[0]; if (!g) { g = { name: p.group, list: [] }; groups.push(g); } g.list.push(p); });
  const restN = rest.reduce((s, p) => s + (N.count(p.id).n || 0), 0);

  const team = staff.filter(p => p.user_id !== user.uid).map(p => ({ uid: p.user_id, name: p.display_name, role: p.title || roleWord(p.role), on: !!onlineIds[p.user_id] }))
    .sort((a, b) => (a.on === b.on ? a.name.localeCompare(b.name) : a.on ? -1 : 1));
  const onCount = team.filter(p => p.on).length;

  const row = (r) => (
    <Row key={r.id} id={r.id} icon={r.icon} label={r.label} mini={mini} active={cur === r.id} open={r.open} onGo={r.go || go(r.id)} count={r.count || N.count(r.id)}
      add={r.add} addLabel={r.addLabel} onAdd={r.onAdd} pinned={r.pinned} onPin={r.onPin} tip={bindTip} />
  );

  return (
    <aside ref={side} className={'m-sidebar sd' + (mini ? ' is-mini' : '')} aria-label="Main menu" data-sd={mini ? 'mini' : 'full'}>
      <header className="sd-head">
        <button type="button" className="sd-me" ref={who} onClick={() => N.account(who.current)} aria-label={user.username + ', ' + roleWord(user.role) + '. Account menu'} {...bindTip(user.username, roleWord(user.role))}>
          <span className="sd-av is-me">{initials(user.username)}<i className="sd-dot is-on" /></span>
          {!mini && <span className="sd-me-t"><b>{user.username}</b><small>{roleWord(user.role)}</small></span>}
        </button>
        <m.button type="button" className="sd-fold" onClick={() => N.setMini(!mini)} aria-label={mini ? 'Expand menu' : 'Collapse menu'} aria-expanded={!mini} whileTap={{ scale: 0.92 }} transition={SPRING} {...bindTip('Expand menu')}>
          <m.span className="sd-fold-i" animate={{ rotate: mini ? 180 : 0 }} transition={SPRING}><Icon name="chevron-left" size={18} /></m.span>
        </m.button>
        {mini && <Unfold onExpand={() => N.setMini(false)} />}
      </header>

      <m.button type="button" className="sd-search" onClick={() => N.search()} aria-label="Search" whileTap={{ scale: 0.98 }} transition={SPRING} {...bindTip('Search', 'Ctrl K')}>
        <Icon name="search" size={20} />{!mini && <span>Search</span>}
      </m.button>

      <div className="sd-scroll">
        <nav className="sd-nav" aria-label="Pages">
          {lead.map(row)}
          {quick.length > 0 && <p className="sd-cap">{mini ? <i /> : 'Pinned'}</p>}
          {quick.map(p => row({ id: p.id, label: p.label, icon: p.icon, pinned: pins.indexOf(p.id) >= 0, onPin: () => N.togglePin(p.id) }))}
          {rest.length > 0 && (
            <div className={'sd-row sd-all' + (all ? ' is-open' : '')}>
              <m.button type="button" className="sd-row-b" onClick={() => (mini ? N.search() : setAll(v => !v))} aria-expanded={mini ? undefined : all} whileTap={{ scale: 0.97 }} transition={SPRING} {...bindTip('All pages')}>
                <Icon name="apps" size={22} />
                {!mini && <span className="sd-row-t">All pages</span>}
                {!all && restN > 0 && <b className="sd-n" aria-hidden="true">{short(restN)}</b>}
                {!mini && <m.span className="sd-chev" animate={{ rotate: all ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span>}
              </m.button>
            </div>
          )}
          <AnimatePresence initial={false}>
            {all && !mini && (
              <m.div key="all" className="sd-allbox" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                {groups.map(g => (
                  <div key={g.name}>
                    <p className="sd-cap">{g.name}</p>
                    {g.list.map(p => row({ id: p.id, label: p.label, icon: p.icon, pinned: false, onPin: () => N.togglePin(p.id) }))}
                  </div>
                ))}
              </m.div>
            )}
          </AnimatePresence>
        </nav>

        {team.length > 0 && (
          <section className="sd-team" aria-label="Team">
            <div className="sd-team-h">
              {mini ? <i /> : <><h3>Team<small>{onCount} online</small></h3>
                {byId.profiles && <button type="button" className="sd-link" onClick={go('profiles')}>View all</button>}</>}
            </div>
            <ul>
              {team.map(p => (
                <li key={p.uid} className={'sd-person' + (p.on ? ' is-on' : '')} data-sd-person={p.uid}>
                  <m.button type="button" className="sd-person-b" onClick={() => N.message(p.uid)} aria-label={'Message ' + p.name + ', ' + (p.on ? 'online' : 'offline')} whileTap={{ scale: 0.97 }} transition={SPRING} title={mini ? undefined : (p.on ? 'Online' : 'Offline') + '. Message ' + p.name} {...bindTip(p.name, p.on ? 'Online' : 'Offline')}>
                    <span className="sd-av">{initials(p.name)}<i className={'sd-dot' + (p.on ? ' is-on' : '')} /></span>
                    {!mini && <span className="sd-person-t">{p.name}</span>}
                    {!mini && <span className="sd-act" aria-hidden="true"><Icon name="messages" size={18} /></span>}
                  </m.button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <AnimatePresence>
        {bell && <NotifyPanel key="np" anchor={bellRow} onClose={closeBell} />}
      </AnimatePresence>
      <AnimatePresence>
        {tip && mini && !bell && (
          <m.div key={tip.text + tip.y} className="sd-tip" role="tooltip" style={{ left: tip.x, top: tip.y }} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.12 }}>
            <b>{tip.text}</b>{tip.sub && <small>{tip.sub}</small>}
          </m.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
