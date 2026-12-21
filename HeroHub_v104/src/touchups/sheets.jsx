// The Touch-Ups dialogs, all in React, all in the app's sheet (from the bottom on a phone, from the right on a laptop):
// one touch-up (steps, details, the manager's verdict, return visit, cost and problem), Log a touch-up, one problem
// (log or edit), and the labor rate. Same fields, rules and messages as the legacy dialogs in js/touchups.js; the
// saves are still that file's (window.hqTouchups), so the rules live in one place.
// Delete asks once, inside the sheet: a second tap on "Delete" does it.
import React, { useEffect, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence } from 'motion/react';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Crew, DateField, Field, Opts, Tag, initials } from './parts.jsx';
import { MISS, PSTAT, SRC, T, VERDICT, errText, first, fmtDate, late, money, name, plural, reportedOn, st, today } from './data.js';

function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
// Delete with one confirm step in the footer: the first tap turns the button into "Tap again to delete".
function DeleteBtn({ onDelete, what, busy }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return undefined; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return (
    <m.button type="button" className={'rh-btn is-ghost rtu-del' + (sure ? ' is-sure' : '')} disabled={busy} onClick={() => (sure ? onDelete() : setSure(true))}
      aria-label={sure ? 'Tap again to delete this ' + what : 'Delete this ' + what} whileTap={{ scale: 0.97 }}>
      <Icon name="trash" size={15} /><span>{sure ? 'Tap again to delete' : 'Delete'}</span>
    </m.button>
  );
}
function useStaff(open) {
  const [list, setList] = useState(null);
  useEffect(() => {
    if (!open || list || !T()) return undefined;
    let live = true;
    Promise.resolve(T().staff()).then(r => { if (live) setList(r || []); }).catch(() => { if (live) setList([]); });
    return () => { live = false; };
  }, [open]);
  return list;
}
const Sel = ({ id, value, onChange, opts }) => (
  <span className="rtu-sel"><select id={id} value={value || ''} onChange={e => onChange(e.target.value)}>{opts.map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select><Icon name="chevron-down" size={16} /></span>
);
function numIn(v, max) { const s = String(v == null ? '' : v).trim(); if (s === '') return ''; const x = Number(s); return !isFinite(x) || x < 0 || x > max ? NaN : x; }

// ---------------------------------------------------------------------------------------------------------------------
// One touch-up
export function Detail({ r, mgr, calc, onClose, snack }) {
  const open = !!r;
  const staff = useStaff(open && mgr);
  const [v, setV] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const id = r ? r.id : '';
  useEffect(() => {
    if (!r) return;
    setV({ verdict: r.verdict || '', schedDate: r.schedDate || '', schedWho: r.schedWho || '', crewId: r.crewId || '', costMin: r.costMin == null ? '' : String(r.costMin),
      costPeople: r.costPeople == null ? '' : String(r.costPeople), costRefund: r.costRefund == null ? '' : String(r.costRefund), problemId: r.problemId || '' });
    setErr(''); setBusy(false);
  }, [id]);
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  const s = r ? st(r) : 'open';

  async function run(fn, done) {
    setBusy(true); setErr('');
    try { await fn(); snack(done); onClose(); } catch (e) { setErr('Couldn’t save: ' + errText(e)); } finally { setBusy(false); }
  }
  function changes(fix) {
    const ch = { verdict: v.verdict || '' };
    if (calc.crews.length) ch.crewId = v.crewId || '';
    const mi = numIn(v.costMin, 1440), pp = numIn(v.costPeople, 20), f = numIn(v.costRefund, 100000);
    if ([mi, pp, f].some(x => typeof x === 'number' && isNaN(x))) return { bad: 'Check the cost numbers.' };
    ch.costMin = mi; ch.costPeople = pp; ch.costRefund = f;
    if (calc.problems.length) ch.problemId = v.problemId || '';
    if (s !== 'fixed') { ch.schedDate = v.schedDate || ''; ch.schedWho = v.schedWho || ''; ch.status = v.schedDate ? 'scheduled' : 'open'; }
    if (fix) { ch.status = 'fixed'; ch.fixedOn = today(); ch.fixedBy = v.schedWho || r.schedWho || ((window.authUser || {}).username || ''); }
    return ch;
  }
  function save(fix) {
    const ch = changes(fix);
    if (ch.bad) { setErr(ch.bad); return; }
    run(() => T().save(r.id, ch), fix ? 'Marked fixed' : ch.status === 'scheduled' && s === 'open' ? 'Scheduled for ' + fmtDate(ch.schedDate) : 'Touch-up saved');
  }
  const reopen = () => run(() => T().save(r.id, { status: r.schedDate ? 'scheduled' : 'open', fixedOn: '', fixedBy: '' }), 'Reopened');
  const del = () => run(() => T().remove(r.id), 'Touch-up deleted');
  function photo(p) {
    Promise.resolve(T().photoUrl(p)).then(u => { if (u) window.open(u, '_blank', 'noopener'); else snack('That photo couldn’t be opened.', { kind: 'error' }); })
      .catch(() => snack('That photo couldn’t be opened.', { kind: 'error' }));
  }

  const src = r ? name(SRC, r.source) : '';
  const tmp = r ? Object.assign({}, r, { costMin: v.costMin, costPeople: v.costPeople, costRefund: v.costRefund }) : null;
  const footer = !r ? null : !mgr ? <Button kind="ghost" onClick={onClose}>Close</Button> : (
    <div className="rc-acts rtu-acts">
      <DeleteBtn what="touch-up" busy={busy} onDelete={del} />
      {s === 'fixed' ? <Button kind="ghost" busy={busy} onClick={reopen}>Reopen</Button> : <Button kind="ghost" busy={busy} onClick={() => save(true)}>Mark fixed</Button>}
      <Button busy={busy} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save'}</Button>
    </div>
  );
  return (
    <Sheet open={open} title="Touch-up" label={r ? 'Touch-up: ' + (r.customer || '') : 'Touch-up'} onClose={onClose} footer={footer} className="rtu-layer">
      {r && <div className="rtu-detail" data-rtu-detail={r.id}>
        <div className="rtu-dh">
          <div><h3>{r.customer || 'Touch-Up'}</h3>{r.address && <p>{r.address}</p>}{r.issue && <p className="rtu-issue">{r.issue}</p>}</div>
          {late(r) && <Tag tone="bad">Overdue</Tag>}
        </div>
        <ol className="rtu-steps" aria-label="Progress">
          <li className="is-done"><i />Reported {fmtDate(reportedOn(r))}</li>
          <li className={s === 'open' ? 'is-now' : 'is-done'}><i />{s === 'open' ? 'Schedule' : 'Scheduled' + (r.schedDate ? ' ' + fmtDate(r.schedDate) : '')}</li>
          <li className={s === 'fixed' ? 'is-done' : s === 'scheduled' ? 'is-now' : ''}><i />{s === 'fixed' ? 'Fixed' + (r.fixedOn ? ' ' + fmtDate(r.fixedOn) : '') : 'Fixed'}</li>
        </ol>
        {(r.miss || []).length > 0 && <div className="rtu-tags">{r.miss.map(k => <Tag key={k}>{name(MISS, k) || k}</Tag>)}</div>}
        <dl className="rtu-kv">
          {src && <><dt>Came in by</dt><dd>{src}</dd></>}
          {r.smJob && <><dt>ServiceMinder</dt><dd>{r.smJob}</dd></>}
          {r.jobDate && <><dt>Original job</dt><dd>{fmtDate(r.jobDate)}</dd></>}
          <dt>Crew</dt><dd><span className="rtu-crewline"><Crew names={r.crewNames} max={4} /><span>{(r.crewNames || []).join(', ') || ''}</span></span></dd>
          {mgr && r.byName && <><dt>Logged by</dt><dd>{r.byName}</dd></>}
          {(r.photos || []).length > 0 && <><dt>Photos</dt><dd>{r.photos.map((p, i) => <button key={p} type="button" className="rtu-link" onClick={() => photo(p)}>Photo {i + 1}</button>)}</dd></>}
        </dl>
        {mgr ? (
          <div className="rc-form rtu-form">
            <div className="rtu-fgroup">
              <span className="rtu-fl" id="rtu-v-lab">Verdict <small>Only “Our miss” costs the crew the +5 no touch-ups bonus.</small></span>
              <Opts id="rtu-verdict" labelledBy="rtu-v-lab" list={VERDICT} value={v.verdict} onChange={x => set('verdict', x)} />
            </div>
            {s !== 'fixed' && (
              <div className="rc-two">
                <DateField id="rtu-sched" label="Return visit" value={v.schedDate} min={today()} onChange={x => set('schedDate', x)} onBad={setErr} />
                <Field label="Who’s going (optional)"><Sel id="rtu-who" value={v.schedWho} onChange={x => set('schedWho', x)}
                  opts={[['', staff ? 'Not set' : 'Loading the team…']].concat((staff || []).map(p => [p.display_name || '', p.display_name || p.email]))} /></Field>
              </div>
            )}
            {calc.crews.length > 0 && <Field label="Crew"><Sel id="rtu-crewid" value={v.crewId} onChange={x => set('crewId', x)} opts={[['', 'Not set']].concat(calc.crews.map(c => [c.id, c.name]))} /></Field>}
            <div className="rtu-fgroup">
              <span className="rtu-fl">Cost of the return visit <small>{calc.laborRate ? 'At ' + money(calc.laborRate) + ' an hour' + (calc.hasCost(tmp) ? ', this one cost ' + money(calc.costOf(tmp)) : '') + '.' : 'Set a labor rate on the page to turn time into dollars.'}</small></span>
              <div className="rtu-three">
                <Field label="Minutes" className="rc-field"><input id="rtu-cmin" type="number" inputMode="numeric" min="0" max="1440" step="5" placeholder="On site" value={v.costMin || ''} onChange={e => set('costMin', e.target.value)} /></Field>
                <Field label="People" className="rc-field"><input id="rtu-cppl" type="number" inputMode="numeric" min="0" max="20" step="1" placeholder="Sent" value={v.costPeople || ''} onChange={e => set('costPeople', e.target.value)} /></Field>
                <Field label="Refund or credit" className="rc-field"><input id="rtu-cref" type="number" inputMode="decimal" min="0" max="100000" step="1" placeholder="Dollars" value={v.costRefund || ''} onChange={e => set('costRefund', e.target.value)} /></Field>
              </div>
            </div>
            {calc.problems.length > 0 && <Field label="Problem"><Sel id="rtu-prob" value={v.problemId} onChange={x => set('problemId', x)} opts={[['', 'Not linked']].concat(calc.problems.map(p => [p.id, p.title]))} /></Field>}
            <Err text={err} />
          </div>
        ) : (
          <p className="rtu-quiet">{r.verdict === 'not' || r.verdict === 'good' ? 'This one doesn’t count against your bonus.' : r.verdict === 'our' ? 'Marked “Our miss”, so it counts against the +5 for that week.' : 'A manager hasn’t given a verdict yet.'}</p>
        )}
      </div>}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Log a touch-up
const BLANK = () => ({ customer: '', address: '', miss: [], issue: '', source: '', jobDate: '', smJob: '', crewId: '', crew: [] });
export function LogForm({ open, crews, onClose, onSaved, snack }) {
  const staff = useStaff(open);
  const [v, setV] = useState(BLANK);
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fileIn = useRef(null);
  useEffect(() => { if (open) { setV(BLANK()); setFiles([]); setErr(''); setBusy(false); } }, [open]);
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  const techs = (staff || []).filter(p => !/^(sales)$/.test(String(p.role || '')));
  async function submit() {
    const customer = v.customer.trim(), address = v.address.trim();
    if (!customer || !address || !v.miss.length) {
      setErr(!customer ? 'Add the customer’s name.' : !address ? 'Add the address.' : 'Pick what was missed.');
      const f = document.querySelector(!customer ? '#rtu-customer' : !address ? '#rtu-address' : '#rtu-miss [data-v]'); if (f) f.focus();
      return;
    }
    setBusy(true); setErr('');
    const picked = techs.filter(p => v.crew.indexOf(p.user_id) >= 0);
    try {
      await T().create({ customer, address, miss: v.miss, issue: v.issue.trim(), source: v.source, smJob: v.smJob.trim(), jobDate: v.jobDate,
        crew: picked.map(p => p.user_id), crewNames: picked.map(p => p.display_name || p.email || ''), crewId: v.crewId }, files);
      snack('Touch-up logged' + (picked.length ? '. The crew has been told.' : ''));
      onSaved(); onClose();
    } catch (e) { setErr('Couldn’t log it: ' + errText(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} title="Log a touch-up" onClose={onClose} className="rtu-layer"
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button busy={busy} onClick={submit}>{busy ? 'Logging…' : 'Log touch-up'}</Button></>}>
      <form className="rc-form rtu-form" onSubmit={e => { e.preventDefault(); submit(); }} noValidate data-rtu-form="log">
        <Field label="Customer name" req className="rc-field"><input id="rtu-customer" data-rc-autofocus maxLength={120} autoComplete="off" autoCapitalize="words" placeholder="First and last name" value={v.customer} onChange={e => set('customer', e.target.value)} /></Field>
        <Field label="Address" req className="rc-field"><input id="rtu-address" maxLength={200} autoComplete="off" placeholder="Street, city" value={v.address} onChange={e => set('address', e.target.value)} /></Field>
        <div className="rtu-fgroup"><span className="rtu-fl" id="rtu-miss-lab">What was missed<i className="rtu-req" aria-hidden="true"> *</i></span>
          <Opts id="rtu-miss" labelledBy="rtu-miss-lab" multi list={MISS} value={v.miss} onChange={x => set('miss', x)} /></div>
        <Field label="Details (optional)" className="rc-field"><textarea id="rtu-issue" rows={2} maxLength={500} placeholder="Which windows, what the customer said" value={v.issue} onChange={e => set('issue', e.target.value)} /></Field>
        <div className="rtu-fgroup"><span className="rtu-fl" id="rtu-src-lab">Came in by</span>
          <Opts id="rtu-src" labelledBy="rtu-src-lab" icons list={SRC} value={v.source} onChange={x => set('source', x)} /></div>
        <div className="rc-two">
          <DateField id="rtu-job" label="Original job" value={v.jobDate} max={today()} onChange={x => set('jobDate', x)} onBad={setErr} />
          <Field label="ServiceMinder job (optional)" className="rc-field"><input id="rtu-sm" maxLength={40} autoComplete="off" placeholder="Job number" value={v.smJob} onChange={e => set('smJob', e.target.value)} /></Field>
        </div>
        {crews.length > 0 && <div className="rtu-fgroup"><span className="rtu-fl" id="rtu-team-lab">Crew</span>
          <Opts id="rtu-team" labelledBy="rtu-team-lab" list={crews.map(c => [c.id, c.name])} value={v.crewId} onChange={x => set('crewId', x)} /></div>}
        <div className="rtu-fgroup"><span className="rtu-fl" id="rtu-crew-lab">{crews.length ? 'Who was on the job' : 'Crew'}</span>
          {!staff ? <span className="rtu-quiet">Loading the team…</span> : !techs.length ? <span className="rtu-quiet">Couldn’t load the team.</span> :
            <Opts id="rtu-crew" labelledBy="rtu-crew-lab" multi value={v.crew} onChange={x => set('crew', x)}
              list={techs.map(p => { const n = p.display_name || p.email || ''; const o = [p.user_id, first(n)]; o.lead = <span className="rtu-av" aria-hidden="true">{initials(n)}</span>; return o; })} />}
        </div>
        <label className="rc-addphoto rtu-photo" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (fileIn.current) fileIn.current.click(); } }}>
          <input ref={fileIn} id="rtu-photos" type="file" accept="image/*" multiple hidden onChange={e => setFiles(Array.prototype.slice.call(e.target.files || []))} />
          <Icon name="camera" size={20} />
          <span><b>{files.length ? plural(files.length, 'photo', 'photos') + ' added' : 'Add a photo'}</b><small>Optional</small></span>
        </label>
        <Err text={err} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// One problem: log a new one (maybe from a pattern, with touch-ups to link) or edit one.
export function ProblemForm({ ask, calc, me, onClose, onSaved, snack }) {
  const open = !!ask;
  const p = ask && ask.id ? calc.problems.find(x => x.id === ask.id) || null : null;
  const staff = useStaff(open);
  const [v, setV] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ask) return;
    const base = p || Object.assign({ title: '', cause: '', scope_crew: '', scope_tech: '', why: '', fix: '', owner: me, status: 'investigating', fix_date: '', review_date: '', result_note: '' }, ask.pre || {});
    setV({ title: base.title || '', cause: base.cause || '', scope_crew: base.scope_crew || '', scope_tech: base.scope_tech || '', why: base.why || '', fix: base.fix || '', owner: base.owner || '',
      status: base.status || 'investigating', fix_date: String(base.fix_date || '').slice(0, 10), review_date: String(base.review_date || '').slice(0, 10), result_note: base.result_note || '' });
    setErr(''); setBusy(false);
  }, [ask]);
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  const link = !p && ask && ask.pre && ask.pre.link ? ask.pre.link : null;
  async function submit() {
    const d = Object.assign({}, v, { title: (v.title || '').trim(), why: (v.why || '').trim(), fix: (v.fix || '').trim(), result_note: (v.result_note || '').trim(), status: v.status || 'investigating' });
    if (!d.title) { setErr('Give the problem a short title.'); const f = document.getElementById('rtu-ptitle'); if (f) f.focus(); return; }
    if (link) d.link = link;
    setBusy(true); setErr('');
    try { await T().saveProblem(p ? p.id : null, d, ask.patKey || ''); snack(p ? 'Problem saved' : 'Problem logged'); onSaved(); onClose(); }
    catch (e) { setErr('Couldn’t save: ' + errText(e)); } finally { setBusy(false); }
  }
  async function del() {
    setBusy(true);
    try { await T().removeProblem(p.id); snack('Problem deleted'); onClose(); } catch (e) { setErr('Couldn’t delete: ' + errText(e)); } finally { setBusy(false); }
  }
  const people = staff || [];
  return (
    <Sheet open={open} title={p ? 'Problem' : 'Log a problem'} onClose={onClose} className="rtu-layer"
      footer={<div className="rc-acts rtu-acts">{p && <DeleteBtn what="problem" busy={busy} onDelete={del} />}<Button kind="ghost" onClick={onClose}>Cancel</Button><Button busy={busy} onClick={submit}>{busy ? 'Saving…' : p ? 'Save' : 'Log problem'}</Button></div>}>
      {open && <form className="rc-form rtu-form" onSubmit={e => { e.preventDefault(); submit(); }} noValidate data-rtu-form="problem">
        <Field label="Problem" req className="rc-field"><input id="rtu-ptitle" data-rc-autofocus maxLength={120} autoComplete="off" placeholder="What keeps going wrong" value={v.title || ''} onChange={e => set('title', e.target.value)} /></Field>
        <div className="rtu-fgroup"><span className="rtu-fl" id="rtu-pc-lab">Cause</span><Opts id="rtu-pcause" labelledBy="rtu-pc-lab" list={MISS} value={v.cause} onChange={x => set('cause', x)} /></div>
        <div className="rc-two">
          {calc.crews.length > 0 && <Field label="Crew (optional)"><Sel id="rtu-pcrew" value={v.scope_crew} onChange={x => set('scope_crew', x)} opts={[['', 'Any crew']].concat(calc.crews.map(c => [c.id, c.name]))} /></Field>}
          <Field label="Tech (optional)"><Sel id="rtu-ptech" value={v.scope_tech} onChange={x => set('scope_tech', x)} opts={[['', 'Any tech']].concat(people.filter(s => !/^(sales)$/.test(String(s.role || ''))).map(s => [s.user_id, s.display_name || s.email]))} /></Field>
        </div>
        <Field label="Why it happens" className="rc-field"><textarea id="rtu-pwhy" rows={2} maxLength={1000} placeholder="What you found, or how you’ll find out" value={v.why || ''} onChange={e => set('why', e.target.value)} /></Field>
        <Field label="The fix" className="rc-field"><textarea id="rtu-pfix" rows={2} maxLength={1000} placeholder="What the crews will do differently" value={v.fix || ''} onChange={e => set('fix', e.target.value)} /></Field>
        <Field label="Owner"><Sel id="rtu-powner" value={v.owner} onChange={x => set('owner', x)} opts={[['', 'No owner']].concat(people.map(s => [s.user_id, s.display_name || s.email]))} /></Field>
        <div className="rtu-fgroup"><span className="rtu-fl" id="rtu-ps-lab">Result</span>
          <Opts id="rtu-pst" labelledBy="rtu-ps-lab" list={Object.keys(PSTAT).map(k => [k, PSTAT[k][0]])} value={v.status} onChange={x => set('status', x || v.status)} /></div>
        <div className="rc-two">
          <DateField id="rtu-pfixd" label="Fix started" value={v.fix_date} onChange={x => set('fix_date', x)} />
          <DateField id="rtu-prev" label="Review on" value={v.review_date} onChange={x => set('review_date', x)} />
        </div>
        <Field label="Result note (optional)" className="rc-field"><input id="rtu-pnote" maxLength={300} autoComplete="off" placeholder="What the numbers showed" value={v.result_note || ''} onChange={e => set('result_note', e.target.value)} /></Field>
        {link && link.length > 0 && <p className="rtu-quiet">{plural(link.length, 'touch-up', 'touch-ups')} will be linked to this problem.</p>}
        <Err text={err} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The labor rate behind touch-up cost (app_settings 'touchup_labor_rate').
export function RateForm({ open, rate, onClose, snack }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setV(rate ? String(rate) : ''); setErr(''); setBusy(false); } }, [open]);
  async function submit() {
    const raw = String(v).trim(), r = Number(raw);
    if (!raw || isNaN(r)) { setErr('Enter the labor rate in dollars an hour.'); return; }
    if (r === 0) { setErr('A labor rate can’t be 0. Enter what an hour of a tech’s time costs, from $0.50 to $500.'); return; }
    if (r < 0.5 || r > 500) { setErr('Enter a rate from $0.50 to $500 an hour.'); return; }
    setBusy(true);
    try { await T().saveRate(r); snack('Labor rate saved'); onClose(); } catch (e) { setErr('Couldn’t save: ' + errText(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} title="Labor rate" onClose={onClose} className="rtu-layer"
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button busy={busy} onClick={submit}>{busy ? 'Saving…' : 'Save'}</Button></>}>
      <form className="rc-form rtu-form" onSubmit={e => { e.preventDefault(); submit(); }} noValidate data-rtu-form="rate">
        <Field label="Labor rate, dollars an hour" className="rc-field"><input id="rtu-rate" data-rc-autofocus type="number" inputMode="decimal" min="0.5" max="500" step="0.5" placeholder="Loaded hourly cost" value={v} onChange={e => { setErr(''); setV(e.target.value); }} /></Field>
        <p className="rtu-quiet">Cost of a touch-up = return-visit minutes ÷ 60 × people sent × this rate, plus any refund or credit.</p>
        <Err text={err} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}
