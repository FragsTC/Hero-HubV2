// Pull down to refresh, swiping the menu card shut, and keyboard focus staying inside an open pop-up window.
// Run: BASE=http://127.0.0.1:8821/ node nav/touch-test.js
const { chromium } = require('playwright');
const path = require('path');
const { open } = require('../mobdash/mobdash-test.js');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; };

// A one-finger drag from (x0,y0) to (x1,y1) in a few steps, as touch events on whatever is under the finger.
async function drag(p, x0, y0, x1, y1, steps = 8, ms = 16) {
  await p.evaluate(async ({ x0, y0, x1, y1, steps, ms }) => {
    const target = document.elementFromPoint(x0, y0) || document.body;
    const mk = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y, pageX: x, pageY: y });
    const fire = (type, t, list) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: [t] }));
    let t = mk(x0, y0); fire('touchstart', t, [t]);
    for (let i = 1; i <= steps; i++) { await new Promise(r => setTimeout(r, ms)); t = mk(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); fire('touchmove', t, [t]); }
    fire('touchend', t, []);
  }, { x0, y0, x1, y1, steps, ms });
}

(async () => {
  const browser = await chromium.launch();

  // ---------- phone ----------
  let s = await open(browser, 'manager', { viewport: { width: 390, height: 844 } }); let p = s.page || s;
  await p.waitForTimeout(1500);
  for (const id of ['home', 'boards', 'timeoff', 'settings']) {
    await p.evaluate((id) => id === 'home' ? (window.hubSwitchTab ? hubSwitchTab('home') : goTo('home')) : goTo(id), id); await p.waitForTimeout(700);
    const m = await p.evaluate(() => { const m = window.hqTopModal(); return m ? (m.id || m.className).toString().slice(0, 60) : null; });
    check(m === null, 'phone ' + id + ': no pop-up window counted as open at rest' + (m ? ' (found ' + m + ')' : ''));
  }
  await p.evaluate(() => hubSwitchTab ? hubSwitchTab('home') : goTo('home')); await p.waitForTimeout(500);

  // Menu card: Tab stays inside, Escape returns focus to the button.
  await p.evaluate(() => window.hhOpenDrawer()); await p.waitForTimeout(400);
  check(await p.evaluate(() => window.hhMenuCard.isOpen()), 'menu card opens');
  check(await p.evaluate(() => document.querySelector('.mc-card').classList.contains('mc-grab-y')), 'phone card shows a top grab handle');
  let inside = true;
  for (let i = 0; i < 25; i++) { await p.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab'); if (!(await p.evaluate(() => !!document.activeElement.closest('.mc-card')))) inside = false; }
  check(inside, 'Tab and Shift+Tab stay inside the menu card');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  check(await p.evaluate(() => !window.hhMenuCard.isOpen() && document.activeElement && document.activeElement.getAttribute('data-m3-go') === 'more'), 'Escape closes it and focus goes back to the More button');

  // Swipe: a short drag springs back, a long one closes.
  await p.evaluate(() => window.hhOpenDrawer()); await p.waitForTimeout(450);
  let r = await p.evaluate(() => { const b = document.querySelector('.mc-acct').getBoundingClientRect(); return { x: b.left + 60, y: b.top + 20 }; });
  await drag(p, r.x, r.y, r.x, r.y + 30); await p.waitForTimeout(400);
  check(await p.evaluate(() => window.hhMenuCard.isOpen() && !document.querySelector('.mc-card').style.transform), 'phone: a short drag down springs back');
  await drag(p, r.x, r.y, r.x + 4, r.y + 260); await p.waitForTimeout(450);
  check(await p.evaluate(() => !window.hhMenuCard.isOpen()), 'phone: dragging the card down closes it');
  await p.evaluate(() => window.hhOpenDrawer()); await p.waitForTimeout(450);
  check(await p.evaluate(() => window.hhMenuCard.isOpen() && !document.querySelector('.mc-card').style.transform), 'phone: it opens normally again afterwards');
  await drag(p, r.x, r.y, r.x - 200, r.y); await p.waitForTimeout(400);
  check(await p.evaluate(() => window.hhMenuCard.isOpen()), 'phone: a sideways drag does not close it');
  await p.evaluate(() => window.hhMenuCard.close(true));

  // Pull to refresh (switched on for the test; normally only in the installed app).
  await p.evaluate(() => { document.documentElement.setAttribute('data-ptr-test', ''); window.scrollTo(0, 0); });
  await drag(p, 200, 300, 200, 340); await p.waitForTimeout(350);
  check(await p.evaluate(() => { const e = document.querySelector('.hq-ptr'); return !!e && !e.classList.contains('is-on') && !e.classList.contains('is-busy'); }), 'a short pull does nothing');
  await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(100);
  const scrolled = await p.evaluate(() => window.scrollY);
  await drag(p, 200, 300, 200, 500); await p.waitForTimeout(300);
  check(scrolled === 0 || await p.evaluate(() => !document.querySelector('.hq-ptr.is-busy')), 'pulling while scrolled down the page does nothing');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(100);
  await p.waitForTimeout(300);
  let reloaded = false; p.on('load', () => { reloaded = true; });
  for (const id of ['home', 'calendar']) {
    await p.evaluate((id) => { id === 'home' ? hubSwitchTab('home') : goTo(id); window.scrollTo(0, 0); }, id); await p.waitForTimeout(900);
    await p.evaluate(() => { window.__frames = []; const t = setInterval(() => { const a = document.querySelector('.screen.active'); window.__frames.push(a ? a.id + ':' + Math.round(a.getBoundingClientRect().height) : 'none'); }, 30); setTimeout(() => clearInterval(t), 1600); });
    await drag(p, 200, 300, 200, 480, 10, 20);
    check(await p.evaluate(() => !!document.querySelector('.hq-ptr.is-busy')), id + ': a full pull starts the refresh');
    await p.waitForTimeout(1700);
    const fr = await p.evaluate(() => window.__frames);
    check(fr.length > 10 && fr.every(f => f.startsWith(id + ':') && +f.split(':')[1] > 100), id + ': the page stays on screen the whole time (' + [...new Set(fr)].slice(0, 4).join(', ') + ')');
    check(!reloaded, id + ': refreshed in place, no reload');
    check(await p.evaluate(() => !document.querySelector('.hq-ptr.is-on, .hq-ptr.is-busy')), id + ': ring goes away');
    check(await p.evaluate(() => document.body.innerText.includes('Up to date')), id + ': says "Up to date"');
    await p.waitForTimeout(3500);
  }
  await (s.close ? s.close() : p.context().close());

  // ---------- Duo folded, dock on the right ----------
  s = await open(browser, 'manager', { viewport: { width: 453, height: 667 } }); p = s.page || s;
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
  await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(800);
  await p.evaluate(() => window.hhOpenDrawer()); await p.waitForTimeout(450);
  const side = await p.evaluate(() => document.body.classList.contains('hq-side'));
  check(side, 'Duo: side dock is on');
  check(await p.evaluate(() => document.querySelector('.mc-card').classList.contains('mc-grab-r')), 'Duo: card shows its grab handle on the dock side');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'touch-duo-card.png') });
  r = await p.evaluate(() => { const b = document.querySelector('.mc-acct').getBoundingClientRect(); return { x: b.left + 40, y: b.top + 20 }; });
  await drag(p, r.x, r.y, r.x - 150, r.y); await p.waitForTimeout(400);
  check(await p.evaluate(() => window.hhMenuCard.isOpen()), 'Duo: dragging away from the dock does not close it');
  await drag(p, r.x, r.y, r.x + 200, r.y + 6); await p.waitForTimeout(450);
  check(await p.evaluate(() => !window.hhMenuCard.isOpen()), 'Duo: dragging toward the dock closes it');
  await (s.close ? s.close() : p.context().close());

  await browser.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
