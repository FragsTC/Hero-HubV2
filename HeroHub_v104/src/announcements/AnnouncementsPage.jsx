// The Announcements page in React. Company news for the whole team: managers and admins post, everyone reads, reacts
// and, when a post asks for it, confirms they read it.
//
//   toolbar: live line, what needs you, and a switch for All / To confirm / Urgent (and Hidden for managers);
//   a one-line offer to turn on notifications on this device;
//   the posts: pinned first, then the latest. Each one shows who posted it and when, its priority, the text (long
//   ones fold), Got it, reactions, when it hides, and for managers who has seen it plus edit, pin and delete.
//   the composer: a sheet from the right on a laptop, from the bottom on a phone.
//
// Nothing moves on its own: posts fade in once, the filter thumb slides, sheets slide in. Transform and opacity only.
import { PageHero } from '../chrome/PageHero.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, Pills, Reveal, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { useAnn, act, bump, closeComposer, dismissBanner, enableNotifications, focusPost, openComposer } from './store.js';
import {
  PRIORITY, acked, blankForm, editPatch, endOfDay, filters, formOf, headline, initials, isExpired, isLong, isNew,
  needsMe, reactionList, seenOf, shortDate, visible, when
} from './model.js';

const STATUS = { live: 'Live', wait: 'Connecting…', off: 'Offline, showing the last update' };

export function AnnouncementsPage() {
  const s = useAnn();
  const list = useMemo(() => visible(s.items, s.admin), [s.items, s.admin]);
  const opts = useMemo(() => filters(list, s.me, s.admin), [list, s.me, s.admin]);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState({});          // long posts opened, and receipts opened (key 'seen-<id>')
  const [who, setWho] = useState(null);          // { id, em } for the reactions sheet
  const [pick, setPick] = useState(null);        // { id, rect } for the emoji picker
  const toggle = k => setOpen(o => Object.assign({}, o, { [k]: !o[k] }));

  const cur = opts.find(o => o.id === filter) || opts[0];
  useEffect(() => { if (!opts.some(o => o.id === filter)) setFilter('all'); }, [opts, filter]);
  const shown = list.filter(cur.keep);
  const pinned = filter === 'all' ? shown.filter(a => a.pinned && !isExpired(a)) : [];
  const rest = shown.filter(a => pinned.indexOf(a) < 0);

  // A notification link (#announcements:<id>): show everything, open that post and bring it into view.
  useEffect(() => {
    const id = s.focusId; if (!id || !s.loaded) return;
    if (!list.some(a => a.id === id)) { focusPost(null); return; }
    setFilter('all'); setOpen(o => Object.assign({}, o, { [id]: true }));
    const t = setTimeout(() => {
      const el = document.querySelector('#hq-ann-root [data-ra-post="' + CSS.escape(id) + '"]');
      if (el) { el.scrollIntoView({ block: 'center' }); const h = el.querySelector('h3'); if (h) try { h.focus({ preventScroll: true }); } catch (e) { /* old browser */ } }
      focusPost(null);
    }, 80);
    return () => clearTimeout(t);
  }, [s.focusId, s.loaded, list]);

  const head = headline(list, s.me, s.lastSeen);
  let i = 0;
  const post = a => <Post key={a.id} a={a} i={i++} s={s} open={open} toggle={toggle} onWho={(id, em) => setWho({ id, em })} onPick={(id, el) => setPick(p => p && p.id === id ? null : { id, el })} />;

  return (
    <div className={'rh ra' + (s.admin ? ' is-mgr' : ' is-tech')} data-no-tc>
      <h1 className="ra-title">Announcements</h1>
      <PageHero icon="speakerphone" title="Announcements" sub={list.length ? list.length + (list.length === 1 ? ' post' : ' posts') : 'No posts yet'} className="ra-hero" />
      <div className="ra-top">
        <span className={'ra-live is-' + s.status} aria-live="polite">{STATUS[s.status]}</span>
        {head && <span className="ra-head">{head}</span>}
        <span className="ra-gap" />
        {s.admin && <button type="button" className="rh-btn is-primary ra-new-ph" onClick={() => openComposer()}><Icon name="plus" size={15} /><span>New</span></button>}
        {list.length > 0 && <Pills id="ra-filter" label="Show" value={cur.id} onChange={setFilter} options={opts.map(o => ({ id: o.id, label: o.label, n: o.id === 'all' ? 0 : o.n }))} />}
      </div>

      {s.banner && (
        <div className="ra-banner" role="note">
          <Icon name="bell" size={18} />
          <span>Get a notification on this device when something urgent is posted.</span>
          <button type="button" className="rh-btn is-ghost" onClick={enableNotifications}>Turn on</button>
          <button type="button" className="rh-icon-btn" aria-label="Dismiss" onClick={dismissBanner}><Icon name="x" size={16} /></button>
        </div>
      )}

      {!list.length ? (
        !s.loaded ? <Skeleton /> : <Empty admin={s.admin} />
      ) : !shown.length ? (
        <p className="ra-none">{cur.id === 'confirm' ? 'Nothing to confirm. You’ve read everything that asked.' : cur.id === 'urgent' ? 'No urgent posts right now.' : 'Nothing here.'}</p>
      ) : (
        <div className="ra-feed">
          {pinned.length > 0 && <h2 className="ra-group">Pinned</h2>}
          <AnimatePresence initial={false}>{pinned.map(post)}</AnimatePresence>
          {pinned.length > 0 && rest.length > 0 && <h2 className="ra-group">Latest</h2>}
          <AnimatePresence initial={false}>{rest.map(post)}</AnimatePresence>
        </div>
      )}

      <Composer state={s.composer} />
      <WhoSheet who={who} items={s.items} onClose={() => setWho(null)} />
      {pick && <Picker pick={pick} items={s.items} onClose={() => setPick(null)} />}
    </div>
  );
}

