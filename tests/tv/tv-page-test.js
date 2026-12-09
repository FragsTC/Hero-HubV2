// Shop TV page (HeroHub_v104/tv.html, js/tv.js, css/tv.css), built from docs/mockups/tv-board-mockup.src.html.
// Run from the repo root, with the app served:
//   (cd HeroHub_v104 && python3 -m http.server 8803) &
//   BASE=http://127.0.0.1:8803/ node tests/tv/tv-page-test.js [case,...]      (no case = all; "shots" saves screenshots)
// Every tv-board response is a fixture served with page.route. Requests to the Supabase project and to any other
// outside host are answered or aborted here, so nothing reaches the live endpoint, and the TV code is a fake one.
// Timers run on Playwright's fake clock (page.clock), paused so time moves only with advance(); CSS animations
// still run in real time.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:8803/';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const CODE = 'test-code-not-a-real-one';
const VP = { width: 1920, height: 1080 };
function check(c, m) { if (!c) throw new Error(m); }
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// December is EST (UTC-5) all month, so ET wall time is UTC minus five hours.
const ET = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h + 5, mi);
const NOW = ET(2026, 12, 9, 10, 30);             // Wednesday 9 December 2026, 10:30 AM
const WEEK = [ET(2026, 12, 7), ET(2026, 12, 14)];
const MONTH = [ET(2026, 12, 1), ET(2027, 1, 1)];

// Synthetic "photos" (no real faces): an SVG served for photos.test URLs. broken.jpg is a 404, for the initials fallback.
const PHOTO = (hue) => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 45% 62%)"/><stop offset="1" stop-color="hsl(${hue} 50% 30%)"/></linearGradient></defs><rect width="256" height="256" fill="url(#g)"/><circle cx="128" cy="104" r="50" fill="hsl(${hue} 30% 86%)"/><path d="M38 256c8-60 48-90 90-90s82 30 90 90z" fill="hsl(${hue} 30% 86%)"/></svg>`;

// id, name, week total, month total, week upsells, week reviews, streak, photo
const PEOPLE = [
  ['s-maria', 'Maria Lopez', 62, 150, 8, 3, 5, 'https://photos.test/maria.svg?h=205'],
  ['s-jake', 'Jake Miller', 55, 161, 7, 2, 3, 'https://photos.test/broken.jpg'],
  ['s-dana', 'Dana Reed', 48, 140, 5, 4, 0, 'https://photos.test/dana.svg?h=350'],
  ['s-chris', 'Chris Hall', 40, 120, 6, 1, 2, null],
  ['s-tyler', 'Tyler Brooks', 35, 98, 4, 2, 4, null],
  ['s-sam', 'Sam Ortiz', 30, 92, 3, 2, 0, null],
  ['s-andre', 'Andre Wells', 30, 77, 3, 1, 1, null],
  ['s-kayla', 'Kayla Ford', 22, 64, 2, 1, 0, null],
  ['s-luis', 'Luis Garcia', 15, 60, 2, 1, 0, null],
  ['s-priya', 'Priya Shah', 9, 41, 2, 0, 0, null]
];
const etDay = (ms) => Math.floor((ms - 5 * 3600e3) / 864e5);
function cum(total, n) { const o = []; for (let i = 0; i < n; i++) o.push(i === n - 1 ? total : Math.round(total * Math.pow((i + 1) / n, 1.3))); return o; }
function person(r, period, now) {
  const week = period === 'w', total = week ? r[2] : r[3], up = week ? r[4] : r[4] * 3, rev = week ? r[5] : r[5] * 2;
  const n = etDay(now) - etDay(week ? WEEK[0] : MONTH[0]) + 1;
  return { staff_id: r[0], name: r[1], photo: r[7], total, upsells: up, reviews: rev, earned: total * 7,
    by: { upsell: up * 3, dollar: Math.max(0, total - up * 3 - rev * 5), star5: rev * 5, asked: 0, photo: 0, compliment: 0, clean: 0 },
    days: cum(total, n), streak: r[6], best_week: 100, cheers_today: 0 };
}
// A tv-board payload as Task 2/3 describe it (times are ms epoch; no amount, customer, address or phone keys).
function board(o = {}) {
  const now = o.now || NOW;
  const ev = [
    { ts: now - 40 * 60e3, kind: 'up', points: 9, service: 'Gutters', staff_id: 's-maria' },
    { ts: now - 70 * 60e3, kind: 'star5', points: 5, service: null, staff_id: 's-dana' },
    { ts: now - 95 * 60e3, kind: 'up', points: 6, service: 'Screens', staff_id: 's-jake' },
    { ts: now - 150 * 60e3, kind: 'up', points: 12, service: 'Pressure washing', staff_id: 's-chris' },
    { ts: now - 26 * 3600e3, kind: 'compliment', points: 2, service: null, staff_id: 's-tyler' },
    { ts: now - 27 * 3600e3, kind: 'up', points: 7, service: 'Solar panel cleaning', staff_id: 's-sam' }
  ];
  const b = {
    now, mode: o.mode || 'w', open: o.open !== undefined ? o.open : true, shout: null, command: null,
    week: { start: WEEK[0], end: WEEK[1], pace: [20, 41, 55, 66, 78, 86, 90], champion_last: { staff_id: 's-jake', total: 90 }, clean_last: ['s-chris', 's-dana', 's-maria'],
      events: ev.map((e, i) => ({ ...e, ref: (e.kind === 'up' ? 'upsell:fx-' : 'win:fx-') + i })), people: PEOPLE.map((r) => person(r, 'w', now)) },
    month: { start: MONTH[0], end: MONTH[1], label_last: 'November', pace: Array.from({ length: 31 }, (_, d) => Math.round(290 * Math.pow((d + 1) / 31, 1.05))),
      events: ev.map((e, i) => ({ ...e, ref: (e.kind === 'up' ? 'upsell:fx-' : 'win:fx-') + i })), people: PEOPLE.map((r) => person(r, 'm', now)).sort((a, b) => b.total - a.total) }
  };
  return b;
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const sortP = (b) => ['week', 'month'].forEach((k) => b[k].people.sort((x, y) => y.total - x.total || x.name.localeCompare(y.name)));
// Adds one event to a payload the way the server would: totals, counts, today's running total and the event lists.
let refN = 0;
function addEvent(b, id, kind, points, service, ts) {
  ts = ts || b.now - 5e3; const ref = (kind === 'up' ? 'upsell:add-' : 'win:add-') + (++refN);
  for (const k of ['week', 'month']) {
    let p = b[k].people.find((x) => x.staff_id === id);
    if (!p) { p = person(PEOPLE.find((r) => r[0] === id), k === 'week' ? 'w' : 'm', b.now); Object.assign(p, { total: 0, upsells: 0, reviews: 0, days: p.days.map(() => 0) }); b[k].people.push(p); }
    p.total += points; p.days[p.days.length - 1] += points;
    if (kind === 'up') p.upsells++; if (kind === 'star5') p.reviews++;
    b[k].events.unshift({ ts, kind, points, service: service || null, staff_id: id, ref });
    b[k].events = b[k].events.slice(0, 20);
  }
  sortP(b); return b;
}
const tick = (b, ms) => { const c = clone(b); c.now += ms; return c; };

// ---------- harness ----------
// ctl.next(...) sets the answer to the following polls: a payload, { status, body }, or 'fail' (network error).
async function openTv(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: VP });
  const page = await ctx.newPage();
  const errors = [], live = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push('console: ' + m.text()); });
  const ctl = { answers: [], last: null, calls: 0, codes: [], query: [], next(...a) { this.answers.push(...a); return this; } };
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE)) return route.continue();
    const u = new URL(url);
    if (u.hostname === 'photos.test') {
      if (/broken/.test(u.pathname)) return route.fulfill({ status: 404, body: 'nope' });
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PHOTO(+(u.searchParams.get('h') || 200)) });
    }
    if (/\/functions\/v1\/tv-board$/.test(u.pathname)) {
      ctl.calls++;
      if (route.request().method() !== 'OPTIONS') { ctl.codes.push(route.request().headers()['x-tv-code'] || null); if (u.search) ctl.query.push(u.search); }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-tv-code', 'Access-Control-Allow-Methods': 'GET, OPTIONS' } });
      const a = ctl.answers.length ? ctl.answers.shift() : ctl.last;
      ctl.last = a;
      if (a === 'fail' || !a) return route.abort('internetdisconnected');
      const r = a.status ? a : { status: 200, body: a };
      return route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }, body: JSON.stringify(r.body) });
    }
    live.push(url);                 // anything else outside the app (fonts, CDNs, the live project) is refused
    return route.abort('blockedbyclient');
  });
  const today = new Date((o.now || NOW) - 5 * 3600e3).toISOString().slice(0, 10);
  const monday = new Date(WEEK[0] - 5 * 3600e3).toISOString().slice(0, 10);
  await page.addInitScript(({ huddle, champ, today, monday, extra }) => {
    try {
      if (huddle && !localStorage.getItem('tvHuddle')) localStorage.setItem('tvHuddle', today);
      if (champ && !localStorage.getItem('tvChamp')) localStorage.setItem('tvChamp', monday);
      Object.entries(extra || {}).forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (e) {}
  }, { huddle: o.huddle !== false, champ: o.champ !== false, today, monday: o.monday || monday, extra: o.storage });
  if (o.first !== undefined) ctl.next(o.first);
  await page.clock.install({ time: (o.now || NOW) - 1000 });
  await page.clock.pauseAt(o.now || NOW);            // time moves only when a test advances it
  // For the demo checks: notes if a real (fixture) person is ever drawn on the board, in each page load.
  await page.addInitScript(() => {
    window.__realSeen = 0;
    new MutationObserver(() => { if (document.querySelector('#pod .pc[data-id^="s-"],#rows .lr[data-id^="s-"]')) window.__realSeen++; })
      .observe(document, { childList: true, subtree: true });
  });
  await page.goto(BASE + (o.path || 'tv.html#' + CODE));
  await advance(page, o.settle || 1500);
  return { page, ctx, ctl, errors, live, close: () => ctx.close() };
}
// Moves the fake clock forward in small steps, giving fetches and rendering real time in between.
async function advance(page, ms, step = 250, each) {
  for (let t = 0; t < ms; t += step) {
    await page.clock.runFor(Math.min(step, ms - t));
    await page.waitForTimeout(25);
    if (each) await each(t + step);
  }
}
// Until the next poll has been answered and handled.
async function nextPoll(s, extra = 0) {
  const n = s.ctl.calls;
  await untilPoll(s, n);
  await advance(s.page, 500 + extra);
}
async function untilPoll(s, n) {
  for (let i = 0; i < 80 && s.ctl.calls === n; i++) await advance(s.page, 250);
  check(s.ctl.calls > n, 'the page did not poll tv-board');
}
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }

const podium = (p) => p.$$eval('#pod .pc', (els) => els.filter((e) => e.style.opacity === '1')
  .map((e) => ({ r: [...e.classList].find((c) => /^r\d$/.test(c)), id: e.dataset.id, name: e.querySelector('.pc-nm').textContent, rk: e.querySelector('.pc-rk').textContent, v: +e.querySelector('.odo').dataset.v }))
  .sort((a, b) => a.r.localeCompare(b.r)));
const chase = (p) => p.$$eval('#rows .lr', (els) => els.filter((e) => e.style.opacity === '1')
  .map((e) => ({ y: parseFloat((e.style.transform.match(/translateY\((-?[\d.]+)px/) || [])[1] || 0), id: e.dataset.id, name: e.querySelector('.nmt').textContent, rk: e.querySelector('.lr-rk').textContent, v: +e.querySelector('.odo').dataset.v }))
  .sort((a, b) => a.y - b.y));
// A person's total as shown: their podium card when it is up, otherwise their chase row (on whichever page).
const shown = (p, id) => p.evaluate((id) => {
  const c = document.querySelector('.pc[data-id="' + id + '"]'), r = document.querySelector('.lr[data-id="' + id + '"]');
  const e = c && c.style.opacity === '1' ? c : r; return e ? +e.querySelector('.odo').dataset.v : null;
}, id);
const txt = (p, sel) => p.$eval(sel, (e) => e.textContent).catch(() => '');
const has = (p, sel) => p.$(sel).then((e) => !!e);

const demoBoard = (b, on) => { const c = clone(b); c.settings = { demo: on }; return c; };
const isDemo = (p) => p.evaluate(() => {
  const ids = [...document.querySelectorAll('#pod .pc,#rows .lr')].filter((e) => e.style.opacity === '1').map((e) => e.dataset.id);
  const tag = document.getElementById('demo-tag');
  return { cls: document.documentElement.classList.contains('demo'), tag: !!tag && getComputedStyle(tag).display !== 'none' && tag.textContent.trim(), ids,
    demoIds: ids.length > 0 && ids.every((i) => /^demo-\d+-[a-z]+$/.test(i)), realIds: ids.some((i) => /^s-/.test(i)) };
});
// Plays the demo for a while and notes which features showed.
async function watchDemo(p, ms) {
  const saw = new Set();
  await advance(p, ms, 250, async () => {
    const f = await p.evaluate(() => {
      const on = (sel) => !!document.querySelector(sel);
      const vis = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05; };
      return { fly: on('.fly'), overtake: on('#ovt.on'), win: on('#win.on'), cheers: on('.chr,.cbadge'), huddle: on('#huddle.on'), badge: vis('bgo'), record: vis('rco'), check: vis('ck'),
        spot: vis('sp'), crown: vis('cw'), review: vis('rv'), month: on('#seg.m'), flames: on('.fire.on') };
    });
    Object.entries(f).forEach(([k, v]) => { if (v) saw.add(k); });
  });
  return saw;
}

