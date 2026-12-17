// One tool in a sheet: what it is, where it is, its history and files, and what you can do with it.
//   out     check it out (who, the truck it rides on, condition, a photo)
//   return  bring it back (condition, a note when something's off, a photo)
//   damage  report damage (a note and a photo); it goes to Needs repair
//   info    everything else, with the actions that fit: check out, return, take it over, managers' edit tools
// A scanned sticker (#asset=TAG) and the old fdToolsOpen / assetQuickReturn calls open this too.
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { Sheet, Icon, Field, Err, Seg, PhotoPick, Status, Tile, useKeep, SPRING } from './parts.jsx';
import { closeDialog, openDialog } from './dialogs.js';
import { inventory, lastOf, withMe, keptAt, when, clock, first, today, canManage, me, errText, snack, changed, loadTrucks, loadStaff, openFile, up, plural } from './data.js';

const CONDS = [['Good', 'Good'], ['Fair', 'Fair'], ['Poor', 'Poor'], ['Needs Repair', 'Repair']];

function resolve(tag) {
  const inv = inventory(); tag = up(tag);
  if (inv[tag]) return tag;
  try { const t = window.foQrData && window.foQrData.resolve(tag); if (t && inv[t]) return t; } catch (e) { /* not there */ }
  return '';
}
// The mode a tool opens in when nobody asked for one.
export function modeFor(i, mgr) {
  if (!i) return 'info';
  if (i.status === 'Available' || i.status === 'On Truck') return i.status === 'Available' ? 'out' : 'info';
  if (i.status === 'Checked Out' && (withMe(i) || mgr)) return 'return';
  return 'info';
}

