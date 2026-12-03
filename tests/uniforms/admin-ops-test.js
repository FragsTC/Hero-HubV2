// Uniforms admin tabs (Orders, Deductions, Allotments) and the profile summary line. Run from the repo root:
//   node tests/uniforms/admin-ops-test.js <case>|all [phone|desktop] [light|dark]
// Needs the app served at BASE (default http://127.0.0.1:8791/, i.e. python3 -m http.server 8791 in HeroHub_v104).
// The tab renderers are tested on their own: when #uni-admin-root has a tab framework (js/uniforms-admin.js) the
// test clicks its tab; otherwise it calls the registered tab's render(el) into a test container.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8791/';
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1300, height: 900 } };
const DEFAULT_VIEWPORT = VIEWPORTS[process.argv[3]] || { width: 1366, height: 900 };
const THEME = process.argv[4] === 'dark' ? 'dark' : 'light';
const SHOTS = process.env.SHOTS || '';   // a folder: save a screenshot per case there

// Opens a page signed in as a stubbed user with the data layer faked (copied from ui-test.js, plus writes).
// fixtures: tables: { name: rows | { error } }, rpc: { name: { data, error, delay } | { byStaff: { id: resp } } },
// staff: [...] (HubDB.staff), profilesMap: { id: profile } (HubDB.getMap('hub_profiles')).
// Every client.from(table) chain and client.rpc(name, args) is recorded in window.__uniCalls. Set window.__uniOnRpc
// (name, args) in the page to change fixtures when an RPC runs (e.g. mark an order deducted).
async function signedInPage(browser, { role = 'admin', viewport = DEFAULT_VIEWPORT, fixtures = null } = {}) {
  const page = await browser.newPage({ viewport, colorScheme: THEME });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|supabase|WebSocket/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  // ADMIN_JS=<path>: serve that file as js/uniforms-admin.js (to run against Task 5's tab framework).
  if (process.env.ADMIN_JS) await page.route(/\/js\/uniforms-admin\.js/, r => r.fulfill({ contentType: 'application/javascript', body: require('fs').readFileSync(process.env.ADMIN_JS, 'utf8') }));
  await page.goto(BASE + '?t=' + Date.now());
  await page.waitForTimeout(600);
  await page.evaluate(({ role, fx, theme }) => {
    try { document.documentElement.setAttribute('data-theme', theme); localStorage.removeItem('hh-uniform-cart:u1'); } catch (e) {}
    window.__uniFx = fx || { tables: {}, rpc: {} };
    window.__uniCalls = [];
    window.__uniSubs = {};
    const copy = (v) => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    HubDB.getMap = async (t) => (t === 'hub_profiles' && window.__uniFx.profilesMap) ? copy(window.__uniFx.profilesMap) : {};
    HubDB.list = async () => [];
    HubDB.subscribe = (t, cb) => { (window.__uniSubs[t] = window.__uniSubs[t] || []).push(cb); return () => {}; };
    HubDB.fileUrl = async () => '';
    HubDB.staffDirectory = async () => copy(window.__uniFx.staff || []);
    HubDB.staff = async () => copy(window.__uniFx.staff || []);
    HubDB.put = async (t, id, d) => d;
    const OPS = ['select', 'in', 'eq', 'neq', 'order', 'limit', 'like', 'gte', 'gt', 'is', 'upsert', 'update', 'insert', 'delete'];
    const o = {}; OPS.forEach(k => { o[k] = () => o; }); o.maybeSingle = async () => ({ data: null }); o.then = (r) => r({ data: [], error: null });
    HubDB.client.from = (t) => {
      const rows = (window.__uniFx.tables || {})[t];
      if (!rows) return o;
      const call = { kind: 'from', table: t, ops: [] };
      window.__uniCalls.push(call);
      const q = {};
      OPS.forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(copy(a))); return q; }; });
      const write = () => call.ops.some(op => ['upsert', 'update', 'insert', 'delete'].includes(op[0]));
      const res = () => {
        const cur = (window.__uniFx.tables || {})[t];
        const failed = !Array.isArray(cur) && cur.error;
        const wErr = (window.__uniFx.writeError || {})[t];
        if (write()) return wErr ? { data: null, error: wErr } : { data: null, error: null };
        if (failed) return { data: null, error: cur.error };
        // Reads honour .in / .gt / .is filters and .limit (other filters and .order are ignored).
        let out = copy(cur);
        call.ops.forEach(op => {
          if (op[0] === 'in') out = out.filter(r => op[2].includes(r[op[1]]));
          if (op[0] === 'gt') out = out.filter(r => Number(r[op[1]]) > Number(op[2]));
          if (op[0] === 'is') out = out.filter(r => (r[op[1]] == null ? null : r[op[1]]) === op[2]);
        });
        const lim = call.ops.filter(op => op[0] === 'limit')[0];
        if (lim) out = out.slice(0, lim[1]);
        return { data: out, error: null };
      };
      q.maybeSingle = async () => { const r = res(); return { data: r.data ? (r.data[0] || null) : null, error: r.error }; };
      q.single = q.maybeSingle;
      q.then = (r, j) => Promise.resolve(res()).then(r, j);
      return q;
    };
    HubDB.client.rpc = async (name, args) => {
      window.__uniCalls.push({ kind: 'rpc', name, args: copy(args || {}) });
      let f = (window.__uniFx.rpc || {})[name];
      if (f && f.byStaff) f = f.byStaff[(args || {}).p_staff] || f.byStaff['*'];
      if (f && f.delay) await new Promise(r => setTimeout(r, f.delay));
      if (!(f && f.error) && typeof window.__uniOnRpc === 'function') window.__uniOnRpc(name, copy(args || {}));
      if (!f) return { data: null, error: null };
      return { data: f.data === undefined ? null : copy(f.data), error: f.error || null };
    };
    window.authUser = { uid: 'u1', username: 'Test User', role };
    document.body.classList.add('hub-authenticated');
    const l = document.getElementById('login'); if (l) l.style.display = 'none';
    try { hhAfterSignIn(); } catch (e) {}
  }, { role, fx: fixtures, theme: THEME });
  await page.waitForTimeout(1200);
  return { page, errors, close: () => page.close() };
}
function check(cond, msg) { if (!cond) throw new Error(msg); }

