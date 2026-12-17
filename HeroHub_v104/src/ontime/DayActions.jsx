// Excuse, Change excuse, Remove excuse and Set result for one tech's day. Used on the Today tab and in a tech's month.
//   const acts = useDayActions(after);  acts.run('excuse', { staff_id, name, day, is_test, row });  render {acts.sheets}
import React, { useEffect, useState } from 'react';
import { snack } from '../home/data/legacy.js';
import { Btn, Choice, Confirm, Field, Icon, TaskSheet, useLast } from './ui.jsx';
import { EXCUSES, dayName, errText, meters, save, whatHappened } from './data.js';

export const ACT_LABEL = { excuse: 'Excuse', change: 'Change excuse', unexcuse: 'Remove excuse', review: 'Set result', rechange: 'Change result' };
const ACT_ICON = { excuse: 'check', change: 'edit' };

export function ActionButtons({ acts, onAct }) {
  if (!acts.length) return null;
  return (
    <div className="ro-acts-row">
      {acts.map(a => <Btn key={a} kind="text" icon={ACT_ICON[a]} onClick={() => onAct(a)} data-ro-act={a}>{ACT_LABEL[a]}</Btn>)}
    </div>
  );
}

function Who({ c }) {
  return <p className="ro-who"><b>{c.name}</b> · {dayName(c.day, true)}{c.is_test ? ' · Test' : ''}</p>;
}
function Note({ id, value, onChange, bad }) {
  return (
    <Field id={id} label="Note" hint="Required. Managers see it; the tech doesn’t.">
      <textarea id={id} rows={3} maxLength={500} value={value} aria-required="true" aria-invalid={bad || undefined} onChange={e => onChange(e.target.value)} data-ro-note />
    </Field>
  );
}

export function useDayActions(after) {
  const [ex, setEx] = useState(null);      // ctx being excused
  const [rv, setRv] = useState(null);      // ctx being reviewed
  const [ask, setAsk] = useState(null);    // confirm
  function done() { if (after) after(); }
  function run(act, c) {
    if (act === 'excuse' || act === 'change') setEx(c);
    else if (act === 'review' || act === 'rechange') setRv(c);
    else if (act === 'unexcuse') setAsk({
      title: 'Remove excuse?', ok: 'Remove excuse', danger: true,
      text: 'Remove the excuse for ' + c.name + ' on ' + dayName(c.day) + '? The day will count again.',
      run: async () => {
        const r = await save('unexcuse', c);
        if (r.error) { snack('Couldn’t remove it. ' + errText(r.error), { kind: 'error' }); return false; }
        snack('Excuse removed'); done(); return true;
      }
    });
  }
  const sheets = <>
    <ExcuseSheet c={ex} onClose={() => setEx(null)} onDone={done} />
    <ReviewSheet c={rv} onClose={() => setRv(null)} onDone={done} />
    <Confirm ask={ask} onClose={() => setAsk(null)} />
  </>;
  return { run, sheets };
}

function ExcuseSheet({ c: open, onClose, onDone }) {
  const c = useLast(open), r = c && c.row;
  const [reason, setReason] = useState(''), [note, setNote] = useState(''), [bad, setBad] = useState(false);
  useEffect(() => { if (open) { setReason((r && r.excuse_reason) || ''); setNote((r && r.excuse_note) || ''); setBad(false); } }, [open]);
  async function go() {
    if (!reason) { snack('Pick a reason.', { kind: 'error' }); return false; }
    if (!note.trim()) { setBad(true); snack('Add a note.', { kind: 'error' }); return false; }
    const res = await save('excuse', { staff_id: c.staff_id, day: c.day, reason, note: note.trim(), is_test: c.is_test });
    if (res.error) { snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return false; }
    snack('Day excused'); onDone(); return true;
  }
  return (
    <TaskSheet open={!!open} title={r && r.excuse_reason ? 'Change excuse' : 'Excuse this day'} onClose={onClose} wide actions={[{ label: 'Save excuse', run: go }]}>
      {c && <>
        <Who c={c} />
        <p className="ro-said">{whatHappened(r)}</p>
        {!r && <p className="ro-hint">Excusing saves this day as excused. If they check in later that day, the check-in is kept with the excuse.</p>}
        <div className="rc-field"><span>Reason</span><Choice name="reason" label="Reason" options={EXCUSES} value={reason} onChange={setReason} /></div>
        <Note id="ro-ex-note" value={note} onChange={v => { setNote(v); setBad(false); }} bad={bad} />
        <p className="ro-hint">Excused days don’t count toward late starts.{c.is_test ? ' Test check-ins never count either way.' : ''}</p>
      </>}
    </TaskSheet>
  );
}

function ReviewSheet({ c: open, onClose, onDone }) {
  const c = useLast(open), r = c && c.row;
  const [res, setRes] = useState(''), [note, setNote] = useState(''), [bad, setBad] = useState(false);
  useEffect(() => { if (open) { setRes((r && r.review_result) || ''); setNote((r && r.review_note) || ''); setBad(false); } }, [open]);
  async function send(result, n) {
    const out = await save('review', { staff_id: c.staff_id, day: c.day, result, note: n, is_test: c.is_test });
    if (out.error) { snack('Couldn’t save. ' + errText(out.error), { kind: 'error' }); return false; }
    snack(result ? 'Result saved' : 'Result cleared'); onDone(); return true;
  }
  const actions = [];
  if (r && r.review_result) actions.push({ label: 'Clear result', kind: 'danger', run: () => send(null, null) });
  actions.push({ label: 'Save result', run: () => {
    if (!res) { snack('Pick On time or Late.', { kind: 'error' }); return false; }
    if (!note.trim()) { setBad(true); snack('Add a note.', { kind: 'error' }); return false; }
    return send(res, note.trim());
  } });
  return (
    <TaskSheet open={!!open} title="Set result" onClose={onClose} wide actions={actions}>
      {c && r && <>
        <Who c={c} />
        <p className="ro-said">{whatHappened(r) + (r.result === 'needs_review' ? ' The first job’s address wasn’t found on the map.' : ' The GPS signal was weak (within ' + meters(r.accuracy_m) + ').')}</p>
        <div className="rc-field"><span>Count this day as</span><Choice name="result" label="Count this day as" options={[['on_time', 'On time'], ['late', 'Late']]} value={res} onChange={setRes} /></div>
        <Note id="ro-rv-note" value={note} onChange={v => { setNote(v); setBad(false); }} bad={bad} />
        <p className="ro-hint"><Icon name="info" size={14} /> The original result stays on record. Or close this and excuse the day instead.</p>
      </>}
    </TaskSheet>
  );
}
