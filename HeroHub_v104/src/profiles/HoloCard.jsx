// The profile card: one person as a card that tilts under the mouse, with a foil sheen and a soft glare that follow
// the pointer. The tilt is for computers (a mouse that can hover) and only for the card in the middle of the
// carousel (Deck.jsx); on phones and tablets the card stays flat.
//
// Written from scratch for Hero HQ. The idea of a holographic profile card comes from Arc (uiarc.dev); no code from
// it is used. House rules kept: only transform and opacity move, nothing bounces, and nothing moves on its own:
// the card is flat until the mouse is over it. "Reduce motion" gets the card with no tilt.
//
// What it shows comes from what the directory already has (name, role, truck, hire date, skills, photo) plus this
// month's points from window.hqPoints, the same totals the Leaderboard uses.
import React, { useEffect, useState } from 'react';
import { useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { ini } from './data.js';

const DESK = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';
const TILT = 9;                                         // degrees at the card's edge
const SOFT = { stiffness: 260, damping: 32, mass: 0.6 }; // settles without a bounce
const PLACE = ['1st', '2nd', '3rd'];

// True on a computer with a mouse. Follows the window: a laptop docked to a touch screen changes its answer.
export function useDesk() {
  const [on, setOn] = useState(() => !!(window.matchMedia && window.matchMedia(DESK).matches));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(DESK), f = () => setOn(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', f); else mq.addListener(f);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', f); else mq.removeListener(f); };
  }, []);
  return on;
}

// This month's points for everyone, by staff id: { total, place (1 is first), upsells, reviews, asked }.
// One read per visit to the page. Null until it answers; if it fails the cards simply carry no points.
export function useMonthPoints(want) {
  const [by, setBy] = useState(null);
  useEffect(() => {
    if (!want || typeof window.hqPoints !== 'function' || typeof window.hqPointRange !== 'function') { if (want) setBy({}); return undefined; }
    let live = true;
    const r = window.hqPointRange('month', 0);
    Promise.resolve().then(() => window.hqPoints(r.from, r.to)).then(list => {
      if (!live) return;
      const out = {};
      (list || []).slice().sort((a, b) => b.total - a.total).forEach((p, i) => {
        if (p.total > 0) out[String(p.staff_id).toLowerCase()] = { total: p.total, place: i + 1, upsells: p.upsells, reviews: p.reviews, asked: p.asked };
      });
      setBy(out);
    }, () => { if (live) setBy({}); });
    return () => { live = false; };
  }, [want]);
  return by;
}

function usePhoto(key) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true; setUrl('');
    if (key && window.hqProfilePhoto) window.hqProfilePhoto.url(key).then(u => { if (live && u) setUrl(u); }, () => {});
    return () => { live = false; };
  }, [key]);
  return url;
}

const num = v => Number(v || 0).toLocaleString('en-US');
function sinceOf(d) {
  const y = /^(\d{4})/.exec(String(d || ''));
  return y ? 'With Window Hero since ' + y[1] : '';
}

