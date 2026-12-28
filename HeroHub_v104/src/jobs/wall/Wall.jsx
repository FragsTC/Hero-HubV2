// The Jobs page's Wall view (all trucks, 900px and wider): one clipboard per truck on the shop wall. Click one to take it
// down, click a stop to turn to its work order, check a stop off. js/smjobs.js owns the page and hands over plain boards
// (wallHtml); a stop's details come from hqSm.jobView. A stop is done when ServiceMinder says so or someone checked it here.
// The wall, board and clip are Blender renders; the paper and everything on it is real text.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Rich } from '../JobSheet.jsx';
import { checks, loadChecks, setCheck } from './checks.js';
import board from './board.webp';
import clip from './clip.webp';
import wall from './wall.webp';
import './wall.css';

const INK = { truck: ['#2f9fe0', '#f0a020', '#22b494', '#f0675a', '#8fbf26', '#3b6fb6'], est: '#8799aa', cal: '#8799aa', none: '#c9483b' };
const TILT = [0.7, -0.5, 0.4, -0.8, 0.6, -0.3], EASE = [0.22, 1, 0.36, 1];
const live = b => b.jobs.filter(j => !j.canceled);
const names = a => (a.length > 3 ? a.slice(0, 2).join(', ') + ' and ' + (a.length - 2) + ' more' : a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a.join(''));
const crewLine = b => (b.kind === 'est' ? (b.crew.length ? names(b.crew) : 'On-site quotes') : b.kind === 'none' ? 'Put these on a truck in ServiceMinder' : b.crew.length ? names(b.crew) : b.kind === 'cal' ? '' : 'No tech assigned');
// A truck keeps its colour from day to day: Truck 1 is always blue.
const color = (b, i) => (b.kind === 'truck' ? INK.truck[((parseInt((/\d+/.exec(b.name) || [i + 1])[0], 10) || 1) - 1) % INK.truck.length] : INK[b.kind]);

const Tick = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14c2 1 4 4 5 6C10 13 15 6 22 2" /></svg>;
function Shell({ children }) {
  return <><img src={board} alt="" draggable="false" /><span className="jw-paper">{children}</span><img className="jw-metal" src={clip} alt="" draggable="false" /></>;
}
function rowClass(j, w, isDone) {
  if (j.canceled) return 'is-cancel';
  if (isDone(j)) return 'is-done';
  return j.onsite || (w.nowMin >= j.s && w.nowMin < j.e) ? 'is-now' : '';
}
function Head({ b, isDone }) {
  const L = live(b), n = L.filter(isDone).length;
  return (
    <>
      <span className="jw-hd"><i /><b data-no-tc>{b.name}</b><span>{n} of {L.length} done</span></span>
      <span className="jw-crew" data-no-tc>{crewLine(b)}</span>
    </>
  );
}
function Stop({ j }) {
  const under = [j.canceled ? 'Canceled' : '', j.what, j.city].filter(Boolean).join(', ');
  return (
    <>
      <time>{j.time}</time>
      <span className="jw-who" data-no-tc><span className="jw-nm"><u>{j.name}</u></span><small>{j.looks.length > 0 && <em>{j.looks.join(', ')}. </em>}{under}</small></span>
    </>
  );
}

