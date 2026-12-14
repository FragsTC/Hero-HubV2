// Unit tests for the ServiceMinder page loop (docs/edge-functions/hub-sm-sync/sm-run.js), with fake ServiceMinder and
// database callers. Run: node tests/smjobs/sync-loop-test.mjs   Made-up data only; no network.
import { runPages, SmError } from '../../docs/edge-functions/hub-sm-sync/sm-run.js';

let fails = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS ' + name);
  else { fails++; console.log('FAIL ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}

const TAKE = 3;
let nextId = 910000001;
const appt = () => ({ AppointmentId: nextId++, DateTime: '3/9/2027 1:05:00 PM', ServiceAgentId: 910300001,
  ServiceAgentName: 'Zz Truck 1', Total: 100, AddOnParts: [], AdditionalServiceAgents: [] });

// pages: array of page replies, or Error to throw on that page. Records every call.
function fakes(pages) {
  const calls = { sm: [], apply: [], finish: [] };
  let i = 0;
  const sm = async (controller, action, params) => {
    calls.sm.push({ controller, action, params });
    const p = pages[i++];
    if (p instanceof Error) throw p;
    if (p === undefined) throw new Error('no more fake pages');
    return p;
  };
  const db = {
    apply: async (run, jobs) => { calls.apply.push({ run, n: jobs.length }); return { error: null }; },
    finish: async (run, ok, error, seen) => {
      calls.finish.push({ run, ok, error, seen: [...seen] });
      return { data: { upserted: 0, removed: 0 }, error: null };
    },
  };
  return { sm, db, calls };
}
const page = (n, extra = {}) => ({ ResultCode: 0, Appointments: Array.from({ length: n }, appt), ...extra });
const begin = { run_id: 7, from_date: '2026-09-15', through_date: '2027-03-14', updated_from: null };

// two_full_pages_then_short
{
  const f = fakes([page(TAKE), page(TAKE), page(1)]);
  const r = await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('two_pages_then_short three calls', f.calls.sm.length === 3, f.calls.sm.length);
  check('two_pages_then_short skips', f.calls.sm.map((c) => c.params.Skip).join() === '0,3,6', f.calls.sm.map((c) => c.params.Skip));
  check('two_pages_then_short only appointments/query', f.calls.sm.every((c) => c.controller === 'appointments' && c.action === 'query'));
  check('two_pages_then_short take', f.calls.sm.every((c) => c.params.Take === TAKE));
  check('two_pages_then_short applied each page', f.calls.apply.length === 3, f.calls.apply);
  check('two_pages_then_short finish once ok', f.calls.finish.length === 1 && f.calls.finish[0].ok === true && f.calls.finish[0].error === null, f.calls.finish);
  check('two_pages_then_short seen all', f.calls.finish[0].seen.length === 7, f.calls.finish[0].seen.length);
  check('two_pages_then_short result ok', r.error === '' && r.pages === 3, r);
}

// error_on_page_2: finish(false) exactly once, nothing more fetched, no removal possible (ok false).
{
  const f = fakes([page(TAKE), new SmError('ServiceMinder HTTP 500'), page(1)]);
  const r = await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('error_on_page_2 stops', f.calls.sm.length === 2, f.calls.sm.length);
  check('error_on_page_2 finish once', f.calls.finish.length === 1, f.calls.finish.length);
  check('error_on_page_2 finish not ok', f.calls.finish[0].ok === false && f.calls.finish[0].error === 'ServiceMinder HTTP 500', f.calls.finish[0]);
  check('error_on_page_2 result error', r.error === 'ServiceMinder HTTP 500', r);
}

// unexpected_error_is_generic: a non-ServiceMinder error gives a generic message, still one finish(false).
{
  const f = fakes([new Error('secret detail')]);
  const r = await runPages({ kind: 'incremental', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('unexpected_error_is_generic', f.calls.finish.length === 1 && f.calls.finish[0].ok === false &&
    f.calls.finish[0].error === 'Sync failed' && r.error === 'Sync failed', f.calls.finish);
}

// missing_appointments_list fails
{
  const f = fakes([{ ResultCode: 0 }]);
  await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('missing_appointments_list fails', f.calls.finish.length === 1 && f.calls.finish[0].ok === false, f.calls.finish);
}

// full_run_short_of_count: first page reports more than the IDs seen -> finish(false).
{
  const f = fakes([page(TAKE, { Count: 9 }), page(1, { Count: 9 })]);
  const r = await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('full_run_short_of_count finish once', f.calls.finish.length === 1, f.calls.finish.length);
  check('full_run_short_of_count not ok', f.calls.finish[0].ok === false && /fewer/.test(f.calls.finish[0].error), f.calls.finish[0]);
  check('full_run_short_of_count result error', r.error !== '', r);
}

// full_run_empty_reply_with_count: an empty "successful" reply that reports jobs fails.
{
  const f = fakes([page(0, { Count: 5 })]);
  await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('full_run_empty_reply_with_count not ok', f.calls.finish.length === 1 && f.calls.finish[0].ok === false, f.calls.finish);
}

// full_run_matching_count is ok (Count equal to the IDs seen).
{
  const f = fakes([page(TAKE, { Count: 4 }), page(1, { Count: 4 })]);
  await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('full_run_matching_count ok', f.calls.finish.length === 1 && f.calls.finish[0].ok === true, f.calls.finish);
}

// incremental_ignores_count: an incremental run never removes, so a Count larger than the reply does not fail it.
{
  const f = fakes([page(1, { Count: 50 })]);
  await runPages({ kind: 'incremental', runId: 7, begin: { ...begin, updated_from: '2026-12-14 08:00:00' }, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('incremental_ignores_count ok', f.calls.finish.length === 1 && f.calls.finish[0].ok === true, f.calls.finish);
  check('incremental_sends_updated_from', f.calls.sm[0].params.UpdatedFrom === '2026-12-14 08:00:00', f.calls.sm[0].params);
}

// apply_failure stops the run
{
  const f = fakes([page(TAKE), page(1)]);
  f.db.apply = async () => ({ error: { message: 'x' } });
  await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10 });
  check('apply_failure stops', f.calls.sm.length === 1 && f.calls.finish.length === 1 && f.calls.finish[0].ok === false &&
    f.calls.finish[0].error === 'Saving jobs failed', f.calls);
}

// too_many_pages
{
  const f = fakes([page(TAKE), page(TAKE), page(TAKE)]);
  await runPages({ kind: 'full', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 2 });
  check('too_many_pages', f.calls.sm.length === 2 && f.calls.finish.length === 1 && f.calls.finish[0].error === 'Too many pages', f.calls.finish);
}

// notes_step runs after the pages and before finish, only on a good run, and cannot fail the run
{
  const order = [];
  const f = fakes([page(1)]);
  const fin = f.db.finish; f.db.finish = async (...a) => { order.push('finish'); return fin(...a); };
  const r = await runPages({ kind: 'incremental', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10,
    notes: async () => { order.push('notes'); return { jobs: 2, calls: 3, error: '' }; } });
  check('notes_step before finish', order.join() === 'notes,finish' && r.notes.jobs === 2 && f.calls.finish[0].ok === true, { order, r });
}
{
  const f = fakes([page(1)]);
  const r = await runPages({ kind: 'incremental', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10,
    notes: async () => { throw new Error('boom'); } });
  check('notes_step throwing leaves the run ok', f.calls.finish.length === 1 && f.calls.finish[0].ok === true && r.error === '' && r.notes.error === 'Notes step failed', r);
}
{
  let ran = false;
  const f = fakes([new SmError('down')]);
  const r = await runPages({ kind: 'incremental', runId: 7, begin, sm: f.sm, db: f.db, take: TAKE, maxPages: 10, notes: async () => { ran = true; } });
  check('notes_step skipped on a failed run', !ran && r.notes === null && f.calls.finish[0].ok === false, r);
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
