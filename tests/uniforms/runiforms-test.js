// The React Uniforms page (HeroHub_v104/src/uniforms) on the built app in demo mode. js/uniforms.js,
// js/uniforms-admin.js and js/uniforms-admin-ops.js still load the data and do the saves; these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/uniforms/runiforms-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8881);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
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
const PHONE = { width: 390, height: 844 };
const ROOT = '#hq-uniforms-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Uniforms page did not load|React shell did not start|Hero HQ: uniforms /.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);
  if (opts.screen !== false) {
    await page.evaluate(() => window.goTo('uniforms'));
    await page.waitForFunction(() => document.querySelector('#hq-uniforms-root [data-uf-item], #hq-uniforms-root [data-uf-empty], #uni-root .uni-item'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
// Blur, a looping animation, a pill-shaped control or a bar anywhere on the page or its sheets.
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-uniforms-root *, .uf-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-uniforms-root, .uf-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => (e.tagName === 'BUTTON' || e.classList.contains('uf-st')) && !e.closest('.rh-halo') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-uniforms-root progress, #hq-uniforms-root [role="progressbar"], #hq-uniforms-root .uni-bal-bar').length
  };
});
const sheet = p => p.locator('.uf-layer .rc-sheet');
const sheetBtn = (p, name) => sheet(p).getByRole('button', { name, exact: true });
const card = (p, name) => p.locator(ROOT + ' [data-uf-item]').filter({ has: p.locator('h3', { hasText: new RegExp('^' + name + '$') }) });
const adminTab = (p, name) => p.locator(ROOT + ' [data-rh-toggle="uf-admin-tab"]').getByRole('tab', { name: new RegExp('^' + name) });
const cartLines = p => p.$$eval(ROOT + ' [data-uf-cart] [data-uf-line]', e => e.length);
const state = p => p.evaluate(() => { const u = window.hqUniforms; return { lines: u.cart.lines(), total: u.cart.total(), orders: u.state.orders.map(o => ({ id: o.id, status: o.status, total: Number(o.total), overage: Number(o.overage) })), bal: u.state.bal }; });
const confirmYes = async p => { await p.waitForSelector('.hq-dlg-ok', { timeout: 5000 }); await p.click('.hq-dlg-ok'); };
const clearCart = p => p.evaluate(() => window.hqUniforms.cart.clear());

