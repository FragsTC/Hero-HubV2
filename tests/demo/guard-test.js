// Demo mode network guard (js/demo/demo-boot.js) in a real browser. Run: node tests/demo/guard-test.js [case,...]
// (PORT defaults to 8836.)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8836);
const URL_ = 'https://nppnaqupnfxxfbnihcoy.supabase.co/rest/v1/x';

const CASES = {
  // Every JS way out to the live project is refused and recorded; nothing reaches the network.
  async network_guard(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Chromium reports a CSP-refused load as a request that then fails with 'csp' before it leaves the browser; those
    // are counted apart. Anything that reaches the network layer hits the route below and is counted (and aborted).
    const routed = [], cspRefused = [];
    ctx.on('requestfailed', r => { if (/supabase\.co/i.test(r.url()) && (r.failure() || {}).errorText === 'csp') cspRefused.push(r.url()); });
    await ctx.route(/supabase\.co/i, r => { routed.push(r.request().url()); r.abort(); });
    try {
      const d = await openDemo(browser, { base, path: '/?demo', context: ctx, wait: 1500 });
      const res = await d.page.evaluate(async (u) => {
        const out = {};
        const tryFetch = async (k, arg) => { try { await fetch(arg); out[k] = 'resolved'; } catch (e) { out[k] = e instanceof TypeError && /Blocked in the demo/.test(e.message) ? 'blocked' : 'other:' + e.message; } };
        await tryFetch('fetch_string', u);
        await tryFetch('fetch_url', new URL(u));
        await tryFetch('fetch_request', new Request(u));
        await tryFetch('fetch_protocol_relative', u.replace(/^https:/, ''));
        await tryFetch('fetch_mixed_case', u.replace('supabase.co', 'SupaBase.CO'));
        const sync = (k, fn) => { try { fn(); out[k] = 'allowed'; } catch (e) { out[k] = /Blocked in the demo/.test(e.message) ? 'blocked' : 'other:' + e.message; } };
        sync('xhr', () => new XMLHttpRequest().open('GET', u));
        sync('websocket', () => new WebSocket(u.replace(/^https/, 'wss').replace('/rest/v1/x', '/realtime/v1/websocket')));
        sync('eventsource', () => new EventSource(u));
        out.beacon = navigator.sendBeacon(u, 'x') === false ? 'blocked' : 'sent';
        // An allowed host is not blocked by the guard (the request itself may fail offline; only the guard matters).
        const before = HQDemo.blocked.length;
        try { await fetch('https://api.weather.gov/'); } catch (e) {}
        out.allowed_untouched = HQDemo.blocked.length === before;
        out.blocked = HQDemo.blocked.slice();
        out.realClient = HubDB.client.supabaseUrl;
        out.push = await (async () => {
          if (!window.PushManager) return 'no PushManager';
          try { await PushManager.prototype.subscribe.call({}, {}); return 'subscribed'; } catch (e) { return e.message; }
        })();
        // Element loads the JS guard can't see: the CSP meta must stop them.
        const csp = [];
        document.addEventListener('securitypolicyviolation', e => csp.push(e.violatedDirective + ' ' + e.blockedURI));
        const img = new Image(); img.src = u + '?img'; document.body.appendChild(img);
        const fr = document.createElement('iframe'); fr.src = u + '?frame'; document.body.appendChild(fr);
        await new Promise(r => setTimeout(r, 800));
        img.remove(); fr.remove();
        out.csp = csp;
        out.cspMeta = !!document.querySelector('meta[http-equiv="Content-Security-Policy"]');
        return out;
      }, URL_);
      await d.page.waitForTimeout(300);
      await d.close();
      for (const k of ['fetch_string', 'fetch_url', 'fetch_request', 'fetch_protocol_relative', 'fetch_mixed_case', 'xhr', 'websocket', 'eventsource', 'beacon']) {
        check(res[k] === 'blocked', k + ' was not blocked: ' + res[k]);
      }
      check(res.blocked.length >= 9, 'HQDemo.blocked has ' + res.blocked.length + ' entries: ' + res.blocked.join(' '));
      check(res.blocked.every(u => /supabase\.co/i.test(u)), 'unexpected blocked entry: ' + res.blocked.join(' '));
      check(res.allowed_untouched, 'api.weather.gov was blocked');
      check(res.realClient === undefined, 'the real Supabase client was built in demo');
      check(res.push === 'Not available in the demo' || res.push === 'no PushManager', 'push subscribe: ' + res.push);
      check(res.cspMeta, 'no CSP meta');
      check(res.csp.some(v => /^img-src/.test(v)) && res.csp.some(v => /^frame-src/.test(v)), 'CSP did not stop img and iframe: ' + res.csp.join(' | '));
      const sent = supabaseHits(d.requests).filter(u => cspRefused.indexOf(u) < 0);
      check(!sent.length, 'page requests to supabase.co: ' + sent.join(' '));
      check(supabaseHits(d.requests).length === cspRefused.length && cspRefused.length === 1, 'expected only the img refused by CSP: ' + cspRefused.join(' '));
      check(!routed.length, 'requests reached the network: ' + routed.join(' '));
    } finally { await ctx.close(); }
  },
  // A signed-in staff member opening ?demo: the head scripts must not read their real sign-in, last screen or theme.
  async head_scripts_ignore_real_storage(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(/supabase\.co/i, r => r.abort());
    try {
      const real = await openDemo(browser, { base, path: '/manifest.json', context: ctx, wait: 0 });
      await real.page.evaluate(() => { localStorage.setItem('hero-hub-auth', 'REAL'); localStorage.setItem('hh-theme', 'dark'); sessionStorage.setItem('hq-screen', 'boards'); });
      await real.close();
      const page = await ctx.newPage();
      // Spy on the real Storage before any page script runs: the demo must never read these keys from it.
      await page.addInitScript(() => {
        window.__realReads = [];
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (k) { window.__realReads.push(k); return get.call(this, k); };
      });
      await page.goto(base + '?demo');
      const first = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), restoring: document.documentElement.classList.contains('hq-restoring'), reads: window.__realReads.slice() }));
      await page.waitForTimeout(2000);
      // ?demo must not loop or reload (service worker version handling with empty in-memory storage).
      const navs = await page.evaluate(() => performance.getEntriesByType('navigation').length);
      const stillHere = await page.evaluate(() => !!window.__realReads);
      await page.close();
      check(first.theme === 'light', 'theme from real storage: ' + first.theme);
      check(!first.restoring, 'hq-restoring set from the real last screen');
      // (The vendored supabase.min.js reads its own debug flag 'supabase.gotrue-js.locks.debug' at load; not app data.)
      const bad = first.reads.filter(k => /^(hero-hub-auth|hq-screen|hh-theme|hh-theme-mode)$/.test(k));
      check(!bad.length, 'real Storage read in demo: ' + bad.join(','));
      check(navs === 1 && stillHere, 'page reloaded');
    } finally { await ctx.close(); }
  },
  // The guest demo never shows Jobs: hub_sm_me is answered locally with { can: false } and nothing reaches the network.
  async demo_has_no_jobs(browser, base) {
    for (const path of ['/?demo', '/?demo=tech']) {
      for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        const ctx = await browser.newContext({ viewport: vp });
        const routed = [];
        await ctx.route(/supabase\.co/i, r => { routed.push(r.request().url()); r.abort(); });
        try {
          const d = await openDemo(browser, { base, path, context: ctx, wait: 2500 });
          const r = await d.page.evaluate(async () => {
            const row = document.querySelector('#hh-desktop-sidebar .m-nav-item[data-item="smjobs"]');
            const me = await HubDB.client.rpc('hub_sm_me');
            return {
              rowShown: !!row && row.style.display !== 'none' && row.offsetParent !== null,
              bar: [...document.querySelectorAll('.m3-nav [data-m3-go]')].map(e => e.getAttribute('data-m3-go')),
              me: me, can: window.hqSm ? window.hqSm.can() : null, blocked: HQDemo.blocked.slice(),
              keys: Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0)
            };
          });
          await d.close();
          const tag = path + ' @' + vp.width;
          check(!r.rowShown, tag + ': Jobs item shown in the menu');
          check(!r.bar.includes('smjobs'), tag + ': Jobs in the bar ' + r.bar);
          check(r.me && r.me.data && r.me.data.can === false && !r.me.error, tag + ': hub_sm_me not answered locally ' + JSON.stringify(r.me));
          check(r.can === false, tag + ': hqSm.can() is ' + r.can);
          check(!r.blocked.some(u => /hub_sm/.test(u)), tag + ': demo logged a blocked call ' + r.blocked.join(' '));
          check(!routed.length && !supabaseHits(d.requests).length, tag + ': a request left the page: ' + routed.concat(supabaseHits(d.requests)).join(' '));
          check(!r.keys.length, tag + ': jobs cache keys in the demo');
        } finally { await ctx.close(); }
      }
    }
  },
  // If js/demo/demo-boot.js fails to load, a demo address must fail closed: no real client, no Supabase request.
  async demo_boot_missing_fails_closed(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('hero-hub-auth', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: 9999999999, user: { id: 'u' } })); } catch (e) {} });
    await ctx.route(/demo-boot\.js/, r => r.abort());
    const page = await ctx.newPage(); const reqs = [];
    page.on('request', r => reqs.push(r.url()));
    await page.goto(base + '?demo'); await page.waitForTimeout(2500);
    const txt = await page.evaluate(() => document.body.innerText);
    await ctx.close();
    check(!supabaseHits(reqs).length, 'supabase contacted: ' + supabaseHits(reqs).slice(0, 3).join(' '));
    check(/Demo Didn.t Load/.test(txt), 'no fail-closed message: ' + txt.slice(0, 120));
  },
};

if (require.main === module) (async () => {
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
