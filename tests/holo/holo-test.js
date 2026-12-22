// The Team Directory carousel (HeroHub_v104/src/profiles/Deck.jsx, HoloCard.jsx) on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/holo/holo-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8897);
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
const ROOT = '#hq-profiles-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.still ? 'reduce' : 'no-preference', isMobile: !!opts.mobile, hasTouch: !!opts.mobile, colorScheme: opts.dark ? 'dark' : 'light' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Team Directory did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.goTo('profiles'));
  await page.waitForSelector(ROOT + ' [data-rpf-deck]', { timeout: 15000 });
  await page.waitForTimeout(900);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const mid = p => p.locator(ROOT + ' .rpf-slot.is-on .rpf-holo');
const who = p => p.locator(ROOT + ' [data-rpf-deck]').getAttribute('data-rpf-deck');
const order = p => p.$$eval(ROOT + ' .rpf-railb', e => e.map(b => b.getAttribute('aria-label')));
const nameOf = p => p.locator(ROOT + ' .rpf-slot.is-on .rpf-holo-name').innerText();
const tf = l => l.evaluate(e => getComputedStyle(e).transform);
// Flat: no transform, or only the perspective term (no rotation).
const isFlat = t => { if (t === 'none') return true; const n = (t.match(/-?[\d.e-]+/g) || []).map(Number); if (/^matrix\(/.test(t)) return Math.abs(n[1]) < 1e-3 && Math.abs(n[2]) < 1e-3; const v = n.slice(1); return Math.abs(v[2]) < 1e-3 && Math.abs(v[6]) < 1e-3 && Math.abs(v[0] - 1) < 1e-3 && Math.abs(v[5] - 1) < 1e-3; };

const CASES = {
  // The page opens on the cards with this month's leader in the middle, details already showing; the card tilts and settles.
  async desktop(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const best = await p.evaluate(async () => { const r = window.hqPointRange('month', 0), l = await window.hqPoints(r.from, r.to); return l.slice().sort((a, b) => b.total - a.total)[0].name; });
    check(await nameOf(p) === best, 'leader is not in the middle: ' + await nameOf(p) + ', want ' + best);
    const card = mid(p);
    check(await card.evaluate(e => e.classList.contains('is-top1')), 'no gold edge');
    check(await p.locator(ROOT + ' #rpf-panel .lk').isVisible() && await p.locator(ROOT + ' #rpf-panel a[href^="tel:"]').first().isVisible(), 'details or Call not showing');
    check(isFlat(await tf(card)), 'card is not flat at rest');
    await shot(p, 'deck-desktop'); await p.screenshot({ path: path.join(__dirname, 'shots', 'deck-desktop-full.png'), fullPage: true });
    const b = await card.boundingBox();
    await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.2, { steps: 6 }); await p.waitForTimeout(600);
    check(!isFlat(await tf(card)), 'card did not tilt'); await shot(p, 'deck-tilt');
    await p.mouse.move(10, 10); await p.waitForTimeout(900);
    check(isFlat(await tf(card)), 'card did not settle');
    const calm = await p.evaluate(() => ({ loop: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-profiles-root') && a.effect.getComputedTiming().iterations === Infinity).length,
      wide: document.documentElement.scrollWidth > window.innerWidth }));
    check(!calm.loop && !calm.wide, 'calm / sideways scroll: ' + JSON.stringify(calm));
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Every way to move it: arrows (going round), arrow keys, a side card, a face, a drag.
  async moving(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page, names = await order(p), n = names.length;
    const at = async (i, how) => { await p.waitForTimeout(600); const g = await nameOf(p); check(g === names[(i + n) % n], how + ': got ' + g + ', want ' + names[(i + n) % n]); };
    await p.locator('.rpf-nav.is-next').click(); await at(1, 'next');
    await p.locator('.rpf-nav.is-back').click(); await p.locator('.rpf-nav.is-back').click(); await at(-1, 'round the end');
    await p.locator('.rpf-railb').nth(4).click(); await at(4, 'face');
    await p.keyboard.press('ArrowRight'); await at(5, 'key');
    check(await p.evaluate(() => document.activeElement.getAttribute('aria-selected')) === 'true', 'focus did not follow the arrow key');
    const s = await p.locator(ROOT + ' .rpf-stage').boundingBox();
    await p.mouse.click(s.x + s.width / 2 + 270, s.y + 220); await at(6, 'side card');
    await p.mouse.move(s.x + s.width / 2, s.y + 220); await p.mouse.down(); await p.mouse.move(s.x + s.width / 2 - 200, s.y + 220, { steps: 12 }); await p.waitForTimeout(150); await p.mouse.up(); await at(7, 'drag');
    check(new RegExp(names[7]).test(await p.locator('#rpf-panel').getAttribute('aria-label')), 'details did not follow');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Search brings the person to the middle; the list is one tap away and is remembered.
  async find_and_list(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page, names = await order(p);
    await p.fill(ROOT + ' .rpf-search input', names[5]); await p.waitForTimeout(600);
    check(await nameOf(p) === names[5], 'search: ' + await nameOf(p));
    await p.fill(ROOT + ' .rpf-search input', ''); await p.waitForTimeout(300);
    await p.locator(ROOT + ' [data-rh-opt="list"]').click(); await p.waitForTimeout(400);
    check(await p.locator(ROOT + ' [data-rpf-row]').count() === names.length && await p.locator(ROOT + ' .rpf-deck').count() === 0, 'list');
    check(await p.evaluate(() => localStorage.getItem('hq-profiles-view')) === 'list', 'view not remembered');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // The locker under the card (Locker.jsx) shows the person's real sizes, uniform money, birthday, start date, shout outs and
  // numbers; the gear swings when brushed, then hangs still; nothing spills out at a narrow window.
  async locker(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page, L = ROOT + ' .lk';
    const x = await p.evaluate(id => window.empProfileData.find(r => r.id === id), await who(p));
    const txt = (await p.locator(L).innerText()).replace(/\s+/g, ' ');
    const sizes = await p.$$eval(L + ' .lk-size', e => e.map(t => t.textContent));
    check(sizes.join() === [x.shirtSize, x.jacketSize].join(), 'sizes ' + sizes + ' want ' + x.shirtSize + ',' + x.jacketSize);
    check(txt.includes(x.phone) && txt.includes(x.email) && txt.includes(x.emergencyName) && txt.includes(x.emergencyPhone), 'a number is missing: ' + txt);
    check(!/Active|Hasn.t signed in|No login/.test(txt), 'sign-in line is back');
    check(await p.locator(L + ' .lk-cal b').innerText() === String(+x.birthday.slice(8, 10)), 'calendar day');
    const bal = await p.evaluate(q => window.hqUniformBalanceOf(q), x);
    check(txt.includes('$' + bal.remaining) && txt.includes('left of $' + bal.allotment), 'uniform money: ' + txt);
    const mine = await p.evaluate(async q => Object.values(await HubDB.getMap('hub_recognition')).filter(r => r.to_id === q.staffId && r.kind !== 'tech_of_month').map(r => r.reason), x);
    const notes = await p.$$eval(L + ' .lk-note blockquote', e => e.map(n => n.textContent));
    check(notes.length === Math.min(2, mine.length) && notes.every(n => mine.includes(n)), 'notes ' + JSON.stringify(notes) + ' of ' + JSON.stringify(mine));
    const hang = p.locator(L + ' .lk-hang').first(), still = async () => isFlat(await tf(hang));
    await p.locator(L).scrollIntoViewIfNeeded(); await p.mouse.move(5, 5); await p.waitForTimeout(1700); check(await still(), 'gear not still at rest');
    await hang.hover(); await p.waitForTimeout(250); check(!(await still()), 'gear did not swing'); await p.waitForTimeout(1500); check(await still(), 'gear did not settle');
    await p.locator(L).screenshot({ path: path.join(__dirname, 'shots', 'locker.png') });
    for (const w of [1280, 1024]) {
      await p.setViewportSize({ width: w, height: 1000 }); await p.waitForTimeout(500);
      const out = await p.$eval(L, e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('.lk-btn,.lk-rail,.lk-note,.lk-day,.lk-money,.lk-reach,.lk-aid')].filter(k => { const q = k.getBoundingClientRect(); return q.right > r.right + 1 || q.left < r.left - 1; }).map(k => k.className); });
      check(!out.length, w + ' spills: ' + out); await p.locator(L).screenshot({ path: path.join(__dirname, 'shots', 'locker-' + w + '.png') });
    }
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Someone with nothing filled in, then a birthday today (confetti once, none under reduced motion).
  async locker_states(browser, base) {
    for (const still of [false, true]) {
      const d = await open(browser, base + '?demo', { still }), p = d.page, L = ROOT + ' .lk', id = await who(p);
      const put = o => p.evaluate(([i, q]) => { Object.assign(window.empProfileData.find(r => r.id === i), q); document.dispatchEvent(new CustomEvent('hq:profiles-changed')); }, [id, o]);
      await put({ shirtSize: '', jacketSize: '', birthday: '', hireDate: '', phone: '', email: '', emergencyName: '', emergencyPhone: '', emergencyEmail: '' }); await p.waitForTimeout(400);
      const t = await p.locator(L).innerText();
      check(/Not added/.test(t) && /No phone added/.test(t) && /No email added/.test(t) && !/emergency/i.test(t) && !/undefined|NaN|null/.test(t), 'empty: ' + t);
      if (!still) await p.locator(L).screenshot({ path: path.join(__dirname, 'shots', 'locker-empty.png') });
      const n = new Date(), md = String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
      await put({ birthday: '1990-' + md, hireDate: (n.getFullYear() - 3) + '-' + md, shirtSize: '2XL', jacketSize: '3XL' }); await p.waitForTimeout(700);
      const u = (await p.locator(L).innerText()).replace(/\s+/g, ' ');
      check(/Birthday today/.test(u) && /3 years today/.test(u), 'today: ' + u);
      check((await p.locator(L + ' .lk-conf').count()) === (still ? 0 : 1), 'confetti, still=' + still);
      if (!still) { await p.locator(L).screenshot({ path: path.join(__dirname, 'shots', 'locker-party.png') }); await p.waitForTimeout(2300); check(await p.$$eval(L + ' .lk-conf i', e => e.every(i => +getComputedStyle(i).opacity < 0.02)), 'confetti still showing'); }
      await d.close(); check(!d.errors.length, d.errors.join(' | '));
    }
  },
  async dark(browser, base) {
    const d = await open(browser, base + '?demo', { dark: true }), p = d.page;
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.waitForTimeout(300);
    await shot(p, 'deck-dark');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // "Reduce motion": no tilt, and the carousel still moves on.
  async reduced(browser, base) {
    const d = await open(browser, base + '?demo', { still: true }), p = d.page, names = await order(p), card = mid(p);
    const b = await card.boundingBox();
    await p.mouse.move(b.x + b.width * 0.8, b.y + 80, { steps: 4 }); await p.waitForTimeout(400);
    check(await tf(card) === 'none', 'card moved under reduce motion');
    await p.locator('.rpf-nav.is-next').click(); await p.waitForTimeout(200);
    check(await nameOf(p) === names[1], 'next');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the same cards, swiped, flat.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page, first = await nameOf(p);
    const count = () => p.locator(ROOT + ' [data-rpf-count]').innerText();
    check(await p.locator(ROOT + ' .rpf-railb').count() === 0, 'faces drawn on a phone');
    check(/^1 of \d+$/.test(await count()), 'count: ' + await count());
    await p.locator(ROOT + ' .rpf-stage').scrollIntoViewIfNeeded();
    await shot(p, 'deck-phone');
    const s = await p.locator(ROOT + ' .rpf-stage').boundingBox(), cdp = await d.ctx.newCDPSession(p), y = s.y + 150;
    const t = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await t('touchStart', 300); for (let x = 290; x >= 130; x -= 16) { await t('touchMove', x); await p.waitForTimeout(16); } await t('touchEnd');
    await p.waitForTimeout(700);
    check(await nameOf(p) !== first && /^2 of /.test(await count()), 'swipe: ' + await nameOf(p) + ', ' + await count());
    check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'page scrolls sideways');
    check((await p.$$eval('#rpf-panel .rpf-act', e => e.map(b => b.innerText.trim()))).join() === 'Call,Text,Email,Shout out', 'phone actions');
    check(await p.$$eval('#rpf-panel .rpf-act svg', e => e.length) === 4, 'an action has no icon');
    await p.addStyleTag({ content: '#hq-demo-bar,.hq-demo,.demo-bar{display:none!important}' });
    await p.locator('#rpf-panel').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(__dirname, 'shots', 'deck-phone-full.png'), fullPage: true });
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean), names = Object.keys(CASES).filter(n => !want.length || want.includes(n));
  const server = await serve(PORT, DIST), browser = await chromium.launch();
  let bad = 0;
  for (const n of names) {
    try { await CASES[n](browser, 'http://127.0.0.1:' + PORT + '/'); console.log('ok   ' + n); }
    catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  console.log(bad ? bad + ' failed' : 'all ' + names.length + ' passed');
  process.exit(bad ? 1 : 0);
})();
