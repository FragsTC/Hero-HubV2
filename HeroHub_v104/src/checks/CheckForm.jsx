// Log a check, or change one. Same fields, rules and messages as js/checks.js: customer, address, phone, amount,
// check number, date on the check (up to 180 days ahead), an optional photo (made smaller first; only managers see
// it) and a note. A check that looks like one already logged is refused once; Save again logs it anyway.
import React, { useEffect, useRef, useState } from 'react';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from './Sheet.jsx';
import { MAX_AHEAD, addDays, create, errText, parseMoney, shrink, today, update, uploadPhoto } from './data.js';

function Field({ id, label, children }) {
  return <label className="rc-field" htmlFor={id}><span>{label}</span>{children}</label>;
}

export function CheckForm({ open, edit, uid, mgr, onClose, onSaved, snack }) {
  const blank = () => ({
    customer: edit ? edit.customer || '' : '', address: edit ? edit.address || '' : '', phone: edit ? edit.phone || '' : '',
    amount: edit ? Number(edit.amount).toFixed(2) : '', no: edit ? edit.check_no || '' : '', date: edit ? edit.check_date || '' : today(), note: edit ? edit.note || '' : ''
  });
  const [v, setV] = useState(blank);
  const [photo, setPhoto] = useState({ blob: null, url: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const force = useRef(false), fileIn = useRef(null);
  useEffect(() => { if (open) { setV(blank()); setErr(''); setBusy(false); force.current = false; setPhoto(p => { if (p.url) URL.revokeObjectURL(p.url); return { blob: null, url: '' }; }); } }, [open, edit && edit.id]);
  const set = k => e => { const x = e.target.value; force.current = false; setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };

  function usePhoto(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) return;
    shrink(file).then(b => setPhoto(p => { if (p.url) URL.revokeObjectURL(p.url); return { blob: b, url: URL.createObjectURL(b) }; }))
      .catch(e => snack(e.message, { kind: 'error' }));
  }
  function dropPhoto() { setPhoto(p => { if (p.url) URL.revokeObjectURL(p.url); return { blob: null, url: '' }; }); if (fileIn.current) fileIn.current.value = ''; }

  async function save() {
    const amt = parseMoney(v.amount), dt = v.date.trim();
    const dtOk = /^\d{4}-\d{2}-\d{2}$/.test(dt) && !isNaN(new Date(dt + 'T12:00:00'));
    const why = !v.customer.trim() ? 'Add the customer\u2019s name.'
      : !v.amount.trim() ? 'Add the amount.'
      : isNaN(amt) ? 'Type the amount in dollars and cents, like 1,250.00.'
      : amt < 0.01 ? 'The amount has to be at least $0.01.'
      : amt >= 1000000 ? 'That amount looks too big.'
      : !v.no.trim() ? 'Add the check number.'
      : !dt ? 'Add the date on the check.'
      : !dtOk ? 'That date doesn\u2019t look right.'
      : dt > addDays(today(), MAX_AHEAD) ? 'The date on the check can\u2019t be more than ' + MAX_AHEAD + ' days from today.' : '';
    if (why) { setErr(why); return; }
    setErr(''); setBusy(true);
    try {
      let path = edit ? edit.photo || null : null;
      if (photo.blob) { path = await uploadPhoto(uid, photo.blob); setPhoto(p => Object.assign({}, p, { blob: null })); }
      const a = { p_customer: v.customer.trim(), p_address: v.address.trim(), p_phone: v.phone.trim(), p_amount: Math.round(amt * 100) / 100,
        p_check_no: v.no.trim(), p_check_date: dt, p_photo: path, p_note: v.note.trim() };
      if (edit) { a.p_id = edit.id; await update(a); snack('Check updated'); }
      else { a.p_force = !!force.current; await create(a); snack(mgr ? 'Check logged' : 'Check logged, the office knows it\u2019s coming'); }
      onSaved(); onClose();
    } catch (e) {
      if (/DUPLICATE/.test((e && e.message) || '')) { force.current = true; setErr(errText(e) + '. Tap Save check again to log it anyway.'); }
      else setErr('Couldn\u2019t save: ' + errText(e));
    } finally { setBusy(false); }
  }

  const has = !!photo.url, keeps = !has && edit && edit.photo;
  return (
    <Sheet open={open} title={edit ? 'Edit Check' : 'Log a Check'} onClose={onClose}
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button busy={busy} onClick={save}>{busy ? 'Saving…' : edit ? 'Save' : 'Save check'}</Button></>}>
      <form className="rc-form" onSubmit={e => { e.preventDefault(); save(); }} noValidate>
        <Field id="rc-customer" label="Customer name"><input id="rc-customer" data-rc-autofocus value={v.customer} onChange={set('customer')} maxLength={120} autoComplete="off" autoCapitalize="words" /></Field>
        <Field id="rc-address" label="Address / job"><input id="rc-address" value={v.address} onChange={set('address')} maxLength={200} autoComplete="off" /></Field>
        <Field id="rc-phone" label="Phone (optional)"><input id="rc-phone" type="tel" value={v.phone} onChange={set('phone')} maxLength={40} autoComplete="off" /></Field>
        <div className="rc-two">
          <Field id="rc-amount" label="Amount"><input id="rc-amount" inputMode="decimal" placeholder="$0.00" value={v.amount} onChange={set('amount')} autoComplete="off" /></Field>
          <Field id="rc-no" label="Check #"><input id="rc-no" inputMode="numeric" value={v.no} onChange={set('no')} maxLength={30} autoComplete="off" /></Field>
        </div>
        <Field id="rc-date" label="Date on the check"><input id="rc-date" type="date" max={addDays(today(), MAX_AHEAD)} value={v.date} onChange={set('date')} /></Field>
        <div className={'rc-drop' + (has ? ' has-photo' : '') + (over ? ' is-over' : '')}
          onDragEnter={e => { e.preventDefault(); setOver(true); }} onDragOver={e => { e.preventDefault(); setOver(true); }}
          onDragLeave={e => { e.preventDefault(); setOver(false); }}
          onDrop={e => { e.preventDefault(); setOver(false); usePhoto(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]); }}>
          <label className="rc-addphoto" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.current && fileIn.current.click(); } }}>
            <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={e => usePhoto(e.target.files && e.target.files[0])} />
            {has ? <img className="rc-thumb" src={photo.url} alt="Photo of the check" /> : <Icon name="camera" size={20} />}
            <span><b>{has ? 'Photo added' : keeps ? 'Replace the photo' : 'Add photo of the check'}</b><small>{has ? 'Tap to retake' : 'Tap to take one, or drop it here. Only managers see it.'}</small></span>
          </label>
          {has && <button type="button" className="rc-x rc-ph-x" aria-label="Remove the photo" onClick={dropPhoto}><Icon name="x" size={16} /></button>}
        </div>
        <Field id="rc-note" label="Note (optional)"><textarea id="rc-note" rows={2} maxLength={500} value={v.note} onChange={set('note')} /></Field>
        {err && <p className="rc-err" role="alert"><Icon name="alert-triangle" size={16} />{err}</p>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}
