// Task rows: the phone list row (.ws-row) and the desktop table row (.ws-trow). On phones a row can be swiped:
// right past 80px finishes it (or clears a "New for you" row), left past 80px opens Change date. The swipe is a Motion
// drag on x only, so the page still scrolls up and down.
import React, { useRef } from 'react';
import * as m from 'motion/react-m';
import { CheckBtn, StBadge, Av, Icon } from './parts.jsx';
import { W, snack } from './store.js';

const LIM = 80;
const rowExit = { opacity: 0, x: 24, transition: { duration: 0.15 } };

function useSwipe({ on, ro, isNew, onRight, onLeft }) {
  const moved = useRef(false);
  if (!on) return { props: {}, moved };
  return {
    moved,
    props: {
      drag: 'x', dragDirectionLock: true, dragSnapToOrigin: true, dragMomentum: false,
      dragConstraints: { left: 0, right: 0 }, dragElastic: ro ? 0.05 : { left: isNew ? 0.05 : 0.6, right: 0.6 },
      onDragStart: () => { moved.current = true; },
      onDragEnd: (e, info) => {
        setTimeout(() => { moved.current = false; }, 60);
        const dx = info.offset.x;
        if (ro) { if (Math.abs(dx) > LIM) onRight && onRight(true); return; }
        if (dx > LIM) onRight && onRight(false);
        else if (dx < -LIM && !isNew) onLeft && onLeft();
      }
    }
  };
}

// act: { done(id), open(id), status(id), date(id) }
export function Row({ t, o = {}, act, phone }) {
  const h = W().h, ro = !h.canEdit(t);
  const sw = useSwipe({
    on: phone && !t.done, ro,
    onRight: (isRo) => { if (isRo) { snack(h.readOnlyWhy(t)); return; } act.done(t.id); },
    onLeft: () => act.date(t.id)
  });
  const guard = fn => e => { if (sw.moved.current) { e.preventDefault(); return; } fn(e); };
  const dl = o.noDue ? '' : h.dueLabel(t);
  const meta = [dl, o.noProject ? '' : t.project, o.owner ? h.firstName(t.ownerUid, t.ownerName) : ''].filter(Boolean);
  return (
    <m.li className={'ws-row' + (t.done ? ' is-done' : '') + (ro ? ' is-ro' : '')} data-ws-row={t.id} title={ro ? h.readOnlyWhy(t) : undefined}
      exit={rowExit} {...sw.props}>
      <CheckBtn t={t} onDone={act.done} />
      <div className="ws-row-main">
        <button type="button" className="ws-row-go" data-ws-open={t.id} onClick={guard(() => act.open(t.id))}><span className="ws-row-t">{t.title}</span></button>
        <span className="ws-row-m">
          <StBadge t={t} onPick={id => { if (!sw.moved.current) act.status(id); }} />
          {meta.map((x, i) => <span key={i} className={i === 0 && dl && x === dl ? 'ws-due-l' + (t.bucket === 'late' ? ' ws-late' : '') : undefined}>{x}</span>)}
          {t.steps.total ? <span>{t.steps.done + '/' + t.steps.total}</span> : null}
        </span>
      </div>
      {t.pri <= 1 ? <span className={'ws-pri ws-pri-' + t.pri}>{t.priName}</span> : null}
    </m.li>
  );
}

// A "New for you" row: what changed and when. Swipe right (or the x) clears it.
export function NewRow({ n, act, phone }) {
  const t = n.task, h = W().h;
  const sw = useSwipe({ on: phone, isNew: true, onRight: () => act.clear([t.id]) });
  const guard = fn => e => { if (sw.moved.current) { e.preventDefault(); return; } fn(e); };
  return (
    <m.li className="ws-row ws-nrow" data-ws-nrow={t.id} exit={rowExit} {...sw.props}>
      <span className="ws-dot" aria-hidden="true" />
      <button type="button" className="ws-row-main" data-ws-open={t.id} onClick={guard(() => act.open(t.id))}>
        <span className="ws-row-t">{t.title}</span>
        <span className="ws-row-m"><span>{n.why}</span><span>{h.ago(n.at)}</span></span>
      </button>
      <button type="button" className="ws-x" data-ws-clear={t.id} aria-label={'Clear ' + t.title} onClick={() => act.clear([t.id])}><Icon name="x" size={16} /></button>
    </m.li>
  );
}

// Desktop Tasks table row.
export function TRow({ t, act }) {
  const h = W().h, ro = !h.canEdit(t);
  return (
    <m.div className={'ws-trow' + (ro ? ' is-ro' : '') + (t.done ? ' is-done' : '')} role="row" data-ws-row={t.id} title={ro ? h.readOnlyWhy(t) : undefined} exit={rowExit}>
      <span role="cell"><CheckBtn t={t} onDone={act.done} /></span>
      <span role="cell" className="ws-tc-t">
        <button type="button" className="ws-row-main" data-ws-open={t.id} onClick={() => act.open(t.id)}><span className="ws-row-t">{t.title}</span></button>
        {!ro && !t.done ? <button type="button" className="ws-hov" data-ws-resched={t.id} onClick={() => act.date(t.id)}>Change date</button> : null}
      </span>
      <span role="cell" className="ws-tc-st">{t.done ? null : <StBadge t={t} onPick={act.status} />}</span>
      <span role="cell" className={t.bucket === 'late' && !t.done ? 'ws-late' : undefined}>{t.done ? 'Done' : h.dueLabel(t)}</span>
      <span role="cell">{t.priName ? <span className={'ws-pri ws-pri-' + t.pri}>{t.priName}</span> : null}</span>
      <span role="cell" className="ws-muted">{t.project}</span>
      <span role="cell" className="ws-own"><Av uid={t.ownerUid} name={t.ownerName} /><span>{h.firstName(t.ownerUid, t.ownerName)}</span></span>
    </m.div>
  );
}