// The card itself: tilt, foil and glare around whatever is put inside. The Hero Club Members page uses it too.
// `top` 1, 2 or 3 gives the gold, silver or bronze edge.
export function HoloShell({ id, top, tilt, label, children }) {
  const still = useReducedMotion();
  // Where the pointer is on the card, 0 to 1 each way. 0.5 is the middle, which is also "not hovering".
  const px = useMotionValue(0.5), py = useMotionValue(0.5), over = useMotionValue(0);
  const sx = useSpring(px, SOFT), sy = useSpring(py, SOFT), so = useSpring(over, SOFT);
  const rotateY = useTransform(sx, [0, 1], [-TILT, TILT]);
  const rotateX = useTransform(sy, [0, 1], [TILT * 0.8, -TILT * 0.8]);
  // The glare and foil layers are bigger than the card and slide under the pointer (transform only, no repaint).
  const gx = useTransform(sx, [0, 1], ['-30%', '30%']), gy = useTransform(sy, [0, 1], ['-30%', '30%']);
  const fx = useTransform(sx, [0, 1], ['12%', '-12%']), fy = useTransform(sy, [0, 1], ['12%', '-12%']);
  const glare = useTransform(so, [0, 1], [0, 0.9]), foil = useTransform(so, [0, 1], [0.08, 0.22]);

  const move = e => {
    if (still) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    py.set(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
    over.set(1);
  };
  // A card that leaves the middle settles flat.
  useEffect(() => { if (!tilt) { px.set(0.5); py.set(0.5); over.set(0); } }, [tilt]);
  const leave = () => { px.set(0.5); py.set(0.5); over.set(0); };

  return (
    <div className="rpf-holo-wrap" onMouseMove={tilt ? move : undefined} onMouseLeave={leave} data-rpf-holo={id}>
      <m.div className={'rpf-holo' + (top ? ' is-top' + top : '')} role="img" aria-label={label}
        style={still ? undefined : { rotateX, rotateY, transformPerspective: 1100 }}>
        {children}
        {still ? <i className="rpf-holo-foil is-still" aria-hidden="true" /> : <m.i className="rpf-holo-foil" aria-hidden="true" style={{ x: fx, y: fy, opacity: foil }} />}
        {!still && <m.i className="rpf-holo-glare" aria-hidden="true" style={{ x: gx, y: gy, opacity: glare }} />}
      </m.div>
    </div>
  );
}

export function HoloCard({ x, pts, tilt }) {
  const photo = usePhoto(x && x.photo);
  const top = pts && pts.place <= 3 ? pts.place : 0;
  const sub = [x.role || 'Team member', x.truck].filter(Boolean).join(' · ');
  const since = sinceOf(x.hireDate);
  const skills = Array.isArray(x.skills) ? x.skills.slice(0, 4).join(' · ') : '';
  const stats = pts ? [[num(pts.total), pts.total === 1 ? 'Point' : 'Points'], [num(pts.upsells), pts.upsells === 1 ? 'Upsell' : 'Upsells'], [num(pts.reviews), pts.reviews === 1 ? '5★ review' : '5★ reviews']] : null;
  const said = (x.name || 'Unnamed') + ', ' + sub + (pts ? ', ' + num(pts.total) + ' points this month, ' + (top ? PLACE[top - 1] : 'number ' + pts.place) + ' on the leaderboard' : '');

  return (
    <HoloShell id={x.id} top={top} tilt={tilt} label={said}>
        <div className="rpf-holo-art">
          <i className="rpf-holo-ring is-a" aria-hidden="true" /><i className="rpf-holo-ring is-b" aria-hidden="true" />
          <img className="rpf-holo-mark" src="assets/hero-hq-mark-white.svg" alt="" width="60" height="28" draggable="false" decoding="async" />
          {pts && <span className="rpf-holo-place">{top ? PLACE[top - 1] + ' this month' : 'No. ' + pts.place + ' this month'}</span>}
          {photo ? <img className="rpf-holo-photo" src={photo} alt="" draggable="false" decoding="async" /> : <span className="rpf-holo-ini" aria-hidden="true">{ini(x.name)}</span>}
        </div>
        <div className="rpf-holo-body">
          <b className="rpf-holo-name">{x.name || 'Unnamed'}</b>
          <span className="rpf-holo-sub">{sub}</span>
          {since && <span className="rpf-holo-since">{since}</span>}
          <i className="rpf-holo-line" aria-hidden="true" />
          {stats ? (
            <span className="rpf-holo-stats">{stats.map(s => <span key={s[1]}><b>{s[0]}</b><small>{s[1]}</small></span>)}</span>
          ) : <span className="rpf-holo-none">{x.inactive ? 'Access is off' : 'No points yet this month'}</span>}
          {skills && <span className="rpf-holo-skills">{skills}</span>}
        </div>
    </HoloShell>
  );
}
