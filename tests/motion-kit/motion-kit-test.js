// The motion kit trial on the Checks page (HeroHub_v104/src/lib/motion-kit.jsx), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/motion-kit/motion-kit-test.js [case,...]
// Motion is left on here (the other suites run with reduced motion), so the moves themselves are checked.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = process.env.DIST || path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8893);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
function check(c, m) { if (!c) throw new Error('FAIL ' + m); }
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference',
    isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: opts.dsf || 1 });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.goTo('checks'));
  await page.waitForFunction(() => document.querySelector('#hq-checks-root [data-rc-row], #hq-checks-root .rc-empty'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(900);
  return { ctx, page, errors, close: () => ctx.close() };
}
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const ROWS = '#hq-checks-root [data-rc-row]';
// Every animation running under the Checks page or its sheets: what moves, and how.
const moving = page => page.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-checks-root, .rc-layer'))
  .map(a => ({ cls: String(a.effect.target.className || ''), props: (a.effect.getKeyframes() || []).reduce((s, k) => { Object.keys(k).forEach(p => { if (!/^(offset|easing|composite|computedOffset)$/.test(p)) s[p] = 1; }); return s; }, {}),
    ms: a.effect.getComputedTiming().duration, loops: a.effect.getComputedTiming().iterations })));
const OK_PROPS = /^(transform|opacity|x|y|scale|translate|rotate|paddingRight|padding-right|backgroundColor|background-color|color|borderColor|boxShadow)$/;

