// The Announcements page in React: a bulletin feed with a docked accountability rail. Company news for the whole team:
// managers and admins post, everyone reads, reacts and, when a post asks for it, confirms they read it.
//
//   the pending strip: sticks to the top while any post still needs you to confirm it, with a jump to the next one;
//   toolbar: live line, what needs you, and a switch for All / To confirm / Urgent (and Hidden for managers);
//   a one-line offer to turn on notifications on this device;
//   the feed: one reading column (820px measure) split by hairlines, no boxed cards. Pinned first, then the latest.
//     Each post shows who posted it and when, its tags, the text (long ones fold), reactions, "X / Y confirmed" and
//     the Confirm button. Opening a post (a click, or keeping it on screen for a moment) records that you saw it;
//     only the Confirm button records a confirmation, stamped with the post's version.
//   the rail (wide screens; a sheet on phones and laptops): who confirmed, who only saw it, who hasn't, with exact
//     times, and for managers a Nudge that reminds everyone still pending (bell + phone push) and shows who got one.
//   the composer: a sheet from the right on a laptop, from the bottom on a phone.
//
// Motion: transform and opacity only, plus shared layoutId for the filter thumb and the selected post's accent bar
// (layout needs the domMax feature set, which index.jsx loads through LazyMotion; domAnimation has no layout).
// MotionConfig reducedMotion="user" in index.jsx turns every slide into a plain swap when the person asks for less.
import { useLegacy } from '../chrome/store.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, Pills, Reveal, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { useMedia } from '../checks/useMedia.js';
import { useAnn, act, bump, closeComposer, dismissBanner, enableNotifications, focusPost, openComposer } from './store.js';
import {
  PRIORITY, ackOf, isAuthor, blankForm, editPatch, endOfDay, filters, formOf, headline, initials, isExpired, isLong, isNew,
  needsMe, railOf, reactionList, shortDate, stamp, visible, when
} from './model.js';

const STATUS = { live: 'Live', wait: 'Connecting…', off: 'Offline, showing the last update' };
const PRESS = { type: 'spring', stiffness: 700, damping: 30, mass: 0.6 };      // a crisp press
const STAMP = { type: 'spring', stiffness: 520, damping: 26, mass: 0.7 };      // the confirmed stamp landing
const RAIL = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };
const SEEN_AFTER = 1200;                                                        // ms on screen before it counts as seen

