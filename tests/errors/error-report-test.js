// Error reporting (js/error-report.js) checks. Run from the repo root:  node tests/errors/error-report-test.js <case|all>
// Needs the app served at BASE (python3 -m http.server <port> in HeroHub_v104). HubDB.client.from is stubbed to record
// every insert into hub_client_errors in window.__erInserts. SHOTS=<dir> also saves Settings > App errors screenshots.
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage, VP } = require('../boards/ui-test.js');

function check(cond, msg) { if (!cond) throw new Error(msg); }
const wait = (ms) => new Promise(r => setTimeout(r, ms));

// Records inserts into hub_client_errors; reads of it return window.__erRows.
async function stubDb(page, opts = {}) {
  await page.evaluate((opts) => {
    window.__erInserts = [];
    const prev = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_client_errors') return prev(t);
      if (opts.throwOnFrom) throw new Error('db exploded');
      const q = {};
      ['select', 'gte', 'order', 'eq'].forEach(k => { q[k] = () => q; });
      q.limit = () => Promise.resolve({ data: window.__erRows || [], error: null });
      q.insert = (rows) => { window.__erInserts.push(JSON.parse(JSON.stringify(rows))); return Promise.resolve({ data: null, error: null }); };
      return q;
    };
  }, opts);
}
const inserts = (page) => page.evaluate(() => window.__erInserts);
// The page's own error listeners also see the errors these tests throw on purpose; anything else is a real problem.
const otherErrors = (s, allowed) => s.errors.filter(e => !allowed.some(a => e.indexOf(a) >= 0));

