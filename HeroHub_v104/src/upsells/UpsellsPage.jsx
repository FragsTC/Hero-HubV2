// The Upsells page in React. Techs log the extra work they sell on a job; a manager approves or declines it. Approved
// upsells earn the tech 10% (data.rate) plus a set pay per product, totalled per month for payroll.
//
// Layout, left to right on a laptop and top to bottom on a phone:
//   month switcher;
//   Summary: commission owed (managers) or earned (techs), sold / approved / waiting, and the month's team goal;
//   What's selling: approved dollars by service for the month, or the last 6 months side by side;
//   the month's upsells (waiting ones first for managers, Approve / Decline on each row, Undo after);
//   Payroll by tech with "Copy for payroll" (managers).
// The "Log an upsell" button stays in the screen's top bar and opens the legacy dialog (window.hqUpsellLog).
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { on } from '../lib/events.js';
import { mutate, useResource } from '../home/data/resource.js';
import { Icon, Pills, SOFT, SPRING, Stale, Ticker } from '../home/ui/index.jsx';
import {
  CHANGED, RATE, amt, anyProducts, byTech, byType, daysLeft, earned, earnsOf, fmtDay, goalFor, kMoney, label, lineText, lines,
  longMonth, money, money2, monthKey, monthName, monthOf, placeName, plural, removeUpsell, saveGoal, serverSays,
  setStatus, shiftMonth, shortMonth, status, sum, svcAmt, upsellRows, who
} from './data.js';

const VIEW_KEY = 'hq-up-view';   // shared with the legacy page, so the choice carries over either way
const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'Someone';
const errSay = (e, fallback) => serverSays(e) || fallback;

// ---------- small parts ----------
function Section({ className, title, icon, end, children, label }) {
  return (
    <m.section className={'rh-card ru-card ' + className} aria-label={label || title} variants={cardIn} transition={SPRING}>
      {title && (
        <header className="rh-card-head">
          <div className="rh-card-title">{icon && <Icon name={icon} size={20} />}<h2>{title}</h2></div>
          {end}
        </header>
      )}
      {children}
    </m.section>
  );
}
const cardIn = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: SOFT } };
const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };

function Empty({ title, text, action }) {
  return (
    <div className="ru-empty">
      <b>{title}</b>
      {text && <small>{text}</small>}
      {action && <button type="button" className="rh-btn is-ghost" onClick={action.run}><Icon name="plus" size={15} /><span>{action.label}</span></button>}
    </div>
  );
}
function Placeholder({ rows = 3 }) {
  return <div className="ru-loading" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <span key={i} style={{ width: (90 - i * 16) + '%' }} />)}</div>;
}
function logUpsell() { if (typeof window.hqUpsellLog === 'function') window.hqUpsellLog(); }

// ---------- month switcher ----------
function MonthBar({ month, setMonth }) {
  const now = monthKey(new Date());
  return (
    <div className="ru-month" role="group" aria-label="Month">
      <button type="button" className="rh-icon-btn is-round" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><Icon name="chevron-left" size={18} /></button>
      <h1 aria-live="polite">{monthName(month)}</h1>
      <button type="button" className="rh-icon-btn is-round" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= now} aria-label="Next month"><Icon name="chevron-right" size={18} /></button>
      {month !== now && <button type="button" className="rh-btn is-link" onClick={() => setMonth(now)}>This month</button>}
    </div>
  );
}