// ---------- one post ----------
function Post({ a, i, s, open, toggle, onWho, onPick }) {
  const pr = a.priority || 'normal', expired = isExpired(a), mine = acked(a, s.me), long = isLong(a.body);
  const fresh = isNew(a, s.lastSeen) && !expired, seenKey = 'seen-' + a.id;
  const rx = s.admin ? seenOf(a, s.users) : null;
  const [busy, setBusy] = useState(false);
  const gotIt = () => { setBusy(true); Promise.resolve(act.ack(a.id)).finally(() => setBusy(false)); };
  return (
    <m.article layout="position" transition={SPRING} data-ra-post={a.id}
      className={'ra-post is-' + pr + (a.pinned ? ' is-pinned' : '') + (expired ? ' is-expired' : '') + (needsMe(a, s.me) ? ' needs-me' : '')}
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.03 } }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
      <header className="ra-post-head">
        <span className="ra-av" aria-hidden="true">{initials(a.author)}</span>
        <div className="ra-by">
          <b>{a.author || 'Team'}</b>
          <small>
            {when(a.ts)}
            {a.editedAt ? <span title={'Edited' + (a.editedBy ? ' by ' + a.editedBy : '') + ', ' + when(a.editedAt)}>, edited</span> : null}
            {fresh ? <strong className="ra-new">, new</strong> : null}
          </small>
        </div>
        <div className="ra-tags">
          {pr !== 'normal' && <span className={'ra-tag is-' + pr}>{PRIORITY[pr]}</span>}
          {a.pinned && <span className="ra-tag is-pin"><Icon name="pin" size={13} />Pinned</span>}
          {expired && <span className="ra-tag">Hidden</span>}
        </div>
        {s.admin && (
          <div className="ra-tools">
            {act.canEdit(a) && <button type="button" className="rh-icon-btn" title="Edit" aria-label="Edit" onClick={() => openComposer(a)}><Icon name="edit" size={17} /></button>}
            <button type="button" className={'rh-icon-btn' + (a.pinned ? ' is-on' : '')} title={a.pinned ? 'Unpin' : 'Pin to top'} aria-label={a.pinned ? 'Unpin' : 'Pin to top'} aria-pressed={!!a.pinned} onClick={() => act.pin(a.id)}><Icon name="pin" size={17} /></button>
            <button type="button" className="rh-icon-btn is-danger" title="Delete" aria-label="Delete" onClick={() => act.remove(a.id)}><Icon name="trash" size={17} /></button>
          </div>
        )}
      </header>

      <h3 tabIndex={-1}>{a.title}</h3>
      <div className={'ra-text' + (long && !open[a.id] ? ' is-clamped' : '')}>{a.body}</div>
      {long && <button type="button" className="rh-btn is-link ra-more" aria-expanded={!!open[a.id]} onClick={() => toggle(a.id)}>{open[a.id] ? 'Show less' : 'Read more'}</button>}

      {a.requireAck && (mine
        ? <p className="ra-done"><Icon name="check-circle" size={17} />You confirmed you read this</p>
        : !expired && <button type="button" className="rh-btn is-primary ra-ack" disabled={busy} onClick={gotIt}><Icon name="check" size={16} /><span>Got it</span></button>)}

      <Reactions a={a} expired={expired} onWho={onWho} onPick={onPick} />

      {(s.admin || (a.expiresTs && !expired)) && (
        <footer className="ra-foot">
          {a.expiresTs && !expired && <small>Hides after {shortDate(a.expiresTs)}</small>}
          {rx && (
            <button type="button" className="ra-seen" aria-expanded={!!open[seenKey]} onClick={() => toggle(seenKey)}>
              <span className="ra-bar" aria-hidden="true"><m.i initial={false} animate={{ scaleX: rx.expected.length ? rx.read.length / rx.expected.length : 0 }} transition={SPRING} /></span>
              Seen by {rx.read.length} of {rx.expected.length}{a.requireAck ? ', confirmed ' + rx.ack.length : ''}
              <Icon name="chevron-down" size={14} className={open[seenKey] ? 'is-up' : ''} />
            </button>
          )}
        </footer>
      )}
      {rx && (
        <Reveal open={!!open[seenKey]}>
          <dl className="ra-rx">
            <div><dt>Seen</dt><dd>{rx.read.length ? rx.read.join(', ') : 'Nobody yet'}</dd></div>
            <div><dt>Not yet</dt><dd>{rx.unread.length ? rx.unread.join(', ') : 'Everyone has seen it'}</dd></div>
            {a.requireAck && <div><dt>Haven’t confirmed</dt><dd>{rx.unacked.length ? rx.unacked.join(', ') : 'Everyone has confirmed'}</dd></div>}
          </dl>
        </Reveal>
      )}
    </m.article>
  );
}