export function AnnouncementsPage() {
  const s = useAnn();
  const wide = useMedia('(min-width: 1180px)');
  const phone = useMedia('(max-width: 1023px)');   // phones: PhoneView (slim header, card deck, feed)
  const list = useMemo(() => visible(s.items, s.admin), [s.items, s.admin]);
  const opts = useMemo(() => filters(list, s.me, s.admin), [list, s.me, s.admin]);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState({});          // long posts opened
  const [selId, setSelId] = useState(null);
  const [railSheet, setRailSheet] = useState(false);
  const [who, setWho] = useState(null);          // { id, em } for the reactions sheet
  const [pick, setPick] = useState(null);        // { id, el } for the emoji picker
  const toggle = k => setOpen(o => Object.assign({}, o, { [k]: !o[k] }));

  const cur = opts.find(o => o.id === filter) || opts[0];
  useEffect(() => { if (!opts.some(o => o.id === filter)) setFilter('all'); }, [opts, filter]);
  const shown = list.filter(cur.keep);
  const pinned = filter === 'all' ? shown.filter(a => a.pinned && !isExpired(a)) : [];
  const rest = shown.filter(a => pinned.indexOf(a) < 0);
  const mine = list.filter(a => needsMe(a, s.me));

  // The selected post: what you picked, else the first that needs you, else the first one showing.
  const sel = list.find(a => a.id === selId) || mine[0] || shown[0] || null;

  const select = (id, how) => {
    setSelId(id);
    act.seen(id);
    if (how === 'rail' && !wide) setRailSheet(true);
  };
  const goTo = id => {
    setFilter('all'); setSelId(id); act.seen(id);
    setTimeout(() => {
      const el = document.querySelector('#hq-ann-root [data-ra-post="' + CSS.escape(id) + '"]');
      if (el) { el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); const h = el.querySelector('h3'); if (h) try { h.focus({ preventScroll: true }); } catch (e) { /* old browser */ } }
    }, 60);
  };

  // A notification link (#announcements:<id>): show everything, open that post and bring it into view.
  useEffect(() => {
    const id = s.focusId; if (!id || !s.loaded) return;
    if (!list.some(a => a.id === id)) { focusPost(null); return; }
    setOpen(o => Object.assign({}, o, { [id]: true }));
    goTo(id);
    const t = setTimeout(() => focusPost(null), 120);
    return () => clearTimeout(t);
  }, [s.focusId, s.loaded, list]);

  const head = headline(list, s.me, s.lastSeen);
  let i = 0;
  const post = a => (
    <Post key={a.id} a={a} i={i++} s={s} open={open} toggle={toggle} selected={!!sel && sel.id === a.id}
      onSelect={select} onWho={(id, em) => setWho({ id, em })} onPick={(id, el) => setPick(p => p && p.id === id ? null : { id, el })} />
  );

  const onWho = (id, em) => setWho({ id, em });
  const onPick = (id, el) => setPick(p => p && p.id === id ? null : { id, el });
  const sheets = (
    <>
      {!wide && (
        <Sheet open={railSheet && !!sel} title="Who has read it" sub={sel ? sel.title : ''} onClose={() => setRailSheet(false)} className="ra-rail-sheet">
          {sel && <Rail a={sel} s={s} inSheet />}
        </Sheet>
      )}
      <Composer state={s.composer} />
      <WhoSheet who={who} items={s.items} onClose={() => setWho(null)} />
      {pick && <Picker pick={pick} items={s.items} onClose={() => setPick(null)} />}
    </>
  );

  // Phones and small tablets get their own layout (PhoneView); wider screens the feed with the docked rail. The root
  // and the sheets stay put either way, so crossing the breakpoint (a tablet turned, a window resized) keeps a draft.
  return (
    <div className={'rh ra' + (phone ? ' rap' : '') + (s.admin ? ' is-mgr' : ' is-tech') + (wide ? ' is-wide' : '')} data-no-tc>
      {phone ? (
        <PhoneView s={s} list={list} opts={opts} cur={cur} setFilter={setFilter} shown={shown} mine={mine}
          onSelect={select} onWho={onWho} onPick={onPick} />
      ) : (<>
      <h1 className="ra-title">Announcements</h1>

      <AnimatePresence initial={false}>
        {mine.length > 0 && (
          <m.div key="strip" className="ra-strip" role="status" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={SPRING}>
            <span className="ra-strip-dot" aria-hidden="true" />
            <span className="ra-strip-t"><b>{mine.length}</b> {mine.length === 1 ? 'post needs' : 'posts need'} you to confirm you read {mine.length === 1 ? 'it' : 'them'}</span>
            <m.button type="button" className="ra-strip-go" whileTap={{ scale: 0.96 }} transition={PRESS}
              onClick={() => goTo((mine.find(a => !sel || a.id !== sel.id) || mine[0]).id)}>
              <span>Review{mine.length > 1 ? ' next' : ''}</span><Icon name="chevron-right" size={15} />
            </m.button>
          </m.div>
        )}
      </AnimatePresence>

      <header className="ra-top">
        <div className="ra-top-l">
          <h2 className="ra-h">Announcements</h2>
          <span className={'ra-live is-' + s.status} aria-live="polite"><i aria-hidden="true" />{STATUS[s.status]}</span>
          {head && !mine.length && <span className="ra-head">{head}</span>}
        </div>
        <span className="ra-gap" />
        {list.length > 0 && <Pills id="ra-filter" label="Show" value={cur.id} onChange={setFilter} options={opts.map(o => ({ id: o.id, label: o.label, n: o.id === 'all' ? 0 : o.n }))} />}
        {s.admin && (
          <m.button type="button" className="ra-newbtn" onClick={() => openComposer()} whileHover={{ y: -1 }} whileTap={{ scale: 0.96 }} transition={PRESS}>
            <Icon name="plus" size={15} /><span>New announcement</span>
          </m.button>
        )}
      </header>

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
      ) : (
        <div className="ra-work">
          <main className="ra-feed" aria-label="Announcements">
            {!shown.length ? (
              <p className="ra-none">{cur.id === 'confirm' ? 'Nothing to confirm. You’ve read everything that asked.' : cur.id === 'urgent' ? 'No urgent posts right now.' : 'Nothing here.'}</p>
            ) : (
              <>
                {pinned.length > 0 && <h2 className="ra-group">Pinned</h2>}
                <AnimatePresence initial={false}>{pinned.map(post)}</AnimatePresence>
                {pinned.length > 0 && rest.length > 0 && <h2 className="ra-group">Latest</h2>}
                <AnimatePresence initial={false}>{rest.map(post)}</AnimatePresence>
              </>
            )}
          </main>
          {wide && (
            <aside className="ra-rail" aria-label="Who has read it">
              <AnimatePresence mode="wait" initial={false}>
                {sel && (
                  <m.div key={sel.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} transition={RAIL}>
                    <Rail a={sel} s={s} />
                  </m.div>
                )}
              </AnimatePresence>
            </aside>
          )}
        </div>
      )}
      </>)}
      {sheets}
    </div>
  );
}

