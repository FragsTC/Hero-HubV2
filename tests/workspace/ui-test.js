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
  fx.tables.hub_projects = [{ id: 'pA', name: 'Bids', owner: 'u1', members: [], status: 'active', created_by: 'u1' }];
  fx.tables.hub_goals = [];
  it('i1').project_id = 'pA'; it('i3').project_id = 'pA';
  fx.rpc.hub_sm_jobs = { data: [{ id: 'j1', start: TODAY + 'T09:30:00', cust: { name: 'Meadowmont HOA', street: 'Meadowmont Ln' }, service: 'Window cleaning' },
    { id: 'j2', acct: 'cary', start: TODAY + 'T11:00:00', cust: { name: 'Zz Cary Customer', street: 'Zz Cary Ln' }, service: 'Gutter cleaning' }] };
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
    check(await p.$eval('#boards-root', e => getComputedStyle(e).display === 'none'), 'Projects tab hides the old board');
    await p.click('#ws-root [data-ws-boardview]'); await p.waitForTimeout(200);
    check(await p.$eval('#boards-root', e => getComputedStyle(e).display !== 'none'), 'board view on request');
    await p.click('#ws-root [data-ws-boardview]'); await p.waitForTimeout(200);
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
    const cary = await p.$$eval('#ws-root .ws-jrow', rs => rs.map(r => /\bCary\b/.test(r.querySelector('.ws-row-m').innerText)));
    check(JSON.stringify(cary) === '[false,true]', 'Cary label on the Cary job only: ' + JSON.stringify(cary));
    const dk = await openWs(browser, { viewport: VP.desktop });
    check(!(await dk.page.$('#ws-root .ws-jobs')), 'no jobs card on desktop');
    check(!(await dk.page.$('#ws-root .ws-first')) && !(await dk.page.$('#ws-root .ws-tl-side')), 'no Do this first card on desktop');
    const chipSt = await dk.page.$$eval('#ws-root .ws-chip', els => els.map(e => [e.getAttribute('data-ws-open'), (e.querySelector('.ws-st') || {}).textContent || '']));
    check(chipSt.find(x => x[0] === 'i3')[1] === 'Stuck' && chipSt.find(x => x[0] === 'i1')[1] === 'Working on it', 'week chips show status ' + JSON.stringify(chipSt));
    check(await dk.page.evaluate(() => document.querySelector('#ws-root .ws-tl-grid').offsetWidth > document.querySelector('#ws-root .ws-tl').offsetWidth - 60), 'week grid is full width');
    const hdr = await dk.page.$$eval('#ws-root .ws-tl-d', els => els.map(e => [e.querySelector('.ws-tl-dn') && e.querySelector('.ws-tl-dn').textContent, (e.querySelector('.ws-tl-dc') || {}).textContent || '', !!e.querySelector('.ws-tl-prog'), e.classList.contains('is-today'), e.classList.contains('is-past')]));
    check(hdr.length === 5 && hdr[1][0] === '15' && hdr[1][3] && hdr[0][4] && hdr.every(h => h[2]), 'day headers ' + JSON.stringify(hdr));
    check(/2 open/.test(hdr[0][1]) && /late/.test(hdr[0][1]), 'Monday counts ' + hdr[0][1]);
    check((await dk.page.$$('#ws-root .ws-tl-col')).length === 5 && !!(await dk.page.$('#ws-root .ws-tl-col.is-today')), 'day columns, today marked');
    check(!(await dk.page.$('#ws-root .ws-oldlate')) && !(await dk.page.$('#ws-root .ws-tl-side .ws-inl')), 'no count line on the week');
    check(await dk.page.evaluate(() => document.querySelector('#ws-root .ws-proj').offsetWidth === document.querySelector('#ws-root .ws-tl').offsetWidth), 'project progress full width');
    check(await dk.page.$('#ws-root .ws-proj .ws-ring') && (await dk.page.$$('#ws-root .ws-proj .ws-prow:not(.ws-prow-h) .ws-sbar')).length >= 1, 'ring and bars');
    await dk.close();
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
    check(rows.length === 1 && rows.every(r => r.every(h => h === 540)), 'rows fixed at 540 ' + JSON.stringify(rows));
    check(!d.errs().length, d.errs().join(' | ')); await d.close();
  },
  async tasks(browser) {
    const s = await openWs(browser, { viewport: VP.phone });
    const p = s.page;
    await tab(p, 'tasks');
    check(!(await p.$('#ws-root [data-ws-row="d1"]')), 'Mine hides Dylan’s');
    await p.click('#ws-root [data-ws-mine="team"]'); await p.waitForTimeout(200);
    check(await p.$('#ws-root [data-ws-row="d1"]'), 'Team shows Dylan’s');
    const roDis = await p.$eval('#ws-root [data-ws-row="d1"] .ws-chk', e => [e.getAttribute('aria-disabled') === 'true', e.title]);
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
    check((await d.page.$$('#ws-root .ws-thead [role=columnheader]')).length === 7, '7 header cells');
    check(!(await d.page.$('#ws-root .ws-hint')), 'no swipe hint on desktop');
    check(!d.errs().length, d.errs().join(' | ')); await d.close();
  },
  async panel(browser) {
    const d = await openWs(browser, { viewport: VP.desktop });
    const p = d.page;
    // Opening a New item clears it from New for you and records it as seen.
    check(!!(await p.$('#ws-root [data-ws-nrow="i2"]')), 'i2 starts as new');
    await p.click('#ws-root [data-ws-nrow="i2"] [data-ws-open]');
    await p.waitForSelector('#bd-panel:not([hidden])', { timeout: 4000 }); await p.waitForTimeout(300);
    check(!(await p.$('#ws-root [data-ws-nrow="i2"]')), 'i2 left New for you');
    const seen = await p.evaluate(() => window.__bdCalls.filter(c => c.table === 'hub_board_item_seen' && JSON.stringify(c).indexOf('i2') >= 0).length);
    check(seen >= 1, 'seen written for i2');
    // Desktop panel is 440px.
    const w = await p.$eval('#bd-panel', el => Math.round(el.getBoundingClientRect().width));
    check(Math.abs(w - 440) <= 1, 'panel width ' + w);
    // Grid: Due, Priority, List, Who's on it, then Project full width. Status below it.
    await p.waitForSelector('#bd-panel [data-bdi-project]', { timeout: 3000 });
    const labels = await p.$$eval('#bd-panel .bdi-grid .bdi-tile-l', els => els.map(e => e.textContent.trim()));
    check(labels.join('|') === 'Due|Priority|List|Who\u2019s on it|Project', 'grid ' + labels.join('|'));
    check(!!(await p.$('#bd-panel .bdi-status [data-bd-field="B1-cst"]')), 'status row');
    // Custom columns and repeat live in a closed "More fields".
    const more = await p.$eval('#bd-panel details.bdi-more', el => ({ open: el.open, sum: el.querySelector('summary').textContent.trim(), num: !!el.querySelector('[data-bd-field="B1-cnum"]'), rep: !!el.querySelector('[data-bdi-repeat]') }));
    check(!more.open && more.sum === 'More fields' && more.num && more.rep, 'more fields ' + JSON.stringify(more));
    // Mark done: status to Done, moved to the Done section, panel closes, Undo offered.
    check((await p.$eval('#bd-panel [data-bdi-markdone]', b => b.textContent.trim())) === 'Mark done', 'mark done label');
    await p.click('#bd-panel [data-bdi-markdone]'); await p.waitForTimeout(500);
    const set = (await rpc(p, 'hub_board_set')).filter(c => c.args.p_item === 'i2');
    check(set.length && set[set.length - 1].args.p_field === 'B1-cst' && set[set.length - 1].args.p_value === 'st-dn', 'set done ' + JSON.stringify(set));
    const mv = (await rpc(p, 'hub_board_move')).filter(c => c.args.p_item === 'i2');
    check(mv.length && mv[mv.length - 1].args.p_group === 'B1-g3', 'moved to Done ' + JSON.stringify(mv));
    check(await p.$eval('#bd-panel', el => el.hidden), 'panel closed');
    check((await p.$eval('.m3-snack-a', b => b.textContent.trim())) === 'Undo', 'undo offered');
    // A done item offers Reopen.
    await p.evaluate(() => window.hqBoards.openItem('i4')); await p.waitForSelector('#bd-panel:not([hidden])'); await p.waitForTimeout(200);
    check((await p.$eval('#bd-panel [data-bdi-markdone]', b => b.textContent.trim())) === 'Reopen', 'reopen label');
    check(!d.errs().length, d.errs().join(' | ')); await d.close();
    // Phone: still a bottom sheet.
    const s = await openWs(browser, { viewport: VP.phone });
    await tab(s.page, 'tasks');
    await s.page.click('#ws-root [data-ws-open="i6"]'); await s.page.waitForSelector('#bd-panel:not([hidden])'); await s.page.waitForTimeout(400);
    const r = await s.page.$eval('#bd-panel', el => { const b = el.getBoundingClientRect(); return { w: b.width, bottom: b.bottom }; });
    check(r.w >= VP.phone.width - 1 && Math.abs(r.bottom - VP.phone.height) <= 2, 'phone sheet ' + JSON.stringify(r));
    check(!s.errs().length, s.errs().join(' | ')); await s.close();
  }

};

