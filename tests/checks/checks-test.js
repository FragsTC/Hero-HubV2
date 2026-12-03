// Checks UI (js/checks.js), against a faked database. Run: BASE=http://127.0.0.1:8791/ node tests/checks/checks-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u9', display_name: 'Daniel James', role: 'admin', active: true, email: 'daniel@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'field', active: true, email: 'ryan@hero-hub.test' }
];
function day(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333', D = '44444444-4444-4444-4444-444444444444';
function rowsFx(me) {
  const base = { address: '', phone: '', photo: null, note: '', reminded_on: null, received_at: null, received_by: null, received_by_name: '' };
  return [
    { ...base, id: A, created_by: 'u2', created_by_name: 'Dylan Harris', customer: 'Linda Johnson', address: '412 Oak St · Johnson HOA', phone: '(919) 555-0142', amount: 485, check_no: '1042', check_date: day(0), status: 'out', remind_on: day(2), created_at: ago(0) },
    { ...base, id: B, created_by: 'u2', created_by_name: 'Dylan Harris', customer: 'Oak Ridge Church', amount: 240, check_no: '5519', check_date: day(-3), status: 'out', remind_on: day(-1), created_at: ago(3) },
    { ...base, id: C, created_by: 'u3', created_by_name: 'Ryan Sheridan', customer: 'Main St Offices', amount: 1200, check_no: '20331', check_date: day(0), status: 'out', remind_on: day(2), created_at: ago(0) },
    { ...base, id: D, created_by: 'u2', created_by_name: 'Dylan Harris', customer: 'Hillcrest Apts', amount: 1150, check_no: '880', check_date: day(-6), status: 'received', remind_on: day(-4), created_at: ago(6), received_at: ago(0), received_by: 'u1', received_by_name: 'Tim Cook' }
  ].filter(r => !me || r.created_by === me);
}
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.phone, theme = null } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, role, uid, name }) => {
    window.__ckRows = rows; window.__ckCalls = [];
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t === 'hub_check_settings') { const q = {}; ['select', 'eq'].forEach(k => { q[k] = () => q; }); q.maybeSingle = async () => ({ data: { summary_to: ['u9'] }, error: null }); return q; }
      if (t !== 'hub_checks') return orig(t);
      const q = {}; ['select', 'or', 'order', 'limit', 'eq'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r({ data: JSON.parse(JSON.stringify(window.__ckRows)), error: null });
      return q;
    };
    HubDB.client.rpc = async (fn, args) => {
      window.__ckCalls.push({ fn, args: JSON.parse(JSON.stringify(args || {})) });
      if (window.__ckFail) { const m = window.__ckFail; window.__ckFail = null; return { data: null, error: { message: m } }; }
      const r = window.__ckRows.filter(x => x.id === (args || {}).p_id)[0];
      if (fn === 'hub_check_receive' && r) { r.status = args.p_undo ? 'out' : 'received'; r.received_at = args.p_undo ? null : new Date().toISOString(); return { data: null, error: null }; }
      if (fn === 'hub_check_remind' && r) { r.remind_on = args.p_date; return { data: null, error: null }; }
      if (fn === 'hub_check_delete') { window.__ckRows = window.__ckRows.filter(x => x.id !== args.p_id); return { data: null, error: null }; }
      if (fn === 'hub_check_create') { window.__ckRows.unshift({ id: 'eeeeeeee-0000-0000-0000-000000000001', created_by: 'u2', created_by_name: 'Dylan Harris', customer: args.p_customer, address: args.p_address, phone: args.p_phone, amount: args.p_amount, check_no: args.p_check_no, check_date: args.p_check_date, photo: null, note: args.p_note, status: 'out', remind_on: args.p_check_date, created_at: new Date().toISOString() }); return { data: 'x', error: null }; }
      return { data: null, error: null };
    };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
  }, { rows: rowsFx(role === 'field' ? uid : null), role, uid, name });
  await s.page.evaluate(() => { goTo('checks'); return window.hqChecks.reload(); });
  await wait(s.page, 500);
  return s;
}
const calls = (p) => p.evaluate(() => window.__ckCalls);

