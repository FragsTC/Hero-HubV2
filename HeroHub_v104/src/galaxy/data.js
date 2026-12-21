// Loads the customers for the galaxy: one call to public.hub_customer_galaxy() (managers and admins only; see
// docs/migrations/20261221160000_customer_galaxy.sql). Kept for the visit, so coming back to the page is instant;
// Refresh asks again.
import { hubdb } from '../lib/hubdb.js';
import { build } from './model.js';

let cache = null, loading = null;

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
  loading = Promise.resolve()
    .then(() => hubdb().client.rpc('hub_customer_galaxy'))
    .then(res => {
      if (res && res.error) { const e = new Error(res.error.message || 'Could not load customers'); e.kind = reason(res.error); throw e; }
      cache = Object.assign(build(res ? res.data : []), { at: Date.now() });
      return cache;
    })
    .catch(e => { if (!e.kind) e.kind = reason(e); if (e.kind === 'error') console.warn('Hero HQ: the customer galaxy could not load its customers', e); throw e; })
    .finally(() => { loading = null; });
  return loading;
}
