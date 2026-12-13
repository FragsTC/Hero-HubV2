// Announcements: edit a post and react to it, in demo mode (?demo, ?demo=tech). The database side is
// tests/announcements/db-test.sql. Run: PORT=8873 node tests/announcements/ann-test.js [case,...]   (PORT defaults to 8873)
// Screenshots go to tests/announcements/shots/.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
const PORT = +(process.env.PORT || 8873);
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };

async function open(browser, base, { tech = false, viewport = DESK, theme = 'light', inset = 0 } = {}) {
  // Phone and Duo sizes are touch screens (pointer: coarse), so the 44px tap rules apply.
  const context = viewport.width < 1024 ? await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block' }) : null;
  const d = await openDemo(browser, { base, path: '/?demo' + (tech ? '=tech' : ''), viewport, wait: 1500, context });
  d.ctx = context;
  if (inset) {
    const cdp = await d.page.context().newCDPSession(d.page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } });
    await d.page.evaluate(() => dispatchEvent(new Event('resize')));
  }
  if (theme === 'dark') await d.page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await d.page.evaluate(() => window.goTo('announcements'));
  await d.page.waitForFunction(() => window.annLoaded && document.querySelector('#announcements .ann-react'), null, { timeout: 8000 });
  await wait(d.page, 700);
  return d;
}
async function done(d, what) {
  await d.close();
  if (d.ctx) await d.ctx.close();
  check(!d.errors.length, what + ': errors ' + d.errors.join(' | '));
  check(!supabaseHits(d.requests).length, what + ': contacted Supabase');
}
// The desktop card for a post id, as text plus its chips.
const cardState = (p, id) => p.evaluate(id => {
  const c = document.querySelector('#announcements .ann-card[data-key="' + id + '"]');
  if (!c) return null;
  return {
    text: c.innerText,
    chips: [...c.querySelectorAll('.ann-rc')].map(x => ({ em: x.querySelector('.ann-rc-em').textContent, n: +x.querySelector('.ann-rc-n').textContent, mine: x.classList.contains('is-mine'), who: x.querySelector('.ann-rc-n').title })),
    edit: !!c.querySelector('[data-ann-edit]'),
    edited: !!c.querySelector('.ann-edited')
  };
}, id);

