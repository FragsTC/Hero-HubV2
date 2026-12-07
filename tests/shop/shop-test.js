// Shop theme (Settings > Appearance > Shop; css/shop.css, js/shop.js) against a faked database.
// Run: BASE=http://127.0.0.1:8821/ node shop/shop-test.js
// Covers: picking Shop in Settings sets dark + data-skin, survives a reload (first paint in index.html), Home gets the
// Live pill, countdown, podium (from hub_points) and ticker only in Shop, picking Light removes everything, the Duo dock
// looks the same in Shop as in Dark, and desktop gets the row above the dashboard grid.
const { chromium } = require('playwright');
const { open } = require('../mobdash/mobdash-test.js');
function check(c, m) { if (!c) throw new Error(m); }
const dock = (p) => p.evaluate(() => [...document.querySelectorAll('.m3-nav.md-pillnav, .hq-dk-act, .hq-dk-base')].map(e => { const s = getComputedStyle(e); return [e.className.toString().split(' ')[0], s.backgroundColor, s.backgroundImage, s.right, s.bottom, s.width].join('|'); }).join('\n'));
const CASES = {
  async settings_and_reload(b) {
    const { page, errors } = await open(b, 'manager', { theme: 'dark' });
    await page.evaluate(() => window.goTo('settings')); await page.waitForTimeout(900);
    const opts = await page.$$eval('[data-st-theme]', bs => bs.map(x => x.getAttribute('data-st-theme')));
    check(opts.join() === 'light,dark,shop,system', 'Appearance should offer light, dark, shop, system: ' + opts);
    await page.click('[data-st-theme="shop"]'); await page.waitForTimeout(700);
    const st = await page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.skin, localStorage.getItem('hh-theme-mode'), localStorage.getItem('hh-theme')].join());
    check(st === 'dark,shop,shop,dark', 'picking Shop: ' + st);
    await page.reload(); await page.waitForTimeout(500);
    check(await page.evaluate(() => document.documentElement.dataset.skin === 'shop' && document.documentElement.dataset.theme === 'dark'), 'Shop should survive a reload');
    await page.evaluate(() => window.hhSetThemeMode('light')); await page.waitForTimeout(500);
    const off = await page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.hasAttribute('data-skin'), localStorage.getItem('hh-theme-mode')].join());
    check(off === 'light,false,', 'picking Light should drop Shop: ' + off);
    check(!errors.length, 'errors: ' + errors.join(' | '));
  },
  async home_parts(b) {
    const { page, errors } = await open(b, 'manager', { theme: 'dark' });
    check(!(await page.$('.shop-block')), 'no Shop parts in Dark');
    await page.evaluate(() => window.hhSetThemeMode('shop')); await page.waitForTimeout(1200);
    const t = await page.evaluate(() => (document.querySelector('#mdash .shop-block') || {}).innerText || '');
    check(/Live/.test(t) && /Week ends in/.test(t), 'Live + countdown missing: ' + t);
    check(/Marcus L\.[\s\S]*30/.test(t) && /Tim C\.[\s\S]*18/.test(t) && /Kevin R\.[\s\S]*6/.test(t), 'podium should show Marcus 30, Tim 18, Kevin 6: ' + t);
    check(/leads the week with 30 points/.test(t), 'ticker missing');
    const order = await page.evaluate(() => { const h = document.querySelector('#mdash > .md-hero'); return h && h.nextElementSibling && h.nextElementSibling.classList.contains('shop-block'); });
    check(order, 'Shop parts should sit right under the header');
    await page.evaluate(() => window.hqMobDash.refresh()); await page.waitForTimeout(800);
    check((await page.$$('#mdash .shop-block')).length === 1, 'a Home refresh should keep one copy of the Shop parts');
    await page.click('#mdash [data-shop-go="leaderboard"]'); await page.waitForTimeout(800);
    check(await page.evaluate(() => (document.querySelector('.screen.active') || {}).id === 'leaderboard'), 'Leaderboard link should open the Leaderboard');
    await page.evaluate(() => window.hhSetThemeMode('dark')); await page.waitForTimeout(500);
    check(!(await page.$('.shop-block')), 'leaving Shop should remove the parts');
    check(!errors.length, 'errors: ' + errors.join(' | '));
  },
  async duo_dock_unchanged(b) {
    const { page } = await open(b, 'manager', { theme: 'dark', viewport: { width: 453, height: 667 } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
    await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(600);
    const before = await dock(page);
    check(before.length > 0, 'Duo dock not found');
    await page.evaluate(() => window.hhSetThemeMode('shop')); await page.waitForTimeout(700);
    const after = await dock(page);
    check(before === after, 'Duo dock should look the same in Shop:\n' + before + '\n---\n' + after);
  },
  async desktop_row(b) {
    const { page, errors } = await open(b, 'manager', { theme: 'dark', viewport: { width: 1440, height: 900 } });
    await page.evaluate(() => window.hhSetThemeMode('shop')); await page.waitForTimeout(1200);
    const ok = await page.evaluate(() => { const d = document.querySelector('.shop-desk'), g = document.getElementById('hq-dash'); return !!d && d.nextElementSibling === g && /Spotlight/.test(d.innerText) && /Marcus Lee/.test(d.innerText); });
    check(ok, 'desktop row (podium, Live, Spotlight, ticker) should sit above the dashboard grid');
    check(!errors.length, 'errors: ' + errors.join(' | '));
  }
};
(async () => {
  const browser = await chromium.launch(); let fail = 0;
  for (const k of Object.keys(CASES)) { try { await CASES[k](browser); console.log('PASS', k); } catch (e) { fail++; console.log('FAIL', k + ':', e.message); } }
  await browser.close(); process.exit(fail ? 1 : 0);
})();
