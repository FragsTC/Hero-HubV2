// The Equipment page's forms, each in a sheet: add a tool, edit one, hand it to someone, put it on a truck, say where
// it is kept, log maintenance, and find a tool by its tag (the old Check out / Check in forms). Every save is one of
// the legacy data-only saves (window.assetData, assetTruckData, fdToolsData), so the records are the same as before.
import React, { useEffect, useMemo, useState } from 'react';
import { FormSheet, Field, Seg, PhotoPick, Icon, useKeep, Sheet } from './parts.jsx';
import { closeDialog, openDialog } from './dialogs.js';
import { inventory, tools, today, changed, snack, loadStaff, keptAt, CATEGORIES, up, norm, withMe, canManage } from './data.js';

// Tags go on QR stickers and in #asset=TAG links: letters, numbers and dashes only (QA Dec 18: an emoji tag printed as broken marks on the label).
const TAG_OK = /^[A-Z0-9][A-Z0-9-]*$/;
const TAG_MSG = 'Tags can use letters, numbers and dashes only, like PW-001.';
const badTag = () => Object.assign(new Error(TAG_MSG), { plain: true });
const tagText = v => String(v || '').toUpperCase().replace(/\s+/g, '-').replace(/[^A-Z0-9-]/g, '');

const lines = () => (window.HHLabels ? window.HHLabels.LINES : []);
function nextTag(usedFor) {
  const L = window.HHLabels; if (!L) return '';
  const line = L.lineFor(usedFor); return line ? L.nextTag(line.prefix, L.knownTags()) : '';
}
function useItem(d, kind) {
  const open = !!d && d.kind === kind;
  const live = open ? inventory()[up(d.tag)] || null : null;
  return [open, useKeep(live), open ? d.at : 0];
}

