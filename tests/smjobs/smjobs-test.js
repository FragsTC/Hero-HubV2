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

async function open(browser, { me = ME, jobs = [job()], role = 'field', viewport = VP.phone, tz = null, now = NOW, rpc = {}, pins = null, seed = null, store = null, theme = null } = {}) {
  const b = tz ? { newPage: async (o) => (await browser.newContext(Object.assign({ timezoneId: tz }, o))).newPage() } : browser;
  const fixtures = { tables: {}, rpc: Object.assign({ hub_sm_me: { data: me }, hub_sm_jobs: { data: jobs } }, rpc) };
  // store: localStorage entries written before the app loads ({ key: value }).
  const pre = store ? `try { const o = ${JSON.stringify(store)}; Object.keys(o).forEach(k => localStorage.setItem(k, o[k])); } catch (e) {}` : '';
  const s = await signedInPage(b, { role, viewport, fixtures, theme, init: pinNow(now) + pre + (pins ? `try { localStorage.setItem('hh-nav-pins:u1', '${JSON.stringify(pins)}'); } catch (e) {}` : '') });
  if (seed) await s.page.evaluate((v) => localStorage.setItem('hh-smjobs:u1', v), JSON.stringify(seed));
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
    check(/Try again/i.test(t), 'no Try again: ' + t);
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
  async descriptions_and_notes_show(browser) {
    const noted = job({
      lines: [{ name: 'Zz Miscellaneous', price: 0, desc: 'Zz snake the drain near the **front door**\nZz second line <b>x</b>' },
        { name: 'Zz Exterior windows', price: 245, notes: 'Zz bring the tall ladder' }, { name: 'Zz Plain line', price: 10 }],
      cust_notes: 'Zz please knock first', int_notes: ['Zz dog in the yard', 'Zz gate code is on the fridge'] });
    for (const mode of ['tech', 'manager']) {
      const s = mode === 'tech' ? await open(browser, { jobs: [noted] })
        : await open(browser, { me: Object.assign({}, ME, { view: 'all', admin: true }), jobs: [noted], role: 'admin', viewport: VP.phone });
      await goJobs(s);
      if (mode === 'manager') { await s.page.click('#smjobs-root [data-sj-open="zz-1"]'); await s.page.waitForTimeout(400); }
      const scope = mode === 'tech' ? '#smjobs-root' : '.smj-flat';
      const ld = await s.page.$$eval(scope + ' .smj-lines p.smj-ld', ps => ps.map(p => ({ t: p.innerText, prev: p.previousElementSibling.querySelector('span') ? p.previousElementSibling.querySelector('span').textContent : '', strong: [...p.querySelectorAll('strong')].map(x => x.textContent), b: p.querySelectorAll('b').length })));
      check(ld.length === 2, mode + ': description rows ' + JSON.stringify(ld));
      check(ld[0].prev === 'Zz Miscellaneous' && /Zz snake the drain near the front door\nZz second line <b>x<\/b>/.test(ld[0].t) && ld[0].strong.join() === 'front door' && ld[0].b === 0, mode + ': description under its line, bold kept, markup escaped: ' + JSON.stringify(ld[0]));
      check(ld[1].prev === 'Zz Exterior windows' && ld[1].t === 'Note: Zz bring the tall ladder', mode + ': line note: ' + JSON.stringify(ld[1]));
      const rows = await s.page.$$eval(scope + ' .smj-lines > div:not(.tot)', ds => ds.length);
      check(rows === 3, mode + ': line rows ' + rows);
      const cust = await text(s.page, scope + ' [data-sj-notes="cust"]'), int = await text(s.page, scope + ' [data-sj-notes="int"]');
      check(/Customer Notes\s+Zz please knock first/.test(cust), mode + ': customer notes: ' + cust);
      check(/Internal Notes\s+Zz dog in the yard\s+Zz gate code is on the fridge/.test(int), mode + ': internal notes: ' + int);
      check(!s.errors.length, mode + ': page errors: ' + s.errors.join(' | '));
      await s.close();
    }
    // A job with none of them looks as it did before.
    const s = await open(browser, { jobs: [job()] });
    await goJobs(s);
    check((await s.page.$$('#smjobs-root .smj-ld, #smjobs-root .smj-notes')).length === 0, 'empty note blocks drawn');
    await s.close();
  },
  async null_price_shows_no_amount(browser) {
    const s = await open(browser, { jobs: [job({ lines: [{ name: 'Zz Mystery part', price: null }, { name: 'Zz Free check', price: 0 }, { name: 'Zz Exterior windows', price: 245 }] })] });
    await goJobs(s);
    const rows = await s.page.$$eval('#smjobs-root .smj-lines > div:not(.tot)', ds => ds.map(d => [...d.querySelectorAll('span')].map(x => x.textContent)));
    const mystery = rows.find(r => r[0] === 'Zz Mystery part');
    check(mystery && mystery[1] === '', 'null price line: ' + JSON.stringify(rows));
    check(JSON.stringify(rows.find(r => r[0] === 'Zz Free check')) === JSON.stringify(['Zz Free check', '$0.00']), 'zero price line: ' + JSON.stringify(rows));
    check(JSON.stringify(rows.find(r => r[0] === 'Zz Exterior windows')) === JSON.stringify(['Zz Exterior windows', '$245.00']), 'priced line: ' + JSON.stringify(rows));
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
  async job_14_days_out_shows(browser) {
    // The strip's last day is today + 14 (Friday 2027-03-26). 10:00 AM EDT there is 14:00 UTC.
    const s = await open(browser, { jobs: [job({ id: 'zz-far', start: '2027-03-26T14:00:00Z', cust: { name: 'Zz Far Out', street: '9 Zz Test Lane', city: 'Zzville', zip: '27000', phone: '' } })] });
    await goJobs(s);
    const lbl = await s.page.$eval('#smjobs-root [data-sj-day="2027-03-26"]', e => e.getAttribute('aria-label'));
    check(/1 job\b/.test(lbl), 'Mar 26 label ' + lbl);
    await pickDay(s.page, '2027-03-26');
    const t = await text(s.page);
    check(t.includes('Zz Far Out') && t.includes('10:00 AM'), 'day 14 job not shown: ' + t);
    await s.close();
  },
  async late_evening_job_today_shows_today(browser) {
    // 11:30 PM Eastern today (Friday 2027-03-12, EST) is 04:30 UTC on the 13th; a phone in Tokyo must still show it today.
    for (const tz of [null, 'Asia/Tokyo']) {
      const s = await open(browser, { tz, jobs: [job({ id: 'zz-eve', start: '2027-03-13T04:30:00Z', dur: 60, cust: { name: 'Zz Late Evening', street: '3 Zz Test Lane', city: 'Zzville', zip: '27000', phone: '' } })] });
      await goJobs(s);
      const today = await s.page.$eval('#smjobs-root [data-sj-day="2027-03-12"]', e => ({ l: e.getAttribute('aria-label'), p: e.getAttribute('aria-pressed') }));
      check(/1 job\b/.test(today.l) && today.p === 'true', (tz || 'default') + ' today label ' + JSON.stringify(today));
      check(/No jobs/.test(await s.page.$eval('#smjobs-root [data-sj-day="2027-03-13"]', e => e.getAttribute('aria-label'))), (tz || 'default') + ': Mar 13 should be empty');
      const t = await text(s.page);
      check(t.includes('Zz Late Evening') && t.includes('11:30 PM'), (tz || 'default') + ': not on today: ' + t);
      await s.close();
    }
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
    check(/Try again/i.test(await text(s.page)), 'no Try again: ' + await text(s.page));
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
  async hidden_for_off_list_manager(browser) {
    const palette = async (page) => {
      await page.evaluate(() => { const b = document.getElementById('m-search-pill') || document.getElementById('m-search-btn'); if (b) b.click(); });
      await page.waitForTimeout(200);
      await page.fill('#m-cmdk-input', 'servicem'); await page.waitForTimeout(200);
      const t = await page.$eval('#m-cmdk-list', e => e.innerText);
      await page.keyboard.press('Escape');
      return t;
    };
    // off the list: no menu row, no pin, no tile, no palette entry, no bar button
    const s = await open(browser, { me: { can: false }, role: 'manager', viewport: VP.desktop, pins: ['smjobs'] });
    await s.page.waitForTimeout(1500);
    const seen = await s.page.evaluate(() => [...document.querySelectorAll('[data-item="smjobs"], [data-pin-item="smjobs"]')].filter(e => e.offsetParent !== null && getComputedStyle(e).display !== 'none').length);
    check(seen === 0, 'Jobs row visible: ' + seen);
    check(await s.page.evaluate(() => authUser.tiles.indexOf('smjobs') < 0), 'manager off the list has the smjobs tile');
    check(!/Jobs/.test(await palette(s.page)), 'Jobs in the command palette for an off-list manager');
    await s.close();
    const p = await open(browser, { me: { can: false }, role: 'manager', viewport: VP.phone, pins: ['smjobs'] });
    await p.page.waitForTimeout(1500);
    check(!(await barLabels(p.page)).includes('smjobs'), 'bar ' + await barLabels(p.page));
    await p.close();
    // the same manager on the list does get it (so the checks above can fail)
    const on = await open(browser, { me: Object.assign({}, ME, { view: 'all' }), role: 'manager', viewport: VP.desktop, rpc: { hub_sm_jobs: { data: [] } } });
    await on.page.waitForTimeout(1500);
    check(await rowShown(on.page), 'on-list manager has no Jobs row');
    check(await on.page.evaluate(() => authUser.tiles.indexOf('smjobs') >= 0), 'on-list manager has no smjobs tile');
    check(/Jobs/.test(await palette(on.page)), 'Jobs missing from the palette for an on-list manager');
    await on.close();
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
    check(/Try again/.test(await text(s.page)), 'no Try again');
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
    check(!(await text(s.page)).includes(NOTICE), '6:30 AM: notice shown'); await s.close();
    s = await open(browser, { now: Date.UTC(2027, 2, 12, 12, 30, 0), me: Object.assign({}, ME, old) }); await goJobs(s);
    check(!(await text(s.page)).includes(NOTICE), '7:30 AM: notice shown'); await s.close();
    s = await open(browser, { now: Date.UTC(2027, 2, 13, 1, 30, 0), me: Object.assign({}, ME, old) }); await goJobs(s);
    check(!(await text(s.page)).includes(NOTICE), '8:30 PM: notice shown'); await s.close();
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
    const s = await open(browser, { jobs: [job({ cust: { name: 'Zz A Very Long Customer name That Goes On And On Forever', street: '1234567 Zz Extraordinarily Long Street Name Boulevard', city: 'Zzville', zip: '27000', phone: '9195550100' } })] }); await goJobs(s);
    const w = await s.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    check(w[0] === w[1], 'scrollWidth ' + w); noErr(s); await s.close();
  }
};
// ---------- manager and admin view (Task 6) ----------
// These cases cover the one-day card list, which is what a manager sees under 900px wide (the Day, Week and Month views
// below take over on wider screens), so they run at 860px.
const ME_ALL = Object.assign({}, ME, { admin: true, view: 'all', linked: false, truck: '' });
const AGT = (id, name, truck, linked = true) => ({ id, name, kind: 'truck', user_id: null, truck, linked });
const AGC = (id, name) => ({ id, name, kind: 'calendar', user_id: null, truck: '', linked: true });
const AGP = (id, name) => ({ id, name, kind: 'person', user_id: 'u' + id, truck: '', linked: true });
const mj = (id, cust, start, total, agents, extra) => job(Object.assign({ id, start, total, lines: [], cust: { name: cust, street: '5 Zz Test Lane', city: 'Zzville', zip: '27000', phone: '919-555-0102' }, agents, look: [] }, extra || {}));
const mgr = (browser, o) => open(browser, Object.assign({ me: ME_ALL, role: 'admin', viewport: { width: 860, height: 900 } }, o || {}));
const groupsOf = (page) => page.$$eval('#smjobs-root .smj-grp', gs => gs.map(g => ({ name: g.getAttribute('data-grp'), head: g.querySelector('.smj-ghead').innerText, rows: [...g.querySelectorAll('.smj-row')].map(r => r.innerText) })));
const TA = AGT(11, 'ZZ TRUCK A', 'Zz Truck A'), TB = AGT(12, 'ZZ TRUCK B', 'Zz Truck B');
const MGR_JOBS = () => [
  mj('m1', 'Zz Late Customer', '2027-03-12T18:00:00Z', 200, [AGP(1, 'Zz Tech One'), TA]),
  mj('m2', 'Zz Early Customer', '2027-03-12T14:00:00Z', 100.5, [TA, AGP(2, 'Zz Tech Two')]),
  mj('m3', 'Zz Canceled Customer', '2027-03-12T16:00:00Z', 999, [TA], { status: 4 }),
  mj('m4', 'Zz Bee Customer', '2027-03-12T15:00:00Z', 50, [TB, AGP(3, 'Zz Tech Three')]),
  mj('m5', 'Zz Estimate Customer', '2027-03-12T13:00:00Z', 0, [AGP(4, 'Zz Tech Four'), AGC(20, 'Zz Quotes')], { service: 'Zz Estimate' })
];
Object.assign(CASES, {
  async grouped_by_truck(browser) {
    const s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    const g = await groupsOf(s.page);
    check(g.length === 3 && g[0].name === 'Zz Truck A' && g[1].name === 'Zz Truck B' && g[2].name === 'Zz Quotes', 'groups: ' + g.map(x => x.name));
    check(g[0].rows.length === 2 && g[0].rows[0].includes('Zz Early Customer') && g[0].rows[1].includes('Zz Late Customer'), 'time order: ' + g[0].rows.join(' | '));
    check(g[0].head.includes('$300.50') && !g[0].head.includes('999'), 'truck A total leaves out canceled: ' + g[0].head);
    check(g[1].head.includes('$50.00'), 'truck B total: ' + g[1].head);
    check((await rpcs(s.page, 'hub_sm_jobs'))[0].args.p_from === '2027-03-12', 'first call is for today');
    noErr(s); await s.close();
  },
  async calendar_group(browser) {
    const s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    const g = (await groupsOf(s.page))[2];
    check(g && g.name === 'Zz Quotes' && g.rows.length === 1 && g.rows[0].includes('Zz Estimate Customer'), 'calendar group: ' + JSON.stringify(g));
    check(!/\$/.test(g.head), 'calendar group shows a total: ' + g.head);
    await s.close();
  },
  async needs_a_look(browser) {
    const L = (id, c, look, agents) => mj(id, c, '2027-03-12T1' + id.slice(-1) + ':00:00Z', 10, agents, { look });
    const jobs = MGR_JOBS().concat([
      L('l1', 'Zz Look NoTech', ['no_person'], [TA]), L('l2', 'Zz Look NoTruck', ['no_truck'], [AGP(5, 'Zz Tech Five')]),
      L('l3', 'Zz Look Unlinked', ['unlinked'], [AGT(13, 'ZZ NEW', '', false), AGP(6, 'Zz Tech Six')]),
      L('l4', 'Zz Look Unknown', ['unknown_kind'], [AGP(7, 'Zz Tech Seven'), TB]), L('l5', 'Zz Look Status', ['status'], [AGP(8, 'Zz Tech Eight'), TA], { status: 9 })]);
    const s = await mgr(browser, { jobs }); await goJobs(s);
    const card = await s.page.$eval('#smjobs-root .smj-look', c => ({ t: c.innerText, h: c.querySelector('h2').innerText, top: c.getBoundingClientRect().top }));
    check(card.h === 'Needs a look', 'heading ' + card.h);
    check(card.t.includes('These jobs are set up wrong in ServiceMinder. Fix them there.') && !/Nobody sees/.test(card.t), 'explainer: ' + card.t);
    for (const [c, chip] of [['Zz Look NoTech', 'No tech'], ['Zz Look NoTruck', 'No truck'], ['Zz Look Unlinked', 'Not linked'], ['Zz Look Unknown', 'Agent not set up'], ['Zz Look Status', 'Unknown status']]) {
      const row = await s.page.$$eval('#smjobs-root .smj-look .smj-row', rs => rs.map(r => r.innerText));
      const r = row.find(x => x.includes(c));
      check(r && r.includes(chip), c + ' lacks chip ' + chip + ': ' + r);
    }
    const g = await groupsOf(s.page);
    check(!g.some(x => x.rows.some(r => /Zz Look/.test(r))), 'look jobs also in a group');
    const gridTop = await s.page.$eval('#smjobs-root .smj-grid', e => e.getBoundingClientRect().top);
    check(card.top < gridTop, 'Needs a look is not above the groups');
    check(/\$300\.50/.test(g[0].head), 'look jobs counted in truck total: ' + g[0].head);
    await s.close();
  },
  async unknown_look_value(browser) {
    const jobs = MGR_JOBS().concat([mj('u1', 'Zz Odd Look', '2027-03-12T15:00:00Z', 10, [TA], { look: ['zz_future_value'] })]);
    const s = await mgr(browser, { jobs }); await goJobs(s);
    const rows = await s.page.$$eval('#smjobs-root .smj-look .smj-row', rs => rs.map(r => r.innerText));
    const r = rows.find(x => x.includes('Zz Odd Look'));
    check(r && r.includes('Needs a look') && !/undefined/.test(r), 'unknown look value: ' + r);
    const g = await groupsOf(s.page);
    check(!g.some(x => x.rows.some(y => /Zz Odd Look/.test(y))), 'unknown look job also in a group');
    await s.close();
  },
  async mgr_refresh_failed_line(browser) {
    const s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    check(!(await text(s.page)).includes(FAIL_NOTE), 'notice on a good load');
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { error: { message: 'offline' } }; });
    await s.page.evaluate(() => hqSm.refresh()); await s.page.waitForTimeout(300);
    const t = await text(s.page);
    check(t.includes(FAIL_NOTE) && /Updated /.test(t) && !t.includes('Showing the last copy saved on this phone.') && !!(await s.page.$('#smjobs-root .smj-grid')), 'manager refresh failure: ' + t);
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { data: [] }; });
    await s.page.evaluate(() => hqSm.refresh()); await s.page.waitForTimeout(300);
    check(!(await text(s.page)).includes(FAIL_NOTE), 'notice stays after a good refresh');
    // a failed refresh must not leak onto a later navigation (the loading skeleton and the load-failed card)
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { error: { message: 'offline' } }; });
    await s.page.evaluate(() => hqSm.refresh()); await s.page.waitForTimeout(300);
    check((await text(s.page)).includes(FAIL_NOTE), 'notice not shown after the failed refresh');
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { data: [] }; });
    await s.page.click('#smjobs-root [data-sj-nav="1"]');
    check(!(await text(s.page)).includes(FAIL_NOTE), 'notice shown over the loading skeleton after Next');
    await s.page.waitForTimeout(400);
    check(!(await text(s.page)).includes(FAIL_NOTE), 'notice shown after Next loaded');
    await s.close();
  },
  async no_agents_job(browser) {
    const s = await mgr(browser, { jobs: [mj('n1', 'Zz Nobody Customer', '2027-03-12T15:00:00Z', 40, [], { look: ['no_person', 'no_truck'] }), mj('n2', 'Zz Odd Customer', '2027-03-12T16:00:00Z', 40, null, { look: null })] });
    await goJobs(s);
    const t = await text(s.page, '#smjobs-root .smj-look');
    check(t.includes('Zz Nobody Customer') && t.includes('No tech') && t.includes('No truck'), 'look card: ' + t);
    check(t.includes('Zz Odd Customer'), 'job with no agents list lost: ' + t);
    noErr(s); await s.close();
  },
  async canceled_toggle(browser) {
    const s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    check(!(await text(s.page)).includes('Zz Canceled Customer'), 'canceled shown at first');
    await s.page.click('#smjobs-root [data-sj="cancel"]'); await s.page.waitForTimeout(150);
    check((await text(s.page)).includes('Zz Canceled Customer'), 'canceled not shown after toggle');
    const deco = await s.page.$$eval('#smjobs-root .smj-row.is-cancel .r2', es => es.map(e => getComputedStyle(e).textDecorationLine));
    check(deco.length === 1 && deco[0] === 'line-through', 'not struck through: ' + deco);
    check((await groupsOf(s.page))[0].head.includes('$300.50'), 'canceled leaked into the total');
    check(await s.page.$eval('#smjobs-root [data-sj="cancel"]', b => b.getAttribute('aria-checked')) === 'true', 'toggle not on');
    await s.page.click('#smjobs-root [data-sj="cancel"]'); await s.page.waitForTimeout(150);
    check(!(await text(s.page)).includes('Zz Canceled Customer'), 'canceled still shown');
    await s.close();
  },
  async day_nav_clamped(browser) {
    const s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    const date = () => s.page.$eval('#smjobs-root .smj-date', e => e.innerText);
    const last = async () => { const c = await rpcs(s.page, 'hub_sm_jobs'); return c[c.length - 1].args; };
    await s.page.click('#smjobs-root [data-sj-nav="1"]'); await s.page.waitForTimeout(150);
    let a = await last(); check(a.p_from === '2027-03-13' && a.p_to === '2027-03-13', 'next day args ' + JSON.stringify(a));
    check(/Saturday, March 13/.test(await date()), 'date ' + await date());
    await s.page.click('#smjobs-root [data-sj-nav="0"]'); await s.page.waitForTimeout(150);
    check((await last()).p_from === '2027-03-12', 'Today did not return');
    await s.page.evaluate(() => { for (let i = 0; i < 100; i++) { const b = document.querySelector('#smjobs-root [data-sj-nav="1"]'); if (b) b.click(); } });
    await s.page.waitForTimeout(300);
    a = await last(); check(a.p_from === '2027-06-10' && a.p_to === '2027-06-10', 'forward limit ' + JSON.stringify(a));
    check(await s.page.$eval('#smjobs-root [data-sj-nav="1"]', b => b.disabled), 'Next not disabled at the limit');
    await s.page.click('#smjobs-root [data-sj-nav="0"]'); await s.page.waitForTimeout(150);
    await s.page.evaluate(() => { for (let i = 0; i < 100; i++) { const b = document.querySelector('#smjobs-root [data-sj-nav="-1"]'); if (b) b.click(); } });
    await s.page.waitForTimeout(300);
    a = await last(); check(a.p_from === '2026-12-12' && a.p_to === '2026-12-12', 'back limit ' + JSON.stringify(a));
    check(await s.page.$eval('#smjobs-root [data-sj-nav="-1"]', b => b.disabled), 'Back not disabled at the limit');
    const n = (await rpcs(s.page, 'hub_sm_jobs')).filter(c => c.args.p_from < '2026-12-12' || c.args.p_from > '2027-06-10').length;
    check(n === 0, 'asked for a day past 90');
    await s.close();
  },
  async job_sheet(browser) {
    const jobs = MGR_JOBS(); jobs[0].lines = [{ name: 'Zz Exterior windows', price: 245 }];
    const s = await mgr(browser, { jobs }); await goJobs(s);
    await s.page.click('#smjobs-root .smj-row[data-sj-open="m1"]'); await s.page.waitForTimeout(400);
    const t = await s.page.$eval('.m3-sheet', e => e.innerText).catch(() => '');
    for (const w of ['Zz Late Customer', '5 Zz Test Lane', 'Zz Exterior windows', '$245.00', 'Total', '$200.00', 'Zz Tech One', 'Zz Truck A', 'Map', 'Call']) check(t.includes(w), 'sheet lacks "' + w + '": ' + t);
    await s.close();
  },
  async mgr_phone_layout(browser) {
    const s = await mgr(browser, { viewport: VP.phone, jobs: MGR_JOBS() }); await goJobs(s);
    const r = await s.page.evaluate(() => {
      const gs = [...document.querySelectorAll('#smjobs-root .smj-grp')].map(g => g.getBoundingClientRect());
      return { sw: [document.documentElement.scrollWidth, window.innerWidth], lefts: gs.map(g => Math.round(g.left)), tops: gs.map(g => Math.round(g.top)) };
    });
    check(r.sw[0] === r.sw[1], 'overflow ' + r.sw);
    check(new Set(r.lefts).size === 1 && r.tops[0] < r.tops[1] && r.tops[1] < r.tops[2], 'groups not stacked: ' + JSON.stringify(r));
    noErr(s); await s.close();
  },
  async tech_view_unchanged_for_mine(browser) {
    const s = await open(browser); await goJobs(s);
    check(!(await s.page.$('#smjobs-root .smj-grp')) && (await s.page.$('#smjobs-root [data-sj-day]')), 'tech page changed');
    await s.close();
  }
});


