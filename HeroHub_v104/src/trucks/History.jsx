// Inspection history: every inspection, newest first, with a filter (all, passed, needs review, out of service,
// today) and a search. A row opens the inspection; managers can mark an open one resolved straight from the row.
import React, { useMemo, useState } from 'react';
import { Icon, Pills } from '../home/ui/index.jsx';
import { F, checks, tag, today } from './data.js';
import { Tone } from './Fleet.jsx';

const STATUS_TONE = { Complete: 'ok', 'Needs Review': 'warn', 'Out of Service': 'bad', Resolved: 'idle' };
export const statusTone = s => STATUS_TONE[s || 'Complete'] || 'pri';
export const statusText = s => (s === 'Needs Review' ? 'Needs review' : s === 'Out of Service' ? 'Out of service' : s || 'Complete');
export const openStatus = s => s === 'Needs Review' || s === 'Out of Service';
const PAGE = 50;

export function History({ insp: every, truck, onAll, filter, onFilter, mgr, onView, onResolve }) {
  const [q, setQ] = useState('');
  const [n, setN] = useState(PAGE);
  const t = today();
  const insp = useMemo(() => (truck ? every.filter(x => tag(x.truck) === tag(truck)) : every), [every, truck]);
  const counts = useMemo(() => ({
    '': insp.length,
    passed: insp.filter(x => x.status === 'Complete' || !x.status).length,
    review: insp.filter(x => x.status === 'Needs Review').length,
    oos: insp.filter(x => x.status === 'Out of Service').length,
    today: insp.filter(x => x.date === t).length
  }), [insp, t]);
  const needle = q.trim().toLowerCase();
  const rows = insp.filter(x => {
    if (filter === 'passed' && !(x.status === 'Complete' || !x.status)) return false;
    if (filter === 'review' && x.status !== 'Needs Review') return false;
    if (filter === 'oos' && x.status !== 'Out of Service') return false;
    if (filter === 'today' && x.date !== t) return false;
    return !needle || [x.truck, x.employee, x.notes, x.date, x.status, x.odometer, (x.failedItems || []).join(' ')].join(' ').toLowerCase().indexOf(needle) >= 0;
  });
  const total = checks().length;
  const f = F();
  return (
    <div className="rk-hist-list">
      {truck && <p className="rk-note">Showing {truck}. <button type="button" className="rh-link rk-inline" onClick={onAll}>Show every truck</button></p>}
      <div className="rk-hbar">
        <Pills id="rk-hist" label="Show" value={filter} onChange={v => { onFilter(v); setN(PAGE); }}
          options={[{ id: '', label: 'All' }, { id: 'passed', label: 'Passed' }, { id: 'review', label: 'Needs review', n: counts.review }, { id: 'oos', label: 'Out of service', n: counts.oos }, { id: 'today', label: 'Today', n: counts.today }]} />
        <label className="rk-search"><Icon name="search" size={16} />
          <input type="search" value={q} onChange={e => { setQ(e.target.value); setN(PAGE); }} placeholder="Search inspections" aria-label="Search inspections" />
        </label>
      </div>
      {!rows.length ? (
        <p className="rk-gempty">{insp.length ? 'No inspections match. Try another search or filter.' : 'No inspections yet.'}</p>
      ) : (
        <div className="rk-table" role="list">
          <div className={'rk-hrow rk-th' + (mgr ? '' : ' no-act')} aria-hidden="true"><span>Truck</span><span>Inspected by</span><span>Checklist</span><span>Status</span><span>Date</span>{mgr && <span />}</div>
          {rows.slice(0, n).map(x => {
            const done = (x.checks || []).length, of = done + (x.failedItems || []).length || total;
            const failed = x.failedItems || [];
            const sub = failed.length ? 'Not passed: ' + failed.map(l => window.hqCheckName ? window.hqCheckName(l) : l).join(', ') : x.notes || (x.odometer ? 'Engine hours ' + x.odometer : 'No issues noted');
            return (
              <div key={x.id} role="listitem" className={'rk-hrow' + (mgr ? '' : ' no-act') + ' is-' + statusTone(x.status)} data-rk-insp={x.id}>
                <button type="button" className="rk-hmain" onClick={() => onView(x.id)} aria-label={'Open ' + x.truck + ' inspection, ' + f.when(x.date, x.ts, true) + ', ' + statusText(x.status)}>
                  <span className="rk-tx"><b>{x.truck}</b><small>{sub}</small></span>
                  <span className="rk-by">{x.employee || '\u2014'}</span>
                  <span className="rk-ck">{done}/{of} passed</span>
                  <span className="rk-stc"><Tone tone={statusTone(x.status)}>{statusText(x.status)}</Tone></span>
                  <span className="rk-when">{f.when(x.date, x.date === t ? x.ts : 0, x.date === t)}</span>
                </button>
                {mgr && <span className="rk-act">{openStatus(x.status) && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => onResolve(x.id)} aria-label={'Mark ' + x.truck + ' inspection resolved'}><span>Resolve</span></button>}</span>}
              </div>
            );
          })}
        </div>
      )}
      {rows.length > n && <button type="button" className="rh-btn rk-btn is-ghost rk-more" onClick={() => setN(n + PAGE)}><span>Show {Math.min(PAGE, rows.length - n)} more</span></button>}
    </div>
  );
}
