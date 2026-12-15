// Workspace UI tests (Today, Tasks, shell, task screen). Run from the repo root:
//   node tests/workspace/ui-test.js <case|all>      (app served at BASE, default http://127.0.0.1:8791/)
// Uses the faked HubDB from tests/boards/ui-test.js. Today is pinned to Tuesday 2026-12-15 (window.__hqToday).
const { chromium } = require('playwright');
const { signedInPage, teamFixtures, VP } = require('../boards/ui-test.js');

function check(c, m) { if (!c) throw new Error(m); }
const TODAY = '2026-12-15';
function fixtures() {
  const fx = teamFixtures();
  const it = (id) => fx.tables.hub_board_items.find(x => x.id === id);
  it('i1').vals['B1-cdu'] = '2026-12-14';      // late, mine
  it('i3').vals['B1-cdu'] = '2026-12-14';      // late + Stuck, mine (same day as i1)
  it('i2').vals['B1-cdu'] = undefined;          // no date
  delete it('i2').vals['B1-cdu'];
  fx.tables.hub_board_items.push(Object.assign({}, it('i2'), { id: 'i6', title: 'Walk the Durham HOA', vals: { 'B1-cst': 'st-ns', 'B1-cdu': TODAY, 'B1-cpr': 'pr-m' }, pos: 9 }));
  fx.tables.hub_board_items.push(Object.assign({}, it('i2'), { id: 'i7', title: 'Sign the van lease', vals: { 'B1-cst': 'st-ns', 'B1-cdu': '2026-12-18' }, pos: 10, checklist: [{ id: 'c1', t: 'Read', done: true }, { id: 'c2', t: 'Sign', done: false }, { id: 'c3', t: 'Send', done: false }] }));
  const recent = new Date(Date.now() - 3600e3).toISOString();
  fx.tables.hub_board_activity = [
    { id: 'a1', item_id: 'i2', board_id: 'B1', actor: 'u2', actor_name: 'Dylan Harris', kind: 'status', data: {}, created_at: recent },
    { id: 'a2', item_id: 'i6', board_id: 'B1', actor: 'u3', actor_name: 'Ryan Sheridan', kind: 'due', data: {}, created_at: recent },
    { id: 'a3', item_id: 'i1', board_id: 'B1', actor: 'u1', actor_name: 'Tim Cook', kind: 'status', data: {}, created_at: recent }
  ];
  fx.tables.hub_board_item_seen = [];
  fx.rpc.hub_sm_jobs = { data: [{ id: 'j1', start: TODAY + 'T09:30:00', cust: { name: 'Meadowmont HOA', street: 'Meadowmont Ln' }, service: 'Window cleaning' }] };
  return fx;
}
async function openWs(browser, o = {}) {
  const s = await signedInPage(browser, { role: o.role || 'admin', viewport: o.viewport || VP.desktop, fixtures: o.fixtures || fixtures(), theme: o.theme,
    init: () => { window.__hqToday = '2026-12-15'; try { localStorage.removeItem('hq-ws-tab'); localStorage.removeItem('hq-ws-mine'); } catch (e) {} } });
  await s.page.evaluate(() => goTo('boards'));
  if ((o.role || 'admin') !== 'field') await s.page.waitForSelector('#ws-root [data-ws-view]', { timeout: 6000 });
  await s.page.waitForTimeout(400);
  s.errs = () => s.errors.filter(e => !/WebSocket connection/.test(e));
  return s;
}
const rpc = (page, name) => page.evaluate((n) => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n), name);
const tab = async (p, t) => { await p.click('#ws-root [data-ws-tab="' + t + '"]'); await p.waitForTimeout(300); };
async function swipe(page, sel, dx) {
  const b = await page.$eval(sel, el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.dispatchEvent(sel, 'pointerdown', { pointerType: 'touch', clientX: b.x, clientY: b.y, button: 0, bubbles: true });
  for (let i = 1; i <= 6; i++) await page.dispatchEvent(sel, 'pointermove', { pointerType: 'touch', clientX: b.x + dx * i / 6, clientY: b.y, bubbles: true });
  await page.dispatchEvent(sel, 'pointerup', { pointerType: 'touch', clientX: b.x + dx, clientY: b.y, bubbles: true });
  await page.waitForTimeout(500);
}

const CASES = {
  async shell(browser) {
    const t = await openWs(browser, { role: 'field' });
    check(!(await t.page.$('#ws-root [data-ws-tab]')), 'a tech sees no Workspace');
    await t.close();
    const s = await openWs(browser);
    const p = s.page;
    const tabs = await p.$$eval('#ws-root [role=tab][data-ws-tab]', els => els.map(e => e.textContent.trim()));
    check(tabs.join() === 'Today,Tasks,Projects', 'tabs ' + tabs);
    check(await p.$eval('#ws-root .ws-date', e => e.textContent.trim()) === 'Tuesday, December 15', 'date');
    check(!(await p.$('#ws-root .pgh')), 'no greeting hero on desktop');
    check(await p.$eval('#boards-root', e => getComputedStyle(e).display === 'none'), 'board hidden on Today');
    await tab(p, 'projects');
    check(await p.$eval('#boards-root', e => getComputedStyle(e).display !== 'none'), 'Projects shows the board');
    await tab(p, 'today');
    await p.click('#ws-root [data-ws-new]'); await p.waitForSelector('#ws-root [data-ws-newform]');
    await p.fill('#ws-root [data-ws-newform] input[name=title]', 'Check the Cary bid');
    await p.selectOption('#ws-root [data-ws-newform] select[name=owner]', 'u3');
    await p.click('#ws-root [data-ws-newform] input[name=pri][value=High] + span');
    await p.click('#ws-root [data-ws-newform] button[type=submit]'); await p.waitForTimeout(400);
    const add = await rpc(p, 'hub_board_add_item');
    check(add.length === 1 && add[0].args.p_board === 'B3' && add[0].args.p_group === null && add[0].args.p_vals['B3-cdu'] === TODAY && add[0].args.p_vals['B3-cpr'] === 'pr-h', 'add to Ryan ' + JSON.stringify(add));
    check(!(await p.$('#ws-root .ws-sheet')), 'sheet closed');
    check(!s.errs().length, s.errs().join(' | ')); await s.close();
  },
  async today(browser) {
    // Phone
    const s = await openWs(browser, { viewport: VP.phone });
    const p = s.page;
    const sub = await p.$eval('#ws-root .pgh', e => e.innerText);
    const m = /(\d+) today, (\d+) late/.exec(sub);
    check(m, 'header line ' + sub);
    const due = await p.$$eval('#ws-root .ws-due [data-ws-row]', els => els.length);
    check(due === +m[1] + +m[2] && due === 3, 'due card ' + due + ' vs ' + sub);
    check(!(await p.$('#ws-root .ws-tl')), 'no timeline on phone');
    check(await p.$eval('#ws-root .ws-first .ws-first-t', e => e.textContent) === 'Quote for Main St offices', 'stuck first');
    const nNew = await p.$$eval('#ws-root [data-ws-nrow]', els => els.map(e => e.getAttribute('data-ws-nrow')).sort().join());
    check(nNew === 'i2,i6', 'new for me (not my own change) ' + nNew);
    await p.click('#ws-root [data-ws-clearall]'); await p.waitForTimeout(300);
    check(!(await p.$('#ws-root [data-ws-nrow]')), 'cleared');
    const up = await p.evaluate(() => window.__bdCalls.filter(c => c.table === 'hub_board_item_seen' && c.write === 'upsert'));
    check(up.length === 1 && up[0].values.length === 2, 'seen written ' + JSON.stringify(up));
    check(await p.$eval('#ws-root .ws-jobs', e => e.innerText.includes('Meadowmont HOA')), 'jobs');
    await s.close();
    // Desktop
    const d = await openWs(browser, { viewport: VP.desktop });
    const q = d.page;
    const lanes = await q.$$eval('#ws-root .ws-chip', els => els.map(e => [e.getAttribute('data-ws-open'), e.style.gridColumn, e.style.gridRow]));
    const a = lanes.find(x => x[0] === 'i1'), b = lanes.find(x => x[0] === 'i3');
    check(a && b && a[1] === b[1] && a[2] !== b[2], 'same-day chips in different lanes ' + JSON.stringify(lanes));
    check(await q.$eval('#ws-root .ws-chip.is-top', e => e.getAttribute('data-ws-open')) === 'i3', 'top chip solid');
    check(await q.$eval('#ws-root .ws-chip[data-ws-open="i7"]', e => e.innerText.includes('1/3')), 'steps as text');
    const rows = await q.$$eval('#ws-root .ws-drow', rs => rs.map(r => [...r.querySelectorAll(':scope > .ws-card')].map(c => c.offsetHeight)));
    check(rows.length === 2 && rows.every(r => r.every(h => h === r[0] && h % 60 === 0 && h >= 360)), 'rows snap ' + JSON.stringify(rows));
    check(!d.errs().length, d.errs().join(' | ')); await d.close();
  },
  async tasks(browser) {
    const s = await openWs(browser, { viewport: VP.phone });
    const p = s.page;
    await tab(p, 'tasks');
    check(!(await p.$('#ws-root [data-ws-row="d1"]')), 'Mine hides Dylan’s');
    await p.click('#ws-root [data-ws-mine="team"]'); await p.waitForTimeout(200);
    check(await p.$('#ws-root [data-ws-row="d1"]'), 'Team shows Dylan’s');
    const roDis = await p.$eval('#ws-root [data-ws-row="d1"] .ws-chk', e => [e.disabled, e.title]);
    check(roDis[0] && /Only Dylan/.test(roDis[1]), 'read-only check ' + roDis);
    await p.click('#ws-root [data-ws-mine="me"]'); await p.waitForTimeout(200);
    const noDate = await p.$$eval('#ws-root section.ws-grp', gs => gs.map(g => [g.querySelector('[data-ws-grp]').getAttribute('data-ws-grp'), [...g.querySelectorAll('[data-ws-row]')].map(r => r.getAttribute('data-ws-row'))]));
    const nd = noDate.find(g => g[0] === 'none');
    check(nd && nd[1].includes('i2') && noDate.filter(g => g[0] !== 'done').pop()[0] === 'none', 'No date group last ' + JSON.stringify(noDate));
    await swipe(p, '#ws-root [data-ws-row="i6"]', 140);
    const set = await rpc(p, 'hub_board_set');
    check(set.length === 1 && set[0].args.p_item === 'i6' && set[0].args.p_value === 'st-dn', 'swipe right finishes ' + JSON.stringify(set));
    await p.click('.m3-snack-a'); await p.waitForTimeout(400);
    const set2 = await rpc(p, 'hub_board_set');
    check(set2.length === 2 && set2[1].args.p_value === 'st-ns', 'undo ' + JSON.stringify(set2));
    await swipe(p, '#ws-root [data-ws-row="i7"]', -140);
    await p.waitForSelector('#ws-root .ws-sheet [data-ws-setdue]');
    await p.click('#ws-root .ws-sheet .ws-opt:nth-child(2)'); await p.waitForTimeout(400);
    const set3 = await rpc(p, 'hub_board_set');
    check(set3[set3.length - 1].args.p_field === 'B1-cdu' && set3[set3.length - 1].args.p_value === '2026-12-16', 'tomorrow ' + JSON.stringify(set3[set3.length - 1]));
    await s.close();
    const d = await openWs(browser, { viewport: VP.desktop });
    await tab(d.page, 'tasks');
    check((await d.page.$$('#ws-root .ws-thead [role=columnheader]')).length === 6, '6 header cells');
    check(!(await d.page.$('#ws-root .ws-hint')), 'no swipe hint on desktop');
    check(!d.errs().length, d.errs().join(' | ')); await d.close();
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
  console.log((names.length - failed) + '/' + names.length + ' passed');
  process.exit(failed ? 1 : 0);
})();
module.exports = { openWs, fixtures, CASES };
