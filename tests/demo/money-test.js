// Demo mode money pages: Checks, Touch-Ups, Upsells, Products, Bids, Residential Quote, Reports (js/demo/seed-money.js).
// Run: node tests/demo/money-test.js [case,...]   (PORT defaults to 8843)
const { chromium } = require('playwright');
const path = require('path');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
const APP = path.join(__dirname, '..', '..', 'HeroHub_v104');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8843);
const BAD_TEXT = /Couldn.t|Not signed in|Try again/;

// A fresh HQDemo in Node with the crew and this area's seeder loaded.
function nodeDemo() {
  delete globalThis.HQDemo;
  for (const f of ['demo-client.js', 'demo-seed.js', 'seed-money.js']) {
    const p = path.join(APP, 'js', 'demo', f);
    delete require.cache[require.resolve(p)];
    require(p);
  }
  return globalThis.HQDemo;
}
const dayOf = (r) => String((r.data && (r.data.date || r.data.reported)) || r.check_date || r.created_at).slice(0, 10);

// [page id, selector of the main list, what it shows]
const PAGES = [
  ['checks', '.ck-row', 'checks'],
  ['touchups', '.tu-open-tbl .tu-tr', 'open touch-ups'],
  ['touchup', '.sb-inv', 'touch-up quote form'],
  ['upsells', '.up-item', 'upsells'],
  ['products', '.pr-prod', 'products'],
  ['bids', '[data-bq-open]', 'bids'],
  ['reports', '#hq-reports .pc-r', 'reports'],
  ['pricing', '#rq-saved li', 'saved quotes']
];

