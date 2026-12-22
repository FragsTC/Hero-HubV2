// One truck's details: repairs, maintenance with its service history, and its last inspections, together. On a wide
// window it sits beside the board behind a hairline; on a narrower one it opens as a sheet (TrucksPage.jsx).
import React from 'react';
import { Icon } from '../home/ui/index.jsx';
import { openDialog } from './dialogs.js';
import { F, R, every, lastText, longDate, miles, pos, plural, curSub, checkName } from './data.js';
import { Files } from './Maint.jsx';
import { Tone } from './Fleet.jsx';
import { statusTone, statusText, openStatus } from './History.jsx';
import { ITEMS, dueCell, repairName } from './board.js';
import { Inline } from './Board.jsx';

const LAST = 4;
const money = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Item({ m, col, x, mgr, cell, onAdd, onSave, onCancelAdd }) {
  const name = x ? x.r.name : col.label, c = dueCell(x), k = col && col.k;
  if (k && cell && cell.where === 'panel' && cell.k === k) return <li className="tb-li"><b>{name}</b><Inline m={m} k={k} onSave={onSave} onCancel={onCancelAdd} /></li>;
  return (
    <li className="tb-li" data-rk-maint={x ? x.r.id : undefined}>
      <div><b>{name}</b><small>{x ? every(x.r) + (x.r.lastDate || pos(x.r.lastMiles) ? ', last ' + lastText(x.r) : '') : 'Not set up'}</small></div>
      <div className="tb-r">
        {!c.none && <span className={c.st ? 'is-' + c.st : ''}><b>{c.b}</b><small>{c.s}</small></span>}
        {mgr && (c.none && k ? <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => onAdd(m.name, k)} aria-label={'Add ' + name.toLowerCase()}><span>Add</span></button>
          : <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('log', { id: x.r.id })} aria-label={'Log service: ' + name}><span>{x.r.kind === 'date' ? 'Renew' : 'Log'}</span></button>)}
        {mgr && x && <button type="button" className="rk-icon" onClick={() => openDialog('item', { id: x.r.id })} aria-label={'Edit ' + name}><Icon name="edit" size={16} /></button>}
      </div>
    </li>
  );
}