// ---------- team goal ----------
// Managers see the bar split by the top four sellers (and everyone else); techs see their part and the rest of the team.
const TONES = ['k1', 'k2', 'k3', 'k4'];
function Goal({ month, goal, appr, mgr, uid, onEdit }) {
  const g = goal.data;
  if (!g && goal.error) return <p className="ru-goal-note">The team goal couldn’t load. <button type="button" className="rh-btn is-link" onClick={goal.reload}>Try again</button></p>;
  if (!g) return <div className="ru-goal is-wait" aria-hidden="true" />;
  if (g.goal == null) {
    if (!mgr) return null;
    return (
      <div className="ru-goal is-none">
        <span>No team goal for {longMonth(month)}.</span>
        <button type="button" className="rh-btn is-link" onClick={onEdit} data-ru-goal-edit>Set a goal</button>
      </div>
    );
  }
  const sold = g.sold, target = g.goal, hit = sold >= target, now = month === monthKey(new Date()), dl = daysLeft(month);
  const segs = [];
  if (mgr) {
    const list = byTech(appr);
    list.slice(0, 4).forEach((t, i) => segs.push({ amt: t.sold, cls: TONES[i], name: firstName(t.name), tip: t.name + ', ' + money(t.sold) }));
    const rest = sum(list.slice(4), t => t.sold);
    if (rest > 0) segs.push({ amt: rest, cls: 'kx', name: 'Everyone else', tip: 'Everyone else, ' + money(rest) });
  } else {
    const mine = sum(appr.filter(x => x.staff_id === uid || x.by === uid), amt), others = Math.max(sold - mine, 0);
    if (mine > 0) segs.push({ amt: mine, cls: 'k1', name: 'You ' + money(mine), tip: 'You, ' + money(mine) });
    if (others > 0) segs.push({ amt: others, cls: 'kx', name: 'Rest of the team', tip: 'Rest of the team, ' + money(others) });
  }
  const scale = Math.max(target, sold) || 1;
  let x = 0;
  const pct = Math.min(Math.round((sold / target) * 100), 999);
  const state = hit ? (sold > target ? money(sold - target) + ' over' : 'Right on target')
    : money(Math.max(target - sold, 0)) + ' to go' + (now && dl ? ', ' + plural(dl, 'day') + ' left' : now ? '' : ', ended');
  return (
    <div className={'ru-goal' + (hit ? ' is-hit' : '')} data-ru-goal>
      <div className="ru-goal-h">
        <span className="ru-lbl">{longMonth(month)} team goal</span>
        {mgr && <button type="button" className="rh-btn is-link" onClick={onEdit} data-ru-goal-edit aria-label={'Edit the ' + longMonth(month) + ' goal'}>Edit</button>}
      </div>
      <div className="ru-goal-n"><Ticker value={Math.round(sold)} format={n => money(Math.round(n))} className="ru-goal-sold" /><span>of {money(target)}</span><em>{pct}%</em></div>
      <div className="ru-goal-bar" role="img" aria-label={money(Math.round(sold)) + ' of a ' + money(target) + ' goal'}>
        {segs.map((s, i) => {
          const w = (s.amt / scale) * 100, left = x; x += w;
          return <m.i key={s.cls + s.name} className={s.cls} title={s.tip} style={{ left: left + '%', width: w + '%', originX: 0 }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...SOFT, delay: i * 0.04 }} />;
        })}
        {sold > target && <b className="ru-goal-mark" style={{ left: (target / scale) * 100 + '%' }} />}
      </div>
      <div className="ru-goal-f">
        <span className="ru-goal-st">{hit && <span className="rh-chip is-ok">Goal hit</span>}<span>{state}</span></span>
        {segs.length > 0 && <span className="ru-goal-lg">{segs.map(s => <span key={s.cls + s.name}><i className={s.cls} />{s.name}</span>)}</span>}
      </div>
    </div>
  );
}

