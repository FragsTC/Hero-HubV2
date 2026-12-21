// Every dialog on the Trucks page, in React: a repair (timeline, owner, part order, back in service), marking an
// inspection resolved, logging a service, a maintenance item, setting up a truck's schedule, setting mileage, the
// truck list and the pre-trip checklist. The rules and the saves stay in the files the rest of the app uses
// (js/truck-repairs.js, js/truck-maint.js, js/field-data.js, js/truck-checklist.js, js/app.js); each one has a save
// with no screen attached, and these forms call it. What was typed wrong comes back as an error marked plain.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, Button, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Avatar } from '../checks/Detail.jsx';
import { F, R, MT, checkName, today, plural, errText } from './data.js';
import { useDialog, closeDialog, openDialog } from './dialogs.js';
import { Thumb, repairTone } from './Repairs.jsx';
import { Files } from './Maint.jsx';

const FADE = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.15 } }, transition: SPRING };
// A sheet keeps drawing while it slides away, so it holds on to the last thing it showed.
function useKeep(v) { const r = useRef(v); if (v) r.current = v; return r.current; }
function say(e) { return e && e.plain ? e.message : 'Couldn’t save: ' + errText(e); }

function Field({ label, hint, children, className }) {
  return <label className={'rc-field' + (className ? ' ' + className : '')}><span>{label}{hint ? <em> · {hint}</em> : null}</span>{children}</label>;
}
function Num({ value, onChange, unit, placeholder, id, decimal, focus }) {
  return <span className="rk-suffix"><input id={id} inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" value={value} placeholder={placeholder || ''}
    onChange={e => onChange(e.target.value)} {...(focus ? { 'data-rc-autofocus': true } : {})} /><i>{unit}</i></span>;
}
function Err({ text }) {
  return <AnimatePresence initial={false}>{text ? <m.p key={text} className="rc-err" role="alert" {...FADE}>{text}</m.p> : null}</AnimatePresence>;
}
function PhotoPick({ files, onChange, label, accept, capture }) {
  return (
    <label className="rk-addph">
      <input type="file" accept={accept || 'image/*'} multiple {...(capture ? { capture: 'environment' } : {})}
        onChange={e => { onChange(Array.from(e.target.files || []).slice(0, 4)); }} />
      <Icon name="camera" size={16} /><span>{files.length ? plural(files.length, 'file') + ' added' : label}</span>
    </label>
  );
}

// A form in a sheet: one main button that runs the save, shows what went wrong, and closes when it worked.
function FormSheet({ open, title, sub, ok, run, onDone, left, danger, wide, children, name }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { if (open) { setBusy(false); setErr(''); } }, [open]);
  async function go() {
    if (busy) return;
    setBusy(true); setErr('');
    try { const res = await run(); setBusy(false); if (res !== false) onDone(res); }
    catch (e) { setBusy(false); if (!(e && e.quiet)) setErr(say(e)); }
  }
  return (
    <Sheet open={open} title={title} sub={sub} onClose={closeDialog} wide={wide} className="rk-layer rk-dlg" label={title}
      footer={<div className="rk-foot"><Err text={err} />
        <div className="rc-acts">{left}<Button kind="ghost" onClick={closeDialog}>Cancel</Button>
          <button type="button" className={'rh-btn is-primary' + (danger ? ' rk-danger' : '')} onClick={go} disabled={busy} data-rk-ok><span>{busy ? 'Saving…' : ok}</span></button></div></div>}>
      <form className="rk-form" data-rk-dialog={name} onSubmit={e => { e.preventDefault(); go(); }}>{children}<button type="submit" hidden aria-hidden="true" tabIndex={-1} /></form>
    </Sheet>
  );
}

