// Every change the Time off page makes. Each one writes exactly what js/timeoff.js writes (same table, same shape),
// so the database rules, notifications and the legacy screen treat it the same. After a write the page reloads; the
// realtime event that follows reloads the legacy screen and Home.
import { hubdb } from '../lib/hubdb.js';
import { emit, HOME_REFRESH } from '../lib/events.js';
import * as M from './model.js';
import { getState, reload, hide, patchBalance } from './store.js';

export function snack(msg, o) {
  if (typeof window.hhSnack === 'function') return window.hhSnack(msg, o || {});
  return null;
}
const fail = (what, e) => snack(what + (e && e.message ? ': ' + e.message : '') + '. Check your signal, then try again.', { kind: 'error' });
export function confirm(msg, o) { return typeof window.hqConfirm === 'function' ? window.hqConfirm(msg, o) : Promise.resolve(true); }
function after() { emit(HOME_REFRESH); return reload(); }
const byName = () => (window.authUser && window.authUser.username) || 'Manager';

// A new request (or, from an admin, time off approved at once: the database decides the status).
// Returns the saved status, or null when nothing was sent.
export async function submitRequest({ staffId, name, dates, note, kind }) {
  const S = getState();
  dates = [...dates].filter(dk => !M.isWeekend(dk)).sort();
  if (!staffId || !dates.length) { snack('Pick at least one weekday. Weekends are off.', { kind: 'error' }); return null; }
  const clash = dates.find(dk => M.live(S).some(r => r.staff_id === staffId && r.status === 'pending' && M.datesOf(r).includes(dk)));
  if (clash) { snack('There’s already a pending request for ' + M.fmtDate(clash) + '.', { kind: 'error' }); return null; }
  const over = M.overBy(S, staffId, dates.length);
  if (over > 0) {
    const left = M.balance(S, staffId).available, hrs = dates.length * M.HOURS_PER_DAY;
    const ok = M.isAdmin(S)
      ? await confirm('This is ' + over + ' hrs over the PTO left. Add it anyway?\n\n' + hrs + ' hrs, ' + left + ' hrs left. It’s approved as soon as you add it.', { ok: 'Add anyway', danger: false })
      : await confirm('This request is ' + over + ' hrs over the PTO left. Send it anyway?\n\n' + hrs + ' hrs asked, ' + left + ' hrs left. A manager decides whether to allow it.', { ok: 'Send anyway', danger: false });
    if (!ok) return null;
  }
  const db = hubdb(), id = db.newId(), tk = M.todayKey();
  try {
    const res = await db.client.from('hub_time_off_requests').insert({ id, status: 'pending',
      data: { staff_id: staffId, employee: name, dates, date: dates[0], hours: dates.length * 8, note, kind, flags: M.flagsFor(staffId, dates, tk, M.hireDate(staffId)) } });
    if (res.error) throw res.error;
  } catch (e) { console.error(e); fail('Couldn’t send the request', e); return null; }
  await after();
  const saved = getState().requests.find(r => r.id === id);
  const status = saved ? saved.status : M.isAdmin(S) ? 'approved' : 'pending';
  const plural = dates.length > 1 ? dates.length + ' days' : '1 day', forOther = staffId !== S.me.uid;
  const adminDecides = ['admin', 'manager'].includes(M.staffRole(S, staffId));
  if (status === 'approved') snack(forOther ? 'Time Off Approved for ' + name + ', ' + plural + '. They’ll get a notification.' : 'Time Off Approved, ' + plural, { kind: 'ok' });
  else if (forOther) snack(adminDecides ? 'Request for ' + name + ', ' + plural + ', added. An admin decides it.' : 'Request for ' + name + ', ' + plural + ', added. It’s waiting in Review.', { kind: 'ok' });
  else snack(adminDecides ? 'Request for ' + plural + ' sent. An admin decides it, and you’ll get a notification.' : 'Request for ' + plural + ' sent. You’ll get a notification when a manager decides.', { kind: 'ok' });
  return status;
}

// Cancel your own pending request. It hides at once and is sent after the Undo time (6.5 s), or when the page closes.
const waiting = new Map();
export function cancelRequest(id) {
  const r = getState().requests.find(x => x.id === id); if (!r || waiting.has(id)) return;
  let undone = false;
  const commit = async () => {
    if (undone || !waiting.has(id)) return;
    clearTimeout(waiting.get(id)); waiting.delete(id);
    try {
      const res = await hubdb().client.rpc('hub_time_off_cancel', { p_id: id });
      if (res.error) throw res.error;
      if (!res.data) snack('That request was already decided, so it can’t be cancelled.', { kind: 'error' });
    } catch (e) {
      console.warn('Hero HQ: cancel failed', e);
      snack('Couldn’t cancel your request. Check your connection.', { kind: 'error', action: 'Retry', onAction: () => cancelRequest(id) });
    }
    await after();
    hide(id, false);
  };
  waiting.set(id, setTimeout(commit, 6500));
  hide(id, true);
  snack('Cancelled ' + M.datesTitle(M.datesOf(r)), { action: 'Undo', ms: 6000, onAction: () => { undone = true; clearTimeout(waiting.get(id)); waiting.delete(id); hide(id, false); } });
  return commit;
}
// Leaving the page sends any cancel still waiting out its Undo time.
window.addEventListener('pagehide', () => {
  waiting.forEach((t, id) => { clearTimeout(t); try { hubdb().client.rpc('hub_time_off_cancel', { p_id: id }); } catch (e) { /* offline: the request stays */ } });
  waiting.clear();
});

