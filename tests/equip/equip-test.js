// Equipment requests UI (js/equip-requests.js), against a faked database. Run: BASE=http://127.0.0.1:8791/ node tests/equip/equip-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'field', active: true, email: 'ryan@hero-hub.test' }
];
function day(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function rowsFx(me) {
  return [
    { id: '11111111-1111-1111-1111-111111111111', created_by: 'u1', created_by_name: 'Tim Cook', assignee: 'u2', assignee_name: 'Dylan Harris', items: [{ name: 'Pole kit', asset: 'WFP-03', packed: false }, { name: '40 ft ladder', asset: null, packed: false }], job: 'Johnson HOA', job_date: day(3), note: 'Gutter side needs the long ladder', status: 'waiting', seen_at: null, reminded_at: null, created_at: new Date().toISOString() },
    { id: '22222222-2222-2222-2222-222222222222', created_by: 'u1', created_by_name: 'Tim Cook', assignee: 'u3', assignee_name: 'Ryan Sheridan', items: [{ name: 'Squeegee kit', asset: null, packed: false }], job: 'Main St offices', job_date: day(0), note: '', status: 'waiting', seen_at: null, reminded_at: new Date().toISOString(), created_at: new Date().toISOString() },
    { id: '33333333-3333-3333-3333-333333333333', created_by: 'u1', created_by_name: 'Tim Cook', assignee: 'u2', assignee_name: 'Dylan Harris', items: [{ name: 'Pressure washer #2', asset: 'PW-002', packed: true }], job: 'Oak Ridge church', job_date: day(5), note: '', status: 'seen', seen_at: new Date().toISOString(), reminded_at: null, created_at: new Date().toISOString() }
  ].filter(r => !me || r.assignee === me);
}
// Fake the table + RPCs, sign in as `uid`, reload the requests.
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.phone, theme = null } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, role, uid, name }) => {
    window.__eqRows = rows; window.__eqCalls = [];
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_equipment_requests') return orig(t);
      const q = {}; ['select', 'neq', 'gte', 'order', 'eq'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r({ data: JSON.parse(JSON.stringify(window.__eqRows.filter(x => x.status !== 'cancelled'))), error: null });
      return q;
    };
    HubDB.client.rpc = async (fn, args) => {
      window.__eqCalls.push({ fn, args: JSON.parse(JSON.stringify(args || {})) });
      if (window.__eqFail) return { data: null, error: { message: window.__eqFail } };
      const r = window.__eqRows.filter(x => x.id === (args || {}).p_id)[0];
      if (fn === 'hub_equip_request_ack' && r) { r.status = 'seen'; r.seen_at = new Date().toISOString(); return { data: true, error: null }; }
      if (fn === 'hub_equip_request_cancel' && r) { r.status = args.p_undo ? 'waiting' : 'cancelled'; return { data: null, error: null }; }
      if (fn === 'hub_equip_request_create') { (args.p_assignees || []).forEach((a, i) => window.__eqRows.push({ id: 'aaaaaaaa-0000-0000-0000-00000000000' + i, created_by: 'u1', created_by_name: 'Tim Cook', assignee: a, assignee_name: a, items: args.p_items, job: args.p_job, job_date: args.p_date, note: args.p_note, status: 'waiting', seen_at: null, reminded_at: null })); return { data: [], error: null }; }
      return { data: null, error: null };
    };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
    window.assetBuildInventory = () => ({ 'WFP-03': { tag: 'WFP-03', asset: 'Pole kit', status: 'Available' }, 'LD-40': { tag: 'LD-40', asset: '40 ft ladder', status: 'Checked Out', employee: 'Ryan Sheridan' } });
  }, { rows: rowsFx(role === 'field' ? uid : null), role, uid, name });
  await s.page.evaluate(() => window.hqEquip.reload());
  await wait(s.page, 300);
  return s;
}
async function openRequests(page) {
  await page.evaluate(() => { goTo('assets'); });
  await wait(page, 400);
  await page.evaluate(() => window.assetTab('requests'));
  await wait(page, 400);
}
module.exports = { setup, openRequests, rowsFx };
const eqCalls = (p) => p.evaluate(() => window.__eqCalls);

