// Stops checked off by hand on the clipboard wall (docs/migrations/20261228180000_job_checks.sql). A row means checked;
// unchecking deletes it. ServiceMinder's own "completed" is separate and always wins: those stops have no row here and
// cannot be unchecked. Managers and admins share one set of checks. Nothing is ever written to ServiceMinder.
import { hubdb } from '../../lib/hubdb.js';

const TABLE = 'hub_job_checks';
let snap = { on: false, ids: {}, err: '' }, turn = 0, saving = Promise.resolve(), pending = 0;
const subs = new Set();
const put = next => { snap = Object.assign({}, snap, next); subs.forEach(fn => fn()); };

export const checks = { subscribe: fn => { subs.add(fn); return () => subs.delete(fn); }, get: () => snap };

// Reads the checks for the stops on the wall. While the table is missing or can't be read, the wall still shows what
// ServiceMinder says is done, and its boxes can't be clicked.
export async function loadChecks(ids) {
  const me = ++turn;
  if (!ids.length) return;
  try {
    const res = await hubdb().client.from(TABLE).select('job_id').in('job_id', ids);
    if (me !== turn || pending) return;
    if (res.error) throw new Error(res.error.message);
    const next = {}; (res.data || []).forEach(r => { next[String(r.job_id)] = true; });
    put({ on: true, ids: next, err: '' });
  } catch (e) { if (me === turn && !pending) put({ on: false, ids: {} }); }
}

// Shows the change at once, saves it, and puts it back if the save fails. One save at a time, so a quick check and
// uncheck land in that order.
export function setCheck(id, on) {
  const flip = v => { const ids = Object.assign({}, snap.ids); if (v) ids[id] = true; else delete ids[id]; return ids; };
  put({ ids: flip(on), err: '' }); pending++;
  saving = saving.then(async () => {
    try {
      const t = hubdb().client.from(TABLE);
      const res = await (on ? t.upsert({ job_id: Number(id) }, { onConflict: 'job_id' }) : t.delete().eq('job_id', Number(id)));
      if (res && res.error) throw new Error(res.error.message);
    } catch (e) {
      console.warn('Hero HQ: a stop was not checked off', e && e.message);
      put({ ids: flip(!on), err: 'That check didn’t save. Check your signal, then try again.' });
    } finally { pending--; }
  });
  return saving;
}
