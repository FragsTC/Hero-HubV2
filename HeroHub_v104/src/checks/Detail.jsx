// One check: what it is, who has it, where it stands, and (for managers) when to be reminded and Mark received.
// The same body sits in the drawer beside the list on a laptop and in a bottom sheet on a phone (where the sheet's
// footer carries the actions instead).
import React, { useEffect, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { addDays, fmtDate, fmtTime, first, money, photoUrl, plural, stateOf, daysOver, daysOut, today } from './data.js';

const REMIND = [[1, 'Tomorrow'], [2, 'In 2 days'], [7, 'Next week']];
// 'today', 'yesterday', or 'on Sat, Dec 13', to sit inside a sentence.
const onDay = k => { const f = fmtDate(k); return /^(Today|Tomorrow|Yesterday)$/.test(f) ? f.toLowerCase() : 'on ' + f; };

export function initials(n) {
  const p = String(n || '').trim().split(/\s+/).filter(Boolean);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
// A plain grey initials mark for the tech (no pastel colours).
export function Avatar({ name, big }) {
  return <span className={'rc-av' + (big ? ' is-big' : '')} aria-hidden="true">{initials(name)}</span>;
}

export const GROUP = { overdue: 'Overdue', out: 'Still out', received: 'Received' };

export function Status({ r, t, mgr }) {
  const s = stateOf(r, t);
  if (s === 'received') return <span className="rc-st is-ok">Received</span>;
  if (s === 'overdue') { const d = daysOver(r, t); return <span className="rc-st is-bad">{d > 0 ? plural(d, 'day') + ' overdue' : 'Overdue'}</span>; }
  return <span className="rc-st is-wait">{mgr && r.remind_on ? 'Remind ' + fmtDate(r.remind_on).replace(/^(Today|Tomorrow)$/, x => x.toLowerCase()) : mgr ? 'Out' : 'With you'}</span>;
}

export function Photo({ r }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let live = true; setUrl(null);
    photoUrl(r.photo).then(u => { if (live) setUrl(u || ''); }, () => { if (live) setUrl(''); });
    return () => { live = false; };
  }, [r.photo]);
  if (url === null) return <div className="rc-photo is-wait" id={'rc-photo-' + r.id}><Icon name="camera" size={18} /><span>Loading photo…</span></div>;
  if (!url) return <div className="rc-photo is-wait" id={'rc-photo-' + r.id}><Icon name="camera" size={18} /><span>Photo not available</span></div>;
  return <a className="rc-photo" id={'rc-photo-' + r.id} href={url} target="_blank" rel="noopener"><img src={url} alt={'Photo of check #' + r.check_no} loading="lazy" decoding="async" /></a>;
}

export function Detail({ r, t, mgr, onRemind, onReceive, busy, phone }) {
  const s = stateOf(r, t);
  const [pick, setPick] = useState('');
  const who = first(r.created_by_name) || 'the tech';
  return (
    <div className="rc-detail" data-rc-detail={r.id}>
      <div className="rc-chipline">
        <span className={'rc-grp is-' + s}><i className="rc-gdot" />{GROUP[s]}</span>
        <Status r={r} t={t} mgr={mgr} />
      </div>
      <div className="rc-who">
        <Avatar name={r.created_by_name} big />
        <div><p><b>{r.created_by_name || 'Unknown'}</b> <span>collected it {fmtTime(r.created_at).replace(/^(Today|Tomorrow|Yesterday)/, x => x.toLowerCase())}</span></p>
          <small>Check #{r.check_no}{r.check_date ? ', dated ' + fmtDate(r.check_date) : ''}</small></div>
      </div>
      <b className="rc-big">{money(r.amount)}</b>
      <dl className="rc-kv">
        {r.address ? <><dt>Address</dt><dd>{r.address}</dd></> : null}
        {r.phone ? <><dt>Phone</dt><dd><a href={'tel:' + String(r.phone).replace(/[^\d+]/g, '')}>{r.phone}</a></dd></> : null}
        <dt>Status</dt>
        <dd className={'is-' + s}>{s === 'received' ? 'Received' + (r.received_by_name ? ' by ' + r.received_by_name : '') + (r.received_at ? ', ' + fmtTime(r.received_at) : '')
          : s === 'overdue' ? 'Not received, overdue' : 'Not received yet, ' + (daysOut(r, t) ? plural(daysOut(r, t), 'day') + ' out' : 'logged today')}</dd>
        {r.note ? <><dt>Note</dt><dd>{r.note}</dd></> : null}
      </dl>
      {s === 'overdue' && (
        <div className="rc-why" role="note">
          <b><Icon name="info" size={15} />Why it needs you</b>
          <p>{mgr ? 'It was due at the office ' + onDay(r.remind_on) + ' and is not marked received. Check with ' + who + ', then mark it received when you have it.'
            : 'The office expected it ' + onDay(r.remind_on) + '. Bring it in as soon as you can.'}</p>
        </div>
      )}
      {r.photo ? <Photo r={r} /> : null}
      {r.status === 'out' && mgr && (
        <div className="rc-rem" id={'rc-rem-' + r.id}>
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
          <p className="rc-hint">If it’s not marked received by then, you and {who} get a reminder. Every Monday, techs holding checks are reminded to turn them in.</p>
          {!phone && onReceive && (
            <div className="rc-rem-foot">
              <span>Got it at the office?</span>
              <button type="button" className="rh-btn is-primary" disabled={busy} onClick={onReceive}><Icon name="check" size={15} /><span>Mark received</span></button>
            </div>
          )}
        </div>
      )}
      {s === 'received' && <p className="rc-done"><Icon name="check" size={16} /><span>Received at the office{r.received_at ? ' ' + fmtTime(r.received_at).replace(/^(Today|Tomorrow|Yesterday)/, x => x.toLowerCase()) : ''}.</span></p>}
      {r.status === 'out' && !mgr && <p className="rc-hint"><Icon name="info" size={15} />Bring it to the office. The office marks it received when they get it; you’ll get a notification.</p>}
    </div>
  );
}
