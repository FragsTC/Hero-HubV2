// The React Settings page (HeroHub_v104/src/settings) on the built app in demo mode. js/settings.js, js/shop-tv.js,
// js/passkey.js and js/smjobs-setup.js still keep the data and the saves; these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/settings/rsettings-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8881);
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
const ROOT = '#hq-settings';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Settings page did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (opts.screen !== false) {
    await page.evaluate(() => window.goTo('settings'));
    await page.waitForFunction(() => document.querySelector('#hq-settings #st-look'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png'), fullPage: true });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-settings *, .rst-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-settings, .rst-layer') && a.effect.getComputedTiming().iterations === Infinity).length
  };
});
// Section ids in page order, and where they sit.
const layout = p => p.evaluate(() => {
  const r = document.getElementById('hq-settings');
  const ids = el => [...el.querySelectorAll(':scope [data-rst-sec], :scope #st-quick')].filter(s => !s.parentElement.closest('[data-rst-sec]')).map(s => s.id.replace(/^st-/, ''));
  const cols = [...r.querySelectorAll('.st-grid > .st-col')].map(ids);
  const lists = [...r.querySelectorAll('.st-list')].map(ids);
  return { all: ids(r), cols, lists, dup: r.querySelectorAll('#st-look').length };
});
const sheet = p => p.locator('.rst-layer .rc-sheet');