// ---------- fixtures ----------
const YEAR = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric' }).format(new Date()));
let lineId = 1;
const line = (item_name, size, qty, unit_price) => ({ id: lineId++, item_name, size, qty, unit_price: String(unit_price), line_total: String(unit_price * qty) });
const mk = (id, staff_id, employee, status, created_at, total, overage, lines, extra = {}) => Object.assign({
  id, staff_id, employee, year: YEAR, status, allotment: '250.00', total: String(total), allotment_used: String(total - overage), overage: String(overage),
  auth_text: overage ? 'I authorize Window Hero to deduct $' + overage.toFixed(2) + ' from my paycheck for this uniform order.' : null, auth_at: overage ? created_at : null,
  note: null, decided_at: null, deducted_at: null, deducted_by: null, deduction_note: null, created_at, hub_uniform_order_lines: lines }, extra);
function orders() {
  lineId = 1;
  return [
    mk('o1', 'u2', 'Alex Rivera', 'pending', YEAR + '-11-30T15:00:00Z', 81, 31, [line('Crew tee', 'L', 2, 18), line('Hoodie', 'XL', 1, 45)]),
    mk('o2', 'u3', 'Bea Chen', 'ordered', YEAR + '-11-28T15:00:00Z', 45, 0, [line('Hoodie', 'M', 1, 45)]),
    mk('o3', 'u4', 'Cal Ortiz', 'delivered', YEAR + '-11-20T15:00:00Z', 90, 20, [line('Hoodie', 'L', 2, 45)]),
    mk('o4', 'u3', 'Bea Chen', 'declined', YEAR + '-11-10T15:00:00Z', 18, 0, [line('Crew tee', 'S', 1, 18)], { note: 'Out of stock' }),
    mk('o5', 'u2', 'Alex Rivera', 'ordered', YEAR + '-10-05T15:00:00Z', 60, 15, [line('Jacket', 'L', 1, 60)], { deducted_at: YEAR + '-10-20T15:00:00Z', deducted_by: 'u1', deduction_note: 'Paycheck Oct 24' }),
    mk('o6', 'u4', 'Cal Ortiz', 'pending', YEAR + '-11-29T15:00:00Z', 45, 10, [line('Hoodie', 'XL', 1, 45)]),
    mk('o7', 'u2', 'Alex Rivera', 'cancelled', YEAR + '-09-01T15:00:00Z', 36, 0, [line('Crew tee', 'M', 2, 18)]),
    mk('o8', 'u5', 'Dana Moss', 'ordered', YEAR + '-11-25T15:00:00Z', 62.5, 12.5, [line('Crew tee', 'XL', 1, 18), line('Beanie', '', 1, 44.5)]),
  ];
}
const STAFF = [
  { user_id: 'u1', display_name: 'Test User', role: 'admin', active: true, email: 't@x.test' },
  { user_id: 'u2', display_name: 'Alex Rivera', role: 'field', active: true, email: 'a@x.test' },
  { user_id: 'u3', display_name: 'Bea Chen', role: 'field', active: true, email: 'b@x.test' },
  { user_id: 'u9', display_name: 'Gone Person', role: 'field', active: false, email: 'g@x.test' },
];
const bal = (allotment, used) => ({ data: [{ year: YEAR, allotment, used, remaining: Math.max(allotment - used, 0) }] });
function fx(extra = {}) {
  return Object.assign({
    staff: STAFF,
    tables: {
      hub_uniform_orders: orders(),
      hub_uniform_allotments: [{ staff_id: 'u2', yearly: '300.00', year_amount: null, year_amount_year: null }, { staff_id: 'u3', yearly: null, year_amount: '125.00', year_amount_year: YEAR }],
      hub_uniform_settings: [{ id: true, default_allotment: '250.00' }],
      hub_uniform_items: [],
    },
    rpc: { hub_uniform_balance: { byStaff: { u1: bal(250, 88), u2: bal(300, 45), u3: bal(125, 125), '*': bal(250, 0) } } },
  }, extra);
}

