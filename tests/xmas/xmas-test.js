// Christmas theme (js/hq-xmas.js + css/hq-xmas.css). Run: node tests/xmas/xmas-test.js   (PORT defaults to 8841)
// Temporary: delete with the theme after Jan 5 2027.
const { chromium } = require('playwright');
const { startServer } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8841);

async function open(browser, base, { q = '?demo&xmas=1', date = null, vp = { width: 1440, height: 900 }, reduce = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.route(/supabase\.co|weather\.gov|open-meteo/, r => r.abort());
  if (date) await ctx.addInitScript(d => { const R = Date, t = new R(d).getTime(); Date = class extends R { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; }, date);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + q); await page.waitForTimeout(1500);
  return { page, errors, close: () => ctx.close() };
}
const state = p => p.evaluate(() => {
  const L = [...document.querySelectorAll('svg.xm-bulbs')];
  return { season: document.documentElement.dataset.season || null, frame: !!document.getElementById('xm-frame'), layers: L.length,
    bulbs: L.reduce((n, s) => n + s.querySelectorAll('ellipse, path, circle').length, 0),
    anim: L.map(s => getComputedStyle(s).animationName), pad: getComputedStyle(document.body).paddingRight
  };
});

const CASES = {
  async on_in_season(browser, base) {
    const o = await open(browser, base, { date: '2026-12-20T12:00:00' });
    const s = await state(o.page);
    check(s.season === 'christmas' && s.frame && s.layers === 4 && s.bulbs > 40, 'theme not on: ' + JSON.stringify(s));
    check(s.anim.every(a => a === 'xm-twinkle'), 'lights do not twinkle: ' + s.anim);
    check(s.pad === '38px', 'app not inside the frame: ' + s.pad);
    check(!o.errors.length, 'page errors: ' + o.errors.join(' | '));
    await o.close();
  },
  async off_after_jan5(browser, base) {
    const o = await open(browser, base, { date: '2027-01-06T08:00:00' });
    const s = await state(o.page);
    check(!s.season && !s.frame && s.pad === '0px', 'theme still on after Jan 5: ' + JSON.stringify(s));
    await o.close();
  },
  async last_day_jan5(browser, base) {
    const o = await open(browser, base, { date: '2027-01-05T21:00:00' });
    check((await state(o.page)).season === 'christmas', 'theme off on Jan 5');
    await o.close();
  },
  async turn_off_per_device(browser, base) {
    const o = await open(browser, base, { q: '?demo&xmas=0' });
    const s = await state(o.page);
    check(!s.season && !s.frame, 'xmas=0 did not turn it off');
    await o.close();
  },
  async reduced_motion_still(browser, base) {
    const o = await open(browser, base, { reduce: true });
    const s = await state(o.page);
    check(s.layers === 4 && s.anim.every(a => a === 'none'), 'lights move with reduce motion on: ' + s.anim);
    await o.close();
  },
  // Foldable iPhone (Duo): the side dock stays in the status-bar strip on the right, folded and open.
  async duo_dock_stays_right(browser, base) {
    for (const vp of [{ width: 453, height: 667 }, { width: 1000, height: 703 }]) {
      const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
      await ctx.route(/supabase\.co|weather\.gov|open-meteo/, r => r.abort());
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 54, bottom: 0, left: 0 } });
      await page.goto(base + '?demo&xmas=1'); await page.waitForTimeout(1800);
      const d = await page.evaluate(() => { const n = document.querySelector('.m3-nav').getBoundingClientRect();
        return { side: document.body.classList.contains('hq-side-r'), season: document.documentElement.dataset.season, right: Math.round(n.right), left: Math.round(n.left), frameR: Math.round(document.getElementById('xm-frame').getBoundingClientRect().right), z: +getComputedStyle(document.querySelector('.m3-nav')).zIndex }; });
      check(d.side && d.season === 'christmas', vp.width + ': not a Duo with the theme on: ' + JSON.stringify(d));
      check(d.right >= vp.width - 4, vp.width + ': dock left the right strip: ' + JSON.stringify(d));
      check(d.frameR <= d.left + 2, vp.width + ': garland runs under the dock: ' + JSON.stringify(d));
      check(d.z > 940, vp.width + ': dock under the frame: ' + JSON.stringify(d));
      await ctx.close();
    }
  },
  // Settings > Appearance: the Christmas switch turns the theme off and on right away, and remembers it.
  async settings_switch(browser, base) {
    const o = await open(browser, base);
    await o.page.evaluate(() => window.goTo('settings')); await o.page.waitForTimeout(1200);
    const sw = o.page.locator('[data-st-xmas]').first();
    check(await sw.getAttribute('aria-checked') === 'true', 'switch not shown as on');
    await sw.click(); await o.page.waitForTimeout(500);
    let s = await state(o.page);
    check(!s.season && !s.frame && s.pad === '0px', 'switch did not turn it off: ' + JSON.stringify(s));
    check(await o.page.evaluate(() => localStorage.getItem('hq-xmas')) === 'off', 'off not remembered');
    await o.page.locator('[data-st-xmas]').first().click(); await o.page.waitForTimeout(500);
    s = await state(o.page);
    check(s.season === 'christmas' && s.frame && s.layers === 4, 'switch did not turn it back on: ' + JSON.stringify(s));
    check(!o.errors.length, 'page errors: ' + o.errors.join(' | '));
    await o.close();
  },
  async phone_frame(browser, base) {
    const o = await open(browser, base, { vp: { width: 390, height: 844 } });
    const s = await state(o.page);
    check(s.frame && s.pad === '22px', 'phone frame wrong: ' + JSON.stringify(s));
    await o.close();
  },
};

(async () => {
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