const FIT = 6;   // stops that fit on a hanging sheet
function Hanging({ b, i, w, isDone, away, onTake, hook }) {
  const calm = useReducedMotion(), more = b.jobs.length - FIT, rest = more > 0 ? b.jobs.slice(0, FIT - 1) : b.jobs, L = live(b);
  const swing = calm ? {} : { initial: { rotate: -4, y: -26, opacity: 0 }, animate: { rotate: [-4, 2.4, -1.5, 0.9, TILT[i % 6]], y: 0, opacity: 1 }, transition: { rotate: { duration: 0.95, delay: i * 0.06, ease: 'easeOut' }, y: { duration: 0.3, delay: i * 0.06 }, opacity: { duration: 0.2, delay: i * 0.06 } } };
  return (
    <div className="jw-hook">
      <m.button type="button" ref={el => hook(b.key, el)} className="jw-cb is-hung" data-jw={b.key} style={{ '--c': color(b, i), rotate: TILT[i % 6], visibility: away ? 'hidden' : 'visible' }}
        {...swing} whileHover={calm ? undefined : { rotate: [null, 1.5, -1, 0.6, TILT[i % 6]], transition: { duration: 1.2, ease: 'easeOut' } }}
        onClick={() => onTake(b.key)} aria-label={'Open ' + b.name + ', ' + L.filter(isDone).length + ' of ' + L.length + ' done'}>
        <Shell>
          <span className="jw-sheet">
            <Head b={b} isDone={isDone} />
            <span className="jw-list">{rest.map(j => <span className={'jw-li ' + rowClass(j, w, isDone)} key={j.id}><Stop j={j} />{!j.canceled && <span className="jw-box"><Tick /></span>}</span>)}
              {more > 0 && <span className="jw-more">and {b.jobs.length - FIT + 1} more</span>}</span>
          </span>
        </Shell>
      </m.button>
    </div>
  );
}

function List({ b, w, isDone, canCheck, onOpen, onCheck }) {
  return (
    <>
      <Head b={b} isDone={isDone} />
      <div className="jw-list">{b.jobs.map(j => {
        const on = isDone(j), lock = !canCheck || j.done;
        return (
          <div className={'jw-li ' + rowClass(j, w, isDone)} key={j.id} data-jw-stop={j.id}>
            <button type="button" className="jw-go" onClick={() => onOpen(j.id)}><Stop j={j} /></button>
            {!j.canceled && <button type="button" className="jw-tick" role="checkbox" aria-checked={on} disabled={lock} title={j.done ? 'Completed in ServiceMinder' : undefined} aria-label={j.name + ' done'} onClick={() => onCheck(j, !on)}><span className="jw-box"><Tick /></span></button>}
          </div>
        );
      })}</div>
      {b.money && <div className="jw-ft"><span>Booked <b>{b.money}</b></span></div>}
    </>
  );
}

const short = t => t.length <= 90 && t.indexOf('\n') < 0;
function Notes({ title, items }) {
  if (!items.length) return null;
  return items.length === 1 && short(items[0]) ? <p className="jw-hand"><Rich text={items[0]} /></p>
    : <div className="jw-notes"><h4>{title}</h4>{items.map((x, n) => <p key={n}><Rich text={x} /></p>)}</div>;
}
function Order({ b, id, w, isDone, canCheck, onList, onOpen, onCheck }) {
  const j = b.jobs.find(x => x.id === id), v = window.hqSm && window.hqSm.jobView(id);
  if (!j || !v) return null;
  const at = b.jobs.indexOf(j), next = b.jobs[at + 1], on = isDone(j);
  return (
    <>
      <button type="button" className="jw-back" onClick={onList}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>{b.name}, stop {at + 1} of {b.jobs.length}</button>
      <div className="jw-body" data-jw-order={id} tabIndex={-1}>
        <h3 data-no-tc>{v.name}</h3>
        <p className="jw-when">{v.when}{v.cary ? ', Cary' : ''}</p>
        {v.addr && <p data-no-tc>{v.addr}</p>}
        {(v.canceled || v.looks.length > 0) && !j.est && <p className="jw-flag">{[v.canceled ? 'Canceled' : ''].concat(v.looks).filter(Boolean).join(', ')}</p>}
        <dl>
          {v.lines.map((l, n) => <div key={n}><dt>{l.name}{l.desc && <small><Rich text={l.desc} /></small>}{l.notes && <small><Rich text={l.notes} /></small>}</dt><dd>{l.price}</dd></div>)}
          {v.total && !j.est && <div className="is-total"><dt>Total</dt><dd>{v.total}</dd></div>}
        </dl>
        <Notes title="Customer notes" items={v.custNotes ? [v.custNotes] : []} />
        <Notes title="Internal notes" items={v.intNotes} />
        {v.crew.length > 0 && <p className="jw-on" data-no-tc>On the job: {v.crew.join(', ')}</p>}
      </div>
      <div className="jw-ft is-acts">
        {!j.canceled && (j.done ? <span className="jw-sm">Completed in ServiceMinder</span> : canCheck && <button type="button" className="jw-bt is-main" onClick={() => onCheck(j, !on, true)}>{on ? 'Not done yet' : 'Mark done'}</button>)}
        {v.map && <a className="jw-bt" href={v.map} target="_blank" rel="noopener">Map</a>}
        {v.tel && <a className="jw-bt" href={'tel:' + v.tel}>Call</a>}
        {next && <button type="button" className="jw-bt" onClick={() => onOpen(next.id)}>Next stop</button>}
      </div>
    </>
  );
}

