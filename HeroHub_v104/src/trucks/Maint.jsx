// Maintenance: what is overdue or due soon across the fleet (14 days or 500 miles), then one truck's schedule (oil,
// tires, registration...) with its current mileage and service history. The rules stay in js/truck-maint.js
// (window.HQMaint); the forms managers open from here (Log service, Edit, Add item, Set mileage, Set up) are in Dialogs.jsx.
import React from 'react';
import { Icon } from '../home/ui/index.jsx';
import { openDialog } from './dialogs.js';
import { MT, tag, every, lastText, dueText, leftText, MT_STATE, curSub, miles, pos, longDate, plural } from './data.js';

// Photo links on a service, drawn the way the rest of the app draws attachments (assetFileLinks in js/app.js).
export function Files({ files }) {
  if (typeof window.assetFileLinks !== 'function') return <small>{plural(files.length, 'photo')}</small>;
  return <span className="rk-files" dangerouslySetInnerHTML={{ __html: window.assetFileLinks(files) }} />;
}
function Pill({ s }) { const t = MT_STATE[s.state] || MT_STATE.none; return <span className={'rk-st is-' + t[0]}><i />{t[1]}</span>; }

export function Maint({ insp, attn, trucks, truck, onTruck, mgr }) {
  const M = MT();
  if (!M) return <p className="rk-gempty">Maintenance isn’t available on this device.</p>;
  const pick = trucks.some(t => tag(t) === tag(truck)) ? truck : (attn[0] && attn[0].r.truck) || trucks[0] || '';
  const log = id => openDialog('log', { id });
  const over = attn.filter(x => x.s.state === 'overdue').length;
  let rows = [], cur = null;
  try { rows = pick ? M.rows(pick, insp) : []; cur = pick ? M.current(pick, insp) : null; } catch (e) { rows = []; }
  const hist = [];
  rows.forEach(x => (x.r.history || []).forEach(h => hist.push({ e: h, r: x.r })));
  hist.sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : 0) || ((b.e.at || 0) - (a.e.at || 0)));
  return (
    <div className="rk-mt">
      {attn.length ? (
        <>
          <p className="rk-note">{over ? <span className="rk-bad-t">{over} overdue</span> : null}{over && attn.length - over ? ', ' : ''}{attn.length - over ? (attn.length - over) + ' due soon' : ''}</p>
          <div className="rk-table" role="list" aria-label="Maintenance needing attention">
            {attn.map(x => (
              <div key={x.r.id} role="listitem" className="rk-mrow" data-rk-maint={x.r.id}>
                <span className={'rk-mic is-' + (MT_STATE[x.s.state] || MT_STATE.none)[0]} aria-hidden="true"><Icon name={x.r.kind === 'date' ? 'calendar-event' : 'gauge'} size={18} /></span>
                <span className="rk-tx"><b>{x.r.name}</b><small>{x.r.truck}, due {dueText(x.s)}</small></span>
                <span className="rk-left">{leftText(x.s)}</span>
                <span className="rk-stc"><Pill s={x.s} /></span>
                <span className="rk-act">{mgr && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => log(x.r.id)}><span>Log service</span></button>}</span>
              </div>
            ))}
          </div>
        </>
      ) : <p className="rk-gempty rk-calm"><Icon name="check" size={16} />Nothing due in the next 14 days or 500 miles.</p>}

      {trucks.length > 0 && (
        <>
          <div className="rk-tabs" role="tablist" aria-label="Truck">
            {trucks.map(t => {
              let rs = []; try { rs = M.rows(t, insp); } catch (e) { rs = []; }
              const o = rs.some(x => x.s.state === 'overdue'), s = !o && rs.some(x => x.s.state === 'soon'), on = tag(t) === tag(pick);
              return (
                <button key={t} type="button" role="tab" aria-selected={on} className={'rk-tab' + (on ? ' is-on' : '')} onClick={() => onTruck(t)} data-rk-mtab={t}>
                  {(o || s) && <i className={'rk-dot is-' + (o ? 'bad' : 'warn')} />}{t}
                </button>
              );
            })}
          </div>
          <div className="rk-mtruck" role="tabpanel" aria-label={pick}>
            <div className="rk-mi">
              <span className="rk-mic" aria-hidden="true"><Icon name="gauge" size={18} /></span>
              <span className="rk-tx"><small>Current mileage</small><b>{cur ? miles(cur.miles) + ' mi' : 'No mileage yet'}</b><small>{curSub(cur, mgr)}</small></span>
              {mgr && (
                <span className="rk-mi-b">
                  <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('miles', { truck: pick })}><Icon name="gauge" size={15} /><span>Set mileage</span></button>
                  {rows.length > 0 && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('item', { id: '', truck: pick })}><Icon name="plus" size={15} /><span>Add item</span></button>}
                </span>
              )}
            </div>
            {!rows.length ? (
              <div className="rk-empty is-small"><b>No maintenance schedule for {pick} yet</b>
                {mgr ? (
                  <><small>Start with oil changes, tire rotation, registration, insurance and state inspection.</small>
                    <span className="rk-empty-b">
                      <button type="button" className="rh-btn rk-btn is-primary" onClick={() => openDialog('setup', { truck: pick })}><span>Set up maintenance</span></button>
                      <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('item', { id: '', truck: pick })}><Icon name="plus" size={15} /><span>Add one item</span></button>
                    </span></>
                ) : <small>A manager sets it up.</small>}
              </div>
            ) : (
              <div className="rk-table" role="list">
                <div className="rk-irow rk-th" aria-hidden="true"><span>Item</span><span>Last done</span><span>Next due</span><span>Status</span><span /></div>
                {rows.map(x => (
                  <div key={x.r.id} role="listitem" className="rk-irow">
                    <span className="rk-tx"><b>{x.r.name}</b><small>{every(x.r)}</small></span>
                    <span className="rk-c"><small className="rk-lbl">Last done</small><b>{lastText(x.r)}</b></span>
                    <span className="rk-c"><small className="rk-lbl">Next due</small><b>{dueText(x.s)}</b><small>{x.s.state !== 'none' ? leftText(x.s) : x.r.kind === 'date' ? 'Set a due date' : 'Log a service to start'}</small></span>
                    <span className="rk-stc"><Pill s={x.s} /></span>
                    <span className="rk-act">
                      {mgr && <>
                        <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => log(x.r.id)}><span>Log service</span></button>
                        <button type="button" className="rk-icon" onClick={() => openDialog('item', { id: x.r.id })} aria-label={'Edit ' + x.r.name}><Icon name="edit" size={16} /></button>
                      </>}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {hist.length > 0 && (
              <details className="rk-hist">
                <summary><Icon name="history" size={16} />Service history <span className="rk-gn">{hist.length}</span></summary>
                <ul>
                  {hist.map((h, i) => {
                    const e = h.e, bits = [pos(e.miles) ? miles(pos(e.miles)) + ' mi' : '', pos(e.cost) ? '$' + pos(e.cost).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '', e.by || ''].filter(Boolean);
                    return (
                      <li key={i}><span className="rk-hd">{longDate(e.date)}</span>
                        <span className="rk-tx"><b>{h.r.name}</b>{bits.length > 0 && <small>{bits.join(', ')}</small>}{e.note && <small className="rk-hn">{e.note}</small>}
                          {(e.files || []).length > 0 && <Files files={e.files} />}</span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
    </div>
  );
}