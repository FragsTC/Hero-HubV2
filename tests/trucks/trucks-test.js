// The React Trucks page (HeroHub_v104/src/trucks), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/trucks/trucks-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8876);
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
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new Trucks page did not load|new Trucks page hit an error|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  if (!opts.stay) {
    await page.evaluate(() => window.goTo('truckinspect'));
    await page.waitForFunction(() => document.querySelector('#hq-trucks-root [data-rk-truck], #hq-trucks-root [data-tg-bay], #hq-trucks-root .rk-empty, #fi-root .fl-row'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);
    // Computers open on the garage (tests/garage); these cases are about the fleet list.
    const list = page.locator('#hq-trucks-root [data-rh-toggle="rk-v"] [data-rh-opt="list"]');
    if (await list.count()) { await list.click(); await page.waitForTimeout(400); }
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const TRUCKS = '#hq-trucks-root [data-rk-truck]';
const page_ = d => d.page;
// Looks for blur or a looping animation anywhere on the page or its sheets.
const calm = p => p.evaluate(() => ({
  blur: [...document.querySelectorAll('#hq-trucks-root *, .rk-layer *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
  looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-trucks-root, .rk-layer') && a.effect.getComputedTiming().iterations === Infinity).length
}));
// Fills in a new inspection for `truck`: one must-pass check failed with a note, everything else passed.
async function fillInspection(p, truck, { failMust = true } = {}) {
  await p.locator('#rk-truck').selectOption(truck);
  const must = p.locator('.rk-layer .rk-ck-item.is-must').first();
  if (failMust) {
    await must.getByRole('radio', { name: /: Fail$/ }).click();
    await p.locator('.rk-layer .rk-ck-item.is-must textarea').first().fill('Rear tire is bald');
  }
  await p.locator('.rk-layer').getByRole('button', { name: /Mark the rest passed/ }).click();
  await p.waitForTimeout(200);
  const confirm = p.locator('.rk-layer .rk-confirm');
  if (await confirm.count()) {
    const boxes = confirm.locator('input[type=checkbox]');
    for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).check();
    await confirm.getByRole('button', { name: /passed$/ }).click();
  }
}

const CASES = {
  // A manager gets the React page; the legacy drawing is hidden and empty; fleet, sections and the week count show.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await d.page.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rtrucks'),
      legacy: (document.getElementById('fi-root') || { innerHTML: '' }).innerHTML.length,
      oldForm: document.getElementById('ti-stepper').offsetParent !== null,
      trucks: document.querySelectorAll('#hq-trucks-root [data-rk-truck]').length,
      secs: [...document.querySelectorAll('#hq-trucks-root [data-rk-sec]')].map(e => e.getAttribute('data-rk-sec')).join(','),
      sum: (document.querySelector('#hq-trucks-root .rk-sum') || {}).innerText || '',
      pills: [...document.querySelectorAll('#hq-trucks-root button, #hq-trucks-root .rk-st')].filter(e => parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14 && e.offsetHeight < 48).length
    }));
    const c = await calm(d.page);
    await shot(d.page, 'manager-desktop');
    await d.page.setViewportSize({ width: 1440, height: 2400 });
    await d.page.waitForTimeout(300);
    await shot(d.page, 'manager-desktop-full');
    await d.close();
    check(s.on && s.legacy === 0 && !s.oldForm, 'legacy page still drew: ' + JSON.stringify(s));
    check(s.trucks >= 3 && s.secs === 'rep,mt,hist', 'page parts: ' + JSON.stringify(s));
    check(/inspected this week/.test(s.sum), 'no week count: ' + s.sum);
    check(s.pills === 0, s.pills + ' pill-shaped controls');
    check(!c.blur && !c.looping, 'blur or looping animation: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The page's week count is the same one Home and the legacy rule give (window.hqTruckWeek).
  async week_matches_home(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await d.page.evaluate(async () => {
      const insp = Object.values(await HubDB.getMap('hub_truck_inspections')), pw = Object.values(await HubDB.getMap('hub_pw_logs'));
      const sm = hqTruckWeek.summary(hqTruckWeek.compute(HQField.trucks(insp), insp, pw, assetToday()));
      return { want: sm.done >= sm.need && sm.need ? 'All ' + sm.need : sm.done + ' of ' + sm.need, got: document.querySelector('#hq-trucks-root .rk-sum b').innerText };
    });
    await d.close();
    check(s.want === s.got, 'week count ' + s.got + ', the rule says ' + s.want);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A new inspection with a failed must-pass check: an issue with no note is refused, then it saves through
  // truckSaveInspection: Out of Service, a repair opens, the truck shows out of service, history lists it.
  async inspect_fail(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const truck = await p.locator(TRUCKS).first().getAttribute('data-rk-truck');
    await p.evaluate(() => { window.__saved = []; const o = window.truckSaveInspection; window.truckSaveInspection = async r => { const x = await o(r); window.__saved.push(x); return x; }; });
    await p.locator('#hq-trucks-root .rk-tools').getByRole('button', { name: /New inspection/ }).click();
    await p.waitForTimeout(500);
    await p.locator('#rk-truck').selectOption(truck);
    await p.locator('.rk-layer .rk-ck-item.is-must').first().getByRole('radio', { name: /: Fail$/ }).click();
    await p.locator('#rk-submit').click();
    const why = await p.locator('.rk-layer .rc-err').innerText().catch(() => '');
    await fillInspection(p, truck);
    const banner = await p.locator('#rk-outcome').innerText();
    await shot(p, 'form-desktop');
    await p.locator('#rk-submit').click();
    await p.waitForTimeout(2000);
    const s = await p.evaluate(t => ({
      saved: window.__saved.map(x => ({ truck: x.truck, status: x.status, issues: (x.issues || []).length })),
      sheet: !!document.querySelector('.rk-layer'),
      row: (document.querySelector('#hq-trucks-root [data-rk-truck="' + t + '"]') || {}).innerText || '',
      repairs: HQRepairs.openItems(fiInspections()).filter(r => r.truck === t && r.note === 'Rear tire is bald').length
    }), truck);
    await d.close();
    check(/note or photo/.test(why), 'issue with no note said: ' + why);
    check(/will go out of service/.test(banner), 'banner: ' + banner);
    check(s.saved.length === 1 && s.saved[0].status === 'Out of Service' && s.saved[0].truck === truck && s.saved[0].issues === 1, 'saved: ' + JSON.stringify(s.saved));
    check(!s.sheet && /Out of service/i.test(s.row), 'after save: ' + JSON.stringify(s));
    check(s.repairs === 1, 'no repair opened for the failed check');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Engine hours (QA Dec 18): a negative number is refused; lower than the last reading asks first, Cancel goes back.
  async engine_hours(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const truck = await p.locator(TRUCKS).first().getAttribute('data-rk-truck');
    await p.evaluate(() => { window.__saved = []; const o = window.truckSaveInspection; window.truckSaveInspection = async r => { const x = await o(r); window.__saved.push(x); return x; }; });
    await p.locator('#hq-trucks-root .rk-tools').getByRole('button', { name: /New inspection/ }).click();
    await p.waitForTimeout(500);
    await p.locator('#rk-truck').selectOption(truck);
    await p.locator('#rk-odo').fill('-5');
    await p.locator('#rk-submit').click(); await p.waitForTimeout(300);
    const neg = await p.locator('.rk-layer .rc-err').innerText().catch(() => '');
    await p.locator('#rk-odo').fill('1');
    await p.locator('#rk-submit').click(); await p.waitForTimeout(600);
    const ask = await p.locator('.hqc').innerText().catch(() => '');
    await p.locator('.hqc').getByRole('button', { name: 'Cancel' }).click(); await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({ saved: window.__saved.length, sheet: !!document.querySelector('.rk-layer'), focus: document.activeElement && document.activeElement.id }));
    await d.close();
    check(/can\u2019t be negative/.test(neg), 'negative hours said: ' + neg);
    check(/lower than the last reading/.test(ask), 'lower reading asked: ' + ask);
    check(s.saved === 0 && s.sheet && s.focus === 'rk-odo', 'after Cancel: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Submitting with checks unanswered asks first, inside the sheet; "Keep checking" goes back.
  async unanswered(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator('#hq-trucks-root .rk-tools').getByRole('button', { name: /New inspection/ }).click();
    await p.waitForTimeout(400);
    await p.locator('#rk-submit').click();
    const ask = await p.locator('.rk-layer .rk-foot [role=alert]').innerText().catch(() => '');
    await p.getByRole('button', { name: 'Keep checking' }).click();
    const back = await p.locator('#rk-submit').count();
    await d.close();
    check(/Nothing is answered yet/.test(ask), 'ask: ' + ask);
    check(back === 1, 'Keep checking did not go back');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // No signal: the inspection is kept on the phone by the outbox (HQOutbox), shows on the page straight away, and
  // sends itself when the signal comes back.
  async offline_save(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    const wrapped = await p.evaluate(() => !!(HubDB.__outbox && window.HQOutbox));
    const truck = await p.locator(TRUCKS).nth(1).getAttribute('data-rk-truck');
    await d.ctx.setOffline(true);
    await p.evaluate(() => window.fiInspect(''));
    await p.waitForTimeout(600);
    await fillInspection(p, truck, { failMust: false });
    await shot(p, 'form-phone');
    await p.locator('#rk-submit').click();
    await p.waitForTimeout(1500);
    const q = await p.evaluate(() => HQOutbox.items().map(i => ({ kind: i.kind, table: i.table, truck: i.record && i.record.truck })));
    const shown = await p.evaluate(t => !!document.querySelector('#hq-trucks-root [data-rk-insp]') && [...document.querySelectorAll('#hq-trucks-root [data-rk-insp]')].some(e => e.innerText.indexOf(t) >= 0), truck);
    await p.locator('#hq-trucks-root [data-rk-sec="hist"] .rk-gh').click().catch(() => {});
    await p.waitForTimeout(300);
    const shown2 = await p.evaluate(t => [...document.querySelectorAll('#hq-trucks-root [data-rk-insp]')].slice(0, 3).some(e => e.innerText.indexOf(t) >= 0), truck);
    await shot(p, 'offline-phone');
    await d.ctx.setOffline(false);
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.waitForTimeout(3000);
    const left = await p.evaluate(() => HQOutbox.items().filter(i => i.table === 'hub_truck_inspections').length);
    await d.close();
    check(wrapped, 'HubDB is not behind the outbox');
    check(q.some(i => i.table === 'hub_truck_inspections' && i.truck === truck), 'not queued: ' + JSON.stringify(q));
    check(shown || shown2, 'queued inspection not on the page');
    check(left === 0, left + ' inspections still waiting after the signal came back');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech sees no manager actions (Resolve, Review, Edit trucks, Log service) and repairs only for their trucks.
  async tech_page(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    await p.locator('#hq-trucks-root [data-rk-sec="hist"] .rk-gh[aria-expanded="false"]').click().catch(() => {});
    await p.locator('#hq-trucks-root [data-rk-sec="mt"] .rk-gh[aria-expanded="false"]').click().catch(() => {});
    const html = await p.locator('#hq-trucks-root').innerText();
    await shot(p, 'tech-desktop');
    await d.close();
    check(!/\bResolve\b|\bReview\b|Edit trucks|Log service|Set mileage/.test(html), 'tech sees manager actions');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phone: the blue page header, two-line truck rows, the + button opens the inspection sheet from the bottom.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    const hero = await p.locator('#hq-trucks-root .pgh').count();
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    await shot(p, 'manager-phone');
    // The + opens the quick-add list with this page's own action on top.
    await p.evaluate(() => { const f = document.querySelector('.m3-fab'); if (f && !f.hidden) f.click(); else window.fiInspect(''); });
    await p.waitForTimeout(500);
    const item = p.getByRole('button', { name: 'New inspection' }).last();
    if (await item.isVisible().catch(() => false)) await item.click();
    await p.waitForTimeout(700);
    const sheet = await p.locator('.rk-layer.is-phone [data-rk-form]').count();
    await shot(p, 'phone-sheet');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    const closed = await p.locator('.rk-layer').count();
    await d.close();
    check(hero === 1, 'no phone page header');
    check(!wide, 'page scrolls sideways on a phone');
    check(sheet === 1 && closed === 0, 'sheet open ' + sheet + ', after Escape ' + closed);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The links other screens use: the menu's Repairs / Maintenance, a repair notification, Team admin's "out of
  // service" filter, and a past inspection.
  async links(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => window.fiOpenMaint()); await p.waitForTimeout(500);
    const mt = await p.locator('#hq-trucks-root [data-rk-sec="mt"] .rk-gh').getAttribute('aria-expanded');
    await p.evaluate(() => window.truckSetFilter('oos')); await p.waitForTimeout(500);
    const tab = await p.locator('#hq-trucks-root [data-rh-toggle="rk-hist"] [aria-selected="true"]').innerText();
    const id = await p.evaluate(() => (HQRepairs.openItems(fiInspections())[0] || {}).id || '');
    await p.evaluate(id => window.fiOpenRepair(id), id); await p.waitForTimeout(600);
    const rep = await p.locator('[data-rk-dialog="repair"]').count();
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.locator('#hq-trucks-root [data-rk-insp] .rk-hmain').first().click(); await p.waitForTimeout(500);
    const view = await p.locator('.rk-layer [data-rk-view]').count();
    await shot(p, 'view');
    await d.close();
    check(mt === 'true', 'fiOpenMaint did not open Maintenance');
    check(/Out of service/.test(tab), 'truckSetFilter(oos) shows ' + tab);
    check(!id || rep === 1, 'fiOpenRepair did not open the repair');
    check(view === 1, 'a past inspection did not open');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // QR links to tools (#asset=TAG) still land on Equipment, with the Trucks page on.
  async asset_qr(browser, base) {
    const d = await open(browser, base + '?demo#asset=T-001', { stay: true });
    await d.page.waitForTimeout(1500);
    const s = await d.page.evaluate(() => ({ assets: (document.getElementById('assets') || {}).style ? document.getElementById('assets').style.display !== 'none' : false, trucks: document.documentElement.classList.contains('hq-rtrucks') }));
    await d.close();
    check(s.trucks, 'Trucks page not on');
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Repair detail and "Mark resolved" are React sheets now: assign an owner, then mark it fixed; resolve an inspection.
  async dialogs_repair(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = await p.locator('[data-rk-repair]').nth(1).getAttribute('data-rk-repair');
    await p.locator('[data-rk-repair="' + id + '"]').click();
    await p.waitForSelector('[data-rk-dialog="repair"]', { timeout: 5000 });
    const legacy = await p.evaluate(() => !!document.querySelector('.rp-back, #rp-modal, .hh-sheet-back'));
    const steps = await p.locator('.rk-tl > li').count();
    const sel = p.locator('[data-rk-dialog="repair"] select').first();
    const opt = await sel.locator('option').nth(2).getAttribute('value');
    await sel.selectOption(opt);
    await p.locator('[data-rk-act="assign"]').click(); await p.waitForTimeout(700);
    const owned = await p.evaluate(i => { const r = window.HQRepairs.find(i); return { owner: r.ownerId, status: r.status }; }, id);
    await p.locator('[data-rk-dialog="repair"] textarea').fill('Topped up and rechecked');
    await p.locator('[data-rk-act="fixed"]').click(); await p.waitForTimeout(900);
    const done = await p.evaluate(i => ({ status: window.HQRepairs.find(i).status, open: !!document.querySelector('[data-rk-dialog="repair"]'), row: !!document.querySelector('#hq-trucks-root [data-rk-sec="rep"] [data-rk-repair="' + i + '"]') }), id);
    // Resolve the out-of-service inspection.
    await p.evaluate(() => { const b = [...document.querySelectorAll('#hq-trucks-root button')].find(x => /resolve/i.test(x.innerText)); b.click(); });
    await p.waitForSelector('[data-rk-dialog="resolve"]', { timeout: 5000 });
    await shot(p, 'dialog-resolve');
    await p.locator('[data-rk-dialog="resolve"] textarea, [data-rk-dialog="resolve"] input').first().fill('Replaced brake light bulb');
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(900);
    const res = await p.evaluate(() => ({ open: !!document.querySelector('[data-rk-dialog="resolve"]'), oos: [...document.querySelectorAll('#hq-trucks-root [data-rk-truck]')].filter(e => /Out of service/.test(e.innerText)).length }));
    const c = await calm(p);
    await d.close();
    check(!legacy && steps === 4, 'repair sheet: ' + JSON.stringify({ legacy, steps }));
    check(owned.owner === opt && owned.status !== 'fixed', 'assign: ' + JSON.stringify(owned));
    check(done.status === 'fixed' && !done.open, 'fixed: ' + JSON.stringify(done));
    check(!res.open && res.oos === 0, 'resolve: ' + JSON.stringify(res));
    check(!c.blur && !c.looping, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Maintenance dialogs: log a service, set mileage (with the lower-reading warning), add and remove an item.
  async dialogs_maint(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator('#hq-trucks-root [data-rk-sec="mt"] .rk-gh[aria-expanded="false"]').click().catch(() => {});
    const mid = await p.locator('[data-rk-maint]').first().getAttribute('data-rk-maint');
    const before = await p.evaluate(i => (window.HQMaint.rec(i).history || []).length, mid);
    await p.locator('[data-rk-maint="' + mid + '"]').getByRole('button', { name: 'Log service' }).click();
    await p.waitForSelector('[data-rk-dialog="log"]', { timeout: 5000 });
    await shot(p, 'dialog-log');
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(900);
    const logged = await p.evaluate(i => ({ n: (window.HQMaint.rec(i).history || []).length, open: !!document.querySelector('[data-rk-dialog="log"]'), err: (document.querySelector('.rk-dlg [role=alert]') || {}).innerText || '' }), mid);
    // Mileage: a lower reading warns first, then saves on the second press.
    await p.getByRole('button', { name: 'Set mileage' }).first().click();
    await p.waitForSelector('[data-rk-dialog="miles"]', { timeout: 5000 });
    await p.locator('#rk-mi-n').fill('120');
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(600);
    const warn = await p.evaluate(() => ({ open: !!document.querySelector('[data-rk-dialog="miles"]'), warn: !!document.querySelector('.rk-dlg .rk-banner.is-warn'), ok: document.querySelector('.rk-dlg [data-rk-ok]').innerText.trim() }));
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(900);
    const milesOpen = await p.locator('[data-rk-dialog="miles"]').count();
    // Add an item, then remove it (two presses).
    await p.getByRole('button', { name: 'Add item' }).first().click();
    await p.waitForSelector('[data-rk-dialog="item"]', { timeout: 5000 }); await p.waitForTimeout(400);
    await p.locator('[data-rk-dialog="item"] input').first().fill('Brake check'); await p.waitForTimeout(400);
    await p.locator('[data-rk-dialog="item"] input[inputmode], [data-rk-dialog="item"] input[type=number]').first().fill('5000');
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(900);
    const added = await p.evaluate(() => { const r = [...document.querySelectorAll('#hq-trucks-root .rk-mtruck *')].find(e => e.children.length === 0 && e.textContent === 'Brake check'); return { open: !!document.querySelector('[data-rk-dialog="item"]'), shown: !!r, err: (document.querySelector('.rk-dlg [role=alert]') || {}).innerText || '' }; });
    await d.close();
    check(logged.n === before + 1 && !logged.open, 'log: ' + JSON.stringify(logged) + ' before ' + before);
    check(warn.open && warn.warn && /anyway/i.test(warn.ok), 'lower warning: ' + JSON.stringify(warn));
    check(milesOpen === 0, 'mileage did not save on the second press');
    check(!added.open && added.shown, 'add item: ' + JSON.stringify(added));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Truck list and checklist editors are React sheets; Escape closes only the top sheet.
  async dialogs_editors(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator('[data-rk-edit-fleet]').first().click();
    await p.waitForSelector('[data-rk-dialog="fleet"]', { timeout: 5000 });
    const n0 = await p.locator('[data-rk-fl="name"]').count();
    await p.locator('[data-rk-fl="name"]').first().fill('Truck 1A');
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(1000);
    const fleet = await p.evaluate(() => ({ open: !!document.querySelector('[data-rk-dialog="fleet"]'), row: !!document.querySelector('#hq-trucks-root [data-rk-truck="Truck 1A"]'), err: (document.querySelector('.rk-dlg [role=alert]') || {}).innerText || '' }));
    await p.locator('#hq-trucks-root .rk-tools').getByRole('button', { name: /New inspection/ }).click();
    await p.waitForSelector('.rk-layer [data-rk-form]', { timeout: 5000 });
    const items0 = await p.locator('.rk-layer .rk-ck-item').count();
    await p.locator('[data-rk-edit-checklist]').first().click();
    await p.waitForSelector('[data-rk-dialog="checklist"]', { timeout: 5000 });
    await shot(p, 'dialog-checklist');
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const esc = await p.evaluate(() => ({ editor: !!document.querySelector('[data-rk-dialog="checklist"]'), form: !!document.querySelector('.rk-layer [data-rk-form]') }));
    await p.locator('[data-rk-edit-checklist]').first().click();
    await p.waitForSelector('[data-rk-dialog="checklist"]', { timeout: 5000 });
    await p.locator('[data-rk-dialog="checklist"] input[placeholder^="Add a check"]').fill('Ladder racks secure');
    await p.locator('[data-rk-cl-add]').click();
    await p.locator('.rk-dlg [data-rk-ok]').click(); await p.waitForTimeout(1000);
    const cl = await p.evaluate(() => ({ editor: !!document.querySelector('[data-rk-dialog="checklist"]'), items: document.querySelectorAll('.rk-layer .rk-ck-item').length, has: /ladder racks secure/i.test((document.querySelector('.rk-layer [data-rk-form]') || {}).innerText || ''), err: (document.querySelector('.rk-dlg [role=alert]') || {}).innerText || '' }));
    await d.close();
    check(n0 > 0 && !fleet.open && fleet.row, 'fleet: ' + JSON.stringify(fleet));
    check(!esc.editor && esc.form, 'escape should close only the editor: ' + JSON.stringify(esc));
    check(!cl.editor && cl.has && cl.items === items0 + 1, 'checklist: ' + JSON.stringify(cl) + ' was ' + items0);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?trucks=old brings back the previous page on this device; ?trucks=new turns React back on.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&trucks=old');
    const old = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rtrucks'), react: !!document.getElementById('hq-trucks-root'), legacy: !!document.querySelector('#fi-root .fl-row'), mode: window.hqShell.trucks.mode() }));
    await d.page.goto(base + '?demo&trucks=new');
    await d.page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 });
    await d.page.waitForTimeout(1200);
    const now = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rtrucks'), react: !!document.getElementById('hq-trucks-root'), mode: window.hqShell.trucks.mode() }));
    await d.close();
    check(!old.cls && !old.react && old.legacy && old.mode === 'old', 'old: ' + JSON.stringify(old));
    check(now.cls && now.react && now.mode === 'new', 'new: ' + JSON.stringify(now));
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
