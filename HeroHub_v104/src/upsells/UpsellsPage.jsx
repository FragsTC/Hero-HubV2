// The Upsells page in React, drawn as one full-bleed "telemetry deck" (no cards, no bar graphs). Techs log the extra
// work they sell on a job; a manager approves or declines it. Approved upsells earn the tech 10% (data.rate) plus a set
// pay per product, totalled per month for payroll.
//
// The deck, top to bottom on a laptop (one column on a phone, in the order: summary, list, what's selling, payroll):
//   Command ribbon: "Upsells", the month stepper and "+ Log an upsell" on one hairline band (the screen's old top bar
//     steps aside while this page is on);
//   Telemetry band: commission owed (managers) or earned (techs), sold / approved / waiting and the team goal as a ring
//     on the left; "What's selling" on the right as bubbles sized by dollars (area, not diameter). By type, a bubble
//     filters the ledger to that service (tap it again to clear); by month, a bubble opens that month and a dashed
//     orbit marks the month's team goal;
//   Flow band: where the month's logged dollars went (approved, waiting, declined) as a split flow, beside four
//     stats (average sale, approval rate, logged, biggest sale) from the shared stat kit;
//   Split: the month's ledger (waiting first for managers, Approve / Decline on each row, Undo after) beside a sticky
//     payroll rail with a share ring per tech and "Copy for payroll" (managers only).
// window.hqUpsellLog opens the React log sheet (LogSheet.jsx, mounted by index.jsx). The goal and the payroll copy box
// are React sheets too (GoalSheet, CopySheet). Motion: LazyMotion + m (index.jsx), transform, opacity and SVG stroke
// only; MotionConfig reducedMotion="user" plus useReducedMotion() here give people who ask for less motion the end state.
import { PageHero } from '../chrome/PageHero.jsx';
import { useLegacy } from '../chrome/store.js';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { on } from '../lib/events.js';
import { mutate, useResource } from '../home/data/resource.js';
import { Avatar, Icon, Pills, SOFT, SPRING, Stale, Ticker } from '../home/ui/index.jsx';
import { SplitFlow, StatCard, StatRow } from '../lib/stat-kit.jsx';
import { GoalSheet } from './GoalSheet.jsx';
import { CopySheet } from './CopySheet.jsx';
import {
  CHANGED, RATE, amt, anyProducts, byTech, byType, daysLeft, earned, earnsOf, fmtDay, goalFor, kMoney, label, lineText, lines,
  longMonth, money, money2, monthKey, monthName, monthOf, placeName, plural, prodTotal, removeUpsell, serverSays,
  setStatus, shiftMonth, shortMonth, status, sum, svcAmt, svcTitle, upsellRows, who
} from './data.js';

const VIEW_KEY = 'hq-up-view';   // shared with the legacy page, so the choice carries over either way
const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'Someone';
const errSay = (e, fallback) => serverSays(e) || fallback;
const PRESS = { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 };
const STATUS_WORD = { submitted: 'Waiting', approved: 'Approved', declined: 'Declined' };

// Does an upsell count under a "What's selling" service? Same split as byType: product lines count as "Products", a
// record with no service and no products as "Other".
function inService(x, name) {
  if (!name) return true;
  if (name === 'Products') return prodTotal(x) > 0;
  if (name === 'Other') return !x.service && !prodTotal(x);
  return x.service === name;
}

// ---------- small parts ----------
function Empty({ title, text, action }) {
  return (
    <div className="ru-empty">
      <b>{title}</b>
      {text && <small>{text}</small>}
      {action && <button type="button" className="ru-btn" onClick={action.run}><Icon name="plus" size={15} /><span>{action.label}</span></button>}
    </div>
  );
}
function Placeholder({ rows = 3 }) {
  return <div className="ru-loading" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <span key={i} style={{ width: (90 - i * 16) + '%' }} />)}</div>;
}
function logUpsell() { if (typeof window.hqUpsellLog === 'function') window.hqUpsellLog(); }

// A press that sinks a little; nothing when the person asks for less motion.
function Press({ className, children, ...rest }) {
  const reduce = useReducedMotion();
  return (
    <m.button type="button" className={className} whileHover={reduce ? undefined : { y: -1 }} whileTap={reduce ? undefined : { scale: 0.96 }} transition={PRESS} {...rest}>
      {children}
    </m.button>
  );
}

// A ring gauge. The stroke draws in with strokeDashoffset (SVG paint, no layout). Over 100% it closes.
function ShareRing({ percent, size = 40, stroke = 3.5, tone = 'sky', label, children }) {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2 - 0.5, c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, percent || 0)), off = c * (1 - p);
  return (
    <span className={'ru-ring is-' + tone} style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="ru-ring-track" />
        <m.circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="ru-ring-fill"
          strokeDasharray={c} transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
          initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: off }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 220, damping: 28 }} />
      </svg>
      {children && <span className="ru-ring-mid">{children}</span>}
    </span>
  );
}

