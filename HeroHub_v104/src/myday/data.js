// Everything the My Day page reads and writes. The rules stay in the legacy files the rest of the app also uses, so
// this page, Home's My Day card, Equipment and the PW Hours log can never disagree:
//   js/fieldops.js        window.foApi    today's PW Hours, open shift, truck state, gear, and the saves
//   js/field-data.js      window.HQField  the fleet, truck art, readings, names and clock words
//   js/truck-maint.js     window.HQMaint  mileage parsing and the last odometer reading
//   js/ontime-checkin.js  window.hqOnTime the On-Time check-in calls (Start my day checks in first)
// PW Hours and asset events are read with HubDB.getMap, so a save still waiting in the offline outbox shows at once.
export const api = () => window.foApi;
export const F = () => window.HQField;
export const MT = () => window.HQMaint;
export const OT = () => window.hqOnTime;
export const CHANGED = 'hq:myday-changed';

export function say() { try { document.dispatchEvent(new CustomEvent(CHANGED)); } catch (e) { /* nothing listening */ } }

// The data lives in js/fieldops.js (foApi reads it); the resource only says when it was read again.
export const mydayRes = {
  key: 'myday-page', tables: ['hub_pw_logs', 'hub_asset_events'], events: [CHANGED, 'hh-outbox-changed'], keep: false, maxAge: 20000,
  async load() {
    const a = api();
    if (!a) throw new Error('My Day data is not ready');
    const d = await a.load();
    return { at: Date.now(), pw: d.pw.length, insp: d.insp.length };
  }
};

export const STEPS = { start: ['Truck', 'Engine hours', 'Gear', 'Submit'], end: ['Truck', 'Engine hours', 'Gear check', 'Submit'] };
export const SHORT = { start: ['Truck', 'Hours', 'Gear', 'Start'], end: ['Truck', 'Hours', 'Gear', 'End'] };
export const HEADS = { start: ['Pick your truck', 'Log the hours', 'Grab your gear', 'Start your day'], end: ['Pick your truck', 'Log the hours', 'Check in your gear', 'End your day'] };
export const CONDS = ['Good', 'Needs Repair', 'Damaged', 'Missing Parts'];