function Reactions({ a, expired, onWho, onPick }) {
  const rows = reactionList(a, act.emojis(), act.isMe);
  // A hidden post takes no new reactions (the database refuses them from techs).
  if (expired && !rows.length) return null;
  return (
    <div className="ra-react" data-no-tc>
      {rows.map(r => (
        <span key={r.em} className={'ra-rc' + (r.mine ? ' is-mine' : '')}>
          <button type="button" className="ra-rc-em" aria-pressed={r.mine} aria-label={(r.mine ? 'Take back your ' : 'React with ') + r.em} onClick={() => act.react(a.id, r.em)}>{r.em}</button>
          <button type="button" className="ra-rc-n" title={r.names.join(', ')} aria-label={r.who.length + ' ' + r.em + ': ' + r.names.join(', ')} onClick={() => onWho(a.id, r.em)}>{r.who.length}</button>
        </span>
      ))}
      {!expired && <button type="button" className="ra-rc-add" data-ra-add={a.id} aria-label="Add reaction" title="Add reaction" onClick={e => onPick(a.id, e.currentTarget)}><Icon name="mood-smile" size={18} /></button>}
    </div>
  );
}

// ---------- the emoji picker ----------
function Picker({ pick, items, onClose }) {
  const box = useRef(null);
  const a = items.find(x => x.id === pick.id);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    const r = pick.el.getBoundingClientRect(), p = box.current;
    const w = p ? p.offsetWidth : 300, h = p ? p.offsetHeight : 100;
    let top = r.top - 10 - h; if (top < 10) top = r.bottom + 10;
    setPos({ top: Math.max(10, top), left: Math.min(Math.max(10, r.left - 80), window.innerWidth - w - 10) });
    const f = p && p.querySelector('button'); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
    const at = r.top;
    const out = e => { if (!box.current || box.current.contains(e.target) || pick.el.contains(e.target)) return; onClose(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); try { pick.el.focus(); } catch (x) { /* gone */ } } };
    const scroll = () => { if (!pick.el.isConnected || Math.abs(pick.el.getBoundingClientRect().top - at) > 12) onClose(); };
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true); window.addEventListener('scroll', scroll, true);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); window.removeEventListener('scroll', scroll, true); };
  }, [pick]);
  if (!a) return null;
  return createPortal(
    <m.div ref={box} className="ra-picker" role="group" aria-label="Pick a reaction" data-no-tc style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
      initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: pos ? 1 : 0, scale: pos ? 1 : 0.92 }} transition={SPRING}>
      {act.emojis().map(em => {
        const mine = (((a.reactions || {})[em]) || []).some(act.isMe);
        return <button key={em} type="button" className={mine ? 'is-mine' : ''} aria-label={'React with ' + em} aria-pressed={mine} onClick={() => { onClose(); act.react(a.id, em); }}>{em}</button>;
      })}
    </m.div>,
    document.body
  );
}

function WhoSheet({ who, items, onClose }) {
  const a = who && items.find(x => x.id === who.id);
  let rows = a ? reactionList(a, act.emojis(), act.isMe) : [];
  if (who && rows.length) { const k = rows.findIndex(r => r.em === who.em); if (k > 0) rows = [rows[k]].concat(rows.filter((_, j) => j !== k)); }
  return (
    <Sheet open={!!(who && rows.length)} title="Reactions" onClose={onClose}>
      <ul className="ra-who" data-no-tc>
        {rows.map(r => (
          <li key={r.em}><span className="ra-who-em" aria-hidden="true">{r.em}</span><div><b>{r.who.length + (r.who.length === 1 ? ' person' : ' people')}</b><span>{r.names.join(', ')}</span></div></li>
        ))}
      </ul>
    </Sheet>
  );
}

