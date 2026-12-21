// Project flow: one project drawn as a small board. The project sits at the top; its tasks, its people and its
// notes branch off it on curved connectors. Cards can be dragged; a tap opens the details beside the board.
//
// Data comes from window.hqWs.flow(projectId) (js/workspace.js), the same tasks and projects the rest of the
// Workspace shows, and every change goes back through window.hqWs.act, so the boards, the outbox and this view agree.
// Where a card was dragged to is saved per person and per project with usePref('flow').
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { usePref } from '../shell/hooks.js';
import { Button, HaloToggleGroup, Icon, SOFT } from '../home/ui/index.jsx';
import { useWidth } from '../home/ui/ScheduleView.jsx';
import { autoLayout, edgePath, place } from './layout.js';

const NARROW = 700;
const act = () => (window.hqWs && window.hqWs.act) || {};
const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const short = name => (name.length <= 10 ? name : name.split(' ')[0]);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

function readView() { try { const v = localStorage.getItem('hq-flow-view'); return v === 'flow' || v === 'list' ? v : null; } catch (e) { return null; } }
function keepView(v) { try { localStorage.setItem('hq-flow-view', v); } catch (e) { /* this visit only */ } }

export function ProjectFlow({ data }) {
  const [frame, width] = useWidth();
  const narrow = width > 0 && width < NARROW;
  const [picked, setPicked] = useState(readView);
  const view = picked || (narrow ? 'list' : 'flow');
  const [sel, setSel] = useState(null);
  const [filter, setFilter] = useState('open');
  const [pref, savePref] = usePref('flow');
  const saved = (pref && pref.pos && pref.pos[data.id]) || null;
  // What was dragged this visit shows at once; the saved copy catches up behind it.
  const [local, setLocal] = useState(null);
  const pos = local || saved;

  const setView = v => { setPicked(v); keepView(v); setSel(null); };
  const savePos = useCallback(next => {
    setLocal(next);
    const all = Object.assign({}, pref && pref.pos);
    if (next && Object.keys(next).length) all[data.id] = next; else delete all[data.id];
    Promise.resolve(savePref(Object.assign({}, pref, { pos: all }))).catch(() => null);
  }, [pref, savePref, data.id]);

  // Today / Tasks / Projects live in this header while a project is open. Projects goes back to the list of projects.
  const goTab = tab => { const w = window.hqWs; if (!w) return; if (w.state) w.state.proj = null; w.show(tab); };
  const toList = which => { setFilter(which === 'done' ? 'done' : 'open'); setView('list'); };
  const moved = !!(pos && Object.keys(pos).length);

  return (
    <div className="rh pf" ref={frame} data-pf-view={view} data-pf-project={data.id}>
      <header className="pf-head">
        <div className="pf-head-t">
          <div className="pf-crumb">
            <button type="button" className="pf-back" onClick={() => goTab('projects')} aria-label="All projects"><Icon name="chevron-left" size={16} /><span>All projects</span></button>
            <h2>{data.name}</h2>
          </div>
          {view === 'list' && (
            <p className="pf-meta">
              {data.lead && <span>Led by {data.lead}</span>}
              <span>{data.dueText ? 'Due ' + data.dueText : 'No due date'}</span>
              {data.status === 'done' && <span>Finished</span>}
            </p>
          )}
        </div>
        <div className="pf-head-a">
          <HaloToggleGroup id="pf-tab" label="Workspace" value="projects" onChange={goTab} options={[{ id: 'today', label: 'Today' }, { id: 'tasks', label: 'Tasks' }, { id: 'projects', label: 'Projects' }]} />
          <HaloToggleGroup id="pf-view" label="View" value={view} onChange={setView} options={[{ id: 'flow', label: 'Flow' }, { id: 'list', label: 'List' }]} />
          {data.canEdit && <Button kind="ghost" onClick={() => act().edit(data.id)}>Edit</Button>}
          <Button icon="plus" label="Add task" onClick={() => act().addTask(data.id)}>Add task</Button>
        </div>
      </header>
      {view === 'flow'
        ? <Board data={data} pos={pos} onPos={savePos} sel={sel} onSel={setSel} narrow={narrow} moved={moved} toList={toList} />
        : <List data={data} sel={sel} onSel={setSel} filter={filter} onFilter={setFilter} />}
    </div>
  );
}

