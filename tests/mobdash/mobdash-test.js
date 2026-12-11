// Phone dashboard (js/mob-dash.js, css/mob-dash.css) against a faked database.
// Run: BASE=http://127.0.0.1:8797/ node tests/mobdash/mobdash-test.js [case,...|all]
// Covers: tech before Start my day (checklist, week strip, timeline, weather, rank, upsells), tech on the clock
// (live clock, Up next, Checks to hand in), manager (board progress, Checks to collect + Mark received, Gear for
// tomorrow only when there are requests, Recent quotes, team goal), dark mode, the pill tab bar, desktop untouched.
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const PHONE = { width: 390, height: 844 };

function fixtures() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const key = (dt) => dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  const T = key(now), at = (dd, h, mi) => new Date(y, m, d + dd, h, mi).getTime();
  const mon = new Date(y, m, d - ((now.getDay() + 6) % 7));
  const tomorrow = key(new Date(y, m, d + 1));
  const iso = (dd) => new Date(y, m, d + dd, 0, 1).toISOString();
  const hhmm = (dh) => { const t = new Date(Date.now() + dh * 3600000); return t.getDate() !== d ? (dh < 0 ? '00:00' : '23:59') : String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  return {
    T, tomorrow, monIso: mon.toISOString(),
    cal: [{ id: 'e1', title: 'Shop meetup', date: T, startTime: hhmm(-2), note: 'Load Truck 3, pick up ladders' },
          { id: 'e2', title: 'Safety huddle', date: T, startTime: hhmm(1), note: 'At the shop' },
          { id: 'e3', title: 'Rain day call', date: key(new Date(y, m, d + 1)), type: 'weather', scope: 'full' }],
    off: [{ kind: 'off', staff_id: 'u4', name: 'Jordan Lee', dates: [T] }],
    lb: { a: { staff_id: 'u3', employee: 'Marcus Lee', category: 'upsells', value: 10, ts: at(0, 8, 0) },
          b: { staff_id: 'u1', employee: 'Tim Cook', category: 'upsells', value: 6, ts: at(0, 8, 0) },
          c: { staff_id: 'u5', employee: 'Kevin Ross', category: 'upsells', value: 2, ts: at(0, 8, 0) } },
    ups: [{ id: 'x1', created_by: 'u1', created_at: iso(0), data: { staff_id: 'u1', status: 'approved', amount: 420, date: T } },
          { id: 'x2', created_by: 'u1', created_at: iso(-2), data: { staff_id: 'u1', status: 'approved', amount: 960, date: key(new Date(y, m, Math.max(1, d - 2))) } }],
    recog: { r1: { to: 'Tim Cook', to_id: 'u1', from: 'Dana', reason: 'Great job', ts: at(0, 7, 0) }, r2: { to: 'Tim Cook', to_id: 'u1', from: 'Kevin', reason: 'Thanks', ts: at(0, 6, 0) } },
    checks: [{ id: 'k1', status: 'out', created_by: 'u1', created_by_name: 'Tim Cook', amount: 400, created_at: iso(-3) },
             { id: 'k2', status: 'out', created_by: 'u1', created_by_name: 'Tim Cook', amount: 300, created_at: iso(-1) },
             { id: 'k3', status: 'out', created_by: 'u3', created_by_name: 'Marcus Lee', amount: 1450, created_at: iso(-8) },
             { id: 'k4', status: 'out', created_by: 'u2', created_by_name: 'Ana Kim', amount: 1090, created_at: iso(-2) },
             { id: 'k5', status: 'received', created_by: 'u2', created_by_name: 'Ana Kim', amount: 50, created_at: iso(-9) }],
    equip: [{ id: 'q1', status: 'waiting', reminded_at: iso(0), job_date: tomorrow, assignee: 'u5', assignee_name: 'Devon Vale', job: 'Maple Ridge job', items: [{ name: 'Pressure washer' }] },
            { id: 'q2', status: 'waiting', job_date: tomorrow, assignee: 'u3', assignee_name: 'Marcus Lee', job: 'Oak St job', items: [{ name: '40 ft ladder' }] },
            { id: 'q3', status: 'seen', job_date: tomorrow, assignee: 'u2', assignee_name: 'Ana Kim', items: [{ name: 'Squeegee kit' }] }],
    quotes: [{ id: 'cq1', name: 'Oakridge Plaza', price: 4950, created_by_email: 'tim@hero-hub.test', updated_at: iso(-1) }],
    resq: [{ id: 'rq1', name: 'Whitfield', address: '3 Lake Dr', total: 1480, seller: 'Jordan Lee', savedAt: at(0, 9, 0) }],
    goal: { goal: 8000, sold: 4860 },
    pwOn: { s1: { type: 'Start', truck: 'Truck 3', start: 1284, date: T, ts: Date.now() - (3 * 3600 + 12 * 60) * 1000, staff_id: 'u1', employee: 'Tim Cook' } },
    board: {
      hub_boards: [{ id: 'b1', name: 'Tim', archived: false }],
      hub_board_columns: [
        { id: 'st', board_id: 'b1', builtin: 'status', type: 'status', pos: 1, settings: { labels: [{ id: 'd', name: 'Done', done: true }, { id: 'w', name: 'Working on it' }, { id: 's', name: 'Stuck' }] } },
        { id: 'pr', board_id: 'b1', builtin: 'priority', type: 'status', pos: 2, settings: { labels: [{ id: 'u', name: 'Urgent' }, { id: 'h', name: 'High' }] } },
        { id: 'du', board_id: 'b1', builtin: 'due', type: 'date', pos: 3 },
        { id: 'pe', board_id: 'b1', type: 'person', pos: 0 }],
      hub_board_items: [
        { id: 'i1', board_id: 'b1', title: 'Order squeegee rubber', vals: { pe: 'u1', st: 'w', pr: 'u', du: key(new Date(y, m, d - 2)) }, done_at: null },
        { id: 'i2', board_id: 'b1', title: 'Call back Oak St quote', vals: { pe: 'u1', st: 's', pr: 'h' }, done_at: null },
        { id: 'i3', board_id: 'b1', title: 'Schedule Truck 4 inspection', vals: { pe: 'u1' }, done_at: null },
        { id: 'i4', board_id: 'b1', title: 'Order ladders', vals: { pe: 'u1', st: 'd' }, done_at: iso(0) },
        { id: 'i5', board_id: 'b1', title: 'Someone else', vals: { pe: 'u9', st: 'w' }, done_at: null }]
    }
  };
}

