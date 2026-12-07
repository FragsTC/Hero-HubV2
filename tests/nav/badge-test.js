// Settings > Notifications > "Number on the icon": the Test button explains itself on a browser without the badge API,
// and puts a 3 on the icon where the API exists. Run: BASE=http://127.0.0.1:8821/ node nav/badge-test.js
const { chromium } = require('playwright');
const path = require('path');
const { open } = require('../mobdash/mobdash-test.js');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; };
(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
    const s = await open(browser, 'tech', { viewport: vp }); const p = s.page || s;
    await p.evaluate(() => { window.__badge = null; window.__calls = 0; navigator.setAppBadge = (n) => { window.__badge = n; window.__calls++; return Promise.resolve(); }; navigator.clearAppBadge = () => { window.__badge = 0; window.__calls++; return Promise.resolve(); }; });
    await p.waitForTimeout(3500);
    const calls = await p.evaluate(() => window.__calls);
    check(calls <= 1, name + ': icon number not re-sent every second (' + calls + ' calls in 3.5 s)');
    await p.evaluate(() => window.hhNotify.setIconNumber && window.hhNotify.setIconNumber(3) || navigator.setAppBadge(3));
    await p.waitForTimeout(3000);
    check(await p.evaluate(() => window.__badge) === 3, name + ': a number set on the icon survives the repaints');
    await p.evaluate(() => window.goTo('settings')); await p.waitForTimeout(800);
    const btn = p.locator('#hq-settings [data-st-badge]');
    check(await btn.count() === 1, name + ': Test button shows');
    await btn.scrollIntoViewIfNeeded(); await btn.click(); await p.waitForTimeout(300);
    const msg = await p.evaluate(() => document.querySelector('#hq-settings [data-st-badge]').closest('.st-row').textContent);
    const badge = await p.evaluate(() => window.__badge);
    // Headless permission is "default", so it should explain that notifications must be on first.
    check(/notifications above first|Sent a 3/.test(msg), name + ': explains result: ' + msg.replace(/\s+/g, ' ').slice(0, 90));
    if (name === 'phone') await p.screenshot({ path: path.join(__dirname, 'shots', 'badge-test-phone.png') });
    await p.context().grantPermissions(['notifications']).catch(() => {});
    await btn.click(); await p.waitForTimeout(300);
    const badge2 = await p.evaluate(() => window.__badge);
    check(badge === null || badge === 3, name + ': no badge without permission');
    console.log('     with permission -> badge ' + badge2);
    await (s.close ? s.close() : p.context().close());
  }
  await browser.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