const CASES = {
  async manager_list(browser) {
    for (const vp of ['phone', 'ipad', 'desktop']) {
      const s = await setup(browser, { viewport: VP[vp] });
      const p = s.page;
      const info = await p.evaluate(() => ({
        vis: getComputedStyle(document.getElementById('checks')).display !== 'none',
        rows: document.querySelectorAll('#checks-root .ck-row:not(.ck-th)').length,
        late: document.querySelectorAll('#checks-root .ck-pill.is-late').length,
        sum: (document.querySelector('.ck-sum') || {}).innerText || '',
        setting: (document.querySelector('.ck-setting') || {}).innerText || '',
        fab: !!document.querySelector('.m3-fab:not([hidden])')
      }));
      check(info.vis && info.rows === 3 && info.late === 1, vp + ' list wrong ' + JSON.stringify(info));
      check(/\$1,925/.test(info.sum) && /\$240/.test(info.sum) && /\$1,150/.test(info.sum), 'summary ' + info.sum);
      check(/Daniel James/.test(info.setting), 'summary setting ' + info.setting);
      if (vp === 'phone') check(info.fab, 'no FAB on phone');
      check(await p.$eval('#checks-root .ck-row:not(.ck-th)', r => /Oak Ridge/.test(r.innerText)), 'overdue not first');
      await p.screenshot({ path: path.join(SHOTS, 'office-' + vp + '.png') });
      await p.click('[data-ck-filter="received"]'); await wait(p, 150);
      check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 1, 'received filter');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async receive_undo(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    await p.click('[data-ck-open="' + A + '"]'); await wait(p, 500);
    await p.screenshot({ path: path.join(SHOTS, 'detail-desktop.png') });
    await p.click('.m3-sheet [data-ck-remind="' + day(7) + '"]'); await wait(p, 300);
    let c = await calls(p);
    check(c.some(x => x.fn === 'hub_check_remind' && x.args.p_date === day(7)), 'remind call ' + JSON.stringify(c));
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 500);
    check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 2, 'not removed from Not received');
    await p.click('.m3-snack-a'); await wait(p, 600);
    c = await calls(p);
    check(c.some(x => x.fn === 'hub_check_receive' && !x.args.p_undo) && c.some(x => x.fn === 'hub_check_receive' && x.args.p_undo), 'receive/undo ' + JSON.stringify(c));
    check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 3, 'undo did not restore');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async tech_log(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.phone });
    const p = s.page;
    const info = await p.evaluate(() => ({ notice: (document.querySelector('#checks-root .ck-notice') || {}).innerText || '', rows: document.querySelectorAll('#checks-root .ck-row').length, sum: !!document.querySelector('.ck-sum') }));
    check(/2 checks to turn in/.test(info.notice) && info.rows === 3 && !info.sum, 'tech view ' + JSON.stringify(info));
    await p.screenshot({ path: path.join(SHOTS, 'tech-phone.png') });
    await p.evaluate(() => window.hqLogCheck()); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 300);
    check(!(await calls(p)).some(x => x.fn === 'hub_check_create'), 'saved an empty check');
    await p.fill('#ck-customer', 'Greg Patel'); await p.fill('#ck-address', '9 Elm Ct'); await p.fill('#ck-amount', '$1,300.5'); await p.fill('#ck-no', '311');
    await p.screenshot({ path: path.join(SHOTS, 'log-phone.png') });
    await p.evaluate(() => { window.__ckFail = 'DUPLICATE: Check #311 from Greg Patel is already logged'; });
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 400);
    check(await p.$('.m3-sheet #ck-customer'), 'sheet closed on duplicate');
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 600);
    const c = (await calls(p)).filter(x => x.fn === 'hub_check_create');
    check(c.length === 2 && c[0].args.p_force === false && c[1].args.p_force === true && c[1].args.p_amount === 1300.5, 'create calls ' + JSON.stringify(c));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async tech_delete_and_home(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.phone });
    const p = s.page;
    await p.click('[data-ck-open="' + A + '"]'); await wait(p, 500);
    check(!(await p.$('.m3-sheet [data-ck-remind]')), 'tech sees reminder controls');
    check(!(await p.$$eval('.m3-sheet-f .m3-btn', b => b.some(x => /Mark received/.test(x.innerText)))), 'tech can mark received');
    await p.click('.m3-sheet-f .m3-btn.is-danger'); await wait(p, 400);
    check(await p.$$eval('#checks-root .ck-row', r => r.length) === 2, 'not hidden on delete');
    await p.click('.m3-snack-a'); await wait(p, 300);
    check(await p.$$eval('#checks-root .ck-row', r => r.length) === 3, 'undo delete');
    check(!(await calls(p)).some(x => x.fn === 'hub_check_delete'), 'deleted despite Undo');
    await p.evaluate(() => goTo('home')); await wait(p, 500);
    const home = await p.$eval('#ck-home', h => h.innerText).catch(() => '');
    check(/Turn in 1 check/.test(home), 'home card: ' + home);
    await p.screenshot({ path: path.join(SHOTS, 'home-phone.png') });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async notification_link(browser) {
    const s = await setup(browser, { viewport: VP.ipad });
    const p = s.page;
    await p.evaluate((id) => { goTo('home'); location.hash = ''; window.hqChecks.open(id); goTo('checks'); }, C); await wait(p, 800);
    const t = await p.$eval('.m3-sheet-h', h => h.innerText).catch(() => '');
    check(/Main St Offices/.test(t), 'deep link did not open: ' + t);
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async dark_shots(browser) {
    const s = await setup(browser, { viewport: VP.phone, theme: 'dark' });
    await s.page.screenshot({ path: path.join(SHOTS, 'office-phone-dark.png') });
    await s.page.click('[data-ck-open="' + B + '"]'); await wait(s.page, 500);
    await s.page.screenshot({ path: path.join(SHOTS, 'detail-phone-dark.png') }); await s.close();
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
