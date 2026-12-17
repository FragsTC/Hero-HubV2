// The Touch-Ups page (Operations > Touch-ups) in React. Return visits to fix a job, from the report (call center,
// customer call, text, email) to fixed: Reported -> Scheduled -> Fixed.
//
// Managers get the hub, laid out like Checks and Trucks: straight on the page, hairlines, sections you can fold, no
// cards inside cards. A toolbar with the thin counts, the range and Log a touch-up; crew and "our misses" filters with
// the cost line; three figures; then Touch-Ups by week (lines, not bars), By cause, Open touch-ups, By tech, Where misses
// cluster, Repeat homes, Problems and fixes. Phones get the blue page header and three tabs: Overview, Open, Problems.
// A tech sees only the ones they were on, and whether their +5 no touch-ups bonus is still on this week.
//
// No idle or looping animation and no blur. Motion only marks something that happened (a row arriving, a sheet).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { snack } from '../home/data/legacy.js';
import { Icon, SPRING, Ticker } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { bridge } from './bridge.js';
import { Crew, Section, Seg, Spark, Tag } from './parts.jsx';
import { WeekChart } from './Chart.jsx';
import { Detail, LogForm, ProblemForm, RateForm } from './sheets.jsx';
import { MISS, PSTAT, RANGES, SRC, T, ago, daysAgo, makeCalc, money, name, num, plural, reportedOn, snapshot, sorted, st, statusOf, useVersion, verdictOf, weekMine, whenLine } from './data.js';

function store(k, v) { try { if (v === undefined) return localStorage.getItem('hh-tu-' + k); localStorage.setItem('hh-tu-' + k, v); } catch (e) { /* this visit only */ } return null; }
function startHub() {
  const r = +store('range'), p = store('pane');
  return { range: r === 30 || r === 90 || r === 365 ? r : 90, crew: '', our: false, measure: 'count', techBy: 'tech', probF: 'all', filter: 'open', pane: /^(overview|open|problems)$/.test(p || '') ? p : 'overview', techAll: false };
}
const rowIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } }, transition: SPRING };

export function TouchupsPage() {
  const { user, isManager: mgr } = useAuth();
  const uid = (user && user.uid) || '';
  const phone = useMedia('(max-width: 1023px)');
  const ver = useVersion();
  const S = useMemo(snapshot, [ver, uid]);
  const [hub, setHub] = useState(startHub);
  const [folded, setFolded] = useState({});
  const [openId, setOpenId] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [prob, setProb] = useState(null);           // { id, pre, patKey }
  const [rateOpen, setRateOpen] = useState(false);
  const [filtOpen, setFiltOpen] = useState(false);
  const calc = useMemo(() => makeCalc(S, hub, uid), [S, hub, uid, ver]);
  const set = patch => setHub(h => Object.assign({}, h, patch));

  const who = useRef(uid);
  useEffect(() => { if (who.current !== uid) { who.current = uid; setOpenId(''); setLogOpen(false); setProb(null); setRateOpen(false); } }, [uid]);

  // Outside asks: the FAB, Home, notifications, the legacy hqTouchups.open/add/addProblem.
  useEffect(() => {
    bridge.attach({
      open: id => setOpenId(id || ''),
      add: () => { if (mgr) setLogOpen(true); },
      problem: (id, pre, patKey) => { if (mgr) setProb({ id: id || '', pre: pre || {}, patKey: patKey || '' }); },
      rate: () => { if (mgr) setRateOpen(true); }
    });
  });
  useEffect(() => () => bridge.detach(), []);

  const r = openId ? S.rows.find(x => x.id === openId) || null : null;
  const sheets = <>
    <Detail r={r} mgr={mgr} calc={calc} onClose={() => setOpenId('')} snack={snack} />
    <LogForm open={logOpen} crews={S.crews} onClose={() => setLogOpen(false)} onSaved={() => set({ filter: 'open', pane: 'open' })} snack={snack} />
    <ProblemForm ask={prob} calc={calc} me={uid} onClose={() => setProb(null)} onSaved={() => set({ pane: 'problems' })} snack={snack} />
    <RateForm open={rateOpen} rate={S.laborRate} onClose={() => setRateOpen(false)} snack={snack} />
  </>;

  if (!S.loaded) {
    const err = !S.loading && S.loadErr;
    return (
      <div className="rh rtu" data-no-tc data-rtu-page>
        {phone && <Hero o={{ icon: 'squeegee', title: 'Touch-Ups', sub: err ? 'Not loaded' : 'Loading…', cls: 'pgx-tu', body: err ? '<div class="pgh-big tu-calm">Couldn’t load</div>' : '<p class="pgh-sub" role="status">Loading touch-ups…</p>' }} />}
        <h1 className="rtu-title">Touch-Ups</h1>
        {err ? (
          <div className="rtu-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t load touch-ups</b><small>{S.loadErr}</small>
            <button type="button" className="rh-btn is-ghost" onClick={() => T() && T().retry()} data-rtu-retry><span>Try again</span></button></div>
        ) : <div className="rh-loading" aria-label="Loading touch-ups"><span style={{ width: '60%' }} /><span style={{ width: '85%' }} /><span style={{ width: '45%' }} /></div>}
        {sheets}
      </div>
    );
  }
  return mgr
    ? <Hub S={S} calc={calc} hub={hub} set={set} phone={phone} folded={folded} setFolded={setFolded} onOpen={setOpenId} onLog={() => setLogOpen(true)}
        onProblem={(id, pre, patKey) => setProb({ id: id || '', pre: pre || {}, patKey: patKey || '' })} onRate={() => setRateOpen(true)} filtOpen={filtOpen} setFiltOpen={setFiltOpen}>{sheets}</Hub>
    : <Mine S={S} uid={uid} phone={phone} onOpen={setOpenId}>{sheets}</Mine>;
}

