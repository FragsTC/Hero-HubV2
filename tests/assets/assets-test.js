// The React Equipment page (HeroHub_v104/src/assets), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/assets/assets-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8877);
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
const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: opts.mobile ? 2 : 1 });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new Equipment page|React shell did not start|Hero HQ demo: blocked|Hero HQ: equipment/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  if (!opts.stay) {
    await page.evaluate(() => window.goTo('assets'));
    await page.waitForFunction(() => document.querySelector('#hq-assets-root [data-rx-row], #hq-assets-root .rx-empty, #fd-tl-list *'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const ROWS = '#hq-assets-root [data-rx-row]';
// Looks for blur or a looping animation anywhere on the page or its sheets, and for pill-shaped controls.
const calm = p => p.evaluate(() => ({
  blur: [...document.querySelectorAll('#hq-assets-root *, .rx-layer *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
  looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-assets-root, .rx-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
  pills: [...document.querySelectorAll('#hq-assets-root button, #hq-assets-root .rx-st, .rx-layer button')].filter(e => parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14 && e.offsetHeight < 48 && e.offsetHeight > 0).map(e => e.className).slice(0, 5)
}));
// The last saved asset event for a tag, read the way the page reads it (HubDB.getMap, which the outbox overlays).
const lastEvent = (p, tag) => p.evaluate(async t => {
  const map = await window.HubDB.getMap('hub_asset_events');
  return Object.values(map).filter(e => String(e.tag || '').toUpperCase() === t).sort((a, b) => (a.ts || 0) - (b.ts || 0)).pop() || null;
}, tag);
const dialog = (p, name) => p.waitForSelector('[data-rx-dialog="' + name + '"]', { timeout: 5000 });
const gone = p => p.waitForFunction(() => !document.querySelector('.rx-layer [data-rx-dialog]'), null, { timeout: 5000 });

const CASES = {
  // A manager gets the React page; the old panels are hidden; tools, tabs and counts show; nothing blurs or loops.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rassets'),
      legacyShown: [...document.querySelectorAll('#assets .tool-body > :not(#hq-assets-root)')].filter(e => e.offsetParent !== null).map(e => e.id || e.className),
      rows: document.querySelectorAll('#hq-assets-root [data-rx-row]').length,
      tabs: [...document.querySelectorAll('#hq-assets-root [data-rx-tab]')].map(e => e.getAttribute('data-rx-tab')).join(','),
      sum: (document.querySelector('#hq-assets-root .rx-sum') || {}).innerText || ''
    }));
    const c = await calm(p);
    await shot(p, 'manager-desktop');
    for (const t of ['requests', 'supplies', 'maintenance', 'log']) {
      await p.click('[data-rx-tab="' + t + '"]'); await p.waitForTimeout(500);
      await shot(p, 'manager-' + t);
    }
    const c2 = await calm(p);
    await d.close();
    check(s.on && !s.legacyShown.length, 'legacy page still shows: ' + JSON.stringify(s));
    check(s.rows >= 8, 'too few tool rows: ' + s.rows);
    check(s.tabs === 'all,mine,requests,supplies,maintenance,log,rules', 'tabs: ' + s.tabs);
    check(/tools/.test(s.sum), 'summary: ' + s.sum);
    check(!c.blur && !c.looping && !c.pills.length && !c2.blur && !c2.looping && !c2.pills.length, 'calm: ' + JSON.stringify([c, c2]));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Check an available tool out from its row, then return it; both save through the outbox and the row follows.
  async check_out_and_return(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-status="Available"]'); await p.waitForTimeout(500);
    const row = p.locator(ROWS).first();
    const tag = await row.getAttribute('data-rx-row');
    await row.locator('[data-rx-verb]').click();
    await dialog(p, 'tool');
    check(await p.getAttribute('[data-rx-dialog="tool"]', 'data-rx-mode') === 'out', 'sheet should open on Check out');
    await shot(p, 'sheet-check-out');
    await p.click('.rx-layer [data-rx-go]');
    await gone(p); await p.waitForTimeout(500);
    const out = await lastEvent(p, tag);
    await p.click('[data-rx-status="all"]');
    await p.fill('[data-rx-q]', tag); await p.waitForTimeout(300);
    const st = await p.locator('[data-rx-row="' + tag + '"] .rx-st').innerText();
    await p.click('[data-rx-row="' + tag + '"] [data-rx-verb]');
    await dialog(p, 'tool');
    const mode = await p.getAttribute('[data-rx-dialog="tool"]', 'data-rx-mode');
    await shot(p, 'sheet-return');
    await p.click('.rx-layer [data-rx-go]');
    await gone(p); await p.waitForTimeout(500);
    const back = await lastEvent(p, tag);
    const st2 = await p.locator('[data-rx-row="' + tag + '"] .rx-st').innerText();
    await d.close();
    check(out && out.type === 'Check Out' && out.status === 'Checked Out', 'check out not saved: ' + JSON.stringify(out));
    check(/Checked out/i.test(st), 'row after check out: ' + st);
    check(mode === 'return', 'second open should be Return: ' + mode);
    check(back && back.type === 'Check In' && back.status === 'Available', 'return not saved: ' + JSON.stringify(back));
    check(/Available/i.test(st2), 'row after return: ' + st2);
    check(!d.errors.length, d.errors.join(' | '));
  },

  // A returned tool flagged Damaged needs a photo or note and comes back as Needs Repair.
  async return_damaged(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-status="Checked Out"]'); await p.waitForTimeout(500);
    const row = p.locator(ROWS).first(), tag = await row.getAttribute('data-rx-row');
    await row.locator('[data-rx-verb]').click();
    await dialog(p, 'tool');
    await p.locator('.rx-layer [data-rx-seg="cond"] button', { hasText: /^Repair$/ }).click();
    await p.fill('.rx-layer [data-rx-note]', 'Cracked wand');
    await p.click('.rx-layer [data-rx-go]');
    await gone(p); await p.waitForTimeout(500);
    const e = await lastEvent(p, tag);
    await d.close();
    check(e && e.type === 'Check In' && e.status === 'Needs Repair' && /Cracked wand/.test(e.notes || ''), 'damaged return: ' + JSON.stringify(e));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // A manager adds a tool; the next tag for its line is filled in, it saves, and its label sheet opens.
  async add_tool(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-add]');
    await dialog(p, 'add');
    await p.locator('.rx-layer [data-rx-seg="usedfor"] button').first().click();
    const tag = await p.locator('.rx-layer [data-rx-dialog="add"] input.rx-mono').inputValue();
    await p.locator('.rx-layer [data-rx-dialog="add"] input.rx-input').first().fill('Test squeegee 18 in');
    await shot(p, 'sheet-add');
    await p.click('.rx-layer [data-rx-ok]');
    await dialog(p, 'labels'); await p.waitForTimeout(800);
    await shot(p, 'sheet-labels');
    const s = await p.evaluate(t => ({ inv: !!window.assetBuildInventory()[t], imgs: document.querySelectorAll('.rx-layer .rx-label').length }), tag);
    await d.close();
    check(/^[A-Z]+-\d+$/.test(tag), 'no next tag: ' + tag);
    check(s.inv && s.imgs === 1, 'add: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Tags (QA Dec 18): only letters, numbers and dashes go in; spaces turn into dashes, emoji and symbols drop out.
  async tag_chars(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-add]');
    await dialog(p, 'add');
    const tagBox = p.locator('.rx-layer [data-rx-dialog="add"] [data-rx-tag]');
    await tagBox.fill('');
    await tagBox.pressSequentially('sq 9 \u{1F9FD}"x;');
    const tag = await tagBox.inputValue();
    await d.close();
    check(tag === 'SQ-9-X', 'tag typed as: ' + tag);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The manager tool sheet: edit, put on a truck and log maintenance all save.
  async manager_actions(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-status="Available"]'); await p.waitForTimeout(500);
    const tag = await p.locator(ROWS).first().getAttribute('data-rx-row');
    await p.click('[data-rx-row="' + tag + '"]');
    await dialog(p, 'tool');
    if (await p.getAttribute('[data-rx-dialog="tool"]', 'data-rx-mode') !== 'info') await p.click('.rx-layer [data-rx-back]');
    await p.waitForTimeout(300);
    await shot(p, 'sheet-tool-info');
    await p.click('.rx-layer [data-rx-act="truck"]');
    await dialog(p, 'truck');
    await p.locator('.rx-layer [data-rx-truck]').first().click();
    const truck = await p.locator('.rx-layer [data-rx-truck]').first().getAttribute('data-rx-truck');
    await shot(p, 'sheet-truck');
    await p.click('.rx-layer [data-rx-ok]'); await gone(p); await p.waitForTimeout(400);
    const t = await lastEvent(p, tag);
    await p.click('[data-rx-tab="maintenance"]'); await p.waitForTimeout(300);
    await p.click('[data-rx-log-maint]');
    await dialog(p, 'maint');
    await p.selectOption('.rx-layer [data-rx-dialog="maint"] select', tag);
    await p.locator('.rx-layer [data-rx-dialog="maint"] input.rx-input').first().fill('New O-rings');
    await p.click('.rx-layer [data-rx-ok]'); await gone(p); await p.waitForTimeout(400);
    const m = await lastEvent(p, tag);
    await d.close();
    check(t && t.type === 'Assign Truck' && t.truck === truck, 'truck: ' + JSON.stringify(t));
    check(m && m.type === 'Maintenance' && /O-rings/.test(m.notes + ' ' + (m.work || '')), 'maintenance: ' + JSON.stringify(m));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // A scanned sticker (#asset=TAG) opens that tool's sheet; an unknown tag says so and offers a search.
  async qr_deep_link(browser, base) {
    const d = await open(browser, base + '?demo#asset=WC-6', { stay: true }), p = d.page;
    await dialog(p, 'tool');
    const s = await p.evaluate(() => ({ tag: document.querySelector('[data-rx-dialog="tool"]').getAttribute('data-rx-tool'), screen: (document.querySelector('.screen.active') || {}).id, hash: location.hash }));
    await shot(p, 'deep-link');
    await p.goto(base + '?demo#asset=ZZ-999');
    await p.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 });
    await dialog(p, 'missing');
    await p.locator('.rx-layer').getByRole('button', { name: 'Search tools' }).click();
    await p.waitForTimeout(400);
    const q = await p.inputValue('[data-rx-q]');
    await d.close();
    check(s.tag === 'WC-6' && s.screen === 'assets' && !/asset=/.test(s.hash), 'deep link: ' + JSON.stringify(s));
    check(q === 'ZZ-999', 'search after missing tag: ' + q);
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Old entry points lead to the React sheets: the command palette tab names, labels, supplies, maintenance, requests.
  async legacy_entry_points(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const seen = {};
    const tryIt = async (name, js, want) => {
      await p.evaluate(js); await p.waitForTimeout(500);
      seen[name] = await p.evaluate(w => !!document.querySelector('[data-rx-dialog="' + w + '"]'), want);
      await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    };
    await tryIt('check-out', () => window.assetTab('check-out'), 'find');
    await tryIt('labels', () => window.HHLabels.openBatch(), 'batch');
    await tryIt('supply', () => window.hqSupplyEdit(), 'supply');
    await tryIt('maint', () => window.assetLogMaintenanceFor('WC-6'), 'maint');
    await tryIt('request', () => window.hqEquipRequest(), 'requestForm');
    await tryIt('qr', () => window.assetShowQr('WC-6'), 'labels');
    await tryIt('fdTools', () => window.fdToolsOpen('WC-6', 'info'), 'tool');
    await p.evaluate(() => window.assetTab('consumables')); await p.waitForTimeout(400);
    const tab = await p.evaluate(() => (document.querySelector('[data-rx-tab][aria-selected="true"]') || {}).getAttribute && document.querySelector('[data-rx-tab][aria-selected="true"]').getAttribute('data-rx-tab'));
    await d.close();
    check(Object.values(seen).every(Boolean), 'entry points: ' + JSON.stringify(seen));
    check(tab === 'supplies', 'assetTab(consumables) went to ' + tab);
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Supplies: tapping minus lowers the count at once and saves after a pause.
  async supplies_step(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-tab="supplies"]'); await p.waitForTimeout(400);
    await p.click('[data-rx-seg="view"] button:has-text("Cards")'); await p.waitForTimeout(300);
    const card = p.locator('[data-rx-sup]').first(), key = await card.getAttribute('data-rx-sup');
    const before = await p.evaluate(k => window.hqSupplyData.find(k).qty, key);
    await card.locator('[data-rx-minus]').click();
    const shown = await card.locator('[data-rx-qty]').innerText();
    await p.waitForTimeout(1500);
    const after = await p.evaluate(k => window.hqSupplyData.find(k).qty, key);
    await p.click('[data-rx-reorder]'); await dialog(p, 'reorder'); await shot(p, 'sheet-reorder');
    await d.close();
    check(Number(shown) === before - 1 || parseFloat(shown) === before - 1, 'shown ' + shown + ' from ' + before);
    check(after === before - 1, 'saved ' + after + ' from ' + before);
    check(!d.errors.length, d.errors.join(' | '));
  },

  // The supply room: five SH drums at their real level, every supply on a shelf, and a take that saves and updates the drawing.
  async supply_room(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.click('[data-rx-tab="supplies"]'); await p.waitForSelector('[data-sr-room]'); await p.waitForTimeout(600);
    const drums = () => p.evaluate(() => [...document.querySelectorAll('[data-sr-drum]')].map(e => +e.getAttribute('data-sr-drum')).join(','));
    const qty = k => p.evaluate(x => window.hqSupplyData.find(x).qty, k);
    const sh = await p.getAttribute('[data-sr-drums]', 'data-sr-drums'), start = await drums();
    const n = await p.evaluate(() => ({ slots: document.querySelectorAll('[data-sr-slot]').length, sup: window.hqSupplyData.list().length, prod: window.hqProducts.fn.active().length, clip: +document.querySelector('[data-sr-clip]').getAttribute('data-sr-clip') }));
    await p.click('[data-sr-finish]'); await p.waitForTimeout(1400);
    const one = await drums(), q1 = await qty(sh);
    await p.click('[data-sr-finish]'); await p.click('[data-sr-finish]'); await p.waitForTimeout(1400);
    const q3 = await qty(sh), clip = await p.innerText('[data-sr-clip]');
    await p.click('[data-sr-drums-in]'); await dialog(p, 'restock'); await p.click('.rx-layer [data-rx-ok]'); await gone(p); await p.waitForTimeout(500);
    const back = await drums();
    // A shelf item: pick it, take one, then change what it is kept in.
    const slot = p.locator('[data-sr-slot="squeegee-rubber-14-in"]'), was = await qty('squeegee-rubber-14-in');
    await slot.click(); await p.click('[data-sr-take]'); await p.waitForTimeout(1400);
    const took = await qty('squeegee-rubber-14-in');
    await p.click('[data-sr-edit]'); await dialog(p, 'supply'); await p.selectOption('[data-rx-sup-kept]', 'bin'); await p.click('.rx-layer [data-rx-ok]'); await gone(p); await p.waitForTimeout(400);
    const kept = await p.evaluate(() => { const s = window.hqSupplyData.find('squeegee-rubber-14-in'); return s.container + '/' + s.vendor; });
    // The cart loads the picked truck and empties.
    const shop = () => p.evaluate(() => window.hqProducts.fn.active().reduce((t, x) => t + window.hqProducts.fn.qty(x.id, 'shop'), 0));
    const s0 = await shop(); await p.click('[data-sr-load]'); await p.waitForTimeout(900); const s1 = await shop();
    const c = await calm(p); await shot(p, 'supply-room');
    await d.close();
    check(start === '55,55,55,55,18', 'drums at the start: ' + start);
    check(n.slots === n.sup - 1 + n.prod && n.clip >= 2, 'shelves: ' + JSON.stringify(n));
    check(one === '55,55,55,55,0' && q1 === 220, 'finished a drum: ' + one + ', ' + q1);
    check(q3 === 110 && /Sodium[\s\S]*buy 3 drums/.test(clip), 'reorder: ' + q3 + ' ' + clip);
    check(back === '55,55,55,55,55', 'drums came in: ' + back);
    check(took === was - 1, 'took one: ' + took + ' from ' + was);
    check(kept === 'bin/Pro Window Supply', 'kept in: ' + kept);
    check(s1 < s0, 'cart did not load: ' + s0 + ' to ' + s1);
    check(!c.blur && !c.looping && !c.pills.length, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // No supplies at all (a new shop): five empty drum spots, and the add form comes filled in for SH drums.
  async supply_room_empty(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(async () => { const S = window.hqSupplyData; for (const s of S.list()) await S.save(s, { removed: true }); window.assetRenderAll(); });
    await p.click('[data-rx-tab="supplies"]'); await p.click('[data-sr-add-drums]'); await dialog(p, 'supply');
    await p.fill('[data-rx-sup-qty]', '165'); await p.click('.rx-layer [data-rx-ok]'); await gone(p); await p.waitForTimeout(500);
    const drums = await p.evaluate(() => [...document.querySelectorAll('[data-sr-drum]')].map(e => e.getAttribute('data-sr-drum')).join(','));
    await d.close();
    check(drums === '55,55,55,0,0', 'drums: ' + drums);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech on a phone: two taps log what was taken, and Undo puts it back.
  async supply_take(browser, base) {
    const d = await open(browser, base + '?demo=tech', PHONE), p = d.page;
    await p.click('[data-rx-tab="supplies"]'); await p.waitForSelector('[data-sr-take-list]');
    const s = await p.evaluate(() => ({ room: !!document.querySelector('[data-sr-room]'), add: !!document.querySelector('[data-rx-add-supply]'), wide: document.documentElement.scrollWidth > window.innerWidth + 1 }));
    const qty = () => p.evaluate(() => window.hqSupplyData.find('microfiber-towels').qty), a = await qty();
    await p.click('[data-sr-pick="microfiber-towels"]'); await dialog(p, 'take'); await p.click('[data-sr-amt="2"]'); await gone(p);
    const b = await qty();
    await p.locator('button:has-text("Undo")').first().click(); await p.waitForTimeout(700);
    const e = await qty(); await shot(p, 'supply-take');
    await d.close();
    check(!s.room && !s.add && !s.wide, 'tech view: ' + JSON.stringify(s));
    check(b === a - 2 && e === a, 'take and undo: ' + [a, b, e]);
    check(!d.errors.length, d.errors.join(' | '));
  },

  // A tech sees no manager tabs or buttons, and can say Got it on a request sent to them.
  async tech_view(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    const s = await p.evaluate(() => ({
      tabs: [...document.querySelectorAll('#hq-assets-root [data-rx-tab]')].map(e => e.getAttribute('data-rx-tab')).join(','),
      add: !!document.querySelector('[data-rx-add], [data-rx-labels]')
    }));
    await shot(p, 'tech-desktop');
    let ack = 'no requests';
    if (/requests/.test(s.tabs)) {
      await p.click('[data-rx-tab="requests"]'); await p.waitForTimeout(400);
      const r = p.locator('[data-rx-req]').first();
      if (await r.count()) {
        const id = await r.getAttribute('data-rx-req');
        await r.click(); await dialog(p, 'request');
        if (await p.locator('.rx-layer [data-rx-ack]').count()) {
          await p.click('.rx-layer [data-rx-ack]'); await p.waitForTimeout(800);
          ack = await p.evaluate(i => window.hqEquip.stateOf(window.hqEquip.rows().find(x => x.id === i)), id);
        } else ack = 'already seen';
      }
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-rx-tab="all"]'); await p.waitForTimeout(400);
    await p.locator('[data-rx-row]').first().click(); await dialog(p, 'tool');
    const mgrActs = await p.locator('.rx-layer [data-rx-act="edit"]').count();
    await d.close();
    check(/supplies/.test(s.tabs) && !/maintenance|log/.test(s.tabs) && !s.add, 'tech sees manager parts: ' + JSON.stringify(s));
    check(ack === 'seen' || ack === 'already seen' || ack === 'no requests', 'ack: ' + ack);
    check(!mgrActs, 'tech sees manager actions in the tool sheet');
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Phones: the blue page header, rows that fit, the tool sheet from the bottom, the corner Scan button.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', PHONE), p = d.page;
    const s = await p.evaluate(() => ({
      hero: !!document.querySelector('#hq-assets-root .rx-hero .pgh, #hq-assets-root .rx-hero > *'),
      wide: document.documentElement.scrollWidth > window.innerWidth + 1,
      fab: [...document.querySelectorAll('button')].some(b => /Scan tool/.test(b.getAttribute('aria-label') || b.innerText) && b.offsetParent !== null && !b.closest('#hq-assets-root'))
    }));
    await shot(p, 'phone');
    await p.locator('[data-rx-row]').first().click(); await dialog(p, 'tool'); await p.waitForTimeout(500);
    await shot(p, 'phone-sheet');
    const c = await calm(p);
    await d.close();
    check(s.hero && !s.wide, 'phone layout: ' + JSON.stringify(s));
    check(!c.blur && !c.looping && !c.pills.length, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // ?assets=old brings back the previous page on this device; ?assets=new turns React back on.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&assets=old');
    const old = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rassets'), react: !!document.getElementById('hq-assets-root'), legacy: document.querySelectorAll('#fd-tl-list *').length > 0, mode: window.hqShell.assets.mode() }));
    await d.page.evaluate(() => window.assetTab('check-out')); await d.page.waitForTimeout(400);
    const oldTab = await d.page.evaluate(() => { const e = document.getElementById('asset-checkout'); return !!e && e.style.display === 'block'; });
    await d.page.goto(base + '?demo&assets=new');
    await d.page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 });
    await d.page.waitForTimeout(1200);
    const now = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rassets'), react: !!document.getElementById('hq-assets-root'), mode: window.hqShell.assets.mode() }));
    await d.close();
    check(!old.cls && !old.react && old.legacy && old.mode === 'old', 'old: ' + JSON.stringify(old));
    check(oldTab, 'old assetTab should still work');
    check(now.cls && now.react && now.mode === 'new', 'new: ' + JSON.stringify(now));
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
