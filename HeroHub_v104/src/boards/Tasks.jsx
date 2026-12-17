// Tasks: Mine / Team, grouped by date (Overdue, Today, This week, Later, No date), by list or by project, then Done
// today. A table on desktop, a list on phones (swipe right to finish, left to change the date).
import React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Row, TRow } from './rows.jsx';
import { Seg, SPRING } from './parts.jsx';
import { W } from './store.js';

export function Tasks({ act, desk }) {
  const S = W().state, h = W().h, D = W().data;
  const all = h.visibleTasks(), open = window.hqWsModel.sortTasks(all.filter(t => !t.done));
  const doneToday = all.filter(t => t.done && t.raw.done_at && t.raw.done_at.slice(0, 10) >= h.today());
  const team = S.mine === 'team';
  const by = S.projOk ? [['date', 'By date'], ['list', 'By list'], ['project', 'By project']] : [['date', 'By date'], ['list', 'By list']];
  const groups = h.sections(open).filter(g => g[2].length);
  const head = (key, name, n, movable) => (
    <div className="ws-grp-h" data-ws-grp={key}><h3>{name} <span className="ws-n">{n}</span></h3>
      {movable ? <button type="button" className="ws-link" data-ws-movelate onClick={act.moveLate}>Move all to today</button> : null}</div>
  );
  const body = groups.map(g => {
    const movable = g[0] === 'late' && g[2].some(h.canEdit);
    return desk
      ? <m.div key={g[0]} className="ws-tgrp" role="rowgroup" layout="position" transition={SPRING}>{head(g[0], g[1], g[2].length, movable)}<AnimatePresence initial={false}>{g[2].map(t => <TRow key={t.id} t={t} act={act} />)}</AnimatePresence></m.div>
      : <m.section key={g[0]} className="ws-grp" layout="position" transition={SPRING}>{head(g[0], g[1], g[2].length, movable)}<ul className="ws-list"><AnimatePresence initial={false}>{g[2].map(t => <Row key={t.id} t={t} o={{ owner: team }} act={act} phone />)}</AnimatePresence></ul></m.section>;
  });
  if (doneToday.length) body.push(desk
    ? <div key="done" className="ws-tgrp is-done" role="rowgroup">{head('done', 'Done today', doneToday.length)}{doneToday.map(t => <TRow key={t.id} t={t} act={act} />)}</div>
    : <section key="done" className="ws-grp is-done">{head('done', 'Done today', doneToday.length)}<ul className="ws-list">{doneToday.map(t => <Row key={t.id} t={t} o={{ owner: team }} act={act} phone />)}</ul></section>);
  return (
    <>
      <div className="ws-tasks-h">
        <Seg items={[['me', 'Mine'], ['team', 'Team']]} cur={S.mine} attr="data-ws-mine" label="Whose tasks" onPick={v => D.set('mine', v)} />
        <Seg items={by} cur={S.by} attr="data-ws-by" label="Group tasks" onPick={v => D.set('by', v)} />
      </div>
      {desk ? (
        <div className="ws-table" role="table" aria-label="Tasks">
          <div className="ws-thead" role="row"><span role="columnheader"><span className="m-sr">Done</span></span><span role="columnheader">Task</span><span role="columnheader">Status</span><span role="columnheader">Due</span><span role="columnheader">Priority</span><span role="columnheader">List</span><span role="columnheader">Owner</span></div>
          {body}
        </div>
      ) : body}
      {!groups.length && !doneToday.length ? <p className="ws-empty-say">{team ? 'Nothing open on the team' : 'You’re clear'}</p> : null}
      {!desk && groups.length ? <p className="ws-hint">Swipe right to finish, left to change the date.</p> : null}
    </>
  );
}