// Phones: the blue page header every phone page opens on (js/page-hero.js).
function Hero({ o }) {
  if (typeof window.hqHero !== 'function') return null;
  return <div className="rtu-hero" dangerouslySetInnerHTML={{ __html: window.hqHero(o) }} />;
}

// ---------- one row (phones, and the tech list) ----------
function Row({ r, mgr, onOpen }) {
  const s = st(r), w = whenLine(r), v = verdictOf(r);
  const icon = s === 'fixed' ? ['check', 'ok'] : s === 'scheduled' ? ['calendar-event', 'pri'] : ['alert-triangle', 'bad'];
  return (
    <m.li layout="position" {...rowIn}>
      <button type="button" className={'rtu-row' + (s === 'open' && w.tone === 'bad' ? ' is-late' : '')} data-rtu-open={r.id} onClick={() => onOpen(r.id)}>
        <span className={'rtu-ri is-' + icon[1]} aria-hidden="true"><Icon name={icon[0]} size={18} /></span>
        <span className="rtu-rm">
          <b>{r.customer || 'Touch-Up'}</b>
          <small>{r.address}{r.address && <br />}<em className={w.tone ? 'is-' + w.tone : ''}>{w.lead}</em>{w.text}</small>
          <span className="rtu-rt">
            {(r.miss || []).map(k => <Tag key={k}>{name(MISS, k) || k}</Tag>)}
            {(r.verdict || mgr) && <Tag tone={v[1]}>{v[0]}</Tag>}
            <Crew names={r.crewNames} />
          </span>
        </span>
        <Icon name="chevron-right" size={16} className="rtu-go" />
      </button>
    </m.li>
  );
}