// ---------- phones and small tablets (up to 1023px): slim header, filter rail, the card deck, the feed ----------
// Tim's phone spec (Dec 18): no blue header box. A slim header on the page itself (title, a live line with the urgent
// count, search and the bell), one row of filter pills, then a stacked deck of the posts that still need you to
// confirm them. The top card is in focus and the rest peek out under it. You confirm by holding the button for about
// half a second; it stamps "Confirmed", the count goes up, the card flies off and the next one comes forward. Once the
// deck is empty it fades and the feed slides up. Below it, the rest of the posts as a hairline list with "Seen by".
// Confirming records the same versioned confirmation as the desktop button (act.ack); the deck reads needsMe.
const DOT = { all: 'sky', confirm: 'amber', urgent: 'rose', hidden: 'mute' };
const HOLD_MS = 450;
const FLY = { duration: 0.34, ease: [0.4, 0, 0.2, 1] };
function unreadBell() { try { return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; } catch (e) { return 0; } }
const deckKey = a => a.id + ':' + (Math.max(1, +a.version || 1));

function PhoneView({ s, list, opts, cur, setFilter, shown, mine, onSelect, onWho, onPick }) {
  const reduce = useReducedMotion();
  const bell = useLegacy(unreadBell);
  const urgent = list.filter(a => a.priority === 'urgent' && !isExpired(a)).length;

  // held: confirmed here and still showing its stamp; gone: flown off. Keyed by post and version, so a post a manager
  // asks everyone to confirm again comes back onto the deck.
  const [held, setHeld] = useState({});
  const [gone, setGone] = useState({});
  const want = mine.filter(cur.keep);
  const deck = list.filter(a => !gone[deckKey(a)] && (held[deckKey(a)] || want.indexOf(a) >= 0));
  const left = deck.filter(a => !held[deckKey(a)]).length;
  const feed = shown.filter(a => deck.indexOf(a) < 0);

  const confirm = a => {
    const k = deckKey(a);
    setHeld(h => Object.assign({}, h, { [k]: Date.now() }));
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* no haptics */ }
    Promise.resolve(act.ack(a.id)).then(() => bump(), () => {
      setHeld(h => { const n = Object.assign({}, h); delete n[k]; return n; });
      act.snack('Couldn’t save your confirmation. Try again.', { kind: 'error' });
    });
    setTimeout(() => setGone(g => Object.assign({}, g, { [k]: true })), reduce ? 350 : 750);
  };

  const status = s.status === 'live' ? 'Live' : STATUS[s.status];
  return (
    <>
      <header className="rap-top">
        <div className="rap-tl">
          <h2 className="rap-h">Announcements</h2>
          <span className={'rap-live is-' + s.status} aria-live="polite">
            <i className="rap-pulse" aria-hidden="true">
              {s.status === 'live' && !reduce && <m.i initial={{ scale: 1, opacity: 0.55 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }} />}
            </i>
            <span>{status}{urgent > 0 && <> · <b>{urgent}</b> urgent</>}</span>
          </span>
        </div>
        <div className="rap-tr">
          {/* Managers post with the phone's floating + button, which opens the same composer. */}
          <m.button type="button" className="rap-ib" data-pgh="search" aria-label="Search" whileTap={{ scale: 0.92 }} transition={PRESS}><Icon name="search" size={20} /></m.button>
          <m.button type="button" className="rap-ib" data-pgh="bell" aria-label={'Notifications' + (bell ? ', ' + bell + ' unread' : '')} whileTap={{ scale: 0.92 }} transition={PRESS}>
            <Icon name="bell" size={20} />{bell > 0 && <i className="rap-dot" aria-hidden="true" />}
          </m.button>
        </div>
      </header>

      {list.length > 0 && (
        <div className="rap-filters" role="tablist" aria-label="Show">
          {opts.map(o => {
            const on = o.id === cur.id;
            return (
              <button key={o.id} type="button" role="tab" aria-selected={on} className={'rap-f' + (on ? ' is-on' : '')} onClick={() => setFilter(o.id)}>
                {on && <m.span layoutId="rap-f-pill" className="rap-f-pill" transition={SPRING} aria-hidden="true" />}
                <span className={'rap-f-dot is-' + (DOT[o.id] || 'mute')} aria-hidden="true" />
                <span>{o.label}</span>
                <span className="rap-f-n">{o.n}</span>
              </button>
            );
          })}
        </div>
      )}

      {s.banner && (
        <div className="ra-banner rap-banner" role="note">
          <Icon name="bell" size={18} />
          <span>Get a notification on this device when something urgent is posted.</span>
          <button type="button" className="rh-btn is-ghost" onClick={enableNotifications}>Turn on</button>
          <button type="button" className="rh-icon-btn" aria-label="Dismiss" onClick={dismissBanner}><Icon name="x" size={16} /></button>
        </div>
      )}

      {!list.length ? (!s.loaded ? <Skeleton /> : <Empty admin={s.admin} />) : (
        <>
          <AnimatePresence initial={false} mode="popLayout">
            {deck.length > 0 && (
              <m.section key="deck" className="rap-deck" aria-label="Needs your confirmation" layout="position"
                initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.22 } }} transition={SPRING}>
                <div className="rap-deck-head">
                  <span className="rap-deck-dot" aria-hidden="true" />
                  <span>{left ? <><b>{left}</b> {left === 1 ? 'needs' : 'need'} your confirmation</> : 'All confirmed'}</span>
                </div>
                <div className="rap-stack" style={{ paddingBottom: Math.min(deck.length - 1, 2) * 10 }}>
                  <AnimatePresence initial={false}>
                    {deck.slice(0, 3).map((a, i) => (
                      <DeckCard key={a.id} a={a} depth={i} n={deck.length} s={s} reduce={reduce} heldAt={held[deckKey(a)]}
                        onConfirm={() => confirm(a)} onSelect={onSelect} onWho={onWho} onPick={onPick} />
                    ))}
                  </AnimatePresence>
                </div>
              </m.section>
            )}
          </AnimatePresence>

          <m.div layout="position" transition={SPRING} className="rap-feed">
            {feed.length > 0 && deck.length > 0 && <h2 className="rap-group">Everything else</h2>}
            {!feed.length && !deck.length && (
              <p className="rap-none">{cur.id === 'confirm' ? 'Nothing to confirm. You’ve read everything that asked.' : cur.id === 'urgent' ? 'No urgent posts right now.' : 'Nothing here.'}</p>
            )}
            <AnimatePresence initial={false}>
              {feed.map((a, i) => <FeedRow key={a.id} a={a} i={i} s={s} onSelect={onSelect} onWho={onWho} onPick={onPick} />)}
            </AnimatePresence>
          </m.div>
        </>
      )}
    </>
  );
}

