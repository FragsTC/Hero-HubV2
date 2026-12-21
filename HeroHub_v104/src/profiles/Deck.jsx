// The front of the Team Directory: everyone's card in one carousel. The person in the middle is the one the page is
// about; their ways to reach them and their details sit right under the card, with no click to open.
//
// Move it with the arrows, a drag or swipe, a click on a card at the side, the row of faces, or the arrow keys.
// The faces are for computers; phones show "3 of 12" instead (Tim, Dec 21), with buttons only a screen reader finds.
// The order is this month's points, then names. With six or more people it goes round. Only transform and opacity
// move, on the motion kit's timing, and nothing moves on its own.
import React, { useEffect, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { Button, Icon } from '../home/ui/index.jsx';
import { DUR, EASE, KIT } from '../lib/motion-kit.jsx';
import { HoloCard } from './HoloCard.jsx';

const GLIDE = { type: 'tween', duration: DUR.slow, ease: EASE };
const Chevron = ({ back }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>
);

// How far card i is from the middle, and how many cards show on each side. Going round needs one hidden card at the
// far end, so a card never crosses the stage in view.
export function layout(n) {
  const loop = n >= 6, side = loop ? Math.min(3, Math.floor((n - 1) / 2) - 1) : Math.min(3, n - 1);
  return { loop, side, off: (i, at) => { let o = i - at; if (loop) { o = ((o % n) + n) % n; if (o > n / 2) o -= n; } return o; } };
}

// Another page can put its own cards in it (src/members does): `card` draws one, `label` and `one` name them, and `id`
// keeps its panel and its sliding mark apart from this page's.
export function Deck({ list, at, onPick, points, desk, phone, face, panel, card, id = 'rpf', label = 'Team cards', one = 'person' }) {
  const n = list.length, x = list[at], { loop, side, off } = layout(n);
  const rail = useRef(null), dragged = useRef(false);
  const step = phone ? 232 : 250;
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);

  const go = d => {
    let to = at + d;
    if (loop) to = ((to % n) + n) % n; else to = Math.max(0, Math.min(n - 1, to));
    if (to !== at) onPick(list[to].id);
    return to;
  };
  const key = e => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    const to = go(d), r = rail.current;
    if (r && r.contains(document.activeElement)) { const b = r.querySelectorAll('[role="tab"]')[to]; if (b) b.focus({ preventScroll: true }); }
  };
  // Keep the chosen face in view in its own row (never scrolls the page).
  useEffect(() => {
    const r = rail.current, b = r && r.querySelector('[aria-selected="true"]');
    if (b) r.scrollTo({ left: b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2 });
  }, [x.id, n]);

  return (
    <section className="rpf-deck" aria-label={label} onKeyDown={key} data-rpf-deck={x.id}>
      <div className="rpf-stage">
        <m.div className="rpf-track" drag={n > 1 ? 'x' : false} dragSnapToOrigin dragMomentum={false} dragElastic={1}
          dragTransition={{ bounceStiffness: 400, bounceDamping: 40 }}
          onPointerDownCapture={() => { dragged.current = false; }} onDragStart={() => { dragged.current = true; }}
          onDragEnd={(e, i) => {
            const far = i.offset.x + i.velocity.x * 0.15;
            if (Math.abs(far) > 60) go(-Math.sign(far) * Math.max(1, Math.min(side || 1, Math.round(Math.abs(far) / step))));
          }}>
          {list.map((p, i) => {
            const o = off(i, at), far = Math.abs(o);
            if (far > side + 1) return null;
            const to = { x: o * step - Math.sign(o) * Math.max(0, far - 1) * 70, scale: 1 - Math.min(far, 4) * 0.13, rotateY: o ? -Math.sign(o) * 16 : 0, opacity: far > side ? 0 : 1 };
            return (
              <m.div key={p.id} className={'rpf-slot' + (o ? '' : ' is-on')} style={{ zIndex: 10 - far, transformPerspective: 1400 }}
                initial={{ ...to, opacity: ready ? 0 : to.opacity }} animate={to} transition={GLIDE} aria-hidden={o ? true : undefined}
                onClick={o && far <= side ? () => { if (!dragged.current) onPick(p.id); } : undefined} data-rpf-slot={p.id}>
                {card ? card(p, desk && !o) : <HoloCard x={p} pts={points(p)} tilt={desk && !o} />}
                <m.i className="rpf-dim" aria-hidden="true" initial={false} animate={{ opacity: Math.min(0.66, far * 0.24) }} transition={GLIDE} />
              </m.div>
            );
          })}
        </m.div>
        {n > 1 && !phone && <>
          <button type="button" className="rpf-nav is-back" onClick={() => go(-1)} disabled={!loop && at === 0} aria-label={'Previous ' + one}><Chevron back /></button>
          <button type="button" className="rpf-nav is-next" onClick={() => go(1)} disabled={!loop && at === n - 1} aria-label={'Next ' + one}><Chevron /></button>
        </>}
      </div>
      {n > 1 && phone && (
        <div className="rpf-count">
          <button type="button" className="rpf-sr" onClick={() => go(-1)}>{'Previous ' + one}</button>
          <span aria-live="polite" data-rpf-count>{at + 1} of {n}</span>
          <button type="button" className="rpf-sr" onClick={() => go(1)}>{'Next ' + one}</button>
        </div>
      )}
      {n > 1 && !phone && (
        <div className="rpf-rail" ref={rail} role="tablist" aria-label={'Pick a ' + one}>
          {list.map((p, i) => (
            <button key={p.id} type="button" role="tab" aria-selected={i === at} aria-controls={id + '-panel'} tabIndex={i === at ? 0 : -1} aria-label={p.name || 'Unnamed'} title={p.name || ''} className="rpf-railb" onClick={() => onPick(p.id)}>
              {i === at && <m.i layoutId={id + '-rail-on'} className="rpf-rail-on" transition={KIT.move} aria-hidden="true" />}
              {face(p)}
            </button>
          ))}
        </div>
      )}
      <m.div key={x.id} id={id + '-panel'} className="rpf-panel" role={n > 1 && !phone ? 'tabpanel' : 'group'} aria-label={x.name || 'Unnamed'} initial={ready ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: DUR.fast }}>
        {panel(x)}
      </m.div>
    </section>
  );
}

// The ways to act on the person in the middle: call and email first, then a shout out, then Edit.
export function Reach({ x, canEdit, onEdit, mine }) {
  const tel = String(x.phone || '').replace(/[^0-9+]/g, '');
  return (
    <div className="rpf-reach">
      {tel && <a className="rh-btn is-main" href={'tel:' + tel}><span>Call</span><b>{x.phone}</b></a>}
      {x.email && <a className="rh-btn is-alt" href={'mailto:' + x.email} title={x.email}>Email</a>}
      <button type="button" className="rh-btn is-alt" onClick={() => window.hhShoutOpen && window.hhShoutOpen(x.name || '')}><Icon name="star" size={16} />Shout out</button>
      {canEdit && <Button kind="ghost" icon="edit" onClick={onEdit}>{mine ? 'Edit mine' : 'Edit'}</Button>}
    </div>
  );
}