// Managers: set, change or clear the goal from the month on view onward. Uses the app's own sheet, like the legacy page.
function editGoal(month, g, onSaved) {
  if (typeof window.hhSheet !== 'function') return;
  const from = longMonth(month);
  const body = document.createElement('div');
  body.className = 'up-goal-form';
  const field = document.createElement('label'); field.className = 'm3-field';
  const cap = document.createElement('span'); cap.textContent = 'Team goal for ' + from;
  const input = document.createElement('input'); input.id = 'ru-goal-amt'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.placeholder = '$3,000';
  input.value = g && g.goal ? String(g.goal) : '';
  field.append(cap, input); body.append(field);
  const help = document.createElement('p'); help.className = 'up-goal-help';
  help.textContent = 'Approved upsells from the whole team count toward it. It stays the goal for the months after ' + from + ' until you change it.';
  body.append(help);
  if (g && g.setIn && g.setIn !== month && g.goal) { const p = document.createElement('p'); p.className = 'up-goal-help'; p.textContent = 'Right now the goal comes from ' + monthName(g.setIn) + '.'; body.append(p); }
  input.addEventListener('input', () => field.classList.remove('is-bad'));
  const save = async amount => {
    try {
      const d = await saveGoal(month, amount);
      onSaved(d);
      snack(amount == null ? from + ' goal cleared' : from + ' goal set to ' + money(amount));
      return true;
    } catch (err) {
      snack('Couldn’t save the goal: ' + String((err && err.message) || err).replace(/^.*?:\s*/, ''), { kind: 'error' });
      return false;
    }
  };
  const actions = [{ label: 'Cancel', kind: 'text', run() {} }];
  if (g && g.goal && g.setIn === month) actions.unshift({ label: 'Clear goal', kind: 'text', run: () => save(null) });
  actions.push({ label: 'Save goal', kind: 'filled', run() {
    const v = parseFloat(String(input.value).replace(/[$,\s]/g, ''));
    if (!(v >= 1) || v >= 10000000) { field.classList.add('is-bad'); snack('Enter a goal in dollars, like 3000.', { kind: 'error' }); input.focus(); return false; }
    return save(Math.round(v * 100) / 100);
  } });
  window.hhSheet({ title: g && g.goal ? 'Edit team goal' : 'Set a team goal', body, actions });
  setTimeout(() => { input.focus(); input.select(); }, 250);
}

// ---------- summary ----------
function Summary({ mgr, earn, sold, nAppr, nWait, prods, children }) {
  return (
    <Section className="ru-sum" label="Summary">
      <div className="ru-sum-main">
        <span className="ru-lbl">{mgr ? 'Commission owed' : 'You’ve earned'}</span>
        <Ticker value={earn} format={money2} className="ru-big" />
        <small className="ru-rate">{Math.round(RATE * 100)}{prods ? '% of approved services, plus product pay' : '% of approved upsells'}</small>
      </div>
      <dl className="ru-ledger">
        <div><dt>Sold</dt><dd>{money(sold)}</dd></div>
        <div><dt>Approved</dt><dd>{nAppr}</dd></div>
        <div className={nWait ? 'is-wait' : ''} title={mgr ? 'From the team, all months' : 'Yours, all months'}><dt>Waiting</dt><dd>{nWait}</dd></div>
      </dl>
      {children}
    </Section>
  );
}