// ---------- phones (under 768px): their own header and telemetry band ----------
const PHONE_Q = '(max-width: 767px)';
function useIsPhone() {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(PHONE_Q).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const q = window.matchMedia(PHONE_Q), f = () => setOn(q.matches);
    q.addEventListener('change', f); f();
    return () => q.removeEventListener('change', f);
  }, []);
  return on;
}
function unread() { try { return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; } catch (e) { return 0; } }
// Flat header, edge to edge: title, the month stepper, search and the bell. data-pgh hooks into js/page-hero.js, so the
// buttons open search and the bell list the same way the blue header's did. Log is the floating + (hhFab 'upsells').
function MobileHead({ month, setMonth }) {
  const n = useLegacy(unread);
  const now = monthKey(new Date());
  return (
    <header className="ru-mhead" data-ru-mhead>
      <h1>Upsells</h1>
      <div className="ru-mstep is-sm" role="group" aria-label="Month">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><Icon name="chevron-left" size={16} /></button>
        <span className="ru-mlabel" aria-live="polite" data-ru-month aria-label={monthName(month)}>{shortMonth(month)} {month.slice(0, 4)}</span>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= now} aria-label="Next month"><Icon name="chevron-right" size={16} /></button>
      </div>
      <div className="ru-mic">
        <button type="button" data-pgh="search" aria-label="Search"><Icon name="search" size={20} /></button>
        <button type="button" data-pgh="bell" aria-label={'Notifications' + (n ? ', ' + n + ' unread' : '')}><Icon name="bell" size={20} />{n > 0 && <i className="ru-dot" />}</button>
      </div>
    </header>
  );
}
// A ring with a cyan-to-emerald arc and a soft glow. The arc draws with strokeDashoffset; the glow is a static filter.
function GlowRing({ percent, size = 96, stroke = 8, children, label, onClick }) {
  const reduce = useReducedMotion();
  const gid = 'ru-g' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const r = (size - stroke) / 2 - 2, c = 2 * Math.PI * r, p = Math.min(1, Math.max(0, percent || 0));
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag type={onClick ? 'button' : undefined} className="ru-gring" style={{ width: size, height: size }} onClick={onClick} aria-label={label} role={onClick ? undefined : 'img'}>
      <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size} aria-hidden="true">
        <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#22d3ee" /><stop offset="100%" stopColor="#34d399" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="ru-ring-track" />
        <m.circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" stroke={'url(#' + gid + ')'} className="ru-gring-arc"
          strokeDasharray={c} transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
          initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 160, damping: 24 }} />
      </svg>
      <span className="ru-ring-mid">{children}</span>
    </Tag>
  );
}
function MobileHero({ mgr, earn, sold, nAppr, nWait, prods, goal, teamSold, month, onEdit }) {
  const g = goal.data;
  const target = g && g.goal != null ? g.goal : 0;
  const have = mgr ? teamSold : (g ? g.sold : 0);   // managers see every row, so their ring moves the moment they approve
  const pct = target ? Math.min(Math.round((have / target) * 100), 999) : 0;
  const now = month === monthKey(new Date()), dl = daysLeft(month);
  return (
    <section className="ru-cell ru-card ru-sum ru-mhero" aria-label="Summary">
      <div className="ru-mhero-row">
        <div className="ru-mhero-l">
          <span className="ru-lbl">{mgr ? 'Commission owed' : 'You’ve earned'}</span>
          <Ticker value={earn} format={money2} className="ru-big" />
          <span className="ru-rate"><b>{Math.round(RATE * 100)}%</b> of approved sales{prods ? ', plus product pay' : ''}</span>
        </div>
        {target > 0 ? (
          <div className="ru-mhero-r" data-ru-goal>
            <GlowRing percent={have / target} label={money(Math.round(have)) + ' of a ' + money(target) + ' goal' + (mgr ? '. Tap to edit the goal.' : '')} onClick={mgr ? onEdit : undefined}>
              <b>{pct}%</b>
            </GlowRing>
            <small className="ru-mcap">{kMoney(have)} / {kMoney(target)} goal{now && dl ? ' · ' + plural(dl, 'day') + ' left' : ''}</small>
          </div>
        ) : mgr && g ? (
          <button type="button" className="ru-link ru-mhero-set" onClick={onEdit} data-ru-goal-edit>Set a goal</button>
        ) : null}
      </div>
      <Strip mgr={mgr} sold={sold} nAppr={nAppr} nWait={nWait} />
    </section>
  );
}
function Strip({ mgr, sold, nAppr, nWait }) {
  return (
    <p className="ru-mstrip">
      <span>Sold <b>{money(sold)}</b></span><i aria-hidden="true">·</i>
      <span>Approved <b className="is-ok">{nAppr}</b></span><i aria-hidden="true">·</i>
      <span title={mgr ? 'From the team, all months' : 'Yours, all months'}>Waiting <b className={nWait ? 'is-wait' : ''}>{nWait}</b></span>
    </p>
  );
}

// ---------- command ribbon ----------
function Ribbon({ month, setMonth, phone }) {
  const now = monthKey(new Date());
  if (phone) return <MobileHead month={month} setMonth={setMonth} />;
  return (<>
    <PageHero icon="activity" title="Upsells" sub={monthName(month)} className="ru-hero" />
    <header className="ru-ribbon ru-month" role="group" aria-label="Upsells month">
      <div className="ru-title-wrap">
        <div className="ru-title-row">
          <h1 className="ru-title">Upsells</h1>
          <div className="ru-mstep">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><Icon name="chevron-left" size={16} /></button>
        <span className="ru-mlabel" aria-live="polite" data-ru-month>{monthName(month)}</span>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= now} aria-label="Next month"><Icon name="chevron-right" size={16} /></button>
          </div>
          {month !== now && <button type="button" className="ru-link" onClick={() => setMonth(now)}>This month</button>}
        </div>
      </div>
      <Press className="ru-logbtn" onClick={logUpsell} aria-label="Log an upsell"><Icon name="plus" size={15} /><span className="ru-long">Log an upsell</span><span className="ru-short" aria-hidden="true">Log</span></Press>
    </header>
  </>);
}

// ---------- team goal (a ring, not a bar), under the commission figures ----------
function Goal({ month, goal, mgr, onEdit, teamSold }) {
  const g = goal.data;
  if (!g && goal.error) return <p className="ru-goal-note">The team goal couldn’t load. <button type="button" className="ru-link" onClick={goal.reload}>Try again</button></p>;
  if (!g) return <div className="ru-goal is-wait" aria-hidden="true" />;
  if (g.goal == null) {
    if (!mgr) return null;
    return (
      <div className="ru-goal is-none">
        <span>No team goal for {longMonth(month)}.</span>
        <button type="button" className="ru-link" onClick={onEdit} data-ru-goal-edit>Set a goal</button>
      </div>
    );
  }
  // Managers see every row, so their ring moves the moment they approve; techs get the team total from the server.
  const sold = mgr && teamSold != null ? teamSold : g.sold;
  const target = g.goal, hit = sold >= target, now = month === monthKey(new Date()), dl = daysLeft(month);
  const pct = Math.min(Math.round((sold / target) * 100), 999);
  const state = hit ? (sold > target ? money(Math.round(sold - target)) + ' over' : 'Right on target')
    : money(Math.round(Math.max(target - sold, 0))) + ' to go' + (now && dl ? ', ' + plural(dl, 'day') + ' left' : now ? '' : ', ended');
  return (
    <div className={'ru-goal' + (hit ? ' is-hit' : '')} data-ru-goal>
      <GlowRing percent={sold / target} size={150} stroke={11} label={money(Math.round(sold)) + ' of a ' + money(target) + ' goal'}><b>{pct}%</b></GlowRing>
      <div className="ru-goal-t">
        <span className="ru-lbl">{longMonth(month)} team goal
          {mgr && <button type="button" className="ru-link" onClick={onEdit} data-ru-goal-edit aria-label={'Edit the ' + longMonth(month) + ' goal'}>Edit</button>}
        </span>
        <div className="ru-goal-n"><Ticker value={Math.round(sold)} format={n => money(Math.round(n))} className="ru-goal-sold" /><span>of {money(target)}</span></div>
        <span className="ru-goal-st">{state}</span>
      </div>
    </div>
  );
}

