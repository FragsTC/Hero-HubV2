// The Equipment page (Operations > Equipment, screen id `assets`) in React. Every tool with where it is and who has
// it; check a tool out or back in from its row; your tools; equipment requests; the supply room; maintenance and the
// activity log for managers; the tool rules. Each tool, form, label, the camera and every request opens in a sheet.
//
// Laid out like Trucks and Checks: straight on the page, hairline rows, no cards inside cards. A toolbar with the
// counts and the main actions, a row of tabs, then the tab. Phones get the blue page header (window.hqHero).
// No idle or looping animation and no blur. Motion only marks something that happened (a row arriving, a sheet).
import React, { useEffect, useMemo, useState } from 'react';
import { HeroFrom } from '../chrome/PageHero.jsx';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { useMedia } from '../checks/useMedia.js';
import { Icon, Status, Tile, Empty, SPRING } from './parts.jsx';
import { bridge } from './bridge.js';
import { openDialog, closeDialog, useDialog, currentDialog } from './dialogs.js';
import { useVersion, useLive, loaded, inventory, tools, mine, withMe, whereLine, group, GROUPS, statusOf, lastOf, clock, when, shortDate, entries, norm, up, EQ, plural, shortName, keptAt, canManage } from './data.js';
import { ToolSheet, modeFor } from './ToolSheet.jsx';
import { AddSheet, EditSheet, AssignSheet, TruckSheet, LocationSheet, MaintSheet, FindSheet } from './Forms.jsx';
import { LabelsSheet, BatchSheet, ScanSheet } from './Labels.jsx';
import { RequestsPanel, RequestSheet, RequestForm } from './Requests.jsx';
import { SuppliesPanel, SupplySheet, RestockSheet, ReorderSheet } from './Supplies.jsx';
import { TakeSheet } from './SupplyRoom.jsx';

const TABS = [['all', 'All equipment'], ['mine', 'My tools'], ['requests', 'Requests'], ['supplies', 'Supply room'], ['maintenance', 'Maintenance', 1], ['log', 'Activity log', 1], ['rules', 'Tool rules']];
const STATUS_CHIPS = [['', 'All'], ['Available', 'Available'], ['Checked Out', 'Checked out'], ['On Truck', 'On a truck'], ['Needs Repair', 'Needs repair']];

// What the old tab names mean here (assetTab('check-out'), 'consumables', 'inventory' and the rest still work).
export function tabFor(t) {
  t = String(t || '');
  if (t === 'my-tools') return ['mine'];
  if (t === 'consumables' || t === 'supplies') return ['supplies'];
  if (t === 'inventory' || t === 'all' || t === 'move') return ['all'];
  if (t === 'check-out') return ['all', 'find', 'out'];
  if (t === 'check-in') return ['all', 'find', 'in'];
  if (t === 'add') return ['all', 'add'];
  if (/^[0-9a-f-]{36}$/i.test(t)) return ['requests', 'request', t];
  if (['requests', 'log', 'rules', 'maintenance'].indexOf(t) >= 0) return [t];
  return ['all'];
}

function ToolRow({ i, onOpen, mgr }) {
  const [tone] = statusOf(i.status), mineToo = i.status === 'Checked Out' && withMe(i);
  const verb = i.status === 'Available' ? 'Check out' : i.status === 'Checked Out' && (mineToo || mgr) ? 'Return' : '';
  const co = lastOf(i, ['Check Out']);
  const sub = i.status === 'Checked Out' && co && co.ts ? 'since ' + clock(co.ts) + (co.date === undefined ? '' : '') + (co.goingOn ? ', ' + co.goingOn : '') : i.status === 'Available' ? 'Condition: ' + (i.condition || 'Good') : '';
  return (
    <m.div className={'rx-row is-tool is-' + tone} role="button" tabIndex={0} data-rx-row={i.tag} aria-label={(i.asset || i.tag) + ', ' + statusOf(i.status)[1]}
      onClick={() => onOpen(i, '')} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onOpen(i, ''); } }}
      layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SPRING}>
      <span className="rx-item"><Tile item={i} /><span className="rx-tx"><b>{i.asset || 'Unnamed tool'}</b><small>{i.tag}, {i.category || 'Other'}</small></span></span>
      <span className="rx-c-st"><Status s={i.status} /></span>
      <span className="rx-c-wh rx-tx"><b>{mineToo ? 'You' : i.status === 'Checked Out' ? i.employee || 'Someone' : whereLine(i)}</b>{sub && <small>{sub}</small>}</span>
      <span className="rx-c-act">{verb ? <button type="button" className={'rh-btn ' + (verb === 'Check out' ? 'is-soft' : 'is-ghost')} onClick={e => { e.stopPropagation(); onOpen(i, verb === 'Check out' ? 'out' : 'return'); }} data-rx-verb={verb}><span>{verb}</span></button>
        : <Icon name="chevron-right" size={16} />}</span>
    </m.div>
  );
}

