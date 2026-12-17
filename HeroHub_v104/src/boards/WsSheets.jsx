// The Workspace sheets: Change date, Change status, New task, New / Edit project, New / Edit goal. The saves are the
// legacy ones (window.hqWs.data); a delete asks first through the shared confirm (window.hqConfirm).
import React, { useState } from 'react';
import { Sheet } from '../checks/Sheet.jsx';
import { FormSheet, Field, Chips, Opts, Opt, confirmIt } from './forms.jsx';
import { W, okColor } from './store.js';

function DateSheet({ s, close }) {
  const h = W().h, D = W().data, M = window.hqWsModel, t = h.taskById(s.id), td = h.today();
  let fri = M.addDays(M.weekStartOf(td), 4); if (fri <= td) fri = M.addDays(fri, 7);
  const mon = M.addDays(M.weekStartOf(td), 7);
  const opts = [['Today', td], ['Tomorrow', M.addDays(td, 1)], ['This week', fri], ['Next week', mon]];
  const pick = day => { close(); D.setDue(s.id, day); };
  return (
    <Sheet open title="Change date" sub={t ? t.title : ''} onClose={close} className="rb-layer" label="Change date">
      <Opts>
        {opts.map(o => <Opt key={o[0]} onClick={() => pick(o[1])} data={{ 'data-ws-setdue': o[1] }}><span>{o[0]}</span><span className="rb-muted">{h.shortDate(o[1])}</span></Opt>)}
        <label className="rb-opt rb-pick"><span>Pick a date</span><input type="date" data-ws-pickdue defaultValue={(t && t.due) || ''} onChange={e => { if (e.target.value) pick(e.target.value); }} /></label>
        {t && t.due ? <Opt onClick={() => pick('')} data={{ 'data-ws-setdue': '' }}><span>No date</span></Opt> : null}
      </Opts>
    </Sheet>
  );
}

function StatusSheet({ s, close }) {
  const S = W().state, h = W().h, D = W().data, t = h.taskById(s.id);
  const col = t && S.columns.filter(c => c.board_id === t.boardId && c.builtin === 'status')[0];
  const labs = ((col && col.settings && col.settings.labels) || []).filter(l => l && !l.done);
  return (
    <Sheet open title="Change status" sub={t ? t.title : ''} onClose={close} className="rb-layer" label="Change status">
      <Opts>{labs.map(l => {
        const on = !!(t && t.status && t.status.id === l.id), c = okColor(l.color);
        return <Opt key={l.id} on={on} onClick={() => { close(); D.setStatus(s.id, l.id); }} data={{ 'data-ws-setstatus': l.id }}>
          <span><i className="rb-sw" aria-hidden="true" style={c ? { background: c } : undefined} />{l.name || ''}</span>{on ? <span className="rb-muted">Now</span> : null}</Opt>;
      })}</Opts>
    </Sheet>
  );
}