// ---------- summary (left of the telemetry band) ----------
function Summary({ mgr, earn, sold, nAppr, nWait, prods, children }) {
  return (
    <section className="ru-cell ru-card ru-sum" aria-label="Summary">
      <span className="ru-lbl">{mgr ? 'Commission owed' : 'You’ve earned'}</span>
      <div className="ru-big-row">
        <Ticker value={earn} format={money2} className="ru-big" />
        <span className="ru-rate" title={prods ? 'Approved services earn 10%; products earn their set pay' : 'Approved upsells earn 10%'}><b>{Math.round(RATE * 100)}%</b> of approved sales{prods ? ', plus product pay' : ''}</span>
      </div>
      <dl className="ru-ledger">
        <div><dt>Sold</dt><dd>{money(sold)}</dd></div>
        <div className="is-ok"><dt>Approved</dt><dd>{nAppr}</dd></div>
        <div className={nWait ? 'is-wait' : ''} title={mgr ? 'From the team, all months' : 'Yours, all months'}><dt>Waiting</dt><dd>{nWait}</dd></div>
      </dl>
      {children}
    </section>
  );
}

// ---------- what's selling: bubbles ----------
// Bubble area is proportional to dollars (diameter = sqrt), so a bubble twice the size means twice the money.
const TYPE_BUBBLES = 8;
const bubbleIn = { hidden: { opacity: 0, scale: 0.94 }, show: { opacity: 1, scale: 1 } };
// Squarified tile map: each tile's area is its share of approved dollars, so the box fills edge to edge (no bars).
function squarify(items, x, y, w, h) {
  const out = [], rest = items.slice(), total = rest.reduce((a, t) => a + t.v, 0) || 1;
  const scale = (w * h) / total;
  let row = [], X = x, Y = y, W = w, H = h;
  const worst = (r, side) => { const s = r.reduce((a, t) => a + t.v * scale, 0), mx = Math.max(...r.map(t => t.v * scale)), mn = Math.min(...r.map(t => t.v * scale));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  const lay = r => {
    const s = r.reduce((a, t) => a + t.v * scale, 0);
    if (W >= H) { const cw = s / H; let cy = Y; r.forEach(t => { const ch = (t.v * scale) / cw; out.push({ ...t, x: X, y: cy, w: cw, h: ch }); cy += ch; }); X += cw; W -= cw; }
    else { const ch = s / W; let cx = X; r.forEach(t => { const tw = (t.v * scale) / ch; out.push({ ...t, x: cx, y: Y, w: tw, h: ch }); cx += tw; }); Y += ch; H -= ch; }
  };
  while (rest.length) {
    const t = rest[0], side = Math.min(W, H);
    if (!row.length || worst(row.concat(t), side) <= worst(row, side)) { row.push(t); rest.shift(); }
    else { lay(row); row = []; }
  }
  if (row.length) lay(row);
  return out;
}
// Tiles grow in from their top-left corner, biggest first.
const tileIn = { hidden: { opacity: 0, scale: 0.9 }, show: { opacity: 1, scale: 1 } };
const TILE_MORPH = { type: 'spring', stiffness: 260, damping: 30 };
// Mouse only: a tile tips a few degrees toward the cursor, a soft light follows it, the tile lifts and the others fade
// back (CSS). Transform and opacity only.
function useFinePointer() {
  const q = '(hover: hover) and (pointer: fine)';
  const [fine, setFine] = useState(() => typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(q), f = () => setFine(mq.matches);
    mq.addEventListener('change', f); return () => mq.removeEventListener('change', f);
  }, []);
  return fine;
}
function Tile({ className, style, children, tip, big, onClick, ...rest }) {
  const reduce = useReducedMotion(), fine = useFinePointer(), live = fine && !reduce;
  const px = useMotionValue(0.5), py = useMotionValue(0.5), sx = useMotionValue(0), sy = useMotionValue(0), glow = useMotionValue(0);
  const deg = big ? 3 : 6, soft = { stiffness: 300, damping: 28, mass: 0.6 };
  const rotateX = useSpring(useTransform(py, [0, 1], [deg, -deg]), soft);
  const rotateY = useSpring(useTransform(px, [0, 1], [-deg, deg]), soft);
  const sheen = useSpring(glow, { stiffness: 200, damping: 30 });
  const move = e => {
    if (!live) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width); py.set((e.clientY - r.top) / r.height);
    sx.set(e.clientX - r.left - 130); sy.set(e.clientY - r.top - 130); glow.set(1);
  };
  const leave = () => { px.set(0.5); py.set(0.5); glow.set(0); };
  return (
    <m.button type="button" layout variants={tileIn} transition={{ ...SPRING, layout: TILE_MORPH }} className={className} style={{ ...style, transformOrigin: '0 0' }}
      onPointerMove={move} onPointerLeave={leave} onClick={onClick} whileHover={live ? { y: -4, scale: 1.015 } : undefined} whileTap={reduce ? undefined : { scale: 0.97 }} {...rest}>
      <m.span className="ru-tile-in" style={live ? { rotateX, rotateY, transformPerspective: 700 } : undefined}>
        {live && <m.span className="ru-sheen" aria-hidden="true" style={{ x: sx, y: sy, opacity: sheen }} />}
        <m.span className="ru-tile-txt" layout="position" transition={TILE_MORPH}>{children}</m.span>
      </m.span>
      {tip}
    </m.button>
  );
}
function ByType({ appr, month, mgr, picked, onPick }) {
  const [all, setAll] = useState(false);
  const reduce = useReducedMotion();
  const list = byType(appr);
  if (!list.length) return <Empty title={'Nothing approved in ' + monthName(month) + ' yet'} text={mgr ? 'Approved upsells show here by service.' : 'Once a manager approves your upsells, they show here by service.'} />;
  const tot = sum(list, t => t.amt) || 1;
  const top = all ? list : list.slice(0, TYPE_BUBBLES), others = all ? [] : list.slice(TYPE_BUBBLES);
  const items = top.map(t => ({ key: t.name, v: t.amt, t }));
  if (others.length) items.push({ key: '__more', v: Math.max(sum(others, o => o.amt), tot * 0.04), more: others });
  // Laid out on a 160 x 100 box (about the shape of the cell), then placed with percentages so it stretches.
  const tiles = squarify(items, 0, 0, 160, 100);
  return (
    <m.div key={month} className="ru-tiles" role="group" aria-label="Approved dollars by service. Pick one to filter the list." initial="hidden" animate="show"
      transition={{ staggerChildren: reduce ? 0 : 0.05 }}>
      {tiles.map((b, i) => {
        const pos = { left: (b.x / 160) * 100 + '%', top: b.y + '%', width: (b.w / 160) * 100 + '%', height: b.h + '%' };
        const area = (b.w * b.h) / 16000, size = area > 0.12 ? ' is-l' : area > 0.06 ? '' : area > 0.03 ? ' is-s' : ' is-xs';
        if (b.more) {
          const amt = sum(b.more, o => o.amt);
          return (
            <Tile key="__more" className={'ru-tile is-more' + size} style={pos} onClick={() => setAll(true)}
              aria-label={'Show ' + plural(b.more.length, 'more service') + ', ' + money(amt)}>
              <b>+{b.more.length} more</b><em>{kMoney(amt)}</em>
            </Tile>
          );
        }
        const t = b.t, on = picked === t.name, share = Math.round((t.amt / tot) * 100);
        return (
          <Tile key={t.name} big={size === ' is-l'}
            className={'ru-tile' + (i === 0 ? ' is-lead' : '') + (on ? ' is-on' : '') + (picked && !on ? ' is-dim' : '') + size}
            style={pos} onClick={() => onPick(on ? null : t.name)} aria-pressed={on}
            aria-label={svcTitle(t.name) + ', ' + money(t.amt) + ', ' + share + '% of approved, ' + plural(t.n, 'upsell') + (on ? '. Showing only these; tap to clear.' : '. Tap to filter the list.')}
            title={svcTitle(t.name) + ', ' + plural(t.n, 'upsell') + ', ' + money(t.amt)} data-ru-bub={t.name}
            tip={<span className="ru-tip" role="presentation" aria-hidden="true">{on ? 'Click to show every upsell' : 'Click to see these ' + plural(t.n, 'upsell')}</span>}>
            <Ticker value={share} format={n => Math.round(n) + '%'} className="ru-tile-pct" />
            <span>{svcTitle(t.name)}</span>
            <em>{kMoney(t.amt)}</em>
          </Tile>
        );
      })}
      {all && list.length > TYPE_BUBBLES && <button type="button" className="ru-link ru-tiles-less" onClick={() => setAll(false)}>Show top {TYPE_BUBBLES}</button>}
    </m.div>
  );
}
// The 6 months ending with the one on view. Each month is a bubble sized by approved dollars; a dashed orbit marks its
// team goal (managers only: a tech's bubbles are their own sales, which don't compare to a team goal). A bubble opens
// its month.
function ByMonth({ rows, month, goals, mgr, setMonth }) {
  const reduce = useReducedMotion();
  const keys = [-5, -4, -3, -2, -1, 0].map(n => shiftMonth(month, n));
  const vals = keys.map(k => { const a = rows.filter(x => monthOf(x) === k && status(x) === 'approved'); return { k, n: a.length, amt: sum(a, amt) }; });
  const gl = keys.map((k, i) => (mgr && goals[i] && goals[i].goal ? goals[i].goal : 0));
  const top = Math.max(...vals.map(v => v.amt));
  if (!top) return <Empty title="No approved upsells in these 6 months" text="Approved upsells add up here month by month." />;
  const mx = Math.max(top, ...gl);
  const best = vals.reduce((b, v) => (v.amt > b.amt ? v : b), vals[0]);
  const cur = vals[5], prev = vals[4], now = month === monthKey(new Date());
  let tail = '';
  if (best !== cur) {
    if (cur.amt > prev.amt) tail = ' ' + longMonth(cur.k) + ' is ahead of ' + longMonth(prev.k) + (now ? ' so far' : '') + '.';
    else if (cur.amt < prev.amt && !now) tail = ' ' + longMonth(cur.k) + ' came in under ' + longMonth(prev.k) + '.';
  }
  const hits = vals.filter((v, i) => gl[i] && v.amt >= gl[i]).length;
  return (
    <>
      <m.div className="ru-months" initial="hidden" animate="show" transition={{ staggerChildren: reduce ? 0 : 0.03 }}>
        {vals.map((v, i) => {
          const s = v.amt ? Math.max(0.18, Math.sqrt(v.amt / mx)) : 0, g = gl[i] ? Math.sqrt(gl[i] / mx) : 0;
          return (
            <m.button key={v.k} type="button" variants={bubbleIn} transition={SPRING} className={'ru-mc' + (i === 5 ? ' is-now' : '') + (v === best ? ' is-best' : '')} onClick={() => setMonth(v.k)}
              aria-label={monthName(v.k) + ': ' + money(v.amt) + ' from ' + plural(v.n, 'approved upsell') + (gl[i] ? ', goal ' + money(gl[i]) : '')} title={monthName(v.k) + ', ' + money(v.amt) + ', ' + plural(v.n, 'upsell')}
              whileHover={reduce ? undefined : { y: -2 }} whileTap={reduce ? undefined : { scale: 0.96 }}>
              <span className="ru-orb">
                {s > 0 && <i style={{ width: s * 100 + '%', height: s * 100 + '%' }} />}
                {g > 0 && <s className={'ru-tick' + (v.amt >= gl[i] ? ' is-hit' : '')} style={{ width: g * 100 + '%', height: g * 100 + '%' }} title={'Goal ' + money(gl[i])} />}
              </span>
              <b>{kMoney(v.amt)}</b><span>{shortMonth(v.k)}</span>
            </m.button>
          );
        })}
      </m.div>
      <p className="ru-note">Best month: {longMonth(best.k)}, {money(best.amt)}.{tail}</p>
      {gl.some(Boolean) && <p className="ru-note"><s className="ru-tick is-key" aria-hidden="true" />Dashed rings mark each month’s team goal, goal hit in {plural(hits, 'month')} of these 6.</p>}
    </>
  );
}
function Selling({ view, setView, appr, vis, month, goals, mgr, setMonth, picked, onPick }) {
  return (
    <section className="ru-cell ru-card ru-sell" aria-label="What’s selling">
      <header className="ru-head">
        <div className="ru-head-t">
          <h2>What’s selling</h2>
          <AnimatePresence initial={false}>
            {picked && view === 'type' && (
              <m.button key="pick" type="button" className="ru-badge is-sky is-btn" onClick={() => onPick(null)} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                transition={SPRING} aria-label={'Clear the ' + svcTitle(picked) + ' filter'} data-ru-clear>
                {svcTitle(picked)}<Icon name="x" size={13} />
              </m.button>
            )}
          </AnimatePresence>
        </div>
        <Pills id="ru-view" label="What’s selling view" value={view} onChange={setView} options={[{ id: 'type', label: 'By type' }, { id: 'month', label: 'By month' }]} />
      </header>
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={view} className="ru-sell-body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
          {view === 'month' ? <ByMonth rows={vis} month={month} goals={goals} mgr={mgr} setMonth={setMonth} /> : <ByType appr={appr} month={month} mgr={mgr} picked={picked} onPick={onPick} />}
        </m.div>
      </AnimatePresence>
    </section>
  );
}

