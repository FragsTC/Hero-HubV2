// Projects: this month's goals, the project cards (Finished folded away), one project's page (the project flow from
// src/flow when it is on, else its open and done tasks), and the link to the board view underneath.
import React, { useEffect } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Row } from './rows.jsx';
import { SBar, Avs, Icon, cardIn, SPRING } from './parts.jsx';
import { W, useVersion } from './store.js';
import { BoardView } from './BoardView.jsx';

function Goals({ act }) {
  const S = W().state, h = W().h;
  const gs = window.hqWsModel.goalRows(S.goals, h.today()), month = h.MONTHS[h.dateOf(h.today()).getMonth()];
  return (
    <m.section className="ws-card ws-goalcard" {...cardIn}>
      <div className="ws-card-h"><h3>{month} goals</h3><button type="button" className="ws-link" data-ws-newgoal onClick={() => act.sheet({ kind: 'goal' })}>Add goal</button></div>
      {gs.length ? <ul className="ws-goals">{gs.map(g => (
        <li key={g.id}><button type="button" className="ws-goal" data-ws-goal={g.id} onClick={() => act.sheet({ kind: 'goal', id: g.id })}
          aria-label={g.title + ': ' + h.num(g.current, g.unit) + ' of ' + h.num(g.target, g.unit) + '. Edit'}>
          <span className="ws-goal-t">{g.title}</span><span className="ws-goal-n"><b>{h.num(g.current, g.unit)}</b> of {h.num(g.target, g.unit)}</span>
          <span className={'ws-goal-bar' + (g.pct >= 100 ? ' is-met' : '')} aria-hidden="true"><m.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(100, g.pct) / 100 }} transition={SPRING} style={{ width: '100%', transformOrigin: 'left center' }} /></span>
          <span className="ws-goal-p">{g.pct}%</span></button></li>
      ))}</ul> : <p className="ws-empty-say">No goals set for {month}</p>}
    </m.section>
  );
}

function PCard({ p, act }) {
  const h = W().h, lead = p.owner ? h.firstName(p.owner) : '';
  const meta = [lead ? 'Led by ' + lead : '', p.due ? 'Due ' + h.shortDate(p.due) : ''].filter(Boolean);
  return (
    <m.li className={'ws-pcard' + (p.late ? ' is-late' : '') + (p.status === 'done' ? ' is-done' : '')} layout="position" transition={SPRING}>
      <m.button type="button" className="ws-pcard-go" data-ws-proj={p.id} onClick={() => act.proj(p.id)} whileTap={{ scale: 0.985 }}>
        <span className="ws-pcard-h"><span className="ws-pcard-n">{p.name}</span>{p.newCount ? <span className="ws-tag-new">{p.newCount} new</span> : null}</span>
        {meta.length ? <span className="ws-pcard-m">{meta.map((x, i) => <span key={i}>{x}</span>)}</span> : null}
        <SBar p={p} />
        <span className="ws-pcard-f"><span className="ws-pcard-p"><b>{p.pct}%</b> {p.total ? p.done + ' of ' + p.total + ' done' : 'No tasks yet'}</span>
          {p.late ? <span className="ws-late">{p.late} late</span> : null}<Avs uids={p.team} n={4} /></span>
      </m.button>
    </m.li>
  );
}

// The project flow (src/flow) draws into this slot; it is told after every redraw, like the legacy page did.
function FlowSlot({ id }) {
  const v = useVersion();
  useEffect(() => { if (window.hqFlow && window.hqFlow.attach) try { window.hqFlow.attach(); } catch (e) { /* the list shows next time */ } }, [v, id]);
  return <div id="hq-flow-slot" data-project={id} />;
}