function NewTask({ s, close }) {
  const S = W().state, h = W().h, D = W().data, me = h.me();
  const people = S.boards.map(b => ({ uid: b.owner, name: b.owner === me ? 'Me' : (h.nameOf(b.owner, b.owner_name) || 'Board') }))
    .filter((x, i, a) => a.map(y => y.uid).indexOf(x.uid) === i)
    .sort((a, b) => (a.uid === me ? -1 : b.uid === me ? 1 : a.name.localeCompare(b.name)));
  const [f, setF] = useState({ title: '', due: 'today', dueDay: '', pri: '', owner: people[0] ? people[0].uid : me, project: s.project || '' });
  const set = (k, v) => setF(o => Object.assign({}, o, { [k]: v }));
  const projects = (S.projects || []).filter(p => p.status === 'active').sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return (
    <FormSheet open title="New task" ok="Add task" okBusy="Adding…" name="new" onClose={close} run={async () => (await D.addTask(f)).error}>
      <Field label="Task"><input name="title" required maxLength={300} autoComplete="off" placeholder="What needs doing?" value={f.title} onChange={e => set('title', e.target.value)} data-rc-autofocus /></Field>
      <Chips name="due" label="Due" value={f.dueDay ? '__pick' : f.due} onPick={v => { set('due', v); set('dueDay', ''); }} items={[['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['', 'No date']]} />
      <Field label="Or pick a date"><input type="date" name="dueday" value={f.dueDay} onChange={e => set('dueDay', e.target.value)} /></Field>
      <Chips name="pri" label="Priority" value={f.pri} onPick={v => set('pri', v)} items={[['Urgent', 'Urgent'], ['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['', 'None']]} />
      <Field label="Who’s on it"><select name="owner" value={f.owner} onChange={e => set('owner', e.target.value)}>{people.map(p => <option key={p.uid} value={p.uid}>{p.name}</option>)}</select></Field>
      {S.projOk ? <Field label="Project"><select name="project" value={f.project} onChange={e => set('project', e.target.value)}><option value="">No project</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field> : null}
    </FormSheet>
  );
}

function ProjectForm({ s, close }) {
  const h = W().h, D = W().data, M = window.hqWsModel, me = h.me();
  const p = s.id ? h.projById(s.id) : null, ms = h.managers().slice();
  const owner0 = p ? p.owner : me;
  if (owner0 && !ms.some(x => x.user_id === owner0)) ms.unshift({ user_id: owner0, display_name: h.nameOf(owner0) || 'Lead' });
  const [f, setF] = useState({ name: p ? p.name : '', owner: owner0, members: (p && p.members) || [], due: (p && M.ymd(p.due)) || '', finished: !!(p && p.status === 'done') });
  const set = (k, v) => setF(o => Object.assign({}, o, { [k]: v }));
  const toggle = uid => set('members', f.members.indexOf(uid) >= 0 ? f.members.filter(x => x !== uid) : f.members.concat([uid]));
  const del = p ? <button type="button" className="rh-btn is-ghost rb-danger-t" data-ws-delproj={p.id} onClick={async () => {
    if (!(await confirmIt('Delete “' + p.name + '”? Its tasks stay. They just leave the project.', { danger: true, ok: 'Delete' }))) return;
    const r = await D.delProject(p.id); if (r.error) window.hhToast && window.hhToast(r.error); else close();
  }}><span>Delete</span></button> : null;
  return (
    <FormSheet open title={p ? 'Edit project' : 'New project'} ok={p ? 'Save' : 'Create project'} name="project" onClose={close} left={del}
      run={async () => (await D.saveProject({ id: p ? p.id : null, name: f.name, owner: f.owner, members: f.members, due: f.due, finished: f.finished })).error}>
      <Field label="Name"><input name="name" required maxLength={80} autoComplete="off" placeholder="What’s the project?" value={f.name} onChange={e => set('name', e.target.value)} data-rc-autofocus /></Field>
      <Field label="Lead"><select name="owner" value={f.owner} onChange={e => set('owner', e.target.value)}>{ms.map(x => <option key={x.user_id} value={x.user_id}>{x.user_id === me ? 'Me' : x.display_name}</option>)}</select></Field>
      <fieldset className="rb-chips"><legend>Team</legend><div className="rb-chiprow">{ms.map(x => (
        <label key={x.user_id} className={'rb-chip' + (f.members.indexOf(x.user_id) >= 0 ? ' is-on' : '')}>
          <input type="checkbox" name="members" value={x.user_id} checked={f.members.indexOf(x.user_id) >= 0} onChange={() => toggle(x.user_id)} /><span>{x.user_id === me ? 'Me' : String(x.display_name).split(' ')[0]}</span></label>
      ))}</div></fieldset>
      <Field label="Due"><input type="date" name="due" value={f.due} onChange={e => set('due', e.target.value)} /></Field>
      {p ? <label className="rb-check"><input type="checkbox" name="finished" checked={f.finished} onChange={e => set('finished', e.target.checked)} /><span>Finished</span></label> : null}
    </FormSheet>
  );
}

function GoalForm({ s, close }) {
  const S = W().state, h = W().h, D = W().data;
  const g = s.id ? S.goals.filter(x => x.id === s.id)[0] : null;
  const [f, setF] = useState({ title: g ? g.title : '', target: g ? String(g.target) : '', current: g ? String(g.current) : '0', unit: (g && g.unit) || '' });
  const set = (k, v) => setF(o => Object.assign({}, o, { [k]: v }));
  const del = g ? <button type="button" className="rh-btn is-ghost rb-danger-t" data-ws-delgoal={g.id} onClick={async () => {
    if (!(await confirmIt('Delete the goal “' + g.title + '”?', { danger: true, ok: 'Delete' }))) return;
    const r = await D.delGoal(g.id); if (r.error) window.hhToast && window.hhToast(r.error); else close();
  }}><span>Delete</span></button> : null;
  return (
    <FormSheet open title={g ? 'Edit goal' : 'New goal for ' + h.MONTHS[h.dateOf(h.today()).getMonth()]} ok={g ? 'Save' : 'Add goal'} name="goal" onClose={close} left={del}
      run={async () => (await D.saveGoal({ id: g ? g.id : null, title: f.title, target: f.target, current: f.current, unit: f.unit })).error}>
      <Field label="Goal"><input name="title" required maxLength={80} autoComplete="off" placeholder="Revenue, HOA renewals, quotes closed" value={f.title} onChange={e => set('title', e.target.value)} data-rc-autofocus /></Field>
      <div className="rb-three">
        <Field label="Target"><input name="target" inputMode="decimal" autoComplete="off" value={f.target} onChange={e => set('target', e.target.value)} /></Field>
        <Field label="So far"><input name="current" inputMode="decimal" autoComplete="off" value={f.current} onChange={e => set('current', e.target.value)} /></Field>
        <Field label="Unit"><input name="unit" maxLength={12} autoComplete="off" placeholder="$ or jobs" value={f.unit} onChange={e => set('unit', e.target.value)} /></Field>
      </div>
    </FormSheet>
  );
}

export function WsSheet({ s, close }) {
  if (!s) return null;
  const k = s.kind, key = k + ':' + (s.id || s.project || '');
  if (k === 'date') return <DateSheet key={key} s={s} close={close} />;
  if (k === 'status') return <StatusSheet key={key} s={s} close={close} />;
  if (k === 'new') return <NewTask key={key} s={s} close={close} />;
  if (k === 'project') return <ProjectForm key={key} s={s} close={close} />;
  if (k === 'goal') return <GoalForm key={key} s={s} close={close} />;
  return null;
}