// The paper turns over the clip: going on, the top sheet lifts away from the one under it; going back, it comes down again.
const PAGE = {
  from: d => (d < 0 ? { rotateX: 96, zIndex: 3 } : { rotateX: 0, zIndex: 1 }),
  on: d => ({ rotateX: 0, zIndex: d < 0 ? 3 : 1, transition: { duration: 0.38, ease: EASE, zIndex: { duration: 0 } } }),
  to: d => (d < 0 ? { rotateX: 0.01, zIndex: 1, transition: { duration: 0.38, zIndex: { duration: 0 } } } : { rotateX: 96, zIndex: 3, transition: { duration: 0.38, ease: [0.4, 0, 0.3, 1], zIndex: { duration: 0 } } })
};

// The size and place of a taken-down clipboard, and the move there from its hook.
function place() {
  const h = Math.min(1040, innerHeight * 1.08), width = Math.min(h * 1140 / 1720, innerWidth * 0.96), height = width * 1720 / 1140;
  return { width, height, left: (innerWidth - width) / 2, top: Math.max((innerHeight - height) / 2 + height * 0.015, -height * 0.02) };
}
function hookMove(el, tilt) {
  const p = place(), a = el && el.parentElement.getBoundingClientRect();
  if (!a || !a.width) return { opacity: 0, y: 24 };
  return { x: a.left + a.width / 2 - p.left - p.width / 2, y: a.top + a.height / 2 - p.top - p.height / 2, scale: a.width / p.width, rotate: tilt };
}

