// Demo mode (?demo) in a real browser. Run: node tests/demo/demo-test.js [case,...]   (PORT defaults to 8833)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8833);

const CASES = {
  // The demo has its own storage: it never sees the real sign-in and never leaves anything behind.
  async storage_isolated(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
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
  // The demo banner shows its copy and never covers the top bar, the bottom nav or the Duo dock.
  async banner_clear(browser, base) {
    const COPY = 'Demo: sample data. Nothing you do here is saved.';
    const vps = [['phone', { width: 390, height: 844 }, 0], ['duo-fold', { width: 453, height: 667 }, 84], ['duo-open', { width: 1000, height: 703 }, 84], ['desktop', { width: 1440, height: 900 }, 0],
      ['phone-dark', { width: 390, height: 844 }, 0, 'dark'], ['phone-shop', { width: 390, height: 844 }, 0, 'shop'], ['phone-inset', { width: 390, height: 844 }, 0, null, 47],
      ['desktop-dark', { width: 1440, height: 900 }, 0, 'dark'], ['desktop-shop', { width: 1440, height: 900 }, 0, 'shop'], ['desktop-inset', { width: 1440, height: 900 }, 0, null, 24]];
    for (const [name, vp, right, theme, top = 0] of vps) {
      const d = await openDemo(browser, { base, path: '/?demo', viewport: vp, wait: 1800 });
      if (theme) {
        await d.page.evaluate((t) => { document.documentElement.setAttribute('data-theme', 'dark'); if (t === 'shop') document.documentElement.setAttribute('data-skin', 'shop'); }, theme);
        await d.page.waitForTimeout(400);
      }
      if (right || top) {
        const cdp = await d.page.context().newCDPSession(d.page);
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom: 0, left: 0 } });
        await d.page.evaluate(() => window.dispatchEvent(new Event('resize'))); await d.page.waitForTimeout(700);
      }
      const st = await d.page.evaluate(() => {
        const b = document.getElementById('hq-demo-banner');
        if (!b) return { missing: true };
        const r = b.getBoundingClientRect(), vis = r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden';
        const hit = [];
        for (const sel of ['.m-topbar', '.m3-nav', '#hh-desktop-sidebar']) {
          const e = document.querySelector(sel); if (!e) continue;
          const c = e.getBoundingClientRect(); if (!c.width || !c.height || getComputedStyle(e).display === 'none') continue;
          if (r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1) hit.push(sel);
        }
        const btn = b.querySelector('.hqd-b').getBoundingClientRect();
        return { vis, text: b.textContent, hit, btnTop: Math.round(btn.top), bBottom: Math.round(r.bottom), pad: parseFloat(getComputedStyle(document.body).paddingTop), desk: document.body.classList.contains('hh-desktop-ui'), tb: (() => { const t = document.querySelector('.m-topbar'); return t && getComputedStyle(t).display !== 'none' ? Math.round(t.getBoundingClientRect().top) : null; })(), hscroll: document.documentElement.scrollWidth > innerWidth + 1, right: Math.round(r.right), vw: innerWidth };
      });
      await d.page.screenshot({ path: require('path').join(__dirname, 'shots', 'banner-' + name + '.png') });
      await d.close();
      check(!st.missing, name + ': #hq-demo-banner missing');
      check(st.vis, name + ': banner not visible');
      check(st.text.includes(COPY), name + ': banner copy wrong: ' + st.text);
      check(!st.hit.length, name + ': banner overlaps ' + st.hit.join(','));
      check(!st.hscroll, name + ': page scrolls sideways');
      if (top) {
        check(st.btnTop >= top, name + ': banner button under the status bar ' + st.btnTop);
        if (!st.desk) check(Math.abs(st.pad - st.bBottom) <= 1, name + ': page not pushed below the banner ' + st.pad + ' vs ' + st.bBottom);
        else check(st.tb !== null && st.tb >= st.bBottom - 1, name + ': top bar under the banner');
      }
      check(!d.errors.length, name + ': errors ' + d.errors.join(' | '));
    }
  },
  // View as Tech reloads to ?demo=tech (tech dashboard), the button flips; Shop TV opens tv.html?demo; Exit Demo leaves for the normal sign-in page.
  async persona_switch(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo', viewport: { width: 390, height: 844 }, wait: 1800 });
    const p = d.page;
    check(await p.evaluate(() => { const b = document.querySelector('#hq-demo-banner [data-demo-persona]'); return b && b.textContent.trim(); }) === 'View as Tech', 'button should read View as Tech');
    const tv = await p.evaluate(() => { const a = document.querySelector('#hq-demo-banner a[href*="tv.html"]'); return a && { href: a.getAttribute('href'), target: a.target, text: a.textContent.trim() }; });
    check(tv && tv.href === 'tv.html?demo' && tv.target === '_blank' && tv.text === 'Shop TV', 'Shop TV link wrong ' + JSON.stringify(tv));
    await Promise.all([p.waitForNavigation(), p.click('#hq-demo-banner [data-demo-persona]')]);
    await p.waitForTimeout(2200);
    check(await p.evaluate(() => location.search) === '?demo=tech', 'URL search not ?demo=tech');
    check(await p.evaluate(() => document.querySelector('#hq-demo-banner [data-demo-persona]').textContent.trim()) === 'View as Manager', 'button should read View as Manager');
    await p.screenshot({ path: require('path').join(__dirname, 'shots', 'persona-tech-390.png') });
    // Depends on the sample crew (Task 2): the tech phone dashboard has the day button ("Start My Day", or "End My Day" while the sample tech is clocked in).
    check(/(start|end) my day/i.test(await p.evaluate(() => document.body.innerText)), 'tech phone dashboard lacks the day button ("Start/End My Day"): ' + (await p.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n/g, '/'));
    // Exit Demo: relabelled, and every way out (Sign Out, the banner button) leaves for the normal sign-in page.
    check(await p.evaluate(() => { const b = document.querySelector('.m3-nav'); return !!b; }), 'no bottom nav');
    // A sign-out control drawn later is relabelled after a click.
    await p.evaluate(() => { const b = document.createElement('button'); b.className = 'm-menu-logout'; b.id = 'x-logout'; b.textContent = 'Logout'; document.body.appendChild(b); });
    await p.mouse.click(5, 300); await p.waitForTimeout(600);
    check(await p.evaluate(() => document.getElementById('x-logout').textContent) === 'Exit Demo', 'Logout control not relabelled');
    check(!supabaseHits(d.requests).length, 'contacted Supabase');
    await Promise.all([p.waitForNavigation(), p.evaluate(() => window.authSignOut())]);
    await p.waitForTimeout(1200);
    check(await p.evaluate(() => location.search) === '' && await p.evaluate(() => !window.HQDemo), 'Sign Out did not leave the demo: ' + await p.evaluate(() => location.href));
    check(await p.evaluate(() => !document.getElementById('hq-demo-banner')), 'banner still shown after Exit Demo');
    await d.close();
    // The banner's Exit Demo button leaves too.
    const e = await openDemo(browser, { base, path: '/?demo', viewport: { width: 1440, height: 900 }, wait: 1800 });
    await Promise.all([e.page.waitForNavigation(), e.page.click('#hq-demo-banner [data-demo-exit]')]);
    await e.page.waitForTimeout(1200);
    check(await e.page.evaluate(() => location.search) === '' && await e.page.evaluate(() => !window.HQDemo), 'banner Exit Demo did not leave: ' + await e.page.evaluate(() => location.href));
    await e.close();
  },
  // The pricing calculator page shows a card, no iframe request.
  async calc_guard(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo', wait: 1500 });
    await d.page.evaluate(() => window.goTo('calc')); await d.page.waitForTimeout(800);
    const st = await d.page.evaluate(() => ({ text: document.getElementById('calc').innerText, frames: !!document.getElementById('hq-calc-frame'), src: (document.getElementById('hq-calc-frame') || {}).src || '' }));
    await d.close();
    check(/The Pricing Calculator Isn.t Part of the Demo/.test(st.text), 'calc card missing: ' + st.text.slice(0, 80));
    check(!st.src, 'calculator iframe has a src');
    check(!d.requests.some(u => /drone-quote-calculator/.test(u)), 'requested the calculator');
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
    await ctx.route(/supabase\.co/, r => r.abort());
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