async function open(browser, role, { onClock = false, theme = null, viewport = PHONE, noEquip = false } = {}) {
  const F = fixtures();
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { tables: JSON.parse(JSON.stringify(F.board)), rpc: {} } });
  const page = s.page || s;
  await page.evaluate(({ F, onClock, noEquip }) => {
    const maps = { hub_pw_logs: onClock ? F.pwOn : {}, hub_truck_inspections: {}, hub_leaderboard: F.lb, hub_recognition: F.recog };
    HubDB.getMap = async (t) => JSON.parse(JSON.stringify(maps[t] || {}));
    HubDB.list = async (t) => JSON.parse(JSON.stringify(t === 'hub_calendar_events' ? F.cal : t === 'hub_res_quotes' ? F.resq : []));
    const of = HubDB.client.from.bind(HubDB.client);
    const rows = { hub_upsells: F.ups, quotes: F.quotes };
    HubDB.client.from = (t) => {
      if (!rows[t]) return of(t);
      const q = {}; ['select', 'order', 'limit', 'eq', 'neq', 'in', 'is', 'gte', 'lte'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r({ data: JSON.parse(JSON.stringify(rows[t])), error: null }); return q;
    };
    window.__mdRcv = [];
    HubDB.client.rpc = async (n, a) => {
      if (n === 'hub_team_time_off') return { data: F.off, error: null };
      if (n === 'hub_upsell_goal') return { data: F.goal, error: null };
      // This month's points (Marcus 30, Tim 18, Kevin 6), as hub_points() would work them out from F.lb.
      if (n === 'hub_points') return { data: Object.values(F.lb).map(e => ({ staff_id: e.staff_id, name: e.employee, upsells: e.value, dollar_pts: 0, reviews: 0, asked: 0, photos: 0, compliments: 0, clean_weeks: 0, total: e.value * 3 })).sort((a, b) => b.total - a.total), error: null };
      if (n === 'hub_check_receive') { window.__mdRcv.push(a); const c = F.checks.find(x => x.id === a.p_id); if (c) c.status = a.p_undo ? 'out' : 'received'; return { data: null, error: null }; }
      return { data: null, error: null };
    };
    window.hqChecks = window.hqChecks || {};
    window.hqChecks.rows = () => F.checks; window.hqChecks.reload = async () => {};
    window.hqEquip = window.hqEquip || {};
    window.hqEquip.rows = () => noEquip ? [] : F.equip;
    window.hhMyTruck = () => ({ truck: 'Truck 3' });
    localStorage.setItem('wh-ops-weather-cache', JSON.stringify({ current: { temperature_2m: 43, weather_code: 3 }, locationLabel: 'Durham, NC' }));
  }, { F, onClock, noEquip });
  await page.evaluate(() => window.hqMobDash.refresh());
  await page.waitForTimeout(700);
  return { s, page, errors: s.errors || [] };
}
const text = (p) => p.evaluate(() => (document.getElementById('mdash') || {}).innerText || '');