// One card of the deck. Only the front card has its content; the ones behind are empty shells that peek out under it.
function DeckCard({ a, depth, n, s, reduce, heldAt, onConfirm, onSelect, onWho, onPick }) {
  const front = depth === 0;
  const r = useMemo(() => railOf(a, s.staff, s.me), [a, s.staff, s.me]);
  const done = r.done + (heldAt && !ackOf(a, s.me) ? 1 : 0);
  const [open, setOpen] = useState(false);
  // In front and on screen for a moment counts as seen.
  useEffect(() => {
    if (!front) return undefined;
    const t = setTimeout(() => { if (document.visibilityState === 'visible') act.seen(a.id); }, SEEN_AFTER);
    return () => clearTimeout(t);
  }, [front, a.id]);
  const urgent = a.priority === 'urgent';
  return (
    <m.article className={'rap-card' + (front ? ' is-front' : ' is-back') + (urgent ? ' is-urgent' : '')} data-ra-post={front ? a.id : undefined}
      aria-hidden={front ? undefined : true} style={{ zIndex: 10 - depth }}
      initial={{ opacity: 0, scale: 0.9, y: 30 }}
      animate={{ opacity: 1, scale: 1 - depth * 0.05, y: depth * 10 }}
      exit={reduce ? { opacity: 0, transition: { duration: 0.15 } } : { opacity: 0, x: 380, rotate: 9, transition: FLY }}
      transition={SPRING}>
      {front && (
        <>
          <div className="rap-card-top">
            <span className={'rap-badge' + (urgent ? ' is-urgent' : '')}>{urgent ? 'Urgent · Requires action' : 'Requires action'}</span>
            {n > 1 && <span className="rap-pos">1 of {n}</span>}
          </div>
          <div className="rap-auth">
            <span className="ra-av" aria-hidden="true">{initials(a.author)}</span>
            <div className="rap-by"><b>{a.author || 'Team'}</b><small>{when(a.ts)}{a.pinned ? ' · Pinned' : ''}</small></div>
          </div>
          <h3 tabIndex={-1}>{a.title}</h3>
          <p className={'rap-body' + (open ? ' is-open' : '')}>{a.body}</p>
          {isLong(a.body) && <button type="button" className="rh-btn is-link rap-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Show less' : 'Read more'}</button>}
          <div className="rap-card-mid">
            <Reactions a={a} expired={false} onWho={onWho} onPick={onPick} />
            {r.total > 0 && (
              <button type="button" className="rap-conf" onClick={() => onSelect(a.id, 'rail')} aria-label={done + ' of ' + r.total + ' confirmed. Show who'}>
                <AnimatePresence mode="popLayout" initial={false}>
                  <m.b key={done} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={STAMP}>{done}</m.b>
                </AnimatePresence>
                <span>/ {r.total} confirmed</span>
              </button>
            )}
          </div>
          <div className="rap-card-act">
            <AnimatePresence mode="wait" initial={false}>
              {heldAt ? (
                <m.div key="done" className="rap-done" role="status" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={STAMP}>
                  <m.span className="ra-stamp-ic" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={Object.assign({ delay: 0.05 }, STAMP)}><Icon name="check" size={16} /></m.span>
                  <span>Confirmed</span>
                </m.div>
              ) : (
                <m.div key="hold" exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.1 } }}>
                  <HoldAck onDone={onConfirm} reduce={reduce} />
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </>
      )}
    </m.article>
  );
}

