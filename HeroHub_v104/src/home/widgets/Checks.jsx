// Checks collected at jobs that the office has not received yet, as a list and an inspector: pick a check on the left,
// read it and act on it on the right (underneath on a narrow card). Managers mark one received in one tap, with Undo
// in the same place; a tech sees the checks they still have to turn in.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../data/resource.js';
import { checksOut, receiveCheck } from '../data/loaders.js';
import { go, snack } from '../data/legacy.js';
import { Avatar, Button, Card, Icon, LinkButton, Loading, Pills, Ring, SPRING, Stale, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { daysBetween, errText, firstName, money, plural, shortDate, ymd } from '../util.js';

function age(c, t) { return Math.max(0, daysBetween(c.date || t, t)); }
function tone(c, t) { return c.remindOn && c.remindOn < t ? 'bad' : age(c, t) >= 7 ? 'warn' : 'ok'; }
const out = (c, t) => (age(c, t) === 0 ? 'Today' : age(c, t) === 1 ? '1 day out' : age(c, t) + ' days out');
const BADGE = { bad: 'Overdue', warn: '7+ days', ok: 'Recent' };
const FADE = { duration: 0.16, ease: 'easeOut' };

export function Checks({ area }) {
  const { user, isManager } = useAuth();
  const size = useSize(area);
  const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 719px)').matches;
  const max = size === 's' ? 3 : phone ? 4 : size === 'm' ? 5 : 6;   // a phone is one column whatever the size, so keep the list short there
  const state = useResource(checksOut);
  const [pick, setPick] = useState(null);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);      // the check just marked received, kept in the inspector so Undo is right there
  const doneTimer = useRef(0);
  useEffect(() => () => clearTimeout(doneTimer.current), []);
  const t = ymd();
  const all = useMemo(() => (state.data || []).filter(c => isManager || c.by === user.uid)
    .sort((a, b) => (tone(b, t) === 'bad') - (tone(a, t) === 'bad') || age(b, t) - age(a, t)), [state.data, isManager, user.uid, t]);
  const n = k => all.filter(c => tone(c, t) === k).length;
  const late = n('bad');
  const rows = filter === 'all' ? all : all.filter(c => tone(c, t) === filter);
  const shown = rows.slice(0, max).concat(rows.slice(max).filter(c => c.id === pick));
  const sel = done ? null : rows.find(c => c.id === pick) || rows[0] || null;
  const sum = all.reduce((a, c) => a + c.amount, 0);
  // A filter that has emptied (its last check was received) falls back to All.
  useEffect(() => { if (filter !== 'all' && all.length && !rows.length) setFilter('all'); }, [filter, all.length, rows.length]);

  async function receive(c) {
    setBusy(c.id);
    const before = state.data;
    mutate(checksOut, d => d.filter(x => x.id !== c.id));
    try {
      await receiveCheck(c.id);
      setDone(c); setPick(null);
      clearTimeout(doneTimer.current);
      doneTimer.current = setTimeout(() => setDone(null), 8000);
      snack('Marked ' + money(c.amount) + ' from ' + (c.customer || 'the customer') + ' received', { action: 'Undo', ms: 6000, onAction: () => undo(c) });
    } catch (e) {
      mutate(checksOut, () => before);
      snack('That didn\u2019t save. ' + errText(e), { kind: 'error' });
    } finally { setBusy(null); }
  }
  function undo(c) {
    clearTimeout(doneTimer.current); setDone(null); setBusy(c.id);
    receiveCheck(c.id, true).then(() => { setPick(c.id); return reload(checksOut); }).catch(e => snack('Couldn\u2019t undo. ' + errText(e), { kind: 'error' })).then(() => setBusy(null));
  }
  const choose = id => { clearTimeout(doneTimer.current); setDone(null); setPick(id); };
  const openCheck = c => go('checks', () => { if (window.hqChecks && window.hqChecks.open) window.hqChecks.open(c.id); });

  const first = state.data === undefined;
  const filters = [{ id: 'all', label: 'All', n: all.length }, { id: 'bad', label: 'Overdue', n: n('bad') }, { id: 'warn', label: '7+ days', n: n('warn') }, { id: 'ok', label: 'Recent', n: n('ok') }]
    .filter(f => f.id === 'all' || f.n > 0);
  return (
    <Card area={area} title={isManager ? 'Checks' : 'My checks'} icon="cheque" count={late} tone={late ? 'alert' : ''} action={<LinkButton onClick={() => go('checks')}>Open</LinkButton>}>
      {first ? <Loading /> : !all.length && !done ? (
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
        <div className="rh-md" data-rh-out={all.length}>
          <div className="rh-md-list">
            <div className="rh-fig-row">
              <div className="rh-fig">
                <Ticker value={sum} format={v => money(v)} className="rh-big" />
                <small>{plural(all.length, 'check')} {isManager ? 'not received yet' : 'to turn in'}{late ? <b className="rh-bad-t"> · {late} overdue</b> : null}</small>
              </div>
              {filters.length > 2 && <Pills id={'checks-' + area} label="Show checks by age" options={filters} value={filter} onChange={f => { setFilter(f); choose(null); }} />}
            </div>
            <ul className="rh-crows" aria-label="Checks out. Pick one to see it.">
              <AnimatePresence initial={false} mode="popLayout">
                {shown.map(c => {
                  const on = !!sel && sel.id === c.id, k = tone(c, t);
                  return (
                    <m.li key={c.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 24 }} transition={SPRING}>
                      <button type="button" aria-pressed={on} data-rh-row={c.id} className={'rh-crow' + (on ? ' is-on' : '')} onClick={() => choose(c.id)}>
                        {on && <m.span layoutId={'rh-crow-' + area} className="rh-crow-bg" transition={SPRING} />}
                        <Avatar name={isManager ? c.byName : c.customer} />
                        <span className="rh-crow-text"><b>{c.customer || 'Check'}</b><small>{(isManager && c.byName ? firstName(c.byName) + ' \u00b7 ' : '') + out(c, t)}</small></span>
                        <span className={'rh-badge is-' + k}><i />{BADGE[k]}</span>
                        <b className="rh-amt">{money(c.amount)}</b>
                      </button>
                    </m.li>
                  );
                })}
              </AnimatePresence>
            </ul>
            {rows.length > shown.length && <button type="button" className="rh-more" onClick={() => go('checks')}>{rows.length - shown.length} more on the Checks page</button>}
          </div>
          <div className="rh-md-pane" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {done ? (
                <m.div key="done" className="rh-insp is-done" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={FADE}>
                  <span className="rh-insp-tick"><Icon name="tick" size={26} /></span>
                  <b>{money(done.amount, true)} received</b>
                  <small>{done.customer || 'Check'}{done.no ? ' \u00b7 check ' + done.no : ''}</small>
                  <div className="rh-acts"><Button kind="ghost" busy={busy === done.id} onClick={() => undo(done)} label={'Undo marking ' + (done.customer || 'this check') + ' received'}>Undo</Button></div>
                </m.div>
              ) : sel ? (
                <m.div key={sel.id} className="rh-insp" data-rh-insp={sel.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={FADE}>
                  <div className="rh-insp-head">
                    <div><small>Check{sel.no ? ' ' + sel.no : ''}</small><b>{sel.customer || 'Check'}</b></div>
                    <span className={'rh-badge is-solid is-' + tone(sel, t)}><i />{BADGE[tone(sel, t)]}</span>
                  </div>
                  <dl className="rh-tiles">
                    <div><dt>Collected</dt><dd>{sel.date ? shortDate(sel.date) : 'No date'}</dd><small>{sel.byName ? 'by ' + firstName(sel.byName) : '\u00a0'}</small></div>
                    <div><dt>Out</dt><dd>{plural(age(sel, t), 'day')}</dd><small>{age(sel, t) >= 7 ? 'Over a week' : 'Under a week'}</small></div>
                    <div className={tone(sel, t) === 'bad' ? 'is-bad' : ''}><dt>Remind on</dt><dd>{sel.remindOn ? shortDate(sel.remindOn) : 'Not set'}</dd><small>{sel.remindOn ? (sel.remindOn < t ? 'Passed' : 'Coming up') : '\u00a0'}</small></div>
                  </dl>
                  {sel.note && <p className="rh-insp-note">{sel.note}</p>}
                  {isManager && sel.byName && (() => {
                    const also = all.filter(c => c.byName === sel.byName && c.id !== sel.id);
                    return (
                      <div className="rh-insp-also">
                        <h3 className="rh-sub">{also.length ? 'Also with ' + firstName(sel.byName) : firstName(sel.byName) + ' has no other checks out'}{also.length > 0 && <span>{money(also.reduce((x, c) => x + c.amount, 0))}</span>}</h3>
                        {also.length > 0 && <ul>{also.slice(0, 3).map(c => (
                          <li key={c.id}><button type="button" onClick={() => { setFilter('all'); choose(c.id); }}><i className={'rh-dot is-' + tone(c, t)} /><b>{c.customer || 'Check'}</b><span>{out(c, t)}</span><em>{money(c.amount)}</em></button></li>
                        ))}</ul>}
                      </div>
                    );
                  })()}
                  {!isManager && <p className="rh-insp-note"><Icon name="info" size={15} />Hand this in at the office. A manager marks it received.</p>}
                  {isManager && <button type="button" className="rh-more rh-insp-open" onClick={() => openCheck(sel)}>Open this check</button>}
                  <div className="rh-insp-foot">
                    <div><small>Amount</small><b>{money(sel.amount, true)}</b></div>
                    <div className="rh-acts">
                      {isManager ? <Button icon="check" busy={busy === sel.id} onClick={() => receive(sel)}>Mark received</Button>
                        : <Button kind="ghost" onClick={() => openCheck(sel)}>Open check</Button>}
                    </div>
                  </div>
                </m.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>
      )}
      <Stale state={state} />
    </Card>
  );
}
