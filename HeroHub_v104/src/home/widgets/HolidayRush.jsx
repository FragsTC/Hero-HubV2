// Hero Club Holiday Rush: a loud, temporary Christmas card for managers, on Home until HOLIDAY_END (Jan 5, 2027).
// Every gift order from the Hero Club site shows up here as a paper gift tag, and each one is walked through
// Verified -> Invoice sent -> Paid -> Certificate sent (orders for the buyer's own home have no certificate).
// Data and saving: holidayRush / setHolidayStep in data/loaders.js (the steps are the board item's checklist).
//
// Motion: the lights, snow, sparkles and twine move on a desktop with a mouse. On phones, the Duo and anything
// without a fine pointer they run for 8 seconds once and then hold still (Home's no-idle-motion rule for phones).
// Santa glides in once, the tree rises once, the tags drop in once. People who ask for less motion get none of it.
import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, useResource } from '../data/resource.js';
import { HOLIDAY_END, holidayRush, setHolidayStep } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Card, Stale } from '../ui/index.jsx';
import { useSizes } from '../sizes.jsx';
import { errText, firstName, fromYmd, money, plural, ymd } from '../util.js';
import treeSrc from '../holiday/tree.webp';
import santaSrc from '../holiday/santa.webp';
import '../holiday/holiday.css';

// ---------- the scenery, worked out once ----------
let seed = 11;
function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
const f1 = n => n.toFixed(1);
const svgUrl = svg => 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';

// The light string: a wire hung in swags, and every bulb sits on the wire's curve, tilted with it.
const COLORS = [['#FF3B3B', 'rgba(255,59,59,.85)', '#8E0C16', 'rgba(255,59,59,.22)'], ['#FFC93C', 'rgba(255,201,60,.9)', '#9C6B00', 'rgba(255,201,60,.24)'],
  ['#3BE07A', 'rgba(59,224,122,.85)', '#0E6B33', 'rgba(59,224,122,.2)'], ['#4FA8FF', 'rgba(79,168,255,.9)', '#123E8C', 'rgba(79,168,255,.22)']];
const WIRE_W = 1760, SPAN = 160, SAG = 26, TOP = 6;
const { WIRE, BULBS } = (() => {
  const hooks = []; for (let x = -20; x <= WIRE_W + 20; x += SPAN) hooks.push(x);
  let path = ''; const bulbs = []; let bi = 0;
  hooks.forEach((x0, h) => {
    if (h === hooks.length - 1) return;
    path += 'M' + x0 + ' ' + TOP + ' Q ' + (x0 + SPAN / 2) + ' ' + (TOP + SAG * 2) + ' ' + hooks[h + 1] + ' ' + TOP + ' ';
    [0.2, 0.4, 0.6, 0.8].forEach(t => {
      const x = x0 + SPAN * t, y = TOP + 4 * SAG * t * (1 - t), slope = (4 * SAG * (1 - 2 * t)) / SPAN, c = COLORS[bi % 4];
      bulbs.push({ x: f1(x - 6), y: f1(y - 1), rot: f1(Math.atan(slope) * 57.3 * 0.5), glass: 'radial-gradient(circle at 35% 28%, #FFFFFF 0 10%, ' + c[0] + ' 38%, ' + c[2] + ' 100%)',
        glow: c[1], halo: c[3], dur: (1.3 + (bi % 5) * 0.3).toFixed(1), delay: ((bi * 0.17) % 1.5).toFixed(2) });
      bi++;
    });
  });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + WIRE_W + '" height="60" viewBox="0 0 ' + WIRE_W + ' 60">' +
    '<path d="' + path + '" fill="none" stroke="#0B2316" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="' + path + '" fill="none" stroke="#4E7F62" stroke-width="1" opacity=".7" transform="translate(0,-1)"/>' +
    hooks.map(x => '<circle cx="' + x + '" cy="' + TOP + '" r="3" fill="#0B2316"/>').join('') + '</svg>';
  return { WIRE: svgUrl(svg), BULBS: bulbs };
})();

