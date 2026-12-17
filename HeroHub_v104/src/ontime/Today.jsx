// Today tab: each field tech's check-in for the day as a row: green on time, red late or wrong place, amber low GPS or
// needs review, gray not yet. On first-job days a tech not yet checked in shows their first-job address. Techs not
// expected that day are listed under it. Day arrows look back or ahead. "Show test check-ins" (this device) adds
// admins' Test Mode rows, marked Test.
import React from 'react';
import { AnimatePresence } from 'motion/react';
import { Alert, Arrive, Av, Empty, Failed, Icon, Skeleton, StepNav, Switch, Tag } from './ui.jsx';
import { ActionButtons, useDayActions } from './DayActions.jsx';
import { REASONS, actionsFor, addDays, changed, dayName, nyToday, setShowTest, stateOf } from './data.js';

const TONE = { ok: 'ok', bad: 'bad', warn: 'warn', idle: '', off: '', exc: 'pri' };

export function Today({ board, settings, day, setDay, test, setTest }) {
  const acts = useDayActions(changed);
  const b = board.data;
  const today = (b && b.today) || nyToday(), cur = day || (b && b.day) || today;
  const nav = (
    <StepNav what="Day" label={cur === today ? 'Today, ' + dayName(cur) : dayName(cur)} home={cur !== today ? 'Today' : ''}
      onHome={() => setDay(null)} onStep={n => setDay(addDays(cur, n))}>
      <Switch checked={test} onChange={on => { setShowTest(on); setTest(on); }} data-ro-showtest>Show test check-ins</Switch>
    </StepNav>
  );
  if (!b) return <>{nav}{board.error ? <Failed what="On-Time" onRetry={board.reload} /> : <Skeleton />}</>;

  const people = b.people || [];
  const exp = people.filter(p => p.expected || p.day_row), off = people.filter(p => !p.expected && !p.day_row);
  const ctx = p => ({ staff_id: p.staff_id, name: p.name, day: b.day, is_test: !!p.is_test, row: p.day_row });
  return (
    <>
      {nav}
      {settings && settings.shadow_mode && <Alert tone="pri" data-ro-shadow>Shadow mode is on: results are recorded and shown here, but don’t count toward bonuses yet.</Alert>}
      {exp.length ? (
        <ul className="ro-list" aria-label="Check-ins">
          <AnimatePresence initial={false}>
            {exp.map((p, i) => {
              const s = stateOf(p, b), a = actionsFor(p.day_row, !p.day_row && p.expected && !p.is_test);
              return (
                <Arrive key={p.staff_id + (p.is_test ? ':t' : '')} i={i} className={'ro-pc is-' + s.tone + (p.is_test ? ' is-test' : '')} data-ro-person={p.staff_id} data-ro-tone={s.tone} layout="position">
                  <Av name={p.name} />
                  <div className="ro-pm">
                    <div className="ro-pn"><b>{p.name}</b>{p.is_test && <em className="ro-testtag">Test</em>}</div>
                    <p className="ro-pl">{s.line}</p>
                    {s.addr && <p className="ro-pl ro-addr"><Icon name="map-point" size={15} /><span>{s.addr}</span></p>}
                    {s.note && <p className="ro-pl ro-pex">{s.note}</p>}
                  </div>
                  <Tag tone={TONE[s.tone]}>{s.label}</Tag>
                  <ActionButtons acts={a} onAct={x => acts.run(x, ctx(p))} />
                </Arrive>
              );
            })}
          </AnimatePresence>
        </ul>
      ) : (
        <Empty title={b.report_to === 'first_job' ? 'No first jobs this day' : b.report_to === 'none' ? 'No check-in this day' : 'Nobody expected'}>
          {b.report_to === 'first_job' ? 'A tech with no first job isn’t expected. Set or upload first jobs on the First jobs tab.'
            : b.report_to === 'none' ? 'Change where to report on the Settings tab if this day needs a check-in.' : 'No field tech is expected to check in this day.'}
        </Empty>
      )}
      {off.length > 0 && exp.length > 0 && <>
        <h2 className="ro-sec">Not expected</h2>
        <ul className="ro-off" aria-label="Not expected">
          {off.map((p, i) => <Arrive key={p.staff_id} i={i}><Av name={p.name} off /><span><b>{p.name}</b><small>{REASONS[p.reason] || ''}</small></span></Arrive>)}
        </ul>
      </>}
      {acts.sheets}
    </>
  );
}
