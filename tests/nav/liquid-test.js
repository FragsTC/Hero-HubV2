// Liquid phone tab bar tests (js/hq-meniscus.js, wired in js/m3.js).
// Run from the repo root:  node tests/nav/liquid-test.js <case>   (or "all"). Needs the app served at BASE.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');

const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
function check(cond, msg) { if (!cond) throw new Error(msg); }
const noErrors = (s) => check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
const wait = (p, ms) => p.waitForTimeout(ms);
const state = (page) => page.evaluate(() => {
  const d = document.querySelector('.m3-nav'), bead = d && d.querySelector('.mn-bead');
  const cur = d && d.querySelector('.mn-tab[aria-current="page"]');
  const tabs = d ? [].map.call(d.querySelectorAll('.mn-tab'), t => t.getAttribute('data-m3-go')) : [];
  const br = bead && bead.getBoundingClientRect(), cr = cur && cur.getBoundingClientRect();
  return {
    liquid: !!d && d.classList.contains('mn-dock'), tabs, cur: cur ? cur.getAttribute('data-m3-go') : null,
    screen: (document.querySelector('.screen.active') || {}).id,
    beadOnCur: !!(br && cr) && Math.abs((br.left + br.width / 2) - (cr.left + cr.width / 2)) < 3,
    beadShown: !!bead && getComputedStyle(bead).opacity === '1',
    nav: d && d.getBoundingClientRect().toJSON(),
    hscroll: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});

const CASES = {
  // Phones get the liquid bar: Home + three pages + More, Home current, bead on it, no sideways scroll.
  async builds(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone, theme });
      await wait(s.page, 1200);
      const st = await state(s.page);
      check(st.liquid, theme + ' no liquid bar');
      check(st.tabs.length === 5 && st.tabs[0] === 'home' && st.tabs[4] === 'more', theme + ' tabs ' + st.tabs);
      check(st.cur === 'home' && st.beadOnCur && st.beadShown, theme + ' bead not on Home ' + JSON.stringify(st));
      check(st.nav.left >= 11 && st.nav.right <= 390 - 11 && st.nav.height === 72, theme + ' bar box ' + JSON.stringify(st.nav));
      check(!st.hscroll, theme + ' sideways scroll');
      await s.page.screenshot({ path: path.join(SHOTS, 'liquid-home-' + theme + '.png') });
      noErrors(s); await s.close();
    }
  },

  // Tapping a tab opens its page and the bead settles on it; More opens the page list and the bead stays put.
  async tap_and_more(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone });
    await wait(s.page, 1200);
    const target = (await state(s.page)).tabs[2];
    await s.page.click('.mn-tab[data-m3-go="' + target + '"]');
    await wait(s.page, 120);
    await s.page.screenshot({ path: path.join(SHOTS, 'liquid-moving.png') });
    await wait(s.page, 1100);
    let st = await state(s.page);
    check(st.screen === target && st.cur === target && st.beadOnCur, 'tap did not move ' + JSON.stringify(st));
    await s.page.click('.mn-tab[data-m3-go="more"]'); await wait(s.page, 900);
    st = await state(s.page);
    check(await s.page.evaluate(() => document.body.classList.contains('m-drawer-open') || document.getElementById('hh-desktop-sidebar').classList.contains('is-open')), 'More did not open the page list');
    check(st.cur === target && st.beadOnCur, 'bead left the page for More ' + JSON.stringify(st));
    noErrors(s); await s.close();
  },

  // Dragging the bead along the bar snaps to the nearest tab and opens it.
  async drag(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone, theme: 'dark' });
    await wait(s.page, 1200);
    const st0 = await state(s.page), target = st0.tabs[3];
    const b = await s.page.$eval('.mn-tab[data-m3-go="' + target + '"]', el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const h = await s.page.$eval('.mn-tab[data-m3-go="home"]', el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await s.page.mouse.move(h.x, h.y); await s.page.mouse.down();
    await s.page.mouse.move((h.x + b.x) / 2, h.y, { steps: 6 });
    await s.page.screenshot({ path: path.join(SHOTS, 'liquid-drag-dark.png') });
    await s.page.mouse.move(b.x + 6, b.y, { steps: 6 }); await s.page.mouse.up();
    await wait(s.page, 1200);
    const st = await state(s.page);
    check(st.screen === target && st.cur === target && st.beadOnCur, 'drag did not land ' + JSON.stringify(st));
    noErrors(s); await s.close();
  },

  // A page reached from the list puts the bead on More; unread counts show on the tab.
  async more_page_and_badge(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone });
    await wait(s.page, 1200);
    await s.page.evaluate(() => { window.goTo('leaderboard'); }); await wait(s.page, 1400);
    let st = await state(s.page);
    check(st.screen === 'leaderboard' && st.cur === 'more' && st.beadOnCur, 'More not current on a list page ' + JSON.stringify(st));
    await s.page.evaluate(() => { window.goTo('home'); window.hhNavCount('teamchat', 3); }); await wait(s.page, 1500);
    const bd = await s.page.evaluate(() => { const b = document.querySelector('.mn-tab[data-m3-go="teamchat"] .mn-badge'); return b && !b.hidden ? [b.textContent, b.closest('.mn-tab').getAttribute('aria-label')] : null; });
    check(bd && bd[0] === '3' && /3 new/.test(bd[1]), 'chat badge ' + JSON.stringify(bd));
    noErrors(s); await s.close();
  },

  // The floating button sits above the bead, and the bar steps aside while typing.
  async fab_and_keyboard(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone });
    await wait(s.page, 1200);
    await s.page.evaluate(() => window.goTo('upsells')); await wait(s.page, 1600);
    const r = await s.page.evaluate(() => {
      const f = document.querySelector('.m3-fab'), bead = document.querySelector('.mn-bead');
      return { fab: f && !f.hidden ? f.getBoundingClientRect().bottom : null, beadTop: bead.getBoundingClientRect().top, navTop: document.querySelector('.m3-nav').getBoundingClientRect().top };
    });
    check(r.fab === null || r.fab <= r.navTop - 26 + 1, 'button overlaps the bead ' + JSON.stringify(r));
    await s.page.screenshot({ path: path.join(SHOTS, 'liquid-upsells-fab.png') });
    await s.page.evaluate(() => { const i = document.createElement('input'); i.id = 'lq-probe'; document.querySelector('.screen.active').prepend(i); i.focus(); });
    await wait(s.page, 400);
    const hidden = await s.page.evaluate(() => document.querySelector('.m3-nav').getBoundingClientRect().top >= window.innerHeight);
    check(hidden, 'bar did not step aside while typing');
    noErrors(s); await s.close();
  },

  // Tablets keep the rail (plain buttons); turning a phone into a tablet swaps cleanly.
  async rail_unchanged(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.ipad });
    await wait(s.page, 1200);
    check(await s.page.evaluate(() => { const n = document.querySelector('.m3-nav'); return !!n && !n.classList.contains('mn-dock') && !!n.querySelector('.m3-nav-i'); }), 'rail lost its buttons');
    await s.page.setViewportSize(VP.phone); await wait(s.page, 1400);
    check((await state(s.page)).liquid, 'no liquid bar after resizing to a phone');
    await s.page.setViewportSize(VP.ipad); await wait(s.page, 1400);
    check(await s.page.evaluate(() => { const n = document.querySelector('.m3-nav'); return !n.classList.contains('mn-dock') && !n.querySelector('.mn-bead'); }), 'liquid bits left on the rail');
    noErrors(s); await s.close();
  },

  // Narrow and wide phones: tabs fit, labels don't clip, no sideways scroll.
  async widths(browser) {
    for (const w of [320, 375, 430, 690]) {
      const s = await signedInPage(browser, { role: 'manager', viewport: { width: w, height: 800 } });
      await wait(s.page, 1200);
      const r = await s.page.evaluate(() => ({
        clipped: [].some.call(document.querySelectorAll('.mn-label'), l => l.scrollWidth > l.clientWidth + 1),
        hs: document.documentElement.scrollWidth > window.innerWidth + 1
      }));
      check(!r.clipped && !r.hs, w + ' ' + JSON.stringify(r));
      if (w === 320) await s.page.screenshot({ path: path.join(SHOTS, 'liquid-320.png') });
      noErrors(s); await s.close();
    }
  }
};

module.exports = { CASES };
if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS', n); }
    catch (e) { fail++; console.log('FAIL', n, '-', e.message); }
  }
  await browser.close();
  console.log(fail ? fail + ' failed' : 'all passed');
  process.exit(fail ? 1 : 0);
})();
