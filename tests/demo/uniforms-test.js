// Demo mode, Uniforms area. Run: node tests/demo/uniforms-test.js   (PORT defaults to 8845)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8845);
const BAD = /Couldn.t|Not signed in|Try again/;

const CASES = {
  // Manager (admin) sees the catalog, their balance, and the admin tabs; every status has orders; the deduction queue is not empty.
  async uniforms(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo', wait: 1500 });
    await d.page.evaluate(() => window.goTo('uniforms')); await d.page.waitForTimeout(1800);
    const q = (sel) => d.page.evaluate((s) => document.querySelectorAll(s).length, sel);
    const text = () => d.page.evaluate(() => document.getElementById('uniforms').innerText);
    check(await q('#uniforms .uni-item') >= 6, 'catalog has fewer than 6 items');
    check(await q('#uniforms .uni-bal-bar') === 1, 'no balance card');
    check(await q('#uniforms .uni-order-lines') >= 1, 'no orders of my own');
    check(!BAD.test(await text()), 'error text on page: ' + (await text()).match(BAD));
    // Admin tabs
    check(await q('#uniforms [data-uni-tab]') >= 3, 'admin tabs missing');
    const tab = async (id) => { await d.page.click('#uniforms [data-uni-tab="' + id + '"]'); await d.page.waitForTimeout(1500); };
    const tabs = await d.page.evaluate(() => [...document.querySelectorAll('#uniforms [data-uni-tab]')].map(b => b.dataset.uniTab));
    check(tabs.includes('orders') && tabs.includes('allotments') && tabs.includes('deductions'), 'tabs: ' + tabs);
    await tab('orders');
    check(await q('#uniforms [data-uni-op-order]') >= 2, 'no pending orders to approve');
    const counts = {};
    for (const f of ['pending', 'ordered', 'delivered', 'declined']) {
      await d.page.click('#uniforms [data-uni-op-filter="' + f + '"]'); await d.page.waitForTimeout(250);
      counts[f] = await q('#uniforms [data-uni-op-order]');
      check(counts[f] >= 1, 'no ' + f + ' orders');
    }
    // Approve one pending order: it moves to Ordered
    await d.page.click('#uniforms [data-uni-op-filter="pending"]'); await d.page.waitForTimeout(250);
    await d.page.click('#uniforms [data-uni-op-act="ordered"]'); await d.page.waitForTimeout(1200);
    check(await q('#uniforms [data-uni-op-order]') === counts.pending - 1, 'approving did not remove it from Pending');
    await tab('deductions');
    check(await q('#uniforms [data-uni-op-deduct]') >= 1, 'nothing to deduct');
    await tab('allotments');
    check(await q('#uniforms [data-uni-op-staff]') >= 10, 'allotments list is short');
    check(!/—/.test(await d.page.evaluate(() => document.querySelector('.uni-op-fig strong').textContent)), 'balance missing for staff');
    check(!BAD.test(await text()), 'error text after tabs: ' + (await text()).match(BAD));
    check(!supabaseHits(d.requests).length, 'contacted Supabase');
    check(!d.errors.length, 'errors: ' + d.errors.join(' | '));
    await d.close();
  },
  // Tech side: balance, ordering, cancelling.
  async uniforms_tech(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo=tech', wait: 1500 });
    await d.page.evaluate(() => window.goTo('uniforms')); await d.page.waitForTimeout(1800);
    const q = (sel) => d.page.evaluate((s) => document.querySelectorAll(s).length, sel);
    check(await q('#uniforms .uni-item') >= 6, 'catalog missing');
    check(await q('#uniforms [data-uni-tab]') === 0, 'tech sees admin tabs');
    check(await q('#uniforms .uni-order-lines') >= 1, 'tech has no orders');
    const bal = await d.page.evaluate(() => hqUniforms && document.querySelector('.uni-bal-left').textContent);
    check(/\$\d/.test(bal), 'balance text: ' + bal);
    // Place an order through the app API and see it listed
    const before = await q('#uniforms .uni-order-lines');
    await d.page.evaluate(async () => {
      const row = await HubDB.client.from('hub_uniform_items').select('*').eq('active', true).order('sort');
      const hat = row.data.find(x => !(x.sizes || []).length) || row.data[0];
      const sz = (hat.sizes || [])[0];
      window.hqUniforms.cart.add(hat.id, sz ? sz.label : '', 1);
      await window.hqUniforms.place(true);
    });
    await d.page.waitForTimeout(1500);
    check(await q('#uniforms .uni-order-lines') === before + 1, 'new order not listed');
    // Cancel it
    await d.page.click('#uniforms [data-uni-cancel]'); await d.page.waitForTimeout(1200);
    check(!supabaseHits(d.requests).length, 'contacted Supabase');
    check(!d.errors.length, 'errors: ' + d.errors.join(' | '));
    await d.close();
  }
};

if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
