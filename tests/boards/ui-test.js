// Management Boards UI tests. Run from the repo root:  node tests/boards/ui-test.js <case>   (or "all")
// Needs the app served at BASE (default http://127.0.0.1:8791/, i.e. python3 -m http.server 8791 in HeroHub_v104).
// The database is faked (HubDB stubs): selects honour eq / neq / in / is / order / limit, writes are applied to the
// fixture rows, and every from / rpc / storage call is recorded in window.__bdCalls.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8791/';
const VP = { phone: { width: 390, height: 844 }, ipad: { width: 820, height: 1180 }, desktop: { width: 1300, height: 900 } };

// Opens a page signed in as u1 ("Tim Cook") with the given role and the data layer faked. Returns { page, errors, close }.
// fixtures: { tables: { hub_boards: [...], ... }, rpc: { name: { data, error, delay } | { seq: [...] } }, staff: [...] }
// The date popups are a month calendar (js/hq-datepick.js): step to the day's month, then tap the day.
async function pickDay(page, ymd) {
  for (let i = 0; i < 24 && !(await page.$('#bd-pop [data-hdp="' + ymd + '"]')); i++) {
    const cur = await page.$eval('#bd-pop [data-hdp]', (b) => b.getAttribute('data-hdp'));
    await page.click('#bd-pop [data-hdp-step="' + (ymd < cur ? -1 : 1) + '"]');
  }
  await page.click('#bd-pop [data-hdp="' + ymd + '"]');
}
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
      { id: 'i4', group_id: 'B1-g3', title: 'Hire two techs', vals: { 'B1-cst': 'st-dn' }, done_at: RECENT },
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
  await s.page.waitForFunction(() => window.hqBoards && document.querySelector('#boards-root .bd-board, #boards-root .bd-cards, #boards-root .bd-kanban'), null, { timeout: 5000 });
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

// ---------- board settings helpers ----------
const writes = async (page, table) => (await calls(page)).filter(c => c.kind === 'from' && c.table === table && c.write);
const eqOf = (call, col) => { const o = call.ops.find(o => o[0] === 'eq' && o[1] === col); return o ? o[2] : undefined; };
// Toolbar menus: the filter button ("All ▾") and ⋯ (Add to another board, Board settings).
async function pickFilter(page, f) {
  await page.click('#boards-root [data-bd-fbtn]');
  await page.click('#bd-tmenu:not([hidden]) [data-bd-filter="' + f + '"]');
  await page.waitForTimeout(150);
}
async function filterLabels(page) {
  await page.click('#boards-root [data-bd-fbtn]');
  const l = await page.$$eval('#bd-tmenu [role=menuitemradio]', els => els.map(e => e.querySelector('span').innerText.trim()));
  await page.keyboard.press('Escape');
  return l;
}
async function openMore(page) {
  if (!(await page.$('#boards-root [data-bd-more]'))) return false;
  await page.click('#boards-root [data-bd-more]');
  await page.waitForSelector('#bd-tmenu:not([hidden])');
  return true;
}
async function hasSettings(page) {
  if (!(await openMore(page))) return false;
  const has = !!(await page.$('#bd-tmenu [data-bd-settings]'));
  await page.keyboard.press('Escape');
  return has;
}
async function clickSettings(page) { await openMore(page); await page.click('#bd-tmenu [data-bd-settings]'); }
async function openSettings(browser, tab, opts = {}) {
  const s = await openBoards(browser, Object.assign({ init: () => {} }, opts));
  await clickSettings(s.page);
  await s.page.waitForSelector('#bda:not([hidden])');
  if (tab) { await s.page.click('#bda [data-bda-tab="' + tab + '"]'); await s.page.waitForTimeout(100); }
  return s;
}

// Board B1 with a person column ("Owner") and items due yesterday / today / tomorrow, for the chips and bulk actions.
// Done two hours ago: still on the board (done items archive a day after they're finished).
const RECENT = new Date(Date.now() - 2 * 3600e3).toISOString();
function m3Fixtures() {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const fx = teamFixtures({ b1Items: [
    { id: 'q1', group_id: 'B1-g1', title: 'Overdue mine', vals: { 'B1-cst': 'st-wo', 'B1-cdu': d(-1) } },
    { id: 'q2', group_id: 'B1-g1', title: 'Due today, Dylan', vals: { 'B1-cst': 'st-ns', 'B1-cdu': d(0), 'B1-cown': 'u2' } },
    { id: 'q3', group_id: 'B1-gin', title: 'Sent by Dylan', vals: { 'B1-cst': 'st-ns', 'B1-cdu': d(1) }, created_by: 'u2', created_by_name: 'Dylan Harris' },
    { id: 'q4', group_id: 'B1-g3', title: 'Finished late', vals: { 'B1-cst': 'st-dn', 'B1-cdu': d(-3) }, done_at: RECENT }
  ] });
  fx.tables.hub_board_columns.push({ id: 'B1-cown', board_id: 'B1', builtin: null, type: 'person', title: 'Owner', settings: {}, pos: 9, hidden: false });
  return fx;
}

