// Revenue: ServiceMinder dollars against the goal, by week or by month. Only for people whose Jobs access covers the
// whole company (hub_sm_me view "all"); nobody else gets this card, and the dollars are never stored on the device.
// Booked = every job that is not canceled and not an estimate visit, the same count as the Jobs page.
//  - Left: the figure, the goal line with its pencil, a goal bar with a tick where today should be, then one row per
//    day (Week) or per week (Month): label, a quiet track, job count, dollars.
//  - Right: a ledger of the numbers behind it (done, jobs, remaining, pace) with a total row and the link to Jobs.
// Both columns stretch to the card's height and their last rows sit on the same line, so no size leaves a hole.
// The month goal is the weekly goal times the month's work days over 5; there is one saved goal, not two.
import React, { useState } from 'react';
import * as m from 'motion/react-m';
import { mutate, useResource } from '../data/resource.js';
import { monthJobs, saveWeekGoal, weekGoal, weekJobs } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Button, Card, Icon, LinkButton, Loading, Pills, Reveal, SOFT, Stale, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { errText, fromYmd, money, plural, shortDate, ymd } from '../util.js';

// A track whose fill slides in by transform (no width is animated). `at` is 0..1.
function Track({ at, tone, mark }) {
  return (
    <span className={'rh-rev-track' + (tone ? ' is-' + tone : '')}>
      <m.span className="rh-rev-fill" initial={{ x: '-100%' }} animate={{ x: -(1 - Math.max(0, Math.min(1, at))) * 100 + '%' }} transition={SOFT} />
      {mark > 0 && mark < 1 && <i style={{ left: mark * 100 + '%' }} />}
    </span>
  );
}

