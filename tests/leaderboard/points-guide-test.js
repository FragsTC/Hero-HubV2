// "How to earn points" page (#points, js/page-points.js), the page the shop TV's QR code opens.
// Run from the repo root: BASE=http://127.0.0.1:8801/ node tests/leaderboard/points-guide-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const VP = {
  phone: { width: 390, height: 844 }, duo: { width: 453, height: 667 }, duoOpen: { width: 1000, height: 703 },
  ipad: { width: 820, height: 1180 }, desktop: { width: 1440, height: 1000 }
};
// The cards, in order, as the mockup's RULES (tv4.src.html).
const CARDS = [['Approved upsell', '3 + $'], ['Asked for by name', '5'], ['Five-star review', '5'],
  ['No touch-ups all week', '5'], ['Photo or video used', '3'], ['Customer compliment', '2']];

async function open(browser, { role = 'field', viewport = VP.phone, theme = null } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: [], tables: {}, rpc: {} } });
  await s.page.evaluate(() => { HubDB.client.rpc = async () => ({ data: [], error: null }); goTo('points'); });
  await s.page.waitForSelector('#points.active .pp-card', { timeout: 8000 }).catch(() => {});
  await wait(s.page, 300);
  return s;
}
async function shot(p, file) {
  const vp = p.viewportSize();
  const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollHeight + e.getBoundingClientRect().top)));
  await p.setViewportSize({ width: vp.width, height: Math.min(6000, Math.max(vp.height, Math.ceil(h) + 40)) }); await wait(p, 300);
  await p.screenshot({ path: path.join(SHOTS, file) });
  await p.setViewportSize(vp);
}
const info = (p) => p.evaluate(() => {
  const scr = document.getElementById('points');
  const vis = (e) => !!(e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  return {
    active: !!(scr && scr.classList.contains('active')),
    headings: scr ? [...scr.querySelectorAll('h1, h2')].filter(vis).map(e => e.textContent.trim()) : [],
    cards: scr ? [...scr.querySelectorAll('.pp-card')].filter(vis).map(c => [(c.querySelector('.pp-name') || {}).textContent, (c.querySelector('.pp-badge') || {}).textContent]) : [],
    text: scr ? scr.innerText : '',
    btn: scr ? [...scr.querySelectorAll('button')].filter(vis).map(b => b.textContent.trim()).filter(t => t === 'See my stats').length : 0,
    small: scr ? [...scr.querySelectorAll('.pp *')].filter(e => vis(e) && e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.textContent.trim().slice(0, 30)) : [],
    noHScroll: document.documentElement.scrollWidth <= window.innerWidth + 1
  };
});

const CASES = {
  async guide_cards(browser) {
    for (const [name, vp] of [['phone', VP.phone], ['duo', VP.duo]]) {
      const s = await open(browser, { viewport: vp });
      const p = s.page, i = await info(p);
      check(i.active, name + ': #points not open');
      check(await p.evaluate(() => typeof window.hqPoints === 'function'), name + ': window.hqPoints (the points fetcher) was replaced');
      check(i.headings.indexOf('How to earn points') >= 0, name + ': heading ' + JSON.stringify(i.headings));
      check(JSON.stringify(i.cards) === JSON.stringify(CARDS), name + ': cards ' + JSON.stringify(i.cards));
      check(/9 points/.test(i.text) && /14 points/.test(i.text), name + ': example text');
      check(i.btn === 1, name + ': See my stats button ' + i.btn);
      check(i.noHScroll, name + ': horizontal scroll');
      check(!i.small.length, name + ': text under 13px ' + JSON.stringify(i.small));
      await p.click('#points button:has-text("See my stats")');
      await wait(p, 900);
      const on = await p.evaluate(() => (document.querySelector('.screen.active') || {}).id);
      check(on === 'leaderboard', name + ': See my stats opened ' + on);
      check(!s.errors.length, name + ': errors ' + s.errors.join('|')); await s.close();
    }
  },
  // The leaderboard's points legend links here.
  async legend_link(browser) {
    for (const [name, vp] of [['phone', VP.phone], ['desktop', VP.desktop]]) {
      const s = await signedInPage(browser, { role: 'field', viewport: vp, fixtures: { staff: [], tables: {}, rpc: {} } });
      const p = s.page;
      await p.evaluate(() => { HubDB.client.rpc = async () => ({ data: [], error: null }); goTo('leaderboard'); });
      await p.waitForSelector('#leaderboard [data-hq-points], #lb-board .empty-state', { timeout: 8000 }).catch(() => {});
      await wait(p, 300);
      check(!/Couldn’t load/.test(await p.innerText('#lb-board')), name + ': leaderboard failed to load');
      const link = p.locator('#leaderboard [data-hq-points]:visible').first();
      check(await link.count(), name + ': no visible link to #points');
      check(/How points work/.test(await link.innerText()), name + ': link text ' + await link.innerText());
      await link.click(); await wait(p, 700);
      const on = await p.evaluate(() => (document.querySelector('.screen.active') || {}).id);
      check(on === 'points', name + ': link opened ' + on);
      check(!s.errors.length, name + ': errors ' + s.errors.join('|')); await s.close();
    }
  },
  // The legend links read clearly (4.5:1) wherever they sit: white on the blue hero, blue text on the page elsewhere.
  // Phone 390, light and dark, with the desktop hero shown too (as tests/leaderboard/leaderboard-test.js does).
  async link_contrast(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await signedInPage(browser, { role: 'field', viewport: VP.phone, theme, fixtures: { staff: [], tables: {}, rpc: {} } });
      const p = s.page;
      await p.evaluate(() => { HubDB.client.rpc = async () => ({ data: [], error: null }); goTo('leaderboard'); });
      await p.waitForSelector('#leaderboard [data-hq-points]', { timeout: 8000 }).catch(() => {});
      await wait(p, 600);
      await shot(p, 'task5-lb-link-phone-' + theme + '.png');
      await p.addStyleTag({ content: '#leaderboard .lb-hero { display: block !important; }' }); await wait(p, 300);
      const r = await p.evaluate(() => {
        const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
        const lum = (c) => { const v = rgb(c).slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
        const bg = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor, a = rgb(c); if (a.length === 3 || a[3] > 0.9) return c; } return 'rgb(255,255,255)'; };
        return [...document.querySelectorAll('#leaderboard [data-hq-points]')].filter(a => a.getClientRects().length).map(a => {
          const fg = getComputedStyle(a).color, onHero = !!a.closest('.lb-hero');
          const b = onHero ? 'rgb(12,56,87)' : bg(a);   // the hero's gradient: its lightest stop is about #0F4C76, test on a mid blue
          const l1 = lum(fg), l2 = lum(b), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          return { onHero, fg, b, ratio: Math.round(ratio * 100) / 100 };
        });
      });
      check(r.length >= 2, theme + ': links ' + JSON.stringify(r));
      r.forEach(x => check(x.ratio >= 4.5 && (!x.onHero || x.fg === 'rgb(255, 255, 255)'), theme + ': low contrast ' + JSON.stringify(x)));
      await shot(p, 'task5-lb-link-hero-' + theme + '.png');
      check(!s.errors.length, theme + ': errors ' + s.errors.join('|')); await s.close();
    }
  },
  // Every role can open it (the TV's QR code is for everyone), and the QR link's #points is a known route.
  async roles(browser) {
    for (const role of ['admin', 'manager', 'field', 'sales']) {
      const s = await open(browser, { role, viewport: VP.phone });
      const i = await info(s.page);
      check(i.active, role + ': #points blocked');
      check(!s.errors.length, role + ': errors ' + s.errors.join('|')); await s.close();
    }
  },
  async shots(browser) {
    for (const [name, vp, theme] of [['phone', VP.phone], ['duo', VP.duo], ['duo-open', VP.duoOpen], ['ipad', VP.ipad], ['desktop', VP.desktop], ['phone-dark', VP.phone, 'dark'], ['desktop-dark', VP.desktop, 'dark']]) {
      const s = await open(browser, { viewport: vp, theme });
      const i = await info(s.page);
      check(i.noHScroll, name + ': horizontal scroll');
      check(i.cards.length === 6, name + ': cards ' + i.cards.length);
      await shot(s.page, 'task5-' + name + '.png');
      check(!s.errors.length, name + ': errors ' + s.errors.join('|')); await s.close();
    }
  }
};

(async () => {
  const want = (process.argv[2] || 'all').split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want[0] !== 'all' && want.indexOf(name) < 0) continue;
    try { await fn(browser); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
