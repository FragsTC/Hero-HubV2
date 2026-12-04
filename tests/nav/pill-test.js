// Dark pill phone tab bar tests (js/m3.js builds it, css/mob-dash.css styles it). Replaced the liquid bar.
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
  const d = document.querySelector('.m3-nav');
  const btns = d ? [].filter.call(d.querySelectorAll('.m3-nav-i'), b => getComputedStyle(b).display !== 'none') : [];
  const cur = btns.filter(b => b.getAttribute('aria-current') === 'page')[0];
  return {
    pill: !!d && d.classList.contains('md-pillnav'), tabs: btns.map(t => t.getAttribute('data-m3-go')), cur: cur ? cur.getAttribute('data-m3-go') : null,
    curLabel: cur ? cur.innerText.trim() : '', curBg: cur ? getComputedStyle(cur).backgroundColor : '',
    screen: (document.querySelector('.screen.active') || {}).id,
    nav: d && d.getBoundingClientRect().toJSON(), bg: d && getComputedStyle(d).backgroundColor,
    hscroll: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});

const CASES = {
  // Phones get the dark pill: Home + three pages + More, Home current as a white pill with its label.
  async builds(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone, theme });
      await wait(s.page, 1200);
      await s.page.evaluate(() => window.goTo('home')); await wait(s.page, 600);
      const st = await state(s.page);
      check(st.pill, theme + ' no pill bar');
      check(st.tabs.length === 5 && st.tabs[0] === 'home' && st.tabs[4] === 'more', theme + ' tabs ' + st.tabs);
      check(st.cur === 'home' && st.curLabel === 'Home' && /255, 255, 255/.test(st.curBg), theme + ' Home not the white pill ' + JSON.stringify(st));
      check(st.nav.left >= 15 && st.nav.right <= 390 - 15 && st.nav.height === 66, theme + ' bar box ' + JSON.stringify(st.nav));
      check(!st.hscroll, theme + ' sideways scroll');
      await s.page.screenshot({ path: path.join(SHOTS, 'pill-home-' + theme + '.png') });
      noErrors(s); await s.close();
    }
  },

  // Tapping a tab opens its page and that tab becomes the pill; More opens the page list.
  async tap_and_more(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone });
    await wait(s.page, 1200);
    const target = (await state(s.page)).tabs[2];
    await s.page.click('.m3-nav .m3-nav-i[data-m3-go="' + target + '"]');
    await wait(s.page, 1000);
    let st = await state(s.page);
    check(st.screen === target && st.cur === target, 'tap did not move ' + JSON.stringify(st));
    await s.page.click('.m3-nav .m3-nav-i[data-m3-go="more"]'); await wait(s.page, 900);
    check(await s.page.evaluate(() => document.body.classList.contains('m-drawer-open') || document.getElementById('hh-desktop-sidebar').classList.contains('is-open')), 'More did not open the page list');
    noErrors(s); await s.close();
  },

  // A page reached from the list makes More current; unread counts show on the tab.
  async more_page_and_badge(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone });
    await wait(s.page, 1200);
    await s.page.evaluate(() => { window.goTo('leaderboard'); }); await wait(s.page, 1400);
    let st = await state(s.page);
    check(st.screen === 'leaderboard' && st.cur === 'more', 'More not current on a list page ' + JSON.stringify(st));
    await wait(s.page, 2500); await s.page.evaluate(() => { window.goTo('home'); window.hhNavCount('teamchat', 3); }); await wait(s.page, 600);
    const bd = await s.page.evaluate(() => { const b = document.querySelector('.m3-nav .m3-nav-i[data-m3-go="teamchat"] .m3-nav-badge'); return b && !b.hidden ? [b.textContent, b.closest('.m3-nav-i').getAttribute('aria-label')] : null; });
    check(bd && bd[0] === '3' && /3 new/.test(bd[1]), 'chat badge ' + JSON.stringify(bd));
    noErrors(s); await s.close();
  },

  // The floating button sits above the bar, and the bar steps aside while typing.
  async fab_and_keyboard(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.phone });
    await wait(s.page, 1200);
    await s.page.evaluate(() => window.goTo('upsells')); await wait(s.page, 1600);
    const r = await s.page.evaluate(() => {
      const f = document.querySelector('.m3-fab');
      return { fab: f && !f.hidden ? f.getBoundingClientRect().bottom : null, navTop: document.querySelector('.m3-nav').getBoundingClientRect().top };
    });
    check(r.fab === null || r.fab <= r.navTop - 4, 'button overlaps the bar ' + JSON.stringify(r));
    await s.page.screenshot({ path: path.join(SHOTS, 'pill-upsells-fab.png') });
    await s.page.evaluate(() => { const i = document.createElement('input'); i.id = 'lq-probe'; document.querySelector('.screen.active').prepend(i); i.focus(); });
    await wait(s.page, 500);
    const hidden = await s.page.evaluate(() => document.querySelector('.m3-nav').getBoundingClientRect().top >= window.innerHeight);
    check(hidden, 'bar did not step aside while typing');
    noErrors(s); await s.close();
  },

  // Tablets keep the rail; turning a phone into a tablet swaps cleanly.
  async rail_unchanged(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.ipad });
    await wait(s.page, 1200);
    check(await s.page.evaluate(() => { const n = document.querySelector('.m3-nav'); return !!n && !n.classList.contains('md-pillnav') && !!n.querySelector('.m3-nav-i'); }), 'rail lost its buttons');
    await s.page.setViewportSize(VP.phone); await wait(s.page, 1400);
    check((await state(s.page)).pill, 'no pill bar after resizing to a phone');
    await s.page.setViewportSize(VP.ipad); await wait(s.page, 1400);
    check(await s.page.evaluate(() => !document.querySelector('.m3-nav').classList.contains('md-pillnav')), 'pill left on the rail');
    noErrors(s); await s.close();
  },

  // Narrow and wide phones: the bar fits, the current label doesn't clip, no sideways scroll.
  async widths(browser) {
    for (const w of [320, 375, 430]) {
      const s = await signedInPage(browser, { role: 'manager', viewport: { width: w, height: 800 } });
      await wait(s.page, 1200);
      const r = await s.page.evaluate(() => {
        const n = document.querySelector('.m3-nav'), nb = n.getBoundingClientRect();
        const over = [].some.call(n.querySelectorAll('.m3-nav-i'), b => { const x = b.getBoundingClientRect(); return getComputedStyle(b).display !== 'none' && (x.right > nb.right + 1 || x.left < nb.left - 1); });
        return { over, hs: document.documentElement.scrollWidth > window.innerWidth + 1 };
      });
      check(!r.over && !r.hs, w + ' ' + JSON.stringify(r));
      if (w === 320) await s.page.screenshot({ path: path.join(SHOTS, 'pill-320.png') });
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