const CASES = {
  async manager_list(browser) {
    for (const vp of ['phone', 'desktop']) {
      const s = await setup(browser, { viewport: VP[vp] });
      const p = s.page;
      await openRequests(p);
      const info = await p.evaluate(() => ({
        tab: !!document.querySelector('#asset-tabs [data-at="requests"].on'),
        rows: document.querySelectorAll('#asset-requests .eq-row').length,
        late: document.querySelectorAll('#asset-requests .eq-pill.is-late').length,
        seen: document.querySelectorAll('#asset-requests .eq-pill.is-seen').length,
        all: document.getElementById('asset-all').style.display,
        fab: !!document.querySelector('.m3-fab:not([hidden])')
      }));
      check(info.tab && info.rows === 3 && info.late === 1 && info.seen === 1, vp + ' list wrong ' + JSON.stringify(info));
      check(info.all === 'none', 'equipment list still showing');
      if (vp === 'phone') check(info.fab, 'no Request FAB on phone');
      await p.click('[data-eq-filter="overdue"]'); await wait(p, 150);
      check(await p.$$eval('#asset-requests .eq-row', r => r.length) === 1, 'overdue filter');
      await p.screenshot({ path: path.join(SHOTS, 'list-' + vp + '.png') });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async create_request(browser) {
    const s = await setup(browser, { viewport: VP.phone });
    const p = s.page;
    await openRequests(p);
    await p.click('.m3-fab'); if (await p.$('.hq-sd-i.is-page')) { await wait(p, 250); await p.click('.hq-sd-i.is-page'); } await wait(p, 500);
    await p.click('[data-add="who"]'); await p.click('[data-pick-who="u2"]');
    await p.click('[data-add="item"]'); await p.fill('#eq-q', 'pole'); await p.click('[data-pick-asset="WFP-03"]');
    await p.click('[data-add="item"]'); await p.fill('#eq-q', 'Extension wand'); await p.keyboard.press('Enter');
    await p.fill('#eq-job', 'Johnson HOA · 412 Oak St');
    await p.fill('#eq-note', 'Gutter side');
    await p.screenshot({ path: path.join(SHOTS, 'create-phone.png') });
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 500);
    const c = (await eqCalls(p)).filter(x => x.fn === 'hub_equip_request_create')[0];
    check(c && c.args.p_assignees[0] === 'u2' && c.args.p_items.length === 2 && c.args.p_items[0].asset === 'WFP-03' && c.args.p_items[1].name === 'Extension wand' && c.args.p_job.startsWith('Johnson'), 'create args ' + JSON.stringify(c));
    check(!(await p.$('.m3-sheet')), 'sheet still open');
    // missing fields keep the sheet open
    await p.click('.m3-fab'); if (await p.$('.hq-sd-i.is-page')) { await wait(p, 250); await p.click('.hq-sd-i.is-page'); } await wait(p, 400);
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 300);
    check(!!(await p.$('.m3-sheet')), 'empty form closed the sheet');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async tech_ack(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.phone });
    const p = s.page;
    await p.evaluate(() => goTo('home')); await wait(p, 400);
    const cards = await p.$$eval('#eq-home .eq-hcard', c => c.map(x => x.innerText));
    check(cards.length === 1 && /Bring 2 items for Johnson HOA/.test(cards[0]), 'home card ' + JSON.stringify(cards));
    await p.click('#eq-home [data-eq-home]'); await wait(p, 500);
    await p.click('.eq-ck input[data-eq-pack="0"]'); await wait(p, 150);
    await p.screenshot({ path: path.join(SHOTS, 'ack-phone.png') });
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 500);
    const calls = await eqCalls(p);
    check(calls.some(c => c.fn === 'hub_equip_request_pack' && c.args.p_index === 0 && c.args.p_packed === true), 'pack not sent');
    check(calls.some(c => c.fn === 'hub_equip_request_ack'), 'ack not sent');
    check(await p.$eval('#eq-home', b => b.hidden), 'home card still showing after Got it');
    // the tech sees the Requests tab with only their requests, no FAB
    await openRequests(p);
    const n = await p.$$eval('#asset-requests .eq-row', r => r.length);
    check(n === 2, 'tech sees ' + n);
    check(!(await p.$('.m3-fab:not([hidden])')), 'tech has a Request button');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async cancel_undo(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    await openRequests(p);
    await p.click('[data-eq-open="11111111-1111-1111-1111-111111111111"]'); await wait(p, 500);
    await p.screenshot({ path: path.join(SHOTS, 'detail-desktop.png') });
    await p.click('.m3-sheet-f .m3-btn.is-danger'); await wait(p, 500);
    check(await p.$$eval('#asset-requests .eq-row', r => r.length) === 2, 'row not removed');
    await p.click('.m3-snack-a'); await wait(p, 600);
    const calls = await eqCalls(p);
    check(calls.some(c => c.fn === 'hub_equip_request_cancel' && !c.args.p_undo) && calls.some(c => c.fn === 'hub_equip_request_cancel' && c.args.p_undo), 'cancel/undo calls ' + JSON.stringify(calls));
    check(await p.$$eval('#asset-requests .eq-row', r => r.length) === 3, 'undo did not restore');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async notification_link(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.ipad });
    const p = s.page;
    await p.evaluate(() => { goTo('assets'); window.assetTab('11111111-1111-1111-1111-111111111111'); }); await wait(p, 800);
    const t = await p.$eval('.m3-sheet-h', h => h.innerText).catch(() => '');
    check(/Bring for Johnson HOA/.test(t), 'deep link did not open request: ' + t);
    await p.screenshot({ path: path.join(SHOTS, 'ack-ipad.png') });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async dark_shots(browser) {
    const s = await setup(browser, { viewport: VP.phone, theme: 'dark' });
    await openRequests(s.page); await s.page.screenshot({ path: path.join(SHOTS, 'list-phone-dark.png') }); await s.close();
    const t = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.phone, theme: 'dark' });
    await t.page.evaluate(() => goTo('home')); await wait(t.page, 400); await t.page.screenshot({ path: path.join(SHOTS, 'home-phone-dark.png') }); await t.close();
  }
};
if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
