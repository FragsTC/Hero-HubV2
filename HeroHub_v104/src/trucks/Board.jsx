// The truck board: every truck in one table. A row per truck; mileage, last inspection, open repairs and what is left on
// oil, tires, registration, insurance and state inspection. Amber is due soon (14 days or 500 miles), red is overdue.
// A blank says Add and turns into a field where it sits. "Edit trucks" turns the whole table into fields. A row opens
// that truck's details (Details.jsx). Over the table: Needs attention, from every truck, worst first.
//
// It sits on the page (no tile) and its columns share the window's width. In a narrow window a truck keeps its row and
// its figures wrap under labels (board.css).
import React, { useRef, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { plural } from './data.js';
import { Art } from './Fleet.jsx';
import { COLS, ITEMS, badValue, colOf, fieldKind, fieldLabel, fieldValue } from './board.js';

const FIRST = 12;

export function Attention({ list, blank, mgr, count, few, editing, onOpen, onSetup }) {
  const [all, setAll] = useState(false);
  const cap = few ? 5 : FIRST, rows = all || list.length <= cap + 1 ? list : list.slice(0, cap);
  return (
    <section className="tb-need" aria-label="Needs attention" data-tb-need={list.length}>
      {list.length > 0 && <>
        <h2>Needs attention <i>{list.length}{list.length > 1 ? ', worst first' : ''}</i></h2>
        <div className="tb-nl">
          {rows.map(x => (
            <button key={x.k} type="button" onClick={() => onOpen(x.truck, x.go)} data-tb-go={x.go} data-tb-for={x.truck}>
              <b>{x.truck}</b><span title={x.text}>{x.text}</span><em className={'is-' + x.tone}><i />{x.tag}</em>
            </button>
          ))}
        </div>
        {rows.length < list.length && <button type="button" className="tb-link tb-all" onClick={() => setAll(true)}>Show all {list.length}</button>}
      </>}
      {blank ? (
        <div className="tb-calm"><p><b>{list.length ? 'No mileage or due dates yet.' : 'Nothing to flag yet.'}</b> {mgr ? 'Add mileage and dates once and anything due shows up here.' : 'Once a manager adds mileage and dates, anything due shows up here.'}</p>
          {mgr && !editing && <button type="button" className="rh-btn is-primary" onClick={onSetup} data-tb-setup><span>{count > 1 ? 'Set up all ' + count + ' trucks' : 'Set up the truck'}</span></button>}</div>
      ) : !list.length && (
        <div className="tb-calm"><Icon name="check" size={18} className="tb-ok" /><p>Nothing is broken, late or due in the next 14 days or 500 miles.</p></div>
      )}
    </section>
  );
}

// One blank being filled in: Enter or leaving the field saves, Escape puts the blank back.
export function Inline({ m, k, onSave, onCancel }) {
  const [v, setV] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const over = useRef(false), date = fieldKind(m, k) !== 'miles';
  async function commit() {
    if (over.current) return;
    if (!v.trim()) { over.current = true; onCancel(); return; }
    const bad = badValue(m, k, v); if (bad) { setErr(bad); return; }
    over.current = true; setBusy(true); setErr('');
    try { if (await onSave(m, k, v) === false) { over.current = false; setBusy(false); } }
    catch (e) { over.current = false; setBusy(false); setErr(e && e.plain ? e.message : 'Couldn’t save. Check your signal and try again.'); }
  }
  return (
    <label className="tb-f" onClick={e => e.stopPropagation()}>
      <small>{fieldLabel(m, k)}</small>
      <input autoFocus type={date ? 'date' : 'text'} inputMode={date ? undefined : 'numeric'} autoComplete="off" placeholder={date ? undefined : 'miles'} value={v} disabled={busy}
        aria-label={m.name + ', ' + colOf(k).label} aria-invalid={!!err} data-tb-inline={k} onChange={e => { setV(e.target.value); setErr(''); }} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { e.stopPropagation(); over.current = true; onCancel(); } }} />
      {err && <small className="tb-err" role="alert">{err}</small>}
    </label>
  );
}

export function Value({ c }) {
  return <span className={'tb-c' + (c.st ? ' is-' + c.st : '') + (c.quiet ? ' is-quiet' : '')}><b>{c.b}</b>{c.s ? <small title={c.s}>{c.s}</small> : null}</span>;
}

// Every figure on every truck as fields. draft = { 'Truck 1|oil': '58,600', ... }.
export const at = (m, k) => m.name + '|' + k;
export function draftOf(models) {
  const o = {};
  models.forEach(m => { ['mi'].concat(ITEMS.map(c => c.k)).forEach(k => { o[at(m, k)] = fieldValue(m, k); }); o[at(m, 'model')] = m.d.model || ''; o[at(m, 'plate')] = m.d.plate || ''; });
  return o;
}

