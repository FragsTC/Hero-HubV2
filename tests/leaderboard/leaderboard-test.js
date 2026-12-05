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
// Entries built in the page so "this week" / "last week" follow the page's clock.
// This week (points): Dylan 30, Ryan 24, Daniel 21, Tim 12 (+50 jobs, not scored), Ari 9, Sam 6.
// Last week ranks: Ryan 1, Daniel 2, Dylan 3, Tim 5, Ari 4; Sam had nothing (shows "New").
function buildEntries() {
  const now = Date.now(), d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay());
  const lastWeek = d.getTime() - 2 * 864e5, cur = now - 60000;
  const rows = [];
  const add = (staff_id, employee, category, value, ts) => rows.push({ id: 'e' + rows.length, staff_id, employee, category, value, date: new Date(ts).toISOString().slice(0, 10), ts });
  [['u2', 'Dylan Harris', 3, 3, 600], ['u3', 'Ryan Sheridan', 2, 2, 800], ['u4', 'Daniel James', 1, 2, 1000], ['u1', 'Tim Cook', 1, 1, 400], ['u5', 'Ari Patel', 0, 2, 300], ['u6', 'Sam Cole', 0, 1, 300]]
    .forEach(r => { if (r[2]) add(r[0], r[1], '5star', r[2], cur); add(r[0], r[1], 'upsells', r[3], cur); add(r[0], r[1], 'revenue', r[4], cur); });
  add('u1', 'Tim Cook', 'jobs', 50, cur);
  [['u3', 'Ryan Sheridan', 10], ['u4', 'Daniel James', 8], ['u2', 'Dylan Harris', 6], ['u5', 'Ari Patel', 4], ['u1', 'Tim Cook', 2]]
    .forEach(r => add(r[0], r[1], '5star', r[2], lastWeek));
  return rows;
}
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.desktop, theme = null, empty = false } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ src, role, uid, name, empty }) => {
    const rows = empty ? [] : (new Function('return (' + src + ')()'))();
    window.__lbPuts = [];
    // (outbox.js wraps HubDB.getMap and routes assignments to its inner call, so don't chain to the old one.)
    HubDB.getMap = async (t) => {
      if (t === 'hub_leaderboard') { const m = {}; rows.forEach(r => { m[r.id] = r; }); return m; }
      return {};
    };
    HubDB.put = async (t, id, d) => { window.__lbPuts.push({ t, id, d }); return d; };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
  }, { src: buildEntries.toString(), role, uid, name, empty });
  await s.page.evaluate(() => { goTo('leaderboard'); });
  // Phones open on the mockup's podium hero and Everyone card (.pgm, checked in mid_table); the cards below sit behind
  // the "More" row. These cases read those cards, so show them on phones.
  if ((viewport.width || 0) < 1024) await s.page.addStyleTag({ content: '#leaderboard .lb-hero, #leaderboard .lb-sheet, #leaderboard .lb-manage-card, #leaderboard #hq-tom { display: block !important; } #leaderboard .pgm { display: none !important; }' });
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

const CASES = {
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
      check(i.cats.join(',') === 'Overall,5★,Upsells,Revenue', 'cats ' + i.cats);
      check(!/\bjobs?\b/i.test(i.text.replace(/Manage entries[\s\S]*/, '')), 'mentions jobs');
      check(/Week ends in|\dd \d\dh/.test(i.cd), 'countdown ' + i.cd);
      check(i.tomAfter && await p.$eval('#hq-tom', t => !t.hidden && /Tech of the Month/.test(t.innerText)), 'Tech of the Month should show under the board');
      check(i.noHScroll, vp + ' horizontal scroll');
      if (vp === 'phone') {
        // The phone blocks: podium (2, 1, 3) with points, Everyone with "You", and Log a win as the floating button.
        const pm = await p.evaluate(() => ({ pod: [...document.querySelectorAll('#leaderboard .pgx-pc')].map(c => c.textContent), rows: [...document.querySelectorAll('#leaderboard .pgm-lbr')].map(r => r.textContent),
          fab: (document.querySelector('.m3-fab:not([hidden])') || {}).textContent || '', inHero: !!document.querySelector('#leaderboard .pgh .pgh-btn') }));
        check(JSON.stringify(pm.pod) === JSON.stringify(['RS242', 'DH301', 'DJ213']), 'phone podium ' + JSON.stringify(pm.pod));
        check(pm.rows.length === 6 && pm.rows[0] === '1DHDylan H.30' && pm.rows[3] === '4TCYou12', 'phone rows ' + JSON.stringify(pm.rows));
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
      check(/No points yet this week/.test(i.you) && /5★ reviews, upsells and revenue all earn you points/.test(i.you), 'banner ' + i.you);
      check(i.stats[0] === '0' && i.stats[1] === '—' && i.stats[2] === '—', 'stats ' + i.stats);
      check(/How points work/.test(i.why) && !/Next up/.test(i.why), 'why ' + i.why);
      check(!i.log && !i.manage && i.me === 0, 'tech sees log/manage');
      await s.page.evaluate(() => lbAddEntry()); await wait(s.page, 200);
      check(await s.page.$eval('#lb-log-form', f => f.style.display === 'none'), 'tech opened the dialog');
      check(i.noHScroll, 'hscroll');
      await shot(s.page, 'nopoints-phone-' + theme + '.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async manager_log(browser) {
    const s = await setup(browser, { uid: 'u3', name: 'Ryan Sheridan', role: 'manager', viewport: VP.desktop });
    const p = s.page;
    let i = await info(p);
    check(i.log && i.manage, 'manager has no log/manage');
    await p.click('.lb-log'); await wait(p, 300);
    check(await p.$eval('#lb-log-form', f => f.style.display !== 'none'), 'dialog not open');
    const opts = await p.$$eval('#lb-cat option', o => o.map(x => x.value));
    check(opts.indexOf('jobs') < 0 && opts.indexOf('5star') >= 0, 'options ' + opts);
    check(!/job/i.test(await p.$eval('#lb-value', e => e.placeholder)), 'placeholder mentions jobs');
    await p.screenshot({ path: path.join(SHOTS, 'manager-dialog.png') });
    await p.selectOption('#lb-emp', 'u4'); await p.selectOption('#lb-cat', '5star'); await p.fill('#lb-value', '2');
    await p.click('#lb-log-form .btn-primary'); await wait(p, 400);
    const puts = await p.evaluate(() => window.__lbPuts);
    check(puts.length === 1 && puts[0].d.staff_id === 'u4' && puts[0].d.category === '5star', 'put ' + JSON.stringify(puts));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async switching(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    await p.click('.lb-sheet .lb-seg button:nth-child(4)'); await wait(p, 500);
    let i = await info(p);
    check(/^1 DJ Daniel James 10 points/.test(i.rows[0]) && i.stats[0] === '4', 'revenue sort ' + i.rows[0] + ' ' + i.stats);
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
