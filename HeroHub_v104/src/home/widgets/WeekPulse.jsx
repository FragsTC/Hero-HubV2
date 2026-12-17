// Revenue: ServiceMinder dollars against the goal, by week or by month. Only for people whose Jobs access covers the
// whole company (hub_sm_me view "all"); nobody else gets this card, and the dollars are never stored on the device.
// Booked = every job that is not canceled and not an estimate visit, the same count as the Jobs page.
// This file loads and works out the numbers; RevenueWidget.jsx draws them (Tim's Dec 17 layout): figure, goal line
// with its pencil, goal bar, one row per day (Week) or per week (Month), four metric tiles, total and Open Jobs.
// The month goal is the weekly goal times the month's work days over 5; there is one saved goal, not two.
import React, { useState } from 'react';
import { mutate, useResource } from '../data/resource.js';
import { monthJobs, saveWeekGoal, weekGoal, weekJobs } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Button, Card, Loading, Reveal, Stale } from '../ui/index.jsx';
import { RevenueControls, RevenueWidget } from './RevenueWidget.jsx';
import { useSize } from '../sizes.jsx';
import { errText, fromYmd, money, plural, shortDate, ymd } from '../util.js';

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
  const pick = rows.find(r => r.now) || rows.find(r => !r.past) || rows[rows.length - 1];
  // The shape RevenueWidget takes. Every number follows the Booked / Done switch, as before.
  const data = {
    periodLabel: title,
    dateRange: range,
    headlineAmount: shown,
    goalAmount: target,
    goalPercent: pct,
    goalLabel: isMonth ? 'month goal' : 'weekly goal',
    toGoAmount: gap,
    paceLabel: !(target > 0) ? '' : gap <= 0 ? 'Goal hit' : pace ? (behind > 0 ? pace : 'On pace') : '',
    paceTone: gap > 0 && behind > 0 ? 'warn' : 'ok',
    doneSoFar: done,
    jobsBooked: jobsN,
    averageJob: jobsN ? booked / jobsN : 0,
    neededPerDay: gap > 0 ? gap / left : 0,
    unitLabel: unit,
    totalLabel: 'Total ' + view,
    totalBooked: shown,
    activeDayId: pick ? pick.key : null,
    days: rows.map(r => ({ id: r.key, label: r.label, sub: isMonth ? r.sub : '', jobs: r.n, amount: val(r), isToday: r.now, isPast: r.past,
      todayLabel: isMonth ? 'This week' : 'Today', jobsText: !r.n ? 'No jobs' : view === 'done' ? r.done + ' of ' + r.n + ' done' : plural(r.n, 'job') })),
  };
  data.kpis = [
    { id: 'other', label: view === 'done' ? 'Booked' : 'Done so far', value: money(view === 'done' ? booked : done), note: view === 'done' ? 'Every job that is not canceled' : 'Finished visits' },
    { id: 'jobs', label: view === 'done' ? 'Jobs done' : 'Jobs booked', value: view === 'done' ? doneN + ' of ' + jobsN : String(jobsN), note: '' },
    { id: 'avg', label: 'Average job', value: jobsN ? money(booked / jobsN) : '\u2013', note: 'Booked dollars over booked jobs' },
    gap > 0 ? { id: 'need', label: 'Needed per ' + unit, value: money(gap / left), note: money(gap) + ' to go over ' + plural(left, unit) }
      : { id: 'need', label: 'Still to finish', value: money(Math.max(0, booked - done)), note: 'Booked but not done yet' },
  ];
  return (
    <Card area={area} className="rh-pulse rh-rev" title="Revenue" icon="activity" label="Revenue"
      action={<RevenueControls id={'rev-' + area} size={size} timeframe={span} onTimeframeChange={setSpan} mode={view} onModeChange={setView} />}>
      <Reveal open={edit}>
        <div className="rh-goal-edit">
          <label>Weekly goal<input type="text" inputMode="numeric" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></label>
          <Button busy={busy} onClick={save}>Save</Button><Button kind="ghost" onClick={() => setEdit(false)}>Cancel</Button>
        </div>
      </Reveal>
      {waiting ? <Loading rows={5} /> : (
        <RevenueWidget embedded size="auto" id={'rev-' + area} data={data} timeframe={span} mode={view}
          onOpenJobs={() => go('smjobs')} onEditGoal={() => { setDraft(String(weekly)); setEdit(!edit); }} />
      )}
      <Stale state={isMonth ? month : week} />
    </Card>
  );
}
