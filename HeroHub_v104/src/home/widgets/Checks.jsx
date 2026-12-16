// Checks collected at jobs that the office has not received yet. One dot per check, coloured by how long it has been
// out. Managers mark one received from here (with Undo); a tech sees the checks they still have to turn in.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { checksOut, receiveCheck } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Button, Calm, Card, LinkButton, Loading, Row, SPRING, Stale, Ticker } from '../ui/index.jsx';
import { daysBetween, errText, firstName, money, plural, shortDate, ymd } from '../util.js';

function age(c, t) { return Math.max(0, daysBetween(c.date || t, t)); }
function tone(c, t) { return c.remindOn && c.remindOn < t ? 'bad' : age(c, t) >= 7 ? 'warn' : 'ok'; }

export function Checks({ area }) {
  const { user, isManager } = useAuth();
  const state = useResource(checksOut);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const t = ymd();
  const rows = useMemo(() => (state.data || []).filter(c => isManager || c.by === user.uid)
    .sort((a, b) => (tone(b, t) === 'bad') - (tone(a, t) === 'bad') || age(b, t) - age(a, t)), [state.data, isManager, user.uid, t]);
  const sum = rows.reduce((a, c) => a + c.amount, 0);
  const late = rows.filter(c => tone(c, t) === 'bad').length;

  async function receive(c) {
    setBusy(c.id);
    const before = state.data;
    mutate(checksOut, d => d.filter(x => x.id !== c.id));
    try {
      await receiveCheck(c.id);
      snack('Marked ' + money(c.amount) + ' from ' + (c.customer || 'the customer') + ' received', { action: 'Undo', ms: 6000, onAction: () => {
        receiveCheck(c.id, true).then(() => reload(checksOut)).catch(e => snack('Couldn\u2019t undo. ' + errText(e), { kind: 'error' }));
      } });
    } catch (e) {
      mutate(checksOut, () => before);
      snack('That didn\u2019t save. ' + errText(e), { kind: 'error' });
    } finally { setBusy(null); }
  }

  const first = state.data === undefined;
  return (
    <Card area={area} title={isManager ? 'Checks' : 'My checks'} icon="cheque" count={late} tone={late ? 'alert' : ''} action={<LinkButton onClick={() => go('checks')}>Open</LinkButton>}>
      {first ? <Loading /> : !rows.length ? <Calm sub={isManager ? 'Every check logged has been received.' : 'Nothing to bring to the office.'}>{isManager ? 'No checks waiting' : 'No checks to turn in'}</Calm> : (
        <>
          <div className="rh-hero is-flat">
            <div className="rh-hero-text">
              <Ticker value={sum} format={n => money(n)} className="rh-big" />
              <small>{plural(rows.length, 'check')} {isManager ? 'not received' : 'to turn in'}{late ? ' \u00b7 ' + late + ' overdue' : ''}</small>
            </div>
          </div>
          <div className="rh-dots is-checks" role="img" aria-label={plural(rows.length, 'check') + ' out, ' + late + ' overdue'}>
            {rows.slice(0, 40).map((c, i) => (
              <m.button type="button" key={c.id} className={'rh-checkdot is-' + tone(c, t) + (open === c.id ? ' is-on' : '')} aria-label={money(c.amount) + ' from ' + c.customer + ', out ' + plural(age(c, t), 'day')}
                onClick={() => setOpen(open === c.id ? null : c.id)} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} whileTap={{ scale: 0.85 }}
                transition={Object.assign({}, SPRING, { delay: Math.min(0.3, i * 0.02) })} />
            ))}
          </div>
          <ul className="rh-list">
            <AnimatePresence initial={false} mode="popLayout">
              {rows.slice(0, 4).concat(rows.slice(4).filter(c => c.id === open)).map(c => (
                <Row key={c.id} id={c.id} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} tone={tone(c, t) === 'bad' ? 'bad' : ''}
                  lead={<span className={'rh-dot is-' + tone(c, t)} />} title={c.customer || 'Check'}
                  meta={(tone(c, t) === 'bad' ? 'Overdue \u00b7 ' : '') + (isManager && c.byName ? firstName(c.byName) + ' \u00b7 ' : '') + (age(c, t) === 0 ? 'Today' : 'Out ' + plural(age(c, t), 'day'))}
                  end={<b className="rh-amt">{money(c.amount)}</b>}>
                  <dl className="rh-facts">
                    <div><dt>Amount</dt><dd>{money(c.amount, true)}</dd></div>
                    {c.no && <div><dt>Check number</dt><dd>{c.no}</dd></div>}
                    {c.date && <div><dt>Collected</dt><dd>{shortDate(c.date)}{c.byName ? ' by ' + c.byName : ''}</dd></div>}
                    {c.remindOn && <div><dt>Remind on</dt><dd>{shortDate(c.remindOn)}</dd></div>}
                    {c.note && <div><dt>Note</dt><dd>{c.note}</dd></div>}
                  </dl>
                  <div className="rh-acts">
                    {isManager && <Button icon="check" busy={busy === c.id} onClick={() => receive(c)}>Mark received</Button>}
                    <Button kind="ghost" onClick={() => go('checks', () => { if (window.hqChecks && window.hqChecks.open) window.hqChecks.open(c.id); })}>Open check</Button>
                  </div>
                </Row>
              ))}
            </AnimatePresence>
          </ul>
          {rows.length > 4 && <button type="button" className="rh-more" onClick={() => go('checks')}>{rows.length - 4} more on the Checks page</button>}
        </>
      )}
      <Stale state={state} />
    </Card>
  );
}
