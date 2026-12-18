// The React parts of Commercial & Drone Quote (HeroHub_v104/src/calc) on the built app. The calculator is its own app
// in an iframe with its own prices; js/calc.js keeps the sign-in and the frame (window.hqCalc). These check the parts
// Hero HQ draws around it: the cover, the "couldn't open" card, Full screen / New tab, Exit, the phone header and the
// demo card. A stand-in calculator page answers the way the real one does (hq-calc-ready), so nothing goes online.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/calc/rcalc-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8884);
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
const PHONE = { width: 390, height: 844 };
const CALC = 'https://drone-quote-calculator.vercel.app';
// The stand-in calculator: says it is ready (signed in or not) a moment after it loads, or never answers.
const fakeCalc = mode => route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>calc</title><body>Calculator</body><script>' +
  (mode === 'silent' ? '' : 'setTimeout(function(){ parent.postMessage({ type: "hq-calc-ready", signedIn: ' + (mode === 'in') + ', path: "/" }, "*"); }, 600);') + '</script>' });

async function signedIn(browser, base, opts = {}) {
  process.env.BASE = base;
  const { signedInPage } = require('../boards/ui-test.js');
  const s = await signedInPage(browser, { viewport: opts.viewport || { width: 1440, height: 1000 }, init: opts.old ? () => { try { localStorage.setItem('hq-calc', 'old'); } catch (e) {} } : null,
    fixtures: { staff: [{ user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' }], tables: {}, rpc: {} } });
  const p = s.page, reqs = [];
  p.on('request', r => { if (r.url().startsWith(CALC)) reqs.push(r.url()); });
  await p.route(CALC + '/**', fakeCalc(opts.calc || 'in'));
  if (opts.login) await p.evaluate(fail => { window.__login = 0; Object.defineProperty(HubDB.client, 'functions', { configurable: true, value: { invoke: async () => { window.__login++; return fail ? { data: null, error: { message: 'forbidden', context: { status: 403 } } } : { data: { token_hash: 'abc' }, error: null }; } } }); }, opts.login === 'fail');
  await p.waitForTimeout(400);
  // The faked database still opens the live-updates socket, which this test machine cannot reach.
  const errors = s.errors;
  return Object.assign(s, { reqs, get errors() { return errors.filter(e => !/WebSocket connection to .*supabase\.co/.test(e)); } });
}
const go = async p => { await p.evaluate(() => window.goTo('calc')); };
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-calc-root *, [data-rcalc-layer] *, .rcalc-act, .rcalc-act *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#calc') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => e.tagName === 'BUTTON' && !e.closest('.hq-rhero') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3)
  };
});
const look = p => p.evaluate(() => {
  const vis = e => !!(e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
  return { cover: vis(document.querySelector('[data-rcalc-cover]')), msg: (document.querySelector('[data-rcalc-msg]') || {}).textContent || '',
    fail: vis(document.querySelector('[data-rcalc-fail]')), why: (document.querySelector('[data-rcalc-why]') || {}).textContent || '',
    oldCover: vis(document.querySelector('.hq-calc-loading')), oldFail: vis(document.getElementById('hq-calc-fail')),
    acts: [...document.querySelectorAll('.hq-calc-act')].filter(vis).map(b => b.getAttribute('data-rcalc') || 'legacy'),
    full: document.body.classList.contains('hq-calc-full'), exit: vis(document.querySelector('[data-rcalc="exit"]')), focus: document.activeElement && document.activeElement.getAttribute('data-rcalc'),
    src: (document.getElementById('hq-calc-frame') || {}).src || '', state: window.hqCalc && window.hqCalc.state() };
});
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });

const CASES = {
  // Opening: React's cover shows while the calculator loads (the old one stays hidden), then comes off when it reports
  // in signed in. The top bar's buttons are React's; Full screen shows Exit with the focus on it; Esc leaves.
  async open_and_full(browser, base) {
    const s = await signedIn(browser, base), p = s.page;
    await go(p); await p.waitForTimeout(150);
    const a = await look(p);
    await p.waitForTimeout(1500);
    const b = await look(p), c0 = await calm(p);
    await shot(p, 'ready-desktop');
    await p.click('[data-rcalc="full"]'); await p.waitForTimeout(500);
    const f = await look(p);
    await shot(p, 'full-desktop');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    const g = await look(p);
    await s.close();
    check(a.cover && /Opening the calculator/.test(a.msg) && !a.oldCover, 'cover while loading: ' + JSON.stringify(a));
    check(!b.cover && !b.fail && b.state.phase === 'ready' && /drone-quote-calculator/.test(b.src), 'after ready: ' + JSON.stringify(b));
    check(JSON.stringify(b.acts) === JSON.stringify(['full', 'newtab']), 'top bar buttons: ' + b.acts);
    check(f.full && f.exit && f.focus === 'exit', 'full screen: ' + JSON.stringify(f));
    check(!g.full && !g.exit && g.focus === 'full', 'Esc: ' + JSON.stringify(g));
    check(!c0.blur && !c0.looping && !c0.pills.length, 'calm rules: ' + JSON.stringify(c0));
    check(!s.errors.length, s.errors.join(' | '));
  },
  // Not signed in: Hero HQ asks for a sign-in code; refused, React's card shows the previous page's reason and Try
  // again starts over.
  async sign_in_refused(browser, base) {
    const s = await signedIn(browser, base, { calc: 'out', login: 'fail' }), p = s.page;
    await go(p); await p.waitForTimeout(2000);
    const a = await look(p), n = await p.evaluate(() => window.__login);
    await shot(p, 'refused-desktop');
    const c0 = await calm(p);
    await p.locator('[data-rcalc-fail]').getByRole('button', { name: 'Try again' }).click();
    await p.waitForFunction(() => !document.querySelector('[data-rcalc-fail]'), null, { timeout: 2000 }).catch(() => {});
    const b = await look(p);
    await s.close();
    check(n === 1, 'sign-in asked ' + n + ' times');
    check(a.fail && !a.oldFail && /Only admins and managers can use the pricing calculator/.test(a.why), 'refused card: ' + JSON.stringify(a));
    check(!b.fail && b.cover, 'Try again did not reload: ' + JSON.stringify(b));
    check(!c0.blur && !c0.looping && !c0.pills.length, 'calm rules: ' + JSON.stringify(c0));
    check(!s.errors.length, s.errors.join(' | '));
  },
  // New tab opens the calculator at the page you're on.
  async new_tab(browser, base) {
    const s = await signedIn(browser, base), p = s.page;
    await go(p); await p.waitForTimeout(1500);
    await p.evaluate(() => { window.__opened = []; window.open = (u, t, f) => { window.__opened.push([u, t, f]); return null; }; });
    await p.click('[data-rcalc="newtab"]');
    const o = await p.evaluate(() => window.__opened);
    await s.close();
    check(o.length === 1 && o[0][0] === 'https://drone-quote-calculator.vercel.app/' && o[0][1] === '_blank', 'opened ' + JSON.stringify(o));
  },
  // Phones: the blue header with Full screen and New tab chips; the chip goes full screen.
  async phone(browser, base) {
    const s = await signedIn(browser, base, { viewport: PHONE }), p = s.page;
    await go(p); await p.waitForTimeout(1500);
    const h = await p.evaluate(() => ({ hero: (document.querySelector('#hq-calc-root .hq-rhero') || { innerText: '' }).innerText.replace(/\s+/g, ' '), oldHero: (document.getElementById('hq-calc-hero') || { innerHTML: '' }).innerHTML.length,
      bar: !!(document.querySelector('#calc > .tool-topbar') && document.querySelector('#calc > .tool-topbar').offsetParent) }));
    await shot(p, 'phone');
    await p.click('#hq-calc-root [data-ph="full"]'); await p.waitForTimeout(400);
    const f = await look(p);
    await s.close();
    check(/Commercial Quote/.test(h.hero) && /Full screen/.test(h.hero) && !h.oldHero && !h.bar, 'phone header: ' + JSON.stringify(h));
    check(f.full && f.exit, 'chip did not go full screen: ' + JSON.stringify(f));
    check(!s.errors.length, s.errors.join(' | '));
  },
  // Demo: React's card, no calculator request, the frame left empty, no Full screen / New tab.
  async demo_card(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = await ctx.newPage(), reqs = [], errors = [];
    p.on('request', r => { if (r.url().startsWith(CALC)) reqs.push(r.url()); }); p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '?demo'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }); await p.waitForTimeout(900);
    await go(p); await p.waitForTimeout(900);
    const a = await look(p), card = await p.evaluate(() => (document.querySelector('[data-rcalc-demo]') || { innerText: '' }).innerText), frame = await p.$('#hq-calc-frame');
    await ctx.close();
    check(/isn.t part of the demo/.test(card) && !!frame && !a.src && !reqs.length, 'demo: ' + JSON.stringify({ card, src: a.src, reqs }));
    check(!a.acts.length, 'buttons in demo: ' + a.acts);
    check(!errors.length, errors.join(' | '));
  },
  // ?calc=old (here: the stored switch) shows the previous cover and buttons, and no React parts.
  async fallback_old(browser, base) {
    const s = await signedIn(browser, base, { old: true }), p = s.page;
    await go(p); await p.waitForTimeout(150);
    const a = await look(p);
    const react = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rcalc'), root: !!document.getElementById('hq-calc-root') }));
    await s.close();
    check(!react.on && !react.root, 'React still on: ' + JSON.stringify(react));
    check(a.oldCover && !a.cover && a.acts.every(x => x === 'legacy') && a.acts.length === 2, 'old page: ' + JSON.stringify(a));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const pick = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (pick.length && !pick.includes(name)) continue;
    try { await fn(browser, base); console.log('ok   ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
