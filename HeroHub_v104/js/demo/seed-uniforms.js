// Demo mode: sample uniform catalog, allotments, orders and the hub_uniform_* rpcs (guest demo plan Task 8).
(function(){
  var D = window.HQDemo; if(!D) return;

  var DEFAULT_ALLOT = 250;
  var CATS = ['T-Shirts', 'Hoodies', 'Jackets', 'Accessories'];
  function sz(labels, over){ over = over || {}; return labels.map(function(l){ return { label: l, price: over[l] == null ? null : over[l] }; }); }
  var STD = ['S', 'M', 'L', 'XL', '2XL'];
  // name, category, price, sizes, description
  var ITEMS = [
    ['Crew Tee', 'T-Shirts', 18, sz(STD), 'Heavyweight cotton, logo on the chest.'],
    ['Long Sleeve Tee', 'T-Shirts', 24, sz(STD), 'Soft long sleeve for cool mornings on the ladder.'],
    ['Crew Polo', 'T-Shirts', 32, sz(STD, { '2XL': 35 }), 'Moisture-wicking polo with the Window Hero crest.'],
    ['Pullover Hoodie', 'Hoodies', 45, sz(STD, { '2XL': 48 }), 'Midweight fleece hoodie with the crest on the chest.'],
    ['Fleece Vest', 'Hoodies', 52, sz(STD), 'Warm layer that stays out of the way of your arms.'],
    ['Work Jacket', 'Jackets', 78, sz(STD, { '2XL': 84 }), 'Water-resistant shell with a fleece lining.'],
    ['Hi-Vis Vest', 'Jackets', 22, sz(['M', 'L', 'XL', '2XL']), 'Reflective vest for jobs near the road.'],
    ['Hero Cap', 'Accessories', 16, [], 'Adjustable cap, one size fits all.'],
    ['Knit Beanie', 'Accessories', 14, [], 'Warm knit beanie with a stitched logo.'],
    ['Summer Tank', 'T-Shirts', 15, sz(STD), 'Hidden for now: out of stock until spring.']
  ];

  function year(ctx){ return Number(ctx.day(0).slice(0, 4)); }
  function cents(n){ return Math.round(Number(n) * 100); }
  function money(n){ return (Math.round(Number(n) * 100) / 100).toFixed(2); }
  function priceFor(item, size){
    var s = (item.sizes || []).filter(function(z){ return z.label === size; })[0];
    return (s && s.price != null && s.price !== '') ? Number(s.price) : Number(item.price || 0);
  }
  var lineSeq = 5000;
  function mkLine(orderId, item, size, qty){
    var unit = priceFor(item, size);
    return { id: ++lineSeq, order_id: orderId, item_id: item.id, item_name: item.name, size: size || '', qty: qty, unit_price: money(unit), line_total: money(unit * qty) };
  }
  function staffByName(ctx, name){ return ctx.staff.filter(function(s){ return s.display_name === name; })[0]; }

  // Allotment for a person this year: this-year-only amount, else their yearly amount, else the company default.
  function allotmentFor(store, staffId, y){
    var r = (store.hub_uniform_allotments || []).filter(function(a){ return a.staff_id === staffId; })[0];
    var def = (store.hub_uniform_settings[0] || {}).default_allotment;
    if(r && r.year_amount != null && Number(r.year_amount_year) === y) return Number(r.year_amount);
    if(r && r.yearly != null) return Number(r.yearly);
    return Number(def) || DEFAULT_ALLOT;
  }
  function usedFor(store, staffId, y){
    return (store.hub_uniform_orders || []).filter(function(o){
      return o.staff_id === staffId && Number(o.year) === y && (o.status === 'pending' || o.status === 'ordered' || o.status === 'delivered');
    }).reduce(function(s, o){ return s + cents(o.allotment_used); }, 0) / 100;
  }
  function authText(overage){ return 'I authorize Window Hero to deduct $' + money(overage) + ' from my paycheck for this uniform order.'; }

  // Builds one order row, charging the allotment first and the rest to payroll (what the real hub_uniform_order does).
  function buildOrder(ctx, who, created, status, picks, extra){
    var store = ctx.store, y = year(ctx), id = ctx.id();
    var lines = picks.map(function(p){ return mkLine(id, store.hub_uniform_items[p[0]], p[1], p[2]); });
    var total = lines.reduce(function(s, l){ return s + cents(l.line_total); }, 0) / 100;
    var allot = allotmentFor(store, who.user_id, y), left = Math.max(allot - usedFor(store, who.user_id, y), 0);
    var overage = Math.max(Math.round((total - left) * 100) / 100, 0), usedNow = total - overage;
    var charged = status !== 'declined' && status !== 'cancelled';
    var o = { id: id, staff_id: who.user_id, employee: who.display_name, year: y, status: status,
      allotment: money(allot), total: money(total), allotment_used: money(charged ? usedNow : usedNow), overage: money(overage),
      auth_text: overage > 0 ? authText(overage) : null, auth_at: overage > 0 ? created : null,
      note: null, decided_at: null, deducted_at: null, deducted_by: null, deduction_note: null,
      client_key: ctx.id(), created_at: created, hub_uniform_order_lines: lines };
    return Object.assign(o, extra || {});
  }

  function seedUniforms(ctx){
    var store = ctx.store, y = year(ctx);
    store.hub_uniform_items = ITEMS.map(function(it, i){
      return { id: 'demo-uni-' + (i + 1), name: it[0], category: it[1], description: it[4], image_path: null, back_image_path: null,
        price: money(it[2]), sizes: it[3], active: i !== ITEMS.length - 1, sort: i + 1, created_at: ctx.iso(-200 + i, 9) };
    });
    store.hub_uniform_settings = [{ id: true, default_allotment: money(DEFAULT_ALLOT), categories: CATS.slice(), updated_at: ctx.iso(-60, 10) }];

    var N = function(n){ return staffByName(ctx, n); };
    var mgr = ctx.manager || ctx.staff[0];
    store.hub_uniform_allotments = [
      { staff_id: N('Chris Hall').user_id, yearly: '150.00', year_amount: null, year_amount_year: null },
      { staff_id: N('Kayla Ford').user_id, yearly: '200.00', year_amount: null, year_amount_year: null },
      { staff_id: N('Sam Ortiz').user_id, yearly: null, year_amount: '300.00', year_amount_year: y },
      { staff_id: N('Jordan Avery').user_id, yearly: '400.00', year_amount: null, year_amount_year: null }
    ];

    // Item indexes: 0 Crew Tee, 1 Long Sleeve, 2 Polo, 3 Hoodie, 4 Fleece Vest, 5 Jacket, 6 Hi-Vis, 7 Cap, 8 Beanie
    // who, days ago, hour, status, [[item, size, qty]...], extra
    var P = [
      ['Luis Garcia', -52, 9, 'delivered', [[5, 'L', 1], [4, 'L', 1], [3, 'XL', 2], [7, '', 1], [2, 'L', 1]], 'deducted'],
      ['Jake Miller', -45, 10, 'delivered', [[5, 'XL', 1], [3, 'XL', 1], [2, 'XL', 1]]],
      ['Maria Lopez', -38, 9, 'delivered', [[0, 'M', 2], [7, '', 1]]],
      ['Dana Reed', -40, 11, 'delivered', [[3, 'S', 1]]],
      ['Chris Hall', -33, 8, 'delivered', [[5, 'L', 1], [0, 'L', 1]]],
      ['Jake Miller', -30, 14, 'delivered', [[3, 'XL', 1], [1, 'XL', 2]]],
      ['Sam Ortiz', -25, 13, 'delivered', [[2, 'L', 2]]],
      ['Kayla Ford', -22, 9, 'delivered', [[5, 'S', 1], [4, 'S', 1], [3, 'S', 1]]],
      ['Andre Wells', -18, 15, 'cancelled', [[3, 'L', 1]]],
      ['Jordan Avery', -16, 10, 'delivered', [[2, 'L', 2]]],
      ['Tyler Brooks', -28, 12, 'declined', [[5, 'M', 1]], { note: 'Out of stock in that size. Pick a different size or item and order again.', decided: true }],
      ['Tyler Brooks', -14, 9, 'delivered', [[1, 'M', 2]]],
      ['Chris Hall', -15, 8, 'ordered', [[3, 'L', 1], [7, '', 1]]],
      ['Casey Morgan', -11, 16, 'ordered', [[3, 'L', 1]]],
      ['Maria Lopez', -9, 9, 'ordered', [[3, 'M', 1]]],
      ['Kayla Ford', -7, 10, 'ordered', [[2, 'S', 1], [7, '', 1]]],
      ['Jake Miller', -6, 11, 'pending', [[4, 'XL', 1], [0, 'XL', 1]]],
      ['Riley Nguyen', -5, 14, 'pending', [[2, 'M', 1], [7, '', 1]]],
      ['Luis Garcia', -4, 9, 'pending', [[0, 'L', 1]]],
      ['Sam Ortiz', -3, 13, 'pending', [[5, 'XL', 1]]],
      ['Dana Reed', -2, 15, 'pending', [[0, 'M', 3], [7, '', 1]]],
      ['Andre Wells', -1, 10, 'pending', [[3, '2XL', 1]]],
      ['Maria Lopez', 0, 8, 'pending', [[8, '', 1]]]
    ];
    // Orders are created oldest first so each one sees the allotment the earlier ones left.
    store.hub_uniform_orders = [];
    P.sort(function(a, b){ return a[1] - b[1]; }).forEach(function(p){
      var extra = p[5] && typeof p[5] === 'object' ? p[5] : {};
      var o = buildOrder(ctx, N(p[0]), ctx.iso(p[1], p[2]), p[3], p[4], { note: extra.note || null });
      if(extra.decided) o.decided_at = ctx.iso(p[1] + 1, 10);
      else if(p[3] === 'ordered' || p[3] === 'delivered') o.decided_at = ctx.iso(p[1] + 1, 10);
      if(p[5] === 'deducted' && Number(o.overage) > 0){
        o.deducted_at = ctx.iso(p[1] + 12, 9); o.deducted_by = mgr.user_id; o.deduction_note = 'Taken from the next paycheck';
      }
      store.hub_uniform_orders.push(o);
    });
  }
  D.seeders.push(seedUniforms);

  // ---------- rpcs ----------
  function isManager(s){ return s && (s.role === 'admin' || s.role === 'manager'); }
  function me(ctx){ return ctx.me; }
  function needManager(ctx){ if(!isManager(me(ctx))) throw new Error('Only managers can do that.'); }
  function findOrder(ctx, id){
    var o = ctx.store.hub_uniform_orders.filter(function(x){ return String(x.id) === String(id); })[0];
    if(!o) throw new Error('That order no longer exists.');
    return o;
  }
  function touch(ctx, o, patch){
    var old = Object.assign({}, o);
    Object.assign(o, patch);
    D.emit('hub_uniform_orders', 'UPDATE', o, old);
  }

  D.rpcs.hub_uniform_balance = function(args, ctx){
    args = args || {};
    var who = args.p_staff || me(ctx).user_id, y = year(ctx);
    if(who !== me(ctx).user_id) needManager(ctx);
    var allot = allotmentFor(ctx.store, who, y), used = usedFor(ctx.store, who, y);
    return [{ year: y, allotment: money(allot), used: money(used), remaining: money(Math.max(allot - used, 0)) }];
  };

  D.rpcs.hub_uniform_order = function(args, ctx){
    var store = ctx.store, who = me(ctx), y = year(ctx);
    var lines = Array.isArray(args.p_lines) ? args.p_lines : [];
    if(!lines.length) throw new Error('Your order is empty.');
    if(args.p_client_key){
      var dup = store.hub_uniform_orders.filter(function(o){ return o.client_key === args.p_client_key && o.staff_id === who.user_id; })[0];
      if(dup) return dup.id;
    }
    var id = ctx.id(), rows = lines.map(function(l){
      var it = store.hub_uniform_items.filter(function(x){ return String(x.id) === String(l.item_id) && x.active !== false; })[0];
      if(!it) throw new Error('An item in your order is no longer available.');
      var sizes = it.sizes || [], size = l.size || '';
      if(sizes.length ? !sizes.some(function(z){ return z.label === size; }) : size) throw new Error('A size in your order is no longer available.');
      var qty = Math.floor(Number(l.qty));
      if(!(qty >= 1 && qty <= 20)) throw new Error('Pick a quantity from 1 to 20.');
      return mkLine(id, it, size, qty);
    });
    var total = rows.reduce(function(s, l){ return s + cents(l.line_total); }, 0) / 100;
    var allot = allotmentFor(store, who.user_id, y), left = Math.max(allot - usedFor(store, who.user_id, y), 0);
    var overage = Math.max(Math.round((total - left) * 100) / 100, 0);
    if(Math.abs(total - Number(args.p_expected_total)) > 0.005 || Math.abs(overage - Number(args.p_expected_overage)) > 0.005)
      throw new Error('Prices or your balance changed. Review your order and try again.');
    if(overage > 0 && !args.p_authorize) throw new Error('This order goes over your allotment. Authorize the payroll deduction to place it.');
    var now = ctx.now.toISOString();
    var o = { id: id, staff_id: who.user_id, employee: who.display_name, year: y, status: 'pending',
      allotment: money(allot), total: money(total), allotment_used: money(total - overage), overage: money(overage),
      auth_text: overage > 0 ? authText(overage) : null, auth_at: overage > 0 ? now : null,
      note: null, decided_at: null, deducted_at: null, deducted_by: null, deduction_note: null,
      client_key: args.p_client_key || ctx.id(), created_at: now, hub_uniform_order_lines: rows };
    store.hub_uniform_orders.unshift(o);
    D.emit('hub_uniform_orders', 'INSERT', o, null);
    return id;
  };

  D.rpcs.hub_uniform_cancel = function(args, ctx){
    var o = findOrder(ctx, args.p_order);
    if(o.staff_id !== me(ctx).user_id) throw new Error('You can only cancel your own orders.');
    if(o.status !== 'pending') throw new Error('Only a pending order can be cancelled.');
    touch(ctx, o, { status: 'cancelled', decided_at: ctx.now.toISOString() });
    return null;
  };

  var NEXT = { pending: ['ordered', 'declined'], ordered: ['delivered', 'declined'], delivered: ['declined'] };
  D.rpcs.hub_uniform_set_status = function(args, ctx){
    needManager(ctx);
    var o = findOrder(ctx, args.p_order), to = args.p_status;
    if((NEXT[o.status] || []).indexOf(to) < 0) throw new Error('This order is already ' + o.status + '.');
    if(to === 'declined' && o.deducted_at) throw new Error('This order is already deducted, so it can no longer be declined.');
    var patch = { status: to, decided_at: ctx.now.toISOString() };
    if(to === 'declined' || args.p_note) patch.note = args.p_note || null;
    touch(ctx, o, patch);
    return null;
  };

  D.rpcs.hub_uniform_mark_deducted = function(args, ctx){
    needManager(ctx);
    var o = findOrder(ctx, args.p_order);
    if(!(Number(o.overage) > 0)) throw new Error('This order has nothing to deduct.');
    if(o.deducted_at) throw new Error('This order is already marked deducted.');
    if(o.status === 'declined' || o.status === 'cancelled') throw new Error('A ' + o.status + ' order has nothing to deduct.');
    touch(ctx, o, { deducted_at: ctx.now.toISOString(), deducted_by: me(ctx).user_id, deduction_note: args.p_note || null });
    return null;
  };
})();