// ---------- a repair ----------
function when(ts) { const f = F(); return ts && f ? f.when(f.dateOf(ts), ts, true) : ''; }
function Timeline({ r }) {
  const steps = R().steps(r), f = F();
  return (
    <ol className="rk-tl">
      {steps.map(s => {
        const sub = s.step === 'reported'
          ? [s.by, when(s.at)].filter(Boolean).join(', ') + (s.repeats.length ? ', failed again ' + s.repeats.map(d => f.when(d)).join(', ') : '')
          : s.at || s.by ? [s.by, when(s.at)].filter(Boolean).join(', ') : s.state === 'todo' ? (s.step === 'ordered' ? 'Only if a part is needed' : 'Not yet') : '';
        const p = s.part;
        return (
          <li key={s.step} className={'is-' + s.state + (s.cur ? ' is-cur' : '')}>
            <span className="rk-tl-dot" aria-hidden="true">{s.state === 'done' && <Icon name="check" size={13} />}</span>
            <div>
              <b>{s.label}{s.state === 'skip' ? <em> skipped</em> : null}</b>
              {sub && <small>{sub}</small>}
              {s.owner && <p>Owner: <b>{s.owner}</b></p>}
              {p && (p.part || p.vendor || p.expected) && <p>{[p.part, p.vendor ? 'from ' + p.vendor : '', p.expected ? 'expected ' + f.shortDate(p.expected) : ''].filter(Boolean).join(' ')}</p>}
              {s.note && <p className="rk-tl-note">{s.note}</p>}
              {s.files.length > 0 && <span className="rk-tl-ph">{s.files.map((x, i) => <Thumb key={i} file={x} icon="camera" />)}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
function staffRows(staff, me) {
  const isMgr = s => /admin|manager/i.test(s.role || '');
  const rows = (staff || []).slice().sort((a, b) => ((isMgr(a) ? 0 : 1) - (isMgr(b) ? 0 : 1)) || String(a.display_name).localeCompare(String(b.display_name)));
  if (me.uid && !rows.some(s => s.user_id === me.uid)) rows.unshift({ user_id: me.uid, display_name: me.username || 'Me', role: me.role });
  return rows.map(s => ({ id: s.user_id, name: s.display_name, mgr: isMgr(s) }));
}
function Repair({ d, mgr, me, staff, snack, onDone }) {
  const open = !!d && d.kind === 'repair';
  let live = null; try { live = open && R() ? R().find(d.id) : null; } catch (e) { live = null; }
  const r = useKeep(live);
  const [owner, setOwner] = useState(''), [part, setPart] = useState({ part: '', vendor: '', expected: '' }), [showPart, setShowPart] = useState(false);
  const [note, setNote] = useState(''), [files, setFiles] = useState([]), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const id = open ? d.id : '';
  useEffect(() => {
    if (!open || !live) return;
    setOwner(live.ownerId || ''); setPart(Object.assign({ part: '', vendor: '', expected: '' }, live.part || {})); setShowPart(live.status === 'ordered');
    setNote(''); setFiles([]); setBusy(''); setErr('');
  }, [id]);
  useEffect(() => { if (open && !live) { snack('That repair isn’t here any more.'); closeDialog(); } }, [open, !!live]);
  if (!r) return <Sheet open={false} title="" onClose={closeDialog} />;
  const people = staffRows(staff, me), isOpen = r.status !== 'fixed', can = mgr && isOpen;
  const title = r.label ? checkName(r.label) : r.note || 'Note on inspection';
  async function act(kind) {
    if (busy) return;
    setBusy(kind); setErr('');
    try {
      const who = people.find(p => p.id === owner);
      const res = await R().apply(r.id, kind, { ownerId: owner, ownerName: who ? who.name : '', part, note, files });
      setBusy(''); setNote(''); setFiles([]);
      snack(res.message);
      onDone();
      if (kind === 'fixed') closeDialog();
    } catch (e) { setBusy(''); setErr(say(e)); }
  }
  return (
    <Sheet open={open} title={title} sub={r.truck + (r.must ? ', must pass' : '') + ', ' + (r.status === 'fixed' ? (r.must ? 'back in service' : 'fixed') : 'open')} onClose={closeDialog} wide className="rk-layer rk-dlg" label={'Repair: ' + title}
      footer={<div className="rk-foot"><Err text={err} />
        <div className="rc-acts">
          {can ? <>
            <Button kind="ghost" onClick={closeDialog}>Close</Button>
            <button type="button" className={'rh-btn is-primary' + (r.must ? ' rk-danger' : '')} onClick={() => act('fixed')} disabled={!!busy} data-rk-act="fixed">
              <Icon name="check" size={15} /><span>{busy === 'fixed' ? 'Saving…' : r.must ? 'Back in service' : 'Mark fixed'}</span></button>
          </> : <Button onClick={closeDialog}>Close</Button>}
        </div></div>}>
      <div className="rk-form" data-rk-dialog="repair" data-rk-repair-open={r.id}>
        <div className="rk-rd-top">
          <span className={'rk-st is-' + repairTone(r)}><i />{R().stepName(r)}</span>
          {r.ownerName && <span className="rk-own"><Avatar name={r.ownerName} /><span>{r.ownerName}</span></span>}
        </div>
        {r.must && isOpen && <p className="rk-banner is-bad"><Icon name="alert-triangle" size={18} /><span><b>{r.truck} stays out of service</b><small>Until a manager marks this back in service.</small></span></p>}
        {!mgr && isOpen && <p className="rk-note"><Icon name="info" size={15} /> A manager updates repairs. You’ll get a notification when it’s fixed if you reported it.</p>}
        <Timeline r={r} />
        {can && (
          <div className="rk-rd-act">
            <div className="rk-rd-row">
              <Field label={r.ownerId ? 'Owner' : 'Assign to'}>
                <select value={owner} onChange={e => setOwner(e.target.value)} id="rk-rp-owner">
                  <option value="">Pick someone…</option>
                  {people.map(p => <option key={p.id} value={p.id}>{p.name}{p.mgr ? ' (manager)' : ''}</option>)}
                </select>
              </Field>
              <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => act('assign')} disabled={!!busy} data-rk-act="assign"><span>{busy === 'assign' ? 'Saving…' : r.ownerId ? 'Reassign' : 'Assign'}</span></button>
            </div>
            <button type="button" className="rk-fold" aria-expanded={showPart} onClick={() => setShowPart(v => !v)}>
              <Icon name="chevron-right" size={15} /><span>{r.status === 'ordered' ? 'Part order' : 'Part ordered? (optional)'}</span></button>
            <AnimatePresence initial={false}>
              {showPart && (
                <m.div key="part" className="rk-rd-part" {...FADE}>
                  <div className="rk-fields is-3">
                    <Field label="Part"><input value={part.part} maxLength={80} placeholder="Brake pads, front" onChange={e => setPart(Object.assign({}, part, { part: e.target.value }))} id="rk-rp-part" /></Field>
                    <Field label="Vendor"><input value={part.vendor} maxLength={80} placeholder="NAPA" onChange={e => setPart(Object.assign({}, part, { vendor: e.target.value }))} id="rk-rp-vendor" /></Field>
                    <Field label="Expected"><input type="date" value={part.expected} onChange={e => setPart(Object.assign({}, part, { expected: e.target.value }))} id="rk-rp-exp" /></Field>
                  </div>
                  <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => act('ordered')} disabled={!!busy} data-rk-act="ordered"><span>{busy === 'ordered' ? 'Saving…' : r.status === 'ordered' ? 'Update part order' : 'Mark part ordered'}</span></button>
                </m.div>
              )}
            </AnimatePresence>
            <Field label="Note" hint="optional, goes with the next step">
              <textarea rows={2} maxLength={400} value={note} onChange={e => setNote(e.target.value)} placeholder={r.must ? 'Replaced the bulb, tested' : 'What was done?'} id="rk-rp-note" /></Field>
            <PhotoPick files={files} onChange={setFiles} label="Add a photo" capture />
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ---------- mark an inspection resolved ----------
function Resolve({ d, insp, snack, onDone }) {
  const open = !!d && d.kind === 'resolve';
  const x = useKeep(open ? insp.find(r => String(r.id) === String(d.id)) || null : null);
  const [note, setNote] = useState('');
  useEffect(() => { if (open) setNote(''); }, [open, open && d.id]);
  if (!x) return <Sheet open={false} title="" onClose={closeDialog} />;
  const f = F();
  return (
    <FormSheet open={open} name="resolve" title="Mark resolved" sub={x.truck} ok="Mark resolved"
      run={async () => { await R().resolveInspection(x.id, note); return x.truck + ' inspection resolved'; }}
      onDone={msg => { snack(msg); closeDialog(); onDone(); }}>
      <dl className="rk-dl">
        <dt>Truck</dt><dd><b>{x.truck}</b>, {x.status}</dd>
        <dt>Inspected</dt><dd>{[x.employee, f ? f.shortDate(x.date) : x.date].filter(Boolean).join(', ')}</dd>
        {(x.failedItems || []).length > 0 && <><dt>Not passed</dt><dd>{x.failedItems.map(checkName).join(', ')}</dd></>}
        {x.notes ? <><dt>Notes</dt><dd>{x.notes}</dd></> : null}
      </dl>
      <Field label="What was done?" hint="optional"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Replaced brake light bulb" maxLength={400} id="rk-rs-note" data-rc-autofocus /></Field>
      {x.status === 'Out of Service' && <p className="rk-banner is-warn"><Icon name="info" size={18} /><span><b>This puts {x.truck} back in service</b><small>Its open repairs from this inspection are closed too.</small></span></p>}
    </FormSheet>
  );
}

// ---------- maintenance ----------
function LogService({ d, insp, snack, onDone }) {
  const open = !!d && d.kind === 'log';
  const r = useKeep(open && MT() ? MT().rec(d.id) : null);
  const [v, setV] = useState({}), [files, setFiles] = useState([]);
  const set = p => setV(o => Object.assign({}, o, p));
  useEffect(() => { if (open && r) { setV({ date: today(), miles: '', cost: '', note: '', next: MT().nextDue(r) }); setFiles([]); } }, [open, open && d.id]);
  if (!r) return <Sheet open={false} title="" onClose={closeDialog} />;
  let cur = null; try { cur = MT().current(r.truck, insp); } catch (e) { cur = null; }
  return (
    <FormSheet open={open} name="log" title={'Log service: ' + r.name} sub={r.truck + ', ' + MT().every(r)} ok="Log service"
      run={async () => (await MT().logService(r.id, Object.assign({}, v, { files }))).message}
      onDone={msg => { snack(msg); closeDialog(); onDone(); }}>
      <div className="rk-fields">
        <Field label="Date"><input type="date" value={v.date || ''} max={today()} onChange={e => set({ date: e.target.value })} id="rk-lg-date" /></Field>
        <Field label="Mileage" hint={cur ? 'last ' + MT().miles(cur.miles) : 'optional'}><Num id="rk-lg-miles" value={v.miles || ''} onChange={x => set({ miles: x })} unit="mi" placeholder={cur ? MT().miles(cur.miles) : 'Optional'} focus /></Field>
        {r.kind === 'date' && <Field label="Next due" hint={r.everyMonths ? 'moved on ' + r.everyMonths + ' months' : 'when it’s due again'}><input type="date" value={v.next || ''} onChange={e => set({ next: e.target.value })} id="rk-lg-next" /></Field>}
        <Field label="Cost" hint="optional"><Num id="rk-lg-cost" value={v.cost || ''} onChange={x => set({ cost: x })} unit="$" placeholder="Optional" decimal /></Field>
      </div>
      <Field label="Note" hint="optional"><textarea rows={2} maxLength={400} value={v.note || ''} onChange={e => set({ note: e.target.value })} placeholder={r.kind === 'date' ? 'Renewed online, sticker on' : 'Shop, oil type, anything else'} id="rk-lg-note" /></Field>
      <PhotoPick files={files} onChange={setFiles} label="Add a photo or receipt" accept="image/*,application/pdf" />
    </FormSheet>
  );
}

function Seg({ value, onChange, options, label }) {
  return (
    <div className="rk-seg rk-seg-wide" role="radiogroup" aria-label={label}>
      {options.map(o => <button key={o[0]} type="button" role="radio" aria-checked={value === o[0]} className={value === o[0] ? 'is-on' : ''} onClick={() => onChange(o[0])}>{o[1]}</button>)}
    </div>
  );
}
function Item({ d, snack, onDone }) {
  const open = !!d && d.kind === 'item';
  const k = useKeep(open ? { r: d.id && MT() ? MT().rec(d.id) : null, truck: d.truck || '', id: d.id || '' } : null);
  const [v, setV] = useState({}), [sure, setSure] = useState(false), [gone, setGone] = useState('');
  const set = p => setV(o => Object.assign({}, o, p));
  useEffect(() => {
    if (!open) return;
    const r = d.id && MT() ? MT().rec(d.id) : null, date = r && r.kind === 'date';
    setV({ name: r ? r.name : '', kind: date ? 'date' : 'interval', everyMiles: r && !date && r.everyMiles ? String(r.everyMiles) : '', everyMonths: r && !date && r.everyMonths ? String(r.everyMonths) : '',
      lastDate: (r && r.lastDate) || '', lastMiles: r && r.lastMiles ? String(r.lastMiles) : '', dueDate: (r && r.dueDate) || '', repeatMonths: r && date && r.everyMonths ? String(r.everyMonths) : '' });
    setSure(false); setGone('');
  }, [open, open && d.id, open && d.truck]);
  if (!k) return <Sheet open={false} title="" onClose={closeDialog} />;
  const r = k.r, truck = r ? r.truck : k.truck;
  async function remove() {
    if (!sure) { setSure(true); return; }
    try { const res = await MT().removeItem(r.id); snack(res.message); closeDialog(); onDone(); } catch (e) { setGone(say(e).replace('save', 'remove')); }
  }
  return (
    <FormSheet open={open} name="item" title={r ? 'Edit ' + r.name : 'Add a maintenance item'} sub={truck} ok={r ? 'Save changes' : 'Add item'}
      left={r ? <button type="button" className={'rh-btn rk-btn is-ghost rk-del' + (sure ? ' is-sure' : '')} onClick={remove} data-rk-remove><Icon name="trash" size={15} /><span>{sure ? 'Remove it and its history?' : 'Remove'}</span></button> : null}
      run={async () => (await MT().saveItem(k.id, truck, v)).message}
      onDone={msg => { snack(msg); closeDialog(); onDone(); }}>
      <Field label="Name"><input value={v.name || ''} maxLength={60} placeholder="Brake check" onChange={e => set({ name: e.target.value })} id="rk-it-name" data-rc-autofocus /></Field>
      <div className="rc-field"><span>Comes due</span>
        <Seg label="Comes due" value={v.kind} onChange={x => set({ kind: x })} options={[['interval', 'Every N miles / months'], ['date', 'On a date']]} /></div>
      <AnimatePresence initial={false} mode="wait">
        {v.kind === 'date' ? (
          <m.div key="date" className="rk-fields" {...FADE}>
            <Field label="Due date"><input type="date" value={v.dueDate || ''} onChange={e => set({ dueDate: e.target.value })} id="rk-it-due" /></Field>
            <Field label="Repeats every" hint="optional"><Num id="rk-it-rep" value={v.repeatMonths || ''} onChange={x => set({ repeatMonths: x })} unit="mo" placeholder="12" /></Field>
          </m.div>
        ) : (
          <m.div key="interval" className="rk-fields" {...FADE}>
            <Field label="Every" hint="and / or"><Num id="rk-it-mi" value={v.everyMiles || ''} onChange={x => set({ everyMiles: x })} unit="mi" placeholder="5,000" /></Field>
            <Field label="Every"><Num id="rk-it-mo" value={v.everyMonths || ''} onChange={x => set({ everyMonths: x })} unit="mo" placeholder="6" /></Field>
            <Field label="Last done" hint="optional"><input type="date" value={v.lastDate || ''} max={today()} onChange={e => set({ lastDate: e.target.value })} id="rk-it-ld" /></Field>
            <Field label="At"><Num id="rk-it-lm" value={v.lastMiles || ''} onChange={x => set({ lastMiles: x })} unit="mi" placeholder="Optional" /></Field>
          </m.div>
        )}
      </AnimatePresence>
      <p className="rk-note">Due soon is 14 days or 500 miles before it’s due.</p>
      {gone && <p className="rc-err" role="alert">{gone}</p>}
    </FormSheet>
  );
}

function Setup({ d, insp, snack, onDone }) {
  const open = !!d && d.kind === 'setup';
  const truck = useKeep(open ? d.truck : '');
  const [list, setList] = useState([]), [v, setV] = useState({}), [mi, setMi] = useState('');
  useEffect(() => {
    if (!open || !MT()) return;
    const l = MT().setupList(d.truck), o = {};
    l.forEach(x => { o[x.key] = { on: true, dueDate: '', lastDate: '', lastMiles: '' }; });
    setList(l); setV(o); setMi('');
  }, [open, open && d.truck]);
  if (!truck) return <Sheet open={false} title="" onClose={closeDialog} />;
  let cur = null; try { cur = MT().current(truck, insp); } catch (e) { cur = null; }
  const put = (key, p) => setV(o => Object.assign({}, o, { [key]: Object.assign({}, o[key], p) }));
  return (
    <FormSheet open={open} name="setup" title="Set up maintenance" sub={truck} ok="Save schedule" wide
      run={async () => (await MT().setup(truck, { miles: mi, picks: list.filter(x => v[x.key] && v[x.key].on).map(x => Object.assign({ key: x.key }, v[x.key])) })).message}
      onDone={msg => { snack(msg); closeDialog(); onDone(truck); }}>
      <p className="rk-note">Untick anything this truck doesn’t need. Fill in what you know; you can log a service later.</p>
      <Field label="Current mileage" hint={cur ? 'last ' + MT().miles(cur.miles) : 'optional'}><Num id="rk-su-cur" value={mi} onChange={setMi} unit="mi" placeholder={cur ? MT().miles(cur.miles) : 'e.g. 84,200'} focus /></Field>
      <ul className="rk-su">
        {list.map(x => {
          const o = v[x.key] || {};
          return (
            <li key={x.key} className={o.on ? 'is-on' : ''}>
              <label className="rk-su-h"><input type="checkbox" checked={!!o.on} onChange={e => put(x.key, { on: e.target.checked })} data-rk-su={x.key} /><span><b>{x.name}</b><small>{x.every}</small></span></label>
              <AnimatePresence initial={false}>
                {o.on && (
                  <m.div key="f" className="rk-fields" {...FADE}>
                    {x.kind === 'date'
                      ? <Field label="Due date"><input type="date" value={o.dueDate || ''} onChange={e => put(x.key, { dueDate: e.target.value })} /></Field>
                      : <><Field label="Last done" hint="optional"><input type="date" value={o.lastDate || ''} max={today()} onChange={e => put(x.key, { lastDate: e.target.value })} /></Field>
                        <Field label="At"><Num value={o.lastMiles || ''} onChange={n => put(x.key, { lastMiles: n })} unit="mi" placeholder="Optional" /></Field></>}
                  </m.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
        {!list.length && <li className="rk-su-none">This truck already has every starter item. Add anything else with “Add item”.</li>}
      </ul>
    </FormSheet>
  );
}

function Miles({ d, insp, snack, onDone }) {
  const open = !!d && d.kind === 'miles';
  const truck = useKeep(open ? d.truck : '');
  const [n, setN] = useState(''), [date, setDate] = useState(today()), [lower, setLower] = useState('');
  useEffect(() => { if (open) { setN(''); setDate(today()); setLower(''); } }, [open, open && d.truck]);
  if (!truck) return <Sheet open={false} title="" onClose={closeDialog} />;
  let cur = null; try { cur = MT().current(truck, insp); } catch (e) { cur = null; }
  return (
    <FormSheet open={open} name="miles" title="Set mileage" sub={truck} ok={lower ? 'Save it anyway' : 'Save mileage'} danger={!!lower}
      run={async () => {
        try { return (await MT().setMiles(truck, { miles: n, date, force: !!lower }, insp)).message; }
        catch (e) { if (e && e.code === 'lower') { setLower(e.message); e.quiet = true; } throw e; }
      }}
      onDone={msg => { snack(msg); closeDialog(); onDone(); }}>
      <div className="rk-fields">
        <Field label="Odometer"><Num id="rk-mi-n" value={n} onChange={x => { setN(x); setLower(''); }} unit="mi" placeholder={cur ? MT().miles(cur.miles) : 'e.g. 84,200'} focus /></Field>
        <Field label="Read on"><input type="date" value={date} max={today()} onChange={e => setDate(e.target.value)} id="rk-mi-d" /></Field>
      </div>
      <p className="rk-note">{cur ? 'Now ' + MT().miles(cur.miles) + ' mi. ' : ''}Inspections with a mileage reading update this on their own.</p>
      <AnimatePresence initial={false}>{lower && <m.p key="l" className="rk-banner is-warn" role="alert" {...FADE}><Icon name="alert-triangle" size={18} /><span><b>{lower}</b><small>Save it anyway if the last reading was the wrong one.</small></span></m.p>}</AnimatePresence>
    </FormSheet>
  );
}

// ---------- the truck list (admins) ----------
let rowKey = 0;
function Fleet({ d, insp, snack, onDone }) {
  const open = !!d && d.kind === 'fleet';
  const [draft, setDraft] = useState([]), [note, setNote] = useState('');
  useEffect(() => { if (open && F()) { setDraft(F().trucks(insp).map(t => Object.assign({ _k: ++rowKey }, t))); setNote(''); } }, [open]);
  const max = (F() && F().FLEET_MAX) || 40;
  const put = (k, p) => setDraft(l => l.map(t => (t._k === k ? Object.assign({}, t, p) : t)));
  function add() {
    if (draft.length >= max) { setNote('Up to ' + max + ' trucks.'); return; }
    let n = draft.length + 1; while (draft.some(t => String(t.name).trim().toLowerCase() === 'truck ' + n)) n++;
    setDraft(l => l.concat([{ _k: ++rowKey, name: 'Truck ' + n, model: '', plate: '', kind: 'pickup', active: true }]));
  }
  return (
    <FormSheet open={open} name="fleet" title="Edit trucks" ok="Save trucks" wide
      run={async () => { await F().saveFleet(draft.map(t => { const o = Object.assign({}, t); delete o._k; return o; })); return 'Trucks saved'; }}
      onDone={msg => { snack(msg); closeDialog(); onDone(); }}>
      <p className="rk-note">Model and plate show on Start my day and Trucks. Turn off <b>In service</b> while a truck is in the shop: nobody can pick it until it’s back.</p>
      <ul className="rk-fl-ed">
        <AnimatePresence initial={false}>
          {draft.map(t => (
            <m.li key={t._k} layout="position" className={t.active === false ? 'is-off' : ''} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }} transition={SPRING}>
              <span className="rk-fl-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: F().truckArt(t.name, t.kind, 52) }} />
              <div className="rk-fields">
                <Field label="Name"><input value={t.name || ''} maxLength={40} onChange={e => put(t._k, { name: e.target.value })} data-rk-fl="name" /></Field>
                <Field label="Type"><select value={t.kind === 'van' ? 'van' : 'pickup'} onChange={e => put(t._k, { kind: e.target.value })}><option value="pickup">Pickup</option><option value="van">Van</option></select></Field>
                <Field label="Model"><input value={t.model || ''} maxLength={60} placeholder="2020 Ford F-250" onChange={e => put(t._k, { model: e.target.value })} /></Field>
                <Field label="Plate"><input value={t.plate || ''} maxLength={16} placeholder="KHR-4471" onChange={e => put(t._k, { plate: e.target.value })} /></Field>
              </div>
              <div className="rk-fl-side">
                <label className="rk-sw"><input type="checkbox" role="switch" checked={t.active !== false} onChange={e => put(t._k, { active: e.target.checked })} /><span>In service</span></label>
                <button type="button" className="rk-icon" onClick={() => setDraft(l => l.filter(x => x._k !== t._k))} aria-label={'Remove ' + t.name}><Icon name="trash" size={16} /></button>
              </div>
            </m.li>
          ))}
        </AnimatePresence>
        {!draft.length && <li className="rk-su-none">No trucks yet. Add one below.</li>}
      </ul>
      <button type="button" className="rh-btn rk-btn is-ghost rk-add" onClick={add} data-rk-fl-add><Icon name="plus" size={15} /><span>Add a truck</span></button>
      {note && <p className="rk-note">{note}</p>}
    </FormSheet>
  );
}

// ---------- the pre-trip checklist (admins) ----------
function Checklist({ d, snack, onDone }) {
  const open = !!d && d.kind === 'checklist';
  const C = window.hqTruckChecklist;
  const [draft, setDraft] = useState([]), [add, setAdd] = useState(''), [note, setNote] = useState(''), [sure, setSure] = useState(false);
  useEffect(() => { if (open && C) { setDraft(C.current().map(c => Object.assign({ _k: ++rowKey }, c))); setAdd(''); setNote(''); setSure(false); } }, [open]);
  if (!C) return <Sheet open={false} title="" onClose={closeDialog} />;
  const put = (k, p) => setDraft(l => l.map(c => (c._k === k ? Object.assign({}, c, p) : c)));
  const move = (i, by) => setDraft(l => { const o = l.slice(), j = i + by; if (j < 0 || j >= o.length) return l; const t = o[i]; o[i] = o[j]; o[j] = t; return o; });
  function addOne() {
    const val = add.replace(/\s+/g, ' ').trim(); if (!val) return;
    if (draft.some(c => c.label.toLowerCase() === val.toLowerCase())) { setNote('“' + val + '” is already on the list.'); return; }
    if (draft.length >= C.MAX) { setNote('Up to ' + C.MAX + ' checks.'); return; }
    setDraft(l => l.concat([{ _k: ++rowKey, label: val.slice(0, 60), grounding: false }])); setAdd(''); setNote('');
  }
  function reset() { if (!sure) { setSure(true); return; } setDraft(C.defaults().map(c => Object.assign({ _k: ++rowKey }, c))); setSure(false); }
  return (
    <FormSheet open={open} name="checklist" title="Edit the pre-trip checklist" ok="Save checklist" wide
      left={<button type="button" className={'rh-btn rk-btn is-ghost rk-del' + (sure ? ' is-sure' : '')} onClick={reset} data-rk-reset><span>{sure ? 'Put back the original six?' : 'Reset to the original six'}</span></button>}
      run={async () => { await C.save(draft.map(c => ({ label: c.label, grounding: !!c.grounding }))); return 'Checklist saved'; }}
      onDone={msg => { snack(msg); closeDialog(); onDone(); }}>
      <p className="rk-note">Changes apply to the next truck inspection. Turn on <b>Must pass</b> for anything the truck can’t be driven without: if it isn’t checked, the truck goes out of service.</p>
      <ul className="rk-cl-ed">
        <AnimatePresence initial={false}>
          {draft.map((c, i) => (
            <m.li key={c._k} layout="position" className={c.grounding ? 'is-must' : ''} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }} transition={SPRING}>
              <span className="rk-cl-move">
                <button type="button" className="rk-icon" onClick={() => move(i, -1)} disabled={!i} aria-label={'Move ' + c.label + ' up'}><Icon name="chevron-down" size={15} className="rk-flip" /></button>
                <button type="button" className="rk-icon" onClick={() => move(i, 1)} disabled={i === draft.length - 1} aria-label={'Move ' + c.label + ' down'}><Icon name="chevron-down" size={15} /></button>
              </span>
              <input className="rk-cl-in" value={c.label} maxLength={60} onChange={e => put(c._k, { label: e.target.value })} aria-label={'Check ' + (i + 1)} />
              <label className="rk-sw"><input type="checkbox" role="switch" checked={!!c.grounding} onChange={e => put(c._k, { grounding: e.target.checked })} /><span>Must pass</span></label>
              <button type="button" className="rk-icon" onClick={() => setDraft(l => l.filter(x => x._k !== c._k))} aria-label={'Remove ' + c.label}><Icon name="trash" size={16} /></button>
            </m.li>
          ))}
        </AnimatePresence>
        {!draft.length && <li className="rk-su-none">No checks yet. Add one below.</li>}
      </ul>
      <div className="rk-cl-add">
        <input value={add} maxLength={60} placeholder="Add a check, e.g. Ladder racks secure" autoComplete="off" aria-label="New check" id="rk-cl-new"
          onChange={e => setAdd(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addOne(); } }} />
        <button type="button" className="rh-btn rk-btn is-ghost" onClick={addOne} data-rk-cl-add><Icon name="plus" size={15} /><span>Add</span></button>
      </div>
      {note && <p className="rk-note">{note}</p>}
    </FormSheet>
  );
}

export function Dialogs({ insp, mgr, me, staff, snack, onDone, onSetup }) {
  const d = useDialog();
  useEffect(() => () => closeDialog(), []);
  return <>
    <Repair d={d} mgr={mgr} me={me} staff={staff} snack={snack} onDone={onDone} />
    <Resolve d={d} insp={insp} snack={snack} onDone={onDone} />
    <LogService d={d} insp={insp} snack={snack} onDone={onDone} />
    <Item d={d} snack={snack} onDone={onDone} />
    <Setup d={d} insp={insp} snack={snack} onDone={t => { onDone(); if (onSetup) onSetup(t); }} />
    <Miles d={d} insp={insp} snack={snack} onDone={onDone} />
    <Fleet d={d} insp={insp} snack={snack} onDone={onDone} />
    <Checklist d={d} snack={snack} onDone={onDone} />
  </>;
}
export { openDialog };
