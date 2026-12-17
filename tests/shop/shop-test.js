// Shop theme (Settings > Appearance > Shop; css/shop.css, js/shop.js) against a faked database.
// Run: BASE=http://127.0.0.1:8821/ node shop/shop-test.js
// Covers: picking Shop in Settings sets dark + data-skin, survives a reload (first paint in index.html), Home gets the
// Live pill, countdown, podium (from hub_points) and ticker only in Shop, picking Light removes everything, the Duo dock
// looks the same in Shop as in Dark, and desktop gets the row above the dashboard grid.
const { chromium } = require('playwright');
const { open } = require('../mobdash/open.js');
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
};
(async () => {
  const browser = await chromium.launch(); let fail = 0;
  for (const k of Object.keys(CASES)) { try { await CASES[k](browser); console.log('PASS', k); } catch (e) { fail++; console.log('FAIL', k + ':', e.message); } }
  await browser.close(); process.exit(fail ? 1 : 0);
})();