// ---------- a tech: their own, last 60 days ----------
function Mine({ S, uid, phone, onOpen, children }) {
  const list = sorted(S.rows.filter(r => (r.crew || []).indexOf(uid) >= 0).filter(r => daysAgo(reportedOn(r)) <= 60 || st(r) !== 'fixed'));
  const wk = weekMine(S.rows, uid);
  return (
    <div className="rh rtu is-tech" data-no-tc data-rtu-page>
      {phone && <Hero o={{ icon: 'squeegee', title: 'Touch-Ups', sub: 'Your jobs', cls: 'pgx-tu', body: wk.length
        ? '<div class="pgh-big">' + wk.length + '<u>this week</u></div><p class="pgh-sub">The +5 no touch-ups bonus is off for this week. A new week starts Monday.</p>'
        : '<div class="pgh-big tu-calm">None this week</div><p class="pgh-sub">Your +5 no touch-ups bonus is on track.</p>' }} />}
      <h1 className="rtu-title">Touch-Ups</h1>
      {!phone && <p className={'rtu-bonus' + (wk.length ? ' is-off' : '')} data-rtu-bonus>
        <Icon name={wk.length ? 'alert-triangle' : 'check-circle'} size={18} />
        {wk.length ? <span><b>{plural(wk.length, 'touch-up', 'touch-ups')} this week.</b> The +5 no touch-ups bonus is off for this week. A new week starts Monday.</span>
          : <span><b>None this week.</b> Your +5 no touch-ups bonus is on track.</span>}
      </p>}
      <Section id="mine" title="Yours, last 60 days" count={list.length} tone="pri" folded={false} onFold={() => {}}>
        {list.length ? <ul className="rtu-list">{list.map(r => <Row key={r.id} r={r} mgr={false} onOpen={onOpen} />)}</ul>
          : <div className="rtu-none"><b>No touch-ups</b><small>Touch-ups on jobs you worked show here. Only ones marked “Our miss” cost the bonus.</small></div>}
        <p className="rtu-note"><Icon name="check" size={16} /><span>Only touch-ups marked “Our miss” cost the +5 no touch-ups bonus.</span></p>
      </Section>
      {children}
    </div>
  );
}