const CASES = {
  // Seeded reactions and the Edited label show on the desktop cards; the admin persona can edit every post.
  async desk_shows(browser, base) {
    const d = await open(browser, base);
    const a1 = await cardState(d.page, 'ann-1'), a2 = await cardState(d.page, 'ann-2'), a3 = await cardState(d.page, 'ann-3');
    check(a1 && a1.chips.length === 2 && a1.chips[0].em === '👍' && a1.chips[0].n === 5, 'ann-1 chips ' + JSON.stringify(a1 && a1.chips));
    check(a1.chips[0].who.split(', ').length === 5, 'hover names ' + a1.chips[0].who);
    check(a2.edited && /Edited/.test(a2.text) && !a1.edited, 'Edited label');
    check(a3.chips.some(c => c.em === '🙌' && c.mine), 'own reaction marked ' + JSON.stringify(a3.chips));
    const edits = await d.page.evaluate(() => document.querySelectorAll('#announcements .ann-card [data-ann-edit]').length);
    const cards = await d.page.evaluate(() => document.querySelectorAll('#announcements .ann-card').length);
    check(edits === cards && cards > 0, 'admin sees Edit on every post ' + edits + '/' + cards);
    await done(d, 'desk_shows');
  },

  // Tap a chip to add yours, again to take it back; one row per person per emoji in the store.
  async toggle(browser, base) {
    const d = await open(browser, base);
    const rows = () => d.page.evaluate(() => HQDemo.store.hub_announcement_reactions.filter(r => r.announcement_id === 'ann-1' && r.emoji === '👍').map(r => r.user_id));
    const me = await d.page.evaluate(() => HQDemo.me.user_id);
    check(!(await rows()).includes(me), 'not mine to start');
    await d.page.click('#announcements .ann-card[data-key="ann-1"] .ann-rc-em[data-em="👍"]');
    await wait(d.page, 600);
    let s = await cardState(d.page, 'ann-1');
    check(s.chips[0].n === 6 && s.chips[0].mine, 'after add ' + JSON.stringify(s.chips));
    check((await rows()).filter(u => u === me).length === 1, 'one row for me');
    // A second insert of the same emoji is refused (primary key), like the live table.
    const dup = await d.page.evaluate(() => HubDB.client.from('hub_announcement_reactions').insert({ announcement_id: 'ann-1', emoji: '👍' }).then(r => r.error && r.error.code));
    check(dup === '23505', 'duplicate refused ' + dup);
    await d.page.click('#announcements .ann-card[data-key="ann-1"] .ann-rc-em[data-em="👍"]');
    await wait(d.page, 600);
    s = await cardState(d.page, 'ann-1');
    check(s.chips[0].n === 5 && !s.chips[0].mine && !(await rows()).includes(me), 'after remove ' + JSON.stringify(s.chips));
    await done(d, 'toggle');
  },

  // The picker is Team Chat's set; picking adds a new chip. Tapping the count lists who reacted.
  async picker_and_who(browser, base) {
    const d = await open(browser, base);
    await d.page.click('#announcements .ann-card[data-key="ann-5"] [data-ann-react-add]');
    await wait(d.page, 300);
    const pick = await d.page.evaluate(() => { const p = document.getElementById('ann-react-picker'); return { open: p.classList.contains('open'), n: p.querySelectorAll('.tc-rp-em').length, set: [...p.querySelectorAll('.tc-rp-em')].map(b => b.textContent).join(''), same: JSON.stringify([...p.querySelectorAll('.tc-rp-em')].map(b => b.textContent)) === JSON.stringify(window.TC_REACT_EMOJIS) }; });
    check(pick.open && pick.n === 12 && pick.same, 'picker ' + JSON.stringify(pick));
    await d.page.screenshot({ path: path.join(SHOTS, 'picker-1440.png') });
    await d.page.click('#ann-react-picker .tc-rp-em:has-text("🔥")');
    await wait(d.page, 600);
    const s = await cardState(d.page, 'ann-5');
    check(s.chips.length === 1 && s.chips[0].em === '🔥' && s.chips[0].n === 1 && s.chips[0].mine, 'picked ' + JSON.stringify(s.chips));
    check(!(await d.page.evaluate(() => document.getElementById('ann-react-picker').classList.contains('open'))), 'picker closed');
    // Escape closes an open picker.
    await d.page.click('#announcements .ann-card[data-key="ann-5"] [data-ann-react-add]');
    await d.page.keyboard.press('Escape');
    check(!(await d.page.evaluate(() => document.getElementById('ann-react-picker').classList.contains('open'))), 'Escape closes picker');
    // Who reacted
    await d.page.click('#announcements .ann-card[data-key="ann-1"] .ann-rc-n[data-em="💪"]');
    await wait(d.page, 400);
    const sheet = await d.page.evaluate(() => { const s = document.querySelector('.m3-sheet'); return s ? { title: s.querySelector('h2').textContent, items: [...s.querySelectorAll('.ann-who-list li')].map(li => li.innerText) } : null; });
    check(sheet && sheet.title === 'Reactions' && sheet.items.length === 2 && /^💪/.test(sheet.items[0]) && /2 people/.test(sheet.items[0]) && /5 people/.test(sheet.items[1]), 'who sheet ' + JSON.stringify(sheet));
    await d.page.screenshot({ path: path.join(SHOTS, 'who-1440.png') });
    await done(d, 'picker_and_who');
  },

  // Another person's reaction arrives live (realtime), with no reload.
  async realtime(browser, base) {
    const d = await open(browser, base);
    await d.page.evaluate(() => {
      const other = HQDemo.store.hub_staff.find(s => s.role === 'field');
      return HQDemo.makeClient(HQDemo.store, other).from('hub_announcement_reactions').insert({ announcement_id: 'ann-2', emoji: '😮' });
    });
    await d.page.waitForFunction(() => !!document.querySelector('#announcements .ann-card[data-key="ann-2"] .ann-rc-em[data-em="😮"]'), null, { timeout: 4000 });
    const s = await cardState(d.page, 'ann-2');
    check(s.chips.find(c => c.em === '😮').n === 1 && !s.chips.find(c => c.em === '😮').mine, 'live chip ' + JSON.stringify(s.chips));
    await done(d, 'realtime');
  },

  // Edit opens the posting pop-up filled in; saving changes the words, marks it Edited, keeps the time, receipts and
  // unread count, and sends no notification. The next New Announcement starts blank.
  async edit_flow(browser, base) {
    const d = await open(browser, base);
    const p = d.page;
    const before = await p.evaluate(() => {
      const r = HQDemo.store.hub_announcements.find(x => x.id === 'ann-3');
      return { ts: r.data.ts, created: r.created_at, receipts: HQDemo.store.hub_announcement_receipts.filter(x => x.announcement_id === 'ann-3').length,
        notes: (HQDemo.store.hub_notifications || []).length, unread: window.hhAnnUnread(), reacts: HQDemo.store.hub_announcement_reactions.filter(x => x.announcement_id === 'ann-3').length };
    });
    await p.click('#announcements .ann-card[data-key="ann-3"] [data-ann-edit]');
    await wait(p, 400);
    const form = await p.evaluate(() => ({ open: !document.getElementById('ann-post-form').hidden, head: document.getElementById('ann-compose-title').textContent, btn: document.querySelector('#ann-post-form .ann-post-btn').textContent,
      title: document.getElementById('ann-title').value, body: document.getElementById('ann-body').value, prio: document.querySelector('input[name="ann-prio"]:checked').value }));
    check(form.open && form.head === 'Edit Announcement' && form.btn === 'Save Changes' && form.title === 'Welcome Our Newest Crew Members' && /Pair up/.test(form.body) && form.prio === 'normal', 'prefilled ' + JSON.stringify(form));
    await p.screenshot({ path: path.join(SHOTS, 'edit-sheet-1440.png') });
    await p.fill('#ann-title', 'Welcome Our Three Newest Crew Members');
    await p.click('#ann-post-form .ann-post-btn');
    await wait(p, 900);
    const after = await p.evaluate(() => {
      const r = HQDemo.store.hub_announcements.find(x => x.id === 'ann-3');
      return { title: r.data.title, editedAt: r.data.editedAt, editedBy: r.data.editedBy, ts: r.data.ts, created: r.created_at, receipts: HQDemo.store.hub_announcement_receipts.filter(x => x.announcement_id === 'ann-3').length,
        notes: (HQDemo.store.hub_notifications || []).length, unread: window.hhAnnUnread(), reacts: HQDemo.store.hub_announcement_reactions.filter(x => x.announcement_id === 'ann-3').length,
        closed: document.getElementById('ann-post-form').hidden };
    });
    check(after.title === 'Welcome Our Three Newest Crew Members' && after.editedAt > 0 && after.editedBy === 'Jordan Avery', 'saved ' + JSON.stringify(after));
    check(after.ts === before.ts && after.created === before.created, 'time kept');
    check(after.receipts === before.receipts && after.reacts === before.reacts, 'receipts and reactions kept');
    check(after.notes === before.notes, 'no notification ' + before.notes + ' -> ' + after.notes);
    check(after.unread === before.unread, 'unread count unchanged ' + before.unread + ' -> ' + after.unread);
    check(after.closed, 'pop-up closed');
    const s = await cardState(p, 'ann-3');
    check(/Three Newest/.test(s.text) && s.edited, 'card updated ' + s.text.slice(0, 120));
    // Nothing changed: Save just closes, no stamp moves.
    await p.click('#announcements .ann-card[data-key="ann-3"] [data-ann-edit]');
    await wait(p, 300);
    const stamp = after.editedAt;
    await p.click('#ann-post-form .ann-post-btn');
    await wait(p, 500);
    check(await p.evaluate(s => HQDemo.store.hub_announcements.find(x => x.id === 'ann-3').data.editedAt === s, stamp), 'no-op save keeps the stamp');
    // New Announcement starts blank again.
    await p.click('#announcements .ann-card[data-key="ann-3"] [data-ann-edit]');
    await wait(p, 300);
    await p.evaluate(() => window.annCloseComposer());
    await p.evaluate(() => window.annOpenComposer());
    const blank = await p.evaluate(() => ({ head: document.getElementById('ann-compose-title').textContent, title: document.getElementById('ann-title').value, btn: document.querySelector('#ann-post-form .ann-post-btn').textContent }));
    check(blank.title === '' && !/Edit/.test(blank.head) && !/Save/.test(blank.btn), 'new is blank ' + JSON.stringify(blank));
    await p.evaluate(() => window.annCloseComposer());
    await done(d, 'edit_flow');
  },

  // The demo enforces the database rules: a manager edits only their own post (and can still pin others'); techs can't edit.
  async demo_rules(browser, base) {
    const d = await open(browser, base);
    const r = await d.page.evaluate(async () => {
      const st = HQDemo.store, mgr = st.hub_staff.find(s => s.role === 'manager'), tech = st.hub_staff.find(s => s.role === 'field');
      const own = st.hub_announcements.find(a => a.created_by === mgr.user_id), other = st.hub_announcements.find(a => a.created_by !== mgr.user_id);
      const cm = HQDemo.makeClient(st, mgr), ct = HQDemo.makeClient(st, tech);
      const a = await cm.rpc('hub_announcement_edit', { p_id: other.id, p_patch: { title: 'Hijacked' } });
      const b = await cm.rpc('hub_announcement_edit', { p_id: own.id, p_patch: { body: 'Fixed a typo.' } });
      const c = await cm.rpc('hub_announcement_edit', { p_id: other.id, p_patch: { pinned: !other.data.pinned } });
      const e = await ct.rpc('hub_announcement_edit', { p_id: own.id, p_patch: { title: 'Tech' } });
      return { a: a.error && a.error.message, b: !b.error && b.data.body === 'Fixed a typo.' && b.data.editedBy === mgr.display_name, c: !c.error && !c.data.editedAt === !other.data.editedAt, e: e.error && e.error.message, otherTitle: other.data.title };
    });
    check(/posted this/.test(r.a) && r.otherTitle !== 'Hijacked', 'other manager refused ' + JSON.stringify(r));
    check(r.b, 'own edit saved');
    check(r.c, 'pin by another manager allowed, not marked edited');
    check(/Only managers/.test(r.e), 'tech refused ' + r.e);
    await done(d, 'demo_rules');
  },

  // Techs: no Edit anywhere, reactions work.
  async tech(browser, base) {
    const d = await open(browser, base, { tech: true });
    const n = await d.page.evaluate(() => document.querySelectorAll('#announcements [data-ann-edit]').length);
    check(n === 0, 'tech sees Edit ' + n);
    await d.page.click('#announcements .ann-card[data-key="ann-6"] .ann-rc-em[data-em="🎉"]');
    await wait(d.page, 600);
    const s = await cardState(d.page, 'ann-6');
    check(s.chips.find(c => c.em === '🎉').n === 6 && s.chips.find(c => c.em === '🎉').mine, 'tech reacted ' + JSON.stringify(s.chips));
    await done(d, 'tech');
  },

  // Phones: the pinned post (blue header) and an opened card show reactions; Edit sits with Pin and Delete.
  async phone(browser, base) {
    const d = await open(browser, base, { viewport: PHONE });
    const p = d.page;
    const hero = await p.evaluate(() => { const h = document.querySelector('#announcements .pgx-pin'); return { chips: h.querySelectorAll('.ann-rc').length, add: !!h.querySelector('[data-ann-react-add]') }; });
    check(hero.chips === 2 && hero.add, 'hero reactions ' + JSON.stringify(hero));
    await p.click('#announcements .pgx-pin .ann-rc-em[data-em="💪"]');
    await wait(p, 600);
    check(await p.evaluate(() => document.querySelector('#announcements .pgx-pin .ann-rc.is-mine .ann-rc-em').textContent === '💪'), 'hero toggle');
    await p.screenshot({ path: path.join(SHOTS, 'phone-hero-390.png') });
    // open the edited post's card
    await p.click('#announcements .pgx-nw[data-key="ann-2"] [data-ann-open]');
    await wait(p, 500);
    const card = await p.evaluate(() => { const c = document.querySelector('#announcements .pgx-nw[data-key="ann-2"]'); return { chips: c.querySelectorAll('.ann-rc').length, edit: !!c.querySelector('[data-ann-edit]'), text: c.innerText }; });
    check(card.chips === 1 && card.edit && /Edited/.test(card.text), 'phone card ' + JSON.stringify(card));
    const tap = await p.evaluate(() => { const r = document.querySelector('#announcements .pgx-nw[data-key="ann-2"] .ann-rc-n').getBoundingClientRect(); return r.height; });
    check(tap >= 36, 'chip height on touch ' + tap);
    await p.evaluate(() => document.querySelector('#announcements .pgx-nw[data-key="ann-2"]').scrollIntoView({ block: 'center' }));
    await p.screenshot({ path: path.join(SHOTS, 'phone-card-390.png') });
    // Edit from the header's Seen by panel
    await p.click('#announcements .pgx-seen-n');
    await wait(p, 400);
    await p.click('#announcements .pgx-pin-acts [data-ann-edit]');
    await wait(p, 400);
    check(await p.evaluate(() => !document.getElementById('ann-post-form').hidden && document.getElementById('ann-title').value === 'Safety First: Ladder Check Every Morning'), 'edit from hero');
    await p.screenshot({ path: path.join(SHOTS, 'phone-edit-390.png') });
    await p.evaluate(() => window.annCloseComposer());
    await done(d, 'phone');
  },

  // Every size and theme: no sideways scroll, chips inside their card, nothing under the Duo dock.
  async layouts(browser, base) {
    const SIZES = [['phone', PHONE, 0], ['duo-folded', { width: 453, height: 667 }, 0], ['duo', { width: 1000, height: 703 }, 84], ['desk', DESK, 0]];
    for (const [name, viewport, inset] of SIZES) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { viewport, theme, inset });
        const p = d.page;
        // open one phone card so its reactions are on screen
        await p.evaluate(() => { const b = document.querySelector('#announcements .pgx-nw[data-key="ann-6"] [data-ann-open]'); if (b) b.click(); });
        await wait(p, 500);
        const r = await p.evaluate(inset => {
          const dock = innerWidth - inset, bad = [];
          document.querySelectorAll('#announcements .ann-react').forEach(row => {
            if (!row.offsetParent) return;
            const host = row.closest('.ann-card, .pgx-nw, .pgh'), hr = host.getBoundingClientRect();
            row.querySelectorAll('.ann-rc, .ann-rc-add').forEach(c => { const b = c.getBoundingClientRect(); if (b.right > hr.right + 1 || b.left < hr.left - 1 || (inset && b.right > dock)) bad.push(c.textContent); });
          });
          return { hscroll: document.documentElement.scrollWidth > innerWidth + 1, bad, rows: [...document.querySelectorAll('#announcements .ann-react')].filter(x => x.offsetParent).length };
        }, inset);
        check(!r.hscroll, name + ' ' + theme + ': sideways scroll');
        check(!r.bad.length && r.rows > 0, name + ' ' + theme + ': chips outside ' + JSON.stringify(r));
        await p.screenshot({ path: path.join(SHOTS, 'ann-' + name + '-' + theme + '.png') });
        await done(d, 'layouts ' + name + ' ' + theme);
      }
    }
  }
};

(async () => {
  const want = process.argv[2] ? process.argv[2].split(',') : Object.keys(CASES);
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let fail = 0;
  for (const k of want) {
    try { await CASES[k](browser, srv.base); console.log('PASS ' + k); }
    catch (e) { fail++; console.log('FAIL ' + k + ': ' + e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(fail ? 1 : 0);
})();
