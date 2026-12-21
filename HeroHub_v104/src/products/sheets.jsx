// The Products dialogs, all in React, all in the app's sheet (from the bottom on a phone, from the right on a laptop):
// Adjust a count, Add or edit a product, and Top up a truck. Same fields, rules and wording as the legacy sheets in
// js/products.js; the saves are still that file's (window.hqProducts.adjust / saveProduct / loadTruck), so the
// database calls live in one place. A missing field shows inside the sheet; a failed save shows the app's snack.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Thumb } from './parts.jsx';
import { F, P, REASONS, num, pluralName } from './data.js';

function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
function Foot({ onClose, busy, label, onSave }) {
  return (
    <div className="rc-acts">
      <Button kind="ghost" onClick={onClose}>Cancel</Button>
      <Button busy={busy} onClick={onSave}>{busy ? 'Saving…' : label}</Button>
    </div>
  );
}
// One choice out of a few, as the app's chips (role radio).
function Radios({ id, label, list, value, onPick, render }) {
  return <>
    <div className="pr-lab" id={id}>{label}</div>
    <div className="m3-chips" role="radiogroup" aria-labelledby={id}>
      {list.map(x => (
        <m.button key={x} type="button" className="m3-chip" role="radio" aria-checked={value === x} data-v={x} onClick={() => onPick(x)} whileTap={{ scale: 0.97 }}>{render ? render(x) : x}</m.button>
      ))}
    </div>
  </>;
}

// ---------- Adjust a count (managers) ----------
export function AdjustSheet({ row, onClose }) {
  const open = !!row, f = F();
  const p = row && row.p, place = row && row.place;
  const cur = open && f ? f.qty(p.id, place) : 0, name = open && f ? f.placeName(place) : '';
  const [v, setV] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setV(String(cur)); setReason(''); setNote(''); setErr(''); setBusy(false); } }, [row]);
  const n = Math.max(0, Math.floor(num(v))), d = n - cur;
  const step = k => { setErr(''); setV(String(Math.max(0, Math.floor(num(v)) + k))); };
  async function save() {
    const val = Math.floor(num(v)), nt = note.trim();
    if (v === '' || val < 0) { setErr('Enter a count of 0 or more.'); return; }
    if (!reason) { setErr('Pick why the count changed.'); return; }
    if (reason === 'Other' && !nt) { setErr('Add a few words about what happened.'); return; }
    if (val === cur) { onClose(); return; }
    setBusy(true);
    const ok = await P().adjust(p.id, place, val, reason, nt);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Sheet open={open} title={'Adjust ' + name} onClose={onClose} className="rpr-layer" footer={<Foot onClose={onClose} busy={busy} label="Save count" onSave={save} />}>
      {open && (
        <form className="pr-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rpr-form="adjust">
          <div className="pr-sub"><Thumb p={p} cls="is-sm" /><span>{p.name}, {name} has <b>{cur}</b></span></div>
          <div className="pr-lab" id="pr-adj-l">New count</div>
          <div className="pr-step" role="group" aria-labelledby="pr-adj-l">
            <button type="button" aria-label="One less" onClick={() => step(-1)}>−</button>
            <input id="pr-adj-n" type="number" inputMode="numeric" min="0" step="1" value={v} aria-labelledby="pr-adj-l" data-rc-autofocus onChange={e => { setErr(''); setV(e.target.value); }} />
            <button type="button" aria-label="One more" onClick={() => step(1)}>+</button>
          </div>
          <p className="pr-diff" aria-live="polite">{d ? (d > 0 ? d + ' more than now' : -d + ' fewer than now') : 'Same as now'}</p>
          <Radios id="pr-rs-l" label="Why" list={REASONS} value={reason} onPick={x => { setErr(''); setReason(x); }} />
          <AnimatePresence initial={false}>
            {reason === 'Other' && (
              <m.label key="note" className="m3-field" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                <span>What happened</span><input id="pr-adj-note" maxLength={120} placeholder="A few words for the history" value={note} onChange={e => { setErr(''); setNote(e.target.value); }} />
              </m.label>
            )}
          </AnimatePresence>
          <Err text={err} />
        </form>
      )}
    </Sheet>
  );
}

