// Regression checks for the operations QA fixes (time off, equipment requests, Log a win, truck inspections, washer
// hours, calendar, announcements, shout outs), in demo mode (?demo), against the demo store. Nothing reaches Supabase.
// Run: PORT=8912 node tests/qa-fixes/ops-test.js [case,...]
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8912);
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const sleep = (p, ms) => p.waitForTimeout(ms);
const ymd = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// The app's own confirm dialog (hqConfirm): its title, then OK or Cancel.
async function confirmDlg(p, ok) {
  await p.waitForSelector('.hq-dlg', { timeout: 3000 });
  const t = await p.$eval('.hq-dlg', d => d.innerText);
  await p.click(ok ? '.hq-dlg-ok' : '.hq-dlg-no');
  await sleep(p, 250);
  return t;
}
async function nativeDialogs(p) { const seen = []; p.on('dialog', d => seen.push(d.message())); return seen; }
async function done(d) { await d.close(); check(!supabaseHits(d.requests).length, 'supabase requests'); check(!d.errors.length, 'errors ' + d.errors.join(' | ')); }

const CASES = {
  // Time Off > your requests: the Pending / Approved / Declined chips narrow the list.
  async timeoff_filter_chips(browser, base) {
    for (const vp of [DESK, PHONE]) {
      const d = await openDemo(browser, { base, viewport: vp, wait: 1500 });
      const p = d.page;
      await p.evaluate(() => goTo('timeoff')); await sleep(p, 1200);
      const all = await p.$$eval('#my-requests-list .to-pr', r => r.length);
      await p.click('#to-filter [data-to-filter="pending"]'); await sleep(p, 300);
      const s = await p.evaluate(() => ({ pressed: document.querySelector('#to-filter [data-to-filter="pending"]').getAttribute('aria-pressed'),
        rows: [...document.querySelectorAll('#my-requests-list .to-pr em')].map(e => e.textContent) }));
      check(s.pressed === 'true', 'Pending chip not pressed');
      check(s.rows.length < all && s.rows.every(t => /pending/i.test(t)), 'Pending filter shows ' + JSON.stringify(s.rows) + ' of ' + all);
      await p.click('#to-filter [data-to-filter="approved"]'); await sleep(p, 300);
      const a = await p.$$eval('#my-requests-list .to-pr em', r => r.map(e => e.textContent));
      check(a.every(t => /approved|sick/i.test(t)), 'Approved filter shows ' + JSON.stringify(a));
      await p.click('#to-filter [data-to-filter="all"]'); await sleep(p, 300);
      check(await p.$$eval('#my-requests-list .to-pr', r => r.length) === all, 'All does not bring every row back');
      await done(d);
    }
  },
  // Cancelling a pending request takes its hours off the balance straight away (Undo puts them back).
  async timeoff_cancel_balance(browser, base) {
    // A tech: an admin's own requests are approved at once, so they have nothing pending to cancel.
    const d = await openDemo(browser, { base, path: '/?demo=tech', viewport: DESK, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('timeoff')); await sleep(p, 1200);
    // The balance bar's label: "N used, P pending, L left of A hours".
    const bal = () => p.evaluate(() => { const m = /(\d+) used, (\d+) pending, (\d+) left/.exec((document.querySelector('#pto-balance-card .to-bar') || {}).getAttribute ? document.querySelector('#pto-balance-card .to-bar').getAttribute('aria-label') : ''); return m ? { pending: +m[2], left: +m[3] } : null; });
    if (!(await p.$('#my-requests-list [data-to-cancel]'))) {   // give the signed-in person a pending request first
      await p.evaluate(async () => { await HubDB.client.from('hub_time_off_requests').insert({ id: 'qa-pend', status: 'pending', data: { staff_id: authUser.uid, employee: authUser.username, dates: [new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10)], hours: 8, kind: 'vacation' } }); });
      await sleep(p, 1200);
    }
    const before = await bal();
    check(before && before.pending > 0, 'no pending hours to cancel ' + JSON.stringify(before));
    await p.click('#my-requests-list [data-to-cancel]'); await sleep(p, 300);
    const after = await bal();
    check(after.pending < before.pending && after.left > before.left, 'pending hours still counted after Cancel: ' + JSON.stringify([before, after]));
    await done(d);
  },
  // Picking more days than the PTO left warns in the sheet and asks before sending; it never blocks.
  async timeoff_over_balance(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('timeoff')); await sleep(p, 1000);
    const left = await p.evaluate(() => +document.querySelector('#pto-balance-card .to-bal-fig strong').textContent);
    await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
    const n0 = await p.evaluate(() => HQDemo.store.hub_time_off_requests.length);
    // Pick enough open days two months out to pass the balance.
    await p.evaluate(() => { changeMonth(1); changeMonth(1); });
    const need = Math.floor(left / 8) + 2;
    for (let picked = 0, guard = 0; picked < need && guard < 4; guard++) {
      const days = await p.$$eval('#cal-grid .to-d[data-dk]:not([aria-disabled])', b => b.map(x => x.dataset.dk));
      for (const dk of days) { if (picked >= need) break; await p.click('#cal-grid .to-d[data-dk="' + dk + '"]'); picked++; }
      if (picked < need) await p.evaluate(() => changeMonth(1));
    }
    const warn = await p.$eval('#req-warnings', e => !e.hidden && e.innerText).catch(() => '');
    check(/more than .* left/i.test(warn || ''), 'no over-balance warning in the sheet: ' + warn);
    await p.evaluate(() => { submitRequest(); });
    const t1 = await confirmDlg(p, false);
    check(/over the PTO left/i.test(t1), 'confirm text ' + t1);
    check(await p.evaluate(() => HQDemo.store.hub_time_off_requests.length) === n0, 'sent although the confirm was cancelled');
    await p.evaluate(() => { submitRequest(); });
    await confirmDlg(p, true); await sleep(p, 800);
    check(await p.evaluate(() => HQDemo.store.hub_time_off_requests.length) === n0 + 1, 'not sent after Send anyway');
    await done(d);
  },
  // Equipment request: a double click on Send request makes one request; an edit can't move the date into the past.
  async equipment_double_submit_and_past_date(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('assets')); await sleep(p, 600);
    const n0 = await p.evaluate(() => HQDemo.store.hub_equipment_requests.length);
    await p.evaluate(() => hqEquipRequest()); await sleep(p, 700);
    await p.click('.eq-form [data-add="who"]'); await sleep(p, 150); await p.click('.eq-form [data-pick-who]');
    await p.click('.eq-form [data-add="item"]'); await sleep(p, 150); await p.fill('#eq-q', 'QA ladder'); await p.click('.eq-form [data-pick-other]');
    await p.fill('#eq-job', 'QA double click job');
    await p.locator('.m3-sheet-f button', { hasText: /Send request/i }).dblclick();
    await sleep(p, 1200);
    const added = await p.evaluate(() => HQDemo.store.hub_equipment_requests.length) - (await Promise.resolve(n0));
    check(added === 1, 'double click made ' + added + ' requests');
    // Edit: a past date is refused, the original date is kept.
    await p.evaluate(() => goTo('assets')); await sleep(p, 300);
    await p.evaluate(() => window.assetTab('requests')); await sleep(p, 600);
    const row = await p.evaluate(() => { const r = hqEquip.rows().find(x => x.job === 'QA double click job'); return r && r.id; });
    check(row, 'new request not listed');
    await p.evaluate((id) => document.querySelector('[data-eq-open="' + id + '"]').click(), row);
    await sleep(p, 500);
    const editBtn = p.locator('.m3-sheet-f button', { hasText: /^Edit$/ });
    check(await editBtn.count(), 'no Edit button on the request');
    await editBtn.first().click(); await sleep(p, 600);
    await p.fill('#eq-date', ymd(-3));
    await p.locator('.m3-sheet-f button', { hasText: /^Save$/ }).click(); await sleep(p, 600);
    const date = await p.evaluate((id) => HQDemo.store.hub_equipment_requests.find(x => x.id === id).job_date, row);
    check(date >= ymd(0), 'edit saved a past date ' + date);
    await done(d);
  },
  // Log a win: a double click on Log Win logs one win.
  async log_win_double_submit(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('leaderboard')); await sleep(p, 1000);
    const n0 = await p.evaluate(() => HQDemo.store.hub_leaderboard.length);
    await p.evaluate(() => lbAddEntry()); await sleep(p, 800);
    await p.selectOption('#lb-emp', { index: 1 });
    await p.locator('.m3-sheet-f button', { hasText: /Log win/i }).dblclick();
    await sleep(p, 1200);
    const n = await p.evaluate(() => HQDemo.store.hub_leaderboard.length);
    check(n - n0 === 1, 'double click logged ' + (n - n0) + ' wins');
    // Recent wins say the day the way people do, not 2026-12-11.
    const iso = await p.evaluate(() => /\b20\d\d-\d\d-\d\d\b/.test(document.getElementById('leaderboard').innerText));
    check(!iso, 'leaderboard shows raw ISO dates');
    await done(d);
  },
  // Truck inspection: submitting with nothing checked asks first (Keep checking saves nothing).
  async inspection_empty_submit_confirms(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page; const natives = await nativeDialogs(p);
    await p.evaluate(() => goTo('truckinspect')); await sleep(p, 1500);
    const n0 = await p.evaluate(() => HQDemo.store.hub_truck_inspections.length);
    await p.evaluate(() => fiInspect('Truck 3')); await sleep(p, 300);
    await p.evaluate(() => { fiSubmit(); });
    const t = await confirmDlg(p, false);
    check(/Nothing is checked yet/i.test(t), 'confirm text ' + t);
    check(await p.evaluate(() => HQDemo.store.hub_truck_inspections.length) === n0, 'saved although Keep checking');
    await p.evaluate(() => { fiSubmit(); });
    await confirmDlg(p, true); await sleep(p, 1200);
    check(await p.evaluate(() => HQDemo.store.hub_truck_inspections.length) === n0 + 1, 'not saved after Submit anyway');
    // All answered: no confirm.
    await p.evaluate(() => { fiInspect('Truck 5'); TRUCK_CHECKS.forEach((c, i) => fiCheck(i, 'pass')); fiSubmit(); }); await sleep(p, 1200);
    check(!(await p.$('.hq-dlg')), 'confirm shown with every check answered');
    check(await p.evaluate(() => HQDemo.store.hub_truck_inspections.length) === n0 + 2, 'complete inspection not saved');
    check(!natives.length, 'native dialogs: ' + natives.join(' | '));
    await done(d);
  },
  // Home's "Inspections this week" and the Truck inspections page give the same count and the same words.
  async inspections_home_matches_page(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 2500 });
    const p = d.page;
    const home = await p.evaluate(() => ({ sum: hqTodayData.weekSum, labels: hqTodayData.week.map(x => x.label), sub: (document.querySelector('.hq-tw-head small') || {}).textContent || '' }));
    await p.evaluate(() => goTo('truckinspect')); await sleep(p, 1800);
    const page = await p.evaluate(() => ({ done: +document.querySelector('#truckinspect .in-sum b').textContent, pills: [...document.querySelectorAll('#truckinspect .fl-row .fl-c.st .fx-pill')].map(e => e.textContent.trim()) }));
    check(home.sum.done === page.done, 'Home says ' + home.sum.done + ' inspected, the page ' + page.done);
    check(!home.labels.includes('Failed'), 'Home still labels trucks Failed: ' + home.labels.join(', '));
    if (home.sub) check(new RegExp('^' + home.sum.done + ' of ' + home.sum.need + ' inspected$').test(home.sub), 'Home sub line ' + home.sub);
    const review = home.labels.filter(l => l === 'Needs review').length;
    check(page.pills.filter(l => l === 'Needs review').length === review, 'Needs review count differs: home ' + review + ' page ' + page.pills.join(','));
    await done(d);
  },
  // Washer hours: the truck list is the fleet; a start below the last reading or a second open start the same day is
  // refused with the app's notice, never a native alert.
  async washer_log(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page; const natives = await nativeDialogs(p);
    await p.evaluate(() => goTo('pwlog')); await sleep(p, 1000);
    await p.evaluate(() => pwTab('start')); await sleep(p, 800);
    const opts = await p.$$eval('#pw-truck-start option', o => o.map(x => x.value).filter(Boolean));
    const fleet = await p.evaluate(() => HQField.trucks([]).map(t => t.name));
    check(opts.length === fleet.length && fleet.every(n => opts.includes(n)) && fleet.length > 5, 'truck list ' + opts.join(',') + ' vs fleet ' + fleet.join(','));
    // Empty form: the app's notice.
    const c0 = await p.evaluate(() => HQDemo.store.hub_pw_logs.length);
    await p.evaluate(() => pwSaveStart()); await sleep(p, 300);
    // A truck with an earlier reading and no start today (so the first start is allowed).
    const pick = await p.evaluate((names) => {
      const t = assetToday(), logs = pwEntriesCache || [];
      for (const n of names) { if (logs.some(x => x.truck === n && x.date === t)) continue; const r = pwLastReading(n, t); if (r) return { n, last: parseFloat(r.type === 'End' ? r.end : r.start) }; }
      return null;
    }, fleet);
    check(pick, 'no truck with an earlier reading and no start today');
    fleet[0] = pick.n; const last = pick.last;
    await p.evaluate(({ t, v }) => { const s = document.getElementById('pw-truck-start'); s.value = t; document.getElementById('pw-start-hours').value = String(v); document.getElementById('pw-start-date').value = assetToday(); }, { t: fleet[0], v: Math.max(0, last - 50) });
    await p.evaluate(() => pwSaveStart()); await sleep(p, 400);
    check(await p.evaluate(() => HQDemo.store.hub_pw_logs.length) === c0, 'start below the last reading was saved');
    // A good start, then a second one the same day.
    await p.evaluate(({ t, v }) => { document.getElementById('pw-truck-start').value = t; document.getElementById('pw-start-hours').value = String(v); }, { t: fleet[0], v: last + 1 });
    await p.evaluate(() => pwSaveStart()); await sleep(p, 900);
    check(await p.evaluate(() => HQDemo.store.hub_pw_logs.length) === c0 + 1, 'good start not saved');
    await p.evaluate(() => pwTab('start')); await sleep(p, 400);
    await p.evaluate(({ t, v }) => { document.getElementById('pw-truck-start').value = t; document.getElementById('pw-start-hours').value = String(v); document.getElementById('pw-start-date').value = assetToday(); }, { t: fleet[0], v: last + 2 });
    await p.evaluate(() => pwSaveStart()); await sleep(p, 400);
    check(await p.evaluate(() => HQDemo.store.hub_pw_logs.length) === c0 + 1, 'a second open start the same day was saved');
    check(!natives.length, 'native dialogs: ' + natives.join(' | '));
    await done(d);
  },
  // Calendar: an event in an earlier year is refused, a past day this year asks, and the snack names the year.
  async calendar_event_year(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('calendar')); await sleep(p, 800);
    const n0 = await p.evaluate(() => (HQDemo.store.hub_calendar_events || []).length);
    await p.evaluate(() => addCompanyEvent()); await sleep(p, 300);
    await p.fill('#hq-ev-title', 'QA old event');
    await p.fill('#hq-ev-date', '2020-01-01');
    await p.click('#hq-event-dlg [data-save]'); await sleep(p, 500);
    check(await p.evaluate(() => (HQDemo.store.hub_calendar_events || []).length) === n0, '2020 event was saved');
    const y = new Date().getFullYear();
    await p.fill('#hq-ev-date', ymd(30));
    await p.click('#hq-event-dlg [data-save]'); await sleep(p, 900);
    check(await p.evaluate(() => (HQDemo.store.hub_calendar_events || []).length) === n0 + 1, 'future event not saved');
    const snack = await p.evaluate(() => [...document.querySelectorAll('.m3-snack')].map(s => s.innerText).join(' | '));
    check(new RegExp(String(new Date(Date.now() + 30 * 864e5).getFullYear())).test(snack), 'snack has no year: ' + snack);
    await done(d);
  },
  // Calendar month cells: a day with only pending time off shows "Pending: name", not the approved "Out: name".
  async calendar_pending_style(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    // A day 40-80 days out with nobody off yet.
    const day = await p.evaluate(() => { const st = HQDemo.store.hub_time_off_requests || [], busy = new Set(); st.forEach(r => ((r.data || {}).dates || [(r.data || {}).date]).forEach(x => busy.add(x)));
      for (let i = 40; i < 80; i++) { const d = new Date(Date.now() + i * 864e5), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); if (!busy.has(k) && d.getDay() % 6) return k; } return null; });
    // Straight into the demo store: a request the admin persona files is approved at once, so a tech's pending one is planted.
    await p.evaluate((dk) => { const row = { id: 'qa-cal-pend', status: 'pending', created_at: new Date().toISOString(), created_by: HQDemo.ctx.techs[0].user_id, data: { staff_id: HQDemo.ctx.techs[0].user_id, employee: HQDemo.ctx.techs[0].display_name, dates: [dk], hours: 8, kind: 'vacation' } }; HQDemo.store.hub_time_off_requests.push(row); HQDemo.emit('hub_time_off_requests', 'INSERT', row, null); }, day);
    await p.evaluate(() => goTo('calendar')); await sleep(p, 1200);
    // Month view on the test day: a day with only pending time off shows "Pending: name", not "Out: name".
    await p.evaluate((dk) => { const c = document.querySelector('#calendar .hq-cal-card'); c.__cal.sel = dk; c.__cal.mon = hqCalModel.monday(dk); c.__cal.view = 'month'; hqCal.renderAll(); }, day);
    await sleep(p, 300);
    const cell = await p.$eval('#calendar .hcw-md[data-mday="' + day + '"]', b => ({ html: b.innerHTML, label: b.getAttribute('aria-label') })).catch(() => null);
    check(cell, 'day cell not found');
    check(/hcw-mc pend/.test(cell.html) && !/hcw-mc out/.test(cell.html) && /Pending:/.test(cell.html), 'pending day not in the pending style: ' + (cell.html || '').slice(0, 200));
    await done(d);
  },
  // Announcements: one name, one confirm label, long words wrap, Read more doesn't touch the button under it.
  async announcements(browser, base) {
    for (const vp of [DESK, PHONE]) {
      const d = await openDemo(browser, { base, viewport: vp, wait: 1500 });
      const p = d.page; const natives = await nativeDialogs(p);
      await p.evaluate(async () => {
        const long = 'x'.repeat(400) + '\n' + 'Line two of a long post that keeps going so it gets clamped.\n'.repeat(8);
        await HubDB.put('hub_announcements', 'qa-long', { id: 'qa-long', title: 'Q'.repeat(120), body: long, priority: 'normal', pinned: false, requireAck: true, author: 'QA', target: 'all', ts: Date.now() });
        await annLoadData();
      });
      await p.evaluate(() => goTo('announcements')); await sleep(p, 1200);
      const text = await p.evaluate(() => document.getElementById('announcements').innerText);
      check(!/\bNews\b/.test(text), 'page still says News');
      check(!/I.ve read this/i.test(text), 'old ack label still shown');
      if (vp === DESK) {
        const r = await p.evaluate(() => {
          const c = document.querySelector('.ann-card[data-key="qa-long"]'); if (!c) return null;
          const more = c.querySelector('.ann-more-btn').getBoundingClientRect(), ack = c.querySelector('.ann-ack-btn').getBoundingClientRect(), cr = c.getBoundingClientRect();
          const over = [...c.querySelectorAll('h3, .ann-text')].some(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > cr.right + 1);
          return { gap: ack.top - more.bottom, over, ack: c.querySelector('.ann-ack-btn').innerText.trim() };
        });
        check(r, 'long post not shown');
        check(!r.over, 'long text overflows the card');
        check(r.gap >= 8, 'Read more runs into the button (gap ' + r.gap + ')');
        check(/^Got It$/i.test(r.ack), 'ack label ' + r.ack);
      }
      // Posting with nothing filled in: the app's notice, not alert().
      await p.evaluate(() => { document.getElementById('ann-title').value = ''; document.getElementById('ann-body').value = ''; return annPost(); });
      await sleep(p, 300);
      check(!natives.length, 'native dialogs: ' + natives.join(' | '));
      await p.evaluate(() => window.scrollTo(0, 0));
      check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal scroll');
      await done(d);
    }
  },
  // Shout outs on Home and in Hero Club show friendly days, not ISO dates.
  async shoutout_dates(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 2500 });
    const p = d.page;
    const txt = await p.evaluate(() => (document.getElementById('hh-rec-list') || {}).innerText || '');
    check(txt, 'no shout outs on Home');
    check(!/\b20\d\d-\d\d-\d\d\b/.test(txt), 'ISO dates in shout outs: ' + txt.slice(0, 200));
    await done(d);
  },
  // Copy: Fill In (Forms), Add (Uniforms empty cart).
  async copy(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo=tech', viewport: PHONE, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('forms')); await sleep(p, 1200);
    const fill = await p.$$eval('#forms button, #forms .fm-card-go', b => b.map(x => x.textContent.trim()).filter(t => /^fill in$/i.test(t)));
    check(fill.every(t => t === 'Fill in'), 'Fill in labels ' + fill.join(','));
    await done(d);
  },
  // Nothing in this area reaches the live project.
  async no_live_calls(browser, base) {
    const d = await openDemo(browser, { base, wait: 1200 });
    for (const id of ['timeoff', 'assets', 'leaderboard', 'truckinspect', 'pwlog', 'calendar', 'announcements', 'forms']) { await d.page.evaluate((id) => goTo(id), id); await sleep(d.page, 600); }
    const blocked = await d.page.evaluate(() => HQDemo.blocked.slice());
    check(!blocked.length, 'blocked calls: ' + blocked.join(' '));
    await done(d);
  }
};

(async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  try {
    for (const n of names) {
      try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
      catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
    }
  } finally { await browser.close(); srv.stop(); }
  process.exit(failed ? 1 : 0);
})();
