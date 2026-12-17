// The React Leaderboard and How to earn points pages (HeroHub_v104/src/points), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/points/points-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8874);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
const PHONE = { width: 390, height: 844 };
fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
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
// Opens the app in demo mode and goes to a screen the way the menu does (goTo).
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: opts.dark ? 'dark' : 'light' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Points pages? did not load|Leaderboard or Points page hit an error|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && typeof window.goTo === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  if (opts.dark) await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.evaluate(s => window.goTo(s), opts.screen || 'leaderboard');
  await page.waitForTimeout(opts.wait || 2500);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png'), fullPage: true });

const CASES = {
  // A manager: the six cards on one light surface; the legacy board, Tech of the Month card and guide draw nothing.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(async () => {
      const R = document.getElementById('hq-lb-root'), w = hqPointRange('week');
      const live = (await hqPoints(w.from, w.to)).length;
      return { cards: [...R.querySelectorAll('.rp-card')].map(c => c.className.match(/rp-(you|pod|all|tom|wins|manage)\b/)[1]).sort().join(),
        rows: R.querySelectorAll('[data-rp-row]').length, live, log: !!R.querySelector('.rp-log button'),
        legacy: document.getElementById('lb-board').innerHTML.trim().length, tomShown: !document.getElementById('hq-tom').hidden && getComputedStyle(document.getElementById('hq-tom')).display !== 'none',
        left: R.querySelector('[data-rp-left]').textContent, gold: getComputedStyle(R.querySelector('.rp-place.p1 .rp-block')).color,
        surfaces: new Set([...R.querySelectorAll('.rp-card')].map(c => getComputedStyle(c).backgroundColor)).size };
    });
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(r.cards === 'all,manage,pod,tom,wins,you', 'cards: ' + r.cards);
    check(r.rows === r.live && r.rows > 3, 'rows ' + r.rows + ' vs hub_points ' + r.live);
    check(r.log && r.legacy === 0 && !r.tomShown, JSON.stringify(r));
    check(/^Week ends in \d+d \d\dh \d\dm$/.test(r.left), 'countdown: ' + r.left);
    check(r.surfaces === 1, 'cards do not share one surface');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech: no Log a win, no Manage entries; their row is marked You and the standing card agrees with it.
  async tech_page(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const r = await d.page.evaluate(() => {
      const R = document.getElementById('hq-lb-root'), me = R.querySelector('.rp-row.is-me');
      return { log: !!R.querySelector('.rp-log'), manage: !!R.querySelector('.rp-manage'), me: me && me.querySelector('.rp-rk').textContent,
        tag: me && !!me.querySelector('.rp-you-tag'), rank: R.querySelector('.rp-rank').textContent };
    });
    await d.close();
    check(!r.log && !r.manage, 'manager tools shown to a tech: ' + JSON.stringify(r));
    check(r.me && r.tag && r.rank === '#' + r.me, JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Monthly and All time: the countdown follows, the choice is kept on the device, and All time has no movement.
  async periods(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('[data-rh-toggle="rp-period"] [data-rh-opt="month"]'); await d.page.waitForTimeout(1500);
    const m = await d.page.evaluate(() => ({ left: document.querySelector('[data-rp-left]').textContent, kept: localStorage.getItem('hq-lb-period') }));
    await d.page.click('[data-rh-toggle="rp-period"] [data-rh-opt="all"]'); await d.page.waitForTimeout(1500);
    const a = await d.page.evaluate(() => ({ left: document.querySelector('[data-rp-left]').textContent, mv: document.querySelectorAll('#hq-lb-root .rp-mv').length, rows: document.querySelectorAll('[data-rp-row]').length }));
    await d.page.evaluate(() => localStorage.removeItem('hq-lb-period'));
    await d.close();
    check(/^Month ends in/.test(m.left) && m.kept === 'month', JSON.stringify(m));
    check(a.left === 'Since Hero HQ started' && a.mv === 0 && a.rows > 0, JSON.stringify(a));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Rank by 5★: only people with five-star points, highest first, and the numbers match hub_points.
  async rank_by_category(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('[data-rh-toggle="rp-cat"] [data-rh-opt="star5"]'); await d.page.waitForTimeout(1200);
    const r = await d.page.evaluate(async () => {
      const w = hqPointRange('week'), per = hqPointKinds.find(k => k[0] === 'star5')[2];
      const want = (await hqPoints(w.from, w.to)).filter(x => x.reviews > 0).map(x => x.reviews * per).sort((a, b) => b - a);
      const got = [...document.querySelectorAll('#hq-lb-root .rp-all [data-rp-row] .rp-pt b')].map(b => +b.textContent.replace(/,/g, ''));
      return { want, got };
    });
    await d.close();
    check(r.got.length && r.got.join() === r.want.join(), JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The legacy saves still drive the page: any lbRender() call (after Log a win, Remove or a live change) reads again.
  async legacy_redraw_reads_again(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(async () => {
      let calls = 0; const real = window.hqPoints;
      window.hqPoints = function () { calls++; return real.apply(this, arguments); };
      window.lbRender(true);
      await new Promise(res => setTimeout(res, 1500));
      return { calls, legacy: document.getElementById('lb-board').innerHTML.trim().length };
    });
    await d.close();
    check(r.calls >= 1 && r.legacy === 0, JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Log a win and Tech of the Month open the legacy forms.
  async manager_forms(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#hq-lb-root .rp-log button'); await d.page.waitForTimeout(800);
    const sheet = await d.page.evaluate(() => !!document.querySelector('#lb-emp') && !!document.querySelector('#lb-cat'));
    await d.page.keyboard.press('Escape'); await d.page.waitForTimeout(600);
    await d.page.evaluate(() => { const c = document.querySelector('.hh-sheet [data-x], .hh-sheet-close'); if (c) c.click(); });
    await d.page.evaluate(() => document.querySelector('#hq-lb-root .rp-tom .rh-btn').click()); await d.page.waitForTimeout(1200);
    const tom = await d.page.evaluate(() => { const x = document.getElementById('hq-tom-dlg'); return !!x && !x.hidden; });
    await d.close();
    check(sheet, 'Log a win sheet did not open');
    check(tom, 'Tech of the Month dialog did not open');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // How to earn points: six ways with today's values from hqPointKinds, the worked example adds up, and the links
  // between the two pages work both ways.
  async points_guide(browser, base) {
    const d = await open(browser, base + '?demo=tech', { screen: 'points' });
    const r = await d.page.evaluate(() => {
      const R = document.getElementById('hq-pp-root');
      const k = id => hqPointKinds.find(x => x[0] === id)[2];
      return { ways: [...R.querySelectorAll('[data-rp-way]')].map(w => w.getAttribute('data-rp-way') + '=' + w.querySelector('.rp-way-pts strong').textContent).join(),
        want: ['upsell', 'asked', 'star5', 'clean', 'photo', 'compliment'].map(id => id + '=' + k(id)).join(),
        ex: R.querySelector('.rp-ex-pts strong').textContent, exWant: String(k('upsell') + 6 * k('dollar') + k('star5')),
        legacy: document.getElementById('pp-root').innerHTML.trim().length };
    });
    await shot(d.page, 'guide-phone');
    await d.page.click('#hq-pp-root .rp-top-acts .rh-btn'); await d.page.waitForTimeout(1200);
    const lb = await d.page.evaluate(() => document.getElementById('leaderboard').classList.contains('active'));
    await d.page.click('#hq-lb-root a[data-hq-points]'); await d.page.waitForTimeout(1000);
    const back = await d.page.evaluate(() => document.getElementById('points').classList.contains('active'));
    await d.close();
    check(r.ways === r.want, r.ways + ' vs ' + r.want);
    check(r.ex === r.exWant && r.legacy === 0, JSON.stringify(r));
    check(lb && back, 'links: leaderboard ' + lb + ', back to points ' + back);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The #points address the shop TV's QR code opens still lands on the guide.
  async points_link(browser, base) {
    const d = await open(browser, base + '?demo=tech#points', { screen: 'dashboard' });
    await d.page.evaluate(() => { location.hash = '#points'; }); await d.page.waitForTimeout(1500);
    const r = await d.page.evaluate(() => ({ on: document.getElementById('points').classList.contains('active'), ways: document.querySelectorAll('#hq-pp-root [data-rp-way]').length }));
    await d.close();
    check(r.on && r.ways === 6, JSON.stringify(r));
  },
  // Phones: one column, nothing wider than the screen, no header Log a win (the floating + does it).
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE });
    const r = await d.page.evaluate(() => {
      const R = document.getElementById('hq-lb-root'), vw = document.documentElement.clientWidth;
      const wide = [...R.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > vw + 1).map(e => e.className).slice(0, 3);
      const order = [...R.querySelectorAll('.rp-card')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(c => c.className.match(/rp-(you|pod|all|tom|wins|manage)\b/)[1]);
      return { wide, order: order.join(), log: getComputedStyle(R.querySelector('.rp-log')).display };
    });
    await shot(d.page, 'manager-phone');
    await d.close();
    check(!r.wide.length, 'wider than the screen: ' + r.wide.join(' | '));
    check(r.order === 'you,pod,all,tom,wins,manage', 'order: ' + r.order);
    check(r.log === 'none', 'header Log a win shows on a phone');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // House rules: no looping animation, no blur, no bar graph parts.
  async house_rules(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => {
      const all = [...document.querySelectorAll('#hq-lb-root *, #hq-pp-root *')];
      return { loops: all.filter(e => { const s = getComputedStyle(e); return s.animationIterationCount === 'infinite' && s.animationName !== 'none'; }).length,
        blur: all.filter(e => { const s = getComputedStyle(e); return /blur/.test(s.filter + s.backdropFilter); }).length,
        bars: document.querySelectorAll('#hq-lb-root .lb-why-bar, #hq-lb-root .lbp-bar, #hq-lb-root [class*="bar"]').length };
    });
    await d.close();
    check(!r.loops && !r.blur && !r.bars, JSON.stringify(r));
  },
  // ?points=old brings back the legacy pages on this device; ?points=new turns the React pages back on.
  async fallback_old(browser, base) {
    const d = await open(browser, base + '?demo&points=old');
    const r = await d.page.evaluate(() => ({ react: !!document.getElementById('hq-lb-root'), cls: document.documentElement.classList.contains('hq-rpoints'),
      legacy: !!document.querySelector('#lb-board .lb-hero, #lb-board .pgm'), kept: localStorage.getItem('hq-points') }));
    await d.page.goto(base + '?demo&points=new');
    await d.page.waitForFunction(() => window.hqShell && hqShell.ready && window.authUser, null, { timeout: 20000 });
    await d.page.waitForTimeout(1200);
    await d.page.evaluate(() => goTo('leaderboard')); await d.page.waitForTimeout(2000);
    const n = await d.page.evaluate(() => ({ rows: document.querySelectorAll('#hq-lb-root [data-rp-row]').length, kept: localStorage.getItem('hq-points') }));
    await d.close();
    check(!r.react && !r.cls && r.legacy && r.kept === 'old', 'old: ' + JSON.stringify(r));
    check(n.rows > 0 && n.kept === null, 'new: ' + JSON.stringify(n));
    check(!d.errors.length, d.errors.join(' | '));
  },
  async look(browser, base) {
    for (const [name, url, vp, dark, screen] of [['tech-desk', '?demo=tech', null, false, 'leaderboard'], ['dark-desk', '?demo', null, true, 'leaderboard'], ['guide-desk', '?demo', null, false, 'points']]) {
      const d = await open(browser, base + url, { viewport: vp, dark, screen });
      await shot(d.page, name);
      await d.close();
      check(!d.errors.length, d.errors.join(' | '));
    }
  }
};

(async () => {
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  let failed = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(browser, base); console.log('PASS', name); }
    catch (e) { failed++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
