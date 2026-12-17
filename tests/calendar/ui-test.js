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
  { id: 'e-lunch', title: 'Crew lunch', date: '2026-12-18', type: 'event', start: '12:00', end: '13:00', color: 'coral', people: ['u1', 'u2', 'u3', 'u4'] },
  { id: 'e-wx', title: 'Late start', date: '2026-12-16', type: 'weather', note: 'Work at 10 AM' }
];

// A browser stand-in whose pages run on the fixed clock.
function clocked(browser) {
  return { newPage: async (o) => { const p = await browser.newPage(o); await p.clock.install({ time: NOW }); await p.clock.resume(); return p; } };
}
async function open(browser, { role = 'admin', viewport = VP.desktop, theme = null, events = EVENTS, meetings = null, names = null } = {}) {
  // This suite covers the legacy drawing, which stays as the ?cal=old fallback. The React page has tests/cal/cal-test.js.
  const s = await signedInPage(clocked(browser), { role, viewport, theme, init: () => { try { localStorage.setItem('hq-cal-page', 'old'); } catch (e) {} }, fixtures: { tables: {}, rpc: {}, staff: STAFF } });
  await s.page.evaluate(({ events, meetings, names, role }) => {
    window.__cal = { hub_calendar_events: events.map(e => Object.assign({}, e)), hub_calendar_settings: [{ id: 1, color_names: names || { blue: 'Company events', gold: 'HOA walks' } }] };
    if (meetings) window.__cal.hub_meetings = meetings;
    const list0 = HubDB.list, put0 = HubDB.put;
    HubDB.list = async (t) => (window.__cal[t] ? JSON.parse(JSON.stringify(window.__cal[t])) : list0(t));
    HubDB.put = async (t, id, d) => { if (!window.__cal[t]) return put0(t, id, d); const r = window.__cal[t]; const i = r.findIndex(x => x.id === id); const v = Object.assign({}, d, { id }); if (i >= 0) r[i] = v; else r.push(v); return v; };
    HubDB.remove = async (t, id) => { const r = window.__cal[t] || []; const i = r.findIndex(x => x.id === id); if (i >= 0) r.splice(i, 1); };
    window.hqConfirm = async () => true;
    window.__calOff = [
      { id: 'r1', status: 'approved', data: { staff_id: 'u4', employee: 'Andre Wells', type: 'pto', dates: ['2026-12-15'] } },
      { id: 'r2', status: 'pending', data: { staff_id: 'u5', employee: 'Jo Pruitt', type: 'pto', dates: ['2026-12-16'] } }
    ];
    const rpc0 = HubDB.client.rpc;
    HubDB.client.rpc = async (n, a) => n === 'hub_team_time_off'
      ? { data: [{ kind: 'off', ref: 'r1', staff_id: 'u4', name: 'Andre Wells', dates: ['2026-12-15'] }], error: null } : rpc0(n, a);
    const from0 = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t === 'hub_time_off_requests') { const q = {}; ['select', 'in', 'eq', 'gte', 'lte', 'order'].forEach(k => q[k] = () => q); q.then = (res) => res({ data: JSON.parse(JSON.stringify(window.__calOff)), error: null }); return q; }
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
  'add-weekend': async (b) => {
    const s = await open(b); const p = s.page;
    await openForm(p);
    await p.fill('#hq-ev-title', 'Saturday picnic');
    await p.fill('#hq-ev-date', '2026-12-19');
    await p.fill('#hq-ev-start', '12:00');
    await save(p);
    check(!(await storedAll(p)).some(e => e.title === 'Saturday picnic'), 'weekend event not saved');
    check(await p.isVisible('#hq-event-dlg'), 'dialog stays open');
    check(/weekend/i.test(await p.evaluate(() => document.body.innerText)), 'says weekends are off');
    await s.close();
  },
  'edit-fresh': async (b) => {
    const ev = EVENTS.map(e => e.id === 'e-huddle' ? Object.assign({}, e, { place: 'Shop' }) : e);
    const s = await open(b, { events: ev }); const p = s.page; const R = await dash(p);
    await p.click(R + ' .hq-ev[data-ev="e-huddle"]');
    await p.click(R + ' .hcw-pop .hq-sw[data-sw="coral"]');
    await p.waitForTimeout(300);
    await p.click(R + ' .hcw-pop [data-cal-edit]');
    await p.waitForSelector('#hq-event-dlg:not([hidden])');
    check(await p.getAttribute('#hq-event-dlg [data-sw="coral"]', 'aria-pressed') === 'true', 'edit form shows the new color');
    await p.fill('#hq-ev-title', 'Safety huddle, vests');
    await save(p);
    const st = await stored(p, 'e-huddle');
    check(st.color === 'coral', 'save kept the pop-out color: ' + st.color);
    check(st.place === 'Shop', 'save kept other keys: ' + JSON.stringify(st));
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

// ---------- grid helpers ----------
const PAGE = '#calendar .hq-cal-card';
// The old Home calendar card is gone (Home has its own React card); these grid cases run on the Calendar page.
async function dash(page) { return toPage(page); }
async function toPage(page) { await page.evaluate(() => goTo('calendar')); await page.waitForSelector(PAGE + ' .hcw-col, ' + PAGE + ' .hcw-mon'); await page.waitForTimeout(300); return PAGE; }
const evBox = (page, root, id) => page.$eval(root + ' .hq-ev[data-ev="' + id + '"]', (b) => ({ top: parseFloat(b.style.top), h: b.offsetHeight, w: b.offsetWidth, cls: b.className, text: b.innerText, av: b.querySelectorAll('.av i:not(.more)').length, more: (b.querySelector('.av .more') || {}).textContent || '', bw: b.querySelector('b').scrollWidth, bcw: b.querySelector('b').clientWidth }));

Object.assign(CASES, {
  'week-grid': async (b) => {
    for (const theme of ['light', 'dark']) {
      const s = await open(b, { theme }); const p = s.page; const R = await dash(p);
      const tabs = await p.$$eval(R + ' .hcw-tab', (x) => x.map(t => ({ d: t.dataset.day, sel: t.classList.contains('sel'), today: t.classList.contains('today') })));
      check(tabs.length === 5 && tabs[0].d === '2026-12-14' && tabs[4].d === '2026-12-18', '5 tabs Mon-Fri: ' + JSON.stringify(tabs));
      check(tabs[1].sel && tabs[1].today, 'Tuesday selected and today');
      const hud = await evBox(p, R, 'e-huddle');
      check(hud.top === 36 && /Safety huddle/.test(hud.text), '7:30 block at 36px: ' + JSON.stringify(hud));
      check(/Old style event/.test(await p.textContent(R + ' .hq-cal-allday')), 'untimed event in All day');
      check(!(await p.$(R + ' .hcw-col .hq-ev[data-ev="e-old"]')), 'untimed event not in the grid');
      const tr = await evBox(p, R, 'e-lunch');
      check(tr.av === 3 && tr.more === '+1', '1h event with 4 people: 3 faces + "+1": ' + JSON.stringify(tr));
      const sh = await evBox(p, R, 'e-short');
      check(sh.av === 0, '45 min event has no faces');
      const early = await evBox(p, R, 'e-early');
      check(early.top === 0 && /6:30/.test(early.text), 'early event clamped to top with real time: ' + JSON.stringify(early));
      check(/Andre Wells/.test(await p.textContent(R + ' .hq-cal-allday')), 'who\'s out by name');
      const sc = await p.$eval(R + ' .hcw-grid', (g) => ({ st: g.scrollTop, h: g.clientHeight }));
      check(sc.st >= 136 && sc.st <= 152, 'scrolled to the hour before now: ' + sc.st);
      // pop-out
      await p.click(R + ' .hq-ev[data-ev="e-huddle"]');
      await p.waitForSelector(R + ' .hcw-pop:not([hidden])');
      const pt = await p.textContent(R + ' .hcw-pop');
      check(/Safety huddle/.test(pt) && /Tuesday, December 15/.test(pt), 'pop-out has title and date');
      check((await p.$$(R + ' .hcw-pop .hq-sw')).length === 8, 'manager sees 8 swatches');
      await p.keyboard.press('Escape');
      check(await p.isHidden(R + ' .hcw-pop'), 'Escape closes the pop-out');
      await p.click(R + ' .hq-cal-allday [data-ev="e-old"]');
      check(/All day/.test(await p.textContent(R + ' .hcw-pop')), 'old event pop-out says All day');
      noErrors(s); await s.close();
    }
  },
  'grid-edit': async (b) => {
    const s = await open(b); const p = s.page; const R = await dash(p);
    await p.click(R + ' .hq-ev[data-ev="e-huddle"]');
    await p.click(R + ' .hcw-pop .hq-sw[data-sw="coral"]');
    await p.waitForTimeout(300);
    check((await stored(p, 'e-huddle')).color === 'coral', 'swatch recolors the event');
    await p.selectOption(R + ' .hcw-pop select[data-time="end"]', '510');
    await p.waitForTimeout(300);
    check((await stored(p, 'e-huddle')).end === '08:30', 'end select saves');
    await p.click(R + ' .hcw-pop [data-cal-note]');
    await p.fill(R + ' .hcw-pop textarea', 'Bring vests');
    await p.click(R + ' .hcw-pop [data-cal-note]');
    await p.waitForTimeout(300);
    check((await stored(p, 'e-huddle')).note === 'Bring vests', 'note saved');
    await p.click(R + ' .hq-ev[data-ev="e-huddle"]');
    await p.click(R + ' .hcw-pop [data-cal-edit]');
    await p.waitForSelector('#hq-event-dlg:not([hidden])');
    check(/Edit event/.test(await p.textContent('#hq-event-title')), 'pencil opens edit');
    await p.click('#hq-event-dlg [data-x]');
    // empty half hour -> "+" tile -> prefilled form
    const col = await p.$(R + ' .hcw-col[data-col="2026-12-16"]');
    await p.evaluate((sel) => { document.querySelector(sel).scrollTop = 72 * 5; }, R + ' .hcw-grid');
    const bb2 = await col.boundingBox();
    await p.mouse.click(bb2.x + bb2.width / 2, bb2.y + 72 * 6 + 40); // 1:30 PM
    await p.waitForSelector(R + ' .hq-slot');
    check(await p.getAttribute(R + ' .hq-slot', 'data-slot') === '2026-12-16|810', 'slot at 1:30 PM: ' + await p.getAttribute(R + ' .hq-slot', 'data-slot'));
    await p.click(R + ' .hq-slot');
    await p.waitForSelector('#hq-event-dlg:not([hidden])');
    check(await p.inputValue('#hq-ev-start') === '13:30' && await p.inputValue('#hq-ev-date') === '2026-12-16', 'form prefilled from slot');
    noErrors(s); await s.close();
  },
  'nav': async (b) => {
    const s = await open(b); const p = s.page; const R = await dash(p);
    check(/December 2026/.test(await p.textContent(R + ' .hcw-mo')), 'month label');
    await p.click(R + ' [data-cal-step="1"]'); await p.click(R + ' [data-cal-step="1"]');
    check(/Dec 2026 – Jan 2027/.test(await p.textContent(R + ' .hcw-mo')), 'week crossing a month: ' + await p.textContent(R + ' .hcw-mo'));
    const days = await p.$$eval(R + ' .hcw-tab', (x) => x.map(t => t.dataset.day));
    check(days[0] === '2026-12-28' && days[4] === '2027-01-01', 'Dec 28 - Jan 1');
    await p.click(R + ' [data-cal-today]');
    check((await p.$$eval(R + ' .hcw-tab', (x) => x[0].dataset.day)) === '2026-12-14', 'Today returns');
    await p.click(R + ' [data-cal-view="day"]');
    check((await p.$$(R + ' .hcw-col')).length === 1, 'Day view has one column');
    await p.click(R + ' .hcw-tab[data-day="2026-12-17"]');
    check(await p.getAttribute(R + ' .hcw-col', 'data-col') === '2026-12-17', 'tab picks the day');
    noErrors(s); await s.close();
  },
  'overlap': async (b) => {
    const s = await open(b, { viewport: { width: 1100, height: 900 } }); const p = s.page; const R = await dash(p);
    const a = await evBox(p, R, 'e-train'), c = await evBox(p, R, 'e-walk');
    check(/casc/.test(c.cls) && !/casc/.test(a.cls), 'later block cascades: ' + a.cls + ' / ' + c.cls);
    check(c.bw <= c.bcw + 1 || c.w > 120, 'cascaded title readable');
    await p.click(R + ' .hq-ev[data-ev="e-walk"]');
    check(/Commercial walk-through/.test(await p.textContent(R + ' .hcw-pop')), 'pop-out opens the one tapped');
    noErrors(s); await s.close();
  },
  'theme-switch': async (b) => {
    const s = await open(b); const p = s.page; const R = await dash(p);
    await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); document.dispatchEvent(new CustomEvent('hh-theme-change')); });
    await p.waitForTimeout(200);
    const bg = await p.$eval(R + ' .hq-ev[data-ev="e-huddle"]', (x) => getComputedStyle(x).backgroundColor);
    check(bg === 'rgb(90, 111, 138)', 'navy turns dark-mode navy: ' + bg);
    noErrors(s); await s.close();
  },
  'same-start': async (b) => {
    const ev = EVENTS.concat([
      { id: 'x1', title: 'Bid review', date: '2026-12-16', type: 'meeting', start: '10:00', end: '11:00' },
      { id: 'x2', title: 'Van service', date: '2026-12-16', type: 'other', start: '10:00', end: '11:00' },
      { id: 'x3', title: 'HOA call', date: '2026-12-16', type: 'event', start: '10:00', end: '11:00' }]);
    const s = await open(b, { events: ev, viewport: { width: 1100, height: 900 } }); const p = s.page; const R = await dash(p);
    const tops = await p.$$eval(R + ' .hcw-col[data-col="2026-12-16"] .hq-ev', (x) => x.filter(e => /^x/.test(e.dataset.ev)).map(e => e.offsetTop).sort((a, c) => a - c));
    check(tops.length === 3 && tops[1] - tops[0] >= 18 && tops[2] - tops[1] >= 18, 'each title row shows: ' + tops.join(','));
    noErrors(s); await s.close();
  },
  'empty-week': async (b) => {
    const s = await open(b, { events: [] }); const p = s.page; const R = await dash(p);
    const r = await p.evaluate((R) => { const g = document.querySelector(R + ' .hcw-grid'); const h = g.querySelector('.hcw-hrs').offsetTop; return [...g.querySelectorAll('.hcw-col')].map(c => c.offsetTop - h); }, R);
    check(r.length === 5 && r.every(x => x === 0), 'day columns sit beside the hours: ' + r.join(','));
    check(/Nothing planned this week/.test(await p.textContent(R)), 'empty note shows');
    noErrors(s); await s.close();
  },
  'weather': async (b) => {
    const s = await open(b); const p = s.page; const R = await dash(p);
    check(await p.$eval(R + ' .hcw-col[data-col="2026-12-16"]', (c) => c.classList.contains('wx')), 'weather day tinted');
    check(!(await p.$eval(R + ' .hcw-col[data-col="2026-12-15"]', (c) => c.classList.contains('wx'))), 'other days not tinted');
    noErrors(s); await s.close();
  },
  'tech': async (b) => {
    const s = await open(b, { role: 'field' }); const p = s.page; const R = await dash(p);
    check(!(await p.isVisible(R + ' [data-cal-add]')), 'no + Event');
    const col = await p.$(R + ' .hcw-col[data-col="2026-12-16"]'); const bb = await col.boundingBox();
    await p.mouse.click(bb.x + bb.width / 2, bb.y + 200);
    check(!(await p.$(R + ' .hq-slot')), 'no slot tile for techs');
    await p.click(R + ' .hq-ev[data-ev="e-huddle"]');
    check((await p.$$(R + ' .hcw-pop .hq-sw, ' + R + ' .hcw-pop select, ' + R + ' .hcw-pop [data-cal-edit], ' + R + ' .hcw-pop [data-cal-note]')).length === 0, 'read-only pop-out');
    check(/Andre Wells/.test(await p.textContent(R + ' .hq-cal-allday')), 'techs see who is out by name');
    check(!/Jo Pruitt/.test(await p.textContent(R + ' .hq-cal-allday')), 'techs do not see pending');
    noErrors(s); await s.close();
  },
  // ---------- Calendar page ----------
  'page': async (b) => {
    const s = await open(b); const p = s.page; const R = await toPage(p);
    check(await p.isVisible(R + ' .hcw-side'), 'side panels');
    const mm0 = await p.textContent(R + ' .hcw-mini-mo');
    await p.click(R + ' [data-mini-step="1"]');
    check(/January 2027/.test(await p.textContent(R + ' .hcw-mini-mo')) && /December 2026/.test(mm0), 'mini month steps on its own');
    check((await p.$$eval(R + ' .hcw-tab', (x) => x[0].dataset.day)) === '2026-12-14', 'grid did not move');
    const tl = await p.textContent(R + ' .hcw-today');
    check(/Safety huddle/.test(tl) && /7:30 – 8 AM/.test(tl), 'Today list with ranges: ' + tl);
    const outs = await p.textContent(R + ' .hcw-outs');
    check(/Andre Wells/.test(outs) && /PTO/.test(outs) && /Jo Pruitt/.test(outs) && /pending/i.test(outs), 'who\'s out with tags: ' + outs);
    check(!(await p.isVisible(R + ' [data-cal-src="ol"]')), 'My Outlook hidden without meetings');
    await p.click(R + ' [data-cal-viewday]');
    check((await p.$$(R + ' .hcw-col')).length === 1, 'View day opens Day view');
    noErrors(s); await s.close();
  },
  'page-tech': async (b) => {
    const s = await open(b, { role: 'field' }); const p = s.page; const R = await toPage(p);
    const outs = await p.textContent(R + ' .hcw-outs');
    check(/Andre Wells/.test(outs) && !/PTO|pending/i.test(outs), 'tech sees names, no tags: ' + outs);
    check(!(await p.$(R + ' [data-cal-names]')) || !(await p.isVisible(R + ' [data-cal-names]')), 'no Name colors for techs');
    noErrors(s); await s.close();
  },
  'month': async (b) => {
    const s = await open(b); const p = s.page; const R = await toPage(p);
    await p.click(R + ' [data-cal-view="month"]');
    const n = await p.$$eval(R + ' .hcw-md', (x) => x.length);
    check(n >= 20 && n % 5 === 0, 'Mon-Fri month grid: ' + n);
    check(/Water-fed pole training/.test(await p.textContent(R + ' .hcw-md[data-mday="2026-12-17"]')), 'events in day cells');
    await p.click(R + ' .hcw-md[data-mday="2026-12-17"]');
    check(await p.getAttribute(R + ' .hcw-col', 'data-col') === '2026-12-17' && (await p.$$(R + ' .hcw-col')).length === 1, 'day cell opens Day view');
    noErrors(s); await s.close();
  },
  'names': async (b) => {
    const s = await open(b); const p = s.page; const R = await toPage(p);
    check(/HOA walks/.test(await p.textContent(R + ' .hcw-key')), 'legend from color names');
    await p.click(R + ' [data-cal-names]');
    await p.waitForSelector('#hq-calnames-dlg:not([hidden])');
    await p.fill('#hq-calnames-dlg [data-nk="gold"]', 'Commercial walks');
    await p.click('#hq-calnames-dlg [data-save]');
    await p.waitForTimeout(400);
    check(/Commercial walks/.test(await p.textContent(R + ' .hcw-key')), 'legend updated');
    check((await p.evaluate(() => window.__cal.hub_calendar_settings[0].color_names.gold)) === 'Commercial walks', 'saved');
    await p.click(R + ' .hq-ev[data-ev="e-walk"]');
    check(/Commercial walks/.test(await p.textContent(R + ' .hcw-pop')), 'swatch name in pop-out');
    noErrors(s); await s.close();
  },
  'meetings': async (b) => {
    const MT = [{ id: 'm1', owner: 'u1', title: 'Ops sync', starts_at: new Date(2026, 11, 16, 10, 0).toISOString(), ends_at: new Date(2026, 11, 16, 10, 30).toISOString(), all_day: false, place: 'Teams', people: ['u2'], outlook_id: 'AAMk1', deleted: false, color: null }];
    let s = await open(b, { meetings: MT }); let p = s.page; let R = await toPage(p);
    const m = await evBox(p, R, 'm1');
    check(/outlook/.test(m.cls) && /Ops sync/.test(m.text), 'manager sees the Outlook block: ' + JSON.stringify(m));
    check(await p.$eval(R + ' .hq-ev[data-ev="m1"]', (x) => x.style.background) === 'rgb(58, 155, 220)', 'sky by default');
    check(await p.isVisible(R + ' [data-cal-src="ol"]'), 'My Outlook toggle shows');
    await p.click(R + ' .hq-ev[data-ev="m1"]');
    const pt = await p.textContent(R + ' .hcw-pop');
    check(/Only you/.test(pt) && /Open in Outlook/.test(pt), 'pop-out: Only you + Open in Outlook: ' + pt);
    await p.click(R + ' [data-cal-x]');
    await p.click(R + ' [data-cal-src="ol"]');
    check(!(await p.$(R + ' .hq-ev[data-ev="m1"]')), 'toggle hides meetings');
    noErrors(s); await s.close();
    s = await open(b, { meetings: MT, role: 'field' }); p = s.page; R = await toPage(p);
    check(!(await p.$(R + ' .hq-ev[data-ev="m1"]')), 'tech sees no meetings');
    noErrors(s); await s.close();
    s = await open(b); p = s.page; R = await toPage(p);
    check(!(await p.isVisible(R + ' [data-cal-src="ol"]')), 'no table: no toggle');
    noErrors(s); await s.close();
  },
  'phone': async (b) => {
    const s = await open(b, { viewport: VP.phone }); const p = s.page; const R = await toPage(p);
    check((await p.$$(R + ' .hcw-col')).length === 1, 'one day on phones');
    check(!(await p.isVisible(R + ' .hcw-side')), 'no side panels');
    check(!(await p.isVisible(R + ' .hcw-views')), 'no view switch');
    await p.click(R + ' .hcw-tab[data-day="2026-12-17"]');
    check(await p.getAttribute(R + ' .hcw-col', 'data-col') === '2026-12-17', 'tab picks the day');
    check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
    noErrors(s); await s.close();
  }
});

if (require.main === module) (async () => {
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
