// Management Boards UI tests. Run from the repo root:  node tests/boards/ui-test.js <case>   (or "all")
// Needs the app served at BASE (default http://127.0.0.1:8791/, i.e. python3 -m http.server 8791 in HeroHub_v104).
// The database is faked (HubDB stubs): selects honour eq / neq / in / is / order / limit, writes are applied to the
// fixture rows, and every from / rpc / storage call is recorded in window.__bdCalls.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8791/';
const VP = { phone: { width: 390, height: 844 }, ipad: { width: 820, height: 1180 }, desktop: { width: 1300, height: 900 } };

// Opens a page signed in as u1 ("Tim Cook") with the given role and the data layer faked. Returns { page, errors, close }.
// fixtures: { tables: { hub_boards: [...], ... }, rpc: { name: { data, error, delay } | { seq: [...] } }, staff: [...] }
async function signedInPage(browser, { role = 'admin', viewport = VP.desktop, fixtures = null, init = null, theme = null } = {}) {
  const page = await browser.newPage({ viewport });
  if (init) await page.addInitScript(init);
  if (theme) await page.addInitScript((t) => { try { localStorage.setItem('hh-theme', t); } catch (e) {} }, theme);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto(BASE + '?t=' + Date.now());
  await page.waitForTimeout(600);
  await page.evaluate(({ role, fx }) => {
    window.__bdFx = fx || { tables: {}, rpc: {} };
    window.__bdFx.tables = window.__bdFx.tables || {};
    window.__bdCalls = [];
    window.__bdSubs = {};
    HubDB.getMap = async () => ({}); HubDB.list = async () => [];
    HubDB.subscribe = (t, cb) => { (window.__bdSubs[t] = window.__bdSubs[t] || []).push(cb); return () => {}; };
    HubDB.fileUrl = async () => '';
    const staff = (fx && fx.staff) || [];
    HubDB.staffDirectory = async () => staff.slice(); HubDB.staff = async () => staff.slice();
    HubDB.put = async (t, id, d) => d;
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const empty = { select() { return empty; }, in() { return empty; }, eq() { return empty; }, neq() { return empty; }, order() { return empty; }, limit() { return empty; }, like() { return empty; }, gte() { return empty; }, gt() { return empty; }, lte() { return empty; }, is() { return empty; },
      maybeSingle: async () => ({ data: null }), single: async () => ({ data: null }), then(r) { r({ data: [], error: null }); } };
    HubDB.client.from = (t) => {
      if (!/^hub_board/.test(t)) return empty;
      const rows = window.__bdFx.tables[t] = window.__bdFx.tables[t] || [];
      const call = { kind: 'from', table: t, ops: [] };
      window.__bdCalls.push(call);
      const q = {};
      ['select', 'in', 'eq', 'neq', 'order', 'limit', 'is', 'gte', 'lte'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(clone(a))); return q; }; });
      ['insert', 'update', 'upsert'].forEach(k => { q[k] = (v) => { call.write = k; call.values = clone(v); call.ops.push([k, call.values]); return q; }; });
      q.delete = () => { call.write = 'delete'; call.ops.push(['delete']); return q; };
      const val = (x, c) => (x[c] === undefined ? null : x[c]);
      const match = (x) => call.ops.every(o => {
        if (o[0] === 'eq') return val(x, o[1]) === o[2];
        if (o[0] === 'neq') return val(x, o[1]) !== o[2];
        if (o[0] === 'is') return val(x, o[1]) === o[2];
        if (o[0] === 'in') return o[2].indexOf(val(x, o[1])) >= 0;
        return true;
      });
      const run = () => {
        if (window.__bdFx.readError && window.__bdFx.readError[t] && !call.write) return { data: null, error: window.__bdFx.readError[t] };
        if (call.write) {
          if (window.__bdFx.writeError) return { data: null, error: window.__bdFx.writeError };
          if (call.write === 'insert') {
            const ins = [].concat(call.values).map(v => Object.assign({ id: 'new-' + Math.random().toString(16).slice(2, 10), created_at: new Date().toISOString() }, v));
            ins.forEach(v => rows.push(v));
            return { data: clone(ins), error: null };
          }
          const hit = rows.filter(match);
          if (call.write === 'update') hit.forEach(x => Object.assign(x, call.values));
          if (call.write === 'delete') hit.forEach(x => rows.splice(rows.indexOf(x), 1));
          return { data: clone(hit), error: null };
        }
        let out = rows.filter(match);
        call.ops.filter(o => o[0] === 'order').reverse().forEach(o => {
          const asc = !(o[2] && o[2].ascending === false);
          out = out.slice().sort((a, b) => { const x = val(a, o[1]), y = val(b, o[1]); return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1); });
        });
        const lim = call.ops.filter(o => o[0] === 'limit')[0]; if (lim) out = out.slice(0, lim[1]);
        return { data: clone(out), error: null };
      };
      q.maybeSingle = async () => { const r = run(); return { data: r.data ? (Array.isArray(r.data) ? r.data[0] || null : r.data) : null, error: r.error }; };
      q.single = q.maybeSingle;
      q.then = (res, rej) => Promise.resolve(run()).then(res, rej);
      return q;
    };
    const storage = { from: (bucket) => ({
      upload: async (path, blob, opts) => {
        const rec = { kind: 'upload', bucket, path, type: (opts && opts.contentType) || (blob && blob.type), size: blob && blob.size };
        window.__bdCalls.push(rec);
        if (window.__bdFx.uploadError) return { data: null, error: window.__bdFx.uploadError };
        return { data: { path }, error: null };
      },
      remove: async (paths) => { window.__bdCalls.push({ kind: 'remove', bucket, paths: paths.slice() }); return { data: [], error: null }; },
      createSignedUrls: async (paths) => ({ data: paths.map(p => ({ path: p, signedUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==' })), error: null }),
      createSignedUrl: async (p) => ({ data: { signedUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==' }, error: null })
    }) };
    Object.defineProperty(HubDB.client, 'storage', { get: () => storage, configurable: true });
    HubDB.client.rpc = async (name, args) => {
      window.__bdCalls.push({ kind: 'rpc', name, args: clone(args || {}) });
      let f = (window.__bdFx.rpc || {})[name];
      if (!f) return { data: null, error: null };
      if (f.seq) { const n = window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === name).length - 1; f = f.seq[Math.min(n, f.seq.length - 1)]; }
      if (f.delay) await new Promise(r => setTimeout(r, f.delay));
      if (typeof f.apply === 'string') { try { (new Function('args', 'fx', f.apply))(args, window.__bdFx); } catch (e) {} }
      return { data: f.data === undefined ? null : f.data, error: f.error || null };
    };
    hh50PersistUser({ uid: 'u1', username: 'Tim Cook', email: 'tim@hero-hub.test', role });
    document.body.classList.add('hub-authenticated');
    const l = document.getElementById('login'); if (l) l.style.display = 'none';
    try { hhAfterSignIn(); } catch (e) {}
    try { hubApplyRoleTabs(); } catch (e) {}
  }, { role, fx: fixtures });
  await page.waitForTimeout(500);
  return { page, errors, close: () => page.close() };
}

function check(cond, msg) { if (!cond) throw new Error(msg); }
const calls = (page) => page.evaluate(() => window.__bdCalls);
const rpcCalls = async (page, name) => (await calls(page)).filter(c => c.kind === 'rpc' && c.name === name);
async function noHScroll(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }
const noErrors = (s) => check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));

// ---------- fixtures ----------
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'manager', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'manager', active: true, email: 'ryan@hero-hub.test' },
  { user_id: 'u4', display_name: 'Daniel James', role: 'admin', active: true, email: 'daniel@hero-hub.test' },
  { user_id: 'u9', display_name: 'Field Fred', role: 'field', active: true, email: 'fred@hero-hub.test' }
];
const STATUS = [
  { id: 'st-ns', name: 'Not started', color: '#757575', done: false },
  { id: 'st-wo', name: 'Working on it', color: '#fdab3d', done: false },
  { id: 'st-st', name: 'Stuck', color: '#df2f4a', done: false },
  { id: 'st-dn', name: 'Done', color: '#00c875', done: true }
];
const PRIORITY = [
  { id: 'pr-u', name: 'Urgent', color: '#bb3354' }, { id: 'pr-h', name: 'High', color: '#ff6d3b' },
  { id: 'pr-m', name: 'Medium', color: '#ffcb00' }, { id: 'pr-l', name: 'Low', color: '#a1e3f6' }
];
// One board: groups (inbox first by pos but listed out of order), built-ins + some custom columns, items.
function board(id, owner, ownerName, { sections = ['To do', 'Done'], extraCols = [], items = [] } = {}) {
  const first = ownerName.split(' ')[0];
  const b = { id, owner, owner_name: ownerName, name: first + '’s board', archived: false, created_at: '2026-12-01T10:00:00Z' };
  const groups = [{ id: id + '-gin', board_id: id, name: 'From others', color: '#579bfc', kind: 'inbox', pos: 0, collapsed_default: false }]
    .concat(sections.map((n, i) => ({ id: id + '-g' + (i + 1), board_id: id, name: n, color: ['#00c875', '#a25ddc', '#fdab3d', '#e2445c', '#037f4c'][i % 5], kind: 'normal', pos: i + 1, collapsed_default: false })));
  const cols = [
    { id: id + '-cst', board_id: id, builtin: 'status', type: 'label', title: 'Status', settings: { labels: STATUS }, pos: 1, hidden: false },
    { id: id + '-cpr', board_id: id, builtin: 'priority', type: 'label', title: 'Priority', settings: { labels: PRIORITY }, pos: 2, hidden: false },
    { id: id + '-cdu', board_id: id, builtin: 'due', type: 'date', title: 'Due date', settings: {}, pos: 3, hidden: false },
    { id: id + '-cno', board_id: id, builtin: 'notes', type: 'longtext', title: 'Next step', settings: {}, pos: 4, hidden: false }
  ].concat(extraCols.map((c, i) => Object.assign({ board_id: id, builtin: null, settings: {}, pos: 5 + i, hidden: false }, c)));
  return { b, groups, cols, items: items.map((it, i) => Object.assign({ board_id: id, pos: i + 1, vals: {}, created_by: owner, created_by_name: ownerName, done_at: null, created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z' }, it)) };
}
// Tim's board (B1) with a hidden column, a checkbox and a custom label column; Dylan's (B2), Ryan's (B3), Daniel's (B4).
function teamFixtures({ b1Items, b2Items, extra = {} } = {}) {
  const B1 = board('B1', 'u1', 'Tim Cook', {
    sections: ['To do', 'Waiting on', 'Done ✅'],
    extraCols: [
      { id: 'B1-cloc', type: 'label', title: 'Location', settings: { labels: [{ id: 'lo-n', name: 'North', color: '#037f4c' }, { id: 'lo-s', name: 'South', color: '#784bd1' }] } },
      { id: 'B1-csec', type: 'text', title: 'Secret code', hidden: true },
      { id: 'B1-cchk', type: 'checkbox', title: 'Invoiced' },
      { id: 'B1-cnum', type: 'number', title: 'Amount' }
    ],
    items: b1Items || [
      { id: 'i1', group_id: 'B1-g1', title: 'Call the Johnson HOA', vals: { 'B1-cst': 'st-wo', 'B1-cpr': 'pr-h', 'B1-cdu': '2026-12-10', 'B1-cloc': 'lo-n', 'B1-csec': 'hush', 'B1-cnum': 1200 } },
      { id: 'i2', group_id: 'B1-g1', title: 'Order ladders', vals: { 'B1-cst': 'st-ns', 'B1-cpr': 'pr-l' } },
      { id: 'i3', group_id: 'B1-g2', title: 'Quote for Main St offices', vals: { 'B1-cst': 'st-st', 'B1-cdu': '2026-12-04' } },
      { id: 'i4', group_id: 'B1-g3', title: 'Hire two techs', vals: { 'B1-cst': 'st-dn' }, done_at: '2026-12-01T15:00:00Z' },
      { id: 'i5', group_id: 'B1-gin', title: 'Review the van lease', vals: { 'B1-cst': 'st-ns', 'B1-cpr': 'pr-u', 'B1-cno': 'Needs a signature by Friday' }, created_by: 'u2', created_by_name: 'Dylan Harris' }
    ]
  });
  const B2 = board('B2', 'u2', 'Dylan Harris', { items: b2Items || [
    { id: 'd1', group_id: 'B2-g1', title: 'Fix the squeegee order', vals: { 'B2-cst': 'st-wo' } },
    { id: 'd2', group_id: 'B2-gin', title: 'Send the safety checklist', vals: { 'B2-cst': 'st-dn', 'B2-cdu': '2026-12-08' }, created_by: 'u1', created_by_name: 'Tim Cook', done_at: '2026-12-02T09:00:00Z' },
    { id: 'd3', group_id: 'B2-gin', title: 'Book the truck service', vals: { 'B2-cst': 'st-wo', 'B2-cdu': '2026-12-09' }, created_by: 'u1', created_by_name: 'Tim Cook' }
  ] });
  const B3 = board('B3', 'u3', 'Ryan Sheridan', { items: [
    { id: 'r1', group_id: 'B3-gin', title: 'Pick a CRM', vals: { 'B3-cst': 'st-ns' }, created_by: 'u1', created_by_name: 'Tim Cook' }
  ] });
  const B4 = board('B4', 'u4', 'Daniel James', { items: [] });
  const all = [B1, B2, B3, B4];
  // Listed out of order so the page has to sort.
  return Object.assign({
    staff: STAFF,
    tables: {
      hub_boards: [B3.b, B2.b, B1.b, B4.b],
      hub_board_groups: [].concat(...all.map(x => x.groups.slice().reverse())),
      hub_board_columns: [].concat(...all.map(x => x.cols.slice().reverse())),
      hub_board_items: [].concat(...all.map(x => x.items)),
      hub_board_comments: [
        { id: 'cm1', item_id: 'i5', author: 'u2', author_name: 'Dylan Harris', body: 'Lease PDF is in your email.', attachments: [], mentions: [], created_at: '2026-12-01T13:00:00Z', edited_at: null }
      ]
    },
    rpc: {
      hub_board_mine: { data: 'B1' },
      hub_board_set: { data: null },
      hub_board_move: { data: null },
      hub_board_delete_item: { data: null },
      hub_board_add_item: { data: 'new-item' }
    }
  }, extra);
}
async function openBoards(browser, opts = {}) {
  const s = await signedInPage(browser, { role: opts.role || 'admin', viewport: opts.viewport, fixtures: opts.fixtures || teamFixtures(), init: opts.init, theme: opts.theme });
  await s.page.evaluate(() => goTo('boards'));
  await s.page.waitForFunction(() => window.hqBoards && document.querySelector('#boards-root .bd-board, #boards-root .bd-cards'), null, { timeout: 5000 });
  await s.page.waitForTimeout(150);
  return s;
}
const groupNames = (page) => page.$$eval('#boards-root [data-bd-group] .bd-group-name', els => els.map(e => e.innerText.trim()));
async function switchTo(page, id) { await page.selectOption('#bd-switch', id); await page.waitForTimeout(300); }
async function pngFile(page, w, h) {
  const b64 = await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#5d87ff'; x.fillRect(0, 0, w, h); return c.toDataURL('image/png').split(',')[1]; }, [w, h]);
  return { name: 'site.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
async function openPanel(page, id) {
  await page.click('tr[data-bd-item="' + id + '"] [data-bd-open], [data-bd-card="' + id + '"]');
  await page.waitForSelector('#bd-panel:not([hidden])', { timeout: 3000 });
  await page.waitForTimeout(150);
}
// A big board: n items over 4 sections, with 8 columns.
function bigFixtures(n) {
  const items = [];
  const st = ['st-ns', 'st-wo', 'st-st', 'st-dn'], pr = ['pr-u', 'pr-h', 'pr-m', 'pr-l'];
  for (let i = 0; i < n; i++) items.push({ id: 'big' + i, group_id: ['B1-gin', 'B1-g1', 'B1-g2', 'B1-g3'][i % 4], title: (i % 7 === 0 ? 'A really long title that keeps going and going so it has to wrap or be cut off nicely ' : 'Item ') + i + (i % 9 === 0 ? ' 🚀' : ''), vals: { 'B1-cst': st[i % 4], 'B1-cpr': pr[(i >> 1) % 4], 'B1-cdu': '2026-12-' + String(1 + (i % 28)).padStart(2, '0'), 'B1-cno': i % 3 ? 'Call back after lunch' : '', 'B1-cloc': i % 2 ? 'lo-n' : 'lo-s', 'B1-cchk': i % 5 === 0, 'B1-cnum': i * 10 } });
  return teamFixtures({ b1Items: items });
}

const CASES = {
  // ---------------- Task 3 ----------------
  // Admin and manager see Boards in the menu (Apps, after Uniforms); a field tech doesn't and goTo('boards') does nothing.
  async nav_managers_only(browser) {
    for (const role of ['admin', 'manager']) {
      const s = await signedInPage(browser, { role, fixtures: teamFixtures() });
      const btn = await s.page.$('#hh-desktop-sidebar [data-go="boards"]');
      check(btn && await btn.isVisible(), role + ': no visible Boards in the menu');
      check(/Boards/.test(await btn.innerText()), 'button text');
      const after = await s.page.$$eval('#hh-desktop-sidebar button[data-go]', els => els.map(e => e.getAttribute('data-go')));
      check(after.indexOf('boards') === after.indexOf('uniforms') + 1, 'Boards is not right after Uniforms: ' + after.join());
      await btn.click();
      await s.page.waitForTimeout(500);
      check(await s.page.evaluate(() => document.getElementById('boards').classList.contains('active')), role + ': #boards not active');
      check(await s.page.$eval('#m-crumb-title', el => el.textContent.trim()) === 'Boards', 'top bar title');
      check(await s.page.evaluate(() => authUser.tiles.indexOf('boards') >= 0), role + ' has no boards tile');
      noErrors(s); await s.close();
    }
    const f = await signedInPage(browser, { role: 'field', fixtures: teamFixtures() });
    const fb = await f.page.$('#hh-desktop-sidebar [data-go="boards"]');
    check(!fb || !(await fb.isVisible()), 'field tech sees Boards');
    await f.page.evaluate(() => goTo('boards'));
    await f.page.waitForTimeout(500);
    check(!(await f.page.evaluate(() => document.getElementById('boards').classList.contains('active'))), 'field tech opened #boards');
    check((await rpcCalls(f.page, 'hub_board_mine')).length === 0, 'field tech called hub_board_mine');
    check(await f.page.evaluate(() => !document.querySelector('#boards-root .bd-board')), 'board rendered for a field tech');
    check(await f.page.evaluate(() => authUser.tiles.indexOf('boards') < 0 && ROLE_TILES.sales.indexOf('boards') < 0), 'field/sales tiles include boards');
    check(await f.page.evaluate(() => ALL_TILES.some(t => t.id === 'boards')), 'ALL_TILES has no boards');
    noErrors(f); await f.close();
  },
  // hub_board_mine is called; the switcher lists my board first, then the others by owner name.
  async mine_first(browser) {
    const s = await openBoards(browser);
    check((await rpcCalls(s.page, 'hub_board_mine')).length >= 1, 'hub_board_mine not called');
    const opts = await s.page.$$eval('#bd-switch option', els => els.map(e => [e.value, e.textContent.trim()]));
    check(JSON.stringify(opts.map(o => o[0])) === JSON.stringify(['B1', 'B4', 'B2', 'B3']), 'switcher order ' + JSON.stringify(opts));
    check(/Tim/.test(opts[0][1]) && /Daniel/.test(opts[1][1]) && /Dylan/.test(opts[2][1]), 'switcher text ' + JSON.stringify(opts));
    check(await s.page.$eval('#bd-switch', el => el.value) === 'B1', 'my board not selected');
    check(await s.page.evaluate(() => hqBoards.state.current && hqBoards.state.current.id === 'B1'), 'state.current');
    // Switching shows the other board.
    await switchTo(s.page, 'B2');
    const t = await s.page.$eval('#boards-root', el => el.innerText);
    check(t.includes('Fix the squeegee order') && !t.includes('Call the Johnson HOA'), 'B2 not shown');
    const subs = Object.keys(await s.page.evaluate(() => window.__bdSubs)).filter(k => /^hub_board/.test(k)).sort().join();
    check(subs === 'hub_board_columns,hub_board_comments,hub_board_groups,hub_board_items,hub_boards', 'subscriptions ' + subs);
    noErrors(s); await s.close();
  },
  // From others first; sections in pos order; hidden columns not shown; labels show their name in their colour.
  async groups_and_columns(browser) {
    const s = await openBoards(browser);
    const names = await groupNames(s.page);
    check(JSON.stringify(names) === JSON.stringify(['From others', 'To do', 'Waiting on', 'Done ✅']), 'sections ' + JSON.stringify(names));
    const heads = await s.page.$$eval('#boards-root [data-bd-group="B1-g1"] thead th', els => els.map(e => e.innerText.trim()).filter(Boolean));
    check(JSON.stringify(heads) === JSON.stringify(['Item', 'Status', 'Priority', 'Due date', 'Next step', 'Location', 'Invoiced', 'Amount']), 'headers ' + JSON.stringify(heads));
    check(!(await s.page.$('[data-bd-cell="B1-csec"]')), 'hidden column rendered');
    check(!(await s.page.$eval('#boards-root', el => el.innerText)).includes('hush'), 'hidden value shown');
    const lab = await s.page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cst"] .bd-label', el => ({ t: el.innerText.trim(), bg: getComputedStyle(el).backgroundColor }));
    check(lab.t === 'Working on it' && lab.bg === 'rgb(253, 171, 61)', 'status label ' + JSON.stringify(lab));
    const loc = await s.page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cloc"] .bd-label', el => ({ t: el.innerText.trim(), bg: getComputedStyle(el).backgroundColor }));
    check(loc.t === 'North' && loc.bg === 'rgb(3, 127, 76)', 'custom label ' + JSON.stringify(loc));
    check((await s.page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cdu"]', el => el.innerText)).includes('Dec 10'), 'due date');
    check((await s.page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cnum"]', el => el.innerText)).includes('1,200'), 'number');
    // Inbox rows say who sent them.
    check((await s.page.$eval('tr[data-bd-item="i5"]', el => el.innerText)).includes('Dylan'), 'sender not shown on inbox row');
    // Collapsing a section hides its rows.
    await s.page.click('[data-bd-group="B1-g1"] [data-bd-collapse]');
    check(!(await s.page.$('tr[data-bd-item="i1"]')) || !(await s.page.isVisible('tr[data-bd-item="i1"]')), 'collapse did not hide rows');
    check(await s.page.$eval('[data-bd-group="B1-g1"] [data-bd-collapse]', el => el.getAttribute('aria-expanded')) === 'false', 'aria-expanded');
    // fmtValue escapes.
    const esc = await s.page.evaluate(() => hqBoards.fmtValue({ id: 'x', type: 'text', settings: {} }, '<img src=x onerror=alert(1)>'));
    check(!/<img/.test(esc), 'fmtValue does not escape: ' + esc);
    noErrors(s); await s.close();
  },
  // From others shows only the inbox; Sent to others lists items I created on other boards, with the owner's name.
  async filter_from_others_sent(browser) {
    const s = await openBoards(browser);
    const tabs = await s.page.$$eval('#boards-root [role=tab][data-bd-filter]', els => els.map(e => e.querySelector('.bd-tab-l').innerText.trim()));
    check(JSON.stringify(tabs) === JSON.stringify(['All', 'From others', 'Sent to others']), 'tabs ' + JSON.stringify(tabs));
    await s.page.click('[data-bd-filter="inbox"]');
    await s.page.waitForTimeout(100);
    check(JSON.stringify(await groupNames(s.page)) === JSON.stringify(['From others']), 'inbox filter sections ' + JSON.stringify(await groupNames(s.page)));
    const rows = await s.page.$$eval('tr[data-bd-item]', els => els.map(e => e.getAttribute('data-bd-item')));
    check(JSON.stringify(rows) === JSON.stringify(['i5']), 'inbox rows ' + rows);
    await s.page.click('[data-bd-filter="sent"]');
    await s.page.waitForTimeout(300);
    const sent = await s.page.$$eval('[data-bd-sent]', els => els.map(e => ({ id: e.getAttribute('data-bd-sent'), t: e.innerText })));
    check(JSON.stringify(sent.map(x => x.id).sort()) === JSON.stringify(['d2', 'd3', 'r1']), 'sent rows ' + JSON.stringify(sent.map(x => x.id)));
    const d3 = sent.find(x => x.id === 'd3').t;
    check(/Dylan/.test(d3) && /Working on it/.test(d3) && /Dec 9/.test(d3), 'sent row text ' + d3);
    check(/Ryan/.test(sent.find(x => x.id === 'r1').t), 'owner name for r1');
    check(await s.page.$eval('[data-bd-sent="d2"]', el => el.classList.contains('is-done')), 'done sent item not marked');
    // Other boards don't offer Sent to others (it's a view of my own board).
    await s.page.click('[data-bd-filter="all"]');
    await switchTo(s.page, 'B2');
    check(!(await s.page.$('[data-bd-filter="sent"]')), 'Sent to others offered on another board');
    noErrors(s); await s.close();
  },
  // Phone: cards (title, status, due, priority) instead of the table, and no sideways page scroll.
  async phone_cards(browser) {
    const s = await openBoards(browser, { viewport: VP.phone, theme: 'dark' });
    check(!(await s.page.$('tr[data-bd-item]')), 'table rows on a phone');
    const c = await s.page.$eval('[data-bd-card="i1"]', el => ({ t: el.querySelector('.bd-card-title').innerText, s: el.querySelector('.bd-card-status').innerText, d: el.querySelector('.bd-card-due').innerText, p: el.querySelector('.bd-card-pri').innerText }));
    check(c.t === 'Call the Johnson HOA' && c.s.trim() === 'Working on it' && c.d.includes('Dec 10') && c.p.trim() === 'High', 'card ' + JSON.stringify(c));
    check(await noHScroll(s.page), 'horizontal page scroll at 390');
    check(JSON.stringify(await groupNames(s.page)) === JSON.stringify(['From others', 'To do', 'Waiting on', 'Done ✅']), 'phone sections');
    noErrors(s); await s.close();
  },
  // 150 items render in under 300 ms; at 820px the table scrolls inside its card and the title column stays put.
  async big_board_renders(browser) {
    const s = await openBoards(browser, { viewport: VP.ipad, fixtures: bigFixtures(150) });
    const ms = await s.page.evaluate(() => { const t = performance.now(); hqBoards.render(); return performance.now() - t; });
    check(ms < 300, 'render took ' + Math.round(ms) + ' ms');
    check((await s.page.$$('tr[data-bd-item]')).length === 150, 'rows ' + (await s.page.$$('tr[data-bd-item]')).length);
    check(await noHScroll(s.page), 'horizontal page scroll at 820');
    const r = await s.page.evaluate(() => {
      const sc = document.querySelector('#boards-root .bd-scroll'), td = document.querySelector('tr[data-bd-item] td.bd-td-title');
      const before = td.getBoundingClientRect().left;
      sc.scrollLeft = 400;
      return { pos: getComputedStyle(td).position, overflow: sc.scrollWidth > sc.clientWidth, before, after: td.getBoundingClientRect().left, scrolled: sc.scrollLeft };
    });
    check(r.overflow, 'table does not overflow its card at 820');
    check(r.pos === 'sticky' && r.scrolled > 0 && Math.abs(r.after - r.before) < 1, 'title column not sticky ' + JSON.stringify(r));
    noErrors(s); await s.close();
  },
  // 390 / 820 / 1300 in light and dark: no sideways page scroll (also with the panel open), no errors.
  async viewports_themes(browser) {
    for (const vp of [VP.phone, VP.ipad, VP.desktop]) for (const theme of ['light', 'dark']) {
      const s = await openBoards(browser, { viewport: vp, theme, fixtures: bigFixtures(24) });
      const tag = vp.width + ' ' + theme;
      check(await s.page.evaluate((t) => document.documentElement.getAttribute('data-theme') === t, theme), tag + ': theme not applied');
      check(await noHScroll(s.page), tag + ': horizontal page scroll');
      check(vp.width < 641 ? !!(await s.page.$('[data-bd-card]')) : !!(await s.page.$('tr[data-bd-item]')), tag + ': wrong layout');
      await openPanel(s.page, 'big1');
      check(await noHScroll(s.page), tag + ': horizontal scroll with the panel open');
      const pw = await s.page.$eval('#bd-panel', el => el.getBoundingClientRect().width);
      check(vp.width < 641 ? pw >= vp.width - 1 : pw <= 541, tag + ': panel width ' + pw);
      noErrors(s); await s.close();
    }
  },
  // A realtime change on a board table reloads the board (debounced).
  async realtime_reload(browser) {
    const s = await openBoards(browser);
    await s.page.evaluate(() => {
      window.__bdFx.tables.hub_board_items.push({ id: 'i9', board_id: 'B1', group_id: 'B1-g2', title: 'Fresh from the server', vals: {}, pos: 9, created_by: 'u1', created_by_name: 'Tim Cook' });
      (window.__bdSubs.hub_board_items || []).forEach(f => f({})); (window.__bdSubs.hub_board_items || []).forEach(f => f({}));
    });
    await s.page.waitForTimeout(700);
    check(await s.page.$('tr[data-bd-item="i9"]'), 'live item not shown');
    noErrors(s); await s.close();
  },

  // ---------------- Task 4 ----------------
  // Label cell -> hub_board_set(item, column id, label id) only; date -> "2026-12-10"; checkbox -> true; title too.
  async inline_edit_calls_set(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"] [data-bd-edit]');
    await page.waitForSelector('#bd-pop:not([hidden]) [data-bd-pick="st-dn"]');
    await page.click('#bd-pop [data-bd-pick="st-dn"]');
    await page.waitForTimeout(200);
    let c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 1 && JSON.stringify(c[0].args) === JSON.stringify({ p_item: 'i2', p_field: 'B1-cst', p_value: 'st-dn' }), 'label set ' + JSON.stringify(c));
    check((await page.$eval('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"]', el => el.innerText)).includes('Done'), 'cell not updated');
    // Keyboard: open the priority picker with Enter, arrow down, Enter.
    await page.focus('tr[data-bd-item="i2"] td[data-bd-cell="B1-cpr"] [data-bd-edit]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#bd-pop:not([hidden])');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 2 && c[1].args.p_field === 'B1-cpr' && c[1].args.p_value === 'pr-h', 'keyboard pick ' + JSON.stringify(c[1]));
    // Date.
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cdu"] [data-bd-edit]');
    await page.waitForSelector('#bd-pop:not([hidden]) #bd-pop-date');
    await page.fill('#bd-pop-date', '2026-12-10');
    await page.waitForTimeout(200);
    c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 3 && JSON.stringify(c[2].args) === JSON.stringify({ p_item: 'i2', p_field: 'B1-cdu', p_value: '2026-12-10' }), 'date set ' + JSON.stringify(c[2]));
    check(await page.$eval('#bd-pop', el => el.hidden), 'date popover still open');
    // Checkbox.
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cchk"] input[type=checkbox]');
    await page.waitForTimeout(200);
    c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 4 && JSON.stringify(c[3].args) === JSON.stringify({ p_item: 'i2', p_field: 'B1-cchk', p_value: true }), 'checkbox set ' + JSON.stringify(c[3]));
    // Title: inline input, Enter saves.
    await page.click('tr[data-bd-item="i2"] [data-bd-title-edit]');
    await page.waitForSelector('tr[data-bd-item="i2"] input.bd-title-input');
    await page.fill('tr[data-bd-item="i2"] input.bd-title-input', 'Order 4 ladders');
    await page.press('tr[data-bd-item="i2"] input.bd-title-input', 'Enter');
    await page.waitForTimeout(200);
    c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 5 && JSON.stringify(c[4].args) === JSON.stringify({ p_item: 'i2', p_field: 'title', p_value: 'Order 4 ladders' }), 'title set ' + JSON.stringify(c[4]));
    // Clearing a label sends null.
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cloc"] [data-bd-edit]');
    await page.waitForSelector('#bd-pop:not([hidden]) [data-bd-pick="lo-s"]');
    await page.click('#bd-pop [data-bd-pick="lo-s"]');
    await page.waitForTimeout(150);
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cloc"] [data-bd-edit]');
    await page.click('#bd-pop [data-bd-pick=""]');
    await page.waitForTimeout(150);
    c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 7 && c[6].args.p_value === null, 'clear ' + JSON.stringify(c[6]));
    noErrors(s); await s.close();
  },
  // A server refusal shows its message inline and the cell goes back.
  async set_error_inline(browser) {
    const fx = teamFixtures(); fx.rpc.hub_board_set = { error: { message: 'not allowed' } };
    const s = await openBoards(browser, { fixtures: fx });
    await s.page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"] [data-bd-edit]');
    await s.page.click('#bd-pop [data-bd-pick="st-dn"]');
    await s.page.waitForTimeout(300);
    check(await s.page.$eval('#bd-err', el => !el.hidden && /not allowed/.test(el.innerText)), 'error not shown inline');
    check((await s.page.$eval('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"]', el => el.innerText)).includes('Not started'), 'cell not reverted');
    noErrors(s); await s.close();
  },
  // "+ Add item" in a section adds it there (hub_board_add_item(board, title, group, {})).
  async add_item_in_section(browser) {
    const fx = teamFixtures();
    fx.rpc.hub_board_add_item = { data: 'i-new', apply: "fx.tables.hub_board_items.push({ id: 'i-new', board_id: args.p_board, group_id: args.p_group, title: args.p_title, vals: {}, pos: 99, created_by: 'u1', created_by_name: 'Tim Cook' })" };
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    await page.click('[data-bd-add="B1-g2"]');
    await page.waitForSelector('[data-bd-group="B1-g2"] input.bd-add-input');
    await page.fill('[data-bd-group="B1-g2"] input.bd-add-input', '  Call the glass supplier  ');
    await page.press('[data-bd-group="B1-g2"] input.bd-add-input', 'Enter');
    await page.waitForTimeout(500);
    const c = await rpcCalls(page, 'hub_board_add_item');
    check(c.length === 1 && JSON.stringify(c[0].args) === JSON.stringify({ p_board: 'B1', p_title: 'Call the glass supplier', p_group: 'B1-g2', p_vals: {} }), 'add ' + JSON.stringify(c));
    check(await page.$('[data-bd-group="B1-g2"] tr[data-bd-item="i-new"]'), 'new item not shown in the section');
    // The input stays open for the next one; blank does nothing.
    await page.press('[data-bd-group="B1-g2"] input.bd-add-input', 'Enter');
    await page.waitForTimeout(200);
    check((await rpcCalls(page, 'hub_board_add_item')).length === 1, 'blank title added');
    // A server error shows inline.
    await page.evaluate(() => { window.__bdFx.rpc.hub_board_add_item = { error: { message: 'Title is too long' } }; });
    await page.fill('[data-bd-group="B1-g2"] input.bd-add-input', 'x');
    await page.press('[data-bd-group="B1-g2"] input.bd-add-input', 'Enter');
    await page.waitForTimeout(300);
    check(await page.$eval('#bd-err', el => !el.hidden && /Title is too long/.test(el.innerText)), 'add error not inline');
    noErrors(s); await s.close();
  },
  // Drag and the "Move to…" menu (by keyboard) both call hub_board_move(item, group, pos).
  async move_item(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    // Drag i2 onto the "Waiting on" section's row i3 (drops before it).
    await page.dragAndDrop('tr[data-bd-item="i2"] [data-bd-drag]', 'tr[data-bd-item="i3"]');
    await page.waitForTimeout(300);
    let c = await rpcCalls(page, 'hub_board_move');
    check(c.length === 1 && c[0].args.p_item === 'i2' && c[0].args.p_group === 'B1-g2' && typeof c[0].args.p_pos === 'number', 'drag move ' + JSON.stringify(c));
    check(Object.keys(c[0].args).sort().join() === 'p_group,p_item,p_pos', 'move args ' + Object.keys(c[0].args));
    check(await page.$('[data-bd-group="B1-g2"] tr[data-bd-item="i2"]'), 'row not moved on screen');
    // Keyboard: focus i1's menu button, Enter, choose "Move to…", choose "Done ✅".
    await page.focus('tr[data-bd-item="i1"] [data-bd-menu]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#bd-menu:not([hidden]) [role=menuitem]');
    check(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('role') === 'menuitem'), 'focus not in the menu');
    let guard = 0;
    while (!(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-bd-act') === 'move')) && guard++ < 8) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#bd-menu:not([hidden]) [data-bd-move-to]');
    const targets = await page.$$eval('#bd-menu [data-bd-move-to]', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(targets) === JSON.stringify(['From others', 'Waiting on', 'Done ✅']), 'move targets ' + JSON.stringify(targets));
    guard = 0;
    while (!(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-bd-move-to') === 'B1-g3')) && guard++ < 8) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    c = await rpcCalls(page, 'hub_board_move');
    check(c.length === 2 && c[1].args.p_item === 'i1' && c[1].args.p_group === 'B1-g3' && c[1].args.p_pos > 1, 'menu move ' + JSON.stringify(c[1]));
    check(await page.$eval('#bd-menu', el => el.hidden), 'menu still open');
    check(await page.evaluate(() => !!document.activeElement.closest('tr[data-bd-item="i1"]')), 'focus not returned to the row');
    // "Move down" within a section (keyboard alternative to dragging inside a section): i2 now sits above i3.
    await page.click('tr[data-bd-item="i2"] [data-bd-menu]');
    await page.waitForSelector('#bd-menu:not([hidden])');
    const acts = await page.$$eval('#bd-menu [data-bd-act]', els => els.map(e => e.getAttribute('data-bd-act')));
    check(acts.includes('down') && !acts.includes('up'), 'up/down offered ' + acts);
    await page.click('#bd-menu [data-bd-act="down"]');
    await page.waitForTimeout(300);
    c = await rpcCalls(page, 'hub_board_move');
    check(c.length === 3 && c[2].args.p_group === 'B1-g2' && c[2].args.p_pos > 3, 'move down ' + JSON.stringify(c[2]));
    const order = await page.$$eval('[data-bd-group="B1-g2"] tr[data-bd-item]', els => els.map(e => e.getAttribute('data-bd-item')));
    check(JSON.stringify(order) === JSON.stringify(['i3', 'i2']), 'order after down ' + order);
    noErrors(s); await s.close();
  },
  // On Dylan's board: read-only except the items I sent; "+ Add item" is there (lands in From others).
  async cannot_edit_others(browser) {
    const fx = teamFixtures();
    fx.rpc.hub_board_add_item = { data: 'd-new' };
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    await switchTo(page, 'B2');
    check(!(await page.$('tr[data-bd-item="d1"] [data-bd-edit]')), 'Dylan’s own item is editable');
    check(!(await page.$('tr[data-bd-item="d1"] [data-bd-drag]')), 'Dylan’s item is draggable');
    check(!(await page.$('tr[data-bd-item="d1"] [data-bd-title-edit]')), 'title editable');
    check(await page.$('tr[data-bd-item="d3"] td[data-bd-cell="B2-cst"] [data-bd-edit]'), 'the item I sent is not editable');
    check(!(await page.$('tr[data-bd-item="d3"] [data-bd-drag]')), 'I can drag on someone else’s board');
    // My sent item's menu: Delete yes, Move no.
    await page.click('tr[data-bd-item="d3"] [data-bd-menu]');
    await page.waitForSelector('#bd-menu:not([hidden])');
    const acts = await page.$$eval('#bd-menu [data-bd-act]', els => els.map(e => e.getAttribute('data-bd-act')));
    check(acts.includes('delete') && !acts.includes('move'), 'menu on my sent item ' + acts);
    await page.keyboard.press('Escape');
    // Dylan's own item: open only.
    await page.click('tr[data-bd-item="d1"] [data-bd-menu]');
    const acts2 = await page.$$eval('#bd-menu [data-bd-act]', els => els.map(e => e.getAttribute('data-bd-act')));
    check(JSON.stringify(acts2) === JSON.stringify(['open']), 'menu on Dylan’s item ' + acts2);
    await page.keyboard.press('Escape');
    // Add: one "+ Add item", in From others; the RPC gets no group.
    const adds = await page.$$eval('[data-bd-add]', els => els.map(e => e.getAttribute('data-bd-add')));
    check(JSON.stringify(adds) === JSON.stringify(['B2-gin']), 'add buttons ' + JSON.stringify(adds));
    await page.click('[data-bd-add="B2-gin"]');
    await page.fill('[data-bd-group="B2-gin"] input.bd-add-input', 'Check the ladder racks');
    await page.press('[data-bd-group="B2-gin"] input.bd-add-input', 'Enter');
    await page.waitForTimeout(300);
    const c = await rpcCalls(page, 'hub_board_add_item');
    check(c.length === 1 && JSON.stringify(c[0].args) === JSON.stringify({ p_board: 'B2', p_title: 'Check the ladder racks', p_group: null, p_vals: {} }), 'add on other board ' + JSON.stringify(c));
    // No Board settings for a board I don't own, even when the settings module exists.
    await page.evaluate(() => { window.hqBoardsAdmin = { open() { window.__adminOpened = (window.__adminOpened || 0) + 1; } }; hqBoards.render(); });
    check(!(await page.$('[data-bd-settings]')), 'Board settings on another board');
    await switchTo(page, 'B1');
    await page.click('[data-bd-settings]');
    check(await page.evaluate(() => window.__adminOpened === 1), 'Board settings did not call hqBoardsAdmin.open');
    noErrors(s); await s.close();
  },
  // The panel shows every visible column and "Sent by"; posting a comment inserts it with mentions picked from the
  // @ autocomplete; a photo goes to hub-board-media at <item id>/<ts>.jpg.
  async item_panel_fields_and_comments(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    await openPanel(page, 'i5');
    check(await page.$eval('#bd-panel .bd-panel-title', el => (el.value || el.innerText).trim()) === 'Review the van lease', 'panel title');
    const fields = await page.$$eval('#bd-panel [data-bd-field]', els => els.map(e => e.getAttribute('data-bd-field')));
    check(JSON.stringify(fields) === JSON.stringify(['B1-cst', 'B1-cpr', 'B1-cdu', 'B1-cno', 'B1-cloc', 'B1-cchk', 'B1-cnum']), 'fields ' + JSON.stringify(fields));
    const pt = await page.$eval('#bd-panel', el => el.innerText);
    check(/Sent by Dylan Harris/.test(pt), 'no "Sent by Dylan Harris" in ' + pt.slice(0, 400));
    check(/Tim’s board/.test(pt), 'board name not shown');
    check(/Needs a signature by Friday/.test(await page.$eval('#bd-panel [data-bd-field="B1-cno"]', el => el.querySelector('textarea') ? el.querySelector('textarea').value : el.innerText)), 'notes not shown');
    check(/Lease PDF is in your email/.test(pt), 'existing comment not shown');
    // Editing a field in the panel goes through hub_board_set.
    await page.click('#bd-panel [data-bd-field="B1-cpr"] [data-bd-edit]');
    await page.click('#bd-pop [data-bd-pick="pr-m"]');
    await page.waitForTimeout(200);
    const set = await rpcCalls(page, 'hub_board_set');
    check(set.length === 1 && JSON.stringify(set[0].args) === JSON.stringify({ p_item: 'i5', p_field: 'B1-cpr', p_value: 'pr-m' }), 'panel set ' + JSON.stringify(set));
    // @mention autocomplete (managers only).
    await page.click('#bd-cmt-input');
    await page.keyboard.type('Signed it. @Dy');
    await page.waitForSelector('#bd-mention-list:not([hidden]) [role=option]');
    const opts = await page.$$eval('#bd-mention-list [role=option]', els => els.map(e => e.innerText.trim()));
    check(opts.length === 1 && /Dylan Harris/.test(opts[0]), 'mention options ' + JSON.stringify(opts));
    await page.keyboard.press('Enter');
    check(await page.$eval('#bd-cmt-input', el => el.value) === 'Signed it. @Dylan Harris ', 'input after pick: ' + await page.$eval('#bd-cmt-input', el => el.value));
    await page.keyboard.type('see @fie');
    await page.waitForTimeout(150);
    check(await page.$eval('#bd-mention-list', el => el.hidden || !el.querySelector('[role=option]')), 'field tech offered as a mention');
    await page.keyboard.type('ld');
    // Photo.
    await page.setInputFiles('#bd-cmt-photo', await pngFile(page, 2400, 1200));
    await page.waitForSelector('#bd-panel .bd-cmt-tray img');
    await page.click('#bd-cmt-post');
    await page.waitForTimeout(800);
    const all = await calls(page);
    const up = all.filter(c => c.kind === 'upload');
    check(up.length === 1 && up[0].bucket === 'hub-board-media' && /^i5\/\d{10,}\.jpg$/.test(up[0].path) && up[0].type === 'image/jpeg', 'upload ' + JSON.stringify(up));
    const ins = all.filter(c => c.kind === 'from' && c.table === 'hub_board_comments' && c.write === 'insert');
    check(ins.length === 1, 'comment inserts ' + ins.length);
    const v = ins[0].values;
    check(v.item_id === 'i5' && v.author === 'u1' && v.author_name === 'Tim Cook' && v.body === 'Signed it. @Dylan Harris see @field', 'comment values ' + JSON.stringify(v));
    check(JSON.stringify(v.mentions) === JSON.stringify(['u2']), 'mentions ' + JSON.stringify(v.mentions));
    check(v.attachments.length === 1 && v.attachments[0].path === up[0].path, 'attachments ' + JSON.stringify(v.attachments));
    check(await page.$eval('#bd-cmt-input', el => el.value) === '', 'composer not cleared');
    check(/Signed it\./.test(await page.$eval('#bd-panel .bd-comments', el => el.innerText)), 'new comment not shown');
    // Escape closes the panel.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check(await page.$eval('#bd-panel', el => el.hidden), 'panel still open after Escape');
    // Read-only item on another board: fields read-only, comments still allowed.
    await switchTo(page, 'B2');
    await openPanel(page, 'd1');
    check(!(await page.$('#bd-panel [data-bd-edit]')), 'fields editable on Dylan’s item');
    check(await page.$('#bd-cmt-input'), 'cannot comment on Dylan’s item');
    noErrors(s); await s.close();
  },
  // A notification for #boards?item=<id> opens the item's board with its panel; works for an item on another board.
  async deep_link_opens_item(browser) {
    const s = await signedInPage(browser, { role: 'manager', fixtures: teamFixtures() });
    const { page } = s;
    await page.evaluate(() => { goTo('home'); navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'HERO_HUB_OPEN', url: '#boards?item=d3' } })); });
    await page.waitForSelector('#bd-panel:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    check(await page.evaluate(() => document.getElementById('boards').classList.contains('active')), 'boards not active');
    check(await page.$eval('#bd-switch', el => el.value) === 'B2', 'board not switched to B2');
    check(/Book the truck service/.test(await page.$eval('#bd-panel', el => el.innerText + ' ' + (el.querySelector('.bd-panel-title').value || ''))), 'panel for d3 not open');
    // The hash route works too.
    await page.keyboard.press('Escape');
    await page.evaluate(() => { location.hash = '#boards?item=i3'; });
    await page.waitForFunction(() => { const p = document.getElementById('bd-panel'); return p && !p.hidden && /Main St/.test(p.innerText + (p.querySelector('.bd-panel-title').value || '')); }, null, { timeout: 4000 });
    check(await page.$eval('#bd-switch', el => el.value) === 'B1', 'board not switched back to B1');
    noErrors(s); await s.close();
  },
  // Delete asks first (Cancel keeps it), then calls hub_board_delete_item and removes the row.
  async delete_item_confirm(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    await page.click('tr[data-bd-item="i2"] [data-bd-menu]');
    await page.click('#bd-menu [data-bd-act="delete"]');
    await page.waitForSelector('#bd-confirm:not([hidden])');
    check(/Order ladders/.test(await page.$eval('#bd-confirm', el => el.innerText)), 'confirm text');
    await page.click('#bd-confirm [data-bd-confirm-cancel].btn-secondary');
    await page.waitForTimeout(150);
    check((await rpcCalls(page, 'hub_board_delete_item')).length === 0, 'Cancel deleted');
    check(await page.$('tr[data-bd-item="i2"]'), 'row gone after Cancel');
    await page.click('tr[data-bd-item="i2"] [data-bd-menu]');
    await page.click('#bd-menu [data-bd-act="delete"]');
    await page.click('#bd-confirm-ok');
    await page.waitForTimeout(300);
    const c = await rpcCalls(page, 'hub_board_delete_item');
    check(c.length === 1 && JSON.stringify(c[0].args) === JSON.stringify({ p_item: 'i2' }), 'delete ' + JSON.stringify(c));
    check(!(await page.$('tr[data-bd-item="i2"]')), 'row still shown');
    // Error: shown in the dialog, row kept.
    await page.evaluate(() => { window.__bdFx.rpc.hub_board_delete_item = { error: { message: 'not allowed' } }; });
    await page.click('tr[data-bd-item="i1"] [data-bd-menu]');
    await page.click('#bd-menu [data-bd-act="delete"]');
    await page.click('#bd-confirm-ok');
    await page.waitForTimeout(300);
    check(await page.$eval('#bd-confirm-err', el => !el.hidden && /not allowed/.test(el.innerText)), 'delete error not shown');
    check(await page.$('tr[data-bd-item="i1"]'), 'row removed on error');
    noErrors(s); await s.close();
  },
};

module.exports = { signedInPage, teamFixtures, bigFixtures, openBoards, openPanel, VP };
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
