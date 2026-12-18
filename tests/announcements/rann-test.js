// The React Announcements page (HeroHub_v104/src/announcements), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/announcements/rann-test.js [case,...]
// The legacy page's own test (ann-test.js) serves the unbuilt source folder, where the React page never loads.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8876);
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
const PHONE = { width: 390, height: 844 };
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
// Opens the app in demo mode and goes to Announcements the way the menu does (goTo).
async function open(browser, url, opts = {}) {
  const phone = !!opts.phone;
  const ctx = await browser.newContext({ viewport: phone ? PHONE : { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Announcements page did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && typeof window.goTo === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.goTo('announcements'));
  await page.waitForFunction(() => window.annLoaded && (document.querySelector('#hq-ann-root [data-ra-post]') || document.querySelector('#ann-feed .ann-card, #ann-feed .pgx-nw')), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, 'react-' + name + '.png'), fullPage: true });
const post = id => '#hq-ann-root [data-ra-post="' + id + '"]';
// Press and hold the front deck card's Hold to confirm button for ms.
async function holdFront(page, ms) {
  const b = await page.$('#hq-ann-root .rap-card.is-front .rap-hold'); const x = await b.boundingBox();
  await page.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up();
}
const chips = (page, id) => page.$$eval(post(id) + ' .ra-rc', els => els.map(e => ({ em: e.querySelector('.ra-rc-em').textContent, n: +e.querySelector('.ra-rc-n').textContent, mine: e.classList.contains('is-mine') })));

const CASES = {
  // A manager gets the React page: pinned first, priority tags, seeded reactions, Edited, receipts, tools on every
  // post; the legacy feed draws nothing that shows.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => {
      const root = document.getElementById('hq-ann-root');
      const posts = [...root.querySelectorAll('[data-ra-post]')];
      const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      return {
        ids: posts.map(p => p.getAttribute('data-ra-post')),
        groups: [...root.querySelectorAll('.rap-group')].map(g => g.textContent),
        deck: (root.querySelector('.rap-card.is-front') || {}).dataset ? root.querySelector('.rap-card.is-front').dataset.raPost : null,
        legacyShown: vis(document.getElementById('ann-feed')) || vis(document.querySelector('#announcements .ann-top')),
        newBtn: !document.getElementById('ann-new-btn').hidden,
        tools: root.querySelectorAll('[data-ra-post] .rap-tools').length,
        edits: root.querySelectorAll('[data-ra-post] [aria-label="Edit"]').length,
        seen: root.querySelectorAll('.rap-seen, .rap-conf').length,
        rail: !!root.querySelector('.ra-rail .ra-people'),
        urgentTag: !!root.querySelector('[data-ra-post="ann-1"] .ra-tag.is-urgent'),
        edited: /edited/.test(root.querySelector('[data-ra-post="ann-2"] .rap-by small').textContent),
        hidden: !!root.querySelector('[data-ra-post="ann-7"].is-expired'),
        filter: [...root.querySelectorAll('[data-rh-toggle="ra-filter"] [data-rh-opt]')].map(b => b.getAttribute('data-rh-opt')),
        strip: !!root.querySelector('.ra-strip'), newHere: !!root.querySelector('.ra-newbtn')
      };
    });
    const c1 = await chips(d.page, 'ann-1'), c3 = await chips(d.page, 'ann-3');
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(r.deck === 'ann-4' && r.ids[0] === 'ann-4' && r.ids[1] === 'ann-1' && r.ids.length === 7, 'posts ' + r.ids.join());
    check(r.groups.join() === 'Everything else' && !r.strip && r.newHere, 'layout ' + JSON.stringify(r));
    check(!r.legacyShown, 'the legacy feed is showing');
    check(r.newBtn, 'New announcement button hidden for a manager');
    check(r.tools === 6 && r.edits === 6 && r.seen === 7 && r.rail, 'manager tools ' + JSON.stringify(r));
    check(r.urgentTag && r.edited && r.hidden, 'tags ' + JSON.stringify(r));
    check(r.filter.join() === 'all,confirm,urgent,hidden', 'filters ' + r.filter.join());
    check(c1[0].em === '👍' && c1[0].n === 5 && !c1[0].mine, 'ann-1 chips ' + JSON.stringify(c1));
    check(c3.some(c => c.em === '🙌' && c.mine), 'own reaction ' + JSON.stringify(c3));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // The top bar button opens the React composer; an urgent post is saved through the legacy annCreate and shows.
  async post_new(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#hq-ann-root .ra-newbtn');
    await d.page.waitForSelector('.rc-sheet #ra-title');
    // Empty fields are refused in the sheet.
    await d.page.click('.rc-sheet .rh-btn.is-primary');
    const err = await d.page.textContent('.rc-sheet .rc-err');
    await d.page.fill('#ra-title', 'Truck wash Saturday');
    await d.page.fill('#ra-body', 'All trucks at the shop by 9.');
    await d.page.click('.rc-sheet [data-rh-toggle="ra-prio"] [data-rh-opt="urgent"]');
    await d.page.click('.rc-sheet #ra-ack-sw');
    await shot(d.page, 'composer');
    await d.page.click('.rc-sheet .rh-btn.is-primary');
    await d.page.waitForTimeout(900);
    const r = await d.page.evaluate(() => {
      const row = HQDemo.store.hub_announcements.find(x => x.data && x.data.title === 'Truck wash Saturday');
      const el = row && document.querySelector('#hq-ann-root [data-ra-post="' + row.id + '"]');
      return { saved: row && row.data, shown: !!el, urgent: !!(el && el.classList.contains('is-urgent')), sheet: !!document.querySelector('.rc-sheet') };
    });
    await d.close();
    check(/title and the message/.test(err), 'empty refused: ' + err);
    check(r.saved && r.saved.priority === 'urgent' && r.saved.requireAck === true && !r.saved.pinned, 'saved ' + JSON.stringify(r.saved));
    check(r.shown && r.urgent && !r.sheet, JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Edit fills the sheet with the post; only what changed is sent (hub_announcement_edit), and Edited shows.
  async edit(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(post('ann-3') + ' [aria-label="Edit"]');
    await d.page.waitForSelector('.rc-sheet #ra-title');
    const before = await d.page.inputValue('#ra-title');
    const head = await d.page.textContent('.rc-sheet h2');
    await d.page.fill('#ra-title', 'Welcome our newest crew');
    await d.page.click('.rc-sheet .rh-btn.is-primary');
    await d.page.waitForTimeout(900);
    const r = await d.page.evaluate(() => ({
      h: document.querySelector('#hq-ann-root [data-ra-post="ann-3"] h3').textContent,
      by: document.querySelector('#hq-ann-root [data-ra-post="ann-3"] .rap-by small').textContent,
      data: HQDemo.store.hub_announcements.find(x => x.id === 'ann-3').data
    }));
    await d.close();
    check(head === 'Edit announcement' && before === 'Welcome Our Newest Crew Members', 'sheet ' + head + ' / ' + before);
    check(r.h === 'Welcome our newest crew' && /edited/.test(r.by), JSON.stringify(r));
    check(r.data.body.indexOf('Please say hello') === 0 && r.data.priority === 'normal', 'other fields kept ' + JSON.stringify(r.data));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Tap a chip to add yours, tap again to take it back; the picker adds a new emoji; the count opens who reacted.
  async reactions(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(post('ann-1') + ' .ra-rc-em >> nth=0');
    await d.page.waitForTimeout(600);
    const added = (await chips(d.page, 'ann-1'))[0];
    await d.page.click(post('ann-1') + ' .ra-rc-em >> nth=0');
    await d.page.waitForTimeout(600);
    const back = (await chips(d.page, 'ann-1'))[0];
    await d.page.click(post('ann-5') + ' .ra-rc-add');
    await d.page.waitForSelector('.ra-picker');
    await d.page.click('.ra-picker button[aria-label="React with 🔥"]');
    await d.page.waitForTimeout(600);
    const c5 = await chips(d.page, 'ann-5');
    const picker = await d.page.$('.ra-picker');
    await d.page.click(post('ann-1') + ' .ra-rc-n >> nth=0');
    await d.page.waitForSelector('.rc-sheet .ra-who li');
    const who = await d.page.$$eval('.rc-sheet .ra-who li', l => l.map(x => x.innerText));
    await d.page.keyboard.press('Escape');
    await d.close();
    check(added.n === 6 && added.mine, 'added ' + JSON.stringify(added));
    check(back.n === 5 && !back.mine, 'taken back ' + JSON.stringify(back));
    check(c5.some(c => c.em === '🔥' && c.mine && c.n === 1) && !picker, 'picker ' + JSON.stringify(c5));
    check(who.length === 2 && /^👍/.test(who[0]) && /5 people/.test(who[0]), 'who ' + JSON.stringify(who));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // X / Y opens the rail for that post (Confirmed / Seen only / Pending, exact times); Nudge reminds whoever hasn't
  // confirmed and marks them; pin moves a post into Pinned.
  async rail_nudge_pin(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(post('ann-4') + ' .rap-conf');
    await d.page.waitForTimeout(500);
    const rail = await d.page.evaluate(() => {
      const r = document.querySelector('#hq-ann-root .ra-rail');
      return { title: r.querySelector('.ra-rail-head h2').textContent, tabs: [...r.querySelectorAll('[data-rh-opt]')].map(b => b.textContent),
        sel: !!document.querySelector('#hq-ann-root [data-ra-post="ann-4"].is-sel'), nudge: (r.querySelector('.ra-nudge') || {}).textContent };
    });
    await d.page.click('#hq-ann-root .ra-rail [data-rh-opt="confirmed"]');
    await d.page.waitForTimeout(250);
    const times = await d.page.$$eval('#hq-ann-root .ra-rail .ra-people time', l => l.map(t => t.textContent));
    await d.page.click('#hq-ann-root .ra-rail .ra-nudge');
    await d.page.waitForTimeout(900);
    await d.page.click('#hq-ann-root .ra-rail [data-rh-opt="seen"]');
    await d.page.waitForTimeout(250);
    const nudged = await d.page.evaluate(() => ({
      store: HQDemo.store.hub_announcement_receipts.filter(x => x.announcement_id === 'ann-4' && x.nudged_at).length,
      shown: document.querySelectorAll('#hq-ann-root .ra-rail .ra-nudged').length,
      sent: (document.querySelector('#hq-ann-root .ra-rail .ra-sent') || {}).textContent || ''
    }));
    await shot(d.page, 'rail-nudge');
    await d.page.click(post('ann-5') + ' [aria-label="Pin to top"]');
    await d.page.waitForTimeout(900);
    const ids = await d.page.$$eval('#hq-ann-root [data-ra-post]', l => l.map(x => x.getAttribute('data-ra-post')));
    const pinned = await d.page.evaluate(() => HQDemo.store.hub_announcements.find(x => x.id === 'ann-5').data.pinned);
    await d.close();
    check(rail.title === 'New Upsell Checklist Is Live' && rail.sel, 'rail ' + JSON.stringify(rail));
    check(/Confirmed/.test(rail.tabs[0]) && /Seen only/.test(rail.tabs[1]) && /Pending/.test(rail.tabs[2]), 'tabs ' + rail.tabs.join());
    check(/Nudge \d+ who haven’t confirmed/.test(rail.nudge || ''), 'nudge button ' + rail.nudge);
    check(times.length >= 5 && times.every(t => /\d:\d\d [AP]M/.test(t)), 'times ' + times.join());
    check(nudged.store > 0 && nudged.shown > 0 && /Reminded \d+/.test(nudged.sent), 'nudged ' + JSON.stringify(nudged));
    check(pinned === true && ids.indexOf('ann-5') < 3, 'pin ' + ids.join());
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Seen and confirmed are separate: opening a post records seen only; Confirm records the confirmation with the
  // post's version, and the button turns into the Confirmed stamp. An edit that asks everyone to confirm again bumps the
  // version, and the post needs the tech again.
  async seen_vs_ack(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const me = await d.page.evaluate(() => window.authUser.uid);
    const rc = () => d.page.evaluate(uid => HQDemo.store.hub_announcement_receipts.find(x => x.announcement_id === 'ann-1' && x.user_id === uid) || null, me);
    await d.page.click(post('ann-1') + ' h3');
    await d.page.waitForTimeout(600);
    const seen = await rc();
    const head = await d.page.textContent('#hq-ann-root .rap-deck-head');
    await holdFront(d.page, 650);
    await d.page.waitForTimeout(80);
    const stamp = await d.page.textContent('#hq-ann-root .rap-done').catch(() => '');
    await d.page.waitForTimeout(900);
    const acked = await rc();
    // A manager edits the words and asks everyone to confirm again.
    await d.page.evaluate(() => { HQDemo.me.role = 'admin'; window.authUser.role = 'admin'; });
    const v = await d.page.evaluate(() => window.HubDB.client.rpc('hub_announcement_edit', { p_id: 'ann-1', p_patch: { body: 'Checklist changed: check the straps twice.', reconfirm: true } }).then(r => r.data && r.data.version));
    await d.page.evaluate(() => { HQDemo.me.role = 'field'; window.authUser.role = 'field'; return window.annLoadData(); });
    await d.page.waitForTimeout(900);
    const again = await d.page.evaluate(() => ({ front: (document.querySelector('#hq-ann-root .rap-card.is-front') || {}).dataset && document.querySelector('#hq-ann-root .rap-card.is-front').dataset.raPost,
      btn: !!document.querySelector('#hq-ann-root .rap-card.is-front .rap-hold') }));
    await d.close();
    check(seen && seen.read_at && !seen.acked_at, 'opening records seen only ' + JSON.stringify(seen));
    check(/2 need your confirmation/i.test(head), 'deck head ' + head);
    check(acked && acked.acked_at && acked.ack_version === 1 && acked.read_at === seen.read_at, 'confirm ' + JSON.stringify(acked));
    check(/Confirmed/.test(stamp), 'stamp ' + stamp);
    check(v === 2 && again.front === 'ann-1' && again.btn, 'reconfirm ' + v + ' ' + JSON.stringify(again));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // A tech: no tools or receipts, expired posts hidden, Got it confirms, and the Confirm filter empties.
  async tech_page(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const r = await d.page.evaluate(() => {
      const root = document.getElementById('hq-ann-root');
      return { n: root.querySelectorAll('[data-ra-post]').length, cards: root.querySelectorAll('.rap-card').length, tools: root.querySelectorAll('.rap-tools, .ra-nudge, .ra-newbtn').length,
        expired: !!root.querySelector('[data-ra-post="ann-7"]'), btn: !document.getElementById('ann-new-btn').hidden,
        filter: [...root.querySelectorAll('[data-rh-toggle="ra-filter"] [data-rh-opt]')].map(b => b.getAttribute('data-rh-opt')),
        head: (root.querySelector('.rap-deck-head') || {}).textContent };
    });
    await d.page.click('#hq-ann-root [data-rh-toggle="ra-filter"] [data-rh-opt="confirm"]');
    await d.page.waitForTimeout(300);
    const rows = await d.page.$$eval('#hq-ann-root .rap-row', l => l.length);
    await shot(d.page, 'tech-confirm');
    await holdFront(d.page, 650); await d.page.waitForTimeout(900);
    await holdFront(d.page, 650); await d.page.waitForTimeout(900);
    const after = await d.page.evaluate(() => ({ cards: document.querySelectorAll('#hq-ann-root .rap-card').length, none: (document.querySelector('#hq-ann-root .rap-none') || {}).textContent }));
    await d.close();
    check(r.n === 5 && r.cards === 2 && !r.tools && !r.expired && !r.btn, 'tech view ' + JSON.stringify(r));
    check(r.filter.join() === 'all,confirm,urgent', 'filters ' + r.filter.join());
    check(/2 need/.test(r.head || ''), 'deck head ' + r.head);
    check(rows === 0, 'Confirm shows only the deck: ' + rows + ' rows');
    check(after.cards === 0 && /Nothing to confirm/.test(after.none || ''), 'after confirming both ' + JSON.stringify(after));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // A notification link (#announcements:<id>) opens the page at that post.
  async deep_link(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => { window.goTo('home'); });
    await d.page.waitForTimeout(400);
    await d.page.evaluate(() => { window.goTo('announcements'); window.hqAnn.open('ann-5'); });
    await d.page.waitForTimeout(700);
    const r = await d.page.evaluate(() => {
      const el = document.querySelector('#hq-ann-root [data-ra-post="ann-5"]'), b = el.getBoundingClientRect();
      return { inView: b.top >= 0 && b.bottom <= innerHeight, focus: document.activeElement === el.querySelector('h3') };
    });
    await d.close();
    check(r.inView && r.focus, JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Phone: one column, no sideways scroll, the floating button opens the composer from the bottom.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { phone: true });
    const r = await d.page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, posts: document.querySelectorAll('#hq-ann-root [data-ra-post]').length,
      small: [...document.querySelectorAll('#hq-ann-root .ra-tools button, #hq-ann-root .ra-ack, #hq-ann-root .ra-rc-add')].filter(b => { const x = b.getBoundingClientRect(); return x.width && (x.height < 40 || x.width < 40); }).length }));
    await shot(d.page, 'phone');
    const opened = await d.page.evaluate(() => { const f = window.hhFab && document.querySelector('.m-fab, #m-fab, [data-fab]'); if (f) { f.click(); return 'fab'; } window.annOpenComposer(); return 'call'; });
    await d.page.waitForSelector('.rc-layer.is-phone .rc-sheet #ra-title');
    await d.close();
    check(r.over <= 1, 'sideways scroll ' + r.over);
    check(r.posts === 7 && r.small === 0, JSON.stringify(r) + ' via ' + opened);
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Phone layout: slim header (no blue page header, no app top bar), filter pills, and the deck of posts that need the
  // tech. A quick tap on Hold to confirm saves nothing; holding it confirms (with the post's version), the card leaves
  // the deck and the next one comes forward. The last one empties the deck and its post joins the feed.
  async phone_deck(browser, base) {
    const d = await open(browser, base + '?demo=tech', { phone: true });
    const me = await d.page.evaluate(() => window.authUser.uid);
    const rcpt = id => d.page.evaluate(([uid, id]) => { const r = HQDemo.store.hub_announcement_receipts.find(x => x.announcement_id === id && x.user_id === uid); return r ? { acked: !!r.acked_at, v: r.ack_version } : null; }, [me, id]);
    const look = () => d.page.evaluate(() => ({
      hero: !!document.querySelector('#hq-ann-root .pgh'), topbar: getComputedStyle(document.getElementById('m-topbar')).display,
      h: (document.querySelector('#hq-ann-root .rap-h') || {}).textContent, live: (document.querySelector('#hq-ann-root .rap-live') || {}).textContent,
      pills: [...document.querySelectorAll('#hq-ann-root [data-rh-toggle="ra-filter"] [data-rh-opt]')].map(b => b.textContent), cards: document.querySelectorAll('#hq-ann-root .rap-card').length,
      front: (document.querySelector('#hq-ann-root .rap-card.is-front') || {}).dataset ? document.querySelector('#hq-ann-root .rap-card.is-front').dataset.raPost : null,
      rows: document.querySelectorAll('#hq-ann-root .rap-row').length, seen: (document.querySelector('#hq-ann-root .rap-seen') || {}).textContent }));
    const before = await look();
    const hold = async ms => { const b = await d.page.$('#hq-ann-root .rap-card.is-front .rap-hold'); const x = await b.boundingBox();
      await d.page.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await d.page.mouse.down(); await d.page.waitForTimeout(ms); await d.page.mouse.up(); };
    const first = before.front;
    await hold(120); await d.page.waitForTimeout(300);
    const tapped = await rcpt(first);
    await hold(650); await d.page.waitForTimeout(1300);
    const held = await rcpt(first), mid = await look();
    await shot(d.page, 'phone-deck');
    await hold(650); await d.page.waitForTimeout(1300);
    const after = await look();
    await d.close();
    check(!before.hero && before.topbar === 'none' && before.h === 'Announcements' && /^Live/.test(before.live), 'header ' + JSON.stringify(before));
    check(before.pills.length === 3 && /^Confirm\s*2$/.test(before.pills[1]) && before.cards === 2 && /Seen by \d+ of \d+/.test(before.seen), 'start ' + JSON.stringify(before));
    check(!(tapped && tapped.acked), 'a tap confirmed: ' + JSON.stringify(tapped));
    check(held && held.acked && held.v === 1, 'hold saved ' + JSON.stringify(held));
    check(mid.cards === 1 && mid.front && mid.front !== first, 'next card ' + JSON.stringify(mid));
    check(after.cards === 0 && after.rows === before.rows + 2, 'deck empty ' + JSON.stringify(after));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // ?announce=old brings back the previous page on this device; ?announce=new turns the React one back on.
  async fallback(browser, base) {
    let d = await open(browser, base + '?demo&announce=old');
    const old = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rann'), react: !!document.querySelector('#hq-ann-root'),
      legacy: document.querySelectorAll('#ann-feed .ann-card').length, mode: localStorage.getItem('hq-announce') }));
    await d.page.goto(base + '?demo&announce=new');
    await d.page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 20000 });
    await d.page.waitForTimeout(1200);
    await d.page.evaluate(() => window.goTo('announcements'));
    await d.page.waitForSelector('#hq-ann-root [data-ra-post]', { timeout: 10000 });
    const back = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rann'), mode: localStorage.getItem('hq-announce') }));
    await d.close();
    check(!old.cls && !old.react && old.legacy === 7 && old.mode === 'old', 'old ' + JSON.stringify(old));
    check(back.cls && back.mode === null, 'new ' + JSON.stringify(back));
    check(!d.errors.length, d.errors.join(' | '));
  },

  // Dark mode follows the app tokens: posts are not white on a dark page.
  async dark(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await d.page.waitForTimeout(300);
    const bg = await d.page.$eval(post('ann-3'), el => getComputedStyle(el).backgroundColor);
    await shot(d.page, 'manager-dark');
    await d.close();
    const [r, g, b] = bg.match(/\d+/g).map(Number);
    check(r + g + b < 300, 'post background in dark mode ' + bg);
    check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('Build first: (cd HeroHub_v104 && npm run build)'); process.exit(1); }
  const server = await serve(PORT, DIST), browser = await chromium.launch();
  const base = 'http://127.0.0.1:' + PORT + '/';
  let failed = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(browser, base); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