export function WeekPulse({ area }) {
  const size = useSize(area);
  const [span, setSpan] = useState('week');
  const [view, setView] = useState('booked');
  const week = useResource(weekJobs);
  const month = useResource(span === 'month' ? monthJobs : null);
  const goal = useResource(weekGoal);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const today = ymd(), isMonth = span === 'month';
  const weekly = (goal.data && goal.data.amount) || 0;

  // One shape for both spans: rows of { key, label, sub, n, done, usd, doneUsd, now, past, share }.
  const days = (week.data && week.data.days) || [];
  const mdata = month.data && month.data.weeks ? month.data : null;
  const rows = isMonth
    ? (mdata ? mdata.weeks.map((w, i) => ({ key: w.from, label: 'W' + (i + 1), sub: shortDate(w.from) + ' \u2013 ' + (w.from.slice(5, 7) === w.to.slice(5, 7) ? fromYmd(w.to).getDate() : shortDate(w.to)), n: w.n - w.est, done: w.done, usd: w.usd, doneUsd: w.doneUsd,
        now: today >= w.from && today <= w.to, past: w.to < today, share: mdata.workDays ? w.workDays / mdata.workDays : 0 })) : [])
    : days.map(d => ({ key: d.date, label: fromYmd(d.date).toLocaleDateString('en-US', { weekday: 'short' }), sub: shortDate(d.date), n: d.n - d.est, done: d.done, usd: d.usd, doneUsd: d.doneUsd, now: d.date === today, past: d.date < today, share: 0.2 }));
  const target = isMonth ? (mdata ? Math.round(weekly * mdata.workDays / 5 / 100) * 100 : 0) : weekly;
  const booked = rows.reduce((a, r) => a + r.usd, 0), done = rows.reduce((a, r) => a + r.doneUsd, 0);
  const jobsN = rows.reduce((a, r) => a + r.n, 0), doneN = rows.reduce((a, r) => a + r.done, 0);
  const shown = view === 'booked' ? booked : done;
  const val = r => (view === 'booked' ? r.usd : r.doneUsd);
  const pct = target > 0 ? Math.round((shown / target) * 100) : 0;
  // Every goal number on the card follows the Booked / Done switch, so the percent, the amount to go and the pace
  // always describe the same figure as the headline.
  const gap = target - shown;
  // Where the bar should be by now if the goal came in evenly: the share of the span that is behind us.
  const paceAt = rows.reduce((a, r) => a + (r.past ? r.share : r.now ? r.share / 2 : 0), 0);
  const behind = Math.round(target * paceAt - shown);
  const pace = !(target > 0) || gap <= 0 || !(paceAt > 0 && paceAt < 1) ? '' : behind > 0 ? money(behind) + ' behind pace' : 'on pace';
  const left = Math.max(1, rows.filter(r => !r.past).length);
  const top = Math.max.apply(null, rows.map(r => Math.max(val(r), target * r.share)).concat([1]));
  const unit = isMonth ? 'week' : 'day';
  const next = !isMonth && days.length && days[0].date > today;
  const title = isMonth ? (mdata ? mdata.month : 'This month') : next ? 'Next week' : 'This week';
  const range = !isMonth && days.length ? shortDate(days[0].date) + ' \u2013 ' + fromYmd(days[days.length - 1].date).getDate() : '';

  async function save() {
    const n = Math.round(Number(String(draft).replace(/[^\d.]/g, '')));
    if (!(n > 0)) { snack('Type the weekly goal in dollars.', { kind: 'error' }); return; }
    setBusy(true);
    try { await saveWeekGoal(n); mutate(weekGoal, () => ({ amount: n, set: true })); setEdit(false); snack('Weekly goal set to ' + money(n) + ' for everyone.'); }
    catch (e) { snack('That didn\u2019t save. ' + errText(e), { kind: 'error' }); }
    finally { setBusy(false); }
  }

  const waiting = isMonth && month.data === undefined;
  const toggles = (
    <div className="rh-rev-toggles">
      <Pills id={'rev-span-' + area} label="Period" value={span} onChange={setSpan} options={[{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }]} />
      <Pills id={'rev-view-' + area} label="Which dollars" value={view} onChange={setView} options={[{ id: 'booked', label: 'Booked' }, { id: 'done', label: 'Done' }]} />
    </div>
  );
  return (
    <Card area={area} className="rh-pulse rh-rev" title="Revenue" icon="activity" label="Revenue" action={toggles}>
      {waiting ? <Loading rows={5} /> : (
        <div className="rh-rev-body" data-rh-rev={span}>
          <div className="rh-rev-main">
            <div className="rh-fig" data-rh-fig>
              <small className="rh-rev-when"><b>{title}</b>{range && <span>{range}</span>}</small>
              <Ticker value={shown} format={n => money(n)} className="rh-big" />
              <small className="rh-rev-goal" data-rh-rev-goal>
                <span><b>{pct}%</b> of {money(target)} {isMonth ? 'month' : 'weekly'} goal
                  <button type="button" className="rh-pencil" onClick={() => { setDraft(String(weekly)); setEdit(!edit); }} aria-label="Change the weekly goal" aria-expanded={edit}><Icon name="edit" size={15} /></button></span>
                <span className={gap > 0 ? '' : 'rh-ok-t'}>{gap > 0 ? money(gap) + ' to go' : money(-gap) + ' over'}</span>
                {pace && <span className={behind > 0 ? '' : 'rh-ok-t'}>{pace}</span>}
              </small>
            </div>
            <Reveal open={edit}>
              <div className="rh-goal-edit">
                <label>Weekly goal<input type="text" inputMode="numeric" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></label>
                <Button busy={busy} onClick={save}>Save</Button><Button kind="ghost" onClick={() => setEdit(false)}>Cancel</Button>
              </div>
            </Reveal>
            <div className="rh-rev-bar" role="img" aria-label={pct + ' percent of the goal ' + view}>
              <Track at={target > 0 ? shown / target : 0} tone={pct >= 100 ? 'ok' : 'gold'} mark={paceAt} />
            </div>
            <ul className="rh-rev-rows" aria-label={isMonth ? 'By week' : 'By day'}>
              {rows.map(r => {
                const v = val(r), hit = target > 0 && v >= target * r.share;
                return (
                  <li key={r.key} className={(r.now ? 'is-now' : '') + (r.past ? ' is-past' : '')} data-rh-rev-row={r.key}>
                    <span className="rh-rev-lab"><b>{r.label}</b>
                      <small>{isMonth ? r.sub + ' \u00b7 ' : ''}{!r.n ? 'No jobs' : view === 'done' ? r.done + ' of ' + r.n + ' done' : plural(r.n, 'job')}</small>
                      {r.now && <em>{isMonth ? 'This week' : 'Today'}</em>}</span>
                    <b className="rh-rev-amt">{money(v)}</b>
                    <Track at={v / top} tone={hit ? 'ok' : ''} mark={target > 0 ? (target * r.share) / top : 0} />
                  </li>
                );
              })}
            </ul>
          </div>
          <aside className="rh-rev-rail" aria-label="Summary">
            <dl>
              <div><dt>{view === 'done' ? 'Booked' : 'Done so far'}</dt><dd>{money(view === 'done' ? booked : done)}</dd></div>
              <div><dt>{view === 'done' ? 'Jobs done' : 'Jobs booked'}</dt><dd>{view === 'done' ? doneN + ' of ' + jobsN : jobsN}</dd></div>
              <div><dt>Average job</dt><dd>{jobsN ? money(booked / jobsN) : '\u2013'}</dd></div>
              <div><dt>{gap > 0 ? 'Needed per ' + unit : 'Still to finish'}</dt><dd>{gap > 0 ? money(gap / left) : money(Math.max(0, booked - done))}</dd></div>
            </dl>
            <div className="rh-rev-foot">
              <div className="rh-rev-total"><span>Total {view}</span><b>{money(shown)}</b></div>
              <LinkButton onClick={() => go('smjobs')}>Open Jobs</LinkButton>
            </div>
          </aside>
        </div>
      )}
      <Stale state={isMonth ? month : week} />
    </Card>
  );
}
