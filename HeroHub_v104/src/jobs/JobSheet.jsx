// One job from the Jobs page (a click on the day grid, a Week row or a Month drill): when, who, where, the line items,
// the notes typed in ServiceMinder and who is on it. Read only; nothing is saved from here. The content comes from the
// legacy file as plain data (hqSm.jobView); the sheet is the shared one from src/checks. ?jobs=old keeps the old sheet.
import React from 'react';
import * as m from 'motion/react-m';
import { Icon, Button } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';

// ServiceMinder text: **bold** stays bold, line breaks stay line breaks, everything else is plain text.
export function Rich({ text }) {
  return String(text || '').split('\n').map((line, n) => (
    <React.Fragment key={n}>
      {n > 0 && <br />}
      {line.split(/\*\*([^*\n]+)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part.replace(/\*\*/g, '')))}
    </React.Fragment>
  ));
}

const IN = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } };
const step = n => ({ duration: 0.25, ease: 'easeOut', delay: 0.04 * n });

export function JobSheet({ job, onClose }) {
  const j = job;
  const chips = j ? [
    j.cary && { t: 'Cary', tone: '', key: 'cary' },
    j.canceled ? { t: 'Canceled', tone: 'bad', key: 'cx' } : j.done && { t: 'Done', tone: 'ok', key: 'done' },
    ...j.looks.map(l => ({ t: l, tone: 'warn', key: 'l-' + l }))
  ].filter(Boolean) : [];
  return (
    <Sheet open={!!j} title={j ? j.title : ''} label={j ? j.name + ', ' + j.title : ''} onClose={onClose} className="sjs-layer"
      footer={j ? (
        <div className="rc-acts">
          {j.map && <a className="rh-btn is-ghost" data-sjs="map" href={j.map} target="_blank" rel="noopener"><Icon name="pin" size={15} /><span>Map</span></a>}
          {j.tel && <a className="rh-btn is-primary" data-sjs="call" href={'tel:' + j.tel}><span>Call</span></a>}
          <Button kind="ghost" onClick={onClose}>Close</Button>
        </div>
      ) : null}>
      {j && (
        <div className="sjs" data-sjs-job={j.id}>
          <m.div className="sjs-top" {...IN} transition={step(0)}>
            {j.when && <span className="sjs-when">{j.when}</span>}
            {chips.length > 0 && <span className="sjs-chips">{chips.map(c => <span key={c.key} className={'sjs-chip' + (c.tone ? ' is-' + c.tone : '')}>{c.t}</span>)}</span>}
          </m.div>
          <m.div {...IN} transition={step(1)}>
            <h3 className="sjs-name" data-no-tc>{j.name}</h3>
            {j.addr && <p className="sjs-addr">{j.addr}</p>}
            {j.service && <p className="sjs-svc">{j.service}</p>}
          </m.div>
          {(j.lines.length > 0 || j.total) && (
            <m.div className="sjs-lines" {...IN} transition={step(2)}>
              {j.lines.map((l, n) => (
                <div className="sjs-line" key={n}>
                  <div className="sjs-lr"><span>{l.name}</span><span>{l.price}</span></div>
                  {l.desc && <p className="sjs-ld"><Rich text={l.desc} /></p>}
                  {l.notes && <p className="sjs-ld"><b>Note:</b> <Rich text={l.notes} /></p>}
                </div>
              ))}
              {j.total && <div className="sjs-lr sjs-tot"><span>Total</span><span>{j.total}</span></div>}
            </m.div>
          )}
          {j.custNotes && (
            <m.div className="sjs-notes" data-sjs-notes="cust" {...IN} transition={step(3)}>
              <h4>Customer notes</h4><p><Rich text={j.custNotes} /></p>
            </m.div>
          )}
          {j.intNotes.length > 0 && (
            <m.div className="sjs-notes is-int" data-sjs-notes="int" {...IN} transition={step(4)}>
              <h4>Internal notes</h4>{j.intNotes.map((x, n) => <p key={n}><Rich text={x} /></p>)}
            </m.div>
          )}
          <m.p className="sjs-crew" {...IN} transition={step(5)}>
            {j.crew.length ? 'On the job: ' + j.crew.join(', ') : 'No one is on this job in ServiceMinder'}
          </m.p>
        </div>
      )}
    </Sheet>
  );
}
