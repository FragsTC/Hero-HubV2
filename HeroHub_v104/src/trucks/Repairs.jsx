// Open repairs: every failed check that is not fixed yet (js/truck-repairs.js works them out, including older failed
// checks that never got a repair record). Managers see the whole fleet; a tech sees the trucks they drive. A row opens
// the repair (its timeline, owner, part order and "Back in service"), which is still the dialog in js/truck-repairs.js.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { R, F, checkName, fileUrl, plural } from './data.js';
import { Avatar } from '../checks/Detail.jsx';

function age(ts) {
  if (!ts) return '';
  const d = Math.floor((Date.now() - ts) / 86400000);
  return d < 1 ? 'Today' : d === 1 ? '1 day' : d + ' days';
}
const TONE = { fixed: 'ok', assigned: 'pri', ordered: 'warn' };
export const repairTone = r => TONE[r.status] || (r.must ? 'bad' : 'warn');

export function Thumb({ file, icon }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true; setUrl('');
    if (file && file.path) fileUrl(file.bucket, file.path).then(u => { if (live) setUrl(u || ''); });
    return () => { live = false; };
  }, [file && file.path]);
  return <span className="rk-thumb" aria-hidden="true">{url ? <img src={url} alt="" onError={() => setUrl('')} /> : <Icon name={icon} size={18} />}</span>;
}

export function Repairs({ list, truck, mgr, onAll }) {
  const must = list.filter(r => r.must).length;
  const open = id => { try { R().open(id); } catch (e) { console.warn(e); } };
  return (
    <div className="rk-rep">
      {(truck || must > 0) && (
        <p className="rk-note">
          {must > 0 && <span className="rk-bad-t">{plural(must, 'repair')} keep{must === 1 ? 's' : ''} a truck out of service.</span>}
          {truck && <> Showing {truck}. <button type="button" className="rh-link rk-inline" onClick={onAll}>Show every truck</button></>}
        </p>
      )}
      {!list.length ? (
        <p className="rk-gempty">{truck ? 'No open repairs on ' + truck + '.' : mgr ? 'No open repairs. Failed checks on an inspection show up here.' : 'Nothing is waiting on a fix for your truck.'}</p>
      ) : (
        <div className="rk-table" role="list">
          <div className="rk-rrow rk-th" aria-hidden="true"><span /><span>Repair</span><span>Status</span><span>Owner</span><span>Age</span></div>
          <AnimatePresence initial={false}>
            {list.map(r => {
              const file = (r.files || [])[0];
              const title = r.label ? checkName(r.label) : r.note || 'Note on inspection';
              const st = R().stepName(r);
              return (
                <m.div key={r.id} role="listitem" layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }} transition={SPRING}>
                  <button type="button" className="rk-rrow" data-rk-repair={r.id} onClick={() => open(r.id)}
                    aria-label={[title, r.truck, r.must ? 'must pass' : '', st, r.ownerName ? 'owner ' + r.ownerName : 'no owner', age(r.reportedAt)].filter(Boolean).join(', ')}>
                    <Thumb file={file} icon={r.must ? 'alert-triangle' : 'tool'} />
                    <span className="rk-tx"><b>{title}</b><small>{r.truck}{r.must ? <>, <em className="rk-must">Must pass</em></> : null}{r.label && r.note ? ', ' + r.note : ''}</small></span>
                    <span className="rk-stc"><span className={'rk-st is-' + repairTone(r)}><i />{st}</span></span>
                    <span className="rk-own">{r.ownerName ? <><Avatar name={r.ownerName} /><span>{r.ownerName}</span></> : <span className="rk-none">No owner</span>}</span>
                    <span className="rk-when" title={r.reportedAt ? 'Reported ' + F().shortDate(F().dateOf(r.reportedAt)) : ''}>{age(r.reportedAt)}</span>
                  </button>
                </m.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
