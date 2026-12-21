// The Team Directory profile card (HeroHub_v104/src/profiles/HoloCard.jsx) on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/holo/holo-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8897);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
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
const ROOT = '#hq-profiles-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.still ? 'reduce' : 'no-preference', isMobile: !!opts.mobile, hasTouch: !!opts.mobile, colorScheme: opts.dark ? 'dark' : 'light' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Team Directory did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.goTo('profiles'));
  await page.waitForSelector(ROOT + ' [data-rpf-row]', { timeout: 15000 });
  await page.waitForTimeout(900);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
// Opens the row of the person with the most points this month (or the first row) and returns its card locator.
async function openTop(p) {
  const id = await p.evaluate(async () => {
    const r = window.hqPointRange('month', 0), list = await window.hqPoints(r.from, r.to), T = window.hqTeamData;
    const best = list.slice().sort((a, b) => b.total - a.total)[0];
    const x = best && window.hqProfiles.rows().find(v => String(T.uidOf(v)).toLowerCase() === best.staff_id && !v.inactive);
    return x ? x.id : null;
  });
  const row = id ? p.locator(ROOT + ' [data-rpf-row="' + id + '"]') : p.locator(ROOT + ' [data-rpf-row]').first();
  await row.locator('.rpf-main').click();
  await p.waitForTimeout(700);
  return { row, card: row.locator('.rpf-holo'), id };
}
const tf = l => l.evaluate(e => getComputedStyle(e).transform);
// Flat: no transform, or only the perspective term (no rotation).
const isFlat = t => { if (t === 'none') return true; const n = (t.match(/-?[\d.e-]+/g) || []).map(Number); if (/^matrix\(/.test(t)) return Math.abs(n[1]) < 1e-3 && Math.abs(n[2]) < 1e-3; const v = n.slice(1); return Math.abs(v[2]) < 1e-3 && Math.abs(v[6]) < 1e-3 && Math.abs(v[0] - 1) < 1e-3 && Math.abs(v[5] - 1) < 1e-3; };

const CASES = {
  // A computer: opening a person shows their card, flat until the mouse is on it, then it tilts and settles back.
  async desktop(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const { row, card, id } = await openTop(p);
    check(await card.count() === 1, 'no card in the open row');
    const flat = await tf(card);
    check(isFlat(flat), 'card is not flat at rest: ' + flat);
    const txt = (await card.innerText()).replace(/\s+/g, ' ');
    if (id) check(/1st this month/.test(txt) && /Points this month/.test(txt), 'top scorer card text: ' + txt);
    check(await card.evaluate(e => e.classList.contains('is-top1')) === !!id, 'gold edge');
    await shot(p, 'desktop-rest');
    const b = await card.boundingBox();
    await p.mouse.move(b.x + b.width * 0.85, b.y + b.height * 0.2, { steps: 6 });
    await p.waitForTimeout(600);
    const tilted = await tf(card);
    check(/matrix3d/.test(tilted) && !isFlat(tilted), 'card did not tilt under the mouse: ' + tilted);
    const glare = await row.locator('.rpf-holo-glare').evaluate(e => +getComputedStyle(e).opacity);
    check(glare > 0.5, 'glare did not show: ' + glare);
    await shot(p, 'desktop-tilt');
    await p.mouse.move(10, 10);
    await p.waitForTimeout(900);
    const back = await tf(card);
    check(isFlat(back), 'card did not settle flat: ' + back);
    const calm = await p.evaluate(() => ({
      blur: [...document.querySelectorAll('#hq-profiles-root .rpf-holo, #hq-profiles-root .rpf-holo *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
      looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-profiles-root') && a.effect.getComputedTiming().iterations === Infinity).length
    }));
    check(!calm.blur && !calm.looping, 'calm rules: ' + JSON.stringify(calm));
    await d.close();
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Dark theme draws the same card.
  async dark(browser, base) {
    const d = await open(browser, base + '?demo', { dark: true }), p = d.page;
    await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
    const { card } = await openTop(p);
    check(await card.count() === 1, 'no card');
    await shot(p, 'desktop-dark');
    await d.close();
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Someone with no points this month still gets a card, with a plain edge and a line that says so.
  async no_points(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = await p.evaluate(async () => {
      const r = window.hqPointRange('month', 0), list = await window.hqPoints(r.from, r.to), T = window.hqTeamData;
      const have = {}; list.forEach(v => { have[v.staff_id] = 1; });
      const x = window.hqProfiles.rows().find(v => !v.inactive && !have[String(T.uidOf(v)).toLowerCase()]);
      return x ? x.id : null;
    });
    if (id) {
      const row = p.locator(ROOT + ' [data-rpf-row="' + id + '"]');
      await row.locator('.rpf-main').click();
      await p.waitForTimeout(700);
      const txt = (await row.locator('.rpf-holo').innerText()).replace(/\s+/g, ' ');
      check(/No points yet this month/.test(txt), 'no-points card: ' + txt);
      check(!(await row.locator('.rpf-holo').evaluate(e => /is-top/.test(e.className))), 'edge should be plain');
      await shot(p, 'no-points');
    }
    await d.close();
    check(!d.errors.length, d.errors.join(' | '));
  },
  // "Reduce motion": the card is there and never tilts.
  async reduced(browser, base) {
    const d = await open(browser, base + '?demo', { still: true }), p = d.page;
    const { card } = await openTop(p);
    check(await card.count() === 1, 'no card');
    const b = await card.boundingBox();
    await p.mouse.move(b.x + b.width * 0.85, b.y + b.height * 0.2, { steps: 4 });
    await p.waitForTimeout(400);
    const t = await tf(card);
    check(t === 'none', 'card moved under reduce motion: ' + t);
    check(await p.locator(ROOT + ' .rpf-holo-glare').count() === 0, 'glare drawn under reduce motion');
    await d.close();
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A phone never draws the card or reads the month's points for it.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    await p.locator(ROOT + ' [data-rpf-row] .rpf-main').first().click();
    await p.waitForTimeout(600);
    check(await p.locator(ROOT + ' .rpf-holo').count() === 0, 'card drawn on a phone');
    check(await p.locator(ROOT + ' .rpf-det').first().isVisible(), 'details did not open');
    await d.close();
    check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean), names = Object.keys(CASES).filter(n => !want.length || want.includes(n));
  const server = await serve(PORT, DIST), browser = await chromium.launch();
  let bad = 0;
  for (const n of names) {
    try { await CASES[n](browser, 'http://127.0.0.1:' + PORT + '/'); console.log('ok   ' + n); }
    catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  console.log(bad ? bad + ' failed' : 'all ' + names.length + ' passed');
  process.exit(bad ? 1 : 0);
})();
