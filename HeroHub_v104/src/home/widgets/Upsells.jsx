// Upsells. Managers: the month against the team goal, a small month calendar (darker day = more sold), and the
// queue to approve, one tap each with Undo. Techs: their own month against $500 and where each of theirs stands.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { setUpsellStatus, upsellGoal, upsells } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Avatar, Button, Calm, Card, Chip, LinkButton, Loading, Ring, Row, Stale, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { errText, firstName, money, plural, shortDate, ymd } from '../util.js';

const TECH_GOAL = 500;   // Tim, Dec 15: the monthly upsell goal is $500 per tech
const STATUS = { submitted: ['Waiting', 'warn'], approved: ['Approved', 'ok'], declined: ['Declined', 'bad'] };

// The month as a small calendar: one dot per day under its weekday, darker the more that was sold that day. Tap or
// point at a day to read it; with nothing picked the line underneath names the best day so far.
const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
function MonthGrid({ rows }) {
  const now = new Date(), y = now.getFullYear(), mo = now.getMonth(), days = new Date(y, mo + 1, 0).getDate(), today = now.getDate();
  const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
  const [pick, setPick] = useState(0);
  const by = {}, n = {};
  rows.forEach(r => { const d = Number(r.date.slice(8, 10)); by[d] = (by[d] || 0) + r.amount; n[d] = (n[d] || 0) + 1; });
  const top = Math.max(1, ...Object.values(by));
  const best = Object.keys(by).map(Number).sort((a, b) => by[b] - by[a])[0];
  const name = d => new Date(y, mo, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const say = d => (by[d] ? name(d) + ': ' + money(by[d]) + ' from ' + plural(n[d], 'upsell') : d > today ? name(d) + ': still to come' : name(d) + ': nothing sold');
  return (
    <div className="rh-month">
      <div className="rh-month-head"><b>{now.toLocaleDateString('en-US', { month: 'long' })} by day</b>
        <span className="rh-month-key" aria-hidden="true">Less<i className="rh-daydot" /><i className="rh-daydot l1" /><i className="rh-daydot l2" /><i className="rh-daydot l3" /><i className="rh-daydot l4" />More</span></div>
      <div className="rh-month-grid" role="group" aria-label="Upsells sold each day this month">
        {WD.map((d, i) => <span key={'h' + i} className="rh-month-wd" aria-hidden="true">{d}</span>)}
        {Array.from({ length: lead }).map((_, i) => <span key={'p' + i} />)}
        {Array.from({ length: days }).map((_, i) => {
          const d = i + 1, v = by[d] || 0, lvl = v ? 1 + Math.min(3, Math.floor((v / top) * 3.999)) : 0;
          return (
            <button type="button" key={d} className={'rh-month-day' + (pick === d ? ' is-on' : '')} aria-label={say(d)} title={say(d)} aria-pressed={pick === d}
              onClick={() => setPick(pick === d ? 0 : d)} onMouseEnter={() => setPick(d)} onMouseLeave={() => setPick(0)} onFocus={() => setPick(d)} onBlur={() => setPick(0)}>
              <m.i className={'rh-daydot l' + lvl + (d > today ? ' is-future' : '') + (d === today ? ' is-today' : '')}
                initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 24, delay: Math.min(0.4, i * 0.012) }} />
            </button>
          );
        })}
      </div>
      <p className="rh-month-say" aria-live="polite">{pick ? say(pick) : best ? 'Best day: ' + name(best) + ', ' + money(by[best]) + ' \u00b7 ' + plural(Object.keys(by).length, 'day') + ' with a sale' : 'No upsells sold yet this month'}</p>
    </div>
  );
}

