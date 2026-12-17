// One inspection: the result, who did it, engine hours and mileage, and each check that did not pass with its note and
// photos. Managers can mark an open one resolved (the resolve dialog in js/app.js, which also closes its repairs).
import React from 'react';
import { Icon, Button } from '../home/ui/index.jsx';
import { F, MT, checkName } from './data.js';
import { Sheet } from '../checks/Sheet.jsx';
import { Tone } from './Fleet.jsx';
import { Thumb } from './Repairs.jsx';
import { Files } from './Maint.jsx';
import { statusText, statusTone, openStatus } from './History.jsx';

export function View({ x, mgr, onClose, onResolve }) {
  const f = F();
  const issues = x ? f.issueList(x) : [];
  return (
    <Sheet open={!!x} title={x ? x.truck + ', ' + f.when(x.date, x.ts, true) : ''} onClose={onClose} className="rk-layer"
      footer={x ? (
        <div className="rc-acts">
          {mgr && openStatus(x.status) && <Button icon="check" onClick={() => onResolve(x.id)}>Mark resolved</Button>}
          <Button kind="ghost" onClick={onClose}>Close</Button>
        </div>
      ) : null}>
      {x && (
        <div className="rk-view" data-rk-view={x.id}>
          <dl className="rk-dl">
            <dt>Result</dt><dd><Tone tone={statusTone(x.status)}>{statusText(x.status)}</Tone></dd>
            <dt>Inspected by</dt><dd>{x.employee || '\u2014'}</dd>
            <dt>Engine hours</dt><dd>{x.odometer || '\u2014'}</dd>
            {x.mileage ? <><dt>Truck mileage</dt><dd>{MT() ? MT().miles(x.mileage) : x.mileage} mi</dd></> : null}
            <dt>Checklist</dt><dd>{(x.checks || []).length} passed{(x.failedItems || []).length ? ', ' + x.failedItems.length + ' not passed' : ''}</dd>
            {x.status === 'Resolved' && <><dt>Resolved</dt><dd>{[x.resolvedBy, x.resolutionNote].filter(Boolean).join(', ') || 'Yes'}</dd></>}
          </dl>
          {issues.length ? (
            <ul className="rk-issues">
              {issues.map((i, n) => (
                <li key={n}>
                  <Thumb file={(i.files || [])[0]} icon={i.must ? 'alert-triangle' : 'info'} />
                  <span className="rk-tx"><b>{i.label ? checkName(i.label) : 'Note'}{i.must ? <em className="rk-must"> Must pass</em> : null}</b>
                    {i.note && <small>{i.note}</small>}
                    {(i.files || []).length > 0 && <Files files={i.files} />}</span>
                </li>
              ))}
            </ul>
          ) : <p className="rk-calm"><Icon name="check" size={16} />No issues noted.</p>}
        </div>
      )}
    </Sheet>
  );
}