// ---------- managers ----------
function Hub({ S, calc, hub, set, phone, folded, setFolded, onOpen, onLog, onProblem, onRate, filtOpen, setFiltOpen, children }) {
  const K = calc.kpis(), pats = calc.patterns(T() && T().dismissed ? T().dismissed() : []), R = calc.repeatData();
  const nOpen = calc.scoped().filter(r => st(r) !== 'fixed').length;
  const fold = k => () => setFolded(f => Object.assign({}, f, { [k]: !f[k] }));
  const rangeOpts = RANGES.map(x => [String(x[0]), x[1]]);
  const setRange = v => { store('range', v); set({ range: +v }); };
  const pane = phone ? hub.pane : null;
  const shows = p => !phone || pane === p;

  let hero = null;
  if (phone) {
    const op = S.rows.filter(r => st(r) !== 'fixed'), lt = S.rows.filter(r => st(r) === 'open' && daysAgo(reportedOn(r)) >= 2).length, sc = S.rows.filter(r => st(r) === 'scheduled').length, t = calc.trend(K.n, K.prev);
    hero = { icon: 'squeegee', title: 'Touch-Ups', sub: op.length ? (lt ? lt + ' overdue for a date' : 'Nothing overdue') : 'All caught up', cls: 'pgx-tu', body: op.length
      ? '<div class="pgh-big">' + op.length + '<u>open</u></div><div class="pgh-chips">' + (op.length - sc ? '<span class="pgh-chip' + (lt ? ' red' : '') + '">' + plural(op.length - sc, 'needs a date', 'need a date') + '</span>' : '') + (sc ? '<span class="pgh-chip">' + sc + ' scheduled</span>' : '') + (t ? '<span class="pgh-chip">' + t + '</span>' : '') + '</div>'
      : '<div class="pgh-big tu-calm">Nothing open</div><p class="pgh-sub">When the call center or a customer reports a miss, log it here.</p>' };
  }
  const thin = [];
  if (K.open) thin.push(<span key="o" className="rtu-thin-c"><b>{K.open}</b> open</span>);
  if (K.late) thin.push(<span key="l" className="rtu-thin-c is-late"><b>{K.late}</b> overdue</span>);
  if (K.fix != null) thin.push(<span key="f" className="rtu-thin-c"><b>{num(K.fix, 1)}</b> days to fix</span>);

  const crewOpts = [['', 'All crews']].concat(S.crews.map(c => [c.id, c.name]));
  const costTx = K.costN ? (calc.laborRate ? <>Cost: <b>{money(K.cost)}</b>, about {Math.round(K.hrs)} hrs</> : <>Refunds: <b>{money(K.cost)}</b>, {Math.round(K.hrs)} hrs (no labor rate)</>) : 'No cost logged in ' + calc.rangeLab();
  const tools = (
    <div className="rtu-tools2">
      <label className="rc-select is-soft"><Icon name="users" size={16} /><select aria-label="Crew" value={hub.crew} onChange={e => set({ crew: e.target.value })} data-rtu-crew>
        {crewOpts.map(c => <option key={c[0]} value={c[0]}>{c[1]}</option>)}</select><Icon name="chevron-down" size={14} /></label>
      <button type="button" className={'rtu-toggle' + (hub.our ? ' is-on' : '')} aria-pressed={hub.our} onClick={() => set({ our: !hub.our })} data-rtu-our>
        <span className="rtu-sw" aria-hidden="true"><m.i animate={{ x: hub.our ? 14 : 0 }} transition={SPRING} /></span>Our misses only</button>
      <span className="rtu-gap" />
      <span className="rtu-cost">{costTx}</span>
      <button type="button" className="rh-btn is-ghost rtu-ratebtn" onClick={onRate} data-rtu-rate>{calc.laborRate ? 'Labor ' + money(calc.laborRate) + '/hr' : 'Set labor rate'}</button>
    </div>
  );
  const crewLab = hub.crew ? calc.crewName(hub.crew) || 'One crew' : 'all crews';

  if (!S.rows.length) {
    return (
      <div className="rh rtu is-mgr" data-no-tc data-rtu-page>
        {hero && <Hero o={hero} />}
        <h1 className="rtu-title">Touch-Ups</h1>
        <div className="rtu-top"><p className="rtu-thin is-none">Nothing open</p><span className="rtu-gap" />
          <button type="button" className="rh-btn is-primary" onClick={onLog} data-rtu-new><Icon name="plus" size={15} /><span>Log a touch-up</span></button></div>
        <section className="rtu-teach" aria-label="How Touch-Ups work">
          <h2>Every return visit, in one place</h2>
          <p>Log a touch-up whenever the call center, a text, an email or a customer reports a miss. Give it a verdict and a return date, and mark it fixed when the crew has been back.</p>
          <ul>
            <li><Icon name="calendar-event" size={20} /><span><b>Touch-Ups by week</b><small>Our miss, not our fault and goodwill, with the cost of each return visit.</small></span></li>
            <li><Icon name="users" size={20} /><span><b>Causes, crews and repeat homes</b><small>Which misses keep coming back, on which crew, and the homes that needed a second visit.</small></span></li>
            <li><Icon name="activity" size={20} /><span><b>Problems and fixes</b><small>Name a problem, try a fix, and see the weekly rate before and after.</small></span></li>
          </ul>
        </section>
        {S.problems.length > 0 && <Problems calc={calc} hub={hub} set={set} pats={[]} onProblem={onProblem} folded={folded.prob} onFold={fold('prob')} />}
        {children}
      </div>
    );
  }

  const weeks = phone ? 13 : 26, data = calc.weekData(weeks), marks = calc.fixMarks(data);
  return (
    <div className={'rh rtu is-mgr' + (phone ? ' is-phone' : '')} data-no-tc data-rtu-page data-pane={pane || 'all'}>
      {hero && <Hero o={hero} />}
      <h1 className="rtu-title">Touch-Ups</h1>
      {!phone && <>
        <div className="rtu-top">
          {thin.length ? <p className="rtu-thin">{thin}</p> : <p className="rtu-thin is-none">{K.n ? 'Nothing open. ' + plural(K.n, 'touch-up', 'touch-ups') + ' in ' + calc.rangeLab() + '.' : 'Nothing open'}</p>}
          <Seg id="range" label="Range" value={String(hub.range)} options={rangeOpts} onChange={setRange} />
          <span className="rtu-gap" />
          <button type="button" className="rh-btn is-primary" onClick={onLog} data-rtu-new><Icon name="plus" size={15} /><span>Log a touch-up</span></button>
        </div>
        {tools}
      </>}
      {phone && <>
        <div className="rtu-ptabs"><Seg id="pane" label="Show" value={hub.pane} onChange={p => { store('pane', p); set({ pane: p }); }}
          options={[['overview', 'Overview'], ['open', 'Open', nOpen], ['problems', 'Problems', S.problems.length]]} /></div>
        {pane === 'overview' && <div className="rtu-filt">
          <button type="button" className="rtu-filt-h" aria-expanded={filtOpen} onClick={() => setFiltOpen(!filtOpen)}>
            <span>Showing</span><b>{calc.rangeLab()}, {crewLab.toLowerCase() === 'all crews' ? 'all crews' : crewLab}{hub.our ? ', our misses' : ''}</b>
            <m.span animate={{ rotate: filtOpen ? 180 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span></button>
          <AnimatePresence initial={false}>{filtOpen && <m.div key="f" className="rtu-filt-b" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.18 }}>
            <Seg id="range-p" label="Range" value={String(hub.range)} options={rangeOpts} onChange={setRange} />{tools}</m.div>}</AnimatePresence>
        </div>}
      </>}

      {shows('overview') && <div className="rtu-kpis" aria-label={'Last ' + calc.rangeLab()}>
        <Kpi label="Touch-Ups" value={K.n} sub={K.prev ? 'From ' + K.prev : 'In ' + calc.rangeLab()} tone={K.prev ? (K.n < K.prev ? 'down' : K.n > K.prev ? 'up' : '') : ''} />
        {K.per != null ? <Kpi label="Per $10k" value={K.per} fmt={x => num(x, 2)} sub={K.perPrev != null ? 'Was ' + num(K.perPrev, 2) : 'Produced'} tone={K.perPrev != null ? (K.per < K.perPrev ? 'down' : K.per > K.perPrev ? 'up' : '') : ''} />
          : <Kpi label="Our misses" value={K.our} sub={K.n ? Math.round(K.our / K.n * 100) + '% of them' : 'None'} />}
        <Kpi label="Days to fix" value={K.fix} fmt={x => num(x, 1)} sub={K.fix == null ? 'Nothing fixed yet' : 'Average, report to fix'} />
      </div>}

      {shows('overview') && <Section id="week" title="Touch-Ups by week" count={K.n} sub={'In ' + calc.rangeLab() + ', ' + weeks + ' weeks shown'} folded={folded.week} onFold={fold('week')}
        tools={<Seg id="measure" label="Measure" value={hub.measure} onChange={x => set({ measure: x })} options={[['count', 'Count'], ['per', 'Per $10k'], ['cost', 'Cost']]} />}>
        <WeekChart data={data} marks={marks} measure={hub.measure} foot={phone && Object.keys(marks).length === 0 && hub.measure !== 'per' ? null : calc.chartFoot(data, marks)} phone={phone} />
      </Section>}

      {shows('overview') && <Causes calc={calc} folded={folded.cause} onFold={fold('cause')} />}

      {shows('open') && <Section id="open" title="Open touch-ups" count={nOpen} tone="bad" sub="Oldest first, overdue on top" folded={folded.open} onFold={fold('open')}
        tools={<Seg id="filter" label="Show" value={hub.filter} onChange={x => set({ filter: x })} options={[['open', 'Open'], ['date', 'No date'], ['scheduled', 'Scheduled'], ['fixed', 'Fixed']]} />}>
        <OpenList calc={calc} hub={hub} phone={phone} onOpen={onOpen} />
      </Section>}

      {shows('overview') && <Techs calc={calc} hub={hub} set={set} phone={phone} folded={folded.tech} onFold={fold('tech')} />}
      {shows('overview') && <Cluster calc={calc} onProblem={onProblem} folded={folded.clu} onFold={fold('clu')} />}
      {shows('overview') && <Section id="rep" title="Repeat homes" count={R.length} tone="warn" sub="More than one touch-up in 12 months" folded={folded.rep} onFold={fold('rep')}>
        {!R.length ? <p className="rtu-empty-l">No home has needed a second touch-up in 12 months.</p> : <>
          <ul className="rtu-tbl rtu-rep">{R.slice(0, 6).map(h => (
            <m.li key={h.key} className="rtu-tr" {...rowIn}><span className="rtu-home"><b>{h.addr}</b><small>{h.same.length > 0 && <Tag tone="bad">Same cause twice</Tag>}{[h.causes, h.crew].filter(Boolean).join(', ')}</small></span><b className="rtu-big">{h.n}<small> visits</small></b></m.li>
          ))}</ul>
          <p className="rtu-say">Add a note in ServiceMinder so the next crew knows what went wrong last time.</p></>}
      </Section>}

      {shows('problems') && <Problems calc={calc} hub={hub} set={set} pats={pats} onProblem={onProblem} folded={folded.prob} onFold={fold('prob')} />}
      {children}
    </div>
  );
}

