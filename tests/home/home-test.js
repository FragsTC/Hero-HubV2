// The React Home (HeroHub_v104/src/home), on the built app in demo mode. Step 2 of the React move.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/home/home-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8872);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', map: 'application/json' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port, root) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: the new Home did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && document.getElementById('hq-home-root'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 3000);
  return { ctx, page, errors, close: () => ctx.close() };
}
const cards = page => page.evaluate(() => [...document.querySelectorAll('#hq-home-root [data-rh-card]')].filter(c => c.offsetParent !== null).map(c => c.getAttribute('data-rh-card')));
const rowsIn = (page, card) => page.locator('[data-rh-card="' + card + '"] [data-rh-row]').count();
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });

const CASES = {
  // A manager gets the five cards, the legacy cards underneath are hidden, and nothing breaks.
  async manager_cards(browser, base) {
    const d = await open(browser, base + '?demo');
    const got = await cards(d.page);
    const legacy = await d.page.evaluate(() => [...document.querySelectorAll('#employee-dashboard > :not(#hq-home-root)')].filter(e => e.offsetParent !== null).length);
    const surfaces = await d.page.evaluate(() => new Set([...document.querySelectorAll('#hq-home-root .rh-card')].map(c => getComputedStyle(c).backgroundColor)).size);
    await shot(d.page, 'manager');
    await d.close();
    const want = (new Date() <= new Date('2027-01-05T23:59:59') ? 'holiday,' : '') + 'score,needs,weather,ups,pipe,launch,checks,sched';
    check(got.join() === want, 'cards: ' + got.join());
    check(surfaces === 1, 'cards do not share one surface colour (' + surfaces + ' different)');
    check(legacy === 0, legacy + ' legacy cards still showing');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech gets My Day first, no manager buttons, and only their own checks.
  async tech_cards(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const got = await cards(d.page);
    const myday = await d.page.locator('[data-rh-card="myday"]').innerText();
    await d.page.locator('[data-rh-card="checks"] [data-rh-row]').first().click();
    await d.page.waitForTimeout(600);
    const acts = await d.page.locator('[data-rh-card="checks"] .rh-acts').innerText();
    await shot(d.page, 'tech');
    await d.close();
    check(got[0] === 'myday' && got.indexOf('needs') > 0, 'cards: ' + got.join());
    check(/End my day|Start my day|Start again/.test(myday), 'My Day has no button: ' + myday);
    check(!/Mark received/.test(acts) && /Open check/.test(acts), 'tech check actions: ' + acts);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Open a waiting upsell in place, approve it: it leaves the list and the count drops by one.
  async approve_upsell(browser, base) {
    const d = await open(browser, base + '?demo');
    const count = () => d.page.locator('[data-rh-card="ups"] .rh-count').innerText().then(Number).catch(() => 0);
    const before = await count();
    const first = d.page.locator('[data-rh-card="ups"] [data-rh-row]').first(), id = await first.getAttribute('data-rh-row');
    await first.locator('.rh-row-top').click();
    await d.page.waitForTimeout(500);
    await first.getByRole('button', { name: /^Approve/ }).click();
    await d.page.waitForTimeout(1500);
    const after = await count(), still = await d.page.locator('[data-rh-card="ups"] [data-rh-row="' + id + '"]').count();
    await d.close();
    check(before > 0 && after === before - 1, 'count ' + before + ' -> ' + after);
    check(still === 0, 'the approved upsell is still listed');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Mark a check received from Home: it leaves the card and the total drops.
  async receive_check(browser, base) {
    const d = await open(browser, base + '?demo');
    const card = d.page.locator('[data-rh-card="checks"]');
    const dots = () => card.locator('[data-rh-out]').getAttribute('data-rh-out').then(Number);
    const before = await dots();
    // Pick the second check: the highlight moves to it and the inspector shows that check.
    const second = card.locator('[data-rh-row]').nth(1), id = await second.getAttribute('data-rh-row');
    await second.click();
    await d.page.waitForTimeout(500);
    const picked = await card.evaluate((c, id) => ({ on: c.querySelectorAll('.rh-crow.is-on').length, row: (c.querySelector('.rh-crow.is-on') || {}).dataset.rhRow === id, insp: (c.querySelector('[data-rh-insp]') || {}).dataset.rhInsp === id }), id);
    await card.getByRole('button', { name: 'Mark received' }).click();
    await d.page.waitForTimeout(1500);
    const after = await dots(), undo = await card.locator('.rh-insp.is-done').getByRole('button', { name: /^Undo/ }).count();
    await d.close();
    check(picked.on === 1 && picked.row && picked.insp, 'picking a check: ' + JSON.stringify(picked));
    check(undo === 1, 'no Undo in the inspector after marking received');
    check(before > 1 && after === before - 1, 'checks out ' + before + ' -> ' + after);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Needs you: Everyone / Mine narrows the list and is remembered; the Trucks tab shows only truck items, grouped
  // under one heading per urgency, and no row repeats an "Overdue" badge.
  async needs_filters(browser, base) {
    const d = await open(browser, base + '?demo');
    const card = d.page.locator('[data-rh-card="needs"]');
    const n = () => card.locator('.rh-count').innerText().then(Number);
    const all = await n();
    await card.locator('.rh-pill', { hasText: 'Mine' }).click();
    await d.page.waitForTimeout(700);
    const mine = await n(), saved = await d.page.evaluate(() => localStorage.getItem('hq-prio-who'));
    await card.locator('.rh-pill', { hasText: 'Trucks' }).click();
    await d.page.waitForTimeout(700);
    const r = await d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="needs"]'); return {
      ids: [...c.querySelectorAll('[data-rh-row]')].map(x => x.getAttribute('data-rh-row')), heads: [...c.querySelectorAll('.rh-group-h')].map(h => h.textContent),
      badges: c.querySelectorAll('.rh-chip').length, go: c.querySelectorAll('.rh-go').length }; });
    await card.locator('.rh-pill', { hasText: 'Team' }).click();
    await d.page.waitForTimeout(500);
    await card.locator('[data-rh-row^="pto-"] .rh-nrow-main').first().click();
    await d.page.waitForTimeout(500);
    const tl = await d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="needs"]'), dr = c.querySelector('[data-rh-drawer]'); return {
      dots: c.querySelectorAll('.rh-tl-dot').length, rows: c.querySelectorAll('[data-rh-row]').length, tags: c.querySelectorAll('.rh-tag').length, drawers: c.querySelectorAll('[data-rh-drawer]').length,
      acts: dr ? [...dr.querySelectorAll('button')].map(b => b.textContent) : [], under: dr ? dr.closest('[data-rh-row]').getAttribute('data-rh-row') : '',
      lit: [...c.querySelectorAll('.rh-nrow.is-open')].length, mono: /mono/i.test(getComputedStyle(c.querySelector('.rh-nrow-age')).fontFamily), radius: getComputedStyle(dr.querySelector('.rh-btn')).borderRadius }; });
    // Pin the open row: it moves into a Pinned group at the top and the choice is saved with the Home preferences.
    await card.locator('[data-rh-pin]').click();
    await d.page.waitForTimeout(700);
    const pin = await d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="needs"]'); return {
      first: c.querySelector('.rh-group-h').textContent, row: (c.querySelector('.rh-group.is-pin [data-rh-row]') || { getAttribute() { return ''; } }).getAttribute('data-rh-row'),
      saved: ((window.hqPrefs.peek('home') || {}).pins || []).join() }; });
    await d.close();
    check(tl.dots === tl.rows && tl.tags === tl.rows && tl.drawers === 1 && tl.lit === 1 && !tl.mono && parseFloat(tl.radius) <= 8 && /^pto-/.test(tl.under) && tl.acts.join() === 'Approve,Review,Pin to top', 'timeline: ' + JSON.stringify(tl));
    check(/^Pinned/.test(pin.first) && pin.row === tl.under && pin.saved === tl.under, 'pin: ' + JSON.stringify(pin));
    check(mine < all && saved === 'me', 'needs ' + all + ' -> ' + mine + ', saved ' + saved);
    check(r.ids.length > 0 && r.ids.every(i => /^(truck-|insp|repair)/.test(i)), 'Trucks tab rows: ' + r.ids.join());
    check(r.heads.length >= 1 && r.badges === 0 && r.go === r.ids.length, 'groups ' + r.heads.join(' / ') + ', badges ' + r.badges + ', open arrows ' + r.go);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The calendar card is the team calendar: company events in their calendar colours, no ServiceMinder jobs even for
  // someone with Jobs access. Next week loads, a picked event opens its details, and This week comes back.
  async team_calendar(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => {
      const c = window.HubDB.client, real = c.rpc.bind(c), n = new Date(); n.setHours(15, 0, 0, 0);
      c.rpc = (name, args) => name === 'hub_sm_me' ? Promise.resolve({ data: { can: true, view: 'all' }, error: null })
        : name === 'hub_sm_jobs' ? Promise.resolve({ data: [{ id: 'a', start: n.toISOString(), status: 1, service: '*Residential Appointment', total: 500, cust: { city: 'Durham' }, agents: [{ kind: 'truck', truck: 'Truck 1' }] }], error: null }) : real(name, args);
      window.hqShell.refreshHome();
    });
    await d.page.waitForTimeout(3000);
    const card = d.page.locator('[data-rh-card="sched"]');
    const text = await card.innerText(), label = await card.locator('.rh-sv-label').innerText();
    const evs = await card.locator('.rh-sv-ev').count(), legend = await card.locator('.rh-sv-legend li').count();
    const tints = await d.page.evaluate(() => new Set([...document.querySelectorAll('[data-rh-card="sched"] .rh-sv-legend i')].map(e => getComputedStyle(e).backgroundColor)).size);
    await card.locator('.rh-sv-ev').first().click();
    await d.page.waitForTimeout(600);
    const detail = await card.locator('[data-rh-detail]').count();
    await card.getByRole('button', { name: 'Week after' }).click();
    await d.page.waitForTimeout(1800);
    const next = await card.locator('.rh-sv-label').innerText(), back = await card.getByRole('button', { name: 'This week' }).count();
    await card.getByRole('button', { name: 'This week' }).click();
    await d.page.waitForTimeout(1500);
    const again = await card.locator('.rh-sv-label').innerText();
    // The Jobs calendar is the same grid fed by ServiceMinder: one job from the stub, its popover, nothing kept on the device.
    const jobs = d.page.locator('[data-rh-card="jobs"]');
    const jobEvs = await jobs.locator('.rh-sv-col .rh-sv-ev').count();
    const grid = await d.page.evaluate(() => { const q = s => document.querySelector('[data-rh-card="jobs"] ' + s), e = q('.rh-sv-col .rh-sv-ev'), c = e.parentElement.getBoundingClientRect(), r = e.getBoundingClientRect();
      return { inside: r.left >= c.left - 1 && r.right <= c.right + 1 && r.bottom <= c.bottom + 1, hours: document.querySelectorAll('[data-rh-card="jobs"] .rh-sv-gut time').length, radius: parseFloat(getComputedStyle(e).borderTopLeftRadius) }; });
    await jobs.locator('.rh-sv-col .rh-sv-ev').first().click();
    await d.page.waitForTimeout(600);
    const pop = await jobs.locator('[data-rh-detail]').innerText();
    const before = await d.page.evaluate(() => document.querySelector('[data-rh-card="jobs"] .rh-sv-grid').getBoundingClientRect().height);
    await d.page.keyboard.press('Escape');
    await d.page.waitForTimeout(400);
    const shut = await jobs.locator('[data-rh-detail]').count();
    const after = await d.page.evaluate(() => document.querySelector('[data-rh-card="jobs"] .rh-sv-grid').getBoundingClientRect().height);
    const dayLabel = await jobs.locator('.rh-sv-label').innerText();
    await jobs.locator('.rh-pill', { hasText: 'Week' }).click();
    await d.page.waitForTimeout(900);
    const weekCols = await jobs.locator('.rh-sv-head').count();
    const kept = await d.page.evaluate(() => Object.keys(localStorage).filter(k => /jobs-week/.test(k)).length);
    await shot(d.page, 'calendar');
    await d.close();
    check(/Team calendar/.test(text) && !/Appointment|\bjobs?\b/i.test(text), 'the calendar card still shows jobs: ' + text.slice(0, 200));
    check(evs >= 1 && legend > 1 && tints > 1, evs + ' events, ' + legend + ' legend entries, ' + tints + ' colours');
    check(detail === 1, 'picking an event did not open its details');
    check(next !== label && back === 1 && again === label, 'weeks: ' + label + ' -> ' + next + ' -> ' + again);
    check(jobEvs === 1 && grid.inside && grid.hours >= 9 && grid.radius >= 6 && grid.radius <= 8, 'jobs grid: ' + jobEvs + ' blocks ' + JSON.stringify(grid));
    check(/Durham/.test(pop) && /Starts/.test(pop) && /Open jobs/.test(pop), 'job popover: ' + pop.slice(0, 160));
    check(shut === 0 && before === after, 'the popover moved the grid or stayed open: ' + before + ' -> ' + after);
    check(/day,/i.test(dayLabel) && weekCols >= 5 && kept === 0, 'day view label "' + dayLabel + '", ' + weekCols + ' week columns, ' + kept + ' job weeks kept on the device');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Card sizes: pick Large for Needs you. The card takes the full row, shows more rows, and the choice is saved under
  // the "home" key of the person's preferences (hub_user_prefs). Reset puts the defaults back.
  async card_sizes(browser, base) {
    const d = await open(browser, base + '?demo');
    const info = () => d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="needs"]'), g = c.parentElement.getBoundingClientRect();
      return { size: c.dataset.rhSize, share: Math.round(c.getBoundingClientRect().width / g.width * 100), rows: c.querySelectorAll('[data-rh-row]').length, pref: (window.hqPrefs.peek('home') || {}).sizes || null }; });
    const before = await info();
    await d.page.locator('[data-rh-sizes]').click();
    await d.page.waitForTimeout(400);
    const controls = await d.page.locator('#hq-home-root .rh-card .rh-pills[aria-label^="Size of"]').count(), cardsN = (await cards(d.page)).length;
    await d.page.locator('[data-rh-card="needs"] .rh-pill', { hasText: /^L$/ }).click();
    await d.page.waitForTimeout(1200);
    const after = await info();
    await shot(d.page, 'sizes');
    await d.page.getByRole('button', { name: 'Reset Home' }).click();
    await d.page.waitForTimeout(1000);
    const reset = await info();
    await d.close();
    check(before.size === 'm' && before.share < 75, 'before ' + JSON.stringify(before));
    check(controls === cardsN, controls + ' size controls for ' + cardsN + ' cards');
    check(after.size === 'l' && after.share > 95 && after.rows > before.rows && after.pref && after.pref.needs === 'l', 'after ' + JSON.stringify(after));
    check(reset.size === 'm' && reset.pref && !reset.pref.needs, 'reset ' + JSON.stringify(reset));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Edit Home: hide two cards, they leave the page and are listed; a reload keeps them away; showing one puts it back
  // where it was, at the size it had. Reset brings the rest back. The other Home choices (pins, shortcuts) survive.
  async hide_and_show(browser, base) {
    const d = await open(browser, base + '?demo');
    const first = await cards(d.page);
    const pref = () => d.page.evaluate(() => window.hqPrefs.all(true).then(p => p.home || {}));
    await d.page.evaluate(() => window.hqPrefs.set('home', c => Object.assign({}, c, { launch: ['calendar'] })));
    await d.page.locator('[data-rh-sizes]').click();
    await d.page.locator('[data-rh-card="ups"] .rh-pill', { hasText: /^L$/ }).click();
    await d.page.locator('[data-rh-card="ups"] [data-rh-hide]').click();
    await d.page.locator('[data-rh-card="checks"] [data-rh-hide]').click();
    await d.page.waitForTimeout(900);
    const gone = await cards(d.page), listed = await d.page.locator('[data-rh-hidden] button').allInnerTexts(), p1 = await pref();
    const focus = await d.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-rh-show'));
    await shot(d.page, 'hidden');
    await d.page.locator('[data-rh-show="ups"]').click();
    await d.page.waitForTimeout(900);
    const back = await cards(d.page), size = await d.page.locator('[data-rh-card="ups"]').getAttribute('data-rh-size');
    await d.page.getByRole('button', { name: 'Reset Home' }).click();
    await d.page.waitForTimeout(900);
    const reset = await cards(d.page), p2 = await pref();
    // Hide every card: Home says so and offers the way back.
    for (let n = await d.page.locator('.rh-card [data-rh-hide]').count(); n > 0; n--) await d.page.locator('.rh-card [data-rh-hide]').first().click();
    await d.page.locator('[data-rh-sizes]').click();
    await d.page.waitForTimeout(500);
    const none = await d.page.locator('.rh-none').innerText().catch(() => '');
    const snap = await d.page.evaluate(() => Object.keys(localStorage).filter(k => /^hq-rhome-hidden:/.test(k)).map(k => localStorage.getItem(k)).join());
    await d.close();
    check(gone.join() === first.filter(c => c !== 'ups' && c !== 'checks').join(), 'after hiding: ' + gone.join());
    check(listed.map(t => t.trim()).join() === 'Upsells,Checks', 'hidden list: ' + listed.join());
    check(p1.hidden.join() === 'ups,checks' && p1.launch.join() === 'calendar' && p1.sizes.ups === 'l', 'saved: ' + JSON.stringify(p1));
    check(focus === 'checks', 'focus after hiding: ' + focus);
    check(back.join() === first.filter(c => c !== 'checks').join() && size === 'l', 'after showing: ' + back.join() + ' ' + size);
    check(reset.join() === first.join() && !p2.hidden.length && p2.launch.join() === 'calendar', 'after reset: ' + reset.join() + ' ' + JSON.stringify(p2));
    check(/All your cards are hidden/.test(none), 'nothing said when every card is hidden');
    check(/ups/.test(snap), 'this device does not remember what is hidden');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A saved choice is respected from the first paint, the shop included; a tech can hide cards on a phone but never My day.
  async hidden_on_load(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('[data-rh-sizes]').click();
    await d.page.getByRole('button', { name: 'Hide the shop' }).click();
    await d.page.waitForTimeout(700);
    const shop = await d.page.locator('.sf').count(), offer = await d.page.locator('[data-rh-show="shop"]').count();
    await d.page.locator('[data-rh-show="shop"]').click();
    await d.page.waitForTimeout(1200);
    const again = await d.page.locator('.sf').count();
    await d.close();
    const t = await open(browser, base + '?demo=tech', { viewport: { width: 390, height: 844 } });
    await t.page.locator('[data-rh-sizes]').click();
    await t.page.waitForTimeout(400);
    const mine = await t.page.locator('[data-rh-card="myday"] [data-rh-hide]').count(), sizes = await t.page.locator('.rh-edit .rh-pills:visible').count();
    await shot(t.page, 'phone-edit');
    await t.page.locator('[data-rh-card="weather"] [data-rh-hide]').click();
    await t.page.evaluate(() => window.hqPrefs.set('home', c => Object.assign({}, c, { hidden: ['weather', 'myday'] })));
    await t.page.waitForTimeout(700);
    const got = await cards(t.page), shopBtn = await t.page.locator('[data-rh-show="shop"]').count(), wide = await t.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await t.close();
    check(shop === 0 && offer === 1 && again === 1, 'shop: ' + [shop, offer, again]);
    check(mine === 0 && got[0] === 'myday' && got.indexOf('weather') < 0, 'tech: ' + mine + ' ' + got.join());
    check(sizes === 0 && shopBtn === 0 && wide <= 0, 'phone: ' + [sizes, shopBtn, wide]);
    check(!d.errors.length && !t.errors.length, d.errors.concat(t.errors).join(' | '));
  },
  // Work weather takes its panel from the sky, and Upsells / Checks never show a bare dash or an empty card.
  async weather_and_rings(browser, base) {
    const d = await open(browser, base + '?demo', { reduce: true });
    const paint = code => d.page.evaluate(code => {
      const now = new Date(); now.setMinutes(0, 0, 0);
      const iso = x => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16), time = [], c = [], t = [], pop = [], g = [];
      for (let i = 0; i < 12; i++) { time.push(iso(new Date(now.getTime() + i * 3600000))); c.push(code); t.push(50); pop.push(code >= 51 ? 80 : 5); g.push(10); }
      window.hqWeatherCard.paint({ savedAt: Date.now(), locationLabel: 'Durham, NC', current: { temperature_2m: 50, weather_code: code, wind_speed_10m: 8 },
        hourly: { time, weather_code: c, temperature_2m: t, precipitation_probability: pop, wind_gusts_10m: g },
        daily: { time: [0, 1, 2].map(i => iso(new Date(now.getTime() + i * 86400000)).slice(0, 10)), weather_code: [code, 61, 0], temperature_2m_max: [55, 50, 60], temperature_2m_min: [40, 38, 37] } }, false);
    }, code);
    const sky = () => d.page.evaluate(() => { const e = document.querySelector('[data-rh-sky]'); return e ? { s: e.getAttribute('data-rh-sky'), bg: getComputedStyle(e).backgroundImage, anim: getComputedStyle(e).animationName, days: document.querySelectorAll('.rh-wx-days li').length, bars: document.querySelectorAll('.rh-wx-range span').length, places: document.querySelectorAll('.rh-wx-bar .rh-pill').length, now: document.querySelectorAll('.rh-wx-hours li.is-now').length, cues: document.querySelectorAll('.rh-wx-cues li').length,
      hi: document.querySelectorAll('.rh-wx-hours li.is-hi').length } : null; });
    // The legacy loader can repaint "no forecast" while its own fetch fails here, so paint until the card has it.
    const until = async (code, word) => { for (let i = 0; i < 8; i++) { await paint(code); await d.page.waitForTimeout(600); const v = await sky(); if (v && v.s.indexOf(word) === 0) return v; } return sky(); };
    const clear = await until(0, 'clear'), storm = await until(95, 'storm');
    // Upsells: a big figure, a period switch and a ranked race. Scrubbing back to the first step lowers the figure and
    // the bars; nothing is animating while it sits still, and Play is off until it is pressed.
    const ups = () => d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="ups"]'); const n = t => Number(String(t).replace(/[^0-9.]/g, ''));
      return { fig: n(c.querySelector('[data-rh-fig] .rh-big').getAttribute('aria-label')), racers: [...c.querySelectorAll('[data-rh-racer]')].map(e => e.dataset.rhRacer),
        vals: [...c.querySelectorAll('.rh-race-val')].map(e => n(e.getAttribute('aria-label'))), max: Number(c.querySelector('.rh-scrub input').max), at: Number(c.querySelector('.rh-scrub input').value),
        playing: c.querySelector('.rh-scrub-play').getAttribute('aria-pressed'), loops: [...c.querySelectorAll('*')].filter(e => getComputedStyle(e).animationIterationCount === 'infinite').length }; });
    const month = await ups();
    await d.page.locator('[data-rh-card="ups"] .rh-scrub input').fill('0');
    await d.page.waitForTimeout(600);
    const start = await ups();
    await d.page.locator('[data-rh-card="ups"]').getByRole('tab', { name: 'Week' }).click();
    await d.page.waitForTimeout(600);
    const week = await ups();
    // Skip forward and back move one step and show it on the frame counter.
    const frame = () => d.page.locator('[data-rh-card="ups"] [data-rh-frame]').innerText();
    await d.page.locator('[data-rh-card="ups"] .rh-scrub input').fill('0'); await d.page.waitForTimeout(300);
    await d.page.locator('[data-rh-card="ups"] [data-rh-skip="next"]').click(); await d.page.waitForTimeout(300);
    const f1 = await frame();
    await d.page.locator('[data-rh-card="ups"] [data-rh-skip="back"]').click(); await d.page.waitForTimeout(300);
    const f0 = await frame(), backOff = await d.page.locator('[data-rh-card="ups"] [data-rh-skip="back"]').isDisabled();
    check(/^2 \/ \d+$/.test(f1) && /^1 \/ \d+$/.test(f0) && backOff, 'skip: ' + f1 + ' then ' + f0 + ', back disabled ' + backOff);
    // Play walks the scrubber from the start to today and then stops by itself.
    await d.page.locator('[data-rh-card="ups"] .rh-scrub-play').click();
    await d.page.waitForTimeout(400);
    const mid = await ups();
    for (let i = 0; i < 12 && (await ups()).playing === 'true'; i++) await d.page.waitForTimeout(800);
    const played = await ups();
    // Picking another service area saves it as this device's weather place.
    await d.page.locator('.rh-wx-bar .rh-pill', { hasText: 'Cary' }).click();
    await d.page.waitForTimeout(600);
    const place = await d.page.evaluate(() => (JSON.parse(localStorage.getItem('wh-ops-weather-manual-coords') || '{}').label || ''));
    await d.close();
    check(clear && /^clear /.test(clear.s) && storm && /^storm /.test(storm.s) && clear.bg !== storm.bg, 'sky ' + JSON.stringify([clear && clear.s, storm && storm.s]));
    check(clear.hi === 0 && storm.hi > 0, 'rain hours highlighted: clear ' + clear.hi + ', storm ' + storm.hi);
    check(storm.anim === 'none', 'the weather panel animates: ' + storm.anim);
    check(storm.places >= 4 && storm.bars === storm.days && storm.now === 1, 'weather parts: ' + JSON.stringify(storm));
    check(storm.days >= 2 && storm.cues === 3, 'weather layout: ' + JSON.stringify(storm));
    check(month.fig > 0 && month.racers.length >= 2 && month.vals.every((v, k) => k === 0 || v <= month.vals[k - 1]) && month.at === month.max, 'upsell race: ' + JSON.stringify(month));
    check(start.at === 0 && start.fig < month.fig && start.vals[0] <= month.vals[0], 'scrubbed to the start: ' + JSON.stringify([start.fig, month.fig]));
    check((week.max === 0 || (mid.playing === 'true' && mid.at < week.max)) && played.playing === 'false' && played.at === played.max, 'play: ' + JSON.stringify([mid.at, mid.playing, played.at, played.playing]));
    check(/^Cary/.test(place), 'weather place saved: ' + place);
    check(week.at === week.max && week.max <= 6 && month.playing === 'false' && month.loops === 0, 'week / idle: ' + JSON.stringify(week));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The old Home is gone: ?home=old no longer switches anything, and no old Home cards are left in the page.
  async no_previous_home(browser, base) {
    const d = await open(browser, base + '?demo&home=old');
    const on = await cards(d.page);
    const r = await d.page.evaluate(() => ({ sw: !!(window.hqShell && window.hqShell.home), kids: [...document.querySelectorAll('#employee-dashboard > *')].map(e => e.id),
      old: ['mdash', 'hq-dash', 'hq-prio-card', 'ops-weather-card', 'ed-ack-needed'].filter(id => document.getElementById(id)), key: localStorage.getItem('hq-home') }));
    await d.close();
    check(on.length >= 5, 'Home did not draw: ' + on.join());
    check(!r.sw && !r.old.length && r.key === null && r.kids.join() === 'hq-home-root', JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Wide monitors: Home runs edge to edge beside the menu, more cards share a row, and no row ends short.
  // A laptop keeps its 4 / 8 / 12 layout exactly.
  async wide_monitors(browser, base) {
    const look = page => page.evaluate(() => { const g = document.querySelector('.rh-grid'), gr = g.getBoundingClientRect(), menu = parseFloat(getComputedStyle(document.getElementById('home')).marginLeft) || 0;
      const cs = getComputedStyle(g), rows = {};
      [...g.children].filter(c => c.dataset.rhCard).forEach(c => { const r = c.getBoundingClientRect(), k = Math.round(r.top + scrollY); (rows[k] = rows[k] || []).push(r); });
      const short = Object.values(rows).filter(rs => Math.max(...rs.map(r => r.right)) < gr.right - 2).length;
      return { cols: +cs.getPropertyValue('--rh-cols'), s: +cs.getPropertyValue('--rh-s'), left: Math.round(gr.left - menu), right: Math.round(innerWidth - gr.right),
        perRow: Math.max(...Object.values(rows).map(rs => rs.length)), short, over: document.documentElement.scrollWidth - innerWidth, filled: g.querySelectorAll('[style*="--rh-fill"]').length }; });
    for (const [w, want] of [[1440, { cols: 12, s: 4 }], [1920, { cols: 12, s: 3 }], [2560, { cols: 16, s: 4 }]]) {
      const d = await open(browser, base + '?demo', { viewport: { width: w, height: 1100 }, wait: 2200 });
      const r = await look(d.page);
      await d.page.screenshot({ path: path.join(__dirname, 'shots', 'wide-' + w + '.png'), fullPage: true });
      check(r.cols === want.cols && r.s === want.s, w + 'px grid: ' + JSON.stringify(r));
      check(r.over <= 0 && r.right >= 16 && r.right <= 34 && r.left >= 16 && r.left <= 34, w + 'px runs edge to edge with a gutter: ' + JSON.stringify(r));
      if (w === 1440) check(r.filled === 0 && r.perRow === 2, 'the laptop layout is unchanged: ' + JSON.stringify(r));
      else check(r.short === 0 && r.perRow >= 3, w + 'px has no short rows and three or more cards in a row: ' + JSON.stringify(r));
      check(!d.errors.length, d.errors.join(' | '));
      await d.close();
    }
  },
  // A phone-width screen: one column, nothing wider than the screen. With "reduce motion" numbers land at once.
  async phone_reduced_motion(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, reduce: true, wait: 1200 });
    const r = await d.page.evaluate(() => ({ over: document.documentElement.scrollWidth - window.innerWidth,
      wide: [...document.querySelectorAll('#hq-home-root .rh-card')].filter(c => c.getBoundingClientRect().right > window.innerWidth + 1).length,
      big: (document.querySelector('[data-rh-card="checks"] .rh-big') || {}).textContent, n: document.querySelectorAll('#hq-home-root .rh-card').length }));
    await d.page.screenshot({ path: path.join(__dirname, 'shots', 'phone.png'), fullPage: true });
    await d.close();
    check(r.n >= 5 && r.over <= 0 && r.wide === 0, 'layout ' + JSON.stringify(r));
    check(/^\$[1-9]/.test(r.big || ''), 'the total is still counting with reduce motion on: ' + r.big);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // No signal: an End My Day saved with the phone offline sits in the outbox. Home reads the pump log through
  // HubDB.getMap, which includes saves still waiting, so My Day says "Day ended" before anything reaches the server.
  async myday_reads_outbox(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const before = await d.page.locator('[data-rh-card="myday"]').innerText();
    await d.ctx.setOffline(true);
    const queued = await d.page.evaluate(async () => {
      const u = window.authUser, t = new Date(), ymd = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      const n0 = window.HQOutbox.count();
      await window.HubDB.put('hub_pw_logs', 'queued-end-' + Date.now(), { type: 'End', staff_id: u.uid, employee: u.username, date: ymd, ts: Date.now(), truck: 'Truck 1' });
      return window.HQOutbox.count() - n0;
    });
    await d.page.waitForTimeout(2500);
    const after = await d.page.locator('[data-rh-card="myday"]').innerText();
    await d.close();
    check(/On the clock/.test(before), 'the demo tech should start on the clock: ' + before);
    check(queued === 1, 'the save was not queued (' + queued + ')');
    check(/Day ended/.test(after), 'the queued End did not show: ' + after);
  },
  // Week Pulse only exists once the server says this person's Jobs access covers the whole company. The demo has no
  // ServiceMinder access, so the two calls are acted out here. Booked leaves out canceled jobs and estimate visits.
  // Pipeline lists saved quotes by what to do next and opens one in place; Quick launch saves the picked shortcuts.
  async pipeline_and_launch(browser, base) {
    const d = await open(browser, base + '?demo');
    const pipe = d.page.locator('[data-rh-card="pipe"]');
    const fig = await pipe.locator('[data-rh-fig] .rh-big').getAttribute('aria-label');
    const heads = await pipe.locator('.rh-group-h').allInnerTexts();
    await pipe.locator('.rh-nrow-main').first().click();
    await d.page.waitForTimeout(500);
    const drawer = await pipe.locator('[data-rh-drawer]').innerText();
    const kept = await d.page.evaluate(() => Object.keys(localStorage).filter(k => /pipeline/.test(k)).length);
    const launch = d.page.locator('[data-rh-card="launch"]');
    const before = await launch.locator('[data-rh-go]').evaluateAll(a => a.map(b => b.dataset.rhGo));
    await launch.locator('[data-rh-launch-edit]').click();
    await d.page.waitForTimeout(300);
    await launch.locator('.rh-launch-opt.is-on').first().click();
    await d.page.waitForTimeout(500);
    await launch.locator('[data-rh-launch-edit]').click();
    await d.page.waitForTimeout(500);
    const after = await launch.locator('[data-rh-go]').evaluateAll(a => a.map(b => b.dataset.rhGo));
    const saved = await d.page.evaluate(() => (window.hqPrefs.peek('home') || {}).launch || null);
    await launch.locator('[data-rh-go]').first().click();
    await d.page.waitForTimeout(900);
    const went = await d.page.evaluate(() => { const s = document.querySelector('.screen.active'); return s ? s.id : ''; });
    await shot(d.page, 'pipeline');
    await d.close();
    check(/\$[\d,]+/.test(fig || '') && heads.length >= 1 && /Total/.test(drawer) && /Open quote/.test(drawer), 'pipeline: ' + fig + ' | ' + heads.join(' / ') + ' | ' + drawer.replace(/\n/g, ' '));
    check(kept === 0, 'quotes were kept on the device (' + kept + ')');
    check(before.length >= 3 && after.length === before.length - 1 && saved && saved.join() === after.join(), 'launch ' + before.join() + ' -> ' + after.join() + ', saved ' + saved);
    check(went && went !== 'home' && went !== 'employee-dashboard', 'shortcut opened: ' + went);
    check(!d.errors.length, d.errors.join(' | '));
  },
  async week_pulse(browser, base) {
    const d = await open(browser, base + '?demo');
    const hidden = (await cards(d.page)).indexOf('pulse') < 0;
    await d.page.evaluate(() => {
      const c = window.HubDB.client, real = c.rpc.bind(c), n = new Date(); n.setHours(15, 0, 0, 0);
      const dow = n.getDay(); if (dow === 0) n.setDate(n.getDate() + 1); if (dow === 6) n.setDate(n.getDate() + 2);
      const job = (id, total, status, agent) => ({ id, start: n.toISOString(), status, service: 'Window cleaning', total, cust: { city: 'Durham' }, agents: [agent] });
      const truck = { kind: 'truck', truck: 'Truck 1' };
      const jobs = [job('a', 1000, 3, truck), job('b', 500, 1, truck), job('c', 900, 4, truck), job('d', 700, 1, { kind: 'calendar', name: 'QUOTES' })];
      c.rpc = (name, args) => name === 'hub_sm_me' ? Promise.resolve({ data: { can: true, view: 'all' }, error: null })
        : name === 'hub_sm_jobs' ? Promise.resolve({ data: jobs, error: null }) : real(name, args);
      window.hqShell.refreshHome();
    });
    await d.page.waitForTimeout(3500);
    const card = d.page.locator('[data-rh-card="pulse"]');
    const booked = await card.locator('[data-rev-headline]').innerText();
    await card.locator('.rh-pill', { hasText: 'Done' }).click();
    await d.page.waitForTimeout(2500);
    const done = await card.locator('[data-rev-headline]').innerText();
    // RevenueWidget layout: rows by day beside four metric tiles, no rings, no pill shapes, and a picked row.
    const lay = await d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="pulse"]'), a = c.querySelector('.rev-primary-col').getBoundingClientRect(), k = c.querySelector('.rev-kpi-col'), b = k && k.getBoundingClientRect();
      const round = [...c.querySelectorAll('.rev-widget *')].filter(e => parseFloat(getComputedStyle(e).borderTopLeftRadius) > 10).map(e => e.className);
      return { title: c.querySelector('h2').textContent, rows: c.querySelectorAll('[data-rev-day]').length, rings: c.querySelectorAll('.rh-ring').length, share: b ? Math.round(a.width / (a.width + b.width) * 100) : 0,
        tiles: c.querySelectorAll('[data-rev-kpi]').length, picked: c.querySelectorAll('[data-rev-day][aria-selected="true"]').length, round }; });
    await card.locator('[data-rev-day]').first().click();
    await d.page.waitForTimeout(400);
    const pickedFirst = await card.locator('[data-rev-day]').first().getAttribute('aria-selected');
    await card.locator('.rh-pill', { hasText: 'Month' }).click();
    await d.page.waitForTimeout(2500);
    const mon = await d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="pulse"]'); return { rows: [...c.querySelectorAll('[data-rev-day] .rev-day-name')].map(e => e.textContent), goal: c.querySelector('[data-rev-goal]').textContent, big: c.querySelector('[data-rev-headline]').textContent }; });
    const kept = await d.page.evaluate(() => Object.keys(localStorage).filter(k => /week-jobs|month-jobs/.test(k)).length);
    await shot(d.page, 'pulse');
    await d.close();
    check(hidden, 'Week Pulse showed before the server said yes');
    check(booked === '$1,500' && done === '$1,000', 'booked ' + booked + ', done ' + done);
    check(kept === 0, 'job totals were stored on the device');
    check(lay.title === 'Revenue' && lay.rows === 5 && lay.rings === 0 && lay.tiles === 4 && lay.share >= 52 && lay.share <= 66 && lay.picked === 1 && !lay.round.length, 'revenue layout: ' + JSON.stringify(lay));
    check(pickedFirst === 'true', 'tapping a day did not pick it');
    check(mon.rows.length >= 4 && mon.rows[0] === 'W1' && /month goal/.test(mon.goal) && mon.big === '$1,000', 'month: ' + JSON.stringify(mon));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Hero Club Holiday Rush (until Jan 5, 2027): managers see every gift order from the Hero Club site as a tag, a step
  // tick saves to the board item's checklist with who and when, finished orders sink, and techs never see the card.
  async holiday_rush(browser, base) {
    if (new Date() > new Date('2027-01-05T23:59:59')) return;
    const d = await open(browser, base + '?demo');
    const card = d.page.locator('[data-rh-card="holiday"]');
    const orders = await card.locator('[data-hr-order]').count();
    const first = card.locator('[data-hr-order]').first(), id = await first.getAttribute('data-hr-order');
    const name = await first.locator('.hr-name b').innerText();
    const price = await first.locator('.hr-price').innerText();
    const stats = await card.locator('.hr-stat b').allInnerTexts();
    for (let i = 0; i < 4; i++) { await card.locator('[data-hr-order="' + id + '"] [data-hr-step="' + i + '"]').click(); await d.page.waitForTimeout(700); }
    await d.page.waitForTimeout(1200);
    const ticks = await card.locator('[data-hr-order="' + id + '"] [data-hr-step][aria-pressed="true"]').count();
    const stamp = await card.locator('[data-hr-order="' + id + '"] .hr-stamp').innerText().catch(() => '');
    const last = await card.locator('[data-hr-order]').last().getAttribute('data-hr-order');
    const kept = await d.page.evaluate(() => Object.keys(localStorage).filter(k => /holiday/.test(k)).length);
    await shot(d.page, 'holiday');
    await d.close();
    const t = await open(browser, base + '?demo=tech');
    const techSees = await t.page.locator('[data-rh-card="holiday"]').count();
    await t.close();
    const r = await open(browser, base + '?demo', { reduce: true });
    const snow = await r.page.locator('[data-rh-card="holiday"] .hr-snow').first().isVisible();
    await r.close();
    check(orders === 3, orders + ' orders');
    check(name === 'Wayne Martin' && price === '$733.50', 'first order ' + name + ' ' + price);
    check(stats[0] === '3' && stats[1] === '$3,119', 'stats ' + stats.join());
    check(ticks === 4 && /^Certificate sent by /.test(stamp), 'ticks ' + ticks + ', stamp ' + stamp);
    check(last === id, 'the finished order did not sink to the bottom');
    check(kept === 0, 'gift orders were stored on the device');
    check(techSees === 0, 'a tech sees the Holiday Rush card');
    check(!snow, 'snow falls for someone who asked for less motion');
    check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
