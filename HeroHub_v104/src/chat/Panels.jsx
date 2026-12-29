// Everything that opens over the chat: the message menu, reactions, emoji, pinned messages, new chats, project form,
// details, and the photo viewer.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Err, Field, Foot } from '../lib/SheetParts.jsx';
import { eng, media, me, isMgr, kindOf, people, online, line, titleOf, staff, first, cur } from './data.js';
import { useUi, setUi, openConv, usePage } from './store.js';
import { insert } from './Composer.jsx';
import { Face, IconBtn, Pop, useUrl } from './parts.jsx';

const close = () => setUi({ pop: null });
const shut = () => setUi({ sheet: null });
const say = (t, bad) => window.hhSnack(t, bad ? { kind: 'error' } : {});
const failed = e => say('Couldn’t save: ' + (e.message || e), true);

function MoreMenu({ id, at }) {
  const x = ((window.tcMessages || {})[cur()] || []).filter(y => String(y.id) === String(id))[0]; if (!x || x.deleted) return null;
  const pinned = window.tcPinList().some(p => p.id === String(id)), text = eng().split(x.text).text, priv = /^(dm|group)$/.test(kindOf(cur()));
  const item = (icon, label, run, bad) => <button key={label} type="button" role="menuitem" className={bad ? 'is-bad' : undefined} onClick={() => { close(); run(); }}><Icon name={icon} size={18} />{label}</button>;
  return (
    <Pop at={at} onClose={close} role="menu" label="Message actions" className="cht-menu" align={at.pointer ? 'left' : 'right'}>
      {!priv && <div className="cht-quick">{(window.TC_REACT_EMOJIS || []).filter((e, i) => [0, 2, 3, 4, 5, 7].indexOf(i) >= 0).map(e => <button key={e} type="button" role="menuitem" aria-label={'React ' + e} onClick={() => { close(); window._tcReact(x.id, e); }}>{e}</button>)}</div>}
      {item('reply', 'Reply', () => window.tcStartReply(id))}
      {item('pin', pinned ? 'Unpin message' : 'Pin message', () => window.tcTogglePin(id))}
      {text && item('document', 'Copy text', () => { try { navigator.clipboard.writeText(text).then(() => say('Copied'), () => say('Couldn’t copy.', true)); } catch (e) { say('Couldn’t copy.', true); } })}
      {window.tcCanEdit(id) && item('edit', 'Edit message', () => window.tcStartEdit(id))}
      {window.tcCanDelete(id) && item('trash', 'Delete message', () => window.tcDeleteMsg(id), true)}
    </Pop>
  );
}
const Emojis = ({ at, list, label, onPick }) => (
  <Pop at={at} onClose={close} label={label} className="cht-emoji">{list.map(e => <button key={e} type="button" aria-label={e} onClick={() => { close(); onPick(e); }}>{e}</button>)}</Pop>
);
function Pins({ at }) {
  const pins = window.tcPinList(), my = eng().user();
  return (
    <Pop at={at} onClose={close} label="Pinned messages" className="cht-pins">
      <h3>Pinned messages</h3>
      {pins.length ? pins.map(p => <button key={p.id} type="button" onClick={() => { close(); window.tcJumpTo(p.id); }}>
        <b>{p.msg ? (p.msg.sender === my ? 'You' : p.msg.sender) : 'Older message'}</b><span>{p.msg ? line(p.msg) : 'From before the messages loaded here'}</span>{p.by && <small>Pinned by {p.by === my ? 'you' : first(p.by)}</small>}</button>)
        : <p>Nothing pinned yet. Open a message’s menu and choose Pin message.</p>}
    </Pop>
  );
}