// Snow at two depths plus a few glints on the drift. Positions are percentages so any card width works.
const FAR = Array.from({ length: 60 }, (_, j) => {
  const deep = j < 34;
  return { left: (rnd() * 100).toFixed(1), size: (deep ? 2 + rnd() * 1.5 : 3.5 + rnd() * 2.5).toFixed(1), op: (deep ? 0.35 + rnd() * 0.25 : 0.6 + rnd() * 0.3).toFixed(2),
    dur: (deep ? 16 + rnd() * 8 : 10 + rnd() * 5).toFixed(1), sway: (2.5 + rnd() * 3).toFixed(1), delay: (-rnd() * 24).toFixed(2) };
});
const NEAR = Array.from({ length: 12 }, () => ({ left: (rnd() * 100).toFixed(1), size: (10 + rnd() * 9).toFixed(0), op: (0.55 + rnd() * 0.3).toFixed(2),
  dur: (6.5 + rnd() * 3).toFixed(1), sway: (3 + rnd() * 2).toFixed(1), delay: (-rnd() * 10).toFixed(2) }));
const GLINTS = Array.from({ length: 14 }, () => ({ left: (rnd() * 98).toFixed(1), bottom: (8 + rnd() * 40).toFixed(0), dur: (1.6 + rnd() * 1.6).toFixed(1), delay: (rnd() * 2).toFixed(2) }));

// Bokeh, vignette and the snow drift. Stretched to the card; the drift is its own layer pinned to the bottom.
const GLOW = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="740" viewBox="0 0 1120 740" preserveAspectRatio="none"><defs>' +
  '<radialGradient id="g"><stop offset="0" stop-color="#FFD98A" stop-opacity=".5"/><stop offset=".55" stop-color="#FFB547" stop-opacity=".15"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="w"><stop offset="0" stop-color="#FFF" stop-opacity=".3"/><stop offset=".6" stop-color="#FFF" stop-opacity=".07"/><stop offset="1" stop-color="#FFF" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="v" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1A0005" stop-opacity=".55"/></radialGradient></defs>' +
  '<circle cx="980" cy="180" r="120" fill="url(#g)"/><circle cx="640" cy="210" r="80" fill="url(#g)" opacity=".6"/><circle cx="90" cy="480" r="110" fill="url(#g)" opacity=".7"/>' +
  '<circle cx="860" cy="100" r="60" fill="url(#w)"/><circle cx="520" cy="110" r="44" fill="url(#w)"/><circle cx="300" cy="580" r="90" fill="url(#w)" opacity=".6"/>' +
  '<rect width="1120" height="740" fill="url(#v)"/></svg>');
const DRIFT = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="110" viewBox="0 632 1120 108" preserveAspectRatio="none"><defs>' +
  '<linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF"/><stop offset=".5" stop-color="#EEF3F8"/><stop offset="1" stop-color="#C3D1E0"/></linearGradient>' +
  '<linearGradient id="d2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EEF3F8" stop-opacity="0"/><stop offset=".45" stop-color="#E4EBF2" stop-opacity=".6"/><stop offset="1" stop-color="#B4C5D7"/></linearGradient></defs>' +
  '<path d="M0 662 C 150 630, 270 682, 430 656 S 710 630, 870 660 S 1040 676, 1120 650 L1120 674 C 1040 698, 900 684, 760 674 S 420 694, 260 684 S 80 694, 0 688 Z" fill="#3A030C" opacity=".35"/>' +
  '<path d="M0 672 C 140 642, 260 692, 420 667 S 700 642, 860 672 S 1040 687, 1120 662 L1120 740 L0 740 Z" fill="url(#d)"/>' +
  '<path d="M0 708 C 160 692, 300 726, 480 706 S 780 696, 1120 710 L1120 740 L0 740 Z" fill="url(#d2)" opacity=".8"/>' +
  '<path d="M0 672 C 140 642, 260 692, 420 667 S 700 642, 860 672 S 1040 687, 1120 662" fill="none" stroke="#FFF" stroke-width="2" opacity=".9" vector-effect="non-scaling-stroke"/></svg>');
