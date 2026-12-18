// The weekly inspection, in a sheet (from the bottom on a phone, from the right on a laptop). Who and which truck, the
// date, engine hours and mileage, then the pre-trip checklist in two groups: "Must pass" (a fail takes the truck out of
// service) and "Truck & rig" (issues go to a manager). Each check is Pass or Issue; an issue asks for a note or a photo.
// The footer says what will happen when it is sent. Saving is truckSaveInspection, so it works with no signal (the
// outbox keeps it on the phone and sends it later), and the must-pass rule, repairs and maintenance entry all apply.
import { openDialog } from './dialogs.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Button } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { F, MT, checks, checkName, checkHint, outcomeOf, num, plural, today, norm, uploadPhotos, saveInspection, newId, errText, inspectedThisWeek } from './data.js';

function blank(truck, me) {
  return { truck: truck || '', other: false, person: { employee: me.username || '', staff_id: me.uid || undefined }, date: today(), odo: '', miles: '', ck: {}, notesBy: {}, photos: {}, notes: '' };
}
// The truck to start on: the one asked for, else the person's usual truck, else the first one not inspected this week.
export function pickTruck(list, states, wks, pw, me) {
  const f = F(), person = { employee: me.username || '', staff_id: me.uid };
  const u = (f && f.usualTruck(pw, person)) || (window.hhMyTruck ? window.hhMyTruck().truck : '');
  let hit = list.find(t => norm(t.name) === norm(u));
  if (!hit) hit = list.find(t => { const s = states[norm(t.name)]; return s && !s.shop && !inspectedThisWeek(wks[norm(t.name)]); });
  return hit ? hit.name : (list[0] ? list[0].name : '');
}

function Photos({ files, onAdd, onRemove, label }) {
  const urls = useMemo(() => files.map(f => { try { return URL.createObjectURL(f); } catch (e) { return ''; } }), [files]);
  useEffect(() => () => urls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* gone */ } }), [urls]);
  return (
    <div className="rk-photos">
      {files.map((f, i) => (
        <span key={i} className="rk-ph">{urls[i] ? <img src={urls[i]} alt={'Photo ' + (i + 1) + ' of ' + label} /> : <Icon name="camera" size={16} />}
          <button type="button" className="rk-ph-x" onClick={() => onRemove(i)} aria-label={'Remove photo ' + (i + 1)}><Icon name="x" size={12} /></button></span>
      ))}
      {files.length < 4 && (
        <label className="rk-addph"><Icon name="camera" size={18} /><span>{files.length ? 'Add another' : 'Add a photo'}</span>
          <input type="file" accept="image/*" capture="environment" onChange={e => { onAdd(Array.from(e.target.files || [])); e.target.value = ''; }} aria-label={'Add a photo of ' + label} /></label>
      )}
    </div>
  );
}

function CheckRow({ c, i, s, note, files, onSet, onNote, onPhotos }) {
  const hint = checkHint(c.label), name = checkName(c.label);
  return (
    <li className={'rk-ck-item' + (c.grounding ? ' is-must' : '') + (s ? ' is-' + s : '')} data-rk-check={c.label}>
      <div className="rk-ck-row">
        <span className="rk-tx"><b>{name}</b>{hint && <small>{hint}</small>}</span>
        <span className="rk-seg" role="radiogroup" aria-label={name}>
          <button type="button" role="radio" aria-checked={s === 'pass'} className={'is-pass' + (s === 'pass' ? ' is-on' : '')} onClick={() => onSet('pass')} aria-label={name + ': Pass'}><Icon name="tick" size={15} /><span>Pass</span></button>
          <button type="button" role="radio" aria-checked={s === 'issue'} className={'is-issue' + (s === 'issue' ? ' is-on' : '')} onClick={() => onSet('issue')} aria-label={name + ': ' + (c.grounding ? 'Fail' : 'Issue')}><Icon name="alert-triangle" size={15} /><span>{c.grounding ? 'Fail' : 'Issue'}</span></button>
        </span>
      </div>
      {s === 'issue' && (
        <div className="rk-ck-issue">
          <textarea id={'rk-note-' + i} rows={2} value={note} onChange={e => onNote(e.target.value)} placeholder="What’s wrong?" aria-label={'What’s wrong with ' + name + '?'} />
          <Photos files={files} label={name} onAdd={a => onPhotos(files.concat(a).slice(0, 4))} onRemove={k => onPhotos(files.filter((_, j) => j !== k))} />
        </div>
      )}
    </li>
  );
}