// ---------- the month's flow ----------
// Where the month's logged dollars went (approved, still waiting, declined) as one split flow, beside four stats:
// the average sale against the month before, the share of decided upsells that were approved, how many were logged
// against the same point last month, and the biggest sale. Built on the stat kit (src/lib/stat-kit.jsx).
function Flow({ scope, vis, month, mgr }) {
  const f = useMemo(() => {
    const of = st => scope.filter(x => status(x) === st);
    const appr = of('approved'), wait = of('submitted'), dec = of('declined');
    const kept = scope.filter(x => status(x) !== 'declined' && amt(x) > 0);
    // The month before, cut at the same day when this is the month we are in, so the comparison is like for like.
    const now = month === monthKey(new Date()), day = String(new Date().getDate()).padStart(2, '0'), pm = shiftMonth(month, -1);
    const prevAll = vis.filter(x => monthOf(x) === pm);
    const prev = now ? prevAll.filter(x => String(x.date || x.at || '').slice(8, 10) <= day) : prevAll;
    const prevKept = prevAll.filter(x => status(x) !== 'declined' && amt(x) > 0);
    const avg = l => (l.length ? sum(l, amt) / l.length : 0);
    const best = kept.slice().sort((a, b) => amt(b) - amt(a))[0] || null;
    return { appr, wait, dec, kept, prev, prevKept, avg, best, now, pm };
  }, [scope, vis, month]);
  const decided = f.appr.length + f.dec.length;
  const whole = n => money(Math.round(n));
  return (
    <section className="ru-cell ru-card ru-flow" aria-label={longMonth(month) + ' flow'} data-ru-flow>
      <div className="ru-flow-in">
      <div className="ru-flow-a">
        <header className="ru-head"><h2>{mgr ? 'Where ' + longMonth(month) + '’s upsells went' : 'Where my ' + longMonth(month) + ' upsells went'}</h2></header>
        {scope.length ? (
          <SplitFlow label={longMonth(month) + ' upsells by decision'} format={whole}
            source={{ label: 'Logged', value: sum(scope, amt), note: plural(scope.length, 'upsell') }}
            parts={[
              { id: 'approved', label: 'Approved', value: sum(f.appr, amt), tone: 'ok', note: plural(f.appr.length, 'upsell') },
              { id: 'waiting', label: 'Waiting', value: sum(f.wait, amt), tone: 'wait', note: plural(f.wait.length, 'upsell') },
              { id: 'declined', label: 'Declined', value: sum(f.dec, amt), tone: 'off', note: plural(f.dec.length, 'upsell') }]} />
        ) : <p className="ru-note">Nothing logged in {longMonth(month)}.</p>}
      </div>
      <div className="ru-flow-b">
        <StatRow label={longMonth(month) + ' in numbers'}>
          <StatCard id="avg" label="Average sale" value={f.kept.length ? f.avg(f.kept) : '\u2013'} format={whole}
            delta={f.kept.length && f.prevKept.length ? { pct: ((f.avg(f.kept) - f.avg(f.prevKept)) / f.avg(f.prevKept)) * 100, what: shortMonth(f.pm) } : null}
            note={!f.kept.length ? 'Nothing to average yet' : !f.prevKept.length ? 'No sales in ' + shortMonth(f.pm) + ' to compare' : ''} />
          <StatCard id="rate" label="Approval rate" value={decided ? f.appr.length + ' of ' + decided : '\u2013'}
            ring={decided ? { value: f.appr.length, max: decided, size: 52, stroke: 6, label: f.appr.length + ' of ' + decided + ' decided upsells approved' } : null}
            note={decided ? 'were approved' : 'Nothing decided yet'} />
          <StatCard id="logged" label="Logged" value={scope.length}
            delta={f.prev.length ? { pct: ((scope.length - f.prev.length) / f.prev.length) * 100, what: f.now ? 'this point in ' + shortMonth(f.pm) : shortMonth(f.pm) } : null}
            note={f.prev.length ? '' : 'None in ' + shortMonth(f.pm) + ' to compare'} />
          <StatCard id="best" label="Biggest sale" value={f.best ? amt(f.best) : '\u2013'} format={whole}
            note={f.best ? [mgr ? firstName(who(f.best)) : '', svcTitle(label(f.best))].filter(Boolean).join(', ') : 'Nothing sold yet'} />
        </StatRow>
      </div>
      </div>
    </section>
  );
}