const CASES = {
  // The admin gets the React page; the legacy drawing is empty; every shown item is a card; calm rules hold.
  async page_desktop(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await clearCart(p); await p.waitForTimeout(200);
    const s = await p.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-runiforms'),
      legacy: document.getElementById('uni-root').innerHTML.length + document.getElementById('uni-admin-root').innerHTML.length,
      cards: document.querySelectorAll('#hq-uniforms-root [data-uf-item]').length, want: window.hqUniforms.state.items.length,
      bal: (document.querySelector('#hq-uniforms-root [data-uf-bal]') || { innerText: '' }).innerText.replace(/\s+/g, ' '),
      tabs: document.querySelectorAll('#hq-uniforms-root [data-rh-toggle="uf-cat"] [role="tab"]').length,
      admin: !!document.querySelector('#hq-uniforms-root [data-uf-admin]'),
      orders: document.querySelectorAll('#hq-uniforms-root [data-uf-orders] [data-uf-order]').length, myOrders: window.hqUniforms.state.orders.length
    }));
    const c = await calm(p);
    await shot(p, 'desktop');
    await d.close();
    check(s.on && s.legacy === 0, 'legacy page still drew: ' + JSON.stringify(s));
    check(s.cards === s.want && s.cards > 0, 'cards ' + s.cards + ', data says ' + s.want);
    check(/left/.test(s.bal) && /used/.test(s.bal) && /Resets January 1/.test(s.bal), 'allotment line: ' + s.bal);
    check(s.tabs >= 4, 'category tabs: ' + s.tabs);
    check(s.admin, 'admin section missing for an admin');
    check(s.orders === s.myOrders, 'my orders rows ' + s.orders + ' vs ' + s.myOrders);
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    return d.errors;
  },
  // A category tab shows only that category's cards and is remembered.
  async category_tab(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator(ROOT + ' [data-rh-toggle="uf-cat"]').getByRole('tab', { name: 'Hoodies' }).click();
    await p.waitForTimeout(500);
    const names = await p.$$eval(ROOT + ' [data-uf-item] h3', e => e.map(x => x.textContent));
    const saved = await p.evaluate(() => localStorage.getItem('hh-uniform-tab'));
    await p.locator(ROOT + ' [data-rh-toggle="uf-cat"]').getByRole('tab', { name: 'All' }).click();
    await p.waitForTimeout(400);
    const all = await p.$$eval(ROOT + ' [data-uf-item]', e => e.length);
    await d.close();
    check(names.length === 2 && names.every(n => /Hoodie|Vest/.test(n)), 'hoodies tab: ' + names.join(', '));
    check(saved === 'hoodies', 'tab not saved: ' + saved);
    check(all === 9, 'all tab: ' + all);
    return d.errors;
  },
  // Add puts the line in the order with the picked size; the order panel, the total and the allotment line follow;
  // the quantity stepper and remove work; Add says "Added" for a moment.
  async cart(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await clearCart(p);
    const c = card(p, 'Crew Tee');
    await c.locator('[data-uf-seg^="sz-"] button', { hasText: /^XL$/ }).click();
    await c.locator('[data-uf-add]').click();
    await p.waitForTimeout(250);
    const added = await c.locator('[data-uf-add]').innerText();
    let s = await state(p);
    check(s.lines.length === 1 && s.lines[0].size === 'XL' && s.lines[0].qty === 1, 'line: ' + JSON.stringify(s.lines));
    check(/Added/.test(added), 'add button: ' + added);
    check(await cartLines(p) === 1, 'cart panel lines');
    await p.locator(ROOT + ' [data-uf-cart] [aria-label="One more"]').click();
    await p.waitForTimeout(300);
    s = await state(p);
    const tot = await p.locator(ROOT + ' [data-uf-cart] [data-uf-total]').innerText();
    const bal = await p.locator(ROOT + ' [data-uf-bal]').innerText();
    check(s.lines[0].qty === 2 && s.total === 36, 'qty/total: ' + JSON.stringify(s));
    check(/\$36\.00/.test(tot), 'total shown: ' + tot);
    check(/after this order/.test(bal), 'allotment does not follow the order: ' + bal);
    // A one-size item adds without a size.
    await card(p, 'Hero Cap').locator('[data-uf-add]').click();
    await p.waitForTimeout(300);
    check(await cartLines(p) === 2, 'two lines');
    await p.locator(ROOT + ' [data-uf-cart] [aria-label="Remove Crew Tee"]').click();
    await p.waitForTimeout(400);
    s = await state(p);
    check(s.lines.length === 1 && s.lines[0].size === '', 'after remove: ' + JSON.stringify(s.lines));
    await shot(p, 'cart');
    await clearCart(p);
    await d.close();
    return d.errors;
  },
  // Over the allotment: the review shows the payroll split, Place order waits for the authorization, the order goes
  // through, the cart empties and the order lands in My orders as pending. Cancel puts it to cancelled.
  async place_and_cancel(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await clearCart(p);
    const before = await state(p);
    await p.evaluate(() => { window.hqUniforms.cart.add(window.hqUniforms.state.items.find(i => i.name === 'Work Jacket').id, 'M', 5); });
    await p.waitForTimeout(200);
    await p.locator(ROOT + ' [data-uf-place] button').click();
    await sheet(p).waitFor({ timeout: 5000 });
    await p.waitForTimeout(400);
    const rv = await sheet(p).innerText();
    check(/payroll deduction/.test(rv) && /I authorize Window Hero to deduct \$/.test(rv), 'review: ' + rv);
    const dis = await p.locator('.uf-layer [data-uf-confirm] button').isDisabled();
    check(dis, 'Place order enabled before the authorization');
    await shot(p, 'review');
    await p.locator('.uf-layer label[for="uf-auth"]').click();
    await p.locator('.uf-layer [data-uf-confirm] button').click();
    await p.waitForFunction(() => !document.querySelector('.uf-layer .rc-sheet'), null, { timeout: 8000 });
    await p.waitForTimeout(800);
    let s = await state(p);
    check(!s.lines.length, 'cart not emptied');
    check(s.orders.length === before.orders.length + 1, 'no new order');
    const mine = s.orders.find(o => !before.orders.some(b => b.id === o.id));
    check(mine && mine.status === 'pending' && mine.total === 390 && mine.overage > 0, 'new order: ' + JSON.stringify(mine));
    const row = p.locator(ROOT + ' [data-uf-orders] [data-uf-order="' + mine.id + '"]');
    check(await row.count() === 1, 'order row missing');
    await row.getByRole('button', { name: /^Cancel order/ }).click();
    await confirmYes(p);
    await p.waitForTimeout(800);
    s = await state(p);
    check(s.orders.find(o => o.id === mine.id).status === 'cancelled', 'not cancelled');
    check(/Cancelled/.test(await row.innerText()), 'row does not say cancelled');
    await d.close();
    return d.errors;
  },
  // Phones: the hero ring, a bar once something is in the order, the order as a sheet, then the review.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    await clearCart(p); await p.waitForTimeout(200);
    const hero = await p.locator(ROOT + ' [data-uf-hero-left]').count();
    const bar0 = await p.locator(ROOT + ' [data-uf-bar]').count();
    const c = card(p, 'Crew Tee');
    await c.locator('[data-uf-seg^="sz-"] button', { hasText: /^L$/ }).click();
    await c.locator('[data-uf-add]').click();
    await p.waitForTimeout(500);
    const bar = (await p.locator(ROOT + ' [data-uf-bar]').innerText()).replace(/\s+/g, '');
    await p.locator(ROOT + ' [data-uf-bar]').click();
    await sheet(p).waitFor({ timeout: 5000 });
    const t = await sheet(p).innerText();
    await shot(p, 'phone-order');
    await p.locator('.uf-layer [data-uf-place] button').click();
    await p.waitForFunction(() => /Review your order/.test((document.querySelector('.uf-layer .rc-sheet') || { innerText: '' }).innerText), null, { timeout: 5000 });
    await p.waitForTimeout(300);
    await shot(p, 'phone-review');
    await sheetBtn(p, 'Back').click();
    await p.waitForTimeout(400);
    await clearCart(p);
    const c2 = await calm(p);
    await d.close();
    check(hero === 1, 'phone hero missing');
    check(bar0 === 0 && /Revieworder\(1\)/.test(bar), 'bar: ' + bar0 + ' / ' + bar);
    check(/Crew Tee/.test(t) && /Place order/.test(t), 'order sheet: ' + t);
    check(!c2.blur && !c2.looping && !c2.pills.length, 'calm on phone: ' + JSON.stringify(c2));
    return d.errors;
  },
  // Front / back: the photo toggle shows on items with a back image and switches the picture.
  async front_back(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = await p.evaluate(() => { const it = window.hqUniforms.state.items[0]; it.back_image_path = 'items/x/back.jpg'; window.hqUniforms.render(); return it.id; });
    await p.waitForTimeout(400);
    const c = p.locator(ROOT + ' [data-uf-item="' + id + '"]');
    const n = await c.locator('[data-uf-seg^="fb-"] button').count();
    await c.locator('[data-uf-seg^="fb-"] button', { hasText: 'Back' }).click();
    await p.waitForTimeout(300);
    const pressed = await c.locator('[data-uf-seg^="fb-"] button[aria-pressed="true"]').innerText();
    await d.close();
    check(n === 2 && pressed === 'Back', 'front/back toggle: ' + n + ' ' + pressed);
    return d.errors;
  },
  // Admin orders: mark ordered, then decline with a note in a sheet.
  async admin_orders(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await adminTab(p, 'Orders').click();
    await p.waitForSelector(ROOT + ' [data-uf-tab="orders"] [data-uf-op-order]', { timeout: 8000 });
    const first = p.locator(ROOT + ' [data-uf-tab="orders"] [data-uf-op-order]').first();
    const id = await first.getAttribute('data-uf-op-order');
    await first.getByRole('button', { name: /^Mark as ordered/ }).click();
    await p.waitForFunction(i => window.hqUniformOps.orders().list.find(o => String(o.id) === i).status === 'ordered', id, { timeout: 5000 });
    await p.waitForTimeout(600);
    const second = p.locator(ROOT + ' [data-uf-tab="orders"] [data-uf-op-order]').first();
    const id2 = await second.getAttribute('data-uf-op-order');
    check(id2 !== id, 'ordered row still listed under Pending');
    await second.getByRole('button', { name: /^Decline/ }).click();
    await sheet(p).waitFor();
    await p.fill('#uf-note', 'Out of stock in that size');
    await shot(p, 'decline');
    await p.locator('.uf-layer [data-uf-note-go] button').click();
    await p.waitForFunction(() => !document.querySelector('.uf-layer .rc-sheet'), null, { timeout: 5000 });
    const o2 = await p.evaluate(i => window.hqUniformOps.orders().list.find(o => String(o.id) === i), id2);
    await d.close();
    check(o2.status === 'declined' && o2.note === 'Out of stock in that size', 'declined: ' + JSON.stringify({ s: o2.status, n: o2.note }));
    return d.errors;
  },
  // Deductions: To deduct lists ordered/delivered overages; Mark deducted moves one to the history.
  async deductions(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await adminTab(p, 'Deductions').click();
    await p.waitForSelector(ROOT + ' [data-uf-group="todo"]', { timeout: 8000 });
    const rows = p.locator(ROOT + ' [data-uf-group="todo"] [data-uf-op-order]');
    const n = await rows.count();
    check(n > 0, 'nothing to deduct in demo');
    const id = await rows.first().getAttribute('data-uf-op-order');
    await rows.first().getByRole('button', { name: /^Mark .* deducted/ }).click();
    await sheet(p).waitFor();
    await p.locator('.uf-layer [data-uf-note-go] button').click();
    await p.waitForFunction(() => !document.querySelector('.uf-layer .rc-sheet'), null, { timeout: 5000 });
    await p.waitForTimeout(500);
    const n2 = await rows.count();
    const o = await p.evaluate(i => window.hqUniformOps.orders().list.find(x => String(x.id) === i), id);
    await p.locator(ROOT + ' [data-uf-group="done"] .uf-disc').click();
    await p.waitForTimeout(300);
    const hist = await p.locator(ROOT + ' [data-uf-group="done"] [data-uf-op-order="' + id + '"]').count();
    await shot(p, 'deductions');
    await d.close();
    check(n2 === n - 1 && o.deducted_at, 'not deducted: ' + n + ' -> ' + n2);
    check(hist === 1, 'not in the history');
    return d.errors;
  },
  // Catalog: add an item in the sheet (with a bad sizes value first), hide it, move it, delete it.
  async admin_catalog(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => { window.HubDB.upload = (b, path) => Promise.resolve(path); });
    await adminTab(p, 'Catalog').click();
    await p.waitForSelector(ROOT + ' [data-uf-tab="catalog"] [data-uf-admin-item]', { timeout: 8000 });
    const n0 = await p.locator(ROOT + ' [data-uf-admin-item]').count();
    await p.locator(ROOT + ' [data-uf-add-item] button').click();
    await sheet(p).waitFor();
    await p.waitForTimeout(450);   // the sheet moves focus to its heading once it has opened; typing before that lands in the wrong field
    await p.fill('#uf-f-name', 'Rain Shell');
    await p.fill('#uf-f-price', '60');
    await p.fill('#uf-f-sizes', 'S, M, :5');
    await sheetBtn(p, 'Add item').click();
    await p.waitForTimeout(300);
    const err = await p.locator('#uf-f-sizes-err').innerText().catch(() => '');
    check(/needs a name/.test(err), 'sizes error: ' + err);
    await p.fill('#uf-f-sizes', 'S, M, L, 2XL:65');
    await p.selectOption('#uf-f-category', 'Jackets');
    await shot(p, 'item-sheet');
    await sheetBtn(p, 'Add item').click();
    await p.waitForFunction(() => !document.querySelector('.uf-layer .rc-sheet'), null, { timeout: 5000 });
    await p.waitForTimeout(800);
    const it = await p.evaluate(() => window.hqUniformAdmin.catalog().items.find(i => i.name === 'Rain Shell'));
    check(it && Number(it.price) === 60 && it.category === 'Jackets' && it.sizes.length === 4 && it.sizes[3].price === 65, 'saved item: ' + JSON.stringify(it));
    check(await p.locator(ROOT + ' [data-uf-admin-item]').count() === n0 + 1, 'row not added');
    const staff = await card(p, 'Rain Shell').count();
    check(staff === 1, 'staff catalog does not show the new item');
    const row = p.locator(ROOT + ' [data-uf-admin-item="' + it.id + '"]');
    await row.getByRole('button', { name: 'Hide Rain Shell' }).click();
    await p.waitForTimeout(700);
    check(/Hidden/.test(await row.innerText()), 'not hidden');
    check(await card(p, 'Rain Shell').count() === 0, 'hidden item still in the staff catalog');
    await row.getByRole('button', { name: 'Move Rain Shell up' }).click();
    await p.waitForTimeout(700);
    const order = await p.evaluate(() => window.hqUniformAdmin.catalog().items.map(i => i.name));
    check(order.indexOf('Rain Shell') === order.length - 2, 'not moved up: ' + order.join(', '));
    // Edit: the sheet opens filled in.
    await row.getByRole('button', { name: 'Edit Rain Shell' }).click();
    await sheet(p).waitFor();
    const nm = await p.inputValue('#uf-f-name'), sz = await p.inputValue('#uf-f-sizes');
    await sheetBtn(p, 'Cancel').click();
    await p.waitForTimeout(300);
    check(nm === 'Rain Shell' && sz === 'S, M, L, 2XL:65', 'edit sheet: ' + nm + ' / ' + sz);
    await row.getByRole('button', { name: 'Delete Rain Shell' }).click();
    await confirmYes(p);
    await p.waitForTimeout(800);
    const gone = await p.evaluate(() => !window.hqUniformAdmin.catalog().items.some(i => i.name === 'Rain Shell'));
    await d.close();
    check(gone, 'not deleted');
    return d.errors;
  },
  // Categories: add one, rename one, save; the staff tabs follow.
  async categories(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await adminTab(p, 'Catalog').click();
    await p.waitForSelector(ROOT + ' [data-uf-tab="catalog"]');
    await p.locator(ROOT + ' [data-uf-tab="catalog"]').getByRole('button', { name: 'Categories' }).click();
    await sheet(p).waitFor();
    const rows0 = await p.locator('.uf-layer [data-uf-cat]').count();
    await p.fill('#uf-cat-new', 'Hats');
    await sheetBtn(p, 'Add category').click();
    await p.waitForTimeout(300);
    await p.fill('#uf-cat-new', 'hats');
    await sheetBtn(p, 'Add category').click();
    const dupe = await sheet(p).innerText();
    check(/already in the list/.test(dupe), 'duplicate not caught');
    await p.locator('.uf-layer [aria-label="Category 2 name"]').fill('Sweatshirts');
    await shot(p, 'categories');
    await sheetBtn(p, 'Save').click();
    await p.waitForFunction(() => !document.querySelector('.uf-layer .rc-sheet'), null, { timeout: 8000 });
    await p.waitForTimeout(900);
    const cats = await p.evaluate(() => window.hqUniformAdmin.categories);
    const hoodie = await p.evaluate(() => window.hqUniformAdmin.catalog().items.find(i => i.name === 'Pullover Hoodie').category);
    const tabs = await p.$$eval(ROOT + ' [data-rh-toggle="uf-cat"] [role="tab"]', e => e.map(x => x.textContent));
    await d.close();
    check(rows0 >= 4 && cats.length === rows0 + 1 && cats.includes('Hats') && cats[1] === 'Sweatshirts', 'saved list: ' + cats.join(', '));
    check(hoodie === 'Sweatshirts', 'items not renamed: ' + hoodie);
    check(tabs.some(t => /Sweatshirts/.test(t)), 'staff tabs: ' + tabs.join(', '));
    return d.errors;
  },
  // Allotments: a person's amount saves; the profile Edit link opens this tab on that person's row.
  async allotments(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await adminTab(p, 'Allotments').click();
    await p.waitForSelector(ROOT + ' [data-uf-staff]', { timeout: 8000 });
    const row = p.locator(ROOT + ' [data-uf-staff]').nth(1);
    const id = await row.getAttribute('data-uf-staff');
    await row.locator('input').nth(0).fill('abc');
    await row.getByRole('button', { name: /^Save allotment/ }).click();
    await p.waitForTimeout(300);
    const bad = await row.innerText();
    await row.locator('input').nth(0).fill('325');
    await row.getByRole('button', { name: /^Save allotment/ }).click();
    await p.waitForTimeout(800);
    const ok = await row.innerText();
    const rec = await p.evaluate(i => window.hqUniformOps.allotments().rows[i], id);
    // Default
    await p.fill('#uf-al-default', '300');
    await p.locator(ROOT + ' [data-uf-default]').getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(600);
    const def = await p.evaluate(() => window.hqUniformOps.allotments().def);
    // From a profile: switch tabs away, then ask for the row.
    await adminTab(p, 'Orders').click();
    await p.waitForTimeout(300);
    const other = await p.locator(ROOT + ' [data-uf-staff]').count();
    const target = await p.evaluate(() => window.hqUniformOps.allotments().staff[3].user_id);
    await p.evaluate(t => window.hqUniformEditAllotment(t), target);
    await p.waitForTimeout(900);
    const focused = await p.evaluate(() => { const r = document.activeElement && document.activeElement.closest('[data-uf-staff]'); return r && r.getAttribute('data-uf-staff'); });
    await shot(p, 'allotments');
    await d.close();
    check(/Enter an amount like/.test(bad), 'bad amount not caught: ' + bad);
    check(/Saved/.test(ok) && Number(rec.yearly) === 325, 'not saved: ' + JSON.stringify(rec));
    check(def === 300, 'default: ' + def);
    check(other === 0 && focused === target, 'edit link: ' + focused + ' vs ' + target);
    return d.errors;
  },
  // A tech sees the shop and their orders, no admin section.
  async tech(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    const s = await p.evaluate(() => ({ role: window.authUser.role, cards: document.querySelectorAll('#hq-uniforms-root [data-uf-item]').length, admin: !!document.querySelector('#hq-uniforms-root [data-uf-admin]') }));
    await shot(p, 'tech');
    await d.close();
    check(s.role !== 'admin' && s.cards > 0 && !s.admin, 'tech view: ' + JSON.stringify(s));
    return d.errors;
  },
  // Per device: ?uniforms=old brings the legacy page back (it draws); ?uniforms=new turns React back on.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&uniforms=old'), p = d.page;
    const old = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-runiforms'), legacy: document.querySelectorAll('#uni-root .uni-item').length, react: document.querySelectorAll('#hq-uniforms-root [data-uf-item]').length, mode: window.hqShell.uniforms.mode() }));
    await p.goto(base + '?demo&uniforms=new');
    await p.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 });
    await p.waitForTimeout(800);
    await p.evaluate(() => window.goTo('uniforms'));
    await p.waitForTimeout(1500);
    const neu = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-runiforms'), legacy: document.getElementById('uni-root').innerHTML.length, react: document.querySelectorAll('#hq-uniforms-root [data-uf-item]').length }));
    await d.close();
    check(!old.on && old.legacy > 0 && old.react === 0 && old.mode === 'old', 'old: ' + JSON.stringify(old));
    check(neu.on && neu.legacy === 0 && neu.react > 0, 'new: ' + JSON.stringify(neu));
    return d.errors;
  },
  // With motion on: adding, opening the review and switching tabs run without errors or looping animations.
  async motion(browser, base) {
    const d = await open(browser, base + '?demo', { motion: true }), p = d.page;
    await clearCart(p);
    await card(p, 'Hero Cap').locator('[data-uf-add]').click();
    await p.locator(ROOT + ' [data-rh-toggle="uf-cat"]').getByRole('tab', { name: 'Jackets' }).click();
    await adminTab(p, 'Catalog').click();
    await p.waitForTimeout(1600);
    const c = await calm(p);
    await clearCart(p);
    await d.close();
    check(!c.looping && !c.blur, 'motion: ' + JSON.stringify(c));
    return d.errors;
  }
};

(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('Build first: (cd HeroHub_v104 && npm run build)'); process.exit(1); }
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const want = (process.argv[2] || '').split(',').filter(Boolean), names = want.length ? want : Object.keys(CASES);
  let failed = 0;
  for (const n of names) {
    try {
      const errs = (await CASES[n](browser, base)) || [];
      if (errs.length) throw new Error('errors on the page: ' + errs.join(' | '));
      console.log('PASS ' + n);
    } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  console.log((names.length - failed) + ' of ' + names.length + ' passed');
  process.exit(failed ? 1 : 0);
})();