const CASES = {
  // A thrown error becomes one insert, redacted, after the 2s debounce; the same error again is not sent twice.
  async thrown_error_redacted(browser) {
    const s = await signedInPage(browser, { role: 'field' });
    await stubDb(s.page);
    await s.page.evaluate(() => { location.hash = '#truckinspect:abc123'; });
    await s.page.evaluate(() => {
      const boom = () => { throw new Error('Save failed for bob.smith@example.com phone 5551234567 auth Bearer abc.def.ghi jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJlX2hlcmU'); };
      setTimeout(boom, 0); setTimeout(boom, 10);
    });
    await wait(2600);
    const ins = await inserts(s.page);
    check(ins.length === 1, 'expected 1 insert call, got ' + ins.length);
    check(ins[0].length === 1, 'expected 1 row, got ' + ins[0].length);
    const r = ins[0][0], all = JSON.stringify(r);
    check(!/example\.com|5551234567|abc\.def\.ghi|eyJhbGci/.test(all), 'not redacted: ' + all);
    check(/\[email\]/.test(r.message) && /\[number\]/.test(r.message) && /Bearer \[token\]/.test(r.message) && /\[token\]/.test(r.message), 'redaction markers missing: ' + r.message);
    check(r.route === '#truckinspect', 'route not trimmed: ' + r.route);
    check(r.role === 'field' && r.device === 'desktop' && typeof r.standalone === 'boolean', 'context: ' + all);
    check(/^8\.\d+\.\d+/.test(r.app_version || ''), 'app version: ' + r.app_version);
    check(!('user_id' in r), 'client must not send user_id');
    check(!/\?v=/.test(all), 'query string left in: ' + all);
    check(r.message.length <= 300, 'message too long');
    check(r.stack && r.stack.split('\n').length <= 6, 'stack lines: ' + r.stack);
    const other = otherErrors(s, ['Save failed for']);
    check(!other.length, 'page errors: ' + other.join(' | '));
    await s.close();
  },

  // Extension errors, ResizeObserver noise, cross-origin "Script error." and AbortError send nothing.
  async noise_ignored(browser) {
    const s = await signedInPage(browser, { role: 'admin' });
    await stubDb(s.page);
    await s.page.evaluate(() => {
      const ext = new Error('Cannot read properties of null (reading "x")');
      ext.stack = 'TypeError: Cannot read properties of null\n    at foo (chrome-extension://abcdef/content.js:10:5)\n    at bar (chrome-extension://abcdef/content.js:20:1)';
      window.dispatchEvent(new ErrorEvent('error', { message: ext.message, filename: 'chrome-extension://abcdef/content.js', lineno: 10, colno: 5, error: ext }));
      const moz = new Error('ext boom'); moz.stack = 'foo@moz-extension://1234/x.js:1:1';
      window.dispatchEvent(new ErrorEvent('error', { message: 'ext boom', error: moz }));
      window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }));
      window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.', filename: '', lineno: 0, colno: 0 }));
      Promise.reject(new DOMException('The user aborted a request.', 'AbortError'));
      Promise.reject(new TypeError('Failed to fetch'));
    });
    await wait(2600);
    const ins = await inserts(s.page);
    check(ins.length === 0, 'noise was sent: ' + JSON.stringify(ins));
    await s.close();
  },

  // The reporter never throws and never reports itself, whatever it is given; at most 10 reports per page load.
  async reporter_never_throws(browser) {
    const s = await signedInPage(browser, { role: 'admin' });
    await stubDb(s.page, { throwOnFrom: true });
    const thrown = await s.page.evaluate(async () => {
      const out = [];
      const tryIt = (f) => { try { f(); } catch (e) { out.push(String(e && e.message)); } };
      const evil = { get message() { throw new Error('getter'); }, toString() { throw new Error('toString'); } };
      tryIt(() => window.hhErrorReport.report(null));
      tryIt(() => window.hhErrorReport.report(evil));
      tryIt(() => window.hhErrorReport.report('x'.repeat(100000), { stack: null, line: 'abc' }));
      tryIt(() => console.error(evil, Symbol('s'), undefined));
      tryIt(() => console.error('plain text', new Error('with error')));
      tryIt(() => console.warn('Hero HQ: saving to hub_x failed: permission denied'));
      const ls = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('quota'); };
      for (let i = 0; i < 25; i++) tryIt(() => window.hhErrorReport.report('distinct problem ' + i));
      tryIt(() => window.hhErrorReport.flush());
      Storage.prototype.setItem = ls;
      return out;
    });
    check(!thrown.length, 'reporter threw: ' + thrown.join(' | '));
    await wait(2600);
    // Now a working DB: the queue held at most 10 for this page load, and nothing about the reporter itself.
    await stubDb(s.page);
    await s.page.evaluate(() => window.hhErrorReport.report('one more after the cap'));
    await s.page.evaluate(() => window.hhErrorReport.flush());
    await wait(200);
    const ins = (await inserts(s.page)).flat();
    check(ins.length === 0, 'reports went past the per-load cap of 10: ' + ins.length);
    const other = otherErrors(s, ['[object Object]', 'plain text', 'Cannot convert a Symbol', 'getter', 'toString']);
    check(!other.length, 'page errors: ' + other.join(' | '));
    await s.close();
  },

  // Offline: the report waits in localStorage and goes out when the device is back online. Signed out: dropped.
  async offline_then_online(browser) {
    const s = await signedInPage(browser, { role: 'manager' });
    await stubDb(s.page);
    const ctx = s.page.context();
    await ctx.setOffline(true);
    await s.page.evaluate(() => setTimeout(() => { throw new Error('Crash in render while away'); }, 0));
    await wait(2600);
    check((await inserts(s.page)).length === 0, 'sent while offline');
    const stored = await s.page.evaluate(() => JSON.parse(localStorage.getItem('hh-error-queue') || '[]'));
    check(stored.length === 1 && /Crash in render/.test(stored[0].message), 'not stored: ' + JSON.stringify(stored));
    await ctx.setOffline(false);
    await wait(2200);
    const ins = await inserts(s.page);
    check(ins.length === 1 && /Crash in render/.test(ins[0][0].message), 'not sent on reconnect: ' + JSON.stringify(ins));
    check(!(await s.page.evaluate(() => localStorage.getItem('hh-error-queue'))), 'queue not cleared');
    // Signed out: dropped.
    await s.page.evaluate(() => { window.authUser = null; window.hhErrorReport.report('signed out problem'); });
    await wait(2600);
    check((await inserts(s.page)).length === 1, 'sent while signed out');
    await s.close();
  },

  // Settings > App errors: admins see groups (count, people, last seen, version, route) and can copy details;
  // managers don't see the section at all.
  async settings_section(browser) {
    const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString();
    const rows = [
      { fingerprint: 'a1', message: 'TypeError: Cannot read properties of undefined (reading \'truck\')', source: 'js/field-inspect.js', line: 412, col: 18, stack: 'at save (/js/field-inspect.js:412:18)\nat HTMLButtonElement.onclick (/js/field-inspect.js:88:3)', app_version: '8.38.1-materialm', route: '#truckinspect', device: 'phone', ua: 'Safari on iOS', role: 'field', standalone: true, count: 4, user_id: 'u5', created_at: iso(200), last_at: iso(12) },
      { fingerprint: 'a1', message: 'TypeError: Cannot read properties of undefined (reading \'truck\')', source: 'js/field-inspect.js', line: 412, col: 18, stack: '', app_version: '8.38.1-materialm', route: '#truckinspect', device: 'phone', ua: 'Chrome on Android', role: 'field', standalone: false, count: 2, user_id: 'u6', created_at: iso(400), last_at: iso(380) },
      { fingerprint: 'b2', message: 'HubDB: saving to hub_pw_logs failed: new row violates row-level security policy', source: 'js/hub-db.js', line: null, col: null, stack: null, app_version: '8.38.0-materialm', route: '#pw', device: 'desktop', ua: 'Chrome on Windows', role: 'manager', standalone: false, count: 1, user_id: 'u2', created_at: iso(60 * 30), last_at: iso(60 * 30) },
      { fingerprint: 'c3', message: 'Unhandled rejection: Promise rejected with Object', source: null, line: null, col: null, stack: null, app_version: '8.38.1-materialm', route: '#chat', device: 'desktop', ua: 'Edge on Windows', role: 'admin', standalone: false, count: 3, user_id: 'u1', created_at: iso(60 * 50), last_at: iso(60 * 49) }
    ];
    const shots = process.env.SHOTS;
    const variants = [{ vp: VP.desktop, theme: 'light', name: 'settings-errors-desktop-light' }, { vp: VP.desktop, theme: 'dark', name: 'settings-errors-desktop-dark' }, { vp: VP.phone, theme: 'light', name: 'settings-errors-phone-light' }];
    for (const v of variants) {
      const s = await signedInPage(browser, { role: 'admin', viewport: v.vp, theme: v.theme });
      await s.page.evaluate((rows) => { window.__erRows = rows; }, rows);
      await stubDb(s.page);
      await s.page.evaluate(() => window.goTo('settings'));
      await s.page.evaluate(() => { const b = document.querySelector('[data-st-more]'); if (b && b.offsetParent && b.getAttribute('aria-expanded') !== 'true') b.click(); });
      await s.page.waitForSelector('#st-errors .st-err', { timeout: 4000 });
      const items = await s.page.$$eval('#st-errors .st-err', els => els.map(e => e.innerText));
      check(items.length === 3, 'groups: ' + items.length);
      check(/6 times/.test(items[0]) && /2 people/.test(items[0]) && /#truckinspect/.test(items[0]) && /v8\.38\.1/.test(items[0]), 'first group: ' + items[0]);
      check(await s.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'horizontal scroll');
      if (shots) {
        await s.page.evaluate(() => { const el = document.getElementById('st-errors'); if (el) el.scrollIntoView({ block: 'end' }); });
        await wait(300);
        await s.page.screenshot({ path: path.join(shots, v.name + '.png') });
      }
      if (v.name === 'settings-errors-desktop-light') {
        await s.page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
        await s.page.click('#st-errors [data-st-err-copy="0"]');
        await wait(200);
        const txt = await s.page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
        check(/Seen: 6 times, 2 people/.test(txt) && /js\/field-inspect\.js:412:18/.test(txt), 'copied: ' + txt);
      }
      check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
      await s.close();
    }
    const m = await signedInPage(browser, { role: 'manager' });
    await stubDb(m.page);
    await m.page.evaluate(() => window.goTo('settings'));
    await wait(500);
    check(!(await m.page.$('#st-errors')), 'manager sees App errors');
    check(!m.errors.length, 'page errors: ' + m.errors.join(' | '));
    await m.close();
  }
};

(async () => {
  const which = process.argv[2] || 'all';
  const names = which === 'all' ? Object.keys(CASES) : [which];
  const browser = await chromium.launch();
  let fail = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
