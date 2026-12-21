// Under the card on a computer: the person's locker. Their real details, shown as the things they are: the shirt and
// jacket hang on the rail with the size on a tag at the collar, the birthday is a wall calendar, time on the crew is a ring
// filling toward the next anniversary, shout outs are notes taped to the back wall, and the numbers to call sit on the
// shelf at the bottom. Nothing here is made up: a thing we don't know says so.
//
// Motion: the gear swings once when the locker opens and when the mouse brushes it, the ring draws once, and a birthday
// or work anniversary today throws confetti once. Then it all hangs still. Reduced motion turns every bit of it off.
import React, { useEffect, useMemo, useState } from 'react';
import { useAnimationControls, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { DUR, EASE, KIT } from '../lib/motion-kit.jsx';
import { useTick } from '../lib/use-tick.js';
import { Copy, day } from './About.jsx';
import './locker.css';

const DAY = 86400000;
const parse = v => { const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return d ? new Date(+d[1], +d[2] - 1, +d[3]) : null; };
const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const gap = (a, b) => Math.round((midnight(b) - midnight(a)) / DAY);
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const digits = v => String(v || '').replace(/[^0-9+]/g, '');
// The next time a month and day comes round, today included.
export function nextOf(d, now) {
  const t = midnight(now); let n = new Date(t.getFullYear(), d.getMonth(), d.getDate());
  if (n < t) n = new Date(t.getFullYear() + 1, d.getMonth(), d.getDate());
  return n;
}
// Time on the crew: the figure for the ring, how far round it is, and what is coming.
export function tenure(hired, now) {
  if (!hired) return null;
  const t = midnight(now);
  if (hired > t) return { n: gap(t, hired), unit: 'days to go', part: 0, line: 'Starts ' + day(iso(hired), true) };
  const next = nextOf(hired, t), today = gap(t, next) === 0;
  const years = next.getFullYear() - hired.getFullYear() - (today ? 0 : 1);
  const prev = new Date(next.getFullYear() - 1, hired.getMonth(), hired.getDate());
  const part = today ? 1 : gap(prev, t) / gap(prev, next);
  let months = (t.getFullYear() - hired.getFullYear()) * 12 + t.getMonth() - hired.getMonth(); if (t.getDate() < hired.getDate()) months--;
  const days = gap(hired, t);
  const [n, unit] = years > 0 ? [years, years === 1 ? 'year' : 'years'] : months > 0 ? [months, months === 1 ? 'month' : 'months'] : [days, days === 1 ? 'day' : 'days'];
  return { n, unit, part, today: today && years > 0, line: today && years > 0 ? plural(years, 'year') + ' today' : plural(years + 1, 'year') + ' on ' + next.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
}
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

// Everyone's shout outs, read once and shared as people flick through the cards. A new one sent from here reloads it.
function useShouts(x) {
  const tick = useTick(['hq:home-refresh']);
  const [all, setAll] = useState(null);
  useEffect(() => {
    let live = true;
    if (!window.HubDB || !window.HubDB.getMap) { setAll([]); return undefined; }
    window.HubDB.getMap('hub_recognition').then(o => { if (live) setAll(Object.values(o || {})); }, () => { if (live) setAll([]); });
    return () => { live = false; };
  }, [tick]);
  return useMemo(() => {
    if (!all) return null;
    const id = String(x.staffId || '').toLowerCase(), name = String(x.name || '').trim().toLowerCase();
    const mine = all.filter(r => r && (r.to_id ? String(r.to_id).toLowerCase() === id : String(r.to || '').trim().toLowerCase() === name));
    const when = r => Number(r.ts) || Date.parse(r.date) || 0;
    return {
      notes: mine.filter(r => r.kind !== 'tech_of_month' && r.reason).sort((a, b) => when(b) - when(a)),
      tom: mine.filter(r => r.kind === 'tech_of_month' && r.month).sort((a, b) => String(b.month).localeCompare(String(a.month)))[0]
    };
  }, [all, x.staffId, x.name]);
}

function useBalance(x) {
  const tick = useTick(['hq:uniforms-changed']);
  const [b, setB] = useState(null);
  useEffect(() => {
    let live = true; setB(null);
    const p = window.hqUniformBalanceOf && window.hqUniformBalanceOf(x);
    if (p) p.then(r => { if (live) setB(r); }, () => {});
    return () => { live = false; };
  }, [x.staffId, tick]);
  return b;
}

const SWING = { rotate: [0, 6, -4.5, 2.8, -1.4, 0], transition: { duration: 1.3, ease: 'easeInOut' } };
function Hang({ still, delay, label, children }) {
  const c = useAnimationControls();
  useEffect(() => { if (!still) c.start({ ...SWING, transition: { ...SWING.transition, delay } }); }, []);
  return (
    <m.div className="lk-hang" animate={c} style={{ originX: 0.5, originY: 0.075 }} onPointerEnter={() => { if (!still) c.start(SWING); }} role="img" aria-label={label}>
      <svg viewBox="0 0 160 198" aria-hidden="true">
        {/* The pole (.lk-rail::before) runs from y 14 to y 23. The hook comes up in front of it, rests on top, and goes down
            behind: the hidden stretch is simply not drawn, and its tip shows again underneath. */}
        <path className="lk-wire is-back" d="M71.3 24.5 A9 9 0 0 0 74.5 28.7" />
        <path className="lk-wire" d="M80 40V37C80 31 89 29 89 21.5A9 9 0 0 0 75 14M80 40 34 62M80 40l46 22" />
        <g transform="translate(0 14)">{children}</g>
      </svg>
    </m.div>
  );
}
// The size, on a white tag tied at the collar: the same tag in the same place on both, clear of the zip and the logo.
const Size = ({ v, y }) => (
  <g>
    <path className="lk-string" d={'M80 ' + y + 'V84'} />
    <path className="lk-tag" d="M68 80H92L104 91V121a4 4 0 0 1-4 4H60a4 4 0 0 1-4-4V91Z" />
    <circle className="lk-hole" cx="80" cy="87" r="2.6" />
    <text x="80" y={v.length > 3 ? 112 : 116} textAnchor="middle" className="lk-size" fontSize={v.length > 3 ? 15 : v.length > 2 ? 21 : 27}>{v}</text>
  </g>
);
function Shirt({ size, ...p }) {
  return (
    <Hang {...p} label={size ? 'Shirt size ' + size : 'Shirt size not added'}>
      <path className="lk-tee" d="M56 38Q80 56 104 38L130 50 152 88 128 100 120 86V172Q80 179 40 172V86L32 100 8 88 30 50Z" />
      <path className="lk-shade" d="M120 86V172Q108 174.5 98 175.5 112 140 106 92ZM40 86V172L50 173.5Q44 130 50 96Z" />
      <path className="lk-seam" d="M56 38Q80 64 104 38M30 50 40 86M130 50 120 86" />
      <image href="assets/hero-hq-mark-white.svg" x="97" y="60" width="20" height="12" />
      <Size v={size || '?'} y={52} />
    </Hang>
  );
}
function Jacket({ size, ...p }) {
  return (
    <Hang {...p} label={size ? 'Jacket size ' + size : 'Jacket size not added'}>
      <path className="lk-coat" d="M58 36H102L130 49Q146 96 152 150L130 156 119 98V174H41V98L30 156 8 150Q14 96 30 49Z" />
      <path className="lk-shade" d="M119 98V174H106Q114 130 108 92ZM30 156 8 150 9 142 32 148ZM130 156 152 150 151 142 128 148Z" />
      <path className="lk-collar" d="M58 36 66 30H94L102 36 80 60Z" />
      <path className="lk-seam" d="M41 164H119M30 49 41 98M130 49 119 98M50 132l12 18M110 132l-12 18" />
      <path className="lk-zip" d="M80 60V174" />
      <image href="assets/hero-hq-mark-white.svg" x="97" y="62" width="20" height="12" />
      <Size v={size || '?'} y={58} />
    </Hang>
  );
}

function Ring({ part, size, still, children, label }) {
  const r = size / 2 - 5;
  return (
    <span className="lk-ring" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="lk-ring-t" />
        {part > 0 && <m.circle cx={size / 2} cy={size / 2} r={r} className="lk-ring-f" transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
          initial={still ? false : { pathLength: 0 }} animate={{ pathLength: Math.min(1, part) }} transition={{ ...KIT.settle, duration: 0.9, delay: 0.15 }} />}
      </svg>
      <span className="lk-ring-in">{children}</span>
    </span>
  );
}

const BITS = ['#F5C542', '#47D7BC', '#5AB8F0', '#FFFFFF', '#E0533D'];
function Confetti() {
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ x: (Math.random() - 0.5) * 760, y: 180 + Math.random() * 220, r: (Math.random() - 0.5) * 900, c: BITS[i % BITS.length], d: Math.random() * 0.25 })), []);
  return <div className="lk-conf" aria-hidden="true">{bits.map((b, i) => (
    <m.i key={i} style={{ background: b.c }} initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }} animate={{ x: b.x, y: [0, -60, b.y], rotate: b.r, opacity: [1, 1, 0] }} transition={{ duration: 2, delay: 0.2 + b.d, ease: 'easeOut' }} />
  ))}</div>;
}

