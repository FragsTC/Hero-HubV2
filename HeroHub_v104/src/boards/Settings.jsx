// Board settings, for the board's owner: the board's name, its sections (rename, colour, order, add, delete) and its
// columns (rename, show or hide, order, add, delete, and the labels of label and dropdown columns). Saves go through
// js/boards-admin.js (window.hqBoardsAdmin.data), one at a time; deletes ask first through window.hqConfirm.
import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Sheet } from '../checks/Sheet.jsx';
import { Err, confirmIt } from './forms.jsx';
import { Seg, Icon, SPRING } from './parts.jsx';
import { BA, BD, useVersion } from './store.js';

const ST = () => window.hqBoards.state;
const byPos = (a, b) => (Number(a.pos) || 0) - (Number(b.pos) || 0);

// A name that saves when it loses focus or Enter is pressed.
function NameIn({ value, save, label, max = 60, data }) {
  const [v, setV] = useState(value);
  const [last, setLast] = useState(value);
  if (value !== last) { setLast(value); setV(value); }
  return <input className="rb-sin" value={v} maxLength={max} aria-label={label} {...(data || {})} onChange={e => setV(e.target.value)}
    onBlur={() => { if (v.trim() !== value) save(v).then(e => { if (e) setV(value); }); }}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === 'Escape') { e.stopPropagation(); setV(value); } }} />;
}
function Mv({ onUp, onDown, name, first, last }) {
  return <><button type="button" className="rb-ib" aria-label={'Move ' + name + ' up'} disabled={first} onClick={onUp}><Icon name="chevron-down" size={15} className="rb-flip" /></button>
    <button type="button" className="rb-ib" aria-label={'Move ' + name + ' down'} disabled={last} onClick={onDown}><Icon name="chevron-down" size={15} /></button></>;
}

function Sections({ run }) {
  const A = BA(), gs = ST().groups.filter(g => g.kind !== 'inbox').sort(byPos);
  const [add, setAdd] = useState(''), [pal, setPal] = useState(null);
  return (
    <div className="rb-sets">
      <ul className="rb-slist"><AnimatePresence initial={false}>{gs.map((g, i) => (
        <m.li key={g.id} className="rb-srow" data-rb-sgroup={g.id} layout="position" exit={{ opacity: 0 }} transition={SPRING}>
          <button type="button" className="rb-swatch" style={{ background: A.hex(g.color) }} aria-label={'Colour of ' + g.name} aria-expanded={pal === g.id} onClick={() => setPal(pal === g.id ? null : g.id)} />
          <NameIn value={g.name} label={'Section name: ' + g.name} save={v => run(A.renameGroup(g.id, v))} />
          <Mv name={g.name} first={i === 0} last={i === gs.length - 1} onUp={() => run(A.moveGroup(g.id, -1))} onDown={() => run(A.moveGroup(g.id, 1))} />
          <button type="button" className="rb-ib" aria-label={'Delete ' + g.name} data-rb-delgroup={g.id} onClick={async () => {
            const plan = A.deleteGroupPlan(g.id); if (plan.error) { run(Promise.resolve(plan.error)); return; }
            if (await confirmIt(plan.msg, { danger: true, ok: 'Delete' })) run(A.deleteGroup(g.id));
          }}><Icon name="trash" size={15} /></button>
          {pal === g.id ? <div className="rb-pal" role="group" aria-label="Colours">{A.COLORS.map(c => <button key={c} type="button" className={'rb-swatch' + (A.hex(g.color) === c ? ' is-on' : '')} style={{ background: c }} aria-label={'Use ' + c} onClick={() => { setPal(null); run(A.groupColor(g.id, c)); }} />)}</div> : null}
        </m.li>))}</AnimatePresence></ul>
      <form className="rb-badd" onSubmit={e => { e.preventDefault(); run(A.addGroup(add)).then(er => { if (!er) setAdd(''); }); }}>
        <input value={add} maxLength={60} placeholder="New section" aria-label="New section name" data-rb-addgroup onChange={e => setAdd(e.target.value)} />
        <button type="submit" className="rh-btn is-ghost" disabled={!add.trim()}><Icon name="plus" size={15} /><span>Add section</span></button></form>
    </div>
  );
}

