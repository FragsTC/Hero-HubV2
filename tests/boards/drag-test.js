// Boards drag and drop (js/boards.js wireDnd), in demo mode with real pointer events.
// Run from the repo root:  node tests/boards/drag-test.js [case,...]   (PORT defaults to 8853; serves HeroHub_v104 itself)
// Every view that moves items (desktop Table, desktop Cards, phone List, phone Cards) is checked for: a grip on each
// item; a drag from the grip moving the item to the spot the line showed (DOM order and the demo store); a click off the
// grip opening the item; the line and drop zone mid-drag; autoscroll at an edge; Escape cancelling; the keyboard move;
// a repaint mid-drag cancelling cleanly; no page errors and no Supabase requests. Screenshots go to tests/boards/shots/.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
const PORT = +(process.env.PORT || 8853);
const SHOTS = path.join(__dirname, 'shots');
function check(c, m) { if (!c) throw new Error(m); }
const ITEM = 'tr[data-bd-item], .bd-kitem[data-bd-sw], .bd-citem[data-bd-sw]';
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };

// Opens Boards in demo mode on Jordan's own board, in the given view ('table' or 'cards').
async function open(browser, base, { viewport = DESK, touch = false, view = 'table', theme = null, shop = false } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch });
  const d = await openDemo(browser, { base, context, wait: 1800 });
  const page = d.page;
  await page.evaluate(() => window.goTo('boards'));
  await page.waitForFunction(() => window.hqBoards && hqBoards.state.loaded && hqBoards.state.current, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  // Demo mode starts from clean storage, so the theme is switched the way the top bar does it.
  if (theme || shop) { await page.evaluate((m) => window.hhSetThemeMode(m), shop ? 'shop' : theme); await page.waitForTimeout(700); }
  const pressed = await page.$('#boards-root [data-bd-view="' + view + '"][aria-pressed="true"]');
  if (!pressed) { await page.click('#boards-root [data-bd-view="' + view + '"]'); await page.waitForTimeout(400); }
  d.context = context;
  d.cdp = touch ? await context.newCDPSession(page) : null;
  d.done = async () => { await context.close(); check(!d.errors.length, 'page errors: ' + d.errors.join(' | ')); check(!supabaseHits(d.requests).length, 'contacted Supabase: ' + supabaseHits(d.requests)[0]); };
  return d;
}
// DOM order: { sectionId: [itemIds] } for the sections on screen.
const domOrder = (page) => page.evaluate((ITEM) => {
  const o = {};
  document.querySelectorAll('#boards-root section[data-bd-group]').forEach(s => { o[s.getAttribute('data-bd-group')] = [...s.querySelectorAll(ITEM)].map(n => n.getAttribute('data-bd-item') || n.getAttribute('data-bd-sw')); });
  return o;
}, ITEM);
// The demo store's order for a section (what hub_board_move wrote).
const storeOrder = (page, gid) => page.evaluate((g) => HQDemo.store.hub_board_items.filter(i => i.group_id === g).sort((a, b) => a.pos - b.pos).map(i => i.id), gid);
const box = (page, sel) => page.$eval(sel, el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
const grip = (id) => '#boards-root [data-bd-drag="' + id + '"]';
const node = (id) => '#boards-root tr[data-bd-item="' + id + '"], #boards-root .bd-kitem[data-bd-sw="' + id + '"], #boards-root .bd-citem[data-bd-sw="' + id + '"]';
const midDrag = (page) => page.evaluate(() => {
  const l = document.querySelector('#boards-root .bd-dd-line'), g = document.querySelector('#boards-root .bd-dghost'), e = document.querySelector('#boards-root .bd-dd-empty');
  const lr = l && !l.hidden ? l.getBoundingClientRect() : null;
  return { ghost: !!g, lifted: !!g && g.classList.contains('is-lifted'), line: lr && { h: lr.height, w: lr.width, y: lr.top + lr.height / 2, bg: getComputedStyle(l).backgroundColor },
    zone: [...document.querySelectorAll('#boards-root .is-dd-zone')].map(z => z.getAttribute('data-bd-group') || z.getAttribute('data-bd-coltab')),
    empty: !!e && !e.hidden && e.innerText.trim(), src: [...document.querySelectorAll('#boards-root .is-dd-src')].map(n => n.getAttribute('data-bd-item') || n.getAttribute('data-bd-sw')),
    srcOpacity: (() => { const s = document.querySelector('#boards-root .is-dd-src'); if (!s) return null; const f = s.querySelector('.bd-bc-face') || s.querySelector('td'); return +getComputedStyle(f).opacity; })() };
});
const leftovers = (page) => page.evaluate(() => document.querySelectorAll('#boards-root .bd-dghost, #boards-root .is-dd-src, #boards-root .is-dd-zone, #boards-root .bd-dd-line:not([hidden]), #boards-root .bd-dd-empty:not([hidden])').length + (document.body.classList.contains('bd-dd-on') ? 100 : 0));

// Pointer input: the mouse, or touch through CDP (real touch events, so pointerType is "touch").
function input(d) {
  const { page, cdp } = d;
  if (!cdp) return {
    down: async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); },
    move: async (x, y, steps = 8) => page.mouse.move(x, y, { steps }),
    up: async () => page.mouse.up()
  };
  let at = null;
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  return {
    down: async (x, y) => { at = { x, y }; await send('touchStart', [{ x, y, id: 1 }]); },
    move: async (x, y, steps = 8) => { const f = at; for (let i = 1; i <= steps; i++) { await send('touchMove', [{ x: f.x + (x - f.x) * i / steps, y: f.y + (y - f.y) * i / steps, id: 1 }]); } at = { x, y }; },
    up: async () => send('touchEnd', [])
  };
}
// The first section on screen with at least n items, and its ids.
async function sectionWith(page, n) {
  const o = await domOrder(page);
  const gid = Object.keys(o).find(g => o[g].length >= n);
  check(gid, 'no section with ' + n + ' items ' + JSON.stringify(o));
  return { gid, ids: o[gid], all: o };
}

