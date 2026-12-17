// Everything the Pressure washer hours page reads. The entries, the rules for a new reading and the save stay in
// js/app.js (window.hqPw), the file the previous page used, so this page and Trucks, Start my day and the digest can
// never disagree. Entries are read with HubDB.getMap (inside hqPw.load), so a reading saved with no signal, still
// waiting in the offline outbox, shows straight away. This file only turns them into what the page draws.
export const CHANGED = 'hq:pwlog-changed';
export const P = () => window.hqPw || null;

export const pwRes = {
  key: 'pwlog-page', tables: ['hub_pw_logs'], events: [CHANGED, 'hh-outbox-changed'], keep: false, maxAge: 30000,
  async load() {
    if (!P()) throw new Error('Pressure washer hours did not load');
    await P().loadFleet();
    return { list: await P().load() };
  }
};

export function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function today() { return P() ? P().today() : key(new Date()); }
export function fmt(k) { return k ? new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
export function clock(ts) { return ts ? new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''; }
export const h1 = n => (Number(n) || 0).toFixed(1);
export function num(v) { const n = parseFloat(v); return isFinite(n) ? n : null; }
export function errText(e) { return String((e && e.message) || e || 'unknown error'); }
export const norm = v => String(v || '').trim().toLowerCase();

// Monday of this week, as YYYY-MM-DD.
export function weekStart() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return key(d); }

// Hours used per truck and day (js/app.js pwUsedMap: each End paired with the Start before it), this week's and this
// month's totals, the hours per weekday for the phone header, and the trucks still out today.
export function summary(list) {
  const used = P() ? P().usedMap(list) : {};
  const wk = weekStart(), month = today().slice(0, 7), tk = today();
  let week = 0, monthH = 0;
  Object.keys(used).forEach(k => { const d = k.split('|')[1] || ''; if (d >= wk) week += used[k]; if (d.slice(0, 7) === month) monthH += used[k]; });
  const days = [];
  const mon = new Date(wk + 'T12:00:00');
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(d.getDate() + i);
    const k = key(d); let h = 0;
    Object.keys(used).forEach(x => { if (x.split('|')[1] === k) h += used[x]; });
    days.push({ k, h, n: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i], today: k === tk });
  }
  // Trucks out: a Start today with no End after it.
  const open = {};
  list.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0)).forEach(p => {
    const k = (p.truck || '') + '|' + (p.date || '');
    if (p.type === 'Start' && p.start != null) open[k] = p; else if (p.type === 'End' && p.end != null) delete open[k];
  });
  const road = Object.keys(open).map(k => open[k]).filter(p => p.date === tk).sort((a, b) => String(a.truck).localeCompare(String(b.truck), 'en', { numeric: true }));
  const starts = list.filter(p => p.type === 'Start').length;
  return { used, week, month: monthH, wk, days: days.filter((x, i) => i < 5 || x.h > 0), road, starts, ends: list.length - starts };
}

// The hours a row shows as used: a row with both readings, else the truck's total for that day on its End row.
export function usedFor(p, used) {
  if (p.start != null && p.end != null) return parseFloat(p.end) - parseFloat(p.start);
  if (p.type === 'End') { const u = used[(p.truck || '') + '|' + (p.date || '')]; return u != null ? u : null; }
  return null;
}
