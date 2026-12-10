// Demo mode: the sample company's people and seed helpers (guest demo plan Task 2).
// Runs first (unshifted onto HQDemo.seeders) because later seeders read ctx.staff, ctx.techs, ctx.manager and HQDemo.me.
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  // Field crew names come from the Shop TV demo crew (js/tv.js DEMO_RAW). Week and month figures feed hub_points.
  // name, week [upsells, reviews, dollars], month [upsells, reviews, dollars], extra points week, month
  var CREW = [
    ['Maria Lopez', [8, 3, 3360], [27, 8, 11200], 4, 16],
    ['Jake Miller', [7, 2, 2940], [24, 6, 10100], 2, 9],
    ['Dana Reed', [5, 4, 2300], [29, 10, 12400], 0, 14],
    ['Chris Hall', [6, 1, 2650], [19, 4, 8300], 5, 11],
    ['Tyler Brooks', [4, 2, 1700], [15, 5, 6200], 3, 10],
    ['Sam Ortiz', [3, 2, 1500], [16, 3, 6900], 2, 7],
    ['Andre Wells', [3, 1, 1350], [11, 4, 4600], 0, 5],
    ['Kayla Ford', [2, 1, 1000], [9, 2, 3800], 2, 6],
    ['Luis Garcia', [2, 1, 1000], [10, 2, 3900], 2, 6]];
  var SKILLS = [['Window cleaning', 'Gutter cleaning'], ['Window cleaning', 'Pressure washing'], ['Window cleaning', 'Gutter guards'],
    ['Pressure washing', 'Gutter cleaning'], ['Window cleaning', 'Drone pilot']];
  var DOMAIN = '@demo.hero-hub.test';

  function slug(name){ return name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, ''); }

  function seedPeople(ctx){
    var store = ctx.store;
    var people = [
      { name: 'Jordan Avery', role: 'admin', title: 'Manager', hire: -1500 },
      { name: 'Casey Morgan', role: 'manager', title: 'Operations Manager', hire: -1100 },
      { name: 'Riley Nguyen', role: 'sales', title: 'Sales Rep', hire: -420 }
    ].concat(CREW.map(function(c, i){ return { name: c[0], role: 'field', title: 'Field Tech', hire: -(90 + i * 85), truck: 'Truck ' + (i + 1), skills: SKILLS[i % SKILLS.length] }; }));
    var staff = [], profiles = [];
    people.forEach(function(p){
      var uid = 'demo-' + slug(p.name).replace(/\./g, '-');
      var rec = { user_id: uid, email: slug(p.name) + DOMAIN, display_name: p.name, role: p.role, active: true, created_at: ctx.iso(p.hire, 9), title: p.title };
      staff.push(rec);
      profiles.push({ id: 'login-' + uid, created_at: rec.created_at, created_by_name: 'Jordan Avery', data: {
        id: 'login-' + uid, name: p.name, staffId: uid, hireDate: ctx.day(p.hire), role: p.title, location: 'Window Hero Demo',
        truck: p.truck || '', skills: p.skills || (p.role === 'sales' ? ['Sales'] : []), homeVisibility: 'show', notes: '', email: rec.email } });
    });
    store.hub_staff = staff;
    store.hub_profiles = profiles;
    var mgr = staff[0], tech = staff.filter(function(s){ return s.role === 'field'; })[0];
    D.me = Object.assign({}, D.persona === 'tech' ? tech : mgr);
    store.hub_user_prefs = [{ id: ctx.id(), user_id: D.me.user_id, data: {}, updated_at: ctx.iso(0) }];
  }
  // Explicit ordering: this seeder goes to the front, ahead of anything registered before or after it.
  D.seeders.unshift(seedPeople);

  // Shop TV settings read these on open: no TV paired in the demo and no shop goal set (the TV's own demo is tv.html?demo).
  // Answering them quietly keeps Settings from flashing "Not available in the demo" just for being opened.
  D.rpcs.hub_tv_status = function(){ return { mode: 'w', has_code: false }; };
  D.rpcs.hub_tv_goal_get = function(){ return null; };

  // Sign-in times: recent for most, a few days back for others, one person never signed in.
  D.rpcs.hub_staff_signins = function(args, ctx){
    var hours = [1, 3, 5, 26, 30, 52, 77, 120, 200, null, 8, 4];
    return ctx.staff.map(function(s, i){
      var h = hours[i % hours.length];
      if(s.user_id === ctx.me.user_id) h = 0.1;
      return { user_id: s.user_id, last_sign_in_at: h == null ? null : new Date(ctx.now.getTime() - h * 3600e3).toISOString() };
    });
  };

  // Points per tech for the asked period: a week-sized window reads the week figures, a month-sized one the month
  // figures, a longer one scales the month. Task 4 may refine this.
  D.rpcs.hub_points = function(args, ctx){
    args = args || {};
    var from = Date.parse(args.p_from), to = Date.parse(args.p_to);
    var days = (isFinite(from) && isFinite(to)) ? Math.max(1, (to - from) / 864e5) : 7;
    var k = (isFinite(to) && to < ctx.now.getTime() - 2 * 864e5) ? 0.85 : 1; // a finished period reads a little lower
    var byName = {}; CREW.forEach(function(c){ byName[c[0]] = c; });
    return ctx.techs.map(function(t){
      var c = byName[t.display_name]; if(!c) return null;
      var w = days <= 8, f = days <= 32 ? 1 : days / 30;
      var src = w ? c[1] : c[2], x = w ? c[3] : c[4] * f;
      var up = Math.round(src[0] * f * k), rv = Math.round(src[1] * f * k), dol = Math.floor(src[2] * f * k / 100);
      var asked = Math.floor(up / 4), photos = Math.floor(up / 3), comp = Math.floor(rv / 2), cw = w ? 0 : Math.floor(days / 14);
      var total = up * 3 + dol + rv * 5 + asked * 5 + photos * 3 + comp * 2 + Math.round(x * k);
      return { staff_id: t.user_id, name: t.display_name, upsells: up, dollar_pts: dol, reviews: rv, asked: asked, photos: photos, compliments: comp, clean_weeks: cw, total: total };
    }).filter(Boolean);
  };

  // Test hook: a fresh store as if today were `date`, leaving the live HQDemo.store, ctx and me untouched.
  D.seedFor = function(date){
    var keep = { store: D.store, ctx: D.ctx, me: D.me };
    try{
      return D.buildStore(date || new Date());
    }finally{
      D.store = keep.store; D.ctx = keep.ctx; D.me = keep.me;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
