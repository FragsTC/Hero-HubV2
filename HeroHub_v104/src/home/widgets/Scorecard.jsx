// Scorecard (managers): four numbers that say how today and the month are going, each against its own target.
//  - Jobs done today: finished of booked, from ServiceMinder. Only for people whose Jobs access covers the company.
//  - Upsell goal: the team's approved dollars this month against the team goal (the server's figures).
//  - Average upsell: this month's average sale against last month's.
//  - Quotes texted: residential quotes from the last 60 days that were texted to the customer.
// Every figure comes from a list another Home card already loads, so this card adds no reads of its own. Each stat
// opens the page it comes from. Built on the stat kit (src/lib/stat-kit.jsx): a ring turns green at or past its target.
import React, { useMemo } from 'react';
import { useResource } from '../data/resource.js';
import { pipeline, upsellGoal, upsells, weekJobs } from '../data/loaders.js';
import { go } from '../data/legacy.js';
import { Card, Loading, Stale } from '../ui/index.jsx';
import { StatCard, StatRow } from '../../lib/stat-kit.jsx';
import { money, plural, ymd } from '../util.js';

const prevMonth = () => { const d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)).slice(0, 7); };

export function Scorecard({ area, jobsToo }) {
  const jobs = useResource(jobsToo ? weekJobs : null);
  const list = useResource(upsells);
  const goal = useResource(upsellGoal);
  const pipe = useResource(pipeline);
  const stats = useMemo(() => {
    const out = [], today = ymd(), mo = today.slice(0, 7), last = prevMonth();
    if (jobsToo && jobs.data && jobs.data.days) {
      const d = jobs.data.days.filter(x => x.date === today)[0];
      const n = d ? d.n - d.est : 0, done = d ? d.done : 0;
      const onSite = d ? d.jobs.filter(j => j.onSite && !j.est).length : 0;
      out.push({ id: 'jobs', label: 'Jobs done today', value: n ? done + ' of ' + n : 'None', onClick: () => go('smjobs'),
        ring: n ? { value: done, max: n, label: done + ' of ' + plural(n, 'job') + ' done today' } : null,
        note: !n ? 'Nothing on the board today' : done >= n ? 'All done' : onSite ? onSite + ' on site now' : (n - done) + ' to go' });
    }
    if (goal.data) {
      const g = goal.data.goal, sold = goal.data.sold;
      out.push({ id: 'upgoal', label: 'Upsell goal', value: sold, format: n => money(Math.round(n)), onClick: () => go('upsells'),
        ring: g > 0 ? { value: sold, max: g, label: Math.round((sold / g) * 100) + ' percent of the team upsell goal' } : null,
        note: !(g > 0) ? 'No team goal set' : sold >= g ? 'Goal met, ' + money(sold - g) + ' over' : 'of ' + money(g) + ' this month' });
    }
    if (list.data) {
      const ok = list.data.filter(r => r.status !== 'declined' && r.amount > 0);
      const a = ok.filter(r => r.date.slice(0, 7) === mo), b = ok.filter(r => r.date.slice(0, 7) === last);
      const avg = l => (l.length ? l.reduce((t, r) => t + r.amount, 0) / l.length : 0);
      out.push({ id: 'avg', label: 'Average upsell', value: a.length ? avg(a) : '\u2013', format: n => money(Math.round(n)), onClick: () => go('upsells'),
        delta: a.length && b.length ? { pct: ((avg(a) - avg(b)) / avg(b)) * 100, what: 'last month' } : null,
        note: !a.length ? 'None logged this month' : !b.length ? 'from ' + plural(a.length, 'upsell') : '' });
    }
    if (pipe.data) {
      const res = pipe.data.quotes.filter(q => q.kind === 'r'), sent = res.filter(q => q.sent).length;
      out.push({ id: 'texted', label: 'Quotes texted', value: res.length ? sent + ' of ' + res.length : 'None', onClick: () => go('pricing'),
        ring: res.length ? { value: sent, max: res.length, label: sent + ' of ' + plural(res.length, 'residential quote') + ' texted' } : null,
        note: !res.length ? 'No residential quotes in 60 days' : sent >= res.length ? 'Every one sent' : (res.length - sent) + ' not sent yet' });
    }
    return out;
  }, [jobsToo, jobs.data, goal.data, list.data, pipe.data]);
  const waiting = list.data === undefined && goal.data === undefined && pipe.data === undefined;
  return (
    <Card area={area} title="Scorecard" icon="gauge" className="rh-score rh-full">
      {waiting ? <Loading rows={2} /> : <StatRow label="Scorecard">{stats.map(s => <StatCard key={s.id} {...s} />)}</StatRow>}
      <Stale state={list.error ? list : goal.error ? goal : pipe.error ? pipe : null} />
    </Card>
  );
}
