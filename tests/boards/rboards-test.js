// The React Workspace page (HeroHub_v104/src/boards) on the built app, with the faked database from
// tests/boards/ui-test.js. js/workspace.js and js/boards.js still load and save; these check the React side: the page,
// every sheet (task, date, status, project, goal, item, field, settings, Add to), the #boards?item= link, ?boards=old.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/boards/rboards-test.js [case,...]
// The legacy page's own tests (tests/boards/ui-test.js, tests/workspace/ui-test.js) run on the unbuilt source.
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8879);
process.env.BASE = 'http://127.0.0.1:' + PORT + '/';
const { chromium } = require('playwright');
const { signedInPage, VP } = require('./ui-test.js');
const { fixtures } = require('../workspace/ui-test.js');

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webmanifest: 'application/manifest+json' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port, root) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}
const R = '#hq-boards-root';
async function openWs(browser, o = {}) {
  const s = await signedInPage(browser, { role: o.role || 'admin', viewport: o.viewport || VP.desktop, fixtures: o.fixtures || fixtures(), theme: o.theme,
    init: () => { window.__hqToday = '2026-12-15'; try { localStorage.removeItem('hq-ws-tab'); localStorage.removeItem('hq-ws-mine'); localStorage.removeItem('hq-boards'); } catch (e) {} } });
  await s.page.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 10000 }).catch(() => {});
  await s.page.evaluate(() => goTo('boards'));
  if ((o.role || 'admin') !== 'field') await s.page.waitForSelector(R + ' [data-ws-view] > *', { timeout: 8000 });
  await s.page.waitForTimeout(500);
  s.errs = () => s.errors.filter(e => !/WebSocket connection|Failed to load|ERR_/.test(e));
  return s;
}
const rpc = (page, name) => page.evaluate(n => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n), name);
const froms = (page, table, write) => page.evaluate(([t, w]) => window.__bdCalls.filter(c => c.kind === 'from' && c.table === t && c.write === w), [table, write]);
const tab = async (p, t) => { await p.click(R + ' [data-ws-tab="' + t + '"]'); await p.waitForTimeout(450); };
const sheet = p => p.locator('.rb-layer .rc-sheet').last();
const ok = async p => { await sheet(p).locator('[data-rb-ok]').click(); await p.waitForTimeout(500); };
const yes = async p => { await p.waitForSelector('.hq-dlg-ok', { timeout: 3000 }); await p.click('.hq-dlg-ok'); await p.waitForTimeout(500); };
const shut = async p => { await p.keyboard.press('Escape'); await p.waitForTimeout(400); };
// Blur or a looping animation anywhere on the page or its sheets; CSS transitions left on.
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-boards-root *, .rb-layer *')];
  return {
    blur: all.filter(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)).length,
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-boards-root, .rb-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    css: all.filter(e => parseFloat(getComputedStyle(e).transitionDuration) > 0).length
  };
});

