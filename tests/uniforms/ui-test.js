// Uniforms UI tests. Run from the repo root:  node tests/uniforms/ui-test.js <case>   (or "all")
// Needs the app served at BASE (default http://127.0.0.1:8791/, i.e. python3 -m http.server 8791 in HeroHub_v104).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8791/';

// Opens a page signed in as a stubbed user with the data layer faked. Returns { page, errors, close }.
async function signedInPage(browser, { role = 'field', viewport = { width: 1366, height: 900 } } = {}) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(BASE + '?t=' + Date.now());
  await page.waitForTimeout(600);
  await page.evaluate((role) => {
    HubDB.getMap = async () => ({}); HubDB.list = async () => []; HubDB.subscribe = () => () => {};
    HubDB.staffDirectory = async () => []; HubDB.staff = async () => [];
    HubDB.put = async (t, id, d) => d;
    const o = { select() { return o; }, in() { return o; }, eq() { return o; }, order() { return o; }, limit() { return o; }, like() { return o; }, gte() { return o; },
      maybeSingle: async () => ({ data: null }), then(r) { r({ data: [], error: null }); } };
    HubDB.client.from = () => o;
    HubDB.client.rpc = async () => ({ data: null, error: null });
    window.authUser = { uid: 'u1', username: 'Test User', role };
    document.body.classList.add('hub-authenticated');
    const l = document.getElementById('login'); if (l) l.style.display = 'none';
    try { hhAfterSignIn(); } catch (e) {}
  }, role);
  await page.waitForTimeout(1200);
  return { page, errors, close: () => page.close() };
}

function check(cond, msg) { if (!cond) throw new Error(msg); }

const CASES = {
  // Sidebar has a Uniforms button; clicking it activates #uniforms with both mount points.
  async nav(browser) {
    const s = await signedInPage(browser, { role: 'field' });
    const { page } = s;
    const btn = await page.$('[data-go="uniforms"]');
    check(btn, 'no [data-go=uniforms]');
    check(/Uniforms/.test(await btn.innerText()), 'sidebar button text is not "Uniforms"');
    await btn.click();
    await page.waitForTimeout(400);
    check(await page.evaluate(() => document.getElementById('uniforms').classList.contains('active')), '#uniforms is not the active screen');
    check(await page.$('#uniforms #uni-root'), 'no #uni-root');
    check(await page.$('#uniforms #uni-admin-root'), 'no #uni-admin-root');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
  // A tapped uniform notification (service-worker HERO_HUB_OPEN message with url #uniforms) opens the Uniforms screen.
  async notify_route(browser) {
    const s = await signedInPage(browser, { role: 'field' });
    await s.page.evaluate(() => {
      goTo('home');
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'HERO_HUB_OPEN', url: '#uniforms' } }));
    });
    await s.page.waitForTimeout(500);
    check(await s.page.evaluate(() => document.getElementById('uniforms').classList.contains('active')), '#uniforms did not open from a #uniforms notification url');
    check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
    await s.close();
  },
};

(async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : [want];
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    if (!CASES[n]) { console.log('FAIL ' + n + ': unknown case'); failed++; continue; }
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