function Kpi({ label, value, sub, tone, fmt }) {
  return (
    <div className="rtu-kpi">
      <span>{label}</span>
      {value == null ? <b>–</b> : <b><Ticker value={value} format={fmt} /></b>}
      <small className={tone ? 'is-' + tone : ''}>{sub}</small>
    </div>
  );
}

function Causes({ calc, folded, onFold }) {
  const cs = calc.causeData();
  return (
    <Section id="cause" title="By cause" count={cs.length} tone="warn" sub={'Compared with the ' + calc.rangeLab() + ' before'} folded={folded} onFold={onFold}>
      {!cs.length ? <p className="rtu-empty-l">No causes in {calc.rangeLab()}. Each touch-up’s “What was missed” fills this in.</p> : <>
        <ul className="rtu-tbl rtu-causes">
          <li className="rtu-tr rtu-th" aria-hidden="true"><span>Cause</span><span className="r">Now</span><span className="r">Before</span><span className="r">Change</span></li>
          {cs.map(c => { const d = c.n - c.p; return (
            <m.li key={c.k} className="rtu-tr" {...rowIn} layout="position">
              <span className="rtu-cn">{c.name}</span><b className="r">{c.n}</b><span className="r rtu-mute">{c.p}</span>
              <span className={'r rtu-delta' + (d > 0 ? ' is-up' : d < 0 ? ' is-down' : '')}>{d === 0 ? 'Same' : (d > 0 ? '+' : '−') + Math.abs(d)}</span>
            </m.li>); })}
        </ul>
        <p className="rtu-say">{calc.causeSay(cs)}</p></>}
    </Section>
  );
}

