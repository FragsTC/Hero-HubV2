// The React Products page (HeroHub_v104/src/products) on the built app in demo mode, with the database faked.
// js/products.js still loads the data and does the saves (window.hqProducts); these check the React side and its sheets.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/products/rproducts-test.js [case,...]
const path = require('path'), fs = require('fs');
const { check, open, calm, run } = require('../rpages/harness.js');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, 'r-' + n + '.png') });
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function fx(over) {
  return Object.assign({
    products: [
      { id: 'p1', name: 'Faucet cover', price: 12, earn: 3, carry: 4, low_at: 1, reorder_at: 10, active: true, pos: 1, photo: null },
      { id: 'p2', name: 'Downspout filter', price: 25, earn: 5, carry: 2, low_at: 0, reorder_at: 5, active: true, pos: 2, photo: 'products/p2.jpg' },
      { id: 'p3', name: 'Gutter stick', price: 8, earn: 2, carry: 0, low_at: 0, reorder_at: 0, active: false, pos: 3, photo: null }
    ],
    stock: [
      { product_id: 'p1', place: 'shop', qty: 8 }, { product_id: 'p1', place: 'Truck 1', qty: 1 }, { product_id: 'p1', place: 'Truck 2', qty: 3 },
      { product_id: 'p2', place: 'shop', qty: 20 }, { product_id: 'p2', place: 'Truck 2', qty: 2 }
    ],
    moves: [
      { id: 'm1', product_id: 'p1', from_place: null, to_place: 'shop', qty: 12, reason: 'Delivery came in', actor_name: 'Tim Cook', at: new Date().toISOString() },
      { id: 'm2', product_id: 'p2', from_place: 'shop', to_place: 'Truck 2', qty: 2, reason: 'Top-up', actor_name: 'Dana Ortiz', at: new Date(Date.now() - 864e5 * 2).toISOString() }
    ],
    sales: [
      { id: 's1', data: { customer: 'Ann Lee', address: '12 Oak St', employee: 'Dana Ortiz', status: 'approved', date: day(-1), products: [{ product_id: 'p1', qty: 2 }] }, created_by_name: 'Dana Ortiz', created_at: new Date().toISOString() },
      { id: 's2', data: { customer: 'Bo Park', status: 'submitted', date: day(0), products: [{ product_id: 'p2', name: 'Downspout filter', qty: 1 }] }, created_by_name: 'Sam Cole', created_at: new Date().toISOString() },
      { id: 's3', data: { customer: 'No products', status: 'approved', date: day(0), products: [] }, created_by_name: 'Sam Cole', created_at: new Date().toISOString() }
    ],
    tables: {
      hub_products: (c, f) => f.products,
      hub_stock: (c, f) => f.stock,
      hub_stock_moves: (c, f) => f.moves,
      hub_upsells: (c, f) => f.sales
    },
    rpc: {
      hub_stock_adjust: (a, f) => {
        const r = f.stock.find(x => x.product_id === a.p_product && x.place.toLowerCase() === a.p_place.toLowerCase());
        if (r) r.qty = a.p_qty; else f.stock.push({ product_id: a.p_product, place: a.p_place, qty: a.p_qty });
        return { data: null, error: null };
      },
      hub_product_save: (a, f) => { f.products.push(Object.assign({ id: 'p' + (f.products.length + 1) }, a.p)); return { data: null, error: null }; },
      hub_stock_topup: (a, f) => {
        let moved = 0;
        f.products.filter(p => p.active !== false).forEach(p => {
          let r = f.stock.find(x => x.product_id === p.id && x.place === a.p_truck);
          if (!r) { r = { product_id: p.id, place: a.p_truck, qty: 0 }; f.stock.push(r); }
          const n = Math.max(0, p.carry - r.qty); r.qty += n; moved += n;
        });
        return { data: [{ moved, missing: 0 }], error: null };
      },
      hub_upsell_sm_tick: () => ({ data: null, error: null })
    }
  }, over || {});
}
const ROOT = '#products-root';
async function page(browser, base, o = {}) {
  const d = await open(browser, base + '?demo' + (o.q || ''), Object.assign({}, o, { fx: fx(o.fx), screen: null }));
  await d.page.evaluate(o => {
    // Truck 1 and Truck 2 have drivers, so a low count there shows amber.
    window.empProfileData = [{ name: 'Sam Cole', truck: 'Truck 1' }, { name: 'Dana Ortiz', truck: 'Truck 2' }];
    if (o.truck) window.hhMyTruck = () => ({ assigned: true, truck: o.truck });
    if (o.morning != null) window.hqProducts.fn.morning = () => o.morning;
  }, { truck: o.truck || null, morning: o.morning == null ? null : o.morning });
  await d.page.evaluate(() => window.goTo('products'));
  await d.page.evaluate(fresh => fresh ? window.hqProducts.retry() : window.hqProducts.refresh(), !!o.fresh);
  await d.page.waitForSelector(ROOT + ' .pr-card, ' + ROOT + ' .pr-top', { timeout: 8000 }).catch(() => {});
  await d.page.waitForTimeout(500);
  return d;
}
const rpcs = (p, n) => p.evaluate(n => window.__calls.filter(c => c.kind === 'rpc' && c.name === n).map(c => c.args), n);
const sheetOpen = p => p.evaluate(() => !!document.querySelector('.rpr-layer .rc-sheet'));
const tab = (p, id) => p.click(ROOT + ' [data-rh-opt="' + id + '"]');