const CASES = {
  // The kit is on by default; the drawer comes in over 400ms and leaves in 250ms, on transform alone.
  async drawer_timing(browser, base) {
    const d = await open(browser, base + '?demo');
    const on = await d.page.evaluate(() => document.documentElement.classList.contains('hq-motion-kit'));
    await d.page.locator(ROWS).first().click();
    await d.page.waitForTimeout(120);
    const mid = await d.page.evaluate(() => { const e = document.querySelector('#hq-checks-root .rc-drawer'); return e ? new DOMMatrix(getComputedStyle(e).transform).m41 : -1; });
    const anims = await moving(d.page);
    await shot(d.page, 'drawer-opening');
    await d.page.waitForTimeout(500);
    const done = await d.page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('#hq-checks-root .rc-drawer')).transform).m41);
    await shot(d.page, 'desktop-drawer');
    await d.page.keyboard.press('Escape');
    await d.page.waitForTimeout(120);
    const leaving = await d.page.evaluate(() => !!document.querySelector('#hq-checks-root .rc-drawer'));
    await d.page.waitForTimeout(350);
    const gone = await d.page.evaluate(() => !document.querySelector('#hq-checks-root .rc-drawer'));
    await d.close();
    check(on, 'html.hq-motion-kit is not set');
    check(mid > 0 && done === 0, 'drawer not mid-slide at 120ms (x ' + mid + ') or not home at the end (x ' + done + ')');
    check(leaving && gone, 'drawer leave: still there at 120ms ' + leaving + ', gone by 470ms ' + gone);
    const bad = anims.filter(a => Object.keys(a.props).some(p => !OK_PROPS.test(p)) || a.loops === Infinity);
    check(!bad.length, 'something other than transform and opacity moved, or looped: ' + JSON.stringify(bad));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Two checks open: the blue mark under the tabs is one element that slides to the picked tab.
  async tabs_slide(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator(ROWS).nth(0).click(); await d.page.waitForTimeout(600);
    await d.page.locator(ROWS).nth(1).click(); await d.page.waitForTimeout(600);
    const x = () => d.page.evaluate(() => { const e = document.querySelectorAll('#hq-checks-root .rc-tab-ink'); return e.length === 1 ? Math.round(e[0].getBoundingClientRect().left) : -999; });
    const a = await x();
    await d.page.locator('#hq-checks-root .rc-tab:not(.is-on) [role="tab"]').first().click();
    await d.page.waitForTimeout(90);
    const mid = await x();
    await d.page.waitForTimeout(500);
    const b = await x();
    const title = await d.page.evaluate(() => { const t = document.querySelectorAll('#hq-checks-root .rc-d-title'); return t.length === 1 ? t[0].textContent : ''; });
    const tab = await d.page.evaluate(() => document.querySelector('#hq-checks-root .rc-tab.is-on [role="tab"]').textContent);
    await d.close();
    check(a !== -999 && b !== -999 && a !== b, 'tab mark did not move: ' + a + ' to ' + b);
    check(Math.min(a, b) < mid && mid < Math.max(a, b), 'tab mark jumped instead of sliding: ' + a + ', ' + mid + ', ' + b);
    check(title && title === tab, 'drawer shows "' + title + '" under tab "' + tab + '"');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Folding a group: its rows fade out, the groups under it slide up (no jump), unfolding brings the rows back.
  async fold(browser, base) {
    const d = await open(browser, base + '?demo');
    const g = '#hq-checks-root [data-rc-group="out"]';
    const n = await d.page.locator(g + ' [data-rc-row]').count();
    const top = () => d.page.evaluate(() => Math.round(document.querySelector('#hq-checks-root [data-rc-group="received"]').getBoundingClientRect().top));
    const t0 = await top();
    await d.page.locator(g + ' .rc-gh').click();
    await d.page.waitForTimeout(230);
    const t1 = await top();
    await d.page.waitForTimeout(500);
    const t2 = await top();
    const hid = await d.page.locator(g + ' [data-rc-row]').count();
    await d.page.locator(g + ' .rc-gh').click();
    await d.page.waitForTimeout(600);
    const back = await d.page.locator(g + ' [data-rc-row]').count(), t3 = await top();
    await d.close();
    check(n > 0 && hid === 0 && back === n, 'rows: ' + n + ' then ' + hid + ' then ' + back);
    check(t2 < t0 && t1 > t2 && t1 < t0, 'the group below jumped instead of sliding: ' + [t0, t1, t2].join(', '));
    check(t3 === t0, 'layout did not return: ' + t0 + ' vs ' + t3);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Marking a check received: the "still out" figure swaps to the new one and settles on a single value.
  async figure_swap(browser, base) {
    const d = await open(browser, base + '?demo');
    const txt = () => d.page.evaluate(() => document.querySelector('#hq-checks-root .rc-outline').textContent);
    const before = await txt();
    await d.page.locator('#hq-checks-root [data-rc-group="out"] [data-rc-row], #hq-checks-root [data-rc-group="overdue"] [data-rc-row]').first().click();
    await d.page.waitForTimeout(600);
    await d.page.locator('#hq-checks-root .rc-drawer .rc-rem-foot').getByRole('button', { name: /Mark received/ }).click();
    await d.page.waitForTimeout(1500);
    const after = await txt(), kids = await d.page.evaluate(() => document.querySelector('#hq-checks-root .rc-outline').children.length);
    await d.close();
    check(before !== after && kids === 1 && !/still out.*still out/.test(after), 'figure: "' + before + '" to "' + after + '" (' + kids + ' parts)');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A phone: the check opens in a bottom sheet that rises over 400ms.
  async phone_sheet(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true, dsf: 2 });
    await shot(d.page, 'phone-list');
    await d.page.locator(ROWS).first().tap();
    await d.page.waitForTimeout(120);
    const mid = await d.page.evaluate(() => { const e = document.querySelector('.rc-layer .rc-sheet'); return e ? new DOMMatrix(getComputedStyle(e).transform).m42 : -1; });
    await shot(d.page, 'phone-sheet-opening');
    await d.page.waitForTimeout(500);
    const done = await d.page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.rc-layer .rc-sheet')).transform).m42);
    await shot(d.page, 'phone-sheet');
    await d.close();
    check(mid > 0 && done === 0, 'sheet not mid-rise at 120ms (y ' + mid + ') or not home (y ' + done + ')');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?motion=old puts the previous motion back on this device; ?motion=new turns the kit on again.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&motion=old');
    await d.page.locator(ROWS).first().click(); await d.page.waitForTimeout(700);
    const s = await d.page.evaluate(() => ({ on: document.documentElement.classList.contains('hq-motion-kit'), ink: document.querySelectorAll('.rc-tab-ink').length, drawer: !!document.querySelector('#hq-checks-root .rc-drawer'),
      line: getComputedStyle(document.querySelector('#hq-checks-root .rc-tab.is-on')).boxShadow !== 'none' }));
    await d.page.goto(base + '?demo&motion=new'); await d.page.waitForTimeout(1500);
    const back = await d.page.evaluate(() => document.documentElement.classList.contains('hq-motion-kit'));
    await d.close();
    check(!s.on && !s.ink && s.drawer && s.line, 'old motion: ' + JSON.stringify(s));
    check(back, '?motion=new did not turn the kit back on');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Reduced motion: nothing slides; the drawer is simply there.
  async reduced(browser, base) {
    const d = await open(browser, base + '?demo', { reduce: true });
    await d.page.locator(ROWS).first().click();
    await d.page.waitForTimeout(60);
    const x = await d.page.evaluate(() => { const e = document.querySelector('#hq-checks-root .rc-drawer'); return e ? new DOMMatrix(getComputedStyle(e).transform).m41 : -1; });
    await d.close();
    check(x === 0, 'drawer still slides with reduced motion (x ' + x + ' at 60ms)');
    check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(SHOTS, { recursive: true });
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').filter(l => /intercepts|waiting for|FAIL|Timeout/.test(l)).slice(-3).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
