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
async function signedInPage(browser, { role = 'field', viewport = DEFAULT_VIEWPORT, fixtures = null } = {}) {
  const page = await browser.newPage({ viewport });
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
    const o = { select() { return o; }, in() { return o; }, eq() { return o; }, order() { return o; }, limit() { return o; }, like() { return o; }, gte() { return o; },
      maybeSingle: async () => ({ data: null }), then(r) { r({ data: [], error: null }); } };
    HubDB.client.from = (t) => {
      const rows = (window.__uniFx.tables || {})[t];
      if (!rows) return o;
      const failed = !Array.isArray(rows) && rows.error;
      const call = { kind: 'from', table: t, ops: [] };
      window.__uniCalls.push(call);
      const q = {};
      ['select', 'in', 'eq', 'order', 'limit', 'like', 'gte'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(a)); return q; }; });
      q.maybeSingle = async () => ({ data: rows[0] || null, error: null });
      q.then = (r) => r(failed ? { data: null, error: rows.error } : { data: JSON.parse(JSON.stringify(rows)), error: null });
      return q;
    };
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
function uniFixtures({ items = ITEMS, orders = [], allotment = 250, used = 88, order = { data: 'o-new' }, extraRpc = {}, savedCart, balanceRpc } = {}) {
  return { savedCart, tables: { hub_uniform_items: items, hub_uniform_orders: orders }, rpc: Object.assign({ hub_uniform_balance: balanceRpc || balance(allotment, used), hub_uniform_order: order, hub_uniform_cancel: { data: null } }, extraRpc) };
}
async function openUniforms(browser, opts = {}) {
  const s = await signedInPage(browser, { role: opts.role || 'field', viewport: opts.viewport, fixtures: uniFixtures(opts) });
  await s.page.evaluate(() => goTo('uniforms'));
  await s.page.waitForFunction(() => window.hqUniforms && document.querySelector('#uni-root .uni-page'), null, { timeout: 4000 });
  await s.page.waitForTimeout(150);
  return s;
}
// Adds an item through the card controls: size select, qty stepper, Add to order.
async function addItem(page, id, size, qty) {
  const card = `[data-uni-item="${id}"]`;
  if (size) await page.selectOption(card + ' select[data-uni-size]', size);
  for (let i = 1; i < qty; i++) await page.click(card + ' [data-uni-step="1"]');
  await page.click(card + ' [data-uni-add]');
}
async function addStandardCart(page) { await addItem(page, 't1', 'L', 2); await addItem(page, 'h1', 'XL', 1); }
const rootText = (page) => page.$eval('#uni-root', el => el.innerText);
const calls = (page) => page.evaluate(() => window.__uniCalls);
async function openConfirm(page) { await page.click('#uni-place'); await page.waitForSelector('#uni-confirm:not([hidden])', { timeout: 3000 }); }
const confirmText = (page) => page.$eval('#uni-confirm', el => el.innerText);
async function noHScroll(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }

const CASES = {
  // Sidebar has a Uniforms button; clicking it activates #uniforms with both mount points.
  async nav(browser) {
    const s = await signedInPage(browser, { role: 'field', viewport: { width: 1366, height: 900 } });   // the sidebar is desktop-only
    const { page } = s;
    const btn = await page.$('[data-go="uniforms"]');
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
    check(t.includes('$250.00 / year'), 'no "$250.00 / year" in: ' + t.slice(0, 300));
    check(t.includes('$162.00 left'), 'no "$162.00 left"');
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
    const mk = (id, status, created_at, total, extra = {}) => Object.assign({ id, staff_id: 'u1', employee: 'Test User', year: 2026, status, allotment: '250.00', total: String(total), allotment_used: String(total), overage: '0.00', auth_text: null, auth_at: null, note: null, decided_at: null, deducted_at: null, deduction_note: null, created_at }, extra);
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
    check(t.includes('No uniform items yet. Your manager will add them soon.'), 'empty state missing: ' + t.slice(0, 300));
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
    await s.page.click('#uni-place');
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
