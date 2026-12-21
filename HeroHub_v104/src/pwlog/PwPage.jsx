// The Pressure washer hours page in React (phones show the week in the blue header instead of the summary line). Each truck's engine hour meter is logged at the start and end of the day.
// Laid out like Field Reports and Checks: straight on the page, a one-line summary instead of tiles, hairline rows,
// square buttons, no bar graphs. "On the road now" lists the trucks with a start today and no end yet, each with its own
// "Log end" button, because that is the next thing someone needs to do. The entry form is a sheet (./LogSheet.jsx).
//
// Motion only marks something that just happened: a row arriving or leaving, the filter highlight sliding, the week's
// hours counting to a new total. No loops, no blur; people who ask for less motion get the end state.
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT, Ticker } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { useResource } from '../home/data/resource.js';
import { useAuth } from '../shell/AuthContext.jsx';
import { useMedia } from '../checks/useMedia.js';
import { bridge } from './bridge.js';
import { LogSheet } from './LogSheet.jsx';
import { clock, errText, fmt, h1, pwRes, summary, usedFor } from './data.js';

const PAGE = 60;
const rowIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.15 } }, transition: SOFT };

function Tag({ tone, children }) {
  return <span className={'rpw-st' + (tone ? ' is-' + tone : '')}><i aria-hidden="true" />{children}</span>;
}
function Hero({ s }) {
  if (typeof window.hqHero !== 'function') return null;
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const none = s.week < 0.05;
  const nums = '<div class="hq-daynums pw-hb' + (none ? ' is-empty' : '') + '" role="img" aria-label="' + esc(s.days.map(x => x.n + ' ' + h1(x.h) + ' hours').join(', ')) + '">'
    + s.days.map(x => '<div class="' + (x.today ? 'is-today' : '') + '"><b>' + (x.h >= 0.05 ? h1(x.h) : '–') + '</b><small>' + x.n + '</small></div>').join('') + '</div>';
  const body = (none ? '<div class="pgh-big pw-none">No hours logged yet</div><div class="pgh-sub">Log the hour meter at the start and end of each day.</div>'
    : '<div class="pgh-big">' + h1(s.week) + '<u>hrs this week</u></div>') + nums;
  const sub = s.road.length ? s.road.length + (s.road.length === 1 ? ' truck' : ' trucks') + ' still out' : 'All trucks in';
  return <div className="rpw-hero" dangerouslySetInnerHTML={{ __html: window.hqHero({ icon: 'gauge', title: 'Engine hours', sub, cls: 'pw-hero', body }) }} />;
}

function Road({ list, onEnd }) {
  if (!list.length) return null;
  return (
    <section className="rpw-road" aria-labelledby="rpw-road-h" data-rpw-road>
      <h2 id="rpw-road-h" className="rpw-h2">On the road now <span className="rpw-n">{list.length}</span></h2>
      <m.ul className="rpw-list">
        <AnimatePresence initial={false}>
          {list.map(p => (
            <m.li key={p.id || p.ts} className="rpw-row is-road" data-rpw-road-row={p.truck} layout="position" {...rowIn}>
              <span className="rpw-ic" aria-hidden="true"><Icon name="pickup" size={20} /></span>
              <div className="rpw-main">
                <b className="rpw-title">{p.truck}</b>
                <div className="rpw-meta">Started at {h1(p.start)} h{p.employee ? ', ' + p.employee : ''}{p.ts ? ', ' + clock(p.ts) : ''}</div>
              </div>
              <span className="rpw-end"><Button kind="ghost" onClick={() => onEnd(p.truck)} label={'Log end of day for ' + p.truck}>Log end</Button></span>
            </m.li>
          ))}
        </AnimatePresence>
      </m.ul>
    </section>
  );
}

function Entries({ rows, used }) {
  return (
    <m.ul className="rpw-list" aria-label="Hours entries">
      <AnimatePresence initial={false}>
        {rows.map(p => {
          const start = p.type === 'Start', v = start ? p.start : p.end, u = usedFor(p, used);
          return (
            <m.li key={p.id || p.ts} className="rpw-row" data-rpw-row={p.id || p.ts} layout="position" {...rowIn}>
              <span className="rpw-ic" aria-hidden="true"><Icon name="pickup" size={20} /></span>
              <div className="rpw-main">
                <div className="rpw-head">
                  <b className="rpw-title">{p.truck || '—'}</b>
                  <span className="rpw-h">{v != null ? h1(v) + ' h' : '—'}</span>
                </div>
                <div className="rpw-meta">
                  <Tag tone={start ? 'ok' : 'pri'}>{start ? 'Start' : 'End'}</Tag>
                  <span>{[p.employee, fmt(p.date)].filter(Boolean).join(', ')}</span>
                  {u != null && isFinite(u) && <span className="rpw-used">{h1(u)} hrs used</span>}
                </div>
                {p.notes && <p className="rpw-note">{p.notes}</p>}
              </div>
            </m.li>
          );
        })}
      </AnimatePresence>
    </m.ul>
  );
}