function Down({ b, i, el, w, isDone, canCheck, onCheck, onGone, err }) {
  const dlg = useRef(null), [open, setOpen] = useState(true), [page, setPage] = useState({ id: '', d: 1 }), [box, setBox] = useState(place), calm = useReducedMotion();
  const timer = useRef(0), first = useRef(true);
  const go = (id, d) => { clearTimeout(timer.current); setPage({ id, d }); };
  const shown = page.id && b.jobs.some(j => j.id === page.id) ? page.id : '';
  const back = () => { if (shown) go('', -1); else setOpen(false); };
  useLayoutEffect(() => { const d = dlg.current; if (d && !d.open) { d.showModal(); d.querySelector('.jw-hang').focus({ preventScroll: true }); } return () => clearTimeout(timer.current); }, []);
  useEffect(() => { const r = () => setBox(place()); addEventListener('resize', r); return () => removeEventListener('resize', r); }, []);
  // A new page takes the keyboard with it: the stop's details, or the clipboard when it comes back to the list.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = shown ? dlg.current.querySelector('[data-jw-order="' + shown + '"]') : dlg.current.querySelector('.jw-hang');
    if (t) t.focus({ preventScroll: true });
  }, [shown]);
  const check = (j, on, fromOrder) => { onCheck(j, on); if (on && fromOrder) { clearTimeout(timer.current); timer.current = setTimeout(() => go('', -1), 250); } };
  const from = calm ? { opacity: 0 } : hookMove(el, TILT[i % 6]);
  // In <body>, not on the wall: a redraw moves the wall to a new slot, and a moved dialog stops being modal.
  return createPortal(
    <dialog ref={dlg} className="jw-dlg" aria-label={b.name + ' clipboard'} onCancel={e => { e.preventDefault(); back(); }} onClose={onGone}
      onClick={e => { if (e.target === dlg.current || e.target.classList.contains('jw-scrim')) setOpen(false); }}>
      <AnimatePresence onExitComplete={() => { const d = dlg.current; if (d && d.open) d.close(); else onGone(); }}>
        {open && <m.div key="scrim" className="jw-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />}
        {open && (
          <m.div key="cb" className="jw-cb is-down" style={{ '--c': color(b, i), ...box }} initial={from} animate={{ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }} exit={calm ? { opacity: 0 } : { ...hookMove(el, TILT[i % 6]), transition: { duration: 0.3, ease: [0.5, 0, 0.3, 1] } }} transition={{ duration: 0.42, ease: EASE }}>
            <Shell>
              <AnimatePresence initial={false} custom={page.d}>
                <m.div key={shown || 'list'} className={'jw-sheet' + (shown ? ' is-order' : '')} custom={page.d} variants={PAGE} initial="from" animate="on" exit="to">
                  {shown ? <Order b={b} id={shown} w={w} isDone={isDone} canCheck={canCheck} onList={() => go('', -1)} onOpen={id => go(id, 1)} onCheck={check} />
                    : <List b={b} w={w} isDone={isDone} canCheck={canCheck} onOpen={id => go(id, 1)} onCheck={check} />}
                </m.div>
              </AnimatePresence>
            </Shell>
          </m.div>
        )}
      </AnimatePresence>
      <button type="button" className="jw-hang" onClick={() => setOpen(false)}>Hang it back up</button>
      {err && <p className="jw-err" role="alert">{err}</p>}
    </dialog>,
    document.body
  );
}

export function Wall({ data: w }) {
  const c = useSyncExternalStore(checks.subscribe, checks.get), hooks = useRef({}), [down, setDown] = useState('');
  const ids = w.boards.flatMap(b => b.jobs.map(j => j.id)).join();
  useEffect(() => { loadChecks(ids ? ids.split(',').filter(x => /^\d+$/.test(x)) : []); }, [w]);
  const isDone = j => !j.canceled && (j.done || !!c.ids[j.id]);
  const all = w.boards.flatMap(live), n = all.filter(isDone).length;
  // The page's own summary line carries the count (js/smjobs.js leaves the slot).
  useLayoutEffect(() => { const s = document.querySelector('#smjobs-root [data-sj-done]'); if (s) s.textContent = all.length ? n + ' of ' + all.length + ' stops done' : ''; });
  const at = w.boards.findIndex(b => b.key === down), b = w.boards[at];
  useEffect(() => { if (down && at < 0) setDown(''); }, [down, at]);
  const gone = () => { const el = hooks.current[down]; setDown(''); if (el) { el.style.visibility = 'visible'; el.focus({ preventScroll: true }); } };
  return (
    <div className="jw" data-n={Math.min(w.boards.length, 5)} style={{ backgroundImage: 'url(' + wall + ')' }}>
      {w.boards.length ? w.boards.map((x, i) => <Hanging key={w.day + x.key} b={x} i={i} w={w} isDone={isDone} away={down === x.key} onTake={setDown} hook={(k, el) => { hooks.current[k] = el; }} />)
        : <div className="jw-hook"><div className="jw-cb" style={{ transform: 'rotate(.5deg)' }}><Shell><span className="jw-sheet"><span className="jw-none">Nothing booked<br />for {w.title}</span></span></Shell></div></div>}
      {b && <Down key={down} b={b} i={at} el={hooks.current[down]} w={w} isDone={isDone} canCheck={c.on && w.started} err={c.err} onCheck={(j, on) => setCheck(j.id, on)} onGone={gone} />}
    </div>
  );
}