export const norm = v => String(v || '').trim().toLowerCase();
export function num(v) { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : NaN; }
export const fmtH = n => (Math.round(n * 10) / 10).toFixed(1);
export const fmtHc = n => (F() ? F().fmtH(n) : fmtH(n));
export const clock = ts => (F() ? F().clock(ts) : new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
export const first = n => (F() ? F().first(n) : String(n || '').trim().split(/\s+/)[0] || '');
export const initials = n => (F() ? F().initials(n) : String(n || '?').charAt(0).toUpperCase());
export const timeOf = ts => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
export const errText = e => String((e && (e.message || e.details)) || e || 'check your signal');
export function nowLine() { const d = new Date(); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + clock(Date.now()); }
export function clockSince(ts) { const s = Math.max(0, Math.floor((Date.now() - ts) / 1000)); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
export const truckNo = t => { const m = /\d+/.exec(t || ''); return m ? m[0] : String(t || '?').trim().charAt(0).toUpperCase(); };

// Same cleaning as the legacy field: digits and one decimal point, one decimal place, at most 7 digits.
export function cleanHours(v) {
  v = String(v || '').replace(',', '.').replace(/[^\d.]/g, '');
  let p = v.split('.'); if (p.length > 2) v = p[0] + '.' + p.slice(1).join(''); p = v.split('.');
  if (p[0].length > 7) p[0] = p[0].slice(0, 7); if (p.length > 1) p[1] = p[1].slice(0, 1);
  return p.join('.');
}

export const chosen = f => (f.truck === '__other' ? String(f.otherTruck || '').trim() : f.truck);
export const mine = (rec, person) => (api() ? api().mine(rec, person) : false);

// The state word for a truck, as the legacy page put it.
export function tileState(t, person) {
  const st = api().truckState(t);
  if (st.oos) return 'Out of service';
  if (st.inactive) return 'In the shop';
  if (st.inUse && mine(st.inUse, person)) return 'With you since ' + clock(st.inUse.ts);
  if (st.inUse) return 'Out with ' + first(st.inUse.employee || 'someone');
  return 'In the yard';
}

// What the reading means: tone ok | warn | bad | '' and a short line.
export function hoursCheck(f) {
  const t = chosen(f), n = num(f.hours), a = api();
  if (f.hours === '' || !isFinite(n)) return { tone: '', text: '', help: 'Tap the boxes and type the reading.' };
  if (f.mode === 'end') {
    const s = a.startToday(t);
    if (!s) return { tone: '', text: 'No start reading today', help: 'Hours used can’t be worked out.' };
    const used = n - num(s.start);
    return used < 0 ? { tone: 'bad', text: 'Lower than this morning (' + fmtHc(num(s.start)) + ' h)', help: 'Check the meter.' }
      : { tone: 'ok', text: 'Used today: ' + fmtHc(used) + ' h', help: 'Started at ' + fmtHc(num(s.start)) + ' h.' };
  }
  const lr = a.lastReading(t);
  if (!lr) return { tone: '', text: 'First reading for ' + t, help: '' };
  const d = n - lr.value;
  if (d < 0) return { tone: 'bad', text: fmtHc(-d) + ' h lower than the last reading', help: 'Check the meter.' };
  if (d > 24) return { tone: 'warn', text: '+' + fmtHc(d) + ' h since the last reading', help: 'That’s a big jump. Double-check the meter.' };
  return { tone: 'ok', text: '+' + fmtHc(d) + ' h since the last reading', help: 'Looks right.' };
}

// Before Next: { error } stops with a message, { ask: { msg, ok } } asks first, {} goes on.
export function check(f) {
  const t = chosen(f), a = api();
  if (f.step === 1) {
    if (!t) return { error: f.truck === '__other' ? 'Type the vehicle’s name.' : 'Pick a truck first.' };
    const st = f.mode === 'start' && f.truck !== '__other' ? a.truckState(t) : null;
    if (st && st.shop) return { error: t + ' is in the shop. Pick another truck.' };
    if (st && st.inUse && !mine(st.inUse, f.person)) {
      const since = st.inUse.ts ? ' since ' + timeOf(st.inUse.ts) : '';
      return { ask: { msg: t + ' is out with ' + (st.inUse.employee || 'someone') + since + '. Start your day on it anyway?', ok: 'Use ' + t } };
    }
    return {};
  }
  if (f.step === 2) {
    const n = num(f.hours);
    if (!isFinite(n)) return { error: 'Enter the engine hour reading.' };
    if (n < 0) return { error: 'Engine hours can’t be negative.' };
    if (n > a.HOURS_MAX) return { error: 'That reading looks too high. Check the hour meter and enter it again.' };
    const lr = a.lastReading(t), last = lr ? num(lr.value) : NaN;
    if (f.mode === 'start' && isFinite(last) && n - last > 500) return { ask: { msg: 'That’s ' + fmtH(n - last) + ' h more than the last reading for ' + t + ' (' + fmtH(last) + ' h). Is the meter right?', ok: 'Yes, it’s right' } };
    if (f.mode === 'end') { const s = a.startToday(t); if (s && n < num(s.start)) return { error: 'Ending hours (' + fmtH(n) + ') are lower than today’s start (' + fmtH(num(s.start)) + '). Check the meter.' }; }
  }
  return {};
}

// Home, the PW Hours log, Equipment and the maintenance schedule read the same rows: tell them.
export function afterSave() {
  try { api().refresh(); } catch (e) { /* the screens catch up on their own */ }
  say();
  try { if (window.hqShell && window.hqShell.refreshHome) window.hqShell.refreshHome(); } catch (e) { /* Home catches up */ }
}
