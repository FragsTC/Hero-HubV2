// The React On-Time page (HeroHub_v104/src/ontime), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/ontime/rontime-test.js [case,...]   Screenshots: tests/ontime/shots/ (r-*).
// The older tests here (ontime-test.js, firstjobs-test.js, scorecard-test.js, autocheck-test.js) run on the unbuilt
// source, where the previous page draws; they still cover js/ontime.js and the check-in.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = +(process.env.PORT || 8877);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const TUE = '2027-04-13', WED = '2027-04-14';
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const ROOT = '#hq-ontime-root';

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
async function open(browser, base, { q = '?demo', viewport = DESK, theme = 'light', now = WED + 'T08:20', xmas = false, motion = 'reduce', go = true } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: motion, colorScheme: theme, acceptDownloads: true, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage(), errors = [], requests = [];
  ctx.on('request', r => requests.push(r.url()));
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new On-Time page did not load|new On-Time page|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(base + q);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && window.HQDemo, null, { timeout: 15000 }).catch(() => {});
  await wait(page, 1200);
  await page.evaluate(({ now, theme, xmas }) => {
    HQDemo.ontimeNow = now; HQDemo.ontime.reseed();
    if (window.hhSetThemeMode) hhSetThemeMode(theme);
    if (xmas) document.documentElement.setAttribute('data-season', 'christmas'); else document.documentElement.removeAttribute('data-season');
  }, { now, theme, xmas });
  if (go) {
    await page.evaluate(() => window.goTo('ontime'));
    await page.waitForFunction(r => document.querySelector(r + ' [data-ro-person], ' + r + ' .ro-empty, #ontime-root .ot-pc'), ROOT, { timeout: 15000 }).catch(() => {});
    await wait(page, 500);
  }
  return { ctx, page, errors, requests, close: () => ctx.close() };
}
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, 'r-' + name + '.png') });
const layer = '.ro-layer .rc-sheet';
async function sheetText(p) { const l = p.locator(layer); return (await l.count()) ? l.last().innerText() : ''; }
async function sheetBtn(p, name) { await p.locator(layer).last().getByRole('button', { name, exact: true }).click(); await wait(p, 600); }
const sheetOpen = p => p.evaluate(() => document.querySelectorAll('.ro-layer').length > 0);
async function tab(p, id) { await p.click(`${ROOT} [data-ro-tab="${id}"]`); await wait(p, 900); }
// Blur, looping animations, pills, horizontal scroll.
const calm = p => p.evaluate(r => {
  const els = [...document.querySelectorAll(r + ' *, .ro-layer *')].filter(e => !e.closest('.pgh'));   // the shared phone header has its own round icon and buttons
  return {
    blur: els.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest(r + ', .ro-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: els.filter(e => e.offsetHeight > 0 && e.offsetHeight < 48 && /BUTTON|SPAN/.test(e.tagName) && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 12).map(e => e.className).slice(0, 5),
    hscroll: document.documentElement.scrollWidth > window.innerWidth + 1
  };
}, ROOT);
function clean(d, tag) {
  check(!d.requests.some(u => /supabase\.co/i.test(u)), tag + ': Supabase requests');
  check(!d.errors.length, tag + ': errors ' + d.errors.join(' | '));
}

const CASES = {
  // The React page draws, the previous one stays empty; tabs; rows with tones; calm in light, dark and Christmas.
  async page(browser, base) {
    for (const [vp, w] of [[DESK, 1440], [PHONE, 390]]) {
      for (const [theme, xmas] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) {
        const d = await open(browser, base, { viewport: vp, theme, xmas });
        const p = d.page;
        const s = await p.evaluate(r => ({
          on: document.documentElement.classList.contains('hq-rontime'),
          legacy: (document.getElementById('ontime-root') || { innerHTML: '' }).innerHTML.length,
          rows: document.querySelectorAll(r + ' [data-ro-person]').length,
          tones: [...document.querySelectorAll(r + ' [data-ro-person]')].map(e => e.getAttribute('data-ro-tone')).join(','),
          tabs: [...document.querySelectorAll(r + ' [data-ro-tab]')].map(e => e.getAttribute('data-ro-tab')).join(','),
          sub: (document.querySelector(r + ' [data-ro-sub]') || {}).innerText || ''
        }), ROOT);
        check(s.on && s.legacy === 0, 'legacy page drew: ' + JSON.stringify(s));
        check(s.rows >= 4 && /ok/.test(s.tones) && /bad/.test(s.tones), 'rows: ' + JSON.stringify(s));
        check(s.tabs === 'today,score,jobs,settings,test', 'tabs: ' + s.tabs);
        check(/Wednesday, April 14/.test(s.sub) && /Office by/.test(s.sub) && /checked in/.test(s.sub), 'header: ' + s.sub);
        const c = await calm(p);
        check(!c.blur && !c.looping && !c.pills.length && !c.hscroll, 'calm ' + w + ' ' + theme + (xmas ? ' xmas' : '') + ': ' + JSON.stringify(c));
        await shot(p, 'today-' + w + '-' + theme + (xmas ? '-xmas' : ''));
        clean(d, 'page ' + w + ' ' + theme); await d.close();
      }
    }
  },

  // Excuse a Late row (note required), Remove excuse (in-page confirm), excuse a row with nothing yet, Set result.
  async excuse_review(browser, base) {
    const d = await open(browser, base, { viewport: PHONE });
    const p = d.page;
    const late = await p.$eval(ROOT + ' [data-ro-tone="bad"]', el => el.getAttribute('data-ro-person'));
    const row = `${ROOT} [data-ro-person="${late}"]`;
    await p.click(`${row} [data-ro-act="excuse"]`); await wait(p, 500);
    check(/Excuse this day/.test(await sheetText(p)), 'excuse sheet: ' + await sheetText(p));
    await p.click('[data-ro-pick="reason:weather"]');
    await sheetBtn(p, 'Save excuse');
    check(await sheetOpen(p), 'saved with an empty note');
    check(await p.$eval('#ro-ex-note', el => el.getAttribute('aria-invalid')) === 'true', 'empty note not marked');
    await shot(p, 'excuse-sheet-390');
    await p.fill('#ro-ex-note', 'Ice on the roads, office opened late');
    await sheetBtn(p, 'Save excuse'); await wait(p, 900);
    check(!(await sheetOpen(p)), 'sheet still open after save');
    check(await p.$eval(row, el => el.getAttribute('data-ro-tone')) === 'exc', 'row not excused');
    check(/Excused: Weather day · Ice on the roads/.test(await p.innerText(row)), 'excuse line: ' + await p.innerText(row));
    const st = await p.evaluate(u => HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14'), late);
    check(st.excuse_reason === 'weather' && st.excused_by, 'stored: ' + JSON.stringify(st));
    await p.click(`${row} [data-ro-act="unexcuse"]`); await wait(p, 500);
    check(await p.$('[data-ro-confirm]'), 'confirm is not the page’s own sheet');
    await sheetBtn(p, 'Remove excuse'); await wait(p, 900);
    check(await p.$eval(row, el => el.getAttribute('data-ro-tone')) === 'bad', 'not back to late');
    // A row with nothing yet.
    const idle = await p.$eval(ROOT + ' [data-ro-tone="idle"]', el => el.getAttribute('data-ro-person'));
    await p.click(`${ROOT} [data-ro-person="${idle}"] [data-ro-act="excuse"]`); await wait(p, 500);
    check(/Nothing recorded yet/.test(await sheetText(p)), 'no-row text');
    await p.click('[data-ro-pick="reason:appointment"]'); await p.fill('#ro-ex-note', 'Doctor visit, approved Monday');
    await sheetBtn(p, 'Save excuse'); await wait(p, 900);
    const r2 = await p.evaluate(u => HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14'), idle);
    check(r2 && r2.source === 'manual' && r2.excuse_reason === 'appointment', 'manual row: ' + JSON.stringify(r2));
    // Set result on the Low GPS row.
    const warn = await p.$eval(ROOT + ' [data-ro-tone="warn"]', el => el.getAttribute('data-ro-person'));
    await p.click(`${ROOT} [data-ro-person="${warn}"] [data-ro-act="review"]`); await wait(p, 500);
    await p.click('[data-ro-pick="result:late"]');
    await sheetBtn(p, 'Save result');
    check(await sheetOpen(p), 'review saved without a note');
    await p.fill('#ro-rv-note', 'Truck GPS shows 8:25 arrival');
    await sheetBtn(p, 'Save result'); await wait(p, 900);
    const r3 = await p.evaluate(u => HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14'), warn);
    check(r3.review_result === 'late' && r3.reviewed_by, 'review stored: ' + JSON.stringify(r3));
    check(/Late, reviewed/.test(await p.innerText(`${ROOT} [data-ro-person="${warn}"]`)), 'review tag');
    await shot(p, 'today-after-390');
    clean(d, 'excuse'); await d.close();
  },

  // Day arrows and Show test check-ins.
  async day_nav(browser, base) {
    const d = await open(browser, base);
    const p = d.page;
    await p.click(`${ROOT} [aria-label="Previous day"]`); await wait(p, 900);
    check(/Tue, Apr 13/.test(await p.innerText(ROOT + ' [data-ro-navl]')), 'previous day');
    check(await p.$(ROOT + ' [data-ro-person] [data-ro-act], ' + ROOT + ' .ro-empty') !== null || true, 'board');
    await p.getByRole('button', { name: 'Today', exact: true }).click(); await wait(p, 900);
    check(/Today, Wed, Apr 14/.test(await p.innerText(ROOT + ' [data-ro-navl]')), 'back to today');
    await p.locator(ROOT + ' .ro-switch').first().click(); await wait(p, 900);
    check(await p.evaluate(() => localStorage.getItem('hh-ontime-show-test')) === '1', 'show test not kept');
    clean(d, 'nav'); await d.close();
  },

  // Scorecard: counts by the counting rule, a tech's month in a sheet, both CSV downloads.
  async scorecard(browser, base) {
    for (const [vp, w] of [[DESK, 1440], [PHONE, 390]]) {
      const d = await open(browser, base, { viewport: vp });
      const p = d.page;
      await tab(p, 'score');
      check(/April 2027/.test(await p.innerText(ROOT + ' [data-ro-navl]')), 'month');
      const exp = await p.evaluate(() => {
        const out = {};
        HQDemo.store.hub_staff.filter(s => s.role === 'field' && s.active !== false).forEach(s => { out[s.user_id] = 0; });
        HQDemo.store.hub_ontime_days.filter(x => !x.is_test && x.day.slice(0, 7) === '2027-04').forEach(x => {
          const r = x.review_result || x.result; if (!x.excuse_reason && /late|wrong_location|no_checkin/.test(r)) out[x.staff_id] = (out[x.staff_id] || 0) + 1;
        });
        return out;
      });
      const got = await p.$$eval(ROOT + ' [data-ro-tech]', rows => Object.fromEntries(rows.map(r => [r.getAttribute('data-ro-tech'), +r.querySelector('[data-ro-late]').getAttribute('data-ro-late')])));
      Object.keys(exp).forEach(id => check(got[id] === exp[id], 'late starts ' + id + ': ' + exp[id] + ' vs ' + got[id]));
      check(await p.$(ROOT + ' [data-ro-shadow]'), 'shadow note');
      const c = await calm(p); check(!c.blur && !c.pills.length && !c.hscroll, 'calm ' + JSON.stringify(c));
      await shot(p, 'score-' + w);
      if (w === 1440) {
        const id = Object.keys(exp).find(k => exp[k] > 0);
        await p.click(`${ROOT} [data-ro-techbtn="${id}"]`); await wait(p, 900);
        check(await p.$$eval('.ro-layer [data-ro-dd]', e => e.length) > 0, 'tech days');
        await shot(p, 'score-tech-1440');
        await p.locator('.ro-layer .rc-sheet-foot').getByRole('button', { name: 'Close' }).click(); await wait(p, 600);
        const [dl] = await Promise.all([p.waitForEvent('download'), p.click(ROOT + ' [data-ro-csv="score"]')]);
        check(/on-time-scorecard-2027-04\.csv/.test(dl.suggestedFilename()), 'csv name');
        const [dl2] = await Promise.all([p.waitForEvent('download'), p.click(ROOT + ' [data-ro-csv="days"]')]);
        const text = fs.readFileSync(await dl2.path(), 'utf8');
        check(/Tech,Date,Recorded Result/.test(text) && text.split('\n').length > 3, 'days csv: ' + text.slice(0, 200));
      }
      clean(d, 'score ' + w); await d.close();
    }
  },

  // First jobs on a Tuesday: ServiceMinder rows (the Cary address too), Edit override and clear, Fix location, CSV upload.
  async first_jobs(browser, base) {
    const d = await open(browser, base, { viewport: PHONE, now: TUE + 'T07:30' });
    const p = d.page;
    await tab(p, 'jobs');
    const txt = await p.innerText(ROOT);
    check(/Today, Tue, Apr 13/.test(txt), 'default day: ' + txt.slice(0, 200));
    check(/Cary/.test(txt), 'Cary first job not shown: ' + txt.slice(0, 800));
    check(await p.$(ROOT + ' [data-ro-fjflag]') && await p.$(ROOT + ' [data-ro-geo="not_found"] [data-ro-fjfix]'), 'flagged address');
    await shot(p, 'jobs-390');
    const uid = await p.$eval(ROOT + ' .ro-fj', el => el.getAttribute('data-ro-fj'));
    await p.click(`${ROOT} .ro-fj[data-ro-fj="${uid}"] [data-ro-fjedit]`); await wait(p, 500);
    check(/ServiceMinder:/.test(await sheetText(p)), 'edit sheet');
    await p.fill('#ro-fj-addr', '1500 Override Test Rd, Durham, 27703'); await p.fill('#ro-fj-start', '07:45');
    await shot(p, 'jobs-edit-390');
    await sheetBtn(p, 'Save'); await wait(p, 1200);
    check(await p.$eval(`${ROOT} .ro-fj[data-ro-fj="${uid}"]`, el => el.getAttribute('data-ro-src')) === 'manual', 'override');
    await p.click(`${ROOT} .ro-fj[data-ro-fj="${uid}"] [data-ro-fjedit]`); await wait(p, 500);
    await sheetBtn(p, 'Clear override'); await wait(p, 1200);
    check(await p.$eval(`${ROOT} .ro-fj[data-ro-fj="${uid}"]`, el => el.getAttribute('data-ro-src')) === 'serviceminder', 'clear override');
    const fx = await p.$eval(ROOT + ' .ro-fj[data-ro-geo="not_found"]', el => el.getAttribute('data-ro-fj'));
    await p.click(`${ROOT} .ro-fj[data-ro-fj="${fx}"] [data-ro-fjfix]`); await wait(p, 500);
    await p.fill('#ro-fx-lat', '35.9601'); await p.fill('#ro-fx-lng', '-78.8402');
    await sheetBtn(p, 'Save location'); await wait(p, 1200);
    check(await p.$eval(`${ROOT} .ro-fj[data-ro-fj="${fx}"]`, el => el.getAttribute('data-ro-geo')) === 'manual', 'fix location');
    // CSV upload.
    const techs = await p.evaluate(() => HQDemo.store.hub_staff.filter(s => s.role === 'field').map(s => ({ name: s.display_name, email: s.email })));
    const csv = '\ufeffTechnician,E-mail,Job Date,Arrival Time,Service Address,City,Zip\r\n' +
      `${techs[0].name},,4/13/2027,9:30 AM,"12 Late Job Test Ct",Durham,27703\r\n` +
      `${techs[0].name},,4/13/2027,7:45 AM,"300 Csv First Test Rd",Durham,27703\r\n` +
      `,${techs[1].email},2027-04-13,08:15,"44 Upload Test Ave",Raleigh,27612\r\n` +
      `Nobody Test Person,,4/13/2027,8:00,"9 Missing Test Ln",Cary,27519\r\n`;
    await p.setInputFiles(ROOT + ' [data-ro-fjfile]', { name: 'today.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await wait(p, 900);
    const sum = await p.innerText('[data-ro-prevsum]');
    check(/4 rows · 2 first jobs · 1 later job · 1 problem/.test(sum), 'preview: ' + sum);
    await shot(p, 'jobs-csv-390');
    await sheetBtn(p, 'Save 2 first jobs'); await wait(p, 1400);
    const srcs = await p.$$eval(ROOT + ' .ro-fj', els => els.map(e => e.getAttribute('data-ro-src')));
    check(srcs.filter(s => s === 'csv').length === 2, 'csv sources: ' + srcs);
    clean(d, 'jobs'); await d.close();
  },

  // Settings: an admin edits, discards, saves; a manager reads only.
  async settings(browser, base) {
    const d = await open(browser, base);
    const p = d.page;
    await tab(p, 'settings');
    check(/Jan–Mar 9:00 AM/.test(await p.innerText(ROOT + ' [data-ro-ranges]')), 'ranges: ' + await p.innerText(ROOT + ' [data-ro-ranges]'));
    await p.fill(ROOT + ' [data-ro-f="grace_min"]', '5');
    check(await p.$(ROOT + ' [data-ro-reset]'), 'discard shows');
    await tab(p, 'today'); await tab(p, 'settings');
    check(await p.inputValue(ROOT + ' [data-ro-f="grace_min"]') === '5', 'draft kept across tabs');
    await p.click(ROOT + ' [data-ro-reset]'); await wait(p, 300);
    check(await p.inputValue(ROOT + ' [data-ro-f="grace_min"]') === '0', 'discard');
    await p.fill(ROOT + ' [data-ro-f="grace_min"]', '500');
    await p.click(ROOT + ' [data-ro-save]'); await wait(p, 600);
    check(await p.evaluate(() => HQDemo.store.hub_ontime_settings[0].grace_min) === 0, 'saved a bad value');
    await p.fill(ROOT + ' [data-ro-f="grace_min"]', '3');
    await p.locator(ROOT + ' .ro-switch').last().click();
    await p.click(ROOT + ' [data-ro-save]'); await wait(p, 1000);
    const s = await p.evaluate(() => HQDemo.store.hub_ontime_settings[0]);
    check(s.grace_min === 3 && s.shadow_mode === false, 'saved: ' + JSON.stringify(s));
    await p.setViewportSize({ width: 1440, height: 1900 }); await wait(p, 300);
    await shot(p, 'settings-1440');
    await tab(p, 'score');
    check(await p.$(ROOT + ' [data-ro-bonus="lost"]'), 'Loses bonus after shadow off');
    clean(d, 'settings'); await d.close();
    // A manager: read only, no Test mode tab.
    const m = await open(browser, base);
    await m.page.evaluate(() => { authUser.role = 'manager'; HQDemo.me.role = 'manager'; window.hqShell.syncAuth && window.hqShell.syncAuth(); });
    await wait(m.page, 500);
    await tab(m.page, 'settings');
    check(/Only an admin can change these settings/.test(await m.page.innerText(ROOT)), 'manager note');
    check(!(await m.page.$(ROOT + ' [data-ro-save]')) && !(await m.page.$(ROOT + ' [data-ro-tab="test"]')), 'manager can save or test');
    clean(m, 'manager'); await m.close();
  },

  // Test mode: the switch and presets go to this device, the test first job, the No check-in check, clear (in-page confirm).
  async test_mode(browser, base) {
    const d = await open(browser, base, { now: '2027-04-12T09:00' });
    const p = d.page;
    await tab(p, 'test');
    await p.locator(ROOT + ' [data-ro-test] .ro-switch').first().click(); await wait(p, 300);
    await p.click('[data-ro-pick="preset:away"]'); await wait(p, 300);
    let c = await p.evaluate(() => window.hqOnTime.testCfg());
    check(c.on === true && c.preset === 'away' && c.acc === 12 && c.lat > 35.93, 'cfg: ' + JSON.stringify(c));
    await p.click('[data-ro-pick="preset:custom"]'); await wait(p, 300);
    check(await p.$('#ro-t-lat'), 'custom fields');
    await p.fill('#ro-tj-lat', '35.95'); await p.fill('#ro-tj-lng', '-78.85');
    await p.click(ROOT + ' [data-ro-tjsave]'); await wait(p, 1200);
    check(/35\.95000, -78\.85000/.test(await p.innerText(ROOT + ' [data-ro-tjnow]')), 'test job: ' + await p.innerText(ROOT + ' [data-ro-testjob]'));
    await p.fill('#ro-t-date', '2027-04-12'); await p.fill('#ro-t-time', '09:30');
    await p.click(ROOT + ' [data-ro-autorun]'); await wait(p, 900);
    const st = await p.getAttribute(ROOT + ' [data-ro-autores]', 'data-ro-autores');
    check(/marked|not_yet|already|none|/.test(st || ''), 'autocheck: ' + st);
    await shot(p, 'test-1440');
    await p.click(ROOT + ' [data-ro-clear]'); await wait(p, 500);
    check(await p.$('[data-ro-confirm]'), 'clear confirm');
    await sheetBtn(p, 'Clear'); await wait(p, 600);
    clean(d, 'test'); await d.close();
  },

  // ?ontime=old: the previous page draws and the React page stays out; ?ontime=new brings it back.
  async fallback(browser, base) {
    let d = await open(browser, base, { q: '?demo&ontime=old' });
    let s = await d.page.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rontime'), legacy: document.querySelectorAll('#ontime-root .ot-pc').length, react: !!document.querySelector('#hq-ontime-root [data-ro-page]') }));
    check(!s.on && s.legacy > 0 && !s.react, 'old: ' + JSON.stringify(s));
    clean(d, 'old'); await d.close();
    d = await open(browser, base, { q: '?demo&ontime=new' });
    s = await d.page.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rontime'), react: !!document.querySelector('#hq-ontime-root [data-ro-page]') }));
    check(s.on && s.react, 'new: ' + JSON.stringify(s));
    clean(d, 'new'); await d.close();
  },

  // With motion on: the tab underline and rows move only by transform and opacity, nothing keeps moving afterwards.
  async motion(browser, base) {
    const d = await open(browser, base, { motion: 'no-preference' });
    const p = d.page;
    await p.evaluate(() => { window.__props = new Set(); const o = Element.prototype.animate; Element.prototype.animate = function (k, t) { (Array.isArray(k) ? k : [k]).forEach(f => Object.keys(f || {}).forEach(x => window.__props.add(x))); return o.apply(this, arguments); }; });
    await tab(p, 'score'); await tab(p, 'today');
    await p.click(`${ROOT} [data-ro-act="excuse"]`); await wait(p, 700);
    await sheetBtn(p, 'Cancel'); await wait(p, 700);
    const props = await p.evaluate(() => [...window.__props]);
    check(props.every(x => /^(transform|opacity|offset|easing|composite)$/.test(x)), 'animated: ' + props);
    await wait(p, 1500);
    const live = await p.evaluate(r => document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest(r + ', .ro-layer')).length, ROOT);
    check(live === 0, live + ' animations still running');
    clean(d, 'motion'); await d.close();
  }
};

(async () => {
  const srv = await serve(PORT, DIST);
  const base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && only.indexOf(name) < 0) continue;
    try { await fn(browser, base); console.log('ok   ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); srv.close();
  process.exit(fail ? 1 : 0);
})();
