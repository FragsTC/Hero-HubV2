// Upsells. One big number for the period you pick (week, month or six months), a row of columns for the days, weeks
// or months inside it with the best one picked out, and underneath or beside it the rows that need you: the queue to
// approve for managers (one tap each, with Undo) and who sold what; a tech sees their own total and where each stands.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { setUpsellStatus, upsellGoal, upsells } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Avatar, Button, Calm, Card, Chip, LinkButton, Loading, Pills, Row, SOFT, Stale, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { addDays, errText, firstName, money, plural, shortDate, ymd } from '../util.js';

const TECH_GOAL = 500;   // Tim, Dec 15: the monthly upsell goal is $500 per tech
const STATUS = { submitted: ['Waiting', 'warn'], approved: ['Approved', 'ok'], declined: ['Declined', 'bad'] };
const PERIODS = [{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'half', label: '6 months' }];
const WORD = { week: 'this week', month: 'this month', half: 'in the last 6 months' };
const BEFORE = { week: 'this point last week', month: 'this point last month', half: 'the 6 months before' };

// The columns for a period: [{ key, lab, say, from, to, future, now }] with from/to as yyyy-mm-dd (inclusive), plus the
// range of the period before it for the comparison.
function buckets(period) {
  const now = new Date(), t = ymd(), y = now.getFullYear(), mo = now.getMonth(), out = [];
  const md = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (period === 'week') {
    const mon = addDays(-((now.getDay() + 6) % 7));
    for (let i = 0; i < 7; i++) { const d = addDays(i, mon), k = ymd(d); out.push({ key: k, lab: 'MTWTFSS'[i], say: d.toLocaleDateString('en-US', { weekday: 'long' }), from: k, to: k, future: k > t, now: k === t }); }
    return { cols: out, prev: [ymd(addDays(-7, mon)), ymd(addDays(-7))] };
  }
  if (period === 'month') {
    const days = new Date(y, mo + 1, 0).getDate();
    for (let a = 1; a <= days; a += 7) {
      const b = Math.min(days, a + 6), from = ymd(new Date(y, mo, a)), to = ymd(new Date(y, mo, b));
      out.push({ key: from, lab: a + '\u2013' + b, say: md(new Date(y, mo, a)) + ' to ' + md(new Date(y, mo, b)), from, to, future: from > t, now: from <= t && t <= to });
    }
    return { cols: out, prev: [ymd(new Date(y, mo - 1, 1)), ymd(new Date(y, mo - 1, Math.min(now.getDate(), new Date(y, mo, 0).getDate())))] };
  }
  for (let i = 5; i >= 0; i--) {
    const a = new Date(y, mo - i, 1), from = ymd(a), to = ymd(new Date(y, mo - i + 1, 0));
    out.push({ key: from, lab: a.toLocaleDateString('en-US', { month: 'short' }), say: a.toLocaleDateString('en-US', { month: 'long' }), from, to, future: false, now: i === 0 });
  }
  return { cols: out, prev: [ymd(new Date(y, mo - 11, 1)), ymd(new Date(y, mo - 5, 0))] };
}

// The columns. Each is a rounded track with a fill that rises to its share of the best one. The best is gold, the one
// you pick (or point at) is solid blue and carries its figure on a tag. Only transform and opacity move.
function Columns({ cols, period, pick, setPick }) {
  const top = Math.max(1, ...cols.map(c => c.sum));
  const best = cols.reduce((a, c) => (c.sum > 0 && (!a || c.sum > a.sum) ? c : a), null);
  const shown = cols.find(c => c.key === pick) || best;
  const text = c => c.say + ': ' + (c.future ? 'still to come' : c.n ? money(c.sum) + ' from ' + plural(c.n, 'upsell') : 'nothing sold');
  return (
    <div className="rh-cols-wrap">
      <div className={'rh-cols is-' + period} role="group" aria-label={'Upsells sold, by ' + (period === 'week' ? 'day' : period === 'month' ? 'week' : 'month')} style={{ '--n': cols.length }}>
        {cols.map((c, i) => {
          const r = c.sum / top, on = !!shown && shown.key === c.key && c.sum > 0;
          return (
            <button type="button" key={period + c.key} className={'rh-col' + (best && best.key === c.key ? ' is-best' : '') + (on ? ' is-on' : '') + (c.future ? ' is-future' : '') + (c.now ? ' is-now' : '')}
              aria-label={text(c)} aria-pressed={pick === c.key} onClick={() => setPick(pick === c.key ? null : c.key)}
              onMouseEnter={() => setPick(c.key)} onMouseLeave={() => setPick(null)} onFocus={() => setPick(c.key)} onBlur={() => setPick(null)}>
              <span className="rh-col-track">
                {c.sum > 0 && <m.span className="rh-col-fill" initial={{ y: '100%' }} animate={{ y: (1 - Math.max(0.12, r)) * 100 + '%' }} transition={Object.assign({}, SOFT, { delay: Math.min(0.25, i * 0.03) })} />}
                {on && <span className="rh-col-line" style={{ height: 'calc(' + (1 - Math.max(0.12, r)) * 100 + '% - 4px)' }} />}
              </span>
              {on && <m.span className={'rh-col-tag' + (i === 0 ? ' is-first' : i === cols.length - 1 ? ' is-last' : '')} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.14 }}>{money(c.sum)}</m.span>}
              <small>{c.lab}</small>
            </button>
          );
        })}
      </div>
      <p className="rh-cols-say" aria-live="polite">{pick && cols.find(c => c.key === pick) ? text(cols.find(c => c.key === pick)) : best ? 'Best ' + (period === 'week' ? 'day' : period === 'month' ? 'week' : 'month') + ': ' + best.say + ', ' + money(best.sum) : 'Nothing sold ' + WORD[period] + ' yet'}</p>
    </div>
  );
}

