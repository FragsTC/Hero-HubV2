// The Uniforms admin dialogs, all in React, all in the app's sheet (from the bottom on a phone, from the right on a
// laptop): Decline order and Mark deducted (an optional note, then run), Add / Edit item (front and back mockups, name,
// category, description, price, sizes) and Categories (rename, reorder, delete, add). Same fields, rules and messages
// as the legacy dialogs; the saves are still the legacy files' (window.hqUniformAdmin / window.hqUniformOps), so the
// rules live in one place. Errors show inside the sheet.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Err, Field, Foot, IconBtn } from './parts.jsx';
import { A, O, errText } from './data.js';
import { snack } from '../home/data/legacy.js';

// ---------------------------------------------------------------------------------------------------------------------
// o = { title, lead, label, placeholder, confirm, danger, run(note) -> Promise }
export function NoteSheet({ o, onClose }) {
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setNote(''); setErr(''); setBusy(false); }, [o]);
  const close = () => { if (!busy) onClose(); };
  async function run() {
    if (busy || !o) return;
    setBusy(true); setErr('');
    try { await o.run((note || '').trim().slice(0, (O() && O().NOTE_MAX) || 500) || null); setBusy(false); onClose(); }
    catch (e) { setBusy(false); setErr(errText(e)); }
  }
  return (
    <Sheet open={!!o} title={o ? o.title : ''} onClose={close} className="uf-layer"
      footer={<div className="rc-acts uf-foot"><Button kind="ghost" onClick={close}>Back</Button><span className={o && o.danger ? 'uf-danger' : ''} data-uf-note-go><Button busy={busy} onClick={run}>{busy ? 'Saving…' : o ? o.confirm : ''}</Button></span></div>}>
      {o && <form className="rc-form uf-form" noValidate onSubmit={e => { e.preventDefault(); run(); }} data-uf-form="note">
        <p className="uf-lead2">{o.lead}</p>
        <Field label={<>{o.label} <span className="uf-mut">(optional)</span></>} htmlFor="uf-note">
          <textarea id="uf-note" rows={3} maxLength={500} placeholder={o.placeholder} value={note} disabled={busy} onChange={e => { setErr(''); setNote(e.target.value); }} data-rc-autofocus />
        </Field>
        <Err text={err} />
      </form>}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// One mockup picker: the preview, Choose / Replace, and (for the back) Remove.
function Picker({ id, label, none, url, onPick, onRemove, err }) {
  const input = useRef(null);
  return (
    <div className="uf-pick" data-uf-pick={id}>
      <span className="uf-fl" id={id + '-lab'}>{label}</span>
      <div className={'uf-preview' + (url ? ' has-img' : '')}>
        <AnimatePresence initial={false} mode="wait">
          {url ? <m.img key={url} src={url} alt="" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={SOFT} />
            : <m.span key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Icon name="shirt" size={32} /><em>{none}</em></m.span>}
        </AnimatePresence>
      </div>
      <div className="uf-pick-acts">
        <label className="uf-pickbtn" htmlFor={id}><Icon name="camera" size={16} /><span>{url ? 'Replace' : 'Choose'}</span>
          <input ref={input} id={id} type="file" accept="image/*" className="uf-file" aria-labelledby={id + '-lab'} onChange={e => { const f = e.target.files && e.target.files[0]; if (f) onPick(f); e.target.value = ''; }} />
        </label>
        {onRemove && url && <Button kind="ghost" icon="trash" onClick={onRemove} label="Remove back image">Remove</Button>}
      </div>
      <Err text={err} />
    </div>
  );
}

const NEW = '__new__';
// o = { item } (item null for a new one)
export function ItemSheet({ o, onClose }) {
  const a = A();
  const it = o && o.item;
  const [v, setV] = useState({});
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [front, setFront] = useState({ blob: null, url: '' });
  const [back, setBack] = useState({ blob: null, url: '', cleared: false });
  const [newCat, setNewCat] = useState(null);
  const [catBusy, setCatBusy] = useState(false);
  const urls = useRef([]);
  const revokeAll = () => { urls.current.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* gone */ } }); urls.current = []; };
  useEffect(() => {
    if (!o) return undefined;
    setV(it ? { name: it.name || '', category: String(it.category || '').trim(), description: it.description || '', price: Number(it.price).toFixed(2), sizes: a.sizesText(it.sizes) }
      : { name: '', category: '', description: '', price: '', sizes: '' });
    setErrs({}); setErr(''); setBusy(false); setNewCat(null);
    setFront({ blob: null, url: '' }); setBack({ blob: null, url: '', cleared: false });
    if (it) { if (it.image_path) a.sign(it.image_path); if (it.back_image_path) a.sign(it.back_image_path); }
    return revokeAll;
  }, [o]);
  if (!a) return null;
  const set = (k, x) => { setErrs(e => Object.assign({}, e, { [k]: '' })); setErr(''); setV(p => Object.assign({}, p, { [k]: x })); };
  const frontUrl = front.url || (it && it.image_path ? a.thumb(it.image_path) : '');
  const backUrl = back.url || (it && it.back_image_path && !back.cleared ? a.thumb(it.back_image_path) : '');
  function pick(kind, f) {
    const key = kind === 'front' ? 'image' : 'back';
    setErrs(e => Object.assign({}, e, { [key]: '' }));
    if (!/^image\//.test(f.type || '') && !/\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name)) { setErrs(e => Object.assign({}, e, { [key]: 'Choose an image file.' })); return; }
    a.shrink(f).then(blob => {
      const url = URL.createObjectURL(blob); urls.current.push(url);
      if (kind === 'front') setFront({ blob, url }); else setBack({ blob, url, cleared: false });
    }, e => setErrs(x => Object.assign({}, x, { [key]: errText(e) })));
  }
  // The category list: No category, the managed list, the item's own category when it isn't in the list, then "+ New".
  const list = a.categories.slice(), cur = String(v.category || '').trim();
  let match = list.find(c => cur && c.toLowerCase() === cur.toLowerCase()) || '';
  if (cur && !match) { list.push(cur); match = cur; }
  async function addCat() {
    if (catBusy) return;
    setCatBusy(true);
    const r = await a.addCategory(newCat || '');
    setCatBusy(false);
    if (r.error) { setErrs(e => Object.assign({}, e, { category: r.error })); return; }
    setNewCat(null); set('category', r.name);
  }
  async function save() {
    if (busy) return;
    if (newCat != null && newCat.trim()) { setErrs(e => Object.assign({}, e, { category: 'Press Add to create the category, or pick one from the list.' })); return; }
    setBusy(true); setErr('');
    try {
      const r = await a.saveItem({ item: it, name: v.name, category: match, description: v.description, price: v.price, sizes: v.sizes, front: front.blob, back: back.blob, clearBack: back.cleared });
      if (r.errors) {
        setErrs(r.errors); setBusy(false);
        const first = ['name', 'category', 'desc', 'price', 'sizes'].find(k => r.errors[k]);
        const el = first && document.getElementById('uf-f-' + first); if (el) el.focus();
        return;
      }
      snack((v.name || '').trim() + (it ? ' saved' : ' added'));
      setBusy(false); onClose();
    } catch (e) { setBusy(false); setErr('Couldn’t save: ' + errText(e)); }
  }
  const close = () => { if (!busy) onClose(); };
  const inv = k => errs[k] ? { 'aria-invalid': true, 'aria-errormessage': 'uf-f-' + k + '-err' } : {};
  return (
    <Sheet open={!!o} wide title={it ? 'Edit item' : 'Add item'} sub={it ? it.name : ''} onClose={close} className="uf-layer" footer={<Foot onClose={close} busy={busy} label={it ? 'Save' : 'Add item'} onSave={save} />}>
      {o && <form className="rc-form uf-form" noValidate onSubmit={e => { e.preventDefault(); save(); }} data-uf-form="item">
        <div className="uf-pickpair" role="group" aria-label="Mockup images">
          <Picker id="uf-f-front" label="Front" none="No mockup yet" url={frontUrl} err={errs.image} onPick={f => pick('front', f)} />
          <Picker id="uf-f-back" label="Back (optional)" none="No back image" url={backUrl} err={errs.back} onPick={f => pick('back', f)}
            onRemove={() => setBack({ blob: null, url: '', cleared: true })} />
        </div>
        <small className="uf-hint">JPG or PNG. Resized to 1200 px on the long side.</small>
        <Field label="Name" htmlFor="uf-f-name" error={errs.name}>
          <input id="uf-f-name" maxLength={80} autoComplete="off" value={v.name || ''} onChange={e => set('name', e.target.value)} data-rc-autofocus {...inv('name')} />
        </Field>
        <Field label="Category" htmlFor="uf-f-category" error={errs.category} hint="Optional. Staff browse the catalog by category.">
          <select id="uf-f-category" className="uf-select" value={newCat != null ? NEW : match} onChange={e => { setErrs(x => Object.assign({}, x, { category: '' })); if (e.target.value === NEW) setNewCat(''); else { setNewCat(null); set('category', e.target.value); } }} {...inv('category')}>
            <option value="">No category</option>
            {list.map(c => <option key={c} value={c}>{c}</option>)}
            <option value={NEW}>＋ New category…</option>
          </select>
          <AnimatePresence initial={false}>
            {newCat != null && <m.div key="n" className="uf-catnew" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SOFT}>
              <input id="uf-f-catname" maxLength={a.MAX_CAT} autoComplete="off" placeholder="New category name" aria-label="New category name" value={newCat} autoFocus
                onChange={e => { setErrs(x => Object.assign({}, x, { category: '' })); setNewCat(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } }} />
              <Button kind="ghost" busy={catBusy} onClick={addCat}>Add</Button>
            </m.div>}
          </AnimatePresence>
        </Field>
        <Field label="Description" htmlFor="uf-f-desc" error={errs.desc} hint="Optional. Up to 300 characters.">
          <textarea id="uf-f-desc" rows={3} maxLength={300} value={v.description || ''} onChange={e => set('description', e.target.value)} {...inv('desc')} />
        </Field>
        <div className="uf-two">
          <Field label="Price" htmlFor="uf-f-price" error={errs.price} hint="Including tax. Sizes without their own price use this.">
            <span className="uf-money"><i aria-hidden="true">$</i><input id="uf-f-price" type="number" min="0" step="0.01" inputMode="decimal" value={v.price || ''} onChange={e => set('price', e.target.value)} {...inv('price')} /></span>
          </Field>
          <Field label="Sizes" htmlFor="uf-f-sizes" error={errs.sizes} hint="Separate with commas. Add :price to a size that costs more, like 2XL:21. Leave empty for one size.">
            <input id="uf-f-sizes" autoComplete="off" placeholder="S, M, L, XL, 2XL:21" value={v.sizes || ''} onChange={e => set('sizes', e.target.value)} {...inv('sizes')} />
          </Field>
        </div>
        <Err text={err} />
      </form>}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Categories: rows keep the name they had when the sheet opened (orig; null for new rows), so Save can rename items and
// clear the deleted ones. The working copy (rows, deleted, retry) lives here between tries, like the legacy dialog's.
let rowSeq = 0;
export function CategoriesSheet({ open, onClose }) {
  const a = A();
  const [mm, setMm] = useState(null);
  const [add, setAdd] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const addEl = useRef(null);
  useEffect(() => {
    if (!open || !a) return;
    setMm({ rows: a.categories.map(c => ({ k: ++rowSeq, orig: c, name: c })), deleted: [], retry: [] });
    setAdd(''); setErr(''); setBusy(false);
  }, [open]);
  if (!a) return null;
  const rows = mm ? mm.rows : [];
  const upd = fn => setMm(p => { const n = { rows: p.rows.slice(), deleted: p.deleted, retry: p.retry }; fn(n); return n; });
  function move(i, d) { const j = i + d; if (j < 0 || j >= rows.length) return; upd(n => { const t = n.rows[i]; n.rows[i] = n.rows[j]; n.rows[j] = t; }); }
  async function del(i) {
    const r = rows[i]; if (!r) return;
    if (r.orig) {
      const ask = typeof window.hqConfirm === 'function' ? window.hqConfirm : (msg => Promise.resolve(window.confirm(msg)));
      const ok = await ask('Delete ' + r.orig + '? Its items move to No category.', { title: 'Delete category', ok: 'Delete', danger: true });
      if (!ok) return;
    }
    upd(n => { n.rows = n.rows.filter(x => x !== r); if (r.orig) n.deleted = n.deleted.concat([r.orig]); });
    setErr('');
  }
  function addRow() {
    const name = add.trim();
    let e = a.catNameError(name);
    if (!e && rows.some(r => r.name.trim().toLowerCase() === name.toLowerCase())) e = name + ' is already in the list.';
    if (!e && rows.length >= a.MAX_CATS) e = 'You can have up to ' + a.MAX_CATS + ' categories.';
    if (e) { setErr(e); if (addEl.current) addEl.current.focus(); return; }
    upd(n => { n.rows = n.rows.concat([{ k: ++rowSeq, orig: null, name }]); });
    setAdd(''); setErr('');
    if (addEl.current) addEl.current.focus();
  }
  async function save() {
    if (busy || !mm) return;
    setBusy(true); setErr('');
    // The legacy save works on the object it is given (it renames rows' orig and keeps failed updates in retry).
    const work = { rows: mm.rows.map(r => ({ k: r.k, orig: r.orig, name: r.name })), deleted: mm.deleted.slice(), retry: mm.retry.slice() };
    let r;
    try { r = await a.saveCategories(work); } catch (e) { r = { error: errText(e) }; }
    setBusy(false);
    setMm(work);
    if (r.error) { setErr(r.error); return; }
    if (r.failed) { setErr(r.failed); return; }
    onClose();
  }
  const close = () => { if (!busy) onClose(); };
  return (
    <Sheet open={open} title="Categories" onClose={close} className="uf-layer" footer={<Foot onClose={close} busy={busy} label="Save" onSave={save} />}>
      {mm && <div className="rc-form uf-form" data-uf-form="cats">
        <p className="uf-hint">Staff see the catalog tabs in this order. Renaming a category renames it on its items.</p>
        {rows.length
          ? <ul className="uf-catlist">
            <AnimatePresence initial={false}>
              {rows.map((r, i) => (
                <m.li key={r.k} className="uf-catrow" data-uf-cat={i} layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 16, transition: { duration: 0.15 } }} transition={SPRING}>
                  <input className="uf-catname" maxLength={a.MAX_CAT} autoComplete="off" aria-label={'Category ' + (i + 1) + ' name'} value={r.name} aria-invalid={r.bad || undefined}
                    onChange={e => { const val = e.target.value; setErr(''); upd(n => { n.rows[i] = Object.assign({}, n.rows[i], { name: val, bad: false }); }); }} />
                  <IconBtn icon="chevron-down" className="is-up" label={'Move ' + (r.name.trim() || 'category') + ' up'} disabled={i === 0 || busy} onClick={() => move(i, -1)} />
                  <IconBtn icon="chevron-down" label={'Move ' + (r.name.trim() || 'category') + ' down'} disabled={i === rows.length - 1 || busy} onClick={() => move(i, 1)} />
                  <IconBtn icon="trash" label={'Delete ' + (r.name.trim() || 'category')} disabled={busy} onClick={() => del(i)} />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
          : <p className="uf-mut">No categories yet.</p>}
        <div className="uf-catadd">
          <input ref={addEl} id="uf-cat-new" maxLength={a.MAX_CAT} autoComplete="off" placeholder="New category" aria-label="New category name" value={add}
            onChange={e => { setErr(''); setAdd(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addRow(); } }} />
          <Button kind="ghost" icon="plus" onClick={addRow}>Add category</Button>
        </div>
        <Err text={err} />
      </div>}
    </Sheet>
  );
}
