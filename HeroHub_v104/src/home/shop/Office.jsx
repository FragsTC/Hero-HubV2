// Outside, and the front office behind the door.
import React from 'react';
import { money } from '../util.js';
import { DOORS } from './model.js';
import { box } from './parts.jsx';

export function Outside({ onWalk }) {
  return <button type="button" className="sf-hot" style={box(542, 300, 196, 280)} aria-label="Walk in to the front office" onClick={onWalk} data-sf-door="office" />;
}

const NAMES = [['supply', 'Supply Room'], ['garage', 'Garage'], ['lockers', 'Lockers'], ['breakroom', 'Break Room'], ['sales', 'Sales']];

export function Office({ o, signs, mgr, onWalk }) {
  const w = o.week;
  return (
    <>
      <div className="sf-week" style={box(219, 239, 351, 149)} data-sf-week>
        <div className="sf-week-a">
          <small>{o.label}</small>
          <b className={w ? '' : 'is-day'} data-sf-total>{w ? money(w.met ? w.done : w.all) : o.big}</b>
          <span className={w && w.met ? 'is-ok' : ''}>{w ? (w.met ? 'Goal met' : 'of ' + money(w.goal)) : o.sub}</span>
        </div>
        {(w || o.rows) && <dl>{(w ? [['Done', money(w.done)], w.met ? ['Goal', money(w.goal)] : ['Booked', money(w.booked)], w.met ? ['Over by', money(w.done - w.goal), 1] : w.over > 0 ? ['Over by', money(w.over), 1] : ['To book', money(w.open)]] : o.rows)
          .map(r => <div key={r[0]}><dt>{r[0]}</dt><dd className={r[2] ? 'is-ok' : ''}>{r[1]}</dd></div>)}</dl>}
      </div>
      {NAMES.map(([k, n]) => {
        const s = k === 'sales' && !mgr ? { tone: 'idle', text: 'Managers' } : signs[k] || { tone: 'idle', text: '' }, x = DOORS[k];
        return (
          <React.Fragment key={k}>
            <div className="sf-sign" style={box(x - 57, 209, 114, 62)} data-sf-sign={k}><b>{n}</b>{s.text && <span><i className={'sf-dot is-' + s.tone} />{s.text}</span>}</div>
            {(mgr || k !== 'sales') && <button type="button" className="sf-hot" style={box(x - 61.5, 203, 123, 343)} aria-label={'Go to ' + n + (s.text ? '. ' + s.text : '')} onClick={() => onWalk(k)} data-sf-door={k} />}
          </React.Fragment>
        );
      })}
    </>
  );
}
