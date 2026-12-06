// Before/after screenshots for the duplicate and button cleanup (8.76.2). Faked database only.
// Run from the repo root: BASE=http://127.0.0.1:8821/ node tests/cleanup/shots.js <before|after>
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const ups = require('../upsells/upsells-test.js');
const md = require('../mobdash/mobdash-test.js');
const ck = require('../checks/checks-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
const tag = process.argv[2] || 'after';
const freeze = (p) => p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
// The suites' setups force the laptop cards on phones; drop that so the real phone layout shows.
const unforce = (p, needle) => p.evaluate((n) => { [...document.querySelectorAll('style')].filter(s => s.textContent.includes(n)).forEach(s => s.remove()); }, needle);
async function snap(p, name, full = true) { await freeze(p); await p.waitForTimeout(200); await p.screenshot({ path: path.join(SHOTS, tag + '-' + name + '.png'), fullPage: full }); console.log('shot', tag + '-' + name); }

(async () => {
  const b = await chromium.launch();
  try {
    for (const theme of ['light', 'dark']) {
      const sfx = theme === 'dark' ? '-dark' : '';
      // Upsells, phone (manager), closed and with "All upsells" open
      let s = await ups.setup(b, { viewport: { width: 390, height: 844 }, theme });
      await unforce(s.page, '#up-body > .up-month');
      await s.page.waitForTimeout(400);
      await snap(s.page, 'upsells-390' + sfx);
      if (!sfx) { await s.page.click('#up-body [data-up-pmore].pgm-morebtn'); await s.page.waitForTimeout(500); await snap(s.page, 'upsells-390-open'); }
      await s.page.close();
      // Upsells, desktop
      s = await ups.setup(b, { viewport: { width: 1440, height: 1000 }, theme });
      await snap(s.page, 'upsells-1440' + sfx);
      await s.page.close();
    }
    // Sidebar, desktop (default manager pins: Upsells, Checks, Boards, Time Off), resting and hovered
    {
      const s = await signedInPage(b, { role: 'admin', viewport: { width: 1440, height: 1000 } });
      await s.page.evaluate(() => { document.querySelectorAll('.m-nav-sec.is-folded .m-nav-fold').forEach(f => f.click()); });
      await s.page.mouse.move(900, 500);
      await s.page.waitForTimeout(400);
      await freeze(s.page);
      const side = await s.page.$('#hh-desktop-sidebar');
      await side.screenshot({ path: path.join(SHOTS, tag + '-sidebar-1440.png') }); console.log('shot sidebar');
      const row = await s.page.$('.m-nav-item[data-item="uniforms"] > button[data-go]');
      await row.hover(); await s.page.waitForTimeout(250);
      await side.screenshot({ path: path.join(SHOTS, tag + '-sidebar-1440-hover.png') });
      const prow = await s.page.$('.m-nav-pins .m-nav-item > button[data-go]');
      await prow.hover(); await s.page.waitForTimeout(250);
      await side.screenshot({ path: path.join(SHOTS, tag + '-sidebar-1440-hover-pinned.png') });
      await s.page.close();
    }
    // Manager Home: phone, Duo folded and unfolded, light and dark at 390
    for (const [name, vp, theme] of [['home-390', { width: 390, height: 844 }, null], ['home-390-dark', { width: 390, height: 844 }, 'dark'], ['home-duo-453', { width: 453, height: 667 }, null], ['home-duo-1000', { width: 1000, height: 703 }, null]]) {
      const { page } = await md.open(b, 'admin', { viewport: vp, theme });
      await snap(page, name, name !== 'home-duo-1000');
      if (name === 'home-duo-1000') { await page.screenshot({ path: path.join(SHOTS, tag + '-home-duo-1000-full.png'), fullPage: true }); }
      await page.close();
    }
    // Tech on the clock (End my day)
    { const { page } = await md.open(b, 'field', { onClock: true }); await snap(page, 'home-tech-clock-390', false); await page.close(); }
    // Checks, phone (manager)
    for (const theme of [null, 'dark']) {
      const s = await ck.setup(b, { viewport: { width: 390, height: 844 }, theme });
      await unforce(s.page, '#checks-root > .ck-grid');
      await s.page.waitForTimeout(400);
      await snap(s.page, 'checks-390' + (theme ? '-dark' : ''));
      await s.page.close();
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
