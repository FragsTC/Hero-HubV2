// Team Chat: edit and delete messages, in demo mode.
// Run: PORT=8951 node tests/chat/edit-delete-test.js [case,...]   Screenshots land in tests/chat/shots/.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8951);
const SHOTS = path.join(__dirname, 'shots');
const PHONE = { width: 390, height: 844 }, DUOF = { width: 453, height: 667 }, DUOU = { width: 1000, height: 703 }, DESK = { width: 1440, height: 900 };
const wait = (p, ms) => p.waitForTimeout(ms);

async function open(browser, base, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || DESK, hasTouch: !!o.touch, isMobile: !!o.touch });
  const d = await openDemo(browser, { base, path: o.path || '/?demo', context: ctx, wait: 2000 });
  await d.page.evaluate(() => window.goTo('teamchat'));
  await wait(d.page, 1200);
  d.ctx = ctx;
  return d;
}
async function conv(page, id) {
  await page.evaluate(i => window.tcOpenConv(i), id);
  await wait(page, 700);
}
async function clean(d, what) {
  check(!d.errors.length, what + ': errors ' + d.errors.join(' | '));
  check(!supabaseHits(d.requests).length, what + ': supabase contacted');
  await d.ctx.close();
}
// Another person's app: a second fake client on the same store (its writes reach this page through realtime).
const asOther = (page, fn, arg) => page.evaluate(([src, a]) => {
  const me = HQDemo.me.user_id;
  const other = HQDemo.store.hub_staff.find(s => s.display_name === a.name) || HQDemo.store.hub_staff.find(s => s.user_id !== me);
  const client = HQDemo.makeClient(HQDemo.store, other);
  return (new Function('client', 'other', 'a', 'return (' + src + ')(client, other, a)'))(client, other, a);
}, [fn.toString(), arg || {}]);
const row = (page, id) => page.evaluate(i => { const r = ['hub_messages', 'hub_direct_messages', 'hub_group_messages'].map(t => HQDemo.store[t].find(x => String(x.id) === String(i))).find(Boolean); return r ? JSON.parse(JSON.stringify(r)) : null; }, id);
const menuItems = (page) => page.evaluate(() => { const m = document.getElementById('tc-more-menu'); return m && !m.hidden ? [...m.querySelectorAll('button')].map(b => b.textContent.trim()) : []; });
const msgEl = (id) => '#tc-messages .tc-msg[data-msgid="' + id + '"]';
// The newest message in the open conversation sent by `who` ('me' or a name), with text.
const findMsg = (page, who) => page.evaluate(w => {
  const me = HQDemo.me.user_id, list = window.tcMessages[window.tcCurrentChannel] || [];
  const hit = list.slice().reverse().find(m => !m.deleted && m.text && (w === 'me' ? m.senderId === me : m.senderId !== me && (!w.name || m.sender === w.name)));
  return hit ? { id: String(hit.id), text: hit.text, sender: hit.sender } : null;
}, who);

