// The React Team Directory (HeroHub_v104/src/profiles) on the built app in demo mode.
// js/app.js (window.hqProfiles) and js/team-admin.js (window.hqTeamData) still keep the data and the saves; these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/profiles/rprofiles-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8882);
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
// These cases check the list. The cards are the page's first view and have their own test (tests/holo).
const toList = async p => { const b = p.locator('#hq-profiles-root [data-rh-opt="list"]'); if (await b.count()) { await b.click(); await p.waitForTimeout(500); } };
const PHONE = { width: 390, height: 844 };
const ROOT = '#hq-profiles-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Team Directory did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (opts.screen !== false) {
    await page.evaluate(() => window.goTo('profiles'));
    await page.waitForFunction(() => document.querySelector('#hq-profiles-root [data-rpf-row], #hq-profiles-root .rpf-empty, #hq-profiles-root .rpf-deck, #emp-profile-grid table'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800); await toList(page);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-profiles-root *, .rpf-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-profiles-root, .rpf-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => (e.tagName === 'BUTTON' || e.classList.contains('rpf-tag')) && !e.closest('.rh-halo') && !e.closest('.pgh') && !e.closest('.pgh-split') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3)
  };
});
const sheet = p => p.locator('.rpf-layer .rc-sheet');
const rows = p => p.$$eval(ROOT + ' [data-rpf-row]', e => e.length);

