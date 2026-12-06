// Screenshots and checks for Online now (js/online-now.js). Run: BASE=http://127.0.0.1:8821/ node mobdash/online-shots.js
const path = require('path');
const { chromium } = require('playwright');
const { open } = require('./mobdash-test');
const { signedInPage } = require('../boards/ui-test');
const OUT = process.env.OUT || path.join(__dirname, 'shots');
const people = [{ uid: 'u3', name: 'Marcus Lee' }, { uid: 'u2', name: 'Ana Kim' }, { uid: 'u9', name: 'Dylan Harris' }, { uid: 'u7', name: 'Sam Ortiz' }];
let fails = 0; const check = (ok, m) => { if (!ok) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
async function stub(page, list) {
  await page.evaluate((l) => { window.tcOnlineList = () => l; document.dispatchEvent(new Event('hq-online')); }, list);
  await page.waitForTimeout(500);
}
(async () => {
  const b = await chromium.launch();
  for (const [name, vp, theme] of [['phone', { width: 390, height: 844 }, null], ['phone-dark', { width: 390, height: 844 }, 'dark'], ['duo-folded', { width: 453, height: 667 }, null], ['duo-open', { width: 1000, height: 703 }, null]]) {
    const { page } = await open(b, 'manager', { viewport: vp, theme });
    const h0 = await page.evaluate(() => { const h = document.querySelector('#mdash .md-hero'); return h ? h.getBoundingClientRect().height : 0; });
    await stub(page, people);
    const r = await page.evaluate(() => { const h = document.querySelector('#mdash .md-hero'); const s = document.querySelector('#mdash .md-hero .hq-on-stk'); return { h: h ? h.getBoundingClientRect().height : 0, faces: s ? s.querySelectorAll('.hq-on-av').length : 0, dots: document.querySelectorAll('#mdash .md-ra .hq-on-dot').length, label: s && s.getAttribute('aria-label') }; });
    check(r.faces === 4, name + ': 3 faces and +1 in the header (' + r.faces + ')');
    check(Math.abs(r.h - h0) <= 1, name + ': header height unchanged ' + h0 + ' -> ' + r.h);
    check(r.dots > 0, name + ': green dots on row faces (' + r.dots + ')');
    await page.screenshot({ path: path.join(OUT, 'online-' + name + '.png') });
    await page.click('#mdash .hq-on-stk');
    await page.waitForTimeout(500);
    const sheet = await page.evaluate(() => document.querySelectorAll('.hq-on-row').length);
    check(sheet === 4, name + ': sheet lists 4 people (' + sheet + ')');
    await page.screenshot({ path: path.join(OUT, 'online-' + name + '-sheet.png') });
    await stub(page, []);
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(400);
    check(!(await page.evaluate(() => !!document.querySelector('#mdash .hq-on-stk'))), name + ': faces disappear when no one else is on');
    await page.close();
  }
  // Techs never see it.
  { const { page } = await open(b, 'field'); await stub(page, people); check(!(await page.evaluate(() => !!document.querySelector('.hq-on-stk'))), 'tech: no faces'); await page.close(); }
  // Desktop top bar.
  { const s = await signedInPage(b, { role: 'manager', viewport: { width: 1440, height: 900 } }); const page = s.page || s;
    await stub(page, people);
    const t = await page.evaluate(() => { const e = document.querySelector('#hq-on-top'); return e && !e.hidden && e.getBoundingClientRect().width > 0; });
    check(t, 'desktop: faces in the top bar');
    await page.click('#hq-on-top .hq-on-stk'); await page.waitForTimeout(300);
    check(await page.evaluate(() => !document.getElementById('hq-on-pop').hidden), 'desktop: list opens');
    await page.screenshot({ path: path.join(OUT, 'online-desktop.png'), clip: { x: 640, y: 0, width: 800, height: 420 } });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    check(await page.evaluate(() => document.getElementById('hq-on-pop').hidden), 'desktop: Escape closes it');
    await page.close(); }
  await b.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
