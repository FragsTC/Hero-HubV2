// Settings tab: every On-Time setting (hub_ontime_settings). Admins edit and save (hub_ontime_settings_set); managers
// read only. Changes stay as a draft while you move between tabs, until saved or discarded.
import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { snack } from '../home/data/legacy.js';
import { reload } from '../home/data/resource.js';
import { Alert, Btn, Failed, Field, Skeleton, Switch } from './ui.jsx';
import { DAYS, MONTHS, REPORT, changed, clock, errText, save, settingsRes } from './data.js';

let keptDraft = null;
const INTS = ['office_radius_m', 'job_radius_m', 'grace_min', 'min_accuracy_m', 'late_limit'];
const KEYS = ['start_times', 'report_to', 'office_address', 'office_lat', 'office_lng', 'office_radius_m', 'job_radius_m', 'grace_min', 'min_accuracy_m', 'shadow_mode', 'late_limit'];
const LIM = { office_lat: [-90, 90, 'Latitude'], office_lng: [-180, 180, 'Longitude'], office_radius_m: [25, 5000, 'Office geofence'], job_radius_m: [25, 5000, 'Job site geofence'], grace_min: [0, 120, 'Grace minutes'], min_accuracy_m: [10, 2000, 'Minimum GPS accuracy'], late_limit: [1, 31, 'Late starts per month'] };

function ranges(times) {
  const out = []; let i = 0;
  while (i < 12) { let j = i; while (j + 1 < 12 && times[j + 1] === times[i]) j++; out.push((i === j ? MONTHS[i].slice(0, 3) : MONTHS[i].slice(0, 3) + '–' + MONTHS[j].slice(0, 3)) + ' ' + clock(times[i])); i = j + 1; }
  return out.join(', ');
}
function problem(d) {
  if ((d.start_times || []).some(t => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t || ''))) return 'Give every month a start time.';
  for (const k in LIM) { const v = d[k]; if (v === '' || v == null || !isFinite(v) || v < LIM[k][0] || v > LIM[k][1]) return LIM[k][2] + ' must be between ' + LIM[k][0] + ' and ' + LIM[k][1] + '.'; }
  if (!String(d.office_address || '').trim()) return 'Add the office address.';
  return '';
}

export function Settings({ settings, admin }) {
  const [draft, setDraftState] = useState(keptDraft);
  const [busy, setBusy] = useState(false);
  const s = settings.data;
  if (!s) return settings.error ? <Failed what="the settings" onRetry={settings.reload} /> : <Skeleton rows={5} />;
  const ro = !admin, cur = draft || s;
  const setDraft = v => { keptDraft = v; setDraftState(v); };
  const put = (k, v) => setDraft(Object.assign({}, cur, { [k]: v }));
  const putAt = (k, i, v) => { const a = (cur[k] || []).slice(); a[i] = v; put(k, a); };
  const numIn = (k, label, hint, step) => (
    <Field id={'ro-f-' + k} label={label} hint={hint}>
      <input id={'ro-f-' + k} type="number" inputMode="decimal" step={step} min={LIM[k][0]} max={LIM[k][1]} disabled={ro} data-ro-f={k}
        value={cur[k] == null ? '' : cur[k]} onChange={e => put(k, e.target.value === '' ? '' : +e.target.value)} />
    </Field>
  );
  async function saveIt() {
    const bad = problem(cur); if (bad) { snack(bad, { kind: 'error' }); return; }
    const p = {}; KEYS.forEach(k => { p[k] = INTS.indexOf(k) >= 0 ? Math.round(cur[k]) : cur[k]; });
    setBusy(true);
    const r = await save('saveSettings', p);
    setBusy(false);
    if (r.error) { snack('Couldn’t save. ' + errText(r.error), { kind: 'error' }); return; }
    setDraft(null); snack('Settings saved');
    reload(settingsRes()); changed();
  }
  const times = cur.start_times || [], rep = cur.report_to || [];
  return (
    <div className="ro-set" data-ro-settings>
      {ro && <Alert tone="pri" icon="lock">Only an admin can change these settings.</Alert>}
      <div className="ro-set-grid">
        <section className="ro-group" aria-labelledby="ro-g-start">
          <h2 id="ro-g-start">Start time</h2>
          <p className="ro-hint" data-ro-ranges>{ranges(times)}</p>
          <div className="ro-rows">
            {MONTHS.map((mo, i) => <label key={mo} className="ro-mrow"><span>{mo}</span><input type="time" value={times[i] || ''} disabled={ro} data-ro-month={i} onChange={e => putAt('start_times', i, e.target.value)} /></label>)}
          </div>
        </section>
        <section className="ro-group" aria-labelledby="ro-g-rep">
          <h2 id="ro-g-rep">Where to report</h2>
          <div className="ro-rows">
            {DAYS.map((dn, i) => (
              <label key={dn} className="ro-mrow"><span>{dn}</span>
                <select value={rep[i] || 'none'} disabled={ro} data-ro-dow={i} onChange={e => putAt('report_to', i, e.target.value)}>
                  {REPORT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="ro-hint">On first-job days each tech checks in at their first job (see the First jobs tab). A tech with no first job isn’t expected.</p>
        </section>
        <section className="ro-group" aria-labelledby="ro-g-off">
          <h2 id="ro-g-off">Office</h2>
          <div className="rc-form">
            <Field id="ro-f-office_address" label="Address"><input id="ro-f-office_address" type="text" value={cur.office_address || ''} disabled={ro} data-ro-f="office_address" onChange={e => put('office_address', e.target.value)} /></Field>
            <div className="ro-row2">{numIn('office_lat', 'Latitude', '', 'any')}{numIn('office_lng', 'Longitude', '', 'any')}</div>
            {numIn('office_radius_m', 'Office geofence in meters', 'How close counts as at the office.')}
          </div>
        </section>
        <section className="ro-group" aria-labelledby="ro-g-rules">
          <h2 id="ro-g-rules">Rules</h2>
          <div className="rc-form">
            {numIn('job_radius_m', 'Job site geofence in meters', 'Used on first-job days.')}
            {numIn('grace_min', 'Grace minutes', 'Minutes after the start time that still count as on time.')}
            {numIn('min_accuracy_m', 'Minimum GPS accuracy in meters', 'Worse than this asks the tech to try again; after 2 tries it is saved for review.')}
            {numIn('late_limit', 'Late starts per month before losing bonus', '')}
            <Switch checked={!!cur.shadow_mode} disabled={ro} onChange={v => put('shadow_mode', v)} data-ro-f="shadow_mode">Shadow mode: record only, don’t count</Switch>
          </div>
        </section>
      </div>
      {!ro && (
        <div className="ro-save">
          <Btn kind="primary" icon="check" busy={busy} onClick={saveIt} data-ro-save>{busy ? 'Saving…' : 'Save settings'}</Btn>
          <AnimatePresence initial={false}>
            {draft && <m.span key="reset" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><Btn onClick={() => setDraft(null)} data-ro-reset>Discard changes</Btn></m.span>}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
