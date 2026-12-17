// First jobs tab: each tech's first job on a first-job day (default: today in the morning, tomorrow from noon, moved
// on to the next first-job day). Where it comes from (ServiceMinder, from the Durham or the Cary account; an uploaded
// CSV; a manager's override), the address, and whether the map found it. Edit sets or clears an override; Fix location
// types a latitude and longitude for an address the map couldn't find. Upload schedule reads a CSV of the day's jobs,
// shows each row and its problem, and saves the first job per tech. Saves ask hub-geocode to place new addresses.
import React, { useEffect, useRef, useState } from 'react';
import { snack } from '../home/data/legacy.js';
import { useResource } from '../home/data/resource.js';
import { Alert, Arrive, Av, Btn, Empty, Failed, Field, Icon, Skeleton, StepNav, TaskSheet, Tag, useLast } from './ui.jsx';
import { DAYS, GEO, REASONS, SRC, addDays, api, changed, clock, dayName, dow, errText, flagged, jobsRes, nextJobDay, nyToday, plural, save } from './data.js';

let lastDay = null;

export function FirstJobs({ settings }) {
  const [day, setDayState] = useState(lastDay);
  const jobs = useResource(jobsRes(day));
  const [edit, setEdit] = useState(null), [fix, setFix] = useState(null), [prev, setPrev] = useState(null);
  const file = useRef(null);
  const d = jobs.data;
  const setDay = v => { lastDay = v; setDayState(v); };
  const cur = day || (d && d.day);
  const today = (d && d.today) || nyToday();
  const tag = k => (k === today ? 'Today, ' : k === addDays(today, 1) ? 'Tomorrow, ' : '');

  async function upload(f) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { snack('That file is too big (2 MB at most).', { kind: 'error' }); return; }
    let text; try { text = await f.text(); } catch (e) { snack('Couldn’t read that file.', { kind: 'error' }); return; }
    let a; try { a = await api(); } catch (e) { snack('Couldn’t check the file. ' + errText(e), { kind: 'error' }); return; }
    const parsed = a.csvRows(text, cur || nyToday());
    if (parsed.error) { snack(parsed.error, { kind: 'error' }); return; }
    const r = await save('importJobs', parsed.rows, false);
    if (r.error) { snack('Couldn’t check the file. ' + errText(r.error), { kind: 'error' }); return; }
    setPrev({ input: parsed.rows, res: r.data || {} });
  }

  const nav = (
    <StepNav what="Day" label={cur ? tag(cur) + dayName(cur) : 'Loading…'} onStep={n => setDay(addDays(cur || nyToday(), n))}>
      <Btn icon="document" onClick={() => file.current && file.current.click()} data-ro-upload>Upload schedule</Btn>
      <input ref={file} type="file" accept=".csv,text/csv,text/plain" hidden data-ro-fjfile onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; upload(f); }} />
    </StepNav>
  );
  const sheets = <>
    <EditJob p={edit} day={d && d.day} onClose={() => setEdit(null)} />
    <FixLocation p={fix} onClose={() => setFix(null)} />
    <Preview prev={prev} day={cur} onClose={() => setPrev(null)} onSavedDay={k => setDay(k)} />
  </>;
  if (!d) return <>{nav}{jobs.error ? <Failed what="first jobs" onRetry={jobs.reload} /> : <Skeleton />}{sheets}</>;

  const hint = <p className="ro-hint">Where each tech checks in on {DAYS[dow(d.day)]}: a manual override first, then the uploaded schedule, then ServiceMinder (Durham and Cary). {d.day === d.today && d.now_local && d.now_local.slice(11) >= '07:00' ? 'ServiceMinder’s answer is frozen at 7:00 AM; overrides and uploads still apply.' : 'ServiceMinder’s answer is frozen at 7:00 AM that day.'}</p>;
  if (d.report_to !== 'first_job') {
    return <>{nav}<Empty title={DAYS[dow(d.day)] + (d.report_to === 'office' ? ' is an office day' : ' has no check-in')}
      action={<Btn icon="chevron-right" onClick={() => setDay(nextJobDay(addDays(d.day, 1), settings))} data-ro-fjnext>Next first-job day</Btn>}>First jobs only count on first-job days.</Empty>{sheets}</>;
  }
  const people = d.people || [];
  const withJob = people.filter(p => p.job && p.reason !== 'time_off' && p.reason !== 'holiday');
  const without = people.filter(p => withJob.indexOf(p) < 0);
  const bad = withJob.filter(p => flagged(p.job)).length;
  return (
    <>
      {nav}{hint}
      {bad > 0 && <Alert tone="warn" data-ro-fjflag>{plural(bad, 'address', 'addresses')} couldn’t be found on the map. Fix the location so the check-in can be measured; until then it is saved for review.</Alert>}
      {withJob.length ? (
        <ul className="ro-list" aria-label="First jobs">
          {withJob.map((p, i) => {
            const j = p.job || {}, g = GEO[j.geo_status] || GEO.pending, src = j.source || 'serviceminder';
            const meta = [j.start ? 'Job at ' + clock(j.start) : '', j.frozen_at ? 'As of 7:00 AM' : '', p.reason === 'target_unknown' ? 'Check-in saved for review until fixed' : ''].filter(Boolean).join(' · ');
            return (
              <Arrive key={p.staff_id} i={i} className={'ro-pc ro-fj' + (flagged(j) ? ' is-flag' : '')} data-ro-fj={p.staff_id} data-ro-src={src} data-ro-geo={j.geo_status || ''}>
                <Av name={p.name} />
                <div className="ro-pm">
                  <div className="ro-pn"><b>{p.name}</b><span className={'ro-src is-' + src}>{SRC[src] || src}</span></div>
                  <p className="ro-pl ro-addr"><Icon name="map-point" size={15} /><span>{j.address || 'No address'}</span></p>
                  {meta && <p className="ro-pl">{meta}</p>}
                </div>
                <Tag tone={g[0]}>{g[1]}</Tag>
                <div className="ro-acts-row">
                  {flagged(j) && <Btn kind="text" onClick={() => setFix(p)} data-ro-fjfix={p.staff_id}>Fix location</Btn>}
                  <Btn kind="text" icon="edit" onClick={() => setEdit(p)} data-ro-fjedit={p.staff_id}>Edit</Btn>
                </div>
              </Arrive>
            );
          })}
        </ul>
      ) : <Empty title="No first jobs yet">They come from ServiceMinder, or upload the schedule, or set one for a tech below.</Empty>}
      {without.length > 0 && <>
        <h2 className="ro-sec">No first job</h2>
        <ul className="ro-off" aria-label="No first job">
          {without.map((p, i) => (
            <Arrive key={p.staff_id} i={i} data-ro-fj={p.staff_id}>
              <Av name={p.name} off /><span><b>{p.name}</b><small>{REASONS[p.reason] || (p.job ? '' : 'No first job this day')}</small></span>
              {p.reason !== 'time_off' && p.reason !== 'holiday' && <Btn kind="text" onClick={() => setEdit(p)} data-ro-fjedit={p.staff_id}>Set</Btn>}
            </Arrive>
          ))}
        </ul>
      </>}
      {sheets}
    </>
  );
}

