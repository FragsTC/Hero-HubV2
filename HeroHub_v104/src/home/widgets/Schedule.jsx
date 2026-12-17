// Team calendar: the company calendar for one week. Company events, training, holidays and weather calls
// (hub_calendar_events), a manager's own Outlook meetings (hub_meetings), and who is off. Colours and their names are
// the ones set on the Calendar page (hub_calendar_settings). ServiceMinder jobs are not shown here.
//   Small  = today's plan and what is next this week.
//   Medium = a week strip (the highlight slides to the day you pick) and that day's plan.
//   Large  = the whole week as columns of colour-coded blocks; pick a block to read it.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useResource } from '../data/resource.js';
import { minClock, minRange, shiftWeek, teamWeek, thisMonday } from '../data/loaders.js';
import { go } from '../data/legacy.js';
import { Button, Calm, Card, Icon, LinkButton, Loading, SPRING, Stale } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { firstName, fromYmd, plural, ymd } from '../util.js';

const swap = {
  enter: dir => ({ opacity: 0, x: dir * 24 }),
  center: { opacity: 1, x: 0, transition: SPRING },
  exit: dir => ({ opacity: 0, x: dir * -24, transition: { duration: 0.12 } })
};
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
// One clearly different accent per calendar colour, [light, dark]. The keys are the Calendar page's own palette, so a
// category keeps its name and its family; the shades are spread further apart here because a small tinted block needs
// more separation than a solid one (navy and slate, or teal and green, read as the same block otherwise).
const ACCENT = {
  blue: ['#0074BA', '#4FB0EE'], sky: ['#0891B2', '#3CC8E0'], navy: ['#3443A8', '#96A4FF'], teal: ['#0B7A65', '#3FD0B4'], green: ['#4D7C0F', '#A3D14F'],
  gold: ['#A86E00', '#F0BC4E'], coral: ['#C8384F', '#FF8C9E'], slate: ['#6B5B4B', '#C9B8A4'], wx: ['#B45309', '#FFB45C'], hol: ['#15803D', '#5FD98A']
};
const FIXED = { wx: 'Weather call', hol: 'Holiday' };
function hex(ck) { const a = ACCENT[ck] || ACCENT.blue; return a[isDark() ? 1 : 0]; }
function colourName(ck, names) { if (FIXED[ck]) return FIXED[ck]; try { return (names && names[ck]) || window.hqCalModel.PAL[ck][0]; } catch (e) { return 'Event'; } }
const when = i => (i.s == null ? 'All day' : minRange(i.s, i.e));
const wk = d => fromYmd(d).toLocaleDateString('en-US', { weekday: 'short' });
function weekLabel(mon) {
  const a = fromYmd(mon), b = fromYmd(shiftWeek(mon, 1)); b.setDate(b.getDate() - 1);
  const mo = d => d.toLocaleDateString('en-US', { month: 'short' });
  return mo(a) + ' ' + a.getDate() + ' \u2013 ' + (mo(a) === mo(b) ? '' : mo(b) + ' ') + b.getDate();
}
// True once the card's body is wide enough for the week to sit in columns.
function useWide(min) {
  const ref = useRef(null), [wide, setWide] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(es => setWide(es[0].contentRect.width >= min));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [min]);
  return [ref, wide];
}

// One colour-coded block. `compact` is the column view: time over title, nothing else.
function Block({ i, on, onPick, compact, names, lead }) {
  return (
    <button type="button" className={'rh-cal-ev is-' + i.kind + (on ? ' is-on' : '') + (compact ? ' is-compact' : '')} style={{ '--ev': hex(i.ck) }} onClick={onPick} aria-pressed={on} data-rh-ev={i.id}>
      <time>{lead ? lead + ' \u00b7 ' + (i.s == null ? 'All day' : minClock(i.s)) : i.s == null ? 'All day' : compact ? minClock(i.s) : when(i)}</time>
      <b>{i.title}</b>
      {!compact && names && <em>{colourName(i.ck, names)}</em>}
      {!compact && (i.place || i.note) && <small>{[i.place, i.note].filter(Boolean).join(' \u00b7 ')}</small>}
    </button>
  );
}
function Off({ off }) {
  if (!off.length) return null;
  return <div className="rh-cal-off"><span>Off</span>{off.map(o => <i key={o.name} className={o.pending ? 'is-asked' : ''} title={o.pending ? 'Asked, not approved yet' : 'Approved time off'}>{firstName(o.name)}{o.pending ? ' (asked)' : ''}</i>)}</div>;
}
function Detail({ i, names }) {
  return (
    <m.div className="rh-cal-detail" style={{ '--ev': hex(i.ck) }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: SPRING }} exit={{ opacity: 0, transition: { duration: 0.1 } }} data-rh-detail>
      <div><span className="rh-cal-tag"><i />{colourName(i.ck, names)}</span><b>{i.title}</b>
        <small>{[fromYmd(i.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }), when(i), i.place, i.people ? plural(i.people, 'person', 'people') : ''].filter(Boolean).join(' \u00b7 ')}</small>
        {i.note && <p>{i.note}</p>}</div>
      <Button kind="ghost" onClick={() => go('calendar')}>Open calendar</Button>
    </m.div>
  );
}

