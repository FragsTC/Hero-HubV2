// Checks collected at jobs that the office has not received yet. One dot per check, coloured by how long it has been
// out. Managers mark one received from here (with Undo); a tech sees the checks they still have to turn in.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { checksOut, receiveCheck } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Button, Card, Icon, LinkButton, Loading, Ring, Row, SPRING, Stale, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { daysBetween, errText, firstName, money, plural, shortDate, ymd } from '../util.js';

function age(c, t) { return Math.max(0, daysBetween(c.date || t, t)); }
function tone(c, t) { return c.remindOn && c.remindOn < t ? 'bad' : age(c, t) >= 7 ? 'warn' : 'ok'; }

export function Checks({ area }) {
  const { user, isManager } = useAuth();
  const size = useSize(area), max = size === 's' ? 3 : size === 'm' ? 4 : 7;
  const state = useResource(checksOut);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const t = ymd();
  const rows = useMemo(() => (state.data || []).filter(c => isManager || c.by === user.uid)
    .sort((a, b) => (tone(b, t) === 'bad') - (tone(a, t) === 'bad') || age(b, t) - age(a, t)), [state.data, isManager, user.uid, t]);
  const sum = rows.reduce((a, c) => a + c.amount, 0);
  const late = rows.filter(c => tone(c, t) === 'bad').length;
  const band = k => rows.filter(c => tone(c, t) === k);
  const bands = [['ok', '0 to 6 days'], ['warn', '7+ days'], ['bad', 'Overdue']].map(k => k.concat([band(k[0]).length, band(k[0]).reduce((a, c) => a + c.amount, 0)]));
  const oldest = rows.reduce((a, c) => Math.max(a, age(c, t)), 0);
  // Who is holding checks, most money first (managers only).
  const holders = useMemo(() => { const by = {}; rows.forEach(c => { const k = c.byName || ''; const h = by[k] = by[k] || { name: k, n: 0, sum: 0, late: 0 }; h.n++; h.sum += c.amount; if (tone(c, t) === 'bad') h.late++; });
    return Object.values(by).sort((a, b) => b.sum - a.sum); }, [rows, t]);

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
      {first ? <Loading /> : !rows.length ? (
        // Nothing out: a closed green ring and one line, so the card still reads as a finished state.
        <div className="rh-hero is-done">
          <Ring value={1} max={1} size={104} stroke={10} label="Every check has been received"><Icon name="tick" size={34} /></Ring>
          <div className="rh-hero-text">
            <span className="rh-big">$0</span>
            <small>{isManager ? 'No checks waiting' : 'No checks to turn in'}</small>
            <small className="rh-dim">{isManager ? 'Every check logged has been received.' : 'Nothing to bring to the office.'}</small>
          </div>
        </div>
      ) : (
        <div className="rh-split">
          <div className="rh-split-a">
            <div className="rh-hero">
              {/* The ring is the share of checks that are not overdue; the middle is how many are out. */}
              <Ring value={rows.length - late} max={rows.length} size={104} stroke={10} color="var(--rh-ok)" label={plural(rows.length, 'check') + ' out, ' + late + ' overdue'}>
                <b className="rh-ring-n">{rows.length}</b><small className="rh-ring-l">{rows.length === 1 ? 'check' : 'checks'}</small>
              </Ring>
              <div className="rh-hero-text">
                <Ticker value={sum} format={n => money(n)} className="rh-big" />
                <small>{isManager ? 'not received yet' : 'to turn in'}</small>
                {late ? <small className="rh-bad-t">{late} overdue</small> : <small className="rh-dim">None overdue</small>}
              </div>
            </div>
            <div className="rh-dots is-checks" role="group" aria-label={plural(rows.length, 'check') + ' out. Pick one to open it.'}>
              {rows.slice(0, 40).map((c, i) => (
                <m.button type="button" key={c.id} className={'rh-checkdot is-' + tone(c, t) + (open === c.id ? ' is-on' : '')} aria-label={money(c.amount) + ' from ' + c.customer + ', out ' + plural(age(c, t), 'day')}
                  title={(c.customer || 'Check') + ', ' + money(c.amount) + ', out ' + plural(age(c, t), 'day')}
                  onClick={() => setOpen(open === c.id ? null : c.id)} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} whileTap={{ scale: 0.85 }}
                  transition={Object.assign({}, SPRING, { delay: Math.min(0.3, i * 0.02) })} />
              ))}
            </div>
            {/* How old the money is: one tile per age band, with the count and the dollars in it. */}
            <dl className="rh-bands" aria-label="Checks by age">
              {bands.map(k => (
                <div key={k[0]} className={'is-' + k[0] + (k[2] ? '' : ' is-none')}><dt><i className={'rh-dot is-' + k[0]} />{k[1]}</dt><dd>{k[2]}</dd><small>{k[2] ? money(k[3]) : 'None'}</small></div>
              ))}
            </dl>
          </div>
          <div className="rh-split-b">
            <ul className="rh-list">
              <AnimatePresence initial={false} mode="popLayout">
                {rows.slice(0, max).concat(rows.slice(max).filter(c => c.id === open)).map(c => (
                  <Row key={c.id} id={c.id} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} tone={tone(c, t) === 'bad' ? 'bad' : ''}
                    lead={<span className={'rh-dot is-' + tone(c, t)} />} title={c.customer || 'Check'}
                    meta={(isManager && c.byName ? firstName(c.byName) + ' \u00b7 ' : '') + (age(c, t) === 0 ? 'Today' : 'Out ' + plural(age(c, t), 'day'))}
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
            {rows.length > max && <button type="button" className="rh-more" onClick={() => go('checks')}>{rows.length - max} more on the Checks page</button>}
            {isManager && holders.length > 0 && (size !== 's' || rows.length <= 2) && (
              <div className="rh-holders">
                <h3 className="rh-sub">Who has them<span>Oldest out {plural(oldest, 'day')}</span></h3>
                <ul>{holders.slice(0, size === 's' ? 3 : 5).map(h => <li key={h.name}><b>{firstName(h.name) || 'Unknown'}</b><span>{plural(h.n, 'check')}{h.late ? <em> · {h.late} overdue</em> : null}</span><i>{money(h.sum)}</i></li>)}</ul>
              </div>
            )}
            {!isManager && <p className="rh-note"><Icon name="info" size={15} />Hand these in at the office. A manager marks each one received.</p>}
          </div>
        </div>
      )}
      <Stale state={state} />
    </Card>
  );
}
