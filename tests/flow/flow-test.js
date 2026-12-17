// The project flow (HeroHub_v104/src/flow) in Workspace > Projects, on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/flow/flow-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8874);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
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
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: the project flow did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && document.getElementById('hq-home-root'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 3000);
  return { ctx, page, errors, close: () => ctx.close() };
}

// Opens the demo project's page: Workspace > Projects > the first project.
async function project(browser, base, opts) {
  const d = await open(browser, base + '?demo', opts);
  await d.page.waitForFunction(() => window.hqFlow, null, { timeout: 15000 });
  await d.page.evaluate(() => window.goTo('boards'));
  await d.page.waitForFunction(() => window.hqWs, null, { timeout: 15000 }); // the Workspace loads on first use
  await d.page.waitForTimeout(800);
  await d.page.evaluate(() => window.hqWs.show('projects'));
  await d.page.waitForSelector('#hq-boards-root [data-ws-proj]', { timeout: 15000 });
  await d.page.locator('#hq-boards-root [data-ws-proj]').first().click();
  await d.page.waitForSelector('.pf', { timeout: 8000 });
  await d.page.waitForTimeout(3000); // the board builds branch by branch
  return d;
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
// A card's place on the board (not on the screen: the page may scroll).
const box = (page, id) => page.evaluate(i => { const r = document.querySelector('[data-pf-node="' + i + '"]').getBoundingClientRect(), w = document.querySelector('.pf-world').getBoundingClientRect(); return { x: r.x - w.x, y: r.y - w.y, w: r.width, h: r.height, sx: r.x, sy: r.y }; }, id);

const CASES = {
  // The project, its tasks, its people and its notes are all on the board, joined by connectors with arrowheads.
  async board(browser, base) {
    const d = await project(browser, base);
    const s = await d.page.evaluate(() => {
      const kinds = {}; document.querySelectorAll('.pf-node').forEach(n => { const k = n.className.match(/is-(chip|root|group|person|notes|label)/)[1]; kinds[k] = (kinds[k] || 0) + 1; });
      const paths = [...document.querySelectorAll('.pf-edges [data-pf-edge] .pf-wire')];
      const f = window.hqWs.flow(document.querySelector('.pf').dataset.pfProject);
      return { kinds, edges: paths.length, curved: paths.filter(p => /Q/.test(p.getAttribute('d'))).length, dots: document.querySelectorAll('.pf-edge .pf-dot').length, loose: document.querySelectorAll('.pf-edge.is-loose').length,
        subs: document.querySelectorAll('.pf-sub').length, badges: document.querySelectorAll('.pf-sub .pf-badge').length, inis: document.querySelectorAll('.pf-node .pf-ini').length,
        drawn: paths.filter(p => getComputedStyle(p).display !== 'none' && +getComputedStyle(p).opacity === 1).length,
        view: document.querySelector('.pf').dataset.pfView, open: f.tasks.filter(t => !t.done).length, team: f.team.length, name: f.name,
        title: document.querySelector('.pf-head h2').textContent, legacy: document.querySelectorAll('.ws-pd-h').length,
        blur: [...document.querySelectorAll('.pf *')].filter(e => { const c = getComputedStyle(e); return c.backdropFilter !== 'none' || c.filter !== 'none'; }).length,
        loops: document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.effect.target && a.effect.target.closest('.pf')).length };
    });
    await shot(d.page, 'board');
    await d.close();
    check(s.view === 'flow' && s.title === s.name && s.legacy === 0, 'the flow did not take the project page: ' + JSON.stringify(s));
    check(s.kinds.chip === 1 && s.kinds.root === 1 && s.kinds.notes === 1 && s.kinds.group === 1 && s.kinds.label === 1 && s.kinds.person === s.team && s.team >= 2, 'nodes: ' + JSON.stringify(s));
    check(s.subs === Math.min(5, s.open) && s.badges >= s.subs && s.inis > s.subs, 'task cards: ' + JSON.stringify(s));
    // chip to project, project to notes, the bracket to tasks and to team, then one per person down the chain
    check(s.edges === 4 + s.team && s.curved === 2 && s.dots === s.edges && s.loose === 0 && s.drawn === s.edges, 'connectors: ' + JSON.stringify(s));
    check(s.blur === 0 && s.loops === 0, 'blur or a looping animation on the board');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Dragging a card moves it and its connector, the place is saved with the person's preferences, survives a redraw
  // of the Workspace, and Reset layout puts it back.
  async drag_saves(browser, base) {
    const d = await project(browser, base);
    const id = await d.page.evaluate(() => document.querySelector('.pf-node.is-person').getAttribute('data-pf-node'));
    const a = await box(d.page, id), edge = 'team>' + id;
    const d0 = await d.page.evaluate(e => document.querySelector('[data-pf-edge="' + e + '"] path').getAttribute('d'), edge);
    let tilt = '';
    await d.page.mouse.move(a.sx + a.w / 2, a.sy + a.h / 2); await d.page.mouse.down();
    await d.page.mouse.move(a.sx + a.w / 2 + 60, a.sy + a.h / 2 + 40, { steps: 6 });
    const mid = await d.page.evaluate(() => window.hqFlow.dragging);
    await d.page.waitForTimeout(250);
    tilt = await d.page.evaluate(i => getComputedStyle(document.querySelector('[data-pf-node="' + i + '"] .pf-tilt')).transform, id);
    await d.page.mouse.move(a.sx + a.w / 2 + 120, a.sy + a.h / 2 + 90, { steps: 6 }); await d.page.mouse.up();
    await d.page.waitForTimeout(500);
    const b = await box(d.page, id);
    const after = await d.page.evaluate(async e => ({ d: document.querySelector('[data-pf-edge="' + e + '"] path').getAttribute('d'), loose: document.querySelector('[data-pf-edge="' + e + '"]').classList.contains('is-loose'), dragging: window.hqFlow.dragging,
      saved: ((await window.hqPrefs.get('flow')) || {}).pos, sel: document.querySelectorAll('.pf-insp').length, reset: !!document.querySelector('.pf-reset') }), edge);
    await d.page.evaluate(() => window.hqWs.repaint()); await d.page.waitForTimeout(400);
    const c = await box(d.page, id);
    await d.page.locator('.pf-reset').click(); await d.page.waitForTimeout(600);
    const e = await box(d.page, id);
    const cleared = await d.page.evaluate(async () => ((await window.hqPrefs.get('flow')) || {}).pos);
    await d.close();
    check(mid === true && after.dragging === false, 'the Workspace was not told about the drag');
    check(Math.abs(b.x - a.x - 120) < 3 && Math.abs(b.y - a.y - 90) < 3, 'the card did not follow the pointer: ' + JSON.stringify([a, b]));
    check(after.d !== d0 && after.sel === 0 && after.loose && /C/.test(after.d), 'the connector did not follow as a loose curve, or a drag opened the details');
    check(tilt !== 'none' && !/^matrix\(1, 0, 0, 1,/.test(tilt), 'the card did not tilt while it was dragged: ' + tilt);
    const pid = Object.keys(after.saved || {})[0];
    check(pid && Array.isArray(after.saved[pid][id]) && after.reset, 'the place was not saved: ' + JSON.stringify(after.saved));
    check(Math.abs(c.x - b.x) < 2 && Math.abs(c.y - b.y) < 2, 'a redraw of the Workspace moved the card back');
    check(Math.abs(e.x - a.x) < 2 && Math.abs(e.y - a.y) < 2 && !Object.keys(cleared || {}).length, 'Reset layout did not put the card back');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A click opens the details beside the board, Escape closes them, and a task can be finished from its card.
  async details_and_done(browser, base) {
    const d = await project(browser, base);
    const before = await d.page.evaluate(() => { const f = window.hqWs.flow(document.querySelector('.pf').dataset.pfProject); return { done: f.done, id: (f.tasks.filter(t => !t.done && t.canDone)[0] || {}).id }; });
    check(before.id, 'the demo project has no task this person can finish');
    await d.page.evaluate(() => window.hqWs.show('projects')); // still on the project
    const node = '.pf-sub[data-pf-task="' + before.id + '"]';
    await d.page.locator('[data-rh-toggle="pf-view"] [data-rh-opt="list"]').click();
    await d.page.locator('[data-pf-row="' + before.id + '"] .pf-row-t').click();
    const inline = await d.page.locator('[data-pf-row="' + before.id + '"] .pf-insp.is-inline').count();
    await d.page.locator('[data-rh-toggle="pf-view"] [data-rh-opt="flow"]').click(); await d.page.waitForTimeout(500);
    const onBoard = await d.page.locator(node).count();
    let insp = 0, closed = 0;
    if (onBoard) {
      await d.page.locator(node + ' .pf-title').click(); await d.page.waitForTimeout(400);
      insp = await d.page.locator('.pf-insp[data-pf-insp="t:' + before.id + '"]').count();
      await d.page.keyboard.press('Escape'); await d.page.waitForTimeout(300);
      closed = await d.page.locator('.pf-insp').count();
      await d.page.locator(node + ' .pf-check').click();
    } else { await d.page.locator('[data-rh-toggle="pf-view"] [data-rh-opt="list"]').click(); await d.page.locator('[data-pf-row="' + before.id + '"] .pf-check').click(); }
    await d.page.waitForFunction(n => window.hqWs.flow(document.querySelector('.pf').dataset.pfProject).done === n + 1, before.done, { timeout: 8000 });
    await d.page.waitForTimeout(500);
    const after = await d.page.evaluate(() => ({ pct: document.querySelector('.pf-node.is-root .pf-mono b').textContent, still: !!document.getElementById('hq-flow-root') && !!document.querySelector('#hq-flow-slot .pf') }));
    await d.close();
    check(inline === 1, 'the list row did not open its details');
    check(!onBoard || (insp === 1 && closed === 0), 'details on the board: opened ' + insp + ', left open ' + closed);
    check(after.still && /%$/.test(after.pct), 'the flow was lost when the Workspace reloaded');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A phone opens on the compact list; the board is one tap away and scrolls inside its own frame.
  async phone(browser, base) {
    const d = await project(browser, base, { viewport: { width: 390, height: 844 } });
    const s = await d.page.evaluate(() => ({ view: document.querySelector('.pf').dataset.pfView, rows: document.querySelectorAll('.pf-rows [data-pf-row]').length, wide: document.documentElement.scrollWidth > window.innerWidth + 1 }));
    await d.page.locator('[data-rh-toggle="pf-view"] [data-rh-opt="flow"]').click(); await d.page.waitForTimeout(600);
    const f = await d.page.evaluate(() => { const v = document.querySelector('.pf-view'); return { nodes: document.querySelectorAll('.pf-node').length, inner: v.scrollWidth > v.clientWidth, wide: document.documentElement.scrollWidth > window.innerWidth + 1 }; });
    await shot(d.page, 'phone-flow');
    await d.close();
    check(s.view === 'list' && s.rows > 3 && !s.wide, 'phone list: ' + JSON.stringify(s));
    check(f.nodes > 5 && f.inner && !f.wide, 'phone board: ' + JSON.stringify(f));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Less motion: everything still works, nothing is left invisible. And ?flow=old gives the plain project page back.
  async calm_and_fallback(browser, base) {
    const d = await project(browser, base, { reduce: true });
    await d.page.waitForTimeout(1200);
    const hidden = await d.page.evaluate(() => [...document.querySelectorAll('.pf-node-in, .pf-wire, .pf-dot')].filter(e => +getComputedStyle(e).opacity < 1).length);
    await d.page.evaluate(() => window.hqFlow.set('old')); await d.page.waitForTimeout(400);
    const old = await d.page.evaluate(() => ({ legacy: document.querySelectorAll('.ws-pd-h').length, flow: document.querySelectorAll('#hq-boards-root .pf').length }));
    await d.page.evaluate(() => window.hqFlow.set('new')); await d.page.waitForTimeout(400);
    const back = await d.page.locator('#hq-boards-root .pf').count();
    await d.close();
    check(hidden === 0, hidden + ' parts stayed faded with reduced motion');
    check(old.legacy === 1 && old.flow === 0 && back === 1, 'fallback switch: ' + JSON.stringify(old) + ' back ' + back);
    check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