// Shows one admin tab and returns the selector of the element it rendered into.
async function openTab(page, id) {
  await page.evaluate(() => goTo('uniforms'));
  await page.waitForTimeout(400);
  const sel = await page.evaluate(async (id) => {
    const r = document.getElementById('uni-admin-root');
    const btn = r && r.querySelector('[data-uni-tab="' + id + '"]');
    if (btn) { btn.click(); return '#uni-admin-panel'; }
    const tab = (window.hqUniformAdminTabs || []).filter(t => t.id === id)[0];
    if (!tab) throw new Error('no registered tab ' + id);
    let el = document.getElementById('ops-test-panel');
    if (!el) { el = document.createElement('div'); el.id = 'ops-test-panel'; r.appendChild(el); }
    tab.render(el);
    return '#ops-test-panel';
  }, id);
  await page.waitForTimeout(500);
  return sel;
}
const text = (page, sel) => page.$eval(sel, el => el.innerText);
const calls = (page) => page.evaluate(() => window.__uniCalls);
const rpcs = async (page, name) => (await calls(page)).filter(c => c.kind === 'rpc' && c.name === name);
const writes = async (page, table) => (await calls(page)).filter(c => c.kind === 'from' && c.table === table && c.ops.some(o => ['upsert', 'update', 'insert'].includes(o[0])));
async function noHScroll(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }
async function shot(page, name, full = true) { if (SHOTS) await page.screenshot({ path: SHOTS + '/ops-' + name + '-' + (process.argv[3] || 'default') + '-' + THEME + '.png', fullPage: full }); }
async function rowIds(page, sel) { return page.$$eval(sel + ' [data-uni-op-order]', els => els.map(e => e.getAttribute('data-uni-op-order'))); }
async function finish(s) { check(await noHScroll(s.page), 'horizontal scroll'); check(!s.errors.length, 'page errors: ' + s.errors.join(' | ')); await s.close(); }

