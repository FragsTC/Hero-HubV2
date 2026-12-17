// Scorecard tab: one month per tech. On time, Late, Wrong location, No check-in, Needs review, Excused, and Late starts
// (Late + Wrong location + No check-in, not excused). Test check-ins never appear. With shadow mode off, a tech whose
// counted late starts reach the limit loses the bonus. Tap a tech for their days (same Excuse / Set result actions).
// Export CSV (one row per tech) and Export days (one row per day) download files.
import React, { useState } from 'react';
import { snack } from '../home/data/legacy.js';
import { useResource } from '../home/data/resource.js';
import { useMedia } from '../checks/useMedia.js';
import { Sheet } from '../checks/Sheet.jsx';
import { Alert, Arrive, Av, Btn, Empty, Failed, Icon, Skeleton, StepNav, Tag, useLast } from './ui.jsx';
import { ActionButtons, useDayActions } from './DayActions.jsx';
import { COLS, EXCUSE_LABEL, RESULT, actionsFor, addMonths, api, changed, dayItem, dayName, errText, monthName, monthOf, niceWhen, nyToday, scoreRes, techRes } from './data.js';

let lastMonth = null;

function lateTag(p, d, lim) {
  const n = +p.late_starts || 0, c = d.bonus_on ? +p.counted_late_starts || 0 : n;
  return <Tag tone={c >= lim ? 'bad' : n ? 'warn' : 'ok'} data-ro-late={n}>{n} late start{n === 1 ? '' : 's'}</Tag>;
}
function bonusTag(p, d) {
  if (!d.bonus_on) return <Tag data-ro-bonus="shadow">Not counting</Tag>;
  return p.bonus_flag ? <Tag tone="bad" data-ro-bonus="lost">Loses bonus</Tag> : <Tag tone="ok" data-ro-bonus="ok">On track</Tag>;
}

