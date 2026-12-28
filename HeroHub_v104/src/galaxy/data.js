// Loads the customers for the galaxy and who is archived (docs/migrations/20261228160000_galaxy_archive.sql): one call to public.hub_customer_galaxy() (managers and admins only; see
// docs/migrations/20261221160000_customer_galaxy.sql). Kept for the visit, so coming back to the page is instant;
// Refresh asks again.
import { hubdb } from '../lib/hubdb.js';
import { build, keyOf } from './model.js';

const TABLE = 'hub_galaxy_archive', PAGE = 1000;
let cache = null, loading = null, saving = Promise.resolve();

// Everybody archived, as { 'd:123': row }. Asked for in pages, because the server hands out 1,000 rows at a time.
async function loadArchive() {
  const out = {};
  for (let from = 0; ; from += PAGE) {
    const res = await hubdb().client.from(TABLE).select('acct, contact_id, last_done, archived_at').order('acct').order('contact_id').range(from, from + PAGE - 1);
    if (res.error) { const e = new Error(res.error.message || 'Could not load the archive'); e.kind = 'error'; throw e; }
    (res.data || []).forEach(r => { out[r.acct + ':' + r.contact_id] = r; });
    if (!res.data || res.data.length < PAGE) return out;
  }
}

// Archives a customer, or brings them back. One save at a time, so Archive then a quick Undo lands in that order.
// Resolves to the archive as it now is.
export function saveArchived(d, on) {
  const run = saving.then(async () => {
    const t = hubdb().client.from(TABLE), row = { acct: d.acct, contact_id: d.id, last_done: String(d.last).slice(0, 10), archived_at: new Date().toISOString() };
    const res = await (on ? t.upsert(row, { onConflict: 'acct,contact_id' }) : t.delete().eq('acct', d.acct).eq('contact_id', d.id));
    if (res && res.error) throw new Error(res.error.message || 'Could not save');
    const next = Object.assign({}, cache.archive);
    if (on) next[keyOf(d)] = row; else delete next[keyOf(d)];
    cache = Object.assign({}, cache, { archive: next });
    return next;
  });
  saving = run.catch(() => {});
  return run;
}

// 'off' means the database function is not there yet, which is a setup step, not a fault.
function reason(error) {
  const msg = String((error && (error.message || error.code)) || error || '');
  if (/PGRST202|could not find the function|does not exist|isn.t available in the demo|not available/i.test(msg + ' ' + ((error && error.code) || ''))) return 'off';
  if (/for managers/i.test(msg)) return 'role';
  return 'error';
}

export function loadGalaxy(force) {
  if (cache && !force) return Promise.resolve(cache);
  if (loading) return loading;
  loading = saving
    .then(() => Promise.all([hubdb().client.rpc('hub_customer_galaxy'), loadArchive()]))
    .then(([res, archive]) => {
      if (res && res.error) { const e = new Error(res.error.message || 'Could not load customers'); e.kind = reason(res.error); throw e; }
      cache = Object.assign(build(res ? res.data : []), { at: Date.now(), archive });
      return cache;
    })
    .catch(e => { if (!e.kind) e.kind = reason(e); if (e.kind === 'error') console.warn('Hero HQ: the customer galaxy could not load its customers', e); throw e; })
    .finally(() => { loading = null; });
  return loading;
}
