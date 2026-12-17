// "Add to <manager>": an item for another manager's board. It lands in their From others and they get a notification.
// The legacy file reads their columns (priority labels, due, notes) and makes the save (hqBoards.data.sendCols / send).
import React, { useEffect, useState } from 'react';
import { FormSheet, Field } from './forms.jsx';
import { BD } from './store.js';

export function SendTo({ uid, close }) {
  const d = BD(), b = d.boardOf(uid), person = d.staffBy(uid);
  const first = d.firstName(person && person.display_name) || d.firstName(b && b.owner_name) || 'their';
  const [cols, setCols] = useState(null), [err, setErr] = useState('');
  const [f, setF] = useState({ title: '', pri: '', due: '', notes: '' });
  const set = (k, v) => setF(o => Object.assign({}, o, { [k]: v }));
  useEffect(() => { let live = true; if (b) d.sendCols(b.id).then(r => { if (!live) return; if (r.error) setErr('Couldn’t read ' + first + '’s board: ' + r.error); else setCols(r); }); return () => { live = false; }; }, [uid]);
  if (!b) return null;
  const pri = cols && cols.pri ? d.labelsOf(cols.pri) : [];
  return (
    <FormSheet open title={'Add to ' + (b.name || first + '’s board')} sub={'It goes into ' + first + '’s From others and they get a notification. You can follow it under Sent to others.'}
      ok="Add item" okBusy="Adding…" name="sendto" onClose={close}
      run={async () => err || (await d.send(uid, { title: f.title, pri: f.pri, due: f.due, notes: f.notes, cols: cols && cols.cols })).error}>
      <Field label="Title"><input maxLength={200} autoComplete="off" placeholder="What needs doing?" value={f.title} onChange={e => set('title', e.target.value)} data-rc-autofocus data-rb-sendtitle /></Field>
      <div className="rb-two">
        <Field label="Priority"><select value={f.pri} disabled={!cols || !cols.pri} onChange={e => set('pri', e.target.value)}>
          {!cols ? <option value="">Loading…</option> : <><option value="">None</option>{pri.map(l => <option key={l.id} value={l.id}>{l.name || ''}</option>)}</>}</select></Field>
        <Field label="Due date"><input type="date" value={f.due} disabled={!!cols && !cols.due} onChange={e => set('due', e.target.value)} /></Field>
      </div>
      <Field label={(cols && cols.notes && cols.notes.title) || 'Notes'}><textarea rows={3} maxLength={4000} placeholder="Optional: context or next step" value={f.notes} onChange={e => set('notes', e.target.value)} /></Field>
      {err ? <p className="rc-err" role="alert">{err}</p> : null}
    </FormSheet>
  );
}
