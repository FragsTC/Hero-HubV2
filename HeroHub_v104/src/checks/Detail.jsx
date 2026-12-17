// One check: what it is, who has it, where it stands, and (for managers) when to be reminded. The same body sits in
// the inspector beside the list on a laptop and in a bottom sheet on a phone; the actions sit under it.
import React, { useEffect, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { addDays, fmtDate, fmtTime, first, money, photoUrl, plural, stateOf, daysOver, daysOut, today } from './data.js';

const REMIND = [[1, 'Tomorrow'], [2, 'In 2 days'], [7, 'Next week']];

export function Status({ r, t, mgr }) {
  const s = stateOf(r, t);
  if (s === 'received') return <span className="rc-st is-ok"><i />Received</span>;
  if (s === 'overdue') { const d = daysOver(r, t); return <span className="rc-st is-bad"><i />{d > 0 ? plural(d, 'day') + ' overdue' : 'Overdue'}</span>; }
  return <span className="rc-st is-wait"><i />{mgr && r.remind_on ? 'Remind ' + fmtDate(r.remind_on).replace(/^(Today|Tomorrow)$/, x => x.toLowerCase()) : mgr ? 'Out' : 'With you'}</span>;
}

function Photo({ r }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let live = true; setUrl(null);
    photoUrl(r.photo).then(u => { if (live) setUrl(u || ''); }, () => { if (live) setUrl(''); });
    return () => { live = false; };
  }, [r.photo]);
  if (url === null) return <div className="rc-photo is-wait"><Icon name="camera" size={18} /><span>Loading photo…</span></div>;
  if (!url) return <div className="rc-photo is-wait"><Icon name="camera" size={18} /><span>Photo not available</span></div>;
  return <a className="rc-photo" href={url} target="_blank" rel="noopener"><img src={url} alt={'Photo of check #' + r.check_no} loading="lazy" decoding="async" /></a>;
}

export function Detail({ r, t, mgr, onRemind, busy }) {
  const s = stateOf(r, t);
  const [pick, setPick] = useState('');
  return (
    <div className="rc-detail" data-rc-detail={r.id}>
      <div className="rc-d-hero">
        <b>{money(r.amount)}</b>
        <small>Check #{r.check_no}{r.check_date ? ', dated ' + fmtDate(r.check_date) : ''}</small>
      </div>
      <dl className="rc-kv">
        {r.address ? <><dt>Job</dt><dd>{r.address}</dd></> : null}
        {r.phone ? <><dt>Phone</dt><dd><a href={'tel:' + String(r.phone).replace(/[^\d+]/g, '')}>{r.phone}</a></dd></> : null}
        <dt>Collected by</dt><dd>{r.created_by_name || 'Unknown'}, {fmtTime(r.created_at)}</dd>
        <dt>Status</dt>
        <dd className={'is-' + s}>{s === 'received' ? 'Received' + (r.received_by_name ? ' by ' + r.received_by_name : '') + (r.received_at ? ', ' + fmtTime(r.received_at) : '')
          : s === 'overdue' ? 'Not received, overdue' : 'Not received yet, ' + (daysOut(r, t) ? plural(daysOut(r, t), 'day') + ' out' : 'logged today')}</dd>
      </dl>
      {r.note ? <blockquote className="rc-note">{r.note}</blockquote> : null}
      {r.photo ? <Photo r={r} /> : null}
      {r.status === 'out' && mgr && (
        <div className="rc-rem">
          <p className="rc-rem-h"><Icon name="bell" size={16} /><span>Remind us <b>{r.remind_on ? fmtDate(r.remind_on) : 'not set'}</b>, 9 AM</span></p>
          <div className="rc-chips" role="group" aria-label="Remind us">
            {REMIND.map(([n, label]) => {
              const d = addDays(today(), n);
              return <button key={n} type="button" className="rc-chip" aria-pressed={r.remind_on === d} disabled={busy} onClick={() => onRemind(d)}>{label}</button>;
            })}
            <label className="rc-chip rc-pick">Pick date
              <input type="date" min={today()} value={pick} aria-label="Pick a reminder date" onChange={e => { setPick(e.target.value); if (e.target.value) onRemind(e.target.value); }} />
            </label>
          </div>
          <p className="rc-hint">If it’s not marked received by then, you and {first(r.created_by_name) || 'the tech'} get a reminder. Every Monday, techs holding checks are reminded to turn them in.</p>
        </div>
      )}
      {r.status === 'out' && !mgr && <p className="rc-hint"><Icon name="info" size={15} />Bring it to the office. The office marks it received when they get it; you’ll get a notification.</p>}
    </div>
  );
}
