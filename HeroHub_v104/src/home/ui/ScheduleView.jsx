// ScheduleView: one time grid for anything with a start and an end. The Team calendar and the Jobs calendar are both
// this component with different data.
//
//   <ScheduleView id="sched" label="Dec 14 – 18" note="6 events"
//     view="week" views={[{ id: 'week', label: 'Week' }, { id: 'day', label: 'Day' }]} onView={setView}
//     atHome onToday={...} onStep={n => ...} stepName="Week"
//     cols={[{ key, small: 'Mon', big: '14', now: true, top: [item], items: [item] }]}
//     detail={item => ({ when, stats: [[label, value]], rows: [[label, value]], note, actions: [{ label, run, href }] })} />
//
// An item is { id, s, e, title, sub, chip, color, tone }: s and e are minutes after midnight (a `top` item has
// neither), color is the accent, tone is '' | 'dashed' (tentative: estimates, asked-for time off) | 'done'.
// The columns are whatever the caller says they are: days for a week, crews for one day of jobs.
// Nothing here moves on its own; the popover and the week swap animate opacity and transform only.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, Pills, SPRING } from './index.jsx';

const clock = n => { const h = Math.floor(n / 60), mm = n % 60; return (h % 12 || 12) + (mm ? ':' + String(mm).padStart(2, '0') : ''); };
const ap = n => (n >= 720 ? 'PM' : 'AM');
export function spanText(s, e) { return ap(s) === ap(e) ? clock(s) + ' \u2013 ' + clock(e) + ' ' + ap(e) : clock(s) + ' ' + ap(s) + ' \u2013 ' + clock(e) + ' ' + ap(e); }
export function lengthText(mins) { const h = Math.floor(mins / 60), r = mins % 60; return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : ''); }