// Press and hold for HOLD_MS: an emerald fill sweeps across (scaleX from the left); let go early and it drains back.
// A keyboard or screen reader press (a click with no pointer behind it) confirms straight away.
function HoldAck({ onDone, reduce }) {
  const [holding, setHolding] = useState(false);
  const t = useRef(null);
  const stop = () => { if (t.current) { clearTimeout(t.current); t.current = null; } setHolding(false); };
  const start = e => {
    if (e.button > 0) return;
    stop(); setHolding(true);
    t.current = setTimeout(() => { t.current = null; setHolding(false); onDone(); }, HOLD_MS);
  };
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const fill = reduce ? { opacity: holding ? 1 : 0 } : { scaleX: holding ? 1 : 0 };
  return (
    <m.button type="button" className={'rap-hold' + (holding ? ' is-holding' : '')} aria-label="Hold to confirm you read this"
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onClick={e => { if (e.detail === 0) onDone(); }} onContextMenu={e => e.preventDefault()}
      animate={{ scale: holding ? 0.97 : 1 }} transition={PRESS}>
      <m.span className={'rap-hold-fill' + (reduce ? ' is-fade' : '')} aria-hidden="true" initial={false} animate={fill}
        transition={holding ? { duration: HOLD_MS / 1000, ease: 'linear' } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }} />
      <span className="rap-hold-t"><Icon name="check" size={18} />{holding ? 'Keep holding…' : 'Hold to confirm'}</span>
    </m.button>
  );
}

// One post in the phone feed: who and when, tags, the headline, a short preview (tap to read it all), reactions, and
// "Seen by X of Y". Tapping the count opens who has read it.
function FeedRow({ a, i, s, onSelect, onWho, onPick }) {
  const [open, setOpen] = useState(false);
  const r = useMemo(() => railOf(a, s.staff, s.me), [a, s.staff, s.me]);
  const seenN = r.ask ? r.confirmed.length + r.seen.length : r.seen.length;
  const expired = isExpired(a), pr = a.priority || 'normal', mineAck = a.requireAck ? ackOf(a, s.me) : null;
  const el = useRef(null);
  useEffect(() => {
    const node = el.current; if (!node || typeof IntersectionObserver !== 'function') return undefined;
    let t = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && document.visibilityState === 'visible') { if (!t) t = setTimeout(() => { act.seen(a.id); io.disconnect(); }, SEEN_AFTER); }
      else if (t) { clearTimeout(t); t = null; }
    }, { threshold: 0.6 });
    io.observe(node);
    return () => { io.disconnect(); if (t) clearTimeout(t); };
  }, [a.id]);
  const tap = e => {
    if (e.target.closest('button, a, input, textarea, select, .ra-picker')) return;
    setOpen(o => !o); onSelect(a.id);
  };
  return (
    <m.article ref={el} layout="position" data-ra-post={a.id} onClick={tap} tabIndex={0} aria-expanded={open}
      onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setOpen(o => !o); onSelect(a.id); } }}
      className={'rap-row is-' + pr + (expired ? ' is-expired' : '')}
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: Object.assign({ delay: Math.min(i, 6) * 0.03 }, SPRING) }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
      <header className="rap-row-h">
        <span className="ra-av is-sm" aria-hidden="true">{initials(a.author)}</span>
        <div className="rap-by"><b>{a.author || 'Team'}</b><small>{when(a.ts)}{a.editedAt ? ', edited' : ''}</small></div>
        <div className="rap-tags">
          {pr !== 'normal' && <span className={'ra-tag is-' + pr}>{PRIORITY[pr]}</span>}
          {a.pinned && <span className="ra-tag is-pin"><Icon name="pin" size={12} />Pinned</span>}
          {expired && <span className="ra-tag">Hidden</span>}
        </div>
      </header>
      <h3 tabIndex={-1}>{a.title}</h3>
      <p className={'rap-prev' + (open ? ' is-open' : '')}>{a.body}</p>
      <div className="rap-row-f">
        <Reactions a={a} expired={expired} onWho={onWho} onPick={onPick} />
        <span className="ra-gap" />
        {r.total > 0 && (
          <button type="button" className="rap-seen" onClick={() => onSelect(a.id, 'rail')} aria-label={'Seen by ' + seenN + ' of ' + r.total + (r.ask ? ', ' + r.done + ' confirmed' : '') + '. Show who'}>
            Seen by <b>{seenN}</b> of {r.total}{r.ask && <> · <b>{r.done}</b> confirmed</>}
          </button>
        )}
      </div>
      {mineAck && <small className="rap-mine"><Icon name="check" size={13} />You confirmed {stamp(mineAck.ts)}</small>}
      {s.admin && (
        <div className="rap-tools">
          {act.canEdit(a) && <button type="button" className="rh-icon-btn" title="Edit" aria-label="Edit" onClick={() => openComposer(a)}><Icon name="edit" size={17} /></button>}
          <button type="button" className={'rh-icon-btn' + (a.pinned ? ' is-on' : '')} title={a.pinned ? 'Unpin' : 'Pin to top'} aria-label={a.pinned ? 'Unpin' : 'Pin to top'} aria-pressed={!!a.pinned} onClick={() => act.pin(a.id)}><Icon name="pin" size={17} /></button>
          <button type="button" className="rh-icon-btn is-danger" title="Delete" aria-label="Delete" onClick={() => act.remove(a.id)}><Icon name="trash" size={17} /></button>
        </div>
      )}
    </m.article>
  );
}

