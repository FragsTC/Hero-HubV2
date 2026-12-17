// Add or edit a company event, in the shared sheet (src/checks/Sheet.jsx): from the bottom on a phone, from the right
// on a laptop. The rules and the save stay in js/timeoff.js (window.hqEventData), the same ones the legacy dialog
// uses, so ?cal=old and this sheet can never disagree. Saved keys: id, title, date, type, note, start, end, allDay,
// color (null = follows the type), people ([] = everyone).
import React, { useEffect, useRef, useState } from 'react';
import { Icon, Reveal } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Swatches } from './Swatches.jsx';
import { closeEvent, toast } from './sheets.js';

const D = () => window.hqEventData;
const M = () => window.hqCalModel;

function blank(opts) {
  const start = opts.start || '09:00';
  return { title: '', date: opts.date || D().today(), type: 'event', note: '', allDay: false, start, end: D().addHour(start), color: null, people: [] };
}
function formOf(e) {
  const t = M().evTimes(e);
  return {
    title: e.title || '', date: e.date, type: D().TYPES.some(x => x[0] === e.type) ? e.type : 'other', note: e.note || '',
    allDay: !!t.allDay, start: t.allDay ? '09:00' : e.start, end: t.allDay ? D().addHour('09:00') : (e.end || D().addHour(e.start)),
    color: e.color && M().PAL[e.color] ? e.color : null, people: Array.isArray(e.people) ? e.people.slice() : []
  };
}