function AllPanel({ list, mgr, q, setQ, status, setStatus, cat, setCat, onOpen }) {
  const counts = {}, groups = {};
  list.forEach(i => { counts[i.status] = (counts[i.status] || 0) + 1; const g = group(i); groups[g] = (groups[g] || 0) + 1; });
  const ql = norm(q);
  const shown = list.filter(i => (!status || i.status === status) && (!cat || group(i) === cat)
    && (!ql || norm([i.tag, i.asset, i.category, i.employee, i.truck, keptAt(i)].join(' ')).indexOf(ql) >= 0));
  const my = mine(list);
  if (!list.length) return <Empty icon="tool" title="No tools yet" sub={mgr ? 'Add each tool once, then the team checks it out and back in here.' : 'A manager adds the company’s tools here.'}>
    {mgr && <button type="button" className="rh-btn is-primary" onClick={() => openDialog('add')}><Icon name="plus" size={15} /><span>Add a tool</span></button>}</Empty>;
  return (
    <div className="rx-panel" data-rx-panel="all">
      {my.length > 0 && <section className="rx-mine" aria-label="With you today">
        <h3>With you today <span>{plural(my.length, 'tool')} to return at the end of the day</span></h3>
        <div className="rx-mine-row">{my.map(i => {
          const co = lastOf(i, ['Check Out']);
          return <button key={i.tag} type="button" className="rx-mine-t" onClick={() => onOpen(i, 'return')} data-rx-mine={i.tag} aria-label={'Return ' + (i.asset || i.tag)}>
            <Tile item={i} size={18} /><span className="rx-tx"><b>{i.asset || i.tag}</b><small>{[i.tag, co && co.ts ? 'since ' + clock(co.ts) : ''].filter(Boolean).join(', ')}</small></span><em>Return</em></button>;
        })}</div>
      </section>}
      <div className="rx-filters">
        <label className="rx-search"><Icon name="search" size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or tag, e.g. PW-004" aria-label="Search tools" data-rx-q /></label>
        <div className="rx-chips" role="group" aria-label="Filter by status">
          {STATUS_CHIPS.map(([k, l]) => { const n = k ? counts[k] || 0 : list.length; if (k && !n && status !== k) return null;
            return <button key={k || 'all'} type="button" className={'rx-chip' + (status === k ? ' is-on' : '')} aria-pressed={status === k} onClick={() => setStatus(status === k && k ? '' : k)} data-rx-status={k || 'all'}>
              {k === 'Needs Repair' && <i className="rx-dot is-bad" />}{l}<b>{n}</b></button>; })}
        </div>
        <div className="rx-chips" role="group" aria-label="Filter by kind">
          {GROUPS.filter(([g]) => groups[g]).map(([g, l]) => <button key={g} type="button" className={'rx-chip' + (cat === g ? ' is-on' : '')} aria-pressed={cat === g} onClick={() => setCat(cat === g ? '' : g)} data-rx-cat={g}><Icon name={g} size={14} />{l}<b>{groups[g]}</b></button>)}
        </div>
      </div>
      <div className="rx-table" role="list" aria-label="Tools">
        <div className="rx-th" aria-hidden="true"><span>Item</span><span>Status</span><span>Where / who</span><span /></div>
        <AnimatePresence initial={false}>{shown.map(i => <ToolRow key={i.tag} i={i} mgr={mgr} onOpen={onOpen} />)}</AnimatePresence>
        {!shown.length && <p className="rx-none"><b>Nothing matches.</b> Try another search or filter.</p>}
      </div>
      <p className="rx-foot-note">Showing {shown.length} of {list.length}. Tap a row for details{mgr ? ', edit, truck and QR label' : ''}.</p>
    </div>
  );
}

