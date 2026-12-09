// Demo mode (?demo) in a real browser. Run: node tests/demo/demo-test.js [case,...]   (PORT defaults to 8833)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8833);

const CASES = {
  // The demo has its own storage: it never sees the real sign-in and never leaves anything behind.
  async storage_isolated(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Block the live project so opening "/" can't reach it.
    await ctx.route(/supabase\.co/, r => r.abort());
    try {
      // The real sign-in is set and read from a plain file on the same origin: the app itself (no demo) would drop
      // 'REAL' within a second as a broken session.
      const real = await openDemo(browser, { base, path: '/manifest.json', context: ctx, wait: 0 });
      await real.page.evaluate(() => localStorage.setItem('hero-hub-auth', 'REAL'));
      await real.close();
      const demo = await openDemo(browser, { base, path: '/?demo', context: ctx, wait: 800 });
      check(await demo.page.evaluate(() => localStorage.getItem('hero-hub-auth')) === null, 'demo saw the real sign-in');
      await demo.page.evaluate(() => localStorage.setItem('x', 'demo'));
      check(await demo.page.evaluate(() => localStorage.getItem('x')) === 'demo', 'demo storage does not keep values');
      await demo.close();
      const again = await openDemo(browser, { base, path: '/manifest.json', context: ctx, wait: 0 });
      check(await again.page.evaluate(() => localStorage.getItem('x')) === null, 'demo write leaked into real storage');
      check(await again.page.evaluate(() => localStorage.getItem('hero-hub-auth')) === 'REAL', 'real sign-in was lost');
      await again.close();
    } finally { await ctx.close(); }
  },
  // /?demo opens the app signed in, with no request to Supabase; / without demo is untouched.
  async boots_offline(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo', wait: 2500 });
    const st = await d.page.evaluate(() => ({
      demo: !!(window.HQDemo && HQDemo.active),
      authed: document.body.classList.contains('hub-authenticated'),
      login: (() => { const l = document.getElementById('login'); return !!l && l.classList.contains('active') && l.getBoundingClientRect().height > 0; })(),
      blocked: HQDemo.blocked.slice(),
      css: !!document.querySelector('link[href^="css/demo.css"]')
    }));
    await d.page.screenshot({ path: require('path').join(__dirname, 'shots', 'boot-1440.png') });
    await d.close();
    check(st.demo, 'HQDemo missing');
    check(st.authed && !st.login, 'still on the sign-in screen ' + JSON.stringify(st));
    check(st.css, 'css/demo.css link missing');
    check(!supabaseHits(d.requests).length, 'contacted Supabase: ' + supabaseHits(d.requests).join(' '));
    check(!d.errors.length, 'errors: ' + d.errors.join(' | '));

    const ctx = await browser.newContext();
    let hits = 0;
    await ctx.route(/supabase\.co/, r => { hits++; r.abort(); });
    const n = await openDemo(browser, { base, path: '/', context: ctx, wait: 1500 });
    const plain = await n.page.evaluate(() => ({ demo: typeof window.HQDemo, client: !!(window.HubDB && HubDB.client && HubDB.client.auth && HubDB.client.supabaseUrl), ls: typeof localStorage.setItem }));
    await ctx.close();
    check(plain.demo === 'undefined', 'HQDemo defined without ?demo');
    check(plain.client, 'the real Supabase client was not created');
  }
};

if (require.main === module) (async () => {
  require('fs').mkdirSync(require('path').join(__dirname, 'shots'), { recursive: true });
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  await browser.close();
  srv.stop();
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