// ---- the checks every view runs ----
async function checkGrips(page, touch) {
  const g = await page.evaluate((ITEM) => [...document.querySelectorAll('#boards-root ' + ITEM)].map(n => {
    const h = n.querySelector('[data-bd-drag]'); if (!h) return null;
    const r = h.getBoundingClientRect(), cs = getComputedStyle(h);
    return { h: r.height, ta: cs.touchAction, cur: cs.cursor, label: h.getAttribute('aria-label'), tag: h.tagName };
  }), ITEM);
  check(g.length >= 3 && g.every(Boolean), 'an item has no grip ' + JSON.stringify(g));
  check(g.every(x => x.ta === 'none' && x.cur === 'grab' && /^Move /.test(x.label) && x.tag === 'BUTTON'), 'grip style ' + JSON.stringify(g[0]));
  if (touch) check(g.every(x => x.h >= 44), 'grip under 44px on touch ' + JSON.stringify(g.map(x => x.h)));
  check(!(await page.$('#boards-root [draggable="true"]')), 'native draggable left over');
}
// Drags `id` to land just before `beforeId` (or into `endGid` when beforeId is null), checks the line, zone and ghost
// mid-drag (and screenshots it), then checks the DOM and the store.
// Scrolls so the item (and the spot it's going to) are on screen before a drag.
async function inView(page, a, b) {
  await page.evaluate(([a, b]) => {
    const q = (s) => s && document.querySelector(s), x = q(a), y = q(b) || x; if (!x) return;
    const top = Math.min(x.getBoundingClientRect().top, y.getBoundingClientRect().top), bot = Math.max(x.getBoundingClientRect().bottom, y.getBoundingClientRect().bottom);
    window.scrollBy(0, (top + bot) / 2 - innerHeight / 2);
  }, [a, b]);
  await page.waitForTimeout(150);
}
async function dragTo(d, id, beforeId, gid, shot) {
  const { page } = d, inp = input(d);
  await inView(page, node(id), beforeId ? node(beforeId) : '#boards-root section[data-bd-group="' + gid + '"]');
  const h = await box(page, grip(id));
  await inp.down(h.cx, h.cy);
  let t;
  if (beforeId) { const b = await box(page, node(beforeId)); t = { x: b.x + Math.min(60, b.w / 3), y: b.y + b.h * 0.25 }; }
  else { const s = await box(page, '#boards-root section[data-bd-group="' + gid + '"]'); t = { x: s.x + Math.min(80, s.w / 3), y: s.y + s.h - 24 }; }
  await inp.move(h.cx + 8, h.cy + 8, 2);
  await inp.move(t.x, t.y, 10);
  await page.waitForTimeout(250);
  const m = await midDrag(page);
  check(m.ghost && m.src.length === 1 && m.src[0] === id, 'mid-drag ghost/source ' + JSON.stringify(m));
  check(m.srcOpacity !== null && m.srcOpacity <= 0.4, 'source not faded ' + m.srcOpacity);
  check(m.zone.length === 1 && m.zone[0] === gid, 'zone ' + JSON.stringify(m.zone) + ' want ' + gid);
  check(m.line && m.line.h === 3 && m.line.w > 40, 'line ' + JSON.stringify(m.line));
  check(/rgb\(0, 116, 186\)/.test(m.line.bg), 'line colour ' + m.line.bg);
  if (beforeId) { const b = await box(page, node(beforeId)); check(Math.abs(m.line.y - b.y) <= 10, 'line not at the drop spot ' + m.line.y + ' vs ' + b.y); }
  if (shot) await page.screenshot({ path: path.join(SHOTS, shot) });
  await inp.up();
  await page.waitForTimeout(500);
  const o = await domOrder(page), so = await storeOrder(page, gid);
  const want = beforeId ? so.indexOf(beforeId) - 1 : so.length - 1;
  check(so.indexOf(id) === want && so.indexOf(id) >= 0, 'store order ' + JSON.stringify(so) + ' moved ' + id + ' before ' + beforeId);
  if (o[gid]) { const di = o[gid].indexOf(id); check(di >= 0 && (beforeId ? o[gid][di + 1] === beforeId : di === o[gid].length - 1), 'DOM order ' + JSON.stringify(o[gid])); }
  check(!(await leftovers(page)), 'drag leftovers');
  check(!(await page.$('#bd-panel:not([hidden])')), 'a drop opened the panel');
}
async function clickOpens(d, id) {
  const { page } = d;
  await inView(page, node(id));
  const target = (await page.$('#boards-root [data-bd-card="' + id + '"]')) ? '#boards-root [data-bd-card="' + id + '"]' : '#boards-root tr[data-bd-item="' + id + '"] [data-bd-open]';
  const before = JSON.stringify(await domOrder(page));
  if (d.cdp) await page.tap(target); else await page.click(target);
  await page.waitForSelector('#bd-panel:not([hidden])', { timeout: 3000 });
  check(!(await page.$('#boards-root .bd-dghost')), 'a click started a drag');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check(JSON.stringify(await domOrder(page)) === before, 'a click moved something');
}
async function escapeCancels(d, id, toId) {
  const { page } = d, inp = input(d);
  await inView(page, node(id), node(toId));
  const before = JSON.stringify(await page.evaluate(() => HQDemo.store.hub_board_items.map(i => [i.id, i.group_id, i.pos])));
  const h = await box(page, grip(id)), b = await box(page, node(toId));
  await inp.down(h.cx, h.cy); await inp.move(b.x + 40, b.y + b.h * 0.3, 8); await page.waitForTimeout(150);
  check((await midDrag(page)).ghost, 'no drag to cancel');
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  await inp.up(); await page.waitForTimeout(300);
  check(!(await leftovers(page)), 'Escape left drag bits');
  check(JSON.stringify(await page.evaluate(() => HQDemo.store.hub_board_items.map(i => [i.id, i.group_id, i.pos]))) === before, 'Escape still moved it');
  // Dropping on no target (outside any section) cancels too.
  await inp.down(h.cx, h.cy); await inp.move(h.cx + 20, 12, 8); await page.waitForTimeout(150);
  check((await midDrag(page)).zone.length === 0, 'a zone lit up outside the board');
  await inp.up(); await page.waitForTimeout(400);
  check(!(await leftovers(page)), 'no-target drop left drag bits');
  check(JSON.stringify(await page.evaluate(() => HQDemo.store.hub_board_items.map(i => [i.id, i.group_id, i.pos]))) === before, 'a drop on nothing moved it');
}
// Holds the pointer at an edge and checks the scroller moves; `get` reads the scroll position.
async function autoscroll(d, id, at, get, what) {
  const { page } = d, inp = input(d);
  const h = await box(page, grip(id));
  const s0 = await page.evaluate(get);
  await inp.down(h.cx, h.cy); await inp.move(h.cx + 30, h.cy + 30, 4); await inp.move(at.x, at.y, 6);
  await page.waitForTimeout(900);
  const m = await midDrag(page);
  const s1 = await page.evaluate(get);
  await page.keyboard.press('Escape'); await inp.up(); await page.waitForTimeout(400);
  check(s1 > s0 + 40, what + ' did not autoscroll: ' + s0 + ' -> ' + s1);
  check(m.ghost, 'ghost lost while scrolling');
  check(!(await leftovers(page)), 'autoscroll leftovers');
}
async function keyboardMove(d, id, keys, gid, wantBefore) {
  const { page } = d;
  await page.focus(grip(id));
  await page.keyboard.press('Space'); await page.waitForTimeout(150);
  const m0 = await midDrag(page);
  check(m0.src[0] === id && !m0.ghost, 'keyboard pick-up ' + JSON.stringify(m0));
  for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(80); }
  const live = await page.$eval('#bd-dd-live', e => e.textContent);
  check(/position \d+ of \d+/.test(live), 'no announcement: ' + live);
  const m1 = await midDrag(page);
  check(m1.zone.length === 1, 'keyboard zone ' + JSON.stringify(m1.zone));
  await page.keyboard.press('Space'); await page.waitForTimeout(500);
  const so = await storeOrder(page, gid);
  check(wantBefore ? so[so.indexOf(id) + 1] === wantBefore : so[so.length - 1] === id, 'keyboard move store ' + JSON.stringify(so) + ' ' + id + ' before ' + wantBefore);
  check(!(await leftovers(page)), 'keyboard leftovers');
  check(await page.evaluate((id) => document.activeElement && document.activeElement.getAttribute('data-bd-drag') === id, id), 'focus not back on the grip');
  check(/moved to/.test(await page.$eval('#bd-dd-live', e => e.textContent)), 'drop not announced');
  // Escape cancels a keyboard move.
  const before = await storeOrder(page, gid);
  await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check(JSON.stringify(await storeOrder(page, gid)) === JSON.stringify(before) && !(await leftovers(page)), 'keyboard Escape did not cancel');
}
// Empties a section through the demo's hub_board_move (all its items to another section), reloads, then drags an item
// into it: the dashed Drop Here area and the line show, and the item lands there.
async function emptyDrop(d, shot) {
  const { page } = d;
  const target = await page.evaluate(async () => {
    const S = hqBoards.state, gs = S.groups.filter(g => g.kind === 'normal' && document.querySelector('#boards-root section[data-bd-group="' + g.id + '"], #boards-root [data-bd-coltab="' + g.id + '"]'));
    const cnt = (g) => S.items.filter(i => i.group_id === g.id).length;
    const g = gs.slice().sort((a, b) => cnt(a) - cnt(b))[0], to = gs.find(x => x !== g);
    for (const it of S.items.filter(i => i.group_id === g.id)) await HubDB.client.rpc('hub_board_move', { p_item: it.id, p_group: to.id, p_pos: 999 + Math.random() });
    await hqBoards.load();
    return g.id;
  });
  await page.waitForTimeout(500);
  const tab = await page.$('#boards-root [data-bd-coltab="' + target + '"]');
  if (tab && !(await page.$('#boards-root section[data-bd-group="' + target + '"]'))) { await tab.tap(); await page.waitForTimeout(400); }
  const sec = '#boards-root section[data-bd-group="' + target + '"]';
  // The item nearest the empty section (so both fit on screen).
  const ph0 = (await page.$(sec + ' .bd-kempty-st')) ? sec + ' .bd-kempty-st' : sec + ' .bd-empty-row';
  const id = await page.evaluate(([ITEM, ph, t]) => {
    const p = document.querySelector(ph).getBoundingClientRect(); let best = null, bd = 1e9;
    document.querySelectorAll('#boards-root ' + ITEM).forEach(n => { if (n.closest('section[data-bd-group]').getAttribute('data-bd-group') === t) return; const r = n.getBoundingClientRect(), dd = Math.hypot(r.left - p.left, r.top - p.top); if (dd < bd) { bd = dd; best = n.getAttribute('data-bd-item') || n.getAttribute('data-bd-sw'); } });
    return best;
  }, [ITEM, ph0, target]);
  check(id, 'no item to drag into the empty section');
  const ph = (await page.$(sec + ' .bd-kempty-st')) ? sec + ' .bd-kempty-st' : sec + ' .bd-empty-row';
  await inView(page, node(id), ph);
  const inp = input(d), h = await box(page, grip(id)), e = await box(page, ph);
  await inp.down(h.cx, h.cy); await inp.move(e.x + Math.min(80, e.w / 2), e.cy, 12); await page.waitForTimeout(250);
  const m = await midDrag(page);
  check(m.empty === 'Drop Here' && m.line && m.line.h === 3 && m.zone[0] === target, 'empty section ' + JSON.stringify(m));
  if (shot) await page.screenshot({ path: path.join(SHOTS, shot) });
  await inp.up(); await page.waitForTimeout(500);
  check(JSON.stringify(await storeOrder(page, target)) === JSON.stringify([id]), 'drop into the empty section');
  check(!(await leftovers(page)), 'empty drop leftovers');
}
// A repaint that swaps the board's DOM mid-drag cancels cleanly (nothing moves, nothing left over, no errors).
async function repaintCancels(d, id, toId) {
  const { page } = d, inp = input(d);
  await inView(page, node(id), node(toId));
  const before = JSON.stringify(await page.evaluate(() => HQDemo.store.hub_board_items.map(i => [i.id, i.group_id, i.pos])));
  const h = await box(page, grip(id)), b = await box(page, node(toId));
  await inp.down(h.cx, h.cy); await inp.move(b.x + 40, b.y + b.h * 0.3, 8); await page.waitForTimeout(150);
  await page.evaluate(() => { const r = document.getElementById('boards-root'); r.innerHTML = r.innerHTML.replace(/\bis-dd-src\b/g, ''); });
  await page.waitForTimeout(300);
  await inp.move(b.x + 40, b.y + b.h * 0.6, 3); await inp.up(); await page.waitForTimeout(400);
  check(!(await page.evaluate(() => document.body.classList.contains('bd-dd-on'))), 'drag still on after a repaint');
  check(!(await page.$('#boards-root .bd-dghost')), 'ghost left after a repaint');
  check(JSON.stringify(await page.evaluate(() => HQDemo.store.hub_board_items.map(i => [i.id, i.group_id, i.pos]))) === before, 'moved after a repaint');
  await page.evaluate(() => hqBoards.render()); await page.waitForTimeout(300);
}

