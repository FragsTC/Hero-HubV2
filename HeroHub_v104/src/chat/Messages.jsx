// The conversation: messages grouped by person and day, with replies, reactions, photos, pins and read receipts.
// Rows keep the .tc-msg[data-msgid] mark the engine looks for when it jumps to a message.
import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { EASE } from '../lib/motion-kit.jsx';
import { eng, media, kindOf, clock, first } from './data.js';
import { setUi, getUi } from './store.js';
import { Face, rectOf, useUrl } from './parts.jsx';

const react = (id, em) => window._tcReact(id, em);
const open = (kind, id, at) => { const p = getUi().pop; setUi({ pop: p && p.kind === kind && p.id === id ? null : { kind, id, at } }); };

function Words({ text, me }) {
  return text.split(/(@\w+)/g).map((t, i) => (i % 2 ? <mark key={i} className={t.slice(1).toLowerCase() === me.toLowerCase() ? 'is-me' : undefined}>{t}</mark> : t));
}
function Shot({ a, one, onOpen }) {
  const url = useUrl(a), video = media().isVideo(a.type), ratio = one && a.w && a.h ? { aspectRatio: Math.max(a.w / a.h, 0.75) } : undefined;
  if (video) return <span className="cht-shot" style={ratio}>{url && <video src={url} controls playsInline preload="metadata" />}</span>;
  return <button type="button" className="cht-shot" style={ratio} onClick={onOpen} aria-label={'Open photo' + (a.name ? ' ' + a.name : '')}>{url && <img src={url} alt="" decoding="async" />}</button>;
}
function Shots({ x }) {
  const list = x.attachments || []; if (!list.length) return null;
  const photos = list.filter(a => !media().isVideo(a.type));
  return (
    <div className={'cht-shots is-n' + Math.min(list.length, 4) + (x.uploading ? ' is-up' : '')}>
      {list.map((a, i) => <Shot key={a.path || a.local || i} a={a} one={list.length === 1} onOpen={() => setUi({ view: { list: photos, at: photos.indexOf(a) } })} />)}
      {x.uploading && <span className="cht-up" role="status">Sending…</span>}
    </div>
  );
}

const Row = memo(function Row({ r }) {
  const { x, mine, start, priv, pinned, seen, editing, hit, user, title, fresh } = r, El = useState(() => (fresh ? m.div : 'div'))[0];
  const move = El === 'div' ? {} : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, ease: EASE } };
  const q = eng().split(x.text), rx = Object.keys(x.reactions || {}).filter(k => (x.reactions[k] || []).length), can = !x.deleted && !x.pending;
  const cut = q.quote.indexOf(': ');
  return (
    <El {...move} className={'tc-msg cht-m' + (mine ? ' is-mine' : '') + (start ? ' is-start' : '') + (x.pending ? ' is-pending' : '') + (editing ? ' is-editing' : '') + (hit ? ' is-hit' : '') + (hit === 2 ? ' is-hit-cur' : '')} data-msgid={x.id} tabIndex={can ? 0 : undefined}>
      {!mine && start && <Face name={x.sender} />}
      <div className="cht-m-b">
        {start && <p className="cht-by">{!mine && <b>{x.sender}</b>}{!mine && title && <span>{title}</span>}<time dateTime={new Date(x.ts).toISOString()}>{clock(x.ts)}</time></p>}
        {pinned && <span className="cht-pinned"><Icon name="pin" size={14} />Pinned</span>}
        {x.deleted ? <div className="cht-bb is-gone"><Icon name="trash" size={16} />Message deleted</div> : <>
          <Shots x={x} />
          {(q.text || q.quote) && <div className={'cht-bb' + (!mine && user && x.text.toLowerCase().indexOf('@' + user.toLowerCase()) >= 0 ? ' is-me' : '')}>
            {q.quote && <span className="cht-qt">{cut > 0 ? <><b>{q.quote.slice(0, cut)}</b>{q.quote.slice(cut + 2)}</> : q.quote}</span>}<Words text={q.text} me={user} />
          </div>}
          {x.edited && <span className="cht-ed">Edited</span>}
        </>}
        {rx.length > 0 && <div className="cht-rx">
          {rx.map(em => { const u = x.reactions[em]; return <button key={em} type="button" aria-pressed={u.indexOf(user) >= 0} aria-label={em + ' ' + u.length + ', ' + u.join(', ')} title={u.join(', ')} onClick={() => react(x.id, em)}><span>{em}</span>{u.length}</button>; })}
          {!priv && <button type="button" className="is-add" aria-label="Add reaction" onClick={e => open('react', x.id, rectOf(e.currentTarget))}><Icon name="mood-smile" size={16} /></button>}
        </div>}
        {seen && <div className="cht-seen"><Icon name="checks" size={16} />{seen}</div>}
      </div>
      {can && <div className="cht-tl" role="toolbar" aria-label={'Actions for ' + (mine ? 'your' : first(x.sender) + '’s') + ' message'}>
        {!priv && <button type="button" data-act="react" aria-label="Add reaction" title="React" onClick={e => open('react', x.id, rectOf(e.currentTarget))}><Icon name="mood-smile" size={18} /></button>}
        <button type="button" data-act="reply" aria-label="Reply" title="Reply" onClick={() => window.tcStartReply(x.id)}><Icon name="reply" size={18} /></button>
        <button type="button" data-act="more" aria-label="More" title="More" aria-haspopup="menu" onClick={e => open('more', x.id, rectOf(e.currentTarget))}><Icon name="menu-dots" size={18} /></button>
      </div>}
    </El>
  );
}, (a, b) => a.r.sig === b.r.sig);