const CASES = {
  // Node: every table is filled, with open, overdue and finished rows, and this week has rows.
  async data_shape() {
    const D = nodeDemo();
    const now = new Date(2027, 1, 1); // a Monday and the 1st of a month
    const st = D.seedFor(now);
    for (const t of ['hub_checks', 'hub_check_settings', 'hub_callbacks', 'hub_touchup_problems', 'hub_upsells', 'hub_products', 'hub_bids', 'hub_res_quotes', 'hub_incidents', 'hub_expenses', 'hub_upsell_goals', 'crews', 'crew_days'])
      check((st[t] || []).length > 0, t + ' is empty');
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7).getTime();
    for (const t of ['hub_checks', 'hub_upsells', 'hub_callbacks'])
      check(st[t].some((r) => Date.parse(r.created_at) >= monday), t + ' has nothing this week');
    const day0 = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const today = day0(0);
    check(st.hub_checks.some((r) => r.status === 'out' && r.remind_on < today), 'no overdue check');
    check(st.hub_checks.some((r) => r.status === 'out' && r.remind_on >= today), 'no check still on time');
    check(st.hub_checks.some((r) => r.status === 'received' && r.received_at), 'no received check');
    const up = (s) => st.hub_upsells.filter((r) => r.data.status === s).length;
    check(up('approved') > 20 && up('submitted') > 0 && up('declined') > 0, 'upsell statuses missing');
    check(st.hub_upsells.some((r) => r.data.products && r.data.products.length), 'no upsell with products');
    const tu = (s) => st.hub_callbacks.filter((r) => r.data.status === s).length;
    check(tu('open') > 0 && tu('scheduled') > 0 && tu('fixed') > 10, 'touch-up statuses missing');
    check(st.hub_callbacks.some((r) => r.data.status === 'open' && r.data.reported <= day0(-2)), 'no overdue touch-up');
    const bs = new Set(st.hub_bids.map((r) => r.status));
    for (const s of ['new', 'reviewing', 'bidding', 'submitted', 'won', 'lost', 'passed']) check(bs.has(s), 'no ' + s + ' bid');
    const ps = new Set(st.hub_touchup_problems.map((r) => r.status));
    for (const s of ['investigating', 'measuring', 'worked', 'didnt_work']) check(ps.has(s), 'no ' + s + ' problem');
    const names = new Set(st.hub_staff.map((s) => s.display_name));
    for (const r of st.hub_checks) check(names.has(r.created_by_name), 'check by unknown person ' + r.created_by_name);
    for (const r of st.hub_upsells) check(names.has(r.created_by_name), 'upsell by unknown person ' + r.created_by_name);
    const real = /Dylan Harris|Ryan Sheridan|Tim Cook/;
    check(!real.test(JSON.stringify(st.hub_checks) + JSON.stringify(st.hub_callbacks) + JSON.stringify(st.hub_upsells)), 'real staff name in the data');
  },
  // Node: the rpcs change the store and answer in the shape the pages read.
  async rpcs_node() {
    const D = nodeDemo();
    const st = D.buildStore(); const ctx = D.ctx;
    const out = st.hub_checks.find((r) => r.status === 'out');
    await D.rpcs.hub_check_receive({ p_id: out.id }, ctx);
    check(out.status === 'received' && out.received_at && out.received_by_name, 'receive did not mark it');
    await D.rpcs.hub_check_receive({ p_id: out.id, p_undo: true }, ctx);
    check(out.status === 'out' && !out.received_at, 'undo did not reopen it');
    const g = await D.rpcs.hub_upsell_goal({ p_month: ctx.day(0).slice(0, 7) }, ctx);
    check(g.goal > 0 && g.sold > 0, 'goal shape ' + JSON.stringify(g));
    const sv = await D.rpcs.hub_upsell_goal_save({ p_month: ctx.day(0).slice(0, 7), p_amount: 12345 }, ctx);
    check(sv.goal === 12345, 'goal save ' + JSON.stringify(sv));
    const sub = st.hub_upsells.find((r) => r.data.status === 'submitted');
    await D.rpcs.hub_upsell_status({ p_id: sub.id, p_status: 'declined', p_note: 'Already on the invoice' }, ctx);
    check(sub.data.status === 'declined' && sub.data.managerNote === 'Already on the invoice' && sub.data.decidedBy, 'decline did not stick');
    const n = st.hub_upsells.length;
    const id = await D.rpcs.hub_upsell_log({ p_data: { staff_id: ctx.me.user_id, employee: ctx.me.display_name, service: 'Gutter cleaning', amount: 200, customer: 'Test Customer', address: '1 Test St', date: ctx.day(0), status: 'submitted' } }, ctx);
    check(typeof id === 'string' && st.hub_upsells.length === n + 1, 'log did not add');
    await D.rpcs.hub_upsell_delete({ p_id: id }, ctx);
    check(st.hub_upsells.length === n, 'delete did not remove');
    const pid = await D.rpcs.hub_touchup_problem_save({ p_id: null, p: { title: 'Test problem', cause: 'streaks', status: 'investigating', owner: ctx.me.user_id } }, ctx);
    check(st.hub_touchup_problems.some((r) => r.id === pid && r.owner_name), 'problem not saved');
    await D.rpcs.hub_touchup_problem_delete({ p_id: pid }, ctx);
    check(!st.hub_touchup_problems.some((r) => r.id === pid), 'problem not deleted');
    await D.rpcs.hub_dash_priority_set({ p_body: JSON.stringify({ title: 'Urgent Now' }) }, ctx);
    const pr = st.hub_content.find((r) => r.id === 'dash.priority');
    check(pr && JSON.parse(pr.data.body).title === 'Urgent Now', 'priority card not saved');
  },
  // Browser, manager at 1440: every page opens with content, no errors, no error text, nothing sent to Supabase.
  async pages_manager(browser, base) {
    for (const [id, sel, what] of PAGES) {
      const d = await openDemo(browser, { base, path: '/?demo', wait: 1200 });
      await d.page.evaluate((id) => window.goTo(id), id);
      await d.page.waitForTimeout(1800);
      const st = await d.page.evaluate(({ id, sel }) => ({ n: document.querySelectorAll(sel).length, text: (document.getElementById(id) || document.body).innerText, shown: !!document.querySelector('#' + id + '.active') }), { id, sel });
      await d.page.screenshot({ path: path.join(__dirname, 'shots', 'money-' + id + '-1440.png') });
      await d.close();
      check(st.shown, id + ': page did not open');
      check(st.n >= 1, id + ': no ' + what + ' (' + sel + ')');
      check(!BAD_TEXT.test(st.text), id + ': error text: ' + (st.text.match(BAD_TEXT) || [''])[0]);
      check(!d.errors.length, id + ': errors ' + d.errors.join(' | '));
      check(!supabaseHits(d.requests).length, id + ': contacted Supabase');
    }
  },
  // Browser, tech: sees their own checks, touch-ups and upsells.
  async pages_tech(browser, base) {
    for (const [id, sel, what] of [['checks', '.ck-row', 'own checks'], ['touchups', '.tu-row', 'own touch-ups'], ['upsells', '.up-item', 'own upsells'], ['products', '.pr-tr', 'truck products']]) {
      const d = await openDemo(browser, { base, path: '/?demo=tech', viewport: { width: 1440, height: 900 }, wait: 1200 });
      await d.page.evaluate((id) => window.goTo(id), id);
      await d.page.waitForTimeout(1800);
      const st = await d.page.evaluate(({ id, sel }) => ({ n: document.querySelectorAll(sel).length, text: (document.getElementById(id) || document.body).innerText }), { id, sel });
      await d.close();
      check(st.n >= 1, 'tech ' + id + ': no ' + what + ' (' + sel + ')');
      check(!BAD_TEXT.test(st.text), 'tech ' + id + ': error text');
      check(!d.errors.length, 'tech ' + id + ': errors ' + d.errors.join(' | '));
    }
  },
  // Browser: approve a waiting upsell in the page, and mark a check received; both show the change.
  async actions_work(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo', wait: 1200 });
    const p = d.page;
    await p.evaluate(() => window.goTo('upsells')); await p.waitForTimeout(1800);
    const before = await p.evaluate(() => HQDemo.store.hub_upsells.filter((r) => r.data.status === 'submitted').length);
    const id = await p.evaluate(() => HQDemo.store.hub_upsells.find((r) => r.data.status === 'submitted').id);
    await p.evaluate((id) => HubDB.client.rpc('hub_upsell_status', { p_id: id, p_status: 'approved', p_note: null }), id);
    const after = await p.evaluate(() => HQDemo.store.hub_upsells.filter((r) => r.data.status === 'submitted').length);
    check(after === before - 1, 'approve did not change the store');
    await p.evaluate(() => window.goTo('checks')); await p.waitForTimeout(1500);
    const cid = await p.evaluate(() => HQDemo.store.hub_checks.find((r) => r.status === 'out').id);
    await p.evaluate((cid) => HubDB.client.rpc('hub_check_receive', { p_id: cid }), cid);
    check(await p.evaluate((cid) => HQDemo.store.hub_checks.find((r) => r.id === cid).status, cid) === 'received', 'receive did not change the store');
    check(!/Not available in the demo/.test(await p.evaluate(() => document.body.innerText)), 'got the not-available snack');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.close();
  }
};

if (require.main === module) (async () => {
  require('fs').mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browserCases = names.filter((n) => CASES[n].length > 0);
  let srv = null, browser = null;
  if (browserCases.length) { srv = await startServer(PORT); browser = await chromium.launch(); }
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv && srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  if (browser) await browser.close();
  if (srv) srv.stop();
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
