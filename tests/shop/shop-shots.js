// Shop theme (css/shop.css, html[data-skin="shop"]): screenshots of Home and a few pages at the five sizes we check.
// Run: BASE=http://127.0.0.1:8821/ node shop/shop-shots.js [skin=shop|dark] [pages=home,leaderboard,settings]
const { chromium } = require('playwright');
const path = require('path');
const { open } = require('../mobdash/mobdash-test.js');
const SHOTS = path.join(__dirname, 'shots');
const skin = process.argv[2] || 'shop';
const pages = (process.argv[3] || 'home').split(',');
const VPS = [['phone', { width: 390, height: 844 }, 0], ['duo-folded', { width: 453, height: 667 }, 84], ['duo-open', { width: 1000, height: 703 }, 84],
  ['ipad', { width: 820, height: 1180 }, 0], ['desktop', { width: 1440, height: 900 }, 0]];
const only = process.env.VP ? process.env.VP.split(',') : null;
(async () => {
  const browser = await chromium.launch();
  for (const [name, vp, inset] of VPS) {
    if (only && !only.includes(name)) continue;
    const { page, errors } = await open(browser, 'manager', { viewport: vp, theme: 'dark' });
    if (inset) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } }); }
    if (skin === 'shop') await page.evaluate(() => window.hhSetThemeMode('shop'));
    await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(400);
    await page.evaluate(() => window.hqMobDash && window.hqMobDash.refresh()); await page.waitForTimeout(900);
    for (const pg of pages) {
      if (pg !== 'home') { await page.evaluate((p) => window.goTo(p), pg); await page.waitForTimeout(1200); }
      await page.screenshot({ path: path.join(SHOTS, skin + '-' + pg + '-' + name + '.png') });
      if (pg === 'home' && name !== 'desktop') await page.screenshot({ path: path.join(SHOTS, skin + '-' + pg + '-' + name + '-full.png'), fullPage: true });
    }
    const info = await page.evaluate(() => ({ skin: document.documentElement.getAttribute('data-skin'), theme: document.documentElement.getAttribute('data-theme'), mode: window.hhThemeMode && window.hhThemeMode() }));
    console.log(name, JSON.stringify(info), errors.length ? 'ERRORS ' + errors.join(' | ') : '');
    await page.close();
  }
  await browser.close();
})();