function OpenList({ calc, hub, phone, onOpen }) {
  const list = calc.openList();
  const none = { open: ['Nothing open', 'Every touch-up has been fixed.'], date: ['Nothing waiting for a date', 'Touch-ups move to Scheduled once they have a date.'], scheduled: ['Nothing scheduled', 'Set a date on a touch-up and it shows here.'], fixed: ['Nothing fixed in ' + calc.rangeLab(), 'Fixed touch-ups show here.'] }[hub.filter];
  if (!list.length) return <div className="rtu-none"><Icon name="check-circle" size={20} /><b>{none[0]}</b><small>{none[1]}</small></div>;
  if (phone) return <ul className="rtu-list"><AnimatePresence initial={false}>{list.map(r => <Row key={r.id} r={r} mgr onOpen={onOpen} />)}</AnimatePresence></ul>;
  return (
    <ul className="rtu-tbl rtu-open">
      <li className="rtu-tr rtu-th" aria-hidden="true"><span>Customer</span><span>Address</span><span>Cause</span><span>Crew</span><span>Status</span><span>Return visit</span><span>Verdict</span></li>
      <AnimatePresence initial={false}>
        {list.map(r => {
          const s = st(r), date = s === 'fixed' ? (r.fixedOn ? fmt(r.fixedOn) : 'Fixed') : r.schedDate ? fmt(r.schedDate) : 'No date', sl = statusOf(r), vl = verdictOf(r);
          return (
            <m.li key={r.id} layout="position" {...rowIn}>
              <button type="button" className={'rtu-tr' + (sl[1] === 'bad' ? ' is-late' : '')} data-rtu-open={r.id} onClick={() => onOpen(r.id)}>
                <span className="rtu-cust"><b>{r.customer || 'Touch-Up'}</b><small>{[name(SRC, r.source), ago(reportedOn(r))].filter(Boolean).join(', ')}</small></span>
                <span className="rtu-addr">{r.address || ''}</span>
                <span className="rtu-labs">{(r.miss || []).slice(0, 2).map(k => <Tag key={k}>{name(MISS, k) || k}</Tag>)}</span>
                <span><Crew names={r.crewNames} /></span>
                <span><Tag tone={sl[1]}>{sl[0]}</Tag></span>
                <span className={'rtu-date' + (s === 'open' ? ' is-none' : '')}>{date}</span>
                <span><Tag tone={vl[1]}>{vl[0]}</Tag></span>
              </button>
            </m.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
function fmt(k) { return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }

function Techs({ calc, hub, set, phone, folded, onFold }) {
  const Tlist = calc.techData(), crew = hub.techBy === 'crew';
  const shown = phone && !hub.techAll ? Tlist.slice(0, 3) : Tlist;
  return (
    <Section id="tech" title={crew ? 'By crew' : 'By tech'} count={Tlist.length} tone="ok" sub="Everyone on the crew shares a touch-up. Per $10k uses the crew’s produced revenue." folded={folded} onFold={onFold}
      tools={<Seg id="techby" label="Group by" value={hub.techBy} onChange={x => set({ techBy: x, techAll: false })} options={[['tech', 'Tech'], ['crew', 'Crew']]} />}>
      {!Tlist.length ? <p className="rtu-empty-l">No touch-ups in {calc.rangeLab()}. Pick the crew when you log one and they show here.</p> : <>
        <ul className={'rtu-tbl rtu-techs' + (crew ? ' is-crew' : '')}>
          {!phone && <li className="rtu-tr rtu-th" aria-hidden="true"><span>{crew ? 'Crew' : 'Tech'}</span>{!crew && <span>Crew</span>}<span className="r">Touch-Ups</span><span className="r">Our misses</span><span className="r">Per $10k</span><span>Top cause</span><span>13 weeks</span></li>}
          {shown.map(t => (
            <m.li key={t.id} className="rtu-tr" {...rowIn} layout="position">
              <span className="rtu-who">{crew ? <i className="rtu-gdot is-pri" /> : <span className="rtu-av" aria-hidden="true">{t.name.split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase()}</span>}<b>{t.name}</b>
                {phone && <small>{plural(t.n, 'touch-up', 'touch-ups')}{t.top ? ', ' + t.top : ''}</small>}</span>
              {!phone && !crew && <span className="rtu-mute">{t.crew}</span>}
              {!phone && <b className="r">{t.n}</b>}
              {!phone && <span className="r">{t.our}</span>}
              <span className={'r rtu-rate' + (t.high ? ' is-high' : '')}>{t.rate == null ? (phone ? t.n : <span className="rtu-mute">No revenue</span>) : num(t.rate, 2)}</span>
              {!phone && <span>{t.top}</span>}
              {!phone && <Spark values={t.spark} />}
            </m.li>
          ))}
        </ul>
        {phone && Tlist.length > 3 && <button type="button" className="rtu-more" onClick={() => set({ techAll: !hub.techAll })}>{hub.techAll ? 'Show fewer' : 'See all ' + Tlist.length}</button>}
      </>}
    </Section>
  );
}

function Cluster({ calc, onProblem, folded, onFold }) {
  const C = calc.clusterData();
  const B = C.best;
  return (
    <Section id="clu" title="Where misses cluster" tone="pri" sub="Our misses by cause and crew, no verdict yet counts too" folded={folded} onFold={onFold}>
      {!C.rows.length || !C.cols.length ? <p className="rtu-empty-l">No misses in {calc.rangeLab()}. When “Our miss” touch-ups pile up on one cause and one crew, it shows here.</p> : <>
        <div className="rtu-heat" role="table" aria-label="Misses by cause and crew" style={{ gridTemplateColumns: 'minmax(96px,150px) repeat(' + C.cols.length + ', minmax(0,1fr))' }}>
          <span role="columnheader" />
          {C.cols.map(c => <span key={c.id || '-'} className="rtu-hx" role="columnheader">{c.name}</span>)}
          {C.rows.map(r => (
            <React.Fragment key={r.k}>
              <span className="rtu-hn" role="rowheader">{name(MISS, r.k)}</span>
              {r.cells.map(x => { const a = x.n / Math.max(1, C.max), top = B && x === B.x; return (
                <span key={x.c.id || '-'} role="cell" className={'rtu-hc' + (x.n ? '' : ' is-zero') + (a > 0.5 ? ' is-dark' : '') + (top ? ' is-top' : '')}
                  style={{ '--a': x.n ? (0.14 + a * 0.8).toFixed(2) : 0 }} title={name(MISS, r.k) + ', ' + x.c.name + ': ' + x.n}>{x.n || ''}</span>); })}
            </React.Fragment>
          ))}
        </div>
        <div className="rtu-heatf"><span>{B ? B.x.c.name + ' has ' + B.x.n + ' of the ' + B.tot + ' ' + name(MISS, B.k).toLowerCase() + ' misses.' : 'No cause stands out on one ' + (C.byCrew ? 'crew' : 'tech') + ' yet.'}</span>
          {B && <button type="button" className="rh-btn is-ghost" data-rtu-cluster onClick={() => { const c = B.x.c; onProblem('', { title: name(MISS, B.k) + ' on ' + (c.full || c.name), cause: B.k, scope_crew: c.kind === 'crew' ? c.id : '', scope_tech: c.kind === 'tech' ? c.id : '', link: B.x.ids }); }}>Open a problem</button>}
        </div></>}
    </Section>
  );
}

function Problems({ calc, hub, set, pats, onProblem, folded, onFold }) {
  const list = calc.probList();
  const del = k => { if (T()) T().dismiss(k); snack('Pattern dismissed'); };
  return (
    <Section id="prob" title="Problems and fixes" count={calc.problems.length} tone="pri" sub="Before is the 8 weeks ahead of the fix" folded={folded} onFold={onFold}
      tools={<><Seg id="probf" label="Filter problems" value={hub.probF} onChange={x => set({ probF: x })} options={[['all', 'All'], ['investigating', 'Investigating'], ['measuring', 'Measuring'], ['done', 'Done']]} />
        <button type="button" className="rh-btn is-primary rtu-sm" onClick={() => onProblem('', {})} data-rtu-newprob><Icon name="plus" size={15} /><span>Log a problem</span></button></>}>
      {pats.length > 0 && <div className="rtu-pats" role="group" aria-label="Patterns to look at">
        <h3 className="rtu-pats-h">Patterns to look at</h3>
        <AnimatePresence initial={false}>
          {pats.slice(0, 3).map(p => (
            <m.div key={p.key} className={'rtu-pat is-' + p.tone} layout="position" {...rowIn} exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }} data-rtu-pat={p.key}>
              <i className="rtu-gdot" />
              <div><b>{p.title}</b><p>{p.body}</p>
                <div className="rtu-pat-a"><button type="button" className="rh-btn is-primary rtu-sm" onClick={() => onProblem('', p.pre, p.key)}>Open a problem</button>
                  <button type="button" className="rh-btn is-ghost rtu-sm" onClick={() => del(p.key)}>Dismiss</button></div></div>
            </m.div>
          ))}
        </AnimatePresence>
      </div>}
      {!list.length ? (calc.problems.length ? <div className="rtu-none"><b>None here</b><small>No problems with that result.</small></div>
        : <div className="rtu-none"><b>No problems logged yet</b><small>When a pattern shows up, open a problem: say why it happens, the fix you’re trying and who owns it. The weekly rate before and after the fix tells you if it worked.</small></div>) : (
        <ul className="rtu-tbl rtu-probs">
          <li className="rtu-tr rtu-th" aria-hidden="true"><span>Problem, why and fix</span><span>Owner</span><span>Rate a week</span><span>Result</span></li>
          <AnimatePresence initial={false}>
            {list.map(p => {
              const S2 = calc.probStats(p), sl = PSTAT[p.status] || PSTAT.investigating, fd = String(p.fix_date || '').slice(0, 10);
              return (
                <m.li key={p.id} layout="position" {...rowIn}>
                  <button type="button" className="rtu-tr rtu-prob" data-rtu-prob={p.id} onClick={() => onProblem(p.id, {})}>
                    <span className="rtu-pt"><span className="rtu-ptl"><b>{p.title}</b>{calc.probScope(p).map(x => <Tag key={x}>{x}</Tag>)}<small>{plural(S2.linked, 'touch-up', 'touch-ups')}</small></span>
                      <span className="rtu-why"><b>Why: </b>{p.why || 'Not found yet.'}</span><span className="rtu-why"><b>Fix: </b>{p.fix || 'Not set'}</span></span>
                    <span className="rtu-who">{p.owner_name ? <span className="rtu-av" aria-hidden="true">{p.owner_name.split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase()}</span> : null}
                      <span><b>{p.owner_name || 'No owner'}</b><small>{fd ? 'Since ' + new Date(fd + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Opened ' + new Date(String(p.created_at || '').slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</small></span></span>
                    <span className="rtu-ba"><span>{num(S2.b, 2)} before</span><Icon name="chevron-right" size={14} /><b>{num(S2.a, 2)} {S2.al}</b>
                      <em className={S2.d == null ? '' : S2.d > 0 ? 'is-up' : S2.d < 0 ? 'is-down' : ''}>{S2.dt}</em></span>
                    <span className="rtu-res"><Tag tone={sl[1]}>{sl[0]}</Tag><small>{S2.note}</small></span>
                  </button>
                </m.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Section>
  );
}
