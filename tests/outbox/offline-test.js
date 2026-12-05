// Offline saving (js/outbox.js) tests. Run from the repo root:  node tests/outbox/offline-test.js <case>   (or "all")
// Needs the app served at BASE (default http://127.0.0.1:8791/). SHOTS=<dir> also saves screenshots (case "shots").
// The data layer is faked on top of tests/boards' signedInPage: HubDB.put / upload / getMap keep rows in
// window.__ob.tables and log every call in window.__ob.calls; with the phone offline (context.setOffline) or
// __ob.down set they throw TypeError('Failed to fetch') like a real fetch with no signal, and __ob.refuse[table]
// makes a write fail with a server (RLS) error instead.
const path = require('path');
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = process.env.SHOTS || '';

function check(cond, msg) { if (!cond) throw new Error(msg); }
const noErrors = (s) => check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));

async function openApp(browser, opts = {}) {
  const s = await signedInPage(browser, { role: opts.role || 'field', viewport: opts.viewport || VP.phone, theme: opts.theme || 'light' });
  await s.page.evaluate(() => {
    const today = assetToday(), now = Date.now();
    const tables = {
      hub_pw_logs: { 'pw-s1': { id: 'pw-s1', type: 'Start', truck: 'Truck 1', employee: 'Tim Cook', staff_id: 'u1', start: 1200, end: null, date: today, ts: now - 5 * 3600e3 } },
      hub_truck_inspections: {},
      hub_asset_events: {
        'ae-1': { id: 'ae-1', type: 'New Asset', status: 'Available', tag: 'T-001', asset: 'Squeegee kit', category: 'Hand tools', employee: '', condition: 'Good', date: today, ts: now - 9e7 },
        'ae-2': { id: 'ae-2', type: 'New Asset', status: 'Available', tag: 'T-002', asset: 'Ladder 24 ft', category: 'Ladders', employee: '', condition: 'Good', date: today, ts: now - 9e7 },
        'ae-3': { id: 'ae-3', type: 'Check Out', status: 'Checked Out', tag: 'T-002', asset: 'Ladder 24 ft', category: 'Ladders', employee: 'Tim Cook', staff_id: 'u1', condition: 'Good', date: today, ts: now - 4 * 3600e3 }
      }
    };
    const ob = window.__ob = { tables, calls: [], down: false, refuse: {} };
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const net = () => { if (!navigator.onLine || ob.down) throw new TypeError('Failed to fetch'); };
    HubDB.put = async (t, id, d) => {
      net();
      if (ob.refuse[t]) throw Object.assign(new Error('new row violates row-level security policy for table "' + t + '"'), { cause: { code: '42501', message: 'new row violates row-level security policy' } });
      ob.calls.push({ kind: 'put', table: t, id: String(id), recId: d && d.id, type: d && d.type });
      (tables[t] = tables[t] || {})[id] = clone(d);
      return d;
    };
    HubDB.upload = async (b, p, f) => { net(); ob.calls.push({ kind: 'upload', bucket: b, path: p, size: f && f.size, type: f && f.type, name: f && f.name }); return p; };
    HubDB.getMap = async (t) => { net(); return clone(tables[t] || {}); };
    window.__obToasts = [];
    const wrap = document.querySelector('.m-toast-wrap') || document.body;
    new MutationObserver((ms) => ms.forEach(m => m.addedNodes.forEach(n => { if (n.classList && (n.classList.contains('m-toast') || n.classList.contains('m3-snack'))) window.__obToasts.push(n.innerText.trim()); }))).observe(document.body, { childList: true, subtree: true });
  });
  return s;
}
const queue = (page) => page.evaluate(() => HQOutbox.items().map(i => ({ kind: i.kind, table: i.table, id: i.id, path: i.path, status: i.status, error: i.error, type: i.record && i.record.type })));
const toasts = (page) => page.evaluate(() => window.__obToasts.slice());
const calls = (page) => page.evaluate(() => window.__ob.calls.slice());
async function settle(page, ms = 400) { await page.waitForTimeout(ms); }

