// Boards "All" filter sheet on phones and the Duo: a tap outside closes it, the Close button closes it, the page behind
// doesn't scroll while it's open, and the sheet scrolls on its own. Run: BASE=http://127.0.0.1:8821/ node boards/filter-sheet-test.js
const { chromium } = require('playwright');
const path = require('path');
const { openBoards } = require('./ui-test.js');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; };
(async () => {
  const browser = await chromium.launch();
  for (const [name, viewport, insets] of [['duo-fold', { width: 453, height: 667 }, { top: 0, right: 84, bottom: 0, left: 0 }], ['iphone', { width: 393, height: 852 }, { top: 59, right: 0, bottom: 34, left: 0 }], ['duo-short', { width: 453, height: 520 }, { top: 0, right: 84, bottom: 0, left: 0 }]]) {
    const s = await openBoards(browser, { role: 'manager', viewport }); const p = s.page;
    const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(300);
    const open = async () => { await p.click('#boards-root [data-bd-fbtn]'); await p.waitForTimeout(300); return p.evaluate(() => { const m = document.getElementById('bd-tmenu'); return !!m && !m.hidden && m.classList.contains('is-sheet'); }); };
    check(await open(), name + ': filter opens as a sheet');
    check(await p.evaluate(() => document.documentElement.classList.contains('bd-sheet-open') && getComputedStyle(document.body).overflow === 'hidden'), name + ': page behind is locked');
    const sc = await p.evaluate(() => { const m = document.getElementById('bd-tmenu'); return { ov: getComputedStyle(m).overflowY, ob: getComputedStyle(m).overscrollBehaviorY, h: m.getBoundingClientRect().height, vh: innerHeight }; });
    check(sc.ov === 'auto' && sc.ob === 'contain' && sc.h <= sc.vh * 0.71, name + ': sheet scrolls on its own ' + JSON.stringify(sc));
    await p.screenshot({ path: path.join(__dirname, 'shots', 'filter-sheet-' + name + '.png') });
    // A tap on the dimmed page closes it (iPhones send only a click for a plain div).
    await p.evaluate(() => document.querySelector('.bd-tscrim').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await p.waitForTimeout(200);
    check(await p.evaluate(() => document.getElementById('bd-tmenu').hidden && !document.documentElement.classList.contains('bd-sheet-open')), name + ': tap outside closes and unlocks');
    await open();
    await p.click('#bd-tmenu [data-bd-close]'); await p.waitForTimeout(200);
    check(await p.evaluate(() => document.getElementById('bd-tmenu').hidden), name + ': Close button closes');
    await open();
    await p.click('#bd-tmenu [data-bd-filter]:not([aria-checked="true"])'); await p.waitForTimeout(300);
    check(await p.evaluate(() => document.getElementById('bd-tmenu').hidden && !document.documentElement.classList.contains('bd-sheet-open')), name + ': picking a filter closes and unlocks');
    await s.close();
  }
  await browser.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
