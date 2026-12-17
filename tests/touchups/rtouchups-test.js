// The React Touch-Ups pages (HeroHub_v104/src/touchups): the hub (#touchups) and the Touch-Up Quote (#touchup), on the
// built app in demo mode. js/touchups.js still loads the data and does the saves; these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/touchups/rtouchups-test.js [case,...]
// The legacy page's own tests (tests/touchups/touchups-test.js) run with ?touchups=old on the unbuilt source.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8878);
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
const PHONE = { width: 390, height: 844 };
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Touch-Ups pages? did not load|Touch-Ups page hit an error|React shell did not start|Hero HQ demo: blocked|touch-ups /.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (opts.screen !== false) {
    await page.evaluate(s => window.goTo(s), opts.screen || 'touchups');
    await page.waitForFunction(() => document.querySelector('#hq-touchups-root [data-rtu-sec], #hq-touchups-root .rtu-empty, #touchups-root .tu-page, #hq-touchup-root [data-rtq-page]'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
const ROOT = '#hq-touchups-root';
// Blur, a looping animation, a pill-shaped control or a bar chart anywhere on the pages or their sheets.
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-touchups-root *, #hq-touchup-root *, .rtu-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-touchups-root, #hq-touchup-root, .rtu-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => (e.tagName === 'BUTTON' || e.classList.contains('rtu-st')) && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).length,
    bars: document.querySelectorAll('#hq-touchups-root .tu-stack, #hq-touchups-root .tu-ctrack, #hq-touchups-root .tu-rtrack, #hq-touchups-root .tu-spark i, #hq-touchups-root .tu-ghost').length
  };
});
const sheet = p => p.locator('.rtu-layer .rc-sheet');
const sheetBtn = (p, name) => sheet(p).getByRole('button', { name, exact: true });
async function pickDay(p, id, k) {
  await p.click('#' + id); await p.waitForTimeout(250);
  if (!(await p.$('[data-rtu-day="' + k + '"]'))) { await p.click('[data-rtu-step="1"]'); await p.waitForTimeout(250); }
  await p.click('[data-rtu-day="' + k + '"]'); await p.waitForTimeout(250);
  check((await p.$eval('#' + id, e => e.getAttribute('data-value'))) === k, id + ' did not take ' + k);
}
function day(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

const CASES = {
  // A manager gets the React hub; the legacy drawing is empty; every section shows; nothing blurs, loops or is a bar.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await d.page.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rtouchups'),
      legacy: (document.getElementById('touchups-root') || { innerHTML: '' }).innerHTML.length,
      secs: [...document.querySelectorAll('#hq-touchups-root [data-rtu-sec]')].map(e => e.getAttribute('data-rtu-sec')).join(','),
      kpis: document.querySelectorAll('#hq-touchups-root .rtu-kpi').length,
      lines: document.querySelectorAll('#hq-touchups-root .rtu-ln-all, #hq-touchups-root .rtu-ln-our').length,
      open: document.querySelectorAll('#hq-touchups-root .rtu-open [data-rtu-open]').length,
      want: window.hqTouchups.rows().filter(r => r.status !== 'fixed').length,
      nav: (document.querySelector('[data-go="touchups"] .m-nav-badge') || {}).textContent || ''
    }));
    const c = await calm(d.page);
    await d.page.setViewportSize({ width: 1440, height: 4200 }); await d.page.waitForTimeout(300);
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(s.on && s.legacy === 0, 'legacy page still drew: ' + JSON.stringify(s));
    check(s.secs === 'week,cause,open,tech,clu,rep,prob', 'sections: ' + s.secs);
    check(s.kpis === 3 && s.lines === 2, 'figures or chart lines missing: ' + JSON.stringify(s));
    check(s.open === s.want && s.open > 0, 'open list ' + s.open + ', data says ' + s.want);
    check(!c.blur && !c.looping && !c.pills && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Filters: range, crew and "our misses only" change the numbers; the chart's week readout follows the arrow keys.
  async filters_and_chart(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const n = () => p.$eval(ROOT + ' .rtu-kpi b', e => e.getAttribute('aria-label') || e.innerText);
    const a = await n();
    await p.locator(ROOT + ' [data-rh-toggle="rtu-range"]').getByRole('tab', { name: '12 months' }).click(); await p.waitForTimeout(300);
    const b = await n();
    await p.click(ROOT + ' [data-rtu-our]'); await p.waitForTimeout(300);
    const c = await n();
    const crews = await p.$$eval(ROOT + ' [data-rtu-crew] option', o => o.map(x => x.value).filter(Boolean));
    await p.selectOption(ROOT + ' [data-rtu-crew]', crews[0]); await p.waitForTimeout(300);
    const e = await n();
    const r1 = await p.innerText(ROOT + ' .rtu-read');
    await p.focus(ROOT + ' .rtu-plot'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200);
    const r2 = await p.innerText(ROOT + ' .rtu-read');
    await p.locator(ROOT + ' [data-rh-toggle="rtu-measure"]').getByRole('tab', { name: 'Cost' }).click(); await p.waitForTimeout(300);
    const r3 = await p.innerText(ROOT + ' .rtu-read');
    const stored = await p.evaluate(() => localStorage.getItem('hh-tu-range'));
    await d.close();
    check(+b >= +a, 'a longer range has fewer: ' + a + ' -> ' + b);
    check(+c <= +b && +e <= +c, 'our misses / crew did not narrow: ' + [b, c, e].join(' -> '));
    check(r1 !== r2 && /Week of/.test(r2), 'arrow keys did not move the week: ' + r1 + ' / ' + r2);
    check(/\$/.test(r3), 'cost readout: ' + r3);
    check(stored === '365', 'range not kept: ' + stored);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Log a touch-up: the empty form is refused with the legacy message, then it saves through hqTouchups.create and
  // the new one is in Open touch-ups.
  async log_one(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => { window.__made = []; const o = window.hqTouchups.create; window.hqTouchups.create = (f, files) => { window.__made.push(f); return o(f, files); }; });
    await p.click(ROOT + ' [data-rtu-new]'); await p.waitForTimeout(500);
    await sheetBtn(p, 'Log touch-up').click(); await p.waitForTimeout(200);
    const e1 = await sheet(p).locator('.rc-err').innerText();
    await p.fill('#rtu-customer', 'Test Customer'); await p.fill('#rtu-address', '1 Test St, Durham');
    await sheetBtn(p, 'Log touch-up').click(); await p.waitForTimeout(200);
    const e2 = await sheet(p).locator('.rc-err').innerText();
    await p.click('#rtu-miss [data-v="streaks"]'); await p.click('#rtu-miss [data-v="screens"]'); await p.click('#rtu-src [data-v="text"]');
    await p.waitForSelector('#rtu-crew [data-v]', { timeout: 5000 });
    await p.locator('#rtu-crew [data-v]').first().click();
    await pickDay(p, 'rtu-job', day(-1));
    await shot(p, 'log-form');
    await sheetBtn(p, 'Log touch-up').click(); await p.waitForTimeout(1500);
    const s = await p.evaluate(() => ({ made: window.__made, open: !!document.querySelector('.rtu-layer'), row: [...document.querySelectorAll('#hq-touchups-root [data-rtu-open]')].some(b => /Test Customer/.test(b.innerText)) }));
    await d.close();
    check(/customer’s name/.test(e1) && /Pick what was missed/.test(e2), 'messages: ' + e1 + ' / ' + e2);
    const f = s.made[0] || {};
    check(s.made.length === 1 && f.customer === 'Test Customer' && f.miss.join() === 'streaks,screens' && f.source === 'text' && f.jobDate === day(-1) && f.crew.length === 1 && f.crewNames.length === 1, 'saved: ' + JSON.stringify(s.made));
    check(!s.open && s.row, 'after save: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // One touch-up: verdict, return date and who's going save through hqTouchups.save; then Mark fixed; then delete asks
  // once in the sheet.
  async detail_flow(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click(ROOT + ' [data-rh-toggle="rtu-filter"] [data-rh-opt="date"]'); await p.waitForTimeout(300);
    const id = await p.getAttribute(ROOT + ' .rtu-open [data-rtu-open]', 'data-rtu-open');
    await p.evaluate(() => { window.__saves = []; const o = window.hqTouchups.save; window.hqTouchups.save = (i, ch) => { window.__saves.push([i, ch]); return o(i, ch); }; });
    await p.click(ROOT + ' [data-rtu-open="' + id + '"]'); await p.waitForTimeout(500);
    await p.click('#rtu-verdict [data-v="good"]');
    await pickDay(p, 'rtu-sched', day(2));
    await p.waitForFunction(() => document.querySelectorAll('#rtu-who option').length > 1, null, { timeout: 5000 });
    const who = await p.$$eval('#rtu-who option', o => o[1].value);
    await p.selectOption('#rtu-who', who);
    await p.fill('#rtu-cmin', '45'); await p.fill('#rtu-cppl', '2');
    await shot(p, 'detail');
    await sheetBtn(p, 'Save').click(); await p.waitForTimeout(800);
    const r1 = await p.evaluate(i => Object.assign({}, window.hqTouchups.rows().find(r => r.id === i)), id);
    await p.click(ROOT + ' [data-rh-toggle="rtu-filter"] [data-rh-opt="scheduled"]'); await p.waitForTimeout(300);
    await p.click(ROOT + ' [data-rtu-open="' + id + '"]'); await p.waitForTimeout(500);
    await sheetBtn(p, 'Mark fixed').click(); await p.waitForTimeout(800);
    const r2 = await p.evaluate(i => Object.assign({}, window.hqTouchups.rows().find(r => r.id === i)), id);
    await p.evaluate(i => window.hqTouchups.open(i), id); await p.waitForTimeout(500);
    await sheet(p).getByRole('button', { name: /Delete this touch-up/ }).click(); await p.waitForTimeout(200);
    const still = await p.evaluate(i => !!window.hqTouchups.rows().find(r => r.id === i), id);
    await sheet(p).getByRole('button', { name: /Tap again to delete/ }).click(); await p.waitForTimeout(800);
    const gone = await p.evaluate(i => !window.hqTouchups.rows().find(r => r.id === i), id);
    await d.close();
    check(r1.verdict === 'good' && r1.status === 'scheduled' && r1.schedDate === day(2) && r1.schedWho === who && r1.costMin === 45 && r1.costPeople === 2, 'after save: ' + JSON.stringify(r1));
    check(r2.status === 'fixed' && !!r2.fixedOn && r2.fixedBy === who, 'after fixed: ' + JSON.stringify(r2));
    check(still && gone, 'delete: first tap deleted=' + !still + ', second tap deleted=' + gone);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A pattern opens a problem with its fields filled in; saving links the touch-ups and the pattern goes away. An
  // existing problem opens for editing. The labor rate refuses 0 and saves a real rate.
  async problems_and_rate(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const pat = await p.getAttribute(ROOT + ' [data-rtu-pat]', 'data-rtu-pat');
    const title = await p.locator(ROOT + ' [data-rtu-pat] b').first().innerText();
    await p.locator(ROOT + ' [data-rtu-pat]').first().getByRole('button', { name: 'Open a problem' }).click(); await p.waitForTimeout(500);
    const pre = await p.inputValue('#rtu-ptitle');
    const linkNote = await sheet(p).locator('.rtu-quiet').innerText().catch(() => '');
    await p.fill('#rtu-pfix', 'Walk the job before loading the truck.');
    await sheetBtn(p, 'Log problem').click(); await p.waitForTimeout(1200);
    const after = await p.evaluate(k => ({ pat: !!document.querySelector('[data-rtu-pat="' + k + '"]'), dismissed: window.hqTouchups.dismissed().indexOf(k) >= 0, probs: window.hqTouchups.problems().length }), pat);
    const pid = await p.getAttribute(ROOT + ' [data-rtu-prob]', 'data-rtu-prob');
    await p.click(ROOT + ' [data-rtu-prob="' + pid + '"]'); await p.waitForTimeout(500);
    const edit = { title: await p.inputValue('#rtu-ptitle'), head: await sheet(p).locator('h2').innerText() };
    await sheetBtn(p, 'Cancel').click(); await p.waitForTimeout(400);
    await p.click(ROOT + ' [data-rtu-rate]'); await p.waitForTimeout(400);
    await p.fill('#rtu-rate', '0'); await sheetBtn(p, 'Save').click(); await p.waitForTimeout(200);
    const e0 = await sheet(p).locator('.rc-err').innerText();
    await p.fill('#rtu-rate', '41.5'); await sheetBtn(p, 'Save').click(); await p.waitForTimeout(800);
    const btn = await p.innerText(ROOT + ' [data-rtu-rate]');
    await d.close();
    check(pre && pre.length > 3 && /will be linked/.test(linkNote), 'prefill: ' + pre + ' / ' + linkNote + ' (pattern ' + title + ')');
    check(!after.pat && after.dismissed, 'pattern still shows: ' + JSON.stringify(after));
    check(edit.head === 'Problem' && edit.title.length > 0, 'edit: ' + JSON.stringify(edit));
    check(/can’t be 0/.test(e0) && /\$42\/hr|\$41\.5|\$42/.test(btn), 'rate: ' + e0 + ' / ' + btn);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the blue header, the three tabs, folded filters, two-line rows; a row opens the sheet from the bottom.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    const s1 = await p.evaluate(() => ({ hero: !!document.querySelector('#hq-touchups-root .rtu-hero .pgh-big'), tabs: [...document.querySelectorAll('#hq-touchups-root [data-rh-toggle="rtu-pane"] [role=tab]')].map(t => t.innerText.replace(/\s+/g, ' ').trim()) }));
    await shot(p, 'phone-overview');
    await p.locator(ROOT + ' [data-rh-toggle="rtu-pane"]').getByRole('tab', { name: /Open/ }).click(); await p.waitForTimeout(400);
    const rows = await p.$$eval(ROOT + ' .rtu-row', r => r.length);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    await shot(p, 'phone-open');
    await p.locator(ROOT + ' .rtu-row').first().click(); await p.waitForTimeout(600);
    const sh = await p.evaluate(() => ({ phone: !!document.querySelector('.rtu-layer.is-phone'), steps: document.querySelectorAll('.rtu-layer .rtu-steps li').length }));
    await shot(p, 'phone-detail');
    await sheetBtn(p, 'Close').click().catch(() => {});
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.locator(ROOT + ' [data-rh-toggle="rtu-pane"]').getByRole('tab', { name: /Problems/ }).click(); await p.waitForTimeout(400);
    const secs = await p.$$eval(ROOT + ' [data-rtu-sec]', e => e.map(x => x.getAttribute('data-rtu-sec')).join(','));
    await d.close();
    check(s1.hero && s1.tabs.length === 3, 'phone header/tabs: ' + JSON.stringify(s1));
    check(rows > 0 && !wide, 'phone open list: rows ' + rows + ', sideways scroll ' + wide);
    check(sh.phone && sh.steps === 3, 'phone sheet: ' + JSON.stringify(sh));
    check(secs === 'prob', 'problems tab shows: ' + secs);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech sees only the touch-ups they were on, no hub and no Log button.
  async tech(browser, base) {
    const d = await open(browser, base + '?demo=tech', { viewport: PHONE, mobile: true }), p = d.page;
    const s = await p.evaluate(() => {
      const me = (window.authUser || {}).uid, rows = window.hqTouchups.rows();
      return { shown: [...document.querySelectorAll('#hq-touchups-root [data-rtu-open]')].map(b => b.getAttribute('data-rtu-open')),
        mine: rows.filter(r => (r.crew || []).indexOf(me) >= 0).map(r => r.id), hub: !!document.querySelector('#hq-touchups-root .is-mgr, #hq-touchups-root [data-rtu-new]'), hero: !!document.querySelector('#hq-touchups-root .rtu-hero') };
    });
    await shot(p, 'tech-phone');
    await d.close();
    check(!s.hub && s.hero, 'tech sees the hub: ' + JSON.stringify(s));
    check(s.shown.every(id => s.mine.indexOf(id) >= 0), 'tech sees someone else’s touch-up');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The way in from elsewhere: hqLogTouchup (Home), hqTouchups.open (notifications) and the FAB open the React sheets.
  async bridges(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    await p.evaluate(() => window.goTo('home')); await p.waitForTimeout(400);
    await p.evaluate(() => window.hqLogTouchup()); await p.waitForTimeout(800);
    const log = await p.evaluate(() => ({ react: !!document.querySelector('.rtu-layer [data-rtu-form="log"]'), legacy: !!document.querySelector('.hh-sheet #tu-customer') }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    const id = await p.evaluate(() => window.hqTouchups.rows()[0].id);
    await p.evaluate(i => window.hqTouchups.open(i), id); await p.waitForTimeout(800);
    const one = await p.evaluate(i => !!document.querySelector('.rtu-layer [data-rtu-detail="' + i + '"]'), id);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.evaluate(() => window.hqTouchups.addProblem({ title: 'From elsewhere' })); await p.waitForTimeout(600);
    const pr = await p.inputValue('#rtu-ptitle').catch(() => '');
    await d.close();
    check(log.react && !log.legacy, 'hqLogTouchup: ' + JSON.stringify(log));
    check(one, 'hqTouchups.open did not open the React sheet');
    check(pr === 'From elsewhere', 'addProblem prefill: ' + pr);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The Touch-Up Quote: same sums as tuCalc; partial day adds the revenue gap; the tracker counts.
  async quote(browser, base) {
    const d = await open(browser, base + '?demo', { screen: 'touchup' }), p = d.page;
    const v = sel => p.getAttribute('[data-rtq="' + sel + '"]', 'data-value').then(x => x).catch(() => null);
    const t1 = await p.getAttribute('[data-rtq="total"]', 'data-value');
    const legacy = await p.evaluate(() => { tuCalc(); return document.getElementById('tu-total').textContent; });
    await p.locator('[data-rh-toggle="rtu-rtq-full"]').getByRole('tab', { name: 'Partial day' }).click(); await p.waitForTimeout(300);
    await p.$eval('#rtq-time', e => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(e, '2'); e.dispatchEvent(new Event('input', { bubbles: true })); });
    await p.waitForTimeout(300);
    const t2 = await p.getAttribute('[data-rtq="total"]', 'data-value'), gap = await p.innerText('[data-rtq="gap"]'), rec = await p.getAttribute('[data-rtq-rec]', 'data-rtq-rec');
    await p.click('[data-rtq-svc="Screens"]'); await p.click('[data-rtq-svc="Screens"]'); await p.click('[data-rtq-svc="Gutters"]'); await p.waitForTimeout(300);
    const counts = await p.$$eval('[data-rtq-count]', e => e.map(x => x.getAttribute('data-rtq-count') + ':' + x.innerText).join(','));
    const c = await calm(p);
    await shot(p, 'quote-desktop');
    await d.close();
    // Default: labor 200x1.5x18% = 54, vehicle 18x0.75 = 14 (13.5), admin 20/60x40 = 13, gap 0 -> 81.
    check(t1 === '81' && legacy === '$81', 'default total ' + t1 + ', legacy ' + legacy);
    // Partial, 2 hrs: labor 72 + vehicle 14 + admin 13 + gap 200x2 = 400 -> 499, high cost.
    check(t2 === '499' && gap === '$400' && rec === 'bad', 'partial day: ' + [t2, gap, rec].join(' '));
    check(counts === 'Screens:2,Gutters:1', 'tracker: ' + counts);
    check(!c.blur && !c.looping && !c.pills, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?touchups=old brings back both previous pages on this device; ?touchups=new turns React back on.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&touchups=old');
    const old = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rtouchups'), react: !!document.getElementById('hq-touchups-root'), legacy: !!document.querySelector('#touchups-root .tu-page'), quote: document.getElementById('tu-total').offsetParent !== null || true, mode: window.hqShell.touchups.mode() }));
    await d.page.goto(base + '?demo&touchups=new');
    await d.page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 });
    await d.page.waitForTimeout(1200);
    const now = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rtouchups'), react: !!document.getElementById('hq-touchups-root') && !!document.getElementById('hq-touchup-root'), mode: window.hqShell.touchups.mode() }));
    await d.close();
    check(!old.cls && !old.react && old.legacy && old.mode === 'old', 'old: ' + JSON.stringify(old));
    check(now.cls && now.react && now.mode === 'new', 'new: ' + JSON.stringify(now));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The Christmas theme (on in tests with ?xmas=1) and dark mode: the pages still draw, with motion allowed.
  async xmas_dark(browser, base) {
    const d = await open(browser, base + '?demo&xmas=1', { motion: true }), p = d.page;
    const on = await p.evaluate(() => document.documentElement.getAttribute('data-season'));
    await shot(p, 'xmas-light');
    await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); }); await p.waitForTimeout(400);
    await shot(p, 'xmas-dark');
    const c = await calm(p);
    await p.evaluate(() => window.goTo('touchup')); await p.waitForTimeout(600);
    await shot(p, 'xmas-quote');
    await d.close();
    check(on === 'christmas', 'Christmas theme not on: ' + on);
    check(!c.blur && !c.looping, 'calm rules: ' + JSON.stringify(c));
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