function MinePanel({ list, onOpen }) {
  const my = mine(list);
  let truck = '';
  try { truck = window.hhMyTruck && window.authUser ? (window.hhMyTruck(window.authUser.uid, window.authUser.username).truck || '') : ''; } catch (e) { truck = ''; }
  const onTruck = truck ? list.filter(i => i.status === 'On Truck' && norm(i.truck) === norm(truck)) : [];
  return (
    <div className="rx-panel" data-rx-panel="mine">
      <p className="rx-sum">{my.length ? <><b>{my.length}</b> with you. Return {my.length === 1 ? 'it' : 'them'} at the end of the day.</> : <b>Nothing checked out</b>}</p>
      {my.length ? <div className="rx-table"><AnimatePresence initial={false}>{my.map(i => <ToolRow key={i.tag} i={i} onOpen={onOpen} />)}</AnimatePresence></div>
        : <Empty icon="tool" title="Tools you check out show up here" sub="Scan a tool’s label or pick it from All equipment." />}
      {truck && <section className="rx-group" aria-label={'On ' + truck}><h3><Icon name="truck" size={16} />On your truck <span className="rx-plate">{truck}</span></h3>
        {onTruck.length ? <div className="rx-table">{onTruck.map(i => <ToolRow key={i.tag} i={i} onOpen={onOpen} />)}</div>
          : <p className="rx-none">Nothing assigned to {truck} yet. A manager can put tools on it.</p>}</section>}
    </div>
  );
}

function MaintPanel({ list, onOpen }) {
  let due = []; try { due = window.assetMaintenanceDueItems() || []; } catch (e) { due = []; }
  const now = Date.now(), broken = list.filter(i => i.status === 'Needs Repair');
  return (
    <div className="rx-panel" data-rx-panel="maintenance">
      <div className="rx-bar"><p className="rx-sum"><b className={broken.length ? 'rx-bad-t' : ''}>{broken.length}</b> need repair<span className="rx-sum-d">{plural(due.length, 'service')} due in the next 14 days</span></p>
        <span className="rx-gap" /><button type="button" className="rh-btn is-primary" onClick={() => openDialog('maint', {})} data-rx-log-maint><Icon name="settings" size={15} /><span>Log maintenance</span></button></div>
      <section className="rx-group" aria-label="Needs repair"><h3>Needs repair</h3>
        {broken.length ? <div className="rx-table">{broken.map(i => <ToolRow key={i.tag} i={i} mgr onOpen={onOpen} />)}</div> : <p className="rx-none">Nothing broken. Nice.</p>}</section>
      <section className="rx-group" aria-label="Service due"><h3>Service due</h3>
        {due.length ? <div className="rx-table">{due.map(i => {
          const over = new Date(i.nextService + 'T23:59:59').getTime() < now;
          return <button key={i.tag} type="button" className="rx-row is-due" onClick={() => openDialog('maint', { tag: i.tag })} data-rx-due={i.tag}>
            <span className="rx-item"><Tile item={i} /><span className="rx-tx"><b>{i.asset || 'Tool'}</b><small>{i.tag}{i.hours ? ', ' + i.hours : ''}</small></span></span>
            <span className={'rx-st is-' + (over ? 'bad' : 'warn')}><i />{over ? 'Overdue' : 'Due'} {shortDate(i.nextService)}</span><Icon name="chevron-right" size={16} /></button>;
        })}</div> : <p className="rx-none">No service due in the next 14 days.</p>}</section>
    </div>
  );
}