CASES.hardening = async function (browser) {
  // I5: the server caps rows; every item still loads (paged). I1: project % counts old done items.
  const fx = fixtures();
  const base = fx.tables.hub_board_items.find(x => x.id === 'i2');
  const g = base.group_id;
  for (let k = 0; k < 9; k++) fx.tables.hub_board_items.push(Object.assign({}, base, { id: 'old' + k, title: 'Old ' + k, group_id: g, vals: { 'B1-cst': 'st-dn' }, done_at: '2026-11-01T12:00:00Z', pos: 50 + k, project_id: 'pA' }));
  fx.tables.hub_board_items.push(Object.assign({}, base, { id: 'zz-last', title: 'Last page task', vals: { 'B1-cst': 'st-ns', 'B1-cdu': TODAY }, pos: 99 }));
  fx.maxRows = { hub_board_items: 5 };
  const s = await openWs(browser, { viewport: VP.desktop, fixtures: fx });
  const p = s.page;
  check(await p.evaluate(() => window.hqWs.state.tasks.some(t => t.id === 'zz-last')), 'item past the row cap is missing');
  const pct = await p.$$eval('#ws-root .ws-proj .ws-prow:not(.ws-prow-h)', ls => ls.map(l => l.innerText));
  const hit = pct.find(t => /\d+%/.test(t) && +/(\d+)%/.exec(t)[1] >= 50);
  check(hit, 'project % ignores old done items ' + JSON.stringify(pct));
  // I2: a refresh keeps an open New task sheet and its text.
  await p.click('#ws-root .ws-newbtn'); await p.waitForSelector('#ws-root [data-ws-newform]');
  await p.fill('#ws-root [data-ws-newform] input[name=title]', 'Half typed');
  await p.evaluate(() => window.hqWs.refresh()); await p.waitForTimeout(300);
  check(await p.$eval('#ws-root [data-ws-newform] input[name=title]', e => e.value).catch(() => '') === 'Half typed', 'refresh wiped the sheet');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // I3: a double tap writes once.
  await p.evaluate(() => { const b = document.querySelector('#ws-root .ws-due [data-ws-row="i3"] [data-ws-done]'); b.click(); b.click(); });
  await p.waitForTimeout(800);
  const sets = await rpc(p, 'hub_board_set');
  check(sets.filter(c => c.args.p_value === 'st-dn').length === 1, 'double tap wrote ' + JSON.stringify(sets.map(c => c.args)));
  check(!s.errs().length, s.errs().join(' | ')); await s.close();
  // I4: on phone, tapping a read-only check says why.
  const m = await openWs(browser, { viewport: VP.phone });
  const q = m.page;
  await tab(q, 'tasks'); await q.click('#ws-root [data-ws-mine="team"]'); await q.waitForTimeout(200);
  await q.click('#ws-root [data-ws-row="d1"] .ws-chk', { force: true }); await q.waitForTimeout(300);   // aria-disabled: Playwright would wait forever
  check(/Only Dylan/.test(await q.$eval('.m3-snack', e => e.innerText).catch(() => '')), 'no reason shown on tap');
  check(!(await rpc(q, 'hub_board_set')).length, 'read-only tap wrote');
  await q.waitForTimeout(4500);
  await swipe(q, '#ws-root [data-ws-row="d1"]', 140);
  check(/Only Dylan/.test(await q.$eval('.m3-snack', e => e.innerText).catch(() => '')), 'no reason shown on swipe');
  check(!(await rpc(q, 'hub_board_set')).length, 'read-only swipe wrote');
  await m.close();
};
CASES.scroll = async function (browser) {
  for (const vp of [VP.desktop, VP.phone]) {
    const s = await openWs(browser, { viewport: vp });
    const p = s.page;
    if (vp === VP.phone) await tab(p, 'tasks');
    const before = await p.evaluate(() => {
      const r = document.getElementById('ws-root'); let sc = document.scrollingElement;
      for (let x = r.parentElement; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).overflowY; if ((o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight) { sc = x; break; } }
      sc.scrollTop = sc.scrollHeight; window.__sc = sc; window.__low = sc.scrollTop;
      const t0 = performance.now(); const tick = () => { window.__low = Math.min(window.__low, sc.scrollTop); if (performance.now() - t0 < 1500) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      return sc.scrollTop;
    });
    const sel = vp === VP.phone ? '#ws-root [data-ws-row="i6"] .ws-chk' : '#ws-root .ws-due [data-ws-row="i3"] [data-ws-done]';
    await p.evaluate((q) => document.querySelector(q).click(), sel);
    await p.waitForTimeout(1600);
    const after = await p.evaluate(() => window.__low);   // lowest scroll seen in any frame
    check(before > 0 && Math.abs(after - before) <= 2, (vp === VP.phone ? 'phone' : 'desktop') + ' page moved ' + before + ' -> ' + after);
    await s.close();
  }
};
CASES.status = async function (browser) {
  // Phone Today: every open row shows its status; Stuck is red; tap to change, Done is not offered, Undo puts it back.
  const s = await openWs(browser, { viewport: VP.phone });
  const p = s.page;
  const st = await p.$$eval('#ws-root .ws-row[data-ws-row] .ws-st', els => els.map(e => [e.closest('[data-ws-row]').getAttribute('data-ws-row'), e.textContent, e.tagName, e.classList.contains('is-stuck')]));
  const i6 = st.find(x => x[0] === 'i6'), i3 = st.find(x => x[0] === 'i3');
  check(i6 && i6[1] === 'Not started' && i6[2] === 'BUTTON', 'i6 status ' + JSON.stringify(st));
  check(i3 && i3[3], 'stuck is marked ' + JSON.stringify(i3));
  await p.click('#ws-root [data-ws-row="i6"] [data-ws-status]');
  await p.waitForSelector('#ws-root .ws-sheet [data-ws-setstatus]');
  const opts = await p.$$eval('#ws-root .ws-sheet [data-ws-setstatus]', els => els.map(e => e.getAttribute('data-ws-setstatus')));
  check(!opts.includes('st-dn') && opts.includes('st-wo'), 'options ' + opts);
  check(!(await p.$('#bd-panel:not([hidden])')), 'status tap did not open the task');
  await p.click('#ws-root .ws-sheet [data-ws-setstatus="st-wo"]'); await p.waitForTimeout(400);
  const set = await rpc(p, 'hub_board_set');
  check(set.length === 1 && set[0].args.p_item === 'i6' && set[0].args.p_field === 'B1-cst' && set[0].args.p_value === 'st-wo', 'set ' + JSON.stringify(set));
  check(/Working on it/.test(await p.$eval('.m3-snack', e => e.textContent)), 'snack names the new status');
  await p.click('.m3-snack-a'); await p.waitForTimeout(400);
  const set2 = await rpc(p, 'hub_board_set');
  check(set2.length === 2 && set2[1].args.p_value === 'st-ns', 'undo ' + JSON.stringify(set2));
  // Tasks: someone else's row shows status but cannot change it; By list groups by the board's sections and is remembered.
  await tab(p, 'tasks');
  await p.click('#ws-root [data-ws-mine="team"]'); await p.waitForTimeout(200);
  check(await p.$eval('#ws-root [data-ws-row="d1"] .ws-st', e => e.tagName) === 'SPAN', 'read-only status is not a button');
  await p.click('#ws-root [data-ws-by="list"]'); await p.waitForTimeout(200);
  const grps = await p.$$eval('#ws-root section.ws-grp [data-ws-grp]', els => els.map(e => e.getAttribute('data-ws-grp')));
  check(grps.length >= 2 && grps.filter(g => g !== 'done').every(g => /^list-/.test(g)), 'by list sections ' + grps);
  check(await p.evaluate(() => localStorage.getItem('hq-ws-by')) === 'list', 'by list remembered');
  await s.close();
  // Desktop: cards stay 540 tall with a long list; the list scrolls inside the card and keeps its place after a finish.
  const fx = fixtures();
  for (let i = 0; i < 30; i++) fx.tables.hub_board_items.push({ id: 'z' + i, board_id: 'B1', group_id: 'B1-g1', title: 'Late task ' + i, vals: { 'B1-cst': 'st-ns', 'B1-cdu': '2026-12-1' + (i % 4) }, pos: 100 + i });
  const d = await openWs(browser, { viewport: VP.desktop, fixtures: fx });
  const q = d.page;
  const hs = await q.$$eval('#ws-root .ws-drow > .ws-card', cs => cs.map(c => c.offsetHeight));
  check(hs.length === 3 && hs.every(h => h === 540), 'fixed height ' + hs);
  const sc = await q.$eval('#ws-root .ws-due .ws-list', l => { l.scrollTop = 300; return [l.scrollHeight > l.clientHeight, l.scrollTop]; });
  check(sc[0] && sc[1] > 0, 'due list scrolls ' + sc);
  await q.evaluate(() => document.querySelector('#ws-root .ws-due [data-ws-row="z5"] .ws-chk').click()); await q.waitForTimeout(800);
  const kept = await q.$eval('#ws-root .ws-due .ws-list', l => l.scrollTop);
  check(kept > 200, 'list kept its place ' + kept);
  check(!d.errs().length, d.errs().join(' | ')); await d.close();
};
function projFixtures() {
  const fx = fixtures();
  fx.tables.hub_projects = [
    { id: 'p1', name: 'Spring HOA push', owner: 'u1', members: ['u3'], due: '2027-03-01', status: 'active', created_by: 'u1' },
    { id: 'p2', name: 'Van fleet refresh', owner: 'u3', members: [], due: null, status: 'active', created_by: 'u3' }
  ];
  fx.tables.hub_goals = [{ id: 'g1', title: 'Revenue', month: '2026-12-01', target: 60000, current: 12500, unit: '$' }];
  fx.tables.hub_board_items.find(x => x.id === 'i1').project_id = 'p1';
  fx.tables.hub_board_items.find(x => x.id === 'i6').project_id = 'p1';
  fx.rpc.hub_project_save = { data: 'p-new' };
  fx.rpc.hub_goal_save = { data: 'g-new' };
  fx.rpc.hub_board_add_item = { data: 'i-new' };
  return fx;
}
CASES.projects = async function (browser) {
  const s = await openWs(browser, { fixtures: projFixtures() });
  const p = s.page;
  await tab(p, 'projects');
  check(await p.$eval('#boards-root', e => getComputedStyle(e).display === 'none'), 'old board hidden');
  const goal = await p.$eval('#ws-root .ws-goal', e => e.innerText.replace(/\s+/g, ' '));
  check(/Revenue/.test(goal) && /\$12,500 of \$60,000/.test(goal) && /21%/.test(goal), 'goal bar ' + goal);
  const cards = await p.$$eval('#ws-root .ws-pcard-n', els => els.map(e => e.textContent));
  check(cards.join('|') === 'Spring HOA push|Van fleet refresh', 'cards ' + cards);
  const c1 = await p.$eval('#ws-root .ws-pcard', e => e.innerText.replace(/\s+/g, ' '));
  check(/0% 0 of 2 done/.test(c1) && /1 late/.test(c1) && /Led by Tim/.test(c1), 'card 1 ' + c1);
  check(await p.$eval('#ws-root .ws-pcard:nth-child(2)', e => /No tasks yet/.test(e.innerText)), 'empty project says so');
  await p.screenshot({ path: 'tests/workspace/shots/projects-desk-list.png' });
  // one project
  await p.click('#ws-root [data-ws-proj="p1"]'); await p.waitForTimeout(300);
  await p.screenshot({ path: 'tests/workspace/shots/projects-desk-detail.png' });
  check(await p.$eval('#ws-root .ws-pd-h h2', e => e.textContent) === 'Spring HOA push', 'detail title');
  const rowsIn = await p.$$eval('#ws-root .ws-pd [data-ws-row]', els => els.map(e => e.getAttribute('data-ws-row')).sort());
  check(rowsIn.join() === 'i1,i6', 'detail rows ' + rowsIn);
  await p.click('#ws-root [data-ws-newin="p1"]'); await p.waitForSelector('#ws-root [data-ws-newform]');
  check(await p.$eval('#ws-root [data-ws-newform] select[name=project]', e => e.value) === 'p1', 'project preselected');
  await p.fill('#ws-root [data-ws-newform] input[name=title]', 'Mail the HOA flyer');
  await p.click('#ws-root [data-ws-newform] button[type=submit]'); await p.waitForTimeout(500);
  const set = (await rpc(p, 'hub_board_set')).filter(c => c.args.p_field === 'project');
  check(set.length === 1 && set[0].args.p_item === 'i-new' && set[0].args.p_value === 'p1', 'new task tagged ' + JSON.stringify(set));
  await p.click('#ws-root [data-ws-back]'); await p.waitForTimeout(200);
  // new project
  await p.click('#ws-root [data-ws-newproj]'); await p.waitForSelector('#ws-root [data-ws-projform]');
  await p.click('#ws-root [data-ws-projform] button[type=submit]'); await p.waitForTimeout(200);
  check(/name/i.test(await p.$eval('#ws-root .ws-sheet', e => e.innerText)), 'blank name stopped');
  await p.fill('#ws-root [data-ws-projform] input[name=name]', 'Gutter guard launch');
  await p.click('#ws-root [data-ws-projform] input[name=members][value=u2] + span');
  await p.fill('#ws-root [data-ws-projform] input[name=due]', '2027-01-31');
  await p.click('#ws-root [data-ws-projform] button[type=submit]'); await p.waitForTimeout(400);
  const ps = await rpc(p, 'hub_project_save');
  check(ps.length === 1 && ps[0].args.p_id === null && ps[0].args.p_name === 'Gutter guard launch' && ps[0].args.p_owner === 'u1' && ps[0].args.p_members.join() === 'u2' && ps[0].args.p_due === '2027-01-31' && ps[0].args.p_status === 'active', 'project save ' + JSON.stringify(ps));
  // goal: bad target, then a good one
  await p.evaluate(() => { hqWs.state.proj = null; hqWs.show('projects'); });
  await p.click('#ws-root [data-ws-newgoal]'); await p.waitForSelector('#ws-root [data-ws-goalform]');
  await p.fill('#ws-root [data-ws-goalform] input[name=title]', 'HOA renewals');
  await p.fill('#ws-root [data-ws-goalform] input[name=target]', '0');
  await p.click('#ws-root [data-ws-goalform] button[type=submit]'); await p.waitForTimeout(200);
  check(/above zero/.test(await p.$eval('#ws-root .ws-sheet', e => e.innerText)), 'target 0 stopped');
  await p.fill('#ws-root [data-ws-goalform] input[name=target]', '12');
  await p.fill('#ws-root [data-ws-goalform] input[name=current]', '3');
  await p.click('#ws-root [data-ws-goalform] button[type=submit]'); await p.waitForTimeout(400);
  const gs = await rpc(p, 'hub_goal_save');
  check(gs.length === 1 && gs[0].args.p_target === 12 && gs[0].args.p_current === 3 && gs[0].args.p_month === '2026-12-01', 'goal save ' + JSON.stringify(gs));
  // Tasks: By project
  await tab(p, 'tasks');
  await p.click('#ws-root [data-ws-by="project"]'); await p.waitForTimeout(200);
  const heads = await p.$$eval('#ws-root .ws-grp-h h3', els => els.map(e => e.firstChild.textContent.trim()));
  check(heads[0] === 'Spring HOA push' && heads.indexOf('No project') === heads.length - (heads.indexOf('Done today') >= 0 ? 2 : 1), 'by project ' + heads);
  await p.click('#ws-root [data-ws-by="date"]');
  // Today: project progress is real projects
  await tab(p, 'today');
  const pr = await p.$$eval('#ws-root .ws-proj .ws-prow-go', els => els.map(e => e.textContent));
  check(pr.indexOf('Spring HOA push') >= 0, 'today progress ' + pr);
  // Task screen: Project picker
  await p.evaluate(() => hqBoards.openItem('i1')); await p.waitForSelector('[data-bdi-setproj]', { timeout: 4000 });
  check(await p.$eval('[data-bdi-setproj]', e => e.value) === 'p1', 'picker shows p1');
  check(await p.$eval('[data-bdi-proj] .bdi-tile-l', e => e.textContent) === 'List', 'section tile is List');
  await p.selectOption('[data-bdi-setproj]', ''); await p.waitForTimeout(400);
  const clr = (await rpc(p, 'hub_board_set')).filter(c => c.args.p_field === 'project' && c.args.p_item === 'i1');
  check(clr.length === 1 && clr[0].args.p_value === null, 'clear project ' + JSON.stringify(clr));
  check(!s.errs().length, s.errs().join(' | '));
  await p.screenshot({ path: 'tests/workspace/shots/projects-desk.png' });
  await s.close();
  // Phone: the same tab stacks
  const m = await openWs(browser, { fixtures: projFixtures(), viewport: VP.phone });
  await tab(m.page, 'projects');
  check(await m.page.$$eval('#ws-root .ws-pcard', els => els.length) === 2, 'phone cards');
  await m.page.screenshot({ path: 'tests/workspace/shots/projects-phone.png', fullPage: true });
  check(!m.errs().length, m.errs().join(' | ')); await m.close();
};

CASES.drag = async function (browser) {
  const s = await openWs(browser, { viewport: { width: 1440, height: 640 } });
  const p = s.page;
  const h = '#ws-root .ws-chip[data-ws-open="i7"] [data-ws-drag]';
  check(await p.$(h), 'drag handle on my chip');
  check(!(await p.$('#ws-root .ws-chip.is-ro [data-ws-drag]')), 'no handle on a chip I cannot change');
  const col = async (i) => p.$eval('#ws-root .ws-tl-d:nth-of-type(' + i + ')', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom + 40 }; });
  const hb = await p.$eval(h, e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.mouse.move(hb.x, hb.y); await p.mouse.down();
  const wed = await col(3);
  await p.mouse.move(hb.x - 20, hb.y, { steps: 3 }); await p.mouse.move(wed.x, wed.y, { steps: 8 });
  check(await p.$('.ws-drag-ghost'), 'drag preview follows the pointer');
  check(await p.$eval('#ws-root .ws-chip[data-ws-open="i7"]', e => e.classList.contains('is-dragging')), 'original chip dims');
  const drop = await p.$eval('#ws-root .ws-tl-drop', e => e.style.gridColumn).catch(() => null);
  const dropDay = await p.$eval('#ws-root .ws-tl-d.is-drop', e => e.innerText).catch(() => '');
  check(drop && /^3/.test(drop) && /Wed/.test(dropDay), 'drop indicator on Wed ' + drop + ' ' + dropDay);
  // auto scroll near the bottom edge
  const top0 = await p.evaluate(() => { let sc = document.scrollingElement; const r = document.getElementById('ws-root'); for (let x = r.parentElement; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).overflowY; if ((o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight) { sc = x; break; } } window.__sc = sc; return sc.scrollTop; });
  await p.mouse.move(wed.x, 635, { steps: 4 }); await p.waitForTimeout(500);
  const top1 = await p.evaluate(() => window.__sc.scrollTop);
  check(top1 > top0 + 20, 'auto scroll ' + top0 + ' -> ' + top1);
  await p.mouse.move(wed.x, 300, { steps: 4 }); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__sc.scrollTop = 0; }); await p.waitForTimeout(100);
  const wed2 = await col(3);
  await p.mouse.move(wed2.x, wed2.y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(500);
  check(!(await p.$('.ws-drag-ghost')) && !(await p.$('#ws-root .ws-tl-drop')), 'preview and indicator gone');
  const set = await rpc(p, 'hub_board_set');
  check(set.length === 1 && set[0].args.p_item === 'i7' && set[0].args.p_value === '2026-12-16', 'drop sets Wed ' + JSON.stringify(set.map(c => c.args)));
  check(/Moved to/.test(await p.$eval('.m3-snack', e => e.innerText).catch(() => '')), 'snack with undo');
  // a click on the handle does not open the task; arrows move a day
  await p.waitForTimeout(4500);
  await p.focus('#ws-root .ws-chip[data-ws-open="i6"] [data-ws-drag]');
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500);
  const set2 = await rpc(p, 'hub_board_set');
  check(set2.length === 2 && set2[1].args.p_item === 'i6' && set2[1].args.p_value === '2026-12-16', 'arrow right moves a day ' + JSON.stringify(set2.map(c => c.args)));
  check(!(await p.$('#bd-panel:not([hidden])')), 'handle opened the task');
  check(!s.errs().length, s.errs().join(' | ')); await s.close();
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
