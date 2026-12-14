// ServiceMinder Jobs page (Task 5). Run from the repo root:
//   BASE=http://127.0.0.1:8821/ node tests/smjobs/smjobs-test.js [case|all]
// Needs a static server on HeroHub_v104. The database is faked through tests/boards/ui-test.js (RPC fixtures only);
// every name, address and phone here is made up. "Now" is pinned to Friday 2027-03-12 12:00 PM Eastern.
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');

const NOW = Date.UTC(2027, 2, 12, 17, 0, 0);   // 12:00 PM EST (clocks change on March 14)
const pinNow = (ms) => `(() => { const real = Date.now.bind(Date); const off = ${ms} - real(); Date.now = () => real() + off; })();`;
const check = (c, m) => { if (!c) throw new Error(m); };
const rpcs = (page, name) => page.evaluate((n) => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n), name);

const ME = { can: true, owner: false, admin: false, view: 'mine', linked: true, truck: 'Zz Truck', last_ok: new Date(NOW - 10 * 60000).toISOString() };
const AG = (id, name, kind, uid) => ({ id, name, kind, user_id: uid || null, truck: kind === 'truck' ? 'Zz Truck' : '', linked: true });
const job = (o) => Object.assign({
  id: 'zz-1', start: '2027-03-12T14:00:00Z', dur: 90, status: 1, service: 'Zz Window Wash', total: 220.5,
  lines: [{ name: 'Zz Exterior windows', price: 245 }, { name: 'Zz Loyalty credit', price: -24.5 }],
  cust: { name: 'Zz Pat Example', street: '1 Zz Test Lane', city: 'Zzville', zip: '27000', phone: '(919) 555-0100' },
  agents: [AG(1, 'Zz Tech Me', 'person', 'u1'), AG(2, 'Zz Tech Pal', 'person', 'u9'), AG(3, 'Zz Truck', 'truck')], look: []
}, o || {});

async function open(browser, { me = ME, jobs = [job()], role = 'field', viewport = VP.phone, tz = null, now = NOW, rpc = {}, pins = null } = {}) {
  const b = tz ? { newPage: async (o) => (await browser.newContext(Object.assign({ timezoneId: tz }, o))).newPage() } : browser;
  const fixtures = { tables: {}, rpc: Object.assign({ hub_sm_me: { data: me }, hub_sm_jobs: { data: jobs } }, rpc) };
  const s = await signedInPage(b, { role, viewport, fixtures, init: pinNow(now) + (pins ? `try { localStorage.setItem('hh-nav-pins:u1', '${JSON.stringify(pins)}'); } catch (e) {}` : '') });
  return s;
}
async function goJobs(s) { await s.page.evaluate(() => goTo('smjobs')); await s.page.waitForTimeout(500); }
const text = (page, sel) => page.$eval(sel || '#smjobs-root', e => e.innerText);
const pickDay = async (page, key) => { await page.click('#smjobs-root [data-sj-day="' + key + '"]'); await page.waitForTimeout(150); };
const barLabels = (page) => page.$$eval('.m3-nav [data-m3-go]', els => els.map(e => e.getAttribute('data-m3-go')));
const rowShown = (page) => page.evaluate(() => { const r = document.querySelector('#hh-desktop-sidebar .m-nav-item[data-item="smjobs"]'); return !!r && r.style.display !== 'none'; });