// ---------- one post ----------
function Post({ a, i, s, open, toggle, selected, onSelect, onWho, onPick }) {
  const pr = a.priority || 'normal', expired = isExpired(a), long = isLong(a.body);
  const fresh = isNew(a, s.lastSeen) && !expired;
  const rail = useMemo(() => railOf(a, s.staff, s.me), [a, s.staff, s.me]);
  const el = useRef(null);

  // Passive "seen": the post has been at least 60% on screen for a moment (or you clicked it, in onSelect).
  useEffect(() => {
    const node = el.current; if (!node || typeof IntersectionObserver !== 'function') return undefined;
    let t = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && document.visibilityState === 'visible') { if (!t) t = setTimeout(() => { act.seen(a.id); io.disconnect(); }, SEEN_AFTER); }
      else if (t) { clearTimeout(t); t = null; }
    }, { threshold: 0.6 });
    io.observe(node);
    return () => { io.disconnect(); if (t) clearTimeout(t); };
  }, [a.id]);

  const pickMe = e => {
    if (e.target.closest('button, a, input, textarea, select, .ra-picker')) return;
    onSelect(a.id);
  };
  return (
    <m.article ref={el} layout="position" transition={SPRING} data-ra-post={a.id} onClick={pickMe}
      onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onSelect(a.id); } }}
      tabIndex={0} aria-current={selected || undefined}
      className={'ra-post is-' + pr + (a.pinned ? ' is-pinned' : '') + (expired ? ' is-expired' : '') + (needsMe(a, s.me) ? ' needs-me' : '') + (selected ? ' is-sel' : '')}
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.03 } }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
      {selected && <m.span layoutId="ra-sel-bar" className="ra-sel-bar" transition={SPRING} aria-hidden="true" />}
      <div className="ra-measure">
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
            {a.requireAck && !expired && <span className="ra-tag is-ask">To confirm</span>}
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

        <div className="ra-post-foot">
          <Reactions a={a} expired={expired} onWho={onWho} onPick={onPick} />
          <span className="ra-gap" />
          {rail.total > 0 && (
            <button type="button" className={'ra-count' + (rail.ask ? ' is-ask' : '')} onClick={() => onSelect(a.id, 'rail')}
              aria-label={(rail.ask ? rail.done + ' of ' + rail.total + ' confirmed' : 'Seen by ' + rail.done + ' of ' + rail.total) + '. Show who'}>
              <span className="ra-bar" aria-hidden="true"><m.i initial={false} animate={{ scaleX: rail.total ? rail.done / rail.total : 0 }} transition={SPRING} /></span>
              <span className="ra-count-n">{rail.done} / {rail.total}</span>
              <span>{rail.ask ? 'confirmed' : 'seen'}</span>
            </button>
          )}
          {a.requireAck && !expired && !isAuthor(a, s.me) && <Ack a={a} me={s.me} />}
        </div>
        {a.expiresTs && !expired && <small className="ra-hides">Hides after {shortDate(a.expiresTs)}</small>}
      </div>
    </m.article>
  );
}

// The Confirm button, and the stamp it turns into. The swap is instant (the save follows); a failed save swaps back.
function Ack({ a, me }) {
  const real = ackOf(a, me);
  const [optimistic, setOptimistic] = useState(null);
  useEffect(() => { if (real) setOptimistic(null); }, [!!real]);
  const done = real || optimistic;
  const go = () => {
    setOptimistic({ ts: Date.now() });
    Promise.resolve(act.ack(a.id)).then(() => { bump(); }, () => setOptimistic(null));
  };
  return (
    <AnimatePresence mode="wait" initial={false}>
      {done ? (
        <m.span key="done" className="ra-stamp" role="status" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={STAMP}>
          <m.span className="ra-stamp-ic" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={Object.assign({ delay: 0.06 }, STAMP)}><Icon name="check" size={14} /></m.span>
          <span>Confirmed</span>
          <span className="ra-stamp-t">{stamp(done.ts)}</span>
        </m.span>
      ) : (
        <m.button key="btn" type="button" className="rh-btn is-primary ra-ack" onClick={go}
          whileHover={{ y: -1 }} whileTap={{ scale: 0.95 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.1 } }} transition={PRESS}>
          <Icon name="check" size={16} /><span>Confirm &amp; acknowledge</span>
        </m.button>
      )}
    </AnimatePresence>
  );
}

