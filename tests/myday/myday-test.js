// Start my day (js/fieldops.js) tests, against a faked database. Run from the repo root:
//   BASE=http://127.0.0.1:8791/ node tests/myday/myday-test.js [case,...|all]
// Start my day is Truck -> Engine hours -> Gear -> Submit. It has no pre-trip checklist and never writes a truck
// inspection (managers inspect weekly on the Truck Inspection page); it writes the PW Hours "Start" entry, with the
// optional truck mileage, which the maintenance schedule (js/truck-maint.js) reads.
// SHOTS=<dir> saves a phone screenshot (390x844, light) of each step.
const path = require('path');
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = process.env.SHOTS || '';

function check(cond, msg) { if (!cond) throw new Error(msg); }
const noErrors = (s) => check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
const settle = (page, ms = 400) => page.waitForTimeout(ms);

// Signed in as a field tech; HubDB.put / getMap keep rows in window.__md.tables and log every write in __md.calls.
async function openApp(browser, { role = 'field', oos = false } = {}) {
  const s = await signedInPage(browser, { role, viewport: VP.phone, theme: 'light' });
  await s.page.evaluate((oos) => {
    const today = assetToday(), now = Date.now();
    const tables = {
      hub_pw_logs: { 'pw-old': { id: 'pw-old', type: 'End', truck: 'Truck 1', employee: 'Tim Cook', staff_id: 'u1', start: null, end: 1240, date: '2026-01-05', ts: now - 30 * 864e5 } },
      hub_truck_inspections: oos ? { 'in-1': { id: 'in-1', truck: 'Truck 2', employee: 'Dylan Harris', date: today, ts: now - 3600e3, status: 'Out of Service', checks: [], failedItems: ['Tires inspected'], groundingFailed: ['Tires inspected'], source: 'form' } } : {},
      hub_asset_events: {
        'ae-1': { id: 'ae-1', type: 'New Asset', status: 'Available', tag: 'T-001', asset: 'Squeegee kit', category: 'Hand tools', employee: '', condition: 'Good', date: today, ts: now - 9e7 },
        'ae-2': { id: 'ae-2', type: 'New Asset', status: 'Available', tag: 'T-002', asset: 'Ladder 24 ft', category: 'Ladders', employee: '', condition: 'Good', date: today, ts: now - 9e7 }
      }
    };
    const md = window.__md = { tables, calls: [], inspections: 0 };
    const clone = (v) => JSON.parse(JSON.stringify(v));
    HubDB.put = async (t, id, d) => { md.calls.push({ table: t, id: String(id), rec: clone(d) }); (tables[t] = tables[t] || {})[id] = clone(d); return d; };
    HubDB.getMap = async (t) => clone(tables[t] || {});
    const orig = window.truckSaveInspection;
    window.truckSaveInspection = async function () { md.inspections++; return orig.apply(this, arguments); };
  }, oos);
  return s;
}
async function openStart(page) {
  await page.evaluate(() => foOpenMyDay('start'));
  await page.waitForSelector('#fo-myday-root .md-steps', { timeout: 5000 });
  await settle(page);
}
const stepNames = (page) => page.$$eval('#fo-myday-root .md-seg li span', els => els.map(e => e.innerText.trim()));
async function shot(page, name) {
  if (!SHOTS) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page, 200);
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });
}

