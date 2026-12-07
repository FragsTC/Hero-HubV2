// Duo folded (453x667, Duo strip on the right) Boards page: where the side dock sits against the page.
// Run: BASE=http://127.0.0.1:8821/ node nav/duo-dock-shot.js
const { chromium } = require('playwright');
const path = require('path');
const { openBoards } = require('../boards/ui-test.js');
(async () => {
  const browser = await chromium.launch();
  const s = await openBoards(browser, { role: 'manager', viewport: { width: 453, height: 667 } }); const p = s.page;
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
  await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(500);
  await p.evaluate(() => window.scrollTo(0, 260)); await p.waitForTimeout(400);
  const info = await p.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; };
    const docks = [...document.querySelectorAll('[class*="dock"], .hq-dk, .hq-dk-a')].filter(e => getComputedStyle(e).position === 'fixed').map(e => ({ cls: e.className.toString().slice(0, 60), ...r(e) }));
    const main = document.querySelector('#boards-root');
    return { docks, boards: r(main), vw: innerWidth };
  });
  console.log(JSON.stringify(info, null, 1));
  await p.screenshot({ path: path.join(__dirname, 'shots', 'duo-dock-boards.png') });
  await s.close(); await browser.close();
})();
