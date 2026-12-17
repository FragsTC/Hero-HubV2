// The Bids dialogs, in React, in the app's sheet (from the bottom on a phone, from the right on a laptop): one bid
// (read the posting, set the status, who's on it, our amount and notes) and Add / Edit the posting details. Same
// fields, rules and messages as the previous sheets in js/bids.js; the saves and their checks are still that file's
// (hqBids.saveStatus, saveDetails, remove), so the rules live in one place. Errors show inside the sheet.
import React, { useEffect, useState } from 'react';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Check, Choice, Err, Field, Foot } from '../lib/SheetParts.jsx';
import { B, SERVICES, STATUS, closed, daysTo, errText, fmtDate, host, isOpen, key, label, plural, safeUrl, svcName } from './data.js';

function when(r) {
  if (!r.due_date) return 'Not stated';
  const d = daysTo(r.due_date);
  return fmtDate(r.due_date) + (isOpen(r) && r.status !== 'submitted' ? ', ' + (d < 0 ? 'closed' : d === 0 ? 'today' : plural(d, 'day', 'days') + ' left') : '');
}

export function BidSheet({ row, onClose, onEdit, snack }) {
  const [v, setV] = useState({});
  const [staff, setStaff] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!row) return;
    setV({ status: row.status, owner: row.owner || '', amount: row.amount == null ? '' : Number(row.amount).toFixed(2), notes: row.notes || '' });
    setErr(''); setBusy(false);
    let live = true;
    Promise.resolve(B() && B().staff ? B().staff() : []).then(l => { if (live) setStaff(l || []); }).catch(() => {});
    return () => { live = false; };
  }, [row && row.id]);
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  async function save() {
    setBusy(true); setErr('');
    try {
      await B().saveStatus(row.id, v);
      snack(v.status !== row.status ? 'Marked ' + label(v.status).toLowerCase() : 'Bid saved');
      onClose();
    } catch (e) { setErr(/look right/.test(e.message || '') ? e.message : 'Couldn’t save: ' + errText(e)); }
    finally { setBusy(false); }
  }
  async function remove() {
    const ask = 'Delete this bid?\n\n' + row.title + '\n\nIf the scan finds the posting again it will add it back. To stop that, mark it Passed.';
    const ok = window.hqConfirm ? await window.hqConfirm(ask, { danger: true, ok: 'Delete' }) : false;
    if (!ok) return;
    setBusy(true);
    try { await B().remove(row.id); snack('Bid deleted'); onClose(); }
    catch (e) { setErr('Couldn’t delete: ' + errText(e)); }
    finally { setBusy(false); }
  }
  const r = row || {}, url = safeUrl(r.url);
  const owners = staff.slice();
  if (r.owner && !owners.some(s => s.user_id === r.owner)) owners.push({ user_id: r.owner, display_name: r.owner_name || 'Someone' });
  return (
    <Sheet open={!!row} title="Bid" onClose={onClose} className="rbq-layer"
      footer={<Foot onClose={onClose} busy={busy} label="Save" onSave={save}
        left={<><Button kind="ghost" onClick={remove} label="Delete this bid">Delete</Button><Button kind="ghost" onClick={() => onEdit(r)}>Edit details</Button></>} />}>
      {row && <form className="sp-form rbq-detail" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rbq-sheet={r.id}>
        <div className="rbq-dh"><h3>{r.title}</h3><p>{r.agency || 'No agency listed'}</p></div>
        {r.scan_note && <div className="rbq-note" role="note"><Icon name="alert-triangle" size={18} /><span>{r.scan_note}</span></div>}
        <dl className="rbq-kv">
          <dt>Due</dt><dd>{when(r)}</dd>
          {(r.site_visit || r.site_visit_note) && <><dt>Site visit</dt><dd>{[r.site_visit ? fmtDate(r.site_visit) : '', r.site_visit_note].filter(Boolean).join(', ')}</dd></>}
          {r.solicitation_no && <><dt>Number</dt><dd>{r.solicitation_no}</dd></>}
          {(r.services || []).length > 0 && <><dt>Work</dt><dd className="rbq-tags">{r.services.map(s => <span key={s} className="rbq-tag">{svcName(s)}</span>)}</dd></>}
          {r.area && <><dt>Where</dt><dd>{r.area}</dd></>}
          <dt>Found</dt><dd>{(r.found_by === 'scan' ? 'By the scan' + (r.source ? ' on ' + r.source : '') : (r.source || 'Added by hand')) + (r.created_at ? ', ' + fmtDate(key(new Date(r.created_at))) : '')}</dd>
        </dl>
        {r.summary && <p className="rbq-sum">{r.summary}</p>}
        {url && <a className="rbq-link" href={url} target="_blank" rel="noopener noreferrer"><Icon name="document" size={20} /><span>Open the posting<small>{host(url)}</small></span><Icon name="chevron-right" size={18} /></a>}
        <Choice id="rbq-st" label="Status" list={STATUS} value={v.status} onChange={x => set('status', x)} />
        <Field label="Who’s on it" htmlFor="rbq-owner">
          <select id="rbq-owner" value={v.owner || ''} onChange={e => set('owner', e.target.value)}>
            <option value="">Nobody yet</option>
            {owners.map(s => <option key={s.user_id} value={s.user_id}>{s.display_name || s.email}</option>)}
          </select>
        </Field>
        <Field label="Our bid amount (optional)" htmlFor="rbq-amount">
          <span className="sp-money"><i aria-hidden="true">$</i><input id="rbq-amount" inputMode="decimal" autoComplete="off" value={v.amount || ''} onChange={e => set('amount', e.target.value)} /></span>
        </Field>
        <Field label="Notes" htmlFor="rbq-notes"><textarea id="rbq-notes" maxLength={4000} rows={4} value={v.notes || ''} onChange={e => set('notes', e.target.value)} /></Field>
        <Err text={err} />
      </form>}
    </Sheet>
  );
}