// ---------- device cache (Task 7) ----------
const smKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0));
const smStored = (page) => page.evaluate(() => { const v = localStorage.getItem('hh-smjobs:u1'); return v ? JSON.parse(v) : null; });
const CACHE_NOTE = 'Showing the last copy saved on this phone.', FAIL_NOTE = 'Could not refresh. Showing the last copy loaded.';
Object.assign(CASES, {
  async cache_used_when_offline(browser) {
    const s1 = await open(browser, { jobs: [job()] }); await goJobs(s1);
    const saved = await smStored(s1.page);
    check(saved && saved.jobs.length === 1 && typeof saved.at === 'number', 'nothing saved: ' + JSON.stringify(saved));
    check(!(await text(s1.page)).includes(CACHE_NOTE), 'cache notice on a good load');
    await s1.close();
    const s2 = await open(browser, { seed: saved, rpc: { hub_sm_jobs: { error: { message: 'offline' } } } }); await goJobs(s2);
    const t = await text(s2.page);
    check(t.includes('Zz Pat Example') && t.includes(CACHE_NOTE), 'cache not shown: ' + t);
    check(!/Try again/.test(t), 'error state shown over the cache');
    await s2.close();
    // The same visit: a failed refresh keeps what is on screen and says so.
    const s3 = await open(browser, { jobs: [job()] }); await goJobs(s3);
    await s3.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { error: { message: 'offline' } }; });
    await s3.page.evaluate(() => hqSm.refresh()); await s3.page.waitForTimeout(300);
    const t3 = await text(s3.page);
    check(t3.includes(FAIL_NOTE) && t3.includes('Zz Pat Example') && !t3.includes(CACHE_NOTE), 'refresh failure: ' + t3);
    await s3.close();
  },
  async cache_not_read_when_gate_closed(browser) {
    const seed = { at: Date.now(), jobs: [job()] };
    const s = await open(browser, { seed, me: { can: false }, role: 'admin' }); await goJobs(s);
    check(!/Zz/.test(await text(s.page)), 'cached job on a closed gate: ' + await text(s.page));
    check((await smKeys(s.page)).length === 0, 'cache kept after can:false');
    await s.close();
    const e = await open(browser, { seed, rpc: { hub_sm_me: { error: { message: 'offline' } } }, role: 'admin' }); await goJobs(e);
    check(!/Zz/.test(await text(e.page)), 'cached job shown while hub_sm_me failed: ' + await text(e.page));
    check((await rpcs(e.page, 'hub_sm_jobs')).length === 0, 'jobs call with a closed gate');
    await e.close();
  },
  async cache_only_today_tomorrow(browser) {
    const jobs = [job({ id: 'a' }), job({ id: 'b', start: '2027-03-13T15:00:00Z' }), job({ id: 'c', start: '2027-03-15T15:00:00Z' }), job({ id: 'd', start: '2027-03-18T15:00:00Z' })];
    const s = await open(browser, { jobs }); await goJobs(s);
    const saved = await smStored(s.page);
    check(saved && saved.jobs.map(j => j.id).join() === 'a,b', 'stored ' + JSON.stringify(saved && saved.jobs.map(j => j.id)));
    const ks = await smKeys(s.page);
    check(ks.length === 1 && ks[0] === 'hh-smjobs:u1', 'keys ' + ks);
    await s.close();
  },
  async cache_skips_past_days(browser) {
    const seed = { at: Date.now(), jobs: [job({ id: 'old', start: '2027-03-11T15:00:00Z', cust: { name: 'Zz Yesterday', street: '', city: '', zip: '', phone: '' } }), job({ id: 'now' })] };
    const s = await open(browser, { seed, rpc: { hub_sm_jobs: { error: { message: 'offline' } } } }); await goJobs(s);
    const t = await text(s.page);
    check(t.includes('Zz Pat Example') && !t.includes('Zz Yesterday'), 'past job shown: ' + t);
    await s.close();
  },
  async manager_view_not_cached(browser) {
    const s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    check((await smKeys(s.page)).length === 0, 'manager view stored: ' + await smKeys(s.page));
    await s.close();
    const s2 = await mgr(browser, { jobs: MGR_JOBS(), seed: { at: Date.now(), jobs: [job()] } }); await goJobs(s2);
    check((await smKeys(s2.page)).length === 0, 'old cache kept for a manager');
    await s2.close();
  },
  async cache_cleared_on_sign_out(browser) {
    let s = await open(browser); await goJobs(s);
    check((await smKeys(s.page)).length === 1, 'nothing cached to clear');
    const left = await s.page.evaluate(async () => { const ks = () => Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0); authSignOut(); for (let i = 0; i < 30 && ks().length; i++) await new Promise(r => setTimeout(r, 20)); return ks(); });
    check(left.length === 0, 'cache after sign out: ' + left);
    await s.close();
    // the account-not-active sign-out path
    s = await open(browser); await goJobs(s);
    const left2 = await s.page.evaluate(async () => { HubDB.me = async () => ({ active: false }); await hhLoadStaffAndEnter(); return Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0); });
    check(left2.length === 0, 'cache after an inactive account sign out: ' + left2);
    await s.close();
    // clearing the stored user (no session found)
    s = await open(browser); await goJobs(s);
    const left3 = await s.page.evaluate(() => { hh50ClearUser(); return Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0); });
    check(left3.length === 0, 'cache after hh50ClearUser: ' + left3);
    await s.close();
  },
  async cache_cleared_on_expired_session(browser) {
    // Supabase ends the session on its own (an expired session sends SIGNED_OUT): the jobs cache goes like on sign out.
    const s = await open(browser); await goJobs(s);
    check((await smKeys(s.page)).length === 1, 'nothing cached to clear');
    const left = await s.page.evaluate(async () => {
      await HubDB.client.auth._notifyAllSubscribers('SIGNED_OUT', null);
      await new Promise(r => setTimeout(r, 50));
      return Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0);
    });
    check(left.length === 0, 'cache after SIGNED_OUT: ' + left);
    await s.close();
    // other auth events leave it alone
    const t = await open(browser); await goJobs(t);
    const kept = await t.page.evaluate(async () => {
      await HubDB.client.auth._notifyAllSubscribers('TOKEN_REFRESHED', null);
      await new Promise(r => setTimeout(r, 50));
      return Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0);
    });
    check(kept.length === 1, 'cache cleared on TOKEN_REFRESHED: ' + kept);
    await t.close();
  },
  async removed_from_list_clears_cache(browser) {
    const s = await open(browser); await goJobs(s);
    check((await smKeys(s.page)).length === 1, 'nothing cached');
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_me = { data: { can: false } }; });
    await s.page.evaluate(() => hqSm.refresh()); await s.page.waitForTimeout(400);
    check((await smKeys(s.page)).length === 0, 'cache kept after removal: ' + await smKeys(s.page));
    check(!/Zz/.test(await text(s.page)), 'page still shows jobs: ' + await text(s.page));
    await s.close();
  },
  async cache_clear_api(browser) {
    const s = await open(browser); await goJobs(s);
    await s.page.evaluate(() => { localStorage.setItem('hh-smjobs:other', '{}'); hqSm.clearCache(); });
    check((await smKeys(s.page)).length === 0, 'clearCache left keys');
    await s.close();
  }
});