function Notes({ shouts, first, mine, still }) {
  if (!shouts) return <div className="lk-notes" />;
  const { notes } = shouts, two = notes.slice(0, 2);
  const tilt = [-2, 1.6];
  return (
    <div className="lk-notes">
      {two.map((n, i) => (
        <m.figure key={n.id} className={'lk-note is-' + i} style={{ rotate: tilt[i] }} initial={still ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.medium, ease: EASE, delay: 0.1 + i * 0.08 }}>
          <blockquote title={n.reason}>{n.reason}</blockquote>
          <figcaption>{n.from ? 'From ' + n.from + ', ' : ''}{window.hqDayLabel ? window.hqDayLabel(n.date) : n.date}</figcaption>
        </m.figure>
      ))}
      {!two.length && <div className="lk-note is-empty" style={{ rotate: '-1.5deg' }}><b>{mine ? 'No shout outs yet' : 'Room for a shout out'}</b><p>{mine ? 'When a teammate sends you one, it goes up here.' : 'Seen ' + first + ' do something great? Your note goes up right here.'}</p></div>}
      {notes.length > 2 && <p className="lk-more">{plural(notes.length, 'shout out')} so far</p>}
    </div>
  );
}

export function Locker({ x, mine, onEdit }) {
  const still = useReducedMotion(), shouts = useShouts(x), bal = useBalance(x), now = new Date();
  const first = String(x.name || '').trim().split(/\s+/)[0] || 'Them';
  const own = first + (/s$/i.test(first) ? '’' : '’s');
  const born = parse(x.birthday), ten = tenure(parse(x.hireDate), now);
  const left = born ? gap(now, nextOf(born, now)) : null;
  const party = left === 0 || !!(ten && ten.today);
  const tel = digits(x.phone), etel = digits(x.emergencyPhone);
  const money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const tom = shouts && shouts.tom ? new Date(+shouts.tom.month.slice(0, 4), +shouts.tom.month.slice(5, 7) - 1, 1).toLocaleDateString('en-US', { month: 'long' }) : '';
  const hasEm = x.emergencyName || x.emergencyPhone || x.emergencyEmail;
  return (
    <section className="lk" aria-label={own + ' locker'}>
      {party && !still && <Confetti />}
      <header className="lk-top">
        <div className="lk-plate"><h3>{own} locker</h3>{tom && <p><Icon name="star" size={18} />Tech of the Month, {tom}</p>}</div>
        <div className="lk-acts">
          {onEdit && <button type="button" className="lk-btn" onClick={onEdit}>{mine ? 'Edit my profile' : 'Edit profile'}</button>}
          {!mine && <button type="button" className="lk-btn is-main" onClick={() => window.hhShoutOpen && window.hhShoutOpen(x.name || '')}><Icon name="star" size={18} />Give {first} a shout out</button>}
        </div>
      </header>

      <div className="lk-in">
        <div className="lk-gear">
          <div className="lk-rail"><Shirt size={x.shirtSize} still={still} delay={0.05} /><Jacket size={x.jacketSize} still={still} delay={0.13} /></div>
          {bal && <div className="lk-money"><Ring size={44} part={bal.allotment > 0 ? bal.remaining / bal.allotment : 0} still={still}><Icon name="shirt" size={18} /></Ring>
            <p><b>{money(bal.remaining)}</b> left of {money(bal.allotment)} for uniforms</p>
            {bal.canEdit && <button type="button" className="lk-link" onClick={() => window.hqUniformEditAllotment && window.hqUniformEditAllotment(x.staffId)} aria-label={'Edit ' + own + ' uniform money'}>Edit</button>}</div>}
        </div>

        <Notes shouts={shouts} first={first} mine={mine} still={still} />

        <div className="lk-days">
          <div className="lk-day">
            <div className={'lk-cal' + (born ? '' : ' is-blank')} aria-hidden="true"><span>{born ? born.toLocaleDateString('en-US', { month: 'long' }) : 'Birthday'}</span><b>{born ? born.getDate() : '?'}</b></div>
            <p><b>{left === 0 ? 'Birthday today' : 'Birthday'}</b>{born ? <><span className="rpf-sr">{day(x.birthday)}</span>{left === 0 ? 'Say happy birthday' : left === 1 ? 'Tomorrow' : 'In ' + left + ' days'}</> : 'Not added'}</p>
          </div>
          {ten && <div className="lk-day">
            <Ring size={104} part={ten.part} still={still} label={ten.n + ' ' + ten.unit}><b>{ten.n}</b><small>{ten.unit}</small></Ring>
            <p><b>On the crew</b>{ten.line}</p>
          </div>}
        </div>
      </div>

      <footer className="lk-shelf">
        <div className="lk-reach">
          {x.phone ? <a className="lk-big" href={'tel:' + tel}>{x.phone}</a> : <span className="lk-none">No phone added</span>}
          {x.email ? <span className="lk-mail"><a href={'mailto:' + x.email} title={x.email}>{x.email}</a><Copy text={x.email} /></span> : <span className="lk-none">No email added</span>}
        </div>
        {hasEm && <div className="lk-aid">
          <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true"><rect width="44" height="44" rx="10" fill="#E0533D" /><path d="M18 11h8v7h7v8h-7v7h-8v-7h-7v-8h7z" fill="#fff" /></svg>
          <p><span>In an emergency, call {x.emergencyName || 'their contact'}{x.emergencyRel ? ' (' + String(x.emergencyRel).toLowerCase() + ')' : ''}</span>
            {x.emergencyPhone ? <a className="lk-big" href={'tel:' + etel}>{x.emergencyPhone}</a> : null}
            {x.emergencyEmail ? <a href={'mailto:' + x.emergencyEmail}>{x.emergencyEmail}</a> : null}</p>
        </div>}
      </footer>
      {x.notes && <p className="lk-memo"><b>Notes</b> {x.notes}</p>}
    </section>
  );
}