// ---------- new post and edit ----------
function Composer({ state }) {
  const post = state.post;
  const [f, setF] = useState(blankForm);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Each opening starts from the post being edited, or blank.
  useEffect(() => {
    if (!state.open) return;
    const next = post ? formOf(post) : blankForm();
    setF(next); setMore(!!(next.expires || next.pinned || next.requireAck)); setErr(''); setBusy(false);
  }, [state.n]);
  const set = (k, v) => { setErr(''); setF(o => Object.assign({}, o, { [k]: v })); };
  const save = async () => {
    if (!f.title.trim() || !f.body.trim()) { setErr('Fill in the title and the message.'); return; }
    setErr(''); setBusy(true);
    try {
      if (post) {
        const patch = editPatch(post, f);
        if (!Object.keys(patch).length) { closeComposer(); return; }
        if (await act.edit(post.id, patch)) { closeComposer(); act.snack('Announcement updated'); }
      } else {
        await act.create({ title: f.title, body: f.body, priority: f.priority, pinned: f.pinned, requireAck: f.requireAck, expiresTs: endOfDay(f.expires) });
        closeComposer(); act.snack(f.priority === 'urgent' ? 'Posted. Everyone gets a notification.' : 'Announcement posted');
      }
    } catch (e) {
      setErr('Couldn’t post it. ' + ((e && e.message) || 'Check your signal, then try again.'));
    } finally { setBusy(false); bump(); }
  };
  const footer = (
    <div className="rc-acts">
      <button type="button" className="rh-btn is-ghost" onClick={closeComposer}>Cancel</button>
      <button type="button" className="rh-btn is-primary" onClick={save} disabled={busy}>{post ? 'Save changes' : 'Post announcement'}</button>
    </div>
  );
  return (
    <Sheet open={state.open} title={post ? 'Edit announcement' : 'New announcement'} onClose={closeComposer} footer={footer}>
      <form className="ra-form" onSubmit={e => { e.preventDefault(); save(); }} noValidate>
        <label className="rc-field" htmlFor="ra-title"><span>Title</span>
          <input id="ra-title" data-rc-autofocus value={f.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Schedule change this Friday" maxLength={140} />
        </label>
        <label className="rc-field" htmlFor="ra-body"><span>Message</span>
          <textarea id="ra-body" rows={6} value={f.body} onChange={e => set('body', e.target.value)} placeholder="Write your announcement…" />
        </label>
        <div className="rc-field"><span id="ra-prio-l">Priority</span>
          <Pills id="ra-prio" label="Priority" value={f.priority} onChange={v => set('priority', v)} options={[{ id: 'normal', label: 'Normal' }, { id: 'important', label: 'Important' }, { id: 'urgent', label: 'Urgent' }]} />
          <small className="ra-help">{f.priority === 'urgent' ? 'Urgent sends a push notification to everyone.' : f.priority === 'important' ? 'Important stands out in the list. No notification.' : 'Shows in the list. No notification.'}</small>
        </div>
        <button type="button" className="rh-btn is-link ra-more-opts" aria-expanded={more} onClick={() => setMore(v => !v)}>More options<Icon name="chevron-down" size={14} className={more ? 'is-up' : ''} /></button>
        <Reveal open={more}>
          <div className="ra-opts">
            <label className="rc-field" htmlFor="ra-expires"><span>Hide after</span>
              <input id="ra-expires" type="date" value={f.expires} onChange={e => set('expires', e.target.value)} />
            </label>
            <label className="ra-check"><input type="checkbox" checked={f.pinned} onChange={e => set('pinned', e.target.checked)} /><span>Pin to top</span></label>
            <label className="ra-check"><input type="checkbox" checked={f.requireAck} onChange={e => set('requireAck', e.target.checked)} /><span>Ask everyone to confirm they read it</span></label>
          </div>
        </Reveal>
        {err && <p className="rc-err" role="alert"><Icon name="alert-triangle" size={16} />{err}</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

// ---------- empty and loading ----------
function Empty({ admin }) {
  return (
    <div className="ra-empty">
      <Icon name="speakerphone" size={26} />
      <b>No announcements right now</b>
      <small>{admin ? 'Post news, schedule changes or reminders for the whole team.' : 'Company news will show up here.'}</small>
      {admin && <button type="button" className="rh-btn is-primary" onClick={() => openComposer()}><Icon name="plus" size={15} /><span>Post an announcement</span></button>}
    </div>
  );
}
function Skeleton() {
  return <div className="ra-feed" aria-label="Loading">{[0, 1, 2].map(k => <div key={k} className="ra-post ra-skel"><span /><span /><span /></div>)}</div>;
}