export function EventSheet({ state }) {
  const id = state.opts && state.opts.id;
  const [f, setF] = useState(null);
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState(null);           // { msg, field }
  const [busy, setBusy] = useState(false);
  const [staff, setStaff] = useState([]);
  const endTouched = useRef(false);
  const box = useRef(null);

  // Each opening starts from the event being edited, or a blank one on the day and time it was opened from.
  useEffect(() => {
    if (!state.open) return;
    const e = id ? D().get(id) : null;
    if (id && !e) { closeEvent(); if (window.hhNotice) window.hhNotice('That event isn’t on the calendar anymore.'); return; }
    setEditing(e); setF(e ? formOf(e) : blank(state.opts || {})); setErr(null); setBusy(false); endTouched.current = !!e;
  }, [state.n]);

  useEffect(() => {
    if (!state.open) return undefined;
    let live = true;
    const dir = window.HubDB && window.HubDB.staffDirectory ? window.HubDB.staffDirectory() : Promise.resolve([]);
    Promise.resolve(dir).then(list => {
      if (!live) return;
      setStaff((list || []).filter(p => p && p.active !== false && p.user_id).sort((a, b) => String(a.display_name).localeCompare(String(b.display_name))));
    }).catch(() => {});
    return () => { live = false; };
  }, [state.n]);

  const set = patch => { setErr(null); setF(o => Object.assign({}, o, patch)); };
  const focusField = field => {
    const el = box.current && box.current.querySelector('[data-ce="' + field + '"]');
    if (el) try { el.focus(); } catch (e) { /* gone */ }
  };

  async function save() {
    if (!f || busy) return;
    const bad = D().check(f, editing);
    if (bad) { setErr(bad); focusField(bad.field); return; }
    if (D().pastNeedsOk(f, editing) && typeof window.hqConfirm === 'function'
      && !(await window.hqConfirm(D().pastQuestion(f.date), { ok: 'Add event', danger: false }))) return;
    setBusy(true);
    try {
      const ev = await D().save(f, editing && editing.id);
      closeEvent(); toast(D().doneText(ev, !!editing));
    } catch (e) {
      setErr({ msg: e && e.field ? e.message : 'Couldn’t save the event. ' + ((e && e.message) || 'Check your signal, then try again.'), field: e && e.field });
    } finally { setBusy(false); }
  }

  async function del() {
    if (!editing || busy) return;
    if (typeof window.hqConfirm === 'function' && !(await window.hqConfirm('Delete \u201c' + (editing.title || 'this event') + '\u201d? It comes off everyone\u2019s calendar.'))) return;
    setBusy(true);
    try { await D().remove(editing.id); closeEvent(); toast('Deleted ' + (editing.title || 'the event')); }
    catch (e) { setErr({ msg: 'Couldn’t delete it. ' + ((e && e.message) || '') }); }
    finally { setBusy(false); }
  }

  const range = D() ? D().dateRange() : {};
  const holiday = f && f.type === 'holiday', allDay = f && (f.allDay || holiday);
  const colorKey = f ? (f.color || M().TYPE_COLOR[f.type] || 'blue') : 'blue';
  const names = (window.hqCal && window.hqCal.colorNames) || {};
  const footer = (
    <div className="rc-acts">
      {editing && <button type="button" className="rh-btn is-ghost ce-del" onClick={del} disabled={busy}>Delete</button>}
      <button type="button" className="rh-btn is-ghost" onClick={closeEvent}>Cancel</button>
      <button type="button" className="rh-btn is-primary" data-ce-save onClick={save} disabled={busy}>{busy ? (editing ? 'Saving…' : 'Adding…') : editing ? 'Save' : 'Add event'}</button>
    </div>
  );
  const bad = k => (err && err.field === k ? { 'aria-invalid': true, 'aria-describedby': 'ce-err' } : {});

  return (
    <Sheet open={state.open && !!f} title={editing ? 'Edit event' : 'Add a company event'} onClose={closeEvent} footer={footer} className="ce-layer">
      {f && (
        <form ref={box} className="rc-form ce-form" onSubmit={e => { e.preventDefault(); save(); }} noValidate>
          <label className="rc-field" htmlFor="ce-title"><span>What is it?</span>
            <input id="ce-title" data-ce="title" data-rc-autofocus value={f.title} maxLength={80} placeholder="e.g. Safety meeting" autoComplete="off" onChange={e => set({ title: e.target.value })} {...bad('title')} />
          </label>
          <div className="rc-two">
            <label className="rc-field" htmlFor="ce-date"><span>Date</span>
              <input id="ce-date" data-ce="date" type="date" value={f.date} min={range.min} max={range.max} onChange={e => set({ date: e.target.value })} {...bad('date')} />
            </label>
            <label className="rc-field" htmlFor="ce-type"><span>Type</span>
              <select id="ce-type" data-ce="type" value={f.type} onChange={e => set(e.target.value === 'holiday' ? { type: e.target.value, allDay: true } : { type: e.target.value })}>
                {D().TYPES.map(t => <option key={t[0]} value={t[0]}>{t[1]}</option>)}
              </select>
            </label>
          </div>
          <label className="ce-switch"><span>All day</span>
            <input type="checkbox" role="switch" data-ce="allDay" checked={!!allDay} disabled={holiday} onChange={e => set({ allDay: e.target.checked })} /><i aria-hidden="true" />
          </label>
          <Reveal open={!allDay}>
            <div className="rc-two">
              <label className="rc-field" htmlFor="ce-start"><span>Starts</span>
                <input id="ce-start" data-ce="start" type="time" step={900} value={f.start || ''} {...bad('start')}
                  onChange={e => { const v = e.target.value; set(endTouched.current ? { start: v } : { start: v, end: D().addHour(v) }); }} />
              </label>
              <label className="rc-field" htmlFor="ce-end"><span>Ends</span>
                <input id="ce-end" data-ce="end" type="time" step={900} value={f.end || ''} {...bad('end')} onChange={e => { endTouched.current = true; set({ end: e.target.value }); }} />
              </label>
            </div>
          </Reveal>
          <div className="rc-field ce-color">
            <Swatches value={colorKey} hint="(everyone sees it)" onPick={k => set({ color: k })} />
            <small className="ce-help">{M().PAL[colorKey][0] + (names[colorKey] ? ': ' + names[colorKey] : '') + (f.color ? '' : ', follows the type')}</small>
          </div>
          <div className="rc-field"><span id="ce-ppl-l">Who’s coming</span>
            <div className="ce-chips" role="group" aria-labelledby="ce-ppl-l">
              <button type="button" className="ce-chip" aria-pressed={!f.people.length} onClick={() => set({ people: [] })}>Everyone</button>
              {staff.map(p => {
                const on = f.people.indexOf(p.user_id) >= 0;
                return <button key={p.user_id} type="button" className="ce-chip" aria-pressed={on} data-person={p.user_id}
                  onClick={() => set({ people: on ? f.people.filter(x => x !== p.user_id) : f.people.concat(p.user_id) })}>{p.display_name || p.email || 'Staff'}</button>;
              })}
            </div>
          </div>
          <label className="rc-field" htmlFor="ce-note"><span>Note <em className="ce-opt">(optional)</em></span>
            <textarea id="ce-note" rows={2} maxLength={200} value={f.note} placeholder="Where, what to bring…" onChange={e => set({ note: e.target.value })} />
          </label>
          <p className="ce-help">Everyone sees it on the team calendar and the dashboard.</p>
          {err && <p className="rc-err" id="ce-err" role="alert"><Icon name="alert-triangle" size={16} />{err.msg}</p>}
          <button type="submit" hidden />
        </form>
      )}
    </Sheet>
  );
}