const CASES = {
  // tv.html?demo with no code: the fake board, the Demo tag, and nothing leaves the browser (no Supabase, no pairing)
  async demo_url_no_code(browser) {
    const s = await openTv(browser, { path: 'tv.html?demo' });
    const p = s.page, reqs = [];
    p.on('request', (r) => { if (!r.url().startsWith(BASE)) reqs.push(r.url()); });
    const d = await isDemo(p);
    check(d.cls && d.tag === 'Demo', 'no Demo tag ' + JSON.stringify(d));
    check(d.demoIds && d.ids.length >= 8, 'not the demo board ' + JSON.stringify(d.ids));
    const names = await p.$$eval('#pod .pc .pc-nm', (e) => e.map((x) => x.textContent));
    check(names.every((n) => ['Maria Lopez', 'Jake Miller', 'Dana Reed', 'Chris Hall', 'Tyler Brooks', 'Sam Ortiz', 'Andre Wells', 'Kayla Ford', 'Luis Garcia', 'Priya Shah', 'Marcus Bell', 'Erin Cole'].includes(n)), 'names ' + names);
    check(!(await has(p, '#pair.on')) && !(await has(p, 'html.pairing')), 'pairing screen on ?demo');
    const saw = await watchDemo(p, 150000);
    check(saw.has('fly'), 'no points arrived in 150 s: ' + [...saw]);
    check(saw.size >= 4, 'too few features played: ' + [...saw]);
    check(s.ctl.calls === 0 && !s.live.length && !reqs.length, 'network calls on ?demo: ' + JSON.stringify([s.ctl.calls, s.live, reqs]));
    const ls = await p.evaluate(() => Object.keys(localStorage));
    check(!ls.length || ls.every((k) => k === 'tvHuddle' || k === 'tvChamp'), 'the demo wrote to localStorage: ' + ls);
    check(!s.errors.length, 'errors ' + s.errors.join(' | '));
    console.log('    demo features seen: ' + [...saw].join(', '));
    await s.close();
    // ?demo with a code: still the demo in this browser only, and tv-board is never asked
    const t = await openTv(browser, { path: 'tv.html?demo#' + CODE, first: demoBoard(board(), false) });
    await advance(t.page, 20000);
    check((await isDemo(t.page)).demoIds && t.ctl.calls === 0 && !t.live.length, '?demo#code polled or showed the real board');
    await t.close();
  },

  // settings.demo true from tv-board: the board switches to the demo (a clean reload, no real person drawn after it)
  async demo_setting_on(browser) {
    const s = await openTv(browser, { first: demoBoard(board(), false) });
    const p = s.page;
    let d = await isDemo(p);
    check(d.realIds && !d.cls && !d.tag, 'real board first ' + JSON.stringify(d));
    s.ctl.next(demoBoard(board(), true));
    const n = s.ctl.calls; await untilPoll(s, n);
    for (let i = 0; i < 20 && await p.evaluate(() => !document.documentElement.classList.contains('demo')).catch(() => true); i++) await advance(p, 250);
    await p.waitForLoadState('domcontentloaded'); await advance(p, 1500);
    d = await isDemo(p);
    check(d.cls && d.tag === 'Demo' && d.demoIds, 'not in demo after settings.demo ' + JSON.stringify(d));
    check(await p.evaluate(() => window.__realSeen) === 0, 'a real person was drawn after switching to demo');
    check(await p.evaluate(() => localStorage.getItem('tvDemo')) === '1', 'demo flag not kept');
    const saw = await watchDemo(p, 40000);
    check(saw.has('fly'), 'demo not playing ' + [...saw]);
    d = await isDemo(p);
    check(d.demoIds && await p.evaluate(() => window.__realSeen) === 0, 'real data drawn during demo polls ' + JSON.stringify(d));
    check(!s.errors.length, 'errors ' + s.errors.join(' | '));
    await s.close();
  },

  // settings.demo false again: back to the real board, the tag gone, no demo timer left
  async demo_setting_off(browser) {
    const s = await openTv(browser, { first: demoBoard(board(), true) });
    const p = s.page;
    let d = await isDemo(p);
    check(d.cls && d.demoIds, 'demo did not start on the first answer ' + JSON.stringify(d));
    check(await p.evaluate(() => window.__realSeen) === 0, 'real board drawn before the demo');
    await watchDemo(p, 20000);
    s.ctl.next(demoBoard(board(), false));
    const n = s.ctl.calls; await untilPoll(s, n);
    for (let i = 0; i < 20 && await p.evaluate(() => document.documentElement.classList.contains('demo')).catch(() => true); i++) await advance(p, 250);
    await p.waitForLoadState('domcontentloaded'); await advance(p, 2500);
    d = await isDemo(p);
    check(!d.cls && !d.tag && d.realIds && !d.ids.some((i) => /^demo-/.test(i)), 'not back to real ' + JSON.stringify(d));
    check(JSON.stringify((await podium(p)).map((x) => x.v)) === '[62,55,48]', 'real totals ' + JSON.stringify(await podium(p)));
    check(!(await p.evaluate(() => localStorage.getItem('tvDemo'))), 'demo flag left on');
    await advance(p, 30000);
    d = await isDemo(p);
    check(!d.cls && !d.ids.some((i) => /^demo-/.test(i)) && !/demo|Erin Cole|Marcus Bell/.test(await txt(p, '#mq')), 'demo still running after off ' + JSON.stringify(d));
    check(!s.errors.length, 'errors ' + s.errors.join(' | '));
    await s.close();
  },

  async renders_board(browser) {
    const s = await openTv(browser, { first: board() });
    const p = s.page;
    await advance(p, 1500); await p.waitForTimeout(400);
    const pod = await podium(p);
    check(JSON.stringify(pod.map((x) => x.name)) === JSON.stringify(['Maria Lopez', 'Jake Miller', 'Dana Reed']), 'podium ' + JSON.stringify(pod));
    check(JSON.stringify(pod.map((x) => x.v)) === '[62,55,48]', 'podium totals ' + JSON.stringify(pod));
    const ch = await chase(p);
    check(JSON.stringify(ch.map((x) => x.name)) === JSON.stringify(['Chris Hall', 'Tyler Brooks', 'Andre Wells', 'Sam Ortiz', 'Kayla Ford']), 'chase ' + JSON.stringify(ch.map((x) => x.name)));
    check(JSON.stringify(ch.map((x) => x.rk)) === JSON.stringify(['4', '5', 'T-6', 'T-6', '8']), 'chase ranks ' + JSON.stringify(ch.map((x) => x.rk)));
    check(norm(await txt(p, '#sub')) === 'Week of December 7', 'sub ' + await txt(p, '#sub'));
    check(await has(p, '#sg-w.on') && !(await has(p, '#seg.m')), 'week tab not on');
    check(/Ranks 4 to 8 this week/.test(await txt(p, '#chs')), 'chase heading ' + await txt(p, '#chs'));
    const body = await p.evaluate(() => document.body.textContent + [...document.querySelectorAll('[title],[aria-label],[alt]')].map((e) => e.title + e.getAttribute('aria-label') + e.alt).join(' '));
    const usd = await p.evaluate(() => [...document.querySelectorAll('.pc')].filter((c) => c.style.opacity !== '0').map((c) => (c.querySelector('.pc-st .usd') || {}).textContent));
    check(JSON.stringify(usd) === JSON.stringify(['$434 earned', '$385 earned', '$336 earned']), 'podium dollars ' + JSON.stringify(usd));
    const cusd = await p.evaluate(() => (document.querySelector('.lr .lr-sub .usd') || {}).textContent || '');
    check(/^\$\d+$/.test(cusd), 'chase row dollars ' + cusd);
    check(/Gutters approved/.test(await txt(p, '#mq')), 'ticker ' + (await txt(p, '#mq')).slice(0, 200));
    check(await has(p, '#qrc svg') && await has(p, '#qrc2 svg'), 'QR codes missing');
    const ph = await p.evaluate(() => {
      const card = (id) => document.querySelector('.pc[data-id="' + id + '"] .pc-av .av');
      const m = card('s-maria'), j = card('s-jake'), img = m && m.querySelector('img');
      return { maria: !!(img && img.complete && img.naturalWidth > 0), mariaHp: m.classList.contains('hp'), jakeImg: !!j.querySelector('img'), jakeText: j.textContent.trim(), jakeHp: j.classList.contains('hp') };
    });
    check(ph.maria && ph.mariaHp, 'Maria photo not shown ' + JSON.stringify(ph));
    check(!ph.jakeImg && ph.jakeText === 'JM' && !ph.jakeHp, 'Jake broken photo should fall back to initials ' + JSON.stringify(ph));
    check(s.ctl.codes.length && s.ctl.codes.every((c) => c === CODE), 'code not sent in x-tv-code: ' + JSON.stringify(s.ctl.codes));
    check(!s.ctl.query.length, 'the code (or anything) went in the URL, where request logs keep it: ' + JSON.stringify(s.ctl.query));
    check(await p.evaluate((c) => location.hash === '#' + c, CODE), 'code no longer in location.hash');
    check(!s.live.length, 'outside requests ' + JSON.stringify(s.live));
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async new_event_flies(browser) {
    const b1 = board(), b2 = addEvent(tick(b1, 15e3), 's-tyler', 'up', 4, 'Screens');
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    check(await shown(p, 's-tyler') === 35, 'Tyler before ' + await shown(p, 's-tyler'));
    let chip = null;
    const n = s.ctl.calls;
    for (let i = 0; i < 200 && !chip; i++) {
      await advance(p, 100, 100);
      if (s.ctl.calls > n) chip = await p.$$eval('#st .fly', (els) => els.map((e) => e.textContent).join('|')).then((t) => t || null);
    }
    check(chip === '+4', 'fly chip ' + chip);
    await advance(p, 2500); await p.waitForTimeout(300);
    check(await shown(p, 's-tyler') === 39, 'Tyler after ' + await shown(p, 's-tyler'));
    check(!(await has(p, '#st .fly')), 'chip left behind');
    check(/Screens approved/.test(await txt(p, '#mq')), 'ticker missing the new event');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  // The server re-scores an event it already sent (an earlier upsell was rejected, so this one's dollar points drop):
  // same ref, new points. The TV must not celebrate it again.
  async rescore_no_replay(browser) {
    const b1 = addEvent(tick(board(), 0), 's-tyler', 'up', 9, 'Screens');
    const s = await openTv(browser, { first: b1 });
    const p = s.page;
    const b2 = tick(b1, 15e3);
    for (const k of ['week', 'month']) { const e = b2[k].events.find((x) => x.staff_id === 's-tyler' && x.points === 9); e.points = 6; }
    s.ctl.next(b2);
    let flew = false, won = false; const n = s.ctl.calls;
    for (let i = 0; i < 230; i++) {
      await advance(p, 100, 100);
      if (s.ctl.calls > n) { flew = flew || await has(p, '#st .fly'); won = won || await has(p, '#win.on'); }
    }
    check(s.ctl.calls > n, 'no second poll');
    check(!flew && !won, 're-scored event was celebrated again (fly ' + flew + ', pop-up ' + won + ')');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async overtake_card(browser) {
    const b1 = board(), b2 = addEvent(tick(b1, 15e3), 's-tyler', 'up', 8, 'Gutters');
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    let card = '';
    await nextPoll(s);
    for (let i = 0; i < 40 && !card; i++) { await advance(p, 200, 200); if (await has(p, '#ovt.on')) card = norm(await txt(p, '#ovt')); }
    check(/Tyler passes Chris/.test(card), 'overtake card ' + card);
    check(/Now 4th this week/.test(card), 'overtake place ' + card);
    await advance(p, 7000);
    check(!(await has(p, '#ovt.on')), 'overtake card stayed up');
    const row = (id) => p.$eval('.lr[data-id="' + id + '"]', (e) => ({ rk: e.querySelector('.lr-rk').textContent, v: +e.querySelector('.odo').dataset.v }));
    const ty = await row('s-tyler'), cr = await row('s-chris');
    check(ty.rk === '4' && ty.v === 43 && cr.rk === '5', 'chase after ' + JSON.stringify({ ty, cr }));
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async no_overlap(browser) {
    const b1 = board();
    let b2 = tick(b1, 15e3);
    b2.week.people.find((x) => x.staff_id === 's-luis').best_week = 16;             // a personal best, which plays full screen
    addEvent(b2, 's-tyler', 'up', 8, 'Gutters', b2.now - 9e3);                       // overtake
    addEvent(b2, 's-luis', 'star5', 5, null, b2.now - 8e3);
    addEvent(b2, 's-priya', 'photo', 3, null, b2.now - 7e3);
    addEvent(b2, 's-maria', 'up', 7, 'Screens', b2.now - 6e3);
    b2.command = { kind: 'shout', id: 'cmd-s9', at: b2.now - 2e3 };
    b2.shout = { staff_id: 's-kayla', text: 'Stayed late to help load the truck.', from: 'Tim' };
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    await nextPoll(s, -500);
    let bad = 0, sawOv = 0, sawFly = 0;
    for (let t = 0; t < 10000; t += 300) {
      await advance(p, 300, 300);
      const r = await p.evaluate(() => ({ ov: !!document.querySelector('#st .ov.on, #ovt.on'), fly: document.querySelectorAll('#st .fly:not(.gone)').length }));
      if (r.ov) sawOv++; if (r.fly) sawFly++;
      if (r.ov && r.fly) bad++;
    }
    check(sawOv > 0 && sawFly > 0, 'test did not exercise both (overlay ' + sawOv + ', fly ' + sawFly + ')');
    check(!bad, bad + ' samples had a flying chip over a pop-up');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  // A personal best plays the gold full-screen moment, even when best_week only changes in the same poll.
  async personal_best(browser) {
    const b1 = board(), b2 = tick(b1, 15e3);
    b2.week.people.find((x) => x.staff_id === 's-dana').best_week = 50;
    addEvent(b2, 's-dana', 'star5', 5);
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    await nextPoll(s);
    let t = '';
    for (let i = 0; i < 30 && !t; i++) { await advance(p, 200, 200); if (await has(p, '#win.on.gold')) t = norm(await p.innerText('#win')); }
    check(/New personal best/.test(t) && /Dana Reed/.test(t) && /53 points this week, past Dana's best of 50/.test(t), 'personal best moment ' + t);
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async mode_from_server(browser) {
    const b1 = board({ mode: 'm' });
    const s = await openTv(browser, { first: b1 });
    const p = s.page;
    const view = async () => ({ sub: norm(await txt(p, '#sub')), m: await has(p, '#seg.m') });
    let v = await view();
    check(v.sub === 'December race' && v.m, 'server month not applied ' + JSON.stringify(v));
    check(norm(await txt(p, '#sg-m')) === 'December race', 'tab label ' + await txt(p, '#sg-m'));
    await advance(p, 30000);
    v = await view(); check(v.sub === 'December race' && v.m, 'switched on its own ' + JSON.stringify(v));
    await p.keyboard.press('ArrowLeft'); await advance(p, 1000);
    v = await view(); check(v.sub === 'Week of December 7' && !v.m, 'ArrowLeft ' + JSON.stringify(v));
    await advance(p, 30000);                                 // polls keep saying 'm'; the local choice stays
    v = await view(); check(v.sub === 'Week of December 7', 'local view overridden by an unchanged server mode ' + JSON.stringify(v));
    await p.keyboard.press('ArrowRight'); await advance(p, 1000);
    v = await view(); check(v.sub === 'December race' && v.m, 'ArrowRight ' + JSON.stringify(v));
    await p.keyboard.press('ArrowLeft'); await advance(p, 1000);
    s.ctl.next(tick(b1, 60e3)); s.ctl.answers[0].mode = 'w'; await nextPoll(s, 500);
    v = await view(); check(v.sub === 'Week of December 7', 'server w ' + JSON.stringify(v));
    const b3 = tick(b1, 75e3); b3.mode = 'm'; s.ctl.next(b3); await nextPoll(s, 500);
    v = await view(); check(v.sub === 'December race' && v.m, 'server changed to m but view did not follow ' + JSON.stringify(v));
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async huddle_command(browser) {
    const b1 = board(), b2 = tick(b1, 15e3);
    b2.command = { kind: 'huddle', id: 'cmd-h1', at: b2.now - 3e3 };
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    check(!(await has(p, '#huddle.on')), 'huddle on before the command');
    await nextPoll(s);
    check(await has(p, '#huddle.on'), 'huddle did not start');
    check(/^1 of 3: Yesterday$/.test(norm(await txt(p, '#huddle .st'))), 'step 1 ' + await txt(p, '#huddle .st'));
    await advance(p, 20000);
    check(/^2 of 3: This week$/.test(norm(await txt(p, '#huddle .st'))), 'step 2 ' + await txt(p, '#huddle .st'));
    check(/five-star review/.test(await txt(p, '#huddle .hs.on .rules')), 'rules chips');
    check(/Maria Lopez/.test(await txt(p, '#huddle .hs.on')), 'standings');
    await advance(p, 20000);
    check(/^3 of 3: Races to watch$/.test(norm(await txt(p, '#huddle .st'))), 'step 3 ' + await txt(p, '#huddle .st'));
    await advance(p, 20500);
    check(!(await has(p, '#huddle.on')), 'huddle did not end');
    await advance(p, 35000);                                // two more polls with the same command id
    check(!(await has(p, '#huddle.on')), 'same command id replayed');
    await p.reload(); await advance(p, 2000);
    check(!(await has(p, '#huddle.on')), 'same command id replayed after a reload');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async shout_command(browser) {
    const b1 = board(), b2 = tick(b1, 15e3);
    b2.command = { kind: 'shout', id: 'cmd-s1', at: b2.now - 2e3 };
    b2.shout = { staff_id: 's-dana', text: 'Covered two extra jobs <b>Saturday</b> so the crew could finish early.', from: 'Tim' };
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    const n = s.ctl.calls;
    await untilPoll(s, n);
    let t0 = 0;
    for (let i = 0; i < 40 && !(await has(p, '#win.on')); i++) { await advance(p, 100, 100); t0 += 100; }
    check(await has(p, '#win.on'), 'shout-out did not show');
    const t = norm(await p.innerText('#win'));
    check(/Shout-out from the managers/.test(t), 'kicker ' + t);
    check(/Dana Reed/.test(t), 'name ' + t);
    check(t.indexOf('Covered two extra jobs <b>Saturday</b> so the crew could finish early.') >= 0, 'text not shown as plain text ' + t);
    check(!(await p.$eval('#win .j', (e) => !!e.querySelector('b'))), 'markup from the shout text was rendered');
    await advance(p, 6000, 100);
    check(await has(p, '#win.on'), 'gone before 6.5 s');
    await advance(p, 700, 100);
    check(!(await has(p, '#win.on')), 'still up after 6.5 s');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async cheers_rise(browser) {
    const b1 = board(), b2 = tick(b1, 15e3);
    b2.week.people.find((x) => x.staff_id === 's-maria').cheers_today = 3;
    b2.month.people.find((x) => x.staff_id === 's-maria').cheers_today = 3;
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    await nextPoll(s, -400);
    let hearts = 0, badge = '';
    for (let i = 0; i < 20 && !hearts; i++) { await advance(p, 100, 100); hearts = await p.$$eval('.pc[data-id="s-maria"] .chr', (e) => e.length); badge = await txt(p, '.pc[data-id="s-maria"] .cbadge'); }
    check(hearts > 0, 'no hearts on Maria\'s card');
    check(/3 cheers from the crew/.test(badge), 'badge ' + badge);
    check(/Maria Lopez\s*got 3 cheers from the crew/.test(await txt(p, '#mq')), 'ticker ' + (await txt(p, '#mq')).slice(0, 200));
    await advance(p, 16000);                                  // the same count again: no new hearts
    check(!(await p.$$eval('.chr', (e) => e.length)), 'hearts replayed');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async huddle_daily(browser) {
    const early = board({ now: ET(2026, 12, 9, 6, 30), open: false });
    const s = await openTv(browser, { now: early.now, huddle: false, first: early });
    const p = s.page;
    check(!(await has(p, '#huddle.on')), 'huddle played before 7 AM');
    check(await p.evaluate(() => localStorage.getItem('tvHuddle')) === null, 'tvHuddle set before 7 AM');
    const seven = board({ now: ET(2026, 12, 9, 7, 1), open: true });
    s.ctl.next(seven); await nextPoll(s);
    check(await has(p, '#huddle.on'), 'huddle did not play at the first poll after 7 AM');
    check(await p.evaluate(() => localStorage.getItem('tvHuddle')) === '2026-12-09', 'tvHuddle ' + await p.evaluate(() => localStorage.getItem('tvHuddle')));
    await advance(p, 61000);
    check(!(await has(p, '#huddle.on')), 'huddle did not end');
    await advance(p, 31000);
    check(!(await has(p, '#huddle.on')), 'huddle played twice in one day');
    await p.reload(); await advance(p, 2000);
    check(!(await has(p, '#huddle.on')), 'huddle played again after a reload');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async expired_link(browser) {
    let s = await openTv(browser, { first: { status: 401, body: { error: 'expired' } } });
    let p = s.page;
    // A dead link goes straight to pairing: the TV shows a code to type in Hero HQ, Settings, Shop TV.
    check(await has(p, '#pair.on') && !(await has(p, '#expired.on')), 'pairing screen not shown');
    check(/Connect this TV to the board/.test(norm(await p.innerText('#pair'))), 'copy ' + norm(await p.innerText('#pair')));
    check(!(await p.$$eval('#pod .pc, #rows .lr', (e) => e.length)), 'board was built');
    check(!(await p.isVisible('#main')) && !(await p.isVisible('#hd')) && !(await p.isVisible('#tk')), 'board chrome visible');
    await s.close();
    // A rotated code after a good poll: the board goes away too.
    s = await openTv(browser, { first: board() }); p = s.page;
    check(await p.$$eval('#pod .pc', (e) => e.length) > 0, 'no board on the good poll');
    s.ctl.next({ status: 401, body: { error: 'expired' } }); await nextPoll(s);
    check(await has(p, '#pair.on'), 'pairing screen not shown after rotation');
    check(!(await p.$$eval('#pod .pc, #rows .lr', (e) => e.length)), 'stale board left in place');
    check(!/Maria/.test(await p.evaluate(() => document.body.innerText)), 'names still on screen');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async reconnecting(browser) {
    const b1 = board();
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next('fail');
    await advance(p, 30000);
    check(!(await has(p, '#live.off')) && !(await has(p, '#stale.on')), 'reconnecting before 45 s');
    await advance(p, 17000);
    check(await has(p, '#live.off') && norm(await txt(p, '#live')) === 'Reconnecting', 'live tag ' + await txt(p, '#live'));
    check(await has(p, '#stale.on') && /Showing results from 10:30 AM/.test(await txt(p, '#stale')), 'stale note ' + await txt(p, '#stale'));
    check(await has(p, '#main.stale'), 'board not dimmed');
    s.ctl.answers = []; s.ctl.next(tick(b1, 75e3)); await nextPoll(s);
    check(!(await has(p, '#live.off')) && norm(await txt(p, '#live')) === 'Live', 'live tag after recovery ' + await txt(p, '#live'));
    check(!(await has(p, '#stale.on')) && !(await has(p, '#main.stale')), 'stale state not cleared');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async after_hours(browser) {
    const b = board({ now: ET(2026, 12, 9, 19, 5), open: false });
    const s = await openTv(browser, { now: b.now, first: b });
    const p = s.page;
    check(await has(p, '#night.on'), 'after-hours screen not shown');
    const t = norm(await p.innerText('#night'));
    check(/7:05\s*PM/.test(t) && /See you tomorrow, crew/.test(t), 'night copy ' + t);
    check(/Maria Lopez leads the week with 62 points/.test(t), 'leader line ' + t);
    check(!(await has(p, '#huddle.on')), 'huddle at night');
    s.ctl.next(board({ now: ET(2026, 12, 10, 7, 0), open: true })); await nextPoll(s);
    check(!(await has(p, '#night.on')), 'after-hours stayed up at opening');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  // Once a night, in after-hours mode, the page reloads itself to clear memory: the first after-hours poll from 2 AM ET,
  // once per date (localStorage tvReload). Not in the evening, not twice, not while the board is open.
  async nightly_reload(browser) {
    const mark = (p) => p.evaluate(() => { window.__noReload = 1; });
    const kept = (p) => p.evaluate(() => window.__noReload === 1);
    const late = board({ now: ET(2026, 12, 9, 23, 30), open: false });
    const s = await openTv(browser, { now: late.now, first: late });
    const p = s.page;
    await mark(p);
    s.ctl.next(board({ now: ET(2026, 12, 10, 1, 50), open: false })); await nextPoll(s);
    check(await kept(p), 'reloaded before 2 AM');
    check(await p.evaluate(() => localStorage.getItem('tvReload')) === null, 'tvReload set before 2 AM');
    s.ctl.next(board({ now: ET(2026, 12, 10, 2, 5), open: false }));
    const n = s.ctl.calls; await untilPoll(s, n);
    for (let i = 0; i < 20 && await kept(p).catch(() => false); i++) await advance(p, 250);
    await p.waitForLoadState('domcontentloaded');
    check(!(await kept(p).catch(() => false)), 'did not reload at the first after-hours poll after 2 AM');
    check(await p.evaluate(() => localStorage.getItem('tvReload')) === '2026-12-10', 'tvReload ' + await p.evaluate(() => localStorage.getItem('tvReload')));
    await advance(p, 2000); await mark(p);
    s.ctl.next(board({ now: ET(2026, 12, 10, 2, 20), open: false })); await nextPoll(s);
    s.ctl.next(board({ now: ET(2026, 12, 10, 3, 0), open: false })); await nextPoll(s);
    check(await kept(p), 'reloaded twice in one night');
    s.ctl.next(board({ now: ET(2026, 12, 10, 7, 0), open: true })); await nextPoll(s);
    check(await kept(p) && !(await has(p, '#night.on')), 'board did not open at 7 without a reload');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  // a quiet Monday: the board shows all the time (the fresh-week screen is retired)
  async monday_board_always(browser) {
    const b = fresh();
    const s = await openTv(browser, { now: b.now, first: b });
    const p = s.page;
    check(!(await has(p, '#fresh.on')), 'fresh-week screen shown at first');
    for (const ms of [60e3, 180e3, 360e3]) { s.ctl.next(tick(b, ms)); await nextPoll(s, 3000); check(!(await has(p, '#fresh.on')), 'fresh-week screen shown at +' + ms / 1000 + ' s'); }
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async monday_champion(browser) {
    const b = fresh();
    const s = await openTv(browser, { now: b.now, first: b, champ: false });
    const p = s.page;
    check(await has(p, '#champ.on') && /Jake Miller/.test(await p.innerText('#champ')), 'champion moment did not play');
    check(await p.evaluate(() => localStorage.getItem('tvChamp')) === '2026-12-07', 'tvChamp not stored');
    await advance(p, 8000);
    check(!(await has(p, '#champ.on')) && !(await has(p, '#fresh.on')), 'champion did not hand back to the board');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  // Since migration 20261210030000 the payload names the people it points at: champion_last {staff_id, name, total},
  // clean_last [{staff_id, name}], shout.name, month.champion_last. The TV uses those names, so people with no points
  // this period (not in any people list) still show. (monday_fresh keeps the old id-only shape: the people-list fallback.)
  async names_fresh_week(browser) {
    const b = fresh();
    b.week.champion_last = { staff_id: 's-old', name: 'Olga Champion', total: 88 };
    b.week.clean_last = [{ staff_id: 's-chris', name: 'Chris Hall' }, { staff_id: 's-gone', name: 'Gina (Newman)' }];
    const s = await openTv(browser, { now: b.now, first: b, champ: false });
    const p = s.page;
    check(await has(p, '#champ.on') && /Olga Champion/.test(await p.innerText('#champ')), 'champion moment without a people entry: ' + norm(await p.innerText('#champ')));
    check(/88/.test(await p.innerText('#champ')), 'champion total');
    await advance(p, 8000);
    check(!(await has(p, '#fresh.on')), 'fresh-week screen is retired');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async names_shout(browser) {
    const b1 = board(), b2 = tick(b1, 15e3);
    b2.command = { kind: 'shout', id: 'cmd-s2', at: b2.now - 2e3 };
    b2.shout = { staff_id: 's-newhire', name: 'Nora Hale', text: 'First week and already on the board.', from: 'Tim' };
    const s = await openTv(browser, { first: b1 });
    const p = s.page; s.ctl.next(b2);
    await untilPoll(s, s.ctl.calls);
    for (let i = 0; i < 40 && !(await has(p, '#win.on')); i++) await advance(p, 100, 100);
    const t = norm(await p.innerText('#win'));
    check(/Shout-out from the managers/.test(t) && /Nora Hale/.test(t), 'shout name for someone with no points: ' + t);
    check(await has(p, '#win .wav .av') && norm(await txt(p, '#win .wav .av')) === 'NH', 'shout avatar');
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async tech_of_month(browser) {
    const slidesSeen = async (s, ms) => {
      const seen = new Set();
      await advance(s.page, ms, 500, async () => { const t = norm(await s.page.innerText('#spl').catch(() => '')); if (t) seen.add(t); });
      return [...seen];
    };
    // Last month's winner is in this month's list: their photo card and the payload's total.
    let b = board(); b.month.champion_last = { staff_id: 's-jake', name: 'Jake Miller', total: 161 };
    let s = await openTv(browser, { first: b });
    let seen = await slidesSeen(s, 60000);
    let tm = seen.find((x) => /Tech of the Month/.test(x));
    check(tm && /November/.test(tm) && /Jake Miller/.test(tm) && /161/.test(tm), 'Tech of the Month slide ' + JSON.stringify(seen));
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
    // Last month's winner has no points yet this month: the payload's name still shows.
    b = board(); b.month.champion_last = { staff_id: 's-past', name: 'Petra Winters', total: 210 };
    s = await openTv(browser, { first: b });
    seen = await slidesSeen(s, 60000);
    tm = seen.find((x) => /Tech of the Month/.test(x));
    check(tm && /Petra Winters/.test(tm) && /210/.test(tm), 'Tech of the Month for someone off the board ' + JSON.stringify(seen));
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
    // No month.champion_last (an older payload, or nobody scored last month): no such slide.
    b = board(); s = await openTv(browser, { first: b });
    seen = await slidesSeen(s, 40000);
    check(!seen.some((x) => /Tech of the Month/.test(x)), 'Tech of the Month without a winner');
    await s.close();
  },

  // An old (8.75.6) service worker answers a /tv.html navigation with its cached app page and stores the fresh HTML
  // as the app page unless that HTML carries a different BUILD VERSION. tv.html carries the same marker as index.html,
  // so an old worker sees a newer version and updates itself instead of caching the TV page as the app shell.
  async build_marker() {
    const ver = (html) => (/<!--\s*HERO HUB BUILD VERSION:\s*([^\s<]+)\s*-->/.exec(html) || [])[1] || null;
    const app = path.join(__dirname, '..', '..', 'HeroHub_v104');
    const idx = ver(fs.readFileSync(path.join(app, 'index.html'), 'utf8')), tv = ver(fs.readFileSync(path.join(app, 'tv.html'), 'utf8'));
    check(idx, 'index.html has no marker');
    check(tv === idx, 'tv.html marker ' + tv + ', index.html ' + idx);
    const sw = /CACHE_NAME = 'hero-hub-([^']+)'/.exec(fs.readFileSync(path.join(app, 'service-worker.js'), 'utf8'));
    check(sw && sw[1] === tv, 'service worker version ' + (sw && sw[1]) + ' vs tv.html ' + tv);
    const served = await (await fetch(BASE + 'tv.html')).text();
    check(ver(served) === tv, 'served tv.html marker ' + ver(served));
  },

  // With the app's service worker installed and in control, /tv.html still comes from the network (the TV page, not
  // the cached index.html), and neither tv.html nor its HTML is written into any cache.
  async sw_bypass(browser) {
    const ctx = await browser.newContext({ viewport: VP, serviceWorkers: 'allow' });
    await ctx.route('**/*', (route) => route.request().url().startsWith(BASE) ? route.continue() : route.abort('blockedbyclient'));
    const page = await ctx.newPage();
    try {
      await page.goto(BASE + 'manifest.json');
      await page.evaluate(async () => {
        await navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' });
        await navigator.serviceWorker.ready;
      });
      // The worker does not claim open pages, so a fresh navigation is the first one it controls.
      await page.goto(BASE + 'index.html'); await page.waitForTimeout(800);
      check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker not in control');
      check(await page.evaluate(() => caches.match('/index.html').then((r) => !!r)), 'index.html not precached');
      for (const u of ['tv.html#' + CODE, 'tv.html?x=1#' + CODE]) {
        await page.goto(BASE + u); await page.waitForTimeout(800);
        check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'tv page not under the worker (test would prove nothing)');
        check(await page.title() === 'Hero HQ shop TV', u + ' served ' + JSON.stringify(await page.title()));
        check(await has(page, '#pod') && !(await has(page, '#hq-settings')), u + ' is not the TV page');
      }
      const cached = await page.evaluate(async () => {
        const out = [];
        for (const k of await caches.keys()) {
          const c = await caches.open(k);
          for (const req of await c.keys()) {
            const body = await (await c.match(req)).clone().text().catch(() => '');
            if (/tv\.html/.test(req.url) || /<title>Hero HQ shop TV<\/title>/.test(body)) out.push(k + ' ' + req.url);
          }
        }
        return out;
      });
      check(!cached.length, 'tv.html in the cache: ' + cached.join(', '));
    } finally { await ctx.close(); }
  },

  // Not a check: walks every state and saves 1920x1080 screenshots to tests/tv/shots/.
  // the spotlight card also rotates through Hero HQ: how to earn points, the latest announcement, shout-outs, coming up
  async hq_spotlight(browser) {
    const b = board();
    const d2 = new Date(NOW + 2 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    b.hq = { announcement: { title: 'Holiday party on the 19th', body: 'Bring your family. Food at 6 at the shop.', author: 'Tim Cook', ts: NOW - 3600e3 },
      shouts: [{ to: 'Dana Reed', to_id: 's-dana', from: 'Tyler Brooks', reason: 'Stayed late to finish the Johnson job', ts: '1' }],
      upcoming: [{ title: 'Safety meeting', date: d2, type: 'meeting' }] };
    const s = await openTv(browser, { first: b }); const p = s.page;
    const seen = new Map();
    await advance(p, 110000, 500, async () => { const t = norm(await p.innerText('#spl').catch(() => '')); const k = t.split(' ')[0] + ' ' + t.split(' ')[1];
      if (t && !seen.has(k)) seen.set(k, t); });
    const all = [...seen.values()];
    const f = (re) => all.find((x) => re.test(x));
    check(f(/^How to earn points/) && /\+3/.test(f(/^How to earn points/)) && /Five-star review/.test(f(/^How to earn points/)), 'earn slide ' + JSON.stringify(all));
    check(f(/^Announcement/) && /From Tim Cook/.test(f(/^Announcement/)) && /Holiday party/.test(f(/^Announcement/)), 'announcement slide');
    check(f(/^Shout-out/) && /From Tyler Brooks/.test(f(/^Shout-out/)) && /Dana Reed/.test(f(/^Shout-out/)) && /Johnson job/.test(f(/^Shout-out/)), 'shout-out slide');
    check(f(/^Coming up/) && /Safety meeting/.test(f(/^Coming up/)) && /\b(Wed|Thu|Fri|Sat|Sun|Mon|Tue), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d+/.test(f(/^Coming up/)), 'coming up slide');
    // a settled picture of each new slide
    for (const [re, nm] of [[/^How to earn/, 'earn'], [/^Announcement/, 'ann'], [/^Shout-out/, 'shout'], [/^Coming up/, 'up']]) {
      for (let i = 0; i < 60 && !re.test(norm(await txt(p, '#slt'))); i++) await advance(p, 500, 500);
      await advance(p, 1500, 1500); await p.waitForTimeout(700); await p.locator('#spl').screenshot({ path: path.join(SHOTS, 'tv-spl-' + nm + '.png') });
    }
    check(!s.errors.length, 'errors ' + s.errors.join(' | ')); await s.close();
  },

  async shots(browser) {
    const b1 = board();
    let s = await openTv(browser, { first: b1 }); let p = s.page;
    await p.waitForTimeout(1500); await shot(p, 'tv-board-week');
    await advance(p, 8200); await p.waitForTimeout(1200); await shot(p, 'tv-board-page2');
    await p.keyboard.press('ArrowRight'); await advance(p, 1200); await p.waitForTimeout(1800); await shot(p, 'tv-board-month');
    await p.keyboard.press('ArrowLeft'); await advance(p, 1200); await p.waitForTimeout(1500);
    // a points chip in flight, then the overtake card
    const b2 = addEvent(tick(b1, 15e3), 's-tyler', 'up', 8, 'Gutters'); s.ctl.next(b2);
    const n = s.ctl.calls; await untilPoll(s, n);
    for (let i = 0; i < 30 && !(await has(p, '.fly')); i++) await advance(p, 50, 50);
    await p.waitForTimeout(450); await shot(p, 'tv-fly');
    for (let i = 0; i < 40 && !(await has(p, '#ovt.on')); i++) await advance(p, 200, 200);
    await advance(p, 1200); await p.waitForTimeout(1300); await shot(p, 'tv-overtake');
    await advance(p, 6000); await p.waitForTimeout(800);
    // a personal best (full screen)
    const b3 = tick(b2, 15e3); b3.week.people.find((x) => x.staff_id === 's-dana').best_week = 50;
    addEvent(b3, 's-dana', 'star5', 5); s.ctl.next(b3);
    for (let i = 0; i < 160 && !(await has(p, '#win.on')); i++) await advance(p, 200, 200);
    await advance(p, 900); await p.waitForTimeout(1400); await shot(p, 'tv-win-pb');
    await advance(p, 6000); await p.waitForTimeout(800);
    // cheers
    const b4 = tick(b3, 15e3); b4.week.people.find((x) => x.staff_id === 's-maria').cheers_today = 6; b4.month.people.find((x) => x.staff_id === 's-maria').cheers_today = 6;
    s.ctl.next(b4); for (let i = 0; i < 160 && !(await has(p, '.chr')); i++) await advance(p, 200, 200);
    await advance(p, 600); await p.waitForTimeout(1000); await shot(p, 'tv-cheers');
    await advance(p, 4000);
    // shout-out
    const b5 = tick(b4, 15e3); b5.command = { kind: 'shout', id: 'cmd-shot', at: b5.now }; b5.shout = { staff_id: 's-tyler', text: 'Covered two extra jobs on Saturday so the rest of the crew could finish early.', from: 'Tim' };
    s.ctl.next(b5); for (let i = 0; i < 160 && !(await has(p, '#win.on')); i++) await advance(p, 200, 200);
    await advance(p, 900); await p.waitForTimeout(1400); await shot(p, 'tv-shout');
    await advance(p, 7000);
    // huddle
    const b6 = tick(b5, 15e3); b6.command = { kind: 'huddle', id: 'cmd-h-shot', at: b6.now }; s.ctl.next(b6);
    for (let i = 0; i < 160 && !(await has(p, '#huddle.on')); i++) await advance(p, 200, 200);
    await advance(p, 600); await p.waitForTimeout(1500); await shot(p, 'tv-huddle-1');
    await advance(p, 20000); await p.waitForTimeout(1500); await shot(p, 'tv-huddle-2');
    await advance(p, 20000); await p.waitForTimeout(1500); await shot(p, 'tv-huddle-3');
    await advance(p, 21000);
    // the points guide (what the second QR opens)
    await p.click('#qr2'); await advance(p, 300); await p.waitForTimeout(900); await shot(p, 'tv-guide');
    await p.mouse.click(960, 540); await advance(p, 300); await p.waitForTimeout(700);
    // Wi-Fi drop
    s.ctl.answers = []; s.ctl.next('fail'); await advance(p, 50000); await p.waitForTimeout(800); await shot(p, 'tv-reconnecting');
    await s.close();
    s = await openTv(browser, { now: ET(2026, 12, 9, 19, 5), first: board({ now: ET(2026, 12, 9, 19, 5), open: false }) }); p = s.page;
    await p.waitForTimeout(1600); await shot(p, 'tv-after-hours'); await s.close();
    const f = fresh();
    s = await openTv(browser, { now: f.now, first: f, champ: false }); p = s.page;
    await p.waitForTimeout(1600); await shot(p, 'tv-champion');
    await advance(p, 8000); await p.waitForTimeout(1600); await shot(p, 'tv-fresh-week'); await s.close();
    s = await openTv(browser, { first: { status: 401, body: { error: 'expired' } } }); p = s.page;
    await p.waitForTimeout(900); await shot(p, 'tv-expired'); await s.close();
    console.log('  shots in ' + SHOTS);
  }
};
// Monday 7 December, 8 AM: nothing logged this week yet.
function fresh() {
  const now = ET(2026, 12, 7, 8, 0), b = board({ now });
  b.week.events = []; b.week.people = [];
  b.month.events = b.month.events.map((e, i) => ({ ...e, ts: now - (20 + i) * 3600e3 }));
  return b;
}

(async () => {
  const want = process.argv.slice(2).join(',').split(',').filter(Boolean);
  const names = want.length ? want : Object.keys(CASES).filter((n) => n !== 'shots');
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of names) {
    if (!CASES[name]) { console.log('NO SUCH CASE ' + name); failed++; continue; }
    const t0 = Date.now();
    try { await CASES[name](browser); console.log('PASS ' + name + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)'); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close();
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
