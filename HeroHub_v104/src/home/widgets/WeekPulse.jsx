// Week Pulse (a light card like the rest; gold ring, green once over goal): the week's ServiceMinder revenue against the weekly goal. Only for people whose Jobs access covers the
// whole company (hub_sm_me view "all"); nobody else gets this card, and the dollars are never stored on the device.
// Booked = every job that is not canceled and not an estimate visit, the same count as the Jobs page.
import React, { useState } from 'react';
import * as m from 'motion/react-m';
import { mutate, useResource } from '../data/resource.js';
import { saveWeekGoal, weekGoal, weekJobs } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Button, Card, Icon, Pills, Reveal, Ring, SPRING, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { errText, fromYmd, money, plural, ymd } from '../util.js';

export function WeekPulse({ area }) {
  const size = useSize(area);
  const jobs = useResource(weekJobs);
  const goal = useResource(weekGoal);
  const [view, setView] = useState('booked');
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const days = (jobs.data && jobs.data.days) || [];
  const target = (goal.data && goal.data.amount) || 0, perDay = target / 5, today = ymd();
  // The day whose visits are listed under the week: today, or the next work day with anything on it.
  const focus = days.filter(d => d.date >= today && d.jobs && d.jobs.length)[0] || null;
  const booked = days.reduce((a, d) => a + d.usd, 0), done = days.reduce((a, d) => a + d.doneUsd, 0);
  const shown = view === 'booked' ? booked : done;
  const pct = target > 0 ? Math.round((shown / target) * 100) : 0;
  const gap = target - booked;
  const next = days.length && days[0].date > today;

  async function save() {
    const n = Math.round(Number(String(draft).replace(/[^\d.]/g, '')));
    if (!(n > 0)) { snack('Type the weekly goal in dollars.', { kind: 'error' }); return; }
    setBusy(true);
    try { await saveWeekGoal(n); mutate(weekGoal, () => ({ amount: n, set: true })); setEdit(false); snack('Weekly goal set to ' + money(n) + ' for everyone.'); }
    catch (e) { snack('That didn\u2019t save. ' + errText(e), { kind: 'error' }); }
    finally { setBusy(false); }
  }

  const jobsN = days.reduce((a, d) => a + (d.n - d.est), 0), doneN = days.reduce((a, d) => a + d.done, 0);
  const left = days.filter(d => d.date >= today).length || 1;
  return (
    <Card area={area} className="rh-pulse" title={next ? 'Next week' : 'This week'} icon="activity" label="Week pulse"
      action={<Pills id="pulse" label="Which dollars" value={view} onChange={setView} options={[{ id: 'booked', label: 'Booked' }, { id: 'done', label: 'Done' }]} />}>
      <div className="rh-pulse-top">
        <div className="rh-hero">
          <Ring value={shown} max={target || 1} size={size === 's' ? 112 : 148} stroke={size === 's' ? 11 : 13} label={pct + ' percent of the weekly goal ' + view}>
            <b className="rh-ring-n">{pct}%</b><small className="rh-ring-l">{view}</small>
          </Ring>
          <div className="rh-hero-text">
            <Ticker value={shown} format={n => money(n)} className="rh-big" />
            <small>of {money(target)} weekly goal
              <button type="button" className="rh-pencil" onClick={() => { setDraft(String(target)); setEdit(!edit); }} aria-label="Change the weekly goal" aria-expanded={edit}><Icon name="edit" size={15} /></button></small>
            <small className={gap > 0 ? 'rh-dim' : 'rh-ok-t'}>{gap > 0 ? money(gap) + ' still open to book' : 'Booked ' + money(-gap) + ' over goal'}</small>
          </div>
        </div>
        {size !== 's' && (
          <dl className="rh-stats">
            <div><dt>Done so far</dt><dd>{money(done)}</dd><small>{doneN} of {jobsN} jobs</small></div>
            <div><dt>Jobs booked</dt><dd>{jobsN}</dd><small>{jobsN ? money(booked / jobsN) + ' average' : 'None yet'}</small></div>
            {size === 'l' && <div><dt>{gap > 0 ? 'Needed per day' : 'Over goal by'}</dt><dd>{gap > 0 ? money(gap / left) : money(-gap)}</dd><small>{gap > 0 ? plural(left, 'work day') + ' left' : 'Nice week'}</small></div>}
          </dl>
        )}
      </div>
      <Reveal open={edit}>
        <div className="rh-goal-edit">
          <label>Weekly goal<input type="text" inputMode="numeric" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></label>
          <Button busy={busy} onClick={save}>Save</Button><Button kind="ghost" onClick={() => setEdit(false)}>Cancel</Button>
        </div>
      </Reveal>
      {size !== 's' && (
        <ul className="rh-pulse-days">
          {days.map((d, i) => {
            const v = view === 'booked' ? d.usd : d.doneUsd, all = d.n > 0 && d.done === d.n;
            return (
              <m.li key={d.date} className={(d.date === today ? 'is-today' : '') + (all ? ' is-done' : '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={Object.assign({}, SPRING, { delay: 0.05 * i })}>
                <Ring value={v} max={perDay || 1} size={46} stroke={5} label={money(v) + ' ' + view + ' on ' + fromYmd(d.date).toLocaleDateString('en-US', { weekday: 'long' })}>
                  {all ? <Icon name="tick" size={16} /> : <b>{fromYmd(d.date).toLocaleDateString('en-US', { weekday: 'narrow' })}</b>}
                </Ring>
                <b>{money(v)}</b>
                <small>{d.n - d.est} {d.n - d.est === 1 ? 'job' : 'jobs'}</small>
              </m.li>
            );
          })}
        </ul>
      )}
      {size !== 's' && focus && focus.jobs.length > 0 && (
        <div className="rh-pulse-jobs" data-rh-pulse-jobs>
          <h3>{focus.date === today ? 'Today' : fromYmd(focus.date).toLocaleDateString('en-US', { weekday: 'long' })}<span>{plural(focus.jobs.length, 'visit')}</span></h3>
          <ul>
            {focus.jobs.slice(0, size === 'l' ? 6 : 4).map(j => (
              <li key={j.id}>
                <span className="rh-pj-time">{j.time}</span>
                <b>{j.est ? 'Estimate visit' : String(j.service).replace(/^\*/, '')}</b>
                <small>{[j.city, j.who].filter(Boolean).join(' \u00b7 ')}</small>
                {(j.done || j.onSite) && <em className={j.done ? 'is-done' : ''}>{j.done ? 'Done' : 'On site'}</em>}
              </li>
            ))}
          </ul>
          {focus.jobs.length > (size === 'l' ? 6 : 4) && <small className="rh-dim">{focus.jobs.length - (size === 'l' ? 6 : 4)} more on the Jobs page</small>}
        </div>
      )}
      <button type="button" className="rh-more" onClick={() => go('smjobs')}>Open Jobs</button>
    </Card>
  );
}
