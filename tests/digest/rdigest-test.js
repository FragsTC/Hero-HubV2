// The React Weekly summary (HeroHub_v104/src/digest) on the built app in demo mode, with the database faked.
// js/digest.js still loads the week and does the saves (window.hqDigest); these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/digest/rdigest-test.js [case,...]
const path = require('path'), fs = require('fs');
const { check, open, calm, run } = require('../rpages/harness.js');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, 'r-' + n + '.png') });
function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function monday(off) { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off); return key(d); }
const add = (k, n) => { const p = k.split('-').map(Number); return key(new Date(p[0], p[1] - 1, p[2] + n, 12)); };
const WS = monday(-7), NS = monday(0);
const DIGEST = {
  week_start: WS, week_end: add(WS, 6), next_start: NS, next_end: add(NS, 6),
  upsells: { approved: 9, amount: 1240, pending: 2 },
  inspections: { done: 4, needed: 5, failed: 1, trucks: [
    { truck: 'Truck 1', status: 'passed', date: WS, by: 'James Schott', history: ['passed', 'passed', 'failed', 'passed', 'passed', 'passed', 'passed', 'passed'] },
    { truck: 'Truck 2', status: 'late', date: add(WS, 2), by: 'Dana Ortiz', history: ['passed', 'passed', 'passed', 'late', 'passed', 'passed', 'missed', 'passed'] },
    { truck: 'Truck 5', status: 'missed', date: null, by: null, history: ['idle', 'idle', 'passed', 'missed', 'passed', 'passed', 'late', 'passed'] }
  ] },
  repairs: { open: 2 }, washers: { overdue: 1, due_soon: 1, unset: 1 },
  time_off: [{ name: 'Dana Ortiz', dates: [add(NS, 1), add(NS, 2)] }, { name: 'Marcus Lee', dates: [add(NS, 4)] }],
  tools: { list: [{ tag: 'P-30', asset: 'Water-fed pole, 30 ft', employee: 'Sam Cole', since: add(NS, -9) }] }
};
const PW = [
  { truck: 'Truck 1', meter: 1284, interval: 50, serviced_on: '2026-10-28', serviced_meter: 1240, since: 44, has_service: true },
  { truck: 'Truck 3', meter: 1519, interval: 60, serviced_on: '2026-10-21', serviced_meter: 1456, since: 63, has_service: true },
  { truck: 'Truck 4', meter: 406, interval: null, serviced_on: null, serviced_meter: null, since: 406, has_service: false }
];
const UPS = [
  { data: { status: 'approved', date: add(WS, 0), amount: 500, employee: 'James Schott' }, created_by_name: 'James Schott' },
  { data: { status: 'approved', date: add(WS, 2), amount: 740, employee: 'Dana Ortiz' }, created_by_name: 'Dana Ortiz' }
];
function fx(over) {
  return Object.assign({
    digest: DIGEST, pw: PW,
    rpc: {
      hub_weekly_digest: (a, f) => ({ data: Object.assign({}, f.digest, { week_start: a.p_week_start }) }),
      hub_pw_service_status: (a, f) => ({ data: f.pw }),
      hub_pw_service_save: (a, f) => {
        f.pw = f.pw.map(w => w.truck !== a.p_truck ? w : Object.assign({}, w, a.p_set_interval ? { interval: a.p_interval } : {}, a.p_log_service ? { since: 0, has_service: true, serviced_on: '2026-12-17' } : {}));
        return { data: f.pw };
      }
    },
    tables: { hub_upsells: UPS }
  }, over || {});
}
const ROOT = '#digest-root';
async function page(browser, base, o = {}) {
  const d = await open(browser, base + '?demo' + (o.q || ''), Object.assign({ fx: fx(o.fx), screen: 'digest', settle: 1400 }, o));
  await d.page.waitForSelector(ROOT + ' .dg-g .dg-kpi, ' + ROOT + ' .dg-msg', { timeout: 8000 }).catch(() => {});
  await d.page.waitForTimeout(300);
  return d;
}
const rpcs = (p, n) => p.evaluate(n => window.__calls.filter(c => c.kind === 'rpc' && c.name === n).map(c => c.args), n);