function Detail({ id, act, phone }) {
  const S = W().state, h = W().h;
  const p = h.projStats().filter(x => x.id === id)[0]; if (!p) return null;
  const ts = window.hqWsModel.sortTasks((S.allTasks || S.tasks).filter(t => t.projectId === id));
  const open = ts.filter(t => !t.done), fin = ts.filter(t => t.done), ed = h.canEditProj(p);
  const back = <button type="button" className="ws-back" data-ws-back onClick={() => act.proj(null)}><Icon name="chevron-left" size={16} /><span>All projects</span></button>;
  if (window.hqFlow && window.hqFlow.on && window.hqFlow.on()) return <div className="ws-pd ws-pd-flow">{back}<FlowSlot id={p.id} /></div>;
  const meta = [p.owner ? 'Led by ' + h.nameOf(p.owner) : '', p.due ? 'Due ' + h.longDate(p.due) : 'No due date', p.status === 'done' ? 'Finished' : ''].filter(Boolean);
  return (
    <m.div className="ws-pd" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={SPRING}>{back}
      <div className="ws-pd-h"><div><h2>{p.name}</h2><p className="ws-pd-m">{meta.map((x, i) => <span key={i}>{x}</span>)}</p></div>
        <div className="ws-pd-a">{ed ? <button type="button" className="ws-btn-ghost" data-ws-editproj={p.id} onClick={() => act.sheet({ kind: 'project', id: p.id })}>Edit</button> : null}
          <button type="button" className="ws-btn-on" data-ws-newin={p.id} onClick={() => act.sheet({ kind: 'new', project: p.id })}><Icon name="plus" size={16} /><span>Add task</span></button></div></div>
      <div className="ws-pd-prog"><SBar p={p} /><span className="ws-pd-n"><b>{p.pct}%</b> {p.done} of {p.total} done{p.late ? <>, <span className="ws-late">{p.late} late</span></> : null}</span><Avs uids={p.team} n={6} /></div>
      {open.length
        ? <section className="ws-card"><div className="ws-card-h"><h3>Open <span className="ws-n">{open.length}</span></h3></div><ul className="ws-list"><AnimatePresence initial={false}>{open.map(t => <Row key={t.id} t={t} o={{ owner: true }} act={act} phone={phone} />)}</AnimatePresence></ul></section>
        : <div className="ws-empty-box"><p>{p.total ? 'Everything in this project is done.' : 'No tasks in this project yet. Add one here, or pick this project on any task.'}</p></div>}
      {fin.length ? <details className="ws-pdone"><summary>Done <span className="ws-n">{fin.length}</span></summary><ul className="ws-list">{fin.map(t => <Row key={t.id} t={t} o={{ owner: true }} act={act} phone={phone} />)}</ul></details> : null}
    </m.div>
  );
}

export function Projects({ act, desk }) {
  const S = W().state, h = W().h, D = W().data;
  if (!S.projOk) return <p className="ws-empty-say">Projects aren’t switched on yet. They’ll show here once the update is finished.</p>;
  if (S.proj && h.projById(S.proj)) return <Detail id={S.proj} act={act} phone={!desk} />;
  const ps = h.projStats(), actv = ps.filter(p => p.status === 'active'), done = ps.filter(p => p.status === 'done');
  return (
    <>
      <Goals act={act} />
      <div className="ws-ph"><h2>Projects <span className="ws-n">{actv.length}</span></h2>{desk ? null : <button type="button" className="ws-link" data-ws-newproj onClick={() => act.sheet({ kind: 'project' })}>New project</button>}</div>
      {actv.length ? <ul className="ws-pgrid">{actv.map(p => <PCard key={p.id} p={p} act={act} />)}</ul>
        : <div className="ws-empty-box"><p>No projects yet. Start one for anything bigger than a single task.</p><button type="button" className="ws-btn-on" data-ws-newproj onClick={() => act.sheet({ kind: 'project' })}>New project</button></div>}
      {done.length ? <details className="ws-pdone"><summary>Finished <span className="ws-n">{done.length}</span></summary><ul className="ws-pgrid">{done.map(p => <PCard key={p.id} p={p} act={act} />)}</ul></details> : null}
      <p className="ws-boardlink"><button type="button" className="ws-link" data-ws-boardview aria-pressed={!!S.boardView} onClick={() => D.set('boardView', !S.boardView)}>{S.boardView ? 'Hide the board view' : 'Show the board view'}</button></p>
      <AnimatePresence initial={false}>{S.boardView ? <m.div key="bv" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={SPRING}><BoardView act={act} desk={desk} /></m.div> : null}</AnimatePresence>
    </>
  );
}