function Facts({ i, mgr }) {
  const ret = lastOf(i, ['Check In']), month = today().slice(0, 7);
  const outs = (i.history || []).filter(e => e.type === 'Check Out' && String(e.date || '').slice(0, 7) === month).length;
  const co = lastOf(i, ['Check Out']);
  const who = i.status === 'Checked Out' ? (withMe(i) ? 'You' : i.employee || 'Someone') + (co && co.ts ? ', since ' + clock(co.ts) + (co.date === today() ? '' : ' ' + when(co.date)) : '')
    : i.status === 'On Truck' ? 'Lives on ' + (i.truck || 'a truck') : 'Nobody';
  const svc = [i.lastService ? 'Last ' + when(i.lastService) : '', i.nextService ? 'Next ' + when(i.nextService) : '', i.hours ? i.hours + (/[a-z]/i.test(i.hours) ? '' : ' hrs') : ''].filter(Boolean).join(', ');
  return (
    <dl className="rx-facts">
      <div><dt>Who has it</dt><dd>{who}</dd></div>
      <div><dt>Condition</dt><dd>{i.condition || 'Good'}</dd></div>
      <div><dt>Kept at</dt><dd>{keptAt(i) || 'Shop'}{mgr && <button type="button" className="rx-link" onClick={() => openDialog('location', { tag: i.tag })} data-rx-act="location">Edit</button>}</dd></div>
      <div><dt>Last returned</dt><dd>{ret ? when(ret.date) + (ret.employee ? ', ' + first(ret.employee) : '') : '—'}</dd></div>
      <div><dt>Out this month</dt><dd>{plural(outs, 'time')}</dd></div>
      {svc && <div><dt>Service</dt><dd>{svc}</dd></div>}
    </dl>
  );
}
function History({ i }) {
  const h = (i.history || []).slice(-8).reverse();
  const files = (i.files || []).slice(-6);
  return (
    <div className="rx-hist">
      <h3>History</h3>
      <ol>
        {h.map((e, k) => (
          <li key={e.id || k}><b>{e.type || 'Update'}</b>
            <span>{[when(e.date, e.ts, true), e.employee || e.truck || '', e.condition || '', e.location ? 'kept at ' + e.location : '', e.notes || ''].filter(Boolean).join(', ')}</span></li>
        ))}
      </ol>
      {files.length > 0 && <div className="rx-files">{files.map((f, k) => (
        <button key={k} type="button" className="rh-btn is-ghost rx-file" onClick={() => openFile(f)}><Icon name={/^image\//.test(f.type || '') ? 'camera' : 'document'} size={15} /><span>{/^image\//.test(f.type || '') ? 'Photo' : f.name || 'File'}</span></button>
      ))}</div>}
    </div>
  );
}

export function ToolSheet({ d, mgr }) {
  const open = !!d && d.kind === 'tool';
  const inv = inventory();
  const real = open ? resolve(d.tag) : '';
  const live = open ? (real ? inv[real] : { missing: true, tag: up(d.tag) }) : null;
  const i = useKeep(live);
  const [mode, setMode] = useState('info');
  const [cond, setCond] = useState('Good'), [who, setWho] = useState(''), [truck, setTruck] = useState(''), [note, setNote] = useState(''), [files, setFiles] = useState([]);
  const [trucks, setTrucks] = useState(null), [staff, setStaff] = useState([]);
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const key = open ? d.at : 0;
  useEffect(() => {
    if (!open) return;
    const it = real ? inventory()[real] : null;
    const m0 = d.mode && d.mode !== 'auto' ? d.mode : modeFor(it, mgr);
    setMode(m0); setCond('Good'); setWho(me().username || ''); setTruck(''); setNote(''); setFiles([]); setErr(''); setBusy('');
  }, [key]);
  useEffect(() => {
    if (!open || mode !== 'out') return undefined;
    let live2 = true;
    loadTrucks().then(t => { if (!live2) return; setTrucks(t); setTruck(x => x || t.todays || ''); }).catch(() => {});
    if (mgr) loadStaff().then(s => { if (live2) setStaff(s); });
    return () => { live2 = false; };
  }, [key, mode]);
  if (!i) return <Sheet open={false} title="" onClose={closeDialog} />;

  if (i.missing) {
    return (
      <Sheet open={open} title="Tool not found" onClose={closeDialog} className="rx-layer" label="Tool not found"
        footer={<div className="rx-foot"><div className="rc-acts"><button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Close</span></button>
          <button type="button" className="rh-btn is-primary" onClick={() => { closeDialog(); window.hqAssetsSearch && window.hqAssetsSearch(i.tag); }}><span>Search tools</span></button></div></div>}>
        <div className="rx-form rx-missing" data-rx-dialog="missing"><Icon name="qr-code" size={36} />
          <p>We couldn’t find a tool tagged <b>{i.tag}</b>.</p>
          <p className="rx-help">The sticker may be from a tool that was renamed or retired. Search for it, or ask a manager to register it.</p></div>
      </Sheet>
    );
  }

  const isMine = withMe(i), out = i.status === 'Checked Out' || (i.status === 'Needs Repair' && !!i.employee);
  const canOut = i.status === 'Available' || i.status === 'On Truck';
  const canReturn = i.status === 'Checked Out' && (isMine || mgr);
  const bad = cond !== 'Good';
  async function run(kind) {
    if (busy) return;
    setBusy(kind); setErr('');
    try {
      let msg = '';
      if (kind === 'out' || kind === 'return') {
        const e = await window.fdToolsData.save({ tag: i.tag, mode: kind, who, cond, truck, note, files });
        msg = kind === 'out' ? i.tag + ' checked out to ' + e.employee + (e.goingOn ? ', ' + e.goingOn : '') : i.tag + ' returned' + (e.status === 'Needs Repair' ? ', flagged for repair' : '');
      } else if (kind === 'damage') {
        await window.foQrData.damage(i.tag, note, files); msg = 'Damage reported for ' + (i.asset || i.tag);
      } else if (kind === 'takeover') {
        await window.foQrData.checkOut(i.tag); msg = (i.asset || i.tag) + ' checked out to you';
      } else if (kind === 'checkin') {
        await window.foQrData.checkIn(i.tag); msg = (i.asset || i.tag) + ' checked in';
      }
      setBusy('');
      changed();
      snack('✓ ' + msg);
      closeDialog();
    } catch (e) { setBusy(''); setErr(errText(e)); }
  }

  const title = i.asset || 'Unnamed tool';
  let body = null, main = null;
  if (mode === 'out') {
    const tl = (trucks && trucks.list) || [];
    body = <>
      <Field label="Who’s taking it?" as="div">
        {mgr ? <select className="rx-input" value={who} onChange={e => setWho(e.target.value)} data-rx-who>
          <option value={me().username || ''}>{(me().username || 'Me') + ' (you)'}</option>
          {staff.filter(s => s.user_id !== me().uid).map(s => <option key={s.user_id} value={s.display_name}>{s.display_name}</option>)}
        </select> : <p className="rx-who"><span className="rx-av">{(me().username || '?').charAt(0)}</span><b>{me().username}</b> (you)</p>}
      </Field>
      {tl.length > 0 && <Field label="Going on" hint="Optional" as="div"><Seg name="truck" label="Going on" value={truck} onChange={setTruck} options={tl.map(t => [t.name, t.name, t.shop])} /></Field>}
      <Field label="Condition as it leaves" as="div"><Seg name="cond" label="Condition as it leaves" value={cond} onChange={setCond} options={CONDS} /></Field>
      <Field label="Note" hint="Optional"><input className="rx-input" value={note} onChange={e => setNote(e.target.value)} placeholder="Job, missing pieces, existing damage" maxLength={160} /></Field>
      <PhotoPick files={files} onChange={setFiles} label="Add a photo" need={bad} capture />
      <p className="rx-rule">Every tool is checked out before it leaves the shop or truck.</p>
    </>;
    main = <m.button type="button" className="rh-btn is-primary rx-go" onClick={() => run('out')} disabled={!!busy} data-rx-go whileTap={{ scale: 0.97 }} transition={SPRING}>
      <span>{busy ? 'Saving…' : 'Check out ' + i.tag}</span></m.button>;
  } else if (mode === 'return') {
    body = <>
      <p className="rx-who"><span className="rx-av">{(i.employee || '?').charAt(0)}</span><span><b>{i.employee || '—'}{isMine ? ' (you)' : ''}</b><small>Goes back to {keptAt(i) || 'the shop'}</small></span></p>
      <Field label="Condition coming back" as="div"><Seg name="cond" label="Condition coming back" value={cond} onChange={setCond} options={CONDS} /></Field>
      <Field label="Note" hint={bad ? 'What’s wrong?' : 'Optional'}><textarea className="rx-input" rows={2} value={note} onChange={e => setNote(e.target.value)}
        placeholder={bad ? 'Describe the damage or what’s missing' : 'Anything to report?'} data-rx-note /></Field>
      <PhotoPick files={files} onChange={setFiles} label="Add a photo" need={bad} capture />
      <p className="rx-rule">Damaged or poor-condition tools need a note and photo.</p>
    </>;
    main = <m.button type="button" className="rh-btn is-primary rx-go" onClick={() => run('return')} disabled={!!busy} data-rx-go whileTap={{ scale: 0.97 }} transition={SPRING}>
      <span>{busy ? 'Saving…' : 'Return ' + i.tag}</span></m.button>;
  } else if (mode === 'damage') {
    body = <>
      <Field label="What’s wrong?"><textarea className="rx-input" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Cracked wand, leaking hose…" data-rc-autofocus data-rx-note /></Field>
      <PhotoPick files={files} onChange={setFiles} label="Add a photo" capture />
      <p className="rx-rule">The tool goes to Needs repair and managers see it on Maintenance.</p>
    </>;
    main = <m.button type="button" className="rh-btn is-primary rx-danger rx-go" onClick={() => run('damage')} disabled={!!busy} data-rx-go whileTap={{ scale: 0.97 }} transition={SPRING}>
      <span>{busy ? 'Sending…' : 'Send damage report'}</span></m.button>;
  } else {
    body = <>
      <Facts i={i} mgr={mgr} />
      {i.notes && <p className="rx-notes">{i.notes}</p>}
      <div className="rx-acts" role="group" aria-label="Do something with this tool">
        {canOut && <button type="button" className="rh-btn is-primary" onClick={() => setMode('out')} data-rx-act="out"><Icon name="user-plus" size={15} /><span>Check out</span></button>}
        {canReturn && <button type="button" className="rh-btn is-primary" onClick={() => setMode('return')} data-rx-act="return"><Icon name="swap" size={15} /><span>Return</span></button>}
        {out && !isMine && !mgr && i.status === 'Checked Out' && <button type="button" className="rh-btn is-ghost" onClick={() => run('takeover')} disabled={!!busy} data-rx-act="takeover"><Icon name="user-plus" size={15} /><span>Take it over</span></button>}
        {out && !canReturn && <button type="button" className="rh-btn is-ghost" onClick={() => run('checkin')} disabled={!!busy} data-rx-act="checkin"><Icon name="check-circle" size={15} /><span>Check in for {first(i.employee)}</span></button>}
        <button type="button" className="rh-btn is-ghost" onClick={() => setMode('damage')} data-rx-act="damage"><Icon name="camera" size={15} /><span>Report damage</span></button>
      </div>
      {mgr && <div className="rx-acts is-mgr" role="group" aria-label="Manager tools">
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('edit', { tag: i.tag })} data-rx-act="edit"><Icon name="pen-new" size={15} /><span>Edit</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('assign', { tag: i.tag })} data-rx-act="assign"><Icon name="user-plus" size={15} /><span>Assign to someone</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('truck', { tag: i.tag })} data-rx-act="truck"><Icon name="truck" size={15} /><span>{i.status === 'On Truck' ? 'Change truck' : 'Put on a truck'}</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('maint', { tag: i.tag })} data-rx-act="maint"><Icon name="settings" size={15} /><span>Log maintenance</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('labels', { items: [i] })} data-rx-act="qr"><Icon name="qr-code" size={15} /><span>QR label</span></button>
      </div>}
      <History i={i} />
    </>;
  }
  const back = mode !== 'info' ? <button type="button" className="rh-btn is-ghost" onClick={() => { setMode('info'); setErr(''); }} data-rx-back><span>Details</span></button> : null;
  return (
    <Sheet open={open} title={title} sub={i.tag + ', ' + (i.category || 'Other')} onClose={closeDialog} className="rx-layer" label={title}
      footer={<div className="rx-foot"><Err text={err} /><div className="rc-acts">{back || <button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Close</span></button>}{main}</div></div>}>
      <div className="rx-form" data-rx-dialog="tool" data-rx-tool={i.tag} data-rx-mode={mode}>
        <div className="rx-tool-top"><Tile item={i} size={22} /><Status s={i.status} />{i.status === 'On Truck' && <span className="rx-plate">{i.truck}</span>}</div>
        <m.div key={mode} className="rx-mode" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={SPRING}>{body}</m.div>
      </div>
    </Sheet>
  );
}