const LOG_TYPES = ['Check Out', 'Check In', 'Assign Truck', 'New Asset', 'Edit Asset', 'Maintenance', 'Consumable'];
const LOG_TONE = { 'Check Out': 'warn', 'Check In': 'ok', 'Assign Truck': 'pri', 'New Asset': 'pri', 'Edit Asset': 'idle', 'Maintenance': 'idle', 'Consumable': 'pri' };
function LogPanel({ ver }) {
  const [q, setQ] = useState(''), [type, setType] = useState(''), [n, setN] = useState(25);
  const all = useMemo(() => entries().slice().reverse(), [ver]);
  const ql = norm(q);
  const shown = all.filter(p => (!type || p.type === type) && (!ql || [p.type, p.tag, p.asset, p.item, p.employee, p.category, p.condition, p.notes, p.createdBy, (p.files || []).map(f => f.name).join(' ')].join(' ').toLowerCase().indexOf(ql) >= 0));
  return (
    <div className="rx-panel" data-rx-panel="log">
      <div className="rx-filters">
        <label className="rx-search"><Icon name="search" size={16} /><input type="search" value={q} onChange={e => { setQ(e.target.value); setN(25); }} placeholder="Search the log" aria-label="Search tag, person, notes, file name" /></label>
        <select className="rx-input rx-sel" value={type} onChange={e => { setType(e.target.value); setN(25); }} aria-label="Event type"><option value="">All events</option>{LOG_TYPES.map(t => <option key={t}>{t}</option>)}</select>
      </div>
      {!shown.length ? <Empty icon="history" title="No entries found" sub="Try another search or event type." /> : <div className="rx-table is-log">
        <div className="rx-th" aria-hidden="true"><span>Tool</span><span>Event</span><span>Person</span><span>Date</span></div>
        {shown.slice(0, n).map((p, k) => (
          <div key={p.id || k} className="rx-row is-log" data-rx-log={p.type}>
            <span className="rx-tx"><b>{p.tag === 'CONSUMABLE' ? p.item || p.asset : p.tag || '—'}</b><small>{[p.tag === 'CONSUMABLE' ? (p.qty != null ? p.qty + ' ' + (p.unit || '') : '') : p.asset, p.createdBy ? 'by ' + p.createdBy : '', p.notes].filter(Boolean).join(', ')}</small></span>
            <span><span className={'rx-st is-' + (p.status === 'Needs Repair' ? 'bad' : LOG_TONE[p.type] || 'pri')}><i />{p.type || 'Update'}</span></span>
            <span className="rx-tx"><b>{p.employee || p.truck || '—'}</b>{p.condition && <small>{p.condition}</small>}</span>
            <span className="rx-tx"><b>{shortDate(p.date) || '—'}</b></span>
          </div>
        ))}
        {shown.length > n && <button type="button" className="rh-btn is-ghost rx-more" onClick={() => setN(n + 50)} data-rx-more><span>Show more ({shown.length - n} left)</span></button>}
      </div>}
    </div>
  );
}

function RulesPanel() {
  const el = document.querySelector('#assets [data-hq-text="assets.rules"]');
  const html = el ? el.innerHTML : '';
  return <div className="rx-panel rx-rules" data-rx-panel="rules">{html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <Empty icon="info" title="No tool rules yet" />}</div>;
}

// Phones: the blue page header every phone page opens on (js/page-hero.js), with what needs fixing first.
function PhoneHero({ list, ready }) {
  const n = list.length; let out = 0, fix = 0;
  list.forEach(i => { if (i.status === 'Checked Out') out++; else if (i.status === 'Needs Repair') fix++; });
  const o = { icon: 'tool', title: 'Equipment', sub: 'Tools and supplies', cls: 'gx-hero',
    body: !ready ? '<p class="pgh-sub" role="status">Loading the tools…</p>'
      : !n ? '<div class="gx-none"><div class="gx-say">No tools added yet</div></div>'
      : fix ? '<div class="pgh-big"><span>' + fix + '</span><u>tool' + (fix === 1 ? ' needs' : 's need') + ' repair</u></div><div class="pgh-sub">' + n + ' tools' + (out ? ', ' + out + ' checked out' : '') + '</div>'
      : '<div class="pgh-big"><span>' + n + '</span><u>tool' + (n === 1 ? '' : 's') + ', all working</u></div><div class="pgh-sub">' + (out ? out + ' checked out right now' : 'Nothing checked out') + '</div>' };
  return <HeroFrom o={o} className="rx-hero" />;
}