// The red field sits on .hr-bg, which stops above the snow, so no red shows at the card's rounded bottom corners.
const FIELD = 'radial-gradient(120% 95% at 28% 8%, #C8183A 0%, #9A0E27 38%, #5E0716 78%, #3A030C 100%)';
// Twine looped through the tag's grommet, hanging with gravity.
const TWINE = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="110" viewBox="0 0 80 110">' +
  '<path d="M9 4 C 22 2, 34 8, 38 26 C 42 46, 36 66, 42 92" fill="none" stroke="#C9A36A" stroke-width="2.2" stroke-linecap="round"/>' +
  '<path d="M9 4 C 22 2, 34 8, 38 26 C 42 46, 36 66, 42 92" fill="none" stroke="#7E5E30" stroke-width="2.2" stroke-dasharray="1.5 3" stroke-linecap="round"/>' +
  '<path d="M9 4 C 18 8, 26 16, 28 32 C 30 50, 26 64, 30 80" fill="none" stroke="#C9A36A" stroke-width="2.2" stroke-linecap="round"/>' +
  '<path d="M9 4 C 18 8, 26 16, 28 32 C 30 50, 26 64, 30 80" fill="none" stroke="#7E5E30" stroke-width="2.2" stroke-dasharray="1.5 3" stroke-linecap="round"/>' +
  '<path d="M42 92 l-2 5 M42 92 l1 6 M42 92 l3 4 M30 80 l-2 5 M30 80 l1 6 M30 80 l3 4" stroke="#C9A36A" stroke-width="1" stroke-linecap="round"/></svg>');