function Labels({ col, run }) {
  const A = BA(), [ls, setLs] = useState(() => (((col.settings && col.settings.labels) || []).map(l => Object.assign({}, l))));
  const set = (i, k, v) => setLs(ls.map((l, j) => j === i ? Object.assign({}, l, { [k]: v }) : l));
  return (
    <div className="rb-labels">
      {ls.map((l, i) => (
        <div key={l.id || i} className="rb-lrow">
          <input type="color" className="rb-lcolor" value={A.hex(l.color)} aria-label={'Colour of ' + (l.name || 'label')} onChange={e => set(i, 'color', e.target.value)} />
          <input className="rb-sin" value={l.name || ''} maxLength={40} aria-label="Label name" onChange={e => set(i, 'name', e.target.value)} />
          {col.builtin === 'status' ? <label className="rb-check"><input type="checkbox" checked={!!l.done} onChange={e => set(i, 'done', e.target.checked)} /><span>Done</span></label> : null}
          <button type="button" className="rb-ib" aria-label={'Delete ' + (l.name || 'label')} onClick={async () => {
            const n = A.usage(col.id, l.id);
            if (n && !(await confirmIt('Delete “' + l.name + '”? ' + n + ' item' + (n === 1 ? '' : 's') + ' use it and will be left blank.', { danger: true, ok: 'Delete' }))) return;
            setLs(ls.filter((_, j) => j !== i));
          }}><Icon name="trash" size={15} /></button>
        </div>))}
      <div className="rb-row">
        <button type="button" className="rh-btn is-ghost" onClick={() => setLs(ls.concat([{ id: A.uuid(), name: '', color: A.nextColor(ls.map(l => l.color)) }]))}><Icon name="plus" size={15} /><span>Add label</span></button>
        <button type="button" className="rh-btn is-primary" data-rb-savelabels onClick={() => run(A.saveLabels(col.id, ls))}><span>Save labels</span></button>
      </div>
    </div>
  );
}

function Columns({ run }) {
  const A = BA(), cs = ST().columns.slice().sort(byPos);
  const [add, setAdd] = useState(''), [type, setType] = useState('text'), [open, setOpen] = useState(null);
  return (
    <div className="rb-sets">
      <ul className="rb-slist">{cs.map((c, i) => (
        <li key={c.id} className="rb-srow" data-rb-scol={c.id}>
          <label className="rb-check" title={c.hidden ? 'Hidden' : 'Shown'}><input type="checkbox" checked={!c.hidden} aria-label={'Show ' + c.title} onChange={e => run(A.showColumn(c.id, e.target.checked))} /></label>
          <NameIn value={c.title} label={'Column name: ' + c.title} save={v => run(A.renameColumn(c.id, v))} />
          <span className="rb-muted rb-ctype">{(A.TYPES.filter(t => t[0] === c.type)[0] || ['', c.type])[1]}</span>
          <Mv name={c.title} first={i === 0} last={i === cs.length - 1} onUp={() => run(A.moveColumn(c.id, -1))} onDown={() => run(A.moveColumn(c.id, 1))} />
          {c.type === 'label' || c.type === 'dropdown' ? <button type="button" className="rb-ib" aria-label={'Labels of ' + c.title} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}><Icon name="tag" size={15} /></button> : null}
          {!c.builtin ? <button type="button" className="rb-ib" aria-label={'Delete ' + c.title} data-rb-delcol={c.id} onClick={async () => {
            if (await confirmIt('Delete the “' + c.title + '” column? What’s in it on every item goes too.', { danger: true, ok: 'Delete' })) run(A.deleteColumn(c.id));
          }}><Icon name="trash" size={15} /></button> : null}
          {open === c.id ? <Labels key={c.id + JSON.stringify(c.settings || {})} col={c} run={run} /> : null}
        </li>))}</ul>
      <form className="rb-badd" onSubmit={e => { e.preventDefault(); run(A.addColumn(add, type)).then(er => { if (!er) setAdd(''); }); }}>
        <input value={add} maxLength={60} placeholder="New column" aria-label="New column name" data-rb-addcol onChange={e => setAdd(e.target.value)} />
        <select value={type} aria-label="Column type" onChange={e => setType(e.target.value)}>{A.TYPES.map(t => <option key={t[0]} value={t[0]}>{t[1]}</option>)}</select>
        <button type="submit" className="rh-btn is-ghost" disabled={!add.trim()}><Icon name="plus" size={15} /><span>Add</span></button></form>
    </div>
  );
}

export function Settings({ close }) {
  useVersion();
  const A = BA(), d = BD(), cur = ST().current;
  const [tab, setTab] = useState('board'), [err, setErr] = useState(''), [busy, setBusy] = useState(0);
  if (!A || !cur || !d.isOwner()) return null;
  // Every save resolves '' or an error; the error shows at the top.
  const run = p => { setBusy(b => b + 1); return Promise.resolve(p).then(e => { setBusy(b => b - 1); setErr(e || ''); return e || ''; }); };
  return (
    <Sheet open title="Board settings" sub={cur.name} onClose={close} wide className="rb-layer rb-settings" label="Board settings">
      <Seg items={[['board', 'Board'], ['sections', 'Sections'], ['columns', 'Columns']]} cur={tab} onPick={setTab} label="Settings" attr="data-rb-stab" />
      <Err text={err} />
      {busy ? <p className="rb-muted" aria-live="polite">Saving…</p> : null}
      {tab === 'board' ? <div className="rb-sets"><label className="rc-field"><span>Board name</span><NameIn value={cur.name || ''} label="Board name" save={v => run(A.renameBoard(v))} data={{ 'data-rb-bname': '' }} /></label></div>
        : tab === 'sections' ? <Sections run={run} /> : <Columns run={run} />}
    </Sheet>
  );
}
