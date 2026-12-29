// The list: the six channels as rooms in the shop, then projects, groups and direct messages.
import React, { useMemo, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { cur, room, PROJECT_PIC, channels, listTime, preview, line, newestPhoto, online, isMgr, me } from './data.js';
import { openConv, setUi, reading } from './store.js';
import { Face, IconBtn, useUrl } from './parts.jsx';

const FOLD = 'hh-chat-collapsed';
const folds = () => { try { return JSON.parse(localStorage.getItem(FOLD) || '{}') || {}; } catch (e) { return {}; } };
const newPick = mode => setUi({ pop: null, sheet: { kind: 'pick', mode } });
const newProject = () => setUi({ pop: null, sheet: { kind: 'project' } });
function newMenu(e) {
  const items = [{ label: 'New message', icon: 'user', run: () => newPick('dm') }, { label: 'New group', icon: 'users', run: () => newPick('group') }];
  if (isMgr()) items.push({ label: 'New project channel', icon: 'building-skyscraper', run: newProject });
  window.hqMenu(e.currentTarget, items);
}
const Count = ({ n }) => (n ? <b className="cht-n">{n > 99 ? '99+' : n}</b> : null);
const named = (c, n) => c.name + (n ? ', ' + n + ' unread' : '');

function Room({ c, on, dark }) {
  const r = room(c.id, dark), n = on ? 0 : c.unread;
  return (
    <button type="button" data-ch={c.id} className={'cht-room' + (n ? ' is-unread' : '')} aria-current={on || undefined} aria-label={named(c, n)} onClick={() => openConv(c.id)}>
      <span className="cht-room-pic"><img src={r.sm} alt="" style={{ objectPosition: r.tile }} decoding="async" /></span>
      <Count n={n} /><strong>{c.name}</strong><small>{listTime(c.ts) || 'Quiet'}</small>
    </button>
  );
}
function JobPic({ id }) { const url = useUrl(newestPhoto(id)); return <img className="cht-thumb" src={url || PROJECT_PIC.sm} alt="" decoding="async" />; }
const Pair = ({ names }) => <span className="cht-pair" aria-hidden="true">{names.slice(0, 2).map((n, i) => <Face key={i} name={n} />)}</span>;

function Row({ c, on, pic, sub }) {
  const n = on ? 0 : c.unread;
  return (
    <li><button type="button" data-ch={c.id} className={'cht-row' + (n ? ' is-unread' : '')} aria-current={on || undefined} aria-label={n ? named(c, n) : undefined} onClick={() => openConv(c.id)}>
      {pic}<span className="cht-row-t"><strong>{c.name}</strong><small>{sub}</small></span>
      <span className="cht-row-e"><time>{listTime(c.last && c.last.ts)}</time><Count n={n} /></span>
    </button></li>
  );
}
function Section({ id, title, unread, onNew, newLabel, open, onFold, children }) {
  return (
    <section className="cht-sec" data-sec={id}>
      <div className="cht-sec-h">
        <button type="button" className="cht-fold" aria-expanded={open} onClick={onFold}><h2>{title}</h2><Icon name="chevron-down" size={16} />{!open && <Count n={unread} />}</button>
        {onNew && <button type="button" className="cht-new" aria-label={newLabel} onClick={onNew}><Icon name="plus" size={16} />New</button>}
      </div>
      {open && children}
    </section>
  );
}

export function ChatList({ dark }) {
  const [q, setQ] = useState(''), [arch, setArch] = useState(false), [fold, setFold] = useState(folds);
  const narrow = useMedia('(max-width: 860px)'), phone = useMedia('(max-width: 1023px)');
  const s = q.trim().toLowerCase(), here = narrow && !reading() ? '' : cur(), on = online();
  const hit = (...t) => !s || t.join(' ').toLowerCase().indexOf(s) >= 0;
  const chans = channels(), pj = window.tcProjectList(), gr = window.tcGroupList(), dm = window.tcDmList();
  const sum = l => l.reduce((a, c) => a + (c.id === here || (c.status && c.status !== 'active') ? 0 : c.unread), 0);
  const total = sum(chans) + sum(pj) + sum(gr) + sum(dm);
  const names = g => window.tcGroupMembers(g.id).filter(p => p.uid !== me().uid).map(p => p.name);
  const c1 = chans.filter(c => hit(c.name, c.last ? c.last.sender + ' ' + line(c.last) : ''));
  const p1 = pj.filter(p => (p.status === 'active' || arch || p.id === here || s) && hit(p.name, p.location, line(p.last)));
  const g1 = gr.filter(g => hit(g.name, names(g).join(' '), line(g.last))), d1 = dm.filter(d => hit(d.name, line(d.last)));
  // Searching also finds teammates you have not written to yet.
  const more = s ? window.tcStaffForDm().filter(p => hit(p.display_name) && !dm.some(d => d.uid === p.user_id)) : [];
  const old = pj.filter(p => p.status !== 'active').length;
  const flip = id => () => { const next = { ...fold, [id]: !fold[id] }; setFold(next); try { localStorage.setItem(FOLD, JSON.stringify(next)); } catch (e) { /* this visit only */ } };
  const sec = (id, title, list) => ({ id, title, unread: sum(list), open: !!s || !fold[id], onFold: flip(id) });
  const none = t => <p className="cht-none">{t}</p>;
  const find = (
    <label className="cht-find"><Icon name="search" size={18} />
      <input id="cht-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search chats and people" aria-label="Search chats and people" autoComplete="off" /></label>
  );
  // The cut-out is the app's own HTML, so js/page-hero.js and js/outbox.js can work in it as on every other page.
  const bell = window.hhNotify && window.hhNotify.unread ? window.hhNotify.unread() : 0;
  const notch = useMemo(() => ({ __html: '<button type="button" class="pgh-rb" data-cht-new aria-label="New chat" title="New chat">' + window.hhIcon('pen-new', 20) + '</button><button type="button" class="pgh-rb" data-pgh="bell" aria-label="Notifications' + (bell ? ', ' + bell + ' unread' : '') + '">' + window.hhIcon('bell', 20) + '<i class="pgh-dot"' + (bell ? '' : ' hidden') + '></i></button>' }), [bell]);
  return (
    <aside className="cht-side" aria-label="Chats">
      {phone ? (
        <section className="pgh cht-hero" aria-label="Chat">
          <div className="pgh-notch" onClick={e => { const b = e.target.closest('[data-cht-new]'); if (b) newMenu({ currentTarget: b }); }} dangerouslySetInnerHTML={notch} />
          <div className="pgh-who"><span className="pgh-ic" aria-hidden="true"><Icon name="chat" size={22} /></span>
            <div className="pgh-tt"><h1 className="pgh-title">Chat</h1><span className="pgh-subt">{total ? total + ' unread' : 'All caught up'}</span></div></div>
          {find}
        </section>
      ) : <div className="cht-top">{find}<IconBtn icon="pen-new" label="New chat" onClick={newMenu} /></div>}
      <div className="cht-list">
        {c1.length > 0 && <Section {...sec('channels', 'Channels', chans)}><div className="cht-rooms">{c1.map(c => <Room key={c.id} c={c} on={c.id === here} dark={dark} />)}</div></Section>}
        {(!s || p1.length > 0) && (
          <Section {...sec('projects', 'Projects', pj)} onNew={isMgr() ? newProject : null} newLabel="New project channel">
            {p1.length ? <ul>{p1.map(p => <Row key={p.id} c={p.status === 'active' ? p : { ...p, name: p.name + ' (archived)', unread: 0 }} on={p.id === here} pic={<JobPic id={p.id} />} sub={p.last ? preview(p.last) : p.location || 'No messages yet'} />)}</ul>
              : none(isMgr() ? 'Make a channel for a big job. The team can follow it and post photos.' : 'Channels for big jobs show up here when a manager makes one.')}
            {old > 0 && !s && <button type="button" className="cht-arch" onClick={() => setArch(!arch)}>{arch ? 'Hide archived' : 'Show archived (' + old + ')'}</button>}
          </Section>
        )}
        {(!s || g1.length > 0) && (
          <Section {...sec('groups', 'Groups', gr)} onNew={() => newPick('group')} newLabel="New group">
            {g1.length ? <ul>{g1.map(g => <Row key={g.id} c={g} on={g.id === here} pic={<Pair names={names(g)} />} sub={g.last ? preview(g.last) : g.members.length + ' people'} />)}</ul>
              : none('Make a group to chat with a few people at once. Only its members can read it.')}
          </Section>
        )}
        {(!s || d1.length > 0) && (
          <Section {...sec('dms', 'Direct messages', dm)} onNew={() => newPick('dm')} newLabel="New message">
            {d1.length ? <ul>{d1.map(d => <Row key={d.id} c={d} on={d.id === here} pic={<Face name={d.name} on={on.indexOf(d.uid) >= 0} />} sub={d.last ? preview(d.last, true) : 'No messages yet'} />)}</ul>
              : none('Private conversations show up here. Only the two of you can read them.')}
          </Section>
        )}
        {more.length > 0 && <section className="cht-sec"><div className="cht-sec-h"><h2>People</h2></div><ul>{more.map(p => <Row key={p.user_id} c={{ id: 'dm-' + p.user_id, name: p.display_name }} pic={<Face name={p.display_name} on={on.indexOf(p.user_id) >= 0} />} sub="Send a message" />)}</ul></section>}
        {s && !c1.length && !p1.length && !g1.length && !d1.length && !more.length && none('No chats or people match “' + q.trim() + '”.')}
      </div>
    </aside>
  );
}
