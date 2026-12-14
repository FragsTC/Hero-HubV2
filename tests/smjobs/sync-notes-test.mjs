// Unit tests for the descriptions-and-notes step (docs/edge-functions/hub-sm-sync/sm-notes.js), with fake ServiceMinder
// and database callers. Run: node tests/smjobs/sync-notes-test.mjs   Made-up data only; no network.
import { runNotes } from '../../docs/edge-functions/hub-sm-sync/sm-notes.js';
import { SmError } from '../../docs/edge-functions/hub-sm-sync/sm-run.js';

let fails = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS ' + name);
  else { fails++; console.log('FAIL ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
const no = (m) => Object.assign(new SmError(m), { result: true });

// proposals: { id: reply | Error }. Records every call.
function fakes(todo, proposals) {
  const calls = { sm: [], todo: [], save: [] };
  const sm = async (controller, action, params) => {
    calls.sm.push({ controller, action, params });
    const p = proposals[params.Id];
    if (p instanceof Error) throw p;
    if (p === undefined) throw new Error('unexpected proposal ' + params.Id);
    return p;
  };
  const db = {
    todo: async (run, limit) => { calls.todo.push({ run, limit }); return { data: todo, error: null }; },
    save: async (run, notes) => { calls.save.push({ run, notes }); return { error: null }; },
  };
  return { sm, db, calls };
}
const own = (lineId, desc) => ({ ResultCode: 0, ProposalLines: [{ Id: lineId, LineDescription: desc, Part: { Description: '' } }], ProposalNotes: [] });
const root = (cust, internal) => ({ ResultCode: 0, CustomerNotes: cust, ProposalNotes: internal.map((n, i) => ({ Note: n, CreatedAt: '2027-03-0' + (i + 1) })) });

// fetches_own_and_root, read only, one endpoint
{
  const f = fakes([{ id: 1, proposal_id: 11, root_proposal_id: 12 }], { 11: own(101, 'Zz snake the drain'), 12: root('Zz knock first', ['Zz dog in yard']) });
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  check('fetches_own_and_root', r.jobs === 1 && r.calls === 2 && r.error === '', r);
  check('only proposal/details is called', f.calls.sm.every((c) => c.controller === 'proposal' && c.action === 'details' && Object.keys(c.params).join() === 'Id'), f.calls.sm);
  const n = f.calls.save[0].notes[0];
  check('saved shape', f.calls.save.length === 1 && f.calls.save[0].run === 7 && n.id === 1 && n.notes.lines['101'].desc === 'Zz snake the drain' &&
    n.notes.cust === 'Zz knock first' && n.notes.internal.join() === 'Zz dog in yard', f.calls.save);
}

// shared_root_fetched_once (a recurring customer's jobs share the accepted proposal)
{
  const f = fakes([{ id: 1, proposal_id: 11, root_proposal_id: 20 }, { id: 2, proposal_id: 12, root_proposal_id: 20 }],
    { 11: own(101, 'Zz a'), 12: own(102, 'Zz b'), 20: root('Zz shared', []) });
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  check('shared_root_fetched_once', r.calls === 3 && r.jobs === 2 && f.calls.save[0].notes.every((x) => x.notes.cust === 'Zz shared'), r);
}

// no_proposals_no_calls: the job is still saved (as empty) so it is not asked for again
{
  const f = fakes([{ id: 1, proposal_id: null, root_proposal_id: null }, { id: 2, proposal_id: 0, root_proposal_id: -1 }], {});
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  check('no_proposals_no_calls', r.calls === 0 && r.jobs === 2 && JSON.stringify(f.calls.save[0].notes[0].notes) === '{"lines":{}}', { r, save: f.calls.save });
}

// same_own_and_root is one call
{
  const f = fakes([{ id: 1, proposal_id: 11, root_proposal_id: 11 }], { 11: { ...own(101, 'Zz a'), CustomerNotes: 'Zz c' } });
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  check('same_own_and_root', r.calls === 1 && f.calls.save[0].notes[0].notes.cust === 'Zz c', r);
}

// call_budget: never more than maxCalls, and a job is never half fetched
{
  const todo = [1, 2, 3, 4].map((i) => ({ id: i, proposal_id: 10 + i, root_proposal_id: 20 + i }));
  const props = {}; todo.forEach((j) => { props[j.proposal_id] = own(100 + j.id, 'Zz'); props[j.root_proposal_id] = root('', []); });
  const f = fakes(todo, props);
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db, maxCalls: 5 });
  check('call_budget', r.calls === 4 && f.calls.sm.length === 4 && r.jobs === 2 && f.calls.save[0].notes.map((x) => x.id).join() === '1,2', r);
}

// proposal_said_no: counts as nothing there, the rest carry on
{
  const f = fakes([{ id: 1, proposal_id: 11, root_proposal_id: 12 }, { id: 2, proposal_id: 13, root_proposal_id: null }],
    { 11: no('Proposal not found'), 12: root('Zz still here', []), 13: own(103, 'Zz b') });
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  const n = f.calls.save[0].notes;
  check('proposal_said_no', r.error === '' && r.jobs === 2 && r.calls === 3 && JSON.stringify(n[0].notes.lines) === '{}' && n[0].notes.cust === 'Zz still here' && n[1].notes.lines['103'].desc === 'Zz b', { r, n });
}

// unreachable stops at once, with no retry, and saves what it already has
{
  const f = fakes([{ id: 1, proposal_id: 11, root_proposal_id: null }, { id: 2, proposal_id: 12, root_proposal_id: null }, { id: 3, proposal_id: 13, root_proposal_id: null }],
    { 11: own(101, 'Zz a'), 12: new SmError('ServiceMinder HTTP 500'), 13: own(103, 'Zz c') });
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  check('unreachable_stops', f.calls.sm.length === 2 && r.jobs === 1 && r.error !== '' && f.calls.save[0].notes.map((x) => x.id).join() === '1', { r, sm: f.calls.sm });
}

// todo and save failures are reported, never thrown
{
  const f = fakes([], {});
  f.db.todo = async () => ({ data: null, error: { message: 'x' } });
  const r = await runNotes({ runId: 7, sm: f.sm, db: f.db });
  check('todo_failure', r.error === 'Notes list failed' && r.jobs === 0 && f.calls.sm.length === 0 && f.calls.save.length === 0, r);
  const g = fakes([], {});
  g.db.todo = async () => { throw new Error('boom'); };
  check('todo_throwing', (await runNotes({ runId: 7, sm: g.sm, db: g.db })).error === 'Notes list failed');
  const h = fakes([{ id: 1, proposal_id: 11, root_proposal_id: null }], { 11: own(101, 'Zz a') });
  h.db.save = async () => ({ error: { message: 'x' } });
  const r2 = await runNotes({ runId: 7, sm: h.sm, db: h.db });
  check('save_failure', r2.error === 'Saving notes failed' && r2.jobs === 0, r2);
  const e = fakes([], {});
  const r3 = await runNotes({ runId: 7, sm: e.sm, db: e.db });
  check('empty_todo', r3.jobs === 0 && r3.calls === 0 && r3.error === '' && e.calls.save.length === 0, r3);
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