export function AssetsPage() {
  const { user } = useAuth();
  const uid = (user && user.uid) || '';
  const mgr = !!user && canManage();
  const phone = useMedia('(max-width: 1023px)');
  const ver = useVersion();
  useLive(!!uid);
  const d = useDialog();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState(''), [status, setStatus] = useState(''), [cat, setCat] = useState('');
  const ready = loaded() || ver > 0;
  const list = useMemo(() => tools(), [ver, uid]);
  const reqRows = EQ() ? EQ().rows() : [];
  const myReq = reqRows.filter(r => r.assignee === uid);
  const reqWaiting = (mgr ? reqRows : myReq).filter(r => r.status === 'waiting').length;
  const myCount = mine(list).length;

  function openTool(i, mode) { openDialog('tool', { tag: i.tag, mode: mode || 'auto' }); }
  function go(t) {
    const [to, dlg, arg] = tabFor(t);
    setTab(to);
    if (dlg === 'find') openDialog('find', { mode: arg });
    else if (dlg === 'add') { if (canManage()) openDialog('add'); }
    else if (dlg === 'request') openDialog('request', { id: arg });
  }
  // After the camera reads a label: fill the tag search (old check out / in forms) or open the tool.
  function scanned(tag) {
    const inv = inventory();
    if (!inv[tag]) { openDialog('tool', { tag, mode: 'auto' }); return; }
    openDialog('tool', { tag, mode: 'auto' });
  }

  // Outside asks: the old buttons, the command palette, notifications, Home, scanned stickers.
  useEffect(() => {
    bridge.attach({
      tab: go, open: (tag, mode) => openDialog('tool', { tag: up(tag), mode: mode || 'auto' }), add: () => openDialog('add'),
      dialog: (kind, props) => openDialog(kind, props), search: s => { setTab('all'); setStatus(''); setCat(''); setQ(String(s || '')); }
    });
  });
  useEffect(() => () => bridge.detach(), []);
  useEffect(() => { if (!mgr && TABS.some(t => t[0] === tab && t[2])) setTab('all'); }, [mgr, tab]);
  useEffect(() => { closeDialog(); setTab('all'); setQ(''); setStatus(''); setCat(''); }, [uid]);

  const showReq = mgr || myReq.length > 0;
  const tabs = TABS.filter(t => (!t[2] || mgr) && (t[0] !== 'requests' || showReq));
  const nOut = list.filter(i => i.status === 'Checked Out').length, nFix = list.filter(i => i.status === 'Needs Repair').length;
  return (
    <div className={'rh rx' + (mgr ? ' is-mgr' : ' is-tech')} data-no-tc data-rx-page>
      {phone && <PhoneHero list={list} ready={ready} />}
      <header className="rx-top">
        <h1 className="rx-title">Equipment</h1>
        <div className="rx-bar">
          {!phone && <p className="rx-sum">{ready ? <><span><b>{list.length}</b> tools</span><span className="rx-sum-d">{nOut} checked out</span>{nFix > 0 && <span className="rx-bad-t">{nFix} need repair</span>}</> : 'Loading the tools…'}</p>}
          <span className="rx-gap" />
          {mgr && <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('batch')} data-rx-labels><Icon name="qr-code" size={15} /><span>Print labels</span></button>}
          {mgr && <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('add')} data-rx-add><Icon name="plus" size={15} /><span>Add tool</span></button>}
          <button type="button" className="rh-btn is-primary" onClick={() => openDialog('scan', { mode: 'sheet' })} data-rx-scan><Icon name="qr-code" size={15} /><span>Scan tool</span></button>
        </div>
        <nav className="rx-tabs" role="tablist" aria-label="Equipment">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)} data-rx-tab={k}>
              {l}{k === 'mine' && myCount > 0 ? <b>{myCount}</b> : k === 'requests' && reqWaiting > 0 ? <b>{reqWaiting}</b> : null}
              {tab === k && <m.i className="rx-tab-line" layoutId="rx-tab-line" transition={SPRING} />}
            </button>
          ))}
        </nav>
      </header>

      {!ready ? <div className="rh-loading" aria-label="Loading the tools"><span style={{ width: '70%' }} /><span style={{ width: '85%' }} /><span style={{ width: '55%' }} /></div>
        : <m.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          {tab === 'all' && <AllPanel list={list} mgr={mgr} q={q} setQ={setQ} status={status} setStatus={setStatus} cat={cat} setCat={setCat} onOpen={openTool} />}
          {tab === 'mine' && <MinePanel list={list} onOpen={openTool} />}
          {tab === 'requests' && <RequestsPanel rows={reqRows} mgr={mgr} uid={uid} />}
          {tab === 'supplies' && <SuppliesPanel ver={ver} mgr={mgr} phone={phone} />}
          {tab === 'maintenance' && mgr && <MaintPanel list={list} onOpen={openTool} />}
          {tab === 'log' && mgr && <LogPanel ver={ver} />}
          {tab === 'rules' && <RulesPanel />}
        </m.div>}

      <ToolSheet d={d} mgr={mgr} />
      <AddSheet d={d} /><EditSheet d={d} /><AssignSheet d={d} /><TruckSheet d={d} /><LocationSheet d={d} /><MaintSheet d={d} /><FindSheet d={d} />
      <LabelsSheet d={d} /><BatchSheet d={d} /><ScanSheet d={d} onTag={scanned} />
      <RequestSheet d={d} mgr={mgr} uid={uid} /><RequestForm d={d} />
      <SupplySheet d={d} /><RestockSheet d={d} /><ReorderSheet d={d} ver={ver} /><TakeSheet d={d} />
    </div>
  );
}
export { currentDialog, modeFor };