// ---------- the board ----------
const MIN_ZOOM = 0.6; // below this the cards are too small to read, so the board scrolls sideways instead
const HOLD = 220; // ms a finger rests on a card before it lifts
const STEP = 0.17; // seconds between one thing appearing and the next: a connector draws, then its card shows

const hintSeen = () => { try { return localStorage.getItem('hq-flow-hint') === '1'; } catch (e) { return false; } };
const coarse = () => { try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };

function Board({ data, pos, onPos, sel, onSel, narrow, moved, toList }) {
  const auto = useMemo(() => autoLayout(data), [data]);
  const laid = useMemo(() => place(auto, pos), [auto, pos]);
  const byId = useMemo(() => { const o = {}; laid.nodes.forEach(n => { o[n.id] = n; }); return o; }, [laid]);
  const live = useRef({}), els = useRef({}), wires = useRef({});
  const view = useRef(null), drag = useRef(null), hold = useRef(0), raf = useRef(0), glide = useRef(0), first = useRef(true);
  // The whole board is shrunk to fit the width it has, so nothing scrolls sideways inside the page.
  const [vw, setVw] = useState(0);
  useLayoutEffect(() => {
    const v = view.current; if (!v || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { const w = v.clientWidth; setVw(old => (Math.abs(old - w) > 1 ? w : old)); });
    ro.observe(v); setVw(v.clientWidth);
    return () => ro.disconnect();
  }, []);
  const zoom = vw && laid.w > vw ? Math.max(MIN_ZOOM, Math.floor(vw / laid.w * 100) / 100) : 1;
  const fits = !vw || laid.w * zoom <= vw + 1;
  const zr = useRef(1); zr.current = zoom;
  const off = id => !!(byId[id] && byId[id].moved) || !!(drag.current && drag.current.moved && drag.current.id === id);

  // Puts one card and its connectors where `live` says, without a render: this is what a drag and a glide both call.
  const paint = useCallback(ids => {
    const L = live.current;
    ids.forEach(id => { const el = els.current[id], b = L[id]; if (el && b) el.style.transform = 'translate3d(' + b.x + 'px,' + b.y + 'px,0)'; });
    laid.edges.forEach(e => {
      if (ids.indexOf(e.from) < 0 && ids.indexOf(e.to) < 0) return;
      const a = L[e.from], b = L[e.to], g = wires.current[e.id]; if (!a || !b || !g) return;
      const lo = off(e.from) || off(e.to), p = edgePath(e.type, a, b, lo);
      g.classList.toggle('is-loose', lo);
      [].forEach.call(g.querySelectorAll('path'), el => el.setAttribute('d', p.d));
      const dot = g.querySelector('circle'); if (dot) { dot.setAttribute('cx', p.from[0]); dot.setAttribute('cy', p.from[1]); }
    });
  }, [laid.edges, byId]);

  // When the layout changes on its own (a task was finished, the layout was reset) the cards glide to their new
  // places instead of jumping. A drag that just ended is already where it should be, so nothing moves then.
  useLayoutEffect(() => {
    const from = live.current, to = {}, ids = [];
    laid.nodes.forEach(n => { to[n.id] = { x: n.x, y: n.y, w: n.w, h: n.h }; const f = from[n.id]; if (f && (f.x !== n.x || f.y !== n.y)) ids.push(n.id); });
    cancelAnimationFrame(glide.current);
    if (first.current || !ids.length || calm()) { live.current = to; first.current = false; return undefined; }
    const t0 = performance.now(), start = {}; ids.forEach(id => { start[id] = from[id]; });
    live.current = Object.assign({}, to);
    const step = now => {
      const k = Math.min(1, (now - t0) / 260), e = 1 - Math.pow(1 - k, 3);
      ids.forEach(id => { live.current[id] = Object.assign({}, to[id], { x: start[id].x + (to[id].x - start[id].x) * e, y: start[id].y + (to[id].y - start[id].y) * e }); });
      paint(ids);
      if (k < 1) glide.current = requestAnimationFrame(step); else { live.current = to; paint(ids); }
    };
    step(t0);
    return () => cancelAnimationFrame(glide.current);
  }, [laid, paint]);
  // While a held card is being moved by a finger, the page must not scroll under it.
  useEffect(() => {
    const v = view.current; if (!v) return undefined;
    const stop = e => { const d = drag.current; if (d && d.touch && d.armed && e.cancelable) e.preventDefault(); };
    v.addEventListener('touchmove', stop, { passive: false });
    return () => v.removeEventListener('touchmove', stop);
  }, []);
  useEffect(() => () => { clearTimeout(hold.current); cancelAnimationFrame(raf.current); if (window.hqFlow) window.hqFlow.dragging = false; }, []);

  // ----- dragging a card: it lifts and tilts a little, and its connector loosens into a dashed curve -----
  const down = (e, id) => {
    if (e.button > 0 || e.target.closest('[data-pf-act]')) return;
    const b = live.current[id]; if (!b) return;
    const task = e.target.closest('[data-pf-task]');
    const touch = e.pointerType === 'touch', el = e.currentTarget;
    clearTimeout(hold.current);
    const d = drag.current = { id, x: e.clientX, y: e.clientY, bx: b.x, by: b.y, moved: false, el, touch, armed: !touch, task: task ? task.getAttribute('data-pf-task') : null };
    // A finger scrolls the page as usual. Holding still on a card for a moment picks it up instead.
    if (touch) hold.current = setTimeout(() => { if (drag.current === d) { d.armed = true; el.classList.add('is-drag'); } }, HOLD);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* the drag still works while the pointer stays over the card */ }
  };
  const move = e => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.x) / zr.current, dy = (e.clientY - d.y) / zr.current;
    if (!d.armed) { if (Math.abs(dx) + Math.abs(dy) > 8) { clearTimeout(hold.current); drag.current = null; } return; }
    if (!d.moved) {
      if (Math.abs(dx) + Math.abs(dy) < 6) return;
      d.moved = true; d.el.classList.add('is-drag'); if (window.hqFlow) window.hqFlow.dragging = true;
    }
    live.current[d.id] = Object.assign({}, live.current[d.id], { x: Math.max(0, Math.round(d.bx + dx)), y: Math.max(0, Math.round(d.by + dy)) });
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => paint([d.id]));
  };
  const up = e => {
    const d = drag.current; if (!d) return;
    clearTimeout(hold.current);
    try { d.el.releasePointerCapture(e.pointerId); } catch (x) { /* already released */ }
    if (!d.moved) { d.el.classList.remove('is-drag'); drag.current = null; if (e.type === 'pointerup') onSel(d.task ? 't:' + d.task : d.id); return; }
    d.el.classList.remove('is-drag');
    cancelAnimationFrame(raf.current); paint([d.id]);
    drag.current = null;
    const b = live.current[d.id];
    try { localStorage.setItem('hq-flow-hint', '1'); } catch (x) { /* shows again next visit */ }
    onPos(Object.assign({}, pos, { [d.id]: [b.x, b.y] }));
    // The Workspace held its refresh while the card was in the air; let it catch up now.
    if (window.hqFlow) { window.hqFlow.dragging = false; if (window.hqFlow.missed) { window.hqFlow.missed = false; setTimeout(() => window.hqWs && window.hqWs.repaint && window.hqWs.repaint(), 0); } }
  };

  // ----- dragging the background pans the board (a mouse; a finger scrolls it the usual way) -----
  const pan = useRef(null);
  const bgDown = e => {
    if (e.pointerType !== 'mouse' || e.button > 0 || e.target.closest('.pf-node')) return;
    const v = view.current; pan.current = { x: e.clientX, y: e.clientY, l: v.scrollLeft, t: v.scrollTop };
    try { v.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
  };
  const bgMove = e => { const p = pan.current, v = view.current; if (!p) return; v.scrollLeft = p.l - (e.clientX - p.x); v.scrollTop = p.t - (e.clientY - p.y); };
  const bgUp = e => {
    const p = pan.current; pan.current = null;
    if (p && Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) < 6 && !e.target.closest('.pf-node')) onSel(null);
  };
  // The Workspace redraws around this view; remember where the board was scrolled to so it can be put back.
  const scrolled = e => { e.currentTarget._pfx = e.currentTarget.scrollLeft; e.currentTarget._pfy = e.currentTarget.scrollTop; };

  useEffect(() => {
    if (!sel) return undefined;
    const esc = e => { if (e.key === 'Escape') onSel(null); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [sel, onSel]);

  const selTask = sel && sel.indexOf('t:') === 0 ? data.tasks.filter(t => 't:' + t.id === sel)[0] : null;
  const selNode = sel ? (byId[sel] || (selTask ? { id: sel, kind: 'task', task: selTask } : null)) : null;
  const lit = id => sel === id || (selTask && id === 'tasks');
  return (
    <div className={'pf-body' + (selNode ? ' has-sel' : '')}>
      <div className="pf-stage">
        {!moved && !hintSeen() && <p className="pf-hint">{coarse() ? 'Hold a card to move it' : 'Drag a card to move it'}</p>}
        {moved && <button type="button" className="pf-reset pf-reset-c" onClick={() => onPos(null)}>Reset layout</button>}
        <div className={'pf-view' + (fits ? ' is-fit' : '')} ref={view} data-pf-scroll onScroll={scrolled} onPointerDown={bgDown} onPointerMove={bgMove} onPointerUp={bgUp} onPointerCancel={() => { pan.current = null; }}>
          <div className="pf-world" style={{ width: laid.w, height: laid.h, zoom: zoom === 1 ? undefined : zoom }}>
            <svg className="pf-edges" width={laid.w} height={laid.h} aria-hidden="true">
              <defs>
                <marker id="pf-arrow" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                  <path d="M1.5 1.5L6.5 4L1.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                </marker>
              </defs>
              {laid.edges.map(e => {
                const a = byId[e.from], b = byId[e.to]; if (!a || !b) return null;
                const lo = off(e.from) || off(e.to), p = edgePath(e.type, a, b, lo), at = e.step * STEP;
                return (
                  <g key={e.id} ref={el => { wires.current[e.id] = el; }} data-pf-edge={e.id} className={'pf-edge' + (lo ? ' is-loose' : '') + (lit(e.from) || lit(e.to) ? ' is-on' : '')}>
                    {/* The lit line draws itself from the parent's dot to the child. */}
                    <m.path className="pf-wire" d={p.d} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ pathLength: { duration: 0.42, ease: 'easeInOut', delay: at }, opacity: { duration: 0.01, delay: at } }} />
                    <m.path className="pf-dash" d={p.d} markerEnd="url(#pf-arrow)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, delay: at }} />
                    <m.circle className="pf-dot" cx={p.from[0]} cy={p.from[1]} r="3" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, delay: Math.max(0, at - 0.06) }} />
                  </g>
                );
              })}
            </svg>
            {laid.nodes.map(n => (
              <div key={n.id} ref={el => { els.current[n.id] = el; }} className={'pf-node is-' + n.kind + (sel === n.id ? ' is-sel' : '')} data-pf-node={n.id}
                style={{ width: n.w, height: n.kind === 'group' ? undefined : n.h, transform: 'translate3d(' + n.x + 'px,' + n.y + 'px,0)' }}
                onPointerDown={e => down(e, n.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                <div className="pf-tilt">
                  <m.div className="pf-node-in" initial={{ opacity: 0, y: 6, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={Object.assign({}, SOFT, { delay: n.step * STEP })}>
                    <NodeBody n={n} data={data} sel={sel} onSel={onSel} toList={toList} />
                  </m.div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {selNode && <Inspector key={selNode.id} n={selNode} data={data} onClose={() => onSel(null)} onSel={onSel} toList={toList} />}
    </div>
  );
}

const initials = name => String(name || '').trim().split(/\s+/).map(w => w.charAt(0)).join('').slice(0, 2).toUpperCase() || '?';
// A tiny square with someone's initials: who a card is assigned to, at a glance.
function Ini({ name, big }) { return <span className={'pf-ini' + (big ? ' is-big' : '')} title={name}>{initials(name)}</span>; }
function Assigned({ names, word = 'Assigned to', text }) {
  return <p className="pf-assigned"><span>{word}</span>{names.slice(0, 5).map(n => <Ini key={n} name={n} />)}{names.length > 5 && <i>+{names.length - 5}</i>}{text && <b>{text}</b>}</p>;
}
// A small square badge: an icon and, when there is something to say, a short figure beside it.
function Badge({ icon, text, tone, label }) {
  return <span className={'pf-badge' + (tone ? ' is-' + tone : '')} title={label} aria-label={label}><Icon name={icon} size={12} />{text && <i>{text}</i>}</span>;
}
function TaskBadges({ t }) {
  return (
    <>
      {t.dueText && <Badge icon="calendar-days" text={t.dueText} tone={t.late ? 'bad' : ''} label={'Due: ' + t.dueText} />}
      {t.steps.total > 0 && <Badge icon="checks" text={t.steps.done + '/' + t.steps.total} label={t.steps.done + ' of ' + t.steps.total + ' steps done'} />}
      {t.priName && t.pri <= 1 && <Badge icon="alert-triangle" text={t.priName} tone="warn" label={'Priority: ' + t.priName} />}
    </>
  );
}

// What a card shows. Titles are real buttons so the keyboard can open the details too.
function NodeBody({ n, data, sel, onSel, toList }) {
  const pick = () => onSel(n.id);
  if (n.kind === 'chip') {
    return <button type="button" className="pf-chip" onClick={pick}><span>Lead:</span>{data.lead ? <><Ini name={data.lead} /><b>{data.lead}</b></> : <b>Nobody yet</b>}<em>{data.dueText ? 'Due ' + data.dueText : 'No due date'}</em></button>;
  }
  if (n.kind === 'root') {
    return (
      <>
        <button type="button" className="pf-title is-big" onClick={pick}>{data.name}</button>
        <Assigned names={data.team.map(p => p.name)} />
        <Track value={data.done} max={data.total} />
        <div className="pf-tags">
          <Tag tone={data.status === 'done' ? 'ok' : data.late ? 'bad' : 'gold'}>{data.status === 'done' ? 'Finished' : data.late ? data.late + ' late' : 'On track'}</Tag>
          <Badge icon="checks" text={data.done + '/' + data.total} label={data.done + ' of ' + data.total + ' tasks done'} />
          <Badge icon="users" text={String(data.team.length)} label={plural(data.team.length, 'person', 'people')} />
          <span className="pf-mono is-end"><b>{data.pct}%</b></span>
        </div>
      </>
    );
  }
  if (n.kind === 'notes') {
    const u = data.updates[0];
    return <button type="button" className="pf-chip" onClick={pick}><Badge icon="document" /><b>Notes</b><em>{u ? 'Updated ' + u.when.toLowerCase() : 'Nothing new'}</em></button>;
  }
  if (n.kind === 'label') return <button type="button" className="pf-label" onClick={pick}><span>Assigned roles</span></button>;
  if (n.kind === 'person') {
    const p = n.person;
    return (
      <>
        <div className="pf-who"><Ini name={p.name} big /><div><button type="button" className="pf-title" onClick={pick}>{p.name}</button><small>{p.role}</small></div></div>
        <div className="pf-tags"><Tag tone={p.late ? 'bad' : p.open ? 'gold' : 'ok'}>{p.late ? p.late + ' late' : p.open ? 'Working' : 'Clear'}</Tag><Badge icon="clipboard-check" text={String(p.open)} label={plural(p.open, 'open task')} /></div>
      </>
    );
  }
  // The task list: one card that holds the open tasks, the way the reference nests subtasks under "list below".
  const owners = []; data.tasks.forEach(t => { if (!t.done && t.ownerName && owners.indexOf(t.ownerName) < 0) owners.push(t.ownerName); });
  return (
    <>
      <div className="pf-group-h">
        <button type="button" className="pf-title" onClick={pick}>Tasks: {n.shown.length ? 'list below' : 'none open'}</button>
        {owners.length > 0 && <Assigned names={owners} />}
      </div>
      {n.shown.map(t => (
        <div key={t.id} className={'pf-sub' + (sel === 't:' + t.id ? ' is-sel' : '')} data-pf-task={t.id}>
          <div className="pf-sub-top"><Check t={t} /><button type="button" className="pf-title" onClick={() => onSel('t:' + t.id)}>{t.title}</button></div>
          <Assigned names={t.ownerName ? [t.ownerName] : []} text={t.ownerName ? short(t.ownerName) : 'nobody yet'} />
          <div className="pf-tags"><StatusTag t={t} /><TaskBadges t={t} /></div>
        </div>
      ))}
      {!n.shown.length && <p className="pf-quiet">{data.total ? 'Everything in this project is done.' : 'No tasks yet. Add the first one.'}</p>}
      {n.more > 0 && <button type="button" className="pf-more" data-pf-act onClick={() => toList('open')}><span>{n.more} more open</span><Icon name="chevron-right" size={14} /></button>}
      {n.done > 0 && <button type="button" className="pf-more" data-pf-act onClick={() => toList('done')}><span>{n.done} done</span><Icon name="chevron-right" size={14} /></button>}
    </>
  );
}

function Track({ value, max }) {
  const k = max > 0 ? Math.min(1, value / max) : 0;
  return <span className="pf-track" role="img" aria-label={Math.round(k * 100) + '% done'}><m.i initial={{ scaleX: 0 }} animate={{ scaleX: k }} transition={{ duration: 0.5, ease: 'easeOut', delay: 0.5 }} /></span>;
}
function Tag({ children, tone, onClick, label }) {
  const cls = 'pf-tag' + (tone ? ' is-' + tone : '');
  return onClick ? <button type="button" className={cls + ' is-btn'} data-pf-act onClick={onClick} aria-label={label}>{children}</button> : <span className={cls}>{children}</span>;
}
function StatusTag({ t }) {
  const tone = t.done ? 'ok' : t.stuck ? 'bad' : /work|progress|doing/i.test(t.status) ? 'gold' : '';
  const name = t.status || (t.done ? 'Done' : 'No status');
  return <Tag tone={tone} onClick={!t.done && t.canEdit && t.hasStatus ? () => act().status(t.id) : null} label={'Status: ' + name + '. Change it'}>{name}</Tag>;
}
function Check({ t }) {
  if (t.done) return <span className="pf-check is-done" aria-label="Done"><Icon name="check" size={13} /></span>;
  return <button type="button" className="pf-check" data-pf-act disabled={!t.canDone} onClick={() => act().done(t.id)} aria-label={'Mark ' + t.title + ' done'} title={t.canDone ? 'Mark done' : 'Only the board’s owner can finish this'}><Icon name="check" size={13} /></button>;
}

// ---------- details ----------
function Inspector({ n, data, onClose, onSel, toList, inline }) {
  const ref = useRef(null);
  useEffect(() => { if (!inline && ref.current && ref.current.scrollIntoView) try { ref.current.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); } catch (e) { /* older browsers */ } }, [inline]);
  let kind = 'Project', title = data.name, rows = [], body = null, actions = null;
  if (n.kind === 'task') {
    const t = n.task; kind = 'Task'; title = t.title;
    rows = [['Status', t.status || (t.done ? 'Done' : 'None')], ['Owner', t.ownerName || 'Nobody yet'], ['Due', t.dueText || 'No date', t.late], t.priName && ['Priority', t.priName], t.steps.total > 0 && ['Steps', t.steps.done + ' of ' + t.steps.total], t.list && ['Board', t.section ? t.list + ', ' + t.section : t.list]];
    actions = (
      <>
        {!t.done && t.canDone && <Button icon="check" onClick={() => act().done(t.id)}>Mark done</Button>}
        {!t.done && t.canEdit && t.hasStatus && <Button kind="ghost" onClick={() => act().status(t.id)}>Status</Button>}
        {!t.done && t.canEdit && <Button kind="ghost" onClick={() => act().date(t.id)}>Date</Button>}
        <Button kind="link" onClick={() => act().open(t.id)}>Open task</Button>
      </>
    );
  } else if (n.kind === 'person') {
    const p = n.person, mine = data.tasks.filter(t => t.owner === p.uid && !t.done);
    kind = p.role; title = p.name;
    rows = [['Open tasks', String(p.open)], p.late > 0 && ['Late', String(p.late), true]];
    body = mine.length ? <ul className="pf-i-list">{mine.map(t => <li key={t.id}><button type="button" onClick={() => onSel('t:' + t.id)}><span>{t.title}</span><i className={t.late ? 'is-bad' : undefined}>{t.dueText || 'No date'}</i></button></li>)}</ul> : <p className="pf-quiet">Nothing open on this project.</p>;
    actions = data.canEdit ? <Button kind="ghost" icon="user-plus" onClick={() => act().edit(data.id)}>Change team</Button> : null;
  } else if (n.kind === 'notes') {
    kind = 'Notes'; title = 'What changed lately';
    body = data.updates.length
      ? <ul className="pf-i-list is-notes">{data.updates.map(u => <li key={u.id}><button type="button" onClick={() => act().open(u.task)}><span>{u.text}<small>{u.title}</small></span><i>{u.when}</i></button></li>)}</ul>
      : <p className="pf-quiet">Nothing new in the last two weeks. Notes and comments live on each task: open a task to add one.</p>;
    actions = <Button icon="plus" onClick={() => act().addTask(data.id)}>Add task</Button>;
  } else if (n.kind === 'label' && n.id === 'team') {
    kind = 'Team'; title = plural(data.team.length, 'person', 'people');
    body = <ul className="pf-i-list">{data.team.map(p => <li key={p.uid}><button type="button" onClick={() => onSel('p:' + p.uid)}><span>{p.name}<small>{p.role}</small></span><i>{p.open} open</i></button></li>)}</ul>;
    actions = data.canEdit ? <Button icon="user-plus" onClick={() => act().edit(data.id)}>Add someone</Button> : null;
  } else if (n.kind === 'group') {
    kind = 'Tasks'; title = plural(data.open, 'open task');
    rows = [['Open', String(data.open)], data.late > 0 && ['Late', String(data.late), true], ['Done', String(data.done)]];
    actions = <><Button icon="plus" onClick={() => act().addTask(data.id)}>Add task</Button><Button kind="link" onClick={() => toList('open')}>See as a list</Button></>;
  } else {
    rows = [['Lead', data.lead || 'Nobody yet'], ['Due', data.dueText || 'No date'], ['Done', data.done + ' of ' + data.total], data.late > 0 && ['Late', String(data.late), true], ['Team', plural(data.team.length, 'person', 'people')]];
    actions = <><Button icon="plus" onClick={() => act().addTask(data.id)}>Add task</Button>{data.canEdit && <Button kind="ghost" onClick={() => act().edit(data.id)}>Edit project</Button>}</>;
  }
  return (
    <m.aside ref={ref} className={'pf-insp' + (inline ? ' is-inline' : '')} data-pf-insp={n.id} aria-label={kind + ' details'} initial={{ opacity: 0, x: inline ? 0 : 10 }} animate={{ opacity: 1, x: 0 }} transition={SOFT}>
      {!inline && (
        <header>
          <div><small>{kind}</small><h3>{title}</h3></div>
          <button type="button" className="pf-x" onClick={onClose} aria-label="Close details"><Icon name="x" size={16} /></button>
        </header>
      )}
      {rows.filter(Boolean).length > 0 && <dl>{rows.filter(Boolean).map(r => <div key={r[0]}><dt>{r[0]}</dt><dd className={r[2] ? 'is-bad' : undefined}>{r[1]}</dd></div>)}</dl>}
      {body}
      {actions && <footer>{actions}</footer>}
    </m.aside>
  );
}

// ---------- the same project as a compact list (the default on a phone) ----------
function List({ data, sel, onSel, filter, onFilter }) {
  const open = data.tasks.filter(t => !t.done), done = data.tasks.filter(t => t.done);
  const rows = filter === 'done' ? done : open;
  const toggle = id => onSel(sel === id ? null : id);
  return (
    <div className="pf-list">
      <section className="pf-sec">
        <div className="pf-sec-h">
          <h3>Tasks</h3>
          <HaloToggleGroup id="pf-filter" label="Which tasks" value={filter} onChange={onFilter} options={[{ id: 'open', label: 'Open', n: open.length }, { id: 'done', label: 'Done', n: done.length }]} />
        </div>
        <div className="pf-sum"><Track value={data.done} max={data.total} /><p className="pf-mono"><b>{data.pct}%</b>{data.late > 0 && <span className="is-bad">{data.late} late</span>}</p></div>
        {rows.length ? (
          <ul className="pf-rows">
            {rows.map(t => (
              <li key={t.id} className={sel === 't:' + t.id ? 'is-open' : undefined} data-pf-row={t.id}>
                <div className="pf-row">
                  <Check t={t} />
                  <button type="button" className="pf-row-t" aria-expanded={sel === 't:' + t.id} onClick={() => toggle('t:' + t.id)}>
                    <span>{t.title}</span>
                    <small className="pf-mono">{t.ownerName && <span>{short(t.ownerName)}</span>}{t.dueText && <span className={t.late ? 'is-bad' : undefined}>{t.dueText}</span>}{t.steps.total > 0 && <span>{t.steps.done}/{t.steps.total}</span>}</small>
                  </button>
                  <StatusTag t={t} />
                </div>
                {sel === 't:' + t.id && <Inspector inline n={{ id: 't:' + t.id, kind: 'task', task: t }} data={data} onSel={onSel} />}
              </li>
            ))}
          </ul>
        ) : <p className="pf-quiet">{filter === 'done' ? 'Nothing finished yet.' : data.total ? 'Everything in this project is done.' : 'No tasks in this project yet. Add one here, or pick this project on any task.'}</p>}
      </section>
      <section className="pf-sec">
        <div className="pf-sec-h"><h3>Team</h3>{data.canEdit && <button type="button" className="pf-reset" onClick={() => act().edit(data.id)}>Change</button>}</div>
        <ul className="pf-rows is-plain">
          {data.team.map(p => (
            <li key={p.uid}><div className="pf-row"><span className="pf-row-t"><span>{p.name}</span><small>{p.role}</small></span><p className="pf-mono is-end">{p.open > 0 ? <span>{p.open} open</span> : <span>Clear</span>}{p.late > 0 && <span className="is-bad">{p.late} late</span>}</p></div></li>
          ))}
        </ul>
      </section>
      <section className="pf-sec">
        <div className="pf-sec-h"><h3>Notes</h3></div>
        {data.updates.length ? (
          <ul className="pf-rows is-plain">
            {data.updates.slice(0, 6).map(u => (
              <li key={u.id}><button type="button" className="pf-row is-btn" onClick={() => act().open(u.task)}><span className="pf-row-t"><span>{u.text}</span><small>{u.title}</small></span><p className="pf-mono is-end"><span>{u.when}</span></p></button></li>
            ))}
          </ul>
        ) : <p className="pf-quiet">Nothing new on this project in the last two weeks.</p>}
      </section>
    </div>
  );
}
