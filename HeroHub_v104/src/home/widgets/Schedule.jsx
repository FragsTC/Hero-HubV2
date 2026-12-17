// Team calendar: the company calendar on the shared time grid (ui/ScheduleView.jsx). Company events, training,
// holidays and weather calls (hub_calendar_events), a manager's own Outlook meetings (hub_meetings), and who is off.
// Colours and their names are the ones set on the Calendar page (hub_calendar_settings). No ServiceMinder jobs here;
// those are the Jobs calendar card.
//   Small, and any card too narrow for five columns = one day at a time.   Medium and Large = Week or Day.
import React, { useMemo } from 'react';
import { useResource } from '../data/resource.js';
import { teamWeek } from '../data/loaders.js';
import { go } from '../data/legacy.js';
import { Card, LinkButton, Stale } from '../ui/index.jsx';
import { ScheduleView, accent, lengthText, longDay, spanText, startsWord, useScheduleNav, useWidth } from '../ui/ScheduleView.jsx';
import { useSize } from '../sizes.jsx';
import { firstName, fromYmd, plural } from '../util.js';

const FIXED = { wx: 'Weather call', hol: 'Holiday' };
function colourName(ck, names) { if (FIXED[ck]) return FIXED[ck]; try { return (names && names[ck]) || window.hqCalModel.PAL[ck][0]; } catch (e) { return 'Event'; } }
const VIEWS = [{ id: 'week', label: 'Week' }, { id: 'day', label: 'Day' }];

export function Schedule({ area }) {
  const size = useSize(area);
  const [ref, w] = useWidth();
  const nav = useScheduleNav(size !== 's' && w >= 620);
  const state = useResource(useMemo(() => teamWeek(nav.mon), [nav.mon]));
  const fresh = state.data && state.data.mon === nav.mon;
  const names = (fresh && state.data.names) || {};
  const all = (fresh && state.data.days) || [];
  const src = useMemo(() => new Map(), [state.data, nav.mon]);
  const shown = nav.view === 'week' ? all.filter((d, n) => n < 5 || d.items.length || d.off.length) : all.filter(d => d.date === nav.sel);
  const cols = (shown.length ? shown : [{ date: nav.sel, items: [], off: [] }]).map(d => {
    const top = [], items = [];
    d.items.forEach(i => {
      src.set(i.id, i);
      if (i.s == null) top.push({ id: i.id, title: i.title, color: accent(i.ck) });
      else items.push({ id: i.id, s: i.s, e: i.e != null && i.e > i.s ? i.e : i.s + 60, title: i.title, sub: i.place || i.note || '', chip: colourName(i.ck, names), color: accent(i.ck) });
    });
    d.off.forEach(o => { const id = 'off-' + d.date + '-' + o.name; src.set(id, { off: true, date: d.date, name: o.name, pending: o.pending }); top.push({ id, title: firstName(o.name) + ' off', color: accent('off'), tone: o.pending ? 'dashed' : 'off' }); });
    return { key: d.date, name: longDay(d.date), small: fromYmd(d.date).toLocaleDateString('en-US', { weekday: 'short' }), big: String(fromYmd(d.date).getDate()), now: d.date === nav.today, top, items };
  });
  const total = shown.reduce((a, d) => a + d.items.length, 0);
  const legend = useMemo(() => { const seen = []; shown.forEach(d => d.items.forEach(i => { if (seen.indexOf(i.ck) < 0) seen.push(i.ck); })); return seen; }, [state.data, nav.mon, nav.sel, nav.view]);
  const anyOff = shown.some(d => d.off.length);

  function detail(item) {
    const i = src.get(item.id) || {};
    if (i.off) return { when: longDay(i.date), stats: [['Time off', i.pending ? 'Asked, not approved' : 'Approved'], ['Who', i.name]], actions: [{ label: 'Open time off', run: () => go('timeoff') }] };
    return {
      when: longDay(i.date) + (i.s == null ? ' \u00b7 All day' : ' \u00b7 ' + spanText(item.s, item.e)),
      stats: [['Starts', startsWord(i.date, i.s, item.e)], ['Length', i.s == null ? 'All day' : lengthText(item.e - item.s)], ['Type', colourName(i.ck, names), accent(i.ck)]],
      rows: [i.place && ['Where', i.place], i.people && ['People', plural(i.people, 'person', 'people')]].filter(Boolean),
      note: i.note || '',
      actions: [{ label: 'Open calendar', run: () => go('calendar') }]
    };
  }
  return (
    <Card area={area} title="Team calendar" icon="calendar-days" action={<LinkButton onClick={() => go('calendar')}>Open</LinkButton>}>
      <div ref={ref} className="rh-sv-wrap">
        <ScheduleView id={area} label={nav.label} note={!fresh ? '' : total ? plural(total, 'event') : 'Nothing booked'} view={nav.view} views={size !== 's' && w >= 620 ? VIEWS : null} onView={nav.setView}
          atHome={nav.atHome} onToday={nav.toToday} onStep={nav.step} stepName={nav.stepName} todayName={nav.todayName} swapKey={nav.view + (nav.view === 'week' ? nav.mon : nav.sel)}
          cols={cols} detail={detail} loading={!fresh} hour={size === 's' ? 34 : 46} nowMin={nav.nowMin} />
        {fresh && (legend.length > 0 || anyOff) && (
          <ul className="rh-sv-legend" aria-label="What the colours mean">
            {legend.map(ck => <li key={ck}><i style={{ background: accent(ck) }} />{colourName(ck, names)}</li>)}
            {anyOff && <li><i className="is-off" />Time off</li>}
          </ul>
        )}
      </div>
      <Stale state={state} />
    </Card>
  );
}
