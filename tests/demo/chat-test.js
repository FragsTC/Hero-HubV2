// Demo mode, Team Chat / notifications / Admin Panel seed (guest demo Task 9). Run: node tests/demo/chat-test.js [case,...]
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8846);
const BAD = /Couldn.t|Not signed in|Try again/;

async function go(page, id) { await page.evaluate(i => window.goTo(i), id); await page.waitForTimeout(1500); }
async function clean(d, what) {
  check(!d.errors.length, what + ': errors ' + d.errors.join(' | '));
  check(!supabaseHits(d.requests).length, what + ': supabase contacted');
}

const CASES = {
  // Data level: every table is there, in the shapes the page code reads, dated relative to today.
  async store_shape(browser, base) {
    const d = await openDemo(browser, { base });
    const s = await d.page.evaluate(() => {
      const st = HQDemo.store, n = t => (st[t] || []).length, me = HQDemo.me.user_id;
      const dm = st.hub_direct_messages || [];
      return {
        n: Object.fromEntries(['hub_messages', 'hub_message_reactions', 'hub_direct_messages', 'hub_group_messages', 'hub_chat_groups', 'hub_chat_group_members',
          'hub_chat_pins', 'hub_chat_reads', 'hub_chat_projects', 'hub_chat_project_members', 'hub_notifications'].map(t => [t, n(t)])),
        channels: [...new Set((st.hub_messages || []).map(m => m.channel))],
        dmMine: dm.every(r => r.sender_id === me || r.recipient_id === me),
        dmUnread: dm.filter(r => r.recipient_id === me && !r.read_at).length,
        notifMine: (st.hub_notifications || []).every(r => r.user_id === me),
        notifUnread: (st.hub_notifications || []).filter(r => !r.read_at).length,
        oldest: Math.min(...(st.hub_messages || []).map(m => Date.parse(m.created_at))),
        newest: Math.max(...(st.hub_messages || []).map(m => Date.parse(m.created_at))),
        now: Date.now()
      };
    });
    await d.close();
    for (const [t, c] of Object.entries(s.n)) check(c > 0, t + ' is empty');
    check(s.channels.includes('general') && s.channels.some(c => /^pj-/.test(c)), 'channels: ' + s.channels);
    check(s.dmMine, 'a seeded DM does not involve the persona');
    check(s.dmUnread > 0, 'no unread DM');
    check(s.notifMine && s.notifUnread >= 3, 'notifications: unread ' + s.notifUnread);
    check(s.now - s.newest < 86400e3 && s.now - s.oldest > 9 * 86400e3 && s.now - s.oldest < 30 * 86400e3, 'messages not spread over the last weeks');
    await clean(d, 'store_shape');
  },

  // Team Chat shows channel messages, the DM list, a group and a project; a pin and reactions render.
  async teamchat_page(browser, base) {
    const d = await openDemo(browser, { base });
    await go(d.page, 'teamchat');
    const st = await d.page.evaluate(async () => {
      const q = s => document.querySelectorAll(s).length;
      const out = { msgs: q('#tc-messages .tc-msg'), reactions: q('#tc-messages .tc-reaction, #tc-messages [data-em]'), text: document.getElementById('teamchat').innerText };
      out.dms = window.tcDmList().length; out.groups = window.tcGroupList().length; out.projects = window.tcProjectList().length;
      out.unreadDm = window.tcDmList().reduce((a, x) => a + x.unread, 0);
      out.pinnedGeneral = 0;
      const per = {};
      for (const c of ['general', 'jobs', 'scheduling', 'sales', 'touchup', 'supplies']) { window._tcSetCh(c); await new Promise(r => setTimeout(r, 700)); per[c] = document.querySelectorAll('#tc-messages .tc-msg').length; if (c === 'general') out.pinnedGeneral = window.tcPinList().length; }
      out.per = per;
      const dm = window.tcDmList()[0]; window._tcSetCh(dm.id); await new Promise(r => setTimeout(r, 700)); out.dmMsgs = document.querySelectorAll('#tc-messages .tc-msg').length;
      const gr = window.tcGroupList()[0]; window._tcSetCh(gr.id); await new Promise(r => setTimeout(r, 700)); out.grMsgs = document.querySelectorAll('#tc-messages .tc-msg').length;
      const pj = window.tcProjectList().filter(p => p.mine)[0]; window._tcSetCh(pj.id); await new Promise(r => setTimeout(r, 700)); out.pjMsgs = document.querySelectorAll('#tc-messages .tc-msg').length;
      out.pjPins = window.tcPinList().length;
      out.anyReact = Object.values(window.tcMessages).some(a => a.some(m => Object.keys(m.reactions || {}).length));
      return out;
    });
    await d.page.screenshot({ path: require('path').join(__dirname, 'shots', 'chat.png') });
    await d.close();
    check(st.dms >= 3 && st.groups >= 1 && st.projects >= 2, 'dms/groups/projects: ' + [st.dms, st.groups, st.projects]);
    check(st.unreadDm > 0, 'no unread DMs shown');
    for (const [c, n] of Object.entries(st.per)) check(n >= 3, '#' + c + ' has ' + n + ' messages');
    check(st.dmMsgs >= 4 && st.grMsgs >= 4 && st.pjMsgs >= 4, 'dm/group/project messages: ' + [st.dmMsgs, st.grMsgs, st.pjMsgs]);
    check(st.pinnedGeneral >= 1, 'no pinned message in #general');
    check(st.anyReact, 'no reactions');
    check(!BAD.test(st.text), 'error text on the chat page');
    await clean(d, 'teamchat_page');
  },

  // Sending, reacting, pinning and marking read go through the rpcs and tables without error.
  async chat_actions(browser, base) {
    const d = await openDemo(browser, { base });
    await go(d.page, 'teamchat');
    const r = await d.page.evaluate(async () => {
      const wait = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      const me = HQDemo.me.user_id, other = HQDemo.store.hub_staff.filter(s => s.user_id !== me && s.role === 'field')[0].user_id;
      const g = await HubDB.client.rpc('hub_group_create', { p_name: 'Demo Test Group', p_members: [other] });
      out.group = g.data; out.groupErr = g.error && g.error.message;
      await window.tcGroupRename('gr-' + g.data, 'Renamed Group').catch(e => { out.renameErr = e.message; });
      out.renamed = HQDemo.store.hub_chat_groups.some(x => x.id === g.data && x.name === 'Renamed Group');
      out.members = HQDemo.store.hub_chat_group_members.filter(x => x.group_id === g.data).length;
      await window.tcGroupLeave('gr-' + g.data).catch(e => { out.leaveErr = e.message; });
      out.left = !HQDemo.store.hub_chat_group_members.some(x => x.group_id === g.data && x.user_id === me);
      const p = await HubDB.client.rpc('hub_project_save', { p_id: null, p_name: 'New Job Site', p_location: 'Demo City', p_status: 'active' });
      out.proj = p.data;
      await HubDB.client.rpc('hub_project_team', { p_project: p.data, p_add: [other, me], p_remove: [] });
      out.pjMembers = HQDemo.store.hub_chat_project_members.filter(x => x.project_id === p.data).length;
      const sv = await HubDB.client.rpc('hub_project_save', { p_id: p.data, p_name: 'New Job Site', p_location: 'Demo City', p_status: 'archived' });
      out.archived = HQDemo.store.hub_chat_projects.filter(x => x.id === p.data)[0].status;
      const unreadBefore = HQDemo.store.hub_direct_messages.filter(x => x.recipient_id === me && !x.read_at).length;
      const from = HQDemo.store.hub_direct_messages.filter(x => x.recipient_id === me && !x.read_at)[0].sender_id;
      await HubDB.client.rpc('hub_dm_mark_read', { p_other: from });
      out.dmRead = unreadBefore - HQDemo.store.hub_direct_messages.filter(x => x.recipient_id === me && !x.read_at).length;
      await HubDB.client.rpc('hub_chat_mark_read', { p_conv: 'general' });
      out.readRow = HQDemo.store.hub_chat_reads.some(x => x.conv === 'general' && x.user_id === me);
      const push = await HubDB.client.rpc('hub_push_subscribe', { p_endpoint: 'x' });
      const del = await HubDB.client.rpc('hub_delete_staff', { p_user: other });
      out.pushErr = push.error && push.error.message; out.delErr = del.error && del.error.message;
      out.staffKept = HQDemo.store.hub_staff.some(s => s.user_id === other);
      // send a channel message through the page and react to it
      window._tcSetCh('general'); await wait(500);
      document.getElementById('tc-input').value = 'Demo test message';
      await window.tcSend(); await wait(800);
      out.sent = HQDemo.store.hub_messages.some(m => m.text === 'Demo test message');
      return out;
    });
    await d.close();
    check(r.group && !r.groupErr, 'group create: ' + r.groupErr);
    check(r.renamed && !r.renameErr, 'group rename ' + r.renameErr);
    check(r.members >= 2, 'group members ' + r.members);
    check(r.left && !r.leaveErr, 'group leave ' + r.leaveErr);
    check(r.proj && r.pjMembers === 2 && r.archived === 'archived', 'project save/team: ' + JSON.stringify([r.proj, r.pjMembers, r.archived]));
    check(r.dmRead > 0, 'dm mark read changed nothing');
    check(r.readRow, 'chat mark read wrote no row');
    check(r.pushErr && r.delErr && r.staffKept, 'server-only rpcs should error and change nothing: ' + [r.pushErr, r.delErr, r.staffKept]);
    check(r.sent, 'sent message not stored');
    await clean(d, 'chat_actions');
  },

  // The bell lists unread notifications for the persona; opening it marks them read.
  async notifications_bell(browser, base) {
    const d = await openDemo(browser, { base, wait: 2200 });
    const before = await d.page.evaluate(() => { const b = document.querySelector('#m-bell-top .hh-bell-count'); return b ? b.textContent : ''; });
    await d.page.evaluate(() => document.getElementById('m-bell-top').click());
    await d.page.waitForTimeout(600);
    const st = await d.page.evaluate(() => ({ items: document.querySelectorAll('.hh-np-item').length, unread: document.querySelectorAll('.hh-np-item.is-unread').length, text: (document.querySelector('.hh-np-list') || {}).innerText || '' }));
    const left = await d.page.evaluate(() => HQDemo.store.hub_notifications.filter(n => !n.read_at).length);
    await d.close();
    check(before && before !== '0', 'bell shows no unread count');
    check(st.items >= 6 && st.unread >= 3, 'bell items ' + st.items + ' unread ' + st.unread);
    check(left === 0, 'opening the bell left ' + left + ' unread');
    check(!BAD.test(st.text), 'error text in the bell');
    await clean(d, 'notifications_bell');
  },

  // Admin Panel: the staff table lists the whole crew and loads without error.
  async admin_page(browser, base) {
    const d = await openDemo(browser, { base });
    await go(d.page, 'admin');
    const st = await d.page.evaluate(() => ({ rows: document.querySelectorAll('#admin-user-list .admin-user-row').length, text: document.getElementById('admin').innerText }));
    await d.close();
    check(st.rows >= 12, 'admin rows ' + st.rows);
    check(!BAD.test(st.text), 'error text on the admin page');
    await clean(d, 'admin_page');
  },

  // The tech persona gets their own conversations and notifications.
  async tech_persona(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo=tech' });
    await go(d.page, 'teamchat');
    const st = await d.page.evaluate(() => ({ dms: window.tcDmList().length, unread: window.tcDmList().reduce((a, x) => a + x.unread, 0), groups: window.tcGroupList().length,
      notif: HQDemo.store.hub_notifications.filter(n => !n.read_at).length, me: HQDemo.me.display_name, msgs: document.querySelectorAll('#tc-messages .tc-msg').length }));
    await d.close();
    check(st.dms >= 2 && st.unread > 0 && st.groups >= 1 && st.notif >= 3 && st.msgs >= 3, 'tech persona (' + st.me + '): ' + JSON.stringify(st));
    await clean(d, 'tech_persona');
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
    catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