// ---------- payroll rail ----------
// The text for payroll. On the clipboard straight away when the browser allows it; otherwise CopySheet shows it.
function payrollText(month, appr) {
  const t = {};
  appr.forEach(x => { const k = who(x); const r = t[k] || (t[k] = { n: 0, sold: 0, earn: 0, units: 0 }); r.n++; r.sold += amt(x); r.earn += earned(x); r.units += lines(x).reduce((u, p) => u + (Number(p.qty) || 0), 0); });
  const out = ['Upsell commission, ' + monthName(month) + ' (' + Math.round(RATE * 100) + (anyProducts(appr) ? '% of approved services, plus the set pay per product' : '% of approved upsells') + ')'];
  Object.keys(t).sort().forEach(k => { const r = t[k]; out.push(k + ': ' + money2(r.earn) + ' (' + plural(r.n, 'upsell') + ', ' + money2(r.sold) + ' sold' + (r.units ? ', ' + plural(r.units, 'product') : '') + ')'); });
  out.push('Total: ' + money2(sum(appr, earned)));
  return out.join('\n');
}
function Payroll({ month, appr }) {
  const [copyText, setCopyText] = useState(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = () => {
    const text = payrollText(month, appr);
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
      () => { setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 1800); },
      () => setCopyText(text));
  };
  const techs = byTech(appr).sort((a, b) => b.earn - a.earn || (a.name < b.name ? -1 : 1));
  const total = sum(appr, amt) || 1;
  return (
    <aside className="ru-cell ru-card ru-pay" aria-label={'Payroll, ' + longMonth(month)}>
      <header className="ru-head">
        <h2>Payroll, {longMonth(month)}</h2>
        {techs.length > 0 && (
          <Press className={'ru-copy' + (copied ? ' is-done' : '')} onClick={copy} data-ru-copy aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <m.span key={copied ? 'y' : 'n'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.12 }}>
                {copied ? <><Icon name="check" size={14} />Copied</> : 'Copy for payroll'}
              </m.span>
            </AnimatePresence>
          </Press>
        )}
      </header>
      {techs.length ? (
        <>
          <ul className="ru-pay-list">
            {techs.map((t, i) => {
              const share = t.sold / total;
              return (
                <li key={t.key} className="ru-pay-row">
                  <Avatar name={t.name} />
                  <span className="ru-pay-t"><b>{t.name}</b><small>{plural(t.n, 'upsell')} · {Math.round(share * 100)}% share</small></span>
                  <span className="ru-pay-n"><b>{money(t.sold)}</b><small>+{money2(t.earn)}</small></span>
                  <ShareRing percent={share} tone={i === 0 ? 'amber' : 'sky'}><b>{Math.round(share * 100)}%</b></ShareRing>
                </li>
              );
            })}
          </ul>
          <div className="ru-pay-total"><span>Total</span><span><b>{money(sum(appr, amt))}</b><em>{money2(sum(appr, earned))}</em></span></div>
        </>
      ) : <Empty title={'No approved upsells in ' + monthName(month) + ' yet'} text="Commission per tech shows here once upsells are approved." />}
      <CopySheet open={copyText != null} text={copyText || ''} onClose={() => setCopyText(null)} />
    </aside>
  );
}

