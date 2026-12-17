// "Fleet this week": one row per truck with this week's inspection status (the Monday rule Home uses), the last
// inspection, engine hours, open repairs and maintenance due, and the one thing to do next (Inspect, View, Review).
// Laptops: a table. Phones: each truck is two lines with a number tile and one button.
import React from 'react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { F, MT, norm, inspectedThisWeek, truckStatus, plural } from './data.js';

export function Art({ name, kind, w }) {
  const html = F() ? F().truckArt(name, kind, w || 64) : '';
  return <span className="rk-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
export function Tone({ tone, children }) {
  return <span className={'rk-st is-' + (tone || 'idle')}><i />{children}</span>;
}

function hrs(st, f) {
  if (!st.hours) return { b: '\u2014', s: 'No reading' };
  return { b: f.fmtH(st.hours.value) + ' h', s: st.last && st.hours.ts === st.last.ts ? 'At last check' : 'Read ' + f.when(st.hours.date) };
}

export function Fleet({ list, states, wks, repairsBy, maintBy, mgr, me, onInspect, onView, onReview, onRepairs, onMaint }) {
  const f = F();
  if (!list.length) return <div className="rk-empty"><Icon name="truck" size={24} /><b>No trucks yet</b><small>An admin adds the fleet with Edit trucks.</small></div>;
  return (
    <div className="rk-table rk-fleet" role="list" aria-label="Fleet this week">
      <div className="rk-row rk-th" aria-hidden="true"><span /><span>Truck</span><span>Status</span><span>Last inspection</span><span>Engine hours</span><span>Repairs</span><span /></div>
      {list.map(d => {
        const st = states[norm(d.name)], wk = wks[norm(d.name)], inWeek = inspectedThisWeek(wk), status = truckStatus(st, wk);
        const lr = f.lastResult(st.last), h = hrs(st, f), reps = repairsBy[norm(d.name)] || [], mt = maintBy[norm(d.name)];
        const who = st.last ? (me(st.last) ? 'You' : f.first(st.last.employee)) : '';
        const lastTxt = st.last ? f.when(st.last.date, st.last.date === window.assetToday() ? st.last.ts : 0, st.last.date === window.assetToday()) : 'None';
        let act;
        if (st.oos && mgr) act = { label: 'Review', kind: 'warn', run: () => onReview(st.oos.id) };
        else if ((inWeek || st.shop) && st.last) act = { label: 'View', kind: 'ghost', run: () => onView(st.last.id) };
        else if (!st.shop) act = { label: 'Inspect', kind: 'primary', run: () => onInspect(d.name) };
        const why = st.shop && st.issues.length ? (st.issues[0].note || st.issues[0].label) : '';
        const line = (why || status.text) + (st.hours ? ', ' + f.fmtH(st.hours.value) + ' h' : '');
        return (
          <m.div key={d.name} role="listitem" className={'rk-row is-' + status.tone} data-rk-truck={d.name} layout="position" transition={SPRING}>
            <span className={'rk-no is-' + status.tone} aria-hidden="true">{f.truckNo(d.name)}</span>
            <Art name={d.name} kind={d.kind} w={64} />
            <span className="rk-id">
              <b>{d.name}</b>
              <small className="rk-sub">{f.subtitle(d) || (d.kind === 'van' ? 'Van' : 'Pickup')}</small>
              <small className="rk-line">{line}</small>
            </span>
            <span className="rk-c rk-c-st"><Tone tone={status.tone}>{status.text}</Tone></span>
            <span className="rk-c"><b><i className={'rk-dot is-' + lr.dot} />{lastTxt}</b><small>{lr.text}{who ? ', ' + who : ''}</small></span>
            <span className="rk-c rk-c-hrs"><b>{h.b}</b><small>{h.s}</small></span>
            <span className="rk-c rk-c-rep">
              {reps.length ? (
                <button type="button" className={'rk-badge is-' + (reps.some(r => r.must) ? 'bad' : 'warn')} onClick={() => onRepairs(d.name)}
                  aria-label={plural(reps.length, 'open repair') + ' on ' + d.name}><Icon name="tool" size={14} />{plural(reps.length, 'repair')}</button>
              ) : <span className="rk-none">None</span>}
              {mt && (
                <button type="button" className={'rk-badge is-' + (mt.over ? 'bad' : 'warn')} onClick={() => onMaint(d.name)}
                  aria-label={'Maintenance on ' + d.name + ': ' + mt.label}><Icon name="calendar-event" size={14} />{mt.label}</button>
              )}
            </span>
            <span className="rk-act">
              {act ? <button type="button" className={'rh-btn rk-btn is-' + act.kind} onClick={act.run} aria-label={act.label + ' ' + d.name}><span>{act.label}</span></button> : null}
            </span>
          </m.div>
        );
      })}
    </div>
  );
}

// Badges for the fleet list from the maintenance schedule: { over, label } per truck with something due.
export function maintBadges(list, insp) {
  const out = {};
  if (!MT()) return out;
  list.forEach(d => {
    let rows = [];
    try { rows = MT().rows(d.name, insp).filter(x => x.s.state === 'overdue' || x.s.state === 'soon'); } catch (e) { rows = []; }
    if (!rows.length) return;
    const over = rows.filter(x => x.s.state === 'overdue').length;
    out[norm(d.name)] = { over, label: over ? over + ' overdue' : rows.length + ' due soon' };
  });
  return out;
}
