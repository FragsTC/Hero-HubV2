// My requests: the PTO balance, then your time off grouped Coming up / Earlier this year / Earlier, with upcoming
// company holidays among them. Your own pending requests can be cancelled (with Undo).
import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { HaloToggleGroup, SPRING } from '../home/ui/index.jsx';
import { Card, BalanceBar, DateTile, Badge, Empty } from './ui.jsx';
import * as M from './model.js';
import { cancelRequest } from './actions.js';

export function BalanceCard({ S, staffId, name }) {
  const b = M.balance(S, staffId), days = Math.floor(b.available / 8), sick = M.sickDaysThisYear(S, staffId);
  const other = staffId !== S.me.uid, left = Math.max(0, b.annual - b.used - b.pending);
  return (
    <Card id="balance" title={other ? name + '’s PTO' : 'Your PTO'} icon="sun" aside={'of ' + b.annual + ' hrs a year'}>
      <div className="rt-bal">
        <div className={'rt-fig' + (other ? '' : ' is-own')} data-rt-left={b.available}><strong>{b.available}</strong><span>hrs left</span></div>
        <p className="rt-fig-sub">About {days} day{days === 1 ? '' : 's'} this year{sick ? ', ' + sick + ' sick day' + (sick === 1 ? '' : 's') : ''}</p>
        <BalanceBar b={b} />
        <dl className="rt-legend">
          <div><dt><i className="u" />Used</dt><dd>{b.used}</dd></div>
          <div><dt><i className="p" />Pending</dt><dd>{b.pending}</dd></div>
          <div><dt><i className="a" />Left</dt><dd>{left}</dd></div>
        </dl>
      </div>
    </Card>
  );
}

const FILTERS = [{ id: 'all', label: 'All' }, { id: 'pending', label: 'Pending' }, { id: 'approved', label: 'Approved' }, { id: 'denied', label: 'Declined' }];

export function MyRequestsCard({ S, staffId, name, phone }) {
  const [filter, setFilter] = useState('all');
  const tk = M.todayKey(), year = tk.slice(0, 4), other = staffId !== S.me.uid;
  const mineAll = M.live(S).filter(r => r.staff_id === staffId && !r.teamOnly && M.datesOf(r).length);
  const want = r => filter === 'all' || r.status === filter || (filter === 'approved' && r.status === 'sick');
  const items = mineAll.filter(want).map(r => {
    const dates = [...M.datesOf(r)].sort(), last = dates[dates.length - 1];
    return { id: r.id, first: dates[0], last, upcoming: last >= tk, title: M.datesTitle(dates), status: r.status,
      bits: [M.isSick(r) ? (r.usePto ? M.hoursOf(r) + ' hrs PTO' : 'not PTO') : M.hoursOf(r) + ' hrs', M.daysText(dates), M.kindWord(r)].filter(Boolean),
      note: r.managerNote ? 'Manager: ' + r.managerNote : '', cancel: r.status === 'pending' && !M.isSick(r) && last >= tk && !other };
  });
  // Company holidays in the next 90 days (no PTO needed). Phones see them on the Team calendar instead.
  if (filter === 'all' && !phone) S.events.filter(e => String(e.type || '').toLowerCase() === 'holiday' && e.date >= tk && e.date <= M.addDays(tk, 90)).forEach(e => {
    items.push({ id: 'hol-' + e.id, first: e.date, last: e.date, upcoming: true, title: e.title || 'Company holiday', status: 'closed', bits: [M.WD[M.parts(e.date).wd], 'no PTO needed'] });
  });
  const groups = [
    ['Coming up', items.filter(x => x.upcoming).sort((a, b) => a.first.localeCompare(b.first))],
    ['Earlier this year', items.filter(x => !x.upcoming && x.last.slice(0, 4) === year).sort((a, b) => b.first.localeCompare(a.first))],
    ['Earlier', items.filter(x => !x.upcoming && x.last.slice(0, 4) !== year).sort((a, b) => b.first.localeCompare(a.first))]
  ].filter(g => g[1].length);
  const n = s => mineAll.filter(r => s.includes(r.status)).length;
  const counts = { all: 0, pending: n(['pending']), approved: n(['approved', 'sick']), denied: n(['denied']) };
  return (
    <Card id="mine" title={other ? name + '’s time off' : 'Your time off'} icon="calendar-days" aside="8 hrs = 1 day">
      {mineAll.length > 0 && <HaloToggleGroup id="rt-mine-filter" label="Show requests" value={filter} onChange={setFilter} options={FILTERS.map(f => ({ ...f, n: counts[f.id] }))} />}
      {!mineAll.length && !groups.length ? <Empty title="No time off yet" sub="Requests you send show up here." icon="calendar-event" />
        : !groups.length ? <Empty title={'No ' + FILTERS.find(f => f.id === filter).label.toLowerCase() + ' requests'} sub="Pick All to see everything." icon="info" />
        : groups.map(([g, list]) => (
          <div key={g} className="rt-group" data-rt-group={g}>
            <h3 className="rt-group-h">{g}<span>{list.length}</span></h3>
            <ul className="rt-rows">
              <AnimatePresence initial={false}>
                {list.map(x => (
                  <m.li key={x.id} className={'rt-row' + (x.upcoming ? '' : ' is-past') + (x.status === 'closed' ? ' is-co' : '')} data-rt-row={x.id}
                    layout="position" transition={SPRING} exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}>
                    <DateTile dk={x.first} MON={M.MON} />
                    <span className="rt-row-t"><b>{x.title}</b><small>{x.bits.join(', ')}</small>{x.note && <small className="rt-row-note">{x.note}</small>}</span>
                    <Badge status={x.status}>{x.status === 'closed' ? 'Closed' : M.CHIP[x.status] || x.status}</Badge>
                    {x.cancel && <button type="button" className="rh-btn is-ghost rt-cancel" onClick={() => cancelRequest(x.id)} data-rt-cancel={x.id}>Cancel</button>}
                  </m.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>
        ))}
    </Card>
  );
}
