// sm-notes.js: the descriptions-and-notes step of one hub-sm-sync run, apart from Deno so Node tests can run it with
// fake callers. Pure ES module: no Deno or Node APIs.
//
//   sm(controller, action, params) -> reply object; throws SmError (sm-run.js) on any failure. An error whose `result`
//                                     is true means ServiceMinder answered and said no (for example the proposal is
//                                     gone); any other error means ServiceMinder could not be reached.
//   db.todo(runId, limit)   -> {data: [{id, proposal_id, root_proposal_id}], error}   jobs to fetch, most urgent first
//   db.save(runId, notes[]) -> {error}                                               [{id, notes}] (see mapNotes)
//
// For each job: proposal/details for its own proposal (line descriptions and line notes) and for the proposal the
// customer accepted (customer notes and internal notes). A proposal is asked for once per run. The step never makes
// more than maxCalls ServiceMinder calls, stops at the first unreachable error with no retries, and saves what it got.
// A proposal ServiceMinder says no to counts as "nothing there", so one bad job cannot hold up the rest.
// Nothing here can fail the run: every error ends up in the returned object.
import { mapNotes } from './sm-map.js';

const idOf = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };

export async function runNotes({ runId, sm, db, maxCalls = 40, limit = 60 }) {
  const out = { jobs: 0, calls: 0, error: '' };
  let todo;
  try {
    const t = await db.todo(runId, limit);
    if (!t || t.error || !Array.isArray(t.data)) { out.error = 'Notes list failed'; return out; }
    todo = t.data;
  } catch (_e) { out.error = 'Notes list failed'; return out; }

  const cache = new Map();   // proposal id -> reply, or null when ServiceMinder said no
  const done = [];
  try {
    for (const j of todo) {
      const id = idOf(j && j.id);
      if (id === null) continue;
      const own = idOf(j.proposal_id);
      const root = idOf(j.root_proposal_id);
      const need = [...new Set([own, root])].filter((p) => p !== null && !cache.has(p));
      if (out.calls + need.length > maxCalls) break;
      for (const p of need) {
        out.calls++;
        try { cache.set(p, await sm('proposal', 'details', { Id: p })); }
        catch (e) { if (e && e.result === true) cache.set(p, null); else throw e; }
      }
      done.push({ id, notes: mapNotes(own === null ? null : cache.get(own), root === null ? null : cache.get(root)) });
    }
  } catch (_e) {
    out.error = 'ServiceMinder stopped answering during notes';
  }

  if (done.length) {
    try {
      const s = await db.save(runId, done);
      if (s && s.error) out.error = 'Saving notes failed'; else out.jobs = done.length;
    } catch (_e) { out.error = 'Saving notes failed'; }
  }
  return out;
}
