// The React desktop sidebar (HeroHub_v104/src/side), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/side/side-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8874);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port, root) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: the new sidebar did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.side, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 3000);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const state = page => page.evaluate(() => {
  const s = document.querySelector('.sd'), old = document.getElementById('hh-desktop-sidebar');
  return { shown: !!s && getComputedStyle(s).display !== 'none', w: s ? Math.round(s.getBoundingClientRect().width) : 0, old: !!old && getComputedStyle(old).display !== 'none',
    rows: [...document.querySelectorAll('.sd-nav > [data-sd-row]')].map(r => r.getAttribute('data-sd-row')), on: (document.querySelector('.sd-row.is-on') || { getAttribute() { return ''; } }).getAttribute('data-sd-row'),
    team: document.querySelectorAll('[data-sd-person]').length, screenLeft: Math.round(document.querySelector('.screen.active').getBoundingClientRect().left) };
});

const CASES = {
  // Desktop: the new sidebar takes the legacy column's place and width, lists the main pages with counts, and the team.
  async desktop(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await state(d.page);
    check(s.shown && !s.old, 'the new sidebar shows and the legacy column is hidden: ' + JSON.stringify(s));
    check(s.w > 240 && s.w <= 270 && s.screenLeft >= 270, 'it fits the 270px column and the page starts after it: ' + s.w);
    check(await d.page.evaluate(() => document.documentElement.classList.contains('hq-rside-on')), 'the old menu is hidden only while the new one is drawn (hq-rside-on)');
    check(['home', 'boards', '__bell', 'teamchat', 'announcements'].every((k, i) => s.rows[i] === k), 'the five lead rows come first: ' + s.rows.join(','));
    check(s.on === 'home' && s.team > 3, 'Dashboard is marked and the team is listed');
    const counts = await d.page.evaluate(() => [...document.querySelectorAll('.sd-nav [data-sd-row]')].filter(r => r.querySelector('.sd-n')).map(r => r.getAttribute('data-sd-row') + '=' + r.querySelector('.sd-n').textContent + '/' + window.hqNav.count(r.getAttribute('data-sd-row')).n));
    check(counts.filter(c => !/^__bell/.test(c)).every(c => { const m = c.match(/=(\d+)\/(\d+)$/); return m && m[1] === m[2]; }), 'each count is the legacy menu\'s number: ' + counts.join(' '));
    check(!d.errors.length, d.errors.join(' | '));
    await shot(d.page, 'desktop'); await d.close();
  },
  // Rows open their pages, the highlight follows, and the + buttons, search, notifications and a teammate all work.
  async actions(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-sd-row="teamchat"] .sd-row-b'); await p.waitForTimeout(800);
    check((await state(p)).on === 'teamchat' && await p.evaluate(() => window.hqNav.current() === 'teamchat'), 'Chat opens and is marked');
    await p.click('[data-sd-row="boards"] .sd-add'); await p.waitForTimeout(1500);
    check(await p.evaluate(() => !!document.querySelector('.rb-layer [data-rb-form="new"], #ws-root .ws-sheet')), 'the + on Workspace opens a new task');
    await p.keyboard.press('Escape'); await p.click('.sd-search'); await p.waitForTimeout(400);
    check(await p.evaluate(() => { const c = document.getElementById('m-cmdk'); return !!c && !c.hidden; }), 'Search opens the search box');
    await p.keyboard.press('Escape'); await p.click('[data-sd-row="__bell"] .sd-row-b'); await p.waitForTimeout(400);
    const np = await p.evaluate(() => { const n = document.querySelector('.sd-np'), r = n && n.getBoundingClientRect(), s = document.querySelector('.sd').getBoundingClientRect(), old = document.getElementById('hh-notify-panel');
      return { on: !!n, beside: !!r && r.left >= s.right, rows: n ? n.querySelectorAll('.np-item').length : 0, old: !!old && !old.hidden, unread: window.hhNotify.count() }; });
    check(np.on && np.beside && np.rows > 0 && !np.old, 'Notifications opens its list beside the sidebar row: ' + JSON.stringify(np));
    check(np.unread === 0, 'opening the list reads it');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    check(await p.evaluate(() => !document.querySelector('.sd-np')), 'Escape closes the list');
    await p.evaluate(() => window.hhNotify.open()); await p.waitForTimeout(400);
    check(await p.evaluate(() => !!document.querySelector('.sd-np')), 'search\'s "Show notifications" opens the same list');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.keyboard.press('Escape'); await p.click('.sd-all .sd-row-b'); await p.waitForTimeout(400);
    check(await p.locator('.sd-allbox [data-sd-row]').count() > 5, 'All pages lists the rest');
    const uid = await p.getAttribute('[data-sd-person]', 'data-sd-person');
    await p.click('[data-sd-person] .sd-person-b'); await p.waitForTimeout(1000);
    check(await p.evaluate(u => window.tcCurrentChannel === 'dm-' + u, uid), 'a teammate opens a message to them');
    check(!d.errors.length, d.errors.join(' | '));
    await d.close();
  },
  // Folded: a 75px rail, icons only, a floating label beside what is hovered, and the choice is remembered.
  async rail(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('.sd-fold'); await p.waitForTimeout(600);
    const s = await state(p);
    check(s.w > 50 && s.w <= 75 && await p.evaluate(() => document.body.classList.contains('m-mini') && !document.querySelector('.sd-row-t')), 'the rail fits the 75px column with no labels: ' + s.w);
    await p.hover('[data-sd-row="teamchat"] .sd-row-b'); await p.waitForTimeout(350);
    const tip = await p.evaluate(() => { const t = document.querySelector('.sd-tip'); if (!t) return null; const r = t.getBoundingClientRect(); return { text: t.textContent, left: r.left, right: r.right, vw: innerWidth }; });
    check(tip && /Chat/.test(tip.text) && tip.left >= 75 && tip.right < tip.vw, 'the label floats beside the rail, not clipped: ' + JSON.stringify(tip));
    await p.focus('[data-sd-person] .sd-person-b'); await p.waitForTimeout(300);
    check(await p.evaluate(() => /Online|Offline/.test((document.querySelector('.sd-tip') || {}).textContent || '')), 'a focused teammate shows their name and status');
    await shot(p, 'rail');
    check(await p.evaluate(() => getComputedStyle(document.querySelector('.sd-fold')).display === 'none'), 'the rail has no expand button of its own');
    check(await p.evaluate(() => ['m-menu-btn', 'm-bell-top'].every(id => getComputedStyle(document.getElementById(id)).display === 'none')), 'the top bar menu button and bell are hidden');
    // Home has nothing left in the top bar, so the bar is not a strip there; other pages keep it for their name and buttons.
    const bar = () => p.evaluate(() => { const t = document.getElementById('m-topbar'), c = getComputedStyle(t), h = document.querySelector('#hq-home-root'); return { bg: c.backgroundColor, pe: c.pointerEvents, crumb: t.classList.contains('has-crumb'), homeTop: h ? Math.round(h.getBoundingClientRect().top) : null, barBottom: Math.round(t.getBoundingClientRect().bottom) }; });
    await p.evaluate(() => window.goTo('home')); await p.waitForTimeout(600);
    const b1 = await bar();
    check(!b1.crumb && b1.bg === 'rgba(0, 0, 0, 0)' && b1.pe === 'none' && b1.homeTop < b1.barBottom, 'on Home the empty top bar is gone and Home starts where it was: ' + JSON.stringify(b1));
    await p.evaluate(() => window.goTo('timeoff')); await p.waitForTimeout(700);
    const b2 = await bar();
    check(b2.crumb && b2.bg !== 'rgba(0, 0, 0, 0)' && b2.pe !== 'none', 'other pages keep the bar with their name: ' + JSON.stringify(b2));
    await p.evaluate(() => window.goTo('home')); await p.waitForTimeout(500);
    const uf = () => p.evaluate(() => { const u = document.querySelector('.sd-unfold'), r = u.getBoundingClientRect(), s = document.querySelector('.sd').getBoundingClientRect(), a = document.querySelector('.sd-av.is-me').getBoundingClientRect();
      return { o: +getComputedStyle(u).opacity, gap: Math.round(r.left - s.right), clear: r.left >= a.right, card: !!document.querySelector('.sd-unfold-card') }; });
    await p.mouse.move(700, 500); await p.waitForTimeout(400);
    let u = await uf();
    check(u.o < 0.05 && !u.card, 'the expand arrow is hidden until the top of the rail is hovered: ' + JSON.stringify(u));
    await p.hover('[data-sd-row="teamchat"] .sd-row-b'); await p.waitForTimeout(400);
    check((await uf()).o < 0.05, 'hovering lower on the rail does not show it');
    await p.hover('.sd-me'); await p.waitForTimeout(500);
    u = await uf();
    check(await p.evaluate(() => !document.querySelector('.sd-tip')), 'the person\'s own button shows no hover label');
    check(u.o > 0.95 && u.gap <= 0 && u.clear, 'hovering the top of the rail pops the arrow out, touching the rail and clear of the person: ' + JSON.stringify(u));
    await p.hover('.sd-unfold'); await p.waitForTimeout(300);
    check((await uf()).o > 0.95, 'it stays while the pointer moves onto it');
    await p.click('.sd-unfold'); await p.waitForTimeout(500);
    check(await p.evaluate(() => !document.body.classList.contains('m-mini')), 'clicking the arrow expands the menu');
    await p.keyboard.press('Control+\\'); await p.waitForTimeout(400);
    check(await p.evaluate(() => document.body.classList.contains('m-mini')), 'Ctrl + backslash folds it again');
    await p.hover('.sd-me'); await p.waitForTimeout(400); await p.click('.sd-unfold'); await p.waitForTimeout(500);
    check((await state(p)).w > 240, 'the top bar menu button expands it again');
    check(await p.evaluate(() => ['m-account-btn', 'm-search-pill', 'm-theme-btn'].every(id => { const e = document.getElementById(id); return !e || getComputedStyle(e).display === 'none'; })), 'the top bar copies of profile, search and theme are hidden');
    // The person's button opens the account menu (settings, light or dark, Home card sizes), on Home and elsewhere.
    for (const where of ['home', 'calendar']) {
      if (where !== 'home') { await p.evaluate(w => window.goTo(w), where); await p.waitForTimeout(700); }
      await p.click('.sd-me'); await p.waitForTimeout(500);
      const m = await p.evaluate(() => { const e = document.getElementById('m-account-menu'), r = e.getBoundingClientRect(), s = document.getElementById('m-menu-settings').getBoundingClientRect(); const top = document.elementFromPoint(s.left + 30, s.top + 12); return { open: !e.hidden, h: Math.round(r.height), hit: !!(top && top.closest('#m-menu-settings')) }; });
      check(m.open && m.h > 150 && m.hit, 'the account menu opens from the sidebar on ' + where + ' and its rows can be clicked: ' + JSON.stringify(m));
      await p.click('.sd-me'); await p.waitForTimeout(300);
      check(await p.evaluate(() => (e => !e || e.hidden)(document.getElementById('m-account-menu'))), 'a second click closes it (' + where + ')');
    }
    await p.click('.sd-me'); await p.waitForTimeout(400); await p.click('#m-menu-settings'); await p.waitForTimeout(700);
    check(await p.evaluate(() => document.getElementById('settings').classList.contains('active') && (e => !e || e.hidden)(document.getElementById('m-account-menu'))), 'Settings opens from the menu');
    check(!d.errors.length, d.errors.join(' | '));
    await d.close();
  },
  // Not desktop: nothing of the new sidebar shows on a tablet, the Duo or a phone, and the old menu is untouched.
  async not_desktop(browser, base) {
    for (const vp of [{ width: 1024, height: 768 }, { width: 760, height: 560 }, { width: 390, height: 800 }]) {
      const d = await open(browser, base + '?demo', { viewport: vp });
      const s = await d.page.evaluate(() => { const x = document.querySelector('.sd'); return !!x && getComputedStyle(x).display !== 'none'; });
      check(!s, 'hidden at ' + vp.width + 'px');
      check(!d.errors.length, d.errors.join(' | '));
      await d.close();
    }
  },
  // ?nav=old puts the previous menu back on this device; reduced motion still works; dark follows the app theme.
  async fallback_calm_dark(browser, base) {
    let d = await open(browser, base + '?demo&nav=old');
    check(await d.page.evaluate(() => !document.querySelector('.sd') && getComputedStyle(document.getElementById('hh-desktop-sidebar')).display !== 'none'), '?nav=old shows the previous menu');
    await d.close();
    d = await open(browser, base + '?demo&nav=new', { reduce: true });
    await d.page.evaluate(() => window.hhSetThemeMode && window.hhSetThemeMode('dark')); await d.page.waitForTimeout(700);
    await d.page.click('[data-sd-row="teamchat"] .sd-row-b'); await d.page.waitForTimeout(500);
    const s = await state(d.page);
    const bg = await d.page.evaluate(() => getComputedStyle(document.querySelector('.sd')).backgroundColor);
    check(s.on === 'teamchat', 'rows still work with reduced motion');
    check(!/255, 255, 255/.test(bg), 'the sidebar is dark in dark mode: ' + bg);
    check(!d.errors.length, d.errors.join(' | '));
    await shot(d.page, 'dark'); await d.close();
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
