// Under the card on a computer: the person's locker. Their real details, shown as the things they are: the shirt and
// jacket hang on the rail with the size on a small tag tied to the hanger, the birthday is a wall calendar, time on the crew is a ring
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

// A garment on its hanger, drawn back to front: the inside of the collar, the hanger, the front of the garment (so the
// arms of the hanger disappear into the shoulders), then the size tag, tied to the hanger and hanging out over the front.
// The tag is on its own string, so it swings a little further and settles a little later than the garment.
const SWING = { rotate: [0, 6, -4.5, 2.8, -1.4, 0] }, TAG = { rotate: [0, -10, 8, -5, 2.5, 0] };
function Hang({ still, delay, label, size, back, children }) {
  const c = useAnimationControls(), t = useAnimationControls();
  const go = d => { if (still) return; c.start({ ...SWING, transition: { duration: 1.3, ease: 'easeInOut', delay: d } }); t.start({ ...TAG, transition: { duration: 1.7, ease: 'easeInOut', delay: d + 0.08 } }); };
  useEffect(() => { go(delay); }, []);
  const v = size || '?';
  return (
    <m.div className="lk-hang" animate={c} style={{ originX: 0.5, originY: 0.075 }} onPointerEnter={() => go(0)} role="img" aria-label={label}>
      <svg viewBox="0 0 160 198" aria-hidden="true">
        <g transform="translate(0 14)">{back}</g>
        {/* The pole (.lk-rail::before) runs from y 14 to y 23. The hook comes up in front of it, rests on top, and goes down
            behind: the hidden stretch is simply not drawn, and its tip shows again underneath. */}
        <path className="lk-wire is-back" d="M71.3 24.5A9 9 0 0 0 74.5 28.7" />
        <path className="lk-wire" d="M80 45V37C80 31 89 29 89 21.5A9 9 0 0 0 75 14M38 64 80 45l42 19" />
        <g transform="translate(0 14)">{children}</g>
        <m.g animate={t} style={{ originX: 0.72, originY: 0 }}>
          <path className="lk-string" d="M81.5 42C78 50 74 62 73 76M78.5 42C75 48 72 62 73 76" />
          <rect className="lk-tag" x="59" y="75" width="28" height="19" rx="5" />
          <text x="73" y="89.2" textAnchor="middle" className="lk-size" fontSize={v.length > 3 ? 10 : v.length > 2 ? 12 : 13}>{v}</text>
        </m.g>
      </svg>
    </m.div>
  );
}
function Shirt({ size, ...p }) {
  return (
    <Hang {...p} size={size} label={size ? 'Shirt size ' + size : 'Shirt size not added'}
      back={<><path className="lk-tee-in" d="M59 35Q80 42 101 35L98 54H62Z" /><path className="lk-tee-rib" d="M60 36.5Q80 43 100 36.5" /></>}>
      <path className="lk-tee" d="M60 35 34 46.5C28 49 25 54 22 60L8 88Q18 97 31 100L41 83C43 112 41 142 40 171Q51 176 62 174T84 175T104 174Q112 176 120 171C119 142 117 112 119 83L129 100Q142 97 152 88L138 60C135 54 132 49 126 46.5L100 35Q93 53 80 53T60 35Z" />
      <path className="lk-fold" d="M41 53Q56 80 47 122Q46 80 41 53ZM119 53Q114 80 113 122Q104 80 119 53ZM61 112Q63 145 62 171Q53 145 61 112ZM98 118Q106 148 104 171Q96 148 98 118ZM24 64Q35 78 32 92Q25 78 24 64ZM136 64Q135 78 128 92Q125 78 136 64Z" />
      <path className="lk-lit" d="M52 60Q63 88 54 130Q53 88 52 60ZM88 122Q95 150 86 171Q85 150 88 122Z" />
      <path className="lk-seam" d="M10.5 84Q20 92 33 95.5M149.5 84Q140 92 127 95.5M41 166.5Q51 171 62 169.5T84 170.5T104 169.5Q112 171 119.5 166.5" />
      <path className="lk-tee-rib" d="M61 36Q68 54.5 80 54.5T99 36" />
      <image href="assets/hero-hq-mark-white.svg" x="93" y="66" width="20" height="12" />
    </Hang>
  );
}
function Jacket({ size, ...p }) {
  return (
    <Hang {...p} size={size} label={size ? 'Jacket size ' + size : 'Jacket size not added'}
      back={<path className="lk-coat-in" d="M61 32Q80 38 99 32L104 40 80 68 56 40Z" />}>
      <path className="lk-coat" d="M58 36 34 46.5C27 50 24 60 21 74L8 146Q18 153 31 154L42 100C43 122 42 144 41 164H119C118 144 117 122 118 100L129 154Q142 153 152 146L139 74C136 60 133 50 126 46.5L102 36 80 66Z" />
      <path className="lk-fold" d="M41 53Q57 84 47 134Q47 84 41 53ZM119 53Q113 84 113 134Q103 84 119 53ZM27 78Q31 110 22 138Q21 110 27 78ZM133 78Q139 110 138 138Q129 110 133 78Z" />
      <path className="lk-coat-band" d="M41 163H119V174Q80 177 41 174ZM9.5 138Q20 145 33 146L31 154.5Q18 153.5 8 146.5ZM150.5 138Q140 145 127 146L129 154.5Q142 153.5 152 146.5Z" />
      <path className="lk-seam" d="M51 130l10 18M109 130l-10 18" />
      {/* The zip, pulled part way down: open above the slider with teeth on both edges, meshed below it. */}
      <path className="lk-coat-in" d="M70 60H90L80 97Z" />
      <path className="lk-zip-tape" d="M80 96V173.5" />
      <path className="lk-zip-edge" d="M69 60 79 96M91 60 81 96" />
      <path className="lk-zip-teeth" d="M70.5 60 79.6 95M89.5 60 80.4 95M78.6 98V172" /><path className="lk-zip-teeth" d="M81.4 100V172" />
      <rect className="lk-zip-metal" x="77" y="170.5" width="6" height="3.5" rx="1" />
      <path className="lk-zip-metal" d="M76 92.5Q80 90.5 84 92.5L85 99Q84.5 102.5 80 102.5T75 99Z" />
      <path className="lk-zip-pull" d="M80 98V104" /><path className="lk-zip-metal" fillRule="evenodd" d="M78 103H82L83 115Q83 117.5 80 117.5T77 115ZM80 112a1.6 1.6 0 1 0 .01 0Z" />
      <path className="lk-coat-lapel" d="M61 32C56 34 52 38 51 42L68 63 80 67Q67 51 61 32ZM99 32C104 34 108 38 109 42L92 63 80 67Q93 51 99 32Z" />
      <image href="assets/hero-hq-mark-white.svg" x="94" y="72" width="20" height="12" />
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
