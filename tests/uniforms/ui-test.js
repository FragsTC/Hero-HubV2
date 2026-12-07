// Uniforms UI tests. Run from the repo root:  node tests/uniforms/ui-test.js <case>   (or "all")
// Needs the app served at BASE (default http://127.0.0.1:8791/, i.e. python3 -m http.server 8791 in HeroHub_v104).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8791/';

// VIEWPORT: run every case at a phone or desktop size with  node tests/uniforms/ui-test.js all phone|desktop
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1300, height: 900 } };
const DEFAULT_VIEWPORT = VIEWPORTS[process.argv[3]] || { width: 1366, height: 900 };

// Opens a page signed in as a stubbed user with the data layer faked. Returns { page, errors, close }.
// fixtures (all optional, plain data): tables: { hub_uniform_items: [...] | { error }, hub_uniform_orders: [...] | { error } },
// rpc: { name: { data, error, delay } | { seq: [response per call, last repeats] } }, profiles: [...] (window.empProfileData),
// savedCart: raw string put in localStorage 'hh-uniform-cart:u1' before sign-in.
// Every client.from(table) and client.rpc(name, args) call is recorded in window.__uniCalls.
async function signedInPage(browser, { role = 'field', viewport = DEFAULT_VIEWPORT, fixtures = null, init = null, block = [] } = {}) {
  const page = await browser.newPage({ viewport });
  // block: script paths to serve empty (e.g. to test the admin tab framework without the real ops tabs).
  for (const b of block) await page.route(new RegExp(b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  if (init) await page.addInitScript(init);   // runs before the app's scripts
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(BASE + '?t=' + Date.now());
  await page.waitForTimeout(600);
  await page.evaluate(({ role, fx }) => {
    try { localStorage.removeItem('hh-uniform-cart:u1'); if (fx && fx.savedCart !== undefined) localStorage.setItem('hh-uniform-cart:u1', fx.savedCart); } catch (e) {}
    window.__uniFx = fx || { tables: {}, rpc: {} };
    window.__uniCalls = [];
    window.__uniSubs = {};
    HubDB.getMap = async () => ({}); HubDB.list = async () => [];
    HubDB.subscribe = (t, cb) => { (window.__uniSubs[t] = window.__uniSubs[t] || []).push(cb); return () => {}; };
    HubDB.fileUrl = async () => '';
    HubDB.staffDirectory = async () => []; HubDB.staff = async () => [];
    HubDB.put = async (t, id, d) => d;
    const o = { select() { return o; }, in() { return o; }, eq() { return o; }, neq() { return o; }, order() { return o; }, limit() { return o; }, like() { return o; }, gte() { return o; }, gt() { return o; }, is() { return o; },
      maybeSingle: async () => ({ data: null }), then(r) { r({ data: [], error: null }); } };
    HubDB.client.from = (t) => {
      const rows = (window.__uniFx.tables || {})[t];
      if (!rows) return o;
      const failed = !Array.isArray(rows) && rows.error;
      const call = { kind: 'from', table: t, ops: [] };
      window.__uniCalls.push(call);
      const q = {};
      ['select', 'in', 'eq', 'neq', 'order', 'limit', 'like', 'gte', 'gt', 'is'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(a)); return q; }; });
      q.maybeSingle = async () => ({ data: rows[0] || null, error: null });
      // Writes (admin catalog): recorded, then applied to the fixture rows when the query is awaited.
      // fx.writeError: { message } makes every insert/update/delete fail.
      ['insert', 'update', 'upsert'].forEach(k => { q[k] = (v) => { call.write = k; call.values = JSON.parse(JSON.stringify(v)); call.ops.push([k, call.values]); return q; }; });
      q.delete = () => { call.write = 'delete'; call.ops.push(['delete']); return q; };
      q.then = (r) => {
        if (call.write) {
          if (window.__uniFx.writeError) return r({ data: null, error: window.__uniFx.writeError });
          // Rows match when every eq(column, value) filter matches (missing columns read as '').
          const eqs = call.ops.filter(o => o[0] === 'eq');
          const hit = (x) => eqs.length > 0 && eqs.every(o => (x[o[1]] === undefined ? '' : x[o[1]]) === o[2]);
          if (Array.isArray(rows)) {
            if (call.write === 'insert') [].concat(call.values).forEach(v => rows.push(Object.assign({}, v)));
            else if (call.write === 'update') rows.forEach(x => { if (hit(x)) Object.assign(x, call.values); });
            else if (call.write === 'delete') for (let i = rows.length - 1; i >= 0; i--) if (hit(rows[i])) rows.splice(i, 1);
          }
          return r({ data: null, error: null });
        }
        return r(failed ? { data: null, error: rows.error } : { data: JSON.parse(JSON.stringify(rows)), error: null });
      };
      return q;
    };
    // Storage: HubDB.upload records { bucket, path, type, width, height }; storage.from(b).remove(paths) records too.
    HubDB.upload = async (bucket, path, file) => {
      const rec = { kind: 'upload', bucket, path, type: file && file.type, size: file && file.size };
      try { const bm = await createImageBitmap(file); rec.width = bm.width; rec.height = bm.height; } catch (e) { rec.decodeError = String(e); }
      window.__uniCalls.push(rec);
      return path;
    };
    const storage = { from: (bucket) => ({ remove: async (paths) => { window.__uniCalls.push({ kind: 'remove', bucket, paths: paths.slice() }); return { data: [], error: null }; } }) };
    Object.defineProperty(HubDB.client, 'storage', { get: () => storage, configurable: true });
    HubDB.client.rpc = async (name, args) => {
      window.__uniCalls.push({ kind: 'rpc', name, args: JSON.parse(JSON.stringify(args || {})) });
      let f = (window.__uniFx.rpc || {})[name];
      if (!f) return { data: null, error: null };
      // seq: one response per call, the last one repeats.
      if (f.seq) { const n = window.__uniCalls.filter(c => c.kind === 'rpc' && c.name === name).length - 1; f = f.seq[Math.min(n, f.seq.length - 1)]; }
      if (f.delay) await new Promise(r => setTimeout(r, f.delay));
      return { data: f.data === undefined ? null : f.data, error: f.error || null };
    };
    if (fx && fx.profiles) window.empProfileData = fx.profiles;
    window.authUser = { uid: 'u1', username: 'Test User', role };
    document.body.classList.add('hub-authenticated');
    const l = document.getElementById('login'); if (l) l.style.display = 'none';
    try { hhAfterSignIn(); } catch (e) {}
  }, { role, fx: fixtures });
  await page.waitForTimeout(1200);
  return { page, errors, close: () => page.close() };
}

function check(cond, msg) { if (!cond) throw new Error(msg); }

// ---------- uniform fixtures and helpers ----------
const SZ = (labels, over = {}) => labels.map(l => ({ label: l, price: over[l] == null ? null : over[l] }));
const ITEMS = [
  { id: 't1', name: 'Crew tee', description: 'Heavyweight cotton, logo on the chest.', image_path: null, price: '18.00', sizes: SZ(['S', 'M', 'L', 'XL', '2XL']), active: true, sort: 1 },
  { id: 'h1', name: 'Hoodie', description: 'Pullover hoodie with the Window Hero crest.', image_path: null, price: 45, sizes: SZ(['S', 'M', 'L', 'XL', '2XL'], { '2XL': 48 }), active: true, sort: 2 },
];
const balance = (allotment, used) => ({ data: [{ year: 2026, allotment, used, remaining: Math.max(allotment - used, 0) }] });
const DEFAULT_CATS = ['T-shirts', 'Hoodies', 'Jackets', 'Accessories'];
function uniFixtures({ items = ITEMS, orders = [], allotment = 250, used = 88, order = { data: 'o-new' }, extraRpc = {}, savedCart, balanceRpc, categories = DEFAULT_CATS } = {}) {
  return { savedCart, tables: { hub_uniform_items: items, hub_uniform_orders: orders, hub_uniform_settings: [{ id: true, default_allotment: '250.00', categories: categories.slice() }] }, rpc: Object.assign({ hub_uniform_balance: balanceRpc || balance(allotment, used), hub_uniform_order: order, hub_uniform_cancel: { data: null } }, extraRpc) };
}
async function openUniforms(browser, opts = {}) {
  const s = await signedInPage(browser, { role: opts.role || 'field', viewport: opts.viewport, fixtures: uniFixtures(opts), init: opts.init, block: opts.block || [] });
  await s.page.evaluate(() => goTo('uniforms'));
  await s.page.waitForFunction(() => window.hqUniforms && document.querySelector('#uni-root .uni-page'), null, { timeout: 4000 });
  await s.page.waitForTimeout(150);
  return s;
}
// Adds an item through the card controls: size select, qty stepper, Add to order.
// Under 1024 px (approved phone redesign) the card has size chips and no qty stepper: tap the size, then Add once per item.
const isPhone = (page) => page.evaluate(() => window.innerWidth < 1024);
async function addItem(page, id, size, qty) {
  const card = `[data-uni-item="${id}"]`;
  if (await isPhone(page)) {
    if (size) await page.click(card + ` [data-gx-sz="${size}"]`);
    for (let i = 0; i < (qty || 1); i++) await page.click(card + ' [data-uni-add]');
    return;
  }
  if (size) await page.selectOption(card + ' select[data-uni-size]', size);
  for (let i = 1; i < qty; i++) await page.click(card + ' [data-uni-step="1"]');
  await page.click(card + ' [data-uni-add]');
}
// Phones: the order sheet stays closed until the floating "Review order (n)" button opens it.
async function openCart(page) {
  if (!(await isPhone(page))) return;
  if (await page.$('#uni-cart.is-open')) return;
  await page.click('.m3-fab:not([hidden])'); await page.waitForSelector('#uni-cart.is-open', { timeout: 3000 });
}
async function addStandardCart(page) { await addItem(page, 't1', 'L', 2); await addItem(page, 'h1', 'XL', 1); }
const rootText = (page) => page.$eval('#uni-root', el => el.innerText);
const calls = (page) => page.evaluate(() => window.__uniCalls);
async function openConfirm(page) { await openCart(page); await page.click('#uni-place'); await page.waitForSelector('#uni-confirm:not([hidden])', { timeout: 3000 }); }
const confirmText = (page) => page.$eval('#uni-confirm', el => el.innerText);
async function noHScroll(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }

// ---------- admin catalog helpers ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Signed in as an admin on the Uniforms screen with the Catalog tab open.
async function openAdmin(browser, opts = {}) {
  const s = await openUniforms(browser, Object.assign({ role: 'admin' }, opts));
  await s.page.waitForSelector('#uni-admin-root [role=tab][data-uni-tab="catalog"]', { timeout: 4000 });
  await s.page.click('#uni-admin-root [role=tab][data-uni-tab="catalog"]');
  await s.page.waitForSelector('#uni-admin-root [data-uni-admin-item], #uni-admin-root .uni-admin-empty, #uni-admin-root .hq-empty', { timeout: 4000 });
  return s;
}
// A PNG of w x h made by the browser, as { name, mimeType, buffer } for setInputFiles.
async function pngFile(page, w, h) {
  const b64 = await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#5d87ff'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(w / 4, h / 4, w / 2, h / 2); return c.toDataURL('image/png').split(',')[1]; }, [w, h]);
  return { name: 'mockup.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
const writes = async (page, kind) => (await calls(page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_items' && c.write && (!kind || c.write === kind));
const settingsWrites = async (page) => (await calls(page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_settings' && c.write);
async function openEdit(page, id) {
  await page.click('[data-uni-admin-item="' + id + '"] [data-act="edit"]');
  await page.waitForSelector('#uni-item-dialog:not([hidden])');
  await page.waitForTimeout(80);
}
async function openManager(page) {
  await page.click('[data-uni-admin-cats]');
  await page.waitForSelector('#uni-cat-dialog:not([hidden]) #uni-catm-list');
  await page.waitForTimeout(60);
}
const storageCalls = async (page, kind) => (await calls(page)).filter(c => c.kind === kind);
const itemDialogErrors = (page) => page.$$eval('#uni-item-dialog .uni-field-err:not([hidden]), #uni-item-dialog #uni-f-err:not([hidden])', els => els.map(e => e.innerText.trim()).filter(Boolean));
async function fillItem(page, { name, desc, price, sizes }) {
  // The dialog focuses the name field 40ms after it opens; wait for that, or typing can land in the name field.
  await page.waitForTimeout(80);
  if (name !== undefined) await page.fill('#uni-f-name', name);
  if (desc !== undefined) await page.fill('#uni-f-desc', desc);
  if (price !== undefined) await page.fill('#uni-f-price', String(price));
  if (sizes !== undefined) await page.fill('#uni-f-sizes', sizes);
}

const CASES = {
  // Sidebar has a Uniforms button; clicking it activates #uniforms with both mount points.
  async nav(browser) {
    const s = await signedInPage(browser, { role: 'field', viewport: { width: 1366, height: 900 } });   // the sidebar is desktop-only
    const { page } = s;
    // Uniforms lives under "More pages" in the desktop menu; open it first if it is closed.
    await page.evaluate(() => { const m = document.querySelector('#hh-desktop-sidebar .m-nav-morepages'); if (m && m.getAttribute('aria-expanded') === 'false') m.click(); });
    await page.waitForTimeout(200);
    const btn = await page.$('#hh-desktop-sidebar [data-go="uniforms"]') || await page.$('[data-go="uniforms"]');
    check(btn, 'no [data-go=uniforms]');
    check(/Uniforms/.test(await btn.innerText()), 'sidebar button text is not "Uniforms"');
    await btn.click();
    await page.waitForTimeout(400);
    check(await page.evaluate(() => document.getElementById('uniforms').classList.contains('active')), '#uniforms is not the active screen');
    check(await page.$('#uniforms #uni-root'), 'no #uni-root');
    check(await page.$('#uniforms #uni-admin-root'), 'no #uni-admin-root');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A tapped uniform notification (service-worker HERO_HUB_OPEN message with url #uniforms) opens the Uniforms screen.
  async notify_route(browser) {
    const s = await signedInPage(browser, { role: 'field' });
    await s.page.evaluate(() => {
      goTo('home');
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'HERO_HUB_OPEN', url: '#uniforms' } }));
    });
    await s.page.waitForTimeout(500);
    check(await s.page.evaluate(() => document.getElementById('uniforms').classList.contains('active')), '#uniforms did not open from a #uniforms notification url');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Top of the page: "$250.00 / year" and "$162.00 left" (allotment 250, used 88).
  async balance_header(browser) {
    const s = await openUniforms(browser);
    const t = await rootText(s.page);
    // Under 1024 px the balance lives in the blue hero card (ring, "$162", "left of $250", whole dollars as in the
    // mockup); the slim balance row is hidden there (approved phone redesign, css/pgx-gear.css).
    const phone = await s.page.evaluate(() => window.innerWidth < 1024);
    if (phone) {
      check(t.includes('left of $250'), 'no "left of $250" in: ' + t.slice(0, 300));
      check((await s.page.$eval('#gx-uni-left', e => e.textContent)) === '$162', 'hero does not show $162');
    } else {
      check(t.includes('$250.00 / year'), 'no "$250.00 / year" in: ' + t.slice(0, 300));
      check(t.includes('$162.00 left'), 'no "$162.00 left"');
    }
    check(await noHScroll(s.page), 'horizontal scroll');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // 2x tee L + 1x hoodie XL = $81.00; the cart button reads "Place order".
  async cart_multi_line(browser) {
    const s = await openUniforms(browser);
    await addStandardCart(s.page);
    const total = await s.page.$eval('#uni-cart-total', el => el.innerText.trim());
    check(total === '$81.00', 'cart total is ' + total);
    check((await s.page.$eval('#uni-place', el => el.innerText.trim())) === 'Place order', 'button text is not "Place order"');
    check(!(await s.page.$eval('#uni-place', el => el.disabled)), 'Place order is disabled');
    const lines = await s.page.evaluate(() => hqUniforms.cart.lines());
    check(lines.length === 2 && lines[0].qty === 2 && lines[0].size === 'L' && lines[1].size === 'XL' && lines[1].unit === 45, 'cart lines ' + JSON.stringify(lines));
    check(await s.page.evaluate(() => JSON.parse(localStorage.getItem('hh-uniform-cart:u1')).length === 2), 'cart not saved in localStorage');
    check(await noHScroll(s.page), 'horizontal scroll');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Within the allotment: the whole $81.00 comes from it and there is no authorization box.
  async split_preview_no_overage(browser) {
    const s = await openUniforms(browser);
    await addStandardCart(s.page);
    await openConfirm(s.page);
    const t = await confirmText(s.page);
    check(t.includes('$81.00 from your allotment'), 'no "$81.00 from your allotment" in: ' + t);
    check(!t.includes('payroll deduction'), 'mentions a payroll deduction');
    check(!(await s.page.$('#uni-confirm input[type=checkbox]')), 'has a checkbox');
    check(!(await s.page.$eval('#uni-confirm-place', el => el.disabled)), 'Place order is disabled');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // $50 left: $50.00 from the allotment, $31.00 payroll deduction, button locked until the exact wording is ticked.
  async split_preview_overage(browser) {
    const s = await openUniforms(browser, { used: 200 });
    await addStandardCart(s.page);
    await openConfirm(s.page);
    const t = await confirmText(s.page);
    check(t.includes('$50.00 from your allotment'), 'no "$50.00 from your allotment" in: ' + t);
    check(t.includes('$31.00 payroll deduction'), 'no "$31.00 payroll deduction"');
    const label = await s.page.$eval('label[for="uni-auth"], label:has(#uni-auth)', el => el.innerText.trim());
    check(label === 'I authorize Window Hero to deduct $31.00 from my paycheck for this uniform order.', 'checkbox label is: ' + label);
    check(await s.page.$eval('#uni-confirm-place', el => el.disabled), 'Place order enabled before the box is ticked');
    await s.page.check('#uni-auth');
    check(!(await s.page.$eval('#uni-confirm-place', el => el.disabled)), 'Place order still disabled after ticking');
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(300);
    const rpc = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 1 && rpc[0].args.p_authorize === true && rpc[0].args.p_expected_total === 81 && rpc[0].args.p_expected_overage === 31, 'order rpc ' + JSON.stringify(rpc));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // At $1,000 and over the checkbox shows the amount as the server saves it ("$1234.56", no thousands comma).
  async auth_text_thousands(browser) {
    const items = ITEMS.concat([{ id: 'k1', name: 'Crew kit', description: 'Full season kit.', image_path: null, price: '1284.56', sizes: [], active: true, sort: 3 }]);
    const s = await openUniforms(browser, { items, used: 200 });
    await addItem(s.page, 'k1', null, 1);
    await openConfirm(s.page);
    const label = await s.page.$eval('label[for="uni-auth"], label:has(#uni-auth)', el => el.innerText.trim());
    check(label === 'I authorize Window Hero to deduct $1234.56 from my paycheck for this uniform order.', 'checkbox label is: ' + label);
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // The order commits but the response is lost; a live reload that shows the order (same client_key) counts as placed.
  async lost_response_no_duplicate(browser) {
    const s = await openUniforms(browser, { order: { error: { message: 'Failed to fetch' } } });
    const { page } = s;
    await page.evaluate(() => { window.__toasts = []; const t = window.hhToast; window.hhToast = function(m, k){ window.__toasts.push(m); if (typeof t === 'function') return t.apply(this, arguments); }; });
    await addStandardCart(page);
    await openConfirm(page);
    await page.click('#uni-confirm-place');
    await page.waitForTimeout(300);
    const rpc = (await calls(page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 1, 'order calls ' + rpc.length);
    const key = rpc[0].args.p_client_key;
    // The server did make the order: it shows up in the orders table and the balance dropped.
    await page.evaluate((key) => {
      window.__uniFx.tables.hub_uniform_orders.push({ id: 'o-lost', staff_id: 'u1', employee: 'Test User', year: 2026, status: 'pending', allotment: '250.00', total: '81.00', allotment_used: '81.00', overage: '0.00', auth_text: null, auth_at: null, note: '', decided_at: null, deducted_at: null, deduction_note: '', client_key: key, created_at: new Date().toISOString(), hub_uniform_order_lines: [] });
      window.__uniFx.rpc.hub_uniform_balance = { data: [{ year: 2026, allotment: 250, used: 169, remaining: 81 }] };
      (window.__uniSubs.hub_uniform_orders || []).forEach(f => f({}));
    }, key);
    await page.waitForTimeout(800);
    check(await page.evaluate(() => hqUniforms.cart.lines().length === 0), 'cart not cleared');
    check(await page.$eval('#uni-confirm', el => el.hidden), 'confirmation still open');
    check((await page.evaluate(() => window.__toasts)).some(m => /Order placed/.test(m)), 'no success message: ' + JSON.stringify(await page.evaluate(() => window.__toasts)));
    check(!(await rootText(page)).includes('Review it and place it again'), 'shown as a changed order instead of placed');
    // Nothing left to order again.
    const place = await page.$('#uni-place');
    if (place && !(await place.evaluate(el => el.disabled))) { await place.click(); await page.waitForTimeout(400); const b = await page.$('#uni-confirm-place'); if (b && await b.isVisible()) { await b.click().catch(() => {}); await page.waitForTimeout(300); } }
    const n = (await calls(page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order').length;
    check(n === 1, 'order rpc called ' + n + ' times');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // The order RPC gets exactly the cart lines, the total the person saw, and no authorization.
  async rpc_args(browser) {
    const s = await openUniforms(browser);
    await addStandardCart(s.page);
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(400);
    const rpc = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 1, 'order rpc calls: ' + rpc.length);
    const a = rpc[0].args;
    check(Object.keys(a).sort().join() === 'p_authorize,p_client_key,p_expected_overage,p_expected_total,p_lines', 'arg names ' + Object.keys(a));
    check(JSON.stringify(a.p_lines) === JSON.stringify([{ item_id: 't1', size: 'L', qty: 2 }, { item_id: 'h1', size: 'XL', qty: 1 }]), 'lines ' + JSON.stringify(a.p_lines));
    check(a.p_expected_total === 81 && a.p_expected_overage === 0 && a.p_authorize === false, 'amounts ' + JSON.stringify(a));
    check(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a.p_client_key), 'client key ' + a.p_client_key);
    check(await s.page.evaluate(() => hqUniforms.cart.lines().length === 0), 'cart not cleared after the order');
    check(await s.page.$eval('#uni-confirm', el => el.hidden), 'confirm dialog still open');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Two quick taps on Place order: one RPC, and the button is disabled while it runs.
  async double_tap(browser) {
    const s = await openUniforms(browser, { order: { data: 'o-new', delay: 600 } });
    await addStandardCart(s.page);
    await openConfirm(s.page);
    await s.page.evaluate(() => { const b = document.getElementById('uni-confirm-place'); b.click(); b.click(); });
    await s.page.waitForTimeout(100);
    check(await s.page.$eval('#uni-confirm-place', el => el.disabled), 'button not disabled while pending');
    await s.page.waitForTimeout(900);
    const n = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order').length;
    check(n === 1, 'order rpc called ' + n + ' times');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Server refuses with "Prices changed. Review your order.": message shown, cart kept, catalog reloaded.
  async price_changed_message(browser) {
    const s = await openUniforms(browser, { order: { error: { message: 'Prices changed. Review your order.' } } });
    await addStandardCart(s.page);
    const before = (await calls(s.page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_items').length;
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(500);
    const t = await rootText(s.page);
    check(t.includes('Prices changed. Review your order.'), 'message not shown');
    check(await s.page.evaluate(() => hqUniforms.cart.lines().length === 2), 'cart not kept');
    const after = (await calls(s.page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_items').length;
    check(after > before, 'catalog not reloaded');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // My orders: lines summary, total, status chip per status, Cancel only on pending.
  async my_orders_list(browser) {
    const line = (order_id, id, item_name, size, qty, unit_price) => ({ id, order_id, item_id: 't1', item_name, size, qty, unit_price: String(unit_price), line_total: String(unit_price * qty) });
    const mk = (id, status, created_at, total, extra = {}) => Object.assign({ id, staff_id: 'u1', employee: 'Test User', year: 2026, status, allotment: '250.00', total: String(total), allotment_used: String(total), overage: '0.00', auth_text: null, auth_at: null, note: null, decided_at: null, deducted_at: null, deduction_note: null, client_key: null, created_at }, extra);
    const orders = [
      Object.assign(mk('o1', 'pending', '2026-11-30T15:00:00Z', 81), { hub_uniform_order_lines: [line('o1', 2, 'Hoodie', 'XL', 1, 45), line('o1', 1, 'Crew tee', 'L', 2, 18)] }),
      Object.assign(mk('o2', 'ordered', '2026-11-20T15:00:00Z', 18), { hub_uniform_order_lines: [line('o2', 3, 'Crew tee', 'M', 1, 18)] }),
      Object.assign(mk('o3', 'delivered', '2026-10-20T15:00:00Z', 90, { allotment_used: '70.00', overage: '20.00' }), { hub_uniform_order_lines: [line('o3', 4, 'Hoodie', 'L', 2, 45)] }),
      Object.assign(mk('o4', 'declined', '2026-09-20T15:00:00Z', 45, { note: 'Out of stock' }), { hub_uniform_order_lines: [line('o4', 5, 'Hoodie', 'S', 1, 45)] }),
      Object.assign(mk('o5', 'cancelled', '2026-08-20T15:00:00Z', 36), { hub_uniform_order_lines: [line('o5', 6, 'Crew tee', 'S', 2, 18)] }),
    ];
    const s = await openUniforms(browser, { orders });
    const rows = await s.page.$$eval('[data-uni-order]', els => els.map(e => ({ id: e.getAttribute('data-uni-order'), text: e.innerText, chip: (e.querySelector('.uni-status') || {}).innerText, cancel: !!e.querySelector('[data-uni-cancel]') })));
    check(rows.length === 5, 'orders shown: ' + rows.length);
    const want = { o1: 'Pending', o2: 'Ordered', o3: 'Delivered', o4: 'Declined', o5: 'Cancelled' };
    rows.forEach(r => {
      check((r.chip || '').trim() === want[r.id], r.id + ' chip is ' + r.chip);
      check(r.cancel === (r.id === 'o1'), r.id + ' cancel button ' + r.cancel);
    });
    const o1 = rows.find(r => r.id === 'o1');
    check(o1.text.includes('2× Crew tee (L), 1× Hoodie (XL)'), 'o1 lines summary (ordered by line id): ' + o1.text);
    check(o1.text.includes('$81.00'), 'o1 total missing');
    check(rows.find(r => r.id === 'o3').text.includes('$20.00 payroll deduction'), 'o3 deduction missing');
    check(rows.find(r => r.id === 'o4').text.includes('Out of stock'), 'o4 note missing');
    await s.page.click('[data-uni-order="o1"] [data-uni-cancel]');
    await s.page.waitForTimeout(300);
    const c = (await calls(s.page)).filter(x => x.kind === 'rpc' && x.name === 'hub_uniform_cancel');
    check(c.length === 1 && c[0].args.p_order === 'o1', 'cancel rpc ' + JSON.stringify(c));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // No items: the staff empty state.
  async empty_catalog(browser) {
    const s = await openUniforms(browser, { items: [] });
    const t = await rootText(s.page);
    check(/No uniform items yet\s+Your manager will add uniform items soon\./.test(t), 'empty state missing: ' + t.slice(0, 300));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Cent rounding: split(10.005, 10) -> { fromAllotment: 10, overage: 0.01 }.
  async split_rounding(browser) {
    const s = await openUniforms(browser);
    const r = await s.page.evaluate(() => hqUniforms.split(10.005, 10));
    check(JSON.stringify(r) === JSON.stringify({ fromAllotment: 10, overage: 0.01 }), 'split ' + JSON.stringify(r));
    const r2 = await s.page.evaluate(() => [hqUniforms.split(81, 0), hqUniforms.split(81, -5), hqUniforms.fmt(1234), hqUniforms.priceFor({ price: '45', sizes: [{ label: '2XL', price: '48' }, { label: 'L', price: null }] }, '2XL'), hqUniforms.priceFor({ price: 45, sizes: [{ label: 'L', price: null }] }, 'L')]);
    check(JSON.stringify(r2) === JSON.stringify([{ fromAllotment: 0, overage: 81 }, { fromAllotment: 0, overage: 81 }, '$1,234.00', 48, 45]), 'helpers ' + JSON.stringify(r2));
    await s.close();
  },
  // The balance check when opening the confirmation fails: no confirmation, an error, the cart kept.
  async confirm_balance_error(browser) {
    const s = await openUniforms(browser, { balanceRpc: { seq: [balance(250, 88), { error: { message: 'network down' } }] } });
    await addStandardCart(s.page);
    await openCart(s.page); await s.page.click('#uni-place');
    await s.page.waitForTimeout(400);
    check(!(await s.page.$('#uni-confirm:not([hidden])')), 'confirmation opened without a fresh balance');
    check((await rootText(s.page)).includes('Couldn’t check your balance. Try again.'), 'no balance error shown');
    check(await s.page.evaluate(() => hqUniforms.cart.lines().length === 2), 'cart not kept');
    check(!(await calls(s.page)).some(c => c.kind === 'rpc' && c.name === 'hub_uniform_order'), 'ordered anyway');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A failed request then "Place order" again: same p_client_key; a new confirmation gets a new key.
  async retry_same_key(browser) {
    const s = await openUniforms(browser, { order: { seq: [{ error: { message: 'Failed to fetch' } }, { data: 'o-new' }] } });
    await addStandardCart(s.page);
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(300);
    check(!(await s.page.$eval('#uni-confirm', el => el.hidden)), 'confirmation closed after a network error');
    check((await confirmText(s.page)).includes('Failed to fetch'), 'error not shown in the confirmation');
    check(!(await s.page.$eval('#uni-confirm-place', el => el.disabled)), 'cannot retry');
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(400);
    let rpc = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 2, 'order calls ' + rpc.length);
    check(rpc[0].args.p_client_key && rpc[0].args.p_client_key === rpc[1].args.p_client_key, 'retry used a different key');
    check(await s.page.$eval('#uni-confirm', el => el.hidden), 'confirmation still open after success');
    // A new order gets a new key.
    await addStandardCart(s.page);
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(400);
    rpc = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 3 && rpc[2].args.p_client_key !== rpc[0].args.p_client_key, 'new confirmation reused the old key');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Leaving the review after a failed try and placing the same cart again sends the same key (the server returns the
  // order it may already have made); changing the cart gets a new key.
  async reopen_same_cart_same_key(browser) {
    const s = await openUniforms(browser, { order: { seq: [{ error: { message: 'Failed to fetch' } }, { data: 'o-1' }, { data: 'o-2' }] } });
    await addStandardCart(s.page);
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(300);
    await s.page.click('#uni-confirm [data-uni-close]');
    await s.page.waitForTimeout(200);
    check(await s.page.$eval('#uni-confirm', el => el.hidden), 'review did not close');
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(400);
    let rpc = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 2, 'order calls ' + rpc.length);
    check(rpc[0].args.p_client_key && rpc[0].args.p_client_key === rpc[1].args.p_client_key, 'same cart placed again used a new key');
    await addItem(s.page, 't1', 'M', 1);
    await openConfirm(s.page);
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(400);
    rpc = (await calls(s.page)).filter(c => c.kind === 'rpc' && c.name === 'hub_uniform_order');
    check(rpc.length === 3 && rpc[2].args.p_client_key !== rpc[0].args.p_client_key, 'changed cart reused the old key');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // "Your balance changed. Review your order.": like price changes, message, cart kept, balance + catalog reloaded.
  async balance_changed_message(browser) {
    const s = await openUniforms(browser, { order: { error: { message: 'Your balance changed. Review your order.' } } });
    await addStandardCart(s.page);
    await openConfirm(s.page);
    const before = await calls(s.page);
    const n = (cs, f) => cs.filter(f).length;
    const isItems = c => c.kind === 'from' && c.table === 'hub_uniform_items', isBal = c => c.kind === 'rpc' && c.name === 'hub_uniform_balance';
    await s.page.click('#uni-confirm-place');
    await s.page.waitForTimeout(500);
    const after = await calls(s.page);
    check(await s.page.$eval('#uni-confirm', el => el.hidden), 'confirmation still open');
    check((await rootText(s.page)).includes('Your balance changed. Review your order.'), 'message not shown');
    check(await s.page.evaluate(() => hqUniforms.cart.lines().length === 2), 'cart not kept');
    check(n(after, isItems) > n(before, isItems) && n(after, isBal) > n(before, isBal), 'catalog/balance not reloaded');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A malformed saved cart is cleaned: bad rows dropped, ids/sizes made strings, quantities clamped to 1-10.
  async saved_cart_sanitized(browser) {
    const saved = JSON.stringify([{ item_id: 't1', size: 'L', qty: 99 }, null, 'junk', { size: 'M', qty: 1 }, { item_id: 'h1', size: { x: 1 }, qty: 2 }, { item_id: 't1', size: 'M', qty: 'abc' }, { item_id: 'h1', size: 'XL', qty: '2.4' }]);
    const s = await openUniforms(browser, { savedCart: saved });
    const lines = await s.page.evaluate(() => hqUniforms.cart.lines().map(l => [l.item_id, l.size, l.qty]));
    check(JSON.stringify(lines) === JSON.stringify([['t1', 'L', 10], ['h1', 'XL', 2]]), 'lines ' + JSON.stringify(lines));
    const s2 = await openUniforms(browser, { savedCart: '{not json' });
    check(await s2.page.evaluate(() => hqUniforms.cart.lines().length === 0), 'bad JSON not ignored');
    check(!s.errors.length && !s2.errors.length, 'page errors: ' + s.errors.concat(s2.errors).join(' | '));
    await s.close(); await s2.close();
  },
  // The confirmation closes when a live update changes the balance under it.
  async confirm_closes_on_live_change(browser) {
    const s = await openUniforms(browser);
    await addStandardCart(s.page);
    await openConfirm(s.page);
    await s.page.evaluate(() => { window.__uniFx.rpc.hub_uniform_balance = { data: [{ year: 2026, allotment: 250, used: 200, remaining: 50 }] }; (window.__uniSubs.hub_uniform_orders || []).forEach(f => f({})); });
    await s.page.waitForTimeout(700);
    check(await s.page.$eval('#uni-confirm', el => el.hidden), 'confirmation still open after the balance changed');
    check((await rootText(s.page)).includes('Review it and place it again'), 'no review message');
    check(!(await calls(s.page)).some(c => c.kind === 'rpc' && c.name === 'hub_uniform_order'), 'ordered');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // An item hidden while in the cart is removed with a notice; removing a line clears the notice.
  async prune_hidden_items(browser) {
    const s = await openUniforms(browser);
    await addStandardCart(s.page);
    await s.page.evaluate(() => { window.__uniFx.tables.hub_uniform_items = window.__uniFx.tables.hub_uniform_items.filter(i => i.id !== 'h1'); (window.__uniSubs.hub_uniform_items || []).forEach(f => f({})); });
    await s.page.waitForTimeout(700);
    const lines = await s.page.evaluate(() => hqUniforms.cart.lines().map(l => l.item_id));
    check(JSON.stringify(lines) === '["t1"]', 'cart ' + JSON.stringify(lines));
    check((await rootText(s.page)).includes('Hoodie (XL) is no longer available'), 'no notice');
    check((await s.page.$eval('#uni-cart-total', el => el.innerText.trim())) === '$36.00', 'total not updated');
    await s.page.evaluate(() => hqUniforms.cart.remove(0));
    check(!(await rootText(s.page)).includes('no longer available'), 'notice not cleared');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Profiles that load after the page still preselect sizes; a size the person chose is left alone.
  async profile_sizes_late(browser) {
    const s = await openUniforms(browser);
    check(await s.page.$eval('[data-uni-item="t1"] select', el => el.value === ''), 'tee preselected without a profile');
    await s.page.selectOption('[data-uni-item="h1"] select', 'M');
    await s.page.evaluate(() => { window.empProfileData = [{ staffId: 'u1', shirtSize: 'L', jacketSize: 'XL' }]; if (window.empProfileRender) empProfileRender(); });
    await s.page.waitForTimeout(200);
    const v = await s.page.evaluate(() => ['t1', 'h1'].map(id => document.querySelector('[data-uni-item="' + id + '"] select').value));
    check(v[0] === 'L' && v[1] === 'M', 'sizes ' + v);
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A failed refresh (orders query) shows an inline error even though the catalog is loaded.
  async load_error_banner(browser) {
    const s = await openUniforms(browser, { orders: { error: { message: 'orders unavailable' } } });
    check((await rootText(s.page)).includes('orders unavailable'), 'no inline load error');
    check(await s.page.$('[data-uni-item="t1"]'), 'catalog not shown');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // The size picker starts on the person's profile shirt/jacket size when the catalog has it.
  async size_preselect(browser) {
    const s = await signedInPage(browser, { fixtures: uniFixtures() });
    await s.page.evaluate(() => { window.empProfileData = [{ staffId: 'someone-else', shirtSize: 'S' }, { staffId: 'u1', shirtSize: 'XL', jacketSize: '2XL' }]; goTo('uniforms'); });
    await s.page.waitForSelector('[data-uni-item="t1"] select[data-uni-size]');
    const v = await s.page.evaluate(() => [document.querySelector('[data-uni-item="t1"] select[data-uni-size]').value, document.querySelector('[data-uni-item="h1"] select[data-uni-size]').value]);
    check(v[0] === 'XL', 'tee size ' + v[0]);
    check(v[1] === '2XL', 'hoodie size ' + v[1]);
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Admin tools: a field tech gets nothing in #uni-admin-root; an admin gets the 4 tabs.
  async admin_tabs_visible_only_for_admin(browser) {
    const f = await openUniforms(browser, { role: 'field' });
    await f.page.waitForTimeout(300);
    check((await f.page.$eval('#uni-admin-root', el => el.innerHTML.trim())) === '', 'field tech sees admin content');
    check(!f.errors.length, 'page errors: ' + f.errors.join(' | '));
    await f.close();
    const s = await openUniforms(browser, { role: 'admin' });
    await s.page.waitForSelector('#uni-admin-root [role=tab]', { timeout: 4000 });
    const tabs = await s.page.$$eval('#uni-admin-root [role=tab]', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(tabs) === JSON.stringify(['Orders', 'Catalog', 'Deductions', 'Allotments']), 'tabs ' + JSON.stringify(tabs));
    await s.page.click('#uni-admin-root [role=tab][data-uni-tab="catalog"]');
    await s.page.waitForSelector('#uni-admin-root [data-uni-admin-item="t1"]');
    check(await s.page.evaluate(() => hqUniformAdmin.tab === 'catalog'), 'hqUniformAdmin.tab is not catalog');
    check(await s.page.$eval('#uni-admin-root [role=tab][data-uni-tab="catalog"]', el => el.getAttribute('aria-selected') === 'true'), 'catalog tab not selected');
    check(await noHScroll(s.page), 'horizontal scroll');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Add "Crew tee", $18, "S, M, L, XL, 2XL:21" and a 2400x1600 mockup: one upload (JPEG, 1200x800, items/<id>/<ms>.jpg),
  // then one insert with numeric size prices and that image_path; the staff catalog reloads.
  async add_item(browser) {
    const s = await openAdmin(browser, { items: [] });
    const { page } = s;
    check((await page.$eval('#uni-admin-root', el => el.innerText)).includes('Add your first item'), 'no admin empty state');
    const staffLoadsBefore = (await calls(page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_items' && !c.write && c.ops.some(o => o[0] === 'eq' && o[1] === 'active')).length;
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await fillItem(page, { name: 'Crew tee', desc: 'Heavyweight cotton.', price: 18, sizes: 'S, M, L, XL, 2XL:21' });
    await page.setInputFiles('#uni-f-image', await pngFile(page, 2400, 1600));
    await page.waitForTimeout(200);
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ups = await storageCalls(page, 'upload');
    check(ups.length === 1, 'uploads ' + ups.length);
    const ins = await writes(page, 'insert');
    check(ins.length === 1, 'inserts ' + ins.length);
    const v = ins[0].values, u = ups[0];
    check(UUID.test(v.id), 'id ' + v.id);
    check(u.bucket === 'hub-uniform-media' && new RegExp('^items/' + v.id + '/\\d{13}\\.jpg$').test(u.path), 'upload path ' + u.bucket + ' ' + u.path);
    check(u.type === 'image/jpeg' && u.width === 1200 && u.height === 800, 'upload image ' + JSON.stringify(u));
    check(v.image_path === u.path, 'image_path ' + v.image_path);
    check(v.name === 'Crew tee' && v.price === 18 && v.description === 'Heavyweight cotton.' && v.active === true, 'values ' + JSON.stringify(v));
    check(JSON.stringify(v.sizes) === JSON.stringify([{ label: 'S', price: null }, { label: 'M', price: null }, { label: 'L', price: null }, { label: 'XL', price: null }, { label: '2XL', price: 21 }]), 'sizes ' + JSON.stringify(v.sizes));
    const all = await calls(page);
    check(all.findIndex(c => c.kind === 'upload') < all.findIndex(c => c.write === 'insert'), 'insert before upload');
    await page.waitForTimeout(300);
    const staffLoadsAfter = (await calls(page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_items' && !c.write && c.ops.some(o => o[0] === 'eq' && o[1] === 'active')).length;
    check(staffLoadsAfter > staffLoadsBefore, 'staff catalog not reloaded');
    check(await page.$('#uni-admin-root [data-uni-admin-item="' + v.id + '"]'), 'new row not listed');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Editing an item shows its values (size overrides as "2XL:48"); a new image replaces the old one, which is removed.
  async replace_image_removes_old(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[1].image_path = 'items/h1/1000.jpg';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await page.click('[data-uni-admin-item="h1"] [data-act="edit"]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    const got = await page.evaluate(() => ['name', 'price', 'sizes', 'desc'].map(k => document.getElementById('uni-f-' + k).value));
    check(JSON.stringify(got) === JSON.stringify(['Hoodie', '45.00', 'S, M, L, XL, 2XL:48', 'Pullover hoodie with the Window Hero crest.']), 'prefill ' + JSON.stringify(got));
    await page.setInputFiles('#uni-f-image', await pngFile(page, 600, 900));
    await page.fill('#uni-f-price', '46.5');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ups = await storageCalls(page, 'upload'), upd = await writes(page, 'update'), rm = await storageCalls(page, 'remove');
    check(ups.length === 1 && /^items\/h1\/\d{13}\.jpg$/.test(ups[0].path) && ups[0].width === 600 && ups[0].height === 900, 'upload ' + JSON.stringify(ups));
    check(upd.length === 1 && upd[0].ops.some(o => o[0] === 'eq' && o[1] === 'id' && o[2] === 'h1'), 'update ' + JSON.stringify(upd));
    const v = upd[0].values;
    check(v.image_path === ups[0].path && v.price === 46.5 && JSON.stringify(v.sizes[4]) === JSON.stringify({ label: '2XL', price: 48 }), 'values ' + JSON.stringify(v));
    check(!('id' in v), 'update rewrites id');
    check(rm.length === 1 && rm[0].bucket === 'hub-uniform-media' && JSON.stringify(rm[0].paths) === '["items/h1/1000.jpg"]', 'remove ' + JSON.stringify(rm));
    const all = await calls(page);
    check(all.findIndex(c => c.kind === 'remove') > all.findIndex(c => c.write === 'update'), 'old image removed before the row was updated');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // "Hide" sends active=false (the row then offers "Show"); the arrows swap sort values with the neighbour.
  async hide_and_reorder(browser) {
    const s = await openAdmin(browser);
    const { page } = s;
    check(await page.$eval('[data-uni-admin-item="t1"] [data-act="up"]', el => el.disabled), 'first row can move up');
    check(await page.$eval('[data-uni-admin-item="h1"] [data-act="down"]', el => el.disabled), 'last row can move down');
    await page.click('[data-uni-admin-item="t1"] [data-act="hide"]');
    await page.waitForTimeout(400);
    let upd = await writes(page, 'update');
    check(upd.length === 1 && JSON.stringify(Object.keys(upd[0].values)) === '["active"]' && upd[0].values.active === false && upd[0].ops.some(o => o[0] === 'eq' && o[1] === 'id' && o[2] === 't1'), 'hide ' + JSON.stringify(upd));
    const row = await page.$eval('[data-uni-admin-item="t1"]', el => el.innerText);
    check(/Hidden/.test(row) && /Show/.test(row), 'hidden row: ' + row);
    await page.click('[data-uni-admin-item="t1"] [data-act="down"]');
    await page.waitForTimeout(400);
    upd = (await writes(page, 'update')).slice(1);
    const sorts = upd.map(u => [u.ops.find(o => o[0] === 'eq' && o[1] === 'id')[2], u.values.sort]).sort();
    check(JSON.stringify(sorts) === JSON.stringify([['h1', 1], ['t1', 2]]), 'reorder ' + JSON.stringify(sorts));
    const order = await page.$$eval('[data-uni-admin-item]', els => els.map(e => e.getAttribute('data-uni-admin-item')));
    check(JSON.stringify(order) === '["h1","t1"]', 'row order ' + JSON.stringify(order));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // "Delete" asks "Delete Crew tee? Past orders keep their details." first; Cancel deletes nothing.
  async delete_confirms(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[0].image_path = 'items/t1/1000.jpg';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await page.click('[data-uni-admin-item="t1"] [data-act="delete"]');
    await page.waitForSelector('#uni-admin-confirm:not([hidden])');
    const msg = await page.$eval('#uni-admin-confirm .uni-admin-confirm-msg', el => el.innerText.trim());
    check(msg === 'Delete Crew tee? Past orders keep their details.', 'confirm text: ' + msg);
    check(!(await writes(page, 'delete')).length, 'deleted before confirming');
    await page.click('#uni-admin-confirm [data-uni-confirm-cancel]');
    await page.waitForTimeout(200);
    check(await page.$eval('#uni-admin-confirm', el => el.hidden), 'confirm still open after Cancel');
    check(!(await writes(page, 'delete')).length, 'deleted after Cancel');
    await page.click('[data-uni-admin-item="t1"] [data-act="delete"]');
    await page.waitForSelector('#uni-admin-confirm:not([hidden])');
    await page.click('#uni-admin-confirm-ok');
    await page.waitForTimeout(400);
    const del = await writes(page, 'delete');
    check(del.length === 1 && del[0].ops.some(o => o[0] === 'eq' && o[1] === 'id' && o[2] === 't1'), 'delete ' + JSON.stringify(del));
    const rm = await storageCalls(page, 'remove');
    check(rm.length === 1 && JSON.stringify(rm[0].paths) === '["items/t1/1000.jpg"]', 'image not removed ' + JSON.stringify(rm));
    check(!(await page.$('[data-uni-admin-item="t1"]')), 'row still listed');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Empty name, price below 0, or a bad size price: an inline error and nothing uploaded or saved.
  async validation(browser) {
    const s = await openAdmin(browser);
    const { page } = s;
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await page.setInputFiles('#uni-f-image', await pngFile(page, 300, 300));
    const tries = [
      [{ name: '   ', price: 18, sizes: 'S, M' }, /name/i],
      [{ name: 'Crew tee', price: -1, sizes: 'S, M' }, /price/i],
      [{ name: 'Crew tee', price: '', sizes: 'S, M' }, /price/i],
      [{ name: 'Crew tee', price: 18, sizes: 'S, 2XL:-3' }, /2XL/],
      [{ name: 'Crew tee', price: 18, sizes: 'S, 2XL:abc' }, /2XL/],
      [{ name: 'Crew tee', price: 18, sizes: 'S, M, S' }, /S/],
    ];
    for (const [vals, re] of tries) {
      await fillItem(page, vals);
      await page.click('#uni-f-save');
      await page.waitForTimeout(150);
      const errs = await itemDialogErrors(page);
      check(errs.length && errs.some(e => re.test(e)), JSON.stringify(vals) + ' errors ' + JSON.stringify(errs));
      check(!(await page.$eval('#uni-item-dialog', el => el.hidden)), 'dialog closed on invalid input');
    }
    check(!(await writes(page)).length && !(await storageCalls(page, 'upload')).length, 'something was saved');
    // Fixing the input clears the errors and saves.
    await fillItem(page, { name: 'Crew tee', price: 18, sizes: '' });
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ins = await writes(page, 'insert');
    check(ins.length === 1 && JSON.stringify(ins[0].values.sizes) === '[]' && ins[0].values.sort === 3, 'insert ' + JSON.stringify(ins.map(i => i.values)));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A failed save keeps the dialog open with the server message and removes the image it just uploaded.
  async save_error_cleans_upload(browser) {
    const s = await openAdmin(browser);
    const { page } = s;
    await page.evaluate(() => { window.__uniFx.writeError = { message: 'permission denied for table hub_uniform_items' }; });
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await fillItem(page, { name: 'Cap', price: 12, sizes: '' });
    await page.setInputFiles('#uni-f-image', await pngFile(page, 400, 400));
    await page.click('#uni-f-save');
    await page.waitForTimeout(500);
    check(!(await page.$eval('#uni-item-dialog', el => el.hidden)), 'dialog closed after a failed save');
    check((await itemDialogErrors(page)).some(e => e.includes('permission denied')), 'server error not shown');
    const ups = await storageCalls(page, 'upload'), rm = await storageCalls(page, 'remove');
    check(ups.length === 1 && rm.length === 1 && rm[0].paths[0] === ups[0].path, 'orphan upload not removed ' + JSON.stringify(rm));
    check(!(await page.$eval('#uni-f-save', el => el.disabled)), 'save stays disabled');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Front + back: both mockups upload (items/<id>/<ms>.jpg and items/<id>/back-<ms>.jpg) before one insert that
  // carries image_path and back_image_path; the list row says "Front + back".
  async add_item_front_back(browser) {
    const s = await openAdmin(browser, { items: [] });
    const { page } = s;
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await fillItem(page, { name: 'Crew tee', price: 18, sizes: 'S, M' });
    check(await page.$('#uni-f-back'), 'no back image input');
    check(!(await page.isVisible('#uni-f-back-remove')), 'Remove back shown with no back image');
    await page.setInputFiles('#uni-f-image', await pngFile(page, 800, 1000));
    await page.setInputFiles('#uni-f-back', await pngFile(page, 2000, 2500));
    await page.waitForTimeout(250);
    check(await page.$('#uni-f-back-preview img'), 'no back preview');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ups = await storageCalls(page, 'upload'), ins = await writes(page, 'insert');
    check(ups.length === 2 && ins.length === 1, 'uploads ' + ups.length + ' inserts ' + ins.length);
    const v = ins[0].values;
    const front = ups.find(u => new RegExp('^items/' + v.id + '/\\d{13}\\.jpg$').test(u.path));
    const back = ups.find(u => new RegExp('^items/' + v.id + '/back-\\d{13}\\.jpg$').test(u.path));
    check(front && back, 'upload paths ' + JSON.stringify(ups.map(u => u.path)));
    check(back.bucket === 'hub-uniform-media' && back.type === 'image/jpeg' && back.width === 960 && back.height === 1200, 'back upload ' + JSON.stringify(back));
    check(v.image_path === front.path && v.back_image_path === back.path, 'insert ' + JSON.stringify(v));
    const all = await calls(page);
    check(all.findIndex(c => c.write === 'insert') > Math.max(all.indexOf(all.find(c => c.path === front.path)), all.indexOf(all.find(c => c.path === back.path))), 'insert before uploads');
    const row = await page.$eval('[data-uni-admin-item="' + v.id + '"]', el => el.innerText);
    check(/Front \+ back/.test(row), 'no "Front + back" hint: ' + row);
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A new back image replaces the old one: only the back uploads, the update sets back_image_path, and the old back
  // file is removed after the update (the front is left alone).
  async replace_back_removes_old(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[1].image_path = 'items/h1/1000.jpg'; items[1].back_image_path = 'items/h1/back-1000.jpg';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    check(/Front \+ back/.test(await page.$eval('[data-uni-admin-item="h1"]', el => el.innerText)), 'no "Front + back" hint');
    check(!/Front \+ back/.test(await page.$eval('[data-uni-admin-item="t1"]', el => el.innerText)), 'hint on an item with no back');
    await page.click('[data-uni-admin-item="h1"] [data-act="edit"]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    check(await page.isVisible('#uni-f-back-remove'), 'no Remove for an existing back');
    await page.setInputFiles('#uni-f-back', await pngFile(page, 600, 900));
    await page.waitForTimeout(200);
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ups = await storageCalls(page, 'upload'), upd = await writes(page, 'update'), rm = await storageCalls(page, 'remove');
    check(ups.length === 1 && /^items\/h1\/back-\d{13}\.jpg$/.test(ups[0].path), 'upload ' + JSON.stringify(ups));
    check(upd.length === 1 && upd[0].values.back_image_path === ups[0].path && !('image_path' in upd[0].values), 'update ' + JSON.stringify(upd.map(u => u.values)));
    check(rm.length === 1 && JSON.stringify(rm[0].paths) === '["items/h1/back-1000.jpg"]', 'remove ' + JSON.stringify(rm));
    const all = await calls(page);
    check(all.findIndex(c => c.kind === 'remove') > all.findIndex(c => c.write === 'update'), 'old back removed before the row was updated');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // "Remove" clears the back: the update saves back_image_path null, then the file is removed. Nothing uploads.
  async remove_back(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[1].image_path = 'items/h1/1000.jpg'; items[1].back_image_path = 'items/h1/back-1000.jpg';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await page.click('[data-uni-admin-item="h1"] [data-act="edit"]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await page.click('#uni-f-back-remove');
    await page.waitForTimeout(100);
    check(!(await page.isVisible('#uni-f-back-remove')), 'Remove still shown after removing');
    check(!(await page.$('#uni-f-back-preview img')), 'back preview still shows an image');
    check(!(await storageCalls(page, 'remove')).length, 'file removed before saving');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ups = await storageCalls(page, 'upload'), upd = await writes(page, 'update'), rm = await storageCalls(page, 'remove');
    check(!ups.length, 'uploads ' + JSON.stringify(ups));
    check(upd.length === 1 && 'back_image_path' in upd[0].values && upd[0].values.back_image_path === null && !('image_path' in upd[0].values), 'update ' + JSON.stringify(upd.map(u => u.values)));
    check(rm.length === 1 && JSON.stringify(rm[0].paths) === '["items/h1/back-1000.jpg"]', 'remove ' + JSON.stringify(rm));
    const all = await calls(page);
    check(all.findIndex(c => c.kind === 'remove') > all.findIndex(c => c.write === 'update'), 'back removed before the row was updated');
    check(!/Front \+ back/.test(await page.$eval('[data-uni-admin-item="h1"]', el => el.innerText)), 'hint still shown after removing the back');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Deleting an item removes both its front and back files.
  async delete_removes_both(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[0].image_path = 'items/t1/1000.jpg'; items[0].back_image_path = 'items/t1/back-1000.jpg';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await page.click('[data-uni-admin-item="t1"] [data-act="delete"]');
    await page.waitForSelector('#uni-admin-confirm:not([hidden])');
    await page.click('#uni-admin-confirm-ok');
    await page.waitForTimeout(400);
    check((await writes(page, 'delete')).length === 1, 'not deleted');
    const paths = (await storageCalls(page, 'remove')).flatMap(r => r.paths).sort();
    check(JSON.stringify(paths) === '["items/t1/1000.jpg","items/t1/back-1000.jpg"]', 'removed ' + JSON.stringify(paths));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A failed save removes both images it just uploaded.
  async save_error_cleans_both(browser) {
    const s = await openAdmin(browser);
    const { page } = s;
    await page.evaluate(() => { window.__uniFx.writeError = { message: 'permission denied for table hub_uniform_items' }; });
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await fillItem(page, { name: 'Cap', price: 12, sizes: '' });
    await page.setInputFiles('#uni-f-image', await pngFile(page, 400, 400));
    await page.setInputFiles('#uni-f-back', await pngFile(page, 400, 400));
    await page.click('#uni-f-save');
    await page.waitForTimeout(500);
    check(!(await page.$eval('#uni-item-dialog', el => el.hidden)), 'dialog closed after a failed save');
    const ups = (await storageCalls(page, 'upload')).map(u => u.path).sort(), rm = (await storageCalls(page, 'remove')).flatMap(r => r.paths).sort();
    check(ups.length === 2 && JSON.stringify(rm) === JSON.stringify(ups), 'uploads ' + JSON.stringify(ups) + ' removed ' + JSON.stringify(rm));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Staff card: a "Front | Back" toggle only on items with a back image; it swaps the photo, updates aria-pressed,
  // works from the keyboard, and the choice survives a re-render.
  async staff_front_back_toggle(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS));
    items[0].image_path = 'items/t1/front.jpg'; items[0].back_image_path = 'items/t1/back-1.jpg';
    items[1].image_path = 'items/h1/front.jpg';
    const s = await openUniforms(browser, { items });
    const { page } = s;
    await page.evaluate(() => {
      window.__signed = [];
      HubDB.fileUrl = async (b, p) => { window.__signed.push(p); return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="50"><!--' + p + '--><rect width="40" height="50" fill="#ccc"/></svg>'); };
    });
    await page.evaluate(() => hqUniforms.load());
    await page.waitForTimeout(300);
    const src = (id) => page.$eval(`[data-uni-item="${id}"] .uni-item-media img`, el => decodeURIComponent(el.getAttribute('src')));
    const pressed = (id) => page.$$eval(`[data-uni-item="${id}"] [data-uni-face]`, els => els.map(e => e.getAttribute('data-uni-face') + ':' + e.getAttribute('aria-pressed')).join(','));
    check(!(await page.$('[data-uni-item="h1"] [data-uni-face]')), 'toggle on an item with no back');
    check((await src('h1')).includes('items/h1/front.jpg'), 'h1 src ' + await src('h1'));
    check((await page.$$('[data-uni-item="t1"] [data-uni-face]')).length === 2, 'no Front/Back toggle on t1');
    check((await src('t1')).includes('items/t1/front.jpg'), 't1 starts on ' + await src('t1'));
    check(await pressed('t1') === 'front:true,back:false', 'pressed ' + await pressed('t1'));
    const types = await page.$$eval('[data-uni-item="t1"] [data-uni-face]', els => els.map(e => e.tagName + ':' + e.type + ':' + e.innerText.trim()).join(','));
    check(types === 'BUTTON:button:Front,BUTTON:button:Back', 'toggle buttons ' + types);
    await page.click('[data-uni-item="t1"] [data-uni-face="back"]');
    await page.waitForTimeout(200);
    check((await src('t1')).includes('items/t1/back-1.jpg'), 'back click shows ' + await src('t1'));
    check(await pressed('t1') === 'front:false,back:true', 'pressed after back ' + await pressed('t1'));
    // Remembered across a re-render.
    await page.evaluate(() => hqUniforms.render());
    await page.waitForTimeout(150);
    check((await src('t1')).includes('items/t1/back-1.jpg'), 'choice lost on re-render: ' + await src('t1'));
    check(await pressed('t1') === 'front:false,back:true', 'pressed after re-render ' + await pressed('t1'));
    // Keyboard: focus Front and press Enter, then Space on Back.
    await page.focus('[data-uni-item="t1"] [data-uni-face="front"]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    check((await src('t1')).includes('items/t1/front.jpg'), 'Enter on Front shows ' + await src('t1'));
    check(await pressed('t1') === 'front:true,back:false', 'pressed after Enter ' + await pressed('t1'));
    check(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-uni-face') === 'front'), 'focus lost after Enter');
    await page.focus('[data-uni-item="t1"] [data-uni-face="back"]');
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    check((await src('t1')).includes('items/t1/back-1.jpg'), 'Space on Back shows ' + await src('t1'));
    check(await noHScroll(page), 'horizontal scroll');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Task 6 hook: tabs from window.hqUniformAdminTabs (set before load, or pushed later) or registerTab replace the placeholders.
  async admin_external_tabs(browser) {
    const init = () => { window.hqUniformAdminTabs = [{ id: 'orders', label: 'Orders', render(el) { el.innerHTML = '<p id="x-orders">ops orders</p>'; } }]; };
    const s = await openUniforms(browser, { role: 'admin', init, block: ['js/uniforms-admin-ops.js'] });
    const { page } = s;
    await page.waitForSelector('#uni-admin-root #x-orders', { timeout: 4000 });
    await page.evaluate(() => window.hqUniformAdminTabs.push({ id: 'deductions', label: 'Deductions', render(el) { el.innerHTML = '<p id="x-ded">ops deductions</p>'; } }));
    await page.evaluate(() => hqUniformAdmin.registerTab({ id: 'allotments', label: 'Allotments', render(el) { el.innerHTML = '<p id="x-allot">ops allotments</p>'; } }));
    const tabs = await page.$$eval('#uni-admin-root [role=tab]', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(tabs) === JSON.stringify(['Orders', 'Catalog', 'Deductions', 'Allotments']), 'tabs ' + JSON.stringify(tabs));
    check(await page.$('#uni-admin-root #x-orders'), 'orders tab lost after re-render');
    await page.click('[data-uni-tab="deductions"]');
    check(await page.$('#uni-admin-root #x-ded'), 'pushed deductions tab not used');
    await page.evaluate(() => { hqUniformAdmin.tab = 'allotments'; });
    check(await page.$('#uni-admin-root #x-allot'), 'registered allotments tab not used');
    await page.click('[data-uni-tab="catalog"]');
    await page.waitForSelector('[data-uni-admin-item="t1"]');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Category tabs: All, then the managed list from hub_uniform_settings.categories in its order (matched without case),
  // then other item categories A-Z, then Other for the blank ones. Hidden items don't make a tab. Clicking a tab filters; arrows move between tabs; the pick is remembered.
  async category_tabs(browser) {
    const it = (id, name, category, extra = {}) => Object.assign({ id, name, description: '', image_path: null, price: 20, sizes: [], active: true, sort: 0, category }, extra);
    const items = [
      it('s1', 'Wool socks', 'Socks', { sort: 1 }),
      it('h1', 'Hoodie', 'Hoodies', { sort: 2 }),
      it('c1', 'Cap', 'Hats', { sort: 3 }),
      it('t1', 'Crew tee', 'T-shirts', { sort: 4 }),
      it('p1', 'Lanyard', '', { sort: 5 }),
      it('h2', 'Zip hoodie', 'hoodies', { sort: 6 }),
      it('a1', 'Apron', 'Aprons', { sort: 7 }),
      it('j1', 'Old jacket', 'Jackets', { sort: 8, active: false }),
    ];
    const categories = ['Hats', 'T-shirts', 'Hoodies', 'Jackets'];
    const s = await openUniforms(browser, { items, categories, init: () => { try { localStorage.removeItem('hh-uniform-tab'); } catch (e) {} } });
    const { page } = s;
    // Under 1024 px the catalog shows every item with no category tabs (approved phone mockup).
    if (await isPhone(page)) {
      check(!(await page.$('#uni-root [role=tablist]')), 'phone shows category tabs');
      check((await page.$$eval('#uni-root .uni-grid [data-uni-item]', els => els.filter(e => !e.hidden).length)) === 7, 'phone does not show every item');
      await s.close(); return;
    }
    const tabs = await page.$$eval('#uni-root [role=tablist] [role=tab]', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(tabs) === JSON.stringify(['All', 'Hats', 'T-shirts', 'Hoodies', 'Aprons', 'Socks', 'Other']), 'tabs ' + JSON.stringify(tabs));
    const shown = () => page.$$eval('#uni-root .uni-grid [data-uni-item]', els => els.filter(e => !e.hidden && e.offsetParent !== null).map(e => e.getAttribute('data-uni-item')));
    const selected = () => page.$$eval('#uni-root [role=tab][aria-selected="true"]', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(await selected()) === '["All"]', 'selected at start ' + JSON.stringify(await selected()));
    check((await shown()).length === 7, 'All shows ' + JSON.stringify(await shown()));
    await page.click('#uni-root [role=tab]:has-text("Hoodies")');
    await page.waitForTimeout(100);
    check(JSON.stringify(await shown()) === JSON.stringify(['h1', 'h2']), 'Hoodies shows ' + JSON.stringify(await shown()));
    check(JSON.stringify(await selected()) === '["Hoodies"]', 'selected ' + JSON.stringify(await selected()));
    check(await page.evaluate(() => localStorage.getItem('hh-uniform-tab')) === 'hoodies', 'tab not saved: ' + await page.evaluate(() => localStorage.getItem('hh-uniform-tab')));
    // Roving tabindex + arrows (with wrap) + Home.
    check(await page.$eval('#uni-root [role=tab][aria-selected="true"]', el => el.tabIndex === 0), 'selected tab not tabbable');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    check(JSON.stringify(await selected()) === '["Aprons"]', 'ArrowRight selected ' + JSON.stringify(await selected()));
    check(await page.evaluate(() => document.activeElement && document.activeElement.innerText.trim() === 'Aprons'), 'focus did not move to Aprons');
    check(JSON.stringify(await shown()) === '["a1"]', 'Aprons shows ' + JSON.stringify(await shown()));
    await page.click('#uni-root [role=tab]:has-text("Other")');
    await page.waitForTimeout(100);
    check(JSON.stringify(await shown()) === '["p1"]', 'Other shows ' + JSON.stringify(await shown()));
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    check(JSON.stringify(await selected()) === '["All"]', 'ArrowRight from the last tab ' + JSON.stringify(await selected()));
    check((await shown()).length === 7, 'All again shows ' + JSON.stringify(await shown()));
    // The tab panel is labelled by the selected tab.
    check(await page.$eval('#uni-root [role=tabpanel]', el => !!document.getElementById(el.getAttribute('aria-labelledby'))), 'tabpanel not labelled by a tab');
    // A remembered tab that no longer exists falls back to All; a remembered one that exists is restored.
    await page.click('#uni-root [role=tab]:has-text("Socks")');
    await page.evaluate(() => { window.__uniFx.tables.hub_uniform_items = window.__uniFx.tables.hub_uniform_items.filter(i => i.category !== 'Socks'); (window.__uniSubs.hub_uniform_items || []).forEach(f => f({})); });
    await page.waitForTimeout(700);
    check(JSON.stringify(await selected()) === '["All"]', 'after Socks disappeared ' + JSON.stringify(await selected()));
    check((await shown()).length === 6, 'All after Socks disappeared ' + JSON.stringify(await shown()));
    check(await noHScroll(page), 'horizontal scroll');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
    // Restored on the next visit.
    const s2 = await openUniforms(browser, { items, categories, init: () => { try { localStorage.setItem('hh-uniform-tab', 'hats'); } catch (e) {} } });
    const sel2 = await s2.page.$$eval('#uni-root [role=tab][aria-selected="true"]', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(sel2) === '["Hats"]', 'remembered tab not restored ' + JSON.stringify(sel2));
    check(!s2.errors.length, 'page errors: ' + s2.errors.join(' | '));
    await s2.close();
  },
  // No item has a category (missing or blank): no tab row, every item shown.
  async no_categories_no_tabs(browser) {
    const items = ITEMS.map((x, i) => Object.assign({}, x, i ? { category: '  ' } : {}));
    const s = await openUniforms(browser, { items });
    check(!(await s.page.$('#uni-root [role=tablist]')), 'tab row shown without categories');
    check((await s.page.$$('#uni-root .uni-grid [data-uni-item]')).length === 2, 'not every item shown');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Admin editor: Category is a real <select>: No category, the managed list in order, the item's own legacy category
  // (kept so it isn't lost), then "+ New category…". The catalog list shows the category next to the name.
  async admin_category_saved(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[0].category = 'T-shirts'; items[1].category = 'Polos';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    const label = await page.$eval('[data-uni-admin-item="t1"] .uni-admin-cat', el => el.innerText.trim()).catch(() => null);
    check(label === 'T-shirts', 'category label in the list ' + label);
    await openEdit(page, 'h1');
    check(await page.$eval('#uni-f-category', el => el.tagName) === 'SELECT', 'category is not a select');
    check(await page.$eval('#uni-f-category', el => getComputedStyle(el).backgroundImage.includes('svg')), 'select has no chevron');
    check(await page.$eval('#uni-f-category', el => el.value) === 'Polos', 'category not prefilled');
    const opts = await page.$$eval('#uni-f-category option', els => els.map(o => o.textContent));
    check(JSON.stringify(opts) === JSON.stringify(['No category', 'T-shirts', 'Hoodies', 'Jackets', 'Accessories', 'Polos', '＋ New category…']), 'options ' + JSON.stringify(opts));
    check(await page.$eval('#uni-f-cat-new', el => el.hidden), 'new-category row shown before New category… is picked');
    await page.selectOption('#uni-f-category', 'Hoodies');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const upd = await writes(page, 'update');
    check(upd.length === 1 && upd[0].values.category === 'Hoodies', 'update ' + JSON.stringify(upd.map(u => u.values)));
    await page.waitForTimeout(300);
    check(await page.$eval('[data-uni-admin-item="h1"] .uni-admin-cat', el => el.innerText.trim()).catch(() => null) === 'Hoodies', 'list label not updated');
    // A new item starts at No category and inserts ''.
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    await fillItem(page, { name: 'Beanie', price: 12, sizes: '' });
    check(await page.$eval('#uni-f-category', el => el.value === '' && el.selectedIndex === 0), 'new item not at No category');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const ins = await writes(page, 'insert');
    check(ins.length === 1 && ins[0].values.category === '', 'insert ' + JSON.stringify(ins.map(u => u.values)));
    check(!(await page.$('[data-uni-admin-item="' + ins[0].values.id + '"] .uni-admin-cat')), 'blank category shows a label');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Pick a category, save, reopen, change to another, save: both saved; the fixture row ends on the second.
  async category_select_change(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[0].category = 'T-shirts';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await openEdit(page, 't1');
    check(await page.$eval('#uni-f-category', el => el.value) === 'T-shirts', 'not prefilled');
    await page.selectOption('#uni-f-category', 'Jackets');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    await page.waitForTimeout(300);
    await openEdit(page, 't1');
    check(await page.$eval('#uni-f-category', el => el.value) === 'Jackets', 'reopened value ' + await page.$eval('#uni-f-category', el => el.value));
    await page.selectOption('#uni-f-category', 'Accessories');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const upd = (await writes(page, 'update')).map(u => u.values.category);
    check(JSON.stringify(upd) === '["Jackets","Accessories"]', 'updates ' + JSON.stringify(upd));
    check(await page.evaluate(() => window.__uniFx.tables.hub_uniform_items.find(i => i.id === 't1').category) === 'Accessories', 'row not updated');
    // And back to No category.
    await page.waitForTimeout(300);
    await openEdit(page, 't1');
    await page.selectOption('#uni-f-category', { index: 0 });
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    check((await writes(page, 'update')).pop().values.category === '', 'No category not saved');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // "+ New category…" shows a name field + Add; Enter (or Add) appends it to the managed list in settings and selects
  // it. An existing name (any case) just selects that one. Blank is an inline error; the field caps at 40.
  async category_new_inline(browser) {
    const s = await openAdmin(browser, {});
    const { page } = s;
    await openEdit(page, 'h1');
    await page.selectOption('#uni-f-category', { label: '＋ New category…' });
    await page.waitForSelector('#uni-f-cat-new:not([hidden])');
    check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'uni-f-cat-name'), 'name field not focused');
    check(await page.$eval('#uni-f-cat-name', el => el.maxLength) === 40, 'name not capped at 40');
    await page.fill('#uni-f-cat-name', '   ');
    await page.click('#uni-f-cat-add');
    await page.waitForTimeout(150);
    check((await itemDialogErrors(page)).some(e => /Enter a category name/.test(e)), 'no blank-name error ' + JSON.stringify(await itemDialogErrors(page)));
    check((await settingsWrites(page)).length === 0, 'saved a blank category');
    await page.fill('#uni-f-cat-name', '  Polos ');
    await page.press('#uni-f-cat-name', 'Enter');
    await page.waitForSelector('#uni-f-cat-new[hidden]', { state: 'attached', timeout: 3000 });
    check(await page.$eval('#uni-item-dialog', el => !el.hidden), 'Enter closed the dialog');
    const sw = await settingsWrites(page);
    check(sw.length === 1 && JSON.stringify(sw[0].values.categories) === JSON.stringify(['T-shirts', 'Hoodies', 'Jackets', 'Accessories', 'Polos']), 'settings ' + JSON.stringify(sw.map(w => w.values)));
    check(sw[0].ops.some(o => o[0] === 'eq' && o[1] === 'id' && o[2] === true), 'settings update not eq(id, true)');
    check(await page.$eval('#uni-f-category', el => el.value) === 'Polos', 'new category not selected');
    check((await writes(page, 'update')).length === 0, 'item saved before Save');
    // Existing name, other case: selects it, no write.
    await page.selectOption('#uni-f-category', { label: '＋ New category…' });
    await page.fill('#uni-f-cat-name', 'jackets');
    await page.click('#uni-f-cat-add');
    await page.waitForTimeout(150);
    check(await page.$eval('#uni-f-category', el => el.value) === 'Jackets', 'existing not selected');
    check((await settingsWrites(page)).length === 1, 'duplicate saved to settings');
    await page.selectOption('#uni-f-category', 'Polos');
    await page.click('#uni-f-save');
    await page.waitForSelector('#uni-item-dialog', { state: 'hidden', timeout: 4000 });
    const upd = await writes(page, 'update');
    check(upd.length === 1 && upd[0].values.category === 'Polos', 'update ' + JSON.stringify(upd.map(u => u.values)));
    // The new item editor lists it too.
    await page.waitForTimeout(300);
    await page.click('[data-uni-admin-add]');
    await page.waitForSelector('#uni-item-dialog:not([hidden])');
    const opts = await page.$$eval('#uni-f-category option', els => els.map(o => o.textContent));
    check(opts.includes('Polos'), 'new category missing later ' + JSON.stringify(opts));
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Categories manager: rename Hoodies -> Sweatshirts saves the list and renames the items (eq('category','Hoodies')).
  // Blank and duplicate (any case) names are inline errors and nothing is written.
  async category_manager_rename(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[0].category = 'T-shirts'; items[1].category = 'Hoodies';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await openManager(page);
    const names = () => page.$$eval('#uni-catm-list .uni-catm-name', els => els.map(e => e.value));
    check(JSON.stringify(await names()) === JSON.stringify(['T-shirts', 'Hoodies', 'Jackets', 'Accessories']), 'rows ' + JSON.stringify(await names()));
    const row = (i) => '#uni-catm-list [data-uni-catm-row="' + i + '"] .uni-catm-name';
    await page.fill(row(1), 't-SHIRTS');
    await page.click('#uni-catm-save');
    await page.waitForTimeout(150);
    check(await page.$eval('#uni-catm-err', el => !el.hidden && /twice/.test(el.innerText)), 'no duplicate error');
    check(await page.$eval(row(1), el => el.getAttribute('aria-invalid') === 'true'), 'duplicate row not marked');
    await page.fill(row(1), '   ');
    await page.click('#uni-catm-save');
    await page.waitForTimeout(150);
    check(await page.$eval('#uni-catm-err', el => !el.hidden && /Enter a category name/.test(el.innerText)), 'no blank error');
    check((await settingsWrites(page)).length === 0 && (await writes(page)).length === 0, 'wrote with errors');
    await page.fill(row(1), ' Sweatshirts ');
    await page.click('#uni-catm-save');
    await page.waitForSelector('#uni-cat-dialog', { state: 'hidden', timeout: 4000 });
    const sw = await settingsWrites(page);
    check(sw.length === 1 && JSON.stringify(sw[0].values.categories) === JSON.stringify(['T-shirts', 'Sweatshirts', 'Jackets', 'Accessories']), 'settings ' + JSON.stringify(sw.map(w => w.values)));
    const iw = await writes(page, 'update');
    check(iw.length === 1 && iw[0].values.category === 'Sweatshirts' && iw[0].ops.some(o => o[0] === 'eq' && o[1] === 'category' && o[2] === 'Hoodies'), 'item update ' + JSON.stringify(iw.map(w => w.ops)));
    await page.waitForTimeout(400);
    check(await page.$eval('[data-uni-admin-item="h1"] .uni-admin-cat', el => el.innerText.trim()).catch(() => null) === 'Sweatshirts', 'list label not renamed');
    const tabs = await page.$$eval('#uni-root [role=tablist] [role=tab]', els => els.map(e => e.innerText.trim()));
    if (!(await isPhone(page))) check(JSON.stringify(tabs) === JSON.stringify(['All', 'T-shirts', 'Sweatshirts']), 'staff tabs ' + JSON.stringify(tabs));   // phones: no tabs (approved mockup)
    // The editor uses the new list.
    await openEdit(page, 'h1');
    check(await page.$eval('#uni-f-category', el => el.value) === 'Sweatshirts', 'editor value');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // Manager: reorder with the arrows, delete (asks first; Cancel keeps it), add a category, Save. Deleted categories'
  // items move to No category (update category '' where category = old). A server error shows inline.
  async category_manager_delete_reorder(browser) {
    const items = JSON.parse(JSON.stringify(ITEMS)); items[0].category = 'T-shirts'; items[1].category = 'Hoodies';
    const s = await openAdmin(browser, { items });
    const { page } = s;
    await openManager(page);
    const names = () => page.$$eval('#uni-catm-list .uni-catm-name', els => els.map(e => e.value));
    await page.click('#uni-catm-list [data-uni-catm-row="0"] [data-catm="down"]');
    check(JSON.stringify(await names()) === JSON.stringify(['Hoodies', 'T-shirts', 'Jackets', 'Accessories']), 'after down ' + JSON.stringify(await names()));
    await page.click('#uni-catm-list [data-uni-catm-row="3"] [data-catm="up"]');
    check(JSON.stringify(await names()) === JSON.stringify(['Hoodies', 'T-shirts', 'Accessories', 'Jackets']), 'after up ' + JSON.stringify(await names()));
    // Delete T-shirts: Cancel keeps it.
    await page.click('#uni-catm-list [data-uni-catm-row="1"] [data-catm="delete"]');
    await page.waitForSelector('#uni-admin-confirm:not([hidden])');
    const msg = await page.$eval('#uni-admin-confirm-msg', el => el.innerText);
    check(msg === 'Delete T-shirts? Its items move to No category.', 'confirm ' + msg);
    check(await page.evaluate(() => { const c = document.getElementById('uni-admin-confirm'), m = document.getElementById('uni-cat-dialog'); return !!(m.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'confirm not above the manager');
    await page.click('#uni-admin-confirm [data-uni-confirm-cancel].btn-secondary');
    await page.waitForTimeout(100);
    check((await names()).includes('T-shirts'), 'Cancel deleted it');
    await page.click('#uni-catm-list [data-uni-catm-row="1"] [data-catm="delete"]');
    await page.waitForSelector('#uni-admin-confirm:not([hidden])');
    await page.click('#uni-admin-confirm-ok');
    await page.waitForTimeout(100);
    check(JSON.stringify(await names()) === JSON.stringify(['Hoodies', 'Accessories', 'Jackets']), 'after delete ' + JSON.stringify(await names()));
    check(await page.$eval('#uni-cat-dialog', el => !el.hidden), 'manager closed by the confirm');
    // Add: duplicate refused, new one appended.
    await page.fill('#uni-catm-new', 'hoodies');
    await page.click('#uni-catm-add');
    check(await page.$eval('#uni-catm-err', el => !el.hidden), 'duplicate add allowed');
    await page.fill('#uni-catm-new', 'Hats');
    await page.press('#uni-catm-new', 'Enter');
    check(JSON.stringify(await names()) === JSON.stringify(['Hoodies', 'Accessories', 'Jackets', 'Hats']), 'after add ' + JSON.stringify(await names()));
    // Server error: inline, dialog stays.
    await page.evaluate(() => { window.__uniFx.writeError = { message: 'permission denied' }; });
    await page.click('#uni-catm-save');
    await page.waitForTimeout(300);
    check(await page.$eval('#uni-catm-err', el => !el.hidden && /permission denied/.test(el.innerText)), 'server error not shown');
    check(await page.$eval('#uni-cat-dialog', el => !el.hidden), 'closed on error');
    await page.evaluate(() => { window.__uniFx.writeError = null; });
    await page.click('#uni-catm-save');
    await page.waitForSelector('#uni-cat-dialog', { state: 'hidden', timeout: 4000 });
    const sw = await settingsWrites(page);
    check(JSON.stringify(sw.pop().values.categories) === JSON.stringify(['Hoodies', 'Accessories', 'Jackets', 'Hats']), 'settings ' + JSON.stringify(sw));
    const iw = await writes(page, 'update');
    check(iw.length === 1 && iw[0].values.category === '' && iw[0].ops.some(o => o[0] === 'eq' && o[1] === 'category' && o[2] === 'T-shirts'), 'item update ' + JSON.stringify(iw.map(w => w.ops)));
    check(await page.evaluate(() => window.__uniFx.tables.hub_uniform_items.find(i => i.id === 't1').category) === '', 't1 not cleared');
    await page.waitForTimeout(400);
    const tabs = await page.$$eval('#uni-root [role=tablist] [role=tab]', els => els.map(e => e.innerText.trim()));
    if (!(await isPhone(page))) check(JSON.stringify(tabs) === JSON.stringify(['All', 'Hoodies', 'Other']), 'staff tabs ' + JSON.stringify(tabs));   // phones: no tabs (approved mockup)
    check(await noHScroll(page), 'horizontal scroll');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
};

module.exports = { signedInPage, uniFixtures, openUniforms, addItem, addStandardCart, ITEMS };
if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : [want];
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    if (!CASES[n]) { console.log('FAIL ' + n + ': unknown case'); failed++; continue; }
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