// ---------- Day, Week and Month views (wide screens, all trucks) ----------
const WIDE = { width: 1440, height: 900 };
const wide = (browser, o) => mgr(browser, Object.assign({ viewport: WIDE }, o || {}));
const lastArgs = async (page) => { const c = await rpcs(page, 'hub_sm_jobs'); return c[c.length - 1].args; };
const pickView = async (page, v) => { await page.click('#smjobs-root [data-sj-view="' + v + '"]'); await page.waitForTimeout(300); };
const pressed = (page) => page.$$eval('#smjobs-root [data-sj-view]', bs => bs.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.getAttribute('data-sj-view')));
// The week of Monday 2027-03-08: MGR_JOBS on Friday plus Monday (Truck B), Wednesday (Truck A) and a Thursday job to look at.
const WEEK_JOBS = () => MGR_JOBS().concat([
  mj('w1', 'Zz Monday Customer', '2027-03-08T14:00:00Z', 80, [TB]),
  mj('w2', 'Zz Wednesday Customer', '2027-03-10T15:00:00Z', 120, [TA]),
  mj('w3', 'Zz Thursday Look', '2027-03-11T15:00:00Z', 10, [AGP(5, 'Zz Tech Five')], { look: ['no_truck'] })
]);
const blocks = (page) => page.$$eval('#smjobs-root .smj-tg [data-sj-open]', bs => bs.map(b => { const r = b.getBoundingClientRect(); return { id: b.getAttribute('data-sj-open'), tag: b.tagName, label: b.getAttribute('aria-label'), text: b.innerText, top: r.top, h: r.height, left: r.left, w: r.width, col: b.closest('[data-col]').getAttribute('data-col'), cancel: b.classList.contains('is-cancel') }; }));
Object.assign(CASES, {
  async views_switch_only_for_all_trucks_wide(browser) {
    // a tech on a wide screen: no switch, the tech page as before
    let s = await open(browser, { viewport: WIDE }); await goJobs(s);
    check(!(await s.page.$('#smjobs-root [data-sj-view]')) && !!(await s.page.$('#smjobs-root [data-sj-day]')), 'tech sees the switch or lost the day strip');
    await s.close();
    // the owner previewing a tech: no switch
    s = await wide(browser, { me: Object.assign({}, ME_ALL, { owner: true }), jobs: [job()] }); await goJobs(s);
    check(!!(await s.page.$('#smjobs-root [data-sj-view]')), 'owner on a wide screen has no switch');
    await s.page.evaluate(() => hqSm.previewAs('u9', 'Zz Tech Pal')); await s.page.waitForTimeout(400);
    check(!(await s.page.$('#smjobs-root [data-sj-view]')) && /Viewing as Zz Tech Pal/.test(await text(s.page)), 'switch shown in a preview: ' + await text(s.page));
    check(!!(await s.page.$('#smjobs-root [data-sj-day]')), 'preview lost the tech layout');
    await s.close();
    // a manager under 900px: no switch, the card list for one day
    s = await mgr(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    check(!(await s.page.$('#smjobs-root [data-sj-view]')) && (await groupsOf(s.page)).length === 3, 'narrow manager page changed');
    await s.close();
    // a manager on a wide screen: Day, Week and Month, Day pressed
    s = await wide(browser, { jobs: MGR_JOBS() }); await goJobs(s);
    const v = await s.page.$$eval('#smjobs-root [data-sj-view]', bs => bs.map(b => b.tagName + ':' + b.innerText.trim() + ':' + b.getAttribute('aria-pressed')));
    check(v.join() === 'BUTTON:Day:true,BUTTON:Week:false,BUTTON:Month:false', 'switch ' + v);
    check(!(await s.page.$('#smjobs-root .smj-grp')) && !!(await s.page.$('#smjobs-root .smj-tg')), 'wide Day is not the time grid');
    noErr(s); await s.close();
  },
  async day_grid_columns_and_blocks(browser) {
    const jobs = MGR_JOBS();
    jobs.push(mj('o1', 'Zz Overlap Customer', '2027-03-12T14:30:00Z', 40, [TA], { dur: 60 }));
    jobs[4].dur = 20;   // the Quotes job: shorter than the 30 minute minimum
    const s = await wide(browser, { jobs }); await goJobs(s);
    const heads = await s.page.$$eval('#smjobs-root .smj-tg [data-col-head]', hs => hs.map(h => h.innerText.replace(/\s+/g, ' ').trim()));
    check(heads.length === 3 && /^Zz Truck A/.test(heads[0]) && /^Zz Truck B/.test(heads[1]) && /^Zz Quotes/.test(heads[2]), 'columns ' + heads.join(' | '));
    check(/3 jobs/.test(heads[0]) && heads[0].includes('$340.50') && !heads[0].includes('999'), 'Truck A head ' + heads[0]);
    check(/1 job\b/.test(heads[1]) && heads[1].includes('$50.00'), 'Truck B head ' + heads[1]);
    check(!/\$/.test(heads[2]), 'calendar column shows dollars: ' + heads[2]);
    const b = await blocks(s.page), by = (id) => b.find(x => x.id === id);
    check(b.length === 5 && !by('m3'), 'blocks ' + b.map(x => x.id));
    check(b.every(x => x.tag === 'BUTTON' && x.label && x.label.length > 10), 'blocks are not labelled buttons');
    const m2 = by('m2'), m1 = by('m1'), o1 = by('o1'), m5 = by('m5'), m4 = by('m4');
    check(m2.col === 'Zz Truck A' && m1.col === 'Zz Truck A' && m4.col === 'Zz Truck B' && m5.col === 'Zz Quotes', 'columns of blocks');
    check(/9:00 AM/.test(m2.label) && /Zz Early Customer/.test(m2.label) && /\$100\.50/.test(m2.label), 'm2 label ' + m2.label);
    check(m2.text.includes('9:00 AM') && m2.text.includes('1 hr 30 min') && m2.text.includes('Zz Early Customer') && m2.text.includes('Zzville') && m2.text.includes('$100.50'), 'm2 block text ' + m2.text);
    // 9:00 to 1:00 PM is 4 hours; a 90 minute block is three times a 30 minute one, and 20 minutes still draws as 30
    const hour = (m1.top - m2.top) / 4;
    check(hour > 40 && Math.abs((m4.top - m2.top) - hour) < 2 && Math.abs((m2.top - m5.top) - hour) < 2, 'times do not line up: ' + JSON.stringify({ hour, m2: m2.top, m4: m4.top, m5: m5.top }));
    check(Math.abs(m2.h - 1.5 * hour) < 4 && Math.abs(m5.h - 0.5 * hour) < 4, 'heights ' + m2.h + ' ' + m5.h + ' hour ' + hour);
    // overlapping jobs in one column sit side by side
    check(Math.abs(o1.w - m2.w) < 2 && Math.abs(o1.left - m2.left) > m2.w - 4 && m1.w > m2.w * 1.6, 'overlap not side by side: ' + JSON.stringify({ m2, o1, m1 }));
    const hours = await s.page.$$eval('#smjobs-root .smj-tg [data-hour]', hs => hs.map(h => h.textContent.trim()));
    check(hours[0] === '7 AM' && hours[hours.length - 1] === '6 PM' && hours.includes('12 PM'), 'hours ' + hours);
    check(!!(await s.page.$('#smjobs-root .smj-tg .smj-now')), 'no current time line on today');
    await s.page.click('#smjobs-root .smj-tg [data-sj-open="m1"]'); await s.page.waitForTimeout(400);
    const sheet = await s.page.$eval('.m3-sheet', e => e.innerText).catch(() => '');
    check(sheet.includes('Zz Late Customer') && sheet.includes('Zz Truck A'), 'sheet ' + sheet);
    noErr(s); await s.close();
  },
  async day_grid_look_empty_and_hours(browser) {
    const jobs = MGR_JOBS().concat([
      mj('e1', 'Zz Early Bird', '2027-03-12T10:30:00Z', 60, [TB], { dur: 30 }),
      mj('e2', 'Zz Night Owl', '2027-03-12T23:00:00Z', 60, [TB], { dur: 120 }),
      mj('l1', 'Zz Look Here', '2027-03-12T15:00:00Z', 10, [AGP(5, 'Zz Tech Five')], { look: ['no_truck'] })]);
    const s = await wide(browser, { jobs }); await goJobs(s);
    const hours = await s.page.$$eval('#smjobs-root .smj-tg [data-hour]', hs => hs.map(h => h.textContent.trim()));
    check(hours[0] === '5 AM' && hours[hours.length - 1] === '8 PM', 'hours not stretched: ' + hours);
    const look = await s.page.$eval('#smjobs-root .smj-look', c => ({ t: c.innerText, top: c.getBoundingClientRect().top }));
    const gridTop = await s.page.$eval('#smjobs-root .smj-tg', e => e.getBoundingClientRect().top);
    check(look.t.includes('Zz Look Here') && look.top < gridTop, 'Needs a look card not above the grid');
    check(!(await blocks(s.page)).some(x => x.id === 'l1'), 'look job also drawn in the grid');
    await s.page.click('#smjobs-root [data-sj-nav="1"]'); await s.page.waitForTimeout(300);
    const t = await text(s.page);
    check(t.includes('Nothing booked') && !(await s.page.$('#smjobs-root .smj-tg')), 'empty day: ' + t);
    await s.page.evaluate((d) => { window.__bdFx.rpc.hub_sm_jobs = { data: d }; }, [mj('t1', 'Zz Sunday Job', '2027-03-14T15:00:00Z', 10, [TA])]);
    await s.page.click('#smjobs-root [data-sj-nav="1"]'); await s.page.waitForTimeout(300);
    check(!(await s.page.$('#smjobs-root .smj-tg .smj-now')), 'current time line on a day that is not today');
    noErr(s); await s.close();
  },
  async week_view(browser) {
    const s = await wide(browser, { jobs: WEEK_JOBS() }); await goJobs(s);
    await pickView(s.page, 'week');
    const a = await lastArgs(s.page);
    check(a.p_from === '2027-03-08' && a.p_to === '2027-03-14', 'week range ' + JSON.stringify(a));
    check((await pressed(s.page)).join() === 'week', 'Week not pressed');
    check(/Week of March 8/.test(await s.page.$eval('#smjobs-root .smj-date', e => e.innerText)), 'title');
    const heads = await s.page.$$eval('#smjobs-root .smj-wk [data-sj-drill]', bs => bs.map(b => ({ k: b.getAttribute('data-sj-drill'), tag: b.tagName, l: b.getAttribute('aria-label'), today: b.closest('[data-day]').classList.contains('is-today') })));
    check(heads.map(h => h.k).join() === '2027-03-08,2027-03-09,2027-03-10,2027-03-11,2027-03-12,2027-03-13', 'days ' + heads.map(h => h.k));
    check(heads.every(h => h.tag === 'BUTTON' && /Day view/.test(h.l)) && heads.filter(h => h.today).map(h => h.k).join() === '2027-03-12', 'headings ' + JSON.stringify(heads));
    const rows = await s.page.$$eval('#smjobs-root .smj-wk [data-row]', rs => rs.map(r => ({ name: r.getAttribute('data-row'), cells: [...r.querySelectorAll('[data-cell]')].map(c => c.innerText.replace(/\s+/g, ' ').trim()), total: (r.querySelector('[data-row-total]') || {}).innerText })));
    check(rows.map(r => r.name).join() === 'Zz Truck A,Zz Truck B,Zz Quotes,Needs a look', 'rows ' + rows.map(r => r.name));
    const A = rows[0];
    check(A.cells.length === 6 && A.cells[0] === 'Open' && A.cells[1] === 'Open' && /Zz Wednesday Customer/.test(A.cells[2]) && /\$120\.00/.test(A.cells[2]), 'Truck A cells ' + JSON.stringify(A.cells));
    check(/9:00 AM Zz Early Customer/.test(A.cells[4]) && /2 jobs/.test(A.cells[4]) && /\$300\.50/.test(A.cells[4]) && !/Canceled/.test(A.cells[4]), 'Truck A Friday ' + A.cells[4]);
    check(/3 jobs/.test(A.total) && /\$420\.50/.test(A.total), 'Truck A week total ' + A.total);
    check(/Zz Monday Customer/.test(rows[1].cells[0]) && /\$130\.00/.test(rows[1].total), 'Truck B ' + JSON.stringify(rows[1]));
    check(rows[2].cells[0] === '' && !/\$/.test(rows[2].total), 'calendar row ' + JSON.stringify(rows[2]));
    check(/Zz Thursday Look/.test(rows[3].cells[3]) && rows[3].cells[0] === '', 'look row ' + JSON.stringify(rows[3]));
    const foot = await s.page.$$eval('#smjobs-root .smj-wk [data-foot]', cs => cs.map(c => c.innerText.replace(/\s+/g, ' ').trim()));
    check(foot.length === 7 && /4 jobs/.test(foot[4]) && /\$350\.50/.test(foot[4]) && /\$560\.50/.test(foot[6]) && /7 jobs/.test(foot[6]), 'day totals ' + JSON.stringify(foot));
    const sum = await text(s.page, '#smjobs-root .smj-sum');
    // Booked counts look jobs too (same as the widgets, Tim 2026-12-15); their dollars also show on the look line.
    check(/7 jobs/.test(sum) && /\$560\.50 booked/.test(sum) && /1 to look at, \$10\.00/.test(sum), 'week header numbers ' + sum);
    // each job shows its own amount next to the customer name; calendar rows never do
    const w2 = await s.page.$eval('#smjobs-root .smj-wk [data-sj-open="w2"]', b => ({ n: (b.querySelector('.r .n') || {}).innerText, p: (b.querySelector('.r .p') || {}).innerText }));
    check(w2.n === 'Zz Wednesday Customer' && w2.p === '$120.00', 'week job price ' + JSON.stringify(w2));
    const calP = await s.page.$$eval('#smjobs-root .smj-wk [data-row="Zz Quotes"] .smj-wj .p', ps => ps.length);
    check(calP === 0, 'calendar row jobs show ' + calP + ' prices');
    // a job in a cell opens the sheet
    await s.page.click('#smjobs-root .smj-wk [data-sj-open="w2"]'); await s.page.waitForTimeout(400);
    check((await s.page.$eval('.m3-sheet', e => e.innerText).catch(() => '')).includes('Zz Wednesday Customer'), 'week job sheet');
    noErr(s); await s.close();
  },
  async week_sunday_only_with_jobs(browser) {
    const s = await wide(browser, { jobs: WEEK_JOBS().concat([mj('su', 'Zz Sunday Customer', '2027-03-14T15:00:00Z', 60, [TB])]), store: { 'hh-smjobs-view': 'week' } }); await goJobs(s);
    const days = await s.page.$$eval('#smjobs-root .smj-wk [data-sj-drill]', bs => bs.map(b => b.getAttribute('data-sj-drill')));
    check(days.length === 7 && days[6] === '2027-03-14', 'Sunday missing: ' + days);
    noErr(s); await s.close();
  },
  async month_view(browser) {
    const jobs = WEEK_JOBS().concat([mj('ap', 'Zz April Customer', '2027-04-02T15:00:00Z', 70, [TA]), mj('fe', 'Zz February Customer', '2027-02-28T16:00:00Z', 30, [TB])]);
    const s = await wide(browser, { jobs }); await goJobs(s);
    await pickView(s.page, 'month');
    const a = await lastArgs(s.page);
    check(a.p_from === '2027-02-28' && a.p_to === '2027-04-03', 'month range ' + JSON.stringify(a));
    check(/March 2027/.test(await s.page.$eval('#smjobs-root .smj-date', e => e.innerText)), 'title');
    const cells = await s.page.$$eval('#smjobs-root .smj-mo [data-sj-drill]', cs => cs.map(c => ({ k: c.getAttribute('data-sj-drill'), tag: c.tagName, t: c.innerText.replace(/\s+/g, ' ').trim(), l: c.getAttribute('aria-label'), out: c.classList.contains('is-out'), today: c.classList.contains('is-today'), op: getComputedStyle(c.querySelector('.d')).opacity })));
    check(cells.length === 35 && cells[0].k === '2027-02-28' && cells[34].k === '2027-04-03', 'cells ' + cells.length + ' ' + (cells[0] || {}).k);
    const day = (k) => cells.find(c => c.k === k);
    const f = day('2027-03-12');
    check(f.tag === 'BUTTON' && f.today && /4 jobs/.test(f.t) && /\$350\.50/.test(f.t) && !/999/.test(f.t), 'Friday cell ' + JSON.stringify(f));
    check(/1 to look at/.test(day('2027-03-11').t), 'look chip ' + day('2027-03-11').t);
    check(/Friday, March 12/.test(f.l) && /4 jobs/.test(f.l), 'cell label ' + f.l);
    check(day('2027-02-28').out && day('2027-04-02').out && !f.out && Number(day('2027-04-02').op) < 1, 'outside days not dimmed');
    const sum = await text(s.page, '#smjobs-root .smj-sum');
    check(/7 jobs/.test(sum) && /\$560\.50 booked/.test(sum), 'month header numbers count days outside the month: ' + sum);
    // a day cell opens that day in Day view
    const before = (await rpcs(s.page, 'hub_sm_jobs')).length;
    await s.page.click('#smjobs-root .smj-mo [data-sj-drill="2027-03-10"]'); await s.page.waitForTimeout(300);
    check((await pressed(s.page)).join() === 'day' && /Wednesday, March 10/.test(await s.page.$eval('#smjobs-root .smj-date', e => e.innerText)), 'drill-in did not open Day');
    const calls = await rpcs(s.page, 'hub_sm_jobs');
    check(calls.length === before + 1 && calls[calls.length - 1].args.p_from === '2027-03-10' && calls[calls.length - 1].args.p_to === '2027-03-10', 'drill-in call ' + JSON.stringify(calls.slice(before)));
    check(await s.page.evaluate(() => localStorage.getItem('hh-smjobs-view')) === 'day', 'drill-in view not remembered');
    noErr(s); await s.close();
  },
  async week_drill_in(browser) {
    const s = await wide(browser, { jobs: WEEK_JOBS(), store: { 'hh-smjobs-view': 'week' } }); await goJobs(s);
    await s.page.click('#smjobs-root .smj-wk [data-sj-drill="2027-03-08"]'); await s.page.waitForTimeout(300);
    check((await pressed(s.page)).join() === 'day', 'not Day');
    const a = await lastArgs(s.page);
    check(a.p_from === '2027-03-08' && a.p_to === '2027-03-08', 'drill call ' + JSON.stringify(a));
    check((await blocks(s.page)).map(b => b.id).join() === 'w1', 'Monday blocks');
    noErr(s); await s.close();
  },
  async range_nav_and_clip(browser) {
    const s = await wide(browser, { jobs: [mj('jn', 'Zz June Customer', '2027-06-08T14:00:00Z', 60, [TA])], store: { 'hh-smjobs-view': 'week' } }); await goJobs(s);
    const nav = async (n) => { await s.page.click('#smjobs-root [data-sj-nav="' + n + '"]'); await s.page.waitForTimeout(200); };
    await nav(1); let a = await lastArgs(s.page);
    check(a.p_from === '2027-03-15' && a.p_to === '2027-03-21', 'next week ' + JSON.stringify(a));
    await nav(-1); await nav(-1); a = await lastArgs(s.page);
    check(a.p_from === '2027-03-01' && a.p_to === '2027-03-07', 'back week ' + JSON.stringify(a));
    await nav(0); a = await lastArgs(s.page);
    check(a.p_from === '2027-03-08' && a.p_to === '2027-03-14', 'Today week ' + JSON.stringify(a));
    // weeks forward to the edge: the last week is clipped at today + 90 (2027-06-10, a Thursday)
    await s.page.evaluate(() => { for (let i = 0; i < 30; i++) { const b = document.querySelector('#smjobs-root [data-sj-nav="1"]'); if (b && !b.disabled) b.click(); } });
    await s.page.waitForTimeout(300); a = await lastArgs(s.page);
    check(a.p_from === '2027-06-07' && a.p_to === '2027-06-10', 'last week ' + JSON.stringify(a));
    check(await s.page.$eval('#smjobs-root [data-sj-nav="1"]', b => b.disabled), 'Next not disabled in the last week');
    const off = await s.page.$$eval('#smjobs-root .smj-wk [data-day]', ds => ds.map(d => d.getAttribute('data-day') + ':' + d.classList.contains('is-off')));
    check(off.includes('2027-06-10:false') && off.includes('2027-06-11:true'), 'days past the window not dimmed: ' + off);
    // months: back to the edge, clipped at today - 90 (2026-12-12)
    await pickView(s.page, 'month'); await nav(0);
    await s.page.evaluate(() => { for (let i = 0; i < 10; i++) { const b = document.querySelector('#smjobs-root [data-sj-nav="-1"]'); if (b && !b.disabled) b.click(); } });
    await s.page.waitForTimeout(300); a = await lastArgs(s.page);
    check(a.p_from === '2026-12-12' && a.p_to === '2027-01-02', 'first month ' + JSON.stringify(a));
    check(await s.page.$eval('#smjobs-root [data-sj-nav="-1"]', b => b.disabled), 'Back not disabled in the first month');
    check(/December 2026/.test(await s.page.$eval('#smjobs-root .smj-date', e => e.innerText)), 'first month title');
    const dim = await s.page.$$eval('#smjobs-root .smj-mo [data-sj-drill]', cs => cs.map(c => c.getAttribute('data-sj-drill') + ':' + c.disabled));
    check(dim.includes('2026-12-11:true') && dim.includes('2026-12-12:false'), 'days before the window open: ' + dim.slice(0, 16));
    await nav(1); a = await lastArgs(s.page);
    check(a.p_from === '2026-12-27' && a.p_to === '2027-02-06', 'January ' + JSON.stringify(a));
    const all = await rpcs(s.page, 'hub_sm_jobs');
    check(!all.some(c => c.args.p_from < '2026-12-12' || c.args.p_to > '2027-06-10' || c.args.p_from > c.args.p_to), 'asked past the window: ' + JSON.stringify(all.map(c => c.args)));
    noErr(s); await s.close();
  },
  async canceled_in_views(browser) {
    const s = await wide(browser, { jobs: WEEK_JOBS() }); await goJobs(s);
    check(!(await blocks(s.page)).some(b => b.id === 'm3'), 'canceled block shown at first');
    await s.page.click('#smjobs-root [data-sj="cancel"]'); await s.page.waitForTimeout(200);
    const b = (await blocks(s.page)).find(x => x.id === 'm3');
    check(b && b.cancel && /Canceled/i.test(b.label), 'canceled block ' + JSON.stringify(b));
    const deco = await s.page.$eval('#smjobs-root .smj-tg [data-sj-open="m3"]', e => getComputedStyle(e.querySelector('.n')).textDecorationLine);
    check(deco === 'line-through', 'block not struck through: ' + deco);
    const headA = await s.page.$eval('#smjobs-root .smj-tg [data-col-head]', h => h.innerText);
    check(headA.includes('$300.50') && /2 jobs/.test(headA), 'canceled counted in the column: ' + headA);
    check(/\$350\.50 booked/.test(await text(s.page, '#smjobs-root .smj-sum')), 'canceled counted in the header');
    await pickView(s.page, 'week');
    const fri = await s.page.$eval('#smjobs-root .smj-wk [data-row="Zz Truck A"] [data-cell="2027-03-12"]', c => ({ t: c.innerText, d: getComputedStyle(c.querySelector('.is-cancel')).textDecorationLine }));
    check(/Zz Canceled Customer/.test(fri.t) && fri.d.includes('line-through') && /2 jobs/.test(fri.t) && /\$300\.50/.test(fri.t), 'week canceled ' + JSON.stringify(fri));
    await pickView(s.page, 'month');
    const cell = await s.page.$eval('#smjobs-root .smj-mo [data-sj-drill="2027-03-12"]', c => c.innerText.replace(/\s+/g, ' '));
    check(/4 jobs/.test(cell) && /\$350\.50/.test(cell) && /1 canceled/.test(cell), 'month canceled ' + cell);
    await s.page.click('#smjobs-root [data-sj="cancel"]'); await s.page.waitForTimeout(200);
    check(!/canceled/.test(await s.page.$eval('#smjobs-root .smj-mo [data-sj-drill="2027-03-12"]', c => c.innerText)), 'canceled count shown with the toggle off');
    noErr(s); await s.close();
  },
  async view_remembered(browser) {
    let s = await wide(browser, { jobs: WEEK_JOBS() }); await goJobs(s);
    await pickView(s.page, 'month');
    check(await s.page.evaluate(() => localStorage.getItem('hh-smjobs-view')) === 'month', 'view not saved');
    const keys = await s.page.evaluate(() => Object.keys(localStorage).filter(k => /smjobs|sm-jobs/i.test(k)));
    check(keys.join() === 'hh-smjobs-view', 'stored keys ' + keys);
    await s.close();
    s = await wide(browser, { jobs: WEEK_JOBS(), store: { 'hh-smjobs-view': 'month' } }); await goJobs(s);
    const calls = await rpcs(s.page, 'hub_sm_jobs');
    check(calls.length === 1 && calls[0].args.p_from === '2027-02-28' && (await pressed(s.page)).join() === 'month', 'month not remembered: ' + JSON.stringify(calls.map(c => c.args)));
    await s.close();
    s = await wide(browser, { jobs: WEEK_JOBS(), store: { 'hh-smjobs-view': '<b>zz</b>' } }); await goJobs(s);
    check((await pressed(s.page)).join() === 'day' && (await rpcs(s.page, 'hub_sm_jobs'))[0].args.p_to === '2027-03-12', 'bad stored value not ignored');
    noErr(s); await s.close();
  },
  async one_call_per_range(browser) {
    const s = await wide(browser, { jobs: WEEK_JOBS() }); await goJobs(s);
    const n = async () => (await rpcs(s.page, 'hub_sm_jobs')).length;
    check(await n() === 1, 'calls on open ' + await n());
    await s.page.click('#smjobs-root [data-sj="cancel"]'); await s.page.waitForTimeout(200);
    await pickView(s.page, 'day');
    check(await n() === 1, 'Show Canceled or the pressed view called again: ' + await n());
    await pickView(s.page, 'week'); check(await n() === 2, 'week ' + await n());
    await pickView(s.page, 'month'); check(await n() === 3, 'month ' + await n());
    // narrowing the window shows the card list for the day (one call), widening returns to Month (one call)
    await s.page.setViewportSize({ width: 860, height: 900 }); await s.page.waitForTimeout(400);
    check(!(await s.page.$('#smjobs-root [data-sj-view]')) && (await groupsOf(s.page)).length === 3, 'narrow page is not the card list');
    let c = await rpcs(s.page, 'hub_sm_jobs');
    check(c.length === 4 && c[3].args.p_from === '2027-03-12' && c[3].args.p_to === '2027-03-12', 'narrow call ' + JSON.stringify(c.map(x => x.args)));
    await s.page.setViewportSize({ width: 1100, height: 900 }); await s.page.waitForTimeout(400);
    c = await rpcs(s.page, 'hub_sm_jobs');
    check(c.length === 5 && c[4].args.p_from === '2027-02-28' && (await pressed(s.page)).join() === 'month', 'wide again ' + JSON.stringify(c.map(x => x.args)));
    await s.page.setViewportSize({ width: 1300, height: 900 }); await s.page.waitForTimeout(300);
    check(await n() === 5, 'resize inside wide called again');
    noErr(s); await s.close();
  },
  async slow_old_range_never_paints(browser) {
    const old = [mj('old', 'Zz Slow Old Customer', '2027-03-12T15:00:00Z', 10, [TA])];
    const s = await wide(browser, { rpc: { hub_sm_jobs: { seq: [{ data: old, delay: 1200 }, { data: WEEK_JOBS() }] } } });
    await goJobs(s);
    await pickView(s.page, 'week');
    await s.page.waitForTimeout(1300);
    const t = await text(s.page);
    check(!t.includes('Zz Slow Old Customer') && t.includes('Zz Monday Customer') && (await pressed(s.page)).join() === 'week', 'old range painted: ' + t);
    noErr(s); await s.close();
  },
  async many_trucks_scroll_inside(browser) {
    const jobs = [];
    for (let i = 1; i <= 7; i++) jobs.push(mj('t' + i, 'Zz Customer With A Rather Long Name ' + i, '2027-03-12T1' + (3 + (i % 5)) + ':00:00Z', 100 * i, [AGT(30 + i, 'ZZ T' + i, 'Zz Truck ' + i)]));
    for (const width of [1100, 1440]) {
      for (const v of ['day', 'week', 'month']) {
        const s = await wide(browser, { viewport: { width, height: 900 }, jobs, store: { 'hh-smjobs-view': v } }); await goJobs(s);
        const r = await s.page.evaluate(() => { const g = document.querySelector('#smjobs-root .smj-scroll'); return { page: [document.documentElement.scrollWidth, window.innerWidth], g: g && [g.scrollWidth, g.clientWidth] }; });
        check(r.page[0] === r.page[1], width + ' ' + v + ': the page scrolls sideways ' + r.page);
        check(r.g, width + ' ' + v + ': no scroll box');
        // 1440: 7 trucks scroll inside the box. Under 1180 (iPad, Duo inner screen) Day and Week fit the width instead.
        if (v === 'day' && width >= 1180) check(r.g[0] > r.g[1], width + ' day: 7 trucks fit without scrolling? ' + r.g);
        if (width < 1180 && v !== 'month') check(r.g[0] <= r.g[1] + 1, width + ' ' + v + ': scrolls sideways at a compact width ' + r.g);
        // text is cut with an ellipsis, never spilling out of a block
        const spill = await s.page.$$eval('#smjobs-root .smj-scroll [data-sj-open]', bs => bs.filter(b => b.scrollWidth > b.clientWidth + 1).length);
        check(spill === 0, width + ' ' + v + ': ' + spill + ' blocks overflow');
        noErr(s); await s.close();
      }
    }
  },
  async views_keyboard(browser) {
    const s = await wide(browser, { jobs: WEEK_JOBS() }); await goJobs(s);
    await s.page.focus('#smjobs-root [data-sj-view="week"]'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(300);
    check((await pressed(s.page)).join() === 'week', 'Enter on Week');
    const f = await s.page.evaluate(() => { const a = document.activeElement; return a && a.getAttribute('data-sj-view'); });
    check(f === 'week', 'focus lost after switching: ' + f);
    await s.page.focus('#smjobs-root .smj-wk [data-sj-drill="2027-03-12"]');
    const ring = await s.page.evaluate(() => { const cs = getComputedStyle(document.activeElement); return cs.outlineStyle + ' ' + cs.outlineWidth; });
    check(/solid 2px/.test(ring), 'no visible focus ring: ' + ring);
    await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(300);
    check((await pressed(s.page)).join() === 'day', 'Enter on a week heading');
    noErr(s); await s.close();
  }
});
// ---------- Cary account (jobs from the second ServiceMinder account carry acct 'cary') ----------
Object.assign(CASES, {
  async cary_tag(browser) {
    const jobs = [job(), job({ id: 'zz-2', acct: 'cary', start: '2027-03-12T16:00:00Z', service: 'Zz Cary Wash' }), job({ id: 'zz-3', acct: 'durham', start: '2027-03-12T18:00:00Z' })];
    const s = await open(browser, { jobs }); await goJobs(s);
    const tags = await s.page.$$eval('#smjobs-root .smj-card', cs => cs.map(c => [c.getAttribute('data-sj-job'), !!c.querySelector('[data-sj-acct="cary"]')]));
    check(JSON.stringify(tags) === JSON.stringify([['zz-1', false], ['zz-2', true], ['zz-3', false]]), 'tech cards: ' + JSON.stringify(tags));
    check(/Cary/.test(await s.page.$eval('#smjobs-root [data-sj-job="zz-2"] .smj-top', e => e.innerText)), 'no Cary text on the card');
    noErr(s); await s.close();
    // Manager list rows (narrow) carry the tag; on a wide screen it shows in the job's detail panel.
    const m = await mgr(browser, { jobs });
    await goJobs(m);
    const rows = await m.page.$$eval('#smjobs-root .smj-row[data-sj-open]', rs => rs.map(r => [r.getAttribute('data-sj-open'), !!r.querySelector('[data-sj-acct="cary"]')]));
    check(rows.some(r => r[0] === 'zz-2' && r[1]) && rows.filter(r => r[1]).every(r => r[0] === 'zz-2'), 'manager rows: ' + JSON.stringify(rows));
    noErr(m); await m.close();
    const w = await wide(browser, { jobs });
    await goJobs(w);
    await w.page.click('#smjobs-root [data-sj-open="zz-2"]'); await w.page.waitForTimeout(400);
    check(!!(await w.page.$('[data-sj-job="zz-2"] [data-sj-acct="cary"]')), 'no Cary tag in the wide detail panel');
    noErr(w); await w.close();
  }
});
// ---------- Header numbers match the widgets (Tim, 2026-12-15) ----------
Object.assign(CASES, {
  async estimates_and_look_in_header(browser) {
    const jobs = [job(),
      job({ id: 'zz-e', start: '2027-03-12T16:00:00Z', service: 'Zz Estimate', total: 75, agents: [AG(9, 'QUOTES', 'truck')] }),
      job({ id: 'zz-l', start: '2027-03-12T18:00:00Z', total: 30, agents: [AG(3, 'Zz Truck', 'truck')], look: ['no_person'] })];
    const s = await wide(browser, { jobs }); await goJobs(s);
    const sum = await text(s.page, '#smjobs-root .smj-sum');
    check(/^2 jobs/.test(sum) && /\$250\.50 booked/.test(sum) && /1 estimate\b/.test(sum) && /1 to look at, \$30\.00/.test(sum), 'header ' + sum);
    noErr(s); await s.close();
  }
});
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