export function Board({ models, sel, mgr, admin, cell, draft, onDraft, onPick, onAdd, onSave, onCancelAdd, onInspect }) {
  const ed = !!draft;
  const put = (key, v) => onDraft(Object.assign({}, draft, { [key]: v }));
  const dated = k => models.some(m => fieldKind(m, k) === 'due');
  function copy(k) {
    const from = models.find(m => fieldKind(m, k) === 'due' && draft[at(m, k)]); if (!from) return;
    const o = Object.assign({}, draft); models.forEach(m => { if (fieldKind(m, k) === 'due') o[at(m, k)] = draft[at(from, k)]; }); onDraft(o);
  }
  if (!models.length) return <div className="rk-empty"><Icon name="truck" size={24} /><b>No trucks yet</b><small>An admin adds the fleet with Edit trucks.</small></div>;
  const text = (m, k, label, ph, max) => (
    <label className="tb-f"><small>{label}</small><input value={draft[at(m, k)] || ''} maxLength={max} placeholder={ph} autoComplete="off" onChange={e => put(at(m, k), e.target.value)} aria-label={m.name + ' ' + k} data-tb-f={at(m, k)} /></label>
  );
  return (
    <table className={'tb' + (ed ? ' is-ed' : '')} data-tb>
      <caption className="tb-sr">Every truck, one row each</caption>
      <thead><tr><th scope="col">Truck</th>{COLS.map(c => (
        <th key={c.k} scope="col">{c.label}{ed && ITEMS.indexOf(c) >= 0 && models.length > 1 && dated(c.k) && (
          <button type="button" className="tb-link" onClick={() => copy(c.k)} disabled={!models.some(m => fieldKind(m, c.k) === 'due' && draft[at(m, c.k)])} data-tb-copy={c.k} aria-label={'Copy the first ' + c.label.toLowerCase() + ' date to every truck'}>Copy to all</button>)}</th>))}</tr></thead>
      <tbody>
        {models.map(m => {
          const on = !ed && sel === m.name, todo = COLS.filter(c => c.k !== 'last' && m.cells[c.k].none).length;
          return (
            <tr key={m.name} className={(on ? 'is-on' : '') + (m.st.shop ? ' is-out' : '')} data-rk-truck={m.name} onClick={ed ? undefined : () => onPick(m.name)}>
              <th scope="row">
                {ed ? (admin ? <div className="tb-two">{text(m, 'model', <><b>{m.name}</b> model</>, '2020 Ford F-150', 60)}{text(m, 'plate', 'Plate', 'KHR-4471', 16)}</div>
                  : <span className="tb-trk"><span><b>{m.name}</b></span></span>) : (
                  <button type="button" className="tb-trk" onClick={e => { e.stopPropagation(); onPick(m.name, true); }} aria-expanded={on} data-tb-open={m.name}>
                    <Art name={m.name} kind={m.d.kind} w={56} />
                    <span><b>{m.name}</b><small>{m.st.shop ? <em>{m.status.text}</em> : m.d.model || (m.d.kind === 'van' ? 'Van' : 'Pickup')}</small></span>
                  </button>
                )}
              </th>
              {COLS.map(c => {
                const v = m.cells[c.k], k = c.k, field = k !== 'last' && k !== 'reps', open = cell && cell.truck === m.name && cell.k === k && cell.where === 'row';
                let body;
                if (ed && field) {
                  const date = fieldKind(m, k) !== 'miles';
                  body = <label className="tb-f"><small>{fieldLabel(m, k)}</small><input type={date ? 'date' : 'text'} inputMode={date ? undefined : 'numeric'} autoComplete="off" placeholder={date ? undefined : 'miles'}
                    value={draft[at(m, k)] || ''} onChange={e => put(at(m, k), e.target.value)} aria-label={m.name + ', ' + c.label} data-tb-f={at(m, k)} /></label>;
                } else if (open) body = <Inline m={m} k={k} onSave={onSave} onCancel={onCancelAdd} />;
                else if (!v.none) body = <Value c={v} />;
                else if (k === 'last') body = m.st.shop ? <span className="tb-c is-quiet"><b>None</b></span> : <button type="button" className="tb-add" onClick={e => { e.stopPropagation(); onInspect(m.name); }} aria-label={'Inspect ' + m.name}>Inspect</button>;
                else if (mgr) body = <button type="button" className="tb-add" onClick={e => { e.stopPropagation(); onAdd(m.name, k); }} aria-label={'Add ' + c.label.toLowerCase() + ' for ' + m.name} data-tb-add={k}><Icon name="plus" size={15} />Add</button>;
                else body = <span className="tb-c is-quiet"><b>Not set</b></span>;
                const calm = !open && (v.none ? k !== 'last' : !v.st && k !== 'mi' && k !== 'last');
                return <td key={k} className={calm ? 'is-calm' : undefined} data-tb-cell={k}><span className="tb-lab">{c.label}</span>{body}</td>;
              })}
              {!ed && <td className="tb-todo">{todo && mgr ? plural(todo, 'thing') + ' to add' : 'Everything else is fine'}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
