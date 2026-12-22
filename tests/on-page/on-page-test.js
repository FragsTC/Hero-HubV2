// "On the page, not in a tile" (css/on-page.css) and the Calendar that fits the window (ScheduleView `fit`), on the
// built app in demo mode. Run:  (cd HeroHub_v104 && npm run build) && node tests/on-page/on-page-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8893);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webp: 'image/webp' };
function check(c, m) { if (!c) throw new Error(m); }
function serve() {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIST, p);
    if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(PORT, '127.0.0.1', () => r(s)));
}
// Each page and the box that used to be its tile.
const FLAT = { calendar: '.hq-cal-card', teamchat: '.m-chat-body', products: '.pr-card', myday: '.md-wiz', announcements: '.rh.ra', hcmembers: '.rh.rmb', boards: '.ws-card', digest: '.dg-card', forms: '.fm-signed', leaderboard: '.rh-card', points: '.rh-card', pricing: '.rqr-card', settings: '.st-sec', timeoff: '.rh-card', touchup: '.rtq-card' };
async function open(b, w, h) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto('http://127.0.0.1:' + PORT + '/?demo'); await p.waitForFunction(() => typeof window.goTo === 'function' && document.body.classList.contains('hub-authenticated'));
  await p.waitForTimeout(800); return p;
}
async function go(p, id, sel) { await p.evaluate(s => window.goTo(s), id); await p.waitForSelector('#' + id + ' ' + sel, { timeout: 8000 }); await p.waitForTimeout(400); }
const boxes = (p, id, sel) => p.evaluate(([i, s]) => [...document.querySelectorAll('#' + i + ' ' + s)].filter(e => e.offsetWidth).map(e => { const c = getComputedStyle(e); return { bg: c.backgroundColor, img: c.backgroundImage, r: c.borderTopLeftRadius, sh: c.boxShadow, side: c.borderLeftWidth }; }), [id, sel]);
const grid = p => p.evaluate(() => { const g = document.querySelector('#calendar .rh-sv-grid').getBoundingClientRect(), l = document.querySelector('#calendar .rh-sv-legend').getBoundingClientRect(); return { left: g.left, right: g.right, h: g.height, end: l.bottom + scrollY, page: document.documentElement.scrollHeight }; });

const cases = {
  async no_tiles(b) {
    for (const w of [1100, 1600]) {   // the icon rail, and the full sidebar
      const p = await open(b, w, 900);
      for (const id of Object.keys(FLAT)) {
        await go(p, id, FLAT[id]);
        const l = await boxes(p, id, FLAT[id]);
        check(l.length, id + ': nothing found');
        l.forEach(x => check(x.bg === 'rgba(0, 0, 0, 0)' && x.img === 'none' && x.r === '0px' && x.sh === 'none' && x.side === '0px', id + ' at ' + w + ' still has a tile: ' + JSON.stringify(x)));
        check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id + ' at ' + w + ' scrolls sideways');
      }
      await p.close();
    }
  },
  async fills_width(b) {
    const p = await open(b, 2400, 1000);
    for (const id of ['calendar', 'boards', 'assets', 'profiles']) {
      await go(p, id, '.tool-body');
      const gap = await p.evaluate(i => innerWidth - document.querySelector('#' + i + ' .tool-body').getBoundingClientRect().right, id);
      check(gap <= 40, id + ' stops ' + gap + 'px short of the edge');
    }
    await p.close();
  },
  async calendar_follows_window(b) {
    const p = await open(b, 1600, 900); await go(p, 'calendar', '.rh-sv-grid');
    const a = await grid(p);
    check(a.end <= 900 && a.end > 840, 'grid should end at the bottom of the window: ' + JSON.stringify(a));
    await p.setViewportSize({ width: 2200, height: 1300 }); await p.waitForTimeout(500);
    const c = await grid(p);
    check(c.h > a.h + 300 && c.end <= 1300 && c.end > 1240, 'taller window, taller grid: ' + JSON.stringify(c));
    check(c.right > a.right + 550, 'wider window, wider grid');
    await p.setViewportSize({ width: 1300, height: 760 }); await p.waitForTimeout(500);
    const d = await grid(p);
    check(d.h < a.h && d.right < 1300, 'smaller window, smaller grid: ' + JSON.stringify(d));
    await p.click('#calendar .rh-sv-bar button:has-text("Month")'); await p.waitForTimeout(500);
    await p.setViewportSize({ width: 1600, height: 1300 }); await p.waitForTimeout(500);
    const m = await p.evaluate(() => document.querySelector('#calendar .cp-month').getBoundingClientRect().bottom);
    check(m > 1200 && m < 1300, 'month fills the height: ' + m);
    await p.close();
  },
  async phone_keeps_cards(b) {
    const p = await open(b, 390, 844); await go(p, 'calendar', '.hq-cal-card');
    const x = (await boxes(p, 'calendar', '.hq-cal-card'))[0];
    check(x.bg !== 'rgba(0, 0, 0, 0)', 'phone card is unchanged');
    await p.close();
  }
};
(async () => {
  const want = (process.argv[2] || 'all').split(','), s = await serve(), b = await chromium.launch(); let bad = 0;
  await Promise.all(Object.keys(cases).filter(k => want[0] === 'all' || want.includes(k)).map(async k => { try { await cases[k](b); console.log('PASS', k); } catch (e) { bad++; console.log('FAIL', k, e.message); } }));
  await b.close(); s.close(); process.exit(bad ? 1 : 0);
})();
