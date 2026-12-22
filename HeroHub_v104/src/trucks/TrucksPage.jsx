// The Trucks page (Operations > Trucks) in React. Managers inspect each truck once a week, due Monday; anything that
// fails a check becomes a repair, and a failed must-pass check takes the truck out of service.
//
// Straight on the page, no tiles, and as wide as the window. A toolbar with this week's count; the garage (one truck
// at a time, computers only, optional); Needs attention from every truck; the board, one row per truck; and the picked
// truck's repairs, maintenance and inspections beside it (a sheet when the window is narrow). The inspection form, a past
// inspection and the full history open in a sheet. Phones get the blue page header (window.hqHero) and the board.
//
// No idle or looping animation and no blur. Motion only marks something that happened (a truck picked, a sheet).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { HeroFrom } from '../chrome/PageHero.jsx';
import { useAuth } from '../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../home/data/resource.js';
import { Dialogs, openDialog } from './Dialogs.jsx';
import { snack } from '../home/data/legacy.js';
import { HaloToggleGroup, Icon } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { bridge } from './bridge.js';
import { Sheet } from '../checks/Sheet.jsx';
import { KIT } from '../lib/motion-kit.jsx';
import { Garage } from './Garage.jsx';
import { Attention, Board, at, draftOf } from './Board.jsx';
import { Details } from './Details.jsx';
import { ITEMS, attention, badValue, colOf, isBlank, isLower, saveField, truckModel } from './board.js';
import { History } from './History.jsx';
import { View } from './View.jsx';
import { InspectForm, pickTruck } from './InspectForm.jsx';
import { F, R, MT, trucksRes, useLegacyVersion, norm, tag, weekRows, weekSummary, miles, say } from './data.js';

// Computers show the garage over the board, or the board alone, kept on this device. Phones always get the board.
const VIEW = 'hq-trucks-view';
const VIEWS = [{ id: 'garage', label: 'Garage' }, { id: 'board', label: 'Board' }];
function readView() { try { return /^(board|list)$/.test(localStorage.getItem(VIEW) || '') ? 'board' : 'garage'; } catch (e) { return 'garage'; } }
const DOCK = 1240;                                // the page is this wide: details sit beside the board
// What was open, kept while the app is: coming back to the page, or a redraw, does not lose a half-typed board.
const kept = { uid: '', sel: '', open: null, draft: null, orig: null };

function useStaff(on) {
  const [rows, setRows] = useState(() => window.fieldStaffCache || null);
  useEffect(() => {
    if (!on || rows || typeof window.fieldStaffList !== 'function') return;
    let live = true;
    window.fieldStaffList().then(r => { if (live) setRows(r || []); }).catch(() => {});
    return () => { live = false; };
  }, [on]);
  return rows || [];
}

