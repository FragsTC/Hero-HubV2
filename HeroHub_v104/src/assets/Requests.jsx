// Equipment requests: a manager tells someone which tools to bring to an upcoming job. They get a notification and
// tap Got it; the manager sees Waiting / Seen / Overdue. At 6 PM the day before, anything still waiting reminds them.
// The data, the live channel and the saves stay in js/equip-requests.js (window.hqEquip); this draws them.
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Sheet, Icon, Field, FormSheet, useKeep, SPRING, Empty } from './parts.jsx';
import { closeDialog, openDialog } from './dialogs.js';
import { EQ, first, snack, tools, plural } from './data.js';
import { Avatar } from '../home/ui/index.jsx';

const STATE = { waiting: ['warn', 'Waiting'], seen: ['ok', 'Seen'], overdue: ['bad', 'Overdue'] };
const names = r => (r.items || []).map(i => i.name).join(', ');
const errMsg = e => (EQ() ? EQ().errText(e) : String((e && e.message) || e));

function Pill({ r }) {
  const s = EQ().stateOf(r), [tone, text] = STATE[s];
  return <span className={'rx-st is-' + tone}><i />{s === 'seen' && r.seen_at ? 'Seen ' + EQ().fmtTime(r.seen_at) : text}</span>;
}

export function RequestsPanel({ rows, mgr, uid }) {
  const [filter, setFilter] = useState('all');
  if (!EQ()) return <Empty icon="clipboard-check" title="Requests aren’t available" sub="Refresh the app and try again." />;
  const list = mgr ? rows : rows.filter(r => r.assignee === uid);
  const counts = { waiting: 0, seen: 0, overdue: 0 }; list.forEach(r => { counts[EQ().stateOf(r)]++; });
  const shown = list.filter(r => filter === 'all' || EQ().stateOf(r) === filter);
  const t = EQ().today(), tm = EQ().addDays(t, 1);
  const groups = [['Today and tomorrow', r => r.job_date >= t && r.job_date <= tm], ['Upcoming', r => r.job_date > tm], ['Earlier', r => r.job_date < t]];
  const total = list.length;
  return (
    <div className="rx-panel" data-rx-panel="requests">
      <div className="rx-bar">
        <p className="rx-sum">{counts.overdue ? <><b className="rx-bad-t">{counts.overdue}</b> overdue</> : counts.waiting ? <><b>{counts.waiting}</b> waiting</> : total ? <b>All seen</b> : <b>{mgr ? 'No requests yet' : 'Nothing to bring'}</b>}
          {total > 0 && <span className="rx-sum-d">{counts.seen} seen, {counts.waiting} waiting, {counts.overdue} overdue</span>}</p>
        <span className="rx-gap" />
        {mgr && <button type="button" className="rh-btn is-primary" onClick={() => openDialog('requestForm', {})} data-rx-new-request><Icon name="plus" size={15} /><span>Request equipment</span></button>}
      </div>
      {total > 0 && <div className="rx-chips" role="group" aria-label="Show">
        {[['all', 'All'], ['waiting', 'Waiting'], ['seen', 'Seen'], ['overdue', 'Overdue']].map(([k, l]) => (
          <button key={k} type="button" className={'rx-chip' + (filter === k ? ' is-on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)} data-rx-eq-filter={k}>{l}{k !== 'all' && counts[k] ? <b>{counts[k]}</b> : null}</button>
        ))}
      </div>}
      {!shown.length ? <Empty icon="clipboard-check" title={total ? 'Nothing ' + filter + ' right now' : mgr ? 'No requests yet' : 'Nothing to bring'}
        sub={total ? '' : mgr ? 'Tell someone what to bring to a job and they’ll get a notification.' : 'When a manager needs you to bring something, it shows up here.'} />
        : groups.map(([g, fn]) => {
          let gs = shown.filter(fn); if (!gs.length) return null;
          if (g === 'Earlier') gs = gs.slice().reverse();
          return (
            <section key={g} className="rx-group" aria-label={g}><h3>{g}</h3>
              <div className="rx-rows">
                <AnimatePresence initial={false}>
                  {gs.map(r => {
                    const who = mgr ? r.assignee_name : r.created_by_name || 'a manager';
                    return (
                      <m.button key={r.id} type="button" className="rx-row is-req" onClick={() => openDialog('request', { id: r.id })} data-rx-req={r.id}
                        layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
                        <Avatar name={who} />
                        <span className="rx-tx"><b>{names(r)}</b><small>{[mgr ? first(who) : 'from ' + first(who), r.job, EQ().fmtDate(r.job_date)].filter(Boolean).join(', ')}</small></span>
                        <Pill r={r} /><Icon name="chevron-right" size={16} />
                      </m.button>
                    );
                  })}
                </AnimatePresence>
              </div>
            </section>
          );
        })}
    </div>
  );
}

// ---------- one request ----------
export function RequestSheet({ d, mgr, uid }) {
  const open = !!d && d.kind === 'request';
  const live = open && EQ() ? EQ().rows().find(r => r.id === d.id) || null : null;
  const r = useKeep(live);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setBusy(false); }, [open && d.at]);
  useEffect(() => { if (open && !live && EQ() && EQ().loaded()) { snack('That request isn’t here any more.'); closeDialog(); } }, [open, !!live]);
  if (!r) return <Sheet open={false} title="" onClose={closeDialog} />;
  const forMe = r.assignee === uid, boss = (r.created_by_name || 'your manager').split(' ')[0];
  async function ack() {
    if (busy) return; setBusy(true);
    try { await EQ().ack(r.id); snack('Thanks, ' + boss + ' will see you got it.'); closeDialog(); }
    catch (e) { setBusy(false); snack('Couldn’t send that: ' + errMsg(e), { kind: 'error' }); }
  }
  async function cancel() {
    if (!(await window.hqConfirm('Cancel the request for ' + r.assignee_name + '?', { ok: 'Cancel request', cancel: 'Keep it', danger: true }))) return;
    closeDialog();
    try {
      await EQ().cancel(r.id);
      snack('Cancelled the request for ' + r.assignee_name, { action: 'Undo', onAction: () => EQ().undoCancel(r.id).catch(e => snack('Couldn’t undo: ' + errMsg(e), { kind: 'error' })) });
    } catch (e) { EQ().reload(); snack('Couldn’t cancel: ' + errMsg(e), { kind: 'error' }); }
  }
  const title = forMe ? 'Bring for ' + r.job : r.assignee_name + ', ' + r.job;
  return (
    <Sheet open={open} title={title} sub={EQ().fmtDate(r.job_date) + ', ' + (forMe ? 'from ' + (r.created_by_name || 'a manager') : 'for ' + r.assignee_name)} onClose={closeDialog} className="rx-layer" label={title}
      footer={<div className="rx-foot"><div className="rc-acts">
        {mgr && !forMe && <button type="button" className="rh-btn is-ghost rx-danger-t" onClick={cancel} data-rx-cancel-req><span>Cancel request</span></button>}
        {mgr && <button type="button" className="rh-btn is-ghost" onClick={() => openDialog('requestForm', { id: r.id })} data-rx-edit-req><span>Edit</span></button>}
        <button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Close</span></button>
        {forMe && r.status === 'waiting' && <button type="button" className="rh-btn is-primary" onClick={ack} disabled={busy} data-rx-ack><Icon name="check" size={15} /><span>{busy ? 'Sending…' : 'Got it'}</span></button>}
      </div></div>}>
      <div className="rx-form" data-rx-dialog="request">
        <div className="rx-items">
          {(r.items || []).map((it, k) => (
            <label key={k} className="rx-check is-row"><input type="checkbox" checked={!!it.packed} disabled={!forMe || r.status === 'cancelled'} data-rx-pack={k}
              onChange={e => EQ().pack(r.id, k, e.target.checked).catch(err => snack('Couldn’t save that: ' + errMsg(err), { kind: 'error' }))} />
              <span><b>{it.name}</b>{it.asset && <small>{it.asset}</small>}</span></label>
          ))}
        </div>
        {r.note && <blockquote className="rx-quote">{r.note}</blockquote>}
        {forMe ? <p className="rx-help">{r.status === 'waiting' ? 'Ticking items is optional. Tap Got it so ' + boss + ' knows you saw this.' : 'You saw this ' + EQ().fmtTime(r.seen_at) + '.'}</p>
          : <div className="rx-status"><Pill r={r} /><p className="rx-help">{r.status === 'seen' ? r.assignee_name + ' tapped Got it.' : 'If it’s still not seen by 6 PM the day before, ' + (first(r.assignee_name) || 'they') + ' gets a reminder and you get a notification.'}</p></div>}
      </div>
    </Sheet>
  );
}