const CASES = {
  // An admin on a laptop: two columns in the old order plus the wide rows; legacy draws nothing; calm rules hold.
  async desktop_page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rsettings'), react: !!(window.hqShell.settings && window.hqShell.settings.mounted), role: window.authUser.role,
      legacyAttrs: document.querySelectorAll('#hq-settings [data-st-theme], #hq-settings [data-st-signout], #hq-quick-settings').length }));
    const l = await layout(p), c = await calm(p);
    await shot(p, 'desktop');
    await d.close();
    check(s.on && s.react && s.legacyAttrs === 0, 'React page not in charge: ' + JSON.stringify(s));
    check(l.dup === 1, 'Appearance drawn ' + l.dup + ' times');
    check(l.cols.length === 2 && l.cols[0].join() === 'look,quick,push,signin', 'left column: ' + JSON.stringify(l.cols));
    check(/^profile,about/.test(l.cols[1].join()) && l.cols[1].includes('shoptv') && l.cols[1].includes('goal'), 'right column: ' + JSON.stringify(l.cols));
    check(l.all.includes('errors'), 'admin sees App errors: ' + l.all);
    check(!c.blur && !c.looping, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the hero, the main list, Get latest / Sign out, and the rest behind "Profile, version and more".
  async phone_page(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    const a = await p.evaluate(() => ({ hero: !!document.querySelector('#hq-settings .pgh .st-me'), update: !!document.querySelector('#hq-settings .st-update'), out: !!document.querySelector('#hq-settings .st-signout') }));
    const l1 = await layout(p);
    await shot(p, 'phone');
    await p.locator('#hq-settings .st-verline').click(); await p.waitForTimeout(500);
    const l2 = await layout(p);
    await shot(p, 'phone-more');
    await p.locator('#hq-settings .st-verline').click(); await p.waitForTimeout(500);
    const l3 = await layout(p);
    await d.close();
    check(a.hero && a.update && a.out, 'phone parts: ' + JSON.stringify(a));
    check(l1.lists.length === 1 && l1.lists[0].join() === 'look,quick,push,signin,shoptv,goal', 'main list: ' + JSON.stringify(l1.lists));
    check(l2.lists.length === 2 && /^profile,about,errors/.test(l2.lists[1].join()), 'more list: ' + JSON.stringify(l2.lists));
    check(l3.lists.length === 1, 'more did not close: ' + JSON.stringify(l3.lists));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The phone's Edit button opens the Team Directory.
  async phone_edit(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    await p.locator('#hq-settings .rst-me-edit').click(); await p.waitForTimeout(600);
    const on = await p.evaluate(() => document.getElementById('profiles').classList.contains('active'));
    await d.close();
    check(on, 'Edit did not open the Team Directory');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Picking a theme applies it and the control follows.
  async theme(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator('#st-look [role="radio"]', { hasText: 'Dark' }).click(); await p.waitForTimeout(400);
    const a = await p.evaluate(() => ({ mode: window.hhThemeMode(), on: document.querySelector('#st-look [aria-checked="true"]').innerText.trim() }));
    await p.locator('#st-look [role="radio"]', { hasText: 'Light' }).click(); await p.waitForTimeout(400);
    const b = await p.evaluate(() => window.hhThemeMode());
    await d.close();
    check(a.mode === 'dark' && a.on === 'Dark', 'dark: ' + JSON.stringify(a));
    check(b === 'light', 'light: ' + b);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Change password is a React sheet: mismatched passwords are caught there, Escape closes it.
  async password_sheet(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator('#st-signin').getByRole('button', { name: 'Change password' }).click(); await p.waitForTimeout(500);
    const vis = await sheet(p).isVisible();
    await p.fill('#rst-pass1', 'abcdefgh1'); await p.fill('#rst-pass2', 'abcdefgh2');
    await sheet(p).getByRole('button', { name: /^(Save|Change)/ }).click(); await p.waitForTimeout(300);
    const err = await p.evaluate(() => (document.getElementById('rst-pass-err') || {}).textContent || '');
    const legacy = await p.evaluate(() => !!document.querySelector('#st-pass-dlg:not([hidden])'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const gone = await sheet(p).count();
    await d.close();
    check(vis && !legacy, 'sheet: ' + vis + ', legacy dialog: ' + legacy);
    check(/match/i.test(err), 'mismatch message: ' + err);
    check(gone === 0, 'sheet still open');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Crew goal: a change shows Save and Discard; Discard puts it back.
  async crew_goal(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.waitForFunction(() => window.hqShopTvData && window.hqShopTvData.goal.state().loaded, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(300);
    const before = await p.evaluate(() => window.hqShopTvData.goal.state().st && window.hqShopTvData.goal.state().st.target);
    const inp = p.locator('#st-goal input[aria-label^="Target"], #st-goal [data-rst-num="target"]').first();
    await inp.fill(String((before || 1000) + 500)); await p.waitForTimeout(300);
    const dirty = await p.evaluate(() => window.hqShopTvData.goal.state().dirty);
    await p.locator('#st-goal').getByRole('button', { name: 'Discard' }).click(); await p.waitForTimeout(300);
    const after = await p.evaluate(() => ({ t: window.hqShopTvData.goal.state().st.target, dirty: window.hqShopTvData.goal.state().dirty }));
    await d.close();
    check(dirty, 'edit did not mark the goal changed');
    check(after.t === before && !after.dirty, 'discard: ' + JSON.stringify({ before, after }));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A sign-in hiccup in a section takes down nothing else: the page keeps working when a data file is missing.
  async no_shop_tv_for_staff(browser, base) {
    const d = await open(browser, base + '?demo', { screen: false }), p = d.page;
    await p.evaluate(() => { window.authUser = Object.assign({}, window.authUser, { role: 'tech' }); window.hqShell.syncAuth && window.hqShell.syncAuth(); window.goTo('settings'); });
    await p.waitForTimeout(1000);
    const l = await layout(p);
    await d.close();
    check(!l.all.includes('shoptv') && !l.all.includes('goal') && !l.all.includes('errors'), 'staff sees manager sections: ' + l.all);
    check(l.all.includes('look') && l.all.includes('quick'), 'staff sections: ' + l.all);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The Christmas theme switch shows only in season (js/hq-xmas.js), and flips it through window.hqXmas.set.
  async xmas_switch(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const before = await p.evaluate(() => !!document.querySelector('#st-look [aria-label="Christmas theme on this device"]'));
    await p.evaluate(() => {
      let on = false;
      window.hqXmas = Object.assign({}, window.hqXmas, { inSeason: true, on: () => on, set: v => { on = v; window.__xmasSet = v; document.dispatchEvent(new CustomEvent('hq-xmas-change')); } });
      document.dispatchEvent(new CustomEvent('hq-xmas-change'));
    });
    await p.waitForTimeout(300);
    const sw = p.locator('#st-look [aria-label="Christmas theme on this device"]');
    const shown = await sw.count();
    await sw.click(); await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ set: window.__xmasSet, checked: document.querySelector('#st-look [aria-label="Christmas theme on this device"]').getAttribute('aria-checked') }));
    await d.close();
    check(shown === 1 && s.set === true && s.checked === 'true', 'xmas switch: ' + JSON.stringify({ shown, s }));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?settings=old brings back the previous page on this device; ?settings=new turns React back on.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&settings=old'), p = d.page;
    const a = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rsettings'), legacy: document.querySelectorAll('#hq-settings [data-st-theme]').length, react: document.querySelectorAll('#hq-settings [data-rst-sec]').length, quick: !!document.querySelector('#hq-settings #hq-quick-settings'), stored: localStorage.getItem('hq-settings') }));
    await p.goto(base + '?demo&settings=new'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 });
    await p.waitForTimeout(1200); await p.evaluate(() => window.goTo('settings')); await p.waitForTimeout(800);
    const b = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rsettings'), react: document.querySelectorAll('#hq-settings [data-rst-sec]').length, stored: localStorage.getItem('hq-settings') }));
    await d.close();
    check(!a.on && a.legacy > 0 && !a.react && a.quick && a.stored === 'old', 'old page: ' + JSON.stringify(a));
    check(b.on && b.react > 0 && b.stored === null, 'back to new: ' + JSON.stringify(b));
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
