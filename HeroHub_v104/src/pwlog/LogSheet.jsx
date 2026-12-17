// New hours entry, as the app's sheet (from the bottom on a phone, from the right on a laptop). Start of day or end of
// day, the truck, who it is filed under (locked to the signed-in person for techs, a staff list for managers), the
// reading, the date and a note. The rules and the save are js/app.js's (window.hqPw.check / save), the same as the
// previous dialog: one open start per truck and day, the meter never goes down, an end is not below today's start,
// and the database's own refusals come back as a sentence. Errors show inside the sheet.
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { snack } from '../home/data/legacy.js';
import { Sheet } from '../checks/Sheet.jsx';
import { P, errText, fmt, h1, today } from './data.js';

function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
function Field({ label, req, htmlFor, children, hint }) {
  return (
    <div className="rc-field rpw-field">
      <label className="rpw-fl" htmlFor={htmlFor}>{label}{req && <i className="rpw-req" aria-hidden="true"> *</i>}</label>
      {children}
      {hint}
    </div>
  );
}

export function LogSheet({ open, kind, truck, onClose }) {
  const [v, setV] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [staff, setStaff] = useState([]);
  const api = P();
  const pick = !!(api && api.canPick());

  useEffect(() => {
    if (!open) return;
    setErr(''); setBusy(false);
    setV({ kind: kind || 'Start', truck: truck || '', employee: api ? api.me() : '', hours: '', date: today(), notes: '' });
    if (pick && api) api.staff().then(setStaff).catch(() => {});
  }, [open, kind, truck]);

  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  const trucks = useMemo(() => {
    if (!api) return [];
    const list = api.trucks();
    if (v.truck && !list.some(t => t.name === v.truck)) list.push({ name: v.truck, active: true });
    return list;
  }, [open, v.truck]);

  // What the truck read last, so a misread shows before the save refuses it.
  const last = api && v.truck ? api.lastReading(v.truck, v.date || today()) : null;
  const lastV = last ? parseFloat(last.type === 'End' ? last.end : last.start) : NaN;
  const hint = last && isFinite(lastV)
    ? <small className="rpw-hint" data-rpw-hint>Last reading {h1(lastV)} h, {last.type === 'End' ? 'end' : 'start'} of {fmt(last.date)}{last.employee ? ', ' + last.employee : ''}</small>
    : v.truck ? <small className="rpw-hint">No earlier reading for {v.truck}.</small> : null;

  const start = v.kind !== 'End';
  async function save() {
    if (!api) { setErr('Pressure washer hours did not load. Refresh and try again.'); return; }
    setBusy(true); setErr('');
    try {
      await api.save(v.kind, { truck: v.truck, employee: v.employee, hours: v.hours, date: v.date, notes: v.notes });
      snack(start ? 'Starting hours logged.' : 'Ending hours logged.');
      onClose();
    } catch (e) { setErr(errText(e)); }
    finally { setBusy(false); }
  }

  const foot = (
    <div className="rc-acts">
      <Button kind="ghost" onClick={onClose}>Cancel</Button>
      <Button busy={busy} onClick={save}>{busy ? 'Saving…' : start ? 'Log starting hours' : 'Log ending hours'}</Button>
    </div>
  );
  return (
    <Sheet open={open} title="New hours entry" onClose={onClose} className="rpw-layer" footer={foot}>
      <form className="rc-form rpw-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rpw-form={start ? 'Start' : 'End'}>
        <HaloToggleGroup id="rpw-kind" label="Which reading" value={start ? 'Start' : 'End'} onChange={k => set('kind', k)}
          options={[{ id: 'Start', label: 'Start of day' }, { id: 'End', label: 'End of day' }]} />
        <p className="rpw-help">{start ? 'Log the engine hours before you start your first job.' : 'Log the engine hours at the end of your day.'}</p>
        <div className="rpw-two">
          <Field label="Truck" req htmlFor="rpw-truck">
            <select id="rpw-truck" value={v.truck || ''} onChange={e => set('truck', e.target.value)} data-rc-autofocus>
              <option value="">Pick a truck</option>
              {trucks.map(t => <option key={t.name} value={t.name}>{t.name}{t.active === false ? ' (in the shop)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Employee" req htmlFor="rpw-emp">
            <input id="rpw-emp" value={v.employee || ''} readOnly={!pick} className={pick ? '' : 'is-locked'} title={pick ? undefined : 'Records are filed under your login'}
              list={pick ? 'rpw-staff' : undefined} placeholder="First Last" onChange={e => set('employee', e.target.value)} />
            {pick && <datalist id="rpw-staff">{staff.map(n => <option key={n} value={n} />)}</datalist>}
          </Field>
        </div>
        <div className="rpw-two">
          <Field label={start ? 'Starting hours' : 'Ending hours'} req htmlFor="rpw-hours" hint={hint}>
            <input id="rpw-hours" type="number" inputMode="decimal" step="0.1" min="0" placeholder={start ? 'e.g. 342.5' : 'e.g. 349.0'} value={v.hours || ''} onChange={e => set('hours', e.target.value)} />
          </Field>
          <Field label="Date" htmlFor="rpw-date">
            <input id="rpw-date" type="date" value={v.date || ''} onChange={e => set('date', e.target.value)} />
          </Field>
        </div>
        <Field label="Notes (optional)" htmlFor="rpw-notes">
          <input id="rpw-notes" maxLength={300} placeholder={start ? 'Any issues at start?' : 'Any issues at end?'} value={v.notes || ''} onChange={e => set('notes', e.target.value)} />
        </Field>
        <Err text={err} />
      </form>
    </Sheet>
  );
}