export function TrucksPage() {
  const { user, isManager: mgr, isAdmin: admin } = useAuth();
  const uid = (user && user.uid) || '';
  const phone = useMedia('(max-width: 1023px)');
  const state = useResource(uid ? trucksRes : null);
  const ver = useLegacyVersion();
  const staff = useStaff(mgr && !!uid);
  const [form, setForm] = useState(null);           // null closed, { truck } open
  const [view, setView] = useState(null);           // inspection id
  const [filter, setFilter] = useState('');         // history filter
  const [hist, setHist] = useState(null);           // the history sheet: null closed, { truck } open ('' = every truck)
  if (kept.uid !== uid) Object.assign(kept, { uid, sel: '', open: null, draft: null, orig: null });
  const [sel, setSel] = useState(kept.sel);         // the picked truck, on the board and in the garage
  const [open, setOpen] = useState(kept.open);      // its details: true, false, or null (open only where they sit beside)
  const [draft, setDraft] = useState(kept.draft);   // "Edit trucks": every figure as typed, or null
  const [cell, setCell] = useState(null);           // a blank being filled in: { truck, k, where: 'row' | 'panel' }
  const [saving, setSaving] = useState(false), [edErr, setEdErr] = useState('');
  kept.sel = sel; kept.open = open; kept.draft = draft;
  const box = useRef(null), [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const read = () => { const w = el.getBoundingClientRect().width; if (!w) return; const v = w >= DOCK; setWide(v); if (!v) setOpen(o => (o && wideRef.current ? null : o)); wideRef.current = v; };
    read();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wideRef = useRef(false);
  const [gview, setGview] = useState(readView);
  const pickView = v => { setGview(v); try { localStorage.setItem(VIEW, v); } catch (e) { /* this visit only */ } };
  const garage = !phone && gview === 'garage';
  const me = useMemo(() => ({ uid, username: (user && user.username) || '' }), [uid, user]);

  const who = useRef(uid);
  useEffect(() => { if (who.current !== uid) { who.current = uid; setForm(null); setView(null); setFilter(''); setHist(null); setSel(''); setOpen(null); setDraft(null); setCell(null); } }, [uid]);

  const data = state.data;
  const insp = (data && data.insp) || [];
  const pw = (data && data.pw) || [];
  const ready = data !== undefined && !!F();
  // The repairs and maintenance dialogs read the inspections through this (they used to come from js/field-inspect.js).
  const inspRef = useRef(insp); inspRef.current = insp;
  useEffect(() => { window.fiInspections = () => inspRef.current; }, []);

  const derived = useMemo(() => {
    if (!ready) return null;
    const f = F(), list = f.trucks(insp), states = {};
    list.forEach(d => { states[norm(d.name)] = f.state(d.name, pw, insp); });
    const wks = weekRows(list, insp, pw), sum = weekSummary(wks, list.length);
    const oos = list.filter(d => { const s = states[norm(d.name)]; return s.oos || s.inactive; }).length;
    let repairs = [];
    try {
      const all = R() ? R().openItems(insp) : [], mine = mgr ? null : (R().myTrucks(pw) || []);
      repairs = all.filter(r => mgr || mine.indexOf(tag(r.truck)) >= 0);
    } catch (e) { repairs = []; }
    const repairsBy = {};
    try { (R() ? R().openItems(insp) : []).forEach(r => { (repairsBy[norm(r.truck)] = repairsBy[norm(r.truck)] || []).push(r); }); } catch (e) { /* no repairs module */ }
    const models = list.map(x => truckModel(x, states[norm(x.name)], wks[norm(x.name)], repairsBy[norm(x.name)] || [], repairs.filter(r => tag(r.truck) === tag(x.name)), insp));
    return { list, states, wks, sum, oos, repairs, repairsBy, models, need: attention(models), blank: isBlank(models) };
  }, [ready, insp, pw, ver, mgr]);

  // ---------- actions ----------
  // The truck picked for you: your own, else the first one that needs something, else the first.
  const models = derived ? derived.models : [];
  const modelsRef = useRef(models); modelsRef.current = models;
  let myTruck = ''; try { const t = typeof window.hhMyTruck === 'function' ? window.hhMyTruck() : null; myTruck = t && t.assigned ? t.truck : ''; } catch (e) { myTruck = ''; }
  const cur = models.find(x => x.name === sel) || (myTruck && models.find(x => tag(x.name) === tag(myTruck))) || models.find(x => x.status.tone === 'bad') || models.find(x => x.status.tone === 'warn') || models[0] || null;
  const ed = !!draft, docked = wide && !ed && open !== false, sheet = !wide && !ed && open === true;
  const jump = go => setTimeout(() => { const el = document.getElementById('tb-d-' + go); if (el && el.scrollIntoView) el.scrollIntoView({ block: wide ? 'nearest' : 'start' }); }, wide ? 60 : 120);
  function show(t, go) { if (t) setSel(t); setDraft(null); setCell(null); setOpen(true); if (go) jump(go); }
  function pick(t, toggle) { if (toggle && cur && t === cur.name && (docked || sheet)) { setSel(t); setOpen(false); } else show(t); }
  function inspect(t) { setView(null); if (!wide) setOpen(null); setForm({ truck: t || (derived ? pickTruck(derived.list, derived.states, derived.wks, pw, me) : '') }); }
  const firstOn = go => { const x = derived && derived.need.find(n => n.go === go); return x ? x.truck : ''; };
  function openRepairs(t) { show(t || firstOn('rep'), 'rep'); }
  function openMaint(t) { show(t || firstOn('mt'), 'mt'); }
  function openHistory(f, t) { setFilter(f || ''); setHist({ truck: t || '' }); }

  // ---------- filling in the board ----------
  const undo = list => ({ action: 'Undo', ms: 8000, onAction: async () => {
    try { await MT().undo(list.filter(x => x.saved)); const f = list.find(x => x.fleet); if (f) await F().saveFleet(f.fleet); changed(); snack('Put back'); }
    catch (e) { snack('Couldn’t undo. Check your signal.', { kind: 'error' }); }
  } });
  const askLower = text => (window.hqConfirm ? window.hqConfirm(text, { ok: 'Save anyway' }) : Promise.resolve(true));
  function add(t, k) { setCell({ truck: t, k, where: sheet || (docked && document.activeElement && document.activeElement.closest('.tb-d')) ? 'panel' : 'row' }); }
  async function saveCell(x, k, v) {
    const res = await saveField(x, k, v, insp);
    setCell(null); changed();
    snack(x.name + ' ' + colOf(k).label.toLowerCase() + ' saved', undo([res]));
    return true;
  }
  // The truck list changed while the board is being edited: new trucks get blank fields, typed figures stay.
  function refit() { setTimeout(() => setDraft(v => { if (!v) return v; const next = draftOf(modelsRef.current); kept.orig = Object.assign({}, next, kept.orig); return Object.assign({}, next, v); }), 0); }
  function edit() { const o = draftOf(models); kept.orig = o; setCell(null); setEdErr(''); setDraft(o); setTimeout(() => { const el = document.querySelector('#hq-trucks-root [data-tb-f$="|mi"]'); if (el) { el.focus({ preventScroll: true }); el.closest('table').scrollIntoView({ block: 'nearest' }); } }, 60); }
  async function saveAll() {
    if (saving) return;
    const was = kept.orig || {}, list = [];
    models.forEach(x => ['mi'].concat(ITEMS.map(c => c.k)).forEach(k => { const key = at(x, k), v = draft[key]; if (v !== undefined && String(v).trim() !== String(was[key] || '')) list.push({ x, k, key, v }); }));
    const names = admin ? models.filter(x => ['model', 'plate'].some(k => String(draft[at(x, k)] || '').trim() !== String(was[at(x, k)] || ''))) : [];
    if (!list.length && !names.length) { setDraft(null); return; }
    const bad = list.map(c => badValue(c.x, c.k, c.v)).find(Boolean);
    if (bad) { setEdErr(bad); return; }
    const low = list.filter(c => isLower(c.x, c.k, c.v));
    if (low.length && !await askLower(low.map(c => c.x.name + ' was at ' + miles(c.x.cur.miles) + ' mi, and you typed ' + c.v + '.').join(' ') + ' Save the lower mileage?')) return;
    setSaving(true); setEdErr('');
    const done = [];
    try {
      if (names.length) {
        const before = F().trucks(insp);
        await F().saveFleet(before.map(t => { const x = names.find(n => n.name === t.name); return x ? Object.assign({}, t, { model: String(draft[at(x, 'model')] || '').trim(), plate: String(draft[at(x, 'plate')] || '').trim() }) : t; }));
        done.push({ fleet: before });
        names.forEach(x => { was[at(x, 'model')] = draft[at(x, 'model')]; was[at(x, 'plate')] = draft[at(x, 'plate')]; });
      }
      for (const c of list) { done.push(await saveField(c.x, c.k, c.v, insp)); was[c.key] = c.v; }
      setDraft(null);
      const n = new Set(list.map(c => c.x.name).concat(names.map(x => x.name))).size;
      snack(n === 1 ? (list[0] ? list[0].x.name : names[0].name) + ' saved' : n + ' trucks saved', undo(done.slice().reverse()));
    } catch (e) { setEdErr((e && e.plain ? e.message : 'Couldn’t save everything. Check your signal and press Save again.')); }
    setSaving(false); changed();
  }
  // The save (truckResolveData in js/app.js) finds the inspection in truckRows; it also closes the repairs that came from it.
  function resolve(id) {
    setView(null);
    try { if (!(window.truckRows || []).some(r => String(r.id) === String(id))) window.truckRows = insp.slice(); } catch (e) { /* not there */ }
    openDialog('resolve', { id });
  }
  // After any dialog saves: read again, and let Home and the menu counts catch up.
  function changed() {
    say({});
    reload(trucksRes);
    try { if (window.hqShell && window.hqShell.refreshHome) window.hqShell.refreshHome(); } catch (e) { /* Home catches up */ }
  }
  function saved(rec) {
    setForm(null);
    mutate(trucksRes, d => Object.assign({}, d, { insp: [rec].concat((d.insp || []).filter(x => x.id !== rec.id)) }));
    try { window.truckRows = [rec].concat((window.truckRows || []).filter(x => x.id !== rec.id)); } catch (e) { /* not there */ }
    say({ saved: rec.id });
    try { if (window.hqShell && window.hqShell.refreshHome) window.hqShell.refreshHome(); } catch (e) { /* Home catches up */ }
    setTimeout(() => reload(trucksRes), 400);
  }

  // Outside asks: the menu, notifications, Team admin, Home, the phone + button.
  useEffect(() => {
    bridge.attach({
      inspect, view: id => setView(id), review: resolve, repairs: openRepairs, maint: openMaint, history: openHistory,
      repair: id => openDialog('repair', { id })
    });
  });
  useEffect(() => { if (ready) bridge.ready(); }, [ready]);
  useEffect(() => () => bridge.detach(), []);

  const isMe = r => (r.staff_id && r.staff_id === uid) || (!!r.employee && norm(r.employee) === norm(me.username));
  const x = view ? insp.find(r => String(r.id) === String(view)) || null : null;
  const failed = !ready && state.error;
  const d = derived;
  const details = heading => (
    <Details m={cur} insp={insp} mgr={mgr} me={isMe} heading={heading} cell={cell && cell.where === 'panel' ? cell : null} onAdd={add} onSave={saveCell} onCancelAdd={() => setCell(null)}
      onClose={() => setOpen(false)} onInspect={inspect} onReview={resolve} onView={id => setView(id)} onHistory={t => openHistory('', t)} />
  );
  return (
    <div ref={box} className={'rh rk' + (mgr ? ' is-mgr' : ' is-tech')} data-no-tc data-rk-page>
      {phone && <PhoneHero d={d} failed={failed} />}
      <header className="rk-top">
        <h1 className="rk-title">Trucks</h1>
        <div className="rk-tools">
          {d && phone ? null : d ? (
            <p className="rk-sum">
              <span><b>{d.sum.done >= d.sum.need && d.sum.need ? 'All ' + d.sum.need : d.sum.done + ' of ' + d.sum.need}</b> inspected this week</span>
              <span className="rk-sum-d">Due Monday</span>
              {d.oos > 0 && <span className="rk-bad-t">{d.oos} out of service</span>}
            </p>
          ) : <p className="rk-sum">{failed ? 'Couldn’t load the fleet. Check your signal.' : 'Loading the fleet…'}</p>}
          <span className="rk-gap" />
          {!phone && d && d.list.length > 0 && <HaloToggleGroup id="rk-v" label="Show the fleet as" value={gview} onChange={pickView} options={VIEWS} />}
          {d && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openHistory('')} data-tb-history><Icon name="history" size={15} /><span>History</span></button>}
          {mgr && d && d.list.length > 0 && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => (ed ? setDraft(null) : edit())} data-rk-edit-fleet><Icon name={ed ? 'x' : 'edit'} size={15} /><span>{ed ? 'Stop editing' : 'Edit trucks'}</span></button>}
          {admin && d && !d.list.length && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('fleet')}><Icon name="plus" size={15} /><span>Add trucks</span></button>}
          <button type="button" className="rh-btn is-primary" onClick={() => inspect('')} disabled={!d}><Icon name="plus" size={15} /><span>New inspection</span></button>
        </div>
      </header>

      {!d ? (
        <div className="rk-state" aria-busy={!failed}>
          {failed ? <div className="rk-empty"><Icon name="truck" size={24} /><b>Couldn’t load the fleet</b><small>Check your signal and try again.</small>
            <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => reload(trucksRes)}><span>Try again</span></button></div>
            : <div className="rh-loading" aria-label="Loading the fleet"><span style={{ width: '70%' }} /><span style={{ width: '85%' }} /><span style={{ width: '55%' }} /></div>}
        </div>
      ) : <>
        {garage && (
          <Garage list={d.list} states={d.states} wks={d.wks} repairsBy={d.repairsBy} insp={insp} mgr={mgr} admin={admin} me={isMe} sel={cur ? cur.name : ''}
            onPick={t => { setSel(t); setCell(null); if (wide) setOpen(true); }}
            onInspect={inspect} onView={id => setView(id)} onReview={resolve} onRepairs={openRepairs} onMaint={openMaint} onEdit={() => openDialog('fleet')} />
        )}
        <Attention list={d.need} blank={d.blank} mgr={mgr} count={d.list.length} few={phone} editing={ed} onOpen={show} onSetup={edit} />
        <div className={'tb-split' + (docked && cur ? ' is-open' : '')}>
          <div>
            <Board models={models} sel={cur && (docked || sheet || garage) ? cur.name : ''} mgr={mgr} admin={admin} cell={cell} draft={draft} onDraft={v => { setDraft(v); setEdErr(''); }}
              onPick={pick} onAdd={add} onSave={saveCell} onCancelAdd={() => setCell(null)} onInspect={inspect} />
            {ed && (
              <div className="tb-edbar">
                {edErr ? <p className="is-bad" role="alert">{edErr}</p> : <p>Fill in what you know and leave the rest. Tab moves across the row.</p>}
                {admin && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('fleet')} data-tb-fleet><span>Add or remove trucks</span></button>}
                <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => setDraft(null)} disabled={saving}><span>Cancel</span></button>
                <button type="button" className="rh-btn is-primary" onClick={saveAll} disabled={saving} data-tb-save><span>{saving ? 'Saving…' : 'Save all trucks'}</span></button>
              </div>
            )}
          </div>
          {docked && cur && (
            <aside className="tb-side" aria-label={cur.name + ' details'}>
              <m.div key={cur.name} initial={KIT.page.initial} animate={KIT.page.animate}>{details(true)}</m.div>
            </aside>
          )}
        </div>
      </>}

      <Sheet open={sheet && !!cur} title={cur ? cur.name : ''} onClose={() => setOpen(null)} className="rk-layer" wide>
        {cur && <div className="rk">{details(false)}</div>}
      </Sheet>
      <Sheet open={!!hist} title={hist && hist.truck ? hist.truck + ' inspections' : 'Inspection history'} onClose={() => setHist(null)} className="rk-layer tb-hist" wide>
        <div className="rk rk-histbox"><div data-rk-sec="hist"><History insp={insp} truck={hist ? hist.truck : ''} onAll={() => setHist({ truck: '' })} filter={filter} onFilter={setFilter} mgr={mgr} onView={id => setView(id)} onResolve={resolve} /></div></div>
      </Sheet>
      <InspectForm open={!!form} start={form ? form.truck : ''} list={d ? d.list : []} states={d ? d.states : {}} pw={pw} insp={insp}
        mgr={mgr} admin={admin} me={me} staff={staff} onClose={() => setForm(null)} onSaved={saved} snack={snack} />
      <View x={x} mgr={mgr} onClose={() => setView(null)} onResolve={resolve} />
      <Dialogs insp={insp} mgr={mgr} me={{ uid, username: me.username, role: (user && user.role) || '' }} staff={staff} snack={snack} onDone={() => { changed(); if (draft) refit(); }} />
    </div>
  );
}