export function Scorecard() {
  const phone = useMedia('(max-width: 1023px)');
  const [month, setMonth] = useState(lastMonth);
  const sc = useResource(scoreRes(month));
  const [tech, setTech] = useState(null);
  const d = sc.data;
  const m = month || (d && d.month) || monthOf(nyToday()), cur = monthOf((d && d.today) || nyToday());
  const go = v => { lastMonth = v; setMonth(v); };

  async function exportCsv(kind) {
    if (!d) return;
    const ym = String(d.month).slice(0, 7);
    try {
      const a = await api();
      if (kind === 'score') { a.downloadCsv('on-time-scorecard-' + ym + '.csv', a.scoreCsv(d)); snack('Scorecard downloaded'); return; }
      const t = await a.daysCsv(d); a.downloadCsv('on-time-days-' + ym + '.csv', t); snack('Days downloaded');
    } catch (e) { snack('Couldn’t export. ' + errText(e), { kind: 'error' }); }
  }

  const nav = (
    <StepNav what="Month" label={monthName(m)} home={m !== cur ? 'This month' : ''} onHome={() => go(cur)} onStep={n => go(addMonths(m, n))}>
      <Btn icon="document" onClick={() => exportCsv('score')} disabled={!d} data-ro-csv="score">Export CSV</Btn>
      <Btn icon="document" onClick={() => exportCsv('days')} disabled={!d} data-ro-csv="days">Export days</Btn>
    </StepNav>
  );
  if (!d) return <>{nav}{sc.error ? <Failed what="the scorecard" onRetry={sc.reload} /> : <Skeleton />}</>;

  const lim = +d.late_limit || 2, people = d.people || [], lost = people.filter(p => p.bonus_flag).length;
  return (
    <>
      {nav}
      {d.shadow && <Alert tone="pri" data-ro-shadow><b>Shadow, not counting.</b> Results are recorded and shown here, but don’t count toward bonuses yet.</Alert>}
      {d.bonus_on && lost > 0 && <Alert tone="bad" data-ro-bonusalert><b>{lost}{lost === 1 ? ' tech loses' : ' techs lose'} the bonus this month.</b> They reached {lim} late starts.</Alert>}
      <p className="ro-hint ro-rule">Late starts are Late, Wrong location and No check-in days that aren’t excused (limit {lim} a month). No check-in is marked automatically an hour after the start time. Excused days never count. Needs review days count once a manager sets a result. Test check-ins are left out.
        {d.bonus_on ? ' A tech at ' + lim + ' or more late starts loses the bonus. Days recorded while shadow mode was on don’t count toward it.' : ''}</p>
      {!people.length ? <Empty title="No field techs">Active field techs show here with their month.</Empty>
        : phone ? (
          <ul className="ro-scl" aria-label="Techs">
            {people.map((p, i) => (
              <Arrive key={p.staff_id} i={i}>
                <button type="button" className={'ro-scc' + (p.bonus_flag && d.bonus_on ? ' is-flag' : '')} data-ro-tech={p.staff_id} onClick={() => setTech(p)}>
                  <span className="ro-scch"><Av name={p.name} /><b>{p.name}{p.active ? '' : ' (inactive)'}</b>{lateTag(p, d, lim)}</span>
                  {p.bonus_flag && d.bonus_on && <span className="ro-scflag">{bonusTag(p, d)}</span>}
                  <span className="ro-scg">{COLS.map(([k, l]) => <span key={k} className={'ro-scs' + (+p[k] ? '' : ' is-zero')} data-ro-n={k}><b>{+p[k] || 0}</b><small>{l}</small></span>)}</span>
                </button>
              </Arrive>
            ))}
          </ul>
        ) : (
          <div className="ro-tw">
            <table className="ro-table">
              <thead><tr><th scope="col">Tech</th>{COLS.map(([k, l]) => <th key={k} scope="col" className="is-n">{l}</th>)}<th scope="col" className="is-n">Late starts</th><th scope="col">Bonus</th></tr></thead>
              <tbody>
                {people.map((p, i) => (
                  <Arrive as="tr" key={p.staff_id} i={i} data-ro-tech={p.staff_id}>
                    <th scope="row"><button type="button" className="ro-link" onClick={() => setTech(p)} data-ro-techbtn={p.staff_id}><Av name={p.name} /><span>{p.name}{p.active ? '' : ' (inactive)'}</span></button></th>
                    {COLS.map(([k]) => <td key={k} className={'is-n' + (+p[k] ? '' : ' is-zero')} data-ro-n={k}>{+p[k] || 0}</td>)}
                    <td className="is-n">{lateTag(p, d, lim)}</td><td>{bonusTag(p, d)}</td>
                  </Arrive>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <TechMonth tech={tech} month={d.month} sc={d} onClose={() => setTech(null)} />
    </>
  );
}

// One tech's days for the month, in a sheet.
function TechMonth({ tech: open, month, sc, onClose }) {
  const tech = useLast(open);
  const res = useResource(open ? techRes(open.staff_id, month) : null);
  const acts = useDayActions(changed);
  const data = res.data, p = tech && (sc.people || []).find(x => x.staff_id === tech.staff_id), lim = +sc.late_limit || 2;
  return (
    <>
      <Sheet open={!!open} title={tech ? tech.name + ', ' + monthName(month) : ''} onClose={onClose} wide className="ro-layer"
        footer={<div className="rc-acts ro-acts"><Btn onClick={onClose}>Close</Btn></div>}>
        <div className="ro-detail" data-ro-detail>
          {p && (!sc.bonus_on ? <p className="ro-hint" data-ro-ddbonus="shadow">Shadow mode is on, so late starts don’t count toward the bonus yet.</p>
            : p.bonus_flag ? <Alert tone="bad" data-ro-ddbonus="lost"><b>Loses bonus.</b> {+p.counted_late_starts || 0} late starts counted this month (limit {lim}).</Alert>
              : <p className="ro-hint" data-ro-ddbonus="ok">{+p.counted_late_starts || 0} of {lim} late starts counted toward the bonus this month.</p>)}
          {!data ? (res.error ? <Alert tone="bad">Couldn’t load the days. {errText(res.error)}</Alert> : <Skeleton rows={4} />)
            : !(data.days || []).length ? <p className="ro-hint" data-ro-ddnone>Nothing recorded this month. To excuse a missed day, open it on the Today tab with the day arrows.</p>
              : <>
                <ul className="ro-ddl">
                  {data.days.map((r, i) => {
                    const it = dayItem(r);
                    return (
                      <Arrive key={r.day} i={i} className="ro-dd" data-ro-dd={r.day} data-ro-final={r.final} data-ro-src={r.source}>
                        <div className="ro-ddh"><b>{dayName(r.day)}</b><Tag tone={it.tone}>{it.title}</Tag></div>
                        <p className="ro-pl">{it.line}</p>
                        {r.late_start && r.shadow && sc.bonus_on && <p className="ro-pl ro-pshadow" data-ro-ddshadow>Recorded in shadow mode, doesn’t count toward the bonus</p>}
                        {r.target_type === 'first_job' && r.target_address && <p className="ro-pl ro-addr"><Icon name="map-point" size={15} /><span>{r.target_address}</span></p>}
                        {r.excuse_reason && <p className="ro-ddex"><b>Excused: {EXCUSE_LABEL[r.excuse_reason] || 'Other'}</b>{r.excuse_note && <span>{r.excuse_note}</span>}<small>{['by ' + (r.excused_by_name || 'a manager'), niceWhen(r.excused_at)].filter(Boolean).join(', ')}</small></p>}
                        {r.review_result && !r.excuse_reason && <p className="ro-ddex"><b>Set to {RESULT[r.review_result]}</b>{r.review_note && <span>{r.review_note}</span>}<small>{['by ' + (r.reviewed_by_name || 'a manager'), niceWhen(r.reviewed_at)].filter(Boolean).join(', ')}</small></p>}
                        <ActionButtons acts={actionsFor(r, false)} onAct={a => acts.run(a, { staff_id: tech.staff_id, name: data.name || tech.name, day: r.day, is_test: false, row: r })} />
                      </Arrive>
                    );
                  })}
                </ul>
                <p className="ro-hint">To excuse a day with nothing recorded, open it on the Today tab with the day arrows.</p>
              </>}
        </div>
      </Sheet>
      {acts.sheets}
    </>
  );
}
