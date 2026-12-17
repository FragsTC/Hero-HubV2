// The React My Day page (HeroHub_v104/src/myday), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/myday/rmyday-test.js [case,...]
// The legacy page's own tests (tests/myday/myday-test.js) still run on the unbuilt source.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8877);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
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
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 1000 };
// Signs in to demo mode, records every PW Hours / asset write, and (unless gate) skips the On-Time check-in.
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || DESK, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/My Day page did not load|My Day page hit an error|React shell did not start|Hero HQ: my day/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && window.foApi, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.evaluate(async ({ gate }) => {
    // New PW Hours rows are found by comparing with what was there (HubDB.getMap includes outbox saves).
    const w = window.__md = { assets: [], before: Object.keys(await HubDB.getMap('hub_pw_logs').catch(() => ({}))) };
    w.pw = async () => { const m = await HubDB.getMap('hub_pw_logs'); return Object.keys(m).filter(k => w.before.indexOf(k) < 0).map(k => m[k]).sort((a, b) => a.ts - b.ts); };
    if (typeof window.assetSaveEntry === 'function') { const a = window.assetSaveEntry; window.assetSaveEntry = function (e) { w.assets.push(JSON.parse(JSON.stringify(e))); return a.apply(this, arguments); }; }
    w.insp = Object.keys(await HubDB.getMap('hub_truck_inspections').catch(() => ({}))).length;
    if (!gate && window.hqOnTime) window.hqOnTime.ready = () => false;
  }, { gate: !!opts.gate });
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
const R = '#hq-myday-root';
async function openMyDay(p, mode) {
  await p.evaluate(m => window.foOpenMyDay(m), mode || null);
  await p.waitForFunction(() => { const e = document.querySelector('[data-myr-phase]'); return e && e.dataset.myrPhase !== 'loading'; }, null, { timeout: 10000 });
  await p.waitForTimeout(400);
}
const phase = p => p.$eval('[data-myr-phase]', e => e.dataset.myrPhase);
const stepName = p => p.$eval(R + ' .md-steps-h strong', e => e.textContent.trim());
const errText = p => p.$$eval(R + ' .myr-err', es => es.length ? es[es.length - 1].innerText.trim() : '').catch(() => '');
async function next(p) { await p.locator('#myr-next').click(); await p.waitForTimeout(350); }
// A truck nobody has out and that isn't in the shop (demo trucks are often all out by evening).
async function freeTruck(p) {
  return p.evaluate(() => { const a = window.foApi; return a.trucks().find(t => { const s = a.truckState(t); return !s.shop && !s.inUse; }) || ''; });
}
// Looks for blur, CSS transitions and looping animations on the page.
const calm = p => p.evaluate(() => {
  const els = [...document.querySelectorAll('#hq-myday-root *, .myr-ask *')];
  return {
    blur: els.filter(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)).map(e => e.className).slice(0, 3),
    css: els.filter(e => { const s = getComputedStyle(e); return (parseFloat(s.transitionDuration) > 0 && s.transitionProperty !== 'none') || s.animationName !== 'none'; }).map(e => e.className).slice(0, 3),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-myday-root') && a.effect.getComputedTiming().iterations === Infinity).length
  };
});

