// sm-run.js: the page loop of one hub-sm-sync run, apart from Deno so Node tests can run it with fake callers.
// Pure ES module: no Deno or Node APIs. index.ts passes the real ServiceMinder caller and database calls.
//
//   sm(controller, action, params) -> reply object; throws SmError on any HTTP error or non-zero ResultCode.
//   db.apply(runId, jobs)               -> {error}
//   db.finish(runId, ok, error, seen[]) -> {data, error}
//
// Pages appointments/query until a short page, applies each page, then calls db.finish exactly once. Any error stops the
// run and finishes it with ok false (a run that is not ok never marks jobs removed). A full run whose first reply reports
// a Count larger than the appointment IDs it saw also finishes with ok false, so a short or empty reply cannot mark the
// missing jobs removed.
import { appointmentId, mapAppointment } from './sm-map.js';

export class SmError extends Error {}

function appointmentsOf(data) {
  const list = data && data.Appointments;
  if (!Array.isArray(list)) throw new SmError('ServiceMinder response has no Appointments list');
  return list;
}

// ServiceMinder's Count on the first page, or null when it is missing or not a number.
function countOf(data) {
  if (!data || data.Count === null || data.Count === undefined || data.Count === '') return null;
  const n = Number(data.Count);
  return Number.isFinite(n) ? n : null;
}

export async function runPages({ kind, runId, begin, sm, db, take = 500, maxPages = 40 }) {
  const seen = new Set();
  let error = '';
  let pages = 0;
  let reported = null;
  try {
    for (let skip = 0; ; skip += take) {
      if (++pages > maxPages) { pages--; throw new SmError('Too many pages'); }
      const params = { FromDate: begin.from_date, ThroughDate: begin.through_date, IncludeContact: true, Skip: skip, Take: take };
      if (begin.updated_from) params.UpdatedFrom = begin.updated_from;
      const data = await sm('appointments', 'query', params);
      if (skip === 0) reported = countOf(data);
      const list = appointmentsOf(data);
      const jobs = [];
      for (const a of list) {
        const id = appointmentId(a);
        if (id !== null) seen.add(id);
        const m = mapAppointment(a);
        if (m) jobs.push(m);
      }
      if (jobs.length) {
        const ap = await db.apply(runId, jobs);
        if (ap && ap.error) throw new SmError('Saving jobs failed');
      }
      if (list.length < take) break;
    }
    if (kind === 'full' && reported !== null && seen.size < reported) {
      throw new SmError(`ServiceMinder sent fewer jobs than it reported (${seen.size} of ${reported})`);
    }
  } catch (e) {
    error = e instanceof SmError ? e.message : 'Sync failed';
  }

  // finish is called exactly once per run.
  const finish = await db.finish(runId, !error, error || null, [...seen]);
  return { error, pages, seen: seen.size, finish: finish || { data: null, error: { message: 'finish failed' } } };
}
