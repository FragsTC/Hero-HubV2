// The notifications list for the desktop sidebar. It opens beside the Notifications row it came from: it grows out
// of that row (transform and opacity only), its rows arrive one after another once, and it leaves the same way.
// The data and every rule stay in js/notify.js (window.hhNotify): what is unread, marking read, where a row goes.
// Opening the list reads what is in it, as before; those rows stay marked "New" until it closes.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as m from 'motion/react-m';

const SPRING = { type: 'spring', stiffness: 380, damping: 32, mass: 0.9 };
const N = () => window.hhNotify;

function Icon({ name, size = 20 }) {
  const html = typeof window.hhIcon === 'function' ? window.hhIcon(name, size) : '';
  return <span className="sd-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}

function Item({ n, isNew, i, onOpen }) {
  const look = N().look(n.kind);
  return (
    <m.li layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: Math.min(i, 8) * 0.028 }}>
      <button type="button" className={'np-item' + (isNew ? ' is-new' : '')} onClick={() => onOpen(n.id)}>
        <span className={'np-ic is-' + look.tone}><Icon name={look.icon} size={18} /></span>
        <span className="np-t"><b>{n.title}</b>{n.body && <span>{n.body}</span>}</span>
        <time>{N().when(n.created_at)}</time>
        <span className="np-go" aria-hidden="true"><Icon name="chevron-right" size={16} /></span>
      </button>
    </m.li>
  );
}

export function NotifyPanel({ anchor, onClose }) {
  const box = useRef(null);
  const [fresh] = useState(() => { const o = {}; N().list().forEach(n => { if (!n.read_at) o[n.id] = true; }); return o; });
  const [pos, setPos] = useState(null);
  const items = N().list();
  const groups = useMemo(() => {
    const a = items.filter(n => fresh[n.id]), b = items.filter(n => !fresh[n.id]);
    return [{ name: 'New', list: a }, { name: a.length ? 'Earlier' : '', list: b }].filter(g => g.list.length);
  }, [items, fresh]);
  const freshN = Object.keys(fresh).length;
  const annN = N().annUnread();

  // Beside the sidebar, lined up with the row, kept on screen. The arrow and the grow point sit at the row.
  useLayoutEffect(() => {
    const place = () => {
      const row = anchor(), rail = row && row.closest('.sd'); if (!row || !rail) return;
      const r = row.getBoundingClientRect(), s = rail.getBoundingClientRect(), vh = window.innerHeight;
      const h = Math.min(620, vh - 24), mid = r.top + r.height / 2;
      const top = Math.max(12, Math.min(Math.round(mid - 64), vh - h - 12));
      setPos({ left: Math.round(s.right + 14), top, maxH: h, ay: Math.round(mid - top) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);

  useEffect(() => {
    const ids = Object.keys(fresh);
    if (ids.length) N().read(N().list().filter(n => fresh[n.id]).map(n => n.id), true);
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(true); } };
    const click = e => { if (box.current && !box.current.contains(e.target) && !(e.target.closest && e.target.closest('[data-sd-row="__bell"]'))) onClose(false); };
    document.addEventListener('keydown', key, true);
    document.addEventListener('mousedown', click);
    const t = setTimeout(() => { if (box.current) box.current.focus({ preventScroll: true }); }, 30);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('mousedown', click); clearTimeout(t); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!pos) return null;
  const open = id => { onClose(false); N().openItem(id); };
  let i = 0;
  return (
    <m.div ref={box} className="sd-np" role="dialog" aria-label="Notifications" tabIndex={-1} data-sd-np
      style={{ left: pos.left, top: pos.top, maxHeight: pos.maxH, transformOrigin: '0px ' + pos.ay + 'px', '--np-ay': pos.ay + 'px' }}
      initial={{ opacity: 0, scale: 0.94, x: -14 }} animate={{ opacity: 1, scale: 1, x: 0 }} exit={{ opacity: 0, scale: 0.97, x: -8, transition: { duration: 0.13, ease: 'easeIn' } }} transition={SPRING}>
      <header className="np-head">
        <h2>Notifications</h2>
        {freshN > 0 && <m.b className="np-count" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...SPRING, delay: 0.12 }}>{freshN} new</m.b>}
        <button type="button" className="np-x" onClick={() => onClose(true)} aria-label="Close notifications"><Icon name="x" size={18} /></button>
      </header>
      {groups.length > 0 ? (
        <div className="np-scroll">
          {groups.map(g => (
            <section key={g.name || 'all'}>
              {g.name && <p className="np-cap">{g.name}</p>}
              <ul>{g.list.map(n => <Item key={n.id} n={n} isNew={!!fresh[n.id]} i={i++} onOpen={open} />)}</ul>
            </section>
          ))}
        </div>
      ) : (
        <m.div className="np-empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: 0.08 }}>
          <span className="np-empty-i"><Icon name="checks" size={24} /></span>
          <b>You’re all caught up</b>
          <span>New alerts for you will show here.</span>
        </m.div>
      )}
      <button type="button" className="np-foot" onClick={() => { onClose(false); if (window.goTo) window.goTo('announcements'); }}>
        <Icon name="speakerphone" size={18} />
        <span>Announcements</span>
        {annN > 0 && <b>{annN} new</b>}
        <span className="np-go" aria-hidden="true"><Icon name="chevron-right" size={16} /></span>
      </button>
    </m.div>
  );
}
