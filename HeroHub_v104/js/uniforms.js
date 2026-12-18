// Hero HQ Uniforms (staff): the yearly allotment, the approved catalog, a cart, checkout with the payroll-deduction
// authorization, and "My orders". Orders are only written by the hub_uniform_order / hub_uniform_cancel RPCs, which
// re-price every line and refuse when the total differs from what the person saw. The split shown before ordering
// (allotment vs payroll deduction) is built here from the balance fetched when the confirmation opens; the checkbox
// wording uses that same overage, so nobody authorizes an amount they did not see. Styles: css/uniforms.css.
// Used by the admin pages (Tasks 5/6): window.hqUniforms.load / render / onChange / fmt.
(function(){
  'use strict';
  var BUCKET = 'hub-uniform-media', CART_KEY = 'hh-uniform-cart', TAB_KEY = 'hh-uniform-tab', MAX_LINES = 20, MAX_QTY = 10;
  // Category tabs follow the admin-managed list (hub_uniform_settings.categories, matched without case); item
  // categories not in that list follow A-Z, then "Other". DEFAULT_CATS is used until/unless settings load.
  var DEFAULT_CATS = ['T-shirts', 'Hoodies', 'Jackets', 'Accessories'];
  // Server refusals that mean "what you reviewed is out of date": close the confirmation, keep the cart, reload.
  var REVIEW_ERRORS = /Review your order|no longer available|Pick a valid size/i;
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  var toast = function(m, k){ if(typeof window.hhToast === 'function') window.hhToast(m, k); };
  // The React page (src/uniforms, html.hq-runiforms) draws this page and its dialogs; this file keeps the data, the cart
  // and the saves (window.hqUniforms) and says hq:uniforms-changed whenever there is something new to draw.
  // ?uniforms=old turns the React page off on this device and this file draws again.
  function reactOn(){ return document.documentElement.classList.contains('hq-runiforms'); }
  var sayT = null;
  function say(){ if(sayT) return; sayT = setTimeout(function(){ sayT = null; try{ document.dispatchEvent(new CustomEvent('hq:uniforms-changed')); }catch(e){} }, 0); }
  // Motion (GSAP + Flip, js/vendor). Every helper is a no-op without GSAP or with Reduce Motion on: the page then
  // changes at once, exactly as before.
  function mo(){ var G = window.gsap; if(!G) return null; try{ if(matchMedia('(prefers-reduced-motion: reduce)').matches) return null; }catch(e){} if(window.Flip && !mo.reg){ G.registerPlugin(window.Flip); mo.reg = true; } return G; }
  function flipFn(){ return mo() && window.Flip ? window.Flip : null; }
  // Moves a highlight element into its new button; with motion it glides there from where it was.
  function moveInto(hl, btn, anim){
    if(!hl || !btn || hl.parentNode === btn) return;
    var F = anim && flipFn(), st = F && hl.parentNode && hl.parentNode.nodeName === 'BUTTON' ? F.getState(hl) : null;
    btn.insertBefore(hl, btn.firstChild);
    if(st) F.from(st, { duration: .28, ease: 'power3.out' });
    else if(anim && mo()) mo().fromTo(hl, { scale: .7 }, { scale: 1, duration: .3, ease: 'back.out(3)' });
  }
  // Counts a money figure from what it shows now to the new amount.
  function tickMoney(el, to, f){
    if(!el) return; f = f || fmt;
    var G = mo(), from = Number(el.getAttribute('data-v'));
    el.setAttribute('data-v', String(to));
    if(!G || !isFinite(from) || from === to){ el.textContent = f(to); return; }
    var o = { v: from }; G.killTweensOf(el);
    G.to(o, { v: to, duration: .55, ease: 'power2.out', onUpdate: function(){ el.textContent = f(Math.round(o.v * 100) / 100); }, onComplete: function(){ el.textContent = f(to); } });
  }
  // A small copy of the photo flies from the card into the order (the Review order button on phones).
  function flyToOrder(fromEl){
    var G = mo(); if(!G || !fromEl) return;
    var fab = document.querySelector('.m3-fab'), cartEl = document.getElementById('uni-cart');
    var to = phone() && fab && fab.offsetParent ? fab : cartEl && cartEl.offsetParent ? (cartEl.querySelector('.uni-cart-head') || cartEl) : null;
    if(!to) return;
    var a = fromEl.getBoundingClientRect(), b = to.getBoundingClientRect(); if(!a.width || !b.width) return;
    var img = fromEl.querySelector('img'), f = document.createElement('div');
    f.className = 'uni-fly'; f.setAttribute('aria-hidden', 'true');
    if(img) f.innerHTML = '<img alt="" src="' + esc(img.currentSrc || img.src) + '">';
    var x0 = a.left + a.width / 2 - 22, y0 = a.top + a.height / 2 - 22, x1 = b.left + b.width / 2 - 22, y1 = b.top + b.height / 2 - 22;
    f.style.left = x0 + 'px'; f.style.top = y0 + 'px'; document.body.appendChild(f);
    var tl = G.timeline({ onComplete: function(){ f.remove(); G.fromTo(to, { scale: 1 }, { scale: to === fab ? 1.1 : 1.02, duration: .12, yoyo: true, repeat: 1, ease: 'power2.out', clearProps: 'transform' }); } });
    tl.fromTo(f, { scale: 2 }, { scale: .5, duration: .6, ease: 'power2.in' }, 0)
      .to(f, { x: x1 - x0, duration: .6, ease: 'power1.inOut' }, 0)
      .to(f, { y: y1 - y0, duration: .6, ease: 'back.in(1.4)' }, 0)
      .to(f, { opacity: 0, duration: .1 }, .52);
  }

  var state = { categories: DEFAULT_CATS.slice(), items: [], orders: [], bal: null, loaded: false, loadErr: '', balErr: '', cartErr: '', notice: '', sheetOpen: false };
  var pick = {};           // per catalog card: { size, qty }
  var listeners = [];
  var imgCache = {};       // image_path / back_image_path -> { url, exp }
  var faces = {};          // item id -> 'back' while a card shows its back image (memory only)
  var inflight = null;     // the order request in flight (double-tap guard)
  var loading = null, reloadQueued = false, subscribed = false;
  var confirmSnap = null;  // what the confirmation dialog shows: { lines, total, split, remaining, key }
  // Client keys sent for the cart as it is now. If a request's response is lost but the order was made, the next
  // reload finds an order with one of these keys and treats the cart as placed. Forgotten when the cart changes.
  var attemptedKeys = [];
  // One order key per cart: every try at ordering the same cart (a second tap, reopening the review after a dropped
  // connection) sends the same key, so the server returns the order it already made instead of making another.
  // A new key only once the cart changes or an order goes through.
  var cartOrderKey = null;
  function orderKey(){ return cartOrderKey || (cartOrderKey = newKey()); }

  // ---------- money ----------
  // Whole cents. "10.005" is shifted as text so binary floats don't round it down (10.005 * 100 = 1000.4999...).
  function cents(x){
    var n = Number(x); if(!isFinite(n)) return 0;
    var s = String(n);
    return /e/i.test(s) ? Math.round(n * 100) : Math.round(Number(s + 'e2'));
  }
  function fmtD(n){ return fmt(n); }
  function fmt(n){
    var c = cents(n), neg = c < 0;
    return (neg ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  // Phones (the mockup): whole dollars when there are no cents ("$140", "$28").
  function phone(){ return !!(window.hqHero && window.hqHero.phone()); }
  function fmtW(n){ var c = cents(n); return c % 100 ? fmt(n) : (c < 0 ? '-' : '') + '$' + Math.abs(c / 100).toLocaleString('en-US'); }
  function split(total, remaining){
    var t = Math.max(cents(total), 0), r = Math.max(cents(remaining), 0), from = Math.min(t, r);
    return { fromAllotment: from / 100, overage: (t - from) / 100 };
  }
  function sizesOf(item){ return Array.isArray(item && item.sizes) ? item.sizes : []; }
  function priceFor(item, size){
    var s = sizesOf(item).filter(function(z){ return z && z.label === size; })[0];
    return (s && s.price != null && s.price !== '') ? Number(s.price) : Number(item && item.price || 0);
  }
  function itemById(id){ return state.items.filter(function(i){ return i.id === id; })[0] || null; }

  // ---------- cart (localStorage "hh-uniform-cart:<uid>", saved as [{item_id, size, qty}]) ----------
  function clampQty(q){ q = Math.round(Number(q) || 0); return Math.max(1, Math.min(MAX_QTY, q)); }
  function cartKey(){ return CART_KEY + ':' + ((window.authUser && window.authUser.uid) || 'anon'); }
  // Whatever is saved is only trusted after it is reshaped: bad rows are dropped, quantities clamped.
  function readCart(key){
    var v; try{ v = JSON.parse(localStorage.getItem(key) || '[]'); }catch(e){ v = []; }
    if(!Array.isArray(v)) return [];
    return v.filter(function(l){ return l && typeof l === 'object' && (typeof l.item_id === 'string' || typeof l.item_id === 'number') && String(l.item_id) && isFinite(Number(l.qty)) && Number(l.qty) > 0; })
      .slice(0, MAX_LINES)
      .map(function(l){ return { item_id: String(l.item_id), size: typeof l.size === 'string' || typeof l.size === 'number' ? String(l.size) : '', qty: clampQty(Number(l.qty)) }; });
  }
  var storedKey = null, storedLines = [];
  // The cart belongs to whoever is signed in; it is (re)read when that changes.
  function lines0(){ var k = cartKey(); if(k !== storedKey){ storedKey = k; storedLines = readCart(k); } return storedLines; }
  function saveCart(){ try{ localStorage.setItem(cartKey(), JSON.stringify(storedLines)); }catch(e){} }
  var cart = {
    add: function(itemId, size, qty){
      size = size || ''; qty = clampQty(qty || 1);
      var stored = lines0();
      itemId = String(itemId);
      var hit = stored.filter(function(l){ return l.item_id === itemId && (l.size || '') === size; })[0];
      if(hit) hit.qty = clampQty(hit.qty + qty);
      else {
        if(stored.length >= MAX_LINES) throw new Error('An order can have at most ' + MAX_LINES + ' lines.');
        stored.push({ item_id: itemId, size: size, qty: qty });
      }
      saveCart(); cartChanged();
    },
    set: function(i, qty){ var stored = lines0(); if(!stored[i]) return; stored[i].qty = clampQty(qty); saveCart(); cartChanged(); },
    remove: function(i){ lines0().splice(i, 1); state.notice = ''; saveCart(); cartChanged(); },
    clear: function(){ lines0(); storedLines = []; state.notice = ''; saveCart(); cartChanged(); },
    lines: function(){
      return lines0().map(function(l){
        var it = itemById(l.item_id);
        return { item_id: l.item_id, size: l.size || '', qty: l.qty, name: it ? it.name : '', unit: it ? priceFor(it, l.size || '') : 0 };
      });
    },
    total: function(){ return cart.lines().reduce(function(s, l){ return s + cents(l.unit) * l.qty; }, 0) / 100; }
  };
  // Lines whose item was hidden or deleted, or whose size is gone, can't be ordered: drop them and say so.
  function pruneCart(prevItems){
    var gone = [], prev = {};
    (prevItems || []).forEach(function(i){ prev[i.id] = i; });
    storedLines = lines0().filter(function(l){
      var it = itemById(l.item_id), sz = sizesOf(it);
      var ok = it && (sz.length ? sz.some(function(z){ return z.label === l.size; }) : !l.size);
      var named = it || prev[l.item_id];   // a hidden item is gone from the catalog; use the name it had
      if(!ok) gone.push(named ? named.name + (l.size ? ' (' + l.size + ')' : '') : 'An item');
      return ok;
    });
    if(gone.length){ cartOrderKey = null; saveCart(); state.sheetOpen = true; state.notice = gone.join(', ') + (gone.length > 1 ? ' are' : ' is') + ' no longer available and ' + (gone.length > 1 ? 'were' : 'was') + ' removed from your order.'; }
  }
  function cartChanged(){ attemptedKeys = []; cartOrderKey = null; state.cartErr = ''; renderCart(); }

  // ---------- data ----------
  function rpcError(res){ return res && res.error ? (res.error.message || 'Something went wrong') : ''; }
  function nyYear(){ try{ return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric' }).format(new Date())); }catch(e){ return new Date().getFullYear(); } }
  async function safe(p){ try{ return await p; }catch(e){ return { data: null, error: { message: e && e.message || 'Could not reach the server.' } }; } }
  async function fetchBalance(){
    var res = await safe(HubDB.client.rpc('hub_uniform_balance', {}));
    var err = rpcError(res), rows = Array.isArray(res && res.data) ? res.data : (res && res.data ? [res.data] : []);
    if(err || !rows.length){ state.balErr = err || 'Couldn’t load your uniform balance.'; return null; }
    var y = nyYear(), r = rows.filter(function(x){ return Number(x.year) === y; })[0] || rows[0];
    state.balErr = '';
    state.bal = { year: Number(r.year), allotment: Number(r.allotment) || 0, used: Number(r.used) || 0, remaining: Math.max(Number(r.remaining) || 0, 0) };
    return state.bal;
  }
  function load(){
    if(loading){ reloadQueued = true; return loading; }
    loading = (async function(){
      var uid = window.authUser && window.authUser.uid;
      var res = await Promise.all([
        safe(HubDB.client.from('hub_uniform_items').select('*').eq('active', true).order('sort', { ascending: true })),
        uid ? safe(HubDB.client.from('hub_uniform_orders').select('*, hub_uniform_order_lines(*)').eq('staff_id', uid).order('created_at', { ascending: false }).limit(50)) : { data: [] },
        fetchBalance(),
        safe(HubDB.client.from('hub_uniform_settings').select('categories').limit(1))
      ]);
      var setRow = res[3] && !res[3].error ? (Array.isArray(res[3].data) ? res[3].data[0] : res[3].data) : null;
      if(setRow && Array.isArray(setRow.categories)){
        state.categories = setRow.categories.map(function(c){ return String(c == null ? '' : c).trim(); }).filter(Boolean);
      }
      var itErr = rpcError(res[0]), odErr = rpcError(res[1]);
      if(!itErr){
        var prevItems = state.items;
        state.items = (res[0].data || []).filter(function(i){ return i && i.active !== false; })
          .sort(function(a, b){ return (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.name).localeCompare(String(b.name)); });
        pruneCart(prevItems);
      }
      if(!odErr){
        state.orders = (res[1].data || []).map(function(o){
          o.hub_uniform_order_lines = (o.hub_uniform_order_lines || []).slice().sort(function(a, b){ return Number(a.id) - Number(b.id); });
          return o;
        });
      }
      state.loadErr = itErr || odErr || '';
      state.loaded = true;
      if(!odErr) checkLostOrder();
      checkConfirmStillValid();
      render();
      loadImages();
      listeners.slice().forEach(function(fn){ try{ fn(); }catch(e){ console.warn('Hero HQ: uniforms listener failed', e); } });
    })().finally(function(){
      loading = null;
      if(reloadQueued){ reloadQueued = false; reload(); }
    });
    return loading;
  }
  function reload(){ return load().catch(function(e){ console.warn('Hero HQ: uniforms reload failed', e); }); }
  async function signed(path){
    var c = imgCache[path]; if(c && c.exp > Date.now()) return c.url;
    var url = ''; try{ url = await HubDB.fileUrl(BUCKET, path); }catch(e){}
    if(url) imgCache[path] = { url: url, exp: Date.now() + 50 * 60 * 1000 };
    return url;
  }
  function cachedUrl(path){ var c = path && imgCache[path]; return c && c.exp > Date.now() ? c.url : ''; }
  // Signs the front and (ahead of a tap on "Back") the back image of every item.
  function loadImages(){
    state.items.forEach(function(it){
      [it.image_path, it.back_image_path].forEach(function(path){
        if(!path || cachedUrl(path)) return;
        signed(path).then(function(url){ if(!url) return; if(reactOn()) say(); else if(facePath(it) === path) showFace(it); });
      });
    });
  }
  function faceOf(it){ return it.back_image_path && faces[it.id] === 'back' ? 'back' : 'front'; }
  function facePath(it){ return faceOf(it) === 'back' ? it.back_image_path : it.image_path; }
  function photoHtml(it){
    var url = cachedUrl(facePath(it));
    var sw = ['sky', 'mint', 'butter', 'peach'][Math.max(0, state.items.indexOf(it)) % 4];
    return url ? imgHtml(it, url) : '<span class="uni-item-ph gx-sw-' + sw + '">' + icon('shirt', 44) + '</span>';
  }
  // Updates the photo and the Front/Back buttons in place (focus stays on the button that was pressed).
  function showFace(it, anim){
    if(reactOn()){ say(); return; }
    var face = faceOf(it);
    document.querySelectorAll('[data-uni-item="' + cssId(it.id) + '"]').forEach(function(card){
      var m = card.querySelector('.uni-item-media'); if(!m) return;
      var swap = function(){
        m.querySelectorAll(':scope > img, :scope > .uni-item-ph').forEach(function(x){ x.remove(); });
        m.insertAdjacentHTML('afterbegin', photoHtml(it));
      };
      var G = anim && mo(), old = m.querySelector(':scope > img, :scope > .uni-item-ph');
      // A flat turn: the photo narrows to a sliver, the other side opens back up. (A 3D turn flashed on Safari.)
      if(G && old){ G.killTweensOf(old); G.to(old, { scaleX: 0, duration: .14, ease: 'power2.in', onComplete: function(){ swap(); var n = m.querySelector(':scope > img, :scope > .uni-item-ph'); if(n) G.fromTo(n, { scaleX: 0 }, { scaleX: 1, duration: .2, ease: 'power2.out', clearProps: 'transform' }); } }); }
      else swap();
      var on = null;
      card.querySelectorAll('[data-uni-face]').forEach(function(b){ var p = b.getAttribute('data-uni-face') === face; b.setAttribute('aria-pressed', String(p)); if(p) on = b; });
      moveInto(card.querySelector('.uni-fbp'), on, !!anim);
    });
  }
  function setFace(it, face){
    if(face === 'back' && it.back_image_path) faces[it.id] = 'back'; else delete faces[it.id];
    // Decode the other side first so the turn never shows an empty frame.
    var url = cachedUrl(facePath(it));
    if(url && mo()){ var pre = new Image(); pre.src = url; (pre.decode ? pre.decode().catch(function(){}) : Promise.resolve()).then(function(){ showFace(it, true); }); }
    else showFace(it, !!url);
    var path = facePath(it);
    if(path && !cachedUrl(path)) signed(path).then(function(url){ if(url && facePath(it) === path) showFace(it); });
  }
  function faceToggleHtml(it){
    if(!it.back_image_path) return '';
    var face = faceOf(it);
    return '<div class="uni-fb" role="group" aria-label="Photo of ' + esc(it.name) + '">'
      + ['front', 'back'].map(function(f){
        return '<button type="button" class="uni-fb-btn" data-uni-face="' + f + '" aria-pressed="' + (face === f) + '">' + (face === f ? '<i class="uni-fbp" aria-hidden="true"></i>' : '') + (f === 'front' ? 'Front' : 'Back') + '</button>';
      }).join('') + '</div>';
  }
  function cssId(id){ return String(id).replace(/["\\]/g, '\\$&'); }

  // ---------- placing and cancelling ----------
  // A random order key (see orderKey: one per cart).
  function newKey(){
    try{ if(window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID(); }catch(e){}
    var b = new Uint8Array(16);
    try{ crypto.getRandomValues(b); }catch(e){ for(var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function(x){ return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function doPlace(lines, total, overage, authorize, key){
    if(inflight) return inflight;
    if(key && attemptedKeys.indexOf(key) < 0) attemptedKeys.push(key);
    inflight = (async function(){
      if(!lines.length) throw new Error('Your order is empty.');
      var res = await safe(HubDB.client.rpc('hub_uniform_order', {
        p_lines: lines.map(function(l){ return { item_id: l.item_id, size: l.size || '', qty: l.qty }; }),
        p_expected_total: total,
        p_expected_overage: overage,
        p_authorize: !!authorize,
        p_client_key: key
      }));
      var err = rpcError(res); if(err) throw new Error(err);
      cart.clear();
      reload();
      return res.data;
    })();
    inflight.then(clear, clear);
    function clear(){ inflight = null; say(); }
    return inflight;
  }
  // Programmatic order with the balance as last loaded. The page itself orders through the confirmation dialog.
  function place(authorize){
    if(!state.bal) return Promise.reject(new Error('Couldn’t check your balance. Try again.'));
    var total = cart.total();
    return doPlace(cart.lines(), total, split(total, state.bal.remaining).overage, authorize, orderKey());
  }
  async function cancel(orderId){
    var res = await safe(HubDB.client.rpc('hub_uniform_cancel', { p_order: orderId }));
    var err = rpcError(res); if(err) throw new Error(err);
    await load();
  }

  // ---------- profile sizes ----------
  function normSize(s){
    s = String(s || '').trim().toUpperCase().replace(/\s+/g, '');
    var m = s.match(/^(X+)L$/); if(m && m[1].length > 1) return m[1].length + 'XL';
    return s;
  }
  function myProfile(){
    var uid = window.authUser && window.authUser.uid, rows = Array.isArray(window.empProfileData) ? window.empProfileData : [];
    return uid ? rows.filter(function(p){ return p && p.staffId === uid; })[0] || null : null;
  }
  var OUTERWEAR = /jacket|coat|hood|sweat|fleece|vest|pullover|parka|zip/i;
  function preferredSize(item){
    var sz = sizesOf(item); if(!sz.length) return '';
    var p = myProfile(); if(!p) return '';
    var order = OUTERWEAR.test(item.name || '') ? [p.jacketSize, p.shirtSize] : [p.shirtSize, p.jacketSize];
    for(var i = 0; i < order.length; i++){
      var want = normSize(order[i]); if(!want) continue;
      var hit = sz.filter(function(z){ return normSize(z.label) === want; })[0];
      if(hit) return hit.label;
    }
    return '';
  }
  // The remembered size is dropped if the item no longer has it; until the person picks one themselves, the
  // profile size is re-applied (profiles can finish loading after this page).
  function pickFor(item){
    var p = pick[item.id] || (pick[item.id] = { size: '', qty: 1, chosen: false });
    var labels = sizesOf(item).map(function(z){ return z.label; });
    if(p.size && labels.indexOf(p.size) < 0){ p.size = ''; p.chosen = false; }
    if(!p.chosen) p.size = preferredSize(item);
    return p;
  }
  function applyProfileSizes(){
    if(reactOn()){ say(); return; }
    var r = root(); if(!r || !state.loaded) return;
    state.items.forEach(function(it){
      var card = r.querySelector('[data-uni-item="' + cssId(it.id) + '"]'), sel = card && card.querySelector('select[data-uni-size]'); if(!sel) return;
      var p = pickFor(it); if(p.chosen || sel.value === p.size) return;
      sel.value = p.size; card.querySelector('[data-uni-price]').textContent = cardPrice(it, p); syncSz(card, p.size);
    });
  }

  // ---------- category tabs ----------
  // Keys are the lower-cased category; '' is All; blank categories share the 'other' key (with any item literally
  // called "Other"). The chosen key lives in memory and in localStorage (TAB_KEY); a key with no tab means All.
  var catTab = null;
  function catKey(it){ var c = String(it && it.category || '').trim().toLowerCase(); return c || 'other'; }
  function catTabs(){
    var seen = {}, custom = [], any = false;
    state.items.forEach(function(it){
      var raw = String(it.category || '').trim(), k = catKey(it);
      if(raw) any = true;
      if(!seen[k]){ seen[k] = raw || 'Other'; if(k !== 'other' && !state.categories.some(function(d){ return d.toLowerCase() === k; })) custom.push(k); }
    });
    if(!any) return [];
    var tabs = [{ key: '', label: 'All' }], done = {};
    state.categories.forEach(function(d){ var k = d.toLowerCase(); if(seen[k] && !done[k]){ done[k] = 1; tabs.push({ key: k, label: d }); } });
    custom.sort(function(a, b){ return seen[a].localeCompare(seen[b], undefined, { sensitivity: 'base' }); })
      .forEach(function(k){ tabs.push({ key: k, label: seen[k] }); });
    if(seen.other && !done.other) tabs.push({ key: 'other', label: 'Other' });
    return tabs;
  }
  function currentTab(tabs){
    if(catTab === null){ try{ catTab = localStorage.getItem(TAB_KEY) || ''; }catch(e){ catTab = ''; } }
    if(!tabs.some(function(t){ return t.key === catTab; })) catTab = '';
    return catTab;
  }
  function inTab(it, key){ return !key || catKey(it) === key; }
  function catTabsHtml(tabs, cur){
    return '<div class="uni-cats" role="tablist" aria-label="Categories">' + tabs.map(function(t, i){
      var on = t.key === cur;
      return '<button type="button" class="uni-cat' + (on ? ' on' : '') + '" role="tab" id="uni-cat-' + i + '" data-uni-cat="' + esc(t.key) + '" aria-selected="' + on + '" aria-controls="uni-cat-panel" tabindex="' + (on ? 0 : -1) + '">' + esc(t.label) + '</button>';
    }).join('') + '</div>';
  }
  // Switches tabs in place (no re-render): tab states, which cards show, the panel's label.
  function selectCat(key, focus){
    var r = root(); if(!r) return;
    catTab = key;
    try{ localStorage.setItem(TAB_KEY, key); }catch(e){}
    var sel = null;
    r.querySelectorAll('[data-uni-cat]').forEach(function(b){
      var on = b.getAttribute('data-uni-cat') === key;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      if(on) sel = b;
    });
    var cards = Array.prototype.slice.call(r.querySelectorAll('.uni-grid [data-uni-item]')), F = flipFn(), st = F ? F.getState(cards) : null;
    cards.forEach(function(card){
      var it = itemById(card.getAttribute('data-uni-item')); card.hidden = !(it && inTab(it, key));
    });
    // Cards that stay glide to their new spots; the ones joining fade in.
    // (No absolute positioning: the grid keeps its real height, so My orders never slides under the cards.)
    if(st) F.from(st, { duration: .4, ease: 'power3.inOut',
      onEnter: function(els){ return window.gsap.fromTo(els, { opacity: 0, scale: .92 }, { opacity: 1, scale: 1, duration: .3, ease: 'power2.out', clearProps: 'transform,opacity' }); } });
    var panel = document.getElementById('uni-cat-panel'); if(panel && sel) panel.setAttribute('aria-labelledby', sel.id);
    if(sel){
      if(focus) sel.focus();
      try{ sel.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }catch(e){}
    }
  }

  // ---------- rendering ----------
  function root(){ return document.getElementById('uni-root'); }
  function imgHtml(item, url){ return '<img src="' + esc(url) + '" alt="' + esc(item.name + (item.back_image_path ? (faceOf(item) === 'back' ? ', back' : ', front') : '')) + '" loading="lazy" decoding="async">'; }
  function orderSummary(o){
    return (o.hub_uniform_order_lines || []).map(function(l){ return l.qty + '× ' + l.item_name + (l.size ? ' (' + l.size + ')' : ''); }).join(', ');
  }
  function fmtDate(iso){
    try{ return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }); }catch(e){ return ''; }
  }
  var STATUS = { pending: ['Pending', 'pill-amber'], ordered: ['Ordered', ''], delivered: ['Delivered', 'pill-green'], declined: ['Declined', 'pill-red'], cancelled: ['Cancelled', 'uni-pill-muted'] };

  // Laptops (phones show it in the blue header): a Home-style card (css/pp-cards.css) with what's left as the headline,
  // the year's allotment as the line under it and a thin bar of what's used. The paycheck rule is spelled out at checkout.
  function balanceHtml(){
    var b = state.bal;
    if(!b) return '<section class="pc pc-y uni-balance" aria-label="Uniform allotment"><div class="pc-top"><span class="pc-l">Uniform allotment</span><button type="button" class="pc-go uni-retry" data-uni-retry>Try again' + icon('chevron-right', 15) + '</button></div><div class="pc-h">Not loaded</div><div class="pc-s">' + esc(state.balErr || 'Couldn’t load your uniform balance.') + '</div></section>';
    var pct = b.allotment > 0 ? Math.min(100, Math.round(b.used / b.allotment * 100)) : 100;
    return '<section class="pc pc-g uni-balance" aria-label="Uniform allotment"><div class="pc-top"><span class="pc-l">Uniform allotment, ' + esc(b.year || '') + '</span></div>'
      + '<div class="pc-h uni-bal-figs"><span class="uni-bal-left">' + fmt(b.remaining) + ' left</span> <small class="uni-bal-allot">of ' + fmt(b.allotment) + ' / year</small></div>'
      + '<div class="uni-bal-bar" role="progressbar" aria-label="Allotment used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" title="' + esc(fmt(b.used) + ' used in ' + b.year) + '"><span style="width:' + pct + '%"></span></div>'
      + '<div class="pc-lg"><span><i class="pc-d"></i><span class="uni-bal-used">' + fmt(b.used) + ' used</span></span><span>Resets January 1</span></div>'
      + '</section>';
  }
  function sizeSelectHtml(item, p){
    var sz = sizesOf(item);
    if(!sz.length) return '<span class="uni-onesize">One size</span>';
    var base = Number(item.price);
    return '<select data-uni-size aria-label="Size for ' + esc(item.name) + '" tabindex="-1" aria-hidden="true"><option value="">Size</option>'
      + sz.map(function(z){
        var pr = priceFor(item, z.label);
        return '<option value="' + esc(z.label) + '"' + (z.label === p.size ? ' selected' : '') + '>' + esc(z.label) + (cents(pr) !== cents(base) ? ', ' + fmt(pr) : '') + '</option>';
      }).join('') + '</select>';
  }
  // The sizes as buttons (phones and laptops); a tap sets the card's hidden size menu, which stays the source of truth.
  // The dark highlight is an element inside the picked button, so it can never drift when the layout reflows.
  function szChips(item, p){
    var sz = sizesOf(item); if(!sz.length) return '';
    var hasOn = sz.some(function(z){ return z.label === p.size; });
    return '<div class="uni-sz gx-sz" style="--n:' + Math.min(sz.length, 6) + '" role="group" aria-label="' + esc('Size for ' + item.name) + '">' + (hasOn ? '' : '<i class="uni-szp" aria-hidden="true"></i>') + sz.map(function(z){
      var on = z.label === p.size; return '<button type="button" data-gx-sz="' + esc(z.label) + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + (on ? '<i class="uni-szp" aria-hidden="true"></i>' : '') + esc(z.label) + '</button>'; }).join('') + '</div>';
  }
  function syncSz(card, size, anim){
    var on = null;
    card.querySelectorAll('[data-gx-sz]').forEach(function(b){ var p = b.getAttribute('data-gx-sz') === size; b.classList.toggle('on', p); b.setAttribute('aria-pressed', String(p)); if(p) on = b; });
    var hl = card.querySelector('.uni-szp'), box = card.querySelector('.uni-sz');
    if(on) moveInto(hl, on, anim); else if(hl && box && hl.parentNode !== box) box.insertBefore(hl, box.firstChild);
  }
  function cardPrice(item, p){
    var sz = sizesOf(item), fmt = phone() ? fmtW : fmtD;
    if(p.size || !sz.length) return fmt(priceFor(item, p.size));
    var prices = sz.map(function(z){ return cents(priceFor(item, z.label)); }), lo = Math.min.apply(null, prices), hi = Math.max.apply(null, prices);
    return lo === hi ? fmt(lo / 100) : fmt(lo / 100) + '–' + fmt(hi / 100);
  }
  var CHECK = '<svg class="uni-add-ck" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5" stroke-dasharray="20" stroke-dashoffset="0"/></svg>';
  var ADD_HTML = '<span>Add</span>';
  function itemHtml(item, show){
    var p = pickFor(item);
    return '<article class="m-card uni-item kc-item" data-uni-item="' + esc(item.id) + '"' + (show === false ? ' hidden' : '') + '>'
      + '<div class="uni-item-media">' + photoHtml(item) + '</div>' + faceToggleHtml(item)
      + '<div class="uni-item-body">'
      +   '<div class="uni-item-head"><h3 class="uni-item-name">' + esc(item.name).replace(/(\w)-(\w)/g, '$1\u2011$2') + '</h3><span class="uni-item-price" data-uni-price>' + cardPrice(item, p) + '</span></div>'
      +   (item.description ? '<p class="uni-item-desc">' + esc(item.description) + '</p>' : '')
      +   '<div class="uni-item-controls">' + sizeSelectHtml(item, p) + '</div>' + szChips(item, p)
      +   '<p class="uni-item-hint" data-uni-hint hidden>Pick a size first.</p>'
      +   '<div class="uni-item-buy">'
      +     '<button type="button" class="btn-primary uni-add" data-uni-add aria-label="' + esc('Add ' + item.name + ' to order') + '">' + ADD_HTML + '</button>'
      +   '</div>'
      + '</div></article>';
  }
  function catalogHtml(){
    if(state.loadErr && !state.items.length) return '<div class="m-card m-empty uni-empty"><strong>Couldn’t load the catalog</strong><span>' + esc(state.loadErr) + '</span><button type="button" class="btn-secondary uni-retry" data-uni-retry>Try again</button></div>';
    if(!state.items.length){ var uAdmin = String((window.authUser || {}).role || '').toLowerCase() === 'admin';
      return window.hqEmpty({ icon: 'shirt', card: true, title: 'No uniform items yet', text: uAdmin ? 'Add shirts, hoodies and jackets so the team can order them.' : 'Your manager will add uniform items soon.',
        action: uAdmin && window.hqUniformAdmin ? { label: 'Add your first item', onclick: 'hqUniformAdmin.addItem()' } : null }); }
    var tabs = phone() ? [] : catTabs();
    if(!tabs.length) return '<div class="uni-grid">' + state.items.map(function(it){ return itemHtml(it); }).join('') + '</div>';
    var cur = currentTab(tabs), idx = tabs.map(function(t){ return t.key; }).indexOf(cur);
    return catTabsHtml(tabs, cur)
      + '<div class="uni-grid" id="uni-cat-panel" role="tabpanel" aria-labelledby="uni-cat-' + idx + '">'
      + state.items.map(function(it){ return itemHtml(it, inTab(it, cur)); }).join('') + '</div>';
  }
  // My orders: one Home-style card. The headline is what's still open, the legend counts each status, and each order
  // is a soft panel: what was ordered, its status in colour and the date, the total; a payroll line, the manager's
  // note and Cancel only where they apply.
  var TONE = { pending: 'is-y', ordered: 'is-b', delivered: 'is-g', declined: '', cancelled: 'is-m' };
  function ordersHtml(){
    var list = state.orders, c = { pending: 0, ordered: 0, delivered: 0, declined: 0, cancelled: 0 };
    list.forEach(function(o){ if(o.status in c) c[o.status]++; });
    var hd = c.pending ? c.pending + ' <small>waiting for approval</small>' : c.ordered ? c.ordered + ' <small>on the way</small>' : list.length ? 'All delivered' : 'No orders yet';
    var lg = list.length ? '<div class="pc-lg">' + [['is-y', c.pending + ' pending'], ['', c.ordered + ' ordered'], ['is-g', c.delivered + ' delivered'], ['is-r', c.declined + ' declined']].filter(function(x, i){ return i < 3 || c.declined; })
      .map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>' : '<div class="pc-s">Pick a size above and tap Add. Your orders show up here.</div>';
    var body = list.map(function(o){
        var st = STATUS[o.status] || [o.status, ''], over = Number(o.overage) || 0, gone = o.status === 'declined' || o.status === 'cancelled';
        var meta = !gone && over > 0 ? fmt(o.allotment_used) + ' from your allotment, ' + fmt(over) + ' payroll deduction' + (o.deducted_at ? ', deducted ' + fmtDate(o.deducted_at) : '') : '';
        return '<article class="pc-r uni-order" data-uni-order="' + esc(o.id) + '">'
          + '<div class="uni-order-top"><span class="pc-ic" aria-hidden="true">' + icon('shirt', 20) + '</span><span class="pc-t"><b class="uni-order-lines">' + esc(orderSummary(o)) + '</b><span><em class="uni-status ' + (TONE[o.status] || '') + '">' + esc(st[0]) + '</em>, <span class="uni-order-date">' + esc(fmtDate(o.created_at)) + '</span></span></span><strong class="pc-amt uni-order-total">' + fmt(o.total) + '</strong></div>'
          + (meta ? '<p class="uni-order-meta">' + esc(meta) + '</p>' : '')
          + (o.note ? '<p class="uni-order-note"><span>Note:</span> ' + esc(o.note) + '</p>' : '')
          + (o.status === 'pending' ? '<div class="uni-order-actions"><button type="button" class="btn-secondary uni-cancel" data-uni-cancel="' + esc(o.id) + '">Cancel</button></div>' : '')
          + '</article>';
      }).join('');
    return '<section class="pc pc-b uni-orders" aria-labelledby="uni-orders-title"><div class="pc-top"><h2 class="pc-l" id="uni-orders-title">My orders</h2></div><div class="pc-h">' + hd + '</div>' + lg + (body ? '<div class="pc-rows">' + body + '</div>' : '') + '</section>';
  }
  function cartHtml(){
    var lines = cart.lines(), total = cart.total(), n = lines.reduce(function(s, l){ return s + l.qty; }, 0);
    var b = state.bal, sp = b ? split(total, b.remaining) : null;
    var body = lines.length
      ? '<ul class="uni-cart-lines">' + lines.map(function(l, i){
          return '<li class="uni-cart-line" data-flip-id="' + esc(l.item_id + '|' + (l.size || '')) + '"><div class="uni-cart-line-main"><strong>' + esc(l.name) + '</strong><span>' + (l.size ? esc(l.size) + ', ' : '') + fmt(l.unit) + ' each</span></div>'
            + '<div class="uni-qty is-small" role="group" aria-label="Quantity of ' + esc(l.name) + '"><button type="button" class="m-icon-btn" data-uni-cart-step="-1" data-i="' + i + '" aria-label="One fewer"' + (l.qty <= 1 ? ' disabled' : '') + '>−</button><span>' + l.qty + '</span><button type="button" class="m-icon-btn" data-uni-cart-step="1" data-i="' + i + '" aria-label="One more"' + (l.qty >= MAX_QTY ? ' disabled' : '') + '>+</button></div>'
            + '<span class="uni-cart-line-total">' + fmt(cents(l.unit) * l.qty / 100) + '</span>'
            + '<button type="button" class="m-icon-btn uni-cart-remove" data-uni-remove="' + i + '" aria-label="Remove ' + esc(l.name) + '">' + icon('trash', 18) + '</button></li>';
        }).join('') + '</ul>'
      : '<p class="uni-cart-empty">Your order is empty. Pick a size and tap “Add”.</p>';
    return '<button type="button" class="uni-cart-head" data-uni-sheet aria-expanded="' + (state.sheetOpen ? 'true' : 'false') + '" aria-controls="uni-cart-body">'
      +   '<span class="uni-cart-title">Your order</span><span class="uni-cart-count">' + n + (n === 1 ? ' item' : ' items') + '</span><span class="uni-cart-chev">' + icon('chevron-right', 18) + '</span></button>'
      + '<div class="uni-cart-body" id="uni-cart-body">' + body + (state.notice ? '<p class="uni-cart-notice">' + esc(state.notice) + '</p>' : '') + '</div>'
      + '<div class="uni-cart-foot">'
      +   '<div class="uni-cart-sum"><span>Total</span><strong id="uni-cart-total">' + fmt(total) + '</strong></div>'
      +   (sp && sp.overage > 0 ? '<p class="uni-cart-hint">' + fmt(sp.overage) + ' over your allotment. You’ll be asked to authorize a payroll deduction.</p>' : '')
      +   (state.cartErr ? '<p class="uni-err" role="alert">' + esc(state.cartErr) + '</p>' : '')
      +   '<button type="button" class="btn-primary uni-place" id="uni-place"' + (lines.length ? '' : ' disabled') + '>Place order</button>'
      + '</div>';
  }
  // Phones and small tablets (css/pgx-gear.css): the blue hero card (js/page-hero.js) with a ring of what's left of
  // the allotment after the current order. The ring and the number follow the cart; the order sheet bumps on add.
  var RING = 2 * Math.PI * 29, heroLeft = null, heroCount = 0;
  function heroAfter(){ var b = state.bal; return b ? Math.max(0, cents(b.remaining) - cents(cart.total())) / 100 : 0; }
  function heroOffset(left){ var b = state.bal; return b && b.allotment > 0 ? RING * (1 - Math.min(1, left / Number(b.allotment))) : RING; }
  function heroHtml(){
    if(!window.hqHero) return '';
    var b = state.bal;
    // No balance: one block says what happened and offers the retry (the separate error card is hidden on phones)
    if(!b) return window.hqHero({ icon: 'shirt', title: 'Uniforms', sub: 'Your allotment', cls: 'gx-hero',
      body: '<div class="gx-uerr" role="alert"><div class="gx-uerr-h">Couldn’t load your balance</div><div class="pgh-sub">' + esc(state.balErr && !/couldn/i.test(state.balErr) ? state.balErr : 'Check your signal, then try again.') + '</div><button type="button" class="gx-uerr-btn" data-uni-retry>Try again</button></div>' });
    var left = heroAfter(), has = !!lines0().length;
    return window.hqHero({ icon: 'shirt', title: 'Uniforms', sub: 'Resets January 1', cls: 'gx-hero',
      body: '<div class="gx-al"><svg class="gx-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" class="tr"/><circle cx="32" cy="32" r="29" class="fg" id="gx-ring-fg" transform="rotate(-90 32 32)" style="stroke-dasharray:' + RING.toFixed(2) + ';stroke-dashoffset:' + heroOffset(left).toFixed(2) + '"/></svg>' +
        '<div><div class="pgh-big gx-al-n"><span id="gx-uni-left">' + fmtW(left) + '</span></div><div class="pgh-sub" id="gx-uni-sub">left of ' + fmtW(b.allotment) + (has ? ' after this order' : '') + '</div></div></div>' });
  }
  function heroSync(){
    var n = document.getElementById('gx-uni-left'); if(!n || !state.bal) return;
    var left = heroAfter(), has = !!lines0().length, fg = document.getElementById('gx-ring-fg'), sub = document.getElementById('gx-uni-sub');
    if(fg) fg.style.strokeDashoffset = heroOffset(left).toFixed(2);
    if(sub) sub.textContent = 'left of ' + fmtW(state.bal.allotment) + (has ? ' after this order' : '');
    if(heroLeft != null && heroLeft !== left && window.hqHero.phone()) window.hqHero.count(n, left, function(x){ return '$' + Math.round(x).toLocaleString('en-US'); }, heroLeft); else n.textContent = fmtW(left);
    if(heroLeft != null && heroLeft !== left) setTimeout(function(){ if(document.contains(n)) n.textContent = fmtW(left); }, 900);
    heroLeft = left;
  }
  // Laptops: the allotment card follows the order like the phone ring does: what's left after it, the bar filling
  // with it, and amber once the order goes past what's left.
  function balSync(){
    var r = root(), b = state.bal; if(!r || !b) return;
    var card = r.querySelector('.uni-balance'), left = card && card.querySelector('.uni-bal-left'); if(!left) return;
    var t = cart.total(), sp = split(t, b.remaining), after = Math.max(0, cents(b.remaining) - cents(t)) / 100;
    var usedNow = Number(b.used) + sp.fromAllotment, pct = b.allotment > 0 ? Math.min(100, Math.round(usedNow / b.allotment * 100)) : 100;
    if(!left.hasAttribute('data-v')) left.setAttribute('data-v', String(b.remaining));
    tickMoney(left, after, function(v){ return fmt(v) + ' left'; });
    var al = card.querySelector('.uni-bal-allot'); if(al) al.textContent = 'of ' + fmt(b.allotment) + ' / year' + (t ? ', after this order' : '');
    var bar = card.querySelector('.uni-bal-bar'), fill = bar && bar.querySelector('span');
    if(bar){ bar.setAttribute('aria-valuenow', String(pct)); bar.classList.toggle('is-over', sp.overage > 0); }
    if(fill) fill.style.width = pct + '%';
    var u = card.querySelector('.uni-bal-used'); if(u) u.textContent = fmt(b.used) + ' used' + (sp.overage > 0 ? ', ' + fmt(sp.overage) + ' from payroll' : '');
  }
  var lineIds = null;   // the order's lines as last drawn (null: draw without motion)
  function renderCart(){
    if(reactOn()){ say(); return; }
    var el = document.getElementById('uni-cart'); if(!el) return;
    var empty = !lines0().length;
    el.className = 'm-card uni-cart' + (empty ? ' is-empty' : '') + (state.sheetOpen ? ' is-open' : '');
    var F = flipFn(), live = F && lineIds && el.offsetParent && (!phone() || state.sheetOpen);
    var st = live ? F.getState(el.querySelectorAll('.uni-cart-line')) : null;
    var totEl = el.querySelector('#uni-cart-total'), oldTot = totEl ? cart._shown : null;
    el.innerHTML = cartHtml();
    var ids = lines0().map(function(l){ return l.item_id + '|' + (l.size || ''); });
    if(st){
      // Lines that stay glide to their new place; a new line slides in; the total counts to the new amount.
      F.from(st, { duration: .35, ease: 'power3.out', targets: el.querySelectorAll('.uni-cart-line') });
      el.querySelectorAll('.uni-cart-line').forEach(function(li){ if(lineIds.indexOf(li.getAttribute('data-flip-id')) < 0) window.gsap.from(li, { opacity: 0, x: -16, duration: .35, ease: 'power3.out' }); });
      var nt = el.querySelector('#uni-cart-total'); if(nt && oldTot != null){ nt.setAttribute('data-v', String(oldTot)); tickMoney(nt, cart.total()); }
    }
    cart._shown = cart.total(); lineIds = ids;
    balSync();
    var page = el.closest('.uni-page'); if(page){ page.classList.toggle('has-cart', !empty); page.classList.toggle('gx-open', !!state.sheetOpen); }
    var cnt = cart.lines().reduce(function(t, l){ return t + l.qty; }, 0);
    if(cnt > heroCount && heroCount >= 0 && window.hqHero && window.hqHero.phone()){ el.classList.remove('gx-bump'); void el.offsetWidth; el.classList.add('gx-bump'); }
    var bump = cnt > heroCount && heroCount >= 0;
    heroCount = cnt;
    heroSync();
    fabSync(cnt, bump);
  }
  // Phones: "Review order (n)" floats over the catalog (js/m3.js) once something is in the order, and opens it.
  function fabSync(n, bump){
    if(!window.hhFab) return;
    window.hhFab('uniforms', n ? { label: 'Review order (' + n + ')', icon: 'shirt', direct: true, show: function(){ return !state.sheetOpen; }, run: function(){ state.sheetOpen = true; renderCart(); var c = document.getElementById('uni-cart'); if(c){ var h = c.querySelector('[data-uni-sheet]'); if(h) h.focus({ preventScroll: true }); } } } : null);
    var f = bump && phone() && document.querySelector('.m3-fab'); if(f){ f.classList.remove('gx-bump'); void f.offsetWidth; f.classList.add('gx-bump'); }
  }
  function render(){
    if(reactOn()){ say(); return; }
    var r = root(); if(!r) return;
    bind(r);
    if(!state.loaded){ r.innerHTML = '<div class="m-card uni-loading" aria-busy="true">Loading uniforms…</div>'; return; }
    heroLeft = null; heroCount = -1; lineIds = null;
    r.innerHTML = '<div class="uni-page">'
      + (state.loadErr && state.items.length ? '<div class="uni-err uni-load-err" role="alert"><span>Couldn’t refresh uniforms: ' + esc(state.loadErr) + '</span><button type="button" class="btn-secondary uni-retry" data-uni-retry>Try again</button></div>' : '')
      + heroHtml() + balanceHtml()
      + '<div class="uni-layout"><div class="uni-main"><h2 class="section-title">Catalog</h2>' + catalogHtml() + ordersHtml() + '</div>'
      + '<aside class="m-card uni-cart" id="uni-cart" aria-label="Your order"></aside></div><button type="button" class="gx-scrim" data-gx-scrim tabindex="-1" aria-label="Close your order"></button></div>';
    renderCart();
    landOrders(r);
    lineIds = [];
  }
  // An order that wasn't on the page before (it was just placed) drops into My orders with a small burst.
  var knownOrders = null;
  function landOrders(r){
    var ids = state.orders.map(function(o){ return String(o.id); }), G = mo();
    if(knownOrders && G) ids.filter(function(id){ return knownOrders.indexOf(id) < 0; }).forEach(function(id){
      var row = r.querySelector('[data-uni-order="' + cssId(id) + '"]'); if(!row) return;
      G.fromTo(row, { opacity: 0, y: -12, scale: .98 }, { opacity: 1, y: 0, scale: 1, duration: .45, ease: 'back.out(1.6)', clearProps: 'transform,opacity' });
      setTimeout(function(){ if(window.hqMotion && window.hqMotion.burst) window.hqMotion.burst(row.querySelector('.pc-ic') || row, ['#0074BA', '#13DEB9', '#FFC83D', '#E5484D'], 14, 36); }, 250);
    });
    knownOrders = ids;
  }

  // ---------- confirmation dialog ----------
  function dialog(){
    var d = document.getElementById('uni-confirm');
    if(!d){
      d = document.createElement('div'); d.id = 'uni-confirm'; d.className = 'sa-dialog uni-dialog'; d.hidden = true;
      document.body.appendChild(d);
      d.addEventListener('click', function(e){
        if(e.target === d || e.target.closest('[data-uni-close]')){ if(!inflight) closeConfirm(); return; }
        if(e.target.closest('#uni-confirm-place')) submitConfirm();
      });
      d.addEventListener('change', function(e){ if(e.target.id === 'uni-auth') syncConfirmButton(); });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && !d.hidden && !inflight) closeConfirm(); });
    }
    return d;
  }
  function closeConfirm(){
    var d = document.getElementById('uni-confirm'); if(d) d.hidden = true; confirmSnap = null;
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
    say();
  }
  function syncConfirmButton(){
    var d = dialog(), btn = d.querySelector('#uni-confirm-place'), box = d.querySelector('#uni-auth');
    if(btn) btn.disabled = !!inflight || !confirmSnap || (confirmSnap.split.overage > 0 && !(box && box.checked));
  }
  // The order as it will be reviewed: the split uses the balance fetched now. If that check fails, nothing is shown to
  // agree to (state.cartErr says why). Resolves the snapshot (also window.hqUniforms.review()) or null.
  var reviewing = false;
  async function startReview(){
    var lines = cart.lines(); if(!lines.length || reviewing) return null;
    reviewing = true; say();
    var bal = await fetchBalance();
    reviewing = false;
    lines = cart.lines();
    if(!bal){ state.cartErr = 'Couldn’t check your balance. Try again.'; state.sheetOpen = true; renderCart(); return null; }
    if(!lines.length){ say(); return null; }
    var total = cart.total(), sp = split(total, bal.remaining);
    // Same wording, and the same amount format ("$1234.56", no thousands comma), as the server saves in auth_text.
    confirmSnap = { lines: lines, total: total, split: sp, remaining: bal.remaining, key: orderKey(),
      auth: 'I authorize Window Hero to deduct $' + (cents(sp.overage) / 100).toFixed(2) + ' from my paycheck for this uniform order.' };
    say();
    return confirmSnap;
  }
  async function openConfirm(){
    if(!cart.lines().length) return;
    var btn = document.getElementById('uni-place'); if(btn) btn.disabled = true;
    var snap = await startReview();
    if(btn) btn.disabled = false;
    if(!snap) return;
    var lines = snap.lines, total = snap.total, sp = snap.split, bal = { remaining: snap.remaining }, auth = snap.auth;
    var d = dialog();
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="uni-confirm-title">'
      + '<div class="sa-dialog-head"><h5 id="uni-confirm-title">Review your order</h5><button type="button" class="m-icon-btn" aria-label="Close" data-uni-close>' + icon('x', 22) + '</button></div>'
      + '<div class="sa-dialog-body">'
      +   '<ul class="uni-confirm-lines">' + lines.map(function(l){
            return '<li><span>' + l.qty + '× ' + esc(l.name) + (l.size ? ' (' + esc(l.size) + ')' : '') + '</span><strong>' + fmt(cents(l.unit) * l.qty / 100) + '</strong></li>';
          }).join('') + '</ul>'
      +   '<div class="uni-confirm-total"><span>Order total</span><strong>' + fmt(total) + '</strong></div>'
      +   '<div class="uni-split">'
      +     '<div class="uni-split-row"><span class="m-chip is-success">' + icon('shirt', 20) + '</span><span><strong>' + fmt(sp.fromAllotment) + '</strong> from your allotment</span></div>'
      +     (sp.overage > 0 ? '<div class="uni-split-row is-over"><span class="m-chip is-warning">' + icon('dollar', 20) + '</span><span><strong>' + fmt(sp.overage) + '</strong> payroll deduction</span></div>' : '')
      +     '<p class="uni-split-left">' + fmt(Math.max(bal.remaining - sp.fromAllotment, 0)) + ' of your allotment will be left this year.</p>'
      +   '</div>'
      +   (sp.overage > 0 ? '<label class="fo-confirm-row uni-auth" for="uni-auth"><input type="checkbox" id="uni-auth"><span>' + esc(auth) + '</span></label>' : '')
      +   '<p class="uni-err" id="uni-confirm-err" role="alert" hidden></p>'
      +   '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-uni-close>Back</button><button type="button" class="btn-primary" id="uni-confirm-place">Place order</button></div>'
      + '</div></div>';
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    syncConfirmButton();
    setTimeout(function(){ var f = d.querySelector('#uni-auth') || d.querySelector('#uni-confirm-place'); if(f) f.focus(); }, 40);
  }
  function placedOk(){
    closeConfirm(); state.sheetOpen = false; state.notice = '';
    toast('Order placed. You’ll get a notification when it’s ordered.');
    say();
  }
  // The React page's "Place order" in the review sheet. Resolves 'placed', or 'review' when what was reviewed is out
  // of date (the review closes, the cart stays and state.cartErr says why). Rejects with the server's message for
  // anything else; placing again sends the same key, so it never makes a second order.
  function submitReview(authorize){
    if(!confirmSnap) return Promise.reject(new Error('Review your order again.'));
    var snap = confirmSnap;
    if(snap.split.overage > 0 && !authorize) return Promise.reject(new Error('Tick the box to authorize the payroll deduction.'));
    var p = doPlace(snap.lines, snap.total, snap.split.overage, snap.split.overage > 0, snap.key);
    say();
    return p.then(function(){ placedOk(); return 'placed'; }, function(err){
      var msg = err && err.message || 'Something went wrong';
      if(REVIEW_ERRORS.test(msg)){ closeConfirm(); state.cartErr = msg; state.sheetOpen = true; renderCart(); reload(); return 'review'; }
      say();
      throw new Error(msg);
    });
  }
  // The order request failed (e.g. the connection dropped) but the server made the order: the reloaded orders hold
  // one with a key sent for this cart. Treat it as placed so the same cart can't be ordered twice.
  function checkLostOrder(){
    if(inflight) return;
    var keys = attemptedKeys.slice(); if(confirmSnap && confirmSnap.key) keys.push(confirmSnap.key);
    if(!keys.length) return;
    var hit = state.orders.some(function(o){ return o && o.client_key && keys.indexOf(String(o.client_key)) >= 0; });
    if(!hit) return;
    cart.clear();   // also forgets the keys
    placedOk();
  }
  // A live reload that changes what's in the open confirmation closes it, so the person re-reviews.
  function checkConfirmStillValid(){
    if(!confirmSnap || inflight) return;
    var now = cart.lines(), snap = confirmSnap.lines;
    var same = now.length === snap.length && now.every(function(l, i){ var s = snap[i]; return l.item_id === s.item_id && l.size === s.size && l.qty === s.qty && cents(l.unit) === cents(s.unit); })
      && (!state.bal || cents(state.bal.remaining) === cents(confirmSnap.remaining));
    if(!same){ closeConfirm(); state.cartErr = 'Your order or balance just changed. Review it and place it again.'; state.sheetOpen = true; }
  }
  function submitConfirm(){
    if(inflight || !confirmSnap) return;
    var d = dialog(), box = d.querySelector('#uni-auth'), btn = d.querySelector('#uni-confirm-place');
    var snap = confirmSnap, authorize = snap.split.overage > 0;
    if(authorize && !(box && box.checked)) return;
    var p = doPlace(snap.lines, snap.total, snap.split.overage, authorize, snap.key);
    var errEl = d.querySelector('#uni-confirm-err'); if(errEl) errEl.hidden = true;
    if(btn){ btn.disabled = true; btn.classList.add('m-busy'); }
    d.querySelectorAll('[data-uni-close], #uni-auth').forEach(function(x){ x.disabled = true; });
    p.then(placedOk, function(err){
      var msg = err && err.message || 'Something went wrong';
      if(REVIEW_ERRORS.test(msg)){
        // Prices, availability or the balance changed: show the page as it is now, keep the cart.
        closeConfirm();
        state.cartErr = msg; state.sheetOpen = true;
        renderCart();
        reload();
        return;
      }
      // Anything else (a dropped connection, a missing key): stay on the same reviewed order so "Place order"
      // retries it with the same key, which never creates a second order.
      if(confirmSnap !== snap) return;
      d.querySelectorAll('[data-uni-close], #uni-auth').forEach(function(x){ x.disabled = false; });
      if(btn) btn.classList.remove('m-busy');
      if(errEl){ errEl.textContent = msg; errEl.hidden = false; }
      syncConfirmButton();
    });
  }

  // ---------- events ----------
  var bound = false;
  function bind(r){
    if(bound) return; bound = true;
    r.addEventListener('change', function(e){
      var sel = e.target.closest('select[data-uni-size]'); if(!sel) return;
      var card = sel.closest('[data-uni-item]'), it = itemById(card.getAttribute('data-uni-item')); if(!it) return;
      var p = pickFor(it); p.size = sel.value; p.chosen = !!sel.value;
      card.querySelector('[data-uni-price]').textContent = cardPrice(it, p);
      if(sel.value) card.querySelector('[data-uni-hint]').hidden = true;
      syncSz(card, sel.value, !!e.isTrusted || !!card.__szTap); card.__szTap = false;
    });
    // Category tabs: Left/Right (wrapping), Home and End select and focus a tab.
    r.addEventListener('keydown', function(e){
      var t = e.target.closest && e.target.closest('[data-uni-cat]'); if(!t) return;
      var all = Array.prototype.slice.call(r.querySelectorAll('[data-uni-cat]')), i = all.indexOf(t), j = -1;
      if(e.key === 'ArrowRight') j = (i + 1) % all.length;
      else if(e.key === 'ArrowLeft') j = (i - 1 + all.length) % all.length;
      else if(e.key === 'Home') j = 0;
      else if(e.key === 'End') j = all.length - 1;
      if(j < 0) return;
      e.preventDefault(); selectCat(all[j].getAttribute('data-uni-cat'), true);
    });
    // Left/Right arrows move between Front and Back and show the one they land on.
    r.addEventListener('keydown', function(e){
      var t = e.target.closest && e.target.closest('[data-uni-face]'); if(!t || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      var card = t.closest('[data-uni-item]'), it = card && itemById(card.getAttribute('data-uni-item')); if(!it) return;
      var face = e.key === 'ArrowRight' ? 'back' : 'front', b = card.querySelector('[data-uni-face="' + face + '"]');
      e.preventDefault(); setFace(it, face); if(b) b.focus();
    });
    r.addEventListener('click', function(e){
      var t = e.target.closest('button'); if(!t || !r.contains(t)) return;
      var card = t.closest('[data-uni-item]'), it = card && itemById(card.getAttribute('data-uni-item'));
      if(t.hasAttribute('data-gx-sz') && it){
        var ss = card.querySelector('select[data-uni-size]'); if(ss){ ss.value = t.getAttribute('data-gx-sz'); card.__szTap = true; ss.dispatchEvent(new Event('change', { bubbles: true })); }
      } else if(t.hasAttribute('data-gx-scrim')){
        state.sheetOpen = false; renderCart();
      } else if(t.hasAttribute('data-uni-cat')){
        selectCat(t.getAttribute('data-uni-cat'), false);
      } else if(t.hasAttribute('data-uni-face') && it){
        setFace(it, t.getAttribute('data-uni-face'));
      } else if(t.hasAttribute('data-uni-add') && it){
        var q = pickFor(it);
        if(sizesOf(it).length && !q.size){
          card.querySelector('[data-uni-hint]').hidden = false; var s = card.querySelector('[data-gx-sz]') || card.querySelector('select'); if(s) s.focus();
          var G0 = mo(), row = card.querySelector('.uni-sz'); if(G0 && row) G0.fromTo(row, { x: 0 }, { x: 4, duration: .06, yoyo: true, repeat: 3, clearProps: 'transform' });
          return;
        }
        try{ cart.add(it.id, q.size, q.qty); }catch(err){ toast(err.message, 'error'); return; }
        q.qty = 1;
        flyToOrder(card.querySelector('.uni-item-media'));
        // "Added" draws its check, then goes back to "Add" so the same item can be added again.
        clearTimeout(t.__undo);
        t.innerHTML = CHECK + '<span>Added</span>'; t.classList.add('is-added');
        var G = mo(), ck = t.querySelector('.uni-add-ck path');
        if(G && ck){ G.fromTo(ck, { strokeDashoffset: 20 }, { strokeDashoffset: 0, duration: .3, ease: 'power2.out', delay: .05 }); G.fromTo(t, { scale: .94 }, { scale: 1, duration: .35, ease: 'back.out(3)', clearProps: 'transform' }); }
        t.__undo = setTimeout(function(){ t.innerHTML = ADD_HTML; t.classList.remove('is-added'); }, 1400);
      } else if(t.hasAttribute('data-uni-cart-step')){
        var i = Number(t.getAttribute('data-i')), cur = lines0()[i]; if(cur) cart.set(i, cur.qty + Number(t.getAttribute('data-uni-cart-step')));
      } else if(t.hasAttribute('data-uni-remove')){
        cart.remove(Number(t.getAttribute('data-uni-remove')));
      } else if(t.hasAttribute('data-uni-sheet')){
        state.sheetOpen = !state.sheetOpen; renderCart();
      } else if(t.id === 'uni-place'){
        state.cartErr = ''; openConfirm();
      } else if(t.hasAttribute('data-uni-cancel')){
        if(!window.confirm('Cancel this order? Anything it used goes back to your allotment.')) return;
        t.disabled = true;
        cancel(t.getAttribute('data-uni-cancel')).then(function(){ toast('Order cancelled'); }, function(err){ t.disabled = false; toast(err.message, 'error'); });
      } else if(t.hasAttribute('data-uni-retry')){
        reload();
      }
    });
  }

  // Phones and laptops lay the catalog out differently (sizes, tabs, prices), so crossing 1024 px draws it again.
  try{ var gxMQ = window.matchMedia('(max-width: 1023px)'), gxRe = function(){ if(state.loaded && root()) render(); }; if(gxMQ.addEventListener) gxMQ.addEventListener('change', gxRe); else gxMQ.addListener(gxRe); }catch(e){}

  // ---------- screen activation and live updates ----------
  var liveTimer = null;
  function liveReload(){ clearTimeout(liveTimer); liveTimer = setTimeout(reload, 250); }
  function subscribe(){
    if(subscribed || !window.HubDB || typeof HubDB.subscribe !== 'function') return;
    subscribed = true;
    try{ HubDB.subscribe('hub_uniform_items', liveReload); HubDB.subscribe('hub_uniform_orders', liveReload); }catch(e){ console.warn('Hero HQ: uniforms live updates unavailable', e); }
  }
  function onScreen(){
    if(!window.authUser) return;
    subscribe();
    if(!state.loaded) render();
    reload();
  }
  var hook = setInterval(function(){
    if(typeof window.goTo === 'function' && !window.goTo.__hqUniforms){
      var prior = window.goTo;
      window.goTo = function(id){ var r = prior.apply(this, arguments); if(id === 'uniforms') onScreen(); return r; };
      for(var k in prior) if(Object.prototype.hasOwnProperty.call(prior, k)) window.goTo[k] = prior[k];
      window.goTo.__hqUniforms = true;
      clearInterval(hook);
      var scr = document.getElementById('uniforms'); if(scr && scr.classList.contains('active')) onScreen();
    }
  }, 100);

  var profHook = setInterval(function(){
    if(typeof window.empProfileRender === 'function' && !window.empProfileRender.__hqUniforms){
      var prior = window.empProfileRender;
      window.empProfileRender = function(){ var r = prior.apply(this, arguments); try{ applyProfileSizes(); }catch(e){} return r; };
      window.empProfileRender.__hqUniforms = true;
      clearInterval(profHook);
    }
  }, 200);

  window.hqUniforms = {
    load: load, render: render, priceFor: priceFor, split: split, cart: cart, place: place, cancel: cancel, fmt: fmt,
    onChange: function(fn){ if(typeof fn === 'function') listeners.push(fn); return function(){ var i = listeners.indexOf(fn); if(i >= 0) listeners.splice(i, 1); }; },
    state: state,
    // For the React page (src/uniforms): data and saves only, no drawing.
    reactOn: reactOn,
    reload: reload,
    fmtW: fmtW, cents: cents, sizesOf: sizesOf, preferredSize: preferredSize, catTabs: catTabs,
    MAX_QTY: MAX_QTY,
    imageUrl: cachedUrl,
    signImage: function(path){ return path ? signed(path).then(function(u){ if(u) say(); return u; }) : Promise.resolve(''); },
    review: function(){ return confirmSnap; },
    reviewing: function(){ return reviewing; },
    busy: function(){ return !!inflight; },
    startReview: startReview, submitReview: submitReview, closeReview: function(){ if(!inflight) closeConfirm(); },
    setSheet: function(open){ state.sheetOpen = !!open; say(); },
    clearCartErr: function(){ state.cartErr = ''; say(); },
    setCartErr: function(m){ state.cartErr = m || ''; say(); }
  };
  say();
})();