const PICK = {
  dm: { title: 'New message' }, group: { title: 'New group', go: 'Create group' }, add: { title: 'Add people', go: 'Add' }, team: { title: 'Project team', go: 'Save team' }
};
function Pick({ mode, id }) {
  const was = mode === 'team' ? (window.tcProject(id) || {}).members || [] : [];
  const [q, setQ] = useState(''), [sel, setSel] = useState(was), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const skip = mode === 'add' ? window.tcGroupMembers(id).map(p => p.uid) : [], on = online(), P = PICK[mode];
  const list = (mode === 'team' ? staff() : window.tcStaffForDm()).filter(p => skip.indexOf(p.user_id) < 0 && p.display_name.toLowerCase().indexOf(q.trim().toLowerCase()) >= 0);
  const save = async () => {
    if (mode === 'group' && !name.trim()) { setErr('Give the group a name.'); return; }
    if (mode !== 'team' && !sel.length) { setErr('Pick at least one person.'); return; }
    setBusy(true); setErr('');
    try {
      if (mode === 'team') { await window.tcProjectTeam(id, sel.filter(u => was.indexOf(u) < 0), was.filter(u => sel.indexOf(u) < 0)); say('Team saved'); shut(); }
      else if (mode === 'add') { await window.tcGroupAdd(id, sel); shut(); }
      else openConv('gr-' + await window.tcGroupCreate(name.trim(), sel));
    } catch (e) { setErr('Couldn’t save: ' + (e.message || e)); setBusy(false); }
  };
  return (
    <Sheet open title={P.title} sub={mode === 'team' ? (window.tcProject(id) || {}).name : mode === 'add' ? window.tcGroupName(id) : null} onClose={shut} className="cht-sheet"
      footer={P.go && <><span className="cht-picked" aria-live="polite">{sel.length ? sel.length + (mode === 'team' ? ' on the team' : ' selected') : ''}</span><Foot onClose={shut} busy={busy} label={P.go} onSave={save} /></>}>
      {mode === 'team' && <p className="cht-help">The team gets a notification for every message in this project. Everyone else can still read and post.</p>}
      {mode === 'group' && <Field label="Group name" req htmlFor="cht-gname"><input id="cht-gname" data-rc-autofocus maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Raleigh crew" autoComplete="off" /></Field>}
      <label className="cht-find is-sheet"><Icon name="search" size={18} /><input id="cht-people" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search people" aria-label="Search people" autoComplete="off" data-rc-autofocus={mode === 'dm' || undefined} /></label>
      <Err text={err} />
      <ul className="cht-people">{list.map(p => {
        const got = sel.indexOf(p.user_id) >= 0, pick = () => { setErr(''); setSel(got ? sel.filter(u => u !== p.user_id) : sel.concat(p.user_id)); };
        return <li key={p.user_id}><button type="button" data-uid={p.user_id} role={mode === 'dm' ? undefined : 'checkbox'} aria-checked={mode === 'dm' ? undefined : got} onClick={mode === 'dm' ? () => openConv('dm-' + p.user_id) : pick}>
          <Face name={p.display_name} on={on.indexOf(p.user_id) >= 0} /><span><b>{p.display_name}</b><small>{titleOf(p)}</small></span>{mode !== 'dm' && <i className="cht-tick" aria-hidden="true">{got && <Icon name="check" size={16} />}</i>}</button></li>;
      })}</ul>
      {!list.length && <p className="cht-none">{q ? 'No one matches “' + q.trim() + '”.' : mode === 'add' ? 'Everyone is already in this group.' : 'No teammates to show.'}</p>}
    </Sheet>
  );
}
function Project({ id }) {
  const p = id ? window.tcProject(id) || {} : {}, [name, setName] = useState(p.name || ''), [where, setWhere] = useState(p.location || ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) { setErr('Give the project a name.'); return; }
    setBusy(true); setErr('');
    try {
      const got = await window.tcProjectSave(id || null, name.trim(), where.trim(), p.status || 'active');
      if (id) shut(); else { openConv(got); setUi({ sheet: { kind: 'pick', mode: 'team', id: got } }); }
    } catch (e) { setErr('Couldn’t save: ' + (e.message || e)); setBusy(false); }
  };
  return (
    <Sheet open title={id ? 'Edit project' : 'New project channel'} onClose={shut} className="cht-sheet" footer={<Foot onClose={shut} busy={busy} label={id ? 'Save' : 'Create channel'} onSave={save} />}>
      <p className="cht-help">A channel for one big job. The whole team can read it and post updates, photos and videos. Archive it when the job is done.</p>
      <Err text={err} />
      <Field label="Project name" req htmlFor="cht-pname"><input id="cht-pname" data-rc-autofocus maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Crabtree Valley Mall" autoComplete="off" /></Field>
      <Field label="Address or location" htmlFor="cht-ploc"><input id="cht-ploc" maxLength={200} value={where} onChange={e => setWhere(e.target.value)} placeholder="e.g. 4325 Glenwood Ave, Raleigh" autoComplete="off" /></Field>
    </Sheet>
  );
}
function Rename({ id }) {
  const [name, setName] = useState(window.tcGroupName(id)), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { if (!name.trim()) { setErr('Give the group a name.'); return; } setBusy(true); try { await window.tcGroupRename(id, name.trim()); shut(); } catch (e) { setErr('Couldn’t save: ' + (e.message || e)); setBusy(false); } };
  return (
    <Sheet open title="Rename group" onClose={shut} className="cht-sheet" footer={<Foot onClose={shut} busy={busy} label="Save" onSave={save} />}>
      <Err text={err} /><Field label="Group name" req htmlFor="cht-rname"><input id="cht-rname" data-rc-autofocus maxLength={60} value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></Field>
    </Sheet>
  );
}