// ---------- Add or edit a product (managers) ----------
const BLANK = { name: '', price: '', earn: '', carry: 3, low_at: 1, reorder_at: 10, active: true, photo: '' };
export function EditorSheet({ row, onClose }) {
  const open = !!row, f = F();
  const edit = !!(row && row.p);
  const [v, setV] = useState(BLANK);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    const p = row.p || BLANK;
    setV({ name: p.name || '', price: p.price == null ? '' : String(p.price), earn: p.earn == null ? '' : String(p.earn), carry: p.carry == null ? '' : String(p.carry),
      low_at: p.low_at == null ? '' : String(p.low_at), reorder_at: p.reorder_at == null ? '' : String(p.reorder_at), active: p.active !== false });
    setFile(null); setPreview(f && row.p ? f.thumbUrl(row.p) : ''); setErr(''); setBusy(false);
  }, [row]);
  useEffect(() => () => { if (preview && /^blob:/.test(preview)) URL.revokeObjectURL(preview); }, [preview]);
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  async function save() {
    const name = String(v.name || '').trim(), nums = { price: String(v.price).trim(), earn: String(v.earn).trim(), carry: String(v.carry).trim(), low_at: String(v.low_at).trim(), reorder_at: String(v.reorder_at).trim() };
    const why = !name ? 'Add the product’s name.' : nums.price === '' || num(nums.price) < 0 ? 'Add the price per unit.' : nums.earn === '' || num(nums.earn) < 0 ? 'Add what a tech earns per unit (0 is fine).' :
      ['carry', 'low_at', 'reorder_at'].some(k => nums[k] === '' || num(nums[k]) < 0 || Math.floor(num(nums[k])) !== num(nums[k])) ? 'Carry, low alert and reorder need whole numbers of 0 or more.' : '';
    if (why) { setErr(why); return; }
    setBusy(true);
    const ok = await P().saveProduct(row.p, Object.assign({ name, active: v.active }, nums), file);
    setBusy(false);
    if (ok) onClose();
  }
  const fld = (id, label, k, attrs) => <label className="m3-field"><span>{label}</span><input id={id} value={v[k] == null ? '' : v[k]} onChange={e => set(k, e.target.value)} {...attrs} /></label>;
  return (
    <Sheet open={open} title={edit ? 'Edit ' + row.p.name : 'Add product'} onClose={onClose} className="rpr-layer" footer={<Foot onClose={onClose} busy={busy} label={edit ? 'Save' : 'Add product'} onSave={save} />}>
      {open && (
        <form className="pr-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-rpr-form="editor">
          <div className="pr-photo">
            <span className="pr-thumb is-lg" id="pr-ed-ph">{preview ? <img src={preview} alt="" /> : <Icon name="camera" size={24} />}</span>
            <label className="btn-secondary pr-btn pr-up"><Icon name="camera" size={18} /><span>{preview ? 'Change photo' : 'Add a photo'}</span>
              <input type="file" accept="image/*" id="pr-ed-file" hidden onChange={e => { const fl = e.target.files && e.target.files[0]; if (!fl) return; setFile(fl); setPreview(URL.createObjectURL(fl)); }} /></label>
          </div>
          {fld('pr-ed-name', 'Name', 'name', { maxLength: 60, placeholder: 'What the customer buys', autoComplete: 'off', 'data-rc-autofocus': edit ? undefined : true })}
          <div className="pr-row2">
            {fld('pr-ed-price', 'Price per unit ($)', 'price', { type: 'number', inputMode: 'decimal', min: 0, step: '0.01' })}
            {fld('pr-ed-earn', 'Tech earns per unit ($)', 'earn', { type: 'number', inputMode: 'decimal', min: 0, step: '0.01' })}
          </div>
          <div className="pr-row3">
            {fld('pr-ed-carry', 'Each truck carries', 'carry', { type: 'number', inputMode: 'numeric', min: 0, step: 1 })}
            {fld('pr-ed-low', 'Truck low alert at', 'low_at', { type: 'number', inputMode: 'numeric', min: 0, step: 1 })}
            {fld('pr-ed-re', 'Shop reorder at', 'reorder_at', { type: 'number', inputMode: 'numeric', min: 0, step: 1 })}
          </div>
          <p className="pr-hint">Techs can’t change the price when they log a sale. A sale keeps the price and earnings it was sold at.</p>
          <label className="pr-sw"><input type="checkbox" id="pr-ed-on" checked={!!v.active} onChange={e => set('active', e.target.checked)} /><span><b>Sold on jobs</b><small>Off hides it from the upsell form. Its stock stays.</small></span></label>
          <Err text={err} />
        </form>
      )}
    </Sheet>
  );
}

// ---------- Top up a truck (managers): the same function a tech's Loaded button calls ----------
export function TopupSheet({ open, onClose }) {
  const f = F();
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ts = open && f ? f.trucks() : [];
  useEffect(() => { if (open && f) { const t = f.trucks(); setPick(t.filter(x => f.needs(x).length)[0] || t[0] || ''); setBusy(false); setErr(''); } }, [open]);
  const list = open && f && pick ? f.needs(pick) : [];
  async function save() {
    if (!pick) { setErr('Pick a truck.'); return; }
    if (!list.length) { onClose(); return; }
    setBusy(true);
    const ok = await P().loadTruck(pick);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Sheet open={open} title="Top up a truck" onClose={onClose} className="rpr-layer" footer={<Foot onClose={onClose} busy={busy} label="Load truck" onSave={save} />}>
      {open && f && (
        <div className="pr-form" data-rpr-form="topup">
          <Radios id="pr-tk-lab" label="Truck" list={ts} value={pick} onPick={x => { setErr(''); setPick(x); }} render={t => {
            const n = f.needs(t).reduce((s, x) => s + x.n, 0), d = f.drivers(t);
            return <>{t}{d.length ? <> <small>{d.join(', ')}</small></> : null}{n ? <> <span className="m3-chip-n">{n}</span></> : null}</>;
          }} />
          <div className="pr-lab">Moves from the shop</div>
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={pick} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15 }}>
              {!list.length ? <p className="pr-hint">{pick} already carries everything it should.</p> : (
                <ul className="pr-top-l">{list.map(x => { const have = f.qty(x.p.id, 'shop'); return <li key={x.p.id}><b>{x.n}</b><span>{pluralName(x.p.name, x.n)}{have < x.n ? <> <em>shop has {have}</em></> : null}</span></li>; })}</ul>
              )}
            </m.div>
          </AnimatePresence>
          <p className="pr-hint">Only what the shop has moves. If it’s short, managers get a notification.</p>
          <Err text={err} />
        </div>
      )}
    </Sheet>
  );
}