// ---------- the ledger ----------
function Item({ x, mgr, uid, open, onToggle, onDecide, onDelete, busy, phone }) {
  const st = status(x), own = x.staff_id === uid || x.by === uid, canDel = mgr || (own && st === 'submitted');
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const ls = lines(x);
  const from = [...new Set(ls.map(p => p.place).filter(Boolean))];
  const title = x.service ? svcTitle(x.service) : (ls.length ? 'Products' : 'Upsell');
  const meta = [fmtDay(x.date), (mgr || !own) ? who(x) : '', x.customer].filter(Boolean).join(' · ');
  const show = open || declining;
  return (
    <m.li className={'ru-item is-' + st + (show ? ' is-open' : '')} layout="position" transition={SPRING} data-ru-item={x.id}
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}>
      <button type="button" className="ru-item-top" onClick={onToggle} aria-expanded={show}>
        <span className="ru-item-t"><span className="ru-item-h"><b>{title}</b><i className={'ru-st is-' + st}>{STATUS_WORD[st] || st}</i></span><small>{meta}</small></span>
        <span className="ru-item-amt"><b>{money(x.amount)}</b>
          {st === 'approved' ? <small className="is-ok">+{money2(earned(x))}</small> : st === 'submitted' ? <small className="is-ok is-pend" title="Earns this once approved">+{money2(earnsOf(x))}</small> : <small className="is-bad">Declined</small>}
        </span>
        <m.span className="ru-caret" animate={{ rotate: show ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span>
      </button>
      {mgr && st === 'submitted' && !declining && (
        <div className="ru-acts">
          <button type="button" className="ru-btn is-bad" disabled={busy} onClick={() => { setDeclining(true); }} data-ru-decline>Decline</button>
          <button type="button" className="ru-btn is-go" disabled={busy} onClick={() => onDecide(x, 'approved')} data-ru-approve><Icon name="check" size={15} /><span>Approve</span></button>
        </div>
      )}
      <AnimatePresence initial={false}>
        {show && (
          <m.div className="ru-more" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: { duration: 0.08 } }} transition={{ duration: 0.16, ease: 'easeOut' }}>
            {declining && (
              <form className="ru-decline" onSubmit={e => { e.preventDefault(); onDecide(x, 'declined', note.trim()).then(ok => { if (ok) setDeclining(false); }); }}>
                <label htmlFor={'ru-why-' + x.id}>Why is it declined? {firstName(who(x))} will see this.</label>
                <textarea id={'ru-why-' + x.id} rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)} autoFocus placeholder="Optional" />
                <div className="ru-acts">
                  <button type="button" className="ru-btn" onClick={() => setDeclining(false)}>Cancel</button>
                  <button type="submit" className="ru-btn is-bad is-solid" disabled={busy} data-ru-decline-confirm>Decline upsell</button>
                </div>
              </form>
            )}
            <div className="ru-detail">
              <dl className="ru-facts">
                {x.address && <div><dt>Address</dt><dd>{x.address}</dd></div>}
                {(!mgr && own) ? null : <div><dt>Sold by</dt><dd>{who(x)}</dd></div>}
                {x.decidedByName && st !== 'submitted' && <div><dt>{st === 'approved' ? 'Approved by' : 'Declined by'}</dt><dd>{x.decidedByName}</dd></div>}
                <div><dt>Commission</dt><dd>{Math.round((x.rate != null ? Number(x.rate) : RATE) * 100)}%{ls.length ? ' + product pay' : ''}, pays {money2(earnsOf(x))}</dd></div>
              </dl>
              {ls.length > 0 && (
                <ul className="ru-plines" aria-label="Products sold">
                  {x.service && <li><span>{svcTitle(x.service)}</span><b>{money(svcAmt(x))}</b></li>}
                  {ls.map((p, i) => <li key={i}><span>{lineText(p)}</span><b>{money((Number(p.qty) || 0) * (Number(p.price) || 0))}</b></li>)}
                </ul>
              )}
              {from.length > 0 && <p className="ru-from"><Icon name="truck" size={14} />From {from.map(placeName).join(', ')}</p>}
              {x.notes && <p className="ru-notes">{x.notes}</p>}
              {x.managerNote && <p className="ru-notes is-mgr"><Icon name="info" size={14} />{x.managerNote}</p>}
            </div>
            {!declining && (mgr && st !== 'submitted' || canDel) && (
              <div className="ru-acts is-end">
                {mgr && st !== 'submitted' && <button type="button" className="ru-link" disabled={busy} onClick={() => onDecide(x, 'submitted')} data-ru-undo>Undo {st === 'approved' ? 'approval' : 'decline'}</button>}
                {canDel && <button type="button" className="ru-btn is-bad" disabled={busy} onClick={() => onDelete(x)} data-ru-del><Icon name="trash" size={15} /><span>Delete</span></button>}
              </div>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </m.li>
  );
}

const PAGE = 25;   // rows drawn at a time; a busy month has 100+
function List({ mgr, uid, scope, rows, month, setMonth, filter, setFilter, picked, onPick, phone }) {
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { setShown(PAGE); }, [month, filter, picked]);
  const inPick = scope.filter(x => inService(x, picked));
  const counts = { all: inPick.length, submitted: 0, approved: 0, declined: 0 };
  inPick.forEach(x => { counts[status(x)] = (counts[status(x)] || 0) + 1; });
  let list = inPick.filter(x => filter === 'all' || status(x) === filter);
  if (mgr) list = list.filter(x => status(x) === 'submitted').concat(list.filter(x => status(x) !== 'submitted'));
  const elsewhere = rows.filter(x => status(x) === 'submitted' && (mgr || x.staff_id === uid || x.by === uid) && monthOf(x) !== month);
  const newest = elsewhere.map(monthOf).sort().pop();

  // Approve / Decline are one tap, so each says what happened, with Undo (back to waiting). The row changes on screen
  // straight away and goes back if the save fails.
  async function decide(x, st, note) {
    const before = Object.assign({}, x);
    setBusy(x.id);
    mutate(upsellRows, d => d.map(r => (r.id === x.id ? Object.assign({}, r, { status: st, managerNote: st === 'declined' && note ? note : st === 'submitted' ? undefined : r.managerNote }) : r)));
    try {
      await setStatus(x.id, st, note);
      if (st !== 'submitted') {
        const after = Object.assign({}, x, { status: st });
        snack(st === 'approved' ? 'Approved. ' + who(x) + ' earns ' + money2(earnsOf(x)) + '.' : 'Declined. ' + who(x) + ' has been told.',
          { action: 'Undo', ms: 6000, onAction: () => decide(after, 'submitted') });
      }
      if (open === x.id) setOpen(null);
      return true;
    } catch (e) {
      mutate(upsellRows, d => d.map(r => (r.id === x.id ? before : r)));
      snack(errSay(e, 'That didn’t save. Check your signal and try again.'), { kind: 'error' });
      return false;
    } finally { setBusy(null); }
  }
  async function del(x) {
    const ls = lines(x);
    const back = ls.length && status(x) !== 'declined' ? ' The products go back to ' + [...new Set(ls.map(p => placeName(p.place)).filter(Boolean))].join(' and ') + '.' : '';
    const ok = typeof window.hqConfirm === 'function'
      ? await window.hqConfirm('Delete this upsell (' + label(x) + ', ' + money(x.amount) + ')?' + (status(x) === 'approved' ? ' It also comes off the Leaderboard and payroll.' : '') + back)
      : window.confirm('Delete this upsell?');
    if (!ok) return;
    setBusy(x.id);
    try {
      await removeUpsell(x.id);
      mutate(upsellRows, d => d.filter(r => r.id !== x.id));
      snack('Upsell deleted.');
    } catch (e) {
      snack(errSay(e, 'That upsell couldn’t be deleted. Check your signal and try again.'), { kind: 'error' });
    } finally { setBusy(null); }
  }

  // Phones fit all four on one row with short words.
  const opts = [{ id: 'all', label: 'All', n: counts.all }, { id: 'submitted', label: phone ? 'Wait' : 'Waiting', n: counts.submitted },
    { id: 'approved', label: phone ? 'App' : 'Approved', n: counts.approved }, { id: 'declined', label: phone ? 'Dec' : 'Declined', n: counts.declined }];
  return (
    <section className="ru-cell ru-card ru-all" aria-label={mgr ? 'All upsells' : 'Your upsells'}>
      <header className="ru-head is-band">
        <div className="ru-head-t">
          <h2>{mgr ? 'All upsells' : 'Your upsells'}</h2>
          {picked && <button type="button" className="ru-badge is-sky is-btn" onClick={() => onPick(null)} aria-label={'Clear the ' + svcTitle(picked) + ' filter'}>{svcTitle(picked)}<Icon name="x" size={13} /></button>}
        </div>
        <Pills id="ru-filter" label="Filter by status" options={opts} value={filter} onChange={f => { setFilter(f); setOpen(null); }} />
      </header>
      {elsewhere.length > 0 && (
        <p className="ru-elsewhere">
          <Icon name="clock-hour-4" size={16} />
          <span>{plural(elsewhere.length, 'more upsell')} waiting from other months.</span>
          <button type="button" className="ru-link" onClick={() => { setMonth(newest); setFilter('submitted'); onPick(null); }} data-ru-elsewhere>Show {longMonth(newest)}</button>
        </p>
      )}
      {list.length ? (
        <ul className="ru-list">
          <AnimatePresence initial={false} mode="popLayout">
            {list.slice(0, shown).map(x => <Item key={x.id} x={x} mgr={mgr} uid={uid} busy={busy === x.id} open={open === x.id}
              onToggle={() => setOpen(open === x.id ? null : x.id)} onDecide={decide} onDelete={del} phone={phone} />)}
          </AnimatePresence>
        </ul>
      ) : null}
      {list.length > shown && <button type="button" className="ru-btn ru-show" onClick={() => setShown(shown + PAGE)} data-ru-show>Show {Math.min(PAGE, list.length - shown)} more of {list.length - shown}</button>}
      {!list.length && (
        <div className="ru-pad">
          <Empty title={inPick.length ? 'Nothing with this status' : picked ? 'No ' + svcTitle(picked) + ' upsells in ' + monthName(month) : 'No upsells in ' + monthName(month) + ' yet'}
            text={inPick.length ? 'Pick another filter to see the rest.' : picked ? 'Clear the service filter to see the rest.' : mgr ? 'When a tech logs an upsell, it shows up here for you to approve.' : 'Sold a customer something extra on a job? Log it and earn ' + Math.round(RATE * 100) + '% once a manager approves it.'}
            action={inPick.length ? null : picked ? { label: 'Show every service', run: () => onPick(null) } : { label: 'Log an upsell', run: logUpsell }} />
        </div>
      )}
    </section>
  );
}

