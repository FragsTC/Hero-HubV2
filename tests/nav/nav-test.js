// Main menu tests (js/layout.js paintNav): counts, folding sections, links under busy pages, quick "+" rows.
// Run from the repo root:  node tests/nav/nav-test.js <case>   (or "all"). Needs the app served at BASE.
// Uses tests/boards' signedInPage (HubDB faked). Counts are stubbed through the same hooks the app uses:
// hhNavCount(key, n) and window.annItems + the wh-ann-last marker.
const { chromium } = require('playwright');
const { signedInPage, teamFixtures, VP } = require('../boards/ui-test.js');

function check(cond, msg) { if (!cond) throw new Error(msg); }
const noErrors = (s) => check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
const wait = (p, ms) => p.waitForTimeout(ms);
const badge = (page, go) => page.evaluate((g) => { const b = document.querySelector('#hh-desktop-sidebar button[data-go="' + g + '"] .m-nav-badge'); return b ? b.textContent : null; }, go);
const label = (page, go) => page.$eval('#hh-desktop-sidebar button[data-go="' + go + '"]', el => el.getAttribute('aria-label'));
const secState = (page, sec) => page.evaluate((n) => {
  const s = document.querySelector('#hh-desktop-sidebar .m-nav-sec[data-section="' + n + '"]'), b = s.querySelector('.m-nav-fold'), items = s.querySelector('.m-nav-items');
  return { folded: s.classList.contains('is-folded'), expanded: b.getAttribute('aria-expanded'), disabled: b.getAttribute('aria-disabled'), itemsShown: items.offsetParent !== null, badge: b.querySelector('.m-nav-sec-badge').hidden ? '' : b.querySelector('.m-nav-sec-badge').textContent };
}, sec);
const subs = (page, item) => page.evaluate((i) => {
  // A pinned page is listed once, at the top, and that row carries its links (8.76.2); otherwise its row in its group.
  const box = document.querySelector('#hh-desktop-sidebar .m-nav-item[data-pin-item="' + i + '"] .m-nav-subs') || document.querySelector('#hh-desktop-sidebar .m-nav-item[data-item="' + i + '"] .m-nav-subs');
  return { open: !!box && !box.hidden && box.offsetParent !== null, labels: box ? [].map.call(box.querySelectorAll('[data-nav-sub]'), b => b.textContent.trim()) : [] };
}, item);
// Wide menu (1024px and up): the groups sit under "More pages", closed until opened (remembered per person).
const openMore = (page) => page.evaluate(() => { const b = document.querySelector('#hh-desktop-sidebar .m-nav-morepages'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); });
// Two pages that share a browser context (so localStorage survives a "reload").
function sharedContext(ctx) { return { newPage: (o) => ctx.newPage(o) }; }