const CASES = {
  // Right-click your own message, Edit: the box fills, Enter saves, the bubble changes in place with "Edited".
  async edit_own(browser, base) {
    const d = await open(browser, base);
    await conv(d.page, 'general');
    const m = await findMsg(d.page, 'me');
    check(m, 'no message of mine in #general');
    await d.page.click(msgEl(m.id) + ' .tc-bubble', { button: 'right' });
    await wait(d.page, 200);
    const items = await menuItems(d.page);
    check(items.includes('Edit Message') && items.includes('Delete Message'), 'own menu: ' + items);
    await d.page.click('#tc-more-menu [data-m="edit"]');
    await wait(d.page, 200);
    const st = await d.page.evaluate(() => ({ val: document.getElementById('tc-input').value, bar: (document.getElementById('tc-reply-bar') || {}).innerText || '', editing: !!document.querySelector('#tc-messages .tc-msg.is-editing') }));
    check(st.val === m.text, 'box not filled with the message: ' + st.val);
    check(/Editing message/.test(st.bar) && st.editing, 'edit bar / highlight missing: ' + st.bar);
    await d.page.fill('#tc-input', 'Team meeting moved to 8:00. Coffee is still on me.');
    await d.page.press('#tc-input', 'Enter');
    await wait(d.page, 600);
    const after = await d.page.evaluate(id => { const el = document.querySelector('#tc-messages .tc-msg[data-msgid="' + id + '"]'); return { text: el && el.querySelector('.tc-bubble').innerText, edited: !!(el && el.querySelector('.tc-edited')), box: document.getElementById('tc-input').value, bar: document.getElementById('tc-reply-bar').hidden }; }, m.id);
    const r = await row(d.page, m.id);
    check(/moved to 8:00/.test(after.text) && after.edited, 'bubble not updated with Edited: ' + JSON.stringify(after));
    check(after.box === '' && after.bar, 'composer not reset after save');
    check(r.text === 'Team meeting moved to 8:00. Coffee is still on me.' && r.edited_at, 'store row not edited: ' + JSON.stringify(r));
    // Escape cancels an edit and brings back what you had typed.
    await d.page.fill('#tc-input', 'half typed');
    await d.page.evaluate(id => window.tcStartEdit(id), m.id);
    await d.page.press('#tc-input', 'Escape');
    check(await d.page.inputValue('#tc-input') === 'half typed', 'draft not restored after Escape');
    await d.page.fill('#tc-input', '');
    // An empty edit is refused.
    await d.page.evaluate(id => window.tcStartEdit(id), m.id);
    await d.page.fill('#tc-input', '   ');
    await d.page.press('#tc-input', 'Enter');
    await wait(d.page, 300);
    check((await row(d.page, m.id)).text === r.text, 'empty edit changed the message');
    await d.page.press('#tc-input', 'Escape');
    await clean(d, 'edit_own');
  },

  // A reply keeps its quoted line when edited; the box shows only your own words.
  async edit_reply_keeps_quote(browser, base) {
    const d = await open(browser, base);
    await conv(d.page, 'jobs');
    const other = await findMsg(d.page, {});
    await d.page.evaluate(id => window.tcStartReply(id), other.id);
    await d.page.fill('#tc-input', 'On it');
    await d.page.press('#tc-input', 'Enter');
    await wait(d.page, 600);
    const mine = await findMsg(d.page, 'me');
    check(/^> /.test(mine.text), 'reply has no quote: ' + mine.text);
    await d.page.evaluate(id => window.tcStartEdit(id), mine.id);
    check(await d.page.inputValue('#tc-input') === 'On it', 'box shows the quote');
    await d.page.fill('#tc-input', 'On it, heading over now');
    await d.page.press('#tc-input', 'Enter');
    await wait(d.page, 500);
    const r = await row(d.page, mine.id);
    check(/^> [^\n]+\nOn it, heading over now$/.test(r.text), 'quote lost: ' + r.text);
    await clean(d, 'edit_reply_keeps_quote');
  },

  // Delete through the "…" button and the confirm dialog: a muted placeholder, reactions and pin gone, row kept.
  async delete_own(browser, base) {
    const d = await open(browser, base);
    await conv(d.page, 'general');
    // Jordan (the manager persona) wrote the pinned "Team meeting" message, which has reactions.
    const m = await d.page.evaluate(() => { const me = HQDemo.me.user_id; const x = window.tcMessages.general.find(m => m.senderId === me && Object.keys(m.reactions || {}).length && window.tcPinList().some(p => p.id === String(m.id))); return x ? { id: String(x.id) } : null; });
    check(m, 'no pinned own message with reactions');
    await d.page.hover(msgEl(m.id) + ' .tc-bubble');
    await d.page.click(msgEl(m.id) + ' [data-act="more"]');
    await wait(d.page, 200);
    await d.page.click('#tc-more-menu [data-m="delete"]');
    await wait(d.page, 200);
    const dlg = await d.page.evaluate(() => { const x = document.querySelector('.hq-dlg'); return x ? { t: x.innerText, focus: document.activeElement && document.activeElement.className } : null; });
    check(dlg && /Delete This Message/i.test(dlg.t) && /hq-dlg-no/.test(dlg.focus), 'confirm dialog: ' + JSON.stringify(dlg));
    // Cancel first: nothing changes.
    await d.page.click('.hq-dlg-no'); await wait(d.page, 300);
    check(!(await row(d.page, m.id)).deleted_at, 'cancel still deleted');
    await d.page.click(msgEl(m.id) + ' .tc-bubble', { button: 'right' });
    await d.page.click('#tc-more-menu [data-m="delete"]');
    await wait(d.page, 200);
    await d.page.click('.hq-dlg-ok');
    await wait(d.page, 700);
    const st = await d.page.evaluate(id => {
      const el = document.querySelector('#tc-messages .tc-msg[data-msgid="' + id + '"]');
      return { text: el && el.innerText.trim(), placeholder: !!(el && el.querySelector('.tc-bubble.is-deleted')), tools: !!(el && el.querySelector('.tc-tools')), chips: el ? (el.nextElementSibling && el.nextElementSibling.classList.contains('tc-react-bar')) : null,
        pinned: window.tcPinList().some(p => p.id === id), rx: HQDemo.store.hub_message_reactions.filter(r => r.message_id === id).length, pins: HQDemo.store.hub_chat_pins.filter(p => p.message_id === id).length };
    }, m.id);
    const r = await row(d.page, m.id);
    check(st.placeholder && st.text === 'Message deleted' && !st.tools && !st.chips, 'placeholder: ' + JSON.stringify(st));
    check(!st.pinned && !st.rx && !st.pins, 'pin/reactions kept: ' + JSON.stringify(st));
    check(r && r.deleted_at && r.text === '' && r.attachments.length === 0, 'row not soft deleted: ' + JSON.stringify(r));
    // A deleted message offers no menu.
    await d.page.click(msgEl(m.id), { button: 'right' }); await wait(d.page, 150);
    check(!(await menuItems(d.page)).length, 'deleted message still has a menu');
    await clean(d, 'delete_own');
  },

  // An admin can delete someone else's message (no Edit); the database fake refuses an edit of it.
  async admin_delete_other(browser, base) {
    const d = await open(browser, base);
    await conv(d.page, 'general');
    const m = await findMsg(d.page, { name: 'Casey Morgan' });
    await d.page.click(msgEl(m.id) + ' .tc-bubble', { button: 'right' });
    const items = await menuItems(d.page);
    check(items.includes('Delete Message') && !items.includes('Edit Message'), 'admin menu on other: ' + items);
    const edit = await d.page.evaluate(id => HubDB.client.rpc('hub_chat_edit', { p_kind: 'channel', p_id: id, p_text: 'nope' }), m.id);
    check(edit.error, 'admin edit of another message allowed');
    await d.page.click('#tc-more-menu [data-m="delete"]');
    await wait(d.page, 200);
    const t = await d.page.evaluate(() => document.querySelector('.hq-dlg').innerText);
    check(/Casey/.test(t), 'confirm does not name the author: ' + t);
    await d.page.click('.hq-dlg-ok'); await wait(d.page, 600);
    check((await row(d.page, m.id)).deleted_at, 'admin delete failed');
    await clean(d, 'admin_delete_other');
  },

  // A tech sees no Edit or Delete on other people's messages and the rpcs refuse them; their own DM edits and deletes.
  async tech_rules(browser, base) {
    const d = await open(browser, base, { path: '/?demo=tech' });
    await conv(d.page, 'general');
    const m = await findMsg(d.page, {});
    await d.page.click(msgEl(m.id) + ' .tc-bubble', { button: 'right' });
    const items = await menuItems(d.page);
    check(!items.includes('Edit Message') && !items.includes('Delete Message') && items.includes('Reply'), 'tech menu on other: ' + items);
    await d.page.keyboard.press('Escape');
    const rpc = await d.page.evaluate(id => Promise.all([HubDB.client.rpc('hub_chat_edit', { p_kind: 'channel', p_id: id, p_text: 'x' }), HubDB.client.rpc('hub_chat_delete', { p_kind: 'channel', p_id: id })]).then(a => a.map(r => !!r.error)), m.id);
    check(rpc[0] && rpc[1], 'tech rpc on other allowed: ' + rpc);
    check(!(await row(d.page, m.id)).deleted_at, 'tech deleted another message');
    const dm = (await d.page.evaluate(() => window.tcDmList()[0].id));
    await conv(d.page, dm);
    const mine = await findMsg(d.page, 'me');
    check(mine, 'no own DM');
    await d.page.evaluate(id => window.tcStartEdit(id), mine.id);
    await d.page.fill('#tc-input', 'Sure, I can talk at noon.');
    await d.page.press('#tc-input', 'Enter'); await wait(d.page, 500);
    check((await row(d.page, mine.id)).text === 'Sure, I can talk at noon.', 'tech own dm edit');
    await d.page.evaluate(id => { window.tcDeleteMsg(id); }, mine.id); await wait(d.page, 200);
    await d.page.click('.hq-dlg-ok'); await wait(d.page, 500);
    check((await row(d.page, mine.id)).deleted_at, 'tech own dm delete');
    await clean(d, 'tech_rules');
  },

  // Someone else's edit and delete show up in place on an open screen, with no reload.
  async realtime(browser, base) {
    const d = await open(browser, base);
    await conv(d.page, 'general');
    const casey = await d.page.evaluate(() => window.tcMessages.general.filter(m => m.sender === 'Casey Morgan' && !m.deleted).map(m => String(m.id)));
    check(casey.length >= 2, 'need two Casey messages');
    const [a, b] = casey.slice(-2);
    await asOther(d.page, (client, other, x) => client.rpc('hub_chat_edit', { p_kind: 'channel', p_id: x.a, p_text: 'Schedule is posted. One route change for Thursday.' }).then(r => r.error && r.error.message), { name: 'Casey Morgan', a });
    await asOther(d.page, (client, other, x) => client.rpc('hub_chat_delete', { p_kind: 'channel', p_id: x.b }).then(r => r.error && r.error.message), { name: 'Casey Morgan', b });
    await wait(d.page, 500);
    const st = await d.page.evaluate(([a, b]) => {
      const q = id => document.querySelector('#tc-messages .tc-msg[data-msgid="' + id + '"]');
      return { a: q(a) && q(a).innerText, aEdited: !!(q(a) && q(a).querySelector('.tc-edited')), b: q(b) && q(b).innerText.trim() };
    }, [a, b]);
    check(/One route change/.test(st.a) && st.aEdited, 'edit not live: ' + JSON.stringify(st));
    check(st.b === 'Message deleted', 'delete not live: ' + JSON.stringify(st));
    // The chat list preview for #general shows the placeholder, not the old words, when the last message is deleted.
    const last = await d.page.evaluate(() => String(window.tcMessages.general.filter(m => !m.pending).slice(-1)[0].id));
    const lastSender = await d.page.evaluate(id => window.tcMessages.general.find(m => String(m.id) === id).sender, last);
    if (lastSender !== (await d.page.evaluate(() => HQDemo.me.display_name))) {
      await asOther(d.page, (client, other, x) => client.rpc('hub_chat_delete', { p_kind: 'channel', p_id: x.last }), { name: lastSender, last });
    } else {
      await d.page.evaluate(id => HubDB.client.rpc('hub_chat_delete', { p_kind: 'channel', p_id: id }).then(() => window.tcApplyRowUpdate('general', HQDemo.store.hub_messages.find(m => String(m.id) === id))), last);
    }
    await wait(d.page, 500);
    const pv = await d.page.evaluate(() => { const r = document.querySelector('.m-chat-row[data-ch="general"] .m-chat-li-pv'); return r && r.textContent; });
    check(/Message deleted$/.test(pv || ''), 'list preview: ' + pv);
    await clean(d, 'realtime');
  },

  // Unread counts drop a message deleted before it was read; its notification shows "Message deleted" and is read.
  async unread_and_notifications(browser, base) {
    const d = await open(browser, base, { path: '/?demo=tech' });
    await conv(d.page, 'general');
    // A new message in #jobs from someone else, with its notification (as the live trigger writes it).
    const id = await asOther(d.page, (client, other) => {
      const id = 'qa-' + Math.random().toString(36).slice(2);
      return client.from('hub_messages').insert({ id, channel: 'jobs', text: '@' + HQDemo.me.display_name.split(' ')[0] + ' secret plan for Saturday' }).then(() => {
        const n = { id: 'n-' + id, user_id: HQDemo.me.user_id, kind: 'mention', title: other.display_name + ' mentioned you in #jobs', body: 'secret plan for Saturday', url: '#teamchat:jobs', ref: id, created_at: new Date().toISOString(), read_at: null };
        HQDemo.store.hub_notifications.push(n); HQDemo.emit('hub_notifications', 'INSERT', n);
        return id;
      });
    }, { name: 'Casey Morgan' });
    await wait(d.page, 600);
    const unread = () => d.page.evaluate(() => { const el = document.querySelector('.m-chat-row[data-ch="jobs"] .m-chat-pill'); return el ? +el.textContent : 0; });
    const before = await unread();
    check(before >= 1, 'new message not unread: ' + before);
    await asOther(d.page, (client, other, x) => client.rpc('hub_chat_delete', { p_kind: 'channel', p_id: x.id }), { name: 'Casey Morgan', id });
    await wait(d.page, 600);
    const after = await unread();
    check(after === before - 1, 'deleted message still counted: ' + before + ' -> ' + after);
    const st = await d.page.evaluate(i => ({ n: HQDemo.store.hub_notifications.find(n => n.ref === i), pv: (document.querySelector('.m-chat-row[data-ch="jobs"] .m-chat-li-pv') || {}).textContent }), id);
    check(st.n.body === 'Message deleted' && st.n.read_at, 'notification: ' + JSON.stringify(st.n));
    check(!/secret/.test(st.pv || ''), 'list preview shows deleted text: ' + st.pv);
    // An unread DM deleted by its sender stops counting.
    const dm = await d.page.evaluate(() => { const me = HQDemo.me.user_id; const r = HQDemo.store.hub_direct_messages.find(x => x.recipient_id === me && !x.read_at); return r && { id: r.id, from: HQDemo.store.hub_staff.find(s => s.user_id === r.sender_id).display_name, conv: 'dm-' + r.sender_id }; });
    check(dm, 'no unread dm');
    const dmBefore = await d.page.evaluate(c => window.tcDmList().find(x => x.id === c).unread, dm.conv);
    await asOther(d.page, (client, other, x) => client.rpc('hub_chat_delete', { p_kind: 'dm', p_id: x.id }), { name: dm.from, id: dm.id });
    await wait(d.page, 600);
    const dmAfter = await d.page.evaluate(c => window.tcDmList().find(x => x.id === c).unread, dm.conv);
    check(dmAfter === dmBefore - 1, 'dm unread ' + dmBefore + ' -> ' + dmAfter);
    // The bell's text for it.
    await clean(d, 'unread_and_notifications');
  },

  // Keyboard: a focused message opens its menu with Enter, arrows move, Escape closes; Up in an empty box edits.
  async keyboard(browser, base) {
    const d = await open(browser, base);
    await conv(d.page, 'general');
    const m = await findMsg(d.page, 'me');
    await d.page.focus(msgEl(m.id));
    const toolsShown = await d.page.evaluate(s => getComputedStyle(document.querySelector(s + ' .tc-tools')).display !== 'none', msgEl(m.id));
    check(toolsShown, 'tools hidden on keyboard focus');
    await d.page.keyboard.press('Enter'); await wait(d.page, 150);
    check((await menuItems(d.page)).includes('Edit Message'), 'Enter did not open the menu');
    let focus = await d.page.evaluate(() => document.activeElement.textContent.trim());
    check(focus === 'Pin message' || focus === 'Unpin message', 'first item not focused: ' + focus);
    for (let i = 0; i < 6 && focus !== 'Edit Message'; i++) { await d.page.keyboard.press('ArrowDown'); focus = await d.page.evaluate(() => document.activeElement.textContent.trim()); }
    check(focus === 'Edit Message', 'arrows did not reach Edit');
    await d.page.keyboard.press('Escape'); await wait(d.page, 100);
    check(!(await menuItems(d.page)).length, 'Escape did not close');
    check(await d.page.evaluate(s => document.activeElement === document.querySelector(s + ' [data-act="more"]') || document.activeElement === document.querySelector(s), msgEl(m.id)), 'focus not returned to the message');
    // Shift+F10 opens it too.
    await d.page.focus(msgEl(m.id)); await d.page.keyboard.press('Shift+F10'); await wait(d.page, 150);
    check((await menuItems(d.page)).length > 0, 'Shift+F10 did not open the menu');
    await d.page.keyboard.press('Escape');
    // Up arrow in the empty box edits the last message you sent.
    await d.page.fill('#tc-input', 'Last one from me');
    await d.page.press('#tc-input', 'Enter'); await wait(d.page, 500);
    await d.page.focus('#tc-input'); await d.page.keyboard.press('ArrowUp'); await wait(d.page, 150);
    check(await d.page.inputValue('#tc-input') === 'Last one from me' && await d.page.evaluate(() => !!window.tcEditingId()), 'ArrowUp did not start editing');
    await d.page.keyboard.press('Escape');
    await clean(d, 'keyboard');
  },

  // Touch: a long press opens the menu (and the tap that ends it doesn't toggle anything else).
  async long_press(browser, base) {
    const d = await open(browser, base, { viewport: PHONE, touch: true });
    await conv(d.page, 'general');
    const m = await findMsg(d.page, 'me');
    await d.page.evaluate(s => {
      const el = document.querySelector(s + ' .tc-bubble'), r = el.getBoundingClientRect();
      const t = new Touch({ identifier: 1, target: el, clientX: r.left + 10, clientY: r.top + 10 });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true }));
    }, msgEl(m.id));
    await wait(d.page, 650);
    const items = await menuItems(d.page);
    check(items.includes('Edit Message') && items.includes('Delete Message'), 'long press menu: ' + items);
    const inView = await d.page.evaluate(() => { const r = document.getElementById('tc-more-menu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
    check(inView, 'menu off screen on a phone');
    // A short tap does not open it.
    await d.page.keyboard.press('Escape');
    await d.page.evaluate(s => {
      const el = document.querySelector(s + ' .tc-bubble'), r = el.getBoundingClientRect();
      const t = new Touch({ identifier: 2, target: el, clientX: r.left + 10, clientY: r.top + 10 });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true }));
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t], bubbles: true }));
    }, msgEl(m.id));
    await wait(d.page, 650);
    check(!(await menuItems(d.page)).length, 'short tap opened the menu');
    await clean(d, 'long_press');
  },

  // Screenshots: edited label, deleted placeholder, the edit bar and the menu, light and dark, four screen sizes.
  async shots(browser, base) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const [name, vp] of [['phone', PHONE], ['duo-folded', DUOF], ['duo-unfolded', DUOU], ['desktop', DESK]]) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { viewport: vp });
        await d.page.evaluate(t => { document.documentElement.setAttribute('data-theme', t); }, theme);
        await conv(d.page, 'general');
        const mine = await findMsg(d.page, 'me');
        const other = await findMsg(d.page, { name: 'Maria Lopez' });
        await d.page.evaluate(id => HubDB.client.rpc('hub_chat_delete', { p_kind: 'channel', p_id: id }).then(() => window.tcApplyRowUpdate('general', HQDemo.store.hub_messages.find(m => String(m.id) === id))), other.id);
        await d.page.evaluate(id => HubDB.client.rpc('hub_chat_edit', { p_kind: 'channel', p_id: id, p_text: 'Lots of good finishing this week, thank you all. Photos are in the job folder.' }).then(() => window.tcApplyRowUpdate('general', HQDemo.store.hub_messages.find(m => String(m.id) === id))), mine.id);
        await wait(d.page, 400);
        await d.page.evaluate(() => { const b = document.getElementById('tc-messages'); b.scrollTop = b.scrollHeight; });
        await d.page.screenshot({ path: path.join(SHOTS, name + '-' + theme + '.png') });
        await d.page.click(msgEl(mine.id) + ' .tc-bubble', { button: 'right' }); await wait(d.page, 200);
        await d.page.screenshot({ path: path.join(SHOTS, name + '-' + theme + '-menu.png') });
        await d.page.keyboard.press('Escape');
        await d.page.evaluate(id => window.tcStartEdit(id), mine.id); await wait(d.page, 250);
        await d.page.screenshot({ path: path.join(SHOTS, name + '-' + theme + '-editing.png') });
        const ovf = await d.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        check(!ovf, name + ' ' + theme + ': horizontal overflow');
        await clean(d, 'shots ' + name + ' ' + theme);
      }
    }
  }
};

(async () => {
  const want = process.argv.slice(2).filter(Boolean);
  const names = want.length ? want : Object.keys(CASES);
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