// ---------- what's selling ----------
const TYPE_ROWS = 8;
function ByType({ appr, month, mgr }) {
  const [all, setAll] = useState(false);
  const list = byType(appr);
  if (!list.length) return <Empty title={'Nothing approved in ' + monthName(month) + ' yet'} text={mgr ? 'Approved upsells show here by service.' : 'Once a manager approves your upsells, they show here by service.'} />;
  const top = list[0], mx = top.amt || 1, tot = sum(list, t => t.amt) || 1, pct = Math.round((top.amt / tot) * 100), now = month === monthKey(new Date());
  return (
    <>
      <ol className="rh-race ru-types" aria-label="Approved dollars by service">
        {(all ? list : list.slice(0, TYPE_ROWS)).map((t, i) => (
          <li key={t.name} className={i === 0 ? 'is-lead' : ''} title={t.name + ', ' + plural(t.n, 'upsell') + ', ' + money(t.amt)}>
            <span className="rh-race-rank">{i + 1}</span>
            <span className="rh-race-mid">
              <span className="rh-race-name"><b>{t.name}</b><small>{plural(t.n, 'upsell')}</small></span>
              <span className="rh-race-track"><m.span className="rh-race-fill" initial={{ x: '-100%' }} animate={{ x: -(1 - Math.max(0.03, t.amt / mx)) * 100 + '%' }} transition={SOFT} /></span>
            </span>
            <span className="rh-race-val">{money(t.amt)}</span>
          </li>
        ))}
      </ol>
      {list.length > TYPE_ROWS && <button type="button" className="rh-btn is-link ru-more-btn" onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show the top ' + TYPE_ROWS : 'Show all ' + list.length + ' services'}</button>}
      {(list.length > 1 || appr.length > 1) && <p className="ru-note">{top.name} is {pct >= 100 ? 'all' : pct + '%'} of {longMonth(month)}{now ? ' so far' : ''}.</p>}
    </>
  );
}
// The 6 months ending with the one on view, with a dash at each month's team goal (managers only: a tech's columns are
// their own sales, which don't compare to a team goal). Picking a month opens it.
function ByMonth({ rows, month, goals, mgr, setMonth }) {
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
      <div className="ru-months">
        {vals.map((v, i) => (
          <button key={v.k} type="button" className={'ru-mc' + (i === 5 ? ' is-now' : '') + (v === best ? ' is-best' : '')} onClick={() => setMonth(v.k)}
            aria-label={monthName(v.k) + ': ' + money(v.amt) + ' from ' + plural(v.n, 'approved upsell')} title={monthName(v.k) + ', ' + money(v.amt) + ', ' + plural(v.n, 'upsell')}>
            <span className="ru-mbar">
              <m.i style={{ height: Math.max((v.amt / mx) * 100, v.amt ? 4 : 0) + '%', originY: 1 }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...SOFT, delay: i * 0.03 }} />
              {gl[i] > 0 && <s className={'ru-tick' + (v.amt >= gl[i] ? ' is-hit' : '')} style={{ bottom: (gl[i] / mx) * 100 + '%' }} title={'Goal ' + money(gl[i])} />}
            </span>
            <b>{kMoney(v.amt)}</b><span>{shortMonth(v.k)}</span>
          </button>
        ))}
      </div>
      <p className="ru-note">Best month: {longMonth(best.k)}, {money(best.amt)}.{tail}</p>
      {gl.some(Boolean) && <p className="ru-note"><s className="ru-tick is-key" aria-hidden="true" />Dashes mark each month’s team goal, goal hit in {plural(hits, 'month')} of these 6.</p>}
    </>
  );
}

