// Today. Desktop: the week (Monday to Friday, drag a task to another day), then Due / New / Done this week side by
// side, then Project progress. Phones: Do this first, New for you, Due today and late, Today's jobs.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Row, NewRow } from './rows.jsx';
import { StDot, Av, Avs, SBar, Ring, cardIn, Icon, SPRING } from './parts.jsx';
import { W } from './store.js';

const M = () => window.hqWsModel;
const GRIP = <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.3" /><circle cx="7.5" cy="3" r="1.3" /><circle cx="2.5" cy="8" r="1.3" /><circle cx="7.5" cy="8" r="1.3" /><circle cx="2.5" cy="13" r="1.3" /><circle cx="7.5" cy="13" r="1.3" /></g></svg>;

function Timeline({ act }) {
  const S = W().state, h = W().h, Mo = M(), DAYS_N = h.TL_DAYS, MAX = h.TL_MAX;
  const ws = h.weekStart(), pool = S.tasks.filter(t => t.ownerUid === h.me() || S.mine === 'team');
  const lanes = Mo.weekLanes(pool, ws, { max: MAX, days: DAYS_N }), more = lanes.more || {};
  const top = Mo.topTask(S.tasks, h.me());
  const nLanes = lanes.reduce((a, l) => Math.max(a, l.lane + 1), 0) + (Object.keys(more).length ? 1 : 0);
  const tIdx = Mo.ymd(h.today()) ? (Date.parse(h.today()) - Date.parse(ws)) / 864e5 : -1;
  const grid = useRef(null);
  const [drag, setDrag] = useState(null);   // { id, x, y, ox, oy, w, h, day, title }
  const dref = useRef(null);
  const dayAt = x => {
    const g = grid.current; if (!g) return -1;
    const b = g.getBoundingClientRect(); if (x < b.left || x > b.right) return -1;
    return Math.max(0, Math.min(DAYS_N - 1, Math.floor((x - b.left) / (b.width / DAYS_N))));
  };
  // Pointer drag from the handle: a copy follows the pointer, the day under it is outlined, the page scrolls near the
  // top or bottom edge, Escape cancels. Arrow keys on the handle move it a day.
  useEffect(() => {
    if (!drag || !drag.on) return undefined;
    let raf = 0;
    const tickScroll = () => {
      const d = dref.current; if (!d) return;
      const vh = window.innerHeight, edge = 60; let v = 0;
      if (d.y > vh - edge) v = Math.ceil((d.y - (vh - edge)) / 4) + 2; else if (d.y < edge) v = -(Math.ceil((edge - d.y) / 4) + 2);
      if (v) { const sc = document.scrollingElement; sc.scrollTop += v; const sx = document.querySelector('#boards .tool-body'); if (sx && sx.scrollHeight > sx.clientHeight) sx.scrollTop += v; }
      raf = requestAnimationFrame(tickScroll);
    };
    raf = requestAnimationFrame(tickScroll);
    const esc = e => { if (e.key === 'Escape') { e.preventDefault(); dref.current = null; setDrag(null); } };
    document.addEventListener('keydown', esc);
    document.body.classList.add('ws-dragging');
    return () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', esc); document.body.classList.remove('ws-dragging'); };
  }, [drag && drag.on]);
  const down = (e, t) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const chip = e.currentTarget.closest('.ws-chip');
    dref.current = { id: t.id, title: t.title, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, on: false, day: -1, chip, t };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ }
  };
  const move = e => {
    const d = dref.current; if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.on) {
      if (Math.abs(d.x - d.sx) + Math.abs(d.y - d.sy) < 4) return;
      const b = d.chip.getBoundingClientRect();
      d.on = true; d.ox = d.sx - b.left; d.oy = d.sy - b.top; d.w = b.width; d.h = b.height;
    }
    d.day = dayAt(d.x);
    setDrag(Object.assign({}, d));
  };
  const up = () => {
    const d = dref.current; dref.current = null; setDrag(null);
    if (d && d.on && d.day >= 0) { const day = M().addDays(W().h.weekStart(), d.day); if (d.t.due !== day) act.setDue(d.id, day); }
  };
  const key = (e, t) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); if (!t.due) return;
    act.setDue(t.id, M().addDays(t.due, e.key === 'ArrowRight' ? 1 : -1));
  };
  const days = [0, 1, 2, 3, 4].map(i => {
    const ymd = Mo.addDays(ws, i), d = h.dateOf(ymd), mine = pool.filter(t => t.due === ymd);
    const open = mine.filter(t => !t.done), late = open.filter(t => t.bucket === 'late').length, done = mine.length - open.length;
    const pct = mine.length ? Math.round(done * 100 / mine.length) : 0;
    return (
      <div key={'d' + i} className={'ws-tl-d' + (i === tIdx ? ' is-today' : '') + (tIdx > i ? ' is-past' : '') + (drag && drag.on && drag.day === i ? ' is-drop' : '')} style={{ gridColumn: i + 1 }}>
        <div className="ws-tl-dh"><span className="ws-tl-dw">{i === tIdx ? 'Today' : h.DAYS[d.getDay()].slice(0, 3)}</span><span className="ws-tl-dn">{d.getDate()}</span></div>
        <span className="ws-tl-dc">{mine.length ? <>{open.length ? open.length + ' open' : 'All done'}{late ? <> <b className="ws-late">{late} late</b></> : null}</> : <span className="ws-muted">Clear</span>}</span>
        <span className="ws-tl-prog" role="img" aria-label={done + ' of ' + mine.length + ' done'}><m.i initial={false} animate={{ scaleX: pct / 100 }} transition={SPRING} style={{ width: '100%', transformOrigin: 'left center' }} /></span>
      </div>
    );
  });
  const lines = [0, 1, 2, 3, 4].map(i => <i key={'l' + i} className={'ws-tl-col' + (i === tIdx ? ' is-today' : '') + (tIdx > i && !lanes.some(l => l.day === i) ? ' is-gone' : '')} style={{ gridColumn: i + 1, gridRow: '2 / span ' + Math.max(1, nLanes) }} />);
  const chips = lanes.map(l => {
    const t = l.task, isTop = top && top.id === t.id, mv = h.canEdit(t), dragging = drag && drag.on && drag.id === t.id;
    return (
      <m.div key={t.id} layout="position" transition={SPRING} className={'ws-chip' + (isTop ? ' is-top' : '') + (t.bucket === 'late' ? ' is-late' : '') + (mv ? '' : ' is-ro') + (dragging ? ' is-dragging' : '')}
        title={t.title} style={{ gridColumn: l.day + 1, gridRow: l.lane + 2 }}>
        {mv ? <button type="button" className="ws-grip" data-ws-drag={t.id} aria-label={'Move ' + t.title + ' to another day'} aria-roledescription="drag handle" aria-keyshortcuts="ArrowLeft ArrowRight"
          title="Drag to another day, or use the left and right arrow keys" onPointerDown={e => down(e, t)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { dref.current = null; setDrag(null); }}
          onKeyDown={e => key(e, t)} style={{ touchAction: 'none' }}>{GRIP}</button> : null}
        <button type="button" className="ws-chip-go" data-ws-open={t.id} onClick={() => act.open(t.id)}>
          {S.mine === 'team' ? <Av uid={t.ownerUid} name={t.ownerName} /> : null}
          <span className="ws-chip-b"><span className="ws-chip-t">{t.title}</span><span className="ws-chip-s">
            <StDot t={t} />{t.bucket === 'late' ? <span className="ws-late">{h.dueLabel(t)}</span> : (t.status ? null : <span>{t.project || ''}</span>)}{t.steps.total ? <span>{t.steps.done + '/' + t.steps.total}</span> : null}
          </span></span>
        </button>
      </m.div>
    );
  }).concat(Object.keys(more).map(d => <button key={'m' + d} type="button" className="ws-chip-more" data-ws-tab="tasks" onClick={() => act.tab('tasks')} style={{ gridColumn: +d + 1, gridRow: MAX + 2 }}>{more[d]} more</button>));
  const drop = drag && drag.on && drag.day >= 0 ? <div className="ws-tl-drop" aria-hidden="true" style={{ gridColumn: String(drag.day + 1), gridRow: '2 / -1' }} /> : null;
  return (
    <m.section className="ws-card ws-tl" {...cardIn}>
      <div className="ws-card-h"><h3>This week, {h.shortDate(ws)} to {h.shortDate(Mo.addDays(ws, DAYS_N - 1))}</h3></div>
      <div className="ws-tl-main">
        {lanes.length
          ? <div className="ws-tl-grid" ref={grid} style={{ '--lanes': Math.max(1, nLanes) }}>{days}{lines}{chips}{drop}</div>
          : <><div className="ws-tl-grid" ref={grid} style={{ '--lanes': 1 }}>{days}{lines}</div><p className="ws-empty-say">Nothing due this week</p></>}
      </div>
      {drag && drag.on ? createPortal(
        <div className="ws-chip ws-drag-ghost" aria-hidden="true" style={{ width: drag.w, height: drag.h, transform: 'translate(' + (drag.x - drag.ox) + 'px,' + (drag.y - drag.oy) + 'px)' }}>
          <span className="ws-grip">{GRIP}</span><span className="ws-chip-go"><span className="ws-chip-b"><span className="ws-chip-t">{drag.title}</span></span></span>
        </div>, document.body) : null}
    </m.section>
  );
}

