// Upsells. Managers: the month against the team goal, one dot per day of the month (darker = more sold), and the
// queue to approve, one tap each with Undo. Techs: their own month against $500 and where each of theirs stands.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { setUpsellStatus, upsellGoal, upsells } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Avatar, Button, Calm, Card, Chip, LinkButton, Loading, Ring, Row, Stale, Ticker } from '../ui/index.jsx';
import { errText, firstName, money, plural, shortDate, ymd } from '../util.js';

const TECH_GOAL = 500;   // Tim, Dec 15: the monthly upsell goal is $500 per tech
const STATUS = { submitted: ['Waiting', 'warn'], approved: ['Approved', 'ok'], declined: ['Declined', 'bad'] };

// One dot per day of this month. Opacity steps with what was sold that day; days still to come are outlines.
function MonthDots({ rows }) {
  const now = new Date(), y = now.getFullYear(), mo = now.getMonth(), days = new Date(y, mo + 1, 0).getDate(), today = now.getDate();
  const by = {}; rows.forEach(r => { const d = Number(r.date.slice(8, 10)); by[d] = (by[d] || 0) + r.amount; });
  const top = Math.max(1, ...Object.values(by));
  return (
    <div className="rh-dots" role="img" aria-label={'Upsells sold each day this month. ' + plural(Object.keys(by).length, 'day') + ' with a sale.'}>
      {Array.from({ length: days }).map((_, i) => {
        const d = i + 1, v = by[d] || 0, lvl = v ? 1 + Math.min(3, Math.floor((v / top) * 3.999)) : 0;
        return <m.i key={d} className={'rh-daydot l' + lvl + (d > today ? ' is-future' : '') + (d === today ? ' is-today' : '')} title={v ? money(v) + ' on the ' + d : undefined}
          initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 24, delay: Math.min(0.4, i * 0.012) }} />;
      })}
    </div>
  );
}

export function Upsells({ area }) {
  const { user, isManager } = useAuth();
  const list = useResource(upsells);
  const goal = useResource(isManager ? upsellGoal : null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const month = ymd().slice(0, 7);
  const rows = list.data || [];
  const monthRows = useMemo(() => rows.filter(r => r.date.slice(0, 7) === month && r.status !== 'declined' && (isManager || r.staffId === user.uid)), [rows, month, isManager, user.uid]);
  const queue = useMemo(() => rows.filter(r => r.status === 'submitted').sort((a, b) => a.date.localeCompare(b.date)), [rows]);
  const mineAll = useMemo(() => rows.filter(r => r.staffId === user.uid).slice(0, 4), [rows, user.uid]);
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
        <>
          <div className="rh-hero">
            <Ring value={sold} max={target || 1} size={104} stroke={10} label={pct + ' percent of the upsell goal this month'}>
              <b className="rh-ring-n">{target > 0 ? pct + '%' : '\u2014'}</b>
            </Ring>
            <div className="rh-hero-text">
              <Ticker value={sold} format={n => money(n)} className="rh-big" />
              <small>{target > 0 ? 'of ' + money(target) + (isManager ? ' team goal' : ' goal') + ' this month' : 'sold this month'}</small>
              {target > 0 && sold >= target ? <Chip tone="ok">Goal met</Chip> : target > 0 ? <small className="rh-dim">{money(target - sold)} to go</small> : null}
            </div>
          </div>
          <MonthDots rows={monthRows} />
          {isManager ? (
            queue.length ? (
              <>
                <h3 className="rh-sub">To approve</h3>
                <ul className="rh-list">
                  <AnimatePresence initial={false} mode="popLayout">
                    {queue.slice(0, 5).map(x => (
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
                {queue.length > 5 && <button type="button" className="rh-more" onClick={() => go('upsells')}>{queue.length - 5} more on the Upsells page</button>}
              </>
            ) : <Calm>No upsells to approve</Calm>
          ) : mineAll.length ? (
            <ul className="rh-list is-plain">
              {mineAll.map(x => (
                <li key={x.id} className="rh-row is-static"><span className="rh-row-top"><span className="rh-row-text"><b>{x.service || 'Upsell'}</b><small>{shortDate(x.date)} · {money(x.amount)}</small></span>
                  <Chip tone={(STATUS[x.status] || STATUS.submitted)[1]}>{(STATUS[x.status] || STATUS.submitted)[0]}</Chip></span></li>
              ))}
            </ul>
          ) : <Calm sub="Log one from the Upsells page when a customer says yes.">No upsells logged yet</Calm>}
        </>
      )}
      <Stale state={list.error ? list : goal.error ? goal : null} />
    </Card>
  );
}