// ---------- payroll ----------
function copyPayroll(month, appr) {
  const t = {};
  appr.forEach(x => { const k = who(x); const r = t[k] || (t[k] = { n: 0, sold: 0, earn: 0, units: 0 }); r.n++; r.sold += amt(x); r.earn += earned(x); r.units += lines(x).reduce((u, p) => u + (Number(p.qty) || 0), 0); });
  const out = ['Upsell commission, ' + monthName(month) + ' (' + Math.round(RATE * 100) + (anyProducts(appr) ? '% of approved services, plus the set pay per product' : '% of approved upsells') + ')'];
  Object.keys(t).sort().forEach(k => { const r = t[k]; out.push(k + ': ' + money2(r.earn) + ' (' + plural(r.n, 'upsell') + ', ' + money2(r.sold) + ' sold' + (r.units ? ', ' + plural(r.units, 'product') : '') + ')'); });
  out.push('Total: ' + money2(sum(appr, earned)));
  const text = out.join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
    () => snack('Copied. Paste it into payroll or a message.'),
    () => { window.prompt('Copy this for payroll:', text); });
}
function Payroll({ month, appr }) {
  const techs = byTech(appr).sort((a, b) => b.earn - a.earn || (a.name < b.name ? -1 : 1));
  const top = techs.length ? Math.max(...techs.map(t => t.sold)) || 1 : 1;
  return (
    <Section className="ru-pay" title={'Payroll, ' + longMonth(month)} icon="document"
      end={techs.length ? <button type="button" className="rh-btn is-ghost" onClick={() => copyPayroll(month, appr)} data-ru-copy><Icon name="document" size={15} /><span>Copy for payroll</span></button> : null}>
      {techs.length ? (
        <table className="ru-table">
          <thead><tr><th>Tech</th><th className="ru-share">Share</th><th className="ru-num">Sold</th><th className="ru-num">Commission</th></tr></thead>
          <tbody>
            {techs.map(t => (
              <tr key={t.key}>
                <td><b>{t.name}</b><small>{plural(t.n, 'upsell')}</small></td>
                <td className="ru-share"><span className="rh-race-track"><m.span className="rh-race-fill" initial={{ x: '-100%' }} animate={{ x: -(1 - Math.max(0.03, t.sold / top)) * 100 + '%' }} transition={SOFT} /></span></td>
                <td className="ru-num">{money(t.sold)}</td>
                <td className="ru-num"><b>{money2(t.earn)}</b></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="ru-share" /><td className="ru-num">{money(sum(appr, amt))}</td><td className="ru-num"><b>{money2(sum(appr, earned))}</b></td></tr></tfoot>
        </table>
      ) : <Empty title={'No approved upsells in ' + monthName(month) + ' yet'} text="Commission per tech shows here once upsells are approved." />}
    </Section>
  );
}

// ---------- the month's list ----------
function Item({ x, mgr, uid, open, onToggle, onDecide, onDelete, busy }) {
  const st = status(x), own = x.staff_id === uid || x.by === uid, canDel = mgr || (own && st === 'submitted');
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const ls = lines(x);
  const from = [...new Set(ls.map(p => p.place).filter(Boolean))];
  const title = x.service || (ls.length ? 'Products' : 'Upsell');
  const meta = [fmtDay(x.date), (mgr || !own) ? who(x) : '', x.customer].filter(Boolean).join(', ');
  const show = open || declining;
  return (
    <m.li className={'ru-item is-' + st + (show ? ' is-open' : '')} layout="position" transition={SPRING} data-ru-item={x.id}
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}>
      <button type="button" className="ru-item-top" onClick={onToggle} aria-expanded={show}>
        <span className="ru-st" aria-hidden="true" />
        <span className="ru-item-t"><b>{title}</b><small>{meta}</small></span>
        <span className="ru-item-amt"><b>{money(x.amount)}</b>
          {st === 'approved' ? <small className="is-ok">+{money2(earned(x))}</small> : st === 'submitted' ? <small>earns {money2(earnsOf(x))}</small> : <small className="is-bad">Declined</small>}
        </span>
        <m.span className="ru-caret" animate={{ rotate: show ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span>
      </button>
      {mgr && st === 'submitted' && !declining && (
        <div className="ru-acts">
          <button type="button" className="rh-btn is-ghost" disabled={busy} onClick={() => { setDeclining(true); }} data-ru-decline>Decline</button>
          <button type="button" className="rh-btn is-primary" disabled={busy} onClick={() => onDecide(x, 'approved')} data-ru-approve><Icon name="check" size={15} /><span>Approve</span></button>
        </div>
      )}
      <AnimatePresence initial={false}>
        {show && (
          <m.div className="ru-more" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.18, ease: 'easeOut' }}>
            {declining && (
              <form className="ru-decline" onSubmit={e => { e.preventDefault(); onDecide(x, 'declined', note.trim()).then(ok => { if (ok) setDeclining(false); }); }}>
                <label htmlFor={'ru-why-' + x.id}>Why is it declined? {firstName(who(x))} will see this.</label>
                <textarea id={'ru-why-' + x.id} rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)} autoFocus placeholder="Optional" />
                <div className="ru-acts">
                  <button type="button" className="rh-btn is-ghost" onClick={() => setDeclining(false)}>Cancel</button>
                  <button type="submit" className="rh-btn is-primary is-bad" disabled={busy} data-ru-decline-confirm>Decline upsell</button>
                </div>
              </form>
            )}
            <dl className="ru-facts">
              {x.address && <div><dt>Address</dt><dd>{x.address}</dd></div>}
              {(!mgr && own) ? null : <div><dt>Sold by</dt><dd>{who(x)}</dd></div>}
              {x.decidedByName && st !== 'submitted' && <div><dt>{st === 'approved' ? 'Approved by' : 'Declined by'}</dt><dd>{x.decidedByName}</dd></div>}
            </dl>
            {ls.length > 0 && (
              <ul className="ru-plines" aria-label="Products sold">
                {x.service && <li><span>{x.service}</span><b>{money(svcAmt(x))}</b></li>}
                {ls.map((p, i) => <li key={i}><span>{lineText(p)}</span><b>{money((Number(p.qty) || 0) * (Number(p.price) || 0))}</b></li>)}
              </ul>
            )}
            {from.length > 0 && <p className="ru-from"><Icon name="truck" size={14} />From {from.map(placeName).join(', ')}</p>}
            {x.notes && <p className="ru-notes">{x.notes}</p>}
            {x.managerNote && <p className="ru-notes is-mgr"><Icon name="info" size={14} />{x.managerNote}</p>}
            {!declining && (mgr && st !== 'submitted' || canDel) && (
              <div className="ru-acts is-end">
                {mgr && st !== 'submitted' && <button type="button" className="rh-btn is-link" disabled={busy} onClick={() => onDecide(x, 'submitted')} data-ru-undo>Undo {st === 'approved' ? 'approval' : 'decline'}</button>}
                {canDel && <button type="button" className="rh-btn is-ghost is-bad" disabled={busy} onClick={() => onDelete(x)} data-ru-del><Icon name="trash" size={15} /><span>Delete</span></button>}
              </div>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </m.li>
  );
}

const PAGE = 25;   // rows drawn at a time; a busy month has 100+
function List({ mgr, uid, scope, rows, month, setMonth, filter, setFilter }) {
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { setShown(PAGE); }, [month, filter]);
  const counts = { all: scope.length, submitted: 0, approved: 0, declined: 0 };
  scope.forEach(x => { counts[status(x)] = (counts[status(x)] || 0) + 1; });
  let list = scope.filter(x => filter === 'all' || status(x) === filter);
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

  const opts = [{ id: 'all', label: 'All', n: counts.all }, { id: 'submitted', label: 'Waiting', n: counts.submitted }, { id: 'approved', label: 'Approved', n: counts.approved }, { id: 'declined', label: 'Declined', n: counts.declined }];
  return (
    <Section className="ru-all" title={mgr ? 'All upsells' : 'Your upsells'} icon="dollar"
      end={<Pills id="ru-filter" label="Filter by status" options={opts} value={filter} onChange={f => { setFilter(f); setOpen(null); }} />}>
      {elsewhere.length > 0 && (
        <p className="ru-elsewhere">
          <Icon name="clock-hour-4" size={16} />
          <span>{plural(elsewhere.length, 'more upsell')} waiting from other months.</span>
          <button type="button" className="rh-btn is-link" onClick={() => { setMonth(newest); setFilter('submitted'); }} data-ru-elsewhere>Show {longMonth(newest)}</button>
        </p>
      )}
      {list.length ? (
        <ul className="ru-list">
          <AnimatePresence initial={false} mode="popLayout">
            {list.slice(0, shown).map(x => <Item key={x.id} x={x} mgr={mgr} uid={uid} busy={busy === x.id} open={open === x.id}
              onToggle={() => setOpen(open === x.id ? null : x.id)} onDecide={decide} onDelete={del} />)}
          </AnimatePresence>
        </ul>
      ) : null}
      {list.length > shown && <button type="button" className="rh-btn is-ghost ru-show" onClick={() => setShown(shown + PAGE)} data-ru-show>Show {Math.min(PAGE, list.length - shown)} more of {list.length - shown}</button>}
      {!list.length && (
        <Empty title={scope.length ? 'Nothing with this status' : 'No upsells in ' + monthName(month) + ' yet'}
          text={scope.length ? 'Pick another filter to see the rest.' : mgr ? 'When a tech logs an upsell, it shows up here for you to approve.' : 'Sold a customer something extra on a job? Log it and earn ' + Math.round(RATE * 100) + '% once a manager approves it.'}
          action={scope.length ? null : { label: 'Log an upsell', run: logUpsell }} />
      )}
    </Section>
  );
}

// ---------- the page ----------
export function UpsellsPage() {
  const { user, isManager: mgr } = useAuth();
  const uid = (user && user.uid) || '';
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [filter, setFilter] = useState('all');
  const [view, setViewState] = useState(() => { try { return localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'type'; } catch (e) { return 'type'; } });
  const setView = v => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* this visit only */ } };
  const data = useResource(upsellRows);
  const goal = useResource(goalFor(month));
  // The 6 months under "By month" each have a goal; only read when that view is open and the person is a manager.
  const six = [-5, -4, -3, -2, -1].map(n => shiftMonth(month, n));
  const want = mgr && view === 'month';
  const g0 = useResource(want ? goalFor(six[0]) : null), g1 = useResource(want ? goalFor(six[1]) : null), g2 = useResource(want ? goalFor(six[2]) : null);
  const g3 = useResource(want ? goalFor(six[3]) : null), g4 = useResource(want ? goalFor(six[4]) : null);
  const goals = [g0.data, g1.data, g2.data, g3.data, g4.data, goal.data];

  // A new upsell from the log dialog (legacy) opens its month, with every status showing.
  useEffect(() => on(CHANGED, e => { const k = e && e.detail && e.detail.month; if (k) { setMonth(k); setFilter('all'); } }), []);

  const rows = Array.isArray(data.data) ? data.data : null;
  const derived = useMemo(() => {
    if (!rows) return null;
    const mine = x => x.staff_id === uid || x.by === uid;
    const vis = mgr ? rows : rows.filter(mine);
    const scope = vis.filter(x => monthOf(x) === month);
    const appr = scope.filter(x => status(x) === 'approved');
    // The goal bar splits the whole team's approved dollars, which only managers can see row by row.
    const teamAppr = rows.filter(x => monthOf(x) === month && status(x) === 'approved');
    return { vis, scope, appr, teamAppr, waiting: vis.filter(x => status(x) === 'submitted').length, prods: anyProducts(scope) };
  }, [rows, uid, mgr, month]);

  if (!user) return null;
  if (!derived) {
    return (
      <div className="rh ru" data-ru-page>
        <MonthBar month={month} setMonth={setMonth} />
        {data.error
          ? <div className="rh-card ru-card"><Empty title="Upsells couldn’t load" text="Check your signal and try again." action={{ label: 'Try again', run: data.reload }} /></div>
          : <div className="rh-card ru-card"><Placeholder rows={4} /></div>}
      </div>
    );
  }
  const { vis, scope, appr, teamAppr, waiting, prods } = derived;
  const earn = sum(appr, earned), sold = sum(appr, amt);
  const onEdit = () => editGoal(month, goal.data, d => { mutate(goalFor(month), () => d); });
  return (
    <div className={'rh ru' + (mgr ? ' is-mgr' : ' is-me')} data-ru-page>
      <MonthBar month={month} setMonth={setMonth} />
      <m.div className="ru-grid" variants={stagger} initial="hidden" animate="show" key={mgr ? 'm' : 't'}>
        <Summary mgr={mgr} earn={earn} sold={sold} nAppr={appr.length} nWait={waiting} prods={prods}>
          <Goal month={month} goal={goal} appr={teamAppr} mgr={mgr} uid={uid} onEdit={onEdit} />
        </Summary>
        <Section className="ru-sell" title="What’s selling" icon="activity"
          end={<Pills id="ru-view" label="What’s selling view" value={view} onChange={setView} options={[{ id: 'type', label: 'By type' }, { id: 'month', label: 'By month' }]} />}>
          {view === 'month' ? <ByMonth rows={vis} month={month} goals={goals} mgr={mgr} setMonth={setMonth} /> : <ByType appr={appr} month={month} mgr={mgr} />}
        </Section>
        <List mgr={mgr} uid={uid} scope={scope} rows={rows} month={month} setMonth={setMonth} filter={filter} setFilter={setFilter} />
        {mgr && <Payroll month={month} appr={appr} />}
      </m.div>
      <Stale state={data} />
    </div>
  );
}