function after(geo) { (geo ? save('geocodeNow') : Promise.resolve()).then(changed, changed); }

function EditJob({ p: open, day, onClose }) {
  const p = useLast(open);
  const [addr, setAddr] = useState(''), [start, setStart] = useState('');
  useEffect(() => { if (open) { setAddr((open.manual && open.manual.address) || ''); setStart((open.manual && open.manual.start) || ''); } }, [open]);
  const m = p && p.manual;
  async function send(a) {
    const r = await save('setFirstJob', p.staff_id, day, a, start);
    if (r.error) { snack('Couldn’t save. ' + errText(r.error), { kind: 'error' }); return false; }
    snack(a ? 'First job saved' : 'Override cleared'); after(!!a); return true;
  }
  const actions = [];
  if (m) actions.push({ label: 'Clear override', kind: 'danger', run: () => send('') });
  actions.push({ label: 'Save', run: () => { const a = addr.trim(); if (a.length < 3) { snack('Add the street address.', { kind: 'error' }); return false; } return send(a); } });
  const src = (label, a) => a ? <p className="ro-said"><b>{label}:</b> {a.address}{a.start ? ' · ' + clock(a.start) : ''}</p> : null;
  return (
    <TaskSheet open={!!open} title={m ? 'Edit first job' : 'Set first job'} onClose={onClose} actions={actions}>
      {p && day && <>
        <p className="ro-hint">{p.name}’s first job on {dayName(day, true)}. An address set here wins over the uploaded schedule and ServiceMinder.</p>
        {src('ServiceMinder', p.sm)}{src('Uploaded schedule', p.csv)}
        <Field id="ro-fj-addr" label="Address" hint="Street, city and ZIP"><input id="ro-fj-addr" type="text" autoComplete="off" value={addr} onChange={e => setAddr(e.target.value)} data-rc-autofocus /></Field>
        <Field id="ro-fj-start" label="Job start time (optional)"><input id="ro-fj-start" type="time" value={start} onChange={e => setStart(e.target.value)} /></Field>
      </>}
    </TaskSheet>
  );
}