export function PwPage({ open }) {
  const { user } = useAuth();
  const uid = (user && user.uid) || '';
  const phone = useMedia('(max-width: 1023px)');
  const state = useResource(uid && open ? pwRes : null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [more, setMore] = useState(PAGE);
  const [sheet, setSheet] = useState(null); // { kind, truck }

  const list = (state.data && state.data.list) || null;
  const s = useMemo(() => summary(list || []), [list]);

  // The next reading to log: the end of the day for someone whose truck is still out, otherwise a start.
  const mine = () => {
    const me = String((user && user.username) || '').trim().toLowerCase();
    return s.road.find(p => String(p.employee || '').trim().toLowerCase() === me) || null;
  };
  const openLog = (kind, truck) => {
    if (!kind) { const r = mine(); kind = r ? 'End' : 'Start'; truck = r ? r.truck : ''; }
    setSheet({ kind, truck: truck || '' });
  };

  useEffect(() => {
    bridge.attach({ log: (k, t) => openLog(k, t), close: () => setSheet(null) });
    return () => bridge.detach();
  });
  useEffect(() => { setMore(PAGE); }, [filter, q]);

  const logSheet = <LogSheet open={!!sheet} kind={sheet ? sheet.kind : 'Start'} truck={sheet ? sheet.truck : ''} onClose={() => setSheet(null)} />;
  if (!open) return logSheet;

  const needle = q.trim().toLowerCase();
  const rows = (list || []).filter(p => {
    if ((filter === 'Start' || filter === 'End') && p.type !== filter) return false;
    if (filter === 'week' && !((p.date || '') >= s.wk)) return false;
    return !needle || [p.truck, p.employee, p.notes, p.date, p.type].join(' ').toLowerCase().indexOf(needle) >= 0;
  });

  let body;
  if (!list && state.error) body = (
    <div className="rc-empty rpw-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load the hours</b><small>{errText(state.error)}</small>
      <Button kind="ghost" onClick={() => state.reload()}>Try again</Button></div>
  );
  else if (!list) body = <p className="rpw-wait" role="status">Loading…</p>;
  else if (!list.length) body = (
    <div className="rc-empty rpw-empty" data-rpw-empty="none"><Icon name="clock-hour-4" size={24} /><b>No engine hours logged yet</b>
      <small>Each truck’s hour meter is logged at the start and end of the day.</small>
      <Button icon="plus" onClick={() => openLog('Start')}>Log start-of-day hours</Button></div>
  );
  else if (!rows.length) body = <div className="rc-empty rpw-empty" data-rpw-empty="match"><Icon name="search" size={24} /><b>No entries match</b><small>Try another search or filter.</small></div>;
  else body = <>
    <Entries rows={rows.slice(0, more)} used={s.used} />
    {rows.length > more && <div className="rpw-more"><Button kind="ghost" onClick={() => setMore(n => n + PAGE)}>Show {Math.min(PAGE, rows.length - more)} more</Button><small>{rows.length - more} older entries</small></div>}
  </>;

  const filters = [
    { id: 'all', label: 'All', n: 0 },
    { id: 'Start', label: 'Start of day', n: 0 },
    { id: 'End', label: 'End of day', n: 0 },
    { id: 'week', label: 'This week', n: 0 }
  ];

  return (
    <div className="rh rpw" data-no-tc data-rpw-page>
      {phone && list && <Hero s={s} />}
      <h1 className="rpw-h1">Pressure washer hours</h1>
      <div className="rpw-top">
        {list && list.length > 0 && !phone ? (
          <p className="rpw-sum" data-rpw-sum>
            <span className="rpw-sum-c"><b><Ticker value={s.week} format={h1} /></b> hrs this week</span>
            <span className="rpw-sum-c"><b>{h1(s.month)}</b> this month</span>
            <span className={'rpw-sum-c' + (s.road.length ? ' is-warn' : ' is-ok')}>{s.road.length ? <><b>{s.road.length}</b> {s.road.length === 1 ? 'truck' : 'trucks'} on the road</> : <><Icon name="check" size={16} />All trucks in</>}</span>
          </p>
        ) : <span className="rpw-gap" />}
        <span className="rpw-acts" data-rpw-acts>
          <Button kind="ghost" onClick={() => openLog('End')}>Log end of day</Button>
          <Button icon="plus" onClick={() => openLog('Start')}>Log start of day</Button>
        </span>
      </div>
      {list && <Road list={s.road} onEnd={t => openLog('End', t)} />}
      {list && list.length > 0 && (
        <div className="rpw-bar">
          <h2 className="rpw-h2">Entries</h2>
          <HaloToggleGroup id="rpw-filter" label="Show" value={filter} onChange={setFilter} options={filters} />
          <label className="rpw-search">
            <Icon name="search" size={16} />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search entries" aria-label="Search truck, employee or notes" />
          </label>
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={filter} className="rpw-body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
          {body}
        </m.div>
      </AnimatePresence>
      {logSheet}
    </div>
  );
}