// ---------- new or edit (managers) ----------
export function RequestForm({ d }) {
  const open = !!d && d.kind === 'requestForm';
  const edit = open && d.id && EQ() ? EQ().rows().find(r => r.id === d.id) || null : null;
  const [staff, setStaff] = useState([]), [who, setWho] = useState([]), [items, setItems] = useState([]);
  const [job, setJob] = useState(''), [date, setDate] = useState(''), [note, setNote] = useState('');
  const [pick, setPick] = useState(null), [q, setQ] = useState('');
  const gear = useMemo(() => (open ? tools().map(a => ({ name: a.asset || a.tag, asset: a.tag, out: /out/i.test(a.status || '') && a.employee ? a.employee : '', bad: /repair|broken|damag/i.test((a.status || '') + ' ' + (a.condition || '')) }))
    .sort((a, b) => a.name.localeCompare(b.name)) : []), [open && d.at]);
  useEffect(() => {
    if (!open || !EQ()) return;
    const t = EQ().today();
    setWho(edit ? [edit.assignee] : []); setItems(edit ? edit.items.map(i => ({ name: i.name, asset: i.asset || null, packed: !!i.packed })) : []);
    setJob(edit ? edit.job : ''); setDate(edit ? edit.job_date : EQ().addDays(t, 1)); setNote(edit ? edit.note || '' : ''); setPick(null); setQ('');
    EQ().staff().then(s => setStaff(s || []));
  }, [open && d.at]);
  const nameOf = u => { const s = staff.find(x => x.user_id === u); return s ? s.display_name || s.email || '' : ''; };
  const ql = q.trim().toLowerCase();
  const opts = pick === 'who' ? staff.filter(s => who.indexOf(s.user_id) < 0 && (!ql || String(s.display_name || s.email).toLowerCase().indexOf(ql) >= 0)).slice(0, 30)
    : pick === 'item' ? gear.filter(g => !items.some(i => i.asset === g.asset) && (!ql || (g.name + ' ' + g.asset).toLowerCase().indexOf(ql) >= 0)).slice(0, 30) : [];
  function choose(o) {
    if (pick === 'who') setWho(w => w.concat([o.user_id]));
    else if (o === 'other') { if (q.trim()) setItems(x => x.concat([{ name: q.trim().slice(0, 80), asset: null, packed: false }])); }
    else setItems(x => x.concat([{ name: o.name, asset: o.asset, packed: false }]));
    setPick(null); setQ('');
  }
  async function run() {
    const t = EQ().today(), past = date < t && !(edit && date === edit.job_date);
    const why = !edit && !who.length ? 'Pick who it’s for.' : !items.length ? 'Add at least one item.' : !job.trim() ? 'Add the job.' : !date ? 'Pick the date.' : past ? 'Pick today or a later date.' : '';
    if (why) { const e = new Error(why); e.plain = true; throw e; }
    try { await EQ().save({ assignees: who, items, job: job.trim(), date, note: note.trim() }, edit ? edit.id : null); }
    catch (e) { const x = new Error('Couldn’t send: ' + errMsg(e)); x.plain = true; throw x; }
    snack(edit ? 'Request updated' : 'Sent to ' + who.map(u => first(nameOf(u))).join(', '));
  }
  return (
    <FormSheet open={open} title={edit ? 'Edit equipment request' : 'Equipment request'} sub={edit ? 'For ' + edit.assignee_name : ''} ok={edit ? 'Save' : 'Send request'} run={run} name="requestForm">
      {!edit && <Field label="For" as="div"><div className="rx-tokens">
        {who.map(u => <span key={u} className="rx-token">{nameOf(u)}<button type="button" aria-label={'Remove ' + nameOf(u)} onClick={() => setWho(w => w.filter(x => x !== u))}><Icon name="x" size={13} /></button></span>)}
        <button type="button" className="rx-token is-add" onClick={() => { setPick('who'); setQ(''); }} data-rx-add="who">+ Person</button>
      </div></Field>}
      <Field label="Bring" as="div"><div className="rx-tokens">
        {items.map((it, k) => {
          const g = it.asset ? gear.find(x => x.asset === it.asset) : null;
          return <span key={k} className="rx-token">{it.name}{it.asset ? <small>{it.asset}</small> : null}{g && g.out ? <em>with {first(g.out)}</em> : null}
            <button type="button" aria-label={'Remove ' + it.name} onClick={() => setItems(x => x.filter((_, j) => j !== k))}><Icon name="x" size={13} /></button></span>;
        })}
        <button type="button" className="rx-token is-add" onClick={() => { setPick('item'); setQ(''); }} data-rx-add="item">+ Equipment</button>
      </div></Field>
      <AnimatePresence initial={false}>
        {pick && <m.div className="rx-pick" key={pick} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
          <input type="search" className="rx-input" value={q} autoFocus onChange={e => setQ(e.target.value)} placeholder={pick === 'who' ? 'Search people' : 'Search equipment, or type something else'} aria-label="Search" data-rx-pick-q
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (opts[0]) choose(opts[0]); else if (pick === 'item' && q.trim()) choose('other'); } if (e.key === 'Escape') { e.stopPropagation(); setPick(null); } }} />
          <div className="rx-opts" role="listbox">
            {opts.map(o => pick === 'who'
              ? <button key={o.user_id} type="button" role="option" aria-selected="false" className="rx-opt" onClick={() => choose(o)}><Avatar name={o.display_name} />{o.display_name || o.email}</button>
              : <button key={o.asset} type="button" role="option" aria-selected="false" className="rx-opt" onClick={() => choose(o)}><Icon name="tool" size={15} /><span>{o.name} <small>{o.asset}</small></span>{o.out ? <em>with {o.out}</em> : o.bad ? <em className="is-bad">Needs repair</em> : null}</button>)}
            {pick === 'item' && q.trim() && <button type="button" role="option" aria-selected="false" className="rx-opt is-other" onClick={() => choose('other')}><Icon name="plus" size={15} />Add “{q.trim()}”</button>}
            {!opts.length && !(pick === 'item' && q.trim()) && <p className="rx-help">{pick === 'who' ? 'Nobody else to add.' : 'Type the item to add it.'}</p>}
          </div>
        </m.div>}
      </AnimatePresence>
      <Field label="Job"><input className="rx-input" value={job} onChange={e => setJob(e.target.value)} maxLength={120} placeholder="e.g. Johnson HOA, 412 Oak St" data-rx-job /></Field>
      <Field label="Date"><input className="rx-input" type="date" value={date} min={EQ() ? EQ().today() : undefined} onChange={e => setDate(e.target.value)} data-rx-date /></Field>
      <Field label="Note" hint="Optional"><textarea className="rx-input" rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={500} /></Field>
      {!edit && who.length > 1 && <p className="rx-help">Each person gets their own request: {plural(who.length, 'request')}.</p>}
    </FormSheet>
  );
}