function DueCard({ act, phone }) {
  const h = W().h, list = M().sortTasks(h.myOpen().filter(t => t.bucket === 'late' || t.bucket === 'today'));
  const late = list.filter(t => t.bucket === 'late' && h.canEdit(t)).length;
  return (
    <m.section className="ws-card ws-due" {...cardIn}>
      <div className="ws-card-h"><h3>Due today and late <span className="ws-n">{list.length}</span></h3>
        {late ? <button type="button" className="ws-link" data-ws-movelate onClick={act.moveLate}>Move late to today</button> : null}</div>
      {list.length ? <ul className="ws-list"><AnimatePresence initial={false}>{list.map(t => <Row key={t.id} t={t} act={act} phone={phone} />)}</AnimatePresence></ul> : <p className="ws-empty-say">Nothing else due today</p>}
    </m.section>
  );
}
function NewCard({ act, phone }) {
  const list = W().state.newItems;
  return (
    <m.section className="ws-card ws-new" {...cardIn}>
      <div className="ws-card-h"><h3>New for you <span className="ws-n">{list.length}</span></h3>
        {list.length ? <button type="button" className="ws-link" data-ws-clearall onClick={() => act.clear(list.map(n => n.task.id))}>Clear all</button> : null}</div>
      {list.length ? <ul className="ws-list"><AnimatePresence initial={false}>{list.map(n => <NewRow key={n.task.id} n={n} act={act} phone={phone} />)}</AnimatePresence></ul> : <p className="ws-empty-say">You’re caught up</p>}
    </m.section>
  );
}
function pad(n) { return String(n).padStart(2, '0'); }
function JobsCard() {
  const j = W().state.jobs || [];
  const time = s => { const d = new Date(s); if (isNaN(d)) return ''; const hh = d.getHours(), mm = d.getMinutes(); return ((hh + 11) % 12 + 1) + ':' + pad(mm) + ' ' + (hh < 12 ? 'AM' : 'PM'); };
  return (
    <m.section className="ws-card ws-jobs" {...cardIn}>
      <div className="ws-card-h"><h3>Today’s jobs <span className="ws-n">{j.length}</span></h3></div>
      {j.length ? <ul className="ws-list">{j.slice(0, 30).map((x, i) => {
        const c = x.cust || {};
        return (
          <li key={x.id || i} className="ws-row ws-jrow"><span className="ws-time">{time(x.start)}</span>
            <span className="ws-row-main is-static"><span className="ws-row-t">{c.name || 'Job'}</span>
              <span className="ws-row-m">{x.acct === 'cary' ? <span>Cary</span> : null}<span>{x.service || ''}</span>{c.street ? <span>{c.street}</span> : null}</span></span></li>
        );
      })}</ul> : <p className="ws-empty-say">No jobs today</p>}
    </m.section>
  );
}
function DoneWeekCard() {
  const team = M().doneThisWeek(W().state.tasks, W().h.weekStart());
  const done = team.reduce((a, r) => a + r.done, 0), all = team.reduce((a, r) => a + r.done + r.open, 0);
  const pct = all ? Math.round(done * 100 / all) : 0;
  return (
    <m.section className="ws-card ws-dw" {...cardIn}>
      <div className="ws-card-h"><h3>Done this week</h3></div>
      <p className="ws-inl"><b>{pct}% done</b>, {done} of {all} team tasks</p>
      <ul className="ws-bars">{team.map(r => {
        const tot = r.done + r.open, w = tot ? r.done / tot : 0;
        return (
          <li key={r.priName} title={r.priName + ': ' + r.done + ' done, ' + r.open + ' open'}><span className="ws-bar-l">{r.priName}</span>
            <span className="ws-bar"><m.i initial={{ scaleX: 0 }} animate={{ scaleX: w }} transition={SPRING} style={{ width: '100%', transformOrigin: 'left center' }} /></span>
            <span className="ws-bar-n">{r.done}/{tot}</span></li>
        );
      })}</ul>
    </m.section>
  );
}
function FirstCard({ act }) {
  const S = W().state, h = W().h, t = M().topTask(S.tasks, h.me());
  if (!t) return <m.section className="ws-card ws-first is-empty" {...cardIn}><h3>Do this first</h3><p className="ws-empty-say">You’re clear</p><p className="ws-muted">Nothing of yours is open.</p></m.section>;
  const meta = [t.project, h.dueLabel(t), t.priName].filter(Boolean).join(' · ');
  const can = h.canEdit(t) && h.hasDone(t);
  return (
    <m.section className="ws-card ws-first" {...cardIn}><h3>Do this first</h3>
      <button type="button" className="ws-first-t" data-ws-open={t.id} onClick={() => act.open(t.id)}>{t.title}</button>
      <p className="ws-first-m">{meta}{t.steps.total ? ' · ' + t.steps.done + '/' + t.steps.total + ' steps' : ''}</p>
      <div className="ws-first-a">
        <button type="button" className="ws-btn-on" data-ws-done={t.id} aria-disabled={can ? undefined : 'true'} title={can ? undefined : (!h.hasDone(t) ? 'This board has no Done status' : h.readOnlyWhy(t))} onClick={() => act.done(t.id)}>Mark done</button>
        <button type="button" className="ws-btn-ghost" data-ws-open={t.id} onClick={() => act.open(t.id)}>Open</button>
      </div>
    </m.section>
  );
}