export function Upsells({ area }) {
  const { user, isManager } = useAuth();
  const size = useSize(area), max = size === 's' ? 2 : size === 'm' ? 4 : 7;
  const list = useResource(upsells);
  const goal = useResource(isManager ? upsellGoal : null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const month = ymd().slice(0, 7);
  const rows = list.data || [];
  const monthRows = useMemo(() => rows.filter(r => r.date.slice(0, 7) === month && r.status !== 'declined' && (isManager || r.staffId === user.uid)), [rows, month, isManager, user.uid]);
  const queue = useMemo(() => rows.filter(r => r.status === 'submitted').sort((a, b) => a.date.localeCompare(b.date)), [rows]);
  const mineAll = useMemo(() => rows.filter(r => r.staffId === user.uid).slice(0, 7), [rows, user.uid]);
  const sold = isManager ? (goal.data ? goal.data.sold : monthRows.reduce((a, r) => a + r.amount, 0)) : monthRows.reduce((a, r) => a + r.amount, 0);
  const target = isManager ? (goal.data ? goal.data.goal : 0) : TECH_GOAL;
  const pct = target > 0 ? Math.round((sold / target) * 100) : 0;

  async function decide(x, status) {
    setBusy(x.id);
    const before = x.status;
    mutate(upsells, d => d.map(r => (r.id === x.id ? Object.assign({}, r, { status }) : r)));
    try {
      await setUpsellStatus(x.id, status);
      reload(upsellGoal);
      if (status !== 'submitted') {
        snack(status === 'approved' ? 'Approved ' + money(x.amount) + ' for ' + firstName(x.who) + '.' : 'Declined. ' + firstName(x.who) + ' has been told.',
          { action: 'Undo', ms: 6000, onAction: () => decide(Object.assign({}, x, { status }), 'submitted') });
      }
    } catch (e) {
      mutate(upsells, d => d.map(r => (r.id === x.id ? Object.assign({}, r, { status: before }) : r)));
      snack('That didn\u2019t save. ' + errText(e), { kind: 'error' });
    } finally { setBusy(null); }
  }

  const first = list.data === undefined;
  return (
    <Card area={area} title="Upsells" icon="tag" count={isManager ? queue.length : 0} action={<LinkButton onClick={() => go('upsells')}>Open</LinkButton>}>
      {first ? <Loading /> : (
        <div className="rh-split">
          <div className="rh-split-a">
            <div className="rh-hero">
              {/* With a goal the ring is progress and the middle is the percent. With no goal it is a plain count of sales. */}
              <Ring value={target > 0 ? sold : 0} max={target || 1} size={104} stroke={10} label={target > 0 ? pct + ' percent of the upsell goal this month' : plural(monthRows.length, 'upsell') + ' this month, no goal set'}>
                <b className={'rh-ring-n' + (target > 0 && pct >= 1000 ? ' is-long' : '')}>{target > 0 ? pct + '%' : monthRows.length}</b><small className="rh-ring-l">{target > 0 ? 'of goal' : monthRows.length === 1 ? 'upsell' : 'upsells'}</small>
              </Ring>
              <div className="rh-hero-text">
                <Ticker value={sold} format={n => money(n)} className="rh-big" />
                <small>{target > 0 ? 'of ' + money(target) + (isManager ? ' team goal' : ' goal') + ' this month' : 'sold this month'}</small>
                {target > 0 && sold >= target ? <Chip tone="ok">Goal met</Chip> : target > 0 ? <small className="rh-dim">{money(target - sold)} to go</small>
                  : <small className="rh-dim">{isManager ? 'No team goal set for this month' : 'No goal set'}</small>}
              </div>
            </div>
            <MonthGrid rows={monthRows} />
          </div>
          <div className="rh-split-b">
            {isManager ? (
              queue.length ? (
                <>
                  <h3 className="rh-sub">To approve<span>{money(queue.reduce((a, r) => a + r.amount, 0))} waiting</span></h3>
                  <ul className="rh-list">
                    <AnimatePresence initial={false} mode="popLayout">
                      {queue.slice(0, max).map(x => (
                        <Row key={x.id} id={x.id} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} lead={<Avatar name={x.who} />}
                          title={x.service || 'Upsell'} meta={[firstName(x.who), shortDate(x.date)].filter(Boolean).join(' \u00b7 ')} end={<b className="rh-amt">{money(x.amount)}</b>}>
                          <dl className="rh-facts">
                            {x.customer && <div><dt>Customer</dt><dd>{x.customer}</dd></div>}
                            {x.address && <div><dt>Address</dt><dd>{x.address}</dd></div>}
                            {x.products.length > 0 && <div><dt>Products</dt><dd>{x.products.map(p => (p.qty > 1 ? p.qty + ' x ' : '') + p.name).join(', ')}</dd></div>}
                            {x.notes && <div><dt>Notes</dt><dd>{x.notes}</dd></div>}
                          </dl>
                          <div className="rh-acts">
                            <Button icon="check" busy={busy === x.id} onClick={() => decide(x, 'approved')} label={'Approve ' + (x.service || 'upsell') + ' from ' + x.who}>Approve</Button>
                            <Button kind="ghost" busy={busy === x.id} onClick={() => decide(x, 'declined')} label={'Decline ' + (x.service || 'upsell') + ' from ' + x.who}>Decline</Button>
                          </div>
                        </Row>
                      ))}
                    </AnimatePresence>
                  </ul>
                  {queue.length > max && <button type="button" className="rh-more" onClick={() => go('upsells')}>{queue.length - max} more on the Upsells page</button>}
                </>
              ) : <Calm sub="New ones show here as techs log them.">No upsells to approve</Calm>
            ) : mineAll.length ? (
              <>
                <h3 className="rh-sub">My latest</h3>
                <ul className="rh-list is-plain">
                  {mineAll.slice(0, max).map(x => (
                    <li key={x.id} className="rh-row is-static"><span className="rh-row-top"><span className="rh-row-text"><b>{x.service || 'Upsell'}</b><small>{shortDate(x.date)} · {money(x.amount)}</small></span>
                      <Chip tone={(STATUS[x.status] || STATUS.submitted)[1]}>{(STATUS[x.status] || STATUS.submitted)[0]}</Chip></span></li>
                  ))}
                </ul>
              </>
            ) : <Calm sub="Log one from the Upsells page when a customer says yes.">No upsells logged yet</Calm>}
          </div>
        </div>
      )}
      <Stale state={list.error ? list : goal.error ? goal : null} />
    </Card>
  );
}
