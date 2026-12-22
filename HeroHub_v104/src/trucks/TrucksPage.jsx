// The Trucks page (Operations > Trucks) in React. Managers inspect each truck once a week, due Monday; anything that
// fails a check becomes a repair, and a failed must-pass check takes the truck out of service.
//
// Laid out like the Checks page: straight on the page, hairlines, no cards inside cards. A toolbar with this week's
// count and New inspection; "Needs a look" (trucks out, open repairs, maintenance due) as plain entries; the fleet
// table; then three sections you can fold: Open repairs, Maintenance, Inspection history. The inspection itself and
// a past inspection open in a sheet. Phones get the blue page header (window.hqHero) and two-line rows.
//
// No idle or looping animation and no blur. Motion only marks something that happened (a row arriving, a sheet).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HeroFrom } from '../chrome/PageHero.jsx';
import { useAuth } from '../shell/AuthContext.jsx';
import { mutate, reload, useResource } from '../home/data/resource.js';
import { Dialogs, openDialog } from './Dialogs.jsx';
import { snack } from '../home/data/legacy.js';
import { HaloToggleGroup, Icon } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { bridge } from './bridge.js';
import { Fleet, maintBadges } from './Fleet.jsx';
import { Garage } from './Garage.jsx';
import { Repairs } from './Repairs.jsx';
import { Maint } from './Maint.jsx';
import { History } from './History.jsx';
import { View } from './View.jsx';
import { InspectForm, pickTruck } from './InspectForm.jsx';
import { F, R, MT, trucksRes, useLegacyVersion, norm, tag, weekRows, weekSummary, plural, say, maintTrucks } from './data.js';

// Computers show the fleet as the garage or as the list, kept on this device. Phones always get the list.
const VIEW = 'hq-trucks-view';
const VIEWS = [{ id: 'garage', label: 'Garage' }, { id: 'list', label: 'List' }];
function readView() { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'garage'; } catch (e) { return 'garage'; } }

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

function Section({ id, title, count, tone, folded, onFold, children, extra }) {
  return (
    <section className={'rk-sec is-' + id} id={'rk-sec-' + id} data-rk-sec={id} aria-label={title}>
      <button type="button" className="rk-gh" aria-expanded={!folded} onClick={onFold}>
        <Icon name="chevron-down" size={16} className="rk-chev" />
        <i className={'rk-gdot is-' + (tone || 'pri')} />
        <h2>{title}</h2>
        {count > 0 && <span className="rk-gn">{count}</span>}
        {extra && <span className="rk-gx">{extra}</span>}
      </button>
      {!folded && <div className="rk-sec-body">{children}</div>}
    </section>
  );
}

