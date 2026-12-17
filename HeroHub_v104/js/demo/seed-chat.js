// Demo mode: Team Chat, notifications and their rpcs (guest demo plan Task 9).
// Tables: hub_messages (team channels + "pj-<id>" project channels), hub_message_reactions, hub_direct_messages,
// hub_group_messages, hub_chat_groups(+_members), hub_chat_projects(+_members), hub_chat_pins, hub_chat_reads, hub_notifications.
// The Admin Panel reads hub_staff, which Task 2 seeds. Everyone is a made-up person from ctx.staff.
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  function firstName(n){ return String(n || '').split(' ')[0]; }
  function byName(ctx, name){ return ctx.staff.filter(function(s){ return s.display_name === name; })[0]; }
  function sorted(a, b){ return Date.parse(a.created_at) - Date.parse(b.created_at); }

  function seedChat(ctx){
    var st = ctx.store, me = ctx.me, now = ctx.now.getTime();
    // Who is who. Names fall back to any other staff so a changed crew never breaks the seed.
    var others = ctx.staff.filter(function(s){ return s.user_id !== me.user_id; });
    function P(name, i){ return byName(ctx, name) || others[(i || 0) % others.length]; }   // may be the persona: their lines are then their own
    var jordan = P('Jordan Avery', 0), casey = P('Casey Morgan', 1), riley = P('Riley Nguyen', 2);
    var maria = P('Maria Lopez', 3), jake = P('Jake Miller', 4), dana = P('Dana Reed', 5), chris = P('Chris Hall', 6),
        tyler = P('Tyler Brooks', 7), sam = P('Sam Ortiz', 8), andre = P('Andre Wells', 9), kayla = P('Kayla Ford', 10);
    var isTech = D.persona === 'tech';
    var myFirst = firstName(me.display_name);
    function nm(p){ return p.display_name; }

    // Time helper: a message `d` days ago at hour `h`, never later than now.
    function at(d, h){ var t = Date.parse(ctx.iso(-d, h)); return new Date(Math.min(t, now - 60000)).toISOString(); }

    var msgs = [], key = {};   // key[k] = message id, for reactions and pins
    function say(channel, d, h, who, text, k){
      var m = { id: ctx.id(), channel: channel, sender: who.display_name, sender_id: who.user_id, text: text, attachments: [], created_at: at(d, h), created_by: who.user_id, created_by_name: who.display_name };
      msgs.push(m); if(k) key[k] = m.id; return m;
    }

    // ---- Team channels: about two weeks of shop chatter ----
    say('general', 13, 8.2, jordan, 'Morning team. New week, same standard: clean glass, tidy tracks, and a photo of every finished job.');
    say('general', 13, 8.6, maria, 'Copy that. Route 1 is loaded and heading out.');
    say('general', 12, 16.4, casey, 'Reminder: truck checks are due before you leave the yard. Takes two minutes, saves us a breakdown.', 'truckcheck');
    say('general', 12, 16.9, tyler, 'Truck 5 had a low washer fluid light. Topped it off.');
    say('general', 10, 9.1, jordan, 'Big shout out to Dana for the five-star review from the Hendricks family. Customer called out how careful she was with the screens.', 'shout');
    say('general', 10, 9.4, dana, 'Thank you! They had a gorgeous bay window, it was a joy.');
    say('general', 8, 12.2, riley, 'Quick heads up: the HOA on Maple Ridge wants a full exterior wash before their spring event. I will post it as a project.');
    say('general', 7, 7.9, casey, 'Rain in the forecast Thursday afternoon. We will shuffle the schedule Wednesday night, keep your phones on.');
    say('general', 5, 15.5, kayla, 'Anyone have a spare 14 inch squeegee channel? Mine split on the last job.');
    say('general', 5, 15.8, sam, 'I have one in the back of Truck 6, grab it tomorrow morning.');
    say('general', 3, 8.4, jordan, 'Team meeting Friday at 7:30 in the shop. Coffee is on me.', 'meeting');
    say('general', 3, 8.7, jake, 'I am in. Do we need to bring the new uniform sizes?');
    say('general', 3, 9.0, casey, 'Yes, bring your sizes and we will get the order in this week.');
    say('general', 1, 17.1, andre, 'Finished the last gutter job on Elm Court. Photos are in the job folder.');
    say('general', 1, 17.3, jordan, 'Nice work Andre. Lots of good finishing this week, thank you all.');
    say('general', 0, 7.6, casey, 'Good morning. Schedule is posted, two route changes for Thursday. Check the board.', 'today');
    say('general', 0, 7.9, maria, 'Seen. Thanks Casey!');

    say('jobs', 12, 10.2, riley, 'New job: 48 Cedar Lane, full exterior windows, two story, 38 panes. Customer wants Saturday morning.');
    say('jobs', 12, 10.6, maria, 'I can take it. Will bring the extension pole.');
    say('jobs', 9, 14.3, casey, 'Storefront on Main Street is a go for next Tuesday. Early start at 6 so we are done before they open.');
    say('jobs', 9, 14.7, chris, 'Do we need lift access?');
    say('jobs', 9, 14.9, casey, 'No lift, ladders only. Bring the cones and the sign.');
    say('jobs', 6, 11.1, jake, 'Hard water spots on the Parker house sliding doors. Using the Hero Soak, will take a bit longer.', 'hardwater');
    say('jobs', 6, 11.5, jordan, 'Good call. Take your time, I would rather it be right than fast.');
    say('jobs', 2, 13.2, dana, 'Done at the Hendricks place. Added gutter cleaning on site, +$85.');
    say('jobs', 2, 13.5, riley, 'Love it. Logging it as an upsell for you.', 'upsell');
    say('jobs', 0, 9.3, tyler, 'Starting the Oak Street rental now. Ten windows, three screens.');

    say('scheduling', 11, 15.0, casey, 'Next week is posted on the board. Tell me by Monday if you need a swap.');
    say('scheduling', 11, 15.4, sam, 'Can I swap Wednesday with Kayla? Dentist in the morning.');
    say('scheduling', 11, 15.6, kayla, 'Works for me.');
    say('scheduling', 7, 8.0, casey, 'Thursday route changes because of the rain: Route 2 moves to Friday, Route 1 stays.');
    say('scheduling', 4, 16.2, jordan, 'Please put time off requests in the app, not by text. It keeps everything in one place.');
    say('scheduling', 1, 8.1, casey, 'Reminder: early start tomorrow for the Main Street storefront.', 'early');
    say('scheduling', 1, 8.3, chris, 'On it, see you at 5:45.');

    say('sales', 11, 9.8, riley, 'Three estimates went out yesterday, two already said yes. Great week for referrals.');
    say('sales', 8, 13.0, riley, 'Door hangers are printed. Who wants a stack for their route?');
    say('sales', 8, 13.4, jake, 'I will take fifty.');
    say('sales', 8, 13.5, maria, 'Same, fifty please.');
    say('sales', 4, 10.6, jordan, 'Reminder to always offer gutter cleaning and screens. It is the easiest add on and customers love it.', 'addon');
    say('sales', 2, 15.0, riley, 'Property manager on Willow Drive wants a quote for six buildings. Pricing it tonight.');
    say('sales', 0, 8.8, casey, 'Nice. Send me the numbers and I will check the crew time.');

    say('touchup', 10, 14.1, casey, 'Touch up at 12 Birch Court: streaks on the upstairs bathroom window. Who was on it?');
    say('touchup', 10, 14.5, andre, 'That was me. I will swing by tomorrow on my way in.');
    say('touchup', 7, 16.0, andre, 'Birch Court fixed, customer was happy. Photo attached to the job.');
    say('touchup', 4, 11.2, jordan, 'Two touch ups this week, both on screens. Check the corners before you pack up.');
    say('touchup', 2, 9.9, casey, 'New touch up: paint overspray on the garage window at 91 Linden. Needs the razor scraper.');
    say('touchup', 2, 10.2, sam, 'I can do it after lunch.', 'overspray');

    say('supplies', 12, 8.9, casey, 'Supply order goes in Friday. Post what you need here.');
    say('supplies', 12, 9.2, kayla, 'Need squeegee rubbers and two microfiber bundles.');
    say('supplies', 12, 9.5, luisOr(), 'Same on the rubbers, and a new bucket.');
    say('supplies', 9, 15.3, jordan, 'Order is in. It will land Tuesday.');
    say('supplies', 5, 10.0, tyler, 'We are down to one jug of soap in the shop. Can we add it to the next order?', 'soap');
    say('supplies', 5, 10.4, casey, 'Added. I also ordered extra extension poles.');
    say('supplies', 1, 14.0, casey, 'Supplies arrived. Everything is on the shelf by the roll up door.');
    function luisOr(){ return P('Luis Garcia', 11); }
    // One message was corrected after it went out, so the "Edited" label shows in the demo.
    msgs.forEach(function(m){ if(m.id === key.today) m.edited_at = at(0, 7.7); });

    // ---- Project channels ----
    var pMaple = ctx.id(), pOak = ctx.id(), pWillow = ctx.id();
    var projects = [
      { id: pMaple, name: 'Maple Ridge HOA', location: 'Maple Ridge, Demo City', status: 'active', created_at: at(9, 9), members: [me, casey, jordan, maria, jake, dana, riley] },
      { id: pWillow, name: 'Willow Drive Property Group', location: 'Willow Drive, Demo City', status: 'active', created_at: at(2, 15), members: [casey, riley, chris, tyler] },
      { id: pOak, name: 'Oak Street Storefront', location: 'Oak Street, Demo City', status: 'archived', created_at: at(21, 8), members: [me, casey, sam, kayla] }
    ];
    var m1 = 'pj-' + pMaple, m2 = 'pj-' + pWillow, m3 = 'pj-' + pOak;
    say(m1, 9, 9.2, riley, 'Kicking off the Maple Ridge HOA exterior wash. 24 homes, spread over three days.');
    say(m1, 9, 9.6, casey, 'Plan: Day 1 Birch and Cedar, Day 2 Maple, Day 3 Willow Way. Two trucks per day.', 'plan');
    say(m1, 8, 12.4, maria, 'Birch side done, 8 homes. Two gutters need repair, noted for the report.');
    say(m1, 8, 12.8, jordan, 'Great pace. Take photos of the gutters so we can quote the HOA.');
    say(m1, 6, 15.1, jake, 'Day 2 complete. One resident asked about a monthly plan, passing their number to Riley.');
    say(m1, 6, 15.5, riley, 'Got it, thanks Jake.');
    say(m1, 3, 11.0, dana, 'Final day started. The board president stopped by and said they love how it looks.');
    say(m1, 1, 16.3, casey, 'HOA signed off on everything. Invoice goes out tomorrow.', 'signoff');
    say(m1, 0, 8.5, jordan, 'Thanks everyone. Great job, this one could turn into a yearly contract.');
    say(m2, 2, 15.4, riley, 'Willow Drive: six buildings, about 210 windows. Walkthrough is tomorrow at 10.');
    say(m2, 2, 15.9, casey, 'I will join. Chris and Tyler, please bring the measuring wheel.');
    say(m2, 1, 11.6, chris, 'Walkthrough done. Buildings A to C are easy access, D to F need a lift.');
    say(m2, 1, 12.0, riley, 'Quote goes out tonight.');
    say(m3, 21, 8.4, casey, 'Oak Street storefront: early start Tuesday, ladders and cones please.');
    say(m3, 20, 7.5, sam, 'Wrapped up before they opened. The owner was impressed.');
    say(m3, 19, 9.0, jordan, 'Closing this project out. Thank you for the clean work.');

    // ---- Reactions (one row per person per emoji; the page also reads user_id when removing) ----
    var rx = [];
    function react(k, emoji, who){ rx.push({ id: ctx.id(), message_id: key[k], emoji: emoji, user_id: who.user_id, user_name: who.display_name, created_at: at(0, 6) }); }
    react('shout', '🔥', maria); react('shout', '🔥', jake); react('shout', '🙌', casey); react('shout', '👍', me); react('shout', '❤️', tyler);
    react('truckcheck', '✅', jake); react('truckcheck', '👍', dana); react('truckcheck', '✅', me);
    react('meeting', '👍', maria); react('meeting', '👍', chris); react('meeting', '☕', sam);
    react('today', '👀', kayla);
    react('hardwater', '💪', jordan); react('hardwater', '👍', dana);
    react('upsell', '🔥', jordan); react('upsell', '💪', casey); react('upsell', '🙌', me);
    react('addon', '👍', riley); react('addon', '✅', jake); react('addon', '👍', andre);
    react('overspray', '🙌', casey);
    react('soap', '👀', casey);
    react('signoff', '🎉', jordan); react('signoff', '🔥', maria); react('signoff', '🙌', riley); react('signoff', '👍', me);
    react('plan', '✅', maria);

    // ---- Direct messages with the persona ----
    var dms = [];
    function dm(d, h, from, to, text, unread){
      dms.push({ id: ctx.id(), sender_id: from.user_id, recipient_id: to.user_id, sender: from.display_name, text: text, attachments: [],
        created_at: at(d, h), read_at: unread ? null : at(Math.max(0, d - 0.01), h + 0.2), created_by: from.user_id, created_by_name: from.display_name });
    }
    // The persona's partners: a manager hears from the crew; a tech hears from the office and a teammate.
    var p1 = isTech ? jordan : casey, p2 = isTech ? casey : maria, p3 = isTech ? jake : riley;
    var t1 = [[9, 10.2, 0, 'Hey ' + myFirst + ', do you have a minute this week to go over the route changes?'],
      [9, 10.5, 1, 'Sure, I can talk at lunch.'],
      [9, 12.4, 0, 'Thanks. Main thing: the Thursday rain shuffle. I will send the new order.'],
      [4, 15.2, 1, 'Got the new order, looks good.'],
      [4, 15.4, 0, 'Perfect. Also, great job on the last three jobs, the reviews have been excellent.'],
      [1, 17.5, 0, 'Quick one: can you start at 5:45 tomorrow for the storefront?'],
      [0, 7.1, 0, 'Also bring the extra cones please. Thanks ' + myFirst + '!', true]];
    var t2 = [[7, 9.0, 0, 'Morning ' + myFirst + '. Did the soap order come in?'],
      [7, 9.3, 1, 'Not yet, expected Tuesday.'],
      [7, 9.4, 0, 'Okay. Let me know when it lands.'],
      [2, 14.0, 1, 'It landed. All on the shelf by the roll up door.'],
      [2, 14.1, 0, 'Perfect, thank you.']];
    var t3 = [[5, 16.0, 0, 'Hey ' + myFirst + ', could you cover a window job Saturday morning? Customer asked for you by name.'],
      [5, 16.4, 1, 'Probably yes, what is the address?'],
      [5, 16.6, 0, 'I will text it over. It is a two story, about 30 panes.'],
      [3, 8.8, 1, 'Confirmed for Saturday.'],
      [0, 6.9, 0, 'Thanks, that customer is a big referral source. Appreciate it!', true]];
    [[t1, p1], [t2, p2], [t3, p3]].forEach(function(pair){
      pair[0].forEach(function(r){ var fromThem = r[2] === 0; dm(r[0], r[1], fromThem ? pair[1] : me, fromThem ? me : pair[1], r[3], r[4] === true); });
    });

    // ---- A group chat the persona is in ----
    var gId = ctx.id(), g2 = ctx.id();
    var gOther = isTech ? [jake, dana, chris] : [casey, riley, maria];
    var gMembers = [me].concat(gOther);
    var groups = [{ id: gId, name: isTech ? 'Saturday Crew' : 'Leads Huddle', created_at: at(12, 9), created_by: gOther[0].user_id, created_by_name: gOther[0].display_name, members: gMembers },
      { id: g2, name: 'Rain Plan', created_at: at(7, 8), created_by: casey.user_id, created_by_name: casey.display_name, members: [me, casey, tyler] }];
    var gmsgs = [];
    function gm(gid, d, h, who, text){ gmsgs.push({ id: ctx.id(), group_id: gid, sender_id: who.user_id, sender: who.display_name, text: text, attachments: [], created_at: at(d, h), created_by: who.user_id, created_by_name: who.display_name }); }
    gm(gId, 12, 9.1, gOther[0], 'Made this group so we can sort out weekend coverage without cluttering the main channels.');
    gm(gId, 12, 9.5, gOther[1], 'Good idea. I can do Saturdays through the end of the month.');
    gm(gId, 12, 10.0, me, 'Count me in for the first two.');
    gm(gId, 9, 17.2, gOther[2], 'Anyone got a spare ladder for Saturday? Mine is at the shop.');
    gm(gId, 9, 17.6, gOther[0], 'I will bring the 24 footer.');
    gm(gId, 5, 8.0, gOther[1], 'Saturday plan: meet at the yard at 6:30, two trucks.');
    gm(gId, 2, 18.2, gOther[0], 'Great week everyone. See you Saturday.');
    gm(gId, 0, 6.6, gOther[2], 'Weather looks clear for Saturday. We are on.');
    gm(g2, 7, 8.2, casey, 'Rain plan for Thursday: Route 2 to Friday, indoor jobs only if it is wet.');
    gm(g2, 7, 8.5, tyler, 'Understood. I have two interior jobs I can slide in.');
    gm(g2, 7, 8.9, me, 'Works for me.');

    // ---- Pins and read receipts ----
    var pins = [
      { id: ctx.id(), conv: 'general', message_id: key.truckcheck, pinned_by: casey.user_id, pinned_by_name: casey.display_name, pinned_at: at(12, 17) },
      { id: ctx.id(), conv: 'general', message_id: key.meeting, pinned_by: jordan.user_id, pinned_by_name: jordan.display_name, pinned_at: at(3, 9.2) },
      { id: ctx.id(), conv: m1, message_id: key.plan, pinned_by: casey.user_id, pinned_by_name: casey.display_name, pinned_at: at(9, 10) },
      { id: ctx.id(), conv: 'supplies', message_id: key.soap, pinned_by: casey.user_id, pinned_by_name: casey.display_name, pinned_at: at(5, 10.6) }
    ];
    function dmConv(a, b){ var s = [a.user_id, b.user_id].sort(); return 'dm:' + s[0] + ':' + s[1]; }
    var reads = [];
    function rd(conv, who, d, h){ reads.push({ id: ctx.id(), conv: conv, user_id: who.user_id, read_at: at(d, h) }); }
    [casey, jordan, maria, jake, dana, riley].filter(function(p){ return p.user_id !== me.user_id; }).forEach(function(p, i){ rd('general', p, 0, 8 + i * 0.4); rd('jobs', p, 0, 9 + i * 0.3); });
    rd('general', me, 1, 18); rd('scheduling', casey, 0, 8.5); rd('scheduling', chris, 0, 9);
    rd(dmConv(me, p1), p1, 1, 18); rd(dmConv(me, p2), p2, 2, 14.5); rd(dmConv(me, p3), p3, 3, 9);
    rd('g:' + gId, gOther[0], 0, 7); rd('g:' + gId, gOther[1], 1, 8);
    rd(m1, maria, 0, 9); rd(m1, jordan, 0, 8.6);

    // ---- Notifications for the persona: a few unread, the rest read ----
    // Links as the database's triggers write them (hub_private.notify in the migrations): a chat notification names
    // its conversation, '#teamchat:<channel>', 'dm-<sender id>', 'gr-<group id>' or 'pj-<project id>'; a board one
    // names its item, '#boards?item=<id>'. Boards are for managers, so only they get board notifications; the same goes
    // for the weekly digest (hub_private.monday_digest sends it to hub_private.managers() only, the roles that can open it).
    var chat = function(conv){ return '#teamchat:' + conv; };
    var boardItem = (st.hub_board_items || []).filter(function(i){ return i.title === 'Callback About Skylight Cleaning Quote'; })[0]
      || (st.hub_board_items || []).filter(function(i){ return !i.done_at; })[0];
    var notes = isTech ? [
      ['mention', jordan.display_name + ' mentioned you in #jobs', '@' + myFirst + ' can you take the Cedar Lane job Saturday?', chat('jobs'), 0, 1.2, false],
      ['dm', 'New message from ' + p1.display_name, 'Also bring the extra cones please. Thanks ' + myFirst + '!', chat('dm-' + p1.user_id), 0, 7.1, false],
      ['shoutout', 'Shout out from ' + jordan.display_name, 'Five-star review from the Hendricks family. Great work.', '#heroclub', 1, 9.5, false],
      ['pto_decided', 'Time off approved', 'Your request for next Friday was approved by ' + casey.display_name + '.', '#timeoff', 2, 10, true],
      ['uniform_update', 'Uniform order delivered', '2 T-shirts, 1 hat · Pick them up in the shop.', '#uniforms', 3, 11, true],
      ['group', 'New message in Saturday Crew', gOther[2].display_name + ': Weather looks clear for Saturday.', chat('gr-' + gId), 0, 6.6, true],
      ['project', 'Added to Maple Ridge HOA', casey.display_name + ' added you to a project channel.', chat(m1), 9, 9.3, true]
    ] : [
      ['pto_request', 'Time off request from ' + maria.display_name, 'Friday, one day. Waiting for your review.', '#timeoff', 0, 8.2, false],
      ['mention', riley.display_name + ' mentioned you in #sales', '@' + myFirst + ' can you approve the Willow Drive pricing?', chat('sales'), 0, 8.6, false],
      ['dm', 'New message from ' + p1.display_name, 'Also bring the extra cones please. Thanks ' + myFirst + '!', chat('dm-' + p1.user_id), 0, 7.1, false],
      ['inspection', 'Truck 3 inspection needs review', 'Low tire pressure flagged on the morning check.', '#truckinspect', 1, 7.8, false],
      ['low_supply', 'Low on window soap', 'Down to one jug in the shop.', '#teamchat', 5, 10.1, true],
      ['bid_new', 'New bid request', 'Willow Drive Property Group asked for a six-building quote.', '#bids', 2, 15.2, true],
      ['urgent_announcement', 'Team meeting Friday at 7:30', 'In the shop. Coffee is on us.', '#announcements', 3, 8.6, true],
      ['shoutout', 'Shout out for ' + dana.display_name, 'Five-star review from the Hendricks family.', '#heroclub', 10, 9.6, true],
      ['digest', 'Your weekly digest is ready', 'Points, reviews and upsells for the week.', '#digest', 5, 7, true],
      ['group', 'New message in Leads Huddle', gOther[2].display_name + ': Weather looks clear for Saturday.', chat('gr-' + gId), 0, 6.6, true],
      ['project', 'New message in Maple Ridge HOA', jordan.display_name + ': Thanks everyone. Great job, this one could turn into a yearly contract.', chat(m1), 0, 8.5, true]
    ].concat(boardItem ? [
      ['board_item', firstName(boardItem.created_by_name) + ' added: ' + boardItem.title, 'In From others on your board', '#boards?item=' + boardItem.id, 0, 9.4, false]
    ] : []);
    var notifs = notes.map(function(n){
      var created = at(n[4], n[5]);
      return { id: ctx.id(), user_id: me.user_id, kind: n[0], title: n[1], body: n[2], url: n[3], ref: null, created_at: created,
        read_at: n[6] ? new Date(Math.min(now, Date.parse(created) + 3 * 3600e3)).toISOString() : null };
    }).sort(sorted);

    // ---- Write the store ----
    msgs.sort(sorted); dms.sort(sorted); gmsgs.sort(sorted);
    st.hub_messages = msgs;
    st.hub_message_reactions = rx;
    st.hub_direct_messages = dms;
    st.hub_group_messages = gmsgs;
    st.hub_chat_groups = groups.map(function(g){ return { id: g.id, name: g.name, created_at: g.created_at, created_by: g.created_by, created_by_name: g.created_by_name }; });
    st.hub_chat_group_members = [];
    groups.forEach(function(g){ g.members.forEach(function(u){ st.hub_chat_group_members.push({ id: ctx.id(), group_id: g.id, user_id: u.user_id, created_at: g.created_at }); }); });
    st.hub_chat_projects = projects.map(function(p){ return { id: p.id, name: p.name, location: p.location, status: p.status, created_at: p.created_at, created_by: casey.user_id, created_by_name: casey.display_name }; });
    st.hub_chat_project_members = [];
    projects.forEach(function(p){ uniq(p.members.map(function(u){ return u.user_id; })).forEach(function(uid){ st.hub_chat_project_members.push({ id: ctx.id(), project_id: p.id, user_id: uid, created_at: p.created_at }); }); });
    st.hub_chat_pins = pins.filter(function(p){ return p.message_id; });
    st.hub_chat_reads = reads;
    st.hub_notifications = notifs;
  }
  D.seeders.push(seedChat);

  // ---------- rpcs ----------
  function meOf(ctx){ return ctx.me; }
  function tbl(ctx, t){ return ctx.store[t] || (ctx.store[t] = []); }
  function stamp(){ return new Date().toISOString(); }
  function has(ctx, gid, uid){ return tbl(ctx, 'hub_chat_group_members').some(function(m){ return m.group_id === gid && m.user_id === uid; }); }
  function uniq(a){ return (a || []).filter(function(x, i, arr){ return x && arr.indexOf(x) === i; }); }
  function fail(msg){ throw new Error(msg); }

  // Say you have read a conversation (a channel name, "dm:<a>:<b>" or "g:<id>").
  D.rpcs.hub_chat_mark_read = function(args, ctx){
    var conv = args && args.p_conv; if(!conv) return null;
    var rows = tbl(ctx, 'hub_chat_reads'), mine = rows.filter(function(r){ return r.conv === conv && r.user_id === meOf(ctx).user_id; })[0];
    if(mine){ var old = Object.assign({}, mine); mine.read_at = stamp(); D.emit('hub_chat_reads', 'UPDATE', mine, old); }
    else { var row = { id: ctx.id(), conv: conv, user_id: meOf(ctx).user_id, read_at: stamp(), created_at: stamp() }; rows.push(row); D.emit('hub_chat_reads', 'INSERT', row, null); }
    return null;
  };
  // Mark everything the other person sent you as read.
  D.rpcs.hub_dm_mark_read = function(args, ctx){
    var other = args && args.p_other, n = 0;
    tbl(ctx, 'hub_direct_messages').forEach(function(r){
      if(r.sender_id === other && r.recipient_id === meOf(ctx).user_id && !r.read_at){ r.read_at = stamp(); n++; }
    });
    return n;
  };
  D.rpcs.hub_group_create = function(args, ctx){
    var name = String((args && args.p_name) || '').trim(); if(!name) fail('Give the group a name.');
    var id = ctx.id(), t = stamp(), uids = uniq([meOf(ctx).user_id].concat((args && args.p_members) || []));
    var g = { id: id, name: name.slice(0, 60), created_at: t, created_by: meOf(ctx).user_id, created_by_name: meOf(ctx).display_name };
    tbl(ctx, 'hub_chat_groups').push(g); D.emit('hub_chat_groups', 'INSERT', g, null);
    uids.forEach(function(u){ var m = { id: ctx.id(), group_id: id, user_id: u, created_at: t }; tbl(ctx, 'hub_chat_group_members').push(m); D.emit('hub_chat_group_members', 'INSERT', m, null); });
    return id;
  };
  D.rpcs.hub_group_add = function(args, ctx){
    var gid = args && args.p_group;
    if(!tbl(ctx, 'hub_chat_groups').some(function(g){ return g.id === gid; })) fail('That group no longer exists.');
    uniq(args.p_members).forEach(function(u){
      if(has(ctx, gid, u)) return;
      var m = { id: ctx.id(), group_id: gid, user_id: u, created_at: stamp() }; tbl(ctx, 'hub_chat_group_members').push(m); D.emit('hub_chat_group_members', 'INSERT', m, null);
    });
    return null;
  };
  D.rpcs.hub_group_rename = function(args, ctx){
    var g = tbl(ctx, 'hub_chat_groups').filter(function(x){ return x.id === (args && args.p_group); })[0];
    if(!g) fail('That group no longer exists.');
    var name = String(args.p_name || '').trim(); if(!name) fail('Give the group a name.');
    var old = Object.assign({}, g); g.name = name.slice(0, 60); D.emit('hub_chat_groups', 'UPDATE', g, old);
    return null;
  };
  // Leaving removes you; when the last member goes the group and its messages go with it.
  D.rpcs.hub_group_leave = function(args, ctx){
    var gid = args && args.p_group, mem = tbl(ctx, 'hub_chat_group_members');
    var mine = mem.filter(function(m){ return m.group_id === gid && m.user_id === meOf(ctx).user_id; })[0];
    if(mine){ mem.splice(mem.indexOf(mine), 1); D.emit('hub_chat_group_members', 'DELETE', null, mine); }
    if(!mem.some(function(m){ return m.group_id === gid; })){
      ctx.store.hub_chat_groups = tbl(ctx, 'hub_chat_groups').filter(function(g){ return g.id !== gid; });
      ctx.store.hub_group_messages = tbl(ctx, 'hub_group_messages').filter(function(m){ return m.group_id !== gid; });
    }
    return null;
  };
  // Create (p_id null) or update a project channel; returns its id.
  D.rpcs.hub_project_save = function(args, ctx){
    args = args || {}; var name = String(args.p_name || '').trim(); if(!name) fail('Give the project a name.');
    // The Workspace's projects (hub_projects) share this name on the server; that call carries an owner.
    if('p_owner' in args){
      var wp = tbl(ctx, 'hub_projects'), w = args.p_id ? wp.filter(function(x){ return x.id === args.p_id; })[0] : null;
      if(!w){ w = { id: ctx.id(), created_by: meOf(ctx).user_id, created_at: stamp() }; wp.push(w); }
      w.name = name.slice(0, 80); w.owner = args.p_owner || meOf(ctx).user_id; w.members = args.p_members || []; w.due = args.p_due || null; w.status = args.p_status || 'active'; w.updated_at = stamp();
      return w.id;
    }
    var status = args.p_status === 'archived' ? 'archived' : 'active', rows = tbl(ctx, 'hub_chat_projects');
    var p = args.p_id ? rows.filter(function(x){ return x.id === args.p_id; })[0] : null;
    if(p){
      var old = Object.assign({}, p); p.name = name.slice(0, 80); p.location = String(args.p_location || '').slice(0, 120); p.status = status;
      D.emit('hub_chat_projects', 'UPDATE', p, old); return p.id;
    }
    p = { id: ctx.id(), name: name.slice(0, 80), location: String(args.p_location || '').slice(0, 120), status: status, created_at: stamp(), created_by: meOf(ctx).user_id, created_by_name: meOf(ctx).display_name };
    rows.push(p); D.emit('hub_chat_projects', 'INSERT', p, null);
    return p.id;
  };
  D.rpcs.hub_project_team = function(args, ctx){
    args = args || {}; var pid = args.p_project, mem = tbl(ctx, 'hub_chat_project_members');
    if(!tbl(ctx, 'hub_chat_projects').some(function(p){ return p.id === pid; })) fail('That project no longer exists.');
    uniq(args.p_add).forEach(function(u){
      if(mem.some(function(m){ return m.project_id === pid && m.user_id === u; })) return;
      var m = { id: ctx.id(), project_id: pid, user_id: u, created_at: stamp() }; mem.push(m); D.emit('hub_chat_project_members', 'INSERT', m, null);
    });
    (args.p_remove || []).forEach(function(u){
      var m = mem.filter(function(x){ return x.project_id === pid && x.user_id === u; })[0];
      if(m){ mem.splice(mem.indexOf(m), 1); D.emit('hub_chat_project_members', 'DELETE', null, m); }
    });
    return null;
  };
  // Edit and delete a message, with the live rules (migration chat_edit_delete): your own message only for an edit;
  // your own or, for an admin, anyone's for a delete; only messages you can read. A delete is soft: the row stays with
  // blank text and no photos, its reactions and pins go, and notifications about it say "Message Deleted" and count as read.
  var MSG_TABLE = { channel: 'hub_messages', dm: 'hub_direct_messages', group: 'hub_group_messages' };
  function chatMsg(args, ctx){
    var t = MSG_TABLE[args && args.p_kind]; if(!t) fail('Unknown kind of message');
    var me = meOf(ctx), id = String(args.p_id || '');
    var m = tbl(ctx, t).filter(function(r){ return String(r.id) === id; })[0];
    if(m && t === 'hub_direct_messages' && m.sender_id !== me.user_id && m.recipient_id !== me.user_id) m = null;
    if(m && t === 'hub_group_messages' && !has(ctx, m.group_id, me.user_id)) m = null;
    if(!m) fail('That message is no longer here');
    return { table: t, row: m };
  }
  function chatNotes(ctx, id, patch){
    tbl(ctx, 'hub_notifications').forEach(function(n){
      if(String(n.ref || '') !== id || !/^(dm|group|mention|project)$/.test(n.kind)) return;
      var old = Object.assign({}, n); Object.assign(n, patch(n)); D.emit('hub_notifications', 'UPDATE', n, old);
    });
  }
  D.rpcs.hub_chat_edit = function(args, ctx){
    var f = chatMsg(args, ctx), m = f.row, t = String(args.p_text == null ? '' : args.p_text);
    if(m.sender_id !== meOf(ctx).user_id) fail('You can only edit your own messages');
    if(m.deleted_at) fail('That message was deleted');
    if(t.length > 4000) fail('Keep it under 4,000 characters');
    if(!t.trim() && !(m.attachments || []).length) fail('A message can\u2019t be empty. Delete it instead.');
    if(/^pj-/.test(m.channel || '') && !tbl(ctx, 'hub_chat_projects').some(function(p){ return 'pj-' + p.id === m.channel && p.status === 'active'; })) fail('This project is archived');
    if(m.text !== t){ var old = Object.assign({}, m); m.text = t; m.edited_at = stamp(); D.emit(f.table, 'UPDATE', m, old); }
    chatNotes(ctx, String(m.id), function(){ return { body: (t.trim().slice(0, 200) || 'Sent a photo') }; });
    return null;
  };
  D.rpcs.hub_chat_delete = function(args, ctx){
    var f = chatMsg(args, ctx), m = f.row, me = meOf(ctx), id = String(m.id);
    if(m.deleted_at) return null;
    if(m.sender_id !== me.user_id && me.role !== 'admin') fail('You can only delete your own messages');
    var old = Object.assign({}, m);
    m.text = ''; m.attachments = []; m.deleted_at = stamp(); m.deleted_by = me.user_id;
    if(f.table === 'hub_direct_messages' && !m.read_at) m.read_at = stamp();
    D.emit(f.table, 'UPDATE', m, old);
    if(f.table === 'hub_messages'){
      var rx = tbl(ctx, 'hub_message_reactions');
      for(var i = rx.length - 1; i >= 0; i--) if(String(rx[i].message_id) === id){ var gone = rx.splice(i, 1)[0]; D.emit('hub_message_reactions', 'DELETE', null, gone); }
    }
    var pins = tbl(ctx, 'hub_chat_pins');
    for(var j = pins.length - 1; j >= 0; j--) if(String(pins[j].message_id) === id){ var p = pins.splice(j, 1)[0]; D.emit('hub_chat_pins', 'DELETE', null, p); }
    chatNotes(ctx, id, function(n){ return { body: 'Message Deleted', read_at: n.read_at || stamp() }; });
    return null;
  };

  // ---------- triggers ----------
  // A weather call (hub_calendar_events, type 'weather') tells every active staff member but the caller, as the live
  // trigger hub_private.on_calendar_event does (migrations hub_weather_days / hub_weather_delays).
  D.afterInsert = D.afterInsert || {};
  D.afterInsert.hub_calendar_events = function(row, ctx){
    var d = (row && row.data) || {};
    if(d.type !== 'weather' || !ctx) return;
    var reason = String(d.reasonLabel || '').trim() || 'Weather', title;
    var hm = /^(\d{2}):(\d{2})$/.exec(d.startTime || '');
    if(d.scope === 'delay' && hm){ var h = +hm[1]; title = 'Delayed start: work starts at ' + ((h % 12) || 12) + ':' + hm[2] + ' ' + (h >= 12 ? 'PM' : 'AM'); }
    else if(d.scope === 'half') title = 'Weather: work called off for the rest of the day';
    else title = 'Weather day: work called off';
    var day = /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? new Date(d.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '') : 'some days';
    var body = day + ' · ' + reason + (String(d.note || '').trim() ? ' · ' + String(d.note).trim().slice(0, 140) : '');
    var rows = tbl(ctx, 'hub_notifications'), t = stamp();
    uniq(ctx.staff.filter(function(s){ return s.active !== false && s.user_id !== row.created_by; }).map(function(s){ return s.user_id; })).forEach(function(uid){
      var n = { id: ctx.id(), user_id: uid, kind: 'weather_day', title: title.slice(0, 200), body: body.slice(0, 500), url: '#home', ref: String(row.id || ''), created_at: t, read_at: null };
      rows.push(n); D.emit('hub_notifications', 'INSERT', n, null);
    });
  };

  // Server-only: phone push needs a real browser subscription and removing a person needs the real login system.
  D.rpcs.hub_push_subscribe = function(){ D.unavailable('phone notifications'); fail('Not available in the demo'); };
  D.rpcs.hub_delete_staff = function(){ D.unavailable('removing people'); fail('Not available in the demo'); };
})(typeof window !== 'undefined' ? window : globalThis);
