// Demo mode: people, recognition, announcements, calendar and pressure washer hours (guest demo plan Task 4).
// Tables: hub_leaderboard (the wins ledger), hub_cheers, hub_recognition, hub_pw_logs, hub_profile_private, hub_announcements,
// hub_announcement_receipts, hub_announcement_reactions, hub_calendar_events, hub_content (truck.fleet). It also adds a little to the hub_profiles rows
// from demo-seed.js (phone, birthday, sizes) so the Team Directory has something to show.
// Rpcs: hub_announcement_edit, hub_cheer_toggle (heart on a win), hub_weekly_digest and hub_pw_service_status / hub_pw_service_save (Weekly Summary).
// Row shape for data tables: { id, data, created_by, created_by_name, created_at }. Readers: js/preload.js (wins and
// announcements), js/shop-tv.js (cheers), js/app.js (shout outs, pressure washer log, profiles), js/company-calendar.js,
// js/timeoff.js, js/weather-days.js, js/digest.js.
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  var TRUCKS = 9;
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function ymd(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(k){ var p = String(k).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
  function addDays(k, n){ var d = parse(k); d.setDate(d.getDate() + n); return ymd(d); }
  function hash(s){ var h = 2166136261; s = String(s); for(var i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); }
  function round1(n){ return Math.round(n * 10) / 10; }
  function weekdayOf(ctx, n){ return new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate() + n).getDay(); }

  // The washer service state (interval and last service per truck) lives beside the store, so each demo store has its own.
  var svcByStore = typeof WeakMap === 'function' ? new WeakMap() : null;
  function svcOf(store){
    var s = svcByStore && svcByStore.get(store);
    if(!s){ s = {}; if(svcByStore) svcByStore.set(store, s); }
    return s;
  }

  function seedPeopleAreas(ctx){
    var store = ctx.store, rnd = ctx.rnd, now = ctx.now.getTime();
    var mgr = ctx.manager || { user_id: 'demo-manager', display_name: 'Demo Manager' };
    var techs = ctx.techs, staff = ctx.staff;
    // An ISO time on day n at an hour, never later than now (so "today" rows are not in the future).
    function at(n, hour){ return new Date(Math.min(Date.parse(ctx.iso(n, hour)), now)).toISOString(); }
    function row(created, data, by){
      by = by || mgr;
      return { id: data.id || ctx.id(), data: data, created_by: by.user_id, created_by_name: by.display_name, created_at: created };
    }
    function put(table, r){ (store[table] || (store[table] = [])).push(r); return r; }
    function techAt(i){ return techs.length ? techs[((i % techs.length) + techs.length) % techs.length] : mgr; }

    // ---------- profiles: contact details, and the emergency contacts that live in hub_profile_private ----------
    var FIRST = ['Pat', 'Sam', 'Jo', 'Alex', 'Robin', 'Lee', 'Drew', 'Kim', 'Chris', 'Jamie', 'Taylor', 'Morgan'];
    var RELS = ['Spouse', 'Parent', 'Sibling', 'Partner', 'Spouse', 'Parent'];
    var SHIRT = ['M', 'L', 'XL', 'L', 'M', 'XL', 'L', 'S', 'XL', 'M', 'L', 'M'], JACKET = ['L', 'XL', '2XL', 'XL', 'L', 'XL', 'XL', 'M', '2XL', 'L', 'XL', 'L'];
    (store.hub_profiles || []).forEach(function(p, i){
      var d = p.data || (p.data = {}), last = String(d.name || '').split(' ').slice(-1)[0];
      var line = 100 + i * 7;
      d.phone = '(555) 010-' + pad(Math.floor(line / 10) % 100) + String(line % 10);
      var b = new Date(ctx.now.getFullYear() - (24 + (i * 3) % 17), ctx.now.getMonth(), ctx.now.getDate() + (i === 4 ? 4 : (i * 29 + 11) % 330));
      d.birthday = ymd(b);
      d.shirtSize = SHIRT[i % SHIRT.length]; d.jacketSize = JACKET[i % JACKET.length];
      d.notes = d.notes || '';
      put('hub_profile_private', row(p.created_at || ctx.iso(-200, 9), {
        id: p.id, emergencyName: FIRST[i % FIRST.length] + ' ' + last, emergencyPhone: '(555) 010-' + pad(50 + i) + '0',
        emergencyRel: RELS[i % RELS.length], emergencyEmail: ''
      }));
    });

    // ---------- the wins ledger (hub_leaderboard) and cheers (hub_cheers) ----------
    var KINDS = ['star5', 'asked', 'photo', 'compliment', 'star5', 'photo', 'star5', 'compliment'];
    var NOTES = ['Review named them and praised the crew', 'Customer asked for them when booking', 'Before and after shots used on the page',
      'Customer called the office to say thanks', 'Five stars, mentioned how tidy the job was', 'Great communication from start to finish'];
    var wins = [];
    function win(n, hour, tech, kind, note){
      var created = at(n, hour);
      var rec = { staff_id: tech.user_id, employee: tech.display_name, category: kind, value: 1, date: ctx.day(n), ts: Date.parse(created) };
      if(note) rec.note = note;
      var r = put('hub_leaderboard', row(created, rec));
      wins.push({ id: r.id, tech: tech, n: n });
      return r;
    }
    // Two this morning, one yesterday, a few more this week, then a steady stream back a month.
    win(0, 8.5, techAt(0), 'star5', NOTES[0]);
    win(0, 9.25, techAt(2), 'asked', NOTES[1]);
    win(-1, 14, techAt(1), 'compliment', NOTES[3]);
    win(-1, 10, techAt(4), 'photo', NOTES[2]);
    for(var n = -2; n >= -29; n--){
      var count = rnd() < 0.55 ? 2 : 1;
      for(var k = 0; k < count; k++){
        win(n, 9 + rnd() * 8, techAt(Math.floor(rnd() * techs.length)), KINDS[Math.floor(rnd() * KINDS.length)], rnd() < 0.5 ? NOTES[Math.floor(rnd() * NOTES.length)] : '');
      }
    }
    // Cheers on the recent wins, from teammates other than the winner.
    wins.filter(function(w){ return w.n >= -10; }).forEach(function(w, i){
      var others = staff.filter(function(s){ return s.user_id !== w.tech.user_id; });
      var c = i % 4 === 3 ? 0 : 1 + Math.floor(rnd() * 3);
      var used = {};
      for(var j = 0; j < c && others.length; j++){
        var who = others[Math.floor(rnd() * others.length)]; if(used[who.user_id]) continue; used[who.user_id] = 1;
        var ts = at(w.n, 11 + j + rnd() * 5);
        put('hub_cheers', row(ts, { target: 'win:' + w.id, staff_id: who.user_id, ts: Date.parse(ts) }, who));
      }
    });

    // ---------- shout outs and Tech of the Month (hub_recognition) ----------
    var SHOUT = [
      ['Stayed late to finish a big gutter job so the customer was ready for the weekend.', 'Casey Morgan'],
      ['Spotted a loose ladder strap on another truck and fixed it before anyone got hurt.', 'Jordan Avery'],
      ['Walked a new teammate through the pressure washer start-up checklist.', 'Casey Morgan'],
      ['Customer left a note about how careful and friendly the whole visit was.', 'Riley Nguyen'],
      ['Covered a sick day at the last minute with a smile.', 'Jordan Avery'],
      ['Kept the truck spotless and the gear tags up to date all month.', 'Casey Morgan'],
      ['Handled a tricky second-story window with calm and care.', 'Riley Nguyen'],
      ['Brought in three upsells this week by simply asking.', 'Jordan Avery'],
      ['Turned a callback into a five-star review.', 'Casey Morgan'],
      ['Helped load the trailer in the rain so the crew could roll out on time.', 'Jordan Avery'],
      ['Great energy at the Monday meeting.', 'Riley Nguyen'],
      ['Took extra photos at every stage, so the before and afters came out great.', 'Casey Morgan']];
    var days = [0, -1, -2, -4, -6, -9, -11, -14, -17, -20, -24, -28];
    SHOUT.forEach(function(s, i){
      var tech = techAt(i * 2 + 1), created = at(days[i], 9 + (i % 6));
      put('hub_recognition', row(created, { id: 'shout-' + (i + 1), to: tech.display_name, to_id: tech.user_id, reason: s[0], from: s[1], date: ctx.day(days[i]), ts: Date.parse(created) }));
    });
    function monthKey(back){ var d = new Date(ctx.now.getFullYear(), ctx.now.getMonth() - back, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
    [[1, 0, 'Most upsells on the crew and the best customer notes of the month.'], [2, 5, 'Never missed an inspection and helped train two new hires.']].forEach(function(m){
      var tech = techAt(m[1]), created = ctx.iso(-m[0] * 30 + 3, 10);
      put('hub_recognition', row(new Date(Math.min(Date.parse(created), now)).toISOString(), { id: 'tom-' + monthKey(m[0]), kind: 'tech_of_month', month: monthKey(m[0]), to: tech.display_name, to_id: tech.user_id, reason: m[2], from: mgr.display_name, ts: Date.parse(created) }));
    });

    // ---------- pressure washer hours (hub_pw_logs) ----------
    // Each tech runs one washer (Truck 1 to 9): a Start reading each weekday morning and an End reading each afternoon, the
    // meter carrying on from the day before. Today the trucks are out: Starts only, for most.
    var meters = [], miles = [];
    for(var t = 0; t < TRUCKS; t++){ meters.push(round1(380 + t * 37.5)); miles.push(34000 + t * 6100); }
    for(var dd = -28; dd <= 0; dd++){
      var wd = weekdayOf(ctx, dd);
      if(wd === 0 || wd === 6) continue;
      for(var ti = 0; ti < Math.min(TRUCKS, techs.length); ti++){
        var tech2 = techs[ti], truck = 'Truck ' + (ti + 1);
        if(dd < 0 && rnd() < 0.12) continue; // a day off or no washing
        if(dd === 0 && ti >= 6) continue;    // not out yet today
        var startH = meters[ti], used = round1(2.5 + rnd() * 4);
        miles[ti] += 18 + Math.floor(rnd() * 40);
        var sTs = at(dd, 6.5 + rnd() * 1.2);
        var sRec = { type: 'Start', truck: truck, employee: tech2.display_name, staff_id: tech2.user_id, start: startH, end: null, notes: rnd() < 0.3 ? 'Start my day' : '', date: ctx.day(dd), ts: Date.parse(sTs), mileage: miles[ti] };
        put('hub_pw_logs', row(sTs, Object.assign({ id: ctx.id() }, sRec), tech2));
        if(dd < 0){
          var eTs = at(dd, 15.2 + rnd() * 1.8);
          meters[ti] = round1(startH + used);
          put('hub_pw_logs', row(eTs, { id: ctx.id(), type: 'End', truck: truck, employee: tech2.display_name, staff_id: tech2.user_id, start: null, end: meters[ti],
            notes: rnd() < 0.15 ? 'Hose swapped, all good' : '', date: ctx.day(dd), ts: Date.parse(eTs) }, tech2));
        }
      }
    }

    // ---------- announcements and who has read them ----------
    var ANN = [
      { t: 'Safety First: Ladder Check Every Morning', b: 'Before you roll out, check every ladder foot, strap and lock. If anything looks off, tag it and tell a manager before the truck leaves the yard.\n\nPlease tap "Got It" so we know everyone has seen it.', p: 'urgent', pin: true, ack: true, n: -3, by: 'Jordan Avery', exp: null, read: 10, acked: 8 },
      { t: 'Schedule Change: Early Start Thursday', b: 'We are starting at 6:30 AM this Thursday to beat the heat. Trucks loaded by 6:15, please.', p: 'important', pin: false, ack: false, n: -1, by: 'Casey Morgan', exp: 3, read: 7, acked: 0 },
      { t: 'Welcome Our Newest Crew Members', b: 'Please say hello and show them how we do things. Pair up for the first two weeks.', p: 'normal', pin: false, ack: false, n: -6, by: 'Jordan Avery', exp: null, read: 11, acked: 0 },
      { t: 'New Upsell Checklist Is Live', b: 'The Upsells page now has a short checklist for every job. Ask, photograph, log it. Approved upsells count toward your points.', p: 'important', pin: false, ack: true, n: -9, by: 'Casey Morgan', exp: null, read: 11, acked: 9 },
      { t: 'Pressure Washer Oil Changes', b: 'Oil change every 50 hours. The Weekly Summary shows which washers are due. Log the service there when it is done.', p: 'normal', pin: false, ack: false, n: -13, by: 'Casey Morgan', exp: null, read: 9, acked: 0 },
      { t: 'Crew Lunch This Friday', b: 'Pizza at the shop after the last job. Bring a friend or a family member.', p: 'normal', pin: false, ack: false, n: 0, by: 'Riley Nguyen', exp: 8, read: 2, acked: 0 },
      { t: 'Holiday Hours Reminder', b: 'The shop closes early the day before the holiday. Trucks back by 2 PM.', p: 'normal', pin: false, ack: false, n: -20, by: 'Jordan Avery', exp: -10, read: 12, acked: 0 }
    ];
    ANN.forEach(function(a, i){
      var created = at(a.n, 8 + (i % 4) * 1.5), id = 'ann-' + (i + 1);
      var rec = { id: id, title: a.t, body: a.b, priority: a.p, pinned: a.pin, requireAck: a.ack, expiresTs: a.exp == null ? null : Date.parse(ctx.iso(a.exp, 23.9)), author: a.by, target: 'all', ts: Date.parse(created) };
      put('hub_announcements', row(created, rec, staff.filter(function(s){ return s.display_name === a.by; })[0] || mgr));
      // Everyone except the persona has read the older ones; the newest stay unread for the persona so the badge shows.
      var readers = staff.filter(function(s){ return s.display_name !== a.by && s.user_id !== (ctx.me && ctx.me.user_id); });
      var persona = i === 0 || i === 1 || i === 5 ? [] : staff.filter(function(s){ return s.user_id === (ctx.me && ctx.me.user_id) && s.display_name !== a.by; });
      readers.concat(persona).slice(0, a.read).forEach(function(s, j){
        var readAt = new Date(Math.min(Date.parse(created) + (j + 1) * 47 * 60e3, now)).toISOString();
        var acked = a.ack && j < a.acked ? new Date(Math.min(Date.parse(readAt) + 6 * 60e3, now)).toISOString() : null;
        put('hub_announcement_receipts', { id: ctx.id(), announcement_id: id, user_id: s.user_id, user_name: s.display_name, read_at: readAt, acked_at: acked });
      });
    });
    // One post was fixed after it went out: the database stamps editedAt / editedBy when the words change.
    (store.hub_announcements || []).forEach(function(r){
      if(r.id === 'ann-2'){ r.data.editedAt = Math.min(Date.parse(r.created_at) + 40 * 60e3, now); r.data.editedBy = r.created_by_name; }
    });
    // Reactions (hub_announcement_reactions): one row per person per emoji, from the Team Chat set. The persona has
    // reacted to the welcome post, so one chip shows as theirs.
    var others = staff.filter(function(s){ return s.user_id !== (ctx.me && ctx.me.user_id); });
    var meStaff = staff.filter(function(s){ return s.user_id === (ctx.me && ctx.me.user_id); })[0];
    [['ann-1', '👍', 5, 0], ['ann-1', '💪', 2, 3], ['ann-2', '👍', 3, 1], ['ann-3', '🙌', 4, 2], ['ann-3', '❤️', 2, 6], ['ann-6', '🎉', 5, 4], ['ann-6', '😂', 1, 8], ['ann-4', '✅', 3, 5]].forEach(function(x){
      var ann = (store.hub_announcements || []).filter(function(r){ return r.id === x[0]; })[0]; if(!ann) return;
      var who = others.slice(x[3]).concat(others.slice(0, x[3])).slice(0, x[2]);
      if(x[0] === 'ann-3' && x[1] === '🙌' && meStaff) who = who.slice(0, x[2] - 1).concat(meStaff);
      who.forEach(function(s, j){
        put('hub_announcement_reactions', { announcement_id: x[0], emoji: x[1], user_id: s.user_id, user_name: s.display_name,
          created_at: new Date(Math.min(Date.parse(ann.created_at) + (j + 1) * 23 * 60e3, now)).toISOString() });
      });
    });

    // ---------- calendar (hub_calendar_events): meetings, training, a holiday, and weather calls ----------
    var CAL = [];
    var mon0 = -((weekdayOf(ctx, 0) + 6) % 7); // offset of this week's Monday
    // [day offset, title, type, note, start, end, color, people (staff indexes)]; no start = all day
    for(var w = -3; w <= 5; w++) CAL.push([mon0 + w * 7, 'Monday Crew Meeting', 'meeting', 'Shop. Route changes and safety topic.', '07:30', '08:00', null, []]);
    CAL.push([2, 'Training: Ladder and Roof Safety', 'training', 'Bring your harness. Lunch provided.', '13:00', '15:00', null, [1, 2, 3, 4]]);
    CAL.push([9, 'Training: Gutter Guard Install', 'training', 'Hands-on in the yard.', '09:00', '11:00', null, [2, 3]]);
    CAL.push([-12, 'Training: Customer Walkthroughs', 'training', '', '10:00', '11:30', null, []]);
    CAL.push([5, 'Crew Lunch', 'event', 'Pizza at the shop after the last job.', '12:00', '13:00', 'coral', [0, 1, 2, 3]]);
    CAL.push([-8, 'Truck Wash Day', 'event', 'All hands.', '15:00', '16:30', null, []]);
    CAL.push([16, 'Company Holiday: Shop Closed', 'holiday', 'Back to normal the next morning.']);
    CAL.push([21, 'Quarterly Review', 'meeting', 'Managers only.', '14:00', '15:30', 'gold', [0, 1]]);
    CAL.push([0, 'Safety Huddle', 'meeting', 'Right after trucks are loaded.', '07:30', '08:00', null, []]);
    CAL.push([1, 'Truck 3 Tire Rotation', 'other', 'Shop. Truck 3 stays in the yard.', '09:00', '11:00', null, []]);
    CAL.push([3, 'HOA Board Walk', 'event', 'Brier Creek clubhouse.', '14:00', '15:00', 'gold', [0]]);
    var staffIds = staff.map(function(r){ return r.user_id; }).filter(Boolean);
    CAL.forEach(function(c, i){
      var rec = { id: 'event-' + (i + 1), title: c[1], date: ctx.day(c[0]), type: c[2], note: c[3] };
      if(c[4]){ rec.start = c[4]; rec.end = c[5]; rec.allDay = false; } else rec.allDay = true;
      if(c[6]) rec.color = c[6];
      rec.people = (c[7] || []).map(function(k){ return staffIds[k]; }).filter(Boolean);
      put('hub_calendar_events', row(ctx.iso(Math.min(c[0] - 7, -1), 10), rec));
    });
    put('hub_calendar_settings', { id: 1, color_names: { blue: 'Company events', sky: 'Outlook meetings', navy: 'Huddles', teal: 'Training', gold: 'HOA and commercial walks', coral: 'Team events', slate: 'Trucks and gear' } });
    function wx(n, scope, reason, label, note, start){
      var rec = { type: 'weather', date: ctx.day(n), reason: reason, reasonLabel: label, scope: scope, note: note, calledBy: mgr.display_name,
        title: (scope === 'delay' ? 'Delayed start (' + start + '): ' : scope === 'half' ? 'Weather (rest of day): ' : 'Weather day: ') + label };
      if(scope === 'delay') rec.startTime = start.indexOf('PM') > 0 ? '12:00' : '10:00';
      var id = 'weather-' + rec.date + '-' + (100 + Math.abs(n)).toString(36);
      rec.id = id;
      put('hub_calendar_events', row(ctx.iso(n, 6.5), rec));
    }
    wx(-5, 'full', 'rain', 'Rain', 'Steady rain all day. Jobs moved to later in the week.');
    wx(-16, 'delay', 'cold', 'Cold / freezing', 'Icy until mid-morning.', '10:00 AM');
    wx(-23, 'half', 'storms', 'Storms / lightning', 'Storms moved in at lunch, crews back at the shop.');

    // ---------- settings in hub_content: the truck list (js/field-data.js) ----------
    var MODELS = ['Ford Transit 250', 'Ford F-150', 'Ram ProMaster 1500', 'Chevy Express 2500', 'Ford F-250', 'Ford Transit 250', 'Ram 1500', 'Chevy Silverado 1500', 'Ford Transit Connect'];
    var fleet = [];
    for(var f = 0; f < TRUCKS; f++) fleet.push({ name: 'Truck ' + (f + 1), model: MODELS[f % MODELS.length], plate: 'DEMO-' + (101 + f), kind: /Transit|ProMaster|Express|Connect/.test(MODELS[f % MODELS.length]) ? 'van' : 'pickup', active: true });
    put('hub_content', { id: 'truck.fleet', data: { id: 'truck.fleet', trucks: fleet }, created_by: mgr.user_id, created_by_name: mgr.display_name, created_at: ctx.iso(-60, 9) });

    // ---------- washer service state: oil change every 50 h, last serviced at a meter that leaves a mix of ok, soon and overdue ----------
    var svc = svcOf(store), SINCE = [12, 31, 44, null, 52, 8, 23, 17, 38];
    function meterOf(truck){
      var best = null;
      (store.hub_pw_logs || []).forEach(function(r){
        var x = r.data; if(x.truck !== truck) return;
        var v = x.type === 'End' ? x.end : x.start; if(v == null) return;
        if(best == null || x.ts > best.ts) best = { ts: x.ts, v: Number(v) };
      });
      return best ? best.v : null;
    }
    for(var s = 0; s < TRUCKS; s++){
      var tr = 'Truck ' + (s + 1), m = meterOf(tr);
      svc[tr] = { interval: s === 3 ? null : 50, has: m != null && SINCE[s] != null, on: ctx.day(-Math.round((SINCE[s] || 0) / 3.5)), meter: m != null && SINCE[s] != null ? round1(m - SINCE[s]) : null };
    }
  }
  D.seeders.push(seedPeopleAreas);

  // ---------- rpcs ----------
  // hub_cheer_toggle({ p_target }): your heart on or off for a win. Resolves true when it is now on.
  // Announcement edits (docs/migrations/20261213120000_hub_announcement_edit_reactions.sql): managers and admins may;
  // a manager only their own post, an admin any. Pin changes are open to every manager. When the words change the
  // post is stamped editedAt / editedBy; created_at, ts and the read receipts stay as they were, and nobody is notified.
  D.rpcs.hub_announcement_edit = function(args, ctx){
    var me = ctx.me || {}, role = String(me.role || '');
    if(role !== 'admin' && role !== 'manager') throw new Error('Only managers can edit announcements');
    var row = (ctx.store.hub_announcements || []).filter(function(r){ return r.id === args.p_id; })[0];
    if(!row) throw new Error('Announcement not found');
    var p = args.p_patch || {}, clean = {};
    ['title', 'body', 'priority', 'requireAck', 'expiresTs', 'pinned'].forEach(function(k){ if(Object.prototype.hasOwnProperty.call(p, k)) clean[k] = p[k]; });
    if('title' in clean){ clean.title = String(clean.title || '').trim().slice(0, 200); if(!clean.title) throw new Error('Add a title'); }
    if('body' in clean){ clean.body = String(clean.body || '').trim().slice(0, 5000); if(!clean.body) throw new Error('Add a message'); }
    if('priority' in clean && ['normal', 'important', 'urgent'].indexOf(clean.priority) < 0) throw new Error('Priority must be normal, important or urgent');
    var d = row.data || (row.data = {}), words = ['title', 'body', 'priority', 'requireAck', 'expiresTs'].some(function(k){ return k in clean && (clean[k] == null ? null : clean[k]) !== (d[k] == null ? null : d[k]); });
    if(words && role !== 'admin' && row.created_by !== me.user_id) throw new Error('Only the person who posted this announcement, or an admin, can edit it');
    var old = JSON.parse(JSON.stringify(row));
    Object.keys(clean).forEach(function(k){ d[k] = clean[k]; });
    if(words){ d.editedAt = Date.now(); d.editedBy = me.display_name || ''; }
    // Ask everyone to confirm again (docs/migrations/20261218160000_announcement_ack_version_nudge.sql).
    if(p.reconfirm && ('title' in clean || 'body' in clean) && d.requireAck) d.version = Math.max(1, +d.version || 1) + 1;
    row.updated_at = new Date().toISOString();
    D.emit('hub_announcements', 'UPDATE', row, old);
    return JSON.parse(JSON.stringify(d));
  };
  // hub_announcement_nudge({ p_id }): a manager reminds everyone who hasn't confirmed this version (or, on a post that
  // doesn't ask, hasn't seen it), skipping anyone reminded in the last 30 minutes. Returns how many were reminded.
  D.rpcs.hub_announcement_nudge = function(args, ctx){
    var me = ctx.me || {}, role = String(me.role || '');
    if(role !== 'admin' && role !== 'manager') throw new Error('Only managers can send reminders');
    var row = (ctx.store.hub_announcements || []).filter(function(r){ return r.id === args.p_id; })[0];
    if(!row) throw new Error('Announcement not found');
    var d = row.data || {}, ver = Math.max(1, +d.version || 1), ask = !!d.requireAck, now = Date.now();
    var rx = ctx.store.hub_announcement_receipts || (ctx.store.hub_announcement_receipts = []), n = 0;
    (ctx.staff || []).filter(function(s){ return s.active !== false && s.user_id && s.user_id !== row.created_by && s.user_id !== me.user_id; }).forEach(function(s){
      var r = rx.filter(function(x){ return x.announcement_id === row.id && x.user_id === s.user_id; })[0];
      var pending = ask ? !(r && r.acked_at && (+r.ack_version || 1) >= ver) : !(r && r.read_at);
      if(!pending || (r && r.nudged_at && now - Date.parse(r.nudged_at) < 30 * 60e3)) return;
      if(!r){ r = { id: ctx.id(), announcement_id: row.id, user_id: s.user_id, user_name: s.display_name, read_at: null, acked_at: null, nudge_count: 0 }; rx.push(r); }
      r.nudged_at = new Date(now).toISOString(); r.nudge_count = (r.nudge_count || 0) + 1; n++;
    });
    if(n) D.emit('hub_announcement_receipts', 'UPDATE', {}, {});
    return n;
  };
  D.rpcs.hub_cheer_toggle = function(args, ctx){
    var target = String(args && args.p_target || ''), me = ctx.me, list = ctx.store.hub_cheers || (ctx.store.hub_cheers = []);
    var i = -1;
    list.forEach(function(r, k){ if(r.data && r.data.target === target && r.data.staff_id === me.user_id) i = k; });
    if(i >= 0){
      var gone = list.splice(i, 1)[0];
      if(D.emit) D.emit('hub_cheers', 'DELETE', null, gone);
      return false;
    }
    var ts = new Date().toISOString();
    var rec = { id: ctx.id(), data: { target: target, staff_id: me.user_id, ts: Date.parse(ts) }, created_by: me.user_id, created_by_name: me.display_name, created_at: ts };
    list.push(rec);
    if(D.emit) D.emit('hub_cheers', 'INSERT', rec, null);
    return true;
  };

  function statusRows(ctx){
    var svc = svcOf(ctx.store), out = [];
    Object.keys(svc).forEach(function(truck){
      var st = svc[truck], meter = null, best = null;
      (ctx.store.hub_pw_logs || []).forEach(function(r){
        var x = r.data; if(x.truck !== truck) return;
        var v = x.type === 'End' ? x.end : x.start; if(v == null) return;
        if(best == null || x.ts > best) { best = x.ts; meter = Number(v); }
      });
      out.push({ truck: truck, interval: st.interval, meter: meter, has_service: !!st.has, serviced_on: st.has ? st.on : null, serviced_meter: st.has ? st.meter : null,
        since: meter == null ? null : (st.has ? round1(Math.max(0, meter - st.meter)) : meter) });
    });
    out.sort(function(a, b){ return parseInt(a.truck.replace(/\D/g, ''), 10) - parseInt(b.truck.replace(/\D/g, ''), 10); });
    return out;
  }
  D.rpcs.hub_pw_service_status = function(args, ctx){ return statusRows(ctx); };
  // hub_pw_service_save: set the interval, log a service today, or set / clear the last service (the Undo).
  D.rpcs.hub_pw_service_save = function(args, ctx){
    args = args || {};
    var st = svcOf(ctx.store)[args.p_truck];
    if(!st) throw new Error('Unknown truck');
    var cur = statusRows(ctx).filter(function(r){ return r.truck === args.p_truck; })[0];
    if(args.p_set_interval) st.interval = args.p_interval == null ? null : Number(args.p_interval);
    if(args.p_log_service){ st.has = cur && cur.meter != null; st.on = ctx.day(0); st.meter = cur ? cur.meter : null; }
    if(args.p_set_service){
      if(args.p_serviced_on == null){ st.has = false; st.on = null; st.meter = null; }
      else { st.has = true; st.on = String(args.p_serviced_on).slice(0, 10); st.meter = args.p_serviced_meter == null ? null : Number(args.p_serviced_meter); }
    }
    return statusRows(ctx);
  };

  // hub_weekly_digest({ p_week_start }): the numbers for the week starting Monday p_week_start. Worked out from the store
  // where the page's tables exist (upsells, time off), and from a steady made-up pattern where they do not.
  D.rpcs.hub_weekly_digest = function(args, ctx){
    var w = String(args && args.p_week_start || '').slice(0, 10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(w)){ var t = new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate()); t.setDate(t.getDate() - ((t.getDay() + 6) % 7) - 7); w = ymd(t); }
    var we = addDays(w, 6), store = ctx.store, techs = ctx.techs;
    // upsells
    var approved = 0, pending = 0, amount = 0, have = 0;
    (store.hub_upsells || []).forEach(function(r){
      var u = r.data || {}, dk = String(u.date || '').slice(0, 10);
      if(dk < w || dk > we) return; have++;
      if(u.status === 'approved'){ approved++; amount += Number(u.amount) || 0; } else if(u.status === 'pending') pending++;
    });
    if(!have){ var hh = hash(w); approved = 9 + hh % 8; amount = approved * (175 + hh % 90); pending = hh % 3; }
    // inspections: once a week per truck, due Monday
    var HIST = ['passed', 'passed', 'passed', 'late', 'passed', 'failed', 'passed', 'missed', 'idle'];
    var isCurrent = w >= (function(){ var n = new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate()); n.setDate(n.getDate() - ((n.getDay() + 6) % 7)); return ymd(n); })();
    var trucks = [], needed = 0, done = 0, failed = 0;
    for(var i = 0; i < TRUCKS; i++){
      var name = 'Truck ' + (i + 1), h = hash(w + name), by = (techs[i] || {}).display_name || '';
      var status = i === 8 ? 'idle' : i === 3 && !isCurrent ? 'late' : i === 5 && h % 3 === 0 ? 'failed' : i === 7 && isCurrent ? 'due' : (h % 11 === 0 ? 'missed' : 'passed');
      var hist = [];
      for(var k = 0; k < 8; k++) hist.push(i === 8 ? 'idle' : HIST[hash(name + k + w) % HIST.length]);
      var date = (status === 'idle' || status === 'due' || status === 'missed') ? null : addDays(w, status === 'late' ? 2 : h % 2);
      if(status !== 'idle') needed++;
      if(status === 'passed' || status === 'late' || status === 'failed') done++;
      if(status === 'failed') failed++;
      var tr = { truck: name, status: status, history: hist };
      if(date){ tr.date = date; tr.by = by; }
      trucks.push(tr);
    }
    // washers
    var sv = statusRows(ctx), washers = { overdue: 0, due_soon: 0, unset: 0 };
    sv.forEach(function(r){ var iv = Number(r.interval) || 0; if(!iv) washers.unset++; else if(r.since != null){ if(r.since >= iv) washers.overdue++; else if(r.since >= iv * 0.85) washers.due_soon++; } });
    // repairs
    var open = 2;
    if((store.hub_truck_repairs || []).length) open = store.hub_truck_repairs.filter(function(r){ var x = r.data || {}; return !(x.fixed || x.fixedAt || /fixed|done|closed|resolved/i.test(String(x.status || ''))); }).length;
    // time off the week after
    var ns = addDays(w, 7), ne = addDays(w, 13), off = [];
    if((store.hub_time_off_requests || []).length){
      var byWho = {};
      store.hub_time_off_requests.forEach(function(r){
        var x = r.data || {}; if(r.status !== 'approved' || x.type === 'sick') return;
        var ds = (Array.isArray(x.dates) ? x.dates : (x.date ? [x.date] : [])).map(function(d){ return String(d).slice(0, 10); }).filter(function(d){ return d >= ns && d <= ne; });
        if(!ds.length) return;
        var nm = x.employee || r.created_by_name || 'Someone'; byWho[nm] = (byWho[nm] || []).concat(ds);
      });
      Object.keys(byWho).forEach(function(nm){ off.push({ name: nm, dates: byWho[nm].sort() }); });
    } else {
      var a = techs[1] || {}, b = techs[5] || {};
      off = [{ name: a.display_name || 'Teammate', dates: [addDays(ns, 1), addDays(ns, 2), addDays(ns, 3)] }, { name: b.display_name || 'Teammate', dates: [addDays(ns, 4)] }];
    }
    // tools still out
    var tl = [['T-014', 'Telescoping Pole 30 ft', 2, 9], ['T-027', 'Backpack Blower', 4, 4], ['T-033', 'Pressure Washer Surface Cleaner', 6, 16]].map(function(x){
      return { tag: x[0], asset: x[1], employee: (techs[x[2]] || {}).display_name || '', since: addDays(w, -x[3]) };
    });
    return {
      week_start: w, week_end: we,
      upsells: { amount: Math.round(amount), approved: approved, pending: pending },
      inspections: { needed: needed, done: done, failed: failed, trucks: trucks },
      repairs: { open: open },
      washers: washers,
      time_off: off, next_start: ns, next_end: ne,
      tools: { list: tl }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