// "Needs a look": trucks out of service, open repairs per truck, maintenance overdue then due soon.
function needs(list, states, repairs, attn) {
  const rows = [], seen = {};
  list.forEach(d => {
    const st = states[norm(d.name)];
    if (!st || !st.shop) return;
    seen[norm(d.name)] = 1;
    const rep = repairs.find(r => tag(r.truck) === tag(d.name));
    const why = (st.issues[0] && (st.issues[0].note || st.issues[0].label)) || (rep ? rep.label || rep.note : '') || (st.oos ? 'Waiting on a repair' : 'Parked in the shop');
    rows.push({ k: 'out:' + d.name, truck: d.name, tag: st.oos ? 'Out of service' : 'In the shop', line: why, tone: 'bad', open: 'rep' });
  });
  const by = {}, order = [];
  repairs.forEach(r => { const k = norm(r.truck); if (seen[k]) return; if (!by[k]) { by[k] = { truck: r.truck, list: [] }; order.push(by[k]); } by[k].list.push(r); });
  order.forEach(g => rows.push({ k: 'rep:' + g.truck, truck: g.truck, tag: g.list.length > 1 ? g.list.length + ' repairs' : 'Repair', line: (g.list[0].label || g.list[0].note || 'Repair') + (g.list.length > 1 ? ' + ' + (g.list.length - 1) + ' more' : ''), tone: 'bad', open: 'rep' }));
  attn.forEach(x => {
    const s = x.s, over = s.state === 'overdue', d = s.daysLeft, mi = s.milesLeft;
    const left = over ? (d != null && d < 0 ? plural(-d, 'day') + ' late' : mi != null && mi <= 0 ? MT().miles(-mi) + ' mi over' : 'overdue')
      : (d != null && d <= 14 ? (d === 0 ? 'due today' : 'in ' + plural(d, 'day')) : mi != null ? MT().miles(mi) + ' mi to go' : 'due soon');
    rows.push({ k: 'mt:' + x.r.id, truck: x.r.truck, tag: over ? 'Overdue' : 'Due soon', line: x.r.name + ', ' + left, tone: over ? 'bad' : 'warn', open: 'mt' });
  });
  return rows;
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
  const [repTruck, setRepTruck] = useState('');     // repairs narrowed to one truck
  const [mtTruck, setMtTruck] = useState('');       // maintenance: the truck shown in detail
  const [folded, setFolded] = useState(() => ({ rep: false, mt: phone, hist: phone }));
  const [gview, setGview] = useState(readView);
  const pickView = v => { setGview(v); try { localStorage.setItem(VIEW, v); } catch (e) { /* this visit only */ } };
  const garage = !phone && gview === 'garage';
  const me = useMemo(() => ({ uid, username: (user && user.username) || '' }), [uid, user]);

  const who = useRef(uid);
  useEffect(() => { if (who.current !== uid) { who.current = uid; setForm(null); setView(null); setFilter(''); setRepTruck(''); setMtTruck(''); } }, [uid]);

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
    let attn = []; try { attn = MT() ? MT().attention(insp) : []; } catch (e) { attn = []; }
    const mtList = maintTrucks(insp, attn);
    return { list, states, wks, sum, oos, repairs, repairsBy, attn, mtList, maintBy: maintBadges(list, insp), look: needs(list, states, repairs, attn) };
  }, [ready, insp, pw, ver, mgr]);

  // ---------- actions ----------
  const scrollTo = id => setTimeout(() => { const el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  const unfold = k => setFolded(x => Object.assign({}, x, { [k]: false }));
  function inspect(t) { setView(null); setForm({ truck: t || (derived ? pickTruck(derived.list, derived.states, derived.wks, pw, me) : '') }); }
  function openRepairs(t) { setRepTruck(t || ''); unfold('rep'); scrollTo('rk-sec-rep'); }
  function openMaint(t) { if (t) setMtTruck(t); unfold('mt'); scrollTo('rk-sec-mt'); }
  function openHistory(f) { setFilter(f || ''); unfold('hist'); scrollTo('rk-sec-hist'); }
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
  // The garage opens on the signed-in person's assigned truck (Team Directory), when they have one.
  let myTruck = ''; try { const t = typeof window.hhMyTruck === 'function' ? window.hhMyTruck() : null; myTruck = t && t.assigned ? t.truck : ''; } catch (e) { myTruck = ''; }
  const x = view ? insp.find(r => String(r.id) === String(view)) || null : null;
  const failed = !ready && state.error;
  const d = derived;
  return (
    <div className={'rh rk' + (mgr ? ' is-mgr' : ' is-tech')} data-no-tc data-rk-page>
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
          {admin && F() && <button type="button" className="rh-btn rk-btn is-ghost" onClick={() => openDialog('fleet')} data-rk-edit-fleet><Icon name="edit" size={15} /><span>Edit trucks</span></button>}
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
        {d.look.length > 0 && (
          <div className="rk-look" role="group" aria-label="Needs a look">
            <span className="rk-look-h">Needs a look</span>
            {d.look.slice(0, 6).map(r => (
              <button key={r.k} type="button" className={'rk-lk is-' + r.tone} data-rk-look={r.open} onClick={() => (r.open === 'mt' ? openMaint(r.truck) : openRepairs(r.truck))}
                aria-label={r.truck + ': ' + r.tag + ', ' + r.line}>
                <b>{r.truck}</b><em>{r.tag}</em><span>{r.line}</span>
              </button>
            ))}
            {d.look.length > 6 && <span className="rk-look-more">+{d.look.length - 6} more below</span>}
          </div>
        )}

        {garage ? (
          <Garage list={d.list} states={d.states} wks={d.wks} repairsBy={d.repairsBy} insp={insp} mgr={mgr} admin={admin} me={isMe} mine={myTruck}
            onInspect={inspect} onView={id => setView(id)} onReview={resolve} onRepairs={openRepairs} onMaint={openMaint} onEdit={() => openDialog('fleet')} />
        ) : (
          <Fleet list={d.list} states={d.states} wks={d.wks} repairsBy={d.repairsBy} maintBy={d.maintBy} mgr={mgr} me={isMe}
            onInspect={inspect} onView={id => setView(id)} onReview={resolve} onRepairs={openRepairs} onMaint={openMaint} />
        )}

        <Section id="rep" title={repTruck ? 'Repairs on ' + repTruck : mgr ? 'Open repairs' : 'Repairs on your truck'} tone="bad"
          count={(repTruck ? d.repairs.filter(r => tag(r.truck) === tag(repTruck)) : d.repairs).length} folded={folded.rep} onFold={() => setFolded(f => Object.assign({}, f, { rep: !f.rep }))}>
          <Repairs list={repTruck ? d.repairs.filter(r => tag(r.truck) === tag(repTruck)) : d.repairs} truck={repTruck} mgr={mgr} onAll={() => setRepTruck('')} />
        </Section>
        <Section id="mt" title="Maintenance" tone="warn" count={d.attn.length} folded={folded.mt} onFold={() => setFolded(f => Object.assign({}, f, { mt: !f.mt }))}
          extra={d.attn.some(a => a.s.state === 'overdue') ? <span className="rk-bad-t">{d.attn.filter(a => a.s.state === 'overdue').length} overdue</span> : null}>
          <Maint insp={insp} attn={d.attn} trucks={d.mtList} truck={mtTruck} onTruck={t => { setMtTruck(t); try { MT().pickTruck(t); } catch (e) { /* fine */ } }} mgr={mgr} />
        </Section>
        <Section id="hist" title="Inspection history" tone="idle" count={insp.length} folded={folded.hist} onFold={() => setFolded(f => Object.assign({}, f, { hist: !f.hist }))}>
          <History insp={insp} filter={filter} onFilter={setFilter} mgr={mgr} onView={id => setView(id)} onResolve={resolve} />
        </Section>
      </>}

      <InspectForm open={!!form} start={form ? form.truck : ''} list={d ? d.list : []} states={d ? d.states : {}} pw={pw} insp={insp}
        mgr={mgr} admin={admin} me={me} staff={staff} onClose={() => setForm(null)} onSaved={saved} snack={snack} />
      <View x={x} mgr={mgr} onClose={() => setView(null)} onResolve={resolve} />
      <Dialogs insp={insp} mgr={mgr} me={{ uid, username: me.username, role: (user && user.role) || '' }} staff={staff} snack={snack} onDone={changed} onSetup={t => setMtTruck(t)} />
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