const CASES = {
  // A manager gets the React page in #digest-root: four KPIs with the right figures, the cards, washers and their note.
  async desktop(browser, base) {
    const d = await page(browser, base), p = d.page;
    const s = await p.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rdigest'), react: document.getElementById('digest-root').classList.contains('rdg'),
      kpis: [...document.querySelectorAll('#digest-root .dg-kpi')].map(k => k.querySelector('.dg-lbl').innerText + '=' + k.querySelector('.dg-big').innerText),
      title: document.getElementById('dg-week-title').innerText,
      h8: document.querySelectorAll('#digest-root .dg-h8 i').length, washers: document.querySelectorAll('#digest-root .dg-pw').length,
      note: document.getElementById('dg-pw-note').innerText.replace(/\s+/g, ' '), off: document.querySelectorAll('#digest-root .dg-bar').length,
      tools: document.querySelectorAll('#digest-root .dg-c5 .dg-list li').length, anim: document.getElementById('digest-root').classList.contains('dg-anim')
    }));
    const c = await calm(p, ROOT);
    await shot(p, 'desktop');
    await d.close();
    check(s.on && s.react && !s.anim, 'not the React page: ' + JSON.stringify(s));
    check(s.kpis.join('|') === 'Upsells approved=$1,240|Trucks inspected=4|Open truck repairs=2|Washer oil changes due=2', 'kpis: ' + s.kpis.join('|'));
    check(s.h8 === 24 && s.washers === 3 && s.off === 2 && s.tools === 1, 'cards: ' + JSON.stringify(s));
    check(/1 overdue/.test(s.note) && /1 due soon/.test(s.note) && /Truck 3 and Truck 1 need an oil change/.test(s.note) && /Truck 4 has no oil change interval/.test(s.note), 'note: ' + s.note);
    check(!c.blur.length && !c.looping.length && !c.css.length, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Week arrows: back loads the week before through hub_weekly_digest, later is off on the current week, Last week returns.
  async weeks(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .dg-nav[aria-label="Earlier week"]'); await p.waitForTimeout(500);
    const t1 = await p.innerText('#dg-week-title'), lab = await p.innerText(ROOT + ' .dg-week-t span');
    await p.click(ROOT + ' .dg-week .fx-btn'); await p.waitForTimeout(500);
    await p.click(ROOT + ' .dg-nav[aria-label="Later week"]'); await p.waitForTimeout(400);
    const dis = await p.$eval(ROOT + ' .dg-nav[aria-label="Later week"]', b => b.disabled);
    const weeks = (await rpcs(p, 'hub_weekly_digest')).map(a => a.p_week_start);
    await d.close();
    check(lab === '2 weeks ago' && weeks.includes(add(WS, -7)) && weeks.includes(NS), 'weeks asked: ' + weeks.join(',') + ' / ' + lab + ' / ' + t1);
    check(dis, 'later week should be off on the current week');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Interval: bad value shows the legacy message in place; a good one saves through hub_pw_service_save, with Undo.
  async interval(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .dg-pwi[data-k="Truck 4"]'); await p.waitForTimeout(150);
    const focused = await p.evaluate(() => document.activeElement && document.activeElement.closest('.dg-pwin') && document.activeElement.closest('.dg-pwin').dataset.k);
    await p.fill(ROOT + ' .dg-pwin input', '0'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const e1 = await p.innerText(ROOT + ' .dg-pwerr');
    await p.fill(ROOT + ' .dg-pwin input', '45'); await p.click(ROOT + ' .dg-pwin .fx-btn.primary'); await p.waitForTimeout(500);
    const after = await p.evaluate(() => ({ edit: !!document.querySelector('#digest-root .dg-pwin'), label: document.querySelector('#digest-root .dg-pwi[data-k="Truck 4"]').innerText,
      snack: (document.querySelector('.m-snack, .hh-snack, [role="status"]') || { innerText: '' }).innerText }));
    const saves = await rpcs(p, 'hub_pw_service_save');
    // Escape closes the editor without saving.
    await p.click(ROOT + ' .dg-pwi[data-k="Truck 1"]'); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    const esc = await p.evaluate(() => !!document.querySelector('#digest-root .dg-pwin'));
    await d.close();
    check(focused === 'Truck 4', 'input not focused: ' + focused);
    check(/between 1 and 9999/.test(e1), 'bad value message: ' + e1);
    check(saves.length === 1 && saves[0].p_truck === 'Truck 4' && saves[0].p_interval === 45 && saves[0].p_set_interval === true, 'save: ' + JSON.stringify(saves));
    check(!after.edit && /Every 45 h/.test(after.label), 'after save: ' + JSON.stringify(after));
    check(!esc, 'Escape did not close the editor');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Log service on an overdue washer.
  async service(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .dg-svc[data-k="Truck 3"]'); await p.waitForTimeout(500);
    const saves = await rpcs(p, 'hub_pw_service_save');
    const s = await p.evaluate(() => ({ svc: !!document.querySelector('#digest-root .dg-svc[data-k="Truck 3"]'), note: document.getElementById('dg-pw-note').innerText }));
    await d.close();
    check(saves.length === 1 && saves[0].p_log_service === true && saves[0].p_truck === 'Truck 3', 'save: ' + JSON.stringify(saves));
    check(!s.svc && !/overdue/.test(s.note) && !/Truck 3/.test(s.note), 'after: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: blue header with the week's upsells, the week chips, the week card, Tech of the week; More opens the cards.
  async phone(browser, base) {
    const d = await page(browser, base, { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    await p.waitForTimeout(600);
    const s = await p.evaluate(() => ({
      hero: !!document.querySelector('#digest-root .pgh.pgx-dg'), num: (document.getElementById('dg-hn') || {}).innerText,
      chips: [...document.querySelectorAll('#digest-root .pgm-chips button')].map(b => b.innerText + (b.classList.contains('on') ? '*' : '')).join(','),
      wk: (document.querySelector('#digest-root .dg-pc-wk .pc-h') || {}).innerText, tech: (document.querySelector('#digest-root .dg-pc-tech .pc-t b') || {}).innerText,
      gridShown: !!(document.querySelector('#digest-root > .dg-g') || {}).offsetParent
    }));
    await shot(p, 'phone');
    await p.click(ROOT + ' .pgm-morebtn'); await p.waitForTimeout(300);
    const opened = await p.evaluate(() => ({ cls: document.getElementById('digest-root').classList.contains('pgm-open'), grid: !!document.querySelector('#digest-root > .dg-g').offsetParent }));
    await p.click(ROOT + ' .pgm-chips button:nth-child(2)'); await p.waitForTimeout(500);
    const weeks = (await rpcs(p, 'hub_weekly_digest')).map(a => a.p_week_start);
    await d.close();
    check(s.hero && s.num === '$1,240', 'hero: ' + JSON.stringify(s));
    check(s.chips === 'Last week*,Week before' && s.wk === '4 of 5 trucks inspected' && s.tech === 'Dana O.', 'phone top: ' + JSON.stringify(s));
    check(!s.gridShown && opened.cls && opened.grid, 'more: ' + JSON.stringify([s, opened]));
    check(weeks.includes(add(WS, -7)), 'week before not asked: ' + weeks);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A failed week shows the error with Try again; a tech sees the managers-only note.
  async errors_and_tech(browser, base) {
    const d = await page(browser, base, { fx: { rpc: { hub_weekly_digest: { data: null, error: { message: 'Database down' } }, hub_pw_service_status: { data: [] } } } }), p = d.page;
    const m1 = await p.innerText(ROOT + ' .dg-msg');
    await p.evaluate(() => { window.__fx.rpc.hub_weekly_digest = (a, f) => ({ data: Object.assign({}, f.digest || {}, { week_start: a.p_week_start, next_start: a.p_week_start, next_end: a.p_week_start, inspections: {}, upsells: {} }) }); });
    await p.click(ROOT + ' .dg-msg button'); await p.waitForTimeout(600);
    const ok = await p.$$eval(ROOT + ' .dg-kpi', e => e.length);
    await d.close();
    // A tech can't open the screen from the menu; if they land on it anyway (role changed while open) they get the note.
    const t = await page(browser, base), tp = t.page;
    await tp.evaluate(() => { window.authUser.role = 'field'; document.dispatchEvent(new CustomEvent('hq:digest-changed')); }); await tp.waitForTimeout(300);
    const m2 = await tp.innerText(ROOT);
    await t.close();
    check(/Couldn’t load the summary/.test(m1) && /Database down/.test(m1), 'error: ' + m1);
    check(ok >= 3, 'retry did not load: ' + ok);
    check(/For managers/.test(m2), 'tech: ' + m2);
    check(!d.errors.length && !t.errors.length, d.errors.concat(t.errors).join(' | '));
  },
  // A notification link (#digest:<week>) opens that week; ?digest=old brings the legacy page back on this device.
  async link_and_old(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.evaluate(w => window.hqOpenDigest(w), add(WS, -14)); await p.waitForTimeout(700);
    const t = await p.innerText('#dg-week-title');
    await p.goto(base + '?demo&digest=old'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 }); await p.waitForTimeout(800);
    const a = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rdigest'), stored: localStorage.getItem('hq-digest') }));
    await p.evaluate(() => window.goTo('digest')); await p.waitForTimeout(1200);
    const b = await p.evaluate(() => ({ react: document.getElementById('digest-root').classList.contains('rdg'), legacy: document.getElementById('digest-root').innerHTML.length }));
    await p.goto(base + '?demo&digest=new'); await p.waitForTimeout(1200);
    const c = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rdigest'), stored: localStorage.getItem('hq-digest') }));
    await d.close();
    const want = (() => { const p = add(WS, -14).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-US', { month: 'short' }); })();
    check(t.indexOf(want) === 0, 'link week: ' + t);
    check(!a.on && a.stored === 'old' && !b.react && b.legacy > 0, 'old page: ' + JSON.stringify([a, b]));
    check(c.on && c.stored === null, 'back to new: ' + JSON.stringify(c));
  },
  // With motion on: the cards rise with transforms and nothing keeps moving afterwards.
  async motion(browser, base) {
    const d = await page(browser, base, { motion: true, settle: 200 }), p = d.page;
    await p.click(ROOT + ' .dg-nav[aria-label="Earlier week"]'); await p.waitForTimeout(60);
    const mid = await p.evaluate(() => [...document.querySelectorAll('#digest-root .dg-card')].map(e => e.style.transform + '|' + e.style.opacity).slice(0, 3));
    await p.waitForTimeout(1500);
    const c = await calm(p, ROOT);
    const still = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#digest-root')).length);
    await d.close();
    check(mid.some(x => /translate/.test(x) || /0\./.test(x)), 'cards did not move in: ' + mid);
    check(!c.blur.length && !c.looping.length && !c.css.length && !still, 'calm: ' + JSON.stringify(c) + ' running ' + still);
    check(!d.errors.length, d.errors.join(' | '));
  }
};
run(CASES, +(process.env.PORT || 8881));
