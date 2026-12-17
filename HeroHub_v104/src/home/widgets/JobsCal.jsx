// Jobs calendar: ServiceMinder jobs on the shared time grid (ui/ScheduleView.jsx). Only for people the server says
// have Jobs access (hub_sm_me); each person gets the jobs that access covers. Nothing here is stored on the device.
//   Week = one column per day, jobs that overlap sit side by side.
//   Day  = one column per crew when the card is wide enough, so the day reads like a dispatch board.
// A crew keeps one colour. An estimate visit is a dashed block; a finished job steps back.
import React, { useMemo } from 'react';
import { useResource } from '../data/resource.js';
import { jobsWeek } from '../data/loaders.js';
import { go } from '../data/legacy.js';
import { Card, LinkButton, Stale } from '../ui/index.jsx';
import { ScheduleView, accent, lengthText, longDay, spanText, startsWord, useScheduleNav, useWidth } from '../ui/ScheduleView.jsx';
import { useSize } from '../sizes.jsx';
import { fromYmd, money, plural } from '../util.js';

const CREW = ['blue', 'teal', 'gold', 'coral', 'navy', 'green', 'slate', 'sky'];
const VIEWS = [{ id: 'week', label: 'Week' }, { id: 'day', label: 'Day' }];
const status = j => (j.status === 3 ? 'Done' : j.status === 2 ? 'On site' : j.est ? 'Estimate' : 'Scheduled');

export function JobsCal({ area }) {
  const size = useSize(area);
  const [ref, w] = useWidth();
  // Opens on the day, one column per crew: that is the view a dispatcher reads. Week is one tap away.
  const nav = useScheduleNav(size !== 's' && w >= 620, 'day');
  const state = useResource(useMemo(() => jobsWeek(nav.mon), [nav.mon]));
  const fresh = state.data && state.data.mon === nav.mon;
  const all = (fresh && state.data.days) || [];
  // Crew colours come from this week's crew names in order, so a truck is the same colour on every day of the week.
  const crews = useMemo(() => { const seen = []; all.forEach(d => d.jobs.forEach(j => { if (j.crew && !j.est && seen.indexOf(j.crew) < 0) seen.push(j.crew); })); return seen.sort(); }, [state.data, nav.mon]);
  const src = useMemo(() => new Map(), [state.data, nav.mon]);
  if (state.data && state.data.can === false) return null;
  if (state.data === undefined && !state.error) return null;
  const colour = j => (j.est ? accent('off') : accent(CREW[Math.max(0, crews.indexOf(j.crew)) % CREW.length]));
  const block = (j, byCrew) => {
    src.set(j.id, j);
    const st = status(j);
    return { id: j.id, s: j.s, e: j.e, title: j.name || j.service, sub: [byCrew ? j.service : j.est ? 'Estimate visit' : j.crew, j.city].filter(Boolean).join(' \u00b7 '), chip: st === 'Scheduled' ? (byCrew ? '' : j.service) : st, color: colour(j), tone: j.est ? 'dashed' : j.status === 3 ? 'done' : '' };
  };
  let cols;
  if (nav.view === 'week') {
    cols = all.filter((d, n) => n < 5 || d.jobs.length).map(d => ({ key: d.date, name: longDay(d.date), small: fromYmd(d.date).toLocaleDateString('en-US', { weekday: 'short' }), big: String(fromYmd(d.date).getDate()), now: d.date === nav.today, items: d.jobs.map(j => block(j, false)) }));
  } else {
    const day = all.filter(d => d.date === nav.sel)[0] || { date: nav.sel, jobs: [] };
    const names = []; day.jobs.forEach(j => { const n = j.est ? 'Estimates' : j.crew || 'No crew'; if (names.indexOf(n) < 0) names.push(n); }); names.sort();
    const wide = names.length > 1 && w >= 150 * names.length + 60;
    cols = wide ? names.map(n => ({ key: n, name: n, small: n, line: day.date === nav.today, items: day.jobs.filter(j => (j.est ? 'Estimates' : j.crew || 'No crew') === n).map(j => block(j, true)) }))
      : [{ key: day.date, name: longDay(day.date), now: day.date === nav.today, items: day.jobs.map(j => block(j, false)) }];
  }
  if (!cols.length) cols = [{ key: nav.sel, items: [] }];
  const count = cols.reduce((a, c) => a + c.items.length, 0);

  function detail(item) {
    const j = src.get(item.id) || {};
    const addr = [j.street, j.city].filter(Boolean).join(', '), q = [j.street, j.city, j.zip].filter(Boolean).join(', ');
    return {
      when: longDay(j.date) + ' \u00b7 ' + spanText(j.s, j.e),
      stats: [['Starts', startsWord(j.date, j.s, j.e)], ['Length', lengthText(j.len)], ['Status', status(j), j.status === 3 ? accent('hol') : j.status === 2 ? accent('gold') : '']],
      rows: [['Service', j.service], j.crew && !j.est && ['Crew', j.crew], addr && ['Address', addr], j.total != null && ['Total', money(j.total)], j.cary && ['Account', 'Cary']].filter(Boolean),
      note: j.note || '',
      actions: [j.street && q && { label: 'Map', href: 'https://maps.google.com/?q=' + encodeURIComponent(q) }, { label: 'Open Jobs', run: () => go('smjobs') }].filter(Boolean)
    };
  }
  return (
    <Card area={area} title="Jobs calendar" icon="calendar-event" action={<LinkButton onClick={() => go('smjobs')}>Open</LinkButton>}>
      <div ref={ref} className="rh-sv-wrap">
        <ScheduleView id={area} label={nav.label} note={!fresh ? '' : count ? plural(count, 'job') : 'Nothing booked'} view={nav.view} views={size !== 's' && w >= 620 ? VIEWS : null} onView={nav.setView}
          atHome={nav.atHome} onToday={nav.toToday} onStep={nav.step} stepName={nav.stepName} todayName={nav.todayName} swapKey={nav.view + (nav.view === 'week' ? nav.mon : nav.sel)}
          cols={cols} detail={detail} loading={!fresh} hour={size === 's' ? 36 : nav.view === 'day' ? 56 : 50} nowMin={nav.nowMin} />
        {fresh && nav.view === 'week' && crews.length > 0 && (
          <ul className="rh-sv-legend" aria-label="Crew colours">
            {crews.map((c, n) => <li key={c}><i style={{ background: accent(CREW[n % CREW.length]) }} />{c}</li>)}
          </ul>
        )}
      </div>
      <Stale state={state} />
    </Card>
  );
}
