// A board column's value, drawn (Val), and changed in a small sheet (FieldSheet). The column types are the ones
// js/boards-admin.js offers: label, dropdown, person, date, daterange, number, checkbox, link, text, long text.
import React, { useState } from 'react';
import { Sheet } from '../checks/Sheet.jsx';
import { FormSheet, Field, Opts, Opt } from './forms.jsx';
import { BD } from './store.js';
import { Icon } from './parts.jsx';

export function Val({ col, v, item }) {
  const d = BD(); if (!col || v == null || v === '') return null;
  const t = col.type;
  if (t === 'label') {
    const l = d.labelOf(col, v); if (!l) return null;
    return col.builtin === 'status' || col.builtin === 'priority'
      ? <span className="bd-label bd-soft" style={{ '--bd-c': d.color(l.color) }}>{l.name || ''}</span>
      : <span className="bd-label" style={{ background: d.color(l.color), color: d.ink(l.color) }}>{l.name || ''}</span>;
  }
  if (t === 'dropdown') return <>{(Array.isArray(v) ? v : []).map(id => { const x = d.labelOf(col, id); return x ? <span key={id} className="bd-chip" style={{ '--bd-c': d.color(x.color) }}>{x.name || ''}</span> : null; })}</>;
  if (t === 'person') { const s = d.staffBy(v); return s ? <span className="bd-person"><span className="bd-av" aria-hidden="true">{d.initials(s.display_name)}</span><span>{s.display_name}</span></span> : null; }
  if (t === 'date') {
    if (!d.ymd(v)) return null;
    const late = item && !d.isDoneVal(window.hqBoards.state.columns, item) && v < d.todayYmd();
    return <span className={'bd-date' + (late ? ' is-late' : v === d.todayYmd() ? ' is-today' : '')}>{d.fmtDay(v)}</span>;
  }
  if (t === 'daterange') { const f = v && d.ymd(v.from), to = v && d.ymd(v.to); if (!f && !to) return null; return <span className="bd-date">{d.fmtDay(f)}{to && to !== f ? ' – ' + d.fmtDay(to) : ''}</span>; }
  if (t === 'number') { const n = Number(v); return isFinite(n) ? <span className="bd-num">{n.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span> : null; }
  if (t === 'checkbox') return v === true ? <span className="bd-tick" aria-label="Yes"><Icon name="check" size={18} /></span> : null;
  if (t === 'link') {
    const u = v && typeof v === 'object' ? String(v.url || '') : String(v);
    if (!/^https?:\/\//i.test(u)) return null;
    return <a className="bd-link" href={u} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{(v && v.text) || u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}</a>;
  }
  return <span className="bd-text">{String(v)}</span>;
}

// Saves through hqBoards.data (setStatus for the status column, so Done moves the item and offers Undo).
async function save(item, col, value) {
  const d = BD();
  const ok = col.builtin === 'status' ? await d.setStatus(item.id, col.id, value) : await d.setField(item.id, col.id, value);
  return ok ? '' : (window.hqBoards.state.err || 'Couldn’t save it. Try again.');
}

export function FieldSheet({ item, col, close }) {
  const d = BD(), v = (item.vals || {})[col.id], t = col.type;
  const pick = val => { close(); save(item, col, val); };
  if (t === 'label' || t === 'person') {
    const list = t === 'label' ? d.labelsOf(col).map(l => ({ id: l.id, el: <span className="bd-label bd-soft" style={{ '--bd-c': d.color(l.color) }}>{l.name || ''}</span> }))
      : d.managers().map(s => ({ id: s.user_id, el: <span className="bd-person"><span className="bd-av" aria-hidden="true">{d.initials(s.display_name)}</span><span>{s.display_name}</span></span> }));
    return (
      <Sheet open title={col.title} sub={item.title} onClose={close} className="rb-layer">
        <Opts>{list.map(x => <Opt key={x.id} on={x.id === v} onClick={() => pick(x.id)} data={{ 'data-rb-pick': x.id }}>{x.el}{x.id === v ? <span className="rb-muted">Now</span> : null}</Opt>)}
          {v ? <Opt onClick={() => pick(null)} data={{ 'data-rb-pick': '' }}><span className="rb-muted">Clear</span></Opt> : null}</Opts>
      </Sheet>
    );
  }
  return <EditForm item={item} col={col} v={v} close={close} />;
}

function EditForm({ item, col, v, close }) {
  const d = BD(), t = col.type;
  const init = t === 'dropdown' ? (Array.isArray(v) ? v.slice() : [])
    : t === 'daterange' ? { from: (v && d.ymd(v.from)) || '', to: (v && d.ymd(v.to)) || '' }
    : t === 'link' ? { url: v && typeof v === 'object' ? v.url || '' : (v || ''), text: v && typeof v === 'object' ? v.text || '' : '' }
    : t === 'checkbox' ? v === true : t === 'date' ? (d.ymd(v) || '') : (v == null ? '' : String(v));
  const [x, setX] = useState(init);
  function value() {
    if (t === 'dropdown') return { v: x.length ? x : null };
    if (t === 'daterange') { if (!x.from && !x.to) return { v: null }; return { v: { from: x.from || x.to, to: x.to || x.from } }; }
    if (t === 'link') {
      let a = x.url.trim(); const b = x.text.trim(); if (!a) return { v: null };
      if (!/^https?:\/\//i.test(a)) a = 'https://' + a;
      if (!/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(a)) return { e: 'That doesn’t look like a web address.' };
      return { v: b ? { url: a, text: b } : { url: a } };
    }
    if (t === 'checkbox') return { v: !!x };
    if (t === 'number') { if (String(x).trim() === '') return { v: null }; const n = Number(x); return isFinite(n) ? { v: n } : { e: 'That isn’t a number.' }; }
    if (t === 'date') return { v: x || null };
    return { v: String(x).trim() || null };
  }
  const run = async () => { const r = value(); if (r.e) return r.e; return save(item, col, r.v); };
  let body;
  if (t === 'dropdown') body = <fieldset className="rb-chips"><legend>{col.title}</legend><div className="rb-chiprow">{d.labelsOf(col).map(l => (
    <label key={l.id} className={'rb-chip' + (x.indexOf(l.id) >= 0 ? ' is-on' : '')}><input type="checkbox" checked={x.indexOf(l.id) >= 0} onChange={() => setX(x.indexOf(l.id) >= 0 ? x.filter(i => i !== l.id) : x.concat([l.id]))} /><span>{l.name || ''}</span></label>
  ))}</div></fieldset>;
  else if (t === 'daterange') body = <div className="rb-two"><Field label="From"><input type="date" value={x.from} onChange={e => setX({ from: e.target.value, to: x.to })} /></Field><Field label="To"><input type="date" value={x.to} onChange={e => setX({ from: x.from, to: e.target.value })} /></Field></div>;
  else if (t === 'link') body = <><Field label="Web address"><input type="url" placeholder="https://" value={x.url} onChange={e => setX({ url: e.target.value, text: x.text })} data-rc-autofocus /></Field><Field label="Text to show"><input type="text" maxLength={120} placeholder="Optional" value={x.text} onChange={e => setX({ url: x.url, text: e.target.value })} /></Field></>;
  else if (t === 'checkbox') body = <label className="rb-check"><input type="checkbox" checked={!!x} onChange={e => setX(e.target.checked)} /><span>{col.title}</span></label>;
  else if (t === 'date') body = <><Field label={col.title}><input type="date" value={x} onChange={e => setX(e.target.value)} data-rc-autofocus /></Field>
    <div className="rb-chiprow"><button type="button" className="rb-chip" onClick={() => setX(d.todayYmd())}>Today</button>{x ? <button type="button" className="rb-chip" onClick={() => setX('')}>Clear</button> : null}</div></>;
  else if (t === 'longtext') body = <Field label={col.title}><textarea rows={5} maxLength={4000} value={x} onChange={e => setX(e.target.value)} data-rc-autofocus /></Field>;
  else body = <Field label={col.title}><input type={t === 'number' ? 'number' : 'text'} step={t === 'number' ? 'any' : undefined} inputMode={t === 'number' ? 'decimal' : undefined} maxLength={500} value={x} onChange={e => setX(e.target.value)} data-rc-autofocus /></Field>;
  return <FormSheet open title={col.title} sub={item.title} ok="Save" name={'field-' + t} onClose={close} run={run}>{body}</FormSheet>;
}
