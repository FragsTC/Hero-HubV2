// Schedule: the work week as five day buttons (the highlight slides between them), and the chosen day's plan
// underneath: ServiceMinder jobs for people on the Jobs list, company calendar events, and who is off.
import React, { useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useResource } from '../data/resource.js';
import { weekJobs, weekSchedule, workWeek } from '../data/loaders.js';
import { go } from '../data/legacy.js';
import { Calm, Card, Chip, LinkButton, Loading, Ring, SPRING, Stale } from '../ui/index.jsx';
import { clock, firstName, fromYmd, money, plural, ymd } from '../util.js';

const swap = {
  enter: dir => ({ opacity: 0, x: dir * 28 }),
  center: { opacity: 1, x: 0, transition: SPRING },
  exit: dir => ({ opacity: 0, x: dir * -28, transition: { duration: 0.12 } })
};

export function Schedule({ area }) {
  const sched = useResource(weekSchedule);
  const jobs = useResource(weekJobs);
  const week = workWeek(), today = ymd();
  const [sel, setSel] = useState(week.indexOf(today) >= 0 ? today : week[0]);
  const dir = useRef(1);
  const day = (sched.data || []).filter(d => d.date === sel)[0] || { date: sel, events: [], off: [] };
  const can = !!(jobs.data && jobs.data.can), showUsd = can && jobs.data.all;
  const jobDay = can ? jobs.data.days.filter(d => d.date === sel)[0] : null;
  const pick = d => { dir.current = week.indexOf(d) >= week.indexOf(sel) ? 1 : -1; setSel(d); };
  const first = sched.data === undefined;
  const empty = !day.events.length && !day.off.length && !(jobDay && jobDay.n);
  return (
    <Card area={area} title="Schedule" icon="calendar-days"
      action={<span className="rh-head-links">{can && <LinkButton onClick={() => go('smjobs')}>Jobs</LinkButton>}<LinkButton onClick={() => go('calendar')}>Calendar</LinkButton></span>}>
      <div className="rh-days" role="tablist" aria-label="Day">
        {week.map(d => {
          const x = (sched.data || []).filter(y => y.date === d)[0], jd = can ? jobs.data.days.filter(y => y.date === d)[0] : null;
          const dt = fromYmd(d), on = d === sel;
          return (
            <button key={d} type="button" role="tab" aria-selected={on} className={'rh-day' + (on ? ' is-on' : '') + (d === today ? ' is-today' : '')} onClick={() => pick(d)}>
              {on && <m.span layoutId="rh-day-bg" className="rh-day-bg" transition={SPRING} />}
              <span className="rh-day-in">
                <small>{dt.toLocaleDateString('en-US', { weekday: 'short' })}</small>
                <b>{dt.getDate()}</b>
                <span className="rh-day-marks">
                  {jd && jd.n > 0 ? <em>{jd.n} {jd.n === 1 ? 'job' : 'jobs'}</em> : null}
                  {x && x.events.slice(0, 3).map(e => <i key={e.id} style={{ background: e.color || 'var(--m-primary)' }} />)}
                  {x && x.off.length > 0 && <i className="is-off" />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {first ? <Loading /> : (
        <div className="rh-agenda">
          <AnimatePresence mode="wait" initial={false} custom={dir.current}>
            <m.div key={sel} custom={dir.current} variants={swap} initial="enter" animate="center" exit="exit">
              {empty ? <Calm sub="No events and no one off.">{sel === today ? 'Nothing on the calendar today' : 'Nothing on the calendar'}</Calm> : (
                <>
                  {jobDay && jobDay.n > 0 && (
                    <div className="rh-jobs">
                      <Ring value={jobDay.done} max={jobDay.n} size={64} stroke={7} color="var(--m-primary)" label={jobDay.done + ' of ' + jobDay.n + ' jobs done'}>
                        <b className="rh-ring-s">{jobDay.done}/{jobDay.n}</b>
                      </Ring>
                      <div className="rh-jobs-text">
                        <b>{plural(jobDay.n - jobDay.est, 'job')}{jobDay.est ? ' and ' + plural(jobDay.est, 'estimate') : ''}</b>
                        <small>{[showUsd ? money(jobDay.usd) + ' booked' : '', jobDay.done ? jobDay.done + ' done' : ''].filter(Boolean).join(' \u00b7 ') || 'None done yet'}</small>
                      </div>
                    </div>
                  )}
                  <ul className="rh-list is-agenda">
                    {jobDay && jobDay.jobs.slice(0, 4).map(j => (
                      <li key={j.id} className="rh-ev"><time>{j.time}</time><i style={{ background: j.done ? 'var(--rh-ok)' : 'var(--m-primary)' }} />
                        <span className="rh-row-text"><b>{j.service}</b><small>{[j.who, j.city].filter(Boolean).join(' \u00b7 ')}</small></span>
                        {j.done ? <Chip tone="ok">Done</Chip> : j.onSite ? <Chip tone="warn">On site</Chip> : null}</li>
                    ))}
                    {jobDay && jobDay.jobs.length > 4 && <li className="rh-ev is-more"><button type="button" className="rh-more" onClick={() => go('smjobs')}>{jobDay.jobs.length - 4} more on the Jobs page</button></li>}
                    {day.events.map(e => (
                      <li key={e.id} className="rh-ev"><time>{e.start ? clock(e.start) : 'All day'}</time><i style={{ background: e.color || 'var(--m-primary)' }} />
                        <span className="rh-row-text"><b>{e.title}</b>{(e.end || e.note) && <small>{[e.end ? 'Until ' + clock(e.end) : '', e.note].filter(Boolean).join(' \u00b7 ')}</small>}</span></li>
                    ))}
                    {day.off.length > 0 && (
                      <li className="rh-ev"><time>Off</time><i className="is-off" />
                        <span className="rh-off">{day.off.map(o => <Chip key={o.name} tone={o.pending ? 'warn' : ''}>{firstName(o.name)}{o.pending ? ' (asked)' : ''}</Chip>)}</span></li>
                    )}
                  </ul>
                </>
              )}
            </m.div>
          </AnimatePresence>
        </div>
      )}
      <Stale state={sched} />
    </Card>
  );
}