// ---------- the page ----------
export function UpsellsPage() {
  const { user, isManager: mgr } = useAuth();
  const reduce = useReducedMotion();
  const phone = useIsPhone();
  const uid = (user && user.uid) || '';
  const [month, setMonthState] = useState(() => monthKey(new Date()));
  const [filter, setFilter] = useState('all');
  const [picked, setPicked] = useState(null);   // a "What's selling" service filtering the ledger
  const [goalOpen, setGoalOpen] = useState(false);
  const [view, setViewState] = useState(() => { try { return localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'type'; } catch (e) { return 'type'; } });
  const setView = v => { setViewState(v); if (v === 'month') setPicked(null); try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* this visit only */ } };
  const setMonth = k => { setMonthState(k); setPicked(null); };
  const data = useResource(upsellRows);
  const goal = useResource(goalFor(month));
  // The 6 months under "By month" each have a goal; only read when that view is open and the person is a manager.
  const six = [-5, -4, -3, -2, -1].map(n => shiftMonth(month, n));
  const want = mgr && view === 'month';
  const g0 = useResource(want ? goalFor(six[0]) : null), g1 = useResource(want ? goalFor(six[1]) : null), g2 = useResource(want ? goalFor(six[2]) : null);
  const g3 = useResource(want ? goalFor(six[3]) : null), g4 = useResource(want ? goalFor(six[4]) : null);
  const goals = [g0.data, g1.data, g2.data, g3.data, g4.data, goal.data];

  // A new upsell from the log sheet opens its month, with every status showing.
  useEffect(() => on(CHANGED, e => { const k = e && e.detail && e.detail.month; if (k) { setMonth(k); setFilter('all'); } }), []);

  const rows = Array.isArray(data.data) ? data.data : null;
  const derived = useMemo(() => {
    if (!rows) return null;
    const mine = x => x.staff_id === uid || x.by === uid;
    const vis = mgr ? rows : rows.filter(mine);
    const scope = vis.filter(x => monthOf(x) === month);
    const appr = scope.filter(x => status(x) === 'approved');
    return { vis, scope, appr, waiting: vis.filter(x => status(x) === 'submitted').length, prods: anyProducts(scope) };
  }, [rows, uid, mgr, month]);

  if (!user) return null;
  if (!derived) {
    return (
      <div className={'ru ru-deck-page' + (phone ? ' is-phone' : '')} data-ru-page>
        <Ribbon month={month} setMonth={setMonth} phone={phone} />
        <div className="ru-deck is-solo">
          {data.error
            ? <div className="ru-cell ru-pad"><Empty title="Upsells couldn’t load" text="Check your signal and try again." action={{ label: 'Try again', run: data.reload }} /></div>
            : <div className="ru-cell ru-pad"><Placeholder rows={4} /></div>}
        </div>
      </div>
    );
  }
  const { vis, scope, appr, waiting, prods } = derived;
  const earn = sum(appr, earned), sold = sum(appr, amt);
  const onPick = name => { setPicked(name); setFilter('all'); };
  return (
    <div className={'ru ru-deck-page' + (mgr ? ' is-mgr' : ' is-me') + (phone ? ' is-phone' : '')} data-ru-page>
      <Ribbon month={month} setMonth={setMonth} phone={phone} />
      <m.div className="ru-deck" key={mgr ? 'm' : 't'} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
        {phone
          ? <MobileHero mgr={mgr} earn={earn} sold={sold} nAppr={appr.length} nWait={waiting} prods={prods} goal={goal} teamSold={sold} month={month} onEdit={() => setGoalOpen(true)} />
          : (
            <Summary mgr={mgr} earn={earn} sold={sold} nAppr={appr.length} nWait={waiting} prods={prods}>
              <Goal month={month} goal={goal} mgr={mgr} teamSold={sold} onEdit={() => setGoalOpen(true)} />
            </Summary>
          )}
        <Selling view={view} setView={setView} appr={appr} vis={vis} month={month} goals={goals} mgr={mgr} setMonth={setMonth} picked={picked} onPick={onPick} />
        <Flow scope={scope} vis={vis} month={month} mgr={mgr} />
        <List mgr={mgr} uid={uid} scope={scope} rows={rows} month={month} setMonth={setMonth} filter={filter} setFilter={setFilter} picked={picked} onPick={onPick} phone={phone} />
        {mgr && <Payroll month={month} appr={appr} />}
      </m.div>
      <Stale state={data} />
      {mgr && <GoalSheet open={goalOpen} month={month} goal={goal.data} onClose={() => setGoalOpen(false)} onSaved={d => { mutate(goalFor(month), () => d); }} />}
    </div>
  );
}