// ---------- helpers ----------
const LIVE_MS = 8000;
function canLoop() {
  try { return window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1024px)').matches; } catch (e) { return false; }
}
function shortDay(d) { return d ? fromYmd(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }
function whenIn(at) {
  if (!at) return '';
  const d = new Date(at);
  return ymd(d) === ymd() ? 'today, ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function stamp(b) {
  if (!b) return '';
  const d = new Date(b.at);
  return firstName(b.name) + ', ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
function countdown() {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const xmas = new Date(now.getFullYear(), 11, 25);
  if (today <= xmas) return { n: Math.round((xmas - today) / 86400000), label: 'days to Christmas' };
  return { n: Math.max(0, Math.round((fromYmd(HOLIDAY_END) - today) / 86400000)), label: 'days left in the promo' };
}
const finished = o => o.done.every(Boolean);

function Tag({ o, k, canTick, onTick, busy }) {
  const all = finished(o), next = o.done.indexOf(false);
  const last = o.by.reduce((acc, b, i) => (b && (!acc || b.at > acc.b.at) ? { b, i } : acc), null);
  return (
    <li className={'hr-tag-wrap hr-anim'} style={{ animationDelay: (0.9 + Math.min(k, 4) * 0.2).toFixed(2) + 's' }} data-hr-order={o.id}>
      <div className={'hr-tag' + (all ? ' is-done' : '')}>
        <div className="hr-tag-top">
          <span className={'hr-medal is-' + o.plan.toLowerCase()} aria-hidden="true">{o.plan}</span>
          <div className="hr-who">
            <div className="hr-name"><b>{o.to}</b>{o.isNew && <span className="hr-new">NEW</span>}</div>
            <div className="hr-sub">{[o.from, o.city, whenIn(o.at)].filter(Boolean).join(' \u00b7 ')}</div>
          </div>
          <div className="hr-give"><small>{o.gift ? 'Give on' : 'Start'}</small><b>{o.gift ? shortDay(o.giveOn) || 'Ask' : 'Now'}</b></div>
          <div className="hr-price">{money(o.amt, o.amt % 1 !== 0)}</div>
        </div>
        <div className="hr-steps" role="group" aria-label={'Steps for ' + o.to}>
          {o.steps.map((name, i) => {
            const isDone = o.done[i], isNext = i === next;
            const b = o.by[i];
            return (
              <React.Fragment key={name}>
                <button type="button" className={'hr-step' + (isDone ? ' is-done' : isNext ? ' is-next' : '')} disabled={!canTick || busy}
                  onClick={() => onTick(o, i)} data-hr-step={i}
                  aria-pressed={isDone} aria-label={name + (isDone ? ', done' + (b ? ' by ' + stamp(b) : '') + '. Tap to undo.' : '. Tap to mark done.')}
                  title={isDone && b ? name + ': ' + stamp(b) : undefined}>
                  <span className="hr-dot" aria-hidden="true">{isDone ? '\u2713' : i + 1}</span>{name}
                </button>
                {i < o.steps.length - 1 && <span className={'hr-line' + (o.done[i + 1] ? ' is-done' : '')} aria-hidden="true" />}
              </React.Fragment>
            );
          })}
          {all && <span className="hr-wrapped">All wrapped up</span>}
        </div>
        {last && <div className="hr-stamp">{o.steps[last.i]} by {stamp(last.b)}</div>}
        <span className="hr-grommet" aria-hidden="true" />
        <span className="hr-twine hr-anim" aria-hidden="true" style={{ backgroundImage: TWINE, animationDuration: (4.2 + (k % 3) * 0.7).toFixed(1) + 's' }} />
      </div>
    </li>
  );
}

export function HolidayRush({ area }) {
  const { user } = useAuth();
  const { edit } = useSizes();
  const res = useResource(holidayRush);
  const [busy, setBusy] = useState(null);
  const [live, setLive] = useState(true);
  useEffect(() => {
    if (canLoop()) return undefined;
    const t = setTimeout(() => setLive(false), LIVE_MS);
    return () => clearTimeout(t);
  }, []);
  const orders = useMemo(() => {
    const list = ((res.data && res.data.orders) || []).map((o, i) => Object.assign({}, o, { isNew: Date.now() - o.at < 86400000, i }));
    return list.sort((a, b) => (finished(a) - finished(b)) || (b.at - a.at));
  }, [res.data]);
  const open = orders.filter(o => !finished(o)).length;
  const total = orders.reduce((a, o) => a + o.amt, 0);
  const cd = countdown();
  const owner = orders[0] ? orders[0].ownerName : '';
  const canTick = !!orders[0] && orders.every(o => o.owner === user.uid);
  const many = orders.length > 3;

  async function tick(o, i) {
    if (busy) return;
    setBusy(o.id);
    const was = o.done;
    const ticking = !was[i];
    const guess = o.steps.map((s, k) => (ticking ? k <= i || was[k] : k < i && was[k]));
    mutate(holidayRush, d => ({ orders: d.orders.map(x => (x.id === o.id ? Object.assign({}, x, { done: guess, by: x.by.map((b, k) => (guess[k] ? b || { name: user.username, at: Date.now() } : null)) }) : x)) }));
    try { await setHolidayStep(o, i); } catch (e) { snack('Couldn\u2019t save that step. ' + errText(e), { kind: 'error' }); }
    setBusy(null);
    res.reload();
  }

  return (
    <Card area={area} title="Holiday Rush" label="Hero Club Holiday Rush" className={'hr' + (edit ? ' is-edit' : '') + (live ? '' : ' is-still')}>
      <div className="hr-bg" aria-hidden="true" style={{ backgroundImage: GLOW + ', ' + FIELD }} />
      <div className="hr-snow hr-anim" aria-hidden="true">
        {FAR.map((f, j) => (
          <span key={j} className="hr-fall" style={{ left: f.left + '%', animationDuration: f.dur + 's', animationDelay: f.delay + 's' }}>
            <span className="hr-flake" style={{ width: f.size + 'px', height: f.size + 'px', background: 'rgba(255,255,255,' + f.op + ')', animationDuration: f.sway + 's', animationDelay: f.delay + 's' }} />
          </span>
        ))}
      </div>
      <div className="hr-drift" aria-hidden="true" style={{ backgroundImage: DRIFT }} />
      <div className="hr-glints hr-anim" aria-hidden="true">
        {GLINTS.map((g, j) => <span key={j} style={{ left: g.left + '%', bottom: g.bottom + 'px', animationDuration: g.dur + 's', animationDelay: g.delay + 's' }} />)}
      </div>
      <div className="hr-lights hr-anim" aria-hidden="true">
        <span className="hr-wire" style={{ backgroundImage: WIRE }} />
        {BULBS.map((b, j) => (
          <span key={j} className="hr-bulb" style={{ left: b.x + 'px', top: b.y + 'px', transform: 'rotate(' + b.rot + 'deg)' }}>
            <span className="hr-cap" />
            <span className="hr-glass" style={{ background: b.glass, boxShadow: '0 0 6px 1px ' + b.glow + ', 0 0 20px 7px ' + b.halo, animationDuration: b.dur + 's', animationDelay: b.delay + 's' }} />
          </span>
        ))}
      </div>

      <div className="hr-body">
        <div className="hr-head">
          <div className="hr-titles">
            <img className="hr-santa hr-anim" src={santaSrc} alt="Santa's sleigh and reindeer" width="340" height="100" />
            <div className="hr-eyebrow">Hero Club gift promo</div>
            <h2 className="hr-h1">Holiday Rush</h2>
            <p className="hr-lede">Every gift order lands here the minute it comes in.</p>
          </div>
          <div className="hr-stats">
            <div className="hr-stat is-gold"><b>{orders.length}</b><small>{orders.length === 1 ? 'gift sold' : 'gifts sold'}{open ? ', ' + open + ' to finish' : ''}</small></div>
            <div className="hr-stat is-gold hr-stat-money"><b>{money(Math.round(total))}</b><small>in Hero Club plans</small></div>
            <div className="hr-stat is-green"><b>{cd.n}</b><small>{cd.label}</small></div>
          </div>
        </div>

        <div className="hr-main">
          <div className={'hr-list' + (many ? ' is-many' : '')}>
            {res.data === undefined ? <div className="hr-empty">Loading the orders...</div> : !orders.length ? (
              <div className="hr-empty"><b>No gift orders yet.</b> They show up here the minute one comes in from the Hero Club site.</div>
            ) : (
              <ul>{orders.map((o, k) => <Tag key={o.id} o={o} k={k} canTick={canTick} busy={busy === o.id} onTick={tick} />)}</ul>
            )}
          </div>
          {many && <div className="hr-more">Scroll for {plural(orders.length - 3, 'more order')}</div>}
        </div>
        <div className="hr-tree hr-anim"><img src={treeSrc} alt="Christmas tree" width="370" height="477" /></div>

        <div className="hr-foot">
          <button type="button" className="hr-btn" onClick={() => go('boards')}>Open the board</button>
          <span>{canTick || !orders.length ? 'Each step saves to the order on the board, with who and when.'
            : 'Only ' + (firstName(owner) || 'the board\u2019s owner') + ' can tick the steps: the orders are on ' + (owner ? firstName(owner) + '\u2019s' : 'their') + ' board.'}</span>
        </div>
      </div>
      <div className="hr-snow is-near hr-anim" aria-hidden="true">
        {NEAR.map((f, j) => (
          <span key={j} className="hr-fall" style={{ left: f.left + '%', animationDuration: f.dur + 's', animationDelay: f.delay + 's' }}>
            <span className="hr-flake is-near" style={{ width: f.size + 'px', height: f.size + 'px', background: 'radial-gradient(circle, rgba(255,255,255,' + f.op + ') 0 40%, rgba(255,255,255,0) 70%)', animationDuration: f.sway + 's', animationDelay: f.delay + 's' }} />
          </span>
        ))}
      </div>
      <Stale state={res} />
    </Card>
  );
}