// ---------- the accountability rail ----------
function Rail({ a, s, inSheet }) {
  const r = useMemo(() => railOf(a, s.staff, s.me), [a, s.staff, s.me]);
  const tabs = r.ask
    ? [{ id: 'confirmed', label: 'Confirmed', n: r.confirmed.length, rows: r.confirmed }, { id: 'seen', label: 'Seen only', n: r.seen.length, rows: r.seen }, { id: 'pending', label: 'Pending', n: r.pending.length, rows: r.pending }]
    : [{ id: 'seen', label: 'Seen', n: r.seen.length, rows: r.seen }, { id: 'pending', label: 'Not yet', n: r.pending.length, rows: r.pending }];
  const first = s.admin && r.toNudge ? (r.ask && r.pending.length === 0 ? 'seen' : 'pending') : tabs[0].id;
  const [tab, setTab] = useState(first);
  useEffect(() => { setTab(first); }, [a.id]);
  const cur = tabs.find(t => t.id === tab) || tabs[0];
  const pct = r.total ? r.done / r.total : 0;
  return (
    <div className="ra-rail-in">
      {!inSheet && (
        <header className="ra-rail-head">
          <small>{r.ask ? 'Confirmations' : 'Read receipts'}</small>
          <h2>{a.title}</h2>
        </header>
      )}
      <div className="ra-prog">
        <div className="ra-prog-n"><b>{r.done}</b><span> of {r.total} {r.ask ? 'confirmed' : 'have seen it'}</span><em>{Math.round(pct * 100)}%</em></div>
        <span className="ra-prog-bar" aria-hidden="true"><m.i initial={false} animate={{ scaleX: pct }} transition={SPRING} /></span>
      </div>
      <Pills id={'ra-rail' + (inSheet ? '-s' : '')} label="Show people" value={cur.id} onChange={setTab} options={tabs.map(t => ({ id: t.id, label: t.label, n: t.n }))} />
      <AnimatePresence mode="wait" initial={false}>
        <m.ul key={cur.id} className="ra-people" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
          {cur.rows.length ? cur.rows.map(p => (
            <li key={p.name}>
              <span className="ra-av is-sm" aria-hidden="true">{p.initials}</span>
              <div className="ra-person"><b>{p.name}</b>{(p.title || p.role) && <small>{p.title || roleWord(p.role)}</small>}</div>
              <span className="ra-when">
                {p.ts ? <time dateTime={new Date(p.ts).toISOString()}>{stamp(p.ts)}</time> : null}
                {p.nudged ? <small className="ra-nudged"><Icon name="bell" size={12} />Nudged {stamp(p.nudged)}</small> : (!p.ts ? <small>Not yet</small> : null)}
              </span>
            </li>
          )) : <li className="ra-people-none">{emptyLine(cur.id, r.ask)}</li>}
        </m.ul>
      </AnimatePresence>
      <Dispatch a={a} r={r} admin={s.admin} />
    </div>
  );
}
function roleWord(r) { return { admin: 'Admin', manager: 'Manager', field: 'Field tech', tech: 'Field tech', sales: 'Sales', lead: 'Crew lead' }[r] || ''; }
function emptyLine(tab, ask) {
  if (tab === 'confirmed') return 'Nobody has confirmed yet.';
  if (tab === 'seen') return ask ? 'Nobody is stuck between seeing and confirming.' : 'Nobody has opened it yet.';
  return ask ? 'Everyone has seen it.' : 'Everyone has seen it.';
}

