// Time Off: who approves what, and no weekends, in demo mode (?demo is Jordan, an admin; ?demo=tech a field tech; the
// manager cases switch the demo to Casey, a manager). Mirrors the database rules in
// docs/migrations/20261213120000_timeoff_approval_rules.sql (tested against the live schema, rolled back, by
// tests/timeoff/db-test.sql). Nothing reaches Supabase.
// Run: PORT=8931 node tests/timeoff/timeoff-test.js [case,...]   SHOTS=dir also saves screenshots.
const { chromium } = require('playwright');
const path = require('path');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8931);
const SHOTS = process.env.SHOTS || '';
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const sleep = (p, ms) => p.waitForTimeout(ms);
async function done(d) { await d.close(); check(!supabaseHits(d.requests).length, 'supabase requests'); check(!d.errors.length, 'errors ' + d.errors.join(' | ')); }
// Every snackbar message shown from now on.
async function spySnacks(p) {
  await p.evaluate(() => {
    window.__snacks = [];
    const o = window.hhSnack; window.hhSnack = function (m) { window.__snacks.push(String(m)); return o && o.apply(this, arguments); };
    const t = window.showToast; window.showToast = function (m) { window.__snacks.push(String(m)); return t && t.apply(this, arguments); };
  });
}
const snacks = (p) => p.evaluate(() => (window.__snacks || []).join(' | '));
async function openTimeOff(p) { await p.evaluate(() => goTo('timeoff')); await sleep(p, 1200); }
// Open the request sheet two months ahead (clear of the 2-week notice) and list the picker's days.
async function openPicker(p) {
  await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
  await p.evaluate(() => { changeMonth(1); changeMonth(1); }); await sleep(p, 300);
  return p.$$eval('#cal-grid .to-d[data-dk]', (b) => b.map((x) => ({ dk: x.dataset.dk, off: !!x.getAttribute('aria-disabled'), wk: x.classList.contains('is-wk') })));
}
const wd = (dk) => { const [y, m, d] = dk.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
// Become Casey Morgan (role manager) in the running demo: the fake client's "me" and the app's signed-in user.
async function becomeManager(p) {
  const who = await p.evaluate(() => {
    const c = HQDemo.store.hub_staff.find((s) => s.role === 'manager');
    Object.assign(HQDemo.me, c);
    Object.assign(window.authUser, { uid: c.user_id, username: c.display_name, role: 'manager', email: c.email });
    HQDemo.emit('hub_time_off_requests', 'UPDATE', {}, {});
    return c;
  });
  await sleep(p, 900);
  return who;
}

const CASES = {
  // Saturdays and Sundays are greyed out and can't be picked; a drag from Friday to Monday picks 2 days (16 hrs).
  async weekends_blocked(browser, base) {
    for (const path of ['/?demo', '/?demo=tech']) {
      const d = await openDemo(browser, { base, path, viewport: DESK, wait: 1500 });
      const p = d.page;
      await openTimeOff(p);
      const days = await openPicker(p);
      const weekend = days.filter((x) => wd(x.dk) % 6 === 0);
      check(weekend.length >= 8 && weekend.every((x) => x.off && x.wk), path + ' weekend days not all disabled ' + JSON.stringify(weekend.filter((x) => !x.off)));
      check(days.filter((x) => wd(x.dk) % 6 !== 0).some((x) => !x.off), path + ' no open weekdays');
      // a tap on a Saturday does nothing
      await p.click('#cal-grid .to-d[data-dk="' + weekend[0].dk + '"]', { force: true }); await sleep(p, 150);
      check(await p.evaluate(() => document.querySelector('#selected-count').textContent) === 'No days picked', path + ' Saturday got picked');
      // drag Friday -> Monday across the weekend
      const fri = days.find((x) => wd(x.dk) === 5 && !x.off && days.find((y) => y.dk > x.dk && wd(y.dk) === 1 && !y.off));
      const mon = days.find((y) => y.dk > fri.dk && wd(y.dk) === 1);
      const box = async (dk) => p.$eval('#cal-grid .to-d[data-dk="' + dk + '"]', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      const a = await box(fri.dk), b = await box(mon.dk);
      // Fri, Sat, then Sun and Mon on the next row: one pointer move per day, so nothing in between is crossed.
      await p.mouse.move(a.x, a.y); await p.mouse.down();
      const sat = await box(days.find((x) => x.dk > fri.dk && wd(x.dk) === 6).dk), sun = await box(days.find((x) => x.dk > fri.dk && wd(x.dk) === 0).dk);
      await p.mouse.move(sat.x, sat.y); await p.mouse.move(sun.x, sun.y); await p.mouse.move(b.x, b.y); await p.mouse.up();
      await sleep(p, 200);
      const picked = await p.evaluate(() => ({ count: document.querySelector('#selected-count').textContent, rows: [...document.querySelectorAll('#chips-container .to-picked-row span')].map((e) => e.textContent) }));
      check(/^2 days · 16 hrs$/.test(picked.count) && picked.rows.length === 2 && !picked.rows.some((t) => /Sat|Sun/.test(t)), path + ' drag across the weekend picked ' + JSON.stringify(picked));
      // the hint says so
      check(/Weekends are off/.test(await p.textContent('#to-req-dlg .to-hint')), 'hint');
      await done(d);
    }
  },

  // An admin's own request is approved straight away: "Add Time Off", then "Time Off Approved".
  async admin_own_request_approved(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await openTimeOff(p); await spySnacks(p);
    const days = await openPicker(p);
    const dk = days.find((x) => !x.off).dk;
    await p.click('#cal-grid .to-d[data-dk="' + dk + '"]'); await sleep(p, 150);
    const ui = await p.evaluate(() => ({ label: document.getElementById('submit-label').textContent, warn: document.getElementById('req-warnings').innerText }));
    check(/Add Time Off/i.test(ui.label), 'submit label ' + ui.label);
    check(/approved as soon as you add it/.test(ui.warn), 'admin note ' + ui.warn);
    await p.evaluate(() => submitRequest()); await sleep(p, 1000);
    if (await p.$('.hq-dlg')) { await p.click('.hq-dlg-ok'); await sleep(p, 800); }
    const row = await p.evaluate((dk) => HQDemo.store.hub_time_off_requests.find((r) => (r.data.dates || []).includes(dk) && r.data.staff_id === authUser.uid), dk);
    check(row && row.status === 'approved' && row.data.autoApproved, 'saved row ' + JSON.stringify(row));
    const s = await snacks(p);
    check(/Time Off Approved, 1 day/.test(s), 'snack ' + s);
    // shown as Approved in Your time off, and nothing waits in Review for it
    const mine = await p.$$eval('#my-requests-list .to-pr', (r) => r.map((e) => e.innerText).join(' || '));
    check(/Approved/.test(mine), 'my list ' + mine);
    check(!(await p.evaluate((id) => document.querySelector('#to-rv') && document.querySelector('#to-rv').innerHTML.includes(id), row.id)), 'in review');
    await done(d);
  },

  // An admin filing for a tech: approved at once, the snack names them.
  async admin_files_for_tech(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await openTimeOff(p); await spySnacks(p);
    await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
    const other = await p.evaluate(() => { const s = document.getElementById('emp-select'); const o = [...s.options].find((x) => !/\(you\)/.test(x.textContent) && HQDemo.store.hub_staff.find((t) => t.user_id === x.value && t.role === 'field')); s.value = o.value; s.dispatchEvent(new Event('change')); window.onEmployeeChange && window.onEmployeeChange(); return { id: o.value, name: o.textContent }; });
    await p.evaluate(() => { changeMonth(1); changeMonth(1); }); await sleep(p, 300);
    const dk = await p.$eval('#cal-grid .to-d[data-dk]:not([aria-disabled])', (b) => b.dataset.dk);
    await p.click('#cal-grid .to-d[data-dk="' + dk + '"]');
    await p.evaluate(() => submitRequest()); await sleep(p, 1000);
    if (await p.$('.hq-dlg')) { await p.click('.hq-dlg-ok'); await sleep(p, 800); }
    const row = await p.evaluate(({ dk, id }) => HQDemo.store.hub_time_off_requests.find((r) => (r.data.dates || []).includes(dk) && r.data.staff_id === id), { dk, id: other.id });
    check(row && row.status === 'approved', 'row ' + JSON.stringify(row));
    const s = await snacks(p);
    check(s.includes('Time Off Approved for ' + other.name), 'snack ' + s);
    await done(d);
  },

  // The admin sees the manager's own request (Casey) with Approve / Decline and can approve it.
  async admin_approves_manager(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await openTimeOff(p);
    await p.evaluate(() => window.hqTimeoffPane('review')); await sleep(p, 600);
    const html = await p.$eval('#mgr-req-list', (e) => e.innerHTML);
    check(/Casey Morgan/.test(html), 'Casey missing from review');
    const caseyBtns = await p.evaluate(() => { const it = [...document.querySelectorAll('#mgr-req-list .req-item')].find((e) => /Casey Morgan/.test(e.innerText)); return !!(it && it.querySelector('.btn-approve')); });
    check(caseyBtns, 'admin has no Approve on the manager request');
    await p.evaluate(() => { window.timeoffDecisionNotes = window.timeoffDecisionNotes || {}; });
    await p.evaluate(() => { approveReq('to-14'); }); await sleep(p, 1200);
    const dlg = await p.$('.hq-dlg'); if (dlg) { await p.click('.hq-dlg-ok'); await sleep(p, 800); }
    check(await p.evaluate(() => HQDemo.store.hub_time_off_requests.find((r) => r.id === 'to-14').status) === 'approved', 'not approved');
    await done(d);
  },

  // A manager: their own request shows "Waiting on an admin" and no buttons; the database refuses it anyway;
  // techs' requests keep Approve / Decline and the manager can decide them.
  async manager_rules(browser, base) {
    for (const vp of [DESK, PHONE]) {
      const d = await openDemo(browser, { base, viewport: vp, wait: 1500 });
      const p = d.page;
      await openTimeOff(p);
      const casey = await becomeManager(p);
      await p.evaluate(() => window.hqTimeoffPane('review')); await sleep(p, 700);
      await spySnacks(p);
      const st = await p.evaluate((cid) => {
        const items = [...document.querySelectorAll('#mgr-req-list .req-item')];
        const own = items.find((e) => /Casey Morgan/.test(e.innerText));
        const tech = items.filter((e) => !/Casey Morgan/.test(e.innerText) && e.classList.contains('is-pending'));
        const rv = document.getElementById('to-rv');
        return { own: own && { btn: !!own.querySelector('.btn-approve, .btn-deny'), text: own.innerText }, techBtns: tech.length && tech.every((e) => !!e.querySelector('.btn-approve')),
          rvOwn: rv ? [...rv.querySelectorAll('.to-rv-req')].filter((e) => /Casey Morgan/.test(e.innerText)).map((e) => ({ btn: !!e.querySelector('[data-to-rv]'), wait: (e.querySelector('.to-rv-wait') || {}).textContent })) : [],
          head: rv ? rv.querySelector('.pc-h').textContent : '',
          want: HQDemo.store.hub_time_off_requests.filter((r) => r.status === 'pending' && r.data.staff_id !== cid && r.data.type !== 'sick').length };
      }, casey.user_id);
      check(st.own && !st.own.btn && /Waiting on an admin/.test(st.own.text), vp.width + ' own request row ' + JSON.stringify(st.own));
      check(st.techBtns, vp.width + ' tech requests lost their buttons');
      check(st.rvOwn.length === 1 && !st.rvOwn[0].btn && st.rvOwn[0].wait === 'Waiting on an admin', vp.width + ' Waiting on you list ' + JSON.stringify(st.rvOwn));
      check(st.want > 0 && st.head.startsWith(st.want + ' '), vp.width + ' waiting count should be the ' + st.want + ' tech requests: ' + st.head);
      // calling approve anyway: refused with a message, nothing changes
      await p.evaluate(() => { approveReq('to-14'); }); await sleep(p, 400);
      check(/can.t approve or decline your own/.test(await snacks(p)), 'no refusal snack: ' + await snacks(p));
      const db = await p.evaluate(async () => (await HubDB.client.from('hub_time_off_requests').update({ status: 'approved' }).eq('id', 'to-14')).error);
      check(db && /own time off/.test(db.message), 'demo database let a manager approve their own: ' + JSON.stringify(db));
      check(await p.evaluate(() => HQDemo.store.hub_time_off_requests.find((r) => r.id === 'to-14').status) === 'pending', 'own request changed');
      // the manager approves a tech's request
      const techId = await p.evaluate(() => HQDemo.store.hub_time_off_requests.find((r) => r.status === 'pending' && HQDemo.store.hub_staff.find((s) => s.user_id === r.data.staff_id && s.role === 'field')).id);
      await p.evaluate((id) => { approveReq(id); }, techId); await sleep(p, 1200);
      const dlg = await p.$('.hq-dlg'); if (dlg) { await p.click('.hq-dlg-ok'); await sleep(p, 800); }
      check(await p.evaluate((id) => HQDemo.store.hub_time_off_requests.find((r) => r.id === id).status, techId) === 'approved', 'tech request not approved by the manager');
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'manager-review-' + vp.width + '.png') });
      await done(d);
    }
  },

  // A manager files their own time off: it stays pending, the sheet and the snack say an admin decides.
  async manager_files_own(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await openTimeOff(p);
    await becomeManager(p);
    await p.evaluate(() => window.hqTimeoffPane('mine')); await sleep(p, 300);
    await spySnacks(p);
    await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
    await p.evaluate(() => { const s = document.getElementById('emp-select'); s.value = authUser.uid; window.onEmployeeChange && window.onEmployeeChange(); changeMonth(1); changeMonth(1); }); await sleep(p, 300);
    const dk = await p.$eval('#cal-grid .to-d[data-dk]:not([aria-disabled])', (b) => b.dataset.dk);
    await p.click('#cal-grid .to-d[data-dk="' + dk + '"]'); await sleep(p, 150);
    const warn = await p.$eval('#req-warnings', (e) => e.innerText);
    check(/An admin approves your time off/.test(warn), 'sheet note ' + warn);
    check(/Submit Request/i.test(await p.textContent('#submit-label')), 'label');
    await p.evaluate(() => submitRequest()); await sleep(p, 1000);
    if (await p.$('.hq-dlg')) { await p.click('.hq-dlg-ok'); await sleep(p, 800); }
    const row = await p.evaluate((dk) => HQDemo.store.hub_time_off_requests.find((r) => (r.data.dates || []).includes(dk) && r.data.staff_id === authUser.uid), dk);
    check(row && row.status === 'pending', 'row ' + JSON.stringify(row));
    check(/An admin decides it/.test(await snacks(p)), 'snack ' + await snacks(p));
    await done(d);
  },

  // A tech's request stays pending (a manager decides it); weekend dates sent anyway are dropped by the database.
  async tech_request_and_db_weekends(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo=tech', viewport: PHONE, wait: 1500 });
    const p = d.page;
    await openTimeOff(p); await spySnacks(p);
    const days = await openPicker(p);
    const dk = days.find((x) => !x.off).dk;
    await p.click('#cal-grid .to-d[data-dk="' + dk + '"]'); await sleep(p, 150);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'tech-picker-390.png') });
    await p.evaluate(() => submitRequest()); await sleep(p, 1000);
    if (await p.$('.hq-dlg')) { await p.click('.hq-dlg-ok'); await sleep(p, 800); }
    check(/when a manager decides/.test(await snacks(p)), 'snack ' + await snacks(p));
    const r = await p.evaluate(async () => {
      const fri = '2027-01-08', sat = '2027-01-09', sun = '2027-01-10', mon = '2027-01-11';
      const a = await HubDB.client.from('hub_time_off_requests').insert({ id: 'qa-wk', status: 'pending', data: { staff_id: authUser.uid, dates: [fri, sat, sun, mon], date: fri, hours: 32 } });
      const b = await HubDB.client.from('hub_time_off_requests').insert({ id: 'qa-wk2', status: 'pending', data: { staff_id: authUser.uid, dates: [sat, sun], date: sat, hours: 16 } });
      const c = await HubDB.client.from('hub_time_off_requests').update({ status: 'approved' }).eq('id', 'qa-wk');
      const row = HQDemo.store.hub_time_off_requests.find((x) => x.id === 'qa-wk');
      return { a: a.error, b: b.error && b.error.message, c: c.error && c.error.message, dates: row.data.dates, hours: row.data.hours, status: row.status };
    });
    check(!r.a && JSON.stringify(r.dates) === '["2027-01-08","2027-01-11"]' && r.hours === 16, 'weekend drop ' + JSON.stringify(r));
    check(/weekdays only/.test(r.b || ''), 'weekend-only accepted ' + JSON.stringify(r));
    check(/own time off/.test(r.c || '') && r.status === 'pending', 'tech approved own ' + JSON.stringify(r));
    await done(d);
  },

  // Mark Out Sick: the range calendar greys out weekends; a Friday to Monday range saves the two weekdays.
  async sick_weekdays(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await openTimeOff(p);
    await p.evaluate(() => window.hqTimeoffPane('review')); await sleep(p, 400);
    await p.evaluate(() => markOutSick()); await sleep(p, 500);
    await p.click('#hq-sick-cal [data-hdp-step="1"]'); await sleep(p, 150);
    const cells = await p.$$eval('#hq-sick-cal [data-hdp]', (b) => b.map((x) => ({ dk: x.dataset.hdp, off: x.classList.contains('is-off') && x.getAttribute('aria-disabled') === 'true' })));
    const wk = cells.filter((c) => wd(c.dk) % 6 === 0);
    check(wk.length >= 8 && wk.every((c) => c.off) && cells.filter((c) => wd(c.dk) % 6 !== 0).every((c) => !c.off), 'weekend cells ' + JSON.stringify(cells.filter((c) => (wd(c.dk) % 6 === 0) !== c.off)));
    // a tap on a weekend does nothing
    const sum0 = await p.textContent('#hq-sick-sum');
    await p.click('#hq-sick-cal [data-hdp="' + wk[0].dk + '"]', { force: true }); await sleep(p, 100);
    check(await p.textContent('#hq-sick-sum') === sum0, 'weekend tap changed the range');
    const fri = cells.find((c) => wd(c.dk) === 5 && cells.some((x) => x.dk > c.dk && wd(x.dk) === 1));
    const mon = cells.find((c) => c.dk > fri.dk && wd(c.dk) === 1);
    await p.click('#hq-sick-cal [data-hdp="' + fri.dk + '"]'); await sleep(p, 100);
    check(/^1 weekday/.test(await p.textContent('#hq-sick-sum')), 'one tap ' + await p.textContent('#hq-sick-sum'));
    await p.click('#hq-sick-cal [data-hdp="' + mon.dk + '"]'); await sleep(p, 100);
    check(/^2 weekdays/.test(await p.textContent('#hq-sick-sum')), 'range sum ' + await p.textContent('#hq-sick-sum'));
    const who = await p.evaluate(() => { const s = document.getElementById('hq-sick-who'); s.value = s.options[1].value; return s.value; });
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'sick-1440.png') });
    await p.click('#hq-sick-dlg [data-save]'); await sleep(p, 900);
    const row = await p.evaluate((who) => HQDemo.store.hub_time_off_requests.filter((r) => r.data.type === 'sick' && r.data.staff_id === who).pop(), who);
    check(row && JSON.stringify(row.data.dates) === JSON.stringify([fri.dk, mon.dk]), 'sick dates ' + JSON.stringify(row && row.data.dates));
    await done(d);
  },
};

(async () => {
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let fail = 0;
  try {
    for (const [name, fn] of Object.entries(CASES)) {
      if (only.length && !only.includes(name)) continue;
      try { await fn(browser, srv.base); console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
    }
  } finally { await browser.close(); srv.stop(); }
  console.log(fail ? fail + ' failed' : 'all passed');
  process.exit(fail ? 1 : 0);
})();