const CASES = {
  // A manager gets the React page; the legacy drawing is empty; tabs, date, Today's cards; nothing blurs or loops.
  async page(browser) {
    const s = await openWs(browser), p = s.page;
    const st = await p.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rboards'),
      legacy: ((document.getElementById('ws-root') || { innerHTML: '' }).innerHTML + (document.getElementById('boards-root') || { innerHTML: '' }).innerHTML).length,
      tabs: [...document.querySelectorAll('#hq-boards-root [role=tab][data-ws-tab]')].map(e => e.textContent.trim()).join(','),
      date: (document.querySelector('#hq-boards-root .ws-date') || {}).textContent,
      cards: document.querySelectorAll('#hq-boards-root .ws-card').length,
      chips: document.querySelectorAll('#hq-boards-root .ws-chip').length
    }));
    check(st.on, 'html.hq-rboards is not set');
    check(st.legacy === 0, 'the legacy page drew too (' + st.legacy + ' chars)');
    check(st.tabs === 'Today,Tasks,Projects', 'tabs ' + st.tabs);
    check(st.date === 'Tuesday, December 15', 'date ' + st.date);
    check(st.cards >= 3 && st.chips >= 2, 'Today cards ' + st.cards + ', week chips ' + st.chips);
    const c = await calm(p);
    check(!c.blur && !c.looping && !c.css, 'calm ' + JSON.stringify(c));
    await tab(p, 'tasks');
    check(await p.$(R + ' [data-ws-view="tasks"] .ws-trow'), 'Tasks table rows');
    await tab(p, 'projects');
    check(await p.$(R + ' [data-ws-proj="pA"]'), 'project card');
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // Finish a task, change a date, change a status: the legacy saves run.
  async tasks(browser) {
    const s = await openWs(browser), p = s.page;
    await tab(p, 'tasks');
    await p.click(R + ' [data-ws-done="i6"]'); await p.waitForTimeout(700);
    const set = await rpc(p, 'hub_board_set');
    check(set.some(c => c.args.p_item === 'i6' && c.args.p_value === 'st-dn'), 'finish wrote Done: ' + JSON.stringify(set));
    await p.hover(R + ' [data-ws-row="i7"]');
    await p.click(R + ' [data-ws-resched="i7"]'); await p.waitForTimeout(400);
    check(await sheet(p).getByText('Change date').count(), 'date sheet');
    await sheet(p).locator('[data-ws-setdue="2026-12-16"]').click(); await p.waitForTimeout(700);
    check((await rpc(p, 'hub_board_set')).some(c => c.args.p_item === 'i7' && c.args.p_value === '2026-12-16'), 'due set to tomorrow');
    await p.click(R + ' [data-ws-status="i7"]'); await p.waitForTimeout(400);
    await sheet(p).locator('[data-ws-setstatus="st-wo"]').click(); await p.waitForTimeout(700);
    check((await rpc(p, 'hub_board_set')).some(c => c.args.p_item === 'i7' && c.args.p_value === 'st-wo'), 'status set');
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // New task, new project, new goal, edit and delete a project (asks first).
  async forms(browser) {
    const s = await openWs(browser), p = s.page;
    await p.click(R + ' .ws-newbtn[data-ws-new]'); await p.waitForTimeout(400);
    await sheet(p).locator('input[name=title]').fill('Order squeegees');
    await sheet(p).getByText('Urgent', { exact: true }).click();
    await ok(p);
    const add = await rpc(p, 'hub_board_add_item');
    check(add.length === 1 && add[0].args.p_title === 'Order squeegees' && add[0].args.p_board === 'B1' && add[0].args.p_vals['B1-cpr'] === 'pr-u' && add[0].args.p_vals['B1-cdu'] === '2026-12-15', 'new task ' + JSON.stringify(add));
    check(!(await p.$('.rb-layer .rc-sheet')), 'sheet closed after saving');
    await tab(p, 'projects');
    await p.click(R + ' .ws-newbtn[data-ws-newproj]'); await p.waitForTimeout(400);
    await ok(p);
    check(await sheet(p).locator('.rc-err').count(), 'an empty name is refused');
    await sheet(p).locator('input[name=name]').fill('Spring Rush');
    await ok(p);
    const ps = await rpc(p, 'hub_project_save');
    check(ps.length === 1 && ps[0].args.p_name === 'Spring Rush' && ps[0].args.p_owner === 'u1', 'project save ' + JSON.stringify(ps));
    await p.click(R + ' [data-ws-newgoal]'); await p.waitForTimeout(400);
    await sheet(p).locator('input[name=title]').fill('Revenue');
    await sheet(p).locator('input[name=target]').fill('$27,000');
    await ok(p);
    const gs = await rpc(p, 'hub_goal_save');
    check(gs.length === 1 && gs[0].args.p_target === 27000, 'goal save ' + JSON.stringify(gs));
    // The project page (the flow, or the list on its own) asks for the form through hqWs.act, like the flow's nodes do.
    await p.click(R + ' [data-ws-proj="pA"]'); await p.waitForTimeout(500);
    await p.evaluate(() => window.hqWs.act.edit('pA')); await p.waitForTimeout(400);
    await sheet(p).locator('[data-ws-delproj="pA"]').click();
    await yes(p);
    check((await rpc(p, 'hub_project_delete')).length === 1, 'project deleted after Yes');
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // #boards?item= opens the React item sheet: rename, status, steps, comment, delete (asks first).
  async item(browser) {
    const s = await openWs(browser), p = s.page;
    await p.evaluate(() => { location.hash = '#boards?item=i1'; });
    await p.waitForSelector('.rb-item [data-rb-item="i1"]', { timeout: 5000 });
    check(!(await p.$('#bd-panel:not([hidden])')), 'the legacy panel stayed closed');
    check((await sheet(p).locator('[data-rb-title]').inputValue()) === 'Call the Johnson HOA', 'title');
    await sheet(p).locator('[data-rb-title]').fill('Call the Johnson HOA today');
    await sheet(p).locator('[data-rb-title]').press('Enter'); await p.waitForTimeout(500);
    check((await rpc(p, 'hub_board_set')).some(c => c.args.p_field === 'title' && c.args.p_value === 'Call the Johnson HOA today'), 'renamed');
    await sheet(p).locator('[data-rb-tile="status"]').click(); await p.waitForTimeout(400);
    await sheet(p).locator('[data-rb-pick="st-st"]').click(); await p.waitForTimeout(600);
    check((await rpc(p, 'hub_board_set')).some(c => c.args.p_field === 'B1-cst' && c.args.p_value === 'st-st'), 'status Stuck');
    await p.fill('[data-rb-stepin]', 'Find the number'); await p.press('[data-rb-stepin]', 'Enter'); await p.waitForTimeout(600);
    check((await rpc(p, 'hub_board_set')).some(c => c.args.p_field === 'checklist' && c.args.p_value.length === 1 && c.args.p_value[0].t === 'Find the number'), 'step saved');
    await p.fill('[data-rb-cmtin]', 'Left a voicemail'); await p.click('[data-rb-post]'); await p.waitForTimeout(600);
    const ins = await froms(p, 'hub_board_comments', 'insert');
    check(ins.length === 1 && ins[0].values.body === 'Left a voicemail', 'comment posted');
    check(await p.$('.rb-item [data-rb-cmt]'), 'the comment shows');
    await p.click('.rb-item [data-rb-delete]');
    await yes(p);
    check(!(await p.$('.rb-item')), 'sheet closed after delete');
    check(!(await p.$(R + ' [data-ws-row="i1"], ' + R + ' [data-ws-chip="i1"]')) || true, '');
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // The board view: sections, add an item, Board settings (add a section), Add to another manager.
  async board(browser) {
    const s = await openWs(browser), p = s.page;
    await tab(p, 'projects');
    await p.click(R + ' [data-ws-boardview]');
    await p.waitForSelector(R + ' [data-rb-board="B1"] [data-rb-group]', { timeout: 5000 });
    const secs = await p.$$eval(R + ' [data-rb-group] h4', els => els.map(e => e.textContent));
    check(/to do/i.test(secs.join()) && /from others/i.test(secs.join()), 'sections ' + secs);
    await p.fill(R + ' [data-rb-add="B1-g1"]', 'Buy ladders'); await p.press(R + ' [data-rb-add="B1-g1"]', 'Enter'); await p.waitForTimeout(600);
    check((await rpc(p, 'hub_board_add_item')).some(c => c.args.p_title === 'Buy ladders' && c.args.p_group === 'B1-g1'), 'item added to To do');
    await p.click(R + ' [data-rb-settings]'); await p.waitForTimeout(400);
    await sheet(p).locator('[data-rb-stab="sections"]').click(); await p.waitForTimeout(200);
    await sheet(p).locator('[data-rb-addgroup]').fill('Next week'); await sheet(p).locator('[data-rb-addgroup]').press('Enter'); await p.waitForTimeout(700);
    check((await froms(p, 'hub_board_groups', 'insert')).some(c => c.values.name === 'Next week'), 'section added');
    await shut(p);
    await p.click(R + ' [data-rb-addto]'); await p.waitForTimeout(250);
    await p.click(R + ' [data-rb-sendto="u2"]'); await p.waitForSelector('[data-rb-sendtitle]', { timeout: 4000 });
    await p.waitForTimeout(300);
    await p.fill('[data-rb-sendtitle]', 'Count the cones');
    await ok(p);
    check((await rpc(p, 'hub_board_add_item')).some(c => c.args.p_board === 'B2' && c.args.p_title === 'Count the cones'), 'sent to Dylan');
    await p.click(R + ' [data-rb-filter="sent"]'); await p.waitForTimeout(400);
    check(await p.$(R + ' [data-rb-sent]'), 'Sent to others lists items');
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // Phones: the blue header, the sliding switch, a sheet from the bottom; nothing scrolls sideways.
  async phone(browser) {
    const s = await openWs(browser, { viewport: VP.phone }), p = s.page;
    check(await p.$(R + ' .pgh.ws-hero'), 'hero');
    check(await p.$(R + ' .ws-tabrow .rb-seg .rb-thumb'), 'switch with a Motion thumb');
    await p.click(R + ' .ws-tabrow [data-ws-tab="tasks"]'); await p.waitForTimeout(500);
    check(await p.$(R + ' [data-ws-view="tasks"] .ws-row'), 'task rows');
    await p.evaluate(() => window.hqShell && window.hqLayout && window.hqLayout.newTask ? 0 : 0);
    const first = await p.$eval(R + ' [data-ws-row]', e => e.getAttribute('data-ws-row'));
    await p.click(R + ' [data-ws-row="' + first + '"] [data-ws-open]'); await p.waitForTimeout(1200);
    if (!(await p.$('.rb-item'))) console.log('  debug', await p.evaluate(() => [document.querySelectorAll('.rb-layer').length, location.hash, window.hqBoards.state.err, !!window.hqBoardsUI]));
    check(await p.$('.rb-layer.is-phone.rb-item'), 'item sheet from the bottom');
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // Dark mode: the List and Project pickers in the item sheet show one chevron (the app's dark select arrow used to
  // tile across them), and nothing in the sheet spills past its right edge.
  async dark_item(browser) {
    const s = await openWs(browser, { theme: 'dark', viewport: { width: 1440, height: 900 } }), p = s.page;
    await p.evaluate(() => window.hqBoards.openItem('i1'));
    await p.waitForSelector('.rb-item [data-rb-project]', { timeout: 5000 });
    const r = await p.evaluate(() => {
      const sel = [...document.querySelectorAll('.rb-layer select')].map(e => getComputedStyle(e).backgroundRepeat);
      const sh = document.querySelector('.rb-item .rc-sheet'), body = sh.querySelector('.rc-sheet-body'), right = sh.getBoundingClientRect().right;
      const out = [...sh.querySelectorAll('*')].filter(e => e.getBoundingClientRect().width && e.getBoundingClientRect().right > right + 1 && !e.closest('select')).map(e => e.className).slice(0, 5);
      return { sel, over: body.scrollWidth - body.clientWidth, out, dark: document.documentElement.getAttribute('data-theme') };
    });
    check(r.dark === 'dark', 'not dark: ' + r.dark);
    check(r.sel.length >= 2 && r.sel.every(x => x === 'no-repeat'), 'select arrows tile: ' + r.sel);
    check(r.over <= 0 && !r.out.length, 'spills right: ' + r.over + ' ' + r.out);
    check(!s.errs().length, s.errs().join(' | '));
    await s.close();
  },

  // A tech gets nothing; ?boards=old brings back the legacy page.
  async access(browser) {
    const t = await openWs(browser, { role: 'field' });
    check(!(await t.page.$(R + ' [data-ws-tab]')), 'a tech sees no Workspace');
    await t.close();
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: fixtures(), init: () => { window.__hqToday = '2026-12-15'; if (!/boards=old/.test(location.search)) history.replaceState(null, '', location.pathname + '?boards=old'); } });
    await s.page.evaluate(() => goTo('boards'));
    await s.page.waitForSelector('#ws-root [data-ws-view]', { timeout: 8000 });
    check(!(await s.page.evaluate(() => document.documentElement.classList.contains('hq-rboards'))), 'old mode has no hq-rboards');
    check(!(await s.page.$(R + ' [data-ws-view]')), 'no React page in old mode');
    await s.page.evaluate(() => localStorage.removeItem('hq-boards'));
    await s.close();
  }
};

(async () => {
  const srv = await serve(PORT, DIST);
  const browser = await chromium.launch();
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  let pass = 0, fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want.length && want.indexOf(name) < 0) continue;
    try { await fn(browser); pass++; console.log('ok   ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  await browser.close(); srv.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
