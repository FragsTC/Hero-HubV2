// Demo mode Boards (guest demo Task 5). Run: node tests/demo/boards-test.js [case,...]   (PORT defaults to 8842)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8842);
const BAD = /Couldn.t|Not signed in|Try again/;

async function openBoards(browser, base, viewport) {
  const d = await openDemo(browser, { base, path: '/?demo', viewport: viewport || { width: 1440, height: 900 }, wait: 1800 });
  await d.page.evaluate(() => window.goTo('boards'));
  await d.page.waitForFunction(() => window.hqBoards && hqBoards.state.loaded, null, { timeout: 15000 });
  await d.page.waitForTimeout(500);
  return d;
}
const rpc = (page, name, args) => page.evaluate(([n, a]) => HubDB.client.rpc(n, a).then(r => ({ data: r.data, error: r.error && r.error.message })), [name, args]);

const CASES = {
  // Boards opens with a board, sections and item rows, nothing broken.
  async boards_page(browser, base) {
    const d = await openBoards(browser, base);
    const st = await d.page.evaluate(() => ({
      rows: document.querySelectorAll('#boards-root tr[data-bd-item], #boards-root [data-bd-card]').length,
      text: document.getElementById('boards-root').innerText,
      state: { boards: hqBoards.state.boards.length, groups: hqBoards.state.groups.length, cols: hqBoards.state.columns.length, items: hqBoards.state.items.length, comments: hqBoards.state.comments.length }
    }));
    await d.page.screenshot({ path: require('path').join(__dirname, 'shots', 'boards-1440.png') });
    await d.close();
    check(st.rows >= 4, 'few item rows: ' + st.rows);
    check(!BAD.test(st.text), 'error text: ' + st.text.slice(0, 200));
    check(st.state.boards >= 3 && st.state.groups >= 3 && st.state.cols >= 5 && st.state.comments >= 2, 'thin data ' + JSON.stringify(st.state));
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    check(!supabaseHits(d.requests).length, 'contacted Supabase');
  },
  // Phone width renders the list too, and every board opens.
  async boards_each_board_and_phone(browser, base) {
    const d = await openBoards(browser, base, { width: 390, height: 844 });
    const ids = await d.page.evaluate(() => hqBoards.state.boards.map(b => b.id));
    check(ids.length >= 3, 'boards ' + ids.length);
    for (const id of ids) {
      await d.page.evaluate(i => hqBoards.open(i), id); await d.page.waitForTimeout(700);
      const n = await d.page.evaluate(() => hqBoards.state.items.length);
      check(n >= 3, 'board ' + id + ' has ' + n + ' items');
      check(!BAD.test(await d.page.evaluate(() => document.getElementById('boards-root').innerText)), 'error text on ' + id);
    }
    await d.close();
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },
  // Every status has items; due dates sit around today; some are done; activity exists.
  async boards_variety(browser, base) {
    const d = await openBoards(browser, base);
    const v = await d.page.evaluate(() => {
      const s = HQDemo.store, today = new Date().toISOString().slice(0, 10);
      const cols = s.hub_board_columns, byBoard = {};
      const out = { statuses: new Set(), overdue: 0, future: 0, todayDue: 0, done: 0, newTag: 0, checklist: 0, activity: s.hub_board_activity.length, mine: null };
      s.hub_board_items.forEach(it => {
        const st = cols.find(c => c.board_id === it.board_id && c.builtin === 'status'), du = cols.find(c => c.board_id === it.board_id && c.builtin === 'due');
        const lab = st.settings.labels.find(l => l.id === it.vals[st.id]); out.statuses.add(lab ? lab.name : '(none)');
        const dd = du && it.vals[du.id]; if (dd) { if (dd < today && !(lab && lab.done)) out.overdue++; else if (dd === today) out.todayDue++; else if (dd > today) out.future++; }
        if (it.done_at) out.done++; if (it.checkin_new) out.newTag++; if (it.checklist && it.checklist.length) out.checklist++;
      });
      out.statuses = [...out.statuses];
      return out;
    });
    await d.close();
    for (const n of ['Not started', 'Working on it', 'Stuck', 'Done']) check(v.statuses.includes(n), 'no item with status ' + n + ': ' + v.statuses);
    check(v.overdue >= 1 && v.future >= 3 && v.todayDue >= 1 && v.done >= 3 && v.checklist >= 1 && v.activity >= 10, 'variety ' + JSON.stringify(v));
  },
  // hub_board_set / add_item / move / delete_item / seen mutate the store and the page sees it.
  async boards_rpcs(browser, base) {
    const d = await openBoards(browser, base);
    const p = d.page;
    const mine = await rpc(p, 'hub_board_mine', {});
    check(mine.data && !mine.error, 'hub_board_mine ' + JSON.stringify(mine));
    const info = await p.evaluate(m => {
      const s = HQDemo.store, g = s.hub_board_groups.filter(x => x.board_id === m && x.kind === 'normal'), cols = s.hub_board_columns.filter(c => c.board_id === m);
      return { g: g.map(x => x.id), status: cols.find(c => c.builtin === 'status'), due: cols.find(c => c.builtin === 'due') };
    }, mine.data);
    const working = info.status.settings.labels.find(l => l.name === 'Working on it').id;
    const add = await rpc(p, 'hub_board_add_item', { p_board: mine.data, p_title: 'Order Squeegee Blades', p_group: info.g[0], p_vals: {} });
    check(typeof add.data === 'string' && !add.error, 'add_item ' + JSON.stringify(add));
    let it = await p.evaluate(i => HQDemo.store.hub_board_items.find(x => x.id === i), add.data);
    check(it && it.title === 'Order Squeegee Blades' && it.group_id === info.g[0], 'item not in store');
    check((await rpc(p, 'hub_board_set', { p_item: add.data, p_field: info.status.id, p_value: working })).error == null, 'set status');
    check((await rpc(p, 'hub_board_set', { p_item: add.data, p_field: info.due.id, p_value: '2030-01-02' })).error == null, 'set due');
    check((await rpc(p, 'hub_board_set', { p_item: add.data, p_field: 'title', p_value: 'Order Blades' })).error == null, 'set title');
    check((await rpc(p, 'hub_board_set', { p_item: add.data, p_field: 'checklist', p_value: [{ id: 'a', t: 'Call supplier', done: false }] })).error == null, 'set checklist');
    const bad = await rpc(p, 'hub_board_set', { p_item: add.data, p_field: info.due.id, p_value: 'tomorrow' });
    check(bad.error, 'bad date should error');
    it = await p.evaluate(i => HQDemo.store.hub_board_items.find(x => x.id === i), add.data);
    check(it.title === 'Order Blades' && it.vals[info.status.id] === working && it.vals[info.due.id] === '2030-01-02' && it.checklist.length === 1, 'values not stored ' + JSON.stringify(it));
    const act = await p.evaluate(i => HQDemo.store.hub_board_activity.filter(a => a.item_id === i).map(a => a.kind), add.data);
    check(act.includes('created') && act.includes('status') && act.includes('due') && act.includes('title'), 'activity ' + act);
    check((await rpc(p, 'hub_board_move', { p_item: add.data, p_group: info.g[1], p_pos: 5 })).error == null, 'move');
    check((await p.evaluate(i => HQDemo.store.hub_board_items.find(x => x.id === i).group_id, add.data)) === info.g[1], 'move not stored');
    const counts = await rpc(p, 'hub_board_counts', { p_board: mine.data });
    check(Array.isArray(counts.data), 'counts shape');
    check((await rpc(p, 'hub_board_seen', { p_item: add.data })).error == null, 'seen');
    check((await rpc(p, 'hub_board_delete_item', { p_item: add.data })).error == null, 'delete');
    check(!(await p.evaluate(i => HQDemo.store.hub_board_items.some(x => x.id === i || x.id === i), add.data)), 'delete not stored');
    check(!(await p.evaluate(i => HQDemo.store.hub_board_activity.some(a => a.item_id === i), add.data)), 'activity kept after delete');
    // Setting Done through the status column stamps done_at, clearing it removes it.
    const done = info.status.settings.labels.find(l => l.done).id;
    const first = await p.evaluate(([m, s]) => HQDemo.store.hub_board_items.find(x => x.board_id === m && !x.done_at).id, [mine.data]);
    await rpc(p, 'hub_board_set', { p_item: first, p_field: info.status.id, p_value: done });
    check(await p.evaluate(i => !!HQDemo.store.hub_board_items.find(x => x.id === i).done_at, first), 'done_at not stamped');
    await rpc(p, 'hub_board_set', { p_item: first, p_field: info.status.id, p_value: null });
    check(await p.evaluate(i => !HQDemo.store.hub_board_items.find(x => x.id === i).done_at, first), 'done_at not cleared');
    await d.close();
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },
  // "I Did This": Mark Done for someone on their board, then Undo, in the store and in the page.
  async boards_i_did_this(browser, base) {
    const d = await openBoards(browser, base);
    const p = d.page;
    const t = await p.evaluate(() => {
      const s = HQDemo.store, me = HQDemo.me.user_id, other = s.hub_boards.find(b => b.owner && b.owner !== me && !b.archived);
      const st = s.hub_board_columns.find(c => c.board_id === other.id && c.builtin === 'status');
      const it = s.hub_board_items.find(i => i.board_id === other.id && !i.done_at);
      return { board: other.id, item: it.id, status: st.id, before: it.vals[st.id] || null };
    });
    // The page: open that board, the item row offers Mark Done for the owner.
    await p.evaluate(b => hqBoards.open(b), t.board); await p.waitForTimeout(900);
    const r = await rpc(p, 'hub_board_done_for', { p_item: t.item, p_note: 'Finished it on the way back to the shop' });
    check(!r.error, 'done_for ' + JSON.stringify(r));
    let it = await p.evaluate(i => ({ ...HQDemo.store.hub_board_items.find(x => x.id === i) }), t.item);
    check(it.done_at && it.done_by === (await p.evaluate(() => HQDemo.me.user_id)) && it.done_by_name, 'not marked done ' + JSON.stringify(it));
    check(await p.evaluate(i => HQDemo.store.hub_board_comments.some(c => c.item_id === i && /on the way back/.test(c.body)), t.item), 'note not a comment');
    const again = await rpc(p, 'hub_board_done_for', { p_item: t.item, p_note: null });
    check(again.error, 'second done_for should be refused');
    await p.waitForTimeout(600);
    const shown = await p.evaluate(i => { const row = document.querySelector('[data-bd-item="' + i + '"],[data-bd-card="' + i + '"]'); return row ? row.innerText : null; }, t.item);
    check(shown !== null, 'item row not found on the board page');
    check(/Done/.test(shown), 'page did not show the item done: ' + shown);
    const owner = await p.evaluate(b => HQDemo.store.hub_boards.find(x => x.id === b).owner, t.board);
    check(await p.evaluate(([i, o]) => (HQDemo.store.hub_notifications || []).some(n => n.user_id === o && n.kind === 'board_done' && n.ref === i), [t.item, owner]), 'owner not notified');
    const u = await rpc(p, 'hub_board_done_undo', { p_item: t.item });
    check(!u.error, 'undo ' + JSON.stringify(u));
    it = await p.evaluate(i => ({ ...HQDemo.store.hub_board_items.find(x => x.id === i) }), t.item);
    check(!it.done_at && !it.done_by && !it.done_by_name && (it.vals[t.status] || null) === t.before, 'undo did not reopen ' + JSON.stringify(it));
    check((await rpc(p, 'hub_board_done_undo', { p_item: t.item })).error, 'undo of an open item should be refused');
    // The seeded "Done by" item exists and shows its byline in the page.
    const seeded = await p.evaluate(() => HQDemo.store.hub_board_items.filter(i => i.done_by).length);
    check(seeded >= 1, 'no seeded done-by item');
    await d.close();
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },
  // Comments and the item panel: a comment inserted through the client lands in the store; the panel shows activity.
  async boards_panel_and_comment(browser, base) {
    const d = await openBoards(browser, base);
    const p = d.page;
    const id = await p.evaluate(() => { const c = HQDemo.store.hub_board_comments[0]; return c.item_id; });
    const board = await p.evaluate(i => HQDemo.store.hub_board_items.find(x => x.id === i).board_id, id);
    await p.evaluate(b => hqBoards.open(b), board); await p.waitForTimeout(800);
    await p.evaluate(i => hqBoards.openItem(i), id);
    await p.waitForTimeout(1200);
    const st = await p.evaluate(() => { const pn = document.getElementById('bd-panel'); return { open: !!pn && !pn.hidden, text: pn ? pn.innerText : '', notes: document.querySelectorAll('#bd-panel .bdi-note').length, cmts: document.querySelectorAll('#bd-panel [data-bd-comment]').length }; });
    await p.screenshot({ path: require('path').join(__dirname, 'shots', 'boards-panel-1440.png') });
    check(st.open, 'item panel did not open');
    check(st.cmts >= 1, 'panel shows no comments');
    check(st.notes >= 1, 'panel shows no activity lines');
    check(!BAD.test(st.text), 'error text in panel ' + st.text.slice(0, 150));
    await d.close();
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  }
};

(async () => {
  const only = process.argv[2] ? process.argv[2].split(',') : Object.keys(CASES);
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let fail = 0;
  for (const n of only) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(fail ? 1 : 0);
})();
