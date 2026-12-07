// Speed dial on +: phone floating button and the Duo side dock's + open labelled shortcuts; the page's own action first.
// Run: BASE=http://127.0.0.1:8821/ node nav/speed-dial-test.js
const { chromium } = require('playwright');
const path = require('path');
const { open } = require('../mobdash/mobdash-test.js');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; };
const labels = (p) => p.$$eval('.hq-sd-i', l => l.map(b => b.textContent.trim()));
(async () => {
  const browser = await chromium.launch();
  // ---------- iPhone: Checks page has its own action ----------
  let s = await open(browser, 'manager', { viewport: { width: 390, height: 844 } }); let p = s.page || s;
  await p.evaluate(() => goTo('checks')); await p.waitForTimeout(1200);
  const fab = p.locator('.m3-fab:not([hidden])');
  check(await fab.count() === 1, 'phone: + shows on Checks');
  await fab.click(); await p.waitForTimeout(400);
  let l = await labels(p);
  console.log('     ' + l.join(' | '));
  check(l[0] === 'Log a check' && l.includes('Residential quote') && l.includes('Request time off') && l.includes('Equipment request'), 'phone: page action first, then the shortcuts');
  check(l.filter(x => x === 'Log a check').length === 1, 'phone: no repeated items');
  check(await p.evaluate(() => document.activeElement.classList.contains('hq-sd-i')), 'phone: focus moves into the list');
  const pos = await p.evaluate(() => { const f = document.querySelector('.m3-fab').getBoundingClientRect(), b = [...document.querySelectorAll('.hq-sd-i')].map(e => e.getBoundingClientRect()); return { first: b[0].bottom <= f.top + 1, inView: b.every(r => r.top >= 0 && r.left >= 0 && r.right <= innerWidth), fabTop: getComputedStyle(document.querySelector('.m3-fab')).zIndex }; });
  check(pos.first && pos.inView, 'phone: list sits above the + with the page action nearest it, all on screen');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'speed-dial-phone.png') });
  await fab.click(); await p.waitForTimeout(300);
  check(!(await p.$('.hq-sd')), 'phone: tapping the × closes it');
  await fab.click(); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  check(!(await p.$('.hq-sd')) && await p.evaluate(() => document.activeElement.classList.contains('m3-fab')), 'phone: Escape closes it and focus returns to +');
  await fab.click(); await p.waitForTimeout(300);
  await p.click('.hq-sd-i[data-k="timeoff"]'); await p.waitForTimeout(800);
  check(await p.evaluate(() => document.getElementById('timeoff').classList.contains('active')), 'phone: Request time off opens Time Off');
  await (s.close ? s.close() : p.context().close());

  // ---------- Duo folded: the dock's + ----------
  s = await open(browser, 'manager', { viewport: { width: 453, height: 667 } }); p = s.page || s;
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
  await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(900);
  const add = p.locator('.hq-dk-a[data-dk-act="add"]');
  check(await add.count() === 1, 'Duo: dock + shows');
  await add.click(); await p.waitForTimeout(400);
  l = await labels(p); console.log('     ' + l.join(' | '));
  check(l.length >= 3 && !(await p.$('.m3-sheet')), 'Duo: opens the speed dial, not the Add sheet');
  const d = await p.evaluate(() => { const dk = document.querySelector('.hq-dk-act').getBoundingClientRect(), b = [...document.querySelectorAll('.hq-sd-i')].map(e => e.getBoundingClientRect()); return { left: b.every(r => r.right <= dk.left), inView: b.every(r => r.top >= 0 && r.bottom <= innerHeight && r.left >= 0), rot: getComputedStyle(document.querySelector('.hq-dk-a[data-dk-act="add"] svg')).transform }; });
  check(d.left && d.inView, 'Duo: list fans out to the left of the dock, fully on screen');
  check(d.rot && d.rot !== 'none', 'Duo: + turns into ×');
  await p.waitForTimeout(250);
  await p.screenshot({ path: path.join(__dirname, 'shots', 'speed-dial-duo.png'), scale: 'device' });
  await p.click('.hq-sd-scrim', { position: { x: 30, y: 30 } }); await p.waitForTimeout(300);
  check(!(await p.$('.hq-sd')), 'Duo: tapping outside closes it');
  await (s.close ? s.close() : p.context().close());
  await browser.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