const CASES = {
  // An admin on a laptop: one row per person, access and sign-in shown, the legacy table never drawn, calm rules hold.
  async admin_page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rprofiles'), legacy: (document.getElementById('emp-profile-grid') || { innerHTML: '' }).innerHTML.length,
      want: window.hqProfiles.rows().length, signs: document.querySelectorAll('#hq-profiles-root .rpf-sign').length, sum: (document.querySelector('#hq-profiles-root [data-rpf-sum]') || { innerText: '' }).innerText.replace(/\s+/g, ' '),
      filters: [...document.querySelectorAll('#hq-profiles-root [data-rh-toggle="rpf-f"] [role="tab"]')].map(b => b.innerText.replace(/\s+/g, ' ').trim()) }));
    const n = await rows(p), c = await calm(p);
    await shot(p, 'admin-desktop');
    await d.close();
    check(s.on && s.legacy === 0, 'legacy table drew: ' + JSON.stringify(s));
    check(n === s.want && n > 0, 'rows ' + n + ', data says ' + s.want);
    check(s.signs === n, 'sign-in column: ' + s.signs);
    check(/people/.test(s.sum), 'summary: ' + s.sum);
    check(s.filters[0] === 'All' && s.filters.length > 1, 'filters: ' + s.filters);
    check(!c.blur && !c.looping && !c.pills.length, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Search narrows the list; a row opens its details; a search from the app's search box lands here.
  async search_and_details(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const name = await p.evaluate(() => window.hqProfiles.rows()[1].name);
    await p.fill(ROOT + ' .rpf-search input', name.split(' ')[0]); await p.waitForTimeout(400);
    const n1 = await rows(p);
    await p.locator(ROOT + ' .rpf-main').first().click(); await p.waitForTimeout(400);
    const det = await p.evaluate(() => !!document.querySelector('#hq-profiles-root .rpf-det'));
    await p.fill(ROOT + ' .rpf-search input', ''); await p.waitForTimeout(300);
    const other = await p.evaluate(() => window.hqProfiles.rows()[2].name);
    await p.evaluate(n => { document.getElementById('emp-profile-search').value = n; window.empProfileRender(); }, other); await p.waitForTimeout(500);
    const s = await p.evaluate(() => ({ q: document.querySelector('#hq-profiles-root .rpf-search input').value, n: document.querySelectorAll('#hq-profiles-root [data-rpf-row]').length }));
    await d.close();
    check(n1 >= 1 && n1 < 6, 'search rows: ' + n1);
    check(det, 'details did not open');
    check(s.q === other && s.n >= 1, 'outside search: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The profile editor is a React sheet (the legacy modal stays shut); a change saves through js/app.js.
  async edit_and_save(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const x = await p.evaluate(() => window.hqProfiles.rows().find(r => !r.fromLogin) || window.hqProfiles.rows()[0]);
    await p.evaluate(id => window.empProfileEdit(id), x.id); await p.waitForTimeout(600);
    const a = await p.evaluate(() => ({ legacy: getComputedStyle(document.getElementById('emp-profile-editor-modal')).display, name: (document.getElementById('rpf-name') || {}).value, acc: !!document.getElementById('rpf-acc') }));
    await p.fill('#rpf-phone', '(919) 555-0199');
    await sheet(p).getByRole('button', { name: 'Save profile' }).click(); await p.waitForTimeout(900);
    const b = await p.evaluate(id => ({ phone: (window.hqProfiles.rows().find(r => r.id === id) || {}).phone, open: !!document.querySelector('.rpf-layer .rc-sheet') }), x.id);
    await d.close();
    check(a.legacy === 'none' && a.name === x.name, 'editor: ' + JSON.stringify(a));
    check(b.phone === '(919) 555-0199' && !b.open, 'save: ' + JSON.stringify(b));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A blank name is caught in the sheet; Remove asks with the app's confirm and Cancel keeps them.
  async validation_and_remove(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = await p.evaluate(() => { const me = window.authUser.uid; const r = window.hqProfiles.rows().find(x => window.hqProfiles.deleteKind(x) === 'staff' && window.hqTeamData.uidOf(x) !== me); return r && r.id; });
    await p.evaluate(i => window.empProfileEdit(i), id); await p.waitForTimeout(600);
    await p.fill('#rpf-name', ''); await sheet(p).getByRole('button', { name: 'Save profile' }).click(); await p.waitForTimeout(300);
    const err = await p.evaluate(() => (document.querySelector('.rpf-layer .rc-err') || {}).textContent || '');
    await sheet(p).getByRole('button', { name: 'Remove from Hero HQ' }).click(); await p.waitForTimeout(500);
    const dlg = await p.evaluate(() => !!document.querySelector('.hq-dlg'));
    await p.locator('.hq-dlg-no').click(); await p.waitForTimeout(400);
    const still = await p.evaluate(i => !!window.hqProfiles.rows().find(r => r.id === i), id);
    await d.close();
    check(!!id, 'no one to remove in demo data');
    check(/Name is required/.test(err), 'name error: ' + err);
    check(dlg && still, 'confirm: ' + dlg + ', kept: ' + still);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Add person: the + entry point opens the React sheet; a short password is caught there.
  async add_person(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => window.hqTeamAdd()); await p.waitForTimeout(500);
    const legacy = await p.evaluate(() => { const x = document.getElementById('admin-add-dialog'); return x ? getComputedStyle(x).display : 'none'; });
    await p.fill('#rpa-name', 'Test Person'); await p.fill('#rpa-email', 'test.person@example.com'); await p.fill('#rpa-pass', 'short');
    await sheet(p).getByRole('button', { name: 'Create Login and Profile' }).click(); await p.waitForTimeout(500);
    const err = await p.evaluate(() => (document.querySelector('.rpf-layer .rc-err') || {}).textContent || '');
    await shot(p, 'add-person');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await d.close();
    check(legacy === 'none', 'legacy add dialog opened');
    check(/8 characters/.test(err), 'password error: ' + err);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the blue hero with today's crew, the search button opens search, rows still there.
  async phone_page(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    const a = await p.evaluate(() => ({ hero: !!document.querySelector('#hq-profiles-root .pgh'), search: !!document.querySelector('#hq-profiles-root .rpf-search') }));
    await shot(p, 'phone');
    await p.locator(ROOT + ' .rpf-find').first().click(); await p.waitForTimeout(500);
    const b = await p.evaluate(() => !!document.querySelector('#hq-profiles-root .rpf-search'));
    const n = await rows(p), c = await calm(p);
    await d.close();
    check(a.hero && !a.search && b, 'hero/search: ' + JSON.stringify({ a, b }));
    check(n > 0, 'no rows on phones');
    check(!c.blur && !c.looping, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Staff see no access filters or sign-in column, and only their own row has Edit.
  async staff_view(browser, base) {
    const d = await open(browser, base + '?demo', { screen: false }), p = d.page;
    await p.evaluate(() => { window.authUser = Object.assign({}, window.authUser, { role: 'field' }); window.hqShell.syncAuth && window.hqShell.syncAuth(); window.goTo('profiles'); });
    await p.waitForTimeout(1200); await toList(p);
    const s = await p.evaluate(() => ({ f: document.querySelectorAll('#hq-profiles-root [data-rh-toggle="rpf-f"]').length, sign: document.querySelectorAll('#hq-profiles-root .rpf-row .rpf-sign').length,
      edits: [...document.querySelectorAll('#hq-profiles-root .rpf-ib')].filter(b => /^Edit/.test(b.getAttribute('aria-label'))).length, add: [...document.querySelectorAll('#hq-profiles-root button')].some(b => /Add person/.test(b.textContent)) }));
    await d.close();
    check(!s.f && !s.sign && !s.add, 'staff sees admin bits: ' + JSON.stringify(s));
    check(s.edits <= 1, 'staff can edit others: ' + s.edits);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?profiles=old brings back the previous page on this device; ?profiles=new turns React back on.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&profiles=old'), p = d.page;
    const a = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rprofiles'), legacy: document.querySelectorAll('#emp-profile-grid tr.emp-row').length, root: !!document.getElementById('hq-profiles-root'), stored: localStorage.getItem('hq-profiles') }));
    await p.goto(base + '?demo&profiles=new'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 });
    await p.waitForTimeout(1200); await p.evaluate(() => window.goTo('profiles')); await p.waitForTimeout(1000); await toList(p);
    const b = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rprofiles'), rows: document.querySelectorAll('#hq-profiles-root [data-rpf-row]').length, stored: localStorage.getItem('hq-profiles') }));
    await d.close();
    check(!a.on && a.legacy > 0 && !a.root && a.stored === 'old', 'old page: ' + JSON.stringify(a));
    check(b.on && b.rows > 0 && b.stored === null, 'back to new: ' + JSON.stringify(b));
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
