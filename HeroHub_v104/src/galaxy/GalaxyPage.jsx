// The Customer galaxy page: toolbar, the galaxy across the full width (Stage.jsx) with the picked customer's card
// on top of it, and under it the search and who is worth a call. Managers and admins, on a computer: under 1024px the page says so and loads nothing.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { loadGalaxy, saveArchived } from './data.js';
import { Stage } from './Stage.jsx';
import { GROUPS, GROUP, counts, top, money, monthYear, shortDate, ago, smLink, keyOf, stillArchived } from './model.js';

const EASE = [0.22, 1, 0.36, 1];
const num = n => (n || 0).toLocaleString('en-US');

function useWide() {
  const q = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q), fn = () => setWide(mq.matches); mq.addEventListener('change', fn); return () => mq.removeEventListener('change', fn); }, []);
  return wide;
}

function Note({ title, children, action }) {
  return (
    <div className="cgx-note" role="status">
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}

const Box = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v4H4zM6 9v10h12V9M10 13h4" /></svg>;

// One customer in a list: the row opens their card, the button beside it archives them or brings them back. A
// customer with a visit booked has no Archive button.
function Row({ d, on, archived, onPick, onArchive }) {
  return (
    <div className="cgx-line">
    <button type="button" className={'cgx-row' + (on ? ' is-on' : '')} data-cgx-row={d.i} aria-pressed={on} onClick={() => onPick(d.i)}>
      <i aria-hidden="true" style={{ background: d.color }} />
      <span className="cgx-row-main"><b>{d.name}</b><small>{(archived ? 'Archived' : d.city || 'No town') + ' · ' + ago(d.months)}</small></span>
      <span className="cgx-row-amt">{money(d.spend)}</span>
    </button>
    {archived ? <button type="button" className="cgx-arc" data-cgx-back={d.i} aria-label={'Bring back ' + d.name} onClick={() => onArchive(d, false)}>Bring back</button>
      : d.next ? null : <button type="button" className="cgx-arc" data-cgx-archive={d.i} aria-label={'Archive ' + d.name} title="Archive" onClick={() => onArchive(d, true)}><Box /></button>}
    </div>
  );
}

function Customer({ d, archived, onClear, onArchive }) {
  const g = GROUP[d.group];
  return (
    <m.section key={d.i} className="cgx-card cgx-cust" data-cgx-customer={d.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
      <div className="cgx-cust-head">
        <div>
          <h2>{d.name}</h2>
          <p className="cgx-group"><i aria-hidden="true" style={{ background: d.color }} />{archived ? 'Archived' : (g.club ? 'Hero Club ' : '') + g.label}{d.city ? ' · ' + d.city : ''}{d.commercial ? ' · Commercial' : ''}</p>
        </div>
        <button type="button" className="cgx-x" aria-label="Close customer" onClick={onClear}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </div>
      <dl className="cgx-facts">
        <div><dt>Last cleaned</dt><dd>{monthYear(d.last)}</dd><dd className="cgx-sub">{ago(d.months)}</dd></div>
        <div><dt>Spent with us</dt><dd>{money(d.spend)}</dd><dd className="cgx-sub">{d.jobs + (d.jobs === 1 ? ' job' : ' jobs')}</dd></div>
      </dl>
      <p className="cgx-next">{d.next ? 'Next visit booked for ' + shortDate(d.next) + '.' : 'Nothing booked.'}</p>
      <a className="cgx-btn" href={smLink(d)} target="_blank" rel="noopener noreferrer">Open in ServiceMinder</a>
      {archived ? <button type="button" className="cgx-btn is-quiet" data-cgx-card-back onClick={() => onArchive(d, false)}>Bring back</button>
        : d.next ? null : <button type="button" className="cgx-btn is-quiet" data-cgx-card-archive onClick={() => onArchive(d, true)}><Box />Archive customer</button>}
    </m.section>
  );
}

// What just happened, with Undo. It stays at the bottom of the window, because the lists sit well below the galaxy.
function Said({ said, onUndo }) {
  return (
    <div className="cgx-dock" role="status">
      <AnimatePresence initial={false} mode="wait">
        {said ? (
          <m.div key={said.n} className="cgx-said" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }}>
            <span>{said.text}</span>
            {said.undo ? <button type="button" data-cgx-undo onClick={onUndo}>Undo</button> : null}
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const FEW = 6;   // archived customers listed before Show all

export function GalaxyPage({ open }) {
  const wide = useWide();
  const [state, setState] = useState({ data: null, err: null, busy: false });
  const [town, setTown] = useState('All');
  const [homes, setHomes] = useState(false);
  const [off, setOff] = useState({});
  const [pick, setPick] = useState(null);
  const [q, setQ] = useState('');
  const [archive, setArchive] = useState({});
  const [arcOpen, setArcOpen] = useState(false), [arcAll, setArcAll] = useState(false);
  const [said, setSaid] = useState(null);
  const sky = useRef(null), count = useRef(0);
  // Picked from a list under the galaxy: bring the galaxy, and the card on it, back into view.
  const pickRow = useCallback(i => {
    setPick(i);
    if (sky.current) sky.current.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, []);

  const load = useCallback(force => {
    setState(s => ({ data: s.data, err: null, busy: true }));
    loadGalaxy(force).then(data => { setArchive(data.archive); setPick(null); setState({ data, err: null, busy: false }); }, err => setState(s => ({ data: s.data, err, busy: false })));
  }, []);
  // Ask once, the first time the page is open on a wide screen.
  useEffect(() => { if (open && wide && !state.data && !state.err && !state.busy) load(false); }, [open, wide, state, load]);

  const say = useCallback((text, undo) => setSaid({ n: ++count.current, text, undo }), []);
  useEffect(() => { if (!said) return undefined; const t = setTimeout(() => setSaid(null), 9000); return () => clearTimeout(t); }, [said]);
  // Shows at once, then saves. If the save fails, the page goes back to what the database has.
  const onArchive = useCallback((d, on) => {
    setArchive(a => { const n = Object.assign({}, a); if (on) n[keyOf(d)] = { last_done: d.last, archived_at: new Date().toISOString() }; else delete n[keyOf(d)]; return n; });
    if (on) setPick(p => (p === d.i ? null : p));
    say(d.name + (on ? ' archived' : ' is back'), on ? d : null);
    saveArchived(d, on).catch(() => {
      setArchive(a => { const n = Object.assign({}, a); if (on) delete n[keyOf(d)]; else n[keyOf(d)] = { last_done: d.last, archived_at: new Date().toISOString() }; return n; });
      say("Couldn't save. " + d.name + (on ? ' was not archived.' : ' is still archived.'), null);
    });
  }, [say]);

  const data = state.data, needle = q.trim().toLowerCase();
  const gone = useMemo(() => new Set(data ? data.list.filter(d => stillArchived(d, archive[keyOf(d)])).map(d => d.i) : []), [data, archive]);
  const here = useCallback(d => (town === 'All' || data.arms[d.arm] === town) && (!homes || !d.commercial), [town, homes, data]);
  const scope = useCallback(d => here(d) && !gone.has(d.i), [here, gone]);
  const pass = useCallback(d => scope(d) && !off[d.group] && (needle.length < 2 || d.name.toLowerCase().indexOf(needle) >= 0), [scope, off, needle]);
  const townOn = useCallback(name => town === 'All' || town === name, [town]);
  const cnt = useMemo(() => (data ? counts(data.list, scope) : null), [data, scope]);
  const due = useMemo(() => (data ? top(data.list, 'due', 5, scope) : []), [data, scope]);
  const lapsed = useMemo(() => (data ? top(data.list, 'lapsed', 5, scope) : []), [data, scope]);
  const found = useMemo(() => (data && needle.length >= 2 ? data.list.filter(d => here(d) && d.name.toLowerCase().indexOf(needle) >= 0).sort((a, b) => b.spend - a.spend).slice(0, 6) : []), [data, needle, here]);
  const archived = useMemo(() => (data ? data.list.filter(d => gone.has(d.i) && here(d)).sort((a, b) => String(archive[keyOf(b)].archived_at).localeCompare(String(archive[keyOf(a)].archived_at))) : []), [data, gone, here, archive]);

  if (!wide) return <div className="cgx"><Note title="Made for a bigger screen">The customer galaxy shows thousands of dots at once. Open Hero HQ on a computer to see it.</Note></div>;
  if (!data) {
    if (state.err && state.err.kind === 'off') return <div className="cgx"><Note title="Not switched on yet">Customer history for this page hasn't been turned on. Once it is, every customer shows here as one dot.</Note></div>;
    if (state.err && state.err.kind === 'role') return <div className="cgx"><Note title="For managers">The customer galaxy is for managers and admins.</Note></div>;
    if (state.err) return <div className="cgx"><Note title="Couldn't load customers" action={<button type="button" className="hq-tbtn" onClick={() => load(true)}>Try again</button>}>Check your connection, then try again.</Note></div>;
    return <div className="cgx"><Note title="Loading customers">Pulling every customer's history from ServiceMinder.</Note></div>;
  }
  if (!data.list.length) return <div className="cgx"><Note title="No customers yet">Customers show here once a job is finished in ServiceMinder.</Note></div>;

  const line = d => <Row key={d.i} d={d} on={pick === d.i} archived={gone.has(d.i)} onPick={pickRow} onArchive={onArchive} />;
  const towns = ['All'].concat(data.arms), picked = pick == null ? null : data.list[pick];
  const shown = GROUPS.filter(g => !g.club || cnt[g.key] > 0), total = shown.reduce((n, g) => n + cnt[g.key], 0);
  return (
    <div className="cgx" data-cgx-ready="1">
      <div className="cgx-bar">
        <div className="cgx-lede">
          <h1>{num(total)} customers</h1>
          <p>One dot each. The closer to the middle, the more recently we cleaned for them. Bigger dots have spent more, and deeper shades have waited longer.</p>
        </div>
        <div className="hq-seg" role="group" aria-label="Town" style={{ '--n': towns.length, '--i': Math.max(0, towns.indexOf(town)) }}>
          {towns.map(t => <button key={t} type="button" data-cgx-town={t} aria-pressed={t === town} onClick={() => setTown(t)}>{t}</button>)}
        </div>
        <button type="button" className="hq-toggle" role="switch" aria-checked={homes} data-cgx-homes onClick={() => setHomes(v => !v)}>
          <span className="sb-switch" aria-hidden="true"><span /></span>Homes only
        </button>
        <button type="button" className="hq-tbtn" disabled={state.busy} onClick={() => load(true)}>{state.busy ? 'Refreshing' : 'Refresh'}</button>
      </div>
      <div className="cgx-body">
        <div className="cgx-left">
          <div className="cgx-sky" ref={sky}>
          <Stage data={data} gone={gone} pass={pass} pick={pick} onPick={setPick} open={open} townOn={townOn} />
          <AnimatePresence mode="wait" initial={false}>
            {picked ? <Customer key={picked.i} d={picked} archived={gone.has(picked.i)} onClear={() => setPick(null)} onArchive={onArchive} /> : null}
          </AnimatePresence>
          </div>
          <div className="cgx-legend" role="group" aria-label="Show or hide a group">
            {shown.map(g => (
              <button key={g.key} type="button" className="cgx-key" data-cgx-group={g.key} aria-pressed={!off[g.key]} onClick={() => setOff(o => Object.assign({}, o, { [g.key]: !o[g.key] }))}>
                <i aria-hidden="true" className={g.shades ? 'is-ramp' : ''} style={{ background: g.shades ? 'linear-gradient(90deg, ' + g.shades.join(', ') + ')' : g.color }} />{g.label}<span>{num(cnt[g.key])}</span>
              </button>
            ))}
            {archived.length ? (
              <button type="button" className="cgx-key" data-cgx-archived aria-expanded={arcOpen} onClick={() => setArcOpen(v => !v)}><Box />Archived<span>{num(archived.length)}</span></button>
            ) : null}
            <p>Due means no visit in 11 months and nothing booked. Lapsed is 14 months or more. The fine dust is only for looks.</p>
          </div>
        </div>
        <aside className="cgx-side" aria-label="Customers">
          <div className="cgx-search">
            <label htmlFor="cgx-q">Find a customer</label>
            <input id="cgx-q" className="cgx-input" type="search" autoComplete="off" placeholder="Customer's name" value={q} onChange={e => setQ(e.target.value)} />
            {needle.length >= 2 ? (found.length ? found.map(line) : <p className="cgx-none">No customer by that name.</p>) : null}
          </div>
          {due.length ? <section className="cgx-list" data-cgx-list="due"><h2>Due now and worth a call</h2>{due.map(line)}</section> : null}
          {lapsed.length ? <section className="cgx-list" data-cgx-list="lapsed"><h2>Lapsed and worth a call</h2>{lapsed.map(line)}</section> : null}
          {arcOpen && archived.length ? (
            <section className="cgx-list" data-cgx-list="archived">
              <h2>Archived</h2>
              <p className="cgx-none">They come back by themselves if they book.</p>
              {(arcAll ? archived : archived.slice(0, FEW)).map(line)}
              {archived.length > FEW ? <button type="button" className="hq-tbtn" onClick={() => setArcAll(v => !v)}>{arcAll ? 'Show fewer' : 'Show all ' + num(archived.length)}</button> : null}
            </section>
          ) : null}
        </aside>
      </div>
      <Said said={said} onUndo={() => onArchive(said.undo, false)} />
    </div>
  );
}