const CASES = {
  async tech_before(b) {
    const { page } = await open(b, 'field');
    const t = await text(page);
    check(/Morning checklist/.test(t), 'checklist hero missing');
    check(/Start my day/i.test(t), 'Start my day button missing');
    check(/Shop meetup/i.test(t) && /Jordan off/i.test(t), 'timeline should show the calendar event and who is off: ' + t.replace(/\s+/g, ' '));
    check(/\d+°/.test(t), 'weather tile missing: ' + t);
    check(/#2/.test(t) && /behind Marcus/.test(t), 'rank tile should read #2, behind Marcus: ' + t);
    check(/\$1,380/.test(t), 'my upsells total should be $1,380');
    check(await page.evaluate(() => getComputedStyle(document.getElementById('m-topbar') || document.body).display === 'none' || !document.getElementById('m-topbar')), 'top bar should be hidden on the phone home');
    await page.evaluate(() => window.goTo('home')); await page.waitForTimeout(500);
    const navOk = await page.evaluate(() => { const n = document.querySelector('.m3-nav'); return n && n.classList.contains('md-pillnav') && !!n.querySelector('[aria-current="page"]'); });
    check(navOk, 'phone nav should be the pill bar with Home current: ' + await page.evaluate(() => { const n = document.querySelector('.m3-nav'); return n ? n.className + ' ' + (document.querySelector('.screen.active') || {}).id + ' ' + [...n.querySelectorAll('[data-m3-go]')].map(b => b.getAttribute('data-m3-go') + ':' + b.getAttribute('aria-current')).join(',') : 'none'; }));
    await page.screenshot({ path: path.join(SHOTS, 'tech-before.png'), fullPage: true });
    // tapping another day in the week strip switches the timeline (any day but today, so this passes on every weekday)
    const pick = await page.$eval('#mdash .md-week', w => { const bs = [...w.querySelectorAll('button')]; const i = bs.findIndex(x => !x.classList.contains('on')); return [i + 1, bs[i].getAttribute('aria-label').split(',')[0]]; });
    await page.click('#mdash .md-week button:nth-child(' + pick[0] + ')');
    check(new RegExp(pick[1]).test(await text(page)), 'choosing ' + pick[1] + ' should retitle the timeline');
  },
  async tech_on_clock(b) {
    const { page } = await open(b, 'field', { onClock: true });
    const t = await text(page);
    check(/On the clock since/.test(t), 'clock pill missing');
    check(/^3:1\d/m.test(t) || /3:1\d/.test(t), 'clock should read about 3:12: ' + t.slice(0, 200));
    check(/End my day/i.test(t), 'End my day missing');
    check(/Up next/i.test(t) && /Safety huddle/i.test(t) && !/Shop meetup/i.test(t), 'Up next should only list what is still ahead');
    check(/Checks to hand in/i.test(t) && /\$700/.test(t) && /2 checks/.test(t), 'checks tile should show $700, 2 checks');
    check(/Oldest 3 days/.test(t), 'oldest age missing');
    check(/2\s*Shout outs this week/i.test(t), 'shout outs tile should show 2');
    await page.screenshot({ path: path.join(SHOTS, 'tech-on-clock.png'), fullPage: true });
  },
  async manager(b) {
    const { page } = await open(b, 'manager');
    const t = await text(page);
    check(/1 of 4 done/.test(t), 'board progress should read 1 of 4 done: ' + t.slice(0, 300));
    check(/Order squeegee rubber/.test(t) && /Overdue since/.test(t), 'top item should be the overdue urgent one');
    check(/\$3,240/.test(t) && /Marcus/.test(t) && /8 days/.test(t), 'checks to collect should total $3,240 and flag Marcus: ' + t);
    check(/Gear for tomorrow/i.test(t) && /Pressure washer/.test(t) && /Overdue/.test(t), 'gear for tomorrow missing');
    check(/Recent quotes/i.test(t) && /Oakridge Plaza/.test(t) && /Whitfield/.test(t), 'quotes missing');
    check(/\$4,860/.test(t) && /61% of goal/.test(t), 'team goal missing');
    await page.screenshot({ path: path.join(SHOTS, 'manager.png'), fullPage: true });
    await page.click('#mdash [data-md="receive"]');
    await page.waitForTimeout(400);
    const n = await page.evaluate(() => window.__mdRcv.length);
    check(n === 1, 'Mark received should call hub_check_receive for the oldest holder (Marcus, 1 check), got ' + n);
  },
  async manager_no_gear(b) {
    const { page } = await open(b, 'manager', { noEquip: true });
    check(!/Gear for tomorrow/i.test(await text(page)), 'Gear for tomorrow should hide when there are no requests');
  },
  async dark(b) {
    const { page } = await open(b, 'manager', { theme: 'dark' });
    await page.screenshot({ path: path.join(SHOTS, 'manager-dark.png'), fullPage: true });
    const p2 = (await open(b, 'field', { theme: 'dark', onClock: true })).page;
    await p2.screenshot({ path: path.join(SHOTS, 'tech-dark.png'), fullPage: true });
  },
  // A foldable's inner screen: two cards across the top (account button cut into the left one, search and the bell
  // into the right one), two columns below, nothing under the status bar on the right edge.
  async wide(b) {
    for (const role of ['manager', 'field']) {
      const { page } = await open(b, role, { viewport: { width: 1000, height: 703 } });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 62, bottom: 0, left: 0 } });
      await page.evaluate(() => window.hqMobDash.render()); await page.waitForTimeout(200);
      const r = await page.evaluate(() => {
        const box = (s) => { const e = document.querySelector('#mdash ' + s); if (!e) return null; const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width }; };
        return { wide: document.body.classList.contains('mdash-wide'), hero: box('.md-top > .md-hero'), side: box('.md-top > .md-side'), av: box('.md-lnotch [data-md=account]'),
          bell: box('.md-side [data-md=search]'), dockBell: !!document.querySelector('.hq-dk-act [data-dk-act=bell]'), heroNotch: !!document.querySelector('#mdash .md-hero .md-notch'), cols: document.querySelectorAll('#mdash .md-cols > .md-col').length, vw: innerWidth };
      });
      const tag = role + ' ' + JSON.stringify(r);
      check(r.wide && r.hero && r.side && r.cols === 2, 'two cards and two columns: ' + tag);
      check(Math.abs(r.hero.t - r.side.t) < 1 && r.side.l > r.hero.r, 'cards side by side: ' + tag);
      check(r.av && Math.abs(r.av.l - r.hero.l) < 2 && Math.abs(r.av.t - r.hero.t) < 2, 'account button in the left card\'s corner: ' + tag);
      check(r.bell && Math.abs(r.bell.r - r.side.r) < 2 && r.bell.r <= r.vw - 62, 'search in the right card\'s corner, clear of the status bar (the bell is in the dock): ' + tag);
      check(!r.heroNotch, 'the left card has no search/bell cut-out: ' + tag);
      if (role === 'manager') {
        const w = await page.evaluate(() => {
          const box = (e) => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom }; };
          const pn = [...document.querySelectorAll('#mdash .md-pn')].map(e => ({ cls: e.className, head: (e.querySelector('.md-pnh h3') || {}).textContent, ...box(e) }));
          const cols = [...document.querySelectorAll('#mdash .md-cols > .md-col')].map(box), hero = box(document.querySelector('#mdash .md-top > .md-hero')), side = box(document.querySelector('#mdash .md-top > .md-side'));
          return { pn, cols, hero, side, tup: (document.querySelector('#mdash .md-tup') || {}).innerText || '', due: (document.querySelector('#mdash .md-pnb.is-due') || {}).textContent || '' };
        });
        const heads = w.pn.map(x => x.head).join('|');
        check(/Checks to collect/i.test(heads) && /Today.s schedule/i.test(heads) && /Recent quotes/i.test(heads) && /Gear for tomorrow/i.test(heads), 'headed panels: ' + heads);
        check(Math.abs(w.cols[0].r - w.hero.r) < 1.5 && Math.abs(w.cols[1].l - w.side.l) < 1.5, 'columns line up with the top cards: ' + JSON.stringify(w));
        check(Math.abs(w.cols[0].b - w.cols[1].b) < 1.5, 'columns end together: ' + JSON.stringify(w.cols));
        check(/\$3,240 out/.test(w.due), 'checks badge shows what is out: ' + w.due);
        check(/Team upsells/i.test(w.tup) && /\$1,380/.test(w.tup) && /approved/.test(w.tup), 'team upsells card: ' + w.tup);
        // each column scrolls on its own; the page and the top cards stay put
        const sc = await page.evaluate(() => { const c = [...document.querySelectorAll('#mdash .md-cols > .md-col')];
          return { doc: document.scrollingElement.scrollHeight, vh: innerHeight, cols: c.map(x => [x.scrollHeight, x.clientHeight, getComputedStyle(x).overflowY]) }; });
        check(sc.doc <= sc.vh + 1 && sc.cols.every(x => x[2] === 'auto'), 'page does not scroll, columns do: ' + JSON.stringify(sc));
        const rc = await page.evaluate(() => { const r = document.querySelectorAll('#mdash .md-cols > .md-col')[1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
        const top0 = await page.evaluate(() => document.querySelector('#mdash .md-top > .md-side').getBoundingClientRect().top);
        await page.mouse.move(...rc); await page.waitForTimeout(150); await page.mouse.wheel(0, 300); await page.waitForTimeout(900);
        const after = await page.evaluate(() => { const c = document.querySelectorAll('#mdash .md-cols > .md-col'); return { y: scrollY, l: c[0].scrollTop, r: c[1].scrollTop, top: document.querySelector('#mdash .md-top > .md-side').getBoundingClientRect().top }; });
        check(after.y === 0 && after.l === 0 && after.top === top0 && (after.r > 0 || sc.cols[1][0] <= sc.cols[1][1]), 'scrolling the right column moves only that column: ' + JSON.stringify({ after, rc, sc, hit: await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.className + ' < ' + (e.closest('.md-col') ? 'col' : 'nocol')); }, rc) }));
        const kept = await page.evaluate(() => { const c = () => document.querySelectorAll('#mdash .md-cols > .md-col')[1]; c().scrollTop = 120; const want = c().scrollTop; window.hqMobDash.render(); return [want, c().scrollTop]; });
        check(kept[0] === kept[1], 'a refresh keeps the column where it was scrolled: ' + JSON.stringify(kept));
        await page.evaluate(() => { document.querySelectorAll('#mdash .md-cols > .md-col')[1].scrollTop = 0; });
      }
      await page.screenshot({ path: path.join(SHOTS, 'wide-' + role + '.png') });
    }
    const { page } = await open(b, 'field');
    check(!(await page.evaluate(() => document.body.classList.contains('mdash-wide') || !!document.querySelector('#mdash .md-top'))), 'regular phones keep one column');
  },
  async desktop(b) {
    const { page } = await open(b, 'manager', { viewport: { width: 1440, height: 1000 } });
    const on = await page.evaluate(() => document.body.classList.contains('mdash-on') || (document.getElementById('mdash') && getComputedStyle(document.getElementById('mdash')).display !== 'none'));
    check(!on, 'desktop should keep the desktop dashboard');
  }
};

module.exports = { open, fixtures };
if (require.main === module) (async () => {
  const want = (process.argv[2] || 'all') === 'all' ? Object.keys(CASES) : process.argv[2].split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const k of want) {
    try { await CASES[k](browser); console.log('PASS', k); }
    catch (e) { fail++; console.log('FAIL', k + ':', e.message); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
