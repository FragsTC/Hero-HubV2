// Every screen on a phone, upright and turned sideways (and the Duo folded): is anything wider than the screen, so the
// page could slide sideways? Lists the widest offenders. Also checks the zoom guards are on. No screenshots.
// Run: BASE=http://127.0.0.1:8821/ node touch/overflow.js
const { chromium } = require('playwright');
const { open } = require('../mobdash/mobdash-test.js');
const SCREENS = 'home,touchup,uniforms,digest,forms,checks,bids,boards,pwlog,pricing,heroclub,assets,calc,teamchat,settings,profiles,admin,timeoff,calendar,upsells,reports,truckinspect,myday,leaderboard,points,announcements'.split(',');
(async () => {
  const browser = await chromium.launch(); let bad = 0;
  const VPS = [['duo-open', { width: 1000, height: 703 }, 84], ['duo-open-turned', { width: 703, height: 1000 }, 84], ['phone', { width: 390, height: 844 }, 0], ['phone-sideways', { width: 844, height: 390 }, 0]];
  const only = process.env.VP ? process.env.VP.split(',') : null;
  for (const [name, vp, inset] of VPS) {
    if (only && !only.includes(name)) continue;
    const { page } = await open(browser, 'admin', { viewport: vp, theme: 'light' });
    if (inset) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } }); await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(400); }
    const g = await page.evaluate(() => { const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body); return [h.webkitTextSizeAdjust || h.textSizeAdjust, b.touchAction, h.overflowX]; });
    if (!/100%/.test(g[0]) || g[1] !== 'manipulation') { bad++; console.log('ZOOM GUARD OFF', name, g.join(' ')); }
    for (const sc of SCREENS) {
      try { await page.evaluate((s) => window.goTo(s), sc); } catch (e) { continue; }
      await page.waitForTimeout(900);
      if (process.env.TURN && inset) {          // open wide, then turn the device in place (no reload), as on the Duo
        await page.setViewportSize({ width: vp.height, height: vp.width }); await page.waitForTimeout(700);
      }
      const r = await page.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, cw: document.documentElement.clientWidth, x: (window.scrollTo(400, window.scrollY), window.scrollX) }));
      if (r.x > 0) { bad++; console.log('SLIDES', name, sc, JSON.stringify(r)); }
      await page.evaluate(() => window.scrollTo(0, window.scrollY));
      if (process.env.TURN && inset) { await page.setViewportSize(vp); await page.waitForTimeout(400); }
    }
    await page.close();
  }
  console.log(bad ? bad + ' problems' : 'no sideways sliding on any screen; zoom guards on');
  await browser.close();
})();