const EMPTY = { group: n => 'Only the people in ' + n + ' can see this group.', dm: n => 'Only you and ' + n + ' can see this conversation.', project: () => 'Post updates and photos from the job here.', channel: () => 'Start the conversation with your team.' };

export function hits(id, q) {
  const s = q.trim().toLowerCase(); if (!s) return [];
  return ((window.tcMessages || {})[id] || []).filter(x => !x.deleted && ((x.text || '') + '\n' + (x.sender || '')).toLowerCase().indexOf(s) >= 0).map(x => String(x.id));
}

export function Messages({ id, find }) {
  const list = (window.tcMessages || {})[id] || [], E = eng(), user = E.user(), k = kindOf(id), priv = k === 'dm' || k === 'group';
  const box = useRef(null), inner = useRef(null), low = useRef(true), known = useRef({ id: '', ids: null });
  // Messages that arrive while you are looking slide in; the ones already there when you open the conversation do not.
  if (known.current.id !== id || (!known.current.ids.size && list.length)) known.current = { id, ids: new Set(list.map(x => x.id)) };
  const pins = window.tcPinList().map(p => p.id), edit = E.editing(), from = E.newFrom();
  const mineLast = list.filter(x => x.sender === user && !x.deleted).pop(), found = find ? hits(id, find.q) : [], at = found.length ? found[find.at < 0 || find.at >= found.length ? found.length - 1 : find.at] : '';
  const last = list[list.length - 1];

  const down = () => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; };
  useLayoutEffect(() => { low.current = true; down(); }, [id]);
  useLayoutEffect(() => { if (low.current || (last && last.pending && last.sender === user)) { low.current = true; down(); } }, [id, last && last.id, list.length]);
  // Photos and a growing message box change the height: stay at the bottom if that is where you were.
  useEffect(() => { const o = new ResizeObserver(() => { if (low.current) down(); }); o.observe(inner.current); o.observe(box.current); return () => o.disconnect(); }, []);
  useEffect(() => { if (!at) return; const el = box.current.querySelector('[data-msgid="' + CSS.escape(at) + '"]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [at, find && find.q]);
  useEffect(() => { known.current.ids = new Set(list.map(x => x.id)); });

  // Right-click, long press and the keyboard open the same menu as the "More" button.
  const press = useRef(null);
  const rowOf = t => { const el = t.closest && t.closest('.cht-m[tabindex]'); return el || null; };
  const stop = () => { if (press.current) { clearTimeout(press.current.t); press.current = null; } };
  const menuFor = (el, at0) => { getUi().pop = null; open('more', el.dataset.msgid, at0 || Object.assign(rectOf(el.querySelector('.cht-m-b')), { el })); };
  const ctx = e => { const el = rowOf(e.target); if (!el || e.target.closest('a')) return; e.preventDefault(); stop(); menuFor(el, e.clientX || e.clientY ? { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, el, pointer: true } : null); };
  const keys = e => {
    const el = e.target; if (!el.classList || !el.classList.contains('cht-m')) return;
    if (e.key === 'Enter' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); menuFor(el); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const all = Array.from(box.current.querySelectorAll('.cht-m[tabindex]')), n = all[all.indexOf(el) + (e.key === 'ArrowUp' ? -1 : 1)]; if (n) { e.preventDefault(); n.focus(); } }
  };
  const long = useRef(0);
  const down1 = e => {
    stop(); const el = rowOf(e.target); if (e.touches.length !== 1 || !el || e.target.closest('.cht-rx, .cht-tl, a, video')) return;
    const t = e.touches[0];
    press.current = { x: t.clientX, y: t.clientY, t: setTimeout(() => { press.current = null; long.current = Date.now(); try { navigator.vibrate && navigator.vibrate(10); } catch (x) { /* no buzz */ } menuFor(el); }, 500) };
  };
  const moved = e => { const p = press.current, t = e.touches[0]; if (p && (Math.abs(t.clientX - p.x) > 10 || Math.abs(t.clientY - p.y) > 10)) stop(); };

  let day = '', prev = null;
  const out = [];
  list.forEach(x => {
    const d = E.day(x.ts), mine = x.sender === user, newDay = d !== day, isNew = from && String(x.id) === from;
    const start = newDay || isNew || !prev || prev.sender !== x.sender || x.ts - prev.ts > 6e5;
    if (newDay) { out.push(<div key={'d' + d} className="cht-day" role="separator">{d}</div>); day = d; }
    if (isNew) out.push(<div key="new" className="cht-newline" role="separator"><span>New</span></div>);
    const sid = String(x.id), pinned = pins.indexOf(sid) >= 0, seen = x === mineLast && !x.pending ? E.seen(x) : '', editing = !!(edit && String(edit.id) === sid), hit = sid === at ? 2 : found.indexOf(sid) >= 0 ? 1 : 0;
    const title = start && !mine ? E.titleOf(x.sender) : '';
    const sig = [x.ts, x.sender, x.text, JSON.stringify(x.reactions || {}), (x.attachments || []).length, x.uploading, x.pending, x.edited, x.deleted, start, pinned, seen, editing, hit, title].join('|');
    out.push(<Row key={sid} r={{ x, mine, start, priv, pinned, seen, editing, hit, user, title, sig, fresh: !known.current.ids.has(x.id) }} />);
    prev = x;
  });
  const typing = E.typing();
  return (
    <div id="tc-messages" className="cht-msgs" ref={box} role="log" aria-label="Messages" aria-live="polite" onContextMenu={ctx} onKeyDown={keys}
      onScroll={() => { const b = box.current; low.current = b.scrollHeight - b.scrollTop - b.clientHeight < 100; }}
      onTouchStart={down1} onTouchMove={moved} onTouchEnd={stop} onTouchCancel={stop}
      onClickCapture={e => { if (Date.now() - long.current < 700) { e.stopPropagation(); e.preventDefault(); } }}>
      <div className="cht-in" ref={inner}>
        {out}
        {!list.length && (document.documentElement.classList.contains('m-tc-loading') ? <p className="cht-empty">Loading messages…</p>
          : <div className="cht-empty"><b>No messages yet</b><span>{EMPTY[k](E.convName(id))}</span></div>)}
        {typing && <div className="cht-typ"><i aria-hidden="true"><s /><s /><s /></i>{typing}</div>}
      </div>
    </div>
  );
}
