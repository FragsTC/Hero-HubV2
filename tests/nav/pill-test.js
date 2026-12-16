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
    // Under 1024px More opens the menu card (account, needs you, pins, search) beside the tab bar, not the drawer.
    check(await s.page.evaluate(() => !!(window.hhMenuCard && window.hhMenuCard.isOpen()) && !!document.querySelector('#m-menu-card .mc-sbar') && !document.body.classList.contains('m-drawer-open')), 'More did not open the menu card');
    await s.page.click('#m-menu-card [data-mc-act="search"]'); await wait(s.page, 300);
    check(await s.page.evaluate(() => document.querySelectorAll('#m-menu-card .mc-list [data-mc-go]').length > 8), 'search did not list every page');
    await s.page.keyboard.type('leader'); await wait(s.page, 200); await s.page.keyboard.press('Enter'); await wait(s.page, 800);
    st = await state(s.page);
    check(st.screen === 'leaderboard' && !(await s.page.evaluate(() => window.hhMenuCard.isOpen())), 'search + Enter did not open Leaderboard ' + JSON.stringify(st));
    await s.page.click('.m3-nav .m3-nav-i[data-m3-go="more"]'); await wait(s.page, 400);
    await s.page.keyboard.press('Escape'); await wait(s.page, 200);
    check(!(await s.page.evaluate(() => window.hhMenuCard.isOpen())), 'Escape did not close the menu card');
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
      const f = document.querySelector('.m3-fab'), n = document.querySelector('.m3-nav').getBoundingClientRect();
      const b = f && !f.hidden ? f.getBoundingClientRect() : null;
      return { fab: b && { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }, nav: { l: n.left, r: n.right, t: n.top, b: n.bottom }, title: f && f.title };
    });
    // Audit fix (v8.76.107): the bar stays full width for 44px labels, and the 56px + floats just above it, right aligned with the bar.
    check(r.fab && Math.round(r.fab.w) === 56 && Math.abs(r.fab.r - r.nav.r) < 1.5 && r.fab.b <= r.nav.t - 8 && r.title === 'Log upsell', 'button floats above the bar ' + JSON.stringify(r));
    // Old rule, kept for reference: a 60px round + to the right of the bar, 10px gap, centred on the same row, never over the bar.
    if (0) check(r.fab && Math.round(r.fab.w) === 60 && Math.round(r.fab.l - r.nav.r) === 10 && Math.abs((r.fab.t + r.fab.b) / 2 - (r.nav.t + r.nav.b) / 2) < 1.5 && r.title === 'Log upsell', 'button docked beside the bar ' + JSON.stringify(r));
    await s.page.screenshot({ path: path.join(SHOTS, 'pill-upsells-fab.png') });
    await s.page.evaluate(() => { const i = document.createElement('input'); i.id = 'lq-probe'; document.querySelector('.screen.active').prepend(i); i.focus(); });
    await wait(s.page, 500);
    const hidden = await s.page.evaluate(() => document.querySelector('.m3-nav').getBoundingClientRect().top >= window.innerHeight);
    check(hidden, 'bar did not step aside while typing');
    check(await s.page.evaluate(() => { const f = document.querySelector('.m3-fab'); return getComputedStyle(f).opacity === '0' && getComputedStyle(f).pointerEvents === 'none'; }), 'button did not step aside with the bar while typing');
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
  },

  // Foldable iPhone outer screen: status bar down the right side (a wide inset on that side only) -> the bar docks there.
  // Ordinary iPhones (no side inset upright, both sides when turned) keep the bottom bar and the old spacing.
  // Side dock Ticker: a quick tap opens a page; holding grows the dock's glass out at that row with its name;
  // sliding moves the bump and lifting opens that page; sliding well off the dock cancels. The pill follows the page.
  async dock_labels(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: { width: 453, height: 667 } }); const p = s.page;
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
    await p.evaluate(() => { window.dispatchEvent(new Event('resize')); window.goTo('home'); }); await wait(p, 900);
    const pos = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.m3-nav [data-m3-go]')].map(x => { const r = x.getBoundingClientRect(); return [x.getAttribute('data-m3-go'), [r.x + r.width / 2, r.y + r.height / 2]]; })));
    const dk = () => p.evaluate(() => { const n = document.querySelector('.m3-nav'), pl = n.querySelector('.hq-dk-pill'), cur = n.querySelector('.m3-nav-i[aria-current="page"]');
      return { held: n.classList.contains('is-held'), tk: n.classList.contains('is-tk'), over: (n.querySelector('.is-over') || {}).dataset ? n.querySelector('.is-over').getAttribute('data-m3-go') : null,
        bump: (() => { const bp = n.querySelector('.hq-dk-bp'), br = bp.getBoundingClientRect(), nr = n.getBoundingClientRect(); return { out: Math.round(nr.left - br.left), right: Math.round(br.right - nr.left), y: Math.round(br.top - nr.top), name: bp.textContent.length > 0 }; })(),
        names: [...n.querySelectorAll('.hq-dk-r span')].map(x => x.textContent).join(','), pillTop: pl && Math.round(pl.getBoundingClientRect().top), curTop: cur && Math.round(cur.getBoundingClientRect().top),
        fill: cur && cur.querySelector('.hq-dk-f') ? getComputedStyle(cur.querySelector('.hq-dk-f')).opacity : null, base: getComputedStyle(n.querySelector('.hq-dk-base')).backdropFilter }; });
    let r = await dk();
    check(/Home,Chat,Boards/.test(r.names) && /You$/.test(r.names) && !!(await p.$('.hq-dk-act [data-dk-act="add"]')), 'dock built with Add capsule ' + JSON.stringify(r));
    check(r.pillTop === r.curTop && r.fill === '1', 'pill on Home with filled icon ' + JSON.stringify(r));
    await p.mouse.move(...pos.home); await p.mouse.down(); await wait(p, 450);
    // the bump runs 2px under the dock edge so no hairline shows at the join
    r = await dk(); check(r.held && r.tk && r.over === 'home' && r.bump.out > 40 && Math.abs(r.bump.right - 2) <= 1 && r.bump.name, 'hold grows the ticker ' + JSON.stringify(r));
    await p.mouse.move(...pos.calendar, { steps: 8 }); await wait(p, 300);
    r = await dk(); check(r.over === 'calendar', 'bump follows the thumb ' + JSON.stringify(r));
    await p.screenshot({ path: path.join(SHOTS, 'side-ticker.png') });
    await p.mouse.up(); await wait(p, 900);
    check(await p.evaluate(() => document.querySelector('.screen.active').id) === 'calendar', 'slide + lift opens calendar');
    r = await dk(); check(!r.held && !r.tk && r.pillTop === r.curTop, 'ticker folds, pill on calendar ' + JSON.stringify(r));
    await p.mouse.move(...pos.boards); await p.mouse.down(); await wait(p, 400);
    await p.mouse.move(pos.boards[0], 10, { steps: 6 }); await p.mouse.up(); await wait(p, 700);
    check(await p.evaluate(() => document.querySelector('.screen.active').id) === 'calendar', 'slide off cancels');
    await p.mouse.click(...pos.teamchat); await wait(p, 700);
    check(await p.evaluate(() => document.querySelector('.screen.active').id) === 'teamchat', 'tap still opens chat');
    // holding the first or last item keeps the tab inside the dock, with no fillet past its end
    const ends = () => p.evaluate(() => { const n = document.querySelector('.m3-nav'), nr = n.getBoundingClientRect(), b = n.querySelector('.hq-dk-bp').getBoundingClientRect();
      const vis = s => getComputedStyle(n.querySelector(s)).display !== 'none';
      return { top: Math.round(b.top - nr.top), bot: Math.round(nr.bottom - b.bottom), ftT: vis('.hq-dk-ft.is-t'), ftB: vis('.hq-dk-ft.is-b') }; });
    for (const [k, end] of [[Object.keys(pos)[0], 'first'], [Object.keys(pos).slice(-1)[0], 'last']]) {
      await p.mouse.move(...pos[k]); await p.mouse.down(); await wait(p, 450);
      r = await ends();
      check(end === 'first' ? r.top >= 0 && !r.ftT && r.ftB : r.bot >= 0 && !r.ftB && r.ftT, 'ticker stays inside the dock at the ' + end + ' item ' + JSON.stringify(r));
      await p.mouse.move(pos[k][0], 10, { steps: 4 }); await p.mouse.up(); await wait(p, 600);
    }
    noErrors(s); await s.close();
  },

  async side_dock(browser) {
    const cases = [
      ['duo-outer', { width: 453, height: 667 }, { top: 0, right: 54, bottom: 0, left: 0 }, 'r'],
      ['duo-inner', { width: 1000, height: 703 }, { top: 0, right: 54, bottom: 0, left: 0 }, 'r'],
      ['iphone-up', { width: 393, height: 852 }, { top: 59, right: 0, bottom: 34, left: 0 }, ''],
      ['iphone-turned', { width: 852, height: 393 }, { top: 0, right: 59, bottom: 21, left: 59 }, ''],
      ['iphone-turned-small', { width: 667, height: 375 }, { top: 0, right: 47, bottom: 21, left: 47 }, ''],
    ];
    for (const [tag, vp, insets, want] of cases) {
      const s = await signedInPage(browser, { role: 'manager', viewport: vp });
      const cdp = await s.page.context().newCDPSession(s.page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await s.page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.goTo('home'); }); await wait(s.page, 900);
      const r = await s.page.evaluate(() => {
        const n = document.querySelector('.m3-nav'), nb = n && n.getBoundingClientRect(), sc = document.querySelector('.screen.active');
        return { side: window.hqSideStrip(), cls: document.body.classList.contains('hq-side'), nav: nb && { l: Math.round(nb.left), r: Math.round(nb.right), t: Math.round(nb.top), w: Math.round(nb.width), h: Math.round(nb.height) },
          go: [...document.querySelectorAll('.m3-nav [data-m3-go]')].map(b => b.getAttribute('data-m3-go')).join(','),
          mr: parseFloat(getComputedStyle(sc).marginRight) || 0, hs: document.documentElement.scrollWidth > innerWidth + 1, vw: innerWidth };
      });
      check(r.side === want && r.cls === !!want, tag + ' side ' + JSON.stringify(r));
      if (want) {
        check(r.nav.w <= 54 && r.nav.h > 200 && r.nav.l >= r.vw - 54 && r.nav.t >= 250, tag + ' dock ' + JSON.stringify(r.nav));
        check(!(await s.page.evaluate(() => document.body.classList.contains('m3-rail'))), tag + ' rail should give way to the dock');
        check(Math.round(r.mr) === 54 && !r.hs, tag + ' page edge ' + JSON.stringify(r));
        check(/timeoff,calendar,more$/.test(r.go) && !/checks/.test(r.go), tag + ' dock extras ' + r.go);
        const a = await s.page.evaluate(() => { const x = document.querySelector('.hq-dk-act'), q = x && x.getBoundingClientRect(), n = document.querySelector('.m3-nav').getBoundingClientRect();
          return q && { gap: Math.round(n.top - q.bottom), l: Math.round(q.left - n.left), fab: !!document.querySelector('.m3-fab:not([hidden])') && getComputedStyle(document.querySelector('.m3-fab')).display !== 'none' }; });
        check(a && a.gap === 12 && Math.abs(a.l) <= 1 && !a.fab, tag + ' Add capsule above the dock ' + JSON.stringify(a));
        await s.page.screenshot({ path: path.join(SHOTS, 'side-dock.png') });
      } else {
        check(r.mr === 0, tag + ' page spacing changed ' + JSON.stringify(r));
        check(!/checks|calendar/.test(r.go), tag + ' extras leaked ' + r.go);
        if (vp.width < 700) check(r.nav.h < 90 && r.nav.w > 200, tag + ' bottom bar ' + JSON.stringify(r.nav));
      }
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