const CASES = {
  // ---------------- Task 3 ----------------
  // Admin and manager see Boards in the menu (Work, after Truck inspections); a field tech doesn't and goTo('boards') does nothing.
  async nav_managers_only(browser) {
    for (const role of ['admin', 'manager']) {
      const s = await signedInPage(browser, { role, fixtures: teamFixtures() });
      // Boards is pinned by default for managers, so it shows once, in Pinned; its Apps row is the hidden copy (8.76.2).
      const btn = await s.page.$('#hh-desktop-sidebar .m-nav-item:not(.is-pin-dup) > [data-go="boards"]');
      check(btn && await btn.isVisible(), role + ': no visible Boards in the menu');
      check(/Boards/.test(await btn.innerText()), 'button text');
      const after = await s.page.$$eval('#hh-desktop-sidebar .m-nav-item:not(.is-pinned) > button[data-go]', els => els.map(e => e.getAttribute('data-go')));
      // Wide screens (1024px and up) list Boards last in Work, after Truck inspections (premium pass).
      check(after.indexOf('boards') === after.indexOf('truckinspect') + 1, 'Boards is not last in Work: ' + after.join());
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
    // Status / priority are soft tinted chips in the label's colour (custom label columns stay solid).
    const soft = await s.page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cst"] .bd-label', el => ({ c: el.style.getPropertyValue('--bd-c'), soft: el.classList.contains('bd-soft') }));
    check(lab.t === 'Working on it' && soft.soft && soft.c === '#fdab3d' && /0\.16|, 0\.1[0-9]*\)/.test(lab.bg), 'status label ' + JSON.stringify([lab, soft]));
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
    const tabs = await filterLabels(s.page);
    check(JSON.stringify(tabs) === JSON.stringify(['All', 'From others', 'Sent to others']), 'tabs ' + JSON.stringify(tabs));
    await pickFilter(s.page, 'inbox');
    await s.page.waitForTimeout(100);
    check(JSON.stringify(await groupNames(s.page)) === JSON.stringify(['From others']), 'inbox filter sections ' + JSON.stringify(await groupNames(s.page)));
    const rows = await s.page.$$eval('tr[data-bd-item]', els => els.map(e => e.getAttribute('data-bd-item')));
    check(JSON.stringify(rows) === JSON.stringify(['i5']), 'inbox rows ' + rows);
    await pickFilter(s.page, 'sent');
    await s.page.waitForTimeout(300);
    const sent = await s.page.$$eval('[data-bd-sent]', els => els.map(e => ({ id: e.getAttribute('data-bd-sent'), t: e.innerText })));
    check(JSON.stringify(sent.map(x => x.id).sort()) === JSON.stringify(['d2', 'd3', 'r1']), 'sent rows ' + JSON.stringify(sent.map(x => x.id)));
    const d3 = sent.find(x => x.id === 'd3').t;
    check(/Dylan/.test(d3) && /Working on it/.test(d3) && /Dec 9/.test(d3), 'sent row text ' + d3);
    check(/Ryan/.test(sent.find(x => x.id === 'r1').t), 'owner name for r1');
    check(await s.page.$eval('[data-bd-sent="d2"]', el => el.classList.contains('is-done')), 'done sent item not marked');
    // Other boards don't offer Sent to others (it's a view of my own board).
    await pickFilter(s.page, 'all');
    await switchTo(s.page, 'B2');
    check(!(await filterLabels(s.page)).includes('Sent to others'), 'Sent to others offered on another board');
    noErrors(s); await s.close();
  },
  // Phone: cards (title, status, due, priority) instead of the table, and no sideways page scroll.
  async phone_cards(browser) {
    const s = await openBoards(browser, { viewport: VP.phone, theme: 'dark' });
    check(!(await s.page.$('tr[data-bd-item]')), 'table rows on a phone');
    // Phones: the redesigned card (title, then due, status or next step, priority, one face).
    const c = await s.page.$eval('[data-bd-card="i1"]', el => ({ t: el.querySelector('.bd-card-title').innerText, s: el.querySelector('.bd-pst').textContent, d: el.querySelector('.bd-pdue').textContent, p: el.querySelector('.bd-ppri').textContent }));
    check(c.t === 'Call the Johnson HOA' && c.s.trim() === 'Working on it' && c.d.includes('Dec 10') && /High$/.test(c.p.trim()), 'card ' + JSON.stringify(c));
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
    await page.waitForSelector('#bd-pop:not([hidden]) .hdp');
    await pickDay(page, '2026-12-10');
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
    check(!(await hasSettings(page)), 'Board settings on another board');
    await switchTo(page, 'B1');
    await clickSettings(page);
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
  // Delete (row menu, no confirm dialog): the row goes at once with an Undo snackbar. hub_board_delete_item only runs
  // when the snackbar runs out (~6 s); Undo just puts the row back; a refusal brings the row back with an error.
  async delete_item_confirm(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    const delMenu = async (id) => { await page.click('tr[data-bd-item="' + id + '"] [data-bd-menu]'); await page.click('#bd-menu [data-bd-act="delete"]'); await page.waitForTimeout(150); };
    await delMenu('i2');
    check(!(await page.$('#bd-confirm:not([hidden])')), 'confirm dialog shown');
    check(!(await page.$('tr[data-bd-item="i2"]')), 'row still shown');
    check(/Order ladders/.test(await page.$eval('.m3-snack', el => el.innerText)) && !!(await page.$('.m3-snack .m3-snack-a')), 'no Undo snackbar');
    check((await rpcCalls(page, 'hub_board_delete_item')).length === 0, 'deleted before the snackbar ran out');
    await page.click('.m3-snack .m3-snack-a'); await page.waitForTimeout(150);
    check(await page.$('tr[data-bd-item="i2"]'), 'Undo did not put it back');
    // A live reload while it waits doesn't bring it back; once the snackbar runs out it is deleted once.
    await delMenu('i2');
    await page.evaluate(() => (window.__bdSubs.hub_board_items || []).forEach(f => f({})));
    await page.waitForTimeout(700);
    check(!(await page.$('tr[data-bd-item="i2"]')), 'reload brought it back');
    await page.waitForTimeout(5800);
    const c = await rpcCalls(page, 'hub_board_delete_item');
    check(c.length === 1 && JSON.stringify(c[0].args) === JSON.stringify({ p_item: 'i2' }), 'delete ' + JSON.stringify(c));
    check(!(await page.$('tr[data-bd-item="i2"]')), 'row back after delete');
    // Error: the row comes back and the snackbar says why.
    await page.evaluate(() => { window.__bdFx.rpc.hub_board_delete_item = { error: { message: 'not allowed' } }; });
    await delMenu('i1');
    check(!(await page.$('tr[data-bd-item="i1"]')), 'i1 still shown');
    await page.evaluate(() => hqBoards.flushDeletes()); await page.waitForTimeout(300);
    check(await page.$('tr[data-bd-item="i1"]'), 'row not restored after a refused delete');
    check(await page.$eval('.m3-snack', el => el.classList.contains('is-error') && /not allowed/.test(el.innerText)), 'delete error not shown');
    noErrors(s); await s.close();
  },
  // ---------------- No section (items whose section is gone) ----------------
  // Items with group_id null show last in "No section"; the owner can move them out; nothing can be added there.
  async no_section_block(browser) {
    const fx = teamFixtures();
    fx.tables.hub_board_items.find(i => i.id === 'i2').group_id = null;
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    const names = await groupNames(page);
    check(JSON.stringify(names) === JSON.stringify(['From others', 'To do', 'Waiting on', 'Done ✅', 'No section']), 'sections ' + JSON.stringify(names));
    check(await page.$('[data-bd-group="__none"] tr[data-bd-item="i2"]'), 'i2 not in No section');
    check(!(await page.$('[data-bd-add="__none"]')), 'add offered in No section');
    await page.click('tr[data-bd-item="i2"] [data-bd-menu]');
    const acts = await page.$$eval('#bd-menu [data-bd-act]', els => els.map(e => e.getAttribute('data-bd-act')));
    check(acts.includes('move') && !acts.includes('up') && !acts.includes('down'), 'menu ' + acts);
    await page.click('#bd-menu [data-bd-act="move"]');
    const targets = await page.$$eval('#bd-menu [data-bd-move-to]', els => els.map(e => e.getAttribute('data-bd-move-to')));
    check(JSON.stringify(targets) === JSON.stringify(['B1-gin', 'B1-g1', 'B1-g2', 'B1-g3']), 'targets ' + targets);
    await page.click('#bd-menu [data-bd-move-to="B1-g1"]');
    await page.waitForTimeout(300);
    const c = await rpcCalls(page, 'hub_board_move');
    check(c.length === 1 && c[0].args.p_group === 'B1-g1', 'move ' + JSON.stringify(c));
    check(!(await page.$('[data-bd-group="__none"]')), 'No section still shown when empty');
    // Inbox renders first even when its pos is larger than the others.
    await page.evaluate(() => { window.__bdFx.tables.hub_board_groups.find(g => g.id === 'B1-gin').pos = 99; return hqBoards.load(); });
    await page.waitForTimeout(300);
    check((await groupNames(page))[0] === 'From others', 'inbox not first');
    noErrors(s); await s.close();
  },

  // ---------------- Task 5: board settings ----------------
  async rename_board(browser) {
    const s = await openSettings(browser);
    const { page } = s;
    check(await page.$eval('#bda-name', el => el.value) === 'Tim’s board', 'name field');
    await page.fill('#bda-name', '   ');
    await page.click('#bda-name-save');
    await page.waitForTimeout(150);
    check(await page.$eval('#bda-err', el => !el.hidden && /name/i.test(el.innerText)), 'blank name not refused');
    check((await writes(page, 'hub_boards')).length === 0, 'wrote a blank name');
    await page.fill('#bda-name', ' Tim’s work board ');
    await page.click('#bda-name-save');
    await page.waitForTimeout(400);
    const w = await writes(page, 'hub_boards');
    check(w.length === 1 && w[0].write === 'update' && JSON.stringify(w[0].values) === JSON.stringify({ name: 'Tim’s work board' }) && eqOf(w[0], 'id') === 'B1', 'rename ' + JSON.stringify(w));
    check((await page.$eval('#bd-switch', el => el.options[el.selectedIndex].textContent)).includes('work board'), 'switcher not updated');
    // Server error shows its message.
    await page.evaluate(() => { window.__bdFx.writeError = { message: 'Board names can be up to 60 characters.' }; });
    await page.fill('#bda-name', 'x');
    await page.click('#bda-name-save');
    await page.waitForTimeout(300);
    check(await page.$eval('#bda-err', el => !el.hidden && /up to 60/.test(el.innerText)), 'server error not shown');
    noErrors(s); await s.close();
  },
  async sections_crud(browser) {
    const s = await openSettings(browser, 'sections');
    const { page } = s;
    // Inbox: pinned, no rename, no delete, no reorder.
    check(!(await page.$('[data-bda-group="B1-gin"] .bda-gname')), 'inbox name editable');
    check(!(await page.$('[data-bda-group="B1-gin"] [data-bda-act="delete"]')), 'inbox deletable');
    check(!(await page.$('[data-bda-group="B1-gin"] [data-bda-act="up"]')) && !(await page.$('[data-bda-group="B1-gin"] [data-bda-act="down"]')), 'inbox reorderable');
    check(!(await page.$('[data-bda-group="B1-g1"] [data-bda-act="up"]')), 'first normal section can go above the inbox');
    // Add.
    await page.fill('#bda-new-group', '  Next week 📅 ');
    await page.click('#bda-add-group');
    await page.waitForTimeout(400);
    let w = await writes(page, 'hub_board_groups');
    check(w.length === 1 && w[0].write === 'insert' && w[0].values.board_id === 'B1' && w[0].values.name === 'Next week 📅' && w[0].values.kind === 'normal' && w[0].values.pos > 3 && /^#[0-9a-f]{6}$/i.test(w[0].values.color), 'add ' + JSON.stringify(w));
    check(await page.$eval('#bda-new-group', el => el.value) === '', 'add box not cleared');
    // Rename + colour.
    await page.fill('[data-bda-group="B1-g1"] .bda-gname', 'Today');
    await page.press('[data-bda-group="B1-g1"] .bda-gname', 'Enter');
    await page.waitForTimeout(300);
    await page.$eval('[data-bda-group="B1-g1"] .bda-gcolor', el => { el.value = '#ff0000'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(300);
    w = await writes(page, 'hub_board_groups');
    check(JSON.stringify(w[1].values) === JSON.stringify({ name: 'Today' }) && eqOf(w[1], 'id') === 'B1-g1', 'rename ' + JSON.stringify(w[1]));
    check(JSON.stringify(w[2].values) === JSON.stringify({ color: '#ff0000' }) && eqOf(w[2], 'id') === 'B1-g1', 'colour ' + JSON.stringify(w[2]));
    // Reorder: Waiting on goes above Today.
    await page.click('[data-bda-group="B1-g2"] [data-bda-act="up"]');
    await page.waitForTimeout(400);
    w = await writes(page, 'hub_board_groups');
    check(eqOf(w[3], 'id') === 'B1-g2' && w[3].values.pos < 1, 'reorder ' + JSON.stringify(w[3]));
    const names = await groupNames(page);
    check(JSON.stringify(names.slice(0, 3)) === JSON.stringify(['From others', 'Waiting on', 'Today']), 'board order ' + JSON.stringify(names));
    // Delete "Waiting on" (has i3): asks, Cancel keeps; OK moves i3 to the first normal section, then deletes.
    await page.click('[data-bda-group="B1-g2"] [data-bda-act="delete"]');
    await page.waitForSelector('#bda-confirm:not([hidden])');
    const msg = await page.$eval('#bda-confirm', el => el.innerText);
    check(/Waiting on/.test(msg) && /1 item/.test(msg) && /Today/.test(msg), 'confirm ' + msg);
    await page.click('#bda-confirm [data-bda-cancel].btn-secondary');
    await page.waitForTimeout(100);
    check((await writes(page, 'hub_board_groups')).length === 4, 'Cancel deleted');
    await page.click('[data-bda-group="B1-g2"] [data-bda-act="delete"]');
    await page.click('#bda-confirm-ok');
    await page.waitForTimeout(500);
    const all = await calls(page);
    const mv = all.findIndex(c => c.kind === 'rpc' && c.name === 'hub_board_move' && c.args.p_item === 'i3' && c.args.p_group === 'B1-g1');
    const del = all.findIndex(c => c.kind === 'from' && c.table === 'hub_board_groups' && c.write === 'delete' && eqOf(c, 'id') === 'B1-g2');
    check(mv >= 0 && del > mv, 'move then delete: move ' + mv + ' delete ' + del);
    check(!(await page.$('[data-bda-group="B1-g2"]')), 'section still listed');
    // A refused move stops the delete and shows the message.
    await page.evaluate(() => { window.__bdFx.rpc.hub_board_move = { error: { message: 'not allowed' } }; });
    await page.click('[data-bda-group="B1-g1"] [data-bda-act="delete"]');
    await page.click('#bda-confirm-ok');
    await page.waitForTimeout(400);
    check(!(await calls(page)).some(c => c.kind === 'from' && c.table === 'hub_board_groups' && c.write === 'delete' && eqOf(c, 'id') === 'B1-g1'), 'deleted after a refused move');
    check(await page.$eval('#bda-err', el => !el.hidden && /not allowed/.test(el.innerText)) || await page.$eval('#bda-confirm-err', el => !el.hidden && /not allowed/.test(el.innerText)), 'move error not shown');
    noErrors(s); await s.close();
  },
  async columns_crud(browser) {
    const s = await openSettings(browser, 'columns');
    const { page } = s;
    // Built-ins can't be deleted; customs can.
    for (const b of ['B1-cst', 'B1-cpr', 'B1-cdu', 'B1-cno']) check(!(await page.$('[data-bda-col="' + b + '"] [data-bda-act="delete"]')), b + ' deletable');
    check(await page.$('[data-bda-col="B1-cloc"] [data-bda-act="delete"]'), 'custom not deletable');
    // Hidden column is listed with Show unticked.
    check(await page.$eval('[data-bda-col="B1-csec"] .bda-chide', el => !el.checked), 'hidden column shown as visible');
    // Add each of the 10 types.
    const TYPES = ['text', 'longtext', 'label', 'dropdown', 'person', 'date', 'daterange', 'number', 'checkbox', 'link'];
    const opts = await page.$$eval('#bda-new-type option', els => els.map(e => e.value));
    check(JSON.stringify(opts) === JSON.stringify(TYPES), 'type options ' + opts);
    for (const t of TYPES) {
      await page.fill('#bda-new-col', 'Col ' + t);
      await page.selectOption('#bda-new-type', t);
      await page.click('#bda-add-col');
      await page.waitForTimeout(250);
    }
    let w = (await writes(page, 'hub_board_columns')).filter(x => x.write === 'insert');
    check(w.length === 10 && w.every((x, i) => x.values.type === TYPES[i] && x.values.title === 'Col ' + TYPES[i] && x.values.board_id === 'B1' && x.values.hidden === false && typeof x.values.pos === 'number' && !x.values.builtin), 'inserts ' + JSON.stringify(w.map(x => x.values)));
    check(w.filter(x => x.values.type === 'label' || x.values.type === 'dropdown').every(x => Array.isArray(x.values.settings.labels)), 'label columns without labels');
    // Rename, hide, reorder.
    await page.fill('[data-bda-col="B1-cno"] .bda-ctitle', 'Next step / notes');
    await page.press('[data-bda-col="B1-cno"] .bda-ctitle', 'Enter');
    await page.waitForTimeout(300);
    await page.uncheck('[data-bda-col="B1-cpr"] .bda-chide');
    await page.waitForTimeout(300);
    await page.click('[data-bda-col="B1-cst"] [data-bda-act="down"]');
    await page.waitForTimeout(400);
    w = (await writes(page, 'hub_board_columns')).filter(x => x.write === 'update');
    check(JSON.stringify(w[0].values) === JSON.stringify({ title: 'Next step / notes' }) && eqOf(w[0], 'id') === 'B1-cno', 'rename ' + JSON.stringify(w[0]));
    check(JSON.stringify(w[1].values) === JSON.stringify({ hidden: true }) && eqOf(w[1], 'id') === 'B1-cpr', 'hide ' + JSON.stringify(w[1]));
    check(eqOf(w[2], 'id') === 'B1-cst' && w[2].values.pos > 2 && Object.keys(w[2].values).join() === 'pos', 'reorder ' + JSON.stringify(w[2]));
    check(!w.some(x => 'type' in x.values), 'type updated');
    const heads = await page.$$eval('#boards-root [data-bd-group="B1-g1"] thead th', els => els.map(e => e.innerText.trim()).filter(Boolean));
    check(heads[1] === 'Status' && heads[2] === 'Due date' && !heads.includes('Priority') && heads.includes('Next step / notes'), 'table after changes ' + JSON.stringify(heads));
    // Delete a custom column: asks first.
    await page.click('[data-bda-col="B1-cloc"] [data-bda-act="delete"]');
    await page.waitForSelector('#bda-confirm:not([hidden])');
    check(/Location/.test(await page.$eval('#bda-confirm', el => el.innerText)), 'confirm text');
    await page.click('#bda-confirm-ok');
    await page.waitForTimeout(400);
    const d = (await writes(page, 'hub_board_columns')).filter(x => x.write === 'delete');
    check(d.length === 1 && eqOf(d[0], 'id') === 'B1-cloc', 'delete ' + JSON.stringify(d));
    check(!(await page.$('[data-bd-cell="B1-cloc"]')), 'deleted column still in the table');
    noErrors(s); await s.close();
  },
  async labels_editor(browser) {
    const s = await openSettings(browser, 'columns');
    const { page } = s;
    await page.click('[data-bda-col="B1-cst"] [data-bda-act="labels"]');
    await page.waitForSelector('#bda-labels [data-bda-label="st-ns"]');
    check(await page.$('#bda-labels [data-bda-label="st-dn"] .bda-ldone:checked'), 'Done not ticked as done');
    await page.fill('#bda-labels [data-bda-label="st-ns"] .bda-lname', 'To start');
    await page.$eval('#bda-labels [data-bda-label="st-wo"] .bda-lcolor', el => { el.value = '#123456'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.click('#bda-labels [data-bda-label="st-dn"] [data-bda-act="up"]');
    await page.check('#bda-labels [data-bda-label="st-st"] .bda-ldone');
    await page.click('#bda-add-label');
    await page.fill('#bda-labels [data-bda-label]:last-child .bda-lname', 'Blocked');
    await page.click('#bda-labels-save');
    await page.waitForTimeout(400);
    const w = (await writes(page, 'hub_board_columns')).filter(x => x.write === 'update');
    check(w.length === 1 && eqOf(w[0], 'id') === 'B1-cst' && Object.keys(w[0].values).join() === 'settings', 'labels write ' + JSON.stringify(w));
    const L = w[0].values.settings.labels;
    check(JSON.stringify(L.map(l => l.name)) === JSON.stringify(['To start', 'Working on it', 'Done', 'Stuck', 'Blocked']), 'names ' + JSON.stringify(L.map(l => l.name)));
    check(L[0].id === 'st-ns' && L[1].color === '#123456' && L[2].id === 'st-dn' && L[2].done === true && L[3].done === true && L[4].done === false && L[4].id && L.every(l => /^#[0-9a-f]{6}$/i.test(l.color)), 'labels ' + JSON.stringify(L));
    check((await page.$eval('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"]', el => el.innerText)).includes('To start'), 'table not updated');
    // Priority has no "counts as done".
    await page.click('[data-bda-col="B1-cpr"] [data-bda-act="labels"]');
    await page.waitForSelector('#bda-labels [data-bda-label="pr-u"]');
    check(!(await page.$('#bda-labels .bda-ldone')), 'done toggle on Priority');
    // A blank label name is refused.
    await page.fill('#bda-labels [data-bda-label="pr-u"] .bda-lname', ' ');
    await page.click('#bda-labels-save');
    await page.waitForTimeout(200);
    check(await page.$eval('#bda-err', el => !el.hidden), 'blank label saved');
    noErrors(s); await s.close();
  },
  async delete_used_label(browser) {
    const s = await openSettings(browser, 'columns');
    const { page } = s;
    await page.click('[data-bda-col="B1-cloc"] [data-bda-act="labels"]');
    await page.waitForSelector('#bda-labels [data-bda-label="lo-n"]');
    check(/1 item/.test(await page.$eval('#bda-labels [data-bda-label="lo-n"]', el => el.innerText)), 'usage not shown');
    await page.click('#bda-labels [data-bda-label="lo-n"] [data-bda-act="delete"]');
    await page.click('#bda-labels-save');
    await page.waitForTimeout(500);
    check((await page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cloc"]', el => el.innerText.trim())) === '', 'deleted label still shown');
    await page.click('#bda [data-bda-close]');
    await openPanel(page, 'i1');
    check((await page.$eval('#bd-panel [data-bd-field="B1-cloc"]', el => el.innerText)).indexOf('North') < 0, 'panel shows the deleted label');
    // Deleting the Status label an item uses: no crash either.
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const c = window.__bdFx.tables.hub_board_columns.find(c => c.id === 'B1-cst'); c.settings = { labels: c.settings.labels.filter(l => l.id !== 'st-wo') }; return hqBoards.load(); });
    await page.waitForTimeout(300);
    check((await page.$eval('tr[data-bd-item="i1"] td[data-bd-cell="B1-cst"]', el => el.innerText.trim())) === '', 'deleted status still shown');
    noErrors(s); await s.close();
  },
  async non_owner_no_settings(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    check(await hasSettings(page), 'owner has no Board settings button');
    await switchTo(page, 'B2');
    check(!(await hasSettings(page)), 'Board settings on Dylan’s board');
    await page.evaluate(() => hqBoardsAdmin.open());
    await page.waitForTimeout(200);
    check(!(await page.$('#bda:not([hidden])')), 'settings opened on someone else’s board');
    noErrors(s); await s.close();
  },

  // ---------------- Task 6: send to others ----------------
  async add_to_person(browser) {
    const fx = teamFixtures(); fx.rpc.hub_board_add_item = { data: 'd-new' };
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    await openMore(page);
    await page.waitForSelector('#bd-tmenu:not([hidden]) [data-bd-addto-user]');
    const people = await page.$$eval('#bd-tmenu [data-bd-addto-user]', els => els.map(e => [e.getAttribute('data-bd-addto-user'), e.innerText.trim()]));
    check(JSON.stringify(people.map(p => p[0])) === JSON.stringify(['u4', 'u2', 'u3']), 'people ' + JSON.stringify(people));
    // Keyboard: arrow to Dylan, Enter.
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.waitForSelector('#bd-send:not([hidden]) #bd-send-title');
    check(/Dylan/.test(await page.$eval('#bd-send h5', el => el.innerText)), 'form title');
    check((await calls(page)).some(c => c.kind === 'from' && c.table === 'hub_board_columns' && eqOf(c, 'board_id') === 'B2'), 'their columns not read');
    const pri = await page.$$eval('#bd-send-pri option', els => els.map(e => e.value));
    check(JSON.stringify(pri) === JSON.stringify(['', 'pr-u', 'pr-h', 'pr-m', 'pr-l']), 'priority options ' + pri);
    await page.click('#bd-send-ok');
    await page.waitForTimeout(200);
    check(await page.$eval('#bd-send-err', el => !el.hidden), 'blank title allowed');
    check((await rpcCalls(page, 'hub_board_add_item')).length === 0, 'added without a title');
    await page.fill('#bd-send-title', '  Check the lift rental  ');
    await page.selectOption('#bd-send-pri', 'pr-h');
    await page.fill('#bd-send-due', '2026-12-12');
    await page.fill('#bd-send-notes', 'Call them before noon');
    await page.click('#bd-send-ok');
    await page.waitForTimeout(500);
    const c = await rpcCalls(page, 'hub_board_add_item');
    check(c.length === 1 && JSON.stringify(c[0].args) === JSON.stringify({ p_board: 'B2', p_title: 'Check the lift rental', p_group: null, p_vals: { 'B2-cpr': 'pr-h', 'B2-cdu': '2026-12-12', 'B2-cno': 'Call them before noon' } }), 'add ' + JSON.stringify(c));
    check(await page.$eval('#bd-send', el => el.hidden), 'form still open');
    // Server error shown in the form, which stays open.
    await page.evaluate(() => { window.__bdFx.rpc.hub_board_add_item = { error: { message: 'Dylan is no longer a manager' } }; });
    await openMore(page);
    await page.click('#bd-tmenu [data-bd-addto-user="u2"]');
    await page.waitForSelector('#bd-send:not([hidden]) #bd-send-title');
    await page.fill('#bd-send-title', 'x');
    await page.click('#bd-send-ok');
    await page.waitForTimeout(300);
    check(await page.$eval('#bd-send-err', el => !el.hidden && /no longer a manager/.test(el.innerText)), 'server error not shown');
    check(!(await page.$eval('#bd-send', el => el.hidden)), 'closed on error');
    noErrors(s); await s.close();
  },
  async add_to_phone(browser) {
    const s = await openBoards(browser, { viewport: VP.phone });
    await openMore(s.page);
    await s.page.click('#bd-tmenu [data-bd-addto-user="u3"]');
    await s.page.waitForSelector('#bd-send:not([hidden]) #bd-send-title');
    check(await noHScroll(s.page), 'horizontal scroll with the form open');
    noErrors(s); await s.close();
  },
  async sent_view_live(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    await pickFilter(page, 'sent');
    await page.waitForTimeout(200);
    check(!(await page.$eval('[data-bd-sent="d3"]', el => el.classList.contains('is-done'))), 'd3 done too early');
    check(/Working on it/.test(await page.$eval('[data-bd-sent="d3"]', el => el.innerText)), 'status not shown');
    check(await page.$('.bd-sent-done [data-bd-sent="d2"] .bd-sent-tick svg'), 'done row not collapsed with a tick');
    await page.evaluate(() => {
      const d3 = window.__bdFx.tables.hub_board_items.find(i => i.id === 'd3');
      d3.vals = Object.assign({}, d3.vals, { 'B2-cst': 'st-dn', 'B2-cdu': '2026-12-11' }); d3.done_at = '2026-12-02T12:00:00Z';
      (window.__bdSubs.hub_board_items || []).forEach(f => f({}));
    });
    await page.waitForTimeout(700);
    check(await page.$('.bd-sent-done [data-bd-sent="d3"].is-done'), 'd3 not moved to Done live');
    check(/Dec 11/.test(await page.$eval('[data-bd-sent="d3"]', el => el.textContent)), 'due not updated');
    check((await page.$eval('.bd-sent-done summary', el => el.innerText)).includes('2'), 'done count');
    noErrors(s); await s.close();
  },
  async palette_add_to(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    await page.evaluate(() => goTo('home'));
    await page.evaluate(() => hhOpenPalette());
    await page.waitForTimeout(300);
    await page.keyboard.type('add to');
    await page.waitForTimeout(300);
    const labels = await page.$$eval('.m-cmdk-opt .m-cmdk-label', els => els.map(e => e.innerText.trim()));
    const adds = labels.filter(l => /^Add to/.test(l));
    check(JSON.stringify(adds) === JSON.stringify(['Add to Daniel’s board', 'Add to Dylan’s board', 'Add to Ryan’s board']), 'palette ' + JSON.stringify(labels));
    await page.keyboard.type(' dylan');
    await page.waitForTimeout(200);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#bd-send:not([hidden]) #bd-send-title', { timeout: 4000 });
    check(await page.evaluate(() => document.getElementById('boards').classList.contains('active')), 'boards not opened');
    check(/Dylan/.test(await page.$eval('#bd-send h5', el => el.innerText)), 'wrong person');
    noErrors(s); await s.close();
    const f = await signedInPage(browser, { role: 'field', fixtures: teamFixtures() });
    await f.page.evaluate(() => hhOpenPalette());
    await f.page.keyboard.type('add to');
    await f.page.waitForTimeout(300);
    check(!(await f.page.$$eval('.m-cmdk-opt .m-cmdk-label', els => els.some(e => /board/.test(e.innerText)))), 'field tech gets Add to board');
    await f.close();
  },
  // ---------------- review fixes ----------------
  // C1: editing a comment sends only body + mentions (the database stamps edited_at; read back with select()).
  async comment_edit_payload(browser) {
    const fx = teamFixtures();
    fx.tables.hub_board_comments.push({ id: 'cm2', item_id: 'i5', author: 'u1', author_name: 'Tim Cook', body: 'First go', attachments: [], mentions: [], created_at: '2026-12-01T14:00:00Z', edited_at: null });
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    await openPanel(page, 'i5');
    await page.click('#bd-panel [data-bd-cmt-edit="cm2"]');
    await page.fill('#bd-cmt-edit-ta', 'Second go, @Ryan Sheridan please check');
    await page.click('#bd-panel .bd-cmt-edit [data-s]');
    await page.waitForTimeout(300);
    const up = (await calls(page)).filter(c => c.kind === 'from' && c.table === 'hub_board_comments' && c.write === 'update');
    check(up.length === 1 && Object.keys(up[0].values).sort().join() === 'body,mentions' && !('edited_at' in up[0].values), 'payload ' + JSON.stringify(up));
    check(up[0].values.body === 'Second go, @Ryan Sheridan please check' && JSON.stringify(up[0].values.mentions) === JSON.stringify(['u3']), 'values ' + JSON.stringify(up[0].values));
    check(up[0].ops.some(o => o[0] === 'select'), 'edited_at not read back');
    check(/Second go/.test(await page.$eval('#bd-comments', el => el.innerText)), 'edit not shown');
    // M6: deleting a comment uses the in-app dialog.
    await page.click('#bd-panel [data-bd-cmt-del="cm2"]');
    await page.waitForSelector('#bd-confirm:not([hidden])');
    await page.click('#bd-confirm-ok');
    await page.waitForTimeout(300);
    check((await calls(page)).some(c => c.kind === 'from' && c.table === 'hub_board_comments' && c.write === 'delete'), 'comment not deleted');
    check(!(await page.$('#bd-comments [data-bd-comment="cm2"]')), 'comment still shown');
    noErrors(s); await s.close();
  },
  // I1: an admin on a board whose owner is inactive can move items, not delete them (unless they sent them).
  async admin_inactive_owner_moves_only(browser) {
    const fx = teamFixtures();
    fx.staff = STAFF.map(p => p.user_id === 'u3' ? Object.assign({}, p, { active: false }) : p);
    fx.tables.hub_board_items.push({ id: 'r2', board_id: 'B3', group_id: 'B3-g1', title: 'Ryan’s own task', vals: {}, pos: 5, created_by: 'u3', created_by_name: 'Ryan Sheridan' });
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    await switchTo(page, 'B3');
    check(/you can move items/.test(await page.$eval('.bd-ro-chip', el => el.innerText)) && !/remove/.test(await page.$eval('.bd-ro-chip', el => el.innerText)), 'chip text');
    await page.click('tr[data-bd-item="r2"] [data-bd-menu]');
    const acts = await page.$$eval('#bd-menu [data-bd-act]', els => els.map(e => e.getAttribute('data-bd-act')));
    check(acts.includes('move') && !acts.includes('delete'), 'admin menu ' + acts);
    noErrors(s); await s.close();
  },
  // I3: a link to an item that still can't be found after opening its board says so.
  async deep_link_unavailable(browser) {
    const fx = teamFixtures();
    fx.tables.hub_board_items.push({ id: 'z1', board_id: 'B-archived', group_id: null, title: 'Old', vals: {}, pos: 1 });
    const s = await openBoards(browser, { fixtures: fx });
    await s.page.evaluate(() => { window.__toasts = []; const t = window.hhToast; window.hhToast = function(m){ window.__toasts.push(m); if (typeof t === 'function') return t.apply(this, arguments); }; return hqBoards.openItem('z1'); });
    await s.page.waitForTimeout(300);
    check((await s.page.evaluate(() => window.__toasts)).some(m => /isn’t available/.test(m)), 'no toast ' + JSON.stringify(await s.page.evaluate(() => window.__toasts)));
    check(await s.page.$eval('#bd-panel', el => el.hidden).catch(() => true), 'panel opened');
    noErrors(s); await s.close();
  },
  // ---------------- final review fixes ----------------
  // I1: two "Move down" clicks in a row both land, each computed from the board as it is after the first save.
  async settings_double_move(browser) {
    const s = await openSettings(browser, 'sections');
    const { page } = s;
    // A slow reload: the second click lands while the first save is still reloading the board.
    await page.evaluate(() => { window.__bdFx.rpc.hub_board_mine = { data: 'B1', delay: 400 }; });
    await page.click('[data-bda-group="B1-g1"] [data-bda-act="down"]');
    await page.click('[data-bda-group="B1-g1"] [data-bda-act="down"]', { timeout: 5000 });
    await page.waitForTimeout(1500);
    const w = (await writes(page, 'hub_board_groups')).filter(x => x.write === 'update');
    check(w.length === 2 && w[0].values.pos > 2 && w[1].values.pos > 3, 'positions ' + JSON.stringify(w.map(x => x.values)));
    const rowsNow = await page.$$eval('#bda [data-bda-group]', els => els.map(e => e.getAttribute('data-bda-group')));
    check(JSON.stringify(rowsNow) === JSON.stringify(['B1-gin', 'B1-g2', 'B1-g3', 'B1-g1']), 'dialog order ' + rowsNow);
    check(JSON.stringify(await groupNames(page)) === JSON.stringify(['From others', 'Waiting on', 'Done ✅', 'To do']), 'board order ' + JSON.stringify(await groupNames(page)));
    check(await page.$eval('#bda-saving', el => el.hidden), 'still saving');
    // A change from elsewhere repaints the open dialog; what's typed in New section stays.
    await page.fill('#bda-new-group', 'Half typed');
    await page.click('#bda [data-bda-tab="sections"]');
    await page.evaluate(() => { window.__bdFx.tables.hub_board_groups.find(g => g.id === 'B1-g3').name = 'Finished'; return hqBoards.load(); });
    await page.waitForTimeout(300);
    check(await page.$eval('[data-bda-group="B1-g3"] .bda-gname', el => el.value) === 'Finished', 'dialog not repainted');
    check(await page.$eval('#bda-new-group', el => el.value) === 'Half typed', 'typed text lost');
    noErrors(s); await s.close();
  },
  // M2: duplicate section and column names (any case) are refused inline and nothing is written.
  async settings_unique_names(browser) {
    const s = await openSettings(browser, 'sections');
    const { page } = s;
    await page.fill('#bda-new-group', 'to DO');
    await page.click('#bda-add-group');
    await page.waitForTimeout(200);
    check(await page.$eval('#bda-err', el => !el.hidden && /already a section/.test(el.innerText)), 'duplicate section added');
    await page.fill('[data-bda-group="B1-g2"] .bda-gname', 'from others');
    await page.press('[data-bda-group="B1-g2"] .bda-gname', 'Enter');
    await page.waitForTimeout(200);
    check(await page.$eval('#bda-err', el => !el.hidden && /already a section/.test(el.innerText)), 'rename to the inbox name allowed');
    check(await page.$eval('[data-bda-group="B1-g2"] .bda-gname', el => el.value) === 'Waiting on', 'name not put back');
    check((await writes(page, 'hub_board_groups')).length === 0, 'section written');
    await page.click('#bda [data-bda-tab="columns"]');
    await page.fill('#bda-new-col', ' STATUS ');
    await page.click('#bda-add-col');
    await page.waitForTimeout(200);
    check(await page.$eval('#bda-err', el => !el.hidden && /already a column/.test(el.innerText)), 'duplicate column added');
    await page.fill('[data-bda-col="B1-cno"] .bda-ctitle', 'priority');
    await page.press('[data-bda-col="B1-cno"] .bda-ctitle', 'Enter');
    await page.waitForTimeout(200);
    check(await page.$eval('#bda-err', el => !el.hidden && /already a column/.test(el.innerText)), 'duplicate column rename allowed');
    check((await writes(page, 'hub_board_columns')).length === 0, 'column written');
    // Renaming to a new case of its own name is fine.
    await page.fill('[data-bda-col="B1-cno"] .bda-ctitle', 'NEXT STEP');
    await page.press('[data-bda-col="B1-cno"] .bda-ctitle', 'Enter');
    await page.waitForTimeout(300);
    check((await writes(page, 'hub_board_columns')).length === 1, 'own-name case change refused');
    noErrors(s); await s.close();
  },  // ---------------- Cards (kanban) view ----------------
  // Table / Cards switch: Table by default on desktop, Cards on phones; the pick is remembered per board.
  async cards_switch_persists(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    check(!!(await page.$('#boards-root .bd-board')) && !(await page.$('#boards-root .bd-kanban')), 'desktop default is not Table');
    check(await page.$eval('[data-bd-view="table"]', el => el.getAttribute('aria-pressed') === 'true'), 'Table not pressed');
    await page.click('[data-bd-view="cards"]');
    await page.waitForSelector('#boards-root .bd-kanban');
    check(await page.evaluate(() => localStorage.getItem('hq-bd-view:B1')) === 'cards', 'choice not stored');
    check(await page.$eval('[data-bd-view="cards"]', el => el.getAttribute('aria-pressed') === 'true'), 'Cards not pressed');
    await switchTo(page, 'B2');
    check(!!(await page.$('#boards-root .bd-board')), 'another board did not keep its own (default) view');
    await switchTo(page, 'B1');
    check(!!(await page.$('#boards-root .bd-kanban')), 'Cards not remembered for B1');
    // A live reload keeps the view.
    await page.evaluate(() => hqBoards.load()); await page.waitForTimeout(200);
    check(!!(await page.$('#boards-root .bd-kanban')), 'reload lost the view');
    await page.click('[data-bd-view="table"]');
    check(!!(await page.$('tr[data-bd-item="i1"]')) && await page.evaluate(() => localStorage.getItem('hq-bd-view:B1')) === 'table', 'back to Table');
    // Sent to others has no view switch.
    await pickFilter(page, 'sent');
    check(!(await page.$('[data-bd-view]')), 'switch shown on Sent to others');
    noErrors(s); await s.close();
    // Phones default to Cards; a stored Table choice there gives today's phone list.
    const p = await openBoards(browser, { viewport: VP.phone });
    check(!!(await p.page.$('#boards-root .bd-kanban')), 'phone default is not Cards');
    await p.page.click('[data-bd-view="table"]');
    check(!!(await p.page.$('#boards-root .bd-cards [data-bd-card="i1"]')) && !(await p.page.$('#boards-root .bd-kanban')), 'phone Table is not the old list');
    noErrors(p); await p.close();
  },
  // One column per section in board order, with counts, accessible lists, and add / options only where allowed.
  async cards_columns(browser) {
    const s = await openBoards(browser, { init: () => { try { localStorage.setItem('hq-bd-view:B1', 'cards'); localStorage.setItem('hq-bd-view:B2', 'cards'); } catch (e) {} } });
    const { page } = s;
    const cols = await page.$$eval('#boards-root .bd-kcol', els => els.map(c => ({ id: c.getAttribute('data-bd-group'), name: c.querySelector('.bd-group-name').innerText.trim(), n: c.querySelector('.bd-kcol-n').innerText.trim(), cards: c.querySelectorAll('[data-bd-card]').length, list: c.querySelector('[role=list]').getAttribute('aria-label'), items: c.querySelectorAll('[role=listitem]').length, add: !!c.querySelector('.bd-kadd-btn'), plus: !!c.querySelector('.bd-kcol-head [data-bd-add]'), dots: !!c.querySelector('[data-bd-gsettings]'), gc: c.style.getPropertyValue('--bd-gc') })));
    check(JSON.stringify(cols.map(c => c.name)) === JSON.stringify(['From others', 'To do', 'Waiting on', 'Done ✅']), 'columns ' + JSON.stringify(cols.map(c => c.name)));
    check(JSON.stringify(cols.map(c => c.n)) === JSON.stringify(['1 item', '2 items', '1 item', '1 item']) || JSON.stringify(cols.map(c => c.n.replace(/\D/g, ''))) === JSON.stringify(['1', '2', '1', '1']), 'counts ' + JSON.stringify(cols.map(c => c.n)));
    check(cols.every(c => c.cards === c.items && c.list === c.name && c.add && !c.plus && c.dots), 'column parts ' + JSON.stringify(cols));
    check(cols[1].gc === '#00c875', 'column colour ' + cols[1].gc);
    const bg = await page.$eval('[data-bd-group="B1-g1"].bd-kcol', el => getComputedStyle(el).backgroundColor);
    check(bg !== 'rgba(0, 0, 0, 0)' && bg !== await page.$eval('body', el => getComputedStyle(el).backgroundColor), 'column not tinted ' + bg);
    // Card parts: status / priority chips, from chip, note, due, comment count, avatars.
    const c5 = await page.$eval('[data-bd-card="i5"]', el => ({ t: el.querySelector('.bd-card-title').innerText, chips: [...el.querySelectorAll('.bd-kchip')].map(x => x.innerText), note: (el.querySelector('.bd-knote') || {}).innerText, cm: (el.querySelector('.bd-kcount') || {}).innerText, av: el.querySelectorAll('.bd-kav').length, role: el.parentNode.getAttribute('role') }));
    check(c5.t === 'Review the van lease' && JSON.stringify(c5.chips) === JSON.stringify(['Not started', 'Urgent', 'from Dylan']) && c5.note === 'Needs a signature by Friday' && /^1/.test(c5.cm) && c5.av === 2 && c5.role === 'listitem', 'card i5 ' + JSON.stringify(c5));
    check((await page.$eval('[data-bd-card="i1"] .bd-card-due', el => el.innerText)).includes('Dec 10'), 'due date');
    // The "+" opens the existing add box in that column; Enter adds there.
    await page.click('[data-bd-group="B1-g2"] .bd-kadd-btn');
    await page.waitForSelector('[data-bd-group="B1-g2"] .bd-add-input');
    check(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('bd-add-input')), 'add box not focused');
    await page.keyboard.type('Ring the bank'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const add = (await rpcCalls(page, 'hub_board_add_item'))[0];
    check(add && add.args.p_group === 'B1-g2' && add.args.p_title === 'Ring the bank', 'add ' + JSON.stringify(add));
    // On someone else's board only From others takes new items and there is no section menu.
    await switchTo(page, 'B2');
    const other = await page.$$eval('#boards-root .bd-kcol', els => els.map(c => ({ id: c.getAttribute('data-bd-group'), add: !!c.querySelector('[data-bd-add]'), dots: !!c.querySelector('[data-bd-gsettings]') })));
    check(other.length && other.every(c => c.add === (c.id === 'B2-gin') && !c.dots), 'other board ' + JSON.stringify(other));
    noErrors(s); await s.close();
  },
  // Clicking a card, or Enter on it, opens the item panel as a table row does.
  async cards_open_editor(browser) {
    const s = await openBoards(browser, { init: () => { try { localStorage.setItem('hq-bd-view:B1', 'cards'); } catch (e) {} } });
    const { page } = s;
    await page.click('[data-bd-card="i3"]');
    await page.waitForSelector('#bd-panel:not([hidden])');
    check((await page.$eval('#bd-panel-h', el => el.value || el.innerText)) === 'Quote for Main St offices', 'wrong item opened');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    check(await page.$eval('#bd-panel', el => el.hidden), 'panel did not close');
    check(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-bd-card') === 'i3'), 'focus not back on the card');
    await page.focus('[data-bd-card="i2"]'); await page.keyboard.press('Enter');
    await page.waitForSelector('#bd-panel:not([hidden])');
    check((await page.$eval('#bd-panel-h', el => el.value || el.innerText)) === 'Order ladders', 'Enter did not open the card');
    // The panel's Section picker is the keyboard way to move a card.
    await page.selectOption('[data-bd-panel-move]', 'B1-g3'); await page.waitForTimeout(200);
    check((await rpcCalls(page, 'hub_board_move')).some(c => c.args.p_item === 'i2' && c.args.p_group === 'B1-g3'), 'section picker did not move');
    noErrors(s); await s.close();
  },
  // Drag with the mouse to another column (and within one); Escape cancels; touch needs a long press; read-only boards don't drag.
  async cards_drag_moves(browser) {
    const s = await openBoards(browser, { init: () => { try { localStorage.setItem('hq-bd-view:B1', 'cards'); localStorage.setItem('hq-bd-view:B2', 'cards'); } catch (e) {} } });
    const { page } = s;
    const box = (sel) => page.$eval(sel, el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    let a = await box('[data-bd-card="i1"]'), b = await box('[data-bd-card="i3"]');
    await page.mouse.move(a.x + 30, a.y + 15); await page.mouse.down();
    await page.mouse.move(a.x + 60, a.y + 40, { steps: 3 });
    await page.mouse.move(b.x + 40, b.y + 6, { steps: 6 });
    const mid = await page.evaluate(() => ({ ghost: !!document.querySelector('.bd-kghost'), tf: (document.querySelector('.bd-kghost') || {}).style.transform, drop: !!document.querySelector('[data-bd-group="B1-g2"] .bd-kdrop'), h: document.querySelector('.bd-kdrop') && document.querySelector('.bd-kdrop').getBoundingClientRect().height, faded: document.querySelector('[data-bd-card="i1"]').classList.contains('is-dragging') }));
    check(mid.ghost && !/rotate/.test(mid.tf || '') && mid.drop && mid.h === 3 && mid.faded, 'while dragging ' + JSON.stringify(mid));
    await page.mouse.up(); await page.waitForTimeout(250);
    let mv = await rpcCalls(page, 'hub_board_move');
    check(mv.length === 1 && mv[0].args.p_item === 'i1' && mv[0].args.p_group === 'B1-g2', 'move ' + JSON.stringify(mv));
    const order = await page.$$eval('[data-bd-group="B1-g2"] [data-bd-card]', els => els.map(e => e.getAttribute('data-bd-card')));
    check(JSON.stringify(order) === JSON.stringify(['i1', 'i3']), 'landed in the wrong place ' + JSON.stringify(order));
    check(!(await page.$('#bd-panel:not([hidden])')), 'drop opened the panel');
    check(!(await page.$('.bd-kghost, .bd-kdrop')), 'drag leftovers');
    // Reorder within a column: i3 above i1.
    a = await box('[data-bd-card="i3"]'); b = await box('[data-bd-card="i1"]');
    await page.mouse.move(a.x + 30, a.y + 15); await page.mouse.down();
    await page.mouse.move(b.x + 30, b.y + 4, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
    mv = await rpcCalls(page, 'hub_board_move');
    check(mv.length === 2 && mv[1].args.p_group === 'B1-g2' && mv[1].args.p_pos < (await page.evaluate(() => hqBoards.state.items.find(i => i.id === 'i1').pos)), 'reorder ' + JSON.stringify(mv[1]));
    // Escape cancels a drag.
    a = await box('[data-bd-card="i2"]'); b = await box('[data-bd-group="B1-g3"] .bd-kcol-head');
    await page.mouse.move(a.x + 30, a.y + 15); await page.mouse.down();
    await page.mouse.move(b.x + 30, b.y + 60, { steps: 6 });
    await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(200);
    check((await rpcCalls(page, 'hub_board_move')).length === 2 && !(await page.$('.bd-kghost')), 'Escape did not cancel');
    check(!(await page.$('#bd-panel:not([hidden])')), 'cancelled drag opened the panel');
    // Touch: a quick swipe doesn't drag; a long press then move does.
    const touch = (id, to, wait, swipe) => page.evaluate(async ([id, to, wait, swipe]) => {
      const card = document.querySelector('[data-bd-card="' + id + '"]'), r = card.getBoundingClientRect(), t = document.querySelector(to).getBoundingClientRect();
      const ev = (type, x, y, el) => (el || card).dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
      ev('pointerdown', r.left + 20, r.top + 10);
      if (swipe) ev('pointermove', r.left + 60, r.top + 10, document);
      await new Promise(res => setTimeout(res, wait));
      ev('pointermove', t.left + 30, t.top + t.height - 6, document);
      ev('pointerup', t.left + 30, t.top + t.height - 6, document);
    }, [id, to, wait, swipe]);
    await touch('i2', '[data-bd-group="B1-g3"] .bd-klist', 300, true); await page.waitForTimeout(200);
    check((await rpcCalls(page, 'hub_board_move')).length === 2, 'a swipe dragged');
    await touch('i2', '[data-bd-group="B1-g3"] .bd-klist', 320, false); await page.waitForTimeout(250);
    mv = await rpcCalls(page, 'hub_board_move');
    check(mv.length === 3 && mv[2].args.p_item === 'i2' && mv[2].args.p_group === 'B1-g3', 'long-press drag ' + JSON.stringify(mv[2]));
    // On someone else's board cards don't drag.
    await switchTo(page, 'B2');
    a = await box('[data-bd-card="d3"]'); b = await box('[data-bd-group="B2-g1"] .bd-kcol-head');
    await page.mouse.move(a.x + 30, a.y + 15); await page.mouse.down();
    await page.mouse.move(b.x + 30, b.y + 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
    check((await rpcCalls(page, 'hub_board_move')).length === 3 && !(await page.$('.bd-kghost')), 'dragged on a read-only board');
    noErrors(s); await s.close();
  },
  // Done cards are faded with a struck-through title and say when they finished; overdue dates are flagged.
  async cards_done_styled(browser) {
    const s = await openBoards(browser, { theme: 'dark', init: () => { try { localStorage.setItem('hq-bd-view:B1', 'cards'); } catch (e) {} } });
    const { page } = s;
    const d = await page.$eval('[data-bd-card="i4"]', el => ({ done: el.classList.contains('is-done'), op: +getComputedStyle(el).opacity, td: getComputedStyle(el.querySelector('.bd-card-title')).textDecorationLine, txt: el.innerText }));
    check(d.done && d.op < 1 && d.td === 'line-through' && /Finished/.test(d.txt), 'done card ' + JSON.stringify(d));
    const o = await page.$eval('[data-bd-card="i1"]', el => ({ done: el.classList.contains('is-done'), td: getComputedStyle(el.querySelector('.bd-card-title')).textDecorationLine }));
    check(!o.done && o.td === 'none', 'open card styled as done');
    await page.evaluate(() => { const it = hqBoards.state.items.find(i => i.id === 'i3'); it.vals = Object.assign({}, it.vals, { 'B1-cdu': '2020-01-02' }); hqBoards.render(); });
    const late = await page.$eval('[data-bd-card="i3"] .bd-card-due', el => ({ late: el.classList.contains('is-late'), t: el.innerText }));
    check(late.late && /overdue/.test(late.t), 'overdue ' + JSON.stringify(late));
    noErrors(s); await s.close();
  },
  // One toolbar row: board, Table / Cards, filter menu, ⋯ and + New; the top bar has no New item on Boards.
  // (Laptop width: under 1024px the board switcher is the page hero's title, see the phone part below.)
  async toolbar_compact(browser) {
    const s = await openBoards(browser, { viewport: { width: 1100, height: 700 }, init: () => { try { localStorage.setItem('hq-bd-view:B1', 'cards'); } catch (e) {} } });
    const { page } = s;
    const sels = ['#bd-switch', '[data-bd-view="table"]', '[data-bd-fbtn]', '[data-bd-more]', '[data-bd-new]'];
    const boxes = await page.evaluate((sels) => sels.map(q => { const el = document.querySelector('#boards-root ' + q); if (!el) return null; const r = el.getBoundingClientRect(); return { t: Math.round(r.top + r.height / 2), l: r.left, r: r.right }; }), sels);
    check(boxes.every(Boolean) && boxes.every(b => Math.abs(b.t - boxes[0].t) <= 2), 'not one row ' + JSON.stringify(boxes));
    check(boxes.every((b, i) => !i || b.l >= boxes[i - 1].r - 1), 'order ' + JSON.stringify(boxes));
    check(await page.$eval('[data-bd-view="cards"]', el => el.getAttribute('aria-label') === 'Cards' && el.title === 'Cards' && (innerWidth >= 700 ? el.innerText.trim() === 'Cards' : !el.innerText.trim())), 'view buttons: icon-only on phones, labelled on wider screens');
    check(/^Filter$/.test(await page.$eval('[data-bd-fbtn]', el => el.innerText.trim())), 'filter button ' + await page.$eval('[data-bd-fbtn]', el => el.innerText));
    check(!(await page.$('#bd-new-top')) && await page.evaluate(() => ![...document.querySelectorAll('#m-crumb-actions .hq-topbar-action, #boards .hq-topbar-action')].some(e => e.offsetParent)), 'top bar New still shown');
    // Filter menu: radios, current one checked, keyboard, picks the filter.
    await page.click('[data-bd-fbtn]');
    const fm = await page.$$eval('#bd-tmenu [role=menuitemradio]', els => els.map(e => [e.getAttribute('data-bd-filter'), e.getAttribute('aria-checked'), e.innerText.replace(/\s+/g, ' ').trim()]));
    check(JSON.stringify(fm) === JSON.stringify([['all', 'true', 'All 5'], ['inbox', 'false', 'From others 1'], ['sent', 'false', 'Sent to others 3']]), 'filter menu ' + JSON.stringify(fm));
    check(await page.$eval('#bd-tmenu', el => el.getAttribute('role') === 'menu' && !el.classList.contains('is-sheet')), 'not a popover');
    await page.waitForTimeout(300); // let the pop-in animation finish before measuring
    const fb = await page.$eval('[data-bd-fbtn]', el => el.getBoundingClientRect().bottom), mt = await page.$eval('#bd-tmenu', el => el.getBoundingClientRect().top);
    check(mt >= fb && mt - fb < 16, 'popover not under its button');
    await page.keyboard.press('Escape');
    check(await page.$eval('#bd-tmenu', el => el.hidden) && await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-bd-fbtn')), 'Escape did not close and refocus');
    await page.click('[data-bd-fbtn]'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    check(await page.evaluate(() => hqBoards.state.filter) === 'inbox' && /^Filter\s*1/.test(await page.$eval('[data-bd-fbtn]', el => el.innerText.trim())), 'keyboard filter pick');
    check(JSON.stringify(await groupNames(page)) === JSON.stringify(['From others']) || (await page.$$eval('#boards-root .bd-kcol', els => els.length)) === 1, 'inbox filter not applied');
    // One menu at a time; click outside closes.
    await page.click('[data-bd-fbtn]'); await page.click('[data-bd-more]');
    check(await page.$$eval('#bd-tmenu [role=menuitemradio]', els => els.length) === 0 && await page.$('#bd-tmenu [data-bd-settings]'), 'two menus');
    await page.mouse.click(600, 600); await page.waitForTimeout(50);
    check(await page.$eval('#bd-tmenu', el => el.hidden), 'click outside did not close');
    // ⋯ opens Board settings.
    await clickSettings(page);
    await page.waitForSelector('#bda:not([hidden])', { timeout: 3000 });
    noErrors(s); await s.close();
    // Phone (approved redesign): the board name is the hero's title and switches boards (the select sits over it);
    // under it one tools row (view, filter, ⋯ at the right). The FAB adds items, so + New stays in the page but hidden.
    const p = await openBoards(browser, { viewport: VP.phone });
    check(await p.page.$eval('#bd-switch', el => !!el.closest('.pgh .pgh-subt') && el.closest('.bdh-pick').querySelector('.bdh-name').innerText.trim() === 'Tim’s board'), 'phone switcher not under the hero title');
    const pb = await p.page.evaluate((sels) => sels.map(q => { const r = document.querySelector('#boards-root ' + q).getBoundingClientRect(); return { t: Math.round(r.top + r.height / 2), r: Math.round(r.right), w: r.width }; }), sels);
    check(pb.slice(1, 4).every(b => Math.abs(b.t - pb[1].t) <= 2) && pb[1].t > pb[0].t + 20, 'phone rows ' + JSON.stringify(pb));
    const fabOn = await p.page.waitForSelector('.m3-fab:not([hidden])', { timeout: 3000 }).then(() => true, () => false);
    check(pb[3].r >= 370 && pb[4].w === 0 && fabOn, 'phone tools row / New ' + JSON.stringify(pb) + ' fab ' + fabOn);
    await p.page.selectOption('#bd-switch', 'B2'); await p.page.waitForTimeout(300);
    check(await p.page.$eval('#boards-root .bdh-name', el => el.innerText.trim()) === 'Dylan’s board', 'hero title did not switch board');
    await p.page.selectOption('#bd-switch', 'B1'); await p.page.waitForTimeout(300);
    await p.page.click('[data-bd-fbtn]');
    await p.page.waitForTimeout(300);
    const sh = await p.page.evaluate(() => { const m = document.querySelector('#bd-tmenu'), r = m.getBoundingClientRect(), sc = document.querySelector('.bd-tscrim'); return { sheet: m.classList.contains('is-sheet'), b: Math.round(r.bottom), w: Math.round(r.width), scrim: !!sc && !sc.hidden }; });
    check(sh.sheet && sh.b === 844 && sh.w === 390 && sh.scrim, 'phone sheet ' + JSON.stringify(sh));
    await p.page.click('#bd-tmenu [data-bd-filter="sent"]'); await p.page.waitForTimeout(150);
    check(!!(await p.page.$('[data-bd-sent]')) && !(await p.page.$('[data-bd-view]')) && !(await p.page.$('[data-bd-new]')), 'sent view toolbar');
    check(await noHScroll(p.page), 'phone scrolls sideways');
    noErrors(p); await p.close();
  },
  // Phone: columns ~82vw that snap, scrolling inside the board (not the page).
  async cards_phone_snap(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await openBoards(browser, { viewport: VP.phone, theme });
      const { page } = s;
      const r = await page.evaluate(() => {
        const k = document.querySelector('#boards-root .bd-kanban'), c = k.querySelector('.bd-kcol');
        return { snap: getComputedStyle(k).scrollSnapType, align: getComputedStyle(c).scrollSnapAlign, w: c.getBoundingClientRect().width, want: k.clientWidth - parseFloat(getComputedStyle(k).paddingLeft) - parseFloat(getComputedStyle(k).paddingRight) - 40, over: k.scrollWidth > k.clientWidth };
      });
      check(/x/.test(r.snap) && /mandatory/.test(r.snap) && /start/.test(r.align) && Math.abs(r.w - r.want) < 2 && r.over, theme + ' snap (columns fill the width, leaving a 40px peek of the next) ' + JSON.stringify(r));
      check(await noHScroll(page), theme + ': page scrolls sideways');
      noErrors(s); await s.close();
    }
  },
  // Filter by column: Filter ▸ Status ▸ tick a value narrows the board live; the "on" chip and Clear all undo it.
  async column_filter(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    const rows = () => page.$$eval('#boards-root [data-bd-item]', e => e.length);
    const all = await rows();
    await page.click('[data-bd-fbtn]');
    await page.click('#bd-tmenu [data-bd-fcol]');
    const opts = await page.$$eval('#bd-tmenu [data-bd-fval]', e => e.map(x => [x.getAttribute('data-bd-fval'), +x.querySelector('.bd-mi-n').textContent]));
    const pick = opts.find(o => o[1] > 0 && o[1] < all);
    check(!!pick, 'a value to filter by ' + JSON.stringify(opts));
    await page.click('#bd-tmenu [data-bd-fval="' + pick[0] + '"]');
    check(await rows() === pick[1], 'live filter ' + await rows() + ' vs ' + pick[1]);
    check(await page.$eval('#bd-tmenu', m => !m.hidden), 'menu stays open while ticking');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    check(/Filter\s*1/.test(await page.$eval('[data-bd-fbtn]', b => b.innerText)), 'button count');
    check(await page.$$eval('#boards-root [data-bd-fx^="c:"]', e => e.length) === 1, 'on chip');
    await page.click('#boards-root [data-bd-fclear]');
    check(await rows() === all, 'clear all ' + await rows());
    check(s.errors.length === 0, 'errors ' + s.errors.join('; '));
    await page.close();
  },
  // A filterable column's header opens that column's filter, wherever you are down the board.
  async header_filter(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    const rows = () => page.$$eval('#boards-root [data-bd-item]', e => e.length);
    const all = await rows();
    const hs = await page.$$('#boards-root [data-bd-thf]');
    check(hs.length > 0, 'filterable headers');
    const h = hs[hs.length - 1]; const id = await h.getAttribute('data-bd-thf');
    await h.scrollIntoViewIfNeeded(); await h.click();
    check(await page.$eval('#bd-tmenu', m => !m.hidden), 'header opens the menu');
    const opts = await page.$$eval('#bd-tmenu [data-bd-fval]', e => e.map(x => [x.getAttribute('data-bd-fval'), +x.querySelector('.bd-mi-n').textContent]));
    const pick = opts.find(o => o[1] > 0 && o[1] < all);
    check(!!pick, 'a value ' + JSON.stringify(opts));
    await page.click('#bd-tmenu [data-bd-fval="' + pick[0] + '"]'); await page.waitForTimeout(200);
    check(await rows() === pick[1], 'live filter ' + await rows());
    check(await page.$eval('#bd-tmenu', m => !m.hidden), 'menu stays open after a tick');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    check(await page.$$eval('#boards-root [data-bd-thf="' + id + '"]', e => e.length && e.every(x => x.classList.contains('is-on'))), 'headers show the filter is on');
    check(/Filter\s*1/.test(await page.$eval('[data-bd-fbtn]', b => b.innerText)), 'filter button count');
    check(s.errors.length === 0, 'errors ' + s.errors.join('; '));
    await page.close();
  },
  // ---------------- Material 3: quick filter chips, selection + bulk actions, Undo ----------------
  // Mine / Due today / Overdue (with a count) / Done narrow the board and combine with each other and the filter menu.
  async quick_chips_filter(browser) {
    const fx = m3Fixtures();
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    const shown = () => page.$$eval('#boards-root tr[data-bd-item]', els => els.map(e => e.getAttribute('data-bd-item')).sort().join(','));
    const chips = await page.$$eval('#boards-root .bd-chips .m3-chip[data-bd-quick]', els => els.map(e => [e.getAttribute('data-bd-quick'), e.getAttribute('aria-pressed'), e.innerText.replace(/\s+/g, ' ').trim()]));
    check(JSON.stringify(chips) === JSON.stringify([['mine', 'false', 'Mine'], ['today', 'false', 'Due today'], ['overdue', 'false', 'Overdue 1'], ['done', 'true', 'Done']]), 'chips ' + JSON.stringify(chips));
    check((await page.textContent('#boards-root [data-bd-added-btn]')).trim() === 'Date added', 'date added chip');
    check(await shown() === 'q1,q2,q3,q4', 'all ' + await shown());
    const chip = async (k) => { await page.click('#boards-root [data-bd-quick="' + k + '"]'); await page.waitForTimeout(120); };
    await chip('overdue');
    check(await shown() === 'q1', 'overdue ' + await shown());
    check(await page.$eval('[data-bd-quick="overdue"]', el => el.getAttribute('aria-pressed') === 'true' && document.activeElement === el), 'overdue chip state / focus');
    await chip('today');
    check(await shown() === 'q1,q2', 'overdue + today ' + await shown());
    await chip('mine');
    check(await shown() === 'q1', 'mine + dates ' + await shown());
    await chip('overdue'); await chip('today');
    check(await shown() === 'q1,q3,q4', 'mine ' + await shown());
    await chip('done');
    check(await shown() === 'q1,q3', 'mine, done hidden ' + await shown());
    // Combines with the filter menu (From others).
    await pickFilter(page, 'inbox');
    check(await shown() === 'q3', 'mine + From others ' + await shown());
    await chip('mine'); await chip('done');
    check(await shown() === 'q3', 'From others ' + await shown());
    await pickFilter(page, 'all');
    // Mine on someone else's board: only what involves me.
    await switchTo(page, 'B2');
    await chip('mine');
    check(await shown() === 'd2,d3', 'mine on B2 ' + await shown());
    // Nothing left in a section: says so.
    await chip('overdue');
    check(/matches the filters/.test(await page.$eval('#boards-root', el => el.innerText)), 'no empty-state text');
    noErrors(s); await s.close();
  },
  // Select 2 rows: header "2 selected", the floating toolbar; Status writes hub_board_set per item, Undo writes them back.
  async bulk_status_undo(browser) {
    const s = await openBoards(browser, { fixtures: m3Fixtures() });
    const { page } = s;
    check(await page.$('#boards-root .bd-selbar[hidden]') && !(await page.$('.m3-ftb')), 'selection UI before selecting');
    await page.click('tr[data-bd-item="q1"] [data-bd-sel]'); await page.click('tr[data-bd-item="q2"] [data-bd-sel]');
    await page.waitForTimeout(150);
    check(/2 selected/.test(await page.$eval('#boards-root .bd-selbar', el => el.hidden ? '' : el.innerText)), 'selection header');
    const tb = await page.$$eval('.m3-ftb .m3-ftb-b', els => els.map(e => e.innerText.trim()));
    check(JSON.stringify(tb) === JSON.stringify(['Assign', 'Status', 'Due', 'Delete']), 'toolbar ' + JSON.stringify(tb));
    check(await page.$eval('tr[data-bd-item="q1"]', el => el.classList.contains('is-sel')), 'row not marked');
    await page.click('.m3-ftb .m3-ftb-b:nth-child(2)');
    await page.waitForSelector('#bd-pop:not([hidden]) [data-bd-pick="st-dn"]');
    await page.click('#bd-pop [data-bd-pick="st-dn"]');
    await page.waitForTimeout(250);
    let c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 2 && c.map(x => JSON.stringify(x.args)).sort().join() === [{ p_item: 'q1', p_field: 'B1-cst', p_value: 'st-dn' }, { p_item: 'q2', p_field: 'B1-cst', p_value: 'st-dn' }].map(x => JSON.stringify(x)).join(), 'bulk status ' + JSON.stringify(c));
    check(!(await page.$('.m3-ftb')) && await page.$('#boards-root .bd-selbar[hidden]'), 'selection not cleared');
    check(/2 items set to Done/.test(await page.$eval('.m3-snack', el => el.innerText)), 'snackbar text');
    await page.click('.m3-snack .m3-snack-a'); await page.waitForTimeout(250);
    c = await rpcCalls(page, 'hub_board_set');
    const back = c.slice(2).map(x => x.args.p_item + '=' + x.args.p_value).sort().join();
    check(c.length === 4 && back === 'q1=st-wo,q2=st-ns', 'undo ' + JSON.stringify(c.slice(2)));
    check(/Working on it/.test(await page.$eval('tr[data-bd-item="q1"] td[data-bd-cell="B1-cst"]', el => el.innerText)), 'cell not put back');
    // Escape clears a selection; Select all picks every editable row on screen.
    await page.click('tr[data-bd-item="q1"] [data-bd-sel]'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    check(!(await page.$('.m3-ftb')), 'Escape did not clear');
    await page.click('tr[data-bd-item="q1"] [data-bd-sel]'); await page.click('#boards-root [data-bd-selall]'); await page.waitForTimeout(100);
    check(/4 selected/.test(await page.$eval('#boards-root .bd-selbar', el => el.innerText)), 'select all');
    await page.click('#boards-root [data-bd-selclear]'); await page.waitForTimeout(100);
    check(!(await page.$('.m3-ftb')), 'clear button');
    noErrors(s); await s.close();
  },
  // Assign (person picker) and Due (date) write hub_board_set for each selected item.
  async bulk_assign_due(browser) {
    const s = await openBoards(browser, { fixtures: m3Fixtures() });
    const { page } = s;
    const pick2 = async () => { await page.click('tr[data-bd-item="q1"] [data-bd-sel]'); await page.click('tr[data-bd-item="q3"] [data-bd-sel]'); await page.waitForTimeout(100); };
    await pick2();
    await page.click('.m3-ftb .m3-ftb-b:nth-child(1)');
    await page.waitForSelector('#bd-pop:not([hidden]) [data-bd-pick="u3"]');
    await page.click('#bd-pop [data-bd-pick="u3"]'); await page.waitForTimeout(250);
    let c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 2 && c.every(x => x.args.p_field === 'B1-cown' && x.args.p_value === 'u3') && c.map(x => x.args.p_item).sort().join() === 'q1,q3', 'assign ' + JSON.stringify(c));
    await pick2();
    await page.click('.m3-ftb .m3-ftb-b:nth-child(3)');
    await page.waitForSelector('#bd-pop:not([hidden]) .hdp');
    await pickDay(page, '2026-12-24'); await page.waitForTimeout(250);
    c = (await rpcCalls(page, 'hub_board_set')).slice(2);
    check(c.length === 2 && c.every(x => x.args.p_field === 'B1-cdu' && x.args.p_value === '2026-12-24'), 'due ' + JSON.stringify(c));
    noErrors(s); await s.close();
  },
  // Bulk Delete hides both at once; Undo restores them with no delete call; deleting again and leaving Boards commits.
  async bulk_delete_undo(browser) {
    const s = await openBoards(browser, { fixtures: m3Fixtures() });
    const { page } = s;
    const sel2 = async () => { await page.click('tr[data-bd-item="q1"] [data-bd-sel]'); await page.click('tr[data-bd-item="q2"] [data-bd-sel]'); await page.waitForTimeout(100); await page.click('.m3-ftb .m3-ftb-b.is-danger'); await page.waitForTimeout(200); };
    await sel2();
    check(!(await page.$('tr[data-bd-item="q1"]')) && !(await page.$('tr[data-bd-item="q2"]')), 'rows still shown');
    check(/2 items deleted/.test(await page.$eval('.m3-snack', el => el.innerText)), 'snackbar');
    check((await rpcCalls(page, 'hub_board_delete_item')).length === 0, 'deleted before Undo ran out');
    await page.click('.m3-snack .m3-snack-a'); await page.waitForTimeout(200);
    check(await page.$('tr[data-bd-item="q1"]') && await page.$('tr[data-bd-item="q2"]'), 'Undo did not restore');
    check(await page.evaluate(() => hqBoards.state.items.length) === 4, 'item count after Undo');
    await sel2();
    await page.evaluate(() => goTo('home')); await page.waitForTimeout(300);
    const c = await rpcCalls(page, 'hub_board_delete_item');
    check(c.length === 2 && c.map(x => x.args.p_item).sort().join() === 'q1,q2', 'delete on leaving ' + JSON.stringify(c));
    check(!(await page.$('.m3-ftb')), 'toolbar left on another screen');
    noErrors(s); await s.close();
  },
  // A single status change (table cell) shows "Status set to …" with Undo, which writes the old value back.
  // A done item archives a day after it was finished: off the board, with a line under its section that shows it.
  async done_archives_after_a_day(browser) {
    const old = new Date(Date.now() - 26 * 3600e3).toISOString();
    const fx = m3Fixtures(); fx.tables.hub_board_items.find(i => i.id === 'q4').done_at = old;
    const s = await openBoards(browser, { fixtures: fx });
    const { page } = s;
    check(!(await page.$('tr[data-bd-item="q4"]')), 'archived item still on the board');
    const note = await page.$eval('[data-bd-group="B1-g3"] .bd-arch', el => el.innerText);
    check(/1 item archived after a day in Done/.test(note) && /Show/.test(note), 'archive line ' + JSON.stringify(note));
    await page.click('[data-bd-group="B1-g3"] .bd-arch'); await page.waitForTimeout(150);
    check(!!(await page.$('tr[data-bd-item="q4"]')), 'Show did not bring it back');
    check(/Hide/.test(await page.$eval('[data-bd-group="B1-g3"] .bd-arch', el => el.innerText)), 'no Hide');
    await page.click('[data-bd-group="B1-g3"] .bd-arch'); await page.waitForTimeout(150);
    check(!(await page.$('tr[data-bd-item="q4"]')), 'Hide did not archive it again');
    noErrors(s); await s.close();
  },
  async single_status_snack(browser) {
    const s = await openBoards(browser);
    const { page } = s;
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"] [data-bd-edit]');
    await page.click('#bd-pop [data-bd-pick="st-dn"]');
    await page.waitForTimeout(250);
    // Done moves the item into the Done section; Undo puts the status and the section back.
    check(/Done\. Moved to Done\./.test(await page.$eval('.m3-snack', el => el.innerText)) && /Undo/.test(await page.$eval('.m3-snack .m3-snack-a', el => el.innerText)), 'no snackbar with Undo');
    let mv = await rpcCalls(page, 'hub_board_move');
    check(mv.length === 1 && mv[0].args.p_item === 'i2' && mv[0].args.p_group === 'B1-g3', 'not moved to Done ' + JSON.stringify(mv));
    await page.click('.m3-snack .m3-snack-a'); await page.waitForTimeout(250);
    const c = await rpcCalls(page, 'hub_board_set');
    check(c.length === 2 && JSON.stringify(c[1].args) === JSON.stringify({ p_item: 'i2', p_field: 'B1-cst', p_value: 'st-ns' }), 'undo ' + JSON.stringify(c));
    mv = await rpcCalls(page, 'hub_board_move');
    check(mv.length === 2 && mv[1].args.p_item === 'i2' && mv[1].args.p_group !== 'B1-g3', 'undo did not move it back ' + JSON.stringify(mv));
    check(/Not started/.test(await page.$eval('tr[data-bd-item="i2"] td[data-bd-cell="B1-cst"]', el => el.innerText)), 'cell not put back');
    // Priority (not status) changes don't show one.
    await page.evaluate(() => { const n = document.querySelector('.m3-snack'); if (n) n.remove(); });
    await page.click('tr[data-bd-item="i2"] td[data-bd-cell="B1-cpr"] [data-bd-edit]');
    await page.click('#bd-pop [data-bd-pick="pr-h"]'); await page.waitForTimeout(250);
    check(!(await page.$('.m3-snack .m3-snack-a')), 'priority change offered Undo');
    noErrors(s); await s.close();
  },
  // Phone, Cards view: the checkbox is a 48px target outside the card (no panel, no drag); the toolbar sits above the
  // navigation bar, the FAB steps aside, nothing scrolls sideways. The item panel is a bottom sheet.
  async phone_selection_sheet(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await openBoards(browser, { viewport: VP.phone, theme, fixtures: m3Fixtures() });
      const { page } = s;
      const sz = await page.$eval('[data-bd-sel="q1"]', el => { const r = el.closest('.bd-sel').getBoundingClientRect(); return [r.width, r.height]; });
      check(sz[0] >= 48 && sz[1] >= 48, theme + ' checkbox target ' + sz);
      await page.click('.bd-kitem:has([data-bd-sel="q1"]) .bd-sel'); await page.click('.bd-kitem:has([data-bd-sel="q2"]) .bd-sel');
      await page.waitForTimeout(300);
      check(!(await page.$('#bd-panel:not([hidden])')) && !(await page.$('.bd-kghost')), theme + ' checkbox opened or dragged a card');
      const r = await page.evaluate(() => { const b = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect() : null; }; const fab = document.querySelector('.m3-fab'); return { ftb: b('.m3-ftb'), nav: b('.m3-nav'), fab: !!fab && !fab.hidden && getComputedStyle(fab).display !== 'none', n: document.querySelector('.bd-selbar-n').innerText }; });
      check(r.n === '2 selected' && r.ftb && r.nav && r.ftb.bottom <= r.nav.top && !r.fab, theme + ' phone toolbar ' + JSON.stringify(r));
      check(await noHScroll(page), theme + ' sideways scroll while selecting');
      // Phones: the quick filters live in the filter sheet (All ▾), as 48px rows.
      check(!(await page.$('#boards-root .bd-chips')), theme + ' chip row should be in the filter sheet on phones');
      await page.click('#boards-root [data-bd-selclear]'); await page.waitForTimeout(100);
      await page.click('#boards-root [data-bd-fbtn]'); await page.waitForSelector('#bd-tmenu:not([hidden]) [data-bd-quick="overdue"]');
      const qh = await page.$$eval('#bd-tmenu [data-bd-quick]', els => els.map(e => [e.getAttribute('data-bd-quick'), Math.round(e.getBoundingClientRect().height)]));
      check(qh.map(q => q[0]).join() === 'mine,today,overdue,done' && qh.every(q => q[1] >= 44), theme + ' sheet quick filters ' + JSON.stringify(qh));
      await page.click('#bd-tmenu [data-bd-quick="overdue"]'); await page.waitForTimeout(200);
      check(await page.$eval('#boards-root [data-bd-fbtn] .is-q', e => e.textContent.trim().startsWith('1')).catch(() => false), theme + ' filter button shows the quick filter count');
      await page.click('#boards-root [data-bd-fbtn]'); await page.click('#bd-tmenu [data-bd-quick="overdue"]'); await page.waitForTimeout(200);
      await page.click('.bd-kitem:has([data-bd-sel="q1"]) .bd-sel'); await page.waitForTimeout(100);
      await page.click('#boards-root [data-bd-selclear]'); await page.waitForTimeout(100);
      await page.click('[data-bd-card="q1"]'); await page.waitForSelector('#bd-panel:not([hidden])'); await page.waitForTimeout(400);
      const p = await page.$eval('#bd-panel', el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { top: r.top, bottom: r.bottom, w: r.width, rad: cs.borderTopLeftRadius, grab: getComputedStyle(el.querySelector('.bd-grab')).display }; });
      check(p.bottom === 844 && p.w === 390 && p.top >= 844 * 0.08 - 1 && p.rad === '28px' && p.grab !== 'none', theme + ' bottom sheet ' + JSON.stringify(p));
      noErrors(s); await s.close();
    }
  },
};


module.exports = { signedInPage, teamFixtures, bigFixtures, openBoards, openPanel, openSettings, VP };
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
