// Products (Sales > Products): the things Hero sells on jobs (faucet covers, downspout filters, gutter sticks), counted
// per place: the shop and each truck. Every count change goes through a database function that writes a movement row
// and never lets a count go below zero; this page only reads the tables and calls those functions.
//  Managers: tabs Stock (each product with its total, shop count and a chip per truck; tap a count to adjust it, tap
//    the product to edit it; top up any truck), Service Minder (product sales still to type into the work order, tick
//    when entered, with Undo) and History (every movement, filtered by product and place).
//  Techs: their truck's counts only.
//  A tech with a truck sees "Top up Truck 2" on the Products page from midnight until he taps Loaded or it's noon;
//    Loaded moves what the shop has, and the card then shows anything the shop was short of.
// Database (docs/superpowers/plans/2026-12-08-product-upsells.md, Task 1): hub_products, hub_stock, hub_stock_moves,
// hub_upsells.data.products; hub_product_save, hub_stock_adjust, hub_stock_topup, hub_upsell_sm_tick.
// If a table or function isn't there yet, the page shows an empty state instead of failing.
// window.hqProducts = { open(), refresh(), photoUrl(path) -> Promise<signed URL | null> }
(function(){
  'use strict';
  var BUCKET = 'hub-asset-uploads', PHOTO_DIR = 'products/', MAX_SIDE = 1200;
  var REASONS = ['Delivery came in', 'Counted the shelf', 'Damaged', 'Other'];
  var S = { products: [], stock: [], moves: [], sales: [], loaded: false, loading: null, err: '', missing: false,
    movesLoaded: false, salesLoaded: false, tab: 'stock', smView: 'todo', hProduct: '', hPlace: '', urls: {} };
  var chan = null;
  // The React page (src/products, html.hq-rproducts) draws this page and its sheets; this file keeps the data and the
  // saves (window.hqProducts below) and says hq:products-changed whenever there is something new to draw.
  // ?products=old turns the React page off on this device and this file draws again.
  function reactOn(){ return document.documentElement.classList.contains('hq-rproducts') && !!window.hqProductsUI; }
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:products-changed')); }catch(e){} }

  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ return window.authUser || {}; }
  function isMgr(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function errText(e){ var m = e && (e.message || e.error_description) || String(e || ''); return m.replace(/^.*?:\s*(?=[A-Z])/, ''); }
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function money(n){ n = Math.round(num(n) * 100) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function plural(n, a, b){ return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  // "Downspout filter" -> "Downspout filters" for a count other than one.
  function pluralName(name, n){ name = String(name || 'item'); if(n === 1 || /s$/i.test(name)) return name; return /[^aeiou]y$/i.test(name) ? name.slice(0, -1) + 'ies' : name + 's'; }
  function ymd(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return ymd(new Date()); }
  function fmtDay(k){ if(!k) return 'No date'; var t = today(), d = new Date(String(k).slice(0, 10) + 'T12:00:00'); if(String(k).slice(0, 10) === t) return 'Today'; var y = new Date(); y.setDate(y.getDate() - 1); if(String(k).slice(0, 10) === ymd(y)) return 'Yesterday'; return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function fmtTime(ts){ if(!ts) return ''; var d = new Date(ts); return (ymd(d) === today() ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ') + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function key(s){ return String(s || '').trim().toLowerCase(); }
  // A table or function that isn't in the database yet (Task 1 still being applied, or an older database).
  function isMissing(e){ var c = String(e && e.code || ''), m = String(e && e.message || ''); return c === '42P01' || c === '42883' || c === 'PGRST202' || c === 'PGRST205' || /does not exist|could not find the (table|function)/i.test(m); }

  // ---------- trucks ----------
  // Every truck Hero HQ knows (as js/asset-trucks.js lists them): the defaults, Team Directory assignments, inspections,
  // and any truck that already holds stock.
  function trucks(){
    var seen = {}, out = [];
    function add(t){ t = String(t || '').trim(); var k = key(t); if(!t || k === 'shop' || seen[k]) return; seen[k] = 1; out.push(t); }
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    (window.empProfileData || []).forEach(function(p){ if(p) add(p.truck); });
    try{ ((typeof truckRows !== 'undefined' && truckRows) || []).forEach(function(x){ add(x.truck); }); }catch(e){}
    S.stock.forEach(function(r){ add(r.place); });
    return out.sort(function(a, b){ return a.localeCompare(b, undefined, { numeric: true }); });
  }
  function drivers(t){
    var k = key(t), out = [];
    (window.empProfileData || []).forEach(function(p){ if(p && p.name && key(p.truck) === k) out.push(String(p.name).trim().split(/\s+/)[0]); });
    return out;
  }
  // The signed-in person's truck from the Team Directory (only an assigned truck counts, not the last one driven).
  function myTruck(){
    try{ if(typeof window.hhMyTruck === 'function'){ var t = window.hhMyTruck(); return t && t.assigned && t.truck ? t.truck : ''; } }catch(e){}
    var u = me(), n = key(u.username), rows = window.empProfileData || [];
    for(var i = 0; i < rows.length; i++){ var x = rows[i]; if(x && x.truck && ((u.uid && (x.staffId === u.uid || x.id === 'login-' + u.uid)) || (n && key(x.name) === n))) return String(x.truck).trim(); }
    return '';
  }

  // ---------- data ----------
  function active(){ return S.products.filter(function(p){ return p.active !== false; }); }
  function prod(id){ return S.products.filter(function(p){ return p.id === id; })[0] || null; }
  function qty(pid, place){ var k = key(place), r = S.stock.filter(function(x){ return x.product_id === pid && key(x.place) === k; })[0]; return r ? num(r.qty) : 0; }
  function total(pid){ return S.stock.filter(function(x){ return x.product_id === pid; }).reduce(function(t, x){ return t + num(x.qty); }, 0); }
  // Only a truck someone drives (Team Directory) can be low; a spare truck at 0 isn't a problem.
  function truckLow(p, t){ return p.low_at != null && drivers(t).length > 0 && qty(p.id, t) <= num(p.low_at); }
  function shopLow(p){ return p.reorder_at != null && qty(p.id, 'shop') <= num(p.reorder_at); }
  // What a truck needs this morning to get back to each product's carry amount.
  function needs(truck){
    return active().map(function(p){ return { p: p, n: Math.max(0, num(p.carry) - qty(p.id, truck)) }; }).filter(function(x){ return x.n > 0; });
  }
  async function q(promise){ var r = await promise; if(r && r.error) throw r.error; return r ? r.data : null; }
  async function rpc(fn, args){ var r = await db().rpc(fn, args); if(r.error) throw r.error; return r.data; }

  function load(force){
    if(!db() || !me().uid) return Promise.resolve();
    if(S.loading && !force) return S.loading;
    S.loading = (async function(){
      try{
        var res = await Promise.all([
          q(db().from('hub_products').select('*').order('pos', { ascending: true }).order('name', { ascending: true })),
          q(db().from('hub_stock').select('product_id, place, qty'))
        ]);
        S.products = res[0] || []; S.stock = res[1] || []; S.err = ''; S.missing = false;
      }catch(e){
        if(window.console) console.warn('Hero HQ: products', e);
        if(isMissing(e)){ S.missing = true; S.err = ''; S.products = []; S.stock = []; }
        else if(!S.loaded) S.err = navigator.onLine === false ? 'You’re offline. Products load when you’re back online.' : 'Check your signal, then try again.';
      }
      S.loaded = true; S.loading = null;
      if(isMgr() && !S.missing){ if(S.tab === 'history' || S.movesLoaded) await loadMoves(); if(S.tab === 'sm' || S.salesLoaded) await loadSales(); else loadSales().then(paint); }
      await signPhotos();
      paint(); listen();
    })();
    return S.loading;
  }
  async function loadMoves(){
    try{ S.moves = (await q(db().from('hub_stock_moves').select('*').order('at', { ascending: false }).limit(300))) || []; }
    catch(e){ if(window.console) console.warn('Hero HQ: stock moves', e); S.moves = []; }
    S.movesLoaded = true;
  }
  function lines(d){ return Array.isArray(d && d.products) ? d.products.filter(function(x){ return x && num(x.qty != null ? x.qty : x.quantity) > 0; }) : []; }
  async function loadSales(){
    try{
      var rows = (await q(db().from('hub_upsells').select('id, data, created_by, created_by_name, created_at').order('created_at', { ascending: false }).limit(1000))) || [];
      S.sales = rows.map(function(r){ return Object.assign({}, r.data || {}, { id: r.id, byName: r.created_by_name, at: r.created_at }); }).filter(function(x){ return lines(x).length; });
    }catch(e){ if(window.console) console.warn('Hero HQ: product sales', e); S.sales = []; }
    S.salesLoaded = true;
  }
  // Product photos live in the private uploads bucket (products/...): signed links, reused for the hour.
  async function signPhotos(){
    var need = S.products.map(function(p){ return p.photo; }).filter(function(p){ return p && !/^(https?:|data:|blob:)/.test(p) && !S.urls[p]; });
    if(!need.length || !db() || !db().storage) return;
    try{
      var r = await db().storage.from(BUCKET).createSignedUrls(need, 3600);
      (r && r.data || []).forEach(function(x){ if(x && x.signedUrl) S.urls[x.path] = x.signedUrl; });
    }catch(e){}
  }
  // A product photo's link for other pages (the upsell form): a Promise of a signed URL, or null.
  function signedPhoto(path){
    path = String(path || ''); if(!path) return Promise.resolve(null);
    if(/^(https?:|data:|blob:)/.test(path)) return Promise.resolve(path);
    if(S.urls[path]) return Promise.resolve(S.urls[path]);
    if(!db() || !db().storage) return Promise.resolve(null);
    return Promise.resolve().then(function(){ return db().storage.from(BUCKET).createSignedUrl(path, 3600); })
      .then(function(r){ var u = r && !r.error && r.data && r.data.signedUrl; if(u) S.urls[path] = u; return u || null; }, function(){ return null; });
  }
  function photoUrl(p){ var v = p && p.photo; if(!v) return ''; return /^(https?:|data:|blob:)/.test(v) ? v : (S.urls[v] || ''); }
  function thumb(p, cls){
    var u = photoUrl(p);
    return '<span class="pr-thumb' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + ic('tag', 20) + '</span>';
  }
  function listen(){
    if(chan || !db() || !db().channel) return;
    try{
      var again = function(){ clearTimeout(listen.t); listen.t = setTimeout(function(){ load(true); }, 300); };
      chan = db().channel('hub-products-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_stock' }, again)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_products' }, again)
        .subscribe();
    }catch(e){ chan = null; }
  }

  // ---------- page ----------
  function onPage(){ var s = $('products'); return !!(s && s.classList.contains('active')); }
  function root(){
    var r = $('products-root'); if(r) return r;
    var s = $('products'); if(!s) return null;
    var body = s.querySelector('.tool-body') || s;
    r = document.createElement('div'); r.id = 'products-root'; body.appendChild(r);
    return r;
  }
  function paint(){ render(); refreshFab(); }
  function render(){
    if(reactOn()){ say(); return; }
    var box = root(); if(!box) return;
    if(!S.loaded){ box.innerHTML = '<div class="pr-page"><div class="pr-skel" aria-hidden="true"><i></i><i></i><i></i></div></div>'; return; }
    var html;
    if(S.err) html = heroHtml() + '<section class="pr-card">' + window.hqEmpty({ icon: 'alert-triangle', title: 'Couldn’t load products', text: S.err, action: { label: 'Try again', icon: false, attrs: 'data-pr="retry"' } }) + '</section>';
    else if(isMgr()) html = heroHtml() + tabsHtml() + (S.tab === 'sm' ? smHtml() : S.tab === 'history' ? historyHtml() : stockHtml());
    else html = heroHtml() + techHtml();
    box.innerHTML = '<div class="pr-page' + (isMgr() ? ' is-mgr' : ' is-tech') + '">' + html + '</div>';
  }
  // The phone page header (laptops never show it): units in stock, or the zero sentence.
  function heroHtml(){
    if(!window.hqHero) return '';
    if(isMgr()){
      var list = active(), units = list.reduce(function(t, p){ return t + total(p.id); }, 0);
      var low = list.filter(function(p){ return shopLow(p); }).length, todo = smTodo().length, body;
      if(S.missing) body = '<div class="pgh-big pr-calm">Not set up yet</div><p class="pgh-sub">Stock shows here once the products tables are in.</p>';
      else if(units){
        // Lead with the job: what to reorder or enter, then the stock count.
        body = (low ? '<div class="pgh-big">' + low + '<u>' + (low === 1 ? 'product to reorder' : 'products to reorder') + '</u></div>'
            : todo ? '<div class="pgh-big">' + todo + '<u>' + (todo === 1 ? 'sale to enter' : 'sales to enter') + '</u></div>'
            : '<div class="pgh-big">' + units + '<u>' + (units === 1 ? 'unit in stock' : 'units in stock') + '</u></div>') +
          '<p class="pgh-sub">' + (low || todo ? units + (units === 1 ? ' unit' : ' units') + ' in stock' + (low && todo ? ', ' + todo + ' to enter in Service Minder' : '') : 'Nothing to reorder or enter') + '</p>' +
          (low || todo ? '<div class="pgh-acts">' + (low ? '<button type="button" data-pr-tab="stock">Reorder</button>' : '') + (todo ? '<button type="button" data-pr-tab="sm">Enter sales</button>' : '') + '</div>' : '');
      } else body = '<div class="pgh-big pr-calm">' + (S.products.length ? 'Nothing in stock' : 'No products yet') + '</div><p class="pgh-sub">' + (S.products.length ? 'Adjust the shop count when a delivery comes in.' : 'Add the products techs sell on jobs, with their price and what techs earn.') + '</p>';
      return hqHero({ icon: 'tag', title: 'Products', sub: list.length ? plural(list.length, 'product') + ' on sale' : 'Shop and truck stock', body: body, cls: 'pgx-pr' });
    }
    var t = myTruck(), n = t ? active().reduce(function(s, p){ return s + qty(p.id, t); }, 0) : 0;
    return hqHero({ icon: 'truck', title: 'Products', sub: t ? 'On ' + t : 'No truck yet',
      body: S.missing ? '<div class="pgh-big pr-calm">Not set up yet</div><p class="pgh-sub">Your truck’s products show here soon.</p>' : t ? (n ? '<div class="pgh-big">' + n + '<u>' + (n === 1 ? 'unit on your truck' : 'units on your truck') + '</u></div>' : '<div class="pgh-big pr-calm">Your truck is empty</div><p class="pgh-sub">Load products from the shop in the morning.</p>')
        : '<div class="pgh-big pr-calm">You’re not on a truck</div><p class="pgh-sub">A manager sets your truck in the Team Directory.</p>', cls: 'pgx-pr' });
  }
  function tabsHtml(){
    var n = smTodo().length;
    return '<div class="pr-head"><div class="m3-tabs is-fill pr-tabs" role="tablist" aria-label="Products">' + [['stock', 'Stock'], ['sm', 'Service Minder'], ['history', 'History']].map(function(t){
      return '<button type="button" class="m3-tab" role="tab" data-pr-tab="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + (t[0] === 'sm' && n ? '<span class="m3-tab-n" aria-label="' + n + ' to enter">' + n + '</span>' : '') + '</button>';
    }).join('') + '</div>' + (S.tab === 'stock' && !S.missing ? '<div class="pr-acts"><button type="button" class="btn-secondary pr-btn" data-pr="topup">' + ic('truck', 18) + '<span>Top up a truck</span></button><button type="button" class="btn-primary pr-btn pr-add" data-pr="new">' + ic('plus', 18) + '<span>Add product</span></button></div>' : '') + '</div>';
  }
  function setupNote(){
    return '<section class="pr-card">' + window.hqEmpty({ icon: 'tag', title: 'Products aren’t set up yet', text: 'The stock tables are still being added. Check back after the next update.' }) + '</section>';
  }

  // Stock: one row per product, the shop and each truck as chips. Low counts are amber.
  function stockHtml(){
    if(S.missing) return setupNote();
    if(!S.products.length) return '<section class="pr-card">' + window.hqEmpty({ icon: 'tag', title: 'No products yet', text: 'Add a product with its price, what a tech earns per unit and how many each truck carries.', action: { label: 'Add product', attrs: 'data-pr="new"' } }) + '</section>';
    var ts = trucks(), list = S.products.slice().sort(function(a, b){ return (a.active === false) - (b.active === false) || num(a.pos) - num(b.pos) || String(a.name).localeCompare(String(b.name)); });
    return '<section class="pr-card pr-stock" aria-label="Stock">' + list.map(function(p){
      var off = p.active === false;
      var chips = '<button type="button" class="pr-cnt is-shop' + (shopLow(p) && !off ? ' is-low' : '') + '" data-pr-adj="' + esc(p.id) + '" data-place="shop" aria-label="' + esc('Shop: ' + qty(p.id, 'shop') + ', adjust') + '"><span>Shop</span><b>' + qty(p.id, 'shop') + '</b></button>' +
        ts.map(function(t){ var n = qty(p.id, t), low = !off && truckLow(p, t);
          return '<button type="button" class="pr-cnt' + (low ? ' is-low' : '') + (n ? '' : ' is-zero') + '" data-pr-adj="' + esc(p.id) + '" data-place="' + esc(t) + '" aria-label="' + esc(t + ': ' + n + (low ? ', low' : '') + ', adjust') + '"><span>' + esc(t) + '</span><b>' + n + '</b></button>'; }).join('');
      return '<article class="pr-prod' + (off ? ' is-off' : '') + '">' +
        '<button type="button" class="pr-ph" data-pr-edit="' + esc(p.id) + '" aria-label="' + esc('Edit ' + p.name) + '">' + thumb(p) +
          '<span class="pr-nm"><b>' + esc(p.name) + '</b><small>' + esc(money(p.price) + ' each, tech earns ' + money(p.earn) + ', carry ' + num(p.carry)) + (off ? ', hidden from the form' : '') + '</small></span>' +
          '<span class="pr-tot"><b>' + total(p.id) + '</b><small>total</small></span>' + ic('chevron-right', 16) + '</button>' +
        '<div class="pr-cnts">' + chips + '</div></article>';
    }).join('') + '<p class="pr-foot">' + ic('info', 16) + '<span>Tap a count to change it. Amber means a truck is at its low alert or the shop is at its reorder level.</span></p></section>';
  }

  // Service Minder: product sales the office still has to add to the work order.
  function smTodo(){ return S.sales.filter(function(x){ return !x.sm_entered_at && (x.status || 'submitted') !== 'declined'; }); }
  function smDone(){ return S.sales.filter(function(x){ return !!x.sm_entered_at; }).sort(function(a, b){ return String(b.sm_entered_at).localeCompare(String(a.sm_entered_at)); }).slice(0, 60); }
  function lineText(x){ return lines(x).map(function(l){ var p = prod(l.product_id); return (l.name || (p && p.name) || 'Product') + ' × ' + num(l.qty != null ? l.qty : l.quantity); }).join(', '); }
  function stPill(x){ var s = x.status || 'submitted'; return s === 'approved' ? '<span class="hq-dot-badge is-ok">Approved</span>' : s === 'declined' ? '<span class="hq-dot-badge is-bad">Declined</span>' : '<span class="hq-dot-badge is-warn">Waiting</span>'; }
  function smHtml(){
    if(S.missing) return setupNote();
    if(!S.salesLoaded) return '<section class="pr-card"><div class="pr-skel" aria-hidden="true"><i></i><i></i></div></section>';
    var todo = smTodo(), done = S.smView === 'done', list = done ? smDone() : todo;
    var head = '<div class="m3-chips pr-smv" role="group" aria-label="Show">' + [['todo', 'To enter', todo.length], ['done', 'Entered', 0]].map(function(c){
      var on = S.smView === c[0]; return '<button type="button" class="m3-chip" data-pr-smv="' + c[0] + '" aria-pressed="' + on + '">' + (on ? '<span class="m3-chip-ck">' + ic('check', 16) + '</span>' : '') + c[1] + (c[2] ? ' <span class="m3-chip-n">' + c[2] + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    if(!list.length) return '<section class="pr-card">' + head + window.hqEmpty({ icon: 'check-circle', compact: true, title: done ? 'Nothing ticked yet' : 'All entered', text: done ? 'Sales you tick show here.' : 'When a tech logs a product sale, it shows here until it’s on the work order.' }) + '</section>';
    var groups = {}, order = [];
    list.forEach(function(x){ var k = done ? String(x.sm_entered_at).slice(0, 10) : String(x.date || x.at || '').slice(0, 10); if(!groups[k]){ groups[k] = []; order.push(k); } groups[k].push(x); });
    if(!done) order.sort();
    return '<section class="pr-card pr-sm" aria-label="To enter in Service Minder">' + head +
      (done ? '' : '<p class="pr-lead">Add each sale to the job in Service Minder, then tick it.</p>') +
      order.map(function(k){
        return '<h3 class="pr-gh">' + esc(done ? 'Ticked ' + (/^(Today|Yesterday)$/.test(fmtDay(k)) ? fmtDay(k).toLowerCase() : fmtDay(k)) : fmtDay(k)) + '</h3><div class="pr-rows">' + groups[k].map(function(x){
          return '<div class="pr-smr' + (done ? ' is-done' : '') + '">' +
            '<label class="pr-tick"><input type="checkbox" data-pr-tick="' + esc(x.id) + '"' + (done ? ' checked' : '') + ' aria-label="' + esc((done ? 'Entered: ' : 'Mark entered: ') + (x.customer || 'sale')) + '"><span aria-hidden="true">' + ic('check', 18) + '</span></label>' +
            '<div class="pr-smt"><b>' + esc(x.customer || 'Customer not given') + '</b>' +
              '<span class="pr-sml">' + esc(lineText(x)) + '</span>' +
              '<span class="pr-smm">' + esc([x.address, x.employee || x.byName].filter(Boolean).join(', ')) + '</span></div>' + stPill(x) + '</div>';
        }).join('') + '</div>';
      }).join('') + '</section>';
  }

  // History: every movement, newest first.
  function placeName(p){ return !p ? '' : key(p) === 'shop' ? 'Shop' : p; }
  function moveText(m){
    var f = placeName(m.from_place), t = placeName(m.to_place);
    return f && t ? f + ' to ' + t : t ? 'Into ' + t : f ? 'Out of ' + f : '';
  }
  function historyHtml(){
    if(S.missing) return setupNote();
    if(!S.movesLoaded) return '<section class="pr-card"><div class="pr-skel" aria-hidden="true"><i></i><i></i></div></section>';
    var places = ['shop'].concat(trucks());
    var list = S.moves.filter(function(m){ return (!S.hProduct || m.product_id === S.hProduct) && (!S.hPlace || key(m.from_place) === key(S.hPlace) || key(m.to_place) === key(S.hPlace)); });
    var filters = '<div class="pr-filters"><label class="m3-field"><span>Product</span><select data-pr-hf="product"><option value="">All products</option>' + S.products.map(function(p){ return '<option value="' + esc(p.id) + '"' + (S.hProduct === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="m3-field"><span>Place</span><select data-pr-hf="place"><option value="">Shop and trucks</option>' + places.map(function(p){ return '<option value="' + esc(p) + '"' + (key(S.hPlace) === key(p) ? ' selected' : '') + '>' + esc(placeName(p)) + '</option>'; }).join('') + '</select></label></div>';
    if(!list.length) return '<section class="pr-card pr-hist">' + filters + window.hqEmpty({ icon: 'history', compact: true, title: S.moves.length ? 'Nothing matches' : 'No movements yet', text: S.moves.length ? 'Pick another product or place.' : 'Every count change shows here: sales, top-ups and adjustments.' }) + '</section>';
    return '<section class="pr-card pr-hist" aria-label="History">' + filters + '<div class="pr-rows">' + list.map(function(m){
      var p = prod(m.product_id), out = m.from_place && !m.to_place, n = num(m.qty);
      return '<div class="pr-mv">' + thumb(p, 'is-sm') + '<div class="pr-mvt"><b>' + esc((p ? p.name : 'Product') + ', ' + moveText(m)) + '</b><span>' + esc([m.reason, m.actor_name, fmtTime(m.at)].filter(Boolean).join(', ')) + '</span></div>' +
        '<span class="pr-mvn' + (out ? ' is-out' : '') + '">' + (out ? '−' : m.from_place ? '' : '+') + Math.abs(n) + '</span></div>';
    }).join('') + '</div></section>';
  }

  // A tech's view: his truck's counts.
  function techHtml(){
    if(S.missing) return setupNote();
    var t = myTruck();
    if(!t) return '<section class="pr-card">' + window.hqEmpty({ icon: 'truck', title: 'You’re not on a truck yet', text: 'A manager sets your truck in the Team Directory. Then your truck’s products show here.' }) + '</section>';
    var list = active();
    if(!list.length) return '<section class="pr-card">' + window.hqEmpty({ icon: 'tag', title: 'No products yet', text: 'When a manager adds products, what’s on ' + t + ' shows here.' }) + '</section>';
    var card = topupHtml(t, 'page');
    return card + '<section class="pr-card pr-truck" aria-label="' + esc(t) + '"><div class="pr-ch"><span class="pr-ico" aria-hidden="true">' + ic('truck', 20) + '</span><h3 class="m-card-title">' + esc(t) + '</h3></div><div class="pr-rows">' + list.map(function(p){
      var n = qty(p.id, t), low = truckLow(p, t);
      return '<div class="pr-tr">' + thumb(p) + '<div class="pr-nm"><b>' + esc(p.name) + '</b><small>' + esc(money(p.price) + ' each, you earn ' + money(p.earn) + ', carry ' + num(p.carry)) + '</small></div>' +
        '<span class="pr-on' + (low ? ' is-low' : '') + '"><b>' + n + '</b><small>' + (low ? 'low' : 'on truck') + '</small></span></div>';
    }).join('') + '</div></section>';
  }

  // ---------- the morning top-up (Home card, and the top of a tech's page) ----------
  var TOP_KEY = 'hq-pr-topup';
  function topState(){ try{ var v = JSON.parse(localStorage.getItem(TOP_KEY) || 'null'); return v && v.day === today() ? v : null; }catch(e){ return null; } }
  function setTopState(v){ try{ if(v) localStorage.setItem(TOP_KEY, JSON.stringify(Object.assign({ day: today() }, v))); else localStorage.removeItem(TOP_KEY); }catch(e){} }
  function morning(){ return new Date().getHours() < 12; }
  // where: 'home' | 'page'. Empty when there's nothing to load, after noon, or once loaded in full.
  function topupHtml(truck, where){
    if(!truck || !S.loaded || S.missing || S.err || !morning()) return '';
    var st = topState(); if(st && key(st.truck) === key(truck) && st.full) return '';
    var list = needs(truck); if(!list.length) return '';
    var short = !!(st && key(st.truck) === key(truck) && st.short);
    return '<section class="pc pr-top' + (short ? ' is-short pc-y' : '') + (where === 'page' ? ' is-page' : '') + '" aria-label="' + esc((short ? 'Still missing on ' : 'Top up ') + truck) + '">' +
      '<div class="pr-top-h"><span class="pr-top-ic" aria-hidden="true">' + ic(short ? 'alert-triangle' : 'truck', 20) + '</span><span class="pr-top-t"><b>' + esc(short ? truck + ' is still short' : 'Top up ' + truck) + '</b><small>' + (short ? 'The shop ran out. Managers have been told.' : 'Load these from the shop before you head out.') + '</small></span></div>' +
      '<ul class="pr-top-l">' + list.map(function(x){ return '<li><b>' + x.n + '</b><span>' + esc((short ? '' : 'Add ') + x.n + ' ' + pluralName(x.p.name, x.n)) + (short ? ' still missing' : '') + '</span></li>'; }).join('') + '</ul>' +
      '<button type="button" class="' + (short ? 'btn-secondary' : 'btn-primary') + ' pr-top-b" data-pr-load="' + esc(truck) + '">' + (short ? 'Load again' : 'Loaded') + '</button></section>';
  }
  async function loadTruck(btn, truck){
    if(btn) btn.disabled = true;
    try{
      var res = await rpc('hub_stock_topup', { p_truck: truck });
      var rows = Array.isArray(res) ? res : [], moved = 0, missing = 0;
      rows.forEach(function(r){ moved += num(r.moved); missing += num(r.missing); });
      setTopState(missing > 0 ? { truck: truck, short: true } : { truck: truck, full: true });
      await load(true);
      if(missing > 0) snack((moved ? 'Loaded ' + plural(moved, 'unit') + '. ' : '') + 'The shop is short ' + plural(missing, 'unit') + '; managers have been told.', { kind: 'info' });
      else snack(moved ? 'Loaded ' + plural(moved, 'unit') + ' onto ' + truck : truck + ' is already full');
      return true;
    }catch(e){
      if(btn) btn.disabled = false;
      snack(isMissing(e) ? 'Top-ups aren’t set up yet. Try again after the next update.' : 'Couldn’t load ' + truck + ': ' + errText(e), { kind: 'error' });
      return false;
    }
  }

  // ---------- sheets ----------
  function openAdjust(pid, place){
    var p = prod(pid); if(!p || !window.hhSheet || !isMgr()) return;
    var cur = qty(pid, place), name = placeName(place), reason = '';
    var body = document.createElement('div'); body.className = 'pr-form';
    body.innerHTML = '<div class="pr-sub">' + thumb(p, 'is-sm') + '<span>' + esc(p.name) + ', ' + esc(name) + ' has <b>' + cur + '</b></span></div>' +
      '<div class="pr-lab" id="pr-adj-l">New count</div><div class="pr-step" role="group" aria-labelledby="pr-adj-l"><button type="button" data-step="-1" aria-label="One less">−</button><input id="pr-adj-n" type="number" inputmode="numeric" min="0" step="1" value="' + cur + '" aria-labelledby="pr-adj-l"><button type="button" data-step="1" aria-label="One more">+</button></div>' +
      '<p class="pr-diff" id="pr-adj-d" aria-live="polite"></p>' +
      '<div class="pr-lab" id="pr-rs-l">Why</div><div class="m3-chips pr-reasons" role="radiogroup" aria-labelledby="pr-rs-l">' + REASONS.map(function(r){ return '<button type="button" class="m3-chip" role="radio" aria-checked="false" data-rs="' + esc(r) + '">' + esc(r) + '</button>'; }).join('') + '</div>' +
      '<label class="m3-field" id="pr-adj-nf" hidden><span>What happened</span><input id="pr-adj-note" maxlength="120" placeholder="A few words for the history"></label>';
    var inp = body.querySelector('#pr-adj-n');
    function diff(){ var v = Math.max(0, Math.floor(num(inp.value))), d = v - cur; body.querySelector('#pr-adj-d').textContent = d ? (d > 0 ? d + ' more than now' : -d + ' fewer than now') : 'Same as now'; }
    body.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      if(b.hasAttribute('data-step')){ inp.value = Math.max(0, Math.floor(num(inp.value)) + +b.getAttribute('data-step')); diff(); }
      if(b.hasAttribute('data-rs')){ reason = b.getAttribute('data-rs'); body.querySelectorAll('[data-rs]').forEach(function(x){ x.setAttribute('aria-checked', String(x === b)); }); body.querySelector('#pr-adj-nf').hidden = reason !== 'Other'; }
    });
    inp.addEventListener('input', diff); diff();
    window.hhSheet({ title: 'Adjust ' + name, body: body, actions: [
      { label: 'Cancel', kind: 'text' },
      { label: 'Save count', kind: 'filled', run: function(){
        var v = Math.floor(num(inp.value)), note = body.querySelector('#pr-adj-note').value.trim();
        if(inp.value === '' || v < 0) { snack('Enter a count of 0 or more.', { kind: 'error' }); return false; }
        if(!reason){ snack('Pick why the count changed.', { kind: 'error' }); return false; }
        if(reason === 'Other' && !note){ snack('Add a few words about what happened.', { kind: 'error' }); return false; }
        if(v === cur){ return true; }
        return rpc('hub_stock_adjust', { p_product: pid, p_place: place, p_qty: v, p_reason: reason === 'Other' ? note : (note ? reason + ': ' + note : reason) })
          .then(function(){ snack(name + ' now has ' + v + ' ' + pluralName(p.name, v).toLowerCase()); S.movesLoaded = false; return load(true); })
          .catch(function(e){ snack('Couldn’t save the count: ' + errText(e), { kind: 'error' }); return false; });
      } }
    ] });
  }
  function shrink(file){
    return new Promise(function(resolve){
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function(){
        try{
          var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w, h));
          var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function(b){ URL.revokeObjectURL(u); resolve(b ? { blob: b, type: 'image/jpeg' } : { blob: file, type: file.type }); }, 'image/jpeg', 0.82);
        }catch(e){ URL.revokeObjectURL(u); resolve({ blob: file, type: file.type }); }
      };
      img.onerror = function(){ URL.revokeObjectURL(u); resolve({ blob: file, type: file.type || 'image/jpeg' }); };
      img.src = u;
    });
  }
  function openEditor(p){
    if(!isMgr() || !window.hhSheet) return;
    var edit = !!p; p = p || { name: '', price: '', earn: '', carry: 3, low_at: 1, reorder_at: 10, active: true, photo: '' };
    var file = null, preview = photoUrl(p);
    var body = document.createElement('div'); body.className = 'pr-form';
    function f(id, label, val, attrs){ return '<label class="m3-field"><span>' + label + '</span><input id="' + id + '" value="' + esc(val == null ? '' : val) + '" ' + (attrs || '') + '></label>'; }
    body.innerHTML = '<div class="pr-photo"><span class="pr-thumb is-lg" id="pr-ed-ph">' + (preview ? '<img src="' + esc(preview) + '" alt="">' : ic('camera', 24)) + '</span>' +
        '<label class="btn-secondary pr-btn pr-up">' + ic('camera', 18) + '<span>' + (preview ? 'Change photo' : 'Add a photo') + '</span><input type="file" accept="image/*" id="pr-ed-file" hidden></label></div>' +
      f('pr-ed-name', 'Name', p.name, 'maxlength="60" placeholder="What the customer buys" autocomplete="off"') +
      '<div class="pr-row2">' + f('pr-ed-price', 'Price per unit ($)', p.price, 'type="number" inputmode="decimal" min="0" step="0.01"') + f('pr-ed-earn', 'Tech earns per unit ($)', p.earn, 'type="number" inputmode="decimal" min="0" step="0.01"') + '</div>' +
      '<div class="pr-row3">' + f('pr-ed-carry', 'Each truck carries', p.carry, 'type="number" inputmode="numeric" min="0" step="1"') + f('pr-ed-low', 'Truck low alert at', p.low_at, 'type="number" inputmode="numeric" min="0" step="1"') + f('pr-ed-re', 'Shop reorder at', p.reorder_at, 'type="number" inputmode="numeric" min="0" step="1"') + '</div>' +
      '<p class="pr-hint">Techs can’t change the price when they log a sale. A sale keeps the price and earnings it was sold at.</p>' +
      '<label class="pr-sw"><input type="checkbox" id="pr-ed-on"' + (p.active !== false ? ' checked' : '') + '><span><b>Sold on jobs</b><small>Off hides it from the upsell form. Its stock stays.</small></span></label>';
    body.querySelector('#pr-ed-file').addEventListener('change', function(e){
      var fl = e.target.files && e.target.files[0]; if(!fl) return; file = fl;
      body.querySelector('#pr-ed-ph').innerHTML = '<img src="' + esc(URL.createObjectURL(fl)) + '" alt="">';
    });
    function val(id){ return body.querySelector('#' + id).value.trim(); }
    window.hhSheet({ title: edit ? 'Edit ' + p.name : 'Add product', body: body, actions: [
      { label: 'Cancel', kind: 'text' },
      { label: edit ? 'Save' : 'Add product', kind: 'filled', run: async function(){
        var name = val('pr-ed-name'), nums = { price: val('pr-ed-price'), earn: val('pr-ed-earn'), carry: val('pr-ed-carry'), low_at: val('pr-ed-low'), reorder_at: val('pr-ed-re') };
        var why = !name ? 'Add the product’s name.' : nums.price === '' || num(nums.price) < 0 ? 'Add the price per unit.' : nums.earn === '' || num(nums.earn) < 0 ? 'Add what a tech earns per unit (0 is fine).' :
          ['carry', 'low_at', 'reorder_at'].some(function(k){ return nums[k] === '' || num(nums[k]) < 0 || Math.floor(num(nums[k])) !== num(nums[k]); }) ? 'Carry, low alert and reorder need whole numbers of 0 or more.' : '';
        if(why){ snack(why, { kind: 'error' }); return false; }
        var photo = p.photo || null;
        try{
          if(file){
            var r = await shrink(file), path = PHOTO_DIR + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
            var up = await db().storage.from(BUCKET).upload(path, r.blob, { contentType: r.type || 'image/jpeg', upsert: false, cacheControl: '3600' });
            if(up.error) throw up.error;
            photo = (up.data && up.data.path) || path;
          }
          var pos = edit ? num(p.pos) : S.products.reduce(function(m, x){ return Math.max(m, num(x.pos)); }, 0) + 1;
          await rpc('hub_product_save', { p_id: edit ? p.id : null, p: { name: name, photo: photo, price: num(nums.price), earn: num(nums.earn), carry: num(nums.carry), low_at: num(nums.low_at), reorder_at: num(nums.reorder_at), active: body.querySelector('#pr-ed-on').checked, pos: pos } });
          snack(edit ? 'Saved ' + name : 'Added ' + name);
          await load(true);
          return true;
        }catch(e){ snack((isMissing(e) ? 'Products aren’t set up yet. ' : 'Couldn’t save ' + (name || 'the product') + ': ') + errText(e), { kind: 'error' }); return false; }
      } }
    ] });
    if(!edit) setTimeout(function(){ var n = body.querySelector('#pr-ed-name'); if(n) n.focus(); }, 250);
  }
  // Managers: top up any truck from the stock view (the same function a tech's Loaded button calls).
  function openTopup(){
    if(!isMgr() || !window.hhSheet) return;
    var ts = trucks(), pick = ts.filter(function(t){ return needs(t).length; })[0] || ts[0] || '';
    var body = document.createElement('div'); body.className = 'pr-form';
    function paintList(){
      body.querySelectorAll('[data-tk]').forEach(function(b){ b.setAttribute('aria-checked', String(b.getAttribute('data-tk') === pick)); });
      var list = needs(pick), box = body.querySelector('#pr-tk-l');
      box.innerHTML = !list.length ? '<p class="pr-hint">' + esc(pick) + ' already carries everything it should.</p>' :
        '<ul class="pr-top-l">' + list.map(function(x){ var have = qty(x.p.id, 'shop'); return '<li><b>' + x.n + '</b><span>' + esc(pluralName(x.p.name, x.n)) + (have < x.n ? ' <em>shop has ' + have + '</em>' : '') + '</span></li>'; }).join('') + '</ul>';
    }
    body.innerHTML = '<div class="pr-lab" id="pr-tk-lab">Truck</div><div class="m3-chips pr-tks" role="radiogroup" aria-labelledby="pr-tk-lab">' + ts.map(function(t){
      var n = needs(t).reduce(function(s, x){ return s + x.n; }, 0), d = drivers(t);
      return '<button type="button" class="m3-chip" role="radio" data-tk="' + esc(t) + '" aria-checked="false">' + esc(t) + (d.length ? ' <small>' + esc(d.join(', ')) + '</small>' : '') + (n ? ' <span class="m3-chip-n">' + n + '</span>' : '') + '</button>';
    }).join('') + '</div><div class="pr-lab">Moves from the shop</div><div id="pr-tk-l"></div><p class="pr-hint">Only what the shop has moves. If it’s short, managers get a notification.</p>';
    body.addEventListener('click', function(e){ var b = e.target.closest('[data-tk]'); if(b){ pick = b.getAttribute('data-tk'); paintList(); } });
    paintList();
    window.hhSheet({ title: 'Top up a truck', body: body, actions: [
      { label: 'Cancel', kind: 'text' },
      { label: 'Load truck', kind: 'filled', run: function(){ if(!pick){ snack('Pick a truck.', { kind: 'error' }); return false; } if(!needs(pick).length) return true; return loadTruck(null, pick); } }
    ] });
  }

  // ---------- wiring ----------
  function tick(id, done){
    var x = S.sales.filter(function(s){ return s.id === id; })[0]; if(!x) return;
    var before = { at: x.sm_entered_at, by: x.sm_entered_by };
    x.sm_entered_at = done ? new Date().toISOString() : null; render();
    rpc('hub_upsell_sm_tick', { p_id: id, p_done: done }).then(function(){
      snack(done ? 'Marked entered: ' + (x.customer || 'sale') : 'Back on the list: ' + (x.customer || 'sale'), { action: 'Undo', onAction: function(){
        x.sm_entered_at = done ? null : new Date().toISOString(); render();
        rpc('hub_upsell_sm_tick', { p_id: id, p_done: !done }).catch(function(e){ loadSales().then(paint); snack('Couldn’t undo: ' + errText(e), { kind: 'error' }); });
      } });
    }).catch(function(e){ x.sm_entered_at = before.at; render(); snack('Couldn’t save that: ' + errText(e), { kind: 'error' }); });
  }
  function onClick(e){
    var t = e.target.closest && e.target.closest('[data-pr],[data-pr-tab],[data-pr-adj],[data-pr-edit],[data-pr-smv],[data-pr-load]'); if(!t) return;
    if(t.hasAttribute('data-pr-load')){ loadTruck(t, t.getAttribute('data-pr-load')); return; }
    if(t.hasAttribute('data-pr-tab')){
      S.tab = t.getAttribute('data-pr-tab'); render(); refreshFab();
      if(S.tab === 'history' && !S.movesLoaded) loadMoves().then(render);
      if(S.tab === 'sm' && !S.salesLoaded) loadSales().then(render);
      var nb = document.querySelector('[data-pr-tab="' + S.tab + '"]'); if(nb) nb.focus();
      return;
    }
    if(t.hasAttribute('data-pr-adj')){ openAdjust(t.getAttribute('data-pr-adj'), t.getAttribute('data-place')); return; }
    if(t.hasAttribute('data-pr-edit')){ openEditor(prod(t.getAttribute('data-pr-edit'))); return; }
    if(t.hasAttribute('data-pr-smv')){ S.smView = t.getAttribute('data-pr-smv'); render(); return; }
    var a = t.getAttribute('data-pr');
    if(a === 'retry'){ S.err = ''; S.loaded = false; render(); load(true); }
    else if(a === 'new') openEditor(null);
    else if(a === 'topup') openTopup();
  }
  document.addEventListener('click', function(e){ if(!reactOn() && e.target.closest && e.target.closest('#products-root')) onClick(e); });
  document.addEventListener('change', function(e){
    if(reactOn()) return;
    var c = e.target;
    if(c.matches && c.matches('#products-root [data-pr-tick]')){ tick(c.getAttribute('data-pr-tick'), c.checked); return; }
    if(c.matches && c.matches('#products-root [data-pr-hf]')){ if(c.getAttribute('data-pr-hf') === 'product') S.hProduct = c.value; else S.hPlace = c.value; render(); var n = document.querySelector('#products-root [data-pr-hf="' + c.getAttribute('data-pr-hf') + '"]'); if(n) n.focus(); }
  });
  function refreshFab(){
    if(!window.hhFab || reactOn()) return;
    window.hhFab('products', { label: 'Add product', icon: 'plus', show: function(){ return isMgr() && S.tab === 'stock' && !S.missing; }, run: function(){ openEditor(null); } });
  }
  function open(){ if(typeof window.goTo === 'function') window.goTo('products'); }
  function hookGoTo(){
    var og = window.goTo; if(typeof og !== 'function' || og.__hqProducts) return !!og;
    window.goTo = function(s){ var r = og.apply(this, arguments); if(s === 'products') setTimeout(function(){ render(); load(true); }, 0); return r; };
    window.goTo.__hqProducts = true;
    return true;
  }
  function start(){
    var tries = 0;
    (function hook(){ if(!hookGoTo() && tries++ < 40) setTimeout(hook, 100); })();
    refreshFab();
    var waits = 0;
    (function wait(){ if(me().uid && db()){ render(); load(); } else if(waits++ < 120) setTimeout(wait, 500); })();
  }
  window.addEventListener('hh:signed-in', function(){
    S.products = []; S.stock = []; S.moves = []; S.sales = []; S.loaded = false; S.movesLoaded = false; S.salesLoaded = false; S.tab = 'stock'; S.err = ''; S.missing = false;
    if(chan && db()){ try{ db().removeChannel(chan); }catch(e){} chan = null; }
    load(true);
  });
  // The Home card goes at noon without a database change.
  setInterval(function(){ if(S.loaded && onPage()) render(); }, 60000);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // Saves for the React page's sheets. Each resolves true when it saved (and has reloaded), false when it showed why not.
  function adjust(pid, place, v, reason, note){
    var p = prod(pid), name = placeName(place), cur = qty(pid, place);
    if(!p) return Promise.resolve(false);
    if(v === cur) return Promise.resolve(true);
    return rpc('hub_stock_adjust', { p_product: pid, p_place: place, p_qty: v, p_reason: reason === 'Other' ? note : (note ? reason + ': ' + note : reason) })
      .then(function(){ snack(name + ' now has ' + v + ' ' + pluralName(p.name, v).toLowerCase()); S.movesLoaded = false; return load(true).then(function(){ return true; }); })
      .catch(function(e){ snack('Couldn’t save the count: ' + errText(e), { kind: 'error' }); return false; });
  }
  async function saveProduct(p, vals, file){
    var edit = !!(p && p.id), name = vals.name, photo = (p && p.photo) || null;
    try{
      if(file){
        var r = await shrink(file), path = PHOTO_DIR + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
        var up = await db().storage.from(BUCKET).upload(path, r.blob, { contentType: r.type || 'image/jpeg', upsert: false, cacheControl: '3600' });
        if(up.error) throw up.error;
        photo = (up.data && up.data.path) || path;
      }
      var pos = edit ? num(p.pos) : S.products.reduce(function(m, x){ return Math.max(m, num(x.pos)); }, 0) + 1;
      await rpc('hub_product_save', { p_id: edit ? p.id : null, p: { name: name, photo: photo, price: num(vals.price), earn: num(vals.earn), carry: num(vals.carry), low_at: num(vals.low_at), reorder_at: num(vals.reorder_at), active: !!vals.active, pos: pos } });
      snack(edit ? 'Saved ' + name : 'Added ' + name);
      await load(true);
      return true;
    }catch(e){ snack((isMissing(e) ? 'Products aren’t set up yet. ' : 'Couldn’t save ' + (name || 'the product') + ': ') + errText(e), { kind: 'error' }); return false; }
  }
  function setTab(t){
    S.tab = t; say();
    if(t === 'history' && !S.movesLoaded) loadMoves().then(say);
    if(t === 'sm' && !S.salesLoaded) loadSales().then(say);
  }
  window.hqProducts = { open: open, refresh: function(){ return load(true); }, photoUrl: signedPhoto,
    // The data and saves the React page uses (src/products/data.js).
    state: function(){ return { loaded: S.loaded, err: S.err, missing: S.missing, products: S.products, stock: S.stock, moves: S.moves, sales: S.sales,
      movesLoaded: S.movesLoaded, salesLoaded: S.salesLoaded, tab: S.tab, smView: S.smView, hProduct: S.hProduct, hPlace: S.hPlace, mgr: isMgr() }; },
    fn: { trucks: trucks, drivers: drivers, myTruck: myTruck, active: active, prod: prod, qty: qty, total: total, truckLow: truckLow, shopLow: shopLow, needs: needs,
      thumbUrl: photoUrl, smTodo: smTodo, smDone: smDone, lines: lines, lineText: lineText, placeName: placeName, moveText: moveText, topState: topState, morning: morning },
    setTab: setTab,
    setView: function(v){ S.smView = v; say(); },
    setFilter: function(k, v){ if(k === 'product') S.hProduct = v; else S.hPlace = v; say(); },
    retry: function(){ S.err = ''; S.loaded = false; say(); return load(true); },
    tick: tick, loadTruck: function(truck){ return loadTruck(null, truck); }, adjust: adjust, saveProduct: saveProduct,
    REASONS: REASONS,
    // The legacy page draws again (the React page could not); used by src/products/start.js.
    drawLegacy: function(){ paint(); }
  };
  say();
})();