export function Schedule({ area }) {
  const size = useSize(area);
  const home = thisMonday(), today = ymd();
  const [mon, setMon] = useState(home);
  const state = useResource(useMemo(() => teamWeek(mon), [mon]));
  const [sel, setSel] = useState(today);
  const [pick, setPick] = useState(null);
  const dir = useRef(1);
  const [ref, wide] = useWide(700);
  const all = (state.data && state.data.mon === mon && state.data.days) || [];
  // Saturday and Sunday only take up room when something is on them.
  const days = all.filter((d, n) => n < 5 || d.items.length || d.off.length);
  const names = (state.data && state.data.names) || {};
  const day = days.filter(d => d.date === sel)[0] || days.filter(d => d.date >= today)[0] || days[0];
  const total = days.reduce((a, d) => a + d.items.length, 0);
  const picked = pick && days.reduce((a, d) => a || d.items.filter(i => i.id === pick)[0], null);
  const move = n => { dir.current = n; setPick(null); setMon(n === 0 ? home : shiftWeek(mon, n)); if (n === 0) setSel(today); };
  const choose = d => { dir.current = d >= (day ? day.date : d) ? 1 : -1; setPick(null); setSel(d); };
  const legend = useMemo(() => { const seen = []; days.forEach(d => d.items.forEach(i => { if (seen.indexOf(i.ck) < 0) seen.push(i.ck); })); return seen; }, [state.data, mon]);
  const anyOff = days.some(d => d.off.length);
  const first = state.data === undefined || state.data.mon !== mon;
  const mode = size === 's' ? 'day' : size === 'l' && wide ? 'cols' : 'strip';

  const upcoming = mode === 'day' ? days.filter(d => d.date > today).reduce((a, d) => a.concat(d.items.map(i => Object.assign({ day: wk(d.date) }, i))), []).slice(0, 3) : [];
  const later = mode === 'strip' && day ? days.filter(d => d.date > day.date).reduce((a, d) => a.concat(d.items.map(i => Object.assign({ day: wk(d.date) }, i))), []).slice(0, size === 'l' ? 6 : 4) : [];
  const todayDay = days.filter(d => d.date === today)[0];
  return (
    <Card area={area} title="Team calendar" icon="calendar-days" action={<LinkButton onClick={() => go('calendar')}>Open</LinkButton>}>
      <div ref={ref} className={'rh-cal is-' + mode}>
        {mode !== 'day' && (
          <div className="rh-cal-bar">
            <b>{weekLabel(mon)}</b><small>{first ? '' : total ? plural(total, 'event') : 'Nothing booked'}</small>
            <span className="rh-cal-nav">
              {mon !== home && <button type="button" className="rh-cal-today" onClick={() => move(0)}>This week</button>}
              <button type="button" className="rh-mini" onClick={() => move(-1)} aria-label="Week before"><Icon name="chevron-left" size={18} /></button>
              <button type="button" className="rh-mini" onClick={() => move(1)} aria-label="Week after"><Icon name="chevron-right" size={18} /></button>
            </span>
          </div>
        )}
        {first ? <Loading rows={mode === 'day' ? 3 : 4} /> : mode === 'day' ? (
          <>
            <p className="rh-cal-daytitle"><b>Today</b><span>{fromYmd(today).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</span></p>
            {todayDay && (todayDay.items.length || todayDay.off.length) ? (
              <div className="rh-cal-list">{todayDay.items.slice(0, 4).map(i => <Block key={i.id} i={i} names={names} on={pick === i.id} onPick={() => setPick(pick === i.id ? null : i.id)} />)}<Off off={todayDay.off} /></div>
            ) : <Calm>Nothing on the calendar today</Calm>}
            {upcoming.length > 0 && (
              <>
                <h3 className="rh-sub">Next up</h3>
                <ul className="rh-cal-next">{upcoming.map(i => <li key={i.id} style={{ '--ev': hex(i.ck) }}><i /><span>{i.day}</span><b>{i.title}</b><time>{i.s == null ? 'All day' : minClock(i.s)}</time></li>)}</ul>
              </>
            )}
          </>
        ) : (
          <AnimatePresence mode="wait" initial={false} custom={dir.current}>
            <m.div key={mon} custom={dir.current} variants={swap} initial="enter" animate="center" exit="exit" className="rh-cal-week">
              {mode === 'cols' ? (
                <div className="rh-cal-cols" style={{ '--n': days.length }}>
                  {days.map(d => (
                    <section key={d.date} className={'rh-cal-col' + (d.date === today ? ' is-today' : '')} aria-label={fromYmd(d.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}>
                      <header><small>{wk(d.date)}</small><b>{fromYmd(d.date).getDate()}</b></header>
                      <div className="rh-cal-stack">
                        {d.items.map(i => <Block key={i.id} i={i} compact on={pick === i.id} onPick={() => setPick(pick === i.id ? null : i.id)} />)}
                        <Off off={d.off} />
                        {!d.items.length && !d.off.length && <span className="rh-cal-none">Open</span>}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <>
                  <div className="rh-days" role="tablist" aria-label="Day" style={{ '--n': days.length }}>
                    {days.map(d => {
                      const on = day && d.date === day.date;
                      return (
                        <button key={d.date} type="button" role="tab" aria-selected={on} className={'rh-day' + (on ? ' is-on' : '') + (d.date === today ? ' is-today' : '')} onClick={() => choose(d.date)}>
                          {on && <m.span layoutId={'rh-day-bg-' + area} className="rh-day-bg" transition={SPRING} />}
                          <span className="rh-day-in"><small>{wk(d.date)}</small><b>{fromYmd(d.date).getDate()}</b>
                            <span className="rh-day-marks">{d.items.slice(0, 4).map(i => <i key={i.id} style={{ background: hex(i.ck) }} />)}{d.off.length > 0 && <i className="is-off" />}</span></span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="rh-agenda">
                    <AnimatePresence mode="wait" initial={false} custom={dir.current}>
                      <m.div key={day ? day.date : 'none'} custom={dir.current} variants={swap} initial="enter" animate="center" exit="exit">
                        {!day || (!day.items.length && !day.off.length) ? <Calm sub="No events and no one off.">{day && day.date === today ? 'Nothing on the calendar today' : 'Nothing on the calendar'}</Calm> : (
                          <div className="rh-cal-list">{day.items.map(i => <Block key={i.id} i={i} names={names} on={pick === i.id} onPick={() => setPick(pick === i.id ? null : i.id)} />)}<Off off={day.off} /></div>
                        )}
                        {later.length > 0 && (
                          <>
                            <h3 className="rh-sub rh-cal-later">Later this week</h3>
                            <div className="rh-cal-list">{later.map(i => <Block key={i.id} i={i} names={names} lead={i.day} on={pick === i.id} onPick={() => setPick(pick === i.id ? null : i.id)} />)}</div>
                          </>
                        )}
                      </m.div>
                    </AnimatePresence>
                  </div>
                </>
              )}
            </m.div>
          </AnimatePresence>
        )}
        <AnimatePresence initial={false}>{picked && <Detail key={picked.id} i={picked} names={names} />}</AnimatePresence>
        {!first && mode !== 'day' && (legend.length > 0 || anyOff) && (
          <ul className="rh-cal-legend" aria-label="What the colours mean">
            {legend.map(ck => <li key={ck}><i style={{ background: hex(ck) }} />{colourName(ck, names)}</li>)}
            {anyOff && <li><i className="is-off" />Time off</li>}
          </ul>
        )}
      </div>
      <Stale state={state} />
    </Card>
  );
}