const CASES = {
  // The React page draws inside #myday; the legacy drawing is hidden and empty; four steps; nothing blurs or loops.
  async desktop_page(browser, base) {
    const d = await open(browser, base + '?demo');
    await openMyDay(d.page, 'start');
    const s = await d.page.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rmyday'),
      legacyShown: !!document.getElementById('fo-myday-root').offsetParent,
      legacySteps: document.querySelectorAll('#fo-myday-root .md-steps').length,
      steps: [...document.querySelectorAll('#hq-myday-root .md-seg li span')].map(e => e.textContent.trim()),
      rows: document.querySelectorAll('#hq-myday-root .tk-row').length,
      receipt: !!document.querySelector('#hq-myday-root .md-rc')
    }));
    const c = await calm(d.page);
    await shot(d.page, 'desk-truck');
    await d.close();
    check(s.on && !s.legacyShown && !s.legacySteps, 'legacy page still drew: ' + JSON.stringify(s));
    check(JSON.stringify(s.steps) === JSON.stringify(['Truck', 'Engine hours', 'Gear', 'Submit']), 'steps: ' + JSON.stringify(s.steps));
    check(s.rows >= 3 && s.receipt, 'trucks/receipt: ' + JSON.stringify(s));
    check(!c.blur.length && !c.css.length && !c.looping, 'not calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Next with nothing picked says so inline (no toast, no alert); a truck in the shop can't be picked.
  async desktop_checks(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    let dialogs = 0; p.on('dialog', x => { dialogs++; x.dismiss(); });
    await openMyDay(p, 'start');
    await p.locator(R + ' .tk-other').click();
    await next(p);
    const e1 = await errText(p);
    const shop = await p.evaluate(() => window.foApi.trucks().find(t => window.foApi.truckState(t).shop) || '');
    let e2 = '';
    if (shop) { await p.$eval(R + ' .tk-row[data-truck="' + shop + '"]', e => e.click()); await p.waitForTimeout(600); e2 = await errText(p); }
    await d.close();
    check(/vehicle’s name/.test(e1), 'other vehicle error: ' + e1);
    check(!shop || /in the shop/.test(e2), 'shop error: ' + e2);
    check(!dialogs, 'a browser dialog opened');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The whole Start my day on a laptop: truck, hours, one tool, submit. One PW Hours Start entry and one check-out.
  async desktop_start(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await openMyDay(p, 'start');
    const t = await freeTruck(p);
    check(t, 'no free truck in the demo');
    await p.locator(R + ' .tk-row[data-truck="' + t + '"]').click();
    await p.locator('#myr-miles').fill('48,210');
    await next(p);
    check(await stepName(p) === 'Engine hours', 'not on hours: ' + await stepName(p));
    const last = await p.evaluate(t => { const r = window.foApi.lastReading(t); return r ? r.value : 0; }, t);
    await p.locator('#myr-hours').fill(String((last + 2.5).toFixed(1)));
    const used = await p.$eval('#myr-used', e => e.innerText);
    await shot(p, 'desk-hours');
    await next(p);
    const tool = p.locator(R + ' .gr-row').first();
    const hasTool = await tool.count();
    if (hasTool) await tool.click();
    await next(p);
    check(await stepName(p) === 'Submit', 'not on submit');
    await p.locator('#myr-notes').fill('Test note');
    await shot(p, 'desk-review');
    await p.locator('#myr-submit').click();
    await p.waitForSelector(R + ' [data-myr-result]', { timeout: 8000 });
    await p.waitForTimeout(400);
    const w = await p.evaluate(async () => ({ pw: await window.__md.pw(), assets: window.__md.assets, insp: Object.keys(await HubDB.getMap('hub_truck_inspections')).length - window.__md.insp }));
    const res = await p.$eval(R + ' .fo-result', e => e.innerText);
    await shot(p, 'desk-done');
    await d.close();
    check(/since the last reading/.test(used), 'hours check line: ' + used);
    const pw = w.pw;
    check(pw.length === 1 && pw[0].type === 'Start' && pw[0].truck === t && Math.abs(pw[0].start - (last + 2.5)) < 0.01, 'pw: ' + JSON.stringify(pw));
    check(pw[0].mileage === 48210 && /Test note/.test(pw[0].notes), 'mileage/notes: ' + JSON.stringify(pw[0]));
    check(!w.insp, 'filed an inspection');
    check(!hasTool || w.assets.some(a => a.type === 'Check Out'), 'no check-out: ' + JSON.stringify(w.assets));
    check(/Start hours logged/.test(res) && /set for the day/.test(res), 'result: ' + res);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A reading 500+ hours over the last one asks first, in a React sheet; Cancel stays, the confirm button goes on.
  async ask_sheet(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    let dialogs = 0; p.on('dialog', x => { dialogs++; x.dismiss(); });
    await openMyDay(p, 'start');
    const t = await freeTruck(p);
    await p.locator(R + ' .tk-row[data-truck="' + t + '"]').click();
    await next(p);
    const last = await p.evaluate(t => { const r = window.foApi.lastReading(t); return r ? r.value : 0; }, t);
    await p.locator('#myr-hours').fill(String(Math.round(last + 900)));
    await next(p);
    const open1 = await p.locator('.myr-ask .myr-ask-box').count();
    await shot(p, 'ask-sheet');
    await p.locator('.myr-ask').getByRole('button', { name: 'Cancel' }).click();
    await p.waitForTimeout(400);
    const stay = await stepName(p);
    await next(p);
    await p.locator('.myr-ask').getByRole('button', { name: /it’s right/ }).click();
    await p.waitForTimeout(500);
    const after = await stepName(p);
    await d.close();
    check(open1 === 1, 'no sheet');
    check(stay === 'Engine hours' && after === 'Gear', 'steps: ' + stay + ' -> ' + after);
    check(!dialogs, 'a browser dialog opened');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech on a phone: start the day, then End my day picks today's truck, refuses a lower reading, and ends it.
  async phone_start_end(browser, base) {
    const d = await open(browser, base + '?demo=tech', { viewport: PHONE, mobile: true }), p = d.page;
    await openMyDay(p, 'start');
    const hero = await p.$eval(R + ' .pgh', e => e.innerText);
    await shot(p, 'phone-truck');
    const t = await freeTruck(p);
    check(t, 'no free truck');
    const vis = await p.locator(R + ' .myd-tr[data-truck="' + t + '"]').count();
    if (!vis) await p.locator(R + ' .myd-trshow').click();
    await p.locator(R + ' .myd-tr[data-truck="' + t + '"]').click();
    await next(p);
    await p.locator(R + ' button[aria-label="Half an hour more"]').click();
    await p.locator(R + ' button[aria-label="Half an hour more"]').click();
    const hrs = await p.$eval('#myr-hours', e => e.value);
    await shot(p, 'phone-hours');
    await next(p); await next(p);
    await shot(p, 'phone-review');
    await p.locator('#myr-submit').click();
    await p.waitForSelector(R + ' [data-myr-result]', { timeout: 8000 });
    await p.waitForTimeout(600);
    const clockTxt = await p.$eval(R + ' #md-hclk', e => e.textContent).catch(() => '');
    await shot(p, 'phone-started');
    // End my day.
    await openMyDay(p, 'end');
    const endTruck = await p.$eval(R + ' .myd-pick', e => e.textContent.trim());
    await next(p);
    await p.locator('#myr-hours').fill('1');
    await next(p);
    const low = await errText(p);
    await p.locator('#myr-hours').fill(String((parseFloat(hrs) + 6).toFixed(1)));
    await next(p);
    await shot(p, 'phone-gearcheck');
    await next(p);
    await p.locator('#myr-submit').click();
    await p.waitForSelector(R + ' [data-myr-result]', { timeout: 8000 });
    const w = await p.evaluate(() => window.__md.pw());
    await shot(p, 'phone-ended');
    await d.close();
    check(/My Day/.test(hero) && /Pick your truck/.test(hero), 'hero: ' + hero);
    check(/^\d+(\.\d)?$/.test(hrs) && parseFloat(hrs) > 0, 'stepper: ' + hrs);
    check(/^0:0\d:\d\d$/.test(clockTxt), 'clock: ' + clockTxt);
    check(endTruck === t, 'end truck ' + endTruck + ' vs ' + t);
    check(/lower than today’s start/.test(low), 'low reading: ' + low);
    check(w.length === 2 && w[0].type === 'Start' && w[1].type === 'End' && w[1].truck === t, 'pw: ' + JSON.stringify(w));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The On-Time check-in shows first for a field tech, in React; Check In, the result, Continue, then the steps
  // with today's result above them.
  async checkin_gate(browser, base) {
    const d = await open(browser, base + '?demo=tech', { viewport: PHONE, mobile: true, gate: true }), p = d.page;
    await p.evaluate(() => {
      const O = window.hqOnTime;
      O.ready = () => true; O.role = () => 'field'; O.testOn = () => false;
      O.today = async () => ({ data: { expected: true, start_time: '08:00', target: { type: 'office', label: 'Office' } }, error: null });
      O.readLocation = async () => ({ lat: 35.93, lng: -78.81, acc: 12 });
      O.checkIn = async () => ({ data: { state: 'saved', counted: { result: 'on_time', time_label: '7:52 AM', start_time: '08:00', target_label: 'Office', distance_m: 40 } }, error: null });
    });
    await openMyDay(p, 'start');
    const ph1 = await phase(p);
    await shot(p, 'checkin');
    await p.locator(R + ' [data-ot-checkin]').click();
    await p.waitForSelector(R + ' [data-ot-result]', { timeout: 5000 });
    await shot(p, 'checkin-result');
    await p.locator(R + ' [data-ot-continue]').click();
    await p.waitForTimeout(500);
    const ph2 = await phase(p), chip = await p.$eval(R + ' #ot-today-chip', e => e.innerText).catch(() => '');
    const legacy = await p.$eval('#fo-myday-root', e => e.innerText.length);
    await d.close();
    check(ph1 === 'checkin' && ph2 === 'steps', 'phases ' + ph1 + ' ' + ph2);
    check(/On Time/.test(chip), 'chip: ' + chip);
    check(legacy < 20, 'legacy gate drew');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?myday=old brings the previous page back on this device; ?myday=new returns to React.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&myday=old'), p = d.page;
    await p.evaluate(() => window.foOpenMyDay('start'));
    await p.waitForSelector('#fo-myday-root .md-steps', { timeout: 8000 }).catch(() => {});
    const s = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rmyday'), react: !!document.getElementById('hq-myday-root'), legacy: document.querySelectorAll('#fo-myday-root .md-steps').length, mode: window.hqShell.myday.mode() }));
    await p.goto(base + '?demo&myday=new');
    await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 });
    const back = await p.evaluate(() => window.hqShell.myday.mode());
    await d.close();
    check(!s.on && !s.react && s.legacy === 1 && s.mode === 'old', 'old: ' + JSON.stringify(s));
    check(back === 'new', 'new: ' + back);
  },
  // Christmas theme on, motion allowed: the page still draws, nothing loops, no blur.
  async christmas(browser, base) {
    const d = await open(browser, base + '?demo=tech&xmas=1', { viewport: PHONE, mobile: true, motion: true }), p = d.page;
    await openMyDay(p, 'start');
    await p.waitForTimeout(800);
    const season = await p.evaluate(() => document.documentElement.getAttribute('data-season'));
    const c = await calm(p);
    await shot(p, 'xmas-phone');
    await p.setViewportSize(DESK); await p.waitForTimeout(600);
    await shot(p, 'xmas-desk');
    await d.close();
    check(season === 'christmas', 'theme not on: ' + season);
    check(!c.blur.length && !c.css.length && !c.looping, 'not calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A manager files for someone else: the picker changes who the PW Hours entry is for.
  async manager_for_other(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await openMyDay(p, 'start');
    await p.waitForFunction(() => document.querySelectorAll('#myr-person option').length > 1, null, { timeout: 5000 });
    const other = await p.$eval('#myr-person', s => ({ v: s.options[1].value, n: s.options[1].textContent }));
    await p.selectOption('#myr-person', other.v);
    await p.waitForTimeout(300);
    const who = await p.$eval(R + ' .md-who strong', e => e.textContent);
    const t = await freeTruck(p);
    await p.locator(R + ' .tk-row[data-truck="' + t + '"]').click();
    await next(p);
    await p.locator('#myr-hours').fill('999.5');
    await next(p);
    if (await p.locator('.myr-ask .myr-ask-box').count()) { await p.locator('.myr-ask .rh-btn.is-primary').click(); await p.waitForTimeout(400); }
    await next(p);
    await p.locator('#myr-submit').click();
    await p.waitForSelector(R + ' [data-myr-result]', { timeout: 8000 });
    const pw = (await p.evaluate(() => window.__md.pw()))[0];
    await d.close();
    check(who.indexOf(other.n) === 0, 'who: ' + who + ' vs ' + other.n);
    check(pw && pw.employee === other.n && pw.staff_id === other.v, 'pw for: ' + JSON.stringify(pw));
    check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('No build: run npm run build in HeroHub_v104 first'); process.exit(2); }
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const pick = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (pick.length && pick.indexOf(name) < 0) continue;
    try { await fn(browser, base); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