const BLANK = { title: '', agency: '', solicitation_no: '', area: '', due_date: '', site_visit: '', site_visit_note: '', url: '', summary: '', services: [] };

export function FormSheet({ open, edit, onClose, snack }) {
  const [v, setV] = useState(BLANK);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    const e = edit || {};
    setV(Object.keys(BLANK).reduce((o, k) => { o[k] = k === 'services' ? (e.services || []).slice() : (e[k] == null ? '' : String(e[k])); return o; }, {}));
    setErr(''); setBusy(false);
  }, [open, edit && edit.id]);
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  const svc = (k, on) => set('services', on ? v.services.concat(k) : v.services.filter(s => s !== k));
  async function save() {
    setBusy(true); setErr('');
    try { await B().saveDetails(edit ? edit.id : null, v); snack(edit ? 'Bid updated' : 'Bid added'); onClose(); }
    catch (e) { setErr(/^(Say what|The link)/.test(e.message || '') ? e.message : 'Couldn’t save: ' + errText(e)); }
    finally { setBusy(false); }
  }
  const f = (id, k, lab, extra) => <Field label={lab} htmlFor={id}><input id={id} value={v[k]} onChange={e => set(k, e.target.value)} autoComplete="off" {...extra} /></Field>;
  return (
    <Sheet open={open} title={edit ? 'Edit bid details' : 'Add a bid'} onClose={onClose} className="rbq-layer" footer={<Foot onClose={onClose} busy={busy} label={edit ? 'Save' : 'Add bid'} onSave={save} />}>
      <form className="sp-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rbq-form={edit ? 'edit' : 'add'}>
        {f('rbq-title', 'title', 'What the work is', { maxLength: 200, 'data-rc-autofocus': true })}
        {f('rbq-agency', 'agency', 'Agency or customer', { maxLength: 160 })}
        <div className="sp-two">{f('rbq-sol', 'solicitation_no', 'Bid number (optional)', { maxLength: 80 })}{f('rbq-area', 'area', 'City or county', { maxLength: 120 })}</div>
        <div className="rc-field sp-field">
          <span className="sp-fl">Work it covers</span>
          <div className="sp-checks" data-rbq-svc>{SERVICES.map(s => <Check key={s[0]} id={'rbq-svc-' + s[0]} checked={v.services.indexOf(s[0]) >= 0} onChange={on => svc(s[0], on)}>{s[1]}</Check>)}</div>
        </div>
        <div className="sp-two">{f('rbq-due', 'due_date', 'Bids due', { type: 'date' })}{f('rbq-visit', 'site_visit', 'Site visit (optional)', { type: 'date' })}</div>
        {f('rbq-visitnote', 'site_visit_note', 'Site visit details (optional)', { maxLength: 200 })}
        {f('rbq-url', 'url', 'Link to the posting', { type: 'url', inputMode: 'url', maxLength: 600 })}
        <Field label="Summary" htmlFor="rbq-summary"><textarea id="rbq-summary" maxLength={1500} rows={4} value={v.summary} onChange={e => set('summary', e.target.value)} /></Field>
        <Err text={err} />
      </form>
    </Sheet>
  );
}
export { closed };
