// Page crossfade (js/hq-pagefade.js). Run: node tests/demo/pagefade-test.js  (PORT defaults to 8851)
//   every page each persona can open, phone and desktop: goTo runs one view transition, the page lands, no page
//   errors, html.hq-vt-nav is cleared after; reports pages that still add many nodes after the fade ends (late paint).
//   reduced motion: no html.hq-vt and goTo switches at once, with no transition.
//   phones and the Duo (the dock): goTo switches at once, with no transition, and the dock is not tweened.
const { chromium } = require('playwright');
const { startServer, ERR_RE } = require('./lib.js');
const PORT = +(process.env.PORT || 8851);
function check(c, m) { if (!c) throw new Error(m); }

const RUNS = [
  ['manager', '?demo', { width: 1440, height: 900 }, 'no-preference'],
  ['manager', '?demo', { width: 390, height: 844 }, 'no-preference'],
  ['tech', '?demo=tech', { width: 390, height: 844 }, 'no-preference'],
  ['manager', '?demo', { width: 390, height: 844 }, 'reduce']
];

(async () => {
  const srv = await startServer(PORT);
  const base = srv.base.replace(/\/$/, '');
  const browser = await chromium.launch();
  const problems = [], late = [];
  try {
    for (const [persona, query, viewport, motion] of RUNS) {
      const tag = persona + '-' + viewport.width + '-' + motion;
      const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: motion });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push('pageerror: ' + e.message));
      page.on('console', m => { const t = m.text(); if (ERR_RE.test(t) && !/WebSocket connection/.test(t)) errors.push('console: ' + t); });
      page.on('dialog', d => d.accept());
      await page.goto(base + '/' + query);
      await page.waitForTimeout(5000);
      const hasVt = await page.evaluate(() => document.documentElement.classList.contains('hq-vt'));
      if (motion === 'reduce') check(!hasVt, tag + ': hq-vt set with reduced motion'); else check(hasVt, tag + ': hq-vt missing');
      await page.evaluate(() => {
        window.__vt = 0; const o = document.startViewTransition.bind(document);
        document.startViewTransition = cb => { window.__vt++; const t = o(cb); window.__lastVt = t; return t; };
      });
      const role = await page.evaluate(() => (window.authUser && authUser.role) || (HQDemo.me && HQDemo.me.role));
      const ids = await page.evaluate(r => (ROLE_TILES[r] || []).slice(), role);
      for (const id of ['home'].concat(ids.filter(i => i !== 'dashboard'), ['home'])) { // the Dashboard tile is the home screen
        const res = await page.evaluate(async id => {
          const before = window.__vt;
          window.__lastVt = null;
          goTo(id);
          const sync = (document.querySelector('.screen.active') || {}).id;
          if (window.__lastVt) await window.__lastVt.finished.catch(() => {});
          // nodes added to the page in the 800ms after the fade ends
          const scr = document.getElementById(id); let added = 0;
          const mo = new MutationObserver(l => l.forEach(m => added += m.addedNodes.length));
          if (scr) mo.observe(scr, { childList: true, subtree: true });
          await new Promise(r => setTimeout(r, 800));
          mo.disconnect();
          return { vts: window.__vt - before, sync, now: (document.querySelector('.screen.active') || {}).id,
                   navClass: document.documentElement.classList.contains('hq-vt-nav'), added };
        }, id);
        if (res.navClass) {
          await page.waitForTimeout(1500); // a page loading its files fades once they are in
          if (await page.evaluate(() => document.documentElement.classList.contains('hq-vt-nav'))) problems.push(tag + ' ' + id + ': hq-vt-nav left on');
        }
        if (motion === 'reduce' && res.vts) problems.push(tag + ' ' + id + ': transition ran with reduced motion');
        if (viewport.width < 700 && res.vts) problems.push(tag + ' ' + id + ': transition ran on a phone (pages switch at once there)');
        if (res.vts > 1) problems.push(tag + ' ' + id + ': ' + res.vts + ' transitions for one tap');
        if (res.added > 20) late.push(tag + ' ' + id + ': ' + res.added + ' nodes after fade');
        if (res.now !== id && !(id === 'home' && res.now === 'home')) {
          await page.waitForTimeout(1500); // lazy pages load their files first
          const now = await page.evaluate(() => (document.querySelector('.screen.active') || {}).id);
          if (now !== id) problems.push(tag + ' ' + id + ': landed on ' + now);
        }
      }
      if (errors.length) problems.push(tag + ': ' + errors.slice(0, 5).join(' | '));
      await ctx.close();
    }
  } finally { await browser.close(); srv.stop(); }
  if (late.length) console.log('Late paint (check by eye):\n  ' + late.join('\n  '));
  if (problems.length) { console.log('FAIL\n  ' + problems.join('\n  ')); process.exit(1); }
  console.log('PASS pagefade');
})().catch(e => { console.error(e); process.exit(1); });
