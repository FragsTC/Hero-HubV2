// Pipeline: the quotes that are out, so follow-ups don't get missed.
//  - One figure: the dollars quoted in the last 60 days, with how many quotes that is.
//  - The list is the shared Timeline, grouped by what to do next: residential quotes not texted yet, quotes that
//    have sat 8 days or more, and this week's. Each row opens to its details and a link into the quote.
//  - People on the Jobs list also see the estimate visits coming up in the next two weeks.
//  - Medium and Large also draw the quote flow (stat kit FlowChart) for residential quotes: written, then texted to
//    the customer, then booked. Hero HQ can count the first two. Quotes have no won or lost status yet, so "Booked"
//    is drawn as a dashed outline with no number until that is tracked; the card says what it can prove.
import React, { useMemo, useState } from 'react';
import { useResource } from '../data/resource.js';
import { pipeline } from '../data/loaders.js';
import { go } from '../data/legacy.js';
import { Calm, Card, LinkButton, Loading, Pills, Stale, Ticker } from '../ui/index.jsx';
import { Timeline } from '../ui/Timeline.jsx';
import { FlowChart } from '../../lib/stat-kit.jsx';
import { useSize } from '../sizes.jsx';
import { fromYmd, money, plural, ymd } from '../util.js';

const LIMIT = { s: 3, m: 6, l: 10 };
const GROUPS = [['send', 'Not sent yet'], ['follow', 'Follow up'], ['new', 'This week']];
function age(at) { const d = Math.floor((Date.now() - at) / 86400000); return d <= 0 ? 'Today' : d + 'd ago'; }
function openQuote(q) {
  if (q.kind === 'r') return go('pricing');
  if (typeof window.hqCalcOpen === 'function') return window.hqCalcOpen('/quotes/' + encodeURIComponent(q.ref));
  return go('calc');
}

export function Pipeline({ area }) {
  const size = useSize(area);
  const res = useResource(pipeline);
  const [kind, setKind] = useState('all');
  const [expanded, setExpanded] = useState(null);
  const data = res.data || { quotes: [], visits: null };
  const counts = { r: data.quotes.filter(q => q.kind === 'r').length, c: data.quotes.filter(q => q.kind === 'c').length };
  const view = kind !== 'all' && counts[kind] > 0 ? kind : 'all';
  const seen = useMemo(() => (view === 'all' ? data.quotes : data.quotes.filter(q => q.kind === view)), [data.quotes, view]);
  const total = seen.reduce((a, q) => a + q.total, 0);
  const groups = useMemo(() => {
    const week = Date.now() - 7 * 86400000;
    const of = q => (q.sent === false ? 'send' : q.at < week ? 'follow' : 'new');
    let left = LIMIT[size] || LIMIT.m;
    return GROUPS.map(g => {
      const all = seen.filter(q => of(q) === g[0]).sort((a, b) => (g[0] === 'new' ? b.at - a.at : a.at - b.at));
      const shown = all.slice(0, Math.max(0, left)); left -= shown.length;
      return { id: g[0], name: g[1], total: all.length, entries: shown.map(q => ({
        id: q.id, date: age(q.at), dateTone: g[0] === 'follow' && q.at < Date.now() - 21 * 86400000 ? 'bad' : '', tag: q.kind === 'r' ? 'Res' : 'Comm', title: q.title + ' \u00b7 ' + money(q.total),
        meta: [['Total', money(q.total)], q.annual > 0 ? ['A year', money(q.annual)] : null, q.place ? ['Where', q.place] : null, q.who ? ['By', q.who] : null,
          q.sent === null ? null : ['Texted', q.sent ? 'Yes' : 'Not yet']].filter(Boolean),
        openLabel: 'Open quote', onOpen: () => openQuote(q) })) };
    }).filter(g => g.entries.length);
  }, [seen, size]);
  const follow = seen.filter(q => q.sent === false || q.at < Date.now() - 7 * 86400000).length;
  const visits = data.visits, t = ymd();
  const next = visits && visits[0];
  // The flow only covers residential quotes: commercial quotes don't record whether they were sent.
  const resQ = data.quotes.filter(q => q.kind === 'r'), resSent = resQ.filter(q => q.sent);
  const flow = size !== 's' && view !== 'c' && resQ.length > 0;
  return (
    <Card area={area} title="Pipeline" icon="filter" count={follow} action={<LinkButton onClick={() => go('pricing')}>New quote</LinkButton>}>
      {res.data === undefined ? <Loading rows={4} /> : !data.quotes.length ? (
        <Calm sub="Quotes saved in Residential Quote or the commercial calculator show up here for 60 days.">No quotes out right now</Calm>
      ) : (
        <>
          <div className="rh-fig-row">
            <div className="rh-fig" data-rh-fig>
              <Ticker value={total} format={n => money(n)} className="rh-big" />
              <small><b>{plural(seen.length, 'quote')}</b> out in the last 60 days{follow > 0 ? ' \u00b7 ' + follow + ' to follow up' : ''}</small>
            </div>
            {counts.r > 0 && counts.c > 0 && <Pills id={'pipe-' + area} label="Kind of quote" value={view} onChange={k => { setKind(k); setExpanded(null); }}
              options={[{ id: 'all', label: 'All', n: data.quotes.length }, { id: 'r', label: 'Residential', n: counts.r }, { id: 'c', label: 'Commercial', n: counts.c }]} />}
          </div>
          {visits && (
            <p className="rh-pipe-visits" data-rh-visits>
              <b>{plural(visits.length, 'estimate visit')}</b> in the next two weeks
              {next && <span>{' \u00b7 next ' + (next.day === t ? 'today' : fromYmd(next.day).toLocaleDateString('en-US', { weekday: 'short' })) + ' ' + next.time + (next.city ? ', ' + next.city : '')}</span>}
            </p>
          )}
          {flow && (
            <div className="rh-pipe-flow" data-rh-flow>
              <h3 className="rh-sub">Residential quote flow<span>Last 60 days</span></h3>
              <FlowChart label="Residential quote flow, last 60 days" stages={[
                { id: 'written', label: 'Written', value: resQ.length, note: money(resQ.reduce((a, q) => a + q.total, 0)) },
                { id: 'texted', label: 'Texted', value: resSent.length, note: money(resSent.reduce((a, q) => a + q.total, 0)) },
                { id: 'booked', label: 'Booked', ghost: true, note: 'Not tracked yet' }]} />
            </div>
          )}
          <Timeline groups={groups} expanded={expanded} onExpandedChange={setExpanded} />
          {seen.length > (LIMIT[size] || LIMIT.m) && <p className="rh-dim rh-pipe-more">{seen.length - (LIMIT[size] || LIMIT.m)} more. Make the card larger to see them.</p>}
        </>
      )}
      <Stale state={res} />
    </Card>
  );
}
