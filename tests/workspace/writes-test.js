// Workspace writes in boards.js (hqBoards.markDone / setDue / markSeen). Run from the repo root:
//   node tests/workspace/writes-test.js all     (app served at BASE, default http://127.0.0.1:8791/)
const { chromium } = require('playwright');
const { signedInPage, teamFixtures, VP } = require('../boards/ui-test.js');

function check(c, m) { if (!c) throw new Error(m); }
const rpc = (page, name) => page.evaluate((n) => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n), name);
// The Workspace hands boards.js the item and its board's rows.
const ctxOf = (page, id) => page.evaluate((id) => {
  const T = window.__bdFx.tables, it = T.hub_board_items.find(x => x.id === id);
  return { item: it, board: T.hub_boards.find(b => b.id === it.board_id),
    columns: T.hub_board_columns.filter(c => c.board_id === it.board_id), groups: T.hub_board_groups.filter(g => g.board_id === it.board_id),
    items: T.hub_board_items.filter(x => x.board_id === it.board_id) };
}, id);

const CASES = {
  async done_own_board(browser) {
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: teamFixtures() });
    const p = s.page;
    const ctx = await ctxOf(p, 'i1');
    const r = await p.evaluate(async (c) => { const r = await hqBoards.markDone(c, true); window.__u = r.undo; return { error: r.error || null }; }, ctx);
    check(!r.error, 'error ' + r.error);
    const set = await rpc(p, 'hub_board_set');
    check(set.length === 1 && set[0].args.p_item === 'i1' && set[0].args.p_field === 'B1-cst' && set[0].args.p_value === 'st-dn', 'set ' + JSON.stringify(set));
    const mv = await rpc(p, 'hub_board_move');
    check(mv.length === 1 && mv[0].args.p_group === 'B1-g3', 'moved to Done ✅ ' + JSON.stringify(mv));
    await p.evaluate(() => window.__u());
    const set2 = await rpc(p, 'hub_board_set'), mv2 = await rpc(p, 'hub_board_move');
    check(set2.length === 2 && set2[1].args.p_value === 'st-wo', 'undo restores status ' + JSON.stringify(set2[1]));
    check(mv2.length === 2 && mv2[1].args.p_group === 'B1-g1' && mv2[1].args.p_pos === 1, 'undo restores place ' + JSON.stringify(mv2[1]));
    const errs = s.errors.filter(e => !/WebSocket connection/.test(e)); check(!errs.length, errs.join(' | ')); await s.close();
  },
  async done_other_board(browser) {
    // Tim marks his own item on Dylan's board: status on Dylan's column ids, no move (only the owner arranges sections).
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: teamFixtures() });
    const p = s.page;
    const r = await p.evaluate(async (c) => (await hqBoards.markDone(c, true)).error || null, await ctxOf(p, 'd3'));
    check(!r, 'error ' + r);
    const set = await rpc(p, 'hub_board_set');
    check(set.length === 1 && set[0].args.p_field === 'B2-cst' && set[0].args.p_value === 'st-dn', 'set ' + JSON.stringify(set));
    check((await rpc(p, 'hub_board_move')).length === 0, 'not moved on another manager’s board');
    await s.close();
  },
  async no_done_label(browser) {
    const fx = teamFixtures();
    fx.tables.hub_board_columns.forEach(c => { if (c.board_id === 'B1' && c.builtin === 'status') c.settings = { labels: c.settings.labels.filter(l => !l.done) }; });
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: fx });
    const r = await s.page.evaluate(async (c) => (await hqBoards.markDone(c, true)).error || null, await ctxOf(s.page, 'i1'));
    check(r === 'This board has no Done status', 'error ' + r);
    check((await rpc(s.page, 'hub_board_set')).length === 0, 'nothing written');
    await s.close();
  },
  async repeat_same_path(browser) {
    // Repeats are made by the server when hub_board_set writes the done label, so a repeating item goes the same way.
    const fx = teamFixtures();
    fx.tables.hub_board_items.find(x => x.id === 'i2').repeat = { every: 'week' };
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: fx });
    await s.page.evaluate(async (c) => hqBoards.markDone(c, true), await ctxOf(s.page, 'i2'));
    const set = await rpc(s.page, 'hub_board_set');
    check(set.length === 1 && set[0].args.p_value === 'st-dn', 'repeat item uses hub_board_set ' + JSON.stringify(set));
    await s.close();
  },
  async set_due(browser) {
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: teamFixtures() });
    const p = s.page;
    await p.evaluate(async (c) => { window.__u = (await hqBoards.setDue(c, '2026-12-16')).undo; }, await ctxOf(p, 'i1'));
    await p.evaluate(() => window.__u());
    const set = await rpc(p, 'hub_board_set');
    check(set.length === 2 && set[0].args.p_field === 'B1-cdu' && set[0].args.p_value === '2026-12-16' && set[1].args.p_value === '2026-12-10', 'due + undo ' + JSON.stringify(set));
    await s.close();
  },
  async mark_seen(browser) {
    const s = await signedInPage(browser, { viewport: VP.desktop, fixtures: teamFixtures() });
    const p = s.page;
    await p.evaluate(() => hqBoards.markSeen(['i1', 'i5'], ['i5']));
    const w = await p.evaluate(() => window.__bdCalls.filter(c => c.kind === 'from' && c.table === 'hub_board_item_seen' && c.write === 'upsert'));
    check(w.length === 1 && w[0].values.length === 2 && w[0].values.every(v => v.user_id === 'u1' && v.seen_at), 'seen upsert ' + JSON.stringify(w));
    const cn = await rpc(p, 'hub_board_seen');
    check(cn.length === 1 && cn[0].args.p_item === 'i5', 'clears check-in New ' + JSON.stringify(cn));
    await s.close();
  }
};

(async () => {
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
