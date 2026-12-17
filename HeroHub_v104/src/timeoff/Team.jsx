// Team: who's off this week, the month with names in the days, and the next 60 days as a list. Approved time off and
// company holidays for everyone; pending requests only for managers. Reasons stay private (hub_team_time_off never
// returns them).
import React, { useEffect, useState } from 'react';
import { Avatar, Loading } from '../home/ui/index.jsx';
import { Card, DateTile, Badge, Empty, MonthStep, stepMonth } from './ui.jsx';
import * as M from './model.js';
import { ensureTeam, teamCovered } from './store.js';

function useTeam(from, to) {
  const ok = teamCovered(from, to);
  const [err, setErr] = useState(false);
  useEffect(() => { if (!ok) ensureTeam(from, to).then(() => setErr(false), () => setErr(true)); }, [from, to, ok]);
  return { ok, err };
}

export function WeekCard({ S }) {
  const days = M.weekDays(), { ok } = useTeam(days[0], days[4]);
  const a = M.parts(days[0]), b = M.parts(days[4]);
  const range = a.m === b.m ? M.MON[a.m] + ' ' + a.d + ' – ' + b.d : M.MON[a.m] + ' ' + a.d + ' – ' + M.MON[b.m] + ' ' + b.d;
  const { list, hols } = ok ? M.weekPeople(S.team, days) : { list: [], hols: [] };
  return (
    <Card id="week" title="Who’s off this week" icon="users" aside={range} count={list.length}>
      {!ok ? <Loading rows={3} /> : !list.length && !hols.length ? <Empty title="Everyone’s in" sub="Nobody has time off Monday to Friday." />
        : (
          <ul className="rt-rows">
            {list.map(p => (
              <li key={p.name} className="rt-row" data-rt-week={p.name}>
                <Avatar name={p.name} />
                <span className="rt-row-t"><b>{p.name}</b><small>{M.whenText(p.days)}</small></span>
                {p.pending && <Badge status="pending">Pending</Badge>}
              </li>
            ))}
            {hols.map(h => (
              <li key={h.dk} className="rt-row is-co">
                <DateTile dk={h.dk} MON={M.MON} />
                <span className="rt-row-t"><b>{h.name}</b><small>{M.WD[M.parts(h.dk).wd]}, company holiday</small></span>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

export function MonthCard({ S }) {
  const [at, setAt] = useState(() => stepMonth({}, 0));
  const tk = M.todayKey(), first = M.dateKey(at.y, at.m, 1), n = new Date(at.y, at.m + 1, 0).getDate(), last = M.dateKey(at.y, at.m, n);
  const { ok, err } = useTeam(first, last), mgr = M.isManager(S), names = M.shortNames(S.team);
  const startWd = new Date(at.y, at.m, 1).getDay(), cells = [];
  for (let i = 0; i < startWd; i++) cells.push(<div key={'e' + i} className="rt-tc is-empty" aria-hidden="true" />);
  for (let d = 1; d <= n; d++) {
    const dk = M.dateKey(at.y, at.m, d), wd = (startWd + d - 1) % 7, on = ok ? M.teamOn(S.team, dk) : { people: [], holiday: null };
    const cls = ['rt-tc']; if (wd % 6 === 0) cls.push('is-wk'); if (dk === tk) cls.push('is-today'); if (dk < tk) cls.push('is-past'); if (on.holiday) cls.push('is-hol');
    const shown = on.people.slice(0, 3), more = on.people.length - shown.length;
    const label = M.fmtFull(dk) + (on.holiday ? ', ' + on.holiday : '') + (on.people.length ? ': ' + on.people.map(p => p.name + (p.status === 'pending' ? ' (pending)' : '')).join(', ') + ' off' : ', nobody off');
    cells.push(
      <div key={dk} className={cls.join(' ')} role="gridcell" aria-label={label} title={on.people.length > 3 ? on.people.map(p => p.name).join(', ') : undefined}>
        <b>{d}</b>
        {on.holiday && <em>{on.holiday}</em>}
        {shown.map(p => <span key={p.name} className={'rt-tp' + (p.status === 'pending' ? ' is-pend' : '')}>{names[p.name] || p.name}</span>)}
        {more > 0 && <span className="rt-tp-more">+{more} more</span>}
      </div>
    );
  }
  return (
    <Card id="month" title="Team calendar" icon="calendar-days"
      action={<MonthStep id="rt-team-month" y={at.y} mo={at.m} MONTHS={M.MONTHS} onStep={dir => setAt(c => stepMonth(c, dir))} />}>
      {err && !ok ? <Empty title="Couldn’t load the team calendar" sub="Check your signal, then try again." icon="info" /> : (
        <>
          <div className="rt-team-cal" role="grid" aria-labelledby="rt-team-month" data-rt-loading={ok ? undefined : 'true'}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => <div key={x} className="rt-tc-dow" aria-hidden="true">{x}</div>)}
            {cells}
          </div>
          <div className="rt-key" aria-hidden="true"><span><i className="is-appr" />Off</span>{mgr && <span><i className="is-pend" />Pending</span>}<span><i className="is-hol" />Holiday</span></div>
        </>
      )}
    </Card>
  );
}

export function SoonCard({ S }) {
  const tk = M.todayKey(), to = M.addDays(tk, 60), { ok } = useTeam(tk, to), mgr = M.isManager(S);
  const items = [];
  if (ok) S.team.forEach(r => {
    const ds = [...r.dates].filter(dk => dk >= tk && dk <= to).sort(); if (!ds.length) return;
    M.runs(ds).forEach(run => items.push({ key: r.kind + r.ref + run[0], first: run[0], hol: r.kind === 'holiday', name: r.name, pending: r.status === 'pending', run }));
  });
  items.sort((a, b) => a.first.localeCompare(b.first) || a.name.localeCompare(b.name));
  const wkEnd = M.addDays(tk, 6 - new Date().getDay()), nextEnd = M.addDays(wkEnd, 7);
  const groups = [['This week', items.filter(x => x.first <= wkEnd)], ['Next week', items.filter(x => x.first > wkEnd && x.first <= nextEnd)], ['Later', items.filter(x => x.first > nextEnd)]].filter(g => g[1].length);
  return (
    <Card id="soon" title="Coming up" icon="calendar-event" aside="Next 60 days">
      {!ok ? <Loading rows={4} /> : !groups.length ? <Empty title="Nobody’s off soon" sub="Approved time off and company holidays show up here." /> : (
        <div className="rt-groups">
          {groups.map(([g, list]) => (
            <div key={g} className="rt-group">
              <h3 className="rt-group-h">{g}<span>{list.length}</span></h3>
              <ul className="rt-rows">
                {list.map(x => (
                  <li key={x.key} className={'rt-row' + (x.hol ? ' is-co' : '')} data-rt-soon>
                    <DateTile dk={x.first} MON={M.MON} />
                    <span className="rt-row-t"><b>{x.name}</b><small>{x.hol ? 'Company holiday' : M.compactRun(x.run) + ', ' + M.daysText(x.run)}</small></span>
                    <Badge status={x.hol ? 'closed' : x.pending ? 'pending' : 'approved'}>{x.hol ? 'Closed' : x.pending ? 'Pending' : 'Off'}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="rt-foot">Shows approved time off and company holidays{mgr ? ', and pending requests (only managers see those)' : ''}. Reasons stay private.</p>
    </Card>
  );
}