export function Details({ m, insp, mgr, me, heading, cell, onAdd, onSave, onCancelAdd, onClose, onInspect, onReview, onView, onHistory }) {
  const f = F(), mine = insp.filter(x => String(x.truck || '').trim().toUpperCase() === m.name.trim().toUpperCase()), hidden = m.reps.length - m.seen.length;
  const hist = [];
  m.rows.forEach(x => (x.r.history || []).forEach(e => hist.push({ e, r: x.r })));
  hist.sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : 0) || ((b.e.at || 0) - (a.e.at || 0)));
  return (
    <div className="tb-d" data-tb-details={m.name}>
      {heading && <header><h2 tabIndex={-1}>{m.name}</h2><button type="button" className="rk-icon" onClick={onClose} aria-label={'Close ' + m.name}><Icon name="x" size={18} /></button></header>}
      <p className="tb-sub">{f.subtitle(m.d) || 'No model or plate yet'}</p>
      <p className={'tb-state is-' + m.status.tone}>{m.status.text}</p>
      <dl className="tb-facts">
        <div><dt>Mileage</dt><dd>{m.cur ? miles(m.cur.miles) + ' mi' : 'None yet'}</dd><small>{curSub(m.cur, mgr)}</small></div>
        <div><dt>Washer engine hours</dt><dd>{m.st.hours ? f.fmtH(m.st.hours.value) + ' h' : 'None yet'}</dd>{m.st.hours && <small>Read {f.when(m.st.hours.date)}</small>}</div>
      </dl>
      <div className="tb-acts">
        {!m.st.shop && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => onInspect(m.name)}><Icon name="clipboard-check" size={16} /><span>Inspect</span></button>}
        {mgr && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('miles', { truck: m.name })}><Icon name="gauge" size={16} /><span>Set mileage</span></button>}
        {mgr && m.st.oos && <button type="button" className="rh-btn rk-btn is-warn" onClick={() => onReview(m.st.oos.id)} data-tb-resolve><span>Mark resolved</span></button>}
      </div>

      <section id="tb-d-rep" data-rk-sec="rep">
        <h3>Repairs</h3>
        {m.seen.length > 0 && <ul>{m.seen.map(r => (
          <li key={r.id} className="tb-li">
            <button type="button" className="tb-open" data-rk-repair={r.id} onClick={() => openDialog('repair', { id: r.id })}>
              <b>{r.note || repairName(r)}</b>{r.note && r.label && <small>Failed: {repairName(r)}</small>}
              <small>{R().stepName(r)}{r.ownerName ? ', ' + r.ownerName + ' has it' : ', no owner yet'}</small>
              {r.must && <small className="is-bad">Must pass: keeps the truck out of service</small>}
            </button>
            {mgr && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('repair', { id: r.id })} aria-label={(r.must ? 'Back in service: ' : 'Mark fixed: ') + (r.note || repairName(r))}><span>{r.must ? 'Back in service' : 'Mark fixed'}</span></button>}
          </li>))}</ul>}
        {hidden > 0 && <p className="tb-non">{plural(hidden, 'open repair')}. You see the details on trucks you drive.</p>}
        {!m.reps.length && <p className="tb-non">No open repairs. A failed check on an inspection adds one.</p>}
      </section>

      <section id="tb-d-mt" data-rk-sec="mt">
        <h3>Maintenance {mgr && <button type="button" className="tb-link" onClick={() => openDialog('item', { id: '', truck: m.name })}>Add item</button>}</h3>
        <ul className="rk-mtruck">
          {ITEMS.map(c => <Item key={c.k} m={m} col={c} x={m.items[c.k]} mgr={mgr} cell={cell && cell.truck === m.name ? cell : null} onAdd={onAdd} onSave={onSave} onCancelAdd={onCancelAdd} />)}
          {m.extra.map(x => <Item key={x.r.id} m={m} x={x} mgr={mgr} />)}
        </ul>
        {hist.length > 0 && (
          <details className="rk-hist">
            <summary><Icon name="history" size={16} />Service history <span className="rk-gn">{hist.length}</span></summary>
            <ul>{hist.map((h, i) => {
              const e = h.e, bits = [pos(e.miles) ? miles(pos(e.miles)) + ' mi' : '', pos(e.cost) ? money(pos(e.cost)) : '', e.by || ''].filter(Boolean);
              return <li key={i}><span className="rk-hd">{longDate(e.date)}</span><span className="rk-tx"><b>{h.r.name}</b>{bits.length > 0 && <small>{bits.join(', ')}</small>}{e.note && <small className="rk-hn">{e.note}</small>}{(e.files || []).length > 0 && <Files files={e.files} />}</span></li>;
            })}</ul>
          </details>
        )}
      </section>

      <section id="tb-d-insp" data-rk-sec="insp">
        <h3>Inspections {mine.length > 0 && <button type="button" className="tb-link" onClick={() => onHistory(m.name)}>All {mine.length > 1 ? mine.length : ''}</button>}</h3>
        {mine.slice(0, LAST).map(x => {
          const bad = x.failedItems || [], who = me(x) ? 'You' : x.employee || 'No name';
          return (
            <details key={x.id} className="tb-li tb-in" data-rk-insp={x.id}>
              <summary><div><b>{longDate(x.date)}</b><small>{who}{x.mileage ? ', ' + miles(pos(x.mileage) || 0) + ' mi' : ''}</small></div><Tone tone={statusTone(x.status)}>{x.status === 'Complete' || !x.status ? 'Passed' : statusText(x.status)}</Tone></summary>
              <ul>{bad.map(l => <li key={l} className="is-bad"><Icon name="x" size={15} />{checkName(l)}</li>)}{(x.checks || []).map(l => <li key={l}><Icon name="check" size={15} className="tb-ok" />{checkName(l)}</li>)}</ul>
              {x.notes && <p>{x.notes}</p>}
              <p className="tb-in-b"><button type="button" className="tb-link" onClick={() => onView(x.id)}>Open the inspection</button>{mgr && openStatus(x.status) && <button type="button" className="tb-link" onClick={() => onReview(x.id)}>Mark resolved</button>}</p>
            </details>
          );
        })}
        {!mine.length && <p className="tb-non">None yet. The first one can fill in the mileage too.</p>}
      </section>
    </div>
  );
}
