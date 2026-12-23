// The walk-in shop on Home (HeroHub_v104/src/home/shop), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/shop-home/shop-home-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8899);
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
const ROOMS = ['out', 'office', 'supply', 'garage', 'lockers', 'breakroom', 'sales'];
const today = () => new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0');
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1600, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/did not load|did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && document.querySelector('[data-rh-card]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3200);
  if (opts.seen !== false) await goRoom(page, 'office');   // the demo starts with empty storage, so it always opens outside
  return { ctx, page, errors, close: () => ctx.close() };
}
const room = p => p.evaluate(() => (document.querySelector('.sf') || { getAttribute: () => '' }).getAttribute('data-sf'));
const goRoom = async (p, r) => { await p.locator('[data-rh-toggle="shop"] [data-rh-opt="' + r + '"]').click(); await p.waitForTimeout(700); };
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const text = (p, s) => p.locator(s).first().innerText();
const done = async (d) => { await d.close(); check(!d.errors.length, d.errors.join(' | ')); };
const page = p => p.evaluate(() => { const s = document.querySelector('.tool-screen.active'); return s ? s.id : ''; });
// Every label that is wider or taller than the sign it is on.
const spills = p => p.evaluate(() => [...document.querySelectorAll('.sf-sign,.sf-week,.sf-week-a b,.sf-truck,.sf-plate,.sf-tag,.sf-tom,.sf-wall-h,.sf-lb-h,.sf-pod,.sf-days button')]
  .filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map(e => e.className + ' ' + e.textContent.slice(0, 40)));
// Jobs for this week: [dollars, status 3 done / 1 booked].
const jobsFor = (p, list) => p.evaluate(list => {
  const c = window.HubDB.client, real = c.rpc.bind(c), n = new Date(); n.setHours(15, 0, 0, 0);
  const dow = n.getDay(); if (dow === 0) n.setDate(n.getDate() + 1); if (dow === 6) n.setDate(n.getDate() + 2);
  const jobs = list.map((x, i) => ({ id: 'j' + i, start: n.toISOString(), status: x[1], service: 'Window cleaning', total: x[0], cust: { city: 'Durham' }, agents: [{ kind: 'truck', truck: 'Truck 1' }] }));
  c.rpc = (name, args) => name === 'hub_sm_me' ? Promise.resolve({ data: { can: true, view: 'all' }, error: null }) : name === 'hub_sm_jobs' ? Promise.resolve({ data: jobs, error: null }) : real(name, args);
  window.hqShell.refreshHome();
}, list);