export function InspectForm({ open, start, list, states, pw, insp, mgr, admin, me, staff, onClose, onSaved, snack }) {
  const [v, setV] = useState(() => blank(start, me));
  const [ask, setAsk] = useState(null);        // null | 'rest' (confirm the must-pass checks) | 'submit' (some unanswered)
  const [sure, setSure] = useState({});        // must-pass label -> confirmed, for "Mark the rest passed"
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const was = useRef(false);
  useEffect(() => {
    if (open && !was.current) { setV(blank(start, me)); setAsk(null); setSure({}); setErr(''); setBusy(false); }
    was.current = open;
  }, [open, start]);

  const C = checks(), f = F();
  const set = patch => setV(x => Object.assign({}, x, patch));
  const setIn = (k, l, val) => setV(x => Object.assign({}, x, { [k]: Object.assign({}, x[k], { [l]: val }) }));
  const issues = C.filter(c => v.ck[c.label] === 'issue').map(c => c.label);
  const notesText = [String(v.notes || '').trim()].concat(issues.map(l => { const n = String(v.notesBy[l] || '').trim(); return n ? l + ': ' + n : ''; })).filter(Boolean).join(', ');
  const out = outcomeOf(v.ck, notesText);
  const left = C.filter(c => !v.ck[c.label]);
  const failMust = C.some(c => c.grounding && v.ck[c.label] === 'issue');
  const st = v.truck ? states[norm(v.truck)] : null;
  const lr = v.truck && f ? f.readings(pw, insp, v.truck)[0] : null;
  const lm = v.truck && MT() ? MT().current(v.truck, insp) : null;
  const inList = list.some(t => t.name === v.truck);
  const T = v.truck || 'The truck';

  let banner;
  if (failMust) banner = { tone: 'bad', icon: 'alert-triangle', b: T + ' will go out of service', s: 'Failed: ' + out.groundingFailed.filter(l => v.ck[l] === 'issue').map(checkName).join(', ') + '. A manager is flagged.' };
  else if (left.length) banner = { tone: 'warn', icon: 'info', b: plural(left.length, 'check') + ' not answered yet', s: 'Anything left unanswered is flagged' + (left.some(c => c.grounding) ? '; an unanswered must-pass check takes ' + T + ' out of service.' : ' for review.') };
  else if (issues.length || String(v.notes || '').trim()) banner = { tone: 'warn', icon: 'info', b: T + ' stays in service', s: issues.length ? plural(issues.length, 'issue') + ' go' + (issues.length === 1 ? 'es' : '') + ' to a manager.' : 'Your note goes to a manager.' };
  else banner = { tone: 'ok', icon: 'check', b: T + ' is good to go', s: 'Everything passed.' };

  function markRest() {
    if (!left.length) return;
    if (left.some(c => c.grounding)) { setSure({}); setAsk('rest'); return; }
    setV(x => { const ck = Object.assign({}, x.ck); left.forEach(c => { ck[c.label] = 'pass'; }); return Object.assign({}, x, { ck }); });
  }
  function confirmRest() {
    setV(x => { const ck = Object.assign({}, x.ck); left.forEach(c => { ck[c.label] = 'pass'; }); return Object.assign({}, x, { ck }); });
    setAsk(null);
  }
  function pickPerson(uid) {
    if (!uid || uid === me.uid) { set({ person: { employee: me.username || '', staff_id: me.uid || undefined } }); return; }
    const s = (staff || []).find(r => r.user_id === uid);
    if (s) set({ person: { employee: s.display_name, staff_id: s.user_id } });
  }

  const lowOk = useRef('');   // a lower-than-last reading the person already said to keep
  async function submit(force) {
    if (busy) return;
    setErr('');
    const truck = String(v.truck || '').trim();
    if (!truck) { setErr('Pick a truck.'); return; }
    const noNote = issues.find(l => !String(v.notesBy[l] || '').trim() && !(v.photos[l] || []).length);
    if (noNote) { setErr('Add a note or photo for \u201c' + checkName(noNote) + '\u201d.'); const el = document.getElementById('rk-note-' + C.findIndex(c => c.label === noNote)); if (el) el.focus(); return; }
    const odo = String(v.odo || '').trim();
    if (odo && !isFinite(num(odo))) { setErr('Engine hours should be a number.'); return; }
    if (odo && num(odo) < 0) { setErr('Engine hours can\u2019t be negative. Check the engine hour meter.'); const el = document.getElementById('rk-odo'); if (el) el.focus(); return; }
    // Lower than the last reading is almost always a typo; the meter can be swapped, so it asks instead of blocking.
    if (odo && lr && num(odo) < Number(lr.value) && lowOk.current !== odo) {
      const ok = window.hqConfirm ? await window.hqConfirm('That\u2019s lower than the last reading (' + f.fmtH(lr.value) + ' h). Save ' + f.fmtH(num(odo)) + ' h anyway?', { ok: 'Save anyway' }) : true;
      if (!ok) { const el = document.getElementById('rk-odo'); if (el) el.focus(); return; }
      lowOk.current = odo;
    }
    if (left.length && !force) { setAsk('submit'); return; }
    setAsk(null); setBusy(true);
    try {
      const id = newId(), files = await uploadPhotos(id, truck, v.photos, v.ck);
      const who = mgr ? v.person : { employee: me.username, staff_id: me.uid || undefined };
      const rec = { id, employee: who.employee, staff_id: who.staff_id, truck, date: v.date || today(), odometer: odo, checks: out.checks, notes: notesText, source: 'form' };
      if (odo) rec.hours = num(odo);
      const mil = MT() ? MT().parseMileage(v.miles) : null; if (mil) rec.mileage = mil;
      const iss = issues.map(l => ({ label: l, note: String(v.notesBy[l] || '').trim(), files: files[l] || [] }));
      if (iss.length) rec.issues = iss;
      const saved = await saveInspection(rec);
      setBusy(false);
      onSaved(saved);
    } catch (e) {
      setBusy(false);
      setErr('Couldn’t save the inspection: ' + errText(e));
    }
  }

  const must = C.map((c, i) => [c, i]).filter(([c]) => c.grounding), rig = C.map((c, i) => [c, i]).filter(([c]) => !c.grounding);
  const row = ([c, i]) => (
    <CheckRow key={c.label} c={c} i={i} s={v.ck[c.label] || ''} note={v.notesBy[c.label] || ''} files={v.photos[c.label] || []}
      onSet={s => { setIn('ck', c.label, s); if (s === 'issue') setTimeout(() => { const n = document.getElementById('rk-note-' + i); if (n && !n.value) n.focus(); }, 40); }}
      onNote={val => setIn('notesBy', c.label, val)} onPhotos={a => setIn('photos', c.label, a)} />
  );

  const footer = (
    <div className="rk-foot">
      {ask === 'submit' ? (
        <div className={'rk-banner is-' + (left.some(c => c.grounding) ? 'bad' : 'warn')} role="alert">
          <Icon name="alert-triangle" size={20} />
          <span><b>{left.length === C.length ? 'Nothing is answered yet. Send it anyway?' : left.length + ' of ' + C.length + ' checks aren’t answered. Send it anyway?'}</b>
            <small>{(left.length === C.length ? 'Every check' : 'Those checks') + ' will be saved as not passed' + (left.some(c => c.grounding) ? ', and ' + T + ' goes out of service until a manager clears it.' : ' and sent to a manager for review.')}</small></span>
        </div>
      ) : (
        <div className={'rk-banner is-' + banner.tone} id="rk-outcome" aria-live="polite"><Icon name={banner.icon} size={20} /><span><b>{banner.b}</b><small>{banner.s}</small></span></div>
      )}
      {err && <p className="rc-err" role="alert">{err}</p>}
      <div className="rc-acts">
        {ask === 'submit' ? <>
          <Button kind="ghost" onClick={() => setAsk(null)}>Keep checking</Button>
          <button type="button" className={'rh-btn is-primary' + (left.some(c => c.grounding) ? ' rk-danger' : '')} onClick={() => submit(true)} disabled={busy}><span>{busy ? 'Saving…' : 'Send anyway'}</span></button>
        </> : <>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <button type="button" id="rk-submit" className={'rh-btn is-primary' + (failMust ? ' rk-danger' : '')} onClick={() => submit(false)} disabled={busy}><span>{busy ? 'Saving…' : 'Submit inspection'}</span></button>
        </>}
      </div>
    </div>
  );

  return (
    <Sheet open={open} title={'New inspection' + (v.truck ? ', ' + v.truck : '')} onClose={onClose} wide className="rk-layer" footer={footer} label="New truck inspection">
      <div className="rk-form" data-rk-form>
        <div className="rk-fields">
          <label className="rc-field"><span>Inspected by</span>
            {mgr ? (
              <select value={v.person.staff_id || ''} onChange={e => pickPerson(e.target.value)} id="rk-emp">
                <option value={me.uid || ''}>{me.username || 'Me'}</option>
                {(staff || []).filter(s => s.user_id !== me.uid).map(s => <option key={s.user_id} value={s.user_id}>{s.display_name}</option>)}
              </select>
            ) : <input id="rk-emp" value={me.username || ''} readOnly title="Records are filed under your login" />}
          </label>
          <label className="rc-field"><span>Truck</span>
            {v.other ? (
              <span className="rk-other"><input id="rk-truck" value={v.truck} onChange={e => set({ truck: e.target.value })} placeholder="Maverick, a rental…" maxLength={40} data-rc-autofocus />
                <button type="button" className="rh-link" onClick={() => set({ other: false, truck: list[0] ? list[0].name : '' })}>Pick from the list</button></span>
            ) : (
              <select id="rk-truck" value={inList || !v.truck ? v.truck : '__cur'} onChange={e => { if (e.target.value === '__other') set({ other: true, truck: '' }); else set({ truck: e.target.value }); }}>
                {!v.truck && <option value="">Pick a truck</option>}
                {list.map(t => { const s = states[norm(t.name)]; return <option key={t.name} value={t.name}>{t.name}{s && s.oos ? ' (out of service)' : s && s.inactive ? ' (in the shop)' : ''}</option>; })}
                {v.truck && !inList && <option value="__cur">{v.truck}</option>}
                <option value="__other">Other vehicle…</option>
              </select>
            )}
          </label>
          <label className="rc-field"><span>Date</span><input type="date" id="rk-date" value={v.date} onChange={e => set({ date: e.target.value })} /></label>
          <label className="rc-field"><span>Engine hours{lr ? <em> · last {f.fmtH(lr.value)} h, {f.when(lr.date)}</em> : <em> · optional</em>}</span>
            <span className="rk-suffix"><input id="rk-odo" inputMode="decimal" value={v.odo} onChange={e => set({ odo: e.target.value })} placeholder={lr ? f.fmtH(lr.value) : 'Optional'} /><i>h</i></span></label>
          <label className="rc-field"><span>Truck mileage{lm ? <em> · last {MT().miles(lm.miles)}</em> : <em> · optional</em>}</span>
            <span className="rk-suffix"><input id="rk-miles" inputMode="numeric" autoComplete="off" value={v.miles} onChange={e => set({ miles: MT() ? MT().cleanMileage(e.target.value) : e.target.value })} placeholder={lm ? MT().miles(lm.miles) : 'Optional'} /><i>mi</i></span></label>
        </div>
        {st && st.oos && <p className="rk-banner is-bad rk-inline-b"><Icon name="alert-triangle" size={18} /><span><b>{v.truck} is out of service</b><small>A manager has to clear it. You can still log an inspection.</small></span></p>}

        <div className="rk-ck-top">
          <h3>Pre-trip checklist <span className="rk-gn">{C.length - left.length} of {C.length}</span></h3>
          <span className="rk-ck-b">
            {admin && window.hqTruckChecklist && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('checklist')} data-rk-edit-checklist><Icon name="edit" size={15} /><span>Edit checklist</span></button>}
            {left.length > 0 && <button type="button" className="rh-btn rk-btn is-ghost" onClick={markRest}><Icon name="check" size={15} /><span>Mark the rest passed</span></button>}
          </span>
        </div>
        {ask === 'rest' && (
          <div className="rk-confirm" role="group" aria-label="Confirm the must-pass checks">
            <p><b>Checked everything?</b> These keep the truck off the road if they fail. Confirm you looked at each one.</p>
            {left.filter(c => c.grounding).map(c => (
              <label key={c.label} className="rk-confirm-row"><input type="checkbox" checked={!!sure[c.label]} onChange={e => setSure(s => Object.assign({}, s, { [c.label]: e.target.checked }))} />
                <span>I checked: <b>{checkName(c.label)}</b></span></label>
            ))}
            <span className="rc-acts">
              <Button kind="ghost" onClick={() => setAsk(null)}>Cancel</Button>
              <button type="button" className="rh-btn is-primary" disabled={!left.filter(c => c.grounding).every(c => sure[c.label])} onClick={confirmRest}><span>Mark {plural(left.length, 'check')} passed</span></button>
            </span>
          </div>
        )}
        {must.length > 0 && <><div className="rk-ck-h"><h4>Must pass</h4><small>A fail takes the truck out of service</small></div><ul className="rk-ck-list">{must.map(row)}</ul></>}
        {rig.length > 0 && <><div className="rk-ck-h"><h4>Truck &amp; rig</h4><small>Issues go to a manager</small></div><ul className="rk-ck-list">{rig.map(row)}</ul></>}
        <label className="rc-field rk-notes"><span>Other issues or notes</span>
          <textarea id="rk-notes" rows={3} value={v.notes} onChange={e => set({ notes: e.target.value })} placeholder="Anything damaged, missing, low, or unsafe?" /></label>
      </div>
    </Sheet>
  );
}
