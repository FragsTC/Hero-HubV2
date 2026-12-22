// The garage: the fleet on a computer, shown as the things it is. A row of garage doors (one per truck, a lamp for its
// status), and behind the picked door the bay: the gear that rides on the truck hangs on a pegboard, the crew's keys
// hang on a key rack, the last pre-trip check is on a clipboard, and the shelf holds the odometer, washer hours, the
// oil change sticker and the plate. Same idea as the lockers in the Team Directory (src/profiles/Locker.jsx).
//
// Nothing here is made up: a thing we don't know says so, and an empty hook stays empty.
//   truck, model, plate, pickup or van   the fleet (js/field-data.js, hub_content truck.fleet)
//   status, last check, washer hours     the same rules the fleet list uses (./data.js, js/today.js)
//   gear                                 tools assigned to the truck on Equipment (js/asset-trucks.js)
//   crew                                 "Assigned truck" in the Team Directory (window.empProfileData)
//   odometer, oil, registration          the maintenance schedule (js/truck-maint.js)
//
// The drawings are in garage-art.js. Computers only; phones keep the list (TrucksPage.jsx decides).
// Nothing moves on its own. Picking a door fades the bay in once.
import React, { useEffect, useMemo, useState } from 'react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { KIT } from '../lib/motion-kit.jsx';
import { inventory, tools, useLive, useVersion as useAssetVersion } from '../assets/data.js';
import { F, MT, norm, tag, checks, checkName, inspectedThisWeek, truckStatus, plural, shortName, dueText, leftText, longDate, miles } from './data.js';
import { CLIP, DEFS, GEAR, KEYS, PICKUP, PICKUP_OUT, VAN, VAN_OUT } from './garage-art.js';
import './garage.css';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Svg = ({ html, ...rest }) => <svg {...rest} dangerouslySetInnerHTML={{ __html: html }} />;
const PEGS = 4;      // spots on the pegboard
const HOOKS = 2;     // key hooks on the rack
const TAGS = ['#F5C542', '#2A9FE0'];
// The picked truck outlives the component: the page draws again from scratch after a reload or a window resize.
let picked = '';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Which drawing a tool gets, from its name. Only a name that says what the thing is gets that drawing (a pressure
// washer is a machine, not a spray gun; a resin tank is not a pole). Anything else hangs as a plain tag: no guessing.
export function gearKind(item) {
  const s = String(item.asset || '').toLowerCase();
  if (/surface\s*clean/.test(s)) return 'cleaner';
  if (/hose/.test(s)) return 'hose';
  if (/blower/.test(s)) return 'blower';
  if (/pole|wfp/.test(s)) return 'pole';
  if (/squeegee/.test(s) || /^squeegee$/i.test(String(item.category || '').trim())) return 'squeegee';
  if (/wand|lance|spray\s*gun|trigger\s*gun|pressure\s*gun/.test(s)) return 'wand';
  return 'tag';
}

// The Team Directory keeps its rows in window.empProfileData and says when they change.
function useProfiles() {
  const [, setN] = useState(0);
  useEffect(() => {
    const f = () => setN(n => n + 1);
    document.addEventListener('hq:profiles-changed', f);
    const t = setTimeout(f, 1500);     // sign-in loads them; this page may have drawn first
    return () => { document.removeEventListener('hq:profiles-changed', f); clearTimeout(t); };
  }, []);
  return window.empProfileData || [];
}

function stampOf(last) {
  if (!last) return null;
  const st = last.status || 'Complete';
  if (st === 'Out of Service') return { text: 'Failed', tone: 'bad' };
  if (st === 'Needs Review') return { text: 'Review', tone: 'warn' };
  if (st === 'Resolved') return { text: 'Fixed', tone: 'ok' };
  return { text: 'Passed', tone: 'ok' };
}

// Everything one bay shows, from the same sources the rest of the page reads.
function bayOf(d, st, wk, reps, insp, inv, people) {
  const f = F(), name = d.name, last = st.last, status = truckStatus(st, wk), inWeek = inspectedThisWeek(wk);
  const gear = tools(inv).filter(i => i.status === 'On Truck' && tag(i.truck) === tag(name) && i.category !== 'Truck / Vehicle');
  const crew = people.filter(p => p && p.name && tag(p.truck) === tag(name));
  let rows = [], cur = null;
  try { if (MT()) { rows = MT().rows(name, insp); cur = MT().current(name, insp); } } catch (e) { rows = []; }
  const find = re => rows.find(x => re.test(String(x.r.name || ''))) || null;
  const oil = find(/oil/i), reg = find(/regist/i), si = rows.find(x => /inspect/i.test(String(x.r.name || '')) && !/regist/i.test(String(x.r.name || ''))) || null;
  const passed = (last && last.checks) || [], failed = (last && last.failedItems) || [];
  const list = checks().map(c => ({ label: checkName(c.label), must: (last && (last.groundingFailed || []).indexOf(c.label) >= 0), state: !last ? '' : passed.indexOf(c.label) >= 0 ? 'ok' : failed.indexOf(c.label) >= 0 ? 'bad' : '' }));
  const note = last ? String(last.notes || '').trim() || (st.issues[0] && (st.issues[0].note || st.issues[0].label)) || '' : '';
  return { d, st, wk, status, inWeek, last, gear, crew, cur, oil, reg, si, reps, list, note, stamp: stampOf(last), no: f.truckNo(name) };
}

// One garage door, drawn as the thing it is: a sectional door of four panels in its frame, a number plate over it and
// a status lamp beside the plate. The picked truck's door is rolled up: only its top panel shows, the bay is behind it.
const ROWS = [30, 47, 64, 81], COLS = [16, 49, 82, 115];
function DoorArt({ no, open }) {
  return (
    <svg className="tg-door-art" viewBox="0 0 160 106" aria-hidden="true">
      <rect x="1" y="1" width="158" height="99" rx="6" className="tg-d-wall" />
      <rect x="60" y="6" width="40" height="17" rx="3" className="tg-d-plate" />
      <text x="80" y="19.5" textAnchor="middle" className="tg-d-no">{no}</text>
      <circle cx="136" cy="14.5" r="7" className="tg-d-bezel" /><circle cx="136" cy="14.5" r="4.5" className="tg-d-lamp" />
      <rect x="10" y="28" width="140" height="72" className="tg-d-in" />
      {open ? <>
        <path d="M10 100L34 84H126L150 100Z" className="tg-d-floor" />
        <rect x="12" y="30" width="136" height="12" className="tg-d-panel" /><path d="M12 42H148" className="tg-d-seam" />
        {COLS.map(x => <rect key={x} x={x} y="32.5" width="29" height="7" rx="1" className="tg-d-inset" />)}
      </> : <>
        <rect x="12" y="30" width="136" height="68" className="tg-d-panel" />
        {ROWS.map(y => <g key={y}>{y > 30 && <path d={'M12 ' + y + 'H148'} className="tg-d-seam" />}{COLS.map(x => <rect key={x} x={x} y={y + 3.5} width="29" height="10" rx="1" className="tg-d-inset" />)}</g>)}
        <rect x="73" y="92.5" width="14" height="3" rx="1.5" className="tg-d-handle" />
      </>}
      <path d="M10 100V28H150V100" className="tg-d-frame" />
      <rect x="0" y="100" width="160" height="6" rx="1" className="tg-d-slab" />
    </svg>
  );
}

function Doors({ bays, sel, onPick }) {
  return (
    <div className="tg-doors" role="group" aria-label="Pick a truck">
      {bays.map(b => (
        <button key={b.d.name} type="button" className={'tg-door is-' + b.status.tone + (b.d.name === sel ? ' is-on' : '')} aria-pressed={b.d.name === sel}
          onClick={() => onPick(b.d.name)} data-tg-door={b.d.name}>
          <DoorArt no={b.no} open={b.d.name === sel} />
          <span className="tg-door-name">{b.d.name}</span>
          <span className="tg-door-st">{b.status.text}</span>
        </button>
      ))}
    </div>
  );
}

function Pegboard({ b, mgr }) {
  const shown = b.gear.slice(0, PEGS), more = b.gear.length - shown.length;
  const spots = shown.concat(Array.from({ length: Math.max(0, (shown.length > 2 ? PEGS : 2) - shown.length) }, () => null));
  return (
    <div className="tg-wall" data-tg-wall>
      <p className="tg-cap">Gear that rides on this truck</p>
      <div className={'tg-peg' + (b.gear.length ? '' : ' is-empty')}>
        {spots.map((g, i) => g ? (
          <div className="tg-gear" key={g.tag} data-tg-gear={g.tag}>
            <Svg viewBox="0 0 120 184" aria-hidden="true" html={GEAR[gearKind(g)] || GEAR.tag} data-tg-kind={gearKind(g)} />
            <span className="tg-label"><b>{g.tag}</b><span>{g.asset || 'Tool'}</span></span>
          </div>
        ) : (
          <div className="tg-gear is-bare" key={'bare' + i} aria-hidden="true"><Svg viewBox="0 0 120 62" html={GEAR.empty} /></div>
        ))}
        {!b.gear.length && <p className="tg-tape">Nothing assigned yet.{mgr ? ' Put a tool on this truck from Equipment.' : ''}</p>}
      </div>
      <p className="tg-foot">
        {more > 0 && <span>{'+ ' + more + ' more on this truck. '}</span>}
        <button type="button" className="tg-link" onClick={() => { try { window.goTo('assets'); } catch (e) { /* stays here */ } }}>Open Equipment</button>
      </p>
    </div>
  );
}

function KeyRack({ b }) {
  const shown = b.crew.slice(0, HOOKS), rest = b.crew.slice(HOOKS);
  const hooks = shown.concat(Array.from({ length: HOOKS - shown.length }, () => null));
  return (
    <div className="tg-keys" data-tg-keys>
      <p className="tg-cap">Crew keys</p>
      <div className="tg-rack">
        {hooks.map((c, i) => c ? (
          <div className="tg-key" key={c.id || c.name} data-tg-key={c.name}>
            <Svg viewBox="0 0 110 120" aria-hidden="true" html={KEYS.replace('{{ c.bg }}', TAGS[i % TAGS.length]).replace('{{ t.n }}', esc(b.no))} />
            <span className="tg-key-name">{shortName(c.name)}<span>{c.role || 'Crew'}</span></span>
          </div>
        ) : (
          <div className="tg-key is-bare" key={'bare' + i} aria-hidden="true"><Svg viewBox="0 0 110 38" html={KEYS.slice(0, KEYS.indexOf('<g transform="translate(5 6)">')) + KEYS.slice(KEYS.lastIndexOf('<path d="M60 22'))} /></div>
        ))}
      </div>
      {!b.crew.length && <p className="tg-none">No one is assigned to this truck. Set “Assigned truck” in the Team Directory.</p>}
      {rest.length > 0 && <p className="tg-none">Also: {rest.map(c => shortName(c.name)).join(', ')}</p>}
    </div>
  );
}

function Clipboard({ b, me, onView }) {
  const f = F(), x = b.last;
  const who = x ? (me(x) ? 'you' : f.first(x.employee)) : '';
  const line = x ? f.when(x.date, x.ts, true) + (who ? ', ' + who : '') : 'No inspection yet';
  const foot = !x ? 'Blank until the first check.' : !b.inWeek && !b.st.shop ? 'This week’s check has not been done yet.' : b.note || 'No notes. Nothing to fix.';
  const Tag = x ? 'button' : 'div';
  return (
    <Tag {...(x ? { type: 'button', onClick: () => onView(x.id), 'aria-label': 'Open the last inspection of ' + b.d.name } : {})} className="tg-board" data-tg-board>
      <Svg className="tg-clip" viewBox="0 0 120 46" aria-hidden="true" html={CLIP} />
      <span className="tg-paper">
        <b className="tg-paper-h">Pre-trip check</b>
        <span className="tg-paper-s">{line}</span>
        {b.list.map(k => (
          <span className={'tg-ck' + (k.state ? ' is-' + k.state : '')} key={k.label}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2" />{k.state === 'ok' && <path className="tg-tick" d="M3.5 8.5l3 3 6-7" />}{k.state === 'bad' && <path className="tg-cross" d="M4 4l8 8M12 4l-8 8" />}</svg>
            <span>{k.label}<span className="tg-sr">{k.state === 'ok' ? ', passed' : k.state === 'bad' ? ', failed' : x ? ', not answered' : ''}</span></span>
          </span>
        ))}
        {b.stamp && <i className={'tg-stamp is-' + b.stamp.tone}>{b.stamp.text}</i>}
        <span className="tg-paper-f">{foot}</span>
      </span>
    </Tag>
  );
}

function Shelf({ b, admin, onMaint, onRepairs, onEdit }) {
  const f = F(), st = b.st;
  const odo = b.cur && b.cur.miles ? String(Math.round(b.cur.miles)).padStart(6, '0').slice(-6).split('') : null;
  const oilTone = b.oil ? (b.oil.s.state === 'overdue' ? 'bad' : b.oil.s.state === 'soon' ? 'warn' : 'ok') : '';
  const due = x => (x && x.s.dueDate ? /^(\d{4})-(\d{2})/.exec(x.s.dueDate) : null);
  const rd = due(b.reg), regTone = b.reg ? (b.reg.s.state === 'overdue' ? 'bad' : b.reg.s.state === 'soon' ? 'warn' : 'ok') : '';
  const when = x => (!x ? 'not set up' : x.s.state === 'overdue' ? 'overdue, was due ' + longDate(x.s.dueDate) : x.s.dueDate ? (x.s.state === 'soon' ? 'due soon, ' : 'due ') + longDate(x.s.dueDate) : 'no date set');
  return (
    <div className="tg-shelf" data-tg-shelf>
      <div className="tg-odo">
        <p className="tg-cap">Odometer</p>
        <div className={'tg-digits' + (odo ? '' : ' is-blank')} role="img" aria-label={odo ? miles(b.cur.miles) + ' miles' : 'No mileage reading yet'}>
          {(odo || ['', '', '', '', '', '']).map((v, i) => <span key={i} aria-hidden="true">{v}</span>)}
        </div>
        {!odo && <p className="tg-sub">No reading yet</p>}
      </div>
      <div className="tg-hours">
        <p className="tg-cap">Washer engine hours</p>
        <p className="tg-big">{st.hours ? <>{f.fmtH(st.hours.value)} <span>h</span></> : <span>No reading yet</span>}</p>
      </div>
      <button type="button" className={'tg-oil' + (oilTone ? ' is-' + oilTone : '')} onClick={() => onMaint(b.d.name)} aria-label={'Maintenance on ' + b.d.name}>
        <b>Next oil change</b>
        {b.oil ? <><span className="tg-oil-at">{dueText(b.oil.s)}</span><em>{leftText(b.oil.s) || (b.oil.s.state === 'none' ? 'No schedule yet' : '')}</em></>
          : <><span className="tg-oil-at">Not set up</span><em>Tap to set it up</em></>}
      </button>
      <div className={'tg-plate' + (b.d.plate ? '' : ' is-blank')} role="img" aria-label={b.d.plate ? 'Plate ' + b.d.plate : 'No plate on file'}>
        <p className="tg-plate-top">
          <span className="tg-mon">{rd ? MONTHS[+rd[2] - 1] : ''}</span>First in Flight<span className={'tg-yr' + (regTone ? ' is-' + regTone : '')}>{rd ? '’' + rd[1].slice(2) : ''}</span>
        </p>
        <p className="tg-plate-no">{b.d.plate || '— — —'}</p>
        <p className="tg-plate-st">North Carolina</p>
      </div>
      <div className="tg-facts">
        {!b.d.plate && <p><b>Plate</b> not on file{admin ? <>. <button type="button" className="tg-link" onClick={onEdit}>Edit trucks</button></> : ''}</p>}
        <p><b>Registration</b> {when(b.reg)}</p>
        <p><b>State inspection</b> {when(b.si)}</p>
        <p><b>Open repairs</b> {b.reps.length
          ? <button type="button" className="tg-link" onClick={() => onRepairs(b.d.name)}>{b.reps.length + ', ' + String(b.reps[0].label || b.reps[0].note || 'repair').toLowerCase() + (b.reps.length > 1 ? ' and ' + (b.reps.length - 1) + ' more' : '')}</button> : 'None'}</p>
      </div>
    </div>
  );
}

export function Garage({ list, states, wks, repairsBy, insp, mgr, admin, me, mine, onInspect, onView, onReview, onRepairs, onMaint, onEdit }) {
  useLive(true);
  const av = useAssetVersion();
  const people = useProfiles();
  const inv = useMemo(() => inventory(), [av]);
  const bays = useMemo(() => list.map(d => bayOf(d, states[norm(d.name)], wks[norm(d.name)], repairsBy[norm(d.name)] || [], insp, inv, people)),
    [list, states, wks, repairsBy, insp, inv, people, people.length]);
  // Opens on your own truck, else the first one that needs something, else the first.
  const [sel, setSel] = useState(picked);
  const [moved, setMoved] = useState(false);     // the bay only fades in after a door is picked, not when the page draws
  const pick = n => { picked = n; setSel(n); setMoved(true); };
  const start = useMemo(() => {
    const own = bays.find(b => mine && tag(b.d.name) === tag(mine));
    return (own || bays.find(b => b.status.tone === 'bad') || bays.find(b => b.status.tone === 'warn') || bays[0] || { d: { name: '' } }).d.name;
  }, [bays.length, mine]);
  const b = bays.find(x => x.d.name === sel) || bays.find(x => x.d.name === start) || bays[0];
  if (!b) return <div className="rk-empty"><Icon name="truck" size={24} /><b>No trucks yet</b><small>An admin adds the fleet with Edit trucks.</small></div>;
  const st = b.st, van = b.d.kind === 'van', out = !!st.shop;
  let act;
  if (st.oos && mgr) act = { label: 'Review repair', run: () => onReview(st.oos.id) };
  else if ((b.inWeek || st.shop) && st.last) act = { label: 'See inspection', run: () => onView(st.last.id) };
  else if (!st.shop) act = { label: 'Inspect now', run: () => onInspect(b.d.name) };
  const sub = F().subtitle(b.d) || (van ? 'Van' : 'Pickup');
  const art = (van ? VAN : PICKUP).replace(/\{\{ t\.n \}\}/g, esc(b.no)) + (out ? (van ? VAN_OUT : PICKUP_OUT) : '');
  const alt = b.d.name + ', a white ' + (b.d.model || (van ? 'van' : 'pickup')) + ' in Window Hero lettering with a ladder rack' + (out ? ', tagged do not drive' : '');
  return (
    <section className="tg" aria-label="Garage" data-tg>
      <svg className="tg-defs" aria-hidden="true" width="0" height="0"><defs dangerouslySetInnerHTML={{ __html: DEFS }} /></svg>
      <Doors bays={bays} sel={b.d.name} onPick={pick} />
      <m.div key={b.d.name} className={'tg-bay' + (out ? ' is-out' : '')} data-tg-bay={b.d.name} initial={moved ? KIT.reveal.initial : false} animate={KIT.reveal.animate}>
        <header className="tg-top">
          <div>
            <h2>{b.d.name}</h2>
            <p>{sub} · <b className={'is-' + b.status.tone}>{b.status.text}</b></p>
          </div>
          <div className="tg-acts">
            {act && <button type="button" className="tg-btn is-main" onClick={act.run} data-tg-act>{act.label}</button>}
            <button type="button" className="tg-btn" onClick={() => onRepairs(b.d.name)}>{b.reps.length ? plural(b.reps.length, 'open repair') : 'Repairs'}</button>
            <button type="button" className="tg-btn" onClick={() => onMaint(b.d.name)}>Maintenance</button>
          </div>
        </header>
        <div className="tg-stage">
          <Pegboard b={b} mgr={mgr} />
          <div className="tg-truck">
            <div className="tg-light" aria-hidden="true"><span className="tg-tube"><i /><i /></span><span className="tg-sign"><i /><i /><i /><i /><b>{b.no}</b></span></div>
            <Svg viewBox="0 0 760 316" role="img" aria-label={alt} html={art} data-tg-art={van ? 'van' : 'pickup'} />
          </div>
          <div className="tg-side">
            <KeyRack b={b} />
            <Clipboard b={b} me={me} onView={onView} />
          </div>
        </div>
        <Shelf b={b} admin={admin} onMaint={onMaint} onRepairs={onRepairs} onEdit={onEdit} />
      </m.div>
    </section>
  );
}
