// Test mode tab (admins): try the check-in with a fake date, time and place, on this device only, for this admin only
// (js/ontime-checkin.js reads the setting). Test check-ins are marked Test, hidden from Today unless Show test
// check-ins is on, and never counted. Also: the admin's test first job (Tue/Thu in test mode check in there), Clear my
// test check-ins, and Run no check-in check (hub_ontime_test_autocheck) for the fake date and time.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { snack } from '../home/data/legacy.js';
import { reload, useResource } from '../home/data/resource.js';
import { Alert, Btn, Choice, Confirm, Field, Icon, Skeleton, Switch, Tag } from './ui.jsx';
import { GEO, PRESETS, RESULT, changed, clock, errText, presetLoc, save, saveTest, showTest, testCfg, testDefaults, testJobRes } from './data.js';

function sayAuto(r) {
  const due = r.due_at ? clock(String(r.due_at).slice(11, 16)) : '';
  if (r.state === 'marked') return 'Marked your test day No check-in (due at ' + due + '). Try the check-in now to see a late check-in replace it.';
  if (r.state === 'not_yet') return 'Not yet. Your test day would be marked No check-in at ' + due + '. Set a later fake time and run it again.';
  if (r.state === 'already') return 'Your test day already has a result: ' + (RESULT[r.counted && r.counted.result] || 'recorded') + '. Clear my test check-ins to start over.';
  const why = { no_test_job: 'it is a first-job day and you have no test first job', day_off: 'that day has no check-in', holiday: 'that day is a company holiday', time_off: 'you have approved time off that day' }[r.reason] || 'nothing is expected that day';
  return 'Nothing to mark: ' + why + '.';
}