const CASES = {
  // Chips All / Pending / Ordered / Delivered / Declined filter the list. Rows show employee, date, lines, total, overage badge.
  async orders_tab_filters(browser) {
    const s = await signedInPage(browser, { fixtures: fx() });
    const p = await openTab(s.page, 'orders');
    const chips = await s.page.$$eval(p + ' [data-uni-op-filter]', els => els.map(e => e.getAttribute('data-uni-op-filter') + ':' + e.innerText.replace(/\s+/g, ' ').trim()));
    check(chips.map(c => c.split(':')[1].replace(/\s*\d+$/, '')).join() === 'All,Pending,Ordered,Delivered,Declined', 'chips ' + chips);
    const want = { all: ['o1', 'o6', 'o2', 'o8', 'o3', 'o4', 'o5', 'o7'], pending: ['o1', 'o6'], ordered: ['o2', 'o8', 'o5'], delivered: ['o3'], declined: ['o4'] };
    for (const f of Object.keys(want)) {
      await s.page.click(p + ' [data-uni-op-filter="' + f + '"]');
      await s.page.waitForTimeout(100);
      const ids = await rowIds(s.page, p);
      check(JSON.stringify(ids.slice().sort()) === JSON.stringify(want[f].slice().sort()), f + ' shows ' + ids);
      check(await s.page.$eval(p + ' [data-uni-op-filter="' + f + '"]', e => e.getAttribute('aria-pressed') === 'true'), f + ' chip not pressed');
    }
    await s.page.click(p + ' [data-uni-op-filter="pending"]');
    const o1 = await text(s.page, p + ' [data-uni-op-order="o1"]');
    check(o1.includes('Alex Rivera'), 'no employee: ' + o1);
    check(o1.includes('Nov 30, ' + YEAR), 'no date: ' + o1);
    check(o1.includes('2× Crew tee (L), 1× Hoodie (XL)'), 'no lines summary: ' + o1);
    check(o1.includes('$81.00'), 'no total');
    check((await s.page.$eval(p + ' [data-uni-op-order="o1"] .uni-op-over', e => e.innerText.trim())) === '$31.00 payroll', 'overage badge');
    check(!(await s.page.$(p + ' [data-uni-op-order="o2"] .uni-op-over')), 'badge on an order without overage');
    await shot(s.page, 'orders');
    await finish(s);
  },
  // Pending: Ordered + Decline. Ordered: Delivered + Decline. Decline asks for an optional note.
  async status_actions(browser) {
    const s = await signedInPage(browser, { fixtures: fx({ rpc: Object.assign(fx().rpc, { hub_uniform_set_status: { data: null } }) }) });
    const p = await openTab(s.page, 'orders');
    await s.page.click(p + ' [data-uni-op-filter="all"]');
    const btns = (id) => s.page.$$eval(p + ' [data-uni-op-order="' + id + '"] [data-uni-op-act]', els => els.map(e => e.getAttribute('data-uni-op-act') + ':' + e.innerText.trim()));
    check(JSON.stringify(await btns('o1')) === JSON.stringify(['ordered:Ordered', 'declined:Decline']), 'pending buttons ' + await btns('o1'));
    check(JSON.stringify(await btns('o2')) === JSON.stringify(['delivered:Delivered', 'declined:Decline']), 'ordered buttons ' + await btns('o2'));
    // Delivered but not deducted yet: still declinable (the server allows delivered -> declined).
    check(JSON.stringify(await btns('o3')) === JSON.stringify(['declined:Decline']), 'delivered buttons ' + await btns('o3'));
    check((await btns('o4')).length === 0 && (await btns('o7')).length === 0, 'buttons on finished orders');
    await s.page.click(p + ' [data-uni-op-order="o1"] [data-uni-op-act="ordered"]');
    await s.page.waitForTimeout(300);
    let r = await rpcs(s.page, 'hub_uniform_set_status');
    check(r.length === 1 && r[0].args.p_order === 'o1' && r[0].args.p_status === 'ordered', 'ordered rpc ' + JSON.stringify(r));
    await s.page.click(p + ' [data-uni-op-order="o2"] [data-uni-op-act="declined"]');
    await s.page.waitForSelector('#uni-op-dialog:not([hidden]) textarea');
    await s.page.waitForTimeout(500); await shot(s.page, 'decline-dialog', false);
    check((await rpcs(s.page, 'hub_uniform_set_status')).length === 1, 'declined before confirming');
    await s.page.fill('#uni-op-dialog textarea', 'Size not available');
    await s.page.click('#uni-op-dialog [data-uni-op-confirm]');
    await s.page.waitForTimeout(300);
    r = await rpcs(s.page, 'hub_uniform_set_status');
    check(r.length === 2 && r[1].args.p_order === 'o2' && r[1].args.p_status === 'declined' && r[1].args.p_note === 'Size not available', 'decline rpc ' + JSON.stringify(r[1]));
    check(await s.page.$eval('#uni-op-dialog', e => e.hidden), 'dialog still open');
    // Without a note: p_note is null. A server refusal shows its message.
    await s.page.evaluate(() => { window.__uniFx.rpc.hub_uniform_set_status = { error: { message: 'This deduction was already taken. Handle the refund outside the app.' } }; });
    await s.page.click(p + ' [data-uni-op-order="o1"] [data-uni-op-act="declined"]');
    await s.page.waitForSelector('#uni-op-dialog:not([hidden])');
    await s.page.click('#uni-op-dialog [data-uni-op-confirm]');
    await s.page.waitForTimeout(300);
    r = await rpcs(s.page, 'hub_uniform_set_status');
    check(r[2].args.p_note === null, 'empty note not null: ' + JSON.stringify(r[2]));
    check((await text(s.page, '#uni-op-dialog')).includes('This deduction was already taken. Handle the refund outside the app.'), 'server message not shown');
    await s.page.click('#uni-op-dialog [data-uni-op-close]');
    await finish(s);
  },
  // A deducted order never offers Decline.
  async decline_hidden_after_deduction(browser) {
    const s = await signedInPage(browser, { fixtures: fx() });
    const p = await openTab(s.page, 'orders');
    await s.page.click(p + ' [data-uni-op-filter="ordered"]');
    check(await s.page.$(p + ' [data-uni-op-order="o5"]'), 'o5 not listed');
    check(!(await s.page.$(p + ' [data-uni-op-order="o5"] [data-uni-op-act="declined"]')), 'Decline shown on a deducted order');
    check(await s.page.$(p + ' [data-uni-op-order="o5"] [data-uni-op-act="delivered"]'), 'Delivered missing on a deducted order');
    check(await s.page.$(p + ' [data-uni-op-order="o8"] [data-uni-op-act="declined"]'), 'Decline missing on an undeducted order');
    await finish(s);
  },
  // To deduct (with a total), Upcoming, Mark deducted with a note, collapsed Deducted history.
  async deductions_tab(browser) {
    const s = await signedInPage(browser, { fixtures: fx({ rpc: Object.assign(fx().rpc, { hub_uniform_mark_deducted: { data: null } }) }) });
    const p = await openTab(s.page, 'deductions');
    const ids = (g) => s.page.$$eval(p + ' [data-uni-op-group="' + g + '"] [data-uni-op-order]', els => els.map(e => e.getAttribute('data-uni-op-order')));
    check(JSON.stringify((await ids('todo')).sort()) === '["o3","o8"]', 'to deduct ' + await ids('todo'));
    check(JSON.stringify(await ids('upcoming')) === '["o1","o6"]', 'upcoming ' + await ids('upcoming'));
    check(JSON.stringify(await ids('done')) === '["o5"]', 'deducted ' + await ids('done'));
    const todo = await text(s.page, p + ' [data-uni-op-group="todo"]');
    check(/To deduct/i.test(todo) && todo.includes('$32.50'), 'to deduct total missing: ' + todo);
    check(todo.indexOf('$32.50') < todo.indexOf('Cal Ortiz') && todo.indexOf('$32.50') < todo.indexOf('Dana Moss'), 'total is not at the top');
    check((await text(s.page, p + ' [data-uni-op-group="upcoming"]')).includes('Upcoming'), 'no Upcoming heading');
    check(await s.page.$eval(p + ' [data-uni-op-group="done"]', e => e.tagName === 'DETAILS' && !e.open), 'history not collapsed');
    check(!(await s.page.$(p + ' [data-uni-op-group="upcoming"] [data-uni-op-deduct]')), 'Mark deducted on a pending order');
    await shot(s.page, 'deductions');
    await s.page.evaluate(() => { window.__uniOnRpc = (name, a) => { if (name === 'hub_uniform_mark_deducted') { const o = window.__uniFx.tables.hub_uniform_orders.filter(x => x.id === a.p_order)[0]; o.deducted_at = new Date().toISOString(); o.deducted_by = 'u1'; o.deduction_note = a.p_note; } }; });
    await s.page.click(p + ' [data-uni-op-order="o3"] [data-uni-op-deduct]');
    await s.page.waitForSelector('#uni-op-dialog:not([hidden]) textarea');
    check((await text(s.page, '#uni-op-dialog')).includes('$20.00'), 'dialog does not show the amount');
    await s.page.fill('#uni-op-dialog textarea', 'split over 2 checks');
    await s.page.click('#uni-op-dialog [data-uni-op-confirm]');
    await s.page.waitForTimeout(500);
    const r = await rpcs(s.page, 'hub_uniform_mark_deducted');
    check(r.length === 1 && r[0].args.p_order === 'o3' && r[0].args.p_note === 'split over 2 checks', 'rpc ' + JSON.stringify(r));
    check(JSON.stringify(await ids('todo')) === '["o8"]', 'o3 still in To deduct');
    check(JSON.stringify((await ids('done')).sort()) === '["o3","o5"]', 'o3 not in Deducted: ' + await ids('done'));
    check((await text(s.page, p + ' [data-uni-op-group="todo"]')).includes('$12.50'), 'total not updated');
    await s.page.click(p + ' [data-uni-op-group="done"] summary');
    check((await text(s.page, p + ' [data-uni-op-group="done"]')).includes('split over 2 checks'), 'deduction note not in history');
    await shot(s.page, 'deductions-history');
    await finish(s);
  },
  // Default (250) saves to settings; per-person yearly / this-year amounts, used and left; blank writes null.
  async allotments_tab(browser) {
    const s = await signedInPage(browser, { fixtures: fx() });
    const p = await openTab(s.page, 'allotments');
    check((await s.page.$eval(p + ' #uni-op-default', e => e.value)) === '250', 'default field ' + await s.page.$eval(p + ' #uni-op-default', e => e.value));
    await s.page.fill(p + ' #uni-op-default', '275');
    await s.page.click(p + ' [data-uni-op-save-default]');
    await s.page.waitForTimeout(300);
    let w = await writes(s.page, 'hub_uniform_settings');
    check(w.length === 1 && JSON.stringify(w[0].ops.filter(o => o[0] !== 'select')) === JSON.stringify([['update', { default_allotment: 275 }], ['eq', 'id', true]]), 'settings write ' + JSON.stringify(w));
    const rows = await s.page.$$eval(p + ' [data-uni-op-staff]', els => els.map(e => e.getAttribute('data-uni-op-staff')));
    check(JSON.stringify(rows) === '["u2","u3","u1"]', 'staff rows (active only, by name) ' + rows);
    const row = (id) => p + ' [data-uni-op-staff="' + id + '"]';
    check((await s.page.$eval(row('u1') + ' [data-uni-op-yearly]', e => e.placeholder)) === 'Default', 'yearly placeholder');
    check((await s.page.$eval(row('u2') + ' [data-uni-op-yearly]', e => e.value)) === '300', 'u2 yearly');
    check((await s.page.$eval(row('u3') + ' [data-uni-op-year]', e => e.value)) === '125', 'u3 this-year');
    check(await s.page.$(row('u1') + ' label'), 'no labels');
    const u2 = await text(s.page, row('u2'));
    check(u2.includes('This year only') && u2.includes('$45.00') && u2.includes('$255.00'), 'u2 used/left: ' + u2);
    const u3 = await text(s.page, row('u3'));
    check(u3.includes('$125.00') && u3.includes('$0.00'), 'u3 used/left: ' + u3);
    await shot(s.page, 'allotments');
    // A this-year amount: year_amount + year_amount_year.
    await s.page.fill(row('u1') + ' [data-uni-op-year]', '125');
    await s.page.click(row('u1') + ' [data-uni-op-save]');
    await s.page.waitForTimeout(300);
    w = await writes(s.page, 'hub_uniform_allotments');
    let up = w.length && w[w.length - 1].ops.filter(o => o[0] === 'upsert')[0];
    check(up && JSON.stringify(up[1]) === JSON.stringify({ staff_id: 'u1', yearly: null, year_amount: 125, year_amount_year: YEAR }) && JSON.stringify(up[2]) === JSON.stringify({ onConflict: 'staff_id' }), 'this-year upsert ' + JSON.stringify(up));
    // Clearing both fields writes nulls.
    await s.page.fill(row('u2') + ' [data-uni-op-yearly]', '');
    await s.page.click(row('u2') + ' [data-uni-op-save]');
    await s.page.waitForTimeout(300);
    w = await writes(s.page, 'hub_uniform_allotments');
    up = w[w.length - 1].ops.filter(o => o[0] === 'upsert')[0];
    check(JSON.stringify(up[1]) === JSON.stringify({ staff_id: 'u2', yearly: null, year_amount: null, year_amount_year: null }), 'clear upsert ' + JSON.stringify(up));
    await s.page.fill(row('u3') + ' [data-uni-op-year]', '');
    await s.page.fill(row('u3') + ' [data-uni-op-yearly]', '200.5');
    await s.page.click(row('u3') + ' [data-uni-op-save]');
    await s.page.waitForTimeout(300);
    w = await writes(s.page, 'hub_uniform_allotments');
    up = w[w.length - 1].ops.filter(o => o[0] === 'upsert')[0];
    check(JSON.stringify(up[1]) === JSON.stringify({ staff_id: 'u3', yearly: 200.5, year_amount: null, year_amount_year: null }), 'clear this-year upsert ' + JSON.stringify(up));
    // A bad amount is refused before anything is written.
    const before = (await writes(s.page, 'hub_uniform_allotments')).length;
    await s.page.fill(row('u1') + ' [data-uni-op-yearly]', '-5');
    await s.page.click(row('u1') + ' [data-uni-op-save]');
    await s.page.waitForTimeout(200);
    check((await writes(s.page, 'hub_uniform_allotments')).length === before, 'wrote a negative amount');
    check((await text(s.page, row('u1'))).includes('Enter an amount'), 'no validation message');
    await finish(s);
  },
  // Your own profile shows "Uniforms: $162.00 left of $250.00"; someone else's shows nothing for a field tech.
  async profile_line_self(browser) {
    const profilesMap = { p1: { id: 'p1', name: 'Test User', staffId: 'u1' }, p2: { id: 'p2', name: 'Alex Rivera', staffId: 'u2' } };
    const s = await signedInPage(browser, { role: 'field', fixtures: fx({ profilesMap }) });
    await s.page.evaluate(() => goTo('profiles'));
    await s.page.waitForTimeout(1200);
    const detail = (name) => s.page.evaluate((name) => { const r = [...document.querySelectorAll('#emp-profile-grid tr.emp-row')].filter(tr => tr.innerText.includes(name))[0]; return r ? r.nextElementSibling.textContent : null; }, name);
    const mine = await detail('Test User');
    check(mine && mine.includes('Uniforms: $162.00 left of $250.00'), 'own profile line: ' + mine);
    const other = await detail('Alex Rivera');
    check(other !== null && !other.includes('Uniforms'), 'other profile shows uniforms: ' + other);
    check(!(await rpcs(s.page, 'hub_uniform_balance')).some(c => c.args.p_staff === 'u2'), 'fetched someone else\'s balance');
    const direct = await s.page.evaluate(() => hqUniformProfileLine({ staffId: 'u1' }));
    check(direct === '<div><strong>Uniforms:</strong> $162.00 left of $250.00</div>', 'returned html ' + direct);
    check((await s.page.evaluate(() => hqUniformProfileLine({ staffId: 'u2' }))) === '', 'non-empty for someone else');
    await s.page.click('#emp-profile-grid tr.emp-row');
    await shot(s.page, 'profile-self');
    await finish(s);
  },
  // Admins see everyone's line with an Edit link that opens the Allotments tab on that person.
  async profile_line_admin(browser) {
    const profilesMap = { p1: { id: 'p1', name: 'Test User', staffId: 'u1' }, p2: { id: 'p2', name: 'Alex Rivera', staffId: 'u2' }, p3: { id: 'p3', name: 'No Login' } };
    const s = await signedInPage(browser, { role: 'admin', fixtures: fx({ profilesMap }) });
    await s.page.evaluate(() => goTo('profiles'));
    await s.page.waitForTimeout(1200);
    const other = await s.page.evaluate(() => { const r = [...document.querySelectorAll('#emp-profile-grid tr.emp-row')].filter(tr => tr.innerText.includes('Alex Rivera'))[0]; return r.nextElementSibling.textContent; });
    check(other.includes('Uniforms: $255.00 left of $300.00'), 'admin view of u2: ' + other);
    check(other.includes('Edit'), 'no Edit link');
    check((await s.page.evaluate(() => hqUniformProfileLine({ name: 'No Login' }))) === '', 'line for a profile without a login');
    await s.page.evaluate(() => { const r = [...document.querySelectorAll('#emp-profile-grid tr.emp-row')].filter(tr => tr.innerText.includes('Alex Rivera'))[0]; r.click(); });
    await shot(s.page, 'profile-admin');
    await s.page.evaluate(() => { const r = [...document.querySelectorAll('#emp-profile-grid tr.emp-row')].filter(tr => tr.innerText.includes('Alex Rivera'))[0]; r.nextElementSibling.querySelector('[data-uni-prof-edit]').click(); });
    await s.page.waitForTimeout(900);
    check(await s.page.evaluate(() => document.getElementById('uniforms').classList.contains('active')), 'Uniforms screen not opened');
    const focused = await s.page.evaluate(() => { const a = document.activeElement; const row = a && a.closest('[data-uni-op-staff]'); return row ? row.getAttribute('data-uni-op-staff') + ':' + a.hasAttribute('data-uni-op-yearly') : 'none'; });
    check(focused === 'u2:true', 'focused ' + focused);
    await finish(s);
  },
  // A failed orders query shows the server message and a retry.
  async load_error(browser) {
    const f = fx(); f.tables.hub_uniform_orders = { error: { message: 'orders unavailable' } };
    const s = await signedInPage(browser, { fixtures: f });
    const p = await openTab(s.page, 'orders');
    const t = await text(s.page, p);
    check(t.includes('orders unavailable') && /Try again/.test(t), 'no error: ' + t);
    await finish(s);
  },
  // The framework reuses one panel element for every tab: going back to Orders shows Orders, not Deductions.
  async tab_switch_back(browser) {
    const s = await signedInPage(browser, { fixtures: fx() });
    check(await s.page.evaluate(() => !!(window.hqUniformAdmin && hqUniformAdmin.registerTab)), 'real tab framework not loaded');
    await openTab(s.page, 'orders');
    await openTab(s.page, 'deductions');
    check(await s.page.$('#uni-admin-panel [data-uni-op-group="todo"]'), 'Deductions not shown');
    await openTab(s.page, 'orders');
    await s.page.waitForTimeout(400);
    check((await s.page.$$('#uni-admin-panel [data-uni-op-filter]')).length === 5, 'order filter chips missing after switching back');
    check(await s.page.isVisible('#uni-admin-panel [data-uni-op-order="o1"] [data-uni-op-act="ordered"]'), 'order actions missing after switching back');
    check(!(await s.page.$('#uni-admin-panel [data-uni-op-group]')), 'Deductions content on the Orders tab');
    await finish(s);
  },
  // A live hub_uniform_orders event only repaints the order tabs, and only while one of them is showing.
  async live_event_other_tabs(browser) {
    const s = await signedInPage(browser, { fixtures: fx() });
    const fire = async () => { await s.page.evaluate(() => (window.__uniSubs.hub_uniform_orders || []).forEach(cb => cb({ eventType: 'UPDATE' }))); await s.page.waitForTimeout(800); };
    await openTab(s.page, 'orders');
    await openTab(s.page, 'deductions');
    check((await s.page.evaluate(() => (window.__uniSubs.hub_uniform_orders || []).length)) > 0, 'no live subscription');
    await openTab(s.page, 'catalog');
    check(await s.page.$('#uni-admin-panel [data-uni-admin-add]'), 'Catalog not shown');
    await fire();
    check(await s.page.$('#uni-admin-panel [data-uni-admin-add]'), 'Catalog replaced after a live order event');
    check(!(await s.page.$('#uni-admin-panel .uni-op')), 'order content painted over Catalog');
    await openTab(s.page, 'allotments');
    check((await s.page.$$('#uni-admin-panel [data-uni-op-staff]')).length === 3, 'Allotments not shown');
    await fire();
    check((await s.page.$$('#uni-admin-panel [data-uni-op-staff]')).length === 3, 'Allotments replaced after a live order event');
    check(!(await s.page.$('#uni-admin-panel [data-uni-op-group], #uni-admin-panel [data-uni-op-filter]')), 'order content painted over Allotments');
    // While Orders is showing, the event still reloads it.
    await openTab(s.page, 'orders');
    const before = (await calls(s.page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_orders').length;
    await fire();
    check((await calls(s.page)).filter(c => c.kind === 'from' && c.table === 'hub_uniform_orders').length > before, 'Orders not reloaded on a live event');
    check((await s.page.$$('#uni-admin-panel [data-uni-op-filter]')).length === 5, 'Orders view lost after a live event');
    await finish(s);
  },
  // A slow balance answer that arrives after leaving Allotments doesn't repaint it over the new tab.
  async slow_balance_no_repaint(browser) {
    const s = await signedInPage(browser, { fixtures: fx() });
    await openTab(s.page, 'orders');
    // Slow down the balances only once the staff view (which also reads a balance) has loaded.
    await s.page.evaluate(() => { const b = window.__uniFx.rpc.hub_uniform_balance.byStaff; Object.keys(b).forEach(k => { b[k].delay = 1500; }); });
    await openTab(s.page, 'allotments');
    check(await s.page.$('#uni-admin-panel [data-uni-op-staff]'), 'Allotments not shown');
    await openTab(s.page, 'orders');
    await s.page.waitForTimeout(2000);
    check((await s.page.$$('#uni-admin-panel [data-uni-op-filter]')).length === 5, 'Orders chips gone after the balances came back');
    check(!(await s.page.$('#uni-admin-panel [data-uni-op-staff]')), 'Allotments painted over Orders');
    await finish(s);
  },
  // "To deduct" comes from its own uncapped query: an old order outside the newest 500 still shows.
  async to_deduct_uncapped(browser) {
    const f = fx();
    const filler = [];
    for (let i = 0; i < 500; i++) filler.push(mk('f' + i, 'u3', 'Bea Chen', 'declined', YEAR + '-12-01T10:00:00Z', 18, 0, [line('Crew tee', 'S', 1, 18)]));
    const old = mk('old1', 'u2', 'Alex Rivera', 'delivered', (YEAR - 1) + '-06-01T15:00:00Z', 70, 25, [line('Jacket', 'L', 1, 70)]);
    f.tables.hub_uniform_orders = filler.concat(orders(), [old]);
    const s = await signedInPage(browser, { fixtures: f });
    const p = await openTab(s.page, 'orders');
    await s.page.click(p + ' [data-uni-op-filter="all"]');
    check(!(await s.page.$(p + ' [data-uni-op-order="old1"]')), 'test setup: old1 should be outside the capped list');
    await openTab(s.page, 'deductions');
    const ids = await s.page.$$eval(p + ' [data-uni-op-group="todo"] [data-uni-op-order]', els => els.map(e => e.getAttribute('data-uni-op-order')));
    check(ids.includes('old1') && ids.includes('o3') && ids.includes('o8'), 'To deduct incomplete: ' + ids);
    check((await text(s.page, p + ' [data-uni-op-group="todo"]')).includes('$57.50'), 'To deduct total does not include the old order');
    await finish(s);
  },
  // The "Loading…" placeholder is filled even when the profile cache is replaced while the balance loads.
  async profile_placeholder_cache_reset(browser) {
    const f = fx();
    f.rpc.hub_uniform_balance.byStaff.u1 = Object.assign(bal(250, 88), { delay: 800 });
    const s = await signedInPage(browser, { role: 'field', fixtures: f });
    await s.page.waitForTimeout(500);
    await s.page.evaluate(() => {
      const d = document.createElement('div'); d.id = 'prof-test'; document.body.appendChild(d);
      d.innerHTML = hqUniformProfileLine({ staffId: 'u1' });
    });
    const first = await text(s.page, '#prof-test');
    check(/Loading/.test(first), 'test setup: expected a placeholder, got ' + first);
    // The staff view reloads mid-fetch, which drops the cached entry.
    await s.page.evaluate(() => hqUniforms.load().catch(() => {}));
    await s.page.waitForTimeout(1500);
    const after = await text(s.page, '#prof-test');
    check(after.includes('Uniforms: $162.00 left of $250.00') && !/Loading/.test(after), 'placeholder stuck: ' + after);
    await finish(s);
  },
};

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