// With signal, the phone loads the day's records first (as it would on opening those screens).
async function warmUp(page) {
  await page.evaluate(async () => { goTo('assets'); assetTab('all'); await assetRender(); for (const t of ['hub_pw_logs', 'hub_truck_inspections', 'hub_asset_events']) await HubDB.getMap(t); });
  await settle(page, 300);
}
async function inspectOffline(s, { photo = true } = {}) {
  const { page } = s;
  await warmUp(page);
  await page.evaluate(() => goTo('truckinspect'));
  await page.waitForSelector('#fi-form', { timeout: 5000, state: 'attached' });   // phones keep the form in a closed sheet until fiInspect opens it
  await settle(page);
  await page.context().setOffline(true);
  await page.evaluate(() => { fiInspect('Truck 2'); TRUCK_CHECKS.forEach((c, i) => fiCheck(i, i === 0 ? 'issue' : 'pass')); fiIssueNote(0, 'Oil low, topped up half a quart'); });
  if (photo) {
    await page.setInputFiles('#fi-form .ck-issue input[type=file]', { name: 'oil.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]) });
    await settle(page, 150);
  }
  await page.evaluate(() => fiSubmit());
  await settle(page, 700);
}

const CASES = {
  // Inspection, End Day and a tool check-out with no signal: all queue, screens show them, then they send in order.
  async queue_and_replay(browser) {
    const s = await openApp(browser);
    const { page } = s;
    await inspectOffline(s);
    let q = await queue(page);
    check(q.length === 3, 'inspection should queue photo + inspection + follow-up, got ' + JSON.stringify(q));
    check(q[0].kind === 'upload' && /^TRUCK-2\/insp-/.test(q[0].path), 'photo first: ' + JSON.stringify(q[0]));
    check(q[1].table === 'hub_truck_inspections' && q[2].table === 'hub_asset_events' && q[2].type === 'Maintenance', 'inspection then maintenance: ' + JSON.stringify(q));
    let t = await toasts(page);
    check(t.some(x => /Saved on this phone\. It will send when you have signal\./.test(x)), 'offline toast missing: ' + JSON.stringify(t));
    check(!t.some(x => /Inspection (submitted|saved)/.test(x)), 'normal success toast still shown: ' + JSON.stringify(t));
    check(await page.$eval('#m-outbox', el => !el.hidden && /3/.test(el.innerText) && /3 waiting to send/.test(el.querySelector('button').getAttribute('aria-label'))), 'pill should show 3 waiting');
    // The truck shows inspected on this phone already.
    const row = await page.$$eval('#fi-root .fl-row', rows => (rows.find(r => /Truck 2/.test(r.querySelector('.fl-id strong').textContent)) || {}).innerText || '');
    check(/Inspected (Mon|Tue|Wed|Thu|Fri|Sat|Sun)|Needs review/.test(row), 'Truck 2 not shown inspected: ' + row);
    // Saved in IndexedDB with the photo Blob.
    const idb = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('hero-hq-outbox'); r.onsuccess = () => { const g = r.result.transaction('items').objectStore('items').getAll(); g.onsuccess = () => res(g.result.map(i => ({ kind: i.kind, blob: i.blob instanceof Blob ? i.blob.size : null }))); }; }));
    check(idb.length === 3 && idb[0].blob === 12, 'IndexedDB should hold the 3 items and the photo: ' + JSON.stringify(idb));

    // End Day (still offline): End hours + return of the ladder.
    await page.evaluate(() => foOpenMyDay('end'));
    await page.waitForSelector('#fo-myday-root .md-steps, #fo-myday-root .fx-card', { timeout: 5000 });
    await settle(page);
    // The gear check returns the ladder with one tap (it saves at once), then End hours are submitted.
    await page.evaluate(() => foGearReturn('T-002'));
    await settle(page, 400);
    await page.evaluate(() => { foSetHours('1206.5'); return foEndSubmit(); });
    await settle(page, 600);
    check(await page.$('#fo-myday-root .fo-offline-note'), 'End Day result should say it was saved on the phone');
    check(await page.$eval('#fo-myday-root .fo-result', el => /Day done/.test(el.innerText)), 'End Day did not finish normally');
    q = await queue(page);
    check(q.length === 5 && q[3].type === 'Check In' && q[4].table === 'hub_pw_logs' && q[4].type === 'End', 'End Day items: ' + JSON.stringify(q.slice(3)));

    // Tool check-out (still offline).
    await page.evaluate(() => { goTo('assets'); assetTab('all'); });
    await settle(page, 400);
    await page.evaluate(() => fdToolsOpen('T-001', 'out'));
    await settle(page, 300);
    await page.evaluate(() => fdToolsSubmit());
    await settle(page, 500);
    q = await queue(page);
    check(q.length === 6 && q[5].type === 'Check Out' && q[5].table === 'hub_asset_events', 'check-out queued: ' + JSON.stringify(q[5]) + ' toasts ' + JSON.stringify(await toasts(page)) + ' inv ' + JSON.stringify(await page.evaluate(() => Object.keys(assetBuildInventory()))));
    const inv = await page.evaluate(() => { const i = assetBuildInventory(); return { t1: i['T-001'].status, who: i['T-001'].employee, t2: i['T-002'].status }; });
    check(inv.t1 === 'Checked Out' && inv.who === 'Tim Cook' && inv.t2 === 'Available', 'local tool state: ' + JSON.stringify(inv));
    check((await calls(page)).length === 0, 'nothing should reach the server offline');

    // Popover lists them.
    await page.click('#m-outbox-btn');
    await page.waitForSelector('#m-outbox-pop:not([hidden])');
    const lis = await page.$$eval('#m-outbox-pop .m-ob-item', els => els.map(e => e.querySelector('strong').textContent));
    check(lis.join('|') === 'Photo|Truck inspection|Inspection follow-up|Return|End of day hours|Check out', 'popover list: ' + lis.join('|'));
    check(await page.$eval('#m-outbox-pop .m-ob-state', el => el.textContent === 'No signal'), 'state should say No signal');

    // Back online: everything sends in order with the same ids, the pill clears, "All caught up".
    const ids = q.map(i => i.kind === 'upload' ? i.path : i.id);
    await page.context().setOffline(false);
    await page.waitForFunction(() => HQOutbox.count() === 0, null, { timeout: 8000 });
    await settle(page, 300);
    const c = await calls(page);
    const sent = c.map(x => x.kind === 'upload' ? x.path : x.id);
    check(JSON.stringify(sent.slice(0, 6)) === JSON.stringify(ids), 'replay order/ids differ:\n' + JSON.stringify(sent) + '\n' + JSON.stringify(ids));
    check(c.filter(x => x.kind === 'put').every(x => x.id === x.recId), 'record id must match row id');
    check(c[0].size === 12 && c[0].type === 'image/jpeg' && c[0].name === 'oil.jpg', 'photo sent as the original file: ' + JSON.stringify(c[0]));
    t = await toasts(page);
    check(t.some(x => /All caught up — sent 6 saved items\./.test(x)), 'caught-up toast missing: ' + JSON.stringify(t));
    check(await page.$eval('#m-outbox', el => el.hidden), 'pill should clear');
    check(await page.$eval('#m-outbox-pop', el => el.hidden), 'popover should close when empty');
    // Replaying again does nothing (no duplicates).
    await page.evaluate(() => HQOutbox.flush());
    check((await calls(page)).length === 6, 'flush with an empty queue sent something');
    noErrors(s); await s.close();
  },

  // Signal says "online" but the request never gets through (TypeError): still queued. Other tables are untouched.
  async fetch_typeerror_queues(browser) {
    const s = await openApp(browser);
    const { page } = s;
    const r = await page.evaluate(async () => {
      window.__ob.down = true;
      const out = {};
      out.rec = await HubDB.put('hub_pw_logs', 'pw-x1', { type: 'Start', truck: 'Truck 3', start: 10, date: assetToday(), ts: Date.now() });
      try { await HubDB.put('hub_profiles', 'p1', { name: 'X' }); out.other = 'saved'; } catch (e) { out.other = e.message; }
      out.n = HQOutbox.count();
      window.__ob.down = false;
      await HQOutbox.flush();
      out.after = HQOutbox.count();
      out.calls = window.__ob.calls.map(c => c.table + ':' + c.id);
      return out;
    });
    check(r.rec && r.rec.id === 'pw-x1', 'put should resolve with the record');
    check(/Failed to fetch/.test(r.other), 'a table outside the outbox must still fail: ' + r.other);
    check(r.n === 1 && r.after === 0, 'queued then sent: ' + JSON.stringify(r));
    check(r.calls.join() === 'hub_pw_logs:pw-x1', 'calls: ' + r.calls.join());
    noErrors(s); await s.close();
  },

  // A server refusal (RLS / validation) online is shown as before and never queued.
  async server_error_surfaces(browser) {
    const s = await openApp(browser);
    const { page } = s;
    await page.evaluate(() => { goTo('assets'); assetTab('all'); });
    await settle(page, 400);
    const r = await page.evaluate(async () => {
      window.__ob.refuse.hub_asset_events = true;
      let err = '';
      try { await HubDB.put('hub_asset_events', 'ae-x', { type: 'Check Out', tag: 'T-001' }); } catch (e) { err = e.message; }
      return { err, n: HQOutbox.count() };
    });
    check(/row-level security/.test(r.err) && r.n === 0, 'RLS error should throw and not queue: ' + JSON.stringify(r));
    check(await page.$eval('#m-outbox', el => el.hidden), 'no pill for a refused save');
    s.errors.length = 0; await s.close();
  },

  // An item the server refuses on replay stays, marked with the reason; Discard (after confirming) removes it.
  async failed_item_discard(browser) {
    const s = await openApp(browser);
    const { page } = s;
    await warmUp(page);
    await page.context().setOffline(true);
    await page.evaluate(() => fdToolsOpen('T-002', 'return'));
    await settle(page, 200);
    await page.evaluate(() => fdToolsSubmit());
    await page.evaluate(() => HubDB.put('hub_pw_logs', 'pw-y1', { type: 'End', truck: 'Truck 1', end: 1210, date: assetToday(), ts: Date.now() }));
    check((await queue(page)).length === 2, 'two queued');
    await page.evaluate(() => { window.__ob.refuse.hub_asset_events = true; });
    await page.context().setOffline(false);
    await page.waitForFunction(() => HQOutbox.items().length === 1 && HQOutbox.items()[0].status === 'failed', null, { timeout: 8000 });
    const q = await queue(page);
    check(/row-level security/.test(q[0].error), 'failure reason kept: ' + q[0].error);
    check((await calls(page)).map(c => c.id).join() === 'pw-y1', 'the next item still sent');
    check(await page.$eval('#m-outbox-btn', el => el.classList.contains('is-bad')), 'pill shows the failure');
    await page.click('#m-outbox-btn');
    await page.waitForSelector('#m-outbox-pop .m-ob-item.is-bad');
    check(await page.$eval('#m-outbox-pop .m-ob-err', el => /Not sent\. You don’t have permission to save this\./.test(el.textContent) && /row-level security/.test(el.title)), 'reason shown');
    // Try now retries the failed one (still refused, still there).
    await page.click('#m-ob-try');
    await settle(page, 400);
    check((await queue(page)).length === 1, 'still refused');
    // Cancelling the confirm keeps it; confirming discards.
    await page.evaluate(() => { window.confirm = () => false; });
    await page.click('#m-outbox-pop [data-discard]');
    await settle(page, 200);
    check((await queue(page)).length === 1, 'cancelled discard removed the item');
    await page.evaluate(() => { window.__obConfirm = ''; window.confirm = (m) => { window.__obConfirm = m; return true; }; });
    await page.click('#m-outbox-pop [data-discard]');
    await settle(page, 300);
    check((await queue(page)).length === 0, 'discard failed');
    check(/^Discard this return \(T-002/.test(await page.evaluate(() => window.__obConfirm)), 'confirm text');
    check(await page.$eval('#m-outbox', el => el.hidden), 'pill clears after discard');
    noErrors(s); await s.close();
  },

  // Online with nothing waiting: writes go straight through, no pill, normal toasts.
  async online_unchanged(browser) {
    const s = await openApp(browser);
    const { page } = s;
    await page.evaluate(() => goTo('truckinspect'));
    await page.waitForSelector('#fi-form', { timeout: 5000, state: 'attached' });   // phones keep the form in a closed sheet until fiInspect opens it
    await settle(page);
    await page.evaluate(() => { fiInspect('Truck 3'); TRUCK_CHECKS.forEach((c, i) => fiCheck(i, 'pass')); return fiSubmit(); });
    await settle(page, 600);
    check((await calls(page)).length === 1 && (await queue(page)).length === 0, 'direct write expected');
    const t = await toasts(page);
    check(t.some(x => /Inspection submitted/.test(x)) && !t.some(x => /Saved on this phone/.test(x)), 'normal toast expected: ' + JSON.stringify(t));
    check(await page.$eval('#m-outbox', el => el.hidden), 'no pill online');
    noErrors(s); await s.close();
  },

  // Screenshots: offline toast, pill + list, failed item. Phone light + dark, desktop light.
  async shots(browser) {
    if (!SHOTS) return;
    for (const [tag, viewport, theme] of [['phone-light', VP.phone, 'light'], ['phone-dark', VP.phone, 'dark'], ['desktop-light', VP.desktop, 'light']]) {
      const s = await openApp(browser, { viewport, theme });
      const { page } = s;
      await inspectOffline(s);
      await page.waitForTimeout(100);
      await page.screenshot({ path: path.join(SHOTS, 'offline-toast-' + tag + '.png') });
      await page.evaluate(() => foOpenMyDay('end'));
      await page.waitForSelector('#fo-myday-root .md-steps', { timeout: 5000 });
      await settle(page);
      await page.evaluate(() => { foSetHours('1206.5'); return foEndSubmit(); });
      await page.waitForTimeout(3600);   // let the toasts go
      await page.screenshot({ path: path.join(SHOTS, 'endday-saved-on-phone-' + tag + '.png') });
      await page.click('#m-outbox-btn');
      await page.waitForSelector('#m-outbox-pop:not([hidden])');
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SHOTS, 'pending-popover-' + tag + '.png') });
      await page.keyboard.press('Escape');
      await page.evaluate(() => { window.__ob.refuse.hub_asset_events = true; });
      await page.context().setOffline(false);
      await page.waitForFunction(() => HQOutbox.items().some(i => i.status === 'failed') && !HQOutbox.items().some(i => i.status !== 'failed'), null, { timeout: 8000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SHOTS, 'failed-pill-' + tag + '.png') });
      await page.click('#m-outbox-btn');
      await page.waitForSelector('#m-outbox-pop .m-ob-item.is-bad');
      await page.waitForTimeout(3200);
      await page.screenshot({ path: path.join(SHOTS, 'failed-popover-' + tag + '.png') });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'horizontal scroll at ' + tag);
      noErrors(s); await s.close();
    }
  }
};

if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    if (!CASES[n]) { console.log('FAIL ' + n + ': unknown case'); failed++; continue; }
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