export function Upsells({ area }) {
  const { user, isManager } = useAuth();
  const size = useSize(area), max = size === 's' ? 2 : size === 'm' ? 4 : 6;
  const list = useResource(upsells);
  const goal = useResource(isManager ? upsellGoal : null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [period, setPeriod] = useState('month');
  const [pick, setPick] = useState(null);
  const rows = list.data || [];
  const mine = useMemo(() => rows.filter(r => r.status !== 'declined' && (isManager || r.staffId === user.uid)), [rows, isManager, user.uid]);
  const view = useMemo(() => {
    const b = buckets(period), inR = (r, a, z) => r.date >= a && r.date <= z;
    const cols = b.cols.map(c => { const rs = mine.filter(r => inR(r, c.from, c.to)); return Object.assign({}, c, { sum: rs.reduce((a, r) => a + r.amount, 0), n: rs.length }); });
    const cur = mine.filter(r => inR(r, b.cols[0].from, b.cols[b.cols.length - 1].to));
    const by = {};
    cur.forEach(r => { const k = r.who || 'Unknown'; const h = by[k] = by[k] || { name: k, n: 0, sum: 0 }; h.n++; h.sum += r.amount; });
    return { cols, n: cur.length, sum: cols.reduce((a, c) => a + c.sum, 0), prev: mine.filter(r => inR(r, b.prev[0], b.prev[1])).reduce((a, r) => a + r.amount, 0),
      people: Object.values(by).sort((a, z) => z.sum - a.sum) };
  }, [mine, period]);
  const queue = useMemo(() => rows.filter(r => r.status === 'submitted').sort((a, b) => a.date.localeCompare(b.date)), [rows]);
  const mineAll = useMemo(() => rows.filter(r => r.staffId === user.uid).slice(0, 7), [rows, user.uid]);
  // The month figure comes from the server for managers (it is the one the goal is measured against).
  const sold = period === 'month' && isManager && goal.data ? goal.data.sold : view.sum;
  const target = period !== 'month' ? 0 : isManager ? (goal.data ? goal.data.goal : 0) : TECH_GOAL;
  const pct = target > 0 ? Math.round((sold / target) * 100) : 0;
  const delta = view.prev > 0 ? Math.round(((sold - view.prev) / view.prev) * 100) : null;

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
  const people = isManager && view.people.length > 0 && (size === 'l' || !queue.length || (size === 'm' && queue.length <= 2));
  return (
    <Card area={area} title="Upsells" icon="tag" count={isManager ? queue.length : 0} action={<LinkButton onClick={() => go('upsells')}>Open</LinkButton>}>
      {first ? <Loading /> : (
        <div className="rh-split is-ups">
          <div className="rh-split-a">
            <div className="rh-fig-row">
              <div className="rh-fig" data-rh-fig>
                <span className="rh-fig-n"><Ticker value={sold} format={n => money(n)} className="rh-big" />
                  {delta !== null && <span className={'rh-delta' + (delta >= 0 ? ' is-up' : '')} title={'Compared with ' + BEFORE[period]}>{delta >= 0 ? '\u25B2' : '\u25BC'} {Math.abs(delta)}%<i> vs {BEFORE[period]}</i></span>}</span>
                <small>{target > 0 ? <><b className={pct >= 100 ? 'rh-ok-t' : ''}>{pct}%</b> of the {money(target)}{isManager ? ' team' : ''} goal{sold >= target ? ' \u00b7 goal met' : ' \u00b7 ' + money(target - sold) + ' to go'}</>
                  : view.n ? 'from ' + plural(view.n, 'upsell') + ' ' + WORD[period] : 'sold ' + WORD[period]}</small>
              </div>
              <Pills id={'ups-' + area} label="Period" options={PERIODS} value={period} onChange={p => { setPeriod(p); setPick(null); }} />
            </div>
            <Columns cols={view.cols} period={period} pick={pick} setPick={setPick} />
          </div>
          <div className="rh-split-b">
            {isManager ? (
              <>
                {queue.length ? (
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
                ) : <Calm sub="New ones show here as techs log them.">No upsells to approve</Calm>}
                {people && (
                  <div className="rh-who">
                    <h3 className="rh-sub">Who sold {WORD[period]}<span>{plural(view.n, 'upsell')}</span></h3>
                    <ul>{view.people.slice(0, size === 's' ? 3 : 4).map(p => <li key={p.name}><Avatar name={p.name} /><b>{firstName(p.name)}</b><span>{plural(p.n, 'upsell')}</span><i>{money(p.sum)}</i></li>)}</ul>
                  </div>
                )}
              </>
            ) : mineAll.length ? (
              <>
                <h3 className="rh-sub">My latest</h3>
                <ul className="rh-list is-plain">
                  {mineAll.slice(0, max).map(x => (
                    <li key={x.id} className="rh-row is-static"><span className="rh-row-top"><span className="rh-row-text"><b>{x.service || 'Upsell'}</b><small>{shortDate(x.date)}</small></span>
                      <Chip tone={(STATUS[x.status] || STATUS.submitted)[1]}>{(STATUS[x.status] || STATUS.submitted)[0]}</Chip><b className="rh-amt">{money(x.amount)}</b></span></li>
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