const CASES = {
  async desktop_table(browser, base) {
    const d = await open(browser, base, { viewport: DESK, view: 'table' });
    const { page } = d;
    check(await page.$('#boards-root .bd-board'), 'not the table');
    await checkGrips(page, false);
    const s = await sectionWith(page, 3), gids = Object.keys(s.all), other = gids.find(g => g !== s.gid && s.all[g].length >= 1);
    // Within a section: the first item to before the third.
    await dragTo(d, s.ids[0], s.ids[2], s.gid, 'drag-desktop-table.png');
    // Across sections: to before the first item of another section; Undo snackbar offered.
    const o = await domOrder(page);
    await dragTo(d, o[s.gid][0], o[other][0], other);
    check(/Moved to/.test(await page.evaluate(() => document.body.innerText)), 'no Moved to snackbar');
    await emptyDrop(d, 'drag-desktop-table-empty.png');
    await clickOpens(d, (await domOrder(page))[s.gid][0]);
    const o2 = await domOrder(page);
    await escapeCancels(d, o2[s.gid][0], o2[s.gid][1]);
    await repaintCancels(d, o2[s.gid][0], o2[s.gid][1]);
    // Keyboard: two down within the section.
    const k3 = await sectionWith(page, 3);
    await keyboardMove(d, k3.ids[0], ['ArrowDown', 'ArrowDown'], k3.gid, k3.ids[3] || null);
    // At the end of a section, ArrowDown carries on into the next one.
    const gs = Object.keys(await domOrder(page)), k4 = await domOrder(page), last = gs.find((g, i) => i < gs.length - 1 && k4[g].length >= 1), nx = gs[gs.indexOf(last) + 1];
    const lid = k4[last][k4[last].length - 1];
    await keyboardMove(d, lid, ['ArrowDown'], nx, k4[nx][0] || null);
    // Autoscroll: the page scrolls down with the pointer held at the bottom edge.
    await page.evaluate(() => window.scrollTo(0, 0));
    await autoscroll(d, (await domOrder(page))[s.gid][0], { x: 900, y: DESK.height - 4 }, () => (document.scrollingElement || document.documentElement).scrollTop, 'page');
    await d.done();
  },
  async desktop_cards(browser, base) {
    const d = await open(browser, base, { viewport: DESK, view: 'cards' });
    const { page } = d;
    check(await page.$('#boards-root .bd-kanban:not(.is-one)'), 'not the columns');
    await checkGrips(page, false);
    const s = await sectionWith(page, 3), gids = Object.keys(s.all), other = gids.find(g => g !== s.gid && s.all[g].length >= 1);
    await dragTo(d, s.ids[0], s.ids[2], s.gid, 'drag-desktop-cards.png');
    const o = await domOrder(page);
    await dragTo(d, o[s.gid][0], o[other][0], other);
    await emptyDrop(d, 'drag-desktop-cards-empty.png');
    const s2 = await sectionWith(page, 2);
    await clickOpens(d, s2.ids[0]);
    await escapeCancels(d, s2.ids[0], s2.ids[1]);
    await repaintCancels(d, s2.ids[0], s2.ids[1]);
    // Keyboard: Right moves to the next column (same index), then Space drops.
    const o3 = await domOrder(page), cols = Object.keys(o3), ci = cols.indexOf(s2.gid), next = cols[ci + 1] || cols[ci - 1];
    const k = o3[s2.gid][0], want = o3[next][0] || null;
    await keyboardMove(d, k, [cols[ci + 1] ? 'ArrowRight' : 'ArrowLeft'], next, want);
    await d.done();
    // The columns scroll sideways at their right edge (Duo unfolded width, where they overflow).
    const d2 = await open(browser, base, { viewport: { width: 1000, height: 703 }, view: 'cards' });
    const can = await d2.page.$eval('#boards-root .bd-kanban', k => k.scrollWidth > k.clientWidth + 20);
    check(can, 'columns do not overflow at 1000px');
    const kb = await box(d2.page, '#boards-root .bd-kanban'), first = (await sectionWith(d2.page, 1)).ids[0];
    await autoscroll(d2, first, { x: kb.x + kb.w - 6, y: kb.y + 120 }, () => document.querySelector('#boards-root .bd-kanban').scrollLeft, 'columns');
    await d2.done();
  },
  async phone_list(browser, base) {
    const d = await open(browser, base, { viewport: PHONE, touch: true, view: 'table' });
    const { page } = d;
    check(await page.$('#boards-root .bd-cards'), 'not the phone list');
    await checkGrips(page, true);
    const s = await sectionWith(page, 3), gids = Object.keys(s.all), other = gids.find(g => g !== s.gid && s.all[g].length >= 1);
    await dragTo(d, s.ids[0], s.ids[2], s.gid, 'drag-phone-list.png');
    const o = await domOrder(page);
    await dragTo(d, o[s.gid][0], o[other][0], other);
    await emptyDrop(d, 'drag-phone-list-empty.png');
    const o2 = await domOrder(page);
    await clickOpens(d, o2[s.gid][0]);
    await escapeCancels(d, o2[s.gid][0], o2[s.gid][1]);
    await repaintCancels(d, o2[s.gid][0], o2[s.gid][1]);
    const k3 = await sectionWith(page, 3);
    await keyboardMove(d, k3.ids[0], ['ArrowDown'], k3.gid, k3.ids[2]);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
    await autoscroll(d, (await domOrder(page))[s.gid][0], { x: 200, y: PHONE.height - 6 }, () => (document.scrollingElement || document.documentElement).scrollTop, 'page');
    await d.done();
  },
  async phone_cards(browser, base) {
    const d = await open(browser, base, { viewport: PHONE, touch: true, view: 'cards' });
    const { page } = d;
    check(await page.$('#boards-root .bd-kanban.is-one'), 'not the one-column cards');
    await checkGrips(page, true);
    let s = await sectionWith(page, 1);
    // Pick a section with 3 cards through its tab.
    const tabs = await page.$$eval('#boards-root [data-bd-coltab]', els => els.map(e => [e.getAttribute('data-bd-coltab'), +e.querySelector('.bd-kseg-n').firstChild.textContent]));
    const big = tabs.find(t => t[1] >= 3);
    check(big, 'no section with 3 cards ' + JSON.stringify(tabs));
    if (big[0] !== s.gid) { await page.tap('#boards-root [data-bd-coltab="' + big[0] + '"]'); await page.waitForTimeout(400); }
    s = await sectionWith(page, 3);
    await dragTo(d, s.ids[0], s.ids[2], s.gid, 'drag-phone-cards.png');
    // Across sections: drop on another section's tab sends it to the end of that section.
    const other = tabs.find(t => t[0] !== s.gid)[0], id = (await domOrder(page))[s.gid][0], inp = input(d);
    const h = await box(page, grip(id)), tb = await box(page, '#boards-root [data-bd-coltab="' + other + '"]');
    await inp.down(h.cx, h.cy); await inp.move(tb.cx, tb.cy, 12); await page.waitForTimeout(250);
    const m = await midDrag(page);
    check(m.zone[0] === other, 'tab not lit ' + JSON.stringify(m));
    await inp.up(); await page.waitForTimeout(500);
    const so = await storeOrder(page, other);
    check(so[so.length - 1] === id, 'tab drop ' + JSON.stringify(so));
    const o2 = await domOrder(page);
    await clickOpens(d, o2[s.gid][0]);
    await escapeCancels(d, o2[s.gid][0], o2[s.gid][1]);
    await repaintCancels(d, o2[s.gid][0], o2[s.gid][1]);
    const o3 = await domOrder(page);
    await keyboardMove(d, o3[s.gid][1], ['ArrowUp'], s.gid, o3[s.gid][0]);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
    const canScroll = await page.evaluate(() => (document.scrollingElement || document.documentElement).scrollHeight > innerHeight + 80);
    if (canScroll) await autoscroll(d, (await domOrder(page))[s.gid][0], { x: 200, y: PHONE.height - 6 }, () => (document.scrollingElement || document.documentElement).scrollTop, 'page');
    else console.log('  (phone cards page too short to scroll; autoscroll covered by phone_list)');
    await d.done();
  },
  // Themes and the other viewports: the grip, line and zone show, and nothing breaks; screenshots for review.
  async themes_and_viewports(browser, base) {
    const runs = [
      { name: 'dark-desktop-table', viewport: DESK, view: 'table', theme: 'dark' },
      { name: 'shop-desktop-cards', viewport: DESK, view: 'cards', theme: 'dark', shop: true },
      { name: 'dark-phone-list', viewport: PHONE, touch: true, view: 'table', theme: 'dark' },
      { name: 'duo-folded-cards', viewport: { width: 453, height: 667 }, touch: true, view: 'cards' },
      { name: 'duo-unfolded-table', viewport: { width: 1000, height: 703 }, touch: true, view: 'table', inset: 84 },
      { name: 'ipad-cards', viewport: { width: 820, height: 1180 }, touch: true, view: 'cards' },
      { name: 'ipad-table', viewport: { width: 820, height: 1180 }, touch: true, view: 'table' }
    ];
    for (const r of runs) {
      const d = await open(browser, base, r);
      const { page } = d;
      let dock0 = null;
      if (r.inset) {
        dock0 = await page.evaluate(() => { const n = document.querySelector('.m3-nav'); return n ? JSON.stringify(n.getBoundingClientRect()) : ''; });
        const cdp = d.cdp || await d.context.newCDPSession(page);
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: r.inset, bottom: 0, left: 0 } });
        await page.evaluate(() => dispatchEvent(new Event('resize'))); await page.waitForTimeout(400);
        dock0 = await page.evaluate(() => { const n = document.querySelector('.m3-nav'); return n ? JSON.stringify(n.getBoundingClientRect()) : ''; });
      }
      if (r.shop) check(await page.evaluate(() => document.documentElement.getAttribute('data-skin') === 'shop'), 'shop skin not on');
      await checkGrips(page, !!r.touch);
      const s = await sectionWith(page, 2), inp = input(d);
      if (r.theme) check(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', r.name + ' not dark');
      await inView(page, node(s.ids[0]), node(s.ids[1]));
      const h = await box(page, grip(s.ids[0])), b = await box(page, node(s.ids[1]));
      await inp.down(h.cx, h.cy); await inp.move(b.x + 40, b.y + b.h * 0.75, 10); await page.waitForTimeout(250);
      const m = await midDrag(page);
      check(m.ghost && m.line && m.line.h === 3 && m.zone[0] === s.gid, r.name + ' mid-drag ' + JSON.stringify(m));
      if (r.theme === 'dark') check(!/rgb\(0, 116, 186\)/.test(m.line.bg), r.name + ' dark line should use m-primary-text ' + m.line.bg);
      if (r.inset) check(await page.evaluate(() => { const n = document.querySelector('.m3-nav'); return n ? JSON.stringify(n.getBoundingClientRect()) : ''; }) === dock0, 'the side dock moved during a drag');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), r.name + ' sideways page scroll mid-drag');
      await page.screenshot({ path: path.join(SHOTS, 'drag-' + r.name + '.png') });
      await page.keyboard.press('Escape'); await inp.up(); await page.waitForTimeout(400);
      check(!(await leftovers(page)), r.name + ' leftovers');
      await d.done();
    }
  },
  // prefers-reduced-motion: no lift, the drop still works.
  async reduced_motion(browser, base) {
    const d = await open(browser, base, { viewport: DESK, view: 'cards' });
    await d.page.emulateMedia({ reducedMotion: 'reduce' });
    const s = await sectionWith(d.page, 3);
    await inView(d.page, node(s.ids[0]), node(s.ids[2]));
    const inp = input(d), h = await box(d.page, grip(s.ids[0])), b = await box(d.page, node(s.ids[2]));
    await inp.down(h.cx, h.cy); await inp.move(b.x + 40, b.y + b.h * 0.25, 8); await d.page.waitForTimeout(300);
    check(!(await midDrag(d.page)).lifted, 'lifted with reduced motion');
    await inp.up(); await d.page.waitForTimeout(200);
    const so = await storeOrder(d.page, s.gid);
    check(so[so.indexOf(s.ids[2]) - 1] === s.ids[0], 'reduced-motion drop ' + JSON.stringify(so));
    check(!(await leftovers(d.page)), 'reduced-motion leftovers');
    await d.done();
  }
};

if (require.main === module) (async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT), browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    if (!CASES[n]) { console.log('FAIL ' + n + ': unknown case'); failed++; continue; }
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); failed++; }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
