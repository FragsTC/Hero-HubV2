// Company Calendar UI tests. Run from the repo root:  node tests/calendar/ui-test.js <case,case|all>
// Needs the app served at BASE (python3 -m http.server 8805 in HeroHub_v104). The clock is fixed to Tue 2026-12-15 10:30 AM
// local time. hub_calendar_events / hub_calendar_settings / hub_meetings are faked in window.__cal.
const BASE = process.env.BASE = process.env.BASE || 'http://127.0.0.1:8805/';
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');
const NOW = new Date(2026, 11, 15, 10, 30);
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true },
  { user_id: 'u2', display_name: 'Ryan Sheridan', role: 'manager', active: true },
  { user_id: 'u3', display_name: 'Casey Moore', role: 'field', active: true },
  { user_id: 'u4', display_name: 'Andre Wells', role: 'field', active: true },
  { user_id: 'u5', display_name: 'Jo Pruitt', role: 'field', active: true }
];
const EVENTS = [
  { id: 'e-huddle', title: 'Safety huddle', date: '2026-12-15', type: 'meeting', start: '07:30', end: '08:00', allDay: false, people: [] },
  { id: 'e-old', title: 'Old style event', date: '2026-12-16', type: 'event', note: 'No times' },
  { id: 'e-train', title: 'Water-fed pole training', date: '2026-12-17', type: 'training', start: '13:00', end: '15:00', people: ['u3', 'u4', 'u5', 'u2'] },
  { id: 'e-walk', title: 'Commercial walk-through, RTP', date: '2026-12-17', type: 'event', start: '14:00', end: '15:00', color: 'gold' },
  { id: 'e-short', title: 'Weekly numbers', date: '2026-12-18', type: 'meeting', start: '08:30', end: '09:15', people: ['u1', 'u2'] },
  { id: 'e-early', title: 'Early truck check', date: '2026-12-18', type: 'other', start: '06:30', end: '07:30' },
  { id: 'e-wx', title: 'Late start', date: '2026-12-16', type: 'weather', note: 'Work at 10 AM' }
];

// A browser stand-in whose pages run on the fixed clock.
function clocked(browser) {
  return { newPage: async (o) => { const p = await browser.newPage(o); await p.clock.install({ time: NOW }); await p.clock.resume(); return p; } };
}
async function open(browser, { role = 'admin', viewport = VP.desktop, theme = null, events = EVENTS, meetings = null, names = null } = {}) {
  const s = await signedInPage(clocked(browser), { role, viewport, theme, fixtures: { tables: {}, rpc: {}, staff: STAFF } });
  await s.page.evaluate(({ events, meetings, names, role }) => {
    window.__cal = { hub_calendar_events: events.map(e => Object.assign({}, e)), hub_calendar_settings: [{ id: 1, color_names: names || { blue: 'Company events', gold: 'HOA walks' } }] };
    if (meetings) window.__cal.hub_meetings = meetings;
    const list0 = HubDB.list, put0 = HubDB.put;
    HubDB.list = async (t) => (window.__cal[t] ? JSON.parse(JSON.stringify(window.__cal[t])) : list0(t));
    HubDB.put = async (t, id, d) => { if (!window.__cal[t]) return put0(t, id, d); const r = window.__cal[t]; const i = r.findIndex(x => x.id === id); const v = Object.assign({}, d, { id }); if (i >= 0) r[i] = v; else r.push(v); return v; };
    HubDB.remove = async (t, id) => { const r = window.__cal[t] || []; const i = r.findIndex(x => x.id === id); if (i >= 0) r.splice(i, 1); };
    window.hqConfirm = async () => true;
    const from0 = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_calendar_settings' && t !== 'hub_meetings') return from0(t);
      if (t === 'hub_meetings' && !window.__cal.hub_meetings) { const q = {}; ['select', 'eq', 'gte', 'lte', 'order', 'is', 'neq'].forEach(k => q[k] = () => q); q.then = (res) => res({ data: null, error: { code: 'PGRST205', message: 'Could not find the table' } }); return q; }
      const rows = window.__cal[t]; let upd = null; const ops = [];
      const q = {}; ['select', 'eq', 'gte', 'lte', 'order', 'is', 'neq'].forEach(k => q[k] = (...a) => { ops.push([k].concat(a)); return q; });
      q.update = (v) => { upd = v; return q; }; q.upsert = (v) => { upd = v; return q; };
      const run = () => { const hit = rows.filter(r => ops.every(o => o[0] !== 'eq' || r[o[1]] === o[2])); if (upd) { if (role === 'field') return { data: null, error: { message: 'denied' } }; if (hit.length) hit.forEach(h => Object.assign(h, upd)); else rows.push(Object.assign({}, upd)); } return { data: JSON.parse(JSON.stringify(hit)), error: null }; };
      q.maybeSingle = async () => { const r = run(); return { data: r.data && r.data[0] || null, error: r.error }; };
      q.then = (res, rej) => Promise.resolve(run()).then(res, rej);
      return q;
    };
  }, { events, meetings, names, role });
  await s.page.evaluate(async () => { if (window.hhReloadCompanyEvents) await window.hhReloadCompanyEvents(); if (window.hqCal && hqCal.reload) await hqCal.reload(); });
  return s;
}
const stored = (page, id) => page.evaluate((id) => (window.__cal.hub_calendar_events.find(e => e.id === id) || null), id);
const storedAll = (page) => page.evaluate(() => window.__cal.hub_calendar_events);
function check(c, m) { if (!c) throw new Error(m); }
// The sandbox can't reach Supabase realtime; that noise isn't the app's.
const noErrors = (s) => { const e = s.errors.filter(x => !/WebSocket connection|realtime/.test(x)); check(!e.length, 'page errors: ' + e.join(' | ')); };