// The card's own width, so the caller can pick week or day without guessing from the window.
// The element is a state, not a ref: a card that draws nothing until its data arrives is still measured when it does.
export function useWidth() {
  const [el, setEl] = useState(null), [w, setW] = useState(0);
  useEffect(() => {
    if (!el || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(es => setW(Math.round(es[0].contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

// Side-by-side lanes for blocks that overlap: each run of overlapping blocks shares the column's width evenly.
function lanes(items) {
  const list = items.slice().sort((a, b) => a.s - b.s || b.e - a.e), out = [];
  let run = [], end = -1;
  const flush = () => { const n = run.reduce((a, r) => Math.max(a, r.lane + 1), 0); run.forEach(r => out.push(Object.assign(r, { of: n }))); run = []; };
  list.forEach(i => {
    if (run.length && i.s >= end) flush();
    const used = run.filter(r => r.i.e > i.s).map(r => r.lane);
    let lane = 0; while (used.indexOf(lane) >= 0) lane++;
    run.push({ i, lane }); end = Math.max(end, i.e);
  });
  flush();
  return out;
}

function Popover({ item, info, at, root, onClose }) {
  const ref = useRef(null), [pos, setPos] = useState(null);
  // Beside the block when there is room, over it when there is not; always inside the card.
  useLayoutEffect(() => {
    const el = ref.current, box = root.current; if (!el || !box) return;
    const W = box.clientWidth, H = box.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
    let left = at.right + 8; if (left + w > W - 4) left = at.left - w - 8; if (left < 4) left = Math.max(4, Math.min(W - w - 4, at.left + 12));
    const top = Math.max(4, Math.min(H - h - 4, at.top - 8));
    setPos({ left, top });
  }, [item.id, at.left, at.top]);
  useEffect(() => {
    const key = e => { if (e.key === 'Escape') onClose(); };
    const out = e => { if (ref.current && !ref.current.contains(e.target) && !(e.target.closest && e.target.closest('[data-rh-ev], .sa-dialog, .hq-confirm, [role="dialog"]'))) onClose(); };
    document.addEventListener('keydown', key); document.addEventListener('pointerdown', out);
    if (ref.current) ref.current.focus({ preventScroll: true });
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', out); };
  }, [item.id]);
  return (
    <m.div ref={ref} className="rh-sv-pop" role="dialog" aria-label={item.title} tabIndex={-1} data-rh-detail
      style={{ '--ev': item.color, left: pos ? pos.left : 0, top: pos ? pos.top : 0, visibility: pos ? 'visible' : 'hidden' }}
      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1, transition: SPRING }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.08 } }}>
      <header>
        <div><b>{item.title}</b>{info.when && <small>{info.when}</small>}</div>
        <button type="button" className="rh-mini" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
      </header>
      {info.stats && info.stats.length > 0 && (
        <dl className="rh-sv-stats">{info.stats.map(s => <div key={s[0]}><dt>{s[0]}</dt><dd>{s[2] && <i style={{ background: s[2] }} />}{s[1]}</dd></div>)}</dl>
      )}
      {info.rows && info.rows.length > 0 && <dl className="rh-sv-rows">{info.rows.map(r => <div key={r[0]}><dt>{r[0]}</dt><dd>{r[1]}</dd></div>)}</dl>}
      {info.note && <p>{info.note}</p>}
      {info.extra}
      {info.actions && info.actions.length > 0 && (
        <footer>{info.actions.map((a, n) => a.href
          ? <a key={a.label} className="rh-btn is-ghost" href={a.href} target="_blank" rel="noopener"><span>{a.label}</span></a>
          : <Button key={a.label} kind={a.kind || (n === info.actions.length - 1 ? 'primary' : 'ghost')} onClick={a.run}>{a.label}</Button>)}</footer>
      )}
    </m.div>
  );
}

const swap = {
  enter: dir => ({ opacity: 0, x: dir * 20 }),
  center: { opacity: 1, x: 0, transition: SPRING },
  exit: dir => ({ opacity: 0, x: dir * -20, transition: { duration: 0.08 } })
};

// `fit`: the hours stretch or shrink so the grid ends at the bottom of the window, leaving `fit` px under it for what
// follows (a legend, the page's padding). It follows the window as it is resized. Hours never get shorter than FIT_MIN;
// past that the page scrolls. Positions come from offsetTop, so a page still sliding in doesn't throw them off.
const FIT_MIN = 40;
const pageTop = el => { let y = 0; for (let e = el; e; e = e.offsetParent) y += e.offsetTop; return y; };
function useRoom(fit) {
  const el = useRef(null), [room, setRoom] = useState(0);
  const measure = () => { if (fit && el.current && el.current.offsetParent) setRoom(Math.max(0, window.innerHeight - pageTop(el.current) - fit)); };
  const now = useRef(measure); now.current = measure;
  const at = useRef(node => { if (node) { el.current = node; now.current(); } });
  useLayoutEffect(measure);
  useEffect(() => {
    if (!fit) return undefined;
    const on = () => now.current();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(on) : null;
    if (ro) ro.observe(document.body);
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); if (ro) ro.disconnect(); };
  }, [fit]);
  return [at.current, room];
}

export function ScheduleView({ id, label, note, view, views, onView, atHome, onToday, onStep, stepName = 'Week', todayName, cols, detail, loading, hour: hourPx = 46, swapKey, tabs, nowMin, actions, body, onSlot, slotName, bare, onPick, fit = 0 }) {
  const root = useRef(null), dir = useRef(1);
  const [open, setOpen] = useState(null);
  // A tap on empty time (pages that can add things) leaves a faint tile there; tapping the tile is the add.
  const [slot, setSlot] = useState(null);
  useEffect(() => { setOpen(null); setSlot(null); }, [swapKey, view]);
  const all = useMemo(() => cols.reduce((a, c) => a.concat(c.items), []), [cols]);
  // Working hours by default, stretched to whole hours around anything earlier or later.
  const from = Math.max(5, Math.min(8, Math.floor(all.reduce((a, i) => Math.min(a, i.s), 480) / 60)));
  const to = Math.min(22, Math.max(17, Math.ceil(all.reduce((a, i) => Math.max(a, i.e), 1020) / 60)));
  const hours = []; for (let h = from; h < to; h++) hours.push(h);
  const [fitRef, room] = useRoom(fit);
  const hour = fit && room ? Math.max(FIT_MIN, Math.floor(room / hours.length)) : hourPx;
  const y = min => ((Math.max(from * 60, Math.min(to * 60, min)) - from * 60) / 60) * hour;
  const anyTop = cols.some(c => c.top && c.top.length);
  const picked = open && all.concat(cols.reduce((a, c) => a.concat(c.top || []), [])).filter(i => i.id === open.id)[0];
  const step = n => { dir.current = n; onStep(n); };
  const pick = (i, e) => {
    setSlot(null);
    if (onPick) { onPick(i); return; }
    if (open && open.id === i.id) { setOpen(null); return; }
    const b = e.currentTarget.getBoundingClientRect(), r = root.current.getBoundingClientRect();
    setOpen({ id: i.id, at: { left: b.left - r.left, right: b.right - r.left, top: b.top - r.top } });
  };
  const empty = (c, e) => {
    if (!onSlot || e.target !== e.currentTarget) return;
    setOpen(null);
    const r = e.currentTarget.getBoundingClientRect();
    const min = from * 60 + Math.floor((e.clientY - r.top) / (hour / 2)) * 30;
    setSlot({ col: c.key, min: Math.max(from * 60, Math.min(min, to * 60 - 60)) });
  };
  return (
    <div ref={root} className={'rh-sv is-' + view} data-rh-sv={id}>
      {!bare && <div className="rh-sv-bar">
        {views && views.length > 1 && <Pills id={'sv-view-' + id} label="View" value={view} onChange={onView} options={views} />}
        <b className="rh-sv-label">{label}</b>{note && <small>{note}</small>}
        <span className="rh-sv-nav">
          {!atHome && <button type="button" className="rh-sv-today" onClick={() => { dir.current = -1; onToday(); }}>{todayName || 'Today'}</button>}
          <button type="button" className="rh-mini" onClick={() => step(-1)} aria-label={stepName + ' before'}><Icon name="chevron-left" size={18} /></button>
          <button type="button" className="rh-mini" onClick={() => step(1)} aria-label={stepName + ' after'}><Icon name="chevron-right" size={18} /></button>
          {actions}
        </span>
      </div>}
      {tabs}
      <AnimatePresence mode="wait" initial={false} custom={dir.current}>
        {body ? <m.div key={swapKey} custom={dir.current} variants={swap} initial="enter" animate="center" exit="exit" className="rh-sv-body" ref={fitRef} style={room ? { '--sv-room': room + 'px' } : undefined}>{body}</m.div> : (
        <m.div key={swapKey} custom={dir.current} variants={swap} initial="enter" animate="center" exit="exit" className={'rh-sv-grid' + (loading ? ' is-loading' : '')} style={{ '--n': cols.length, '--h': hour + 'px' }} aria-busy={loading || undefined}>
          {cols.length > 1 && <span className="rh-sv-corner" />}
          {cols.length > 1 && cols.map(c => <div key={c.key} className={'rh-sv-head' + (c.now ? ' is-now' : '')}><small>{c.small}</small>{c.big && <b>{c.big}</b>}{c.note && <span>{c.note}</span>}</div>)}
          {anyTop && <span className="rh-sv-gut is-top">All day</span>}
          {anyTop && cols.map(c => (
            <div key={c.key} className={'rh-sv-top' + (c.now ? ' is-now' : '')}>
              {(c.top || []).map(i => (
                <button key={i.id} type="button" className={'rh-sv-ev is-line' + (i.tone ? ' is-' + i.tone : '') + (open && open.id === i.id ? ' is-on' : '')} style={{ '--ev': i.color }} onClick={e => pick(i, e)} data-rh-ev={i.id}>
                  <b>{i.title}</b>
                </button>
              ))}
            </div>
          ))}
          <div className="rh-sv-gut" ref={fitRef} style={{ height: hours.length * hour }}>
            {hours.map((h, n) => <time key={h} style={{ top: n * hour }}>{(h % 12 || 12) + ':00'}<i>{h >= 12 ? 'PM' : 'AM'}</i></time>)}
          </div>
          {cols.map(c => (
            <div key={c.key} className={'rh-sv-col' + (c.now ? ' is-now' : '') + (onSlot ? ' can-add' : '')} style={{ height: hours.length * hour }} aria-label={c.name} onClick={e => empty(c, e)}>
              {slot && slot.col === c.key && (
                <button type="button" className="rh-sv-slot" style={{ top: y(slot.min), height: hour - 3 }} aria-label={(slotName || 'Add') + ' at ' + clock(slot.min) + ' ' + ap(slot.min)}
                  onClick={() => { const at = slot; setSlot(null); onSlot(at.col, at.min); }}><Icon name="plus" size={16} /></button>
              )}
              {(c.now || c.line) && nowMin > from * 60 && nowMin < to * 60 && <i className="rh-sv-nowline" style={{ top: y(nowMin) }} />}
              {lanes(c.items).map(({ i, lane, of }) => {
                const top = y(i.s), h = Math.max(22, y(i.e) - top - 2);
                const lines = h < 36 ? 1 : h < 54 ? 2 : h < 70 ? 3 : h < 94 ? 4 : 5;
                return (
                  <button key={i.id} type="button" data-rh-ev={i.id} data-lines={lines}
                    className={'rh-sv-ev' + (lines === 1 ? ' is-line' : '') + (i.tone ? ' is-' + i.tone : '') + (open && open.id === i.id ? ' is-on' : '')}
                    style={{ '--ev': i.color, top, height: h, left: 'calc(' + (lane / of) * 100 + '% + 2px)', width: 'calc(' + 100 / of + '% - 4px)' }}
                    onClick={e => pick(i, e)} aria-label={i.label || i.title + ', ' + spanText(i.s, i.e)}>
                    <b>{i.title}</b>
                    {lines === 1 ? <time>{clock(i.s)}{i.amt && <u>{i.amt}</u>}</time> : <time>{spanText(i.s, i.e)}{i.amt && <u>{i.amt}</u>}</time>}
                    {lines >= 4 && i.sub && <small>{i.sub}</small>}
                    {lines >= 5 && i.chip && <em>{i.chip}</em>}
                  </button>
                );
              })}
            </div>
          ))}
        </m.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{picked && <Popover key={picked.id} item={picked} info={detail(picked)} at={open.at} root={root} onClose={() => setOpen(null)} />}</AnimatePresence>
    </div>
  );
}

// ---------- shared by the cards that use the grid ----------
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
// One clearly different accent per colour key, [light, dark]. The keys are the Calendar page's palette.
export const ACCENT = {
  blue: ['#0074BA', '#4FB0EE'], sky: ['#0891B2', '#3CC8E0'], navy: ['#3443A8', '#96A4FF'], teal: ['#0B7A65', '#3FD0B4'], green: ['#4D7C0F', '#A3D14F'],
  gold: ['#A86E00', '#F0BC4E'], coral: ['#C8384F', '#FF8C9E'], slate: ['#6B5B4B', '#C9B8A4'], wx: ['#B45309', '#FFB45C'], hol: ['#15803D', '#5FD98A'], off: ['#5A6978', '#A9B6C4']
};
export function accent(key) { const a = ACCENT[key] || ACCENT.blue; return a[isDark() ? 1 : 0]; }

const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const at = s => new Date(s + 'T12:00:00');
const plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return key(d); };
export const mondayOf = s => { const d = at(s), dow = d.getDay(); return plus(s, dow === 0 ? -6 : 1 - dow); };
const workDay = s => { const dow = at(s).getDay(); return dow === 0 ? plus(s, 1) : dow === 6 ? plus(s, 2) : s; };
// "Today", "Tomorrow", "Ended"... for the popover's first figure.
export function startsWord(date, s, e) {
  const today = key(new Date()), now = new Date().getHours() * 60 + new Date().getMinutes();
  if (date < today) return 'Ended';
  if (date === today) return s == null ? 'Today' : e <= now ? 'Ended' : s <= now ? 'Now' : 'Today';
  if (date === plus(today, 1)) return 'Tomorrow';
  return at(date).toLocaleDateString('en-US', { weekday: 'long' });
}
export const longDay = s => at(s).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

// Which week and which day a schedule card is on, and what its arrows do. Week view steps a week; day view steps one
// working day and carries the week along with it.
export function useScheduleNav(canWeek, first = 'week') {
  const today = key(new Date()), home = workDay(today);
  const [sel, setSel] = useState(home);
  const [mon, setMon] = useState(mondayOf(home));
  const [want, setWant] = useState(first);
  const view = canWeek ? want : 'day';
  const goDay = d => { setSel(d); setMon(mondayOf(d)); };
  const step = n => {
    if (view === 'week') { const next = plus(mon, n * 7); setMon(next); setSel(next === mondayOf(home) ? home : next); return; }
    let d = plus(sel, n); const dow = at(d).getDay();
    if (dow === 6) d = plus(d, n > 0 ? 2 : -1); else if (dow === 0) d = plus(d, n > 0 ? 1 : -2);
    goDay(d);
  };
  const b = plus(mon, 4), mo = s => at(s).toLocaleDateString('en-US', { month: 'short' });
  return {
    view, setView: setWant, mon, sel, today, step, pickDay: goDay, toToday: () => goDay(home),
    atHome: view === 'week' ? mon === mondayOf(home) : sel === home,
    label: view === 'week' ? mo(mon) + ' ' + at(mon).getDate() + ' \u2013 ' + (mo(mon) === mo(b) ? '' : mo(b) + ' ') + at(b).getDate() : at(sel).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    stepName: view === 'week' ? 'Week' : 'Day', todayName: view === 'week' ? 'This week' : 'Today',
    nowMin: new Date().getHours() * 60 + new Date().getMinutes()
  };
}
