// Demo mode: sample boards (guest demo plan Task 5).
// Tables: hub_boards, hub_board_groups, hub_board_columns, hub_board_items (values per column id in `vals`), hub_board_comments,
// hub_board_activity. Rpcs: every hub_board_* the Boards page calls, acting on ctx.store the way the server functions do.
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  var T = { b: 'hub_boards', g: 'hub_board_groups', c: 'hub_board_columns', i: 'hub_board_items', m: 'hub_board_comments', a: 'hub_board_activity' };

  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function rows(ctx, t){ return ctx.store[t] || (ctx.store[t] = []); }
  function find(ctx, t, id){ return rows(ctx, t).filter(function(r){ return r.id === id; })[0] || null; }
  function hoursAgo(ctx, h){ return new Date(ctx.now.getTime() - h * 3600e3).toISOString(); }
  function nowIso(ctx){ return new Date().toISOString(); }
  function staffBy(ctx, uid){ return ctx.staff.filter(function(s){ return s.user_id === uid; })[0] || null; }
  function isMgr(s){ return !!s && s.active !== false && (s.role === 'admin' || s.role === 'manager'); }
  function byRole(ctx, role){ return ctx.staff.filter(function(s){ return s.role === role; })[0]; }
  function lab(id, name, color, done){ return { id: id, name: name, color: color, done: !!done }; }
  function ymd(v){ return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + 'T00:00:00Z')); }

  var STATUS = [lab('st-ns', 'Not started', '#757575'), lab('st-wip', 'Working on it', '#fdab3d'), lab('st-stuck', 'Stuck', '#df2f4a'), lab('st-done', 'Done', '#00c875', true)];
  var PRIORITY = [lab('pr-urgent', 'Urgent', '#bb3354'), lab('pr-high', 'High', '#ff6d3b'), lab('pr-med', 'Medium', '#ffcb00'), lab('pr-low', 'Low', '#a1e3f6')];

  // ---------- builders ----------
  function addBoard(ctx, name, owner, ownerName, daysOld){
    var b = { id: ctx.id(), owner: owner, owner_name: ownerName, name: name, archived: false, created_at: ctx.iso(-daysOld, 8), updated_at: ctx.iso(-1, 8) };
    rows(ctx, T.b).push(b); return b;
  }
  function addGroup(ctx, board, name, color, kind, pos){
    var g = { id: ctx.id(), board_id: board.id, name: name, color: color, kind: kind || 'normal', pos: pos, collapsed_default: false, created_at: board.created_at };
    rows(ctx, T.g).push(g); return g;
  }
  function addCol(ctx, board, builtin, type, title, settings, pos){
    var c = { id: ctx.id(), board_id: board.id, builtin: builtin, type: type, title: title, settings: settings || {}, pos: pos, hidden: false, created_at: board.created_at };
    rows(ctx, T.c).push(c); return c;
  }
  function defaultCols(ctx, board, withPerson){
    var o = {};
    o.status = addCol(ctx, board, 'status', 'label', 'Status', { labels: clone(STATUS) }, 1);
    o.priority = addCol(ctx, board, 'priority', 'label', 'Priority', { labels: clone(PRIORITY) }, 2);
    o.due = addCol(ctx, board, 'due', 'date', 'Due Date', {}, 3);
    if(withPerson) o.person = addCol(ctx, board, null, 'person', 'Assigned To', {}, 4);
    o.notes = addCol(ctx, board, 'notes', 'longtext', 'Notes', {}, 5);
    if(withPerson) o.hours = addCol(ctx, board, null, 'number', 'Est. Hours', {}, 6);
    return o;
  }

  // spec: {g, t, st, pr, due (days from today), note, by (staff), person, hours, age (days since created), doneH (hours since done),
  //        steps [[text, done]], repeat, isNew, comments [[staff, text, hoursAgo]], doneBy {who, prev}}
  function addItem(ctx, board, cols, groups, s){
    var vals = {};
    if(s.st) vals[cols.status.id] = s.st;
    if(s.pr && cols.priority) vals[cols.priority.id] = s.pr;
    if(s.due != null) vals[cols.due.id] = ctx.day(s.due);
    if(s.note) vals[cols.notes.id] = s.note;
    if(s.person && cols.person) vals[cols.person.id] = s.person.user_id;
    if(s.hours != null && cols.hours) vals[cols.hours.id] = s.hours;
    var by = s.by || staffBy(ctx, board.owner) || ctx.staff[0];
    var created = hoursAgo(ctx, (s.age == null ? 6 : s.age) * 24 + 3);
    var done = s.doneH != null ? hoursAgo(ctx, s.doneH) : null;
    var grp = groups[s.g];
    var pos = rows(ctx, T.i).filter(function(x){ return x.board_id === board.id && x.group_id === grp.id; }).length + 1;
    var it = {
      id: ctx.id(), board_id: board.id, group_id: grp.id, title: s.t, vals: vals, pos: pos, created_by: by.user_id, created_by_name: by.display_name,
      done_at: done, created_at: created, updated_at: done || hoursAgo(ctx, Math.max(1, (s.age || 1) * 8)), updated_by: by.user_id,
      checklist: (s.steps || []).map(function(x, k){ return { id: 'ck' + k + ctx.id().slice(0, 4), t: x[0], done: !!x[1] }; }),
      repeat: s.repeat ? { every: s.repeat } : null, cover: null, checkin_new: !!s.isNew,
      done_by: null, done_by_name: null, done_prev: null
    };
    if(s.doneBy){ it.done_by = s.doneBy.who.user_id; it.done_by_name = s.doneBy.who.display_name; it.done_prev = s.doneBy.prev; }
    rows(ctx, T.i).push(it);
    // History: made, then the status moves it went through.
    var act = function(actor, kind, data, at){ rows(ctx, T.a).push({ id: ctx.id(), item_id: it.id, actor: actor.user_id, actor_name: actor.display_name, kind: kind, data: data, created_at: at }); };
    act(by, 'created', { section: grp.name }, created);
    if(s.due != null) act(by, 'due', { from: null, to: ctx.day(s.due) }, hoursAgo(ctx, (s.age || 1) * 24 + 2));
    var owner = staffBy(ctx, board.owner) || by;
    if(s.st === 'st-wip' || s.st === 'st-stuck') act(owner, 'status', { from: 'st-ns', to: s.st }, hoursAgo(ctx, Math.max(2, (s.age || 1) * 12)));
    if(done){
      act(s.doneBy ? s.doneBy.who : owner, 'status', { from: s.doneBy ? s.doneBy.prev : 'st-wip', to: 'st-done' }, done);
      act(s.doneBy ? s.doneBy.who : owner, 'done', {}, done);
    }
    (s.comments || []).forEach(function(c){
      rows(ctx, T.m).push({ id: ctx.id(), item_id: it.id, author: c[0].user_id, author_name: c[0].display_name, body: c[1], attachments: [], mentions: c[3] || [], created_at: hoursAgo(ctx, c[2]), edited_at: null });
    });
    return it;
  }

  // ---------- seed ----------
  function seedBoards(ctx){
    var s = ctx.store;
    [T.b, T.g, T.c, T.i, T.m, T.a].forEach(function(t){ s[t] = []; });
    var jordan = ctx.staff.filter(function(x){ return x.role === 'admin'; })[0];
    var casey = byRole(ctx, 'manager'), riley = byRole(ctx, 'sales'), techs = ctx.techs || [];
    if(!jordan || !casey) return;
    var maria = techs[0] || riley, jake = techs[1] || riley, dana = techs[2] || riley;
    var me = ctx.me && ctx.me.user_id ? (staffBy(ctx, ctx.me.user_id) || jordan) : jordan;
    var mgrA = me.role === 'admin' || me.role === 'manager' ? me : jordan;
    var mgrB = mgrA.user_id === jordan.user_id ? casey : jordan;
    var UP = 'st-ns', WIP = 'st-wip', STK = 'st-stuck', DN = 'st-done';

    // --- Board 1: the signed-in manager's own board ---
    var b1 = addBoard(ctx, firstName(mgrA) + '’s Board', mgrA.user_id, mgrA.display_name, 60);
    var g1 = { inbox: addGroup(ctx, b1, 'From others', '#a25ddc', 'inbox', 0), week: addGroup(ctx, b1, 'This Week', '#579bfc', 'normal', 1), next: addGroup(ctx, b1, 'Next Up', '#fdab3d', 'normal', 2), done: addGroup(ctx, b1, 'Done', '#00c875', 'normal', 3) };
    var c1 = defaultCols(ctx, b1, true);
    var bs1 = [
      { g: 'inbox', t: 'Approve Overtime for the Gutter Rush', st: UP, pr: 'pr-high', due: 1, by: mgrB, age: 1, note: 'Three techs want the Saturday shift. OK to approve up to 6 hours each?', comments: [[mgrB, 'Rush orders are up 30% since the storm. I think we need the hours.', 5]] },
      { g: 'inbox', t: 'Reorder Squeegee Handles and Scrubbers', st: WIP, pr: 'pr-med', due: 3, by: riley || mgrB, age: 2, note: 'Down to two boxes. Supplier ships in 3 days.' },
      { g: 'inbox', t: 'Callback About Skylight Cleaning Quote', st: UP, pr: 'pr-urgent', due: 0, by: riley || mgrB, age: 0, isNew: true, note: 'Customer asked for a call before noon.' },
      { g: 'week', t: 'Review Weekly Upsell Numbers', st: WIP, pr: 'pr-high', due: 0, age: 4, person: mgrA, hours: 1.5, comments: [[mgrA, 'Pulled the crew numbers. Maria and Jake are leading again.', 20], [mgrB, 'Nice. Let’s call it out at the Friday huddle.', 18]] },
      { g: 'week', t: 'Fix Route Overlap on Thursday Schedule', st: STK, pr: 'pr-urgent', due: -2, age: 6, person: mgrB, hours: 3, note: 'Two crews are booked on the same street at 10am. Waiting on the customer to confirm a new window.', comments: [[mgrB, 'Left a voicemail for the second customer.', 30], [mgrA, 'Try texting them. They answer faster.', 26]] },
      { g: 'week', t: 'Sign Off Truck 4 Repair Estimate', st: UP, pr: 'pr-high', due: 2, age: 3, person: mgrA, hours: 0.5, steps: [['Compare against second quote', true], ['Check warranty status', false], ['Approve with the shop', false]] },
      { g: 'week', t: 'Send Crew the Spring Training Dates', st: WIP, pr: 'pr-med', due: 4, age: 5, person: mgrB, hours: 2, steps: [['Pick two Saturdays', true], ['Book the classroom', true], ['Email the crew', false]] },
      { g: 'week', t: 'Update the Safety Checklist Form', st: UP, pr: 'pr-low', due: 6, age: 9, person: mgrA, hours: 1 },
      { g: 'next', t: 'Plan the Holiday Lights Install Offer', st: UP, pr: 'pr-med', due: 12, age: 14, hours: 4, note: 'Bundle with gutter cleaning. Draft pricing and a flyer.' },
      { g: 'next', t: 'Interview Two Tech Candidates', st: UP, pr: 'pr-high', due: 9, age: 8, person: mgrB, hours: 3 },
      { g: 'next', t: 'Quarterly Equipment Audit', st: UP, pr: 'pr-low', due: 20, age: 25, repeat: 'month', hours: 5, note: 'Ladders, poles, pressure washers, and the drone.' },
      { g: 'next', t: 'Renew Van Insurance', st: STK, pr: 'pr-high', due: 7, age: 11, hours: 1, note: 'Waiting on the agent’s renewal quote.' },
      { g: 'done', t: 'Finalize Month-End Payroll Notes', st: DN, pr: 'pr-high', due: 0, age: 3, doneH: 3, person: mgrA, hours: 2 },
      { g: 'done', t: 'Post the Weekly Shop Schedule', st: DN, pr: 'pr-med', due: 0, age: 2, doneH: 10, person: mgrB, repeat: 'week', hours: 1 },
      { g: 'done', t: 'Book the Pressure Washer Service', st: DN, pr: 'pr-med', due: -4, age: 12, doneH: 5 * 24, person: mgrA },
      { g: 'done', t: 'Order Spring Uniform Shirts', st: DN, pr: 'pr-low', due: -10, age: 20, doneH: 12 * 24, person: mgrB },
      { g: 'done', t: 'Weekly Crew Meeting Agenda', st: DN, pr: 'pr-low', due: -7, age: 14, doneH: 8 * 24, person: mgrA, repeat: 'week' }
    ];
    bs1.forEach(function(x){ addItem(ctx, b1, c1, g1, x); });

    // Hero Club gift orders, the way the Hero Club site sends them (Home's Holiday Rush card reads these).
    [
      { h: 3, t: 'Gift: Bronze for Wayne Martin (from Margaret Martin)', who: 'Margaret Martin, 919-555-0142, margaret@example.com',
        n: 'GIFT ORDER. Do not contact the recipient before 2026-12-25.\nNext: confirm we can service the home, then send the buyer an invoice for $733.50 one-time (10% holiday offer, regularly $815).\nFor: Wayne Martin\nTheir home: 1623 Park Drive, Raleigh, NC 27605\nPlan: Bronze, home up to 2,500 sq ft\nDeliver on: 2026-12-25' },
      { h: 27, t: 'Gift: Silver for Michael Fath (from Kim)', who: 'Kim, 847-555-0102, kim@example.com', steps: [['hr-verified', 'Verified', true]],
        n: 'GIFT ORDER. Do not contact the recipient before 2026-12-25.\nNext: confirm we can service the home, then send the buyer an invoice for $1,485 one-time (10% holiday offer, regularly $1,650).\nFor: Michael Fath\nTheir home: 1008 Staffield Lane, Chapel Hill, NC 27516\nPlan: Silver, home 2,501 to 3,500 sq ft\nDeliver on: 2026-12-25' },
      { h: 50, t: 'Holiday plan: Bronze for Marc E Roth (own home)', who: 'Marc E Roth, 919-555-0140, marc@example.com', steps: [['hr-verified', 'Verified', true], ['hr-invoice', 'Invoice sent', true]],
        n: "HOLIDAY OFFER ORDER FOR THE BUYER'S OWN HOME. Not a gift: no certificate and no surprise.\nNext: confirm we can service the home, then send the buyer an invoice for $900 one-time (10% holiday offer, regularly $1,000).\nHome: 106 Millingport Court, Chapel Hill, NC 27517\nPlan: Bronze, home 2,501 to 3,500 sq ft\nStart on or after: 2026-12-15" }
    ].forEach(function(o){
      var vals = {}; vals[c1.notes.id] = o.n; vals[c1.status.id] = UP;
      var at = hoursAgo(ctx, o.h);
      var it = { id: ctx.id(), board_id: b1.id, group_id: g1.inbox.id, title: o.t, vals: vals, pos: -o.h, created_by: null, created_by_name: 'Hero Club site',
        done_at: null, created_at: at, updated_at: at, updated_by: null, checklist: (o.steps || []).map(function(x){ return { id: x[0], t: x[1], done: x[2] }; }),
        repeat: null, cover: null, checkin_new: o.h < 24, done_by: null, done_by_name: null, done_prev: null };
      rows(ctx, T.i).push(it);
      rows(ctx, T.a).push({ id: ctx.id(), item_id: it.id, actor: null, actor_name: 'Hero Club site', kind: 'created', data: { section: g1.inbox.name }, created_at: at });
      (o.steps || []).forEach(function(x, k){ rows(ctx, T.a).push({ id: ctx.id(), item_id: it.id, actor: mgrA.user_id, actor_name: mgrA.display_name, kind: 'step_done', data: { step: x[1] }, created_at: hoursAgo(ctx, o.h - 2 - k * 3) }); });
    });

    // --- Board 2: the other manager's board (the signed-in manager can add to it and mark things done for them) ---
    var b2 = addBoard(ctx, firstName(mgrB) + '’s Board', mgrB.user_id, mgrB.display_name, 55);
    var g2 = { inbox: addGroup(ctx, b2, 'From others', '#a25ddc', 'inbox', 0), ops: addGroup(ctx, b2, 'Field Ops', '#579bfc', 'normal', 1), cust: addGroup(ctx, b2, 'Customers & Sales', '#fdab3d', 'normal', 2), done: addGroup(ctx, b2, 'Done', '#00c875', 'normal', 3) };
    var c2 = defaultCols(ctx, b2, false);
    var bs2 = [
      { g: 'inbox', t: 'Pick Up Replacement Extension Pole', st: UP, pr: 'pr-med', due: 1, by: mgrA, age: 1, note: 'Supply store has it on hold under the shop name.', comments: [[mgrA, 'Dropping this here since you pass the store on Tuesday.', 6]] },
      { g: 'inbox', t: 'Call Back the Hartwell HOA About Spring Service', st: WIP, pr: 'pr-high', due: 2, by: mgrA, age: 2 },
      { g: 'inbox', t: 'Restock Gutter Guard Screws', st: UP, pr: 'pr-low', due: 5, by: riley || mgrA, age: 3 },
      { g: 'ops', t: 'Re-Check Ladder Inspection Tags', st: UP, pr: 'pr-high', due: 0, age: 4, steps: [['Truck 1 and 2', true], ['Truck 3 and 4', false], ['Truck 5 and 6', false]] },
      { g: 'ops', t: 'Schedule Drone Roof Survey Training', st: WIP, pr: 'pr-med', due: 8, age: 7, note: 'Dana is pilot certified and can lead it.' },
      { g: 'ops', t: 'Wash the Shop Trailer', st: UP, pr: 'pr-low', due: -1, age: 6, comments: [[mgrB, 'Slipped from last week. Anyone free after lunch?', 28]] },
      { g: 'cust', t: 'Send Proposal to Lakeside Dental', st: WIP, pr: 'pr-high', due: 3, age: 5, note: 'Windows plus pressure washing the walkway.', comments: [[riley || mgrB, 'They want it by Thursday. I have the measurements.', 40]] },
      { g: 'cust', t: 'Follow Up on the Maple Street Quote', st: STK, pr: 'pr-med', due: -3, age: 12, note: 'No answer yet. Try one more time, then close it out.' },
      { g: 'cust', t: 'Review Last Month’s Five-Star Reviews', st: UP, pr: 'pr-low', due: 10, age: 15 },
      { g: 'done', t: 'Replace Cracked Ladder Rung on Truck 2', st: DN, pr: 'pr-urgent', due: -2, age: 6, doneBy: { who: mgrA, prev: 'st-wip' }, doneH: 2, comments: [[mgrA, 'Swapped the rung and tagged the ladder as fixed.', 2]] },
      { g: 'done', t: 'Confirm Holiday Schedule With Crew', st: DN, pr: 'pr-med', due: -6, age: 10, doneH: 6 * 24 },
      { g: 'done', t: 'Update the Service Price Sheet', st: DN, pr: 'pr-med', due: -12, age: 18, doneH: 9 * 24 }
    ];
    bs2.forEach(function(x){ addItem(ctx, b2, c2, g2, x); });

    // --- Board 3: the shared shop board (no single owner; admins keep it tidy) ---
    var b3 = addBoard(ctx, 'Shop Board', null, 'Whole Team', 70);
    var g3 = { inbox: addGroup(ctx, b3, 'From others', '#a25ddc', 'inbox', 0), shop: addGroup(ctx, b3, 'Shop Tasks', '#579bfc', 'normal', 1), fleet: addGroup(ctx, b3, 'Trucks & Equipment', '#fdab3d', 'normal', 2), done: addGroup(ctx, b3, 'Done', '#00c875', 'normal', 3) };
    var c3 = defaultCols(ctx, b3, false);
    var bs3 = [
      { g: 'shop', t: 'Clean Out the Supply Closet', st: UP, pr: 'pr-low', due: 5, by: mgrB, age: 6 },
      { g: 'shop', t: 'Replace the Break Room Water Filter', st: WIP, pr: 'pr-med', due: 1, by: mgrA, age: 3, comments: [[maria, 'The old one is leaking a little at the base.', 22]] },
      { g: 'shop', t: 'Label the New Shelving Bays', st: UP, pr: 'pr-low', due: 8, by: mgrB, age: 9 },
      { g: 'fleet', t: 'Oil Change for Truck 3', st: UP, pr: 'pr-high', due: 2, by: mgrB, age: 4 },
      { g: 'fleet', t: 'Replace Pressure Washer Hose', st: STK, pr: 'pr-high', due: -1, by: jake || mgrB, age: 5, note: 'Waiting on the hose to come in.' },
      { g: 'fleet', t: 'Charge and Test All Drone Batteries', st: UP, pr: 'pr-med', due: 0, by: dana || mgrB, age: 2, repeat: 'week' },
      { g: 'done', t: 'Restock First Aid Kits in Every Truck', st: DN, pr: 'pr-med', due: -3, by: mgrA, age: 8, doneH: 30 },
      { g: 'done', t: 'Haul Away Old Ladders', st: DN, pr: 'pr-low', due: -9, by: mgrB, age: 16, doneH: 7 * 24 }
    ];
    bs3.forEach(function(x){ addItem(ctx, b3, c3, g3, x); });

    // --- A sample project (Workspace > Projects): tasks from all three boards tagged to it, so its flow has branches to show ---
    var proj = { id: ctx.id(), name: 'Spring Rush Prep', owner: mgrA.user_id, members: [mgrB.user_id, maria.user_id].filter(Boolean), due: ctx.day(18), status: 'active',
      created_by: mgrA.user_id, created_at: ctx.iso(-20, 9), updated_at: ctx.iso(-1, 9) };
    s.hub_projects = [proj];
    var inProj = ['Sign Off Truck 4 Repair Estimate', 'Send Crew the Spring Training Dates', 'Update the Safety Checklist Form', 'Interview Two Tech Candidates', 'Renew Van Insurance',
      'Re-Check Ladder Inspection Tags', 'Schedule Drone Roof Survey Training', 'Wash the Shop Trailer', 'Oil Change for Truck 3', 'Replace Pressure Washer Hose',
      'Order Spring Uniform Shirts', 'Book the Pressure Washer Service', 'Restock First Aid Kits in Every Truck'];
    rows(ctx, T.i).forEach(function(it){ if(inProj.indexOf(it.title) >= 0) it.project_id = proj.id; });
  }
  function firstName(p){ return String((p && p.display_name) || '').split(' ')[0] || 'My'; }
  D.seeders.push(seedBoards);

  // ---------- rpcs ----------
  var NOT_MGR = 'Boards are for the management team.';
  function me(ctx){ var m = ctx.me; if(!m || !isMgr(staffBy(ctx, m.user_id))) throw new Error(NOT_MGR); return m; }
  function myName(ctx){ var s = staffBy(ctx, ctx.me.user_id); return s ? s.display_name : ''; }
  function getItem(ctx, id){
    var it = find(ctx, T.i, id); if(!it) throw new Error('That item doesn’t exist.');
    var b = find(ctx, T.b, it.board_id); if(b && b.archived) throw new Error('This board is archived.');
    return { it: it, board: b };
  }
  function colsOf(ctx, boardId){ return rows(ctx, T.c).filter(function(c){ return c.board_id === boardId; }); }
  function builtinCol(ctx, boardId, k){ return colsOf(ctx, boardId).filter(function(c){ return c.builtin === k; })[0] || null; }
  function labelsOf(col){ return (col && col.settings && Array.isArray(col.settings.labels)) ? col.settings.labels : []; }
  function isDone(ctx, it){ var st = builtinCol(ctx, it.board_id, 'status'); var l = st && labelsOf(st).filter(function(x){ return x.id === it.vals[st.id]; })[0]; return !!(l && l.done); }
  function ownerGone(ctx, board){ var s = board && board.owner ? staffBy(ctx, board.owner) : null; return !isMgr(s); }
  function isAdmin(ctx){ var s = staffBy(ctx, ctx.me.user_id); return !!s && s.role === 'admin'; }
  function nextPos(ctx, boardId, groupId){
    var p = rows(ctx, T.i).filter(function(i){ return i.board_id === boardId && i.group_id === groupId; }).map(function(i){ return Number(i.pos) || 0; });
    return (p.length ? Math.max.apply(null, p) : 0) + 1;
  }
  function logAct(ctx, itemId, kind, data){
    var row = { id: ctx.id(), item_id: itemId, actor: ctx.me.user_id, actor_name: myName(ctx), kind: kind, data: data || {}, created_at: nowIso(ctx) };
    rows(ctx, T.a).push(row); D.emit(T.a, 'INSERT', row, null); return row;
  }
  function save(ctx, it, mut){
    var old = clone(it); mut(it);
    it.updated_at = nowIso(ctx); it.updated_by = ctx.me.user_id;
    D.emit(T.i, 'UPDATE', it, old);
  }
  // Keeps done_at in step with Status (and drops the "done by" byline when an item is reopened).
  function syncDone(ctx, it){
    var d = isDone(ctx, it);
    if(d && !it.done_at) it.done_at = nowIso(ctx);
    if(!d){ it.done_at = null; it.done_by = null; it.done_by_name = null; it.done_prev = null; }
    return d;
  }
  function checkVal(ctx, col, v){
    var t = typeof v, what = '“' + col.title + '”';
    if(v === null || v === undefined) return null;
    switch(col.type){
      case 'text': case 'longtext':
        if(t !== 'string') throw new Error(what + ' needs text.');
        if(v.length > (col.type === 'text' ? 2000 : 20000)) throw new Error(what + ' is too long.');
        return v.trim() === '' ? null : v;
      case 'label':
        if(t !== 'string' || !labelsOf(col).some(function(l){ return l.id === v; })) throw new Error(what + ' needs one of its labels.');
        return v;
      case 'dropdown':
        if(!Array.isArray(v) || v.some(function(x){ return !labelsOf(col).some(function(l){ return l.id === x; }); })) throw new Error(what + ' needs labels from its list.');
        return v.length ? v : null;
      case 'person':
        if(t !== 'string' || !isMgr(staffBy(ctx, v))) throw new Error(what + ' needs a management member.');
        return v;
      case 'date':
        if(!ymd(v)) throw new Error(what + ' needs a date (YYYY-MM-DD).');
        return v;
      case 'daterange':
        if(!v || !ymd(v.from) || !ymd(v.to)) throw new Error(what + ' needs two dates.');
        return { from: v.from, to: v.to };
      case 'number':
        if(t !== 'number' || !isFinite(v)) throw new Error(what + ' needs a number.');
        return v;
      case 'checkbox':
        if(t !== 'boolean') throw new Error(what + ' needs yes or no.');
        return v;
      case 'link':
        if(!v || typeof v.url !== 'string' || !/^https?:\/\//i.test(v.url)) throw new Error(what + ' needs a web link.');
        return { url: v.url, text: String(v.text || '') };
    }
    throw new Error(what + ' can’t be set.');
  }
  var STEP = { day: 1, week: 7, '2weeks': 14, month: 30 };
  function repeatNext(ctx, it, st){
    if(!it.repeat || !STEP[it.repeat.every]) return;
    var due = builtinCol(ctx, it.board_id, 'due'), vals = {};
    Object.keys(it.vals).forEach(function(k){ vals[k] = it.vals[k]; });
    var first = labelsOf(st).filter(function(l){ return !l.done; })[0];
    if(st && first) vals[st.id] = first.id;
    if(due && ymd(vals[due.id])){ var d = new Date(vals[due.id] + 'T12:00:00'); d.setDate(d.getDate() + STEP[it.repeat.every]); vals[due.id] = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    var n = { id: ctx.id(), board_id: it.board_id, group_id: it.group_id, title: it.title, vals: vals, pos: nextPos(ctx, it.board_id, it.group_id), created_by: it.created_by, created_by_name: it.created_by_name,
      done_at: null, created_at: nowIso(ctx), updated_at: nowIso(ctx), updated_by: ctx.me.user_id, checklist: (it.checklist || []).map(function(x){ return { id: x.id, t: x.t, done: false }; }),
      repeat: clone(it.repeat), cover: null, checkin_new: false, done_by: null, done_by_name: null, done_prev: null };
    rows(ctx, T.i).push(n); D.emit(T.i, 'INSERT', n, null);
    logAct(ctx, n.id, 'created', { repeat: true });
  }

  D.rpcs.hub_board_mine = function(args, ctx){
    var m = me(ctx), b = rows(ctx, T.b).filter(function(x){ return x.owner === m.user_id; })[0];
    if(b) return b.id;
    b = addBoard(ctx, firstName(staffBy(ctx, m.user_id)) + '’s Board', m.user_id, myName(ctx), 0);
    var gi = addGroup(ctx, b, 'From others', '#a25ddc', 'inbox', 0); addGroup(ctx, b, 'To do', '#579bfc', 'normal', 1); addGroup(ctx, b, 'Done', '#00c875', 'normal', 2); void gi;
    defaultCols(ctx, b, false);
    [T.b, T.g, T.c].forEach(function(t){ rows(ctx, t).filter(function(r){ return r.board_id === b.id || r.id === b.id; }).forEach(function(r){ D.emit(t, 'INSERT', r, null); }); });
    return b.id;
  };

  D.rpcs.hub_board_counts = function(args, ctx){
    me(ctx);
    var ids = rows(ctx, T.i).filter(function(i){ return i.board_id === args.p_board; }).map(function(i){ return i.id; }), out = [];
    ids.forEach(function(id){
      var cs = rows(ctx, T.m).filter(function(c){ return c.item_id === id; }), photos = 0, last = null;
      cs.forEach(function(c){ (c.attachments || []).forEach(function(a){ if(a && a.type && /^image\//.test(a.type)){ photos++; last = a.path || last; } }); });
      if(cs.length || photos) out.push({ item_id: id, comments: cs.length, photos: photos, last_photo: last });
    });
    return out;
  };

  // Workspace Today: a few of today's jobs (the real one reads ServiceMinder).
  D.rpcs.hub_sm_jobs = function(args, ctx){
    var d = ctx.day(0);
    return [
      { id: 'dj1', start: d + 'T08:30:00', cust: { name: 'Meadowmont HOA', street: 'Meadowmont Ln' }, service: 'Window cleaning' },
      { id: 'dj2', start: d + 'T11:00:00', cust: { name: 'Southpoint Dental', street: 'Fayetteville Rd' }, service: 'Soft wash' },
      { id: 'dj3', start: d + 'T14:15:00', cust: { name: 'Hope Valley Office Park', street: 'University Dr' }, service: 'Gutter cleaning' }
    ];
  };
  D.rpcs.hub_board_seen = function(args, ctx){
    var m = me(ctx), it = find(ctx, T.i, args.p_item), b = it && find(ctx, T.b, it.board_id);
    if(it && it.checkin_new && b && b.owner === m.user_id) save(ctx, it, function(x){ x.checkin_new = false; });
    return null;
  };

  D.rpcs.hub_board_add_item = function(args, ctx){
    var m = me(ctx), b = find(ctx, T.b, args.p_board), t = String(args.p_title == null ? '' : args.p_title).trim();
    if(!b) throw new Error('That board doesn’t exist.');
    if(b.archived) throw new Error('This board is archived.');
    if(!t) throw new Error('Give the item a title.');
    if(t.length > 200) throw new Error('Keep the title under 200 characters.');
    var owner = b.owner === m.user_id, groups = rows(ctx, T.g).filter(function(g){ return g.board_id === b.id; }), g = null;
    if(owner && args.p_group){ g = groups.filter(function(x){ return x.id === args.p_group; })[0]; if(!g) throw new Error('That section isn’t on this board.'); }
    else if(owner) g = groups.slice().sort(function(a, c){ return ((a.kind === 'inbox') - (c.kind === 'inbox')) || a.pos - c.pos; })[0];
    if(!g) g = groups.filter(function(x){ return x.kind === 'inbox'; })[0];
    if(!g) throw new Error('That board has no sections.');
    var vals = {}, cols = colsOf(ctx, b.id), pv = args.p_vals && typeof args.p_vals === 'object' ? args.p_vals : {};
    Object.keys(pv).forEach(function(k){
      var col = cols.filter(function(c){ return c.id === k; })[0]; if(!col) return;
      if(!owner && !col.builtin) return;
      var v = checkVal(ctx, col, pv[k]); if(v != null) vals[k] = v;
    });
    var it = { id: ctx.id(), board_id: b.id, group_id: g.id, title: t, vals: vals, pos: nextPos(ctx, b.id, g.id), created_by: m.user_id, created_by_name: myName(ctx),
      done_at: null, created_at: nowIso(ctx), updated_at: nowIso(ctx), updated_by: m.user_id, checklist: [], repeat: null, cover: null, checkin_new: false,
      done_by: null, done_by_name: null, done_prev: null };
    syncDone(ctx, it);
    rows(ctx, T.i).push(it); D.emit(T.i, 'INSERT', it, null);
    logAct(ctx, it.id, 'created', { section: g.name });
    return it.id;
  };

  D.rpcs.hub_board_set = function(args, ctx){
    var m = me(ctx), r = getItem(ctx, args.p_item), it = r.it, b = r.board, f = args.p_field, v = args.p_value;
    if(b && b.owner !== m.user_id && it.created_by !== m.user_id) throw new Error('You’re not allowed to edit this item: it’s on someone else’s board and you didn’t send it.');
    if(f === 'title'){
      var t = typeof v === 'string' ? v.trim() : '';
      if(!t) throw new Error('Give the item a title.');
      if(t.length > 200) throw new Error('Keep the title under 200 characters.');
      var was = it.title; save(ctx, it, function(x){ x.title = t; }); logAct(ctx, it.id, 'title', { from: was, to: t });
      return null;
    }
    if(f === 'checklist'){
      var list = v == null ? [] : v;
      if(!Array.isArray(list) || list.length > 30) throw new Error('A checklist can have up to 30 steps.');
      list = list.map(function(x){
        if(!x || typeof x.t !== 'string' || x.t.trim().length < 1 || x.t.length > 120) throw new Error('Each step needs 1 to 120 characters.');
        return { id: String(x.id || ctx.id().slice(0, 8)), t: x.t.trim(), done: !!x.done };
      });
      var before = it.checklist || [];
      save(ctx, it, function(x){ x.checklist = list; });
      list.forEach(function(s){
        var o = before.filter(function(y){ return y.id === s.id; })[0];
        if(!o) logAct(ctx, it.id, 'step_added', { step: s.t });
        else if(!o.done && s.done) logAct(ctx, it.id, 'step_done', { step: s.t });
        else if(o.done && !s.done) logAct(ctx, it.id, 'step_undone', { step: s.t });
      });
      return null;
    }
    if(f === 'repeat'){
      if(v != null && (typeof v !== 'object' || !STEP[v.every])) throw new Error('Pick how often it repeats.');
      save(ctx, it, function(x){ x.repeat = v ? { every: v.every } : null; });
      logAct(ctx, it.id, 'repeat', { to: v ? { every: v.every } : null });
      return null;
    }
    if(f === 'cover'){
      if(v != null && typeof v !== 'string') throw new Error('That isn’t a cover photo.');
      save(ctx, it, function(x){ x.cover = v == null ? null : v; });
      logAct(ctx, it.id, 'cover', { to: v == null ? null : v });
      return null;
    }
    var col = colsOf(ctx, it.board_id).filter(function(c){ return c.id === f; })[0];
    if(!col) throw new Error('There is no column “' + f + '” on this board.');
    var nv = checkVal(ctx, col, v), prev = it.vals[col.id] == null ? null : it.vals[col.id], wasDone = !!it.done_at, st = builtinCol(ctx, it.board_id, 'status');
    save(ctx, it, function(x){
      if(nv == null) delete x.vals[col.id]; else x.vals[col.id] = nv;
      if(col.builtin === 'status') syncDone(ctx, x);
    });
    if(col.builtin === 'status' || col.builtin === 'priority' || col.builtin === 'due') logAct(ctx, it.id, col.builtin, { from: prev, to: nv });
    if(col.builtin === 'status'){
      if(it.done_at && !wasDone){ logAct(ctx, it.id, 'done', {}); repeatNext(ctx, it, st); }
      else if(!it.done_at && wasDone) logAct(ctx, it.id, 'undone', { to: nv });
    }
    return null;
  };

  D.rpcs.hub_board_move = function(args, ctx){
    var m = me(ctx), r = getItem(ctx, args.p_item), it = r.it;
    if(r.board && r.board.owner !== m.user_id && !(isAdmin(ctx) && ownerGone(ctx, r.board))) throw new Error('Only the board’s owner can move its items.');
    var g = find(ctx, T.g, args.p_group);
    if(!g || g.board_id !== it.board_id) throw new Error('That section isn’t on this board.');
    var pos = args.p_pos;
    if(pos != null && !isFinite(pos)) throw new Error('Not a position.');
    var from = it.group_id;
    save(ctx, it, function(x){ x.group_id = g.id; x.pos = pos == null ? nextPos(ctx, it.board_id, g.id) : pos; });
    if(from !== g.id) logAct(ctx, it.id, 'moved', { from: from, to: g.id });
    return null;
  };

  D.rpcs.hub_board_delete_item = function(args, ctx){
    var m = me(ctx), it = find(ctx, T.i, args.p_item); if(!it) return null;
    var b = find(ctx, T.b, it.board_id);
    if(b && b.archived) throw new Error('This board is archived.');
    if(b && b.owner !== m.user_id && it.created_by !== m.user_id) throw new Error('You’re not allowed to delete this item: it’s on someone else’s board and you didn’t send it.');
    [T.m, T.a].forEach(function(t){
      var list = rows(ctx, t), keep = [];
      list.forEach(function(r){ if(r.item_id === it.id) D.emit(t, 'DELETE', null, r); else keep.push(r); });
      list.length = 0; keep.forEach(function(r){ list.push(r); });
    });
    var all = rows(ctx, T.i), k = all.indexOf(it); if(k >= 0) all.splice(k, 1);
    D.emit(T.i, 'DELETE', null, it);
    return null;
  };

  // "I Did This": finish an item on someone else's board; the owner can undo it.
  D.rpcs.hub_board_done_for = function(args, ctx){
    var m = me(ctx), r = getItem(ctx, args.p_item), it = r.it, b = r.board;
    if(b && b.owner === m.user_id) throw new Error('That’s your own board. Mark it done there.');
    var st = builtinCol(ctx, it.board_id, 'status'), done = st && labelsOf(st).filter(function(l){ return l.done; })[0];
    if(!st || !done) throw new Error('This board has no Done status.');
    if(it.done_at || isDone(ctx, it)) throw new Error('That item is already done.');
    var prev = it.vals[st.id] == null ? null : it.vals[st.id], note = typeof args.p_note === 'string' ? args.p_note.trim() : '';
    save(ctx, it, function(x){
      x.vals[st.id] = done.id; x.done_at = nowIso(ctx); x.done_by = m.user_id; x.done_by_name = myName(ctx); x.done_prev = prev;
    });
    logAct(ctx, it.id, 'status', { from: prev, to: done.id });
    logAct(ctx, it.id, 'done', {});
    if(note){
      var c = { id: ctx.id(), item_id: it.id, author: m.user_id, author_name: myName(ctx), body: note, attachments: [], mentions: [], created_at: nowIso(ctx), edited_at: null };
      rows(ctx, T.m).push(c); D.emit(T.m, 'INSERT', c, null);
    }
    // The live rpc tells the board's owner (same row shape as seed-chat.js's hub_notifications).
    if(b && b.owner){
      var n = { id: ctx.id(), user_id: b.owner, kind: 'board_done', title: myName(ctx) + ' marked ' + it.title + ' done',
        body: note || ('On the ' + (b.name || 'board') + ' board.'), url: '#boards?item=' + it.id, ref: it.id, created_at: nowIso(ctx), read_at: null };
      rows(ctx, 'hub_notifications').push(n); D.emit('hub_notifications', 'INSERT', n, null);
    }
    return null;
  };
  D.rpcs.hub_board_done_undo = function(args, ctx){
    var m = me(ctx), r = getItem(ctx, args.p_item), it = r.it, b = r.board;
    if(!it.done_by) throw new Error('That item wasn’t marked done for someone.');
    if(!(b && b.owner === m.user_id) && it.done_by !== m.user_id) throw new Error('Only the board’s owner or the person who marked it done can undo it.');
    var st = builtinCol(ctx, it.board_id, 'status'), prev = it.done_prev;
    if(prev && !labelsOf(st).some(function(l){ return l.id === prev; })) prev = null;
    save(ctx, it, function(x){
      if(st){ if(prev) x.vals[st.id] = prev; else delete x.vals[st.id]; }
      x.done_at = null; x.done_by = null; x.done_by_name = null; x.done_prev = null;
    });
    logAct(ctx, it.id, 'undone', { to: prev });
    return null;
  };
})(typeof window !== 'undefined' ? window : globalThis);
