// Small parts the Workspace draws with. They wear the class names js/workspace.js used (css/workspace.css), so the
// page looks the same, the Christmas theme still applies, and only Motion moves anything (transform and opacity).
import React from 'react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { W, okColor } from './store.js';

export { Icon, SPRING };

// The segmented switch (.hq-seg). Its sliding thumb is a Motion span in place of the CSS ::before.
export function Seg({ items, cur, onPick, label, attr }) {
  const i = Math.max(0, items.map(x => x[0]).indexOf(cur));
  return (
    <div className="hq-seg ws-seg rb-seg" role="tablist" aria-label={label} style={{ '--n': items.length, '--i': i }}>
      <m.span className="rb-thumb" aria-hidden="true" initial={false} animate={{ x: (i * 100) + '%' }} transition={SPRING} style={{ width: 'calc((100% - 6px) / ' + items.length + ')' }} />
      {items.map(x => (
        <button key={x[0]} type="button" role="tab" {...{ [attr]: x[0] }} aria-selected={x[0] === cur} aria-pressed={x[0] === cur} onClick={() => onPick(x[0])}>{x[1]}</button>
      ))}
    </div>
  );
}

const TICK = <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.6L11 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

// The round tick that finishes a task. Read-only tasks keep it, with the reason.
export function CheckBtn({ t, onDone, cls }) {
  const h = W().h;
  if (t.done) return <m.span className="ws-chk is-on" aria-hidden="true" initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={SPRING}>{TICK}</m.span>;
  const why = !h.hasDone(t) ? 'This board has no Done status' : !h.canEdit(t) ? h.readOnlyWhy(t) : '';
  return (
    <m.button type="button" className={'ws-chk' + (cls ? ' ' + cls : '')} data-ws-done={t.id} whileTap={{ scale: 0.88 }}
      aria-disabled={why ? 'true' : undefined} title={why || undefined} aria-label={why || 'Mark ' + t.title + ' done'}
      onClick={e => { e.preventDefault(); e.stopPropagation(); onDone(t.id); }}>{TICK}</m.button>
  );
}

// Status in the board's own colour: a dot and the word. A button for tasks I can change.
export function StBadge({ t, onPick }) {
  if (!t.hasStatus || t.done) return null;
  const s = t.status, name = s ? s.name : 'No status', col = s ? okColor(s.color) : '';
  const cls = 'ws-st' + (t.stuck ? ' is-stuck' : '') + (s ? '' : ' is-none');
  const inner = <><i aria-hidden="true" style={col ? { background: col } : undefined} />{name}</>;
  return W().h.canEdit(t)
    ? <button type="button" className={cls} data-ws-status={t.id} aria-label={'Status: ' + name + '. Change status'} onClick={e => { e.stopPropagation(); onPick(t.id); }}>{inner}</button>
    : <span className={cls}>{inner}</span>;
}
export function StDot({ t }) {
  if (!t.hasStatus || t.done || !t.status) return null;
  const c = okColor(t.status.color);
  return <span className={'ws-st' + (t.stuck ? ' is-stuck' : '')}><i aria-hidden="true" style={c ? { background: c } : undefined} /><span className="ws-st-n">{t.status.name}</span></span>;
}

export function Av({ uid, name }) {
  const h = W().h;
  return <span className="ws-av" title={h.nameOf(uid, name)} aria-hidden="true">{h.initials(uid, name)}</span>;
}
export function Avs({ uids, n = 4 }) {
  const h = W().h;
  return (
    <span className="ws-avs">
      {uids.slice(0, n).map(u => <span key={u} className="ws-av" title={h.nameOf(u)}>{h.initials(u)}</span>)}
      {uids.length > n ? <span className="ws-av ws-av-more">+{uids.length - n}</span> : null}
    </span>
  );
}

// Done / on track / late in one bar. Each part grows from the left (scaleX), once.
export function SBar({ p }) {
  if (!p.total) return <span className="ws-sbar is-empty" role="img" aria-label="No tasks yet" />;
  const w = n => (n * 100 / p.total).toFixed(2) + '%';
  return (
    <m.span className="ws-sbar rb-grow" role="img" aria-label={p.done + ' done, ' + p.onTrack + ' on track, ' + p.late + ' late'}
      initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={SPRING} style={{ transformOrigin: 'left center' }}>
      {p.done ? <i className="ws-seg-done" style={{ width: w(p.done) }} /> : null}
      {p.onTrack ? <i className="ws-seg-on" style={{ width: w(p.onTrack) }} /> : null}
      {p.late ? <i className="ws-seg-late" style={{ width: w(p.late) }} /> : null}
    </m.span>
  );
}

// The ring on desktop Today: done, on track and late around one circle; it turns into place once.
export function Ring({ done, onTrack, late }) {
  const tot = done + onTrack + late, R = 52, C = 2 * Math.PI * R, gap = tot > 1 ? 3 : 0;
  let off = 0;
  const segs = [[done, 'ws-seg-done'], [onTrack, 'ws-seg-on'], [late, 'ws-seg-late']].filter(x => x[0] > 0).map(x => {
    const len = Math.max(0, C * x[0] / tot - gap);
    const el = <circle key={x[1]} className={x[1]} r={R} cx="64" cy="64" strokeDasharray={len.toFixed(2) + ' ' + (C - len).toFixed(2)} strokeDashoffset={(-off).toFixed(2)} />;
    off += C * x[0] / tot; return el;
  });
  const pct = tot ? Math.round(done * 100 / tot) : 0;
  return (
    <div className="ws-ring" role="img" aria-label={pct + '% done across open projects: ' + done + ' done, ' + onTrack + ' on track, ' + late + ' late'}>
      <m.svg viewBox="0 0 128 128" aria-hidden="true" initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} transition={SPRING}>
        <circle className="ws-seg-bg" r={R} cx="64" cy="64" />
        <g transform="rotate(-90 64 64)">{segs}</g>
      </m.svg>
      <div className="ws-ring-c"><b>{pct}%</b><span>done</span></div>
    </div>
  );
}

// Cards come up once when the page opens; later redraws don't replay it.
export const cardIn = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: SPRING };