// Phones: the blue page header every phone page opens on (js/page-hero.js), with this week's count.
function PhoneHero({ d, failed }) {
  let o;
  if (failed) o = { icon: 'pickup', title: 'Trucks', sub: 'Not loaded', cls: 'gx-hero fi-hero', body: '<div class="pgh-big">Couldn’t load</div>' };
  else if (!d) o = { icon: 'pickup', title: 'Trucks', sub: 'Due Monday', cls: 'gx-hero fi-hero', body: '<p class="pgh-sub" role="status">Loading the fleet…</p>' };
  else if (!d.list.length) o = { icon: 'pickup', title: 'Trucks', sub: 'Due Monday', cls: 'gx-hero fi-hero', body: '<div class="pgh-big">No trucks yet</div>' };
  else {
    const { done, need } = d.sum, togo = Math.max(0, need - done), pct = need ? Math.round(done / need * 100) : 0, chips = [];
    if (done) chips.push('<span class="pgh-chip"><i class="fi-hd is-done"></i>' + done + ' done</span>');
    if (togo) chips.push('<span class="pgh-chip"><i class="fi-hd is-togo"></i>' + togo + ' to go</span>');
    if (d.oos) chips.push('<span class="pgh-chip red">' + d.oos + ' out of service</span>');
    o = { icon: 'pickup', title: 'Trucks', sub: 'Due Monday', cls: 'gx-hero fi-hero',
      body: '<div class="fi-hfoot"><div class="pgh-big"><span>' + done + '</span><u>of ' + need + ' inspected</u></div>' +
        '<div class="fi-htrack" role="progressbar" aria-label="Inspected this week" aria-valuemin="0" aria-valuemax="' + need + '" aria-valuenow="' + done + '"><i style="width:' + pct + '%"></i></div>' +
        '<div class="pgh-chips fi-hchips">' + chips.join('') + '</div></div>' };
  }
  return <HeroFrom o={o} className="rk-hero" />;
}