const CASES = {
  async hidden_when_not_allowed(browser) {
    for (const role of ['field', 'admin']) {
      const s = await open(browser, { me: { can: false }, role });
      await s.page.waitForTimeout(1300);
      check(!(await rowShown(s.page)), role + ': Jobs item in the menu');
      const bar = await barLabels(s.page);
      check(!bar.includes('smjobs'), role + ': Jobs in the bar ' + bar);
      if (role === 'field') check(bar.includes('timeoff'), 'bar lost Time Off: ' + bar);
      await goJobs(s);
      const t = await text(s.page);
      check(!/Zz|Total|\$|Map|Call/.test(t), role + ': job data on screen: ' + t);
      check((await rpcs(s.page, 'hub_sm_jobs')).length === 0, role + ': hub_sm_jobs was called');
      await s.close();
    }
  },
  async failed_me_renders_nothing(browser) {
    const s = await open(browser, { rpc: { hub_sm_me: { error: { message: 'boom' } } }, role: 'admin' });
    await goJobs(s);
    const t = await text(s.page);
    check(!/Zz|Total/.test(t), 'job data after failed me: ' + t);
    check((await rpcs(s.page, 'hub_sm_jobs')).length === 0, 'hub_sm_jobs called after failed me');
    check(/Try Again/i.test(t), 'no Try Again: ' + t);
    check(!(await rowShown(s.page)), 'menu item shown after failed me');
    await s.close();
  },
  async shown_when_allowed(browser) {
    const s = await open(browser);
    await s.page.waitForTimeout(1300);
    const bar = await barLabels(s.page);
    check(bar.includes('smjobs'), 'bar has no Jobs: ' + bar);
    check(!bar.includes('timeoff'), 'bar still has Time Off: ' + bar);
    check(await rowShown(s.page), 'Time Off must stay reachable, and so must Jobs, in the menu');
    const toff = await s.page.evaluate(() => { const r = document.querySelector('#hh-desktop-sidebar .m-nav-item[data-item="timeoff"]'); return !!r && r.style.display !== 'none'; });
    check(toff, 'Time Off not reachable under More');
    noErr(s); await s.close();
  },
  async day_strip_15_days(browser) {
    const s = await open(browser, { jobs: [job(), job({ id: 'zz-2', start: '2027-03-12T19:00:00Z' }), job({ id: 'zz-3', start: '2027-03-13T15:00:00Z' })] });
    await goJobs(s);
    const days = await s.page.$$eval('#smjobs-root [data-sj-day]', els => els.map(e => ({ k: e.getAttribute('data-sj-day'), p: e.getAttribute('aria-pressed'), l: e.getAttribute('aria-label') })));
    check(days.length === 15, 'days: ' + days.length);
    check(days[0].k === '2027-03-12' && days[0].p === 'true', 'today not pressed: ' + JSON.stringify(days[0]));
    check(days.filter(d => d.p === 'true').length === 1, 'more than one pressed');
    check(/2 jobs/.test(days[0].l) && /1 job\b/.test(days[1].l) && /No jobs/.test(days[2].l), 'labels: ' + days.slice(0, 3).map(d => d.l).join(' | '));
    const args = (await rpcs(s.page, 'hub_sm_jobs'))[0].args;
    check(args.p_from === '2027-03-12' && args.p_to === '2027-03-26', 'range ' + JSON.stringify(args));
    await s.close();
  },
  async job_card_contents(browser) {
    const s = await open(browser); await goJobs(s);
    const t = await text(s.page);
    for (const w of ['9:00 AM', '1 hr 30 min', 'Zz Pat Example', '1 Zz Test Lane', 'Zzville', 'Zz Exterior windows', '$245.00', 'Zz Loyalty credit', '-$24.50', 'Total', '$220.50', 'With you:', 'Zz Tech Pal'])
      check(t.includes(w), 'missing "' + w + '" in: ' + t);
    check(!/With you:[^\n]*Zz Tech Me/.test(t), 'lists the viewer as a crew mate');
    check(!/With you:[^\n]*Zz Truck/.test(t), 'lists the truck as a person');
    await s.close();
  },
  async map_and_call(browser) {
    const noPhone = job({ id: 'zz-2', start: '2027-03-12T18:00:00Z', cust: { name: 'Zz No Phone', street: '2 Zz Test Lane', city: 'Zzville', zip: '', phone: '' } });
    const noAddr = job({ id: 'zz-3', start: '2027-03-12T20:00:00Z', cust: { name: 'Zz No Address', street: '', city: '', zip: '', phone: '919-555-0101' } });
    const s = await open(browser, { jobs: [job(), noPhone, noAddr] }); await goJobs(s);
    const cards = await s.page.$$eval('#smjobs-root .smj-card', cs => cs.map(c => ({
      map: (c.querySelector('a[data-sj="map"]') || {}).href || null, call: (c.querySelector('a[data-sj="call"]') || {}).href || null })));
    check(cards.length === 3, 'cards ' + cards.length);
    check(cards[0].map && cards[0].map.startsWith('https://maps.google.com/?q='), 'map ' + cards[0].map);
    check(cards[0].call === 'tel:9195550100', 'call ' + cards[0].call);
    check(cards[1].map && !cards[1].call, 'empty phone should have no Call: ' + JSON.stringify(cards[1]));
    check(!cards[2].map && cards[2].call === 'tel:9195550101', 'empty address should have no Map: ' + JSON.stringify(cards[2]));
    await s.close();
  },
  async done_chip(browser) {
    const s = await open(browser, { jobs: [job({ status: 3 }), job({ id: 'zz-2', start: '2027-03-12T20:00:00Z' })] }); await goJobs(s);
    const chips = await s.page.$$eval('#smjobs-root .smj-card', cs => cs.map(c => /\bDone\b/.test(c.querySelector('.smj-chip') ? c.querySelector('.smj-chip').textContent : '')));
    check(chips[0] === true && chips[1] === false, 'chips ' + chips);
    await s.close();
  },
  async late_night_job_right_day(browser) {
    const s = await open(browser, { tz: 'America/Los_Angeles', jobs: [job({ id: 'zz-late', start: '2027-03-14T04:30:00Z', dur: 60 })] }); await goJobs(s);
    const lbl = await s.page.$eval('#smjobs-root [data-sj-day="2027-03-13"]', e => e.getAttribute('aria-label'));
    check(/1 job\b/.test(lbl), 'Mar 13 label ' + lbl);
    check(/No jobs/.test(await s.page.$eval('#smjobs-root [data-sj-day="2027-03-14"]', e => e.getAttribute('aria-label'))), 'Mar 14 should be empty');
    await pickDay(s.page, '2027-03-13');
    check((await text(s.page)).includes('11:30 PM'), 'time: ' + await text(s.page));
    await s.close();
  },
  async empty_day(browser) {
    const s = await open(browser, { jobs: [] }); await goJobs(s);
    const t = await text(s.page);
    check(t.includes('Nothing booked'), t); check(t.includes('Jobs come from ServiceMinder.'), t);
    await s.close();
  },
  async not_linked(browser) {
    const s = await open(browser, { me: Object.assign({}, ME, { linked: false }), jobs: [job()] }); await goJobs(s);
    const t = await text(s.page);
    check(t.includes('An admin needs to link you to your ServiceMinder name before jobs show here.'), t);
    check(!(await s.page.$('#smjobs-root [data-sj-day]')), 'day list shown');
    check(!t.includes('Zz Pat'), 'job shown');
    await s.close();
  },
  async stale_notice(browser) {
    const NOTICE = 'This copy is more than 2 hours old. Check ServiceMinder for the latest.';
    let s = await open(browser, { me: Object.assign({}, ME, { last_ok: new Date(NOW - 3 * 3600000).toISOString() }) }); await goJobs(s);
    check((await text(s.page)).includes(NOTICE), 'no notice: ' + await text(s.page)); await s.close();
    s = await open(browser, { me: Object.assign({}, ME, { last_ok: new Date(NOW - 10 * 60000).toISOString() }) }); await goJobs(s);
    const t = await text(s.page);
    check(t.includes('Updated 10 min ago') && !t.includes('more than 2 hours old'), t); await s.close();
  },
  async rpc_error_state(browser) {
    const s = await open(browser, { rpc: { hub_sm_jobs: { seq: [{ error: { message: 'down' } }, { data: [job()] }] } } }); await goJobs(s);
    check(/Try Again/i.test(await text(s.page)), 'no Try Again: ' + await text(s.page));
    await s.page.click('#smjobs-root [data-sj="retry"]'); await s.page.waitForTimeout(400);
    check((await text(s.page)).includes('Zz Pat Example'), 'retry did not load');
    await s.close();
  },
  async map_needs_street_or_city(browser) {
    const zipOnly = job({ id: 'zz-z', start: '2027-03-12T18:00:00Z', cust: { name: 'Zz Zip Only', street: '', city: '', zip: '27000', phone: '919-555-0103' } });
    const cityOnly = job({ id: 'zz-c', start: '2027-03-12T19:00:00Z', cust: { name: 'Zz City Only', street: '', city: 'Zzville', zip: '', phone: '' } });
    const s = await open(browser, { jobs: [zipOnly, cityOnly] }); await goJobs(s);
    const maps = await s.page.$$eval('#smjobs-root .smj-card', cs => cs.map(c => !!c.querySelector('a[data-sj="map"]')));
    check(maps[0] === false && maps[1] === true, 'map buttons ' + maps);
    await s.close();
  },
  async off_list_admin_no_jobs_row(browser) {
    const s = await open(browser, { me: { can: false }, role: 'admin', viewport: VP.desktop, pins: ['smjobs'] });
    await s.page.waitForTimeout(1500);
    const seen = await s.page.evaluate(() => [...document.querySelectorAll('[data-item="smjobs"], [data-pin-item="smjobs"]')].filter(e => e.offsetParent !== null && getComputedStyle(e).display !== 'none').length);
    check(seen === 0, 'Jobs row visible: ' + seen);
    await s.close();
    const p = await open(browser, { me: { can: false }, role: 'admin', viewport: VP.phone, pins: ['smjobs'] });
    await p.page.waitForTimeout(1500);
    const bar = await barLabels(p.page);
    check(!bar.includes('smjobs') && bar.includes('timeoff'), 'bar ' + bar);
    await p.close();
  },
  async bar_waits_for_me(browser) {
    const s = await open(browser, { rpc: { hub_sm_me: { data: ME, delay: 1500 } }, role: 'admin', viewport: VP.phone });
    check(!(await barLabels(s.page)).includes('smjobs'), 'Jobs in the bar before hub_sm_me answered: ' + await barLabels(s.page));
    await s.page.waitForTimeout(1800);
    check((await barLabels(s.page)).includes('smjobs'), 'Jobs never reached the bar: ' + await barLabels(s.page));
    await s.close();
  },
  async try_again_shows_loading(browser) {
    const s = await open(browser, { role: 'admin', rpc: { hub_sm_me: { error: { message: 'down' } } } }); await goJobs(s);
    check(/Try Again/.test(await text(s.page)), 'no Try Again');
    await s.page.evaluate((me) => { window.__bdFx.rpc.hub_sm_me = { data: me, delay: 800 }; }, ME);
    await s.page.click('#smjobs-root [data-sj="retry"]'); await s.page.waitForTimeout(250);
    const t = await text(s.page);
    check(!/aren.t available/.test(t) && !!(await s.page.$('#smjobs-root .smj-skel')), 'not loading while the retry runs: ' + t);
    await s.page.waitForTimeout(1200);
    check((await text(s.page)).includes('Zz Pat Example'), 'retry did not load');
    await s.close();
  },
  async stale_window_sat_sun(browser) {
    const NOTICE = 'more than 2 hours old', old = { last_ok: new Date(Date.UTC(2027, 2, 6, 10, 0, 0)).toISOString() };
    let s = await open(browser, { now: Date.UTC(2027, 2, 13, 17, 0, 0), me: Object.assign({}, ME, { last_ok: new Date(Date.UTC(2027, 2, 13, 14, 0, 0)).toISOString() }) }); await goJobs(s);
    check((await text(s.page)).includes(NOTICE), 'Saturday noon: no notice'); await s.close();
    s = await open(browser, { now: Date.UTC(2027, 2, 14, 16, 0, 0), me: Object.assign({}, ME, old) }); await goJobs(s);
    check(!(await text(s.page)).includes(NOTICE), 'Sunday noon: notice shown'); await s.close();
    s = await open(browser, { now: Date.UTC(2027, 2, 12, 11, 30, 0), me: Object.assign({}, ME, old) }); await goJobs(s);
    check(!(await text(s.page)).includes(NOTICE), '7:30 AM: notice shown'); await s.close();
  },
  async name_is_h3_under_h2(browser) {
    const s = await open(browser); await goJobs(s);
    const r = await s.page.evaluate(() => ({ h3: document.querySelectorAll('#smjobs-root h3.smj-name').length, h2: document.querySelectorAll('#smjobs-root h2.smj-name').length, day: !!document.querySelector('#smjobs-root h2.smj-dayh') }));
    check(r.h3 === 1 && r.h2 === 0 && r.day, JSON.stringify(r));
    await s.close();
  },
  async home_unchanged(browser) {
    const s = await open(browser); await s.page.waitForTimeout(800);
    const n = await s.page.evaluate(() => document.querySelectorAll('#home [class*="smj"], #mdash [class*="smj"]').length);
    check(n === 0, 'smjobs elements on Home: ' + n);
    await s.close();
  },
  async no_overflow_390(browser) {
    const s = await open(browser, { jobs: [job({ cust: { name: 'Zz A Very Long Customer Name That Goes On And On Forever', street: '1234567 Zz Extraordinarily Long Street Name Boulevard', city: 'Zzville', zip: '27000', phone: '9195550100' } })] }); await goJobs(s);
    const w = await s.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    check(w[0] === w[1], 'scrollWidth ' + w); noErr(s); await s.close();
  }
};
function noErr(s) { check(!s.errors.length, 'page errors: ' + s.errors.join(' | ')); }

(async () => {
  const which = process.argv[2] || 'all';
  const names = which === 'all' ? Object.keys(CASES) : [which];
  const browser = await chromium.launch();
  let bad = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close();
  console.log(bad ? bad + ' of ' + names.length + ' FAILED' : 'all ' + names.length + ' passed');
  process.exit(bad ? 1 : 0);
})();
