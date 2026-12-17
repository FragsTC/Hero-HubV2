// Upsells. One big number for the period you pick (week, month or six months) and a ranked bar race under it: who has
// sold the most so far, with bars that grow and swap places as the period, the data or the scrubber changes. The
// scrubber steps through the days, weeks or months of the period; Play walks it from the start to today and stops.
// Managers also get the queue to approve (one tap each, with Undo). A tech sees their own sales ranked by service.
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { setUpsellStatus, upsellGoal, upsells } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Button, Calm, Card, Chip, LinkButton, Loading, Pills, Row, SOFT, SPRING, Stale, Ticker } from '../ui/index.jsx';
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

// The race: one row per person (or service), best first. A row keeps its place in the DOM by name, so when the order
// changes it slides to its new rank (layout, a transform) instead of jumping. The bar is a full-width block that
// slides in from the left inside its track, so only transform moves.
function Race({ rows, top, first }) {
  return (
    <ol className="rh-race" aria-label="Ranking">
      <AnimatePresence initial={false} mode="popLayout">
        {rows.map((r, i) => (
          <m.li key={r.name} layout="position" className={i === 0 && r.sum > 0 ? 'is-lead' : ''} data-rh-racer={r.name}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SPRING}>
            <span className="rh-race-rank">{i + 1}</span>
            <span className="rh-race-mid">
              <span className="rh-race-name"><b>{first ? firstName(r.name) : r.name}</b><small>{plural(r.n, 'upsell')}</small></span>
              <span className="rh-race-track"><m.span className="rh-race-fill" initial={{ x: '-100%' }} animate={{ x: -(1 - (top > 0 ? Math.max(0.03, r.sum / top) : 0)) * 100 + '%' }} transition={SOFT} /></span>
            </span>
            <Ticker value={r.sum} format={n => money(n)} className="rh-race-val" />
          </m.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}
// Play / pause and a scrubber over the steps of the period (days, weeks or months up to today).
function Scrub({ cols, last, cur, setStep, playing, setPlaying, period }) {
  const c = cols[cur] || cols[0];
  const label = cur >= last ? (period === 'week' ? 'Through today' : 'To date') : 'Through ' + (period === 'month' ? shortDate(c.to) : c.say);
  const stop = n => { setPlaying(false); setStep(Math.max(0, Math.min(last, n))); };
  const what = period === 'half' ? 'month' : period === 'month' ? 'week' : 'day';
  return (
    <div className="rh-scrub" role="group" aria-label="Step through the period">
      <div className="rh-scrub-btns">
        <button type="button" className="rh-scrub-btn" data-rh-skip="back" onClick={() => stop(cur - 1)} disabled={cur <= 0} aria-label={'Back one ' + what}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3 3h2v10H3zM14 3v10L6 8z" /></svg>
        </button>
        <button type="button" className="rh-scrub-btn rh-scrub-play" onClick={() => setPlaying(!playing)} disabled={last < 1} aria-label={playing ? 'Pause' : 'Play the ' + (period === 'half' ? '6 months' : period) + ' from the start'} aria-pressed={playing}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{playing ? <path d="M4 3h3v10H4zM9 3h3v10H9z" /> : <path d="M5 3l8 5-8 5z" />}</svg>
        </button>
        <button type="button" className="rh-scrub-btn" data-rh-skip="next" onClick={() => stop(cur + 1)} disabled={cur >= last} aria-label={'Forward one ' + what}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M11 3h2v10h-2zM2 3v10l8-5z" /></svg>
        </button>
      </div>
      <input type="range" min="0" max={Math.max(1, last)} step="1" value={cur} disabled={last < 1} aria-label="Step through the period" aria-valuetext={label}
        style={{ '--p': (last > 0 ? cur / last : 1) * 100 + '%' }} onChange={e => stop(Number(e.target.value))} />
      <span className="rh-scrub-lab">{label}</span>
      <span className="rh-scrub-count" data-rh-frame aria-hidden="true">{cur + 1} / {last + 1}</span>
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
  const [step, setStep] = useState(null);        // null follows today; a number is where the scrubber was left
  const [playing, setPlaying] = useState(false);
  const rows = list.data || [];
  const mine = useMemo(() => rows.filter(r => r.status !== 'declined' && (isManager || r.staffId === user.uid)), [rows, isManager, user.uid]);
  const b = useMemo(() => buckets(period), [period]);
  const last = Math.max(0, b.cols.reduce((a, c, i) => (c.future ? a : i), 0));
  const cur = step === null ? last : Math.min(step, last);
  // Play walks the scrubber from the start to today, one step at a time, then stops. It never starts on its own.
  useEffect(() => {
    if (!playing) return undefined;
    if (cur >= last) { setStep(0); }
    const t = setInterval(() => setStep(v => { const n = (v === null ? last : v) + 1; if (n >= last) { setPlaying(false); return null; } return n; }), 1100);
    return () => clearInterval(t);
  }, [playing, last]);   // eslint-disable-line react-hooks/exhaustive-deps
  const view = useMemo(() => {
    const inR = (r, a, z) => r.date >= a && r.date <= z;
    const cur0 = mine.filter(r => inR(r, b.cols[0].from, b.cols[cur].to));
    const by = {};
    // Managers race the people; a tech races their own services.
    cur0.forEach(r => { const k = (isManager ? r.who : r.service) || (isManager ? 'Unknown' : 'Upsell'); const h = by[k] = by[k] || { name: k, n: 0, sum: 0 }; h.n++; h.sum += r.amount; });
    const ranked = Object.values(by).sort((a, z) => z.sum - a.sum || a.name.localeCompare(z.name));
    return { n: cur0.length, sum: cur0.reduce((a, r) => a + r.amount, 0), prev: mine.filter(r => inR(r, b.prev[0], b.prev[1])).reduce((a, r) => a + r.amount, 0), ranked };
  }, [mine, b, cur, isManager]);
  const queue = useMemo(() => rows.filter(r => r.status === 'submitted').sort((a, b) => a.date.localeCompare(b.date)), [rows]);
  const mineAll = useMemo(() => rows.filter(r => r.staffId === user.uid).slice(0, 7), [rows, user.uid]);
  // The month figure comes from the server for managers (it is the one the goal is measured against).
  const atEnd = cur >= last;
  const sold = atEnd && period === 'month' && isManager && goal.data ? goal.data.sold : view.sum;
  const target = !atEnd || period !== 'month' ? 0 : isManager ? (goal.data ? goal.data.goal : 0) : TECH_GOAL;
  const pct = target > 0 ? Math.round((sold / target) * 100) : 0;
  const delta = atEnd && view.prev > 0 ? Math.round(((sold - view.prev) / view.prev) * 100) : null;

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
  const racers = view.ranked.slice(0, size === 's' ? 4 : 6);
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
                  : !atEnd ? 'from ' + plural(view.n, 'upsell') + ' by ' + (period === 'half' ? 'the end of ' + b.cols[cur].say : shortDate(b.cols[cur].to)) : view.n ? 'from ' + plural(view.n, 'upsell') + ' ' + WORD[period] : 'sold ' + WORD[period]}</small>
              </div>
              <Pills id={'ups-' + area} label="Period" options={PERIODS} value={period} onChange={p => { setPlaying(false); setStep(null); setPeriod(p); }} />
            </div>
            <div className="rh-race-wrap">
              <h3 className="rh-sub">{isManager ? 'Team ranking' : 'My upsells by service'}<span>{view.ranked.length > racers.length ? 'Top ' + racers.length + ' of ' + view.ranked.length : plural(view.n, 'upsell')}</span></h3>
              {racers.length ? <Race rows={racers} top={racers[0].sum} first={isManager} /> : <p className="rh-race-none">Nothing sold {atEnd ? WORD[period] + ' yet' : 'by then'}</p>}
              <Scrub cols={b.cols} last={last} cur={cur} setStep={setStep} playing={playing} setPlaying={setPlaying} period={period} />
            </div>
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
                          <Row key={x.id} id={x.id} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)}
                            title={x.service || 'Upsell'} meta={[firstName(x.who), shortDate(x.date)].filter(Boolean).join(' \u00b7 ')} end={<b className="rh-amt">{money(x.amount)}</b>}>
                            <dl className="rh-facts">
                              {x.customer && <div><dt>Customer</dt><dd>{x.customer}</dd></div>}
                              {x.address && <div><dt>Address</dt><dd>{x.address}</dd></div>}
                              {x.products.length > 0 && <div><dt>Products</dt><dd>{x.products.map(p => (p.qty > 1 ? p.qty + ' x ' : '') + p.name).join(', ')}</dd></div>}
                              {x.notes && <div><dt>Notes</dt><dd>{x.notes}</dd></div>}
                            </dl>
                            <div className="rh-acts">
                              <Button busy={busy === x.id} onClick={() => decide(x, 'approved')} label={'Approve ' + (x.service || 'upsell') + ' from ' + x.who}>Approve</Button>
                              <Button kind="ghost" busy={busy === x.id} onClick={() => decide(x, 'declined')} label={'Decline ' + (x.service || 'upsell') + ' from ' + x.who}>Decline</Button>
                            </div>
                          </Row>
                        ))}
                      </AnimatePresence>
                    </ul>
                    {queue.length > max && <button type="button" className="rh-more" onClick={() => go('upsells')}>{queue.length - max} more on the Upsells page</button>}
                  </>
                ) : <Calm sub="New ones show here as techs log them.">No upsells to approve</Calm>}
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