function FixLocation({ p: open, onClose }) {
  const p = useLast(open);
  const [lat, setLat] = useState(''), [lng, setLng] = useState('');
  useEffect(() => { if (open) { setLat(''); setLng(''); } }, [open]);
  const addr = p && p.job ? p.job.address : '';
  async function send(la, ln) {
    const r = await save('setLocation', addr, la, ln);
    if (r.error) { snack('Couldn’t save. ' + errText(r.error), { kind: 'error' }); return false; }
    if (la == null) { snack('Trying the map again'); after(true); } else { snack('Location saved'); after(false); }
    return true;
  }
  return (
    <TaskSheet open={!!open} title="Fix location" onClose={onClose} actions={[
      { label: 'Try the map again', kind: 'ghost', run: () => send(null, null) },
      { label: 'Save location', run: () => {
        if (lat === '' || lng === '' || !isFinite(lat) || !isFinite(lng) || Math.abs(+lat) > 90 || Math.abs(+lng) > 180) { snack('Latitude must be between -90 and 90 and longitude between -180 and 180.', { kind: 'error' }); return false; }
        return send(+lat, +lng);
      } }]}>
      <p className="ro-pl ro-addr"><Icon name="map-point" size={16} /><span>{addr}</span></p>
      <p className="ro-hint">The map couldn’t find this address. Type its latitude and longitude (in a map app, press and hold the spot to see them), or check the address and try the map again.</p>
      <div className="ro-row2">
        <Field id="ro-fx-lat" label="Latitude"><input id="ro-fx-lat" type="number" step="any" inputMode="decimal" value={lat} onChange={e => setLat(e.target.value)} data-rc-autofocus /></Field>
        <Field id="ro-fx-lng" label="Longitude"><input id="ro-fx-lng" type="number" step="any" inputMode="decimal" value={lng} onChange={e => setLng(e.target.value)} /></Field>
      </div>
    </TaskSheet>
  );
}

function Preview({ prev: open, onClose, onSavedDay, day }) {
  const prev = useLast(open);
  const rows = (prev && prev.res.rows) || [], firsts = rows.filter(x => x.first), errs = rows.filter(x => x.error);
  const later = rows.length - firsts.length - errs.length;
  const days = []; firsts.forEach(x => { if (days.indexOf(x.day) < 0) days.push(x.day); }); days.sort();
  const actions = firsts.length ? [{ label: 'Save ' + firsts.length + ' first ' + (firsts.length === 1 ? 'job' : 'jobs'), run: async () => {
    const r = await save('importJobs', prev.input, true);
    if (r.error) { snack('Couldn’t save. ' + errText(r.error), { kind: 'error' }); return false; }
    const n = +(r.data && r.data.saved) || 0;
    snack('Saved ' + n + ' first ' + (n === 1 ? 'job' : 'jobs'));
    if (days.length && days.indexOf(day) < 0) onSavedDay(days[0]);
    after(true); return true;
  } }] : [];
  return (
    <TaskSheet open={!!open} title="Check the schedule" onClose={onClose} wide actions={actions}>
      {prev && <>
        <p className="ro-prevsum" data-ro-prevsum>{plural(rows.length, 'row')} · {plural(firsts.length, 'first job')}{later ? ' · ' + plural(later, 'later job') : ''}{errs.length ? ' · ' + plural(errs.length, 'problem') : ''}</p>
        {errs.length > 0 && <Alert tone="warn">Rows with a problem won’t be saved. Fix them in the file and upload it again, or save the rest.</Alert>}
        {days.length > 0 && <p className="ro-hint">Saving replaces the uploaded schedule for {days.map(k => dayName(k)).join(', ')}. Manual overrides stay.</p>}
        <ul className="ro-prev">
          {rows.slice(0, 300).map(x => (
            <li key={x.line} className={x.error ? 'is-bad' : x.first ? 'is-first' : ''} data-ro-prevrow={x.line}>
              <span className="ro-prevn">{x.line}</span>
              <div><b>{x.name || x.who || 'No tech'}</b><small>{[x.day ? dayName(x.day) : '', x.start ? clock(x.start) : '', x.address].filter(Boolean).join(' · ')}</small>
                {x.error ? <Tag tone="bad">{x.error}</Tag> : x.first ? <Tag tone="ok">First job</Tag> : <Tag>Later job</Tag>}</div>
            </li>
          ))}
        </ul>
        {rows.length > 300 && <p className="ro-hint">Showing the first 300 rows.</p>}
      </>}
    </TaskSheet>
  );
}