// Notifications and follow-up: what went out when it was posted, the last reminder, and (managers) the Nudge button.
function Dispatch({ a, r, admin }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);       // { n, at } just now, for the button's thank-you state
  useEffect(() => { setSent(null); }, [a.id]);
  const nudgedCount = Object.keys(a.nudges || {}).length;
  const go = async () => {
    setBusy(true);
    try {
      const n = await act.nudge(a.id);
      setSent({ n, at: Date.now() });
      act.snack(n ? 'Reminder sent to ' + n + (n === 1 ? ' person' : ' people') : 'Everyone pending got a reminder in the last 30 minutes');
      setTimeout(() => setSent(null), 2600);
    } catch (e) {
      const missing = e && (e.code === 'PGRST202' || /hub_announcement_nudge|not available|Could not find the function/i.test(e.message || ''));
      act.snack(missing ? 'Nudges turn on after the database update.' : 'Couldn’t send the reminder. ' + ((e && e.message) || ''), { kind: 'error' });
    } finally { setBusy(false); }
  };
  return (
    <div className="ra-dispatch">
      <h3>Notifications</h3>
      <ul className="ra-sent">
        <li><Icon name={a.priority === 'urgent' ? 'speakerphone' : 'info'} size={15} />
          <span>{a.priority === 'urgent' ? 'Push sent to everyone when it was posted' : 'No push when posted (only urgent posts send one)'}</span></li>
        {nudgedCount > 0 && <li><Icon name="bell" size={15} /><span>Reminded {nudgedCount} {nudgedCount === 1 ? 'person' : 'people'}{r.lastNudge ? ', last ' + stamp(r.lastNudge) : ''}</span></li>}
      </ul>
      {admin && r.toNudge > 0 && !isExpired(a) && (
        <m.button type="button" className={'rh-btn ra-nudge' + (sent ? ' is-sent' : '')} onClick={go} disabled={busy}
          whileTap={busy ? undefined : { scale: 0.97 }} transition={PRESS}>
          <AnimatePresence mode="wait" initial={false}>
            <m.span key={sent ? 'sent' : 'go'} className="ra-nudge-t" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }}>
              <Icon name={sent ? 'check' : 'bell'} size={16} />
              {sent ? (sent.n ? 'Reminder sent to ' + sent.n : 'Already reminded') : busy ? 'Sending…' : r.ask ? 'Nudge ' + r.toNudge + ' who haven’t confirmed' : 'Nudge ' + r.toNudge + ' who haven’t seen it'}
            </m.span>
          </AnimatePresence>
        </m.button>
      )}
      {r.toNudge === 0 && r.total > 0 && <p className="ra-all-done"><Icon name="check-circle" size={16} />{r.ask ? 'Everyone has confirmed' : 'Everyone has seen it'}</p>}
    </div>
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
          <m.button type="button" className="ra-rc-em" whileTap={{ scale: 0.88 }} transition={PRESS} aria-pressed={r.mine} aria-label={(r.mine ? 'Take back your ' : 'React with ') + r.em} onClick={() => act.react(a.id, r.em)}>{r.em}</m.button>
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
function Toggle({ on, onChange, label, help, id }) {
  return (
    <div className="ra-toggle">
      <div className="ra-toggle-l"><label htmlFor={id}>{label}</label>{help && <small>{help}</small>}</div>
      <m.button id={id} type="button" role="switch" aria-checked={!!on} className={'sb-switch' + (on ? ' is-on' : '')} onClick={() => onChange(!on)} whileTap={{ scale: 0.94 }} transition={PRESS}><span /></m.button>
    </div>
  );
}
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
    setF(next); setMore(!!next.expires); setErr(''); setBusy(false);
  }, [state.n]);
  const set = (k, v) => { setErr(''); setF(o => Object.assign({}, o, { [k]: v })); };
  const wordsChanged = !!post && (f.title.trim() !== (post.title || '') || f.body.trim() !== String(post.body || '').trim());
  const save = async () => {
    if (!f.title.trim() || !f.body.trim()) { setErr('Fill in the title and the message.'); return; }
    setErr(''); setBusy(true);
    try {
      if (post) {
        const patch = editPatch(post, f);
        if (!Object.keys(patch).length) { closeComposer(); return; }
        if (await act.edit(post.id, patch)) { closeComposer(); act.snack(patch.reconfirm ? 'Updated. Everyone has to confirm it again.' : 'Announcement updated'); }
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
      <m.button type="button" className="rh-btn is-primary" onClick={save} disabled={busy} whileTap={busy ? undefined : { scale: 0.96 }} transition={PRESS}>{post ? 'Save changes' : 'Post announcement'}</m.button>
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
        <div className="ra-toggles">
          <Toggle id="ra-ack-sw" on={f.requireAck} onChange={v => set('requireAck', v)} label="Requires acknowledgment" help="Everyone taps Confirm. You see who has and can nudge the rest." />
          <AnimatePresence initial={false}>
            {post && post.requireAck && f.requireAck && wordsChanged && (
              <m.div key="re" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                <Toggle id="ra-reconfirm-sw" on={f.reconfirm} onChange={v => set('reconfirm', v)} label="Ask everyone to confirm again" help="Use this when the change matters. Earlier confirmations stop counting." />
              </m.div>
            )}
          </AnimatePresence>
          <Toggle id="ra-pin-sw" on={f.pinned} onChange={v => set('pinned', v)} label="Pin to top" help="Stays above newer posts until you unpin it." />
        </div>
        <button type="button" className="rh-btn is-link ra-more-opts" aria-expanded={more} onClick={() => setMore(v => !v)}>Hide after a date<Icon name="chevron-down" size={14} className={more ? 'is-up' : ''} /></button>
        <Reveal open={more}>
          <div className="ra-opts">
            <label className="rc-field" htmlFor="ra-expires"><span>Hide after</span>
              <input id="ra-expires" type="date" value={f.expires} onChange={e => set('expires', e.target.value)} />
            </label>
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
