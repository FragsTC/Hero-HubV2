// The stat kit (HeroHub_v104/src/lib/stat-kit.jsx) where it is used: the Home Scorecard, the Pipeline quote flow and
// the Upsells flow band. Runs on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/stat-kit/stat-kit-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8894);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', map: 'application/json' };
const PHONE = { width: 390, height: 844 };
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.authUser && typeof window.goTo === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  if (opts.go) await page.evaluate(p => window.goTo(p), opts.go);
  await page.waitForTimeout(opts.wait || 2500);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name, sel) => (sel ? page.locator(sel).first() : page).screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const num = t => Number(String(t).replace(/[^\d.]/g, ''));

const CASES = {
  // Managers get the Scorecard: each stat is a label, a figure and one line; rings carry a spoken label; no bars, no pills.
  async home_scorecard(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => {
      const c = document.querySelector('[data-rh-card="score"]');
      return { stats: [...c.querySelectorAll('[data-sk-stat]')].map(s => ({ id: s.getAttribute('data-sk-stat'), label: s.querySelector('.sk-stat-l').textContent, n: s.querySelector('.sk-stat-n').textContent,
        ring: (s.querySelector('[data-sk-ring]') || { getAttribute: () => '' }).getAttribute('aria-label'), radius: getComputedStyle(s).borderRadius })),
        goal: c.querySelector('[data-sk-stat="upgoal"] .sk-stat-c').textContent };
    });
    await shot(d.page, 'home-scorecard', '[data-rh-card="score"]');
    await d.close();
    const t = await open(browser, base + '?demo=tech');
    const techHas = await t.page.locator('[data-rh-card="score"]').count();
    await t.close();
    // Demo mode has no ServiceMinder access, so the jobs stat is left out (it needs company-wide Jobs access).
    check(r.stats.map(s => s.id).join() === 'upgoal,avg,texted', 'stats: ' + r.stats.map(s => s.id).join());
    check(r.stats.every(s => s.label && s.n), JSON.stringify(r.stats));
    check(/percent of the team upsell goal/.test(r.stats[0].ring) && /residential quotes? texted/.test(r.stats[2].ring), 'ring labels: ' + r.stats.map(s => s.ring).join(' | '));
    check(/^of \$[\d,]+ this month$|^Goal met/.test(r.goal), 'goal line: ' + r.goal);
    check(techHas === 0, 'a tech sees the Scorecard');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Over target is good news: at or past 100% the ring closes, turns green and the line says the goal is met.
  async over_goal_is_green(browser, base) {
    const d = await open(browser, base + '?demo', { wait: 500 });
    // The server's goal answer, with the team past its goal.
    await d.page.evaluate(() => { const c = window.HubDB.client, rpc = c.rpc.bind(c); c.rpc = (fn, a) => (fn === 'hub_upsell_goal' ? Promise.resolve({ data: { goal: 1000, sold: 1250 }, error: null }) : rpc(fn, a)); });
    await d.page.evaluate(() => document.dispatchEvent(new CustomEvent('hq:home-refresh')));
    await d.page.waitForTimeout(2500);
    const r = await d.page.evaluate(() => {
      const s = document.querySelector('[data-rh-card="score"] [data-sk-stat="upgoal"]'), under = document.querySelector('[data-rh-card="score"] [data-sk-stat="texted"] .sk-ring-fill');
      return { state: s.querySelector('[data-sk-ring]').getAttribute('data-sk-ring'), stroke: getComputedStyle(s.querySelector('.sk-ring-fill')).stroke, other: under ? getComputedStyle(under).stroke : '',
        line: s.querySelector('.sk-stat-c').textContent, mid: s.querySelector('.sk-ring-mid').textContent };
    });
    await shot(d.page, 'home-scorecard-over', '[data-rh-card="score"]');
    await d.close();
    check(r.state === 'over' && r.mid === '125%', JSON.stringify(r));
    check(r.stroke !== r.other, 'the ring past its goal is the same colour as one under it: ' + r.stroke);
    check(/^Goal met, \$250 over$/.test(r.line), 'line: ' + r.line);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Pipeline draws the residential quote flow at Medium and Large: written, texted with the share between them, and
  // "Booked" as a dashed outline with no number, because quotes have no won or lost status yet.
  async pipeline_flow(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => {
      const c = document.querySelector('[data-rh-card="pipe"]'), f = c.querySelector('[data-sk-flow]');
      const head = id => f.querySelector('[data-sk-stage="' + id + '"]');
      return { say: f.getAttribute('aria-label'), written: head('written').querySelector('.sk-flow-n').textContent, texted: head('texted').querySelector('.sk-flow-n').textContent,
        booked: head('booked').textContent, pct: [...f.querySelectorAll('[data-sk-pct]')].map(p => p.getAttribute('data-sk-pct') + ':' + p.textContent),
        ghost: f.querySelectorAll('.sk-flow-block.is-ghost').length, blocks: f.querySelectorAll('.sk-flow-block').length };
    });
    await shot(d.page, 'pipeline-flow', '[data-rh-card="pipe"]');
    // Small has no room for it.
    await d.page.locator('[data-rh-sizes]').click();
    await d.page.locator('[data-rh-card="pipe"] .rh-pill', { hasText: /^S$/ }).click();
    await d.page.waitForTimeout(600);
    const small = await d.page.locator('[data-rh-card="pipe"] [data-sk-flow]').count();
    await d.close();
    const w = num(r.written), t = num(r.texted);
    check(w > 0 && t <= w, JSON.stringify(r));
    check(r.pct.join() === 'texted:' + Math.round((t / w) * 100) + '%', 'share: ' + r.pct.join());
    check(r.blocks === 3 && r.ghost === 1 && /Not tracked yet/.test(r.booked) && !/\d/.test(r.booked), 'booked stage: ' + JSON.stringify(r));
    check(/Booked: Not tracked yet/.test(r.say), 'spoken: ' + r.say);
    check(small === 0, 'the flow shows on a Small card');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Upsells: the flow band splits the month's logged dollars into approved, waiting and declined, and they add up.
  async upsells_flow(browser, base) {
    const d = await open(browser, base + '?demo', { go: 'upsells' });
    const r = await d.page.evaluate(() => {
      const f = document.querySelector('#hq-up-root [data-ru-flow]');
      const part = id => f.querySelector('[data-sk-part="' + id + '"] .sk-split-n').textContent;
      return { logged: f.querySelector('.sk-split-src .sk-flow-n').textContent, a: part('approved'), w: part('waiting'), x: part('declined'), ribs: f.querySelectorAll('.sk-split-rib').length,
        stats: [...f.querySelectorAll('[data-sk-stat]')].map(s => s.getAttribute('data-sk-stat')), sold: document.querySelector('#hq-up-root .ru-ledger dd').textContent,
        twoUp: f.querySelector('.ru-flow-a').getBoundingClientRect().top === f.querySelector('.ru-flow-b').getBoundingClientRect().top, bars: f.querySelectorAll('[class*="bar"]').length };
    });
    await shot(d.page, 'upsells-flow', '[data-ru-flow]');
    await d.close();
    check(Math.abs(num(r.a) + num(r.w) + num(r.x) - num(r.logged)) <= 2, 'parts do not add up: ' + JSON.stringify(r));
    check(num(r.a) === num(r.sold), 'approved ' + r.a + ' is not the Sold figure ' + r.sold);
    check(r.ribs >= 1 && r.stats.join() === 'avg,rate,logged,best', JSON.stringify(r));
    check(r.twoUp, 'flow and stats are not side by side on a laptop');
    check(r.bars === 0, 'a bar chart crept in');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech gets the same band for their own upsells. On a phone it stacks and nothing runs off the side.
  async upsells_flow_tech_phone(browser, base) {
    const d = await open(browser, base + '?demo=tech', { go: 'upsells', viewport: PHONE });
    const r = await d.page.evaluate(() => {
      const f = document.querySelector('#hq-up-root [data-ru-flow]'), b = f.getBoundingClientRect();
      return { title: f.querySelector('h2').textContent, wide: Math.max(...[...f.querySelectorAll('*')].map(e => e.getBoundingClientRect().right)) - b.right, scroll: document.documentElement.scrollWidth - window.innerWidth,
        small: [...f.querySelectorAll('span, b, li')].filter(e => e.children.length === 0 && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 13).length };
    });
    await d.page.locator('[data-ru-flow]').scrollIntoViewIfNeeded();
    await shot(d.page, 'upsells-flow-tech-phone', '[data-ru-flow]');
    await d.close();
    check(/^Where my /.test(r.title), 'title: ' + r.title);
    check(r.wide <= 1 && r.scroll <= 0, 'runs off the side: ' + JSON.stringify(r));
    check(r.small === 0, r.small + ' pieces of text under 13px');
    check(!d.errors.length, d.errors.join(' | '));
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