async function openForm(page, opts) {
  await page.evaluate((o) => window.addCompanyEvent(o), opts || null);
  await page.waitForSelector('#hq-event-dlg:not([hidden]) #hq-ev-title');
}
async function save(page) { await page.click('#hq-event-dlg [data-save]'); await page.waitForTimeout(400); }

const CASES = {
  'add-timed': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p);
    await p.fill('#hq-ev-title', 'Gutter clinic');
    await p.fill('#hq-ev-date', '2026-12-17');
    await p.fill('#hq-ev-start', '07:30');
    await p.fill('#hq-ev-end', '08:00');
    await p.click('#hq-event-dlg [data-sw="gold"]');
    check(/Gold/.test(await p.textContent('#hq-event-dlg .hq-sw-name')), 'swatch name line shows the color');
    await save(p);
    const all = await storedAll(p); const ev = all.find(e => e.title === 'Gutter clinic');
    check(ev, 'event stored');
    check(ev.start === '07:30' && ev.end === '08:00' && ev.allDay === false && ev.color === 'gold', 'times and color stored: ' + JSON.stringify(ev));
    check(Array.isArray(ev.people) && ev.people.length === 0, 'people [] = everyone');
    check(await p.isHidden('#hq-event-dlg'), 'dialog closed');
    noErrors(s); await s.close();
  },
  'add-validate': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p);
    await p.fill('#hq-ev-title', 'Backwards');
    await p.fill('#hq-ev-date', '2026-12-17');
    await p.fill('#hq-ev-start', '10:00');
    await p.fill('#hq-ev-end', '09:00');
    await save(p);
    check(!(await storedAll(p)).some(e => e.title === 'Backwards'), 'not saved');
    check(await p.isVisible('#hq-event-dlg'), 'dialog stays open');
    check(/End time has to be after the start/.test(await p.evaluate(() => document.body.innerText)), 'says why');
    await s.close();
  },
  'add-allday': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p);
    await p.fill('#hq-ev-title', 'Truck wash day');
    await p.fill('#hq-ev-date', '2026-12-18');
    await p.click('#hq-ev-allday');
    check(await p.isHidden('#hq-ev-start'), 'Starts hidden when all day');
    await save(p);
    const ev = (await storedAll(p)).find(e => e.title === 'Truck wash day');
    check(ev && ev.allDay === true && !ev.start && !ev.end, 'stored all day: ' + JSON.stringify(ev));
    // Holiday type forces all day, color follows type until picked
    await openForm(p);
    await p.selectOption('#hq-ev-type', 'training');
    check(await p.getAttribute('#hq-event-dlg [data-sw="teal"]', 'aria-pressed') === 'true', 'training defaults to teal');
    await p.selectOption('#hq-ev-type', 'holiday');
    check(await p.isChecked('#hq-ev-allday'), 'holiday turns All day on');
    noErrors(s); await s.close();
  },
  'add-prefill': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p, { date: '2026-12-16', start: '13:30' });
    check(await p.inputValue('#hq-ev-date') === '2026-12-16', 'date prefilled');
    check(await p.inputValue('#hq-ev-start') === '13:30' && await p.inputValue('#hq-ev-end') === '14:30', 'start prefilled, end +1h');
    noErrors(s); await s.close();
  },
  'add-people': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p);
    await p.fill('#hq-ev-title', 'Ride-along');
    await p.fill('#hq-ev-date', '2026-12-17');
    await p.fill('#hq-ev-start', '09:00');
    await p.click('#hq-event-dlg [data-person="u3"]');
    await p.click('#hq-event-dlg [data-person="u4"]');
    await save(p);
    const ev = (await storedAll(p)).find(e => e.title === 'Ride-along');
    check(ev && JSON.stringify(ev.people) === '["u3","u4"]' && ev.end === '10:00', 'people + default end: ' + JSON.stringify(ev));
    noErrors(s); await s.close();
  },
  'edit-delete': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p, { id: 'e-train' });
    check(/Edit event/.test(await p.textContent('#hq-event-title')), 'edit title');
    check(await p.inputValue('#hq-ev-title') === 'Water-fed pole training' && await p.inputValue('#hq-ev-start') === '13:00', 'values filled');
    await p.fill('#hq-ev-end', '16:00');
    await save(p);
    const ev = await stored(p, 'e-train');
    check(ev && ev.end === '16:00' && ev.start === '13:00' && ev.people.length === 4, 'same id updated: ' + JSON.stringify(ev));
    check((await storedAll(p)).length === EVENTS.length, 'no new record');
    await openForm(p, { id: 'e-train' });
    await p.click('#hq-event-dlg [data-del]');
    await p.waitForTimeout(400);
    check(!(await stored(p, 'e-train')), 'deleted');
    noErrors(s); await s.close();
  }
};

(async () => {
  const want = (process.argv[2] || 'all').split(',');
  const names = want[0] === 'all' ? Object.keys(CASES) : want;
  const browser = await chromium.launch();
  let fail = 0;
  for (const n of names) {
    if (!CASES[n]) { console.log('NO CASE', n); fail++; continue; }
    try { await CASES[n](browser); console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message.split('\n')[0]); }
  }
  await browser.close();
  console.log((names.length - fail) + '/' + names.length + ' passed');
  process.exit(fail ? 1 : 0);
})();
module.exports = { open, CASES, STAFF, EVENTS };
