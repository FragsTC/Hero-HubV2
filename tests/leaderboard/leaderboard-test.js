// Leaderboard UI (js/page-leaderboard.js + lb* in js/preload.js), against a faked database.
// Run from the repo root: BASE=http://127.0.0.1:8801/ node tests/leaderboard/leaderboard-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const VP = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 1000 } };
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'manager', active: true, email: 'ryan@hero-hub.test' },
  { user_id: 'u4', display_name: 'Daniel James', role: 'field', active: true, email: 'daniel@hero-hub.test' },
  { user_id: 'u5', display_name: 'Ari Patel', role: 'field', active: true, email: 'ari@hero-hub.test' },
  { user_id: 'u6', display_name: 'Sam Cole', role: 'field', active: true, email: 'sam@hero-hub.test' },
  { user_id: 'u9', display_name: 'Field Fred', role: 'field', active: true, email: 'fred@hero-hub.test' }
];
// Entries built in the page so "this week" / "last week" follow the page's clock. Weeks run Monday to Sunday in
// America/New_York, so a week ago is always last week.
// This week (points): Dylan 30, Ryan 24, Daniel 21, Tim 12 (+50 jobs, not scored), Ari 9, Sam 6.
// Last week ranks: Ryan 1, Daniel 2, Dylan 3, Tim 5, Ari 4; Sam had nothing (shows "New").
function buildEntries() {
  const now = Date.now();
  const lastWeek = now - 7 * 864e5, cur = now - 60000;
  const rows = [];
  const add = (staff_id, employee, category, value, ts) => rows.push({ id: 'e' + rows.length, staff_id, employee, category, value, date: new Date(ts).toISOString().slice(0, 10), ts });
  [['u2', 'Dylan Harris', 3, 3, 600], ['u3', 'Ryan Sheridan', 2, 2, 800], ['u4', 'Daniel James', 1, 2, 1000], ['u1', 'Tim Cook', 1, 1, 400], ['u5', 'Ari Patel', 0, 2, 300], ['u6', 'Sam Cole', 0, 1, 300]]
    .forEach(r => { if (r[2]) add(r[0], r[1], '5star', r[2], cur); add(r[0], r[1], 'upsells', r[3], cur); add(r[0], r[1], 'revenue', r[4], cur); });
  add('u1', 'Tim Cook', 'jobs', 50, cur);
  [['u3', 'Ryan Sheridan', 10], ['u4', 'Daniel James', 8], ['u2', 'Dylan Harris', 6], ['u5', 'Ari Patel', 4], ['u1', 'Tim Cook', 2]]
    .forEach(r => add(r[0], r[1], '5star', r[2], lastWeek));
  return rows;
}
// A stand-in for the database's hub_points(p_from, p_to), worked out from the ledger rows above with the same rule
// (legacy 'upsells' and 'revenue' rows still count; 'jobs' don't). A case can pass fixed rows instead.
function fakePoints(rows, names, from, to) {
  const t = {};
  rows.forEach(e => {
    if (e.ts < from || e.ts >= to || !e.staff_id) return;
    const r = t[e.staff_id] = t[e.staff_id] || { staff_id: e.staff_id, name: names[e.staff_id] || 'Unknown', upsells: 0, dollars: 0, reviews: 0, asked: 0, photos: 0, compliments: 0, clean_weeks: 0 };
    const v = Number(e.value) || 0, c = e.category;
    if (c === '5star' || c === 'star5') r.reviews += v; else if (c === 'upsells') r.upsells += v; else if (c === 'revenue') r.dollars += v;
    else if (c === 'asked') r.asked += v; else if (c === 'photo') r.photos += v; else if (c === 'compliment') r.compliments += v;
  });
  return Object.values(t).map(r => {
    const out = { staff_id: r.staff_id, name: r.name, upsells: r.upsells, dollar_pts: Math.floor(r.dollars / 100), reviews: r.reviews, asked: r.asked, photos: r.photos, compliments: r.compliments, clean_weeks: r.clean_weeks };
    out.total = out.upsells * 3 + out.dollar_pts + out.reviews * 5 + out.asked * 5 + out.photos * 3 + out.compliments * 2 + out.clean_weeks * 5;
    return out;
  }).filter(r => r.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
// points: optional function source (from ms, to ms) => rows | null; null falls back to the ledger stand-in.
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.desktop, theme = null, empty = false, points = null, real = false } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ src, fp, pts, role, uid, name, empty, staff }) => {
    const rows = empty ? [] : (new Function('return (' + src + ')()'))();
    const fake = new Function('return (' + fp + ')')(), fixed = pts ? new Function('return (' + pts + ')')() : null;
    const names = {}; staff.forEach(x => { names[x.user_id] = x.display_name; });
    window.__lbPuts = []; window.__lbIns = []; window.__lbDel = []; window.__lbRpc = [];
    // (outbox.js wraps HubDB.getMap and routes assignments to its inner call, so don't chain to the old one.)
    HubDB.getMap = async (t) => {
      if (t === 'hub_leaderboard') { const m = {}; rows.forEach(r => { m[r.id] = r; }); return m; }
      return {};
    };
    HubDB.put = async (t, id, d) => { window.__lbPuts.push({ t, id, d }); return d; };
    HubDB.insert = async (t, id, d) => { window.__lbIns.push({ t, id, d }); return d; };
    HubDB.remove = async (t, id) => { window.__lbDel.push({ t, id }); };
    const rpc = HubDB.client.rpc;
    HubDB.client.rpc = async (fn, args) => {
      if (fn !== 'hub_points') return rpc(fn, args);
      window.__lbRpc.push(args);
      const from = Date.parse(args.p_from), to = Date.parse(args.p_to);
      const got = fixed ? fixed(from, to) : null;
      return { data: JSON.parse(JSON.stringify(got || fake(rows, names, from, to))), error: null };
    };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
  }, { src: buildEntries.toString(), fp: fakePoints.toString(), pts: points, role, uid, name, empty, staff: STAFF });
  await s.page.evaluate(() => { goTo('leaderboard'); });
  // Phones open on the mockup's podium hero and Everyone card (.pgm, checked in mid_table); the cards below sit behind
  // the "More" row. These cases read those cards, so show them on phones (real: true keeps the page as people see it).
  if ((viewport.width || 0) < 1024 && !real) await s.page.addStyleTag({ content: '#leaderboard .lb-hero, #leaderboard .lb-sheet, #leaderboard .lb-manage-card, #leaderboard #hq-tom { display: block !important; } #leaderboard .pgm { display: none !important; }' });
  await wait(s.page, 1800);
  return s;
}
// The app scrolls inside its own container, so grow the viewport to the page's height for a full shot.
async function shot(p, file) {
  const vp = p.viewportSize();
  const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollHeight + e.getBoundingClientRect().top)));
  await p.setViewportSize({ width: vp.width, height: Math.min(6000, Math.ceil(h) + 40) }); await wait(p, 300);
  await p.screenshot({ path: path.join(SHOTS, file) });
  await p.setViewportSize(vp);
}
const info = (p) => p.evaluate(() => {
  const t = (sel) => (document.querySelector(sel) || {}).innerText || '';
  return {
    you: t('#lb-you'), why: t('#lb-why'), stats: [0, 1, 2].map(i => t('#lb-st-' + i)),
    rows: [...document.querySelectorAll('.lb-lr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()),
    me: [...document.querySelectorAll('.lb-lr.is-me')].length,
    mv: document.querySelectorAll('.lb-lr .lb-mv').length, mvb: document.querySelectorAll('.lb-mvb').length,
    pod: [...document.querySelectorAll('.lb-pc .lb-nm')].map(e => e.textContent),
    crown: !!document.querySelector('.lb-pc.p1 .lb-crown'), hx: !!document.querySelector('.lb-lr:first-child .lb-hx'),
    log: !!document.querySelector('.lb-log'), manage: !!document.querySelector('.lb-manage-card'),
    cats: [...document.querySelectorAll('.lb-sheet .lb-seg button')].map(b => b.textContent),
    period: (document.querySelector('.lb-hero .lb-seg button.on') || {}).textContent,
    cd: t('#lb-cd'), empty: !!document.querySelector('.lb-sheet .hq-empty'),
    tomAfter: (() => { const t = document.getElementById('hq-tom'), b = document.getElementById('lb-board'); return !!(t && b && (b.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); })(),
    noHScroll: document.documentElement.scrollWidth <= window.innerWidth + 1,
    text: document.getElementById('leaderboard').innerText
  };
});

const WAYS = 'Points come from approved upsells, five-star reviews, customers asking for you, clean weeks, photos and compliments.';
const KINDS = [['upsell', 'Approved upsell', 3], ['dollar', 'Every $100 of upsell work', 1], ['star5', 'Five-star review', 5],
  ['asked', 'Asked for by name', 5], ['clean', 'No touch-ups all week', 5], ['photo', 'Photo or video used', 3], ['compliment', 'Customer compliment', 2]];
// Fixed hub_points rows that the ledger above could never produce: if the page shows these, it read the RPC.
// (Passed to the page as source, so it has to stand alone.)
function fixedRows() {
  const R = (staff_id, name, upsells, dollar_pts, reviews, asked, photos, compliments, clean_weeks) =>
    ({ staff_id, name, upsells, dollar_pts, reviews, asked, photos, compliments, clean_weeks, total: upsells * 3 + dollar_pts + reviews * 5 + asked * 5 + photos * 3 + compliments * 2 + clean_weeks * 5 });
  return [R('u6', 'Sam Cole', 4, 7, 2, 1, 1, 2, 1), R('u5', 'Ari Patel', 2, 3, 1, 2, 0, 1, 1), R('u9', 'Field Fred', 0, 0, 1, 0, 2, 3, 2), R('u2', 'Dylan Harris', 1, 1, 0, 0, 0, 0, 0)];
}
// The open sheet's fields.
const sheetInfo = (p) => p.evaluate(() => {
  const sh = document.querySelector('.m3-sheet:not(.is-out)'); if (!sh) return null;
  return { title: sh.querySelector('h2').textContent, cats: [...sh.querySelectorAll('#lb-cat option')].map(o => o.value), labels: [...sh.querySelectorAll('#lb-cat option')].map(o => o.textContent),
    people: [...sh.querySelectorAll('#lb-emp option')].map(o => o.value), note: (sh.querySelector('#lb-note') || {}).maxLength, value: !!sh.querySelector('#lb-value'),
    buttons: [...sh.querySelectorAll('.m3-sheet-f button')].map(b => b.textContent) };
});
// "Mon 00:00" style, in the shop's time zone.
const etStamp = (p, iso) => p.evaluate((iso) => { const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)); const g = (t) => (f.find(x => x.type === t) || {}).value; return g('weekday') + ' ' + g('day') + ' ' + g('hour') + ':' + g('minute'); }, iso);

const CASES = {
  async lb_totals_from_rpc(browser) {
    for (const vp of ['desktop', 'phone']) {
      const s = await setup(browser, { uid: 'u3', name: 'Ryan Sheridan', role: 'manager', viewport: VP[vp], points: '() => (' + fixedRows.toString() + ')()' });
      const p = s.page, i = await info(p);
      check(i.rows.length === 4 && /^1 SC Sam Cole 46 points/.test(i.rows[0]) && /^2 AP Ari Patel 31 points/.test(i.rows[1]) && /^3 FF Field Fred 27 points/.test(i.rows[2]) && /^4 DH Dylan Harris 4 points/.test(i.rows[3]), 'rows ' + i.rows.join(' | '));
      check(i.pod.join(',') === 'Ari Patel,Sam Cole,Field Fred', 'podium ' + i.pod);
      check(/No points yet this week/.test(i.you), 'Ryan has no points from the RPC ' + i.you);
      const calls = await p.evaluate(() => window.__lbRpc);
      check(calls.length >= 1 && calls.every(c => typeof c.p_from === 'string' && typeof c.p_to === 'string'), 'rpc args ' + JSON.stringify(calls));
      // This week runs from Monday 00:00 in New York.
      const wk = calls[0], from = await etStamp(p, wk.p_from), to = await etStamp(p, wk.p_to);
      check(/^Mon \d+ 00:00$/.test(from) && /^Mon \d+ 00:00$/.test(to) && Date.parse(wk.p_to) - Date.parse(wk.p_from) >= 167 * 36e5, 'week window ' + from + ' to ' + to);
      if (vp === 'phone') {
        const pod = await p.evaluate(() => [...document.querySelectorAll('#leaderboard .pgx-pc')].map(c => c.textContent));
        check(JSON.stringify(pod) === JSON.stringify(['AP312', 'SC461', 'FF273']), 'phone podium ' + JSON.stringify(pod));
      }
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async log_win_choices(browser) {
    for (const vp of ['desktop', 'phone']) {
      const s = await setup(browser, { uid: 'u3', name: 'Ryan Sheridan', role: 'manager', viewport: VP[vp], real: vp === 'phone' });
      const p = s.page;
      if (vp === 'desktop') { check(await p.$('.lb-log') && await p.$('.lb-manage-card'), 'manager has no log/manage'); await p.click('.lb-log'); }
      else { const fab = await p.$('.m3-fab:not([hidden])'); check(fab && /Log a win/.test(await fab.textContent()), 'no Log a win button'); await fab.click(); if (await p.$('.hq-sd-i.is-page')) { await wait(p, 250); await p.click('.hq-sd-i.is-page'); } }
      await wait(p, 500);
      const sh = await sheetInfo(p);
      check(sh && sh.title === 'Log a win', 'sheet ' + JSON.stringify(sh));
      check(JSON.stringify(sh.cats) === JSON.stringify(['star5', 'asked', 'photo', 'compliment']), 'choices ' + sh.cats);
      check(JSON.stringify(sh.labels) === JSON.stringify(['Five-star review', 'Asked for by name', 'Photo or video used', 'Customer compliment']), 'labels ' + sh.labels);
      check(!sh.cats.some(c => /upsells|revenue|jobs|5star/.test(c)) && !sh.value, 'old choices ' + sh.cats);
      check(sh.note === 200, 'note maxlength ' + sh.note);
      check(sh.people.indexOf('u4') >= 0 && sh.people.indexOf('u9') >= 0, 'people ' + sh.people);
      check(JSON.stringify(sh.buttons) === JSON.stringify(['Cancel', 'Log win']), 'buttons ' + sh.buttons);
      await p.screenshot({ path: path.join(SHOTS, 'log-win-' + vp + '.png') });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async log_win_undo(browser) {
    const s = await setup(browser, { uid: 'u3', name: 'Ryan Sheridan', role: 'manager', viewport: VP.desktop });
    const p = s.page;
    await p.click('.lb-log'); await wait(p, 500);
    // Nobody picked: nothing saved, the sheet stays.
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 300);
    check((await p.evaluate(() => window.__lbIns.length)) === 0 && await sheetInfo(p), 'saved with no person');
    await p.selectOption('#lb-emp', 'u4'); await p.selectOption('#lb-cat', 'asked'); await p.fill('#lb-note', 'Asked for him on the Smith job');
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 500);
    const ins = await p.evaluate(() => window.__lbIns);
    check(ins.length === 1 && ins[0].t === 'hub_leaderboard', 'insert ' + JSON.stringify(ins));
    const d = ins[0].d;
    check(d.category === 'asked' && d.value === 1 && d.staff_id === 'u4' && d.employee === 'Daniel James' && /^\d{4}-\d\d-\d\d$/.test(d.date) && typeof d.ts === 'number' && Math.abs(d.ts - Date.now()) < 60000 && d.note === 'Asked for him on the Smith job', 'row ' + JSON.stringify(d));
    check(JSON.stringify(Object.keys(d).filter(k => k !== 'id').sort()) === JSON.stringify(['category', 'date', 'employee', 'note', 'staff_id', 'ts', 'value']), 'keys ' + Object.keys(d));
    check(ins[0].id && (d.id === undefined || d.id === ins[0].id), 'id ' + JSON.stringify(ins[0]));
    check(!(await sheetInfo(p)), 'sheet still open');
    const snack = await p.$eval('.m3-snack', n => n.textContent);
    check(/Daniel James/.test(snack) && /Undo/.test(snack), 'snackbar ' + snack);
    await p.click('.m3-snack .m3-snack-a'); await wait(p, 500);
    const del = await p.evaluate(() => window.__lbDel);
    check(del.length === 1 && del[0].t === 'hub_leaderboard' && del[0].id === ins[0].id, 'undo ' + JSON.stringify(del));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async field_cannot_log(browser) {
    for (const [vp, empty] of [['desktop', false], ['phone', false], ['phone', true]]) {
      const s = await setup(browser, { uid: 'u9', name: 'Field Fred', role: 'field', viewport: VP[vp], empty, real: vp === 'phone' });
      const p = s.page;
      const st = await p.evaluate(() => ({ log: !!document.querySelector('.lb-log'), manage: !!document.querySelector('.lb-manage-card'),
        fab: [...document.querySelectorAll('.m3-fab')].filter(f => !f.hidden && f.offsetParent !== null && /Log a win/.test(f.textContent)).length,
        any: [...document.querySelectorAll('#leaderboard button, #leaderboard a')].filter(b => /Log a win/.test(b.textContent)).length }));
      check(!st.log && !st.manage && !st.fab && !st.any, vp + ' field sees ' + JSON.stringify(st));
      await p.evaluate(() => lbAddEntry()); await wait(p, 300);
      check(!(await p.$('.m3-sheet')), 'field opened the sheet');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async legend_six_ways(browser) {
    const LINES = ['Approved upsell 3 + 1 per $100', 'Five-star review 5', 'Asked for by name 5', 'No touch-ups all week 5', 'Photo or video used 3', 'Customer compliment 2'];
    for (const vp of ['desktop', 'phone']) {
      const s = await setup(browser, { uid: 'u9', name: 'Field Fred', role: 'field', viewport: VP[vp] });
      const p = s.page;
      const kinds = await p.evaluate(() => (window.hqPointKinds || []).map(k => k.slice(0, 3)));
      check(JSON.stringify(kinds) === JSON.stringify(KINDS), 'hqPointKinds ' + JSON.stringify(kinds));
      const cv = await p.evaluate(() => (window.hqPointKinds || []).map(k => k[3]));
      check(cv.every(c => /^--m-[a-z0-9-]+$/.test(c)), 'colour vars ' + cv);
      const leg = await p.evaluate(() => [...document.querySelectorAll('#lb-why .lb-why-leg > span')].map(x => x.textContent.replace(/\s+/g, ' ').trim()));
      check(/How points work/.test((await info(p)).why) && JSON.stringify(leg) === JSON.stringify(LINES), 'legend ' + JSON.stringify(leg));
      if (vp === 'phone') {
        await p.addStyleTag({ content: '#leaderboard .pgm { display: block !important; }' });
        const tiles = await p.evaluate(() => [...document.querySelectorAll('#leaderboard .lbp-ways .lbp-way')].map(x => x.querySelector('b').textContent + '|' + x.querySelector('em').textContent));
        const want = ['Approved upsell|3+', 'Five-star review|5', 'Asked for by name|5', 'No touch-ups all week|5', 'Photo or video used|3', 'Customer compliment|2'];
        check(JSON.stringify(tiles) === JSON.stringify(want), 'phone points list ' + JSON.stringify(tiles));
        const ew = await p.evaluate(() => [...new Set([...document.querySelectorAll('#leaderboard .lbp-ways .lbp-way em')].map(e => Math.round(e.getBoundingClientRect().width) + ':' + Math.round(e.getBoundingClientRect().right)))]);
        check(ew.length === 1, 'points badges all the same width and lined up ' + JSON.stringify(ew));
      }
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async tom_from_points(browser) {
    // Last month: Dylan 55, Ari 40. This week: the usual ledger stand-in (Dylan leads there too, so use a different
    // last-month leader to be sure the right window was read): last month's leader is Ari.
    const pts = ((from, to) => {
      const n = new Date(), lm = new Date(n.getFullYear(), n.getMonth() - 1, 15).getTime();
      if (from <= lm && lm < to && to - from < 32 * 864e5) return [
        { staff_id: 'u5', name: 'Ari Patel', upsells: 5, dollar_pts: 10, reviews: 3, asked: 0, photos: 0, compliments: 0, clean_weeks: 0, total: 40 },
        { staff_id: 'u2', name: 'Dylan Harris', upsells: 2, dollar_pts: 4, reviews: 1, asked: 1, photos: 0, compliments: 0, clean_weeks: 2, total: 30 }];
      return null;
    }).toString();
    const s = await setup(browser, { uid: 'u3', name: 'Ryan Sheridan', role: 'manager', viewport: VP.desktop, points: pts });
    const p = s.page;
    await p.evaluate(() => { window.__lbRpc.length = 0; return hqTechOfMonth(); }); await wait(p, 600);
    const t = await p.evaluate(() => ({ who: document.querySelector('#hq-tom-who').value, help: (document.querySelector('#hq-tom-dlg .sa-help') || {}).textContent || '', calls: window.__lbRpc.slice() }));
    check(t.who === 'u5' && /Ari Patel/.test(t.help) && /40 points/.test(t.help), 'tech of the month ' + JSON.stringify(t));
    check(t.calls.length === 1, 'calls ' + JSON.stringify(t.calls));
    const from = await etStamp(p, t.calls[0].p_from), to = await etStamp(p, t.calls[0].p_to);
    check(/^\w+ 1 00:00$/.test(from) && /^\w+ 1 00:00$/.test(to), 'last month window ' + from + ' to ' + to);
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  // As people see it (no forced cards): phone 390, the iPhone Duo folded 453x667 and unfolded 1000x703, desktop 1440.
  async shots(browser) {
    for (const [nm, v, theme] of [['phone-390', { width: 390, height: 844 }, 'light'], ['phone-390-dark', { width: 390, height: 844 }, 'dark'], ['duo-453x667', { width: 453, height: 667 }, 'light'], ['duo-1000x703', { width: 1000, height: 703 }, 'light'], ['desktop-1440', { width: 1440, height: 1000 }, 'light']]) {
      const s = await setup(browser, { uid: 'u3', name: 'Ryan Sheridan', role: 'manager', viewport: v, theme, real: true });
      const p = s.page;
      check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), nm + ' horizontal scroll');
      await shot(p, 'task4-' + nm + '.png');
      if (v.width < 1024) {
        await p.click('[data-lb-pmore]'); await wait(p, 400);
        await shot(p, 'task4-' + nm + '-more.png');
      }
      await p.evaluate(() => lbAddEntry()); await wait(p, 500);
      await p.screenshot({ path: path.join(SHOTS, 'task4-' + nm + '-sheet.png') });
      check(!s.errors.length, nm + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  async mid_table(browser) {
    for (const [vp, theme] of [['desktop', 'light'], ['phone', 'light'], ['desktop', 'dark'], ['phone', 'dark']]) {
      const s = await setup(browser, { viewport: VP[vp], theme });
      const p = s.page, i = await info(p);
      check(/#4/.test(i.you) && /better than 40% of the team/.test(i.you) && /10 more points gets you on the podium/.test(i.you), 'banner ' + i.you);
      check(i.stats[0] === '12' && i.stats[1] === '#4' && i.stats[2] === '#5', 'stats ' + i.stats);
      check(/Where your 12 points came from/.test(i.why) && /Next up: Daniel James/.test(i.why) && /10 points to pass them for #3/.test(i.why) && /12 \/ 21/.test(i.why), 'why ' + i.why);
      check(i.rows.length === 6 && /^1 DH Dylan Harris 30 points/.test(i.rows[0]) && /Tim Cook You 12 points/.test(i.rows[3]), 'rows ' + i.rows.join(' | '));
      check(i.me === 1 && i.crown && i.hx, 'me/crown');
      check(/▲ 1/.test(i.rows[3]) && /▼ 1/.test(i.rows[4]) && /New/.test(i.rows[5]), 'movement ' + i.rows.join(' | '));
      check(i.pod.join(',') === 'Ryan Sheridan,Dylan Harris,Daniel James', 'podium ' + i.pod);
      check(i.cats.join(',') === 'Overall,5★,Upsells,Asked for', 'cats ' + i.cats);
      check(!/\bjobs?\b/i.test(i.text.replace(/Manage entries[\s\S]*/, '')), 'mentions jobs');
      check(/Week ends in|\dd \d\dh/.test(i.cd), 'countdown ' + i.cd);
      check(i.tomAfter && await p.$eval('#hq-tom', t => !t.hidden && /Tech of the Month/.test(t.innerText)), 'Tech of the Month should show under the board');
      check(i.noHScroll, vp + ' horizontal scroll');
      if (vp === 'phone') {
        // The phone blocks: podium (2, 1, 3) with points, Everyone with "You", and Log a win as the floating button.
        const pm = await p.evaluate(() => ({ pod: [...document.querySelectorAll('#leaderboard .pgx-pc')].map(c => c.textContent), rows: [...document.querySelectorAll('#leaderboard .lbp-row')].map(r => r.textContent),
          fab: (document.querySelector('.m3-fab:not([hidden])') || {}).textContent || '', inHero: !!document.querySelector('#leaderboard .pgh .pgh-btn') }));
        check(JSON.stringify(pm.pod) === JSON.stringify(['RS242', 'DH301', 'DJ213']), 'phone podium ' + JSON.stringify(pm.pod));
        // Rows carry an arrow for who moved since last week (Dylan was 3rd, now 1st; Tim was 5th, now 4th; Sam is new).
        check(pm.rows.length === 6 && pm.rows[0] === '1DHDylan H.▲230' && pm.rows[3] === '4TCYou▲112' && pm.rows[5] === '6SCSam C.6', 'phone rows ' + JSON.stringify(pm.rows));
        check(/Log a win/.test(pm.fab) && !pm.inHero, 'phone Log a win ' + JSON.stringify(pm));
      }
      await wait(p, 600);
      await shot(p, 'mid-' + vp + '-' + theme + '.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async first_place(browser) {
    const s = await setup(browser, { uid: 'u2', name: 'Dylan Harris', role: 'field', viewport: VP.phone });
    const i = await info(s.page);
    check(/#1/.test(i.you) && /on the podium/.test(i.you) && /Keep it up/.test(i.you), 'banner ' + i.you);
    check(/You’re in first/.test(i.why) && /6 points ahead of #2/.test(i.why) && !/Next up/.test(i.why), 'why ' + i.why);
    check(i.stats[1] === '#1', 'rank ' + i.stats);
    await shot(s.page, 'first-phone.png');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async no_points_tech(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await setup(browser, { uid: 'u9', name: 'Field Fred', role: 'field', viewport: VP.phone, theme });
      const i = await info(s.page);
      check(/No points yet this week/.test(i.you) && new RegExp(WAYS).test(i.you), 'banner ' + i.you);
      check(i.stats[0] === '0' && i.stats[1] === '—' && i.stats[2] === '—', 'stats ' + i.stats);
      check(/How points work/.test(i.why) && !/Next up/.test(i.why), 'why ' + i.why);
      check(!i.log && !i.manage && i.me === 0, 'tech sees log/manage');
      await s.page.evaluate(() => lbAddEntry()); await wait(s.page, 200);
      check(!(await s.page.$('.m3-sheet')), 'tech opened the Log a win sheet');
      check(i.noHScroll, 'hscroll');
      await shot(s.page, 'nopoints-phone-' + theme + '.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async switching(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    // Upsells rank by approved upsells (3 each) plus 1 per $100 of upsell work.
    await p.click('.lb-sheet .lb-seg button:nth-child(3)'); await wait(p, 500);
    let i = await info(p);
    check(/^1 DJ Daniel James 16 points/.test(i.rows[0]) && i.stats[0] === '7', 'upsell sort ' + i.rows[0] + ' ' + i.stats);
    await p.click('.lb-sheet .lb-seg button:nth-child(2)'); await wait(p, 500);
    i = await info(p); check(/Dylan Harris 15 points/.test(i.rows[0]), '5star sort ' + i.rows[0]);
    await p.click('.lb-sheet .lb-seg button:nth-child(1)'); await wait(p, 300);
    await p.click('.lb-hero .lb-seg button:nth-child(2)'); await wait(p, 600);
    i = await info(p); check(i.period === 'Monthly' && /Month ends in/.test(i.cd), 'monthly ' + i.period + ' ' + i.cd);
    await p.click('.lb-hero .lb-seg button:nth-child(3)'); await wait(p, 600);
    i = await info(p);
    check(i.period === 'All time' && i.mv === 0 && i.mvb === 0 && /Since Hero HQ started/.test(i.cd), 'all time ' + JSON.stringify([i.period, i.mv, i.mvb, i.cd]));
    check(/^1 RS Ryan Sheridan/.test(i.rows[0]), 'all time order ' + i.rows[0]);
    await shot(p, 'alltime-desktop.png');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async empty(browser) {
    for (const [role, vp] of [['admin', 'desktop'], ['field', 'phone']]) {
      const s = await setup(browser, { role, viewport: VP[vp], empty: true });
      const i = await info(s.page);
      check(i.empty && i.rows.length === 0 && /No points yet this week/.test(i.you), 'empty ' + JSON.stringify(i.you));
      check(i.pod.join(',') === 'Open spot,Open spot,Open spot', 'pod ' + i.pod);
      check(i.noHScroll, 'hscroll');
      await shot(s.page, 'empty-' + vp + '.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async widths(browser) {
    for (const w of [375, 768, 1024, 1280]) {
      const s = await setup(browser, { viewport: { width: w, height: 900 } });
      const i = await info(s.page);
      check(i.noHScroll, w + ' horizontal scroll');
      const clipped = await s.page.evaluate(() => [...document.querySelectorAll('.lb-seg button, .lb-cd, .lb-pt, .lb-log')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
      check(!clipped.length, w + ' clipped ' + clipped);
      if (w === 768) await shot(s.page, 'mid-768.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  }
};

(async () => {
  const want = (process.argv[2] || 'all').split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want[0] !== 'all' && want.indexOf(name) < 0) continue;
    try { await fn(browser); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
