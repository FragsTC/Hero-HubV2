// Phone Home account menu (js/layout.js openPop): taps on the Home initials pop the menu out of a ring round the
// avatar; it fits the screen, the ring sits in the menu's top edge, Settings opens, a tap outside closes it.
// Run: BASE=http://127.0.0.1:8791/ node tests/nav/acct-pop-test.js
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots'); require('fs').mkdirSync(SHOTS, { recursive: true });
const wait = (p, ms) => p.waitForTimeout(ms);
function check(c, m) { if (!c) throw new Error(m); }
(async () => {
  const browser = await chromium.launch();
  const cases = [['duo', { width: 453, height: 667 }, { top: 0, right: 84, bottom: 0, left: 0 }], ['iphone', { width: 393, height: 852 }, { top: 59, right: 0, bottom: 34, left: 0 }]];
  for (const [name, viewport, insets] of cases) for (const theme of ['light', 'dark']) {
    const s = await signedInPage(browser, { role: 'manager', viewport, theme }); const p = s.page;
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    await p.evaluate(() => { window.dispatchEvent(new Event('resize')); window.goTo('home'); }); await wait(p, 900);
    await p.click('[data-md="account"]'); await wait(p, 600);
    const r = await p.evaluate(() => {
      const pop = document.getElementById('m-acct-pop'), m = document.getElementById('m-account-menu'), av = document.querySelector('[data-md="account"]').getBoundingClientRect(), mr = m.getBoundingClientRect();
      const ring = pop.querySelector('.m-pop-ring path').getBoundingClientRect();
      return { shown: !pop.hidden && !m.hidden && pop.classList.contains('is-open'), inPop: pop.contains(m), w: mr.width, left: mr.left, right: mr.right, bottom: mr.bottom, vw: innerWidth, vh: innerHeight,
        ringAround: ring.left < av.left && ring.right > av.right && ring.top < av.top, joins: mr.top <= ring.bottom + 0.5 && mr.top < av.bottom + 12 && mr.top > av.bottom - 12,
        rows: [...m.querySelectorAll('[role=menuitem]')].filter(b => b.offsetParent).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(b => b.id || b.dataset.go) };
    });
    check(r.shown && r.inPop, name + ' not open ' + JSON.stringify(r));
    check(r.left >= 10 && r.right <= r.vw - 10 && r.bottom <= r.vh, name + ' off screen ' + JSON.stringify(r));
    check(r.ringAround && r.joins, name + ' ring ' + JSON.stringify(r));
    check(r.rows[0] === 'm-menu-settings' && r.rows.length === 6, name + ' rows ' + JSON.stringify(r.rows));
    await p.screenshot({ path: path.join(SHOTS, 'acct-pop-' + name + '-' + theme + '.png') });
    await p.mouse.click(r.vw / 2, r.vh - 60); await wait(p, 300);
    check(await p.evaluate(() => document.getElementById('m-acct-pop').hidden), name + ' outside tap did not close');
    await p.click('[data-md="account"]'); await wait(p, 500);
    await p.click('#m-menu-settings'); await wait(p, 600);
    check(await p.evaluate(() => document.getElementById('m-acct-pop').hidden && !!document.querySelector('#settings.active, .screen.active[id*="settings"]')), name + ' settings did not open');
    await s.close(); console.log('ok', name, theme);
  }
  // Desktop keeps the old dropdown under the top bar's avatar.
  const s = await signedInPage(browser, { role: 'manager', viewport: { width: 1440, height: 900 } });
  await s.page.click('#m-account-btn'); await wait(s.page, 300);
  check(await s.page.evaluate(() => { const m = document.getElementById('m-account-menu'); return !m.hidden && m.classList.contains('is-float') && !m.classList.contains('is-pop'); }), 'desktop menu changed');
  await s.close(); console.log('ok desktop');
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