const CASES = {
  // The first visit of the day starts outside; the door walks you in; after that Home opens in the front office.
  async walk_in(browser, base) {
    const d = await open(browser, base + '?demo', { seen: false }), p = d.page;
    check(await room(p) === 'out', 'the first visit did not start outside');
    await shot(p, 'out');
    await p.locator('[data-sf-door="office"]').click(); await p.waitForTimeout(1500);
    const s = await p.evaluate(() => ({ room: document.querySelector('.sf').getAttribute('data-sf'), focus: document.activeElement.textContent, t: getComputedStyle(document.querySelector('.sf-room')).transform, o: getComputedStyle(document.querySelector('.sf-room')).opacity }));
    check(s.room === 'office' && s.focus === 'Front office' && s.t === 'none' && s.o === '1', 'after the door: ' + JSON.stringify(s));
    check(await p.evaluate(() => localStorage.getItem('hq-shop-day')) === today(), 'today was not remembered, so Home would start outside again');
    await done(d);
  },
  // Each door leads to its own room, with less motion too, and the switch at the top reaches every room.
  async doors(browser, base) {
    for (const reduce of [false, true]) {
      const d = await open(browser, base + '?demo', { reduce }), p = d.page;
      for (const k of ROOMS.slice(2)) {
        await goRoom(p, 'office');
        await p.locator('[data-sf-door="' + k + '"]').click(); await p.waitForTimeout(1300);
        check(await room(p) === k, 'the ' + k + ' door led to ' + await room(p));
      }
      const loops = await p.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.sf') && a.effect.getComputedTiming().iterations === Infinity).length);
      check(!loops, 'something in the shop never stops moving');
      await done(d);
    }
  },
  // The cards are still there under the shop, Needs you among them, and it is nowhere in the scene.
  async cards_stay(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({ cards: [...document.querySelectorAll('[data-rh-card]')].map(e => e.getAttribute('data-rh-card')), scene: /needs you|dispatch/i.test(document.querySelector('.sf').textContent), wide: document.documentElement.scrollWidth > innerWidth }));
    check(s.cards.includes('needs') && s.cards.length >= 8 && !s.scene && !s.wide, JSON.stringify(s));
    await done(d);
  },
  // The week on the wall is the Home revenue rule: done + booked against the goal, and green once the goal is met.
  async week(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    check(!/\$/.test(await text(p, '[data-sf-week]')), 'dollars show for someone without full Jobs access');
    await jobsFor(p, [[9900, 3], [11150, 1], [500, 4]]); await p.waitForTimeout(3000);
    const a = await text(p, '[data-sf-week]');
    check(/\$21,050/.test(a) && /of \$27,000/.test(a) && /Done\s+\$9,900/.test(a) && /Booked\s+\$11,150/.test(a) && /To book\s+\$5,950/.test(a), 'week: ' + a.replace(/\s+/g, ' '));
    await shot(p, 'office');
    const e = await open(browser, base + '?demo'), q = e.page;
    await jobsFor(q, [[28500, 3]]); await q.waitForTimeout(3000);
    const b = await text(q, '[data-sf-week]');
    check(/Goal met/.test(b) && /Over by\s+\$1,500/.test(b), 'goal met: ' + b.replace(/\s+/g, ' '));
    await e.close(); await done(d);
  },
  // Shelves: every supply and product once, what is low first, at the real count; taking one saves one.
  async supply(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await goRoom(p, 'supply');
    const s = await p.evaluate(() => {
      const sup = window.hqSupplyData.list(), low = sup.filter(x => x.threshold > 0 && x.qty <= x.threshold).length, F = window.hqProducts.fn, pr = F.active();
      return { want: sup.length + pr.length, low: low + pr.filter(x => F.shopLow(x)).length, tags: document.querySelectorAll('.sf-tag').length, order: document.querySelectorAll('[data-sf-order]').length,
        bad: [...document.querySelectorAll('.sf-tag')].slice(0, low + pr.filter(x => F.shopLow(x)).length).filter(t => !t.querySelector('.is-bad')).length, imgs: [...document.querySelectorAll('.sf-over')].map(i => i.naturalWidth) };
    });
    check(s.tags === Math.min(s.want, 16) && s.order === s.low && !s.bad, JSON.stringify(s));
    check(s.imgs.length > 0 && s.imgs.every(w => w > 0), 'a supply has no picture: ' + s.imgs);
    await shot(p, 'supply');
    const key = await p.evaluate(() => window.hqSupplyData.list().find(x => x.qty > 3 && x.unit !== 'gal').key), qty = () => p.evaluate(k => window.hqSupplyData.find(k).qty, key), was = await qty();
    await p.locator('[data-sf-supply="' + key + '"]').click(); await p.waitForTimeout(400); await shot(p, 'supply-item');
    await p.locator('[data-sf-take]').click(); await p.waitForTimeout(900);
    check(await qty() === was - 1, 'Took 1 went from ' + was + ' to ' + await qty());
    await p.locator('[data-sf-put]').click(); await p.waitForTimeout(900);
    check(await qty() === was, 'Put 1 back left ' + await qty());
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    check(await p.locator('[data-sf-paper]').count() === 0 && await p.evaluate(() => document.activeElement.getAttribute('data-sf-supply')) === key, 'Escape did not close the sheet and return the focus');
    await p.locator('[data-sf-order]').first().click(); await p.waitForTimeout(300);
    check(await p.locator('[data-sf-paper] li').count() === s.low, 'the reorder list is not the low items'); await shot(p, 'supply-order');
    await done(d);
  },
  // Garage: the Trucks page's own status on each sign, each sign centered over its truck, buttons that land right.
  async garage(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await goRoom(p, 'garage');
    const s = await p.evaluate(() => { const mid = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
      return { fleet: window.HQField.trucks([]).map(t => t.name), signs: [...document.querySelectorAll('[data-sf-truck]')].map(e => e.getAttribute('data-sf-truck')), off: [...document.querySelectorAll('[data-sf-truck]')].map(e => Math.abs(mid(e) - mid(document.querySelector('[data-sf-bay="' + e.getAttribute('data-sf-truck') + '"]')))) }; });
    check(s.signs.join() === s.fleet.slice(0, 6).join() && s.off.every(x => x < 1.5), JSON.stringify(s));
    await shot(p, 'garage');
    if (s.fleet.length > 6) { await p.locator('.sf-pager button').last().click(); await p.waitForTimeout(400); check(await p.locator('[data-sf-truck]').count() === s.fleet.length - 6, 'page 2 of the bays'); await shot(p, 'garage-2'); await p.locator('.sf-pager button').first().click(); }
    for (const k of ['repair', 'see']) {
      await p.locator('[data-sf-act="' + k + '"]').first().click(); await p.waitForTimeout(1500);
      check(await page(p) === 'truckinspect' && await p.locator('.rk-layer').count() > 0, k + ' did not open the inspection, on ' + await page(p));
      await p.keyboard.press('Escape'); await p.evaluate(() => window.goTo('home')); await p.waitForTimeout(700);
      check(await room(p) === 'garage', 'coming back Home left the garage');
    }
    await p.locator('[data-sf-bay="Truck 3"]').click(); await p.waitForTimeout(1500);
    check(await page(p) === 'truckinspect', 'a truck did not open Trucks'); await shot(p, 'garage-truck');
    await done(d);
  },
  async lockers(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await goRoom(p, 'lockers');
    const n = await p.evaluate(() => window.hqProfiles.rows().filter(x => x && x.name && !x.inactive).length);
    check(await p.locator('[data-sf-locker]').count() === Math.min(8, n), 'lockers');
    await p.locator('[data-sf-lk]').nth(1).click(); await p.locator('[data-sf-lk]').nth(2).click(); await p.waitForTimeout(600);
    check(/Truck|No truck/.test(await p.locator('[data-sf-locker]').nth(2).innerText()), 'an open locker does not name the truck'); await shot(p, 'lockers');
    const who = await p.evaluate(() => document.querySelectorAll('[data-sf-lk]')[2].getAttribute('aria-label').replace(/^Close (.*)’s locker.*/, '$1'));
    await p.locator('.sf-lk-more').nth(1).click(); await p.waitForTimeout(1500);
    check(await page(p) === 'profiles' && await p.locator('.rpf-search input').inputValue() === who, 'See card did not land on ' + who); await shot(p, 'lockers-card');
    await done(d);
  },
  // Break Room: the Leaderboard's own totals, sorting, one person, notes and days off.
  async breakroom(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await goRoom(p, 'breakroom');
    await p.locator('[data-sf-period="month"]').click(); await p.waitForTimeout(1500);
    const s = await p.evaluate(async () => { const r = window.hqPointRange('month', 0), l = (await window.hqPoints(r.from, r.to)).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
      return { want: l.map(x => x.total), got: [...document.querySelectorAll('[data-sf-who]')].map(e => +e.lastElementChild.textContent.replace(/,/g, '')), pod: [...document.querySelectorAll('.sf-pod strong')].map(e => +e.textContent.replace(/,/g, '')) }; });
    check(s.got.join() === s.want.join() && s.pod.slice().sort((a, b) => b - a).join() === s.want.slice(0, 3).join(), JSON.stringify(s));
    await shot(p, 'breakroom');
    const rows = await p.evaluate(() => [...document.querySelectorAll('[data-sf-who]')].map(e => [...e.children].slice(-5).map(x => +x.textContent.replace(/,/g, ''))));
    check(rows.length && rows.every(r => r[0] + r[1] + r[2] + r[3] === r[4]), 'a row does not add up: ' + JSON.stringify(rows));
    await p.locator('[data-sf-by="1"]').click(); await p.waitForTimeout(200);
    const five = await p.evaluate(() => [...document.querySelectorAll('[data-sf-who]')].map(e => +e.children[4].textContent.replace(/,/g, '')));
    check(five.every((v, i) => !i || v <= five[i - 1]), 'not ranked by 5-star: ' + five);
    await p.locator('[data-sf-pod="1"]').click(); await p.waitForTimeout(300);
    const one = await p.evaluate(() => { const o = document.querySelector('[data-sf-one]'); return { sum: [...o.querySelectorAll('dd')].reduce((a, e) => a + +e.textContent.replace(/,/g, ''), 0), t: +o.querySelector('.sf-one-h b').textContent.replace(/,/g, '') }; });
    check(one.sum === one.t && one.t === s.want[0], 'one person: ' + JSON.stringify(one)); await shot(p, 'breakroom-one');
    await p.locator('[data-sf-all]').click();
    await p.locator('[data-sf-note]').first().click(); await p.waitForTimeout(400); await shot(p, 'breakroom-note');
    check(await p.locator('[data-sf-paper]').count() === 1, 'the note did not open');
    if (await p.locator('[data-sf-nudge]').count()) { await p.locator('[data-sf-nudge]').click(); await p.waitForTimeout(700); check(/Reminder sent/.test(await text(p, '[data-sf-paper]')) || await p.locator('.hh-snack, [class*=snack]').count() > 0, 'Remind them said nothing'); }
    await p.keyboard.press('Escape');
    const day = p.locator('[data-sf-day]:enabled').first(); if (await day.count()) { await day.click(); await p.waitForTimeout(300); check(await p.locator('[data-sf-paper] li, .sf-paper-sub').count() > 0, 'the day did not open'); }
    await done(d);
  },
  async sales(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await goRoom(p, 'sales');
    const n = await p.locator('[data-sf-quote]').count();
    check(n > 0 && n === +(await p.locator('[data-sf-quotes]').getAttribute('data-sf-quotes')), n + ' quotes'); await shot(p, 'sales');
    await p.locator('[data-sf-galaxy]').click(); await p.waitForTimeout(1500);
    check(await page(p) === 'galaxy', 'the galaxy screen opened ' + await page(p));
    await done(d);
  },
  // Nothing entered yet: bare shelves, empty bays and open spots that say so. Never a made-up item or figure.
  async empty(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => {
      window.hqSupplyData.list = () => []; window.hqProducts.fn.active = () => []; const t = window.HQField.trucks; window.HQField.trucks = i => t(i).slice(0, 2);
      window.hqPoints = () => Promise.resolve([]); window.annItems.length = 0; window.annRender(); window.assetRenderAll();
      document.dispatchEvent(new CustomEvent('hq:trucks-changed')); document.dispatchEvent(new CustomEvent('hq:points-changed')); document.dispatchEvent(new CustomEvent('hq:products-changed'));
    });
    await p.waitForTimeout(2500);
    check(/Empty shelves/.test(await text(p, '[data-sf-sign="supply"]')), 'the supply sign: ' + await text(p, '[data-sf-sign="supply"]'));
    await goRoom(p, 'supply'); check(await p.locator('.sf-tag, .sf-over').count() === 0 && await p.locator('.sf-bare').count() === 1, 'empty shelves'); await shot(p, 'empty-supply');
    await goRoom(p, 'garage'); check(await p.locator('[data-sf-truck]').count() === 2 && await p.locator('.sf-over').count() === 1, 'two trucks'); await shot(p, 'empty-garage');
    await goRoom(p, 'breakroom'); check(await p.locator('.sf-pod small').count() === 3 && await p.locator('[data-sf-who], [data-sf-note]').count() === 0, 'empty break room'); await shot(p, 'empty-breakroom');
    await done(d);
  },
  // A tech gets the shop on a computer, without sales or money. A phone gets today's Home and none of the pictures.
  async tech_and_phone(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    check(await p.locator('[data-rh-opt="sales"], [data-sf-door="sales"]').count() === 0 && /Managers/.test(await text(p, '[data-sf-sign="sales"]')), 'a tech can walk into Sales');
    for (const r of ROOMS.slice(0, 6)) { await goRoom(p, r); check(!/\$/.test(await text(p, '.sf')), 'dollars in ' + r); }
    await goRoom(p, 'supply'); check(await p.locator('[data-sf-order]').count() === 0, 'a tech has Order buttons'); await shot(p, 'tech-supply');
    await done(d);
    const got = [], ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), q = await ctx.newPage();
    q.on('request', r => { if (/Shop-|\.webp/.test(r.url())) got.push(r.url()); });
    await q.goto(base + '?demo'); await q.waitForTimeout(4500);
    check(await q.locator('.sf, .rh-cards-h').count() === 0 && !got.some(u => /Shop-|out[DER]|off[DER]/.test(u)), 'the shop loaded on a phone: ' + got);
    await ctx.close();
  },
  // Every sign holds its words from the narrowest computer window to a wide monitor.
  async fits(browser, base) {
    for (const [w, h] of [[1185, 760], [1440, 900], [1920, 1080], [2560, 1300]]) {
      const d = await open(browser, base + '?demo', { viewport: { width: w, height: h } }), p = d.page;
      for (const r of ROOMS) { await goRoom(p, r); const s = await spills(p), side = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); check(!s.length && !side, w + ' ' + r + ': ' + (side ? 'page scrolls sideways ' : '') + s.join(' | ')); await shot(p, 'w' + w + '-' + r); }
      await d.close();
    }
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 14).join(' ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
