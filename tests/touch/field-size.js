// Every text field on every screen, on a touch screen (unfolded Duo 1000x703): its font size with and without the
// 16px touch rule. Lists fields under 16px (iOS zooms on those) and fields the rule would shrink. No screenshots.
// Run: BASE=http://127.0.0.1:8821/ node touch/field-size.js
const { chromium } = require('playwright');
const { open } = require('../mobdash/mobdash-test.js');
const SCREENS = 'home,touchup,uniforms,digest,forms,checks,bids,boards,pwlog,pricing,heroclub,assets,calc,teamchat,settings,profiles,admin,timeoff,calendar,upsells,reports,truckinspect,myday,leaderboard,points,announcements'.split(',');
(async () => {
  const browser = await chromium.launch();
  const { page } = await open(browser, 'admin', { viewport: { width: +(process.env.W || 1000), height: +(process.env.H || 703) } });
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  console.log('coarse pointer:', await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
  const out = new Set();
  for (const sc of SCREENS) {
    try { await page.evaluate((s) => window.goTo(s), sc); } catch (e) { continue; }
    await page.waitForTimeout(1000);
    const r = await page.evaluate(() => {
      const q = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden]):not([type=color]),select,textarea';
      const els = [...document.querySelectorAll(q)];
      const now = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
      // turn the touch rule off to see each field's own size
      const sheets = [...document.styleSheets].filter((s) => (s.href || '').includes('polish.css'));
      const hit = []; sheets.forEach((s) => { try { [...s.cssRules].forEach((rule, i) => { if (rule.media && /pointer: coarse/.test(rule.media.mediaText)) hit.push([s, i, rule.cssText]); }); } catch (e) {} });
      hit.slice().reverse().forEach(([s, i]) => s.deleteRule(i));
      const own = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
      hit.forEach(([s, i, t]) => s.insertRule(t, i));
      return els.map((e, i) => ({ id: e.id || e.className || e.name || e.tagName, now: now[i], own: own[i], vis: e.offsetParent !== null, ruled: hit.length }));
    });
    r.forEach((x) => { if (x.now < 16) out.add(`UNDER16 ${x.id} ${x.now} (${sc})`); if (x.own > 16) out.add(`SHRUNK ${x.id} ${x.own}->${x.now} (${sc})`); });
    if (!r.length || !r[0].ruled) out.add('rule not found on ' + sc);
  }
  console.log([...out].sort().join('\n') || 'clean');
  await browser.close();
})();
