// Shop theme audit: open every screen in Shop (phone 390 and desktop 1440) and list visible boxes whose own background
// is a solid colour that isn't part of the Shop palette (old dark-mode navy, light greys, white). No screenshots.
// Run: BASE=http://127.0.0.1:8821/ node shop/shop-audit.js [screens]
const { chromium } = require('playwright');
const { open } = require('../mobdash/mobdash-test.js');
const SCREENS = (process.argv[2] || 'home,touchup,uniforms,digest,forms,checks,bids,boards,pwlog,pricing,heroclub,assets,calc,teamchat,settings,profiles,admin,timeoff,calendar,upsells,reports,truckinspect,myday,leaderboard,points,announcements').split(',');
(async () => {
  const browser = await chromium.launch();
  const all = {};
  for (const [vpName, vp] of [['phone', { width: 390, height: 844 }], ['desk', { width: 1440, height: 900 }]]) {
    const { page } = await open(browser, 'admin', { viewport: vp, theme: 'dark' });
    await page.evaluate(() => window.hhSetThemeMode('shop')); await page.waitForTimeout(600);
    for (const sc of SCREENS) {
      try { await page.evaluate((s) => window.goTo(s), sc); } catch (e) { console.log('skip', sc, e.message); continue; }
      await page.waitForTimeout(1300);
      const found = await page.evaluate(() => {
        const ok = (r, g, b, a) => {
          if (a < 0.6) return true;
          const L = (0.2126 * r + 0.7152 * g + 0.0722 * b);
          // Shop surfaces (#05090F, #0D1622, #121D2B, #182536, #0A1320) and near-black: fine
          if (L < 30 && b - r < 30) return true;
          // saturated brand / status colours are intended (blue buttons, red / green / amber chips)
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn > 70) return true;
          return false;
        };
        const act = document.querySelector('.screen.active') || document.body;
        const out = {};
        const els = [act, ...act.querySelectorAll('*'), ...document.querySelectorAll('.m-topbar, .m-sidebar, .m-sidebar *, .m3-nav, .m3-fab')];
        for (const el of els) {
          const r = el.getBoundingClientRect(); if (r.width * r.height < 1200 || r.bottom < 0 || r.top > innerHeight * 3) continue;
          const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
          const m = cs.backgroundColor.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/);
          let bad = null;
          if (m) { const [r1, g1, b1, a1] = [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]]; if (!ok(r1, g1, b1, a1)) bad = cs.backgroundColor; }
          if (!bad && /gradient/.test(cs.backgroundImage)) { const c = cs.backgroundImage.match(/rgb\((\d+), (\d+), (\d+)\)/); if (c && !ok(+c[1], +c[2], +c[3], 1)) bad = 'grad ' + c[0]; }
          if (!bad) continue;
          if (el.closest('.hq-dk-act, .md-pillnav.hq-dk, body.hq-side .m3-nav')) continue;
          const sel = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
          const k = sel + '  ' + bad; out[k] = (out[k] || 0) + 1;
        }
        return out;
      });
      for (const k of Object.keys(found)) { (all[k] = all[k] || new Set()).add(vpName + ':' + sc); }
    }
    await page.close();
  }
  for (const k of Object.keys(all).sort()) console.log(k, ' <- ', [...all[k]].join(' '));
  await browser.close();
})();
