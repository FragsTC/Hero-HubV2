// Tapping a button inside a page's blue header must not replay the header's slide-in (it flashed on every tap).
// Run: BASE=http://127.0.0.1:8821/ node nav/hero-flash-test.js
const { chromium } = require('playwright');
const { open } = require('../mobdash/mobdash-test.js');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; };
(async () => {
  const browser = await chromium.launch();
  const s = await open(browser, 'manager', { viewport: { width: 453, height: 667 } }); const p = s.page || s;
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
  await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(800);
  // Sample the lowest opacity of the open page's hero (and the page) for 450 ms after a click.
  const tap = async (sel) => p.evaluate(async (sel) => {
    const b = document.querySelector('.screen.active ' + sel); if (!b) return null;
    b.click(); let min = 1, pmin = 1;
    for (let i = 0; i < 28; i++) { await new Promise(r => requestAnimationFrame(r)); const h = document.querySelector('.screen.active .pgh'); if (h) min = Math.min(min, +getComputedStyle(h).opacity); pmin = Math.min(pmin, +getComputedStyle(document.querySelector('.screen.active')).opacity); }
    return { min, pmin };
  }, sel);
  const cases = [['timeoff', '.pgh [role="tab"]:not([aria-selected="true"])'], ['calendar', '.pgh [data-cal-wk]:not(.is-on)'], ['calendar', '.pgh [data-cal-wk].is-on']];
  for (const [id, sel] of cases) {
    await p.evaluate((id) => goTo(id), id); await p.waitForTimeout(1500);
    const r = await tap(sel);
    if (!r) { console.log('     (no ' + sel + ' on ' + id + ')'); continue; }
    check(r.min > 0.95 && r.pmin > 0.95, id + ': header and page stay solid after tapping ' + sel + ' (lowest ' + r.min.toFixed(2) + ' / ' + r.pmin.toFixed(2) + ')');
  }
  // Arriving on a page still slides the header in.
  await p.evaluate(() => goTo('timeoff')); await p.waitForTimeout(1200);
  const enter = await p.evaluate(async () => { goTo('calendar'); let min = 1; for (let i = 0; i < 20; i++) { await new Promise(r => requestAnimationFrame(r)); const h = document.querySelector('.screen.active .pgh'); if (h) min = Math.min(min, +getComputedStyle(h).opacity); } return min; });
  check(enter < 0.9, 'arriving on a page still slides its header in (lowest ' + enter.toFixed(2) + ')');
  await (s.close ? s.close() : p.context().close()); await browser.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