const Legend = ({ act }) => (
  <div className="ws-card-h"><h3>Project progress</h3>
    <div className="ws-legend" aria-hidden="true"><span><i className="ws-seg-done" />Done</span><span><i className="ws-seg-on" />On track</span><span><i className="ws-seg-late" />Late</span></div>
    <button type="button" className="ws-link" data-ws-tab="projects" onClick={() => act.tab('projects')}>All projects</button></div>
);
function ProjCard({ act }) {
  const S = W().state, h = W().h;
  let st, real = S.projOk;
  if (real) st = h.projStats().filter(p => p.status === 'active').sort((a, b) => b.late - a.late || b.open - a.open || a.name.localeCompare(b.name));
  else {
    const gs = S.groups.filter(g => !!h.boardOf(g.board_id));
    st = M().projectStats(gs, (S.allTasks || S.tasks).filter(t => t.groupId)).filter(p => p.open).sort((a, b) => b.late - a.late || b.open - a.open);
  }
  if (!st.length) return (
    <m.section className="ws-card ws-proj" {...cardIn}><Legend act={act} />
      {real ? <p className="ws-empty-say">No projects yet. <button type="button" className="ws-link" data-ws-newproj onClick={() => act.sheet({ kind: 'project' })}>Start one</button></p> : <p className="ws-empty-say">No open projects</p>}
    </m.section>
  );
  const shown = st.slice(0, 8), sum = k => shown.reduce((a, p) => a + p[k], 0);
  const D = sum('done'), O = sum('onTrack'), L = sum('late');
  return (
    <m.section className="ws-card ws-proj" {...cardIn}><Legend act={act} />
      <div className="ws-proj-body">
        <div className="ws-proj-sum"><Ring done={D} onTrack={O} late={L} />
          <dl className="ws-proj-kpi"><div><dt>Projects</dt><dd>{real ? st.length : shown.length}</dd></div><div><dt>Open tasks</dt><dd>{O + L}</dd></div><div><dt>Late</dt><dd className={L ? 'ws-late' : undefined}>{L}</dd></div></dl></div>
        <ul className="ws-ptable" role="table" aria-label={real ? 'Projects' : 'Open projects'}>
          <li className="ws-prow ws-prow-h" role="row"><span role="columnheader">Project</span><span role="columnheader">Progress</span><span role="columnheader">Done</span><span role="columnheader">Next</span><span role="columnheader">Team</span></li>
          {shown.map(p => (
            <li key={p.id || p.groupId} className={'ws-prow' + (p.late ? ' is-late' : '')} role="row" title={p.name + ': ' + p.pct + '% done'}>
              <span className="ws-prow-n" role="cell">{real ? <button type="button" className="ws-prow-go" data-ws-proj={p.id} onClick={() => act.proj(p.id)}>{p.name}</button> : h.projName(p.groupId, p.name)}</span>
              <span className="ws-prow-b" role="cell"><SBar p={p} /></span>
              <span className="ws-prow-p" role="cell"><b>{p.pct}%</b><span>{p.done} of {p.total}</span></span>
              <span className="ws-prow-x" role="cell">{p.late ? <span className="ws-late">{p.late} late</span> : p.next ? h.shortDate(p.next) : <span className="ws-muted">No date</span>}</span>
              <span role="cell">{real ? <Avs uids={p.team} n={3} /> : <span className="ws-avs">{p.ownerUids.slice(0, 3).map(u => <span key={u} className="ws-av" title={h.nameOf(u)}>{h.initials(u)}</span>)}</span>}</span>
            </li>
          ))}
        </ul>
      </div>
    </m.section>
  );
}

export function Today({ act, desk }) {
  if (desk) return (
    <>
      <Timeline act={act} />
      <div className="ws-drow"><DueCard act={act} /><NewCard act={act} /><DoneWeekCard /></div>
      <ProjCard act={act} />
    </>
  );
  return <div className="ws-stack"><FirstCard act={act} /><NewCard act={act} phone /><DueCard act={act} phone /><JobsCard /></div>;
}
