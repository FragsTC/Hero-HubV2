// The bell's list on phones and tablets (the desktop sidebar has its own, src/side) and the "Turn on notifications"
// card. Same ids and class names as js/notify.js drew; that file keeps the list (live from hub_notifications), the
// unread count, marking read, where a tap goes, and the push wiring. Opening the list counts as reading it; the rows
// that were new stay highlighted until it closes.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useLegacy, createStore, useStore, icon, call, focus, POP } from './store.js';

const N = () => window.hhNotify;
const st = createStore(null);
let seq = 0;
export const notify = {
  open(anchor) {
    let bell = anchor && anchor.getBoundingClientRect ? anchor : document.getElementById('m-bell-top');
    if (bell && !bell.getClientRects().length) bell = document.querySelector('[data-pgh="bell"]:not([hidden])') || document.querySelector('[data-md="bell"]') || bell;
    if (!bell) return;
    const list = N() ? N().list() : [], shown = {};
    list.forEach(n => { if (!n.read_at) shown[n.id] = 1; });
    st.set({ id: ++seq, bell, shown });
    const ids = Object.keys(shown);
    if (ids.length && N()) call(() => N().read(list.filter(n => shown[n.id]).map(n => n.id), true));
  },
  close() { if (st.get()) st.set(null); },
  toggle(anchor) { if (st.get()) notify.close(); else notify.open(anchor); },
  isOpen() { return !!st.get(); }
};

function readList() {
  const n = N(); if (!n) return { items: [], ann: 0 };
  return { items: n.list().map(x => ({ id: x.id, kind: x.kind, title: x.title, body: x.body, at: x.created_at, read: !!x.read_at })), ann: n.annUnread() };
}

function Panel({ s }) {
  const data = useLegacy(readList);
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  const [shown, setShown] = useState(s.shown);
  useLayoutEffect(() => {
    const r = s.bell.getBoundingClientRect(), p = {};
    if (s.bell.classList.contains('hq-dk-a')) {
      const h = Math.min(560, window.innerHeight - 20);
      p.top = Math.max(10, Math.min(Math.round(r.top - 16), window.innerHeight - h - 10));
      p.right = Math.max(10, Math.round(window.innerWidth - r.left + 10));
    } else { p.top = Math.round(r.bottom + 8); p.right = Math.max(10, Math.round(window.innerWidth - r.right - 8)); }
    setPos(p);
    try { s.bell.setAttribute('aria-expanded', 'true'); } catch (e) { /* fine */ }
    return () => { try { s.bell.setAttribute('aria-expanded', 'false'); } catch (e) { /* gone */ } };
  }, [s.id]);
  useEffect(() => {
    const t = setTimeout(() => focus(box.current && box.current.querySelector('button')), 30);
    const out = e => {
      if (box.current && !box.current.contains(e.target) && !s.bell.contains(e.target) &&
        !(e.target.closest && e.target.closest('#m-bell-top, [data-md="bell"], [data-sd-row="__bell"], [data-pgh="bell"], .hq-dk-a'))) notify.close();
    };
    const key = e => { if (e.key === 'Escape') { notify.close(); focus(s.bell); } };
    document.addEventListener('click', out); document.addEventListener('keydown', key);
    return () => { clearTimeout(t); document.removeEventListener('click', out); document.removeEventListener('keydown', key); };
  }, [s.id]);
  const n = N(), look = k => (n ? n.look(k) : { icon: 'bell', tone: 'primary' });
  const unread = data.items.some(x => !x.read) || Object.keys(shown).length > 0;
  const style = pos ? { top: pos.top, right: pos.right, '--np-top': pos.top + 'px', transformOrigin: '100% 0%' } : { visibility: 'hidden' };
  return (
    <m.div ref={box} id="hh-notify-panel" className="hh-notify-panel" role="dialog" aria-label="Notifications" style={style} data-hq-notify
      initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.15 } }} transition={POP}>
      <div className="hh-np-head"><strong>Notifications</strong>
        {unread && <button type="button" className="hh-np-readall" onClick={e => { e.stopPropagation(); setShown({}); if (n) n.read(null); }}>Mark all read</button>}
      </div>
      {data.items.length ? (
        <ul className="hh-np-list">
          {data.items.map((x, i) => {
            const l = look(x.kind);
            return (
              <m.li key={x.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: Object.assign({ delay: Math.min(i, 8) * 0.02 }, POP) }}>
                <button type="button" className={'hh-np-item' + (x.read && !shown[x.id] ? '' : ' is-unread')} data-id={x.id}
                  onClick={() => { notify.close(); if (n) n.openItem(x.id); }}>
                  <span className={'hh-np-ic is-' + l.tone} dangerouslySetInnerHTML={{ __html: icon(l.icon, 20) }} />
                  <span className="hh-np-text"><strong>{x.title}</strong>{x.body ? <span>{x.body}</span> : null}<time>{n ? n.when(x.at) : ''}</time></span>
                </button>
              </m.li>
            );
          })}
        </ul>
      ) : (
        <div className="hh-np-empty"><i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon('bell', 28) }} /><span>You’re all caught up.</span></div>
      )}
      <button type="button" className="hh-np-foot" onClick={() => { notify.close(); if (window.goTo) window.goTo('announcements'); }}>
        <i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon('speakerphone', 18) }} /><span>Announcements{data.ann ? ', ' + data.ann + ' new' : ''}</span>
      </button>
    </m.div>
  );
}

function Card({ mode }) {
  const ios = mode === 'ios';
  return (
    <m.div className="hh-notify-card" role="region" aria-label="Notifications" data-hq-notify-card
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10, transition: { duration: 0.15 } }} transition={POP}>
      <span className="hh-notify-card-ic" dangerouslySetInnerHTML={{ __html: icon('bell', 22) }} />
      <div className="hh-notify-card-text"><strong>{ios ? 'Get notifications on your iPhone' : 'Turn on notifications'}</strong>
        <span>{ios ? 'Add Hero HQ to your Home Screen to get notifications: tap Share, then “Add to Home Screen”, and open it from there.'
          : 'Get time off decisions, @mentions and urgent notices on this device, even when Hero HQ is closed.'}</span></div>
      <div className="hh-notify-card-actions">
        {!ios && <button type="button" className="btn-primary hh-notify-on" onClick={() => N() && N().enable()}>Turn on</button>}
        <button type="button" className="btn-ghost hh-notify-later" onClick={() => N() && N().dismissCard()}>{ios ? 'Got it' : 'Not now'}</button>
      </div>
    </m.div>
  );
}

export function Notify() {
  const s = useStore(st);
  const card = useLegacy(() => (N() && N().card ? N().card() : ''));
  useEffect(() => { const out = () => notify.close(); window.addEventListener('hashchange', out); return () => window.removeEventListener('hashchange', out); }, []);
  return (
    <>
      <AnimatePresence>{s && <Panel key={s.id} s={s} />}</AnimatePresence>
      <AnimatePresence>{card && <Card key={card} mode={card} />}</AnimatePresence>
    </>
  );
}