// ---------- add a tool ----------
export function AddSheet({ d }) {
  const open = !!d && d.kind === 'add';
  const [f, setF] = useState({}), [files, setFiles] = useState([]);
  const set = (k, v) => setF(x => Object.assign({}, x, { [k]: v }));
  useEffect(() => {
    if (!open) return;
    const u = 'window', line = window.HHLabels && window.HHLabels.lineFor(u);
    setF({ usedFor: u, tag: nextTag(u), manual: false, name: '', category: line ? line.category : 'Squeegee', condition: 'New', status: 'Available', date: today(), notes: '' }); setFiles([]);
  }, [open && d.at]);
  function usedFor(u) {
    const line = window.HHLabels && window.HHLabels.lineFor(u);
    setF(x => Object.assign({}, x, { usedFor: u, category: line ? line.category : x.category, tag: x.manual ? x.tag : nextTag(u) }));
  }
  async function run() {
    const tag = up(f.tag);
    if (tag && !TAG_OK.test(tag)) throw badTag();
    if (tag && inventory()[tag] && !(await window.hqConfirm(tag + ' is already on another tool. Use it for this one too?', { ok: 'Use it' }))) return false;
    const e = await window.assetData.addNew({ tag, name: f.name, category: f.category, condition: f.condition, status: f.status, notes: f.notes, date: f.date, usedFor: f.usedFor, files });
    changed();
    snack('✓ ' + e.tag + ' registered' + (files.length ? ' with ' + files.length + ' file' + (files.length === 1 ? '' : 's') : ''));
    return e;
  }
  return (
    <FormSheet open={open} title="Add a tool" sub="A QR label is ready to print when you save" ok="Register and make label" run={run} name="add" wide
      onDone={e => openDialog('labels', { items: [{ tag: e.tag, asset: e.asset, category: e.category, usedFor: e.usedFor }] })}>
      <Field label="Used for" as="div"><Seg name="usedfor" label="Used for" value={f.usedFor} onChange={usedFor} options={lines().map(l => [l.id, l.label])} /></Field>
      <div className="rx-2">
        <Field label="Name"><input className="rx-input" value={f.name || ''} onChange={e => set('name', e.target.value)} placeholder="e.g. Honda GX Pressure Washer" maxLength={80} data-rc-autofocus data-rx-name /></Field>
        <Field label="Tag" hint="Filled in for you"><input className="rx-input rx-mono" value={f.tag || ''} onChange={e => setF(x => Object.assign({}, x, { tag: tagText(e.target.value), manual: !!e.target.value.trim() }))} placeholder="WC-001" maxLength={30} data-rx-tag /></Field>
      </div>
      <div className="rx-2">
        <Field label="Category"><select className="rx-input" value={f.category || 'Other'} onChange={e => set('category', e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Purchase date"><input className="rx-input" type="date" value={f.date || ''} onChange={e => set('date', e.target.value)} /></Field>
      </div>
      <Field label="Condition" as="div"><Seg name="cond" label="Condition" value={f.condition} onChange={v => set('condition', v)} options={['New', 'Good', 'Fair', 'Needs Repair']} /></Field>
      <Field label="Starting status" as="div"><Seg name="status" label="Starting status" value={f.status} onChange={v => set('status', v)} options={['Available', 'Needs Repair']} /></Field>
      <Field label="Notes" hint="Optional"><input className="rx-input" value={f.notes || ''} onChange={e => set('notes', e.target.value)} placeholder="Serial number, cost, storage location" maxLength={200} /></Field>
      <PhotoPick files={files} onChange={setFiles} label="Add photos or files" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx" multiple />
    </FormSheet>
  );
}

// ---------- edit a tool (managers) ----------
export function EditSheet({ d }) {
  const [open, i, key] = useItem(d, 'edit');
  const [f, setF] = useState({});
  const set = (k, v) => setF(x => Object.assign({}, x, { [k]: v }));
  useEffect(() => { if (open && i) setF({ tag: i.tag, name: i.asset || '', category: i.category || 'Other', condition: i.condition || 'Good', notes: i.notes || '' }); }, [key]);
  if (!i) return <Sheet open={false} title="" onClose={closeDialog} />;
  const cats = CATEGORIES.indexOf(f.category) < 0 && f.category ? CATEGORIES.concat([f.category]) : CATEGORIES;
  async function run() {
    if (up(f.tag) && up(f.tag) !== i.tag && !TAG_OK.test(up(f.tag))) throw badTag();
    const e = await window.assetData.saveEdit({ original: i.tag, tag: f.tag, name: f.name, category: f.category, condition: f.condition, notes: f.notes });
    changed(); snack('✓ ' + e.tag + ' updated');
    return e;
  }
  return (
    <FormSheet open={open} title={'Edit ' + i.tag} sub={i.asset} ok="Save changes" run={run} name="edit" onDone={e => openDialog('tool', { tag: e.tag, mode: 'info' })}>
      <div className="rx-2">
        <Field label="Name"><input className="rx-input" value={f.name || ''} onChange={e => set('name', e.target.value)} maxLength={80} data-rc-autofocus /></Field>
        <Field label="Tag" hint={f.tag && up(f.tag) !== i.tag ? 'Old stickers still open it' : ''}><input className="rx-input rx-mono" value={f.tag || ''} onChange={e => set('tag', tagText(e.target.value))} maxLength={30} data-rx-tag /></Field>
      </div>
      <Field label="Category"><select className="rx-input" value={f.category || 'Other'} onChange={e => set('category', e.target.value)}>{cats.map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Condition" as="div"><Seg name="cond" label="Condition" value={f.condition} onChange={v => set('condition', v)} options={['New', 'Good', 'Fair', 'Needs Repair', 'Damaged', 'Missing Parts', 'Retired']} /></Field>
      <Field label="Notes"><input className="rx-input" value={f.notes || ''} onChange={e => set('notes', e.target.value)} placeholder="Serial number, repair note" maxLength={200} /></Field>
      <p className="rx-help">Edits are saved as a new history entry, so nothing is lost.</p>
    </FormSheet>
  );
}

// ---------- give a tool to someone (managers) ----------
export function AssignSheet({ d }) {
  const [open, i, key] = useItem(d, 'assign');
  const [staff, setStaff] = useState([]), [who, setWho] = useState(''), [note, setNote] = useState('');
  useEffect(() => { if (!open) return; setWho(i && i.status === 'Checked Out' ? i.employee || '' : ''); setNote(''); loadStaff().then(setStaff); }, [key]);
  if (!i) return <Sheet open={false} title="" onClose={closeDialog} />;
  async function run() {
    const e = await window.assetData.assign(i.tag, who, note);
    changed(); snack('✓ ' + i.tag + ' assigned to ' + e.employee);
  }
  return (
    <FormSheet open={open} title="Assign to someone" sub={i.tag + ', ' + (i.asset || '')} ok="Assign" run={run} name="assign">
      <Field label="Who gets it?"><select className="rx-input" value={who} onChange={e => setWho(e.target.value)} data-rx-who data-rc-autofocus>
        <option value="">Pick someone…</option>
        {staff.map(s => <option key={s.user_id} value={s.display_name}>{s.display_name}</option>)}
      </select></Field>
      <Field label="Note" hint="Optional"><input className="rx-input" value={note} onChange={e => setNote(e.target.value)} placeholder="Truck or job" maxLength={160} /></Field>
      <p className="rx-help">It shows as checked out to them, in their My tools.</p>
    </FormSheet>
  );
}

// ---------- put a tool on a truck (managers) ----------
export function TruckSheet({ d }) {
  const [open, i, key] = useItem(d, 'truck');
  const T = window.assetTruckData;
  const names = useMemo(() => (open && T ? T.names() : []), [key]);
  const drivers = useMemo(() => (open && T ? T.drivers() : {}), [key]);
  const cur = i && i.status === 'On Truck' ? i.truck : '';
  const [pick, setPick] = useState(''), [other, setOther] = useState(''), [note, setNote] = useState('');
  useEffect(() => { if (open) { setPick(cur); setOther(''); setNote(''); } }, [key]);
  if (!i) return <Sheet open={false} title="" onClose={closeDialog} />;
  async function run() {
    const truck = pick === '__other' ? other.trim() : pick;
    if (truck && truck === cur) return undefined;
    const e = await T.assign(i.tag, truck, note);
    changed(); snack('✓ ' + i.tag + ' is now on ' + e.truck);
  }
  async function off() {
    try { await T.takeOff(i.tag, note); changed(); snack('✓ ' + i.tag + ' is off ' + cur + ' and back to Available'); closeDialog(); }
    catch (e) { snack(e && e.plain ? e.message : 'That didn’t save. Check your signal and try again.', { kind: 'error' }); }
  }
  return (
    <FormSheet open={open} title="Put on a truck" sub={i.tag + ', ' + (i.asset || '')} ok="Assign to truck" run={run} name="truck"
      left={cur ? <button type="button" className="rh-btn is-ghost" onClick={off} data-rx-off><span>Take off {cur}</span></button> : null}>
      <div className="rx-trucks" role="radiogroup" aria-label="Which truck?">
        {names.concat(['__other']).map(t => {
          const on = pick === t, dr = drivers[norm(t)];
          return (
            <button key={t} type="button" role="radio" aria-checked={on} className={'rx-truck' + (on ? ' is-on' : '') + (t === cur ? ' is-cur' : '')} onClick={() => setPick(t)} data-rx-truck={t}>
              <Icon name={t === '__other' ? 'plus' : 'truck'} size={18} /><b>{t === '__other' ? 'Another truck' : t}</b>
              <small>{t === '__other' ? 'Type its name' : t === cur ? 'On it now' : dr ? dr.join(', ') : '\u00a0'}</small>
            </button>
          );
        })}
      </div>
      {pick === '__other' && <Field label="Truck name"><input className="rx-input" value={other} onChange={e => setOther(e.target.value)} placeholder="e.g. Truck 6" maxLength={40} data-rc-autofocus /></Field>}
      <Field label="Note" hint="Optional"><input className="rx-input" value={note} onChange={e => setNote(e.target.value)} placeholder="Where it rides, e.g. left side box" maxLength={160} /></Field>
      {i.status === 'Checked Out' && i.employee && <p className="rx-warn"><Icon name="info" size={15} />It’s checked out to {i.employee}. Putting it on a truck checks it back in from them.</p>}
    </FormSheet>
  );
}

// ---------- where a tool is kept (managers) ----------
export function LocationSheet({ d }) {
  const [open, i, key] = useItem(d, 'location');
  const [v, setV] = useState('');
  const known = useMemo(() => { const k = {}; if (open) tools().forEach(x => { const l = keptAt(x); if (l) k[l] = 1; }); return Object.keys(k).sort(); }, [key]);
  useEffect(() => { if (open && i) setV(keptAt(i)); }, [key]);
  if (!i) return <Sheet open={false} title="" onClose={closeDialog} />;
  async function run() { await window.fdToolsData.setLocation(i.tag, v); changed(); snack('✓ ' + i.tag + ' is kept at ' + v.trim()); }
  return (
    <FormSheet open={open} title={'Where is ' + i.tag + ' kept?'} ok="Save location" run={run} name="location" onDone={() => openDialog('tool', { tag: i.tag, mode: 'info' })}>
      <Field label="Location"><input className="rx-input" list="rx-loc-list" value={v} onChange={e => setV(e.target.value)} placeholder="e.g. Shop, rack B" maxLength={60} data-rc-autofocus data-rx-loc /></Field>
      <datalist id="rx-loc-list">{known.map(l => <option key={l} value={l} />)}</datalist>
    </FormSheet>
  );
}

// ---------- log maintenance (managers) ----------
export function MaintSheet({ d }) {
  const open = !!d && d.kind === 'maint';
  const all = useMemo(() => (open ? tools() : []), [open && d.at]);
  const [f, setF] = useState({});
  const set = (k, v) => setF(x => Object.assign({}, x, { [k]: v }));
  useEffect(() => { if (open) setF({ tag: up(d.tag || ''), date: today(), hours: '', next: '', work: '', notes: '', back: true }); }, [open && d.at]);
  const item = inventory()[up(f.tag)];
  async function run() {
    const e = await window.assetData.logMaintenance({ tag: f.tag, date: f.date, hours: f.hours, next: f.next, work: f.work, notes: f.notes, backInService: !!f.back });
    changed(); snack('✓ Maintenance saved for ' + e.tag);
  }
  return (
    <FormSheet open={open} title="Log maintenance" sub={item ? item.asset : ''} ok="Save maintenance" run={run} name="maint">
      <Field label="Tool"><select className="rx-input" value={f.tag || ''} onChange={e => set('tag', e.target.value)} data-rx-tag>
        <option value="">Pick the tool…</option>
        {all.map(x => <option key={x.tag} value={x.tag}>{x.tag + ', ' + (x.asset || 'Unnamed tool')}</option>)}
      </select></Field>
      <Field label="What was done?"><input className="rx-input" value={f.work || ''} onChange={e => set('work', e.target.value)} placeholder="Oil change, pump inspection, new hose" maxLength={120} data-rc-autofocus data-rx-work /></Field>
      <div className="rx-2">
        <Field label="Service date"><input className="rx-input" type="date" value={f.date || ''} onChange={e => set('date', e.target.value)} /></Field>
        <Field label="Next service due" hint="Optional"><input className="rx-input" type="date" value={f.next || ''} onChange={e => set('next', e.target.value)} /></Field>
      </div>
      <div className="rx-2">
        <Field label="Hours or miles" hint="Optional"><input className="rx-input" value={f.hours || ''} onChange={e => set('hours', e.target.value)} placeholder="e.g. 152 hours" maxLength={40} /></Field>
        <Field label="Notes" hint="Optional"><input className="rx-input" value={f.notes || ''} onChange={e => set('notes', e.target.value)} placeholder="Parts, vendor, concerns" maxLength={160} /></Field>
      </div>
      {item && item.status === 'Needs Repair' && <label className="rx-check"><input type="checkbox" checked={!!f.back} onChange={e => set('back', e.target.checked)} data-rx-back-in /><span>Fixed: put it back in service</span></label>}
    </FormSheet>
  );
}

// ---------- find a tool by its tag (the old Check out / Check in forms, and the command palette) ----------
export function FindSheet({ d }) {
  const open = !!d && d.kind === 'find';
  const [v, setV] = useState(''), [err, setErr] = useState('');
  const all = useMemo(() => (open ? tools() : []), [open && d.at]);
  useEffect(() => { if (open) { setV(''); setErr(''); } }, [open && d.at]);
  function go(tag) {
    tag = up(tag || v);
    const i = inventory()[tag];
    if (!i) { setErr(tag ? 'No tool is tagged ' + tag + '.' : 'Type or scan a tag.'); return false; }
    // A tool that's out goes to Return, a tool that's in goes to Check out (the old form's auto switch).
    const mode = i.status === 'Checked Out' && (withMe(i) || canManage()) ? 'return' : i.status === 'Available' || i.status === 'On Truck' ? 'out' : 'info';
    openDialog('tool', { tag, mode });
    return undefined;
  }
  return (
    <FormSheet open={open} title={d && d.mode === 'in' ? 'Check a tool in' : 'Check a tool out'} sub="Scan its label or type the tag" ok="Next" run={async () => { go(); return false; }} name="find" noFoot>
      <Field label="Tag"><span className="rx-tagrow">
        <input className="rx-input rx-mono" list="rx-tag-list" value={v} onChange={e => { setV(e.target.value.toUpperCase()); setErr(''); }} placeholder="e.g. PW-001" autoComplete="off" data-rc-autofocus data-rx-find />
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('scan', { mode: 'sheet' })}><Icon name="qr-code" size={15} /><span>Scan</span></button>
        <button type="submit" className="rh-btn is-primary" data-rx-ok><span>Next</span></button>
      </span></Field>
      <datalist id="rx-tag-list">{all.map(x => <option key={x.tag} value={x.tag}>{(x.asset || '') + ', ' + x.status}</option>)}</datalist>
      {err && <p className="rc-err" role="alert">{err}</p>}
    </FormSheet>
  );
}