async function write(id, status, data) {
  const res = await hubdb().client.from('hub_time_off_requests').update(data ? { status, data } : { status }).eq('id', id);
  if (res.error) throw res.error;
}
const strip = r => { const d = { ...r }; ['id', 'status', 'submittedTs', 'createdBy', 'ts', 'teamOnly'].forEach(k => delete d[k]); return d; };

// Approve or decline. A risky approval asks first (coverage); a request this person can't decide never gets that far.
export async function decide(id, status, note) {
  const S = getState(), r = S.requests.find(x => x.id === id);
  if (!r) return false;
  if (!M.canDecide(S, r)) {
    snack(r.staff_id && r.staff_id === S.me.uid ? 'You can’t approve or decline your own time off. An admin decides it.' : 'Only an admin can approve or decline a manager’s time off.', { kind: 'error' });
    return false;
  }
  if (status === 'approved') {
    const q = M.coverageQuestion(S, r);
    if (q && !(await confirm(q, { ok: 'Approve anyway', danger: false }))) return false;
  }
  const before = { ...r };
  try { await write(id, status, { ...strip(r), managerNote: note || '', decidedBy: byName(), decidedAt: Date.now() }); }
  catch (e) { console.error(e); fail(status === 'approved' ? 'Couldn’t approve the request' : 'Couldn’t decline the request', e); return false; }
  await after();
  snack((status === 'approved' ? 'Approved ' : 'Declined ') + r.employee + '’s request', { kind: 'ok', action: 'Undo', onAction: async () => {
    try { await write(before.id, 'pending', strip(before)); await after(); snack('Back to pending', { kind: 'ok' }); }
    catch (e) { console.error(e); fail('Couldn’t undo', e); }
  } });
  return true;
}

// A manager marks someone out sick: saved approved (nothing to approve), never PTO unless usePto.
export async function markSick({ staffId, dates, usePto, note }) {
  const S = getState(), name = M.staffName(S, staffId);
  try {
    const res = await hubdb().client.from('hub_time_off_requests').insert({ id: hubdb().newId(), status: 'approved',
      data: { type: 'sick', staff_id: staffId, employee: name, dates, date: dates[0], usePto: !!usePto, hours: usePto ? dates.length * 8 : 0, note } });
    if (res.error) throw res.error;
  } catch (e) { fail('Couldn’t mark ' + name + ' out sick', e); return false; }
  await after();
  const tk = M.todayKey();
  snack(name + ' marked out sick ' + (dates.length > 1 ? M.fmtDate(dates[0]) + ' – ' + M.fmtDate(dates[dates.length - 1]) : dates[0] === tk ? 'today' : M.fmtDate(dates[0])), { kind: 'ok' });
  return true;
}
// A mistake: take the sick mark back (the record stays, as declined, for the history).
export async function sickTakeBack(id) {
  const r = getState().requests.find(x => x.id === id); if (!r) return;
  try { await write(id, 'denied'); } catch (e) { fail('Couldn’t take it back', e); return; }
  await after();
  snack('Took back ' + r.employee + '’s sick day', { kind: 'ok' });
}

// Annual PTO hours for one person, saved under their staff_id (a rename keeps it).
export async function setAnnual(staffId, annualHours) {
  const S = getState(), emp = M.staffName(S, staffId);
  if (!M.staffById(S, staffId)) { snack('Pick someone on the staff list', { kind: 'error' }); return false; }
  if (!Number.isFinite(annualHours) || annualHours < 0) { snack('Enter a valid number of hours', { kind: 'error' }); return false; }
  try {
    const saved = await hubdb().put('hub_time_off_balances', staffId, { staff_id: staffId, employee: emp, annualHours, updatedAt: Date.now(), updatedBy: byName() });
    patchBalance(staffId, { ...saved });
  } catch (e) { console.warn('PTO balance not saved', e); fail('Couldn’t save ' + emp + '’s PTO balance', e); return false; }
  snack('Updated ' + emp + '’s PTO balance', { kind: 'ok' });
  reload();
  return true;
}