// Who is in the conversation, online first, and what you can change about it.
function Info() {
  usePage();
  const id = cur(), k = kindOf(id), on = online(), my = me().uid, pj = k === 'project' ? window.tcProject(id) : null, up = p => on.indexOf(p.uid) >= 0;
  const list = people(id).sort((a, b) => up(b) - up(a) || a.name.localeCompare(b.name));
  const go = (icon, label, run, bad) => <button key={label} type="button" className={bad ? 'is-bad' : undefined} onClick={run}><Icon name={icon} size={20} />{label}</button>;
  const status = async (s, ask) => { if (ask && !await window.hqConfirm(ask, { ok: 'Archive' })) return; try { await window.tcProjectSave(id, pj.name, pj.location, s); say(s === 'archived' ? 'Project archived' : 'Project reopened'); } catch (e) { failed(e); } };
  const leaveGroup = async () => { if (!await window.hqConfirm('Leave “' + window.tcGroupName(id) + '”? You won’t see its messages any more unless someone adds you back.', { ok: 'Leave', danger: true })) return; try { await window.tcGroupLeave(id); shut(); } catch (e) { failed(e); } };
  const leaveTeam = async () => { if (!await window.hqConfirm('Leave the team for “' + pj.name + '”? You can still read and post. You just won’t get a notification for every message.', { ok: 'Leave' })) return; try { await window.tcProjectTeam(id, [], [my]); say('You left the team'); } catch (e) { failed(e); } };
  const acts = [];
  if (k === 'group') acts.push(go('user-plus', 'Add people', () => setUi({ sheet: { kind: 'pick', mode: 'add', id } })), go('edit', 'Rename group', () => setUi({ sheet: { kind: 'rename', id } })), go('logout', 'Leave group', leaveGroup, true));
  if (pj && isMgr()) acts.push(go('user-plus', 'Add or remove people', () => setUi({ sheet: { kind: 'pick', mode: 'team', id } })), go('edit', 'Edit name and address', () => setUi({ sheet: { kind: 'project', id } })),
    pj.status === 'active' ? go('history', 'Archive (job finished)', () => status('archived', 'Archive “' + pj.name + '”? Everyone can still read it, but no one can post until it’s reopened.')) : go('refresh', 'Reopen project', () => status('active')));
  else if (pj && (pj.members || []).indexOf(my) >= 0) acts.push(go('logout', 'Leave the team', leaveTeam, true));
  return (
    <Sheet open title={eng().convName(id)} sub={pj ? pj.location : k === 'dm' ? 'Only the two of you can read this' : null} onClose={shut} className="cht-sheet">
      {acts.length > 0 && <div className="cht-acts">{acts}</div>}
      <h3 className="cht-h3">{k === 'project' ? 'Team' : k === 'dm' ? 'People' : 'Members'}{k !== 'dm' && list.length > 0 && <span>{list.length}</span>}</h3>
      {list.length ? <ul className="cht-people">{list.map(p => <li key={p.uid}><div><Face name={p.name} on={up(p)} /><span><b>{p.name}{p.uid === my ? ' (you)' : ''}</b><small>{[p.title, up(p) && 'Online'].filter(Boolean).join(', ')}</small></span></div></li>)}</ul> : <p className="cht-none">No team yet. Everyone can still read and post.</p>}
    </Sheet>
  );
}

function Viewer({ view }) {
  const { list, at } = view, a = list[at], url = useUrl(a), x = useRef(null), many = list.length > 1;
  const end = () => setUi({ view: null }), step = d => setUi({ view: { list, at: (at + d + list.length) % list.length } });
  useEffect(() => {
    const back = document.activeElement; x.current.querySelector('button').focus();
    return () => { if (back && back.isConnected) back.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const key = e => {
      if (e.key === 'Escape') { e.stopPropagation(); end(); } else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'Tab') { const f = Array.from(x.current.querySelectorAll('button, a')), i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
    };
    document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true);
  }, [at]);
  return (
    <m.div ref={x} className="cht-view" role="dialog" aria-modal="true" aria-label="Photo" data-no-tc onClick={e => { if (e.target === e.currentTarget) end(); }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
      <IconBtn icon="x" label="Close" size={24} className="is-x" onClick={end} />
      {url && <a className="cht-ib is-dl" href={url} target="_blank" rel="noopener noreferrer" aria-label="Open the original" title="Open the original"><Icon name="document" size={22} /></a>}
      {url && <img key={at} src={url} alt={a.name || 'Photo'} />}
      {many && <IconBtn icon="chevron-left" label="Previous photo" size={26} className="is-prev" onClick={() => step(-1)} />}
      {many && <IconBtn icon="chevron-right" label="Next photo" size={26} className="is-next" onClick={() => step(1)} />}
    </m.div>
  );
}

export function Panels() {
  const { pop, sheet, view } = useUi();
  return (
    <>
      {pop && pop.kind === 'more' && <MoreMenu key={pop.id} {...pop} />}
      {pop && pop.kind === 'react' && <Emojis key={pop.id} at={pop.at} label="Pick a reaction" list={window.TC_REACT_EMOJIS} onPick={e => window._tcReact(pop.id, e)} />}
      {pop && pop.kind === 'emoji' && <Emojis at={pop.at} label="Emoji" list={eng().emojis} onPick={insert} />}
      {pop && pop.kind === 'pins' && <Pins at={pop.at} />}
      {sheet && sheet.kind === 'pick' && <Pick key={sheet.mode} mode={sheet.mode} id={sheet.id || cur()} />}
      {sheet && sheet.kind === 'project' && <Project id={sheet.id} />}
      {sheet && sheet.kind === 'rename' && <Rename id={sheet.id} />}
      {sheet && sheet.kind === 'info' && <Info />}
      {createPortal(<AnimatePresence>{view && <Viewer key="view" view={view} />}</AnimatePresence>, document.body)}
    </>
  );
}