const CASES = {
  // A manager gets the React page: products in order with the hidden one last, shop and truck chips, amber where low.
  async desktop(browser, base) {
    const d = await page(browser, base), p = d.page;
    const s = await p.evaluate(() => {
      const r = document.getElementById('products-root');
      const rows = [...r.querySelectorAll('.pr-prod')];
      return {
        on: document.documentElement.classList.contains('hq-rproducts'), react: r.classList.contains('rpr') && !!r.querySelector('.rpr-page'),
        names: rows.map(a => a.querySelector('.pr-nm b').innerText + (a.classList.contains('is-off') ? '(off)' : '')).join(','),
        totals: rows.map(a => a.querySelector('.pr-tot b').innerText).join(','),
        chips: rows[0] && rows[0].querySelectorAll('.pr-cnt').length,
        shopLow: rows[0] && rows[0].querySelector('.pr-cnt.is-shop').classList.contains('is-low'),
        t1Low: rows[0] && rows[0].querySelector('.pr-cnt[data-place="Truck 1"]').classList.contains('is-low'),
        t3Low: rows[0] && rows[0].querySelector('.pr-cnt[data-place="Truck 3"]').classList.contains('is-low'),
        tabs: [...r.querySelectorAll('[data-rh-opt]')].map(b => b.innerText.replace(/\s+/g, ' ')).join('|'),
        acts: [...r.querySelectorAll('.pr-acts button')].map(b => b.innerText).join('|'),
        sub: rows[1] && rows[1].querySelector('.pr-nm small').innerText
      };
    });
    const c = await calm(p, ROOT);
    await shot(p, 'desktop');
    await d.close();
    check(s.on && s.react, 'not the React page: ' + JSON.stringify(s));
    check(s.names === 'Faucet cover,Downspout filter,Gutter stick(off)' && s.totals === '12,22,0', 'rows: ' + JSON.stringify(s));
    check(s.chips >= 6 && s.shopLow && s.t1Low && !s.t3Low, 'chips: ' + JSON.stringify(s));
    check(s.tabs === 'Stock|Service Minder 2|History' && s.acts === 'Top Up a Truck|Add Product', 'head: ' + JSON.stringify(s));
    check(s.sub === '$25 each, tech earns $5, carry 2', 'sub: ' + s.sub);
    check(!c.blur.length && !c.looping.length && !c.css.length, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Adjust: the sheet asks for a reason, Other needs a note, then saves through hub_stock_adjust and the chip updates.
  async adjust(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .pr-prod[data-pr-prod="p1"] .pr-cnt.is-shop'); await p.waitForTimeout(400);
    const s0 = await p.evaluate(() => ({ title: document.querySelector('.rpr-layer h2').innerText, val: document.getElementById('pr-adj-n').value, focus: document.activeElement && document.activeElement.id }));
    await p.click('.rpr-layer button:has-text("Save Count")'); await p.waitForTimeout(250);
    const e1 = await p.innerText('.rpr-layer .rc-err');
    await p.click('.rpr-layer [aria-label="One more"]'); await p.click('.rpr-layer [aria-label="One more"]');
    const diff = await p.innerText('.rpr-layer .pr-diff');
    await p.click('.rpr-layer [role="radio"][data-v="Other"]'); await p.waitForTimeout(200);
    await p.click('.rpr-layer button:has-text("Save Count")'); await p.waitForTimeout(250);
    const e2 = await p.innerText('.rpr-layer .rc-err');
    await p.click('.rpr-layer [role="radio"][data-v="Delivery came in"]'); await p.waitForTimeout(500);
    const note = await p.evaluate(() => !!document.getElementById('pr-adj-note'));
    await p.click('.rpr-layer button:has-text("Save Count")'); await p.waitForTimeout(900);
    const saves = await rpcs(p, 'hub_stock_adjust');
    const after = await p.evaluate(() => ({ chip: document.querySelector('#products-root .pr-prod[data-pr-prod="p1"] .pr-cnt.is-shop').innerText.replace(/\s+/g, ' '), low: document.querySelector('#products-root .pr-prod[data-pr-prod="p1"] .pr-cnt.is-shop').classList.contains('is-low') }));
    const open = await sheetOpen(p);
    await d.close();
    check(s0.title === 'Adjust Shop' && s0.val === '8' && s0.focus === 'pr-adj-n', 'sheet: ' + JSON.stringify(s0));
    check(/Pick why/.test(e1) && diff === '2 more than now' && /few words/.test(e2) && !note, 'checks: ' + [e1, diff, e2, note].join(' / '));
    check(saves.length === 1 && saves[0].p_product === 'p1' && saves[0].p_place === 'shop' && saves[0].p_qty === 10 && saves[0].p_reason === 'Delivery came in', 'save: ' + JSON.stringify(saves));
    check(!open && after.chip === 'Shop 10' && after.low, 'after: ' + JSON.stringify([open, after]));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Add a product: missing fields show in the sheet, then hub_product_save gets the numbers and the next position.
  async editor(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .pr-acts button:has-text("Add Product")'); await p.waitForTimeout(400);
    const title = await p.innerText('.rpr-layer h2');
    await p.click('.rpr-layer .rc-sheet-foot button:has-text("Add Product")'); await p.waitForTimeout(200);
    const e1 = await p.innerText('.rpr-layer .rc-err');
    await p.fill('#pr-ed-name', 'Window squeegee'); await p.fill('#pr-ed-price', '15'); await p.fill('#pr-ed-carry', '1.5');
    await p.click('.rpr-layer .rc-sheet-foot button:has-text("Add Product")'); await p.waitForTimeout(200);
    const e2 = await p.innerText('.rpr-layer .rc-err');
    await p.fill('#pr-ed-earn', '4'); await p.fill('#pr-ed-carry', '2');
    await p.click('.rpr-layer .rc-sheet-foot button:has-text("Add Product")'); await p.waitForTimeout(900);
    const saves = await rpcs(p, 'hub_product_save');
    const rows = await p.evaluate(() => [...document.querySelectorAll('#products-root .pr-prod .pr-nm b')].map(b => b.innerText).join(','));
    // Editing an existing product fills the form and keeps its id.
    await p.click(ROOT + ' .pr-prod[data-pr-prod="p2"] .pr-ph'); await p.waitForTimeout(400);
    const ed = await p.evaluate(() => ({ title: document.querySelector('.rpr-layer h2').innerText, name: document.getElementById('pr-ed-name').value, price: document.getElementById('pr-ed-price').value, on: document.getElementById('pr-ed-on').checked, img: !!document.querySelector('#pr-ed-ph img') }));
    await p.click('.rpr-layer button:has-text("Cancel")'); await p.waitForTimeout(400);
    const open = await sheetOpen(p);
    await d.close();
    check(title === 'Add Product' && /name/.test(e1) && /tech earns/.test(e2), 'checks: ' + [title, e1, e2].join(' / '));
    check(saves.length === 1 && saves[0].p_id === null && saves[0].p.name === 'Window squeegee' && saves[0].p.price === 15 && saves[0].p.earn === 4 && saves[0].p.carry === 2 && saves[0].p.pos === 4 && saves[0].p.active === true, 'save: ' + JSON.stringify(saves));
    check(/Window squeegee/.test(rows), 'new row: ' + rows);
    check(ed.title === 'Edit Downspout filter' && ed.name === 'Downspout filter' && ed.price === '25' && ed.on && ed.img, 'edit: ' + JSON.stringify(ed));
    check(!open, 'Cancel did not close');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Top up a truck: picks the first truck that needs something, lists it, and calls hub_stock_topup.
  async topup(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .pr-acts button:has-text("Top Up a Truck")'); await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({ pick: (document.querySelector('.rpr-layer [role="radio"][aria-checked="true"]') || {}).dataset.v,
      list: [...document.querySelectorAll('.rpr-layer .pr-top-l li')].map(l => l.innerText.replace(/\s+/g, ' ')).join('|'),
      chip: (document.querySelector('.rpr-layer [role="radio"][data-v="Truck 1"]') || {}).innerText }));
    await p.click('.rpr-layer [role="radio"][data-v="Truck 2"]'); await p.waitForTimeout(300);
    const l2 = await p.evaluate(() => [...document.querySelectorAll('.rpr-layer .pr-top-l li')].map(l => l.innerText.replace(/\s+/g, ' ')).join('|'));
    await p.click('.rpr-layer [role="radio"][data-v="Truck 1"]'); await p.waitForTimeout(200);
    await p.click('.rpr-layer button:has-text("Load Truck")'); await p.waitForTimeout(900);
    const calls = await rpcs(p, 'hub_stock_topup');
    const after = await p.evaluate(() => document.querySelector('#products-root .pr-prod[data-pr-prod="p1"] .pr-cnt[data-place="Truck 1"]').innerText.replace(/\s+/g, ' '));
    const open = await sheetOpen(p);
    await d.close();
    check(s.pick === 'Truck 1' && s.list === '3 Faucet covers|2 Downspout filters' && /Sam/.test(s.chip), 'sheet: ' + JSON.stringify(s));
    check(l2 === '1 Faucet cover', 'Truck 2 list: ' + l2);
    check(calls.length === 1 && calls[0].p_truck === 'Truck 1' && !open && after === 'Truck 1 4', 'load: ' + JSON.stringify([calls, open, after]));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Service Minder: sales with products only, oldest day first; a tick calls hub_upsell_sm_tick and the row moves to Entered.
  async service_minder(browser, base) {
    const d = await page(browser, base), p = d.page;
    await tab(p, 'sm'); await p.waitForTimeout(600);
    const s = await p.evaluate(() => ({ tab: document.querySelector('#products-root .rpr-page').dataset.rprTab,
      heads: [...document.querySelectorAll('#products-root .pr-gh')].map(h => h.innerText).join('|'),
      rows: [...document.querySelectorAll('#products-root .pr-smr')].map(r => r.querySelector('b').innerText + ':' + r.querySelector('.pr-sml').innerText).join('|'),
      fab: false }));
    await p.click(ROOT + ' .pr-smr[data-pr-sale="s1"] .pr-tick'); await p.waitForTimeout(700);
    const calls = await rpcs(p, 'hub_upsell_sm_tick');
    const left = await p.evaluate(() => [...document.querySelectorAll('#products-root .pr-smr')].map(r => r.dataset.prSale).join(','));
    const badge = await p.evaluate(() => (document.querySelector('#products-root [data-rh-opt="sm"] i') || {}).innerText);
    await p.click(ROOT + ' .pr-smv button:has-text("Entered")'); await p.waitForTimeout(500);
    const done = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#products-root .pr-smr.is-done')].map(r => r.dataset.prSale).join(','), head: (document.querySelector('#products-root .pr-gh') || {}).innerText }));
    await d.close();
    check(s.tab === 'sm' && s.heads === 'Yesterday|Today', 'heads: ' + JSON.stringify(s));
    check(s.rows === 'Ann Lee:Faucet cover × 2|Bo Park:Downspout filter × 1', 'rows: ' + s.rows);
    check(calls.length === 1 && calls[0].p_id === 's1' && calls[0].p_done === true, 'tick: ' + JSON.stringify(calls));
    check(left === 's2' && badge === '1', 'after tick: ' + left + ' / ' + badge);
    check(done.rows === 's1' && done.head === 'Ticked today', 'entered: ' + JSON.stringify(done));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // History: every movement, filtered by product and by place.
  async history(browser, base) {
    const d = await page(browser, base), p = d.page;
    await tab(p, 'history'); await p.waitForTimeout(600);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#products-root .pr-mv')].map(r => r.querySelector('b').innerText + ' ' + r.querySelector('.pr-mvn').innerText).join('|'));
    const all = await rows();
    await p.selectOption(ROOT + ' .pr-filters select >> nth=0', 'p2'); await p.waitForTimeout(400);
    const one = await rows();
    await p.selectOption(ROOT + ' .pr-filters select >> nth=0', ''); await p.selectOption(ROOT + ' .pr-filters select >> nth=1', 'Truck 4'); await p.waitForTimeout(400);
    const none = await p.evaluate(() => (document.querySelector('#products-root .pr-hist .hq-empty-t, #products-root .pr-hist h3, #products-root .pr-hist b') || {}).innerText);
    await d.close();
    check(all === 'Faucet cover, Into Shop +12|Downspout filter, Shop to Truck 2 2', 'all: ' + all);
    check(one === 'Downspout filter, Shop to Truck 2 2', 'by product: ' + one);
    check(/Nothing matches/.test(none || ''), 'by place: ' + none);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech sees their truck's counts and, in the morning, the top-up card; Loaded calls hub_stock_topup and the card goes.
  async tech(browser, base) {
    const d = await page(browser, base, { role: 'field', truck: 'Truck 2', morning: true }), p = d.page;
    await p.evaluate(() => window.hqProducts.refresh()); await p.waitForTimeout(500);
    const s = await p.evaluate(() => ({ tabs: !!document.querySelector('#products-root [data-rh-opt]'),
      title: (document.querySelector('#products-root .pr-truck h3') || {}).innerText,
      rows: [...document.querySelectorAll('#products-root .pr-tr')].map(r => r.querySelector('b').innerText + '=' + r.querySelector('.pr-on b').innerText).join('|'),
      top: [...document.querySelectorAll('#products-root .pr-top-l li')].map(l => l.innerText.replace(/\s+/g, ' ')).join('|') }));
    await shot(p, 'tech');
    await p.click(ROOT + ' .pr-top-b'); await p.waitForTimeout(900);
    const calls = await rpcs(p, 'hub_stock_topup');
    const after = await p.evaluate(() => ({ top: !!document.querySelector('#products-root .pr-top'), n: document.querySelector('#products-root .pr-tr .pr-on b').innerText }));
    await d.close();
    check(!s.tabs && s.title === 'Truck 2' && s.rows === 'Faucet cover=3|Downspout filter=2', 'tech: ' + JSON.stringify(s));
    check(s.top === '1 Add 1 Faucet cover', 'top-up: ' + s.top);
    check(calls.length === 1 && calls[0].p_truck === 'Truck 2' && !after.top && after.n === '4', 'loaded: ' + JSON.stringify([calls, after]));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the blue header leads with the job (reorder), and its Enter Sales button switches tabs.
  async phone(browser, base) {
    const d = await page(browser, base, { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({ hero: !!document.querySelector('#products-root .pgh.pgx-pr'), big: (document.querySelector('#products-root .pgh-big') || {}).innerText,
      sub: (document.querySelector('#products-root .pgh-sub') || {}).innerText, acts: [...document.querySelectorAll('#products-root .pgh-acts button')].map(b => b.innerText).join('|') }));
    await shot(p, 'phone');
    await p.click(ROOT + ' .pgh-acts button:has-text("Enter Sales")'); await p.waitForTimeout(600);
    const t = await p.evaluate(() => document.querySelector('#products-root .rpr-page').dataset.rprTab);
    await d.close();
    check(s.hero && /^1\s*product to reorder/.test(s.big) && /34 units in stock, 2 to enter/.test(s.sub) && s.acts === 'Reorder|Enter Sales', 'hero: ' + JSON.stringify(s));
    check(t === 'sm', 'tab: ' + t);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A failed load shows Try Again (which loads again); a database without the tables shows the setup note.
  async errors(browser, base) {
    const d = await page(browser, base, { fresh: true, fx: { tables: { hub_products: () => { throw new Error('Database down'); }, hub_stock: [] } } }), p = d.page;
    const e1 = await p.evaluate(() => (document.querySelector('#products-root .pr-card') || {}).innerText || '');
    await p.evaluate(() => { window.__fx.tables.hub_products = (c, f) => f.products; window.__fx.tables.hub_stock = (c, f) => f.stock; window.__fx.tables.hub_stock_moves = []; window.__fx.tables.hub_upsells = []; });
    await p.click(ROOT + ' button:has-text("Try Again")'); await p.waitForTimeout(800);
    const rows = await p.evaluate(() => document.querySelectorAll('#products-root .pr-prod').length);
    await d.close();
    const m = await page(browser, base, { fx: { tables: {} } }), q = m.page;
    const e2 = await q.evaluate(() => (document.querySelector('#products-root .pr-card') || {}).innerText || '');
    await m.close();
    check(/Couldn’t load products/.test(e1) && /Try Again/.test(e1), 'error: ' + e1);
    check(rows === 3, 'after Try Again: ' + rows);
    check(/Products aren’t set up yet/.test(e2), 'missing: ' + e2);
    check(!d.errors.length && !m.errors.length, d.errors.concat(m.errors).join(' | '));
  },
  // ?products=old: the previous page draws and the React one stays off on this device until ?products=new.
  async old_switch(browser, base) {
    const d = await page(browser, base, { q: '&products=old' }), p = d.page;
    const s = await p.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rproducts'), react: document.getElementById('products-root').classList.contains('rpr'),
      legacy: document.querySelectorAll('#products-root [data-pr-adj]').length, ls: localStorage.getItem('hq-products') }));
    await d.close();
    check(!s.cls && !s.react && s.legacy > 0, 'old page: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // With motion on: rows rise in, nothing blurs or loops, and the tabs' thumb slides.
  async motion(browser, base) {
    const d = await page(browser, base, { motion: true }), p = d.page;
    await tab(p, 'history'); await p.waitForTimeout(80);
    const mid = await p.evaluate(() => { const r = document.querySelector('#products-root .rpr-tab'); return r ? getComputedStyle(r).opacity : null; });
    await p.waitForTimeout(900);
    const c = await calm(p, ROOT);
    const end = await p.evaluate(() => getComputedStyle(document.querySelector('#products-root .rpr-tab')).opacity);
    await d.close();
    check(end === '1', 'tab did not settle: ' + mid + ' -> ' + end);
    check(!c.blur.length && !c.looping.length && !c.css.length, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  }
};
run(CASES, 8882);