export function TestMode({ settings, onBoardTest }) {
  const tjr = useResource(testJobRes());
  const tj = tjr.data === undefined ? undefined : tjr.data || null;
  const [cfg, setCfg] = useState(() => Object.assign(testDefaults(), testCfg()));
  const [auto, setAuto] = useState(null);
  const [ask, setAsk] = useState(null);
  const s = settings || {};
  const set = patch => { setAuto(null); setCfg(saveTest(patch, s, tj)); };
  // A test first job that arrives later moves the "At the first job" places onto it.
  useEffect(() => { if (tj !== undefined && (cfg.preset === 'job' || cfg.preset === 'jobaway')) setCfg(saveTest({}, s, tj)); }, [tj && tj.lat, tj && tj.lng]);

  const loc = cfg.preset !== 'custom' ? presetLoc(cfg.preset, s, tj) : null;
  const shown = loc ? Object.assign({}, cfg, { lat: loc.lat, lng: loc.lng, acc: loc.acc }) : cfg;

  async function runAuto() {
    if (!cfg.date || !cfg.time) { snack('Pick a fake date and time first.', { kind: 'error' }); return; }
    const r = await save('autoCheck', cfg.date + 'T' + cfg.time + ':00');
    if (r.error) { snack('Couldn’t run it. ' + errText(r.error), { kind: 'error' }); return; }
    const d = r.data || {};
    setAuto({ state: d.state || '', text: sayAuto(d) });
    snack(d.state === 'marked' ? 'Test day marked No check-in' : d.state === 'not_yet' ? 'Not due yet' : 'Nothing marked');
    if (d.state === 'marked') changed();
  }
  function clearAsk() {
    setAuto(null);
    setAsk({ title: 'Clear my test check-ins?', ok: 'Clear', danger: true, text: 'Delete every test check-in you made, on every day? Real check-ins stay.', run: async () => {
      const r = await save('clearMyTests');
      if (r.error) { snack('Couldn’t clear them. ' + errText(r.error), { kind: 'error' }); return false; }
      const n = +r.data || 0;
      const stale = document.getElementById('ot-today-chip'); if (stale) stale.remove();
      snack(n ? 'Cleared ' + n + ' test check-in' + (n === 1 ? '' : 's') : 'No test check-ins to clear');
      changed(); return true;
    } });
  }
  function tryIt() {
    setCfg(saveTest({ on: true }, s, tj)); snack('Test mode is on');
    if (typeof window.foOpenMyDay === 'function') window.foOpenMyDay('start');
  }
  return (
    <div className={'ro-test' + (cfg.on ? ' is-on' : '')} data-ro-test>
      <section className="ro-group">
        <h2>Test mode</h2>
        <p className="ro-hint">Try the check-in with a fake date, time and place. Only on this device, only for you. Test check-ins are marked Test, hidden from the Today tab unless Show test check-ins is on, and never counted.</p>
        <Switch checked={!!cfg.on} onChange={on => { set({ on }); snack(on ? 'Test mode is on for this device' : 'Test mode is off'); }} data-ro-t="on">Test mode on</Switch>
        <div className="ro-row2 ro-mt">
          <Field id="ro-t-date" label="Fake date"><input id="ro-t-date" type="date" value={cfg.date || ''} onChange={e => set({ date: e.target.value })} data-ro-t="date" /></Field>
          <Field id="ro-t-time" label="Fake time"><input id="ro-t-time" type="time" value={cfg.time || ''} onChange={e => set({ time: e.target.value })} data-ro-t="time" /></Field>
        </div>
        <div className="rc-field ro-mt"><span>Fake location</span><Choice name="preset" label="Fake location" options={PRESETS} value={cfg.preset} onChange={v => set({ preset: v })} /></div>
        <AnimatePresence initial={false} mode="popLayout">
          {cfg.preset === 'custom' ? (
            <m.div key="custom" className="ro-row3 ro-mt" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Field id="ro-t-lat" label="Latitude"><input id="ro-t-lat" type="number" step="any" value={cfg.lat == null ? '' : cfg.lat} onChange={e => set({ lat: e.target.value === '' ? null : +e.target.value })} data-ro-t="lat" /></Field>
              <Field id="ro-t-lng" label="Longitude"><input id="ro-t-lng" type="number" step="any" value={cfg.lng == null ? '' : cfg.lng} onChange={e => set({ lng: e.target.value === '' ? null : +e.target.value })} data-ro-t="lng" /></Field>
              <Field id="ro-t-acc" label="GPS accuracy in meters"><input id="ro-t-acc" type="number" value={cfg.acc == null ? 15 : cfg.acc} onChange={e => set({ acc: e.target.value === '' ? null : +e.target.value })} data-ro-t="acc" /></Field>
            </m.div>
          ) : (
            <m.p key="place" className="ro-hint" data-ro-place initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {shown.lat == null ? 'Set a test first job below to use this place.' : shown.lat + ', ' + shown.lng + ', GPS within ' + shown.acc + ' m'}
            </m.p>
          )}
        </AnimatePresence>
        <TestJob tj={tj} onSaved={() => { if (cfg.preset === 'job' || cfg.preset === 'jobaway') setCfg(saveTest({}, s, tj)); }} />
        <div className="ro-btnrow ro-mt">
          <Btn kind="primary" icon="sunrise" onClick={tryIt} data-ro-try>Try the check-in</Btn>
          <Btn kind="danger-ghost" icon="trash" onClick={clearAsk} data-ro-clear>Clear my test check-ins</Btn>
        </div>
      </section>
      <section className="ro-group" data-ro-autocheck>
        <h2>No check-in check</h2>
        <p className="ro-hint">Every hour the system marks No check-in for each expected tech with nothing recorded an hour after the start time. Run it now for the fake date and time above, on your own test day only. Real check-ins are never touched.</p>
        <div className="ro-btnrow"><Btn icon="clock-hour-4" onClick={runAuto} data-ro-autorun>Run no check-in check</Btn></div>
        <AnimatePresence initial={false}>
          {auto && <m.p key={auto.text} className="ro-said" role="status" data-ro-autores={auto.state} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{auto.text}</m.p>}
        </AnimatePresence>
        {!showTest() && <p className="ro-hint">Turn on Show test check-ins on the Today tab to see test rows there.</p>}
      </section>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

// An admin has no real jobs, so first-job days in test mode check in against this place (stored for this admin).
function TestJob({ tj, onSaved }) {
  const [a, setA] = useState(''), [la, setLa] = useState(''), [ln, setLn] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (tj === undefined) return;
    setA(tj && tj.address !== 'Test job' ? tj.address || '' : '');
    setLa(tj && tj.geo_status === 'manual' && tj.lat != null ? String(tj.lat) : '');
    setLn(tj && tj.geo_status === 'manual' && tj.lng != null ? String(tj.lng) : '');
  }, [tj]);
  async function send(clear) {
    const addr = clear ? '' : a.trim(), lat = clear ? '' : la, lng = clear ? '' : ln;
    if (!clear && !addr && (lat === '' || lng === '')) { snack('Add an address, or a latitude and longitude.', { kind: 'error' }); return; }
    if ((lat === '') !== (lng === '')) { snack('Add both latitude and longitude.', { kind: 'error' }); return; }
    setBusy(true);
    const r = await save('setTestJob', addr, lat === '' ? null : +lat, lng === '' ? null : +lng);
    if (r.error) { setBusy(false); snack('Couldn’t save. ' + errText(r.error), { kind: 'error' }); return; }
    snack(clear ? 'Test first job cleared' : 'Test first job saved');
    if (r.data && r.data.geo_status === 'pending') await save('geocodeNow');
    await reload(testJobRes());
    setBusy(false); onSaved();
  }
  if (tj === undefined) return <div className="ro-tj ro-mt"><h3>Test first job</h3><Skeleton rows={2} /></div>;
  const g = tj ? GEO[tj.geo_status] || GEO.pending : null;
  return (
    <div className="ro-tj ro-mt" data-ro-testjob>
      <h3>Test first job</h3>
      <p className="ro-hint">Tuesdays and Thursdays in test mode check in at this place. Type an address (the map finds it) or a latitude and longitude.</p>
      {tj && <p className="ro-pl ro-addr" data-ro-tjnow><Icon name="map-point" size={16} /><span>{tj.address || 'Test job'}{tj.lat != null ? ' · ' + (+tj.lat).toFixed(5) + ', ' + (+tj.lng).toFixed(5) : ''}</span><Tag tone={g[0]}>{g[1]}</Tag></p>}
      <div className="rc-form">
        <Field id="ro-tj-addr" label="Address"><input id="ro-tj-addr" type="text" autoComplete="off" value={a} onChange={e => setA(e.target.value)} /></Field>
        <div className="ro-row2">
          <Field id="ro-tj-lat" label="Latitude"><input id="ro-tj-lat" type="number" step="any" inputMode="decimal" value={la} onChange={e => setLa(e.target.value)} /></Field>
          <Field id="ro-tj-lng" label="Longitude"><input id="ro-tj-lng" type="number" step="any" inputMode="decimal" value={ln} onChange={e => setLn(e.target.value)} /></Field>
        </div>
      </div>
      <div className="ro-btnrow ro-mt">
        <Btn icon="check" busy={busy} onClick={() => send(false)} data-ro-tjsave>Save test first job</Btn>
        {tj && <Btn kind="text" onClick={() => send(true)} disabled={busy} data-ro-tjclear>Clear</Btn>}
      </div>
    </div>
  );
}
