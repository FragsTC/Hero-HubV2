// The React app chrome (HeroHub_v104/src/chrome) on the built app in demo mode: top bar, phone tab bar, search, account menu, the bell's list, snackbar, sheets, action menu, floating toolbar, ?chrome=old.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/chrome/chrome-test.js [case,case]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = process.env.DIST || path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8881);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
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
const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && /React|Minified|chrome/i.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1600);
  return { page, errors, close: () => ctx.close() };
}
const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'shots', n + '.png') });
const visible = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }, sel);
const screen = p => p.evaluate(() => { const s = document.querySelector('.screen.active'); return s ? s.id : ''; });
const noBlur = p => p.evaluate(() => ![...document.querySelectorAll('#hq-chrome-root *, #m-cmdk, #m-cmdk *, .rc-layer *, .hq-menu, .hh-notify-panel')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)));

const CASES = {
  // The chrome is React: the window.* calls are taken over, one top bar, the legacy files drew none of their own.
  async takes_over(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({
      on: window.hqChromeReact === true && document.documentElement.classList.contains('hq-rchrome'),
      fns: ['hhSnack', 'hhSheet', 'hhToolbar', 'hqMenu'].filter(n => !(window[n] && window[n].react)),
      legacy: ['hhSnackLegacy', 'hhSheetLegacy', 'hhToolbarLegacy', 'hqMenuLegacy'].filter(n => typeof window[n] !== 'function'),
      tops: document.querySelectorAll('#m-topbar').length, react: !!document.querySelector('#m-topbar[data-hq-topbar]'),
      crumb: document.getElementById('m-crumb-title') && document.getElementById('m-crumb-title').textContent, shell: window.hqShell.chrome && window.hqShell.chrome.mode()
    }));
    await p.evaluate(() => window.goTo('checks')); await p.waitForTimeout(700);
    const c = await p.evaluate(() => ({ t: document.getElementById('m-crumb-title').textContent, hid: document.getElementById('m-crumb').hidden, title: document.title }));
    await shot(p, 'desk-checks');
    await d.close();
    check(s.on && !s.fns.length && !s.legacy.length && s.tops === 1 && s.react && s.shell === 'new', 'takeover: ' + JSON.stringify(s));
    check(c.t === 'Checks' && !c.hid && /^Checks/.test(c.title), 'crumb: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?chrome=old brings back the legacy drawing on this device; ?chrome=new turns React back on.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&chrome=old', PHONE), p = d.page;
    await p.waitForTimeout(800);
    const o = await p.evaluate(() => ({ on: window.hqChromeReact, react: document.querySelectorAll('[data-hq-topbar], [data-hq-tabbar]').length, top: !!document.getElementById('m-topbar'), nav: document.querySelectorAll('.m3-nav').length, snack: !!(window.hhSnack && window.hhSnack.react) }));
    await p.goto(base + '?demo&chrome=new'); await p.waitForTimeout(2200);
    const n = await p.evaluate(() => ({ on: window.hqChromeReact, tab: !!document.querySelector('.m3-nav[data-hq-tabbar]'), nav: document.querySelectorAll('.m3-nav').length }));
    await d.close();
    check(o.on === false && o.react === 0 && o.top && o.nav === 1 && !o.snack, 'old: ' + JSON.stringify(o));
    check(n.on === true && n.tab && n.nav === 1, 'new again: ' + JSON.stringify(n));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phone tab bar: same buttons and hooks; tapping goes through goTo; a page not in the bar marks More; More opens the menu card.
  async tabbar_routing(browser, base) {
    const d = await open(browser, base + '?demo', Object.assign({ motion: true }, PHONE)), p = d.page; await p.locator('.m3-nav .m3-nav-i[data-m3-go="home"]').waitFor();
    const bar = await p.evaluate(() => { const n = document.querySelector('.m3-nav'); return { pill: n.classList.contains('md-pillnav'), ids: [...n.querySelectorAll('.m3-nav-i')].map(b => b.dataset.m3Go), cur: (n.querySelector('[aria-current="page"]') || {}).dataset, bodyPill: document.body.classList.contains('md-pill-on') }; });
    await p.locator('.m3-nav [data-m3-go="boards"]').click(); await p.waitForTimeout(900);
    const a = await p.evaluate(() => ({ s: document.querySelector('.screen.active').id, h: location.hash, cur: document.querySelector('.m3-nav [aria-current="page"]').dataset.m3Go, pill: !!document.querySelector('.m3-nav [aria-current="page"] .rch-pill') }));
    await p.locator('.m3-nav [data-m3-go="teamchat"]').click(); await p.waitForTimeout(900);
    const b = await screen(p);
    await p.evaluate(() => window.goTo('upsells')); await p.waitForTimeout(900);
    const back = await p.evaluate(() => ({ s: document.querySelector('.screen.active').id, cur: document.querySelector('.m3-nav [aria-current="page"]').dataset.m3Go }));
    await p.locator('.m3-nav [data-m3-go="more"]').click(); await p.waitForTimeout(600);
    const more = await p.evaluate(() => ({ card: document.body.classList.contains('mc-open'), cur: document.querySelector('.m3-nav [aria-current="page"]').dataset.m3Go }));
    await shot(p, 'phone-more');
    await d.close();
    check(bar.pill && bar.bodyPill && bar.ids.length === 5 && bar.ids[0] === 'home' && bar.ids[4] === 'more' && bar.cur.m3Go === 'home', 'bar: ' + JSON.stringify(bar));
    check(a.s === 'boards' && a.cur === 'boards' && a.pill, 'boards: ' + JSON.stringify(a));
    check(b === 'teamchat', 'chat: ' + b);
    check(back.s === 'upsells' && back.cur === 'more', 'a page not in the bar marks More: ' + JSON.stringify(back));
    check(more.card && more.cur === 'more', 'more: ' + JSON.stringify(more));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // No + button with the React chrome (the Quick button starts things); hhFab still records the page's action for it.
  async no_plus_button(browser, base) {
    const vis = () => ({ fab: [...document.querySelectorAll('.m3-fab, #m3-rail-fab, .hq-sd')].filter(e => !e.hidden && e.getClientRects().length).length, has: document.body.classList.contains('m3-has-fab'), cur: window.hhFabCurrent && (window.hhFabCurrent() || {}).label });
    let d = await open(browser, base + '?demo', PHONE), p = d.page;
    await p.evaluate(() => window.goTo('upsells')); await p.waitForTimeout(1500);
    const f = await p.evaluate(vis);
    await d.close();
    check(f.fab === 0 && !f.has && f.cur === 'Log upsell', 'plus: ' + JSON.stringify(f));
    check(!d.errors.length, d.errors.join(' | '));
    // With the Quick button turned off the + comes back beside the React tab bar (main's rule, PR 215).
    d = await open(browser, base + '?demo&quick=off', PHONE); p = d.page;
    await p.evaluate(() => window.goTo('upsells')); await p.waitForTimeout(1500);
    const g = await p.evaluate(vis);
    await shot(p, 'phone-quick-off-plus');
    await d.close();
    check(g.fab === 1 && g.has, 'quick off: ' + JSON.stringify(g));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Search: Ctrl K and "/" open it, typing filters, arrows move, Enter goes to the page, Escape closes. No blur.
  async palette(browser, base) {
    const d = await open(browser, base + '?demo', { motion: true }), p = d.page;
    await p.keyboard.press('Control+k'); await p.waitForTimeout(400);
    const o = await p.evaluate(() => ({ open: !!document.querySelector('#m-cmdk[data-hq-palette]'), focus: document.activeElement && document.activeElement.id, pill: document.getElementById('m-search-pill').getAttribute('aria-expanded'), body: document.body.classList.contains('m-cmdk-open') }));
    await p.keyboard.type('upsell'); await p.waitForTimeout(250);
    const r = await p.evaluate(() => ({ first: (document.querySelector('.m-cmdk-opt') || {}).innerText, mark: !!document.querySelector('.m-cmdk-opt mark'), active: document.querySelectorAll('.m-cmdk-opt.is-active').length, desc: document.getElementById('m-cmdk-input').getAttribute('aria-activedescendant') }));
    const blur = await noBlur(p);
    await shot(p, 'desk-palette');
    await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    const went = await p.evaluate(() => ({ s: document.querySelector('.screen.active').id, open: !!document.querySelector('#m-cmdk'), body: document.body.classList.contains('m-cmdk-open') }));
    await p.mouse.click(700, 500);
    await p.keyboard.press('/'); await p.waitForTimeout(300);
    const slash = await p.evaluate(() => !!document.querySelector('#m-cmdk'));
    await p.keyboard.type('zzzz qqq'); await p.waitForTimeout(150);
    const empty = await p.evaluate(() => (document.querySelector('.m-cmdk-empty') || {}).innerText);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    const closed = await p.evaluate(() => !document.querySelector('#m-cmdk'));
    await p.evaluate(() => document.getElementById('m-search-pill').click()); await p.waitForTimeout(300);
    await p.keyboard.type('dark mode'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(150);
    await p.locator('.m-cmdk-opt', { hasText: 'Switch to dark mode' }).click(); await p.waitForTimeout(900);
    const theme = await p.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await d.close();
    check(o.open && o.focus === 'm-cmdk-input' && o.pill === 'true' && o.body, 'open: ' + JSON.stringify(o));
    check(/Upsells/.test(r.first) && r.mark && r.active === 1 && r.desc === 'm-cmdk-opt-0', 'results: ' + JSON.stringify(r));
    check(blur, 'blur behind the search');
    check(went.s === 'upsells' && !went.open && !went.body, 'enter: ' + JSON.stringify(went));
    check(slash && /No results/.test(empty) && closed, 'slash/empty/escape: ' + [slash, empty, closed]);
    check(theme === 'dark', 'theme action: ' + theme);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Account menu: opens under the initials with the person's name, its rows go where they should, Escape closes.
  async account_menu(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 1100, height: 1000 } }), p = d.page;
    await p.waitForTimeout(1200); await p.evaluate(() => window.goTo('upsells')); await p.locator('#m-account-btn').waitFor({ state: 'visible' });
    await p.locator('#m-account-btn').click(); await p.waitForTimeout(400);
    const a = await p.evaluate(() => ({ open: !!document.querySelector('#m-account-menu[data-hq-account]'), name: document.getElementById('m-menu-name').textContent, role: document.getElementById('m-menu-role').textContent, exp: document.getElementById('m-account-btn').getAttribute('aria-expanded'), focus: document.activeElement && document.activeElement.getAttribute('role'), notify: document.getElementById('m-menu-notify').innerText }));
    await shot(p, 'desk-account');
    await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    const esc = await p.evaluate(() => ({ gone: !document.querySelector('#m-account-menu'), exp: document.getElementById('m-account-btn').getAttribute('aria-expanded') }));
    await p.locator('#m-account-btn').click(); await p.waitForTimeout(300);
    await p.locator('#m-menu-settings').click(); await p.waitForTimeout(800);
    const s = await screen(p);
    await p.locator('#m-account-btn').click(); await p.waitForTimeout(300);
    await p.mouse.click(700, 600); await p.waitForTimeout(350);
    const out = await p.evaluate(() => !document.querySelector('#m-account-menu'));
    await d.close();
    check(a.open && a.name && a.role === 'Administrator' && a.exp === 'true' && a.focus === 'menuitem' && /Notifications: (On|Off)/.test(a.notify), 'menu: ' + JSON.stringify(a));
    check(esc.gone && esc.exp === 'false', 'escape: ' + JSON.stringify(esc));
    check(s === 'settings' && out, 'settings ' + s + ', outside ' + out);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phone: the bell opens its list under the bell, a row opens its page, a tap outside closes it; the count shows.
  async notifications(browser, base) {
    const d = await open(browser, base + '?demo', PHONE), p = d.page;
    await p.evaluate(() => window.goTo('upsells')); await p.waitForTimeout(800);
    const before = await p.evaluate(() => ({ n: window.hhNotify.count(), label: document.getElementById('m-bell-top').getAttribute('aria-label'), badge: (document.querySelector('#m-bell-top .hh-bell-count') || {}).textContent }));
    await p.evaluate(() => { const b = [...document.querySelectorAll('#m-bell-top, [data-pgh="bell"]')].find(x => x.getClientRects().length); b.click(); });
    await p.waitForTimeout(500);
    const o = await p.evaluate(() => { const el = document.querySelector('#hh-notify-panel[data-hq-notify]'); return el && { rows: el.querySelectorAll('.hh-np-item').length, unread: el.querySelectorAll('.hh-np-item.is-unread').length, inView: el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().left >= 0, count: window.hhNotify.count() }; });
    await shot(p, 'phone-notify');
    await p.mouse.click(30, 600); await p.waitForTimeout(400);
    const closed = await p.evaluate(() => !document.querySelector('#hh-notify-panel'));
    await p.evaluate(() => window.hhNotify.open()); await p.waitForTimeout(400);
    await p.locator('.hh-np-foot').click(); await p.waitForTimeout(800);
    const s = await screen(p);
    await d.close();
    check(before.n > 0 && /unread/.test(before.label) && before.badge, 'bell: ' + JSON.stringify(before));
    check(o && o.rows > 0 && o.unread > 0 && o.inView && o.count === 0, 'panel: ' + JSON.stringify(o));
    check(closed && s === 'announcements', 'closed ' + closed + ', foot went to ' + s);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Desktop, Shop theme: the sidebar bell's list shows and is clickable. Shop's frosted sidebar used to put the blur on
  // the sidebar itself, which made it the frame for the list (position: fixed) and its overflow cut the list off.
  async shop_sidebar_bell(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 1512, height: 900 } }), p = d.page;
    await p.evaluate(() => { document.documentElement.setAttribute('data-skin', 'shop'); document.documentElement.setAttribute('data-theme', 'dark'); });
    await p.evaluate(() => window.goTo('calendar')); await p.waitForTimeout(700);
    await p.locator('[data-sd-row="__bell"] button').first().click(); await p.waitForTimeout(700);
    const o = await p.evaluate(() => {
      const el = document.querySelector('.sd-np'); if (!el) return null;
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + 60);
      const side = getComputedStyle(document.querySelector('.m-sidebar'));
      return { w: Math.round(r.width), onTop: !!(hit && el.contains(hit)), sideBlur: side.backdropFilter, glass: getComputedStyle(document.querySelector('.m-sidebar'), '::before').backdropFilter };
    });
    await shot(p, 'desk-shop-notify');
    await d.close();
    check(o && o.w > 300 && o.onTop, 'shop list: ' + JSON.stringify(o));
    check(o.sideBlur === 'none' && /blur/.test(o.glass), 'shop sidebar glass: ' + JSON.stringify(o));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Snackbar: one at a time, the action runs, errors stay until dismissed, hhToast and pwShowToast come through it.
  async snackbar(browser, base) {
    const d = await open(browser, base + '?demo', PHONE), p = d.page;
    await p.evaluate(() => { window.__undo = 0; window.hhSnack('First'); window.hhSnack('Moved to Approved', { action: 'Undo', onAction: () => { window.__undo++; } }); });
    await p.waitForTimeout(500);
    const s = await p.evaluate(() => ({ n: document.querySelectorAll('.m3-snack').length, t: document.querySelector('.m3-snack .m3-snack-t').textContent, host: document.querySelector('.m3-snack-host').getAttribute('aria-live') }));
    await shot(p, 'phone-snack');
    await p.locator('.m3-snack-a').click(); await p.waitForTimeout(400);
    const u = await p.evaluate(() => ({ undo: window.__undo, n: document.querySelectorAll('.m3-snack').length }));
    await p.evaluate(() => window.hhToast('Saved', 'ok')); await p.waitForTimeout(400);
    const t = await p.evaluate(() => (document.querySelector('.m3-snack.is-ok .m3-snack-t') || {}).textContent);
    await p.evaluate(() => pwShowToast('Couldn’t save', 'red')); await p.waitForTimeout(400);
    const e = await p.evaluate(() => ({ t: (document.querySelector('.m3-snack.is-error .m3-snack-t') || {}).textContent, x: !!document.querySelector('.m3-snack.is-error .m3-snack-x') }));
    const api = await p.evaluate(() => { const a = window.hhSnack('Bye', { ms: 60000 }); a.dismiss(); return typeof a.dismiss; });
    await p.waitForTimeout(400);
    const gone = await p.evaluate(() => document.querySelectorAll('.m3-snack').length);
    await d.close();
    check(s.n === 1 && s.t === 'Moved to Approved' && s.host === 'polite', 'snack: ' + JSON.stringify(s));
    check(u.undo === 1 && u.n === 0, 'undo: ' + JSON.stringify(u));
    check(t === 'Saved' && e.t === 'Couldn’t save' && e.x, 'toast routes: ' + JSON.stringify([t, e]));
    check(api === 'function' && gone === 0, 'dismiss: ' + api + ' ' + gone);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // hhSheet: the body is in the page when the call returns, a slow save disables all but Cancel, false keeps it
  // open, Escape and Cancel close it and call onClose. Phones: from the bottom.
  async sheet(browser, base) {
    for (const opt of [{}, PHONE]) {
      const d = await open(browser, base + '?demo', opt), p = d.page;
      const now = await p.evaluate(() => {
        window.__closed = 0; window.__go = null;
        const s = window.hhSheet({ title: 'Set a team goal', body: '<p id="sh-x">Body here</p><input id="sh-in">', onClose: () => { window.__closed++; },
          actions: [{ label: 'Cancel', kind: 'text' }, { label: 'Keep', kind: 'outlined', run: () => false }, { label: 'Save', run: () => new Promise(r => { window.__go = r; }) }] });
        window.__sheet = s;
        return { body: !!(s.body && s.body.querySelector('#sh-x')), el: !!(s.el && s.el.classList.contains('rc-sheet')), q: !!document.getElementById('sh-x') };
      });
      await p.waitForTimeout(500);
      const look = await p.evaluate(() => { const r = document.querySelector('.rc-sheet').getBoundingClientRect(); return { title: document.querySelector('.rc-sheet h2').textContent, btns: [...document.querySelectorAll('.rc-sheet-foot button')].map(b => b.textContent), bottom: Math.round(innerHeight - r.bottom), right: Math.round(innerWidth - r.right), w: Math.round(r.width) }; });
      if (!opt.mobile) await shot(p, 'desk-sheet'); else await shot(p, 'phone-sheet');
      await p.locator('.rc-sheet-foot button', { hasText: 'Keep' }).click(); await p.waitForTimeout(200);
      const kept = await p.evaluate(() => !!document.querySelector('.rc-sheet'));
      await p.locator('.rc-sheet-foot button', { hasText: 'Save' }).click(); await p.waitForTimeout(200);
      const busy = await p.evaluate(() => [...document.querySelectorAll('.rc-sheet-foot button')].map(b => b.disabled));
      await p.keyboard.press('Escape'); await p.waitForTimeout(600);
      const after = await p.evaluate(() => ({ gone: !document.querySelector('.rc-sheet'), closed: window.__closed, cancelled: window.__sheet.cancelled }));
      await p.evaluate(() => window.__go(true)); await p.waitForTimeout(100);
      await d.close();
      check(now.body && now.el && now.q, 'sync body: ' + JSON.stringify(now));
      check(look.title === 'Set a team goal' && look.btns.join() === 'Cancel,Keep,Save', 'look: ' + JSON.stringify(look));
      if (opt.mobile) check(look.bottom <= 1 && look.w >= 388, 'phone sheet: ' + JSON.stringify(look)); else check(look.right <= 1 && look.w <= 490, 'side sheet: ' + JSON.stringify(look));
      check(kept && busy.join() === 'false,true,true', 'kept ' + kept + ' busy ' + busy);
      check(after.gone && after.closed === 1 && after.cancelled === true, 'escape: ' + JSON.stringify(after));
      check(!d.errors.length, d.errors.join(' | '));
    }
  },
  // hqMenu and hhToolbar: same calls, drawn in React.
  async menu_and_toolbar(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => {
      window.__m = []; const b = document.createElement('button'); b.id = 'mt-anchor'; b.textContent = 'More'; b.style.cssText = 'position:fixed;top:200px;right:300px;z-index:5'; document.body.appendChild(b);
      b.onclick = () => window.hqMenu(b, [{ label: 'Edit', icon: 'pen-new', run: () => window.__m.push('edit') }, '-', { label: 'Delete', icon: 'trash', danger: true, run: () => window.__m.push('del') }]);
    });
    await p.locator('#mt-anchor').click(); await p.waitForTimeout(350);
    const m1 = await p.evaluate(() => ({ items: [...document.querySelectorAll('.hq-menu button')].map(b => b.textContent), danger: !!document.querySelector('.hq-menu .is-danger'), focus: document.activeElement.textContent, exp: document.getElementById('mt-anchor').getAttribute('aria-expanded') }));
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(350);
    const ran = await p.evaluate(() => ({ m: window.__m.join(), gone: !document.querySelector('.hq-menu') }));
    await p.locator('#mt-anchor').click(); await p.waitForTimeout(250); await p.locator('#mt-anchor').click(); await p.waitForTimeout(350);
    const toggled = await p.evaluate(() => !document.querySelector('.hq-menu'));
    await p.evaluate(() => { window.__t = 0; window.hhToolbar([{ label: 'Move', icon: 'arrow-right', run: () => { window.__t++; } }, { label: 'Delete', icon: 'trash', danger: true, run: () => {} }]); });
    await p.waitForTimeout(400);
    const tb = await p.evaluate(() => { const el = document.querySelector('.m3-ftb'); const r = el.getBoundingClientRect(); return { n: el.querySelectorAll('.m3-ftb-b').length, centred: /translateX\(-50%\)/.test(el.style.transform) && r.bottom <= innerHeight && r.left >= 0 }; });
    await shot(p, 'desk-toolbar');
    await p.locator('.m3-ftb-b', { hasText: 'Move' }).click();
    await p.evaluate(() => window.hhToolbar(null)); await p.waitForTimeout(400);
    const tgone = await p.evaluate(() => ({ t: window.__t, gone: !document.querySelector('.m3-ftb') }));
    await d.close();
    check(m1.items.join() === 'Edit,Delete' && m1.danger && m1.focus === 'Edit' && m1.exp === 'true', 'menu: ' + JSON.stringify(m1));
    check(ran.m === 'del' && ran.gone && toggled, 'run: ' + JSON.stringify(ran) + ' toggled ' + toggled);
    check(tb.n === 2 && tb.centred && tgone.t === 1 && tgone.gone, 'toolbar: ' + JSON.stringify([tb, tgone]));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the React pages draw the blue page header in React (src/chrome/PageHero.jsx): same look, the bell in its
  // corner opens the list, search opens the palette.
  async page_hero(browser, base) {
    const d = await open(browser, base + '?demo', PHONE), p = d.page;
    await p.evaluate(() => window.goTo('checks')); await p.locator('.screen.active [data-hq-hero]').waitFor();
    const h = await p.evaluate(() => { const e = document.querySelector('.screen.active [data-hq-hero]'); return { title: e.querySelector('.pgh-title').textContent, svgs: e.querySelectorAll('.pgh-rb svg').length, big: !!e.querySelector('.pgh-big') }; });
    await p.locator('.screen.active [data-hq-hero] [data-pgh="bell"]').click(); await p.waitForTimeout(500);
    const bell = await p.evaluate(() => !!document.querySelector('#hh-notify-panel'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.locator('.screen.active [data-hq-hero] [data-pgh="search"]').click(); await p.waitForTimeout(500);
    const pal = await p.evaluate(() => !!document.querySelector('#m-cmdk[data-hq-palette]'));
    await d.close();
    check(h.title === 'Checks' && h.svgs === 2 && h.big, 'hero: ' + JSON.stringify(h));
    check(bell && pal, 'bell ' + bell + ', search ' + pal);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Deep links still land (the hash router is untouched) and the menu button folds the desktop sidebar.
  async deep_links_and_menu(browser, base) {
    const d = await open(browser, base + '?demo#checks'), p = d.page;
    await p.waitForTimeout(600);
    const s = await screen(p);
    const m0 = await p.evaluate(() => document.getElementById('m-menu-btn').getAttribute('aria-expanded'));
    await p.evaluate(() => window.hqTopbar.menu()); await p.waitForTimeout(400);
    const m1 = await p.evaluate(() => ({ mini: document.body.classList.contains('m-mini'), exp: document.getElementById('m-menu-btn').getAttribute('aria-expanded') }));
    await p.evaluate(() => window.hqTopbar.menu()); await p.waitForTimeout(300);
    await p.evaluate(() => window.goTo('boards')); await p.waitForTimeout(900);
    const s2 = await p.evaluate(() => ({ s: document.querySelector('.screen.active').id, t: document.getElementById('m-crumb-title').textContent }));
    await d.close();
    check(s === 'checks', 'deep link: ' + s);
    check(m0 === 'true' && m1.mini && m1.exp === 'false', 'menu button: ' + JSON.stringify([m0, m1]));
    check(s2.s === 'boards' && s2.t === 'Workspace', 'goTo: ' + JSON.stringify(s2));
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 9).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