const CASES = {
  // Counts show only above zero, update live, read well to a screen reader, and become a dot in mini mode.
  async badges(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.desktop });
    await wait(s.page, 1300);   // let the app's own first counts (all zero here) land
    check(await badge(s.page, 'teamchat') === null, 'chat badge with nothing unread');
    await s.page.evaluate(() => hhNavCount('teamchat', 3));
    check(await badge(s.page, 'teamchat') === '3', 'chat badge did not appear');
    check(await label(s.page, 'teamchat') === 'Chat, 3 unread', 'chat label: ' + await label(s.page, 'teamchat'));
    await s.page.evaluate(() => hhNavCount('teamchat', 120));
    check(await badge(s.page, 'teamchat') === '99+', 'big counts cap at 99+');
    await s.page.evaluate(() => hhNavCount('teamchat', 0));
    check(await badge(s.page, 'teamchat') === null, 'chat badge did not go away');
    check(await label(s.page, 'teamchat') === 'Chat', 'chat label after read');
    // Announcements: same rule as the bell (newer than the last one opened).
    await s.page.evaluate(() => { const now = Date.now(); window.annItems = [{ ts: now, title: 'A' }, { ts: now - 5, title: 'B' }]; localStorage.setItem('wh-ann-last', '1'); hhPaintNav(); });
    check(await badge(s.page, 'announcements') === '2', 'announcements badge');
    await s.page.evaluate(() => { localStorage.setItem('wh-ann-last', String(Date.now() + 1000)); hhPaintNav(); });
    check(await badge(s.page, 'announcements') === null, 'announcements badge stayed after reading');
    // Manager counts: review time off and upsells are red ("needs you").
    await s.page.evaluate(() => { hhNavCount('timeoff-review', 2); hhNavCount('upsells', 4); });
    check(await badge(s.page, 'timeoff') === '2' && await badge(s.page, 'upsells') === '4', 'manager badges');
    check(await s.page.$eval('[data-go="upsells"] .m-nav-badge', el => el.classList.contains('is-urgent')), 'upsells badge not urgent');
    check(await label(s.page, 'upsells') === 'Upsells, 4 waiting for approval', 'upsells label');
    // Trucks: open repairs + maintenance due soon / overdue, from the modules' own lists.
    await s.page.evaluate(() => { window.HQRepairs = { loaded: true, openItems: () => [1, 2] }; window.HQMaint = { loaded: true, attention: () => [1] }; hhPaintNav(); });
    check(await badge(s.page, 'truckinspect') === '3', 'truck badge: ' + await badge(s.page, 'truckinspect'));
    // Hovering a row with a count: the pin that fades in never sits on the count (a row with a sub-menu too).
    await s.page.evaluate(() => hhNavCount('boards', 14));
    let seen = 0;
    for (const g of ['upsells', 'boards']) {
      const sel = '#hh-desktop-sidebar .m-nav-item:has(> button[data-go="' + g + '"])';
      if (!(await s.page.$(sel + ' > .m-nav-pin')) || !(await s.page.$(sel + ' .m-nav-badge'))) continue;
      seen++;
      await s.page.hover(sel + ' > button[data-go]'); await wait(s.page, 300);
      const o = await s.page.evaluate((q) => { const r = (e) => e.getBoundingClientRect(), b = r(document.querySelector(q + ' .m-nav-badge')), p = r(document.querySelector(q + ' > .m-nav-pin')); return b.right <= p.left + 1 || b.left >= p.right - 1; }, sel);
      check(o, g + ': pin overlaps the count on hover');
    }
    check(seen > 0, 'no row with both a pin and a count to check');
    // Mini mode: a dot on the icon.
    await s.page.click('#m-menu-btn'); await s.page.mouse.move(900, 600); await wait(s.page, 350);
    const dot = await s.page.$eval('[data-go="upsells"] .m-nav-badge', el => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return { w: Math.round(r.width), fs: c.fontSize }; });
    check(dot.w === 9 && dot.fs === '0px', 'mini badge is not a dot: ' + JSON.stringify(dot));
    check(await s.page.evaluate(() => [].every.call(document.querySelectorAll('#hh-desktop-sidebar .m-nav-more, #hh-desktop-sidebar .m-nav-subs, #hh-desktop-sidebar .m-nav-chev'), el => el.offsetParent === null)), 'mini mode shows links or folding UI');
    await s.page.click('#m-menu-btn');
    noErrors(s); await s.close();
  },

  // Folding a section is remembered per person across a reload; the keyboard works; a folded section totals its counts.
  async fold_persists(browser) {
    const ctx = await browser.newContext();
    let s = await signedInPage(sharedContext(ctx), { role: 'manager', viewport: VP.desktop });
    check(await s.page.$eval('#hh-desktop-sidebar .m-nav-morepages', el => el.getAttribute('aria-expanded')) === 'false', 'More pages open by default');
    await openMore(s.page);
    // Leads start with Team and Sales folded (rarely used); opening one is remembered.
    let st = await secState(s.page, 'Team');
    check(st.folded && st.expanded === 'false' && !st.itemsShown, 'Team not folded by default');
    check((await secState(s.page, 'Sales')).folded, 'Sales not folded by default');
    await s.page.click('#hh-desktop-sidebar .m-nav-fold[data-fold="Team"]');
    st = await secState(s.page, 'Team');
    check(!st.folded && st.expanded === 'true' && st.itemsShown, 'Team did not open');
    await wait(s.page, 1300);   // let the app's own first counts (all zero here) land
    await s.page.evaluate(() => hhNavCount('upsells', 5));
    await wait(s.page, 50);
    check((await secState(s.page, 'Sales')).badge === '5', 'folded Sales does not total its counts');
    check(/5 waiting inside/.test(await s.page.$eval('.m-nav-fold[data-fold="Sales"]', el => el.getAttribute('aria-label'))), 'folded total not in the label');
    // Keyboard: Space / Enter on the focused caption unfolds / folds.
    await s.page.focus('#hh-desktop-sidebar .m-nav-fold[data-fold="Sales"]');
    await s.page.keyboard.press('Space');
    check((await secState(s.page, 'Sales')).expanded === 'true', 'Space did not unfold Sales');
    check((await secState(s.page, 'Sales')).badge === '', 'open section still shows a total');
    await s.page.keyboard.press('Enter');
    check((await secState(s.page, 'Sales')).expanded === 'false', 'Enter did not fold Sales');
    noErrors(s); await s.close();
    s = await signedInPage(sharedContext(ctx), { role: 'manager', viewport: VP.desktop });
    st = await secState(s.page, 'Team');
    check(!st.folded && st.expanded === 'true' && st.itemsShown, 'Team open not remembered after reload');
    check((await secState(s.page, 'Sales')).folded, 'Sales fold not remembered after reload');
    noErrors(s); await s.close(); await ctx.close();
  },

  // The section holding the page you're on is always open.
  async current_section_open(browser) {
    const s = await signedInPage(browser, { role: 'manager', viewport: VP.desktop });
    await openMore(s.page);
    await s.page.click('#hh-desktop-sidebar .m-nav-fold[data-fold="Operations"]');
    check((await secState(s.page, 'Operations')).folded, 'Operations did not fold');
    await s.page.evaluate(() => goTo('assets'));   // Truck inspections sits in Work on wide screens
    await wait(s.page, 400);
    let st = await secState(s.page, 'Operations');
    check(!st.folded && st.expanded === 'true' && st.itemsShown && st.disabled === 'true', 'current section not forced open: ' + JSON.stringify(st));
    check(await s.page.$eval('[data-go="assets"]', el => el.classList.contains('active') && el.getAttribute('aria-current') === 'page'), 'active item lost');
    await s.page.click('#hh-desktop-sidebar .m-nav-fold[data-fold="Operations"]', { force: true });   // can't fold it while you're there
    check(!(await secState(s.page, 'Operations')).folded, 'folded the current section');
    await s.page.evaluate(() => goTo('home'));
    await wait(s.page, 400);
    st = await secState(s.page, 'Operations');
    check(st.folded && st.disabled === null, 'Operations did not go back to folded');
    noErrors(s); await s.close();
  },

  // Links under busy pages: open with the page, or behind the row's chevron; a link goes straight there.
  async sub_items_navigate(browser) {
    const s = await signedInPage(browser, { role: 'admin', viewport: VP.desktop, fixtures: teamFixtures() });
    check(!(await subs(s.page, 'truckinspect')).open, 'Truck links open while on the dashboard');
    // The chevron opens them without leaving the page.
    await s.page.click('#hh-desktop-sidebar .m-nav-more[data-more="truckinspect"]');
    let t = await subs(s.page, 'truckinspect');
    check(t.open && t.labels.join('|') === 'Repairs|Maintenance', 'truck links: ' + JSON.stringify(t));
    check(await s.page.$eval('.m-nav-more[data-more="truckinspect"]', el => el.getAttribute('aria-expanded')) === 'true', 'chevron aria-expanded');
    check(await s.page.evaluate(() => document.getElementById('home').classList.contains('active')), 'chevron navigated');
    await s.page.click('#hh-desktop-sidebar [data-nav-sub="truck:maint"]');
    await wait(s.page, 700);
    check(await s.page.evaluate(() => document.getElementById('truckinspect').classList.contains('active')), 'Maintenance did not open Truck Inspections');
    // Boards: each board from the boards list, opening that board.
    await s.page.evaluate(() => goTo('boards'));
    await wait(s.page, 900);
    const b = await subs(s.page, 'boards');
    check(b.open, 'Boards links not open on Boards');
    check(b.labels.slice(0, 4).join('|') === 'Tim’s board|Daniel’s board|Dylan’s board|Ryan’s board', 'board links: ' + b.labels.join('|'));
    check(b.labels[b.labels.length - 1] === 'New item', '+ row missing: ' + b.labels.join('|'));
    check(await s.page.$eval('[data-nav-sub="board:B1"]', el => el.classList.contains('is-current')), 'current board not marked');
    await s.page.click('#hh-desktop-sidebar [data-nav-sub="board:B2"]');
    await wait(s.page, 700);
    check(await s.page.evaluate(() => hqBoards.state.current && hqBoards.state.current.id === 'B2'), 'board link did not open that board');
    check(await s.page.$eval('[data-nav-sub="board:B2"]', el => el.classList.contains('is-current') && el.getAttribute('aria-current') === 'page'), 'B2 not current');
    // "+ New item" starts an item on your own board.
    await s.page.click('#hh-desktop-sidebar [data-nav-sub="boards:new"]');
    await wait(s.page, 800);
    check(await s.page.evaluate(() => hqBoards.state.current.id === 'B1' && document.activeElement && document.activeElement.classList.contains('bd-add-input')), '+ New item did not start an item on my board');
    // Time Off: Mine / Team switch the page's own panes.
    await s.page.evaluate(() => goTo('home'));
    await wait(s.page, 300);
    await s.page.click('#hh-desktop-sidebar .m-nav-more[data-more="timeoff"]');
    await s.page.click('#hh-desktop-sidebar [data-nav-sub="timeoff:team"]');
    await wait(s.page, 500);
    check(await s.page.evaluate(() => document.getElementById('timeoff').classList.contains('active') && document.getElementById('to-tab-team').getAttribute('aria-selected') === 'true'), 'Team link did not open the team pane');
    check(await s.page.$eval('[data-nav-sub="timeoff:team"]', el => el.classList.contains('is-current')), 'Team link not current');
    // Forms: the damage waiver opens straight to filling it in.
    await s.page.evaluate(() => goTo('forms'));
    await wait(s.page, 500);
    check((await subs(s.page, 'forms')).labels.join('|') === 'Damage waiver|Start a form', 'form links: ' + (await subs(s.page, 'forms')).labels.join('|'));
    await s.page.click('#hh-desktop-sidebar [data-nav-sub="form:damage-waiver"]');
    await wait(s.page, 500);
    check(await s.page.evaluate(() => hqForms.state.view === 'fill' && !!document.getElementById('fm-f-customerName')), 'waiver link did not open the fill-in form');
    noErrors(s); await s.close();
  },

  // Pinned pages show once: the group copy hides, sub-page rows included; the pin icon shows only on hover or focus.
  async pins_once(browser) {
    const s = await signedInPage(browser, { role: 'admin', viewport: { width: 1440, height: 1000 } });
    await wait(s.page, 300);
    const r = await s.page.evaluate(() => {
      const vis = (e) => !!e && e.offsetParent !== null;
      const ids = [...document.querySelectorAll('#hh-desktop-sidebar .m-nav-pins [data-pin-item]')].map(e => e.getAttribute('data-pin-item'));
      const twice = ids.filter(id => vis(document.querySelector('#hh-desktop-sidebar .m-nav-item[data-item="' + id + '"]')));
      const pinRow = document.querySelector('#hh-desktop-sidebar .m-nav-pins [data-pin-item="boards"]');
      return { ids, twice, chevron: vis(pinRow && pinRow.querySelector('.m-nav-more')), pinOpacity: getComputedStyle(pinRow.querySelector('.m-nav-pin')).opacity };
    });
    check(r.ids.join('|') === 'upsells|checks|boards|timeoff', 'default pins ' + r.ids.join('|'));
    check(!r.twice.length, 'listed twice: ' + r.twice.join('|'));
    check(r.chevron, 'pinned Boards row lost its chevron');
    check(r.pinOpacity === '0', 'pin icon showing without hover: ' + r.pinOpacity);
    await s.page.hover('#hh-desktop-sidebar .m-nav-pins [data-pin-item="boards"] > button[data-go]'); await wait(s.page, 300);
    check(await s.page.$eval('#hh-desktop-sidebar .m-nav-pins [data-pin-item="boards"] > .m-nav-pin', e => getComputedStyle(e).opacity) === '1', 'pin icon hidden on hover');
    await s.page.click('#hh-desktop-sidebar .m-nav-pins [data-pin-item="boards"] > .m-nav-more');
    check((await subs(s.page, 'boards')).open, 'pinned Boards chevron did not open its links');
    // Unpinning brings the row back in its group, links and all.
    await s.page.click('#hh-desktop-sidebar .m-nav-pins [data-pin-item="boards"] > .m-nav-pin'); await wait(s.page, 300);
    check(await s.page.$eval('#hh-desktop-sidebar .m-nav-item[data-item="boards"]', e => e.offsetParent !== null && !!e.querySelector('.m-nav-more')), 'Boards did not come back in its group');
    noErrors(s); await s.close();
  },

  // Wide menu: Today and Work, then "More pages" that opens in place, is remembered, stays open on one of its pages,
  // and totals its counts while closed. Every page stays reachable.
  async more_pages(browser) {
    const ctx = await browser.newContext();
    let s = await signedInPage(sharedContext(ctx), { role: 'manager', viewport: { width: 1440, height: 900 } });
    await wait(s.page, 300);
    const st = () => s.page.evaluate(() => {
      const vis = (e) => !!e && e.offsetParent !== null, side = document.getElementById('hh-desktop-sidebar');
      const btn = side.querySelector('.m-nav-morepages');
      return { work: [...side.querySelectorAll('#m-nav-sec-work .m-nav-item')].filter(vis).map(e => e.getAttribute('data-item')),
        open: btn.getAttribute('aria-expanded'), disabled: btn.getAttribute('aria-disabled'), uniforms: vis(side.querySelector('[data-item="uniforms"]')),
        badge: btn.querySelector('.m-nav-sec-badge').hidden ? '' : btn.querySelector('.m-nav-sec-badge').textContent,
        heads: [...side.querySelectorAll('.m-nav-label')].filter(vis).map(e => e.textContent.trim()) };
    });
    let r = await st();
    check(r.work.join('|') === 'teamchat|calendar|myday|truckinspect', 'Work rows: ' + r.work.join('|'));
    check(r.open === 'false' && !r.uniforms, 'More pages not closed by default');
    check(r.heads.join('|') === 'Today|Work', 'headings: ' + r.heads.join('|'));
    await s.page.evaluate(() => hhNavCount('announcements', 0));
    await s.page.evaluate(() => { window.annItems = [{ ts: Date.now(), title: 'A' }]; localStorage.setItem('wh-ann-last', '1'); hhPaintNav(); });
    check((await st()).badge === '1', 'closed More pages does not total its counts');
    await s.page.evaluate(() => goTo('uniforms')); await wait(s.page, 300);
    r = await st();
    check(r.open === 'true' && r.disabled === 'true' && r.uniforms, 'More pages not open on one of its pages: ' + JSON.stringify(r));
    await s.page.evaluate(() => goTo('home')); await wait(s.page, 300);
    check((await st()).open === 'false', 'More pages stayed open after leaving');
    await s.page.click('#hh-desktop-sidebar .m-nav-morepages');
    r = await st();
    check(r.open === 'true' && r.uniforms && r.badge === '', 'More pages did not open');
    noErrors(s); await s.close();
    s = await signedInPage(sharedContext(ctx), { role: 'manager', viewport: { width: 1440, height: 900 } });
    check((await st()).open === 'true', 'More pages open not remembered');
    // Desktop-only counts: checks waiting and overdue board items as red pills.
    await s.page.evaluate(() => { hhNavDeskCount('checks', 4); hhNavDeskCount('boards', 2); });
    check(await badge(s.page, 'checks') === '4' && await badge(s.page, 'boards') === '2', 'desk counts missing');
    check(await label(s.page, 'checks') === 'Checks, 4 waiting', 'checks label: ' + await label(s.page, 'checks'));
    noErrors(s); await s.close();
    // Under 1024px the drawer keeps the full grouped list.
    await ctx.close();
    s = await signedInPage(browser, { role: 'manager', viewport: { width: 820, height: 1180 } });
    r = await s.page.evaluate(() => { const side = document.getElementById('hh-desktop-sidebar'); return { wide: side.classList.contains('m-side-wide'), more: side.querySelector('.m-nav-morepages').hidden, box: side.querySelector('.m-nav-morebox').hidden, chatIn: side.querySelector('[data-item="teamchat"]').closest('.m-nav-sec').getAttribute('data-section') }; });
    check(!r.wide && r.more && !r.box && r.chatIn === 'Apps', 'drawer changed: ' + JSON.stringify(r));
    noErrors(s); await s.close();
  },

  // "+ Request time off" opens the request dialog, on a computer and from the phone menu (which closes).
  async request_timeoff(browser) {
    const s = await signedInPage(browser, { role: 'field', viewport: VP.desktop });
    await s.page.click('#hh-desktop-sidebar .m-nav-more[data-more="timeoff"]');
    await s.page.click('#hh-desktop-sidebar [data-nav-sub="timeoff:request"]');
    await wait(s.page, 500);
    check(await s.page.evaluate(() => { const d = document.getElementById('to-req-dlg'); return document.getElementById('timeoff').classList.contains('active') && d && !d.hidden; }), 'request dialog not open (desktop)');
    noErrors(s); await s.close();
    const p = await signedInPage(browser, { role: 'field', viewport: VP.phone });
    // Phones: More opens the menu card; its search finds "Request time off" and opens the request dialog.
    await p.page.click('.m3-nav [data-m3-go="more"]'); await wait(p.page, 400);
    await p.page.click('#m-menu-card [data-mc-act="search"]'); await wait(p.page, 200);
    await p.page.keyboard.type('request time off'); await wait(p.page, 200); await p.page.keyboard.press('Enter');
    await wait(p.page, 700);
    check(await p.page.evaluate(() => !window.hhMenuCard.isOpen() && !document.body.classList.contains('m-drawer-open')), 'menu stayed open');
    check(await p.page.evaluate(() => { const d = document.getElementById('to-req-dlg'); return d && !d.hidden; }), 'request dialog not open (phone)');
    check(await p.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'horizontal scroll on the phone');
    noErrors(p); await p.close();
  },

  // A field tech sees no manager items, links or counts, even when counts exist.
  async field_role(browser) {
    const s = await signedInPage(browser, { role: 'field', viewport: VP.desktop });
    await wait(s.page, 300);
    await s.page.evaluate(() => {
      hhNavCount('timeoff-review', 5); hhNavCount('upsells', 3);
      window.HQRepairs = { loaded: true, openItems: () => [1, 2] }; window.HQMaint = { loaded: true, attention: () => [1] };
      hhPaintNav();
    });
    const vis = (go) => s.page.evaluate((g) => { const b = document.querySelector('#hh-desktop-sidebar button[data-go="' + g + '"]'); return !!b && b.offsetParent !== null; }, go);
    check(!(await vis('boards')) && !(await vis('admin')), 'field sees manager items');
    check(await vis('upsells') && await vis('truckinspect'), 'field lost own items');
    check(await badge(s.page, 'upsells') === null && await badge(s.page, 'truckinspect') === null && await badge(s.page, 'timeoff') === null, 'field sees manager counts');
    check(await label(s.page, 'upsells') === 'Upsells', 'upsells label for field');
    await s.page.click('#hh-desktop-sidebar .m-nav-more[data-more="timeoff"]');
    const t = await subs(s.page, 'timeoff');
    check(t.labels.join('|') === 'Mine|Team|Request time off', 'field time off links: ' + t.labels.join('|'));
    check(!(await s.page.$('#hh-desktop-sidebar [data-nav-sub="boards:new"]')) || !(await s.page.$eval('#hh-desktop-sidebar [data-nav-sub="boards:new"]', el => el.offsetParent !== null)), 'field sees + New item');
    await s.page.click('#hh-desktop-sidebar .m-nav-more[data-more="truckinspect"]');
    check(await s.page.evaluate(() => !document.querySelector('#hh-desktop-sidebar [data-nav-sub^="truck:"] .m-nav-sub-n')), 'field sees truck link counts');
    await openMore(s.page);
    await s.page.click('#hh-desktop-sidebar .m-nav-fold[data-fold="Sales"]');
    check((await secState(s.page, 'Sales')).badge === '', 'field sees a folded Sales total');
    noErrors(s); await s.close();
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