const CASES = {
  // The four steps, no checklist anywhere, and submitting writes the PW Hours Start entry but no inspection.
  async start_flow(browser) {
    const s = await openApp(browser);
    const { page } = s;
    await openStart(page);
    const names = await stepNames(page);
    check(JSON.stringify(names) === JSON.stringify(['Truck', 'Engine hours', 'Gear', 'Submit']), 'steps: ' + JSON.stringify(names));
    const noChecklist = async (where) => {
      const txt = await page.$eval('#fo-myday-root', el => el.innerText);
      check(!/checklist|pre-trip/i.test(txt), where + ': mentions a checklist: ' + txt.slice(0, 300));
      check(!/saves the inspection|inspection needs review|submit inspection/i.test(txt), where + ': mentions saving an inspection');
      check(!(await page.$('#fo-myday-root .ck-item, #fo-myday-root .ck-tog')), where + ': has a checklist row');
    };
    await noChecklist('truck step');
    await page.evaluate(() => { foPickTruck('Truck 1'); foSetMiles('84,200'); });
    await settle(page, 150);
    await shot(page, 'myday-1-truck');
    await page.click('#fo-next');
    await settle(page);
    check(await page.$eval('.md-steps-h strong', el => el.innerText.trim()) === 'Engine hours', 'step 2 is not Engine hours');
    await noChecklist('hours step');
    await page.evaluate(() => foSetHours('1250.5'));
    await settle(page, 150);
    await shot(page, 'myday-2-hours');
    await page.click('#fo-next');
    await settle(page);
    check(await page.$eval('.md-steps-h strong', el => el.innerText.trim()) === 'Gear', 'step 3 is not Gear');
    await page.evaluate(() => foToggleGear('T-001', true));
    await settle(page, 150);
    await shot(page, 'myday-3-gear');
    await page.click('#fo-next');
    await settle(page);
    check(await page.$eval('.md-steps-h strong', el => el.innerText.trim()) === 'Submit', 'step 4 is not Submit');
    await noChecklist('submit step');
    const btn = await page.$eval('#fo-submit', el => ({ t: el.innerText.trim(), danger: el.classList.contains('danger') }));
    check(btn.t === 'Start my day' && !btn.danger, 'submit button: ' + JSON.stringify(btn));
    const review = await page.$eval('#fo-myday-root .rv', el => el.innerText);
    check(/Truck 1/.test(review) && /1,?250\.5 h/.test(review) && /84,200 mi/.test(review) && /T-001/.test(review), 'review: ' + review);
    await shot(page, 'myday-4-submit');
    await page.evaluate(() => foStartSubmit());
    await page.waitForSelector('#fo-myday-root .fo-result', { timeout: 5000 });
    await settle(page);
    const md = await page.evaluate(() => window.__md);
    check(md.inspections === 0, 'truckSaveInspection was called');
    check(!md.calls.some(c => c.table === 'hub_truck_inspections'), 'wrote hub_truck_inspections: ' + JSON.stringify(md.calls));
    check(!Object.keys(md.tables.hub_truck_inspections).length, 'an inspection row exists');
    const starts = md.calls.filter(c => c.table === 'hub_pw_logs');
    check(starts.length === 1, 'PW Hours writes: ' + JSON.stringify(starts));
    const pw = starts[0].rec;
    check(pw.type === 'Start' && pw.truck === 'Truck 1' && pw.start === 1250.5 && pw.end === null && pw.staff_id === 'u1' && pw.date === await page.evaluate(() => assetToday()), 'Start entry: ' + JSON.stringify(pw));
    check(pw.mileage === 84200, 'mileage not on the Start entry: ' + JSON.stringify(pw));
    check(!('inspectionId' in pw), 'Start entry still links an inspection: ' + JSON.stringify(pw));
    check(md.calls.some(c => c.table === 'hub_asset_events' && c.rec.type === 'Check Out' && c.rec.tag === 'T-001'), 'gear not checked out');
    const res = await page.$eval('#fo-myday-root .fo-result', el => el.innerText);
    check(/You’re set/.test(res) && /Start hours logged/.test(res) && !/inspection/i.test(res), 'result: ' + res);
    await shot(page, 'myday-5-done');
    // The maintenance schedule reads the mileage from the Start entry.
    await page.waitForFunction(() => { const c = window.HQMaint && HQMaint.current('Truck 1', []); return c && c.miles === 84200; }, null, { timeout: 4000 });
    const cur = await page.evaluate(() => HQMaint.current('Truck 1', []));
    check(cur.src === 'start', 'mileage source: ' + JSON.stringify(cur));
    noErrors(s); await s.close();
  },

  // A truck a manager's inspection put out of service still can't be picked.
  async oos_truck(browser) {
    const s = await openApp(browser, { oos: true });
    const { page } = s;
    await openStart(page);
    const row = await page.$eval('.tk-row[data-truck="Truck 2"]', el => ({ t: el.innerText, off: el.classList.contains('off') }));
    check(row.off && /Out of service/.test(row.t), 'Truck 2 row: ' + JSON.stringify(row));
    await page.evaluate(() => foPickTruck('Truck 2'));
    await settle(page, 200);
    check(!(await page.$('.tk-row[data-truck="Truck 2"].on')), 'out-of-service truck was picked');
    noErrors(s); await s.close();
  },

  // Next on the hours step still needs a reading; nothing is written before Submit.
  async hours_required(browser) {
    const s = await openApp(browser);
    const { page } = s;
    await openStart(page);
    await page.evaluate(() => foPickTruck('Truck 1'));
    await page.click('#fo-next');
    await settle(page, 200);
    await page.click('#fo-next');
    await settle(page, 200);
    check(await page.$eval('.md-steps-h strong', el => el.innerText.trim()) === 'Engine hours', 'moved past Engine hours with no reading');
    check(!(await page.evaluate(() => window.__md.calls.length)), 'wrote before Submit');
    noErrors(s); await s.close();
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
