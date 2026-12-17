// Hero HQ Uniforms (admins): tabs under the staff view, Orders, Catalog, Deductions, Allotments. Only the
// Catalog tab is built here (add, edit, hide, reorder and delete items, with front and optional back mockup images); the other tabs are
// placeholders. To add one, give its entry in TABS a render(panel) function.
// Writes go straight to hub_uniform_items (admins only, under RLS). Mockups are resized in the browser (max 1200 px
// on the long edge, JPEG 0.86) and stored in the private hub-uniform-media bucket at items/<itemId>/<ms>.jpg; a
// replaced or deleted item's old file is removed. Size prices are stored as JSON numbers, because the order RPC
// refuses anything else. After every write the staff view reloads (hqUniforms.load), which also refreshes this list.
// Styles: css/uniforms.css.
(function(){
  'use strict';
  var BUCKET = 'hub-uniform-media', TABLE = 'hub_uniform_items', SETTINGS = 'hub_uniform_settings', MAX_EDGE = 1200, JPEG_QUALITY = .86, MAX_PRICE = 99999999.99, MAX_CAT = 40, MAX_CATS = 30;
  // Categories are managed by admins in hub_uniform_settings.categories (names in tab order); items keep the name.
  // This list is used until the settings row loads.
  var DEFAULT_CATS = ['T-shirts', 'Hoodies', 'Jackets', 'Accessories'];
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return '&#' + c.charCodeAt(0) + ';'; }); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  var toast = function(m, k){ if(typeof window.hhToast === 'function') window.hhToast(m, k); };
  var fmt = function(n){ return window.hqUniforms ? window.hqUniforms.fmt(n) : '$' + Number(n || 0).toFixed(2); };
  function isAdmin(){ return !!(window.authUser && window.authUser.role === 'admin'); }
  // The React page (src/uniforms, html.hq-runiforms) draws the admin tabs and dialogs; this file keeps the catalog data
  // and its saves (window.hqUniformAdmin below) and says hq:uniforms-changed when there is something new to draw.
  function reactOn(){ return document.documentElement.classList.contains('hq-runiforms'); }
  var sayT = null;
  function say(){ if(sayT) return; sayT = setTimeout(function(){ sayT = null; try{ document.dispatchEvent(new CustomEvent('hq:uniforms-changed')); }catch(e){} }, 0); }
  function root(){ return document.getElementById('uni-admin-root'); }
  async function safe(p){ try{ return await p; }catch(e){ return { data: null, error: { message: e && e.message || 'Could not reach the server.' } }; } }
  function errText(res){ return res && res.error ? (res.error.message || 'Something went wrong') : ''; }

  // ---------- tabs ----------
  function soon(text){ return function(panel){ panel.innerHTML = '<div class="m-card m-empty uni-admin-soon"><span class="m-chip">' + icon('clock-hour-4', 22) + '</span><span>' + esc(text) + '</span></div>'; }; }
  var TABS = [
    { id: 'orders', label: 'Orders', render: soon('Uniform orders will show here.') },
    { id: 'catalog', label: 'Catalog', render: renderCatalog },
    { id: 'deductions', label: 'Deductions', render: soon('Payroll deductions will show here.') },
    { id: 'allotments', label: 'Allotments', render: soon('Per-person allotments will show here.') }
  ];
  var current = 'orders', mountedFor = null;
  function tabById(id){ return TABS.filter(function(t){ return t.id === id; })[0] || null; }
  // Other files add tabs with hqUniformAdmin.registerTab({ id, label, render(panel) }) or by putting the same objects
  // in window.hqUniformAdminTabs (before or after this file loads; later pushes and reassignments count too).
  // A tab with an existing id replaces it (the placeholders above); a new id is added at the end.
  function registerTab(t){
    if(!t || !t.id || typeof t.render !== 'function') return false;
    var tab = { id: String(t.id), label: String(t.label || t.id), render: t.render };
    var i = TABS.map(function(x){ return x.id; }).indexOf(tab.id);
    if(i >= 0) TABS[i] = tab; else TABS.push(tab);
    var r = root();
    if(r && isAdmin() && r.querySelector('.uni-admin')) render();
    return true;
  }
  (function(){
    var list = null;
    function adopt(arr){
      list = Array.isArray(arr) ? arr : [];
      list.forEach(registerTab);
      var push = Array.prototype.push;
      list.push = function(){ var n = push.apply(list, arguments); Array.prototype.slice.call(arguments).forEach(registerTab); return n; };
    }
    adopt(window.hqUniformAdminTabs);
    try{ Object.defineProperty(window, 'hqUniformAdminTabs', { configurable: true, get: function(){ return list; }, set: adopt }); }
    catch(e){ window.hqUniformAdminTabs = list; }
  })();

  function render(){
    if(reactOn()){ say(); return; }
    var r = root(); if(!r) return;
    if(!isAdmin()){ r.innerHTML = ''; mountedFor = null; return; }
    bind(r);
    mountedFor = window.authUser.uid || 'admin';
    r.innerHTML = '<section class="uni-admin" aria-labelledby="uni-admin-title">'
      + '<div class="uni-admin-head"><h2 class="section-title" id="uni-admin-title">Manage uniforms</h2><span class="pill pill-violet">Admin</span></div>'
      + '<div class="sb-tabs uni-admin-tabs" role="tablist" aria-label="Uniform admin">' + TABS.map(function(t){
          var on = t.id === current;
          return '<button type="button" class="sb-tab' + (on ? ' on' : '') + '" role="tab" id="uni-tab-' + t.id + '" data-uni-tab="' + t.id + '" aria-selected="' + on + '" aria-controls="uni-admin-panel" tabindex="' + (on ? 0 : -1) + '">' + esc(t.label) + '</button>';
        }).join('') + '</div>'
      + '<div class="uni-admin-panel" id="uni-admin-panel" role="tabpanel" aria-labelledby="uni-tab-' + current + '"></div>'
      + '</section>';
    renderPanel();
  }
  function renderPanel(){
    if(reactOn()){ say(); return; }
    var p = document.getElementById('uni-admin-panel'); if(!p) return;
    p.setAttribute('aria-labelledby', 'uni-tab-' + current);
    var t = tabById(current) || TABS[0]; current = t.id;
    try{ t.render(p); }
    catch(e){ console.warn('Hero HQ: uniform admin tab failed', e); p.innerHTML = '<div class="uni-err" role="alert">Couldn’t show this tab: ' + esc(e && e.message || 'Something went wrong') + '</div>'; }
  }
  function selectTab(id, focus){
    if(!tabById(id)) return;
    current = id;
    var r = root(); if(!r || !r.querySelector('.uni-admin')){ render(); return; }
    r.querySelectorAll('[data-uni-tab]').forEach(function(b){
      var on = b.getAttribute('data-uni-tab') === id;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      if(on && focus) b.focus();
    });
    renderPanel();
  }

  // ---------- catalog data ----------
  var cat = { items: [], loaded: false, err: '', loading: null, again: false, busy: {}, uid: null };
  var thumbs = {};   // image_path -> { url, exp }
  var cats = { list: null };   // managed category names, in order (null until the settings row loads)
  function catList(){ return (cats.list || DEFAULT_CATS).slice(); }
  function sameCat(a, b){ return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
  // Checks one category name; returns an error message or ''.
  function catNameError(name){
    if(!name) return 'Enter a category name.';
    if(name.length > MAX_CAT) return 'Keep category names to ' + MAX_CAT + ' characters or fewer.';
    return '';
  }
  function saveCatList(list){ return safe(HubDB.client.from(SETTINGS).update({ categories: list }).eq('id', true)); }
  function sortItems(list){
    return list.slice().sort(function(a, b){ return (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.name).localeCompare(String(b.name)); });
  }
  function itemById(id){ return cat.items.filter(function(i){ return i.id === id; })[0] || null; }
  function loadItems(){
    if(cat.loading){ cat.again = true; return cat.loading; }
    cat.loading = (async function(){
      var both = await Promise.all([
        safe(HubDB.client.from(TABLE).select('*').order('sort', { ascending: true })),
        safe(HubDB.client.from(SETTINGS).select('categories').limit(1))
      ]);
      var res = both[0], err = errText(res), srow = both[1] && !both[1].error ? (Array.isArray(both[1].data) ? both[1].data[0] : both[1].data) : null;
      if(srow && Array.isArray(srow.categories)) cats.list = srow.categories.map(function(c){ return String(c == null ? '' : c).trim(); }).filter(Boolean);
      if(err) cat.err = err;
      else { cat.items = sortItems(res.data || []); cat.err = ''; }
      cat.loaded = true;
      if(current === 'catalog') renderPanel();
      say();
      loadThumbs();
    })().finally(function(){
      cat.loading = null;
      if(cat.again){ cat.again = false; loadItems(); }
    });
    return cat.loading;
  }
  // The staff view reloads after a write; its onChange hook reloads this list too.
  function refresh(){
    if(window.hqUniforms && typeof hqUniforms.load === 'function') hqUniforms.load().catch(function(){ loadItems(); });
    else loadItems();
  }
  function thumbUrl(path){ var c = path && thumbs[path]; return c && c.exp > Date.now() ? c.url : ''; }
  async function signed(path){
    if(thumbUrl(path)) return thumbUrl(path);
    var url = ''; try{ url = await HubDB.fileUrl(BUCKET, path); }catch(e){}
    if(url){ thumbs[path] = { url: url, exp: Date.now() + 50 * 60 * 1000 }; say(); }
    return url;
  }
  function loadThumbs(){
    cat.items.forEach(function(it){
      if(it.image_path && !thumbUrl(it.image_path)) signed(it.image_path).then(function(url){
        if(!url) return;
        var row = document.querySelector('[data-uni-admin-item="' + String(it.id).replace(/["\\]/g, '\\$&') + '"] .uni-admin-thumb');
        if(row) row.innerHTML = '<img src="' + esc(url) + '" alt="">';
        if(ed && ed.id === it.id && !ed.front.blobP && ed.front.old === it.image_path) setPreview('front', url);
      });
      // The back only shows in the editor; signing it here means the editor opens with it.
      if(it.back_image_path && !thumbUrl(it.back_image_path)) signed(it.back_image_path).then(function(url){
        if(url && ed && ed.id === it.id && !ed.back.blobP && !ed.back.cleared && ed.back.old === it.back_image_path) setPreview('back', url);
      });
    });
  }
  async function removeFiles(paths){
    paths = (paths || []).filter(Boolean); if(!paths.length) return;
    try{
      var res = await HubDB.client.storage.from(BUCKET).remove(paths);
      if(res && res.error) console.warn('Hero HQ: could not remove uniform image', res.error);
    }catch(e){ console.warn('Hero HQ: could not remove uniform image', e); }
  }
  async function updateItem(id, values){
    var res = await safe(HubDB.client.from(TABLE).update(values).eq('id', id));
    var err = errText(res); if(err) throw new Error(err);
  }

  // ---------- sizes text: "S, M, L, XL, 2XL:21" <-> [{label, price}] ----------
  function priceText(n){ n = Number(n); return Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : n.toFixed(2); }
  function sizesText(sizes){
    return (Array.isArray(sizes) ? sizes : []).map(function(z){ return z.price == null || z.price === '' ? z.label : z.label + ':' + priceText(z.price); }).join(', ');
  }
  function parseSizes(text){
    var parts = String(text || '').split(/[,\n]/).map(function(p){ return p.trim(); }).filter(Boolean), out = [], seen = {};
    for(var i = 0; i < parts.length; i++){
      var m = parts[i].match(/^([^:]*?)\s*:\s*(.*)$/), label = (m ? m[1] : parts[i]).trim(), price = null;
      if(!label) return { error: 'Each size needs a name before its price, like 2XL:21.' };
      if(label.length > 20) return { error: 'Keep size names to 20 characters or fewer.' };
      if(seen[label.toUpperCase()]) return { error: label + ' is listed twice.' };
      seen[label.toUpperCase()] = true;
      if(m){
        var p = m[2].trim().replace(/^\$/, '');
        if(!/^\d+(\.\d{1,2})?$/.test(p) || Number(p) > MAX_PRICE) return { error: 'The price for ' + label + ' must be a number of 0 or more, like ' + label + ':21.' };
        price = Number(p);   // a JSON number, never a string
      }
      out.push({ label: label, price: price });
    }
    if(out.length > 30) return { error: 'An item can have at most 30 sizes.' };
    return { sizes: out };
  }
  function sizesSummary(it){
    var sz = Array.isArray(it.sizes) ? it.sizes : [];
    if(!sz.length) return 'One size';
    return sz.map(function(z){ return z.price == null || z.price === '' ? z.label : z.label + ' (' + fmt(z.price) + ')'; }).join(', ');
  }

  // ---------- catalog tab ----------
  function rowHtml(it, i, n){
    var busy = !!cat.busy[it.id], dis = busy ? ' disabled' : '', url = thumbUrl(it.image_path), hidden = it.active === false;
    return '<li class="uni-admin-item' + (hidden ? ' is-hidden' : '') + '" data-uni-admin-item="' + esc(it.id) + '">'
      + '<div class="uni-admin-thumb">' + (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async">' : icon('shirt', 26)) + '</div>'
      + '<div class="uni-admin-info">'
      +   '<div class="uni-admin-name"><strong>' + esc(it.name) + '</strong>' + (hidden ? '<span class="pill uni-pill-muted">Hidden</span>' : '')
      +     (String(it.category || '').trim() ? '<span class="uni-admin-cat">' + esc(String(it.category).trim()) + '</span>' : '')
      +     (it.back_image_path ? '<span class="uni-admin-fb">' + icon('camera', 14) + 'Front + back</span>' : '') + '</div>'
      +   '<div class="uni-admin-meta"><span class="uni-admin-price">' + fmt(it.price) + '</span><span>' + esc(sizesSummary(it)) + '</span></div>'
      +   (it.description ? '<p class="uni-admin-desc">' + esc(it.description) + '</p>' : '')
      + '</div>'
      + '<div class="uni-admin-actions">'
      +   '<div class="uni-admin-move">'
      +     '<button type="button" class="m-icon-btn uni-admin-arrow is-up" data-act="up" aria-label="Move ' + esc(it.name) + ' up"' + (i === 0 || busy ? ' disabled' : '') + '>' + icon('chevron-right', 18) + '</button>'
      +     '<button type="button" class="m-icon-btn uni-admin-arrow is-down" data-act="down" aria-label="Move ' + esc(it.name) + ' down"' + (i === n - 1 || busy ? ' disabled' : '') + '>' + icon('chevron-right', 18) + '</button>'
      +   '</div>'
      +   '<button type="button" class="btn-ghost uni-admin-btn" data-act="edit"' + dis + '>' + icon('edit', 16) + '<span>Edit</span></button>'
      +   '<button type="button" class="btn-ghost uni-admin-btn" data-act="hide"' + dis + '>' + (hidden ? 'Show' : 'Hide') + '</button>'
      +   '<button type="button" class="btn-ghost is-danger uni-admin-btn" data-act="delete"' + dis + '>' + icon('trash', 16) + '<span>Delete</span></button>'
      + '</div></li>';
  }
  function renderCatalog(panel){
    if(cat.uid !== (window.authUser && window.authUser.uid)){ cat.uid = window.authUser && window.authUser.uid; cat.items = []; cat.loaded = false; }
    if(!cat.loaded){
      if(!cat.loading) loadItems();
      panel.innerHTML = '<div class="m-card uni-loading" aria-busy="true">Loading the catalog…</div>';
      return;
    }
    var list = cat.items, body;
    if(cat.err && !list.length) body = '<div class="m-card m-empty uni-admin-empty"><strong>Couldn’t load the catalog</strong><span>' + esc(cat.err) + '</span><button type="button" class="btn-secondary uni-retry" data-uni-admin-retry>Try again</button></div>';
    else if(!list.length) body = window.hqEmpty({ icon: 'shirt', card: true, title: 'No items in the catalog', text: 'Upload a mockup and set the price and sizes; staff can order it right away.', action: { label: 'Add your first item', attrs: 'data-uni-admin-add' } });
    else body = (cat.err ? '<div class="uni-err uni-load-err" role="alert"><span>Couldn’t refresh the catalog: ' + esc(cat.err) + '</span><button type="button" class="btn-secondary uni-retry" data-uni-admin-retry>Try again</button></div>' : '')
      + '<ul class="m-card uni-admin-list">' + list.map(function(it, i){ return rowHtml(it, i, list.length); }).join('') + '</ul>';
    panel.innerHTML = '<div class="uni-admin-bar"><p class="uni-admin-lead">Staff see shown items in this order. Prices should include tax.</p>'
      + '<div class="uni-admin-bar-btns"><button type="button" class="btn-secondary uni-admin-cats" data-uni-admin-cats>' + icon('tag', 18) + '<span>Categories</span></button>'
      + (list.length ? '<button type="button" class="btn-primary uni-admin-add" data-uni-admin-add>' + icon('plus', 18) + '<span>Add item</span></button>' : '') + '</div></div>'
      + body;
  }

  async function setActive(it, active){
    cat.busy[it.id] = true; it.active = active; renderPanel();
    try{ await updateItem(it.id, { active: active }); toast(it.name + (active ? ' is shown to staff' : ' is hidden from staff')); }
    catch(e){ it.active = !active; toast('Couldn’t update ' + it.name + ': ' + e.message, 'error'); }
    delete cat.busy[it.id]; renderPanel(); refresh();
  }
  // Swap sort values with the neighbour; when they are equal (older rows all at 0), renumber the list 1..n first.
  async function move(it, dir){
    var list = cat.items, i = list.indexOf(it), j = i + dir; if(i < 0 || j < 0 || j >= list.length) return;
    var other = list[j], next = list.slice(); next[i] = other; next[j] = it;
    var updates = Number(it.sort) !== Number(other.sort)
      ? [[it, Number(other.sort)], [other, Number(it.sort)]]
      : next.map(function(x, k){ return [x, k + 1]; }).filter(function(u){ return Number(u[0].sort) !== u[1]; });
    var before = updates.map(function(u){ return Number(u[0].sort); });
    updates.forEach(function(u){ u[0].sort = u[1]; cat.busy[u[0].id] = true; });
    cat.items = next; renderPanel();
    var res = await Promise.all(updates.map(function(u){ return updateItem(u[0].id, { sort: u[1] }).then(function(){ return ''; }, function(e){ return e.message; }); }));
    updates.forEach(function(u){ delete cat.busy[u[0].id]; });
    var err = res.filter(Boolean)[0];
    if(err){
      updates.forEach(function(u, k){ u[0].sort = before[k]; });
      cat.items = sortItems(cat.items);
      toast('Couldn’t reorder: ' + err, 'error');
    }
    renderPanel(); refresh();
  }
  async function removeItem(it){
    var ok = reactOn() && typeof window.hqConfirm === 'function'
      ? await window.hqConfirm('Delete ' + it.name + '? Past orders keep their details.', { title: 'Delete item', ok: 'Delete', danger: true })
      : await confirmAsk({ title: 'Delete item', message: 'Delete ' + it.name + '? Past orders keep their details.', ok: 'Delete', danger: true });
    if(!ok) return;
    cat.busy[it.id] = true; renderPanel();
    var res = await safe(HubDB.client.from(TABLE).delete().eq('id', it.id)), err = errText(res);
    delete cat.busy[it.id];
    if(err){ toast('Couldn’t delete ' + it.name + ': ' + err, 'error'); renderPanel(); return; }
    cat.items = cat.items.filter(function(x){ return x !== it; });
    renderPanel();
    removeFiles([it.image_path, it.back_image_path]);
    toast(it.name + ' deleted');
    refresh();
  }

  // ---------- dialogs ----------
  function openDialog(d){ d.hidden = false; document.body.classList.add('sa-dialog-open'); }
  function closeDialog(d){
    if(!d) return; d.hidden = true;
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
  }
  // A styled yes/no question. Resolves true when confirmed. Task 6 can reuse it as hqUniformAdmin.confirm.
  var confirmDone = null;
  function confirmAsk(o){
    var d = document.getElementById('uni-admin-confirm');
    if(!d){
      d = document.createElement('div'); d.id = 'uni-admin-confirm'; d.className = 'sa-dialog uni-dialog fo-dialog'; d.hidden = true;
      document.body.appendChild(d);
      d.addEventListener('click', function(e){
        if(e.target === d || e.target.closest('[data-uni-confirm-cancel]')) finish(false);
        else if(e.target.closest('#uni-admin-confirm-ok')) finish(true);
      });
    }
    if(confirmDone) confirmDone(false);
    document.body.appendChild(d);   // above any dialog opened since (e.g. the category manager)
    var back = document.activeElement;
    d.innerHTML = '<div class="sa-dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="uni-admin-confirm-title" aria-describedby="uni-admin-confirm-msg">'
      + '<div class="sa-dialog-head"><h5 id="uni-admin-confirm-title">' + esc(o.title || 'Are you sure?') + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-uni-confirm-cancel>' + icon('x', 22) + '</button></div>'
      + '<div class="sa-dialog-body"><p class="uni-admin-confirm-msg" id="uni-admin-confirm-msg">' + esc(o.message) + '</p>'
      + '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-uni-confirm-cancel>Cancel</button>'
      + '<button type="button" class="' + (o.danger ? 'btn-deny' : 'btn-primary') + '" id="uni-admin-confirm-ok">' + esc(o.ok || 'OK') + '</button></div></div></div>';
    openDialog(d);
    setTimeout(function(){ var b = d.querySelector('#uni-admin-confirm-ok'); if(b) b.focus(); }, 40);
    function finish(v){ var f = confirmDone; confirmDone = null; closeDialog(d); if(back && back.focus && document.contains(back)) back.focus(); if(f) f(v); }
    return new Promise(function(resolve){ confirmDone = resolve; });
  }

  // ---------- add / edit item ----------
  function newId(){
    try{ if(window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID(); }catch(e){}
    var b = new Uint8Array(16);
    try{ crypto.getRandomValues(b); }catch(e){ for(var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function(x){ return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  // Keeps the aspect ratio, at most MAX_EDGE px on the long edge, on white (JPEG has no transparency).
  function shrink(file){
    return new Promise(function(res, rej){
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function(){
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_EDGE / Math.max(w, h, 1));
        var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob(function(b){ b ? res(b) : rej(new Error('Couldn’t read that image.')); }, 'image/jpeg', JPEG_QUALITY);
      };
      img.onerror = function(){ URL.revokeObjectURL(u); rej(new Error('That file isn’t an image this browser can open. Try a JPG or PNG.')); };
      img.src = u;
    });
  }
  // The open editor: { id, isNew, saving, front: side, back: side }; side = { old: stored path, blobP: resized pick,
  // preview: object URL of it, cleared: the stored back is to be removed on save }.
  var ed = null;
  var SIDES = { front: { input: 'uni-f-image', label: 'Front', none: 'No mockup yet' }, back: { input: 'uni-f-back', label: 'Back (optional)', none: 'No back image' } };
  function side(kind){ return ed && ed[kind]; }
  function sideHas(kind){ var x = side(kind); return !!x && (!!x.blobP || (!!x.old && !x.cleared)); }
  function previewEl(kind){ return document.getElementById(kind === 'front' ? 'uni-f-preview' : 'uni-f-back-preview'); }
  function setPreview(kind, url){
    var p = previewEl(kind); if(!p) return;
    p.innerHTML = url ? '<img src="' + esc(url) + '" alt="">' : '<span>' + icon('shirt', 32) + '<em>' + SIDES[kind].none + '</em></span>';
    p.classList.toggle('has-img', !!url);
  }
  // The Choose/Replace text and, for the back, whether Remove is offered.
  function syncPicker(kind){
    var lab = document.querySelector('label[for="' + SIDES[kind].input + '"] [data-pick-text]');
    if(lab) lab.textContent = sideHas(kind) ? 'Replace' : 'Choose';
    if(kind === 'back'){ var rm = document.getElementById('uni-f-back-remove'); if(rm) rm.hidden = !sideHas('back'); }
  }
  function pickerHtml(kind, url){
    var o = SIDES[kind], id = o.input, has = sideHas(kind);
    return '<div class="uni-pick" data-pick="' + kind + '">'
      + '<span class="uni-pick-label" id="' + id + '-label">' + o.label + '</span>'
      + '<div class="uni-admin-preview' + (url ? ' has-img' : '') + '" id="' + (kind === 'front' ? 'uni-f-preview' : 'uni-f-back-preview') + '">' + (url ? '<img src="' + esc(url) + '" alt="">' : '<span>' + icon('shirt', 32) + '<em>' + o.none + '</em></span>') + '</div>'
      + '<div class="uni-pick-actions">'
      +   '<input type="file" id="' + id + '" class="uni-visually-hidden" accept="image/*" data-field="' + (kind === 'front' ? 'image' : 'back') + '" aria-labelledby="' + id + '-btn ' + id + '-label" aria-describedby="uni-f-image-hint">'
      +   '<label class="btn-secondary uni-admin-pick" for="' + id + '" id="' + id + '-btn">' + icon('camera', 18) + '<span data-pick-text>' + (has ? 'Replace' : 'Choose') + '</span></label>'
      +   (kind === 'back' ? '<button type="button" class="btn-ghost uni-pick-remove" id="uni-f-back-remove" aria-label="Remove back image"' + (has ? '' : ' hidden') + '>' + icon('trash', 16) + '<span>Remove</span></button>' : '')
      + '</div>'
      + '<p class="uni-field-err" id="uni-f-' + (kind === 'front' ? 'image' : 'back') + '-err" role="alert" hidden></p>'
      + '</div>';
  }
  function editor(){
    var d = document.getElementById('uni-item-dialog');
    if(d) return d;
    d = document.createElement('div'); d.id = 'uni-item-dialog'; d.className = 'sa-dialog uni-dialog uni-item-dialog'; d.hidden = true;
    document.body.appendChild(d);
    d.addEventListener('click', function(e){
      if((e.target === d || e.target.closest('[data-uni-item-close]')) && !(ed && ed.saving)) closeEditor();
      else if(e.target.closest('#uni-f-back-remove') && ed && !ed.saving) clearBack();
    });
    d.addEventListener('submit', function(e){ e.preventDefault(); saveItem(); });
    d.addEventListener('input', function(e){ var f = e.target.closest('[data-field]'); if(f) fieldError(f.getAttribute('data-field'), ''); });
    d.addEventListener('change', function(e){
      if(e.target.id === 'uni-f-image') pickImage(e.target, 'front');
      else if(e.target.id === 'uni-f-back') pickImage(e.target, 'back');
      else if(e.target.id === 'uni-f-category') catPicked(e.target);
    });
    d.addEventListener('click', function(e){ if(e.target.closest('#uni-f-cat-add')) addNewCat(); });
    d.addEventListener('keydown', function(e){ if(e.key === 'Enter' && e.target.id === 'uni-f-cat-name'){ e.preventDefault(); addNewCat(); } });
    return d;
  }
  function closeEditor(){
    var d = document.getElementById('uni-item-dialog');
    if(ed){ ['front', 'back'].forEach(function(k){ if(ed[k].preview) URL.revokeObjectURL(ed[k].preview); }); }
    var back = ed && ed.back; ed = null; closeDialog(d);
    if(back && back.focus && document.contains(back)) back.focus();
  }
  function fieldHtml(key, label, control, hint){
    return '<div class="field-row"><label class="field-label" for="uni-f-' + key + '">' + label + '</label>' + control
      + (hint ? '<p class="uni-field-hint" id="uni-f-' + key + '-hint">' + hint + '</p>' : '')
      + '<p class="uni-field-err" id="uni-f-' + key + '-err" role="alert" hidden></p></div>';
  }
  // The Category select: No category, the managed list in order, the item's own category when it isn't in the list
  // (so it isn't lost), then "+ New category…", which shows an inline name field + Add.
  function catOptionsHtml(selected){
    var list = catList(), sel = String(selected || '').trim(), match = '';
    list.forEach(function(c){ if(!match && sel && sameCat(c, sel)) match = c; });
    if(sel && !match){ list.push(sel); match = sel; }
    return '<option value=""' + (match ? '' : ' selected') + '>No category</option>'
      + list.map(function(c){ return '<option value="' + esc(c) + '"' + (c === match ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('')
      + '<option value="" data-uni-cat-new>＋ New category…</option>';
  }
  function categoryFieldHtml(current){
    return '<select id="uni-f-category" data-field="category" aria-describedby="uni-f-category-hint">' + catOptionsHtml(current) + '</select>'
      + '<div class="uni-cat-new" id="uni-f-cat-new" hidden><input type="text" id="uni-f-cat-name" maxlength="' + MAX_CAT + '" autocomplete="off" placeholder="New category name" aria-label="New category name">'
      + '<button type="button" class="btn-secondary" id="uni-f-cat-add">Add</button></div>';
  }
  function isNewOpt(sel){ var o = sel && sel.options[sel.selectedIndex]; return !!(o && o.hasAttribute('data-uni-cat-new')); }
  function catPicked(sel){
    var row = document.getElementById('uni-f-cat-new'); if(!row || !ed) return;
    fieldError('category', '');
    if(isNewOpt(sel)){ row.hidden = false; var n = document.getElementById('uni-f-cat-name'); if(n){ n.value = ''; n.focus(); } }
    else { row.hidden = true; ed.cat = sel.value; }
  }
  // Adds a name to the managed list (saved to settings). Resolves { name } (the stored spelling) or { error }.
  async function addCategory(name){
    name = String(name || '').trim();
    var list = catList(), err = catNameError(name), existing = list.filter(function(c){ return sameCat(c, name); })[0];
    if(!err && !existing && list.length >= MAX_CATS) err = 'You can have up to ' + MAX_CATS + ' categories.';
    if(err) return { error: err };
    if(existing) return { name: existing };
    var next = list.concat([name]), res = await saveCatList(next), e2 = errText(res);
    if(e2) return { error: 'Couldn’t add the category: ' + e2 };
    cats.list = next; say();
    toast(name + ' added to categories');
    if(window.hqUniforms && typeof hqUniforms.load === 'function') hqUniforms.load().catch(function(){});
    return { name: name };
  }
  // Adds the typed name to the managed list (saved to settings) and selects it.
  async function addNewCat(){
    var sel = document.getElementById('uni-f-category'), input = document.getElementById('uni-f-cat-name'), btn = document.getElementById('uni-f-cat-add');
    if(!sel || !input || !ed || (btn && btn.disabled)) return;
    var mine = ed, name = input.value.trim(), list = catList(), err = catNameError(name);
    var existing = list.filter(function(c){ return sameCat(c, name); })[0];
    if(!err && !existing && list.length >= MAX_CATS) err = 'You can have up to ' + MAX_CATS + ' categories.';
    if(err){ fieldError('category', err); input.focus(); return; }
    if(!existing){
      if(btn) btn.disabled = true;
      var next = list.concat([name]), res = await saveCatList(next), e2 = errText(res);
      if(btn) btn.disabled = false;
      if(ed !== mine) return;
      if(e2){ fieldError('category', 'Couldn’t add the category: ' + e2); input.focus(); return; }
      cats.list = next;
      toast(name + ' added to categories');
      if(window.hqUniforms && typeof hqUniforms.load === 'function') hqUniforms.load().catch(function(){});
    }
    var keep = existing || name;
    sel.innerHTML = catOptionsHtml(keep);
    ed.cat = keep;
    document.getElementById('uni-f-cat-new').hidden = true;
    fieldError('category', '');
    sel.focus();
  }
  function openEditor(it){
    var d = editor();
    ed = { id: it ? it.id : newId(), isNew: !it, saving: false, back: document.activeElement, cat: it ? String(it.category || '').trim() : '',
      front: { old: it ? it.image_path || null : null, blobP: null, preview: null, cleared: false },
      back: { old: it ? it.back_image_path || null : null, blobP: null, preview: null, cleared: false } };
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="uni-item-title">'
      + '<div class="sa-dialog-head"><h5 id="uni-item-title">' + (it ? 'Edit item' : 'Add item') + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-uni-item-close>' + icon('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body uni-item-form" novalidate>'
      +   '<div class="uni-item-form-grid">'
      +     '<div class="uni-item-form-media" role="group" aria-label="Mockup images">'
      +       '<div class="uni-pick-pair">' + pickerHtml('front', it ? thumbUrl(it.image_path) : '') + pickerHtml('back', it ? thumbUrl(it.back_image_path) : '') + '</div>'
      +       '<p class="uni-field-hint" id="uni-f-image-hint">JPG or PNG. Resized to 1200 px on the long side.</p>'
      +     '</div>'
      +     '<div class="uni-item-form-fields">'
      +       fieldHtml('name', 'Name', '<input type="text" id="uni-f-name" data-field="name" maxlength="80" autocomplete="off" value="' + esc(it ? it.name : '') + '">')
      +       fieldHtml('category', 'Category', categoryFieldHtml(it ? it.category : ''), 'Optional. Staff browse the catalog by category.')
      +       fieldHtml('desc', 'Description', '<textarea id="uni-f-desc" data-field="desc" maxlength="300" rows="3" aria-describedby="uni-f-desc-hint">' + esc(it ? it.description || '' : '') + '</textarea>', 'Optional. Up to 300 characters.')
      +       fieldHtml('price', 'Price', '<input type="number" id="uni-f-price" data-field="price" min="0" step="0.01" inputmode="decimal" aria-describedby="uni-f-price-hint" value="' + (it ? esc(Number(it.price).toFixed(2)) : '') + '">', 'Including tax. Sizes without their own price use this.')
      +       fieldHtml('sizes', 'Sizes', '<input type="text" id="uni-f-sizes" data-field="sizes" autocomplete="off" placeholder="S, M, L, XL, 2XL:21" aria-describedby="uni-f-sizes-hint" value="' + esc(it ? sizesText(it.sizes) : '') + '">', 'Separate with commas. Add :price to a size that costs more, like 2XL:21. Leave empty for one size.')
      +     '</div>'
      +   '</div>'
      +   '<p class="uni-err" id="uni-f-err" role="alert" hidden></p>'
      +   '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-uni-item-close>Cancel</button><button type="submit" class="btn-primary" id="uni-f-save">' + (it ? 'Save' : 'Add item') + '</button></div>'
      + '</form></div>';
    openDialog(d);
    setTimeout(function(){ var f = d.querySelector('#uni-f-name'); if(f) f.focus(); }, 40);
  }
  function pickImage(input, kind){
    var f = input.files && input.files[0]; if(!f || !ed) return;
    var key = kind === 'front' ? 'image' : 'back', mine = ed, sd = ed[kind];
    fieldError(key, '');
    if(!/^image\//.test(f.type || '') && !/\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name)){ input.value = ''; sd.blobP = null; syncPicker(kind); fieldError(key, 'Choose an image file.'); return; }
    var p = sd.blobP = shrink(f);
    syncPicker(kind);
    p.then(function(blob){
      if(ed !== mine || sd.blobP !== p) return;   // closed, cleared or picked again meanwhile
      if(sd.preview) URL.revokeObjectURL(sd.preview);
      sd.preview = URL.createObjectURL(blob);
      setPreview(kind, sd.preview);
    }, function(err){ if(ed !== mine || sd.blobP !== p) return; sd.blobP = null; input.value = ''; syncPicker(kind); fieldError(key, err.message); });
  }
  // "Remove" on the back: forget any new pick and, on save, clear back_image_path (the file goes after the save).
  function clearBack(){
    var sd = ed.back, input = document.getElementById('uni-f-back');
    if(sd.preview) URL.revokeObjectURL(sd.preview);
    sd.blobP = null; sd.preview = null; sd.cleared = true;
    if(input) input.value = '';
    fieldError('back', '');
    setPreview('back', '');
    syncPicker('back');
    if(input) input.focus();   // Remove is hidden now; keep focus on the back picker
  }
  function fieldError(key, msg){
    var el = document.getElementById('uni-f-' + key + '-err'), input = document.getElementById('uni-f-' + key);
    if(el){ el.textContent = msg || ''; el.hidden = !msg; }
    if(input && key !== 'image' && key !== 'back'){
      if(msg){ input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-errormessage', 'uni-f-' + key + '-err'); }
      else { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-errormessage'); }
    }
  }
  // Returns the row values, or null after showing an inline error on each bad field.
  function readForm(){
    var get = function(k){ var x = document.getElementById('uni-f-' + k); return x ? x.value : ''; };
    var catSel = document.getElementById('uni-f-category'), catNew = isNewOpt(catSel), catTyped = (get('cat-name') || '').trim();
    var bad = [], name = get('name').trim(), category = catNew ? (ed ? ed.cat : '') : get('category').trim(), desc = get('desc').trim(), priceRaw = get('price').trim(), price = Number(priceRaw), sz = parseSizes(get('sizes'));
    ['name', 'category', 'desc', 'price', 'sizes'].forEach(function(k){ fieldError(k, ''); });
    if(!name){ fieldError('name', 'Enter a name.'); bad.push('name'); }
    else if(name.length > 80){ fieldError('name', 'Keep the name to 80 characters or fewer.'); bad.push('name'); }
    if(catNew && catTyped){ fieldError('category', 'Press Add to create the category, or pick one from the list.'); bad.push('category'); }
    else if(category.length > MAX_CAT){ fieldError('category', 'Keep the category to ' + MAX_CAT + ' characters or fewer.'); bad.push('category'); }
    if(desc.length > 300){ fieldError('desc', 'Keep the description to 300 characters or fewer.'); bad.push('desc'); }
    if(priceRaw === '' || !isFinite(price) || price < 0){ fieldError('price', 'Enter a price of $0.00 or more.'); bad.push('price'); }
    else if(price > MAX_PRICE){ fieldError('price', 'That price is too high.'); bad.push('price'); }
    if(sz.error){ fieldError('sizes', sz.error); bad.push('sizes'); }
    if(bad.length){ var f = document.getElementById('uni-f-' + bad[0]); if(f) f.focus(); return null; }
    return { name: name, category: category, description: desc, price: Math.round(price * 100) / 100, sizes: sz.sizes };
  }
  async function saveItem(){
    if(!ed || ed.saving) return;
    var mine = ed, d = editor(), btn = d.querySelector('#uni-f-save'), errEl = d.querySelector('#uni-f-err');
    errEl.hidden = true;
    var v = readForm(); if(!v) return;
    mine.saving = true;
    btn.disabled = true; btn.classList.add('m-busy');
    d.querySelectorAll('[data-uni-item-close]').forEach(function(b){ b.disabled = true; });
    try{
      await saveCore(mine, v);
      closeEditor();
      toast(mine.isNew ? v.name + ' added' : v.name + ' saved');
      renderPanel();
      refresh();
    }catch(e){
      if(ed === mine){
        errEl.textContent = 'Couldn’t save: ' + (e && e.message || 'Something went wrong'); errEl.hidden = false;
      } else toast('Couldn’t save ' + v.name + ': ' + (e && e.message), 'error');
    }finally{
      mine.saving = false;
      if(ed === mine){
        btn.disabled = false; btn.classList.remove('m-busy');
        d.querySelectorAll('[data-uni-item-close]').forEach(function(b){ b.disabled = false; });
      }
    }
  }
  // Uploads the picked mockups, writes the row and removes files no longer used. Throws on failure (after removing what
  // it uploaded). mine = { id, isNew, front: side, back: side } as in the editor; v = the checked row values.
  // Used by the dialog above and by the React page (hqUniformAdmin.saveItem).
  async function saveCore(mine, v){
    var uploaded = null, uploadedBack = null, fr = mine.front, bk = mine.back;
    try{
      var blob = fr.blobP ? await fr.blobP : null, backBlob = bk.blobP ? await bk.blobP : null;
      if(blob){
        var path = 'items/' + mine.id + '/' + Date.now() + '.jpg';
        uploaded = (await HubDB.upload(BUCKET, path, new File([blob], 'mockup.jpg', { type: 'image/jpeg' }))) || path;
        v.image_path = uploaded;
      }
      if(backBlob){
        var bpath = 'items/' + mine.id + '/back-' + Date.now() + '.jpg';
        uploadedBack = (await HubDB.upload(BUCKET, bpath, new File([backBlob], 'mockup-back.jpg', { type: 'image/jpeg' }))) || bpath;
        v.back_image_path = uploadedBack;
      } else if(bk.cleared && bk.old) v.back_image_path = null;
      var res;
      if(mine.isNew){
        var row = { id: mine.id, name: v.name, category: v.category, description: v.description, price: v.price, sizes: v.sizes, active: true,
          sort: cat.items.reduce(function(m, x){ return Math.max(m, Number(x.sort) || 0); }, 0) + 1 };
        if(uploaded) row.image_path = uploaded;
        if(uploadedBack) row.back_image_path = uploadedBack;
        res = await safe(HubDB.client.from(TABLE).insert(row));
      } else {
        res = await safe(HubDB.client.from(TABLE).update(v).eq('id', mine.id));
      }
      var err = errText(res); if(err) throw new Error(err);
      // The row now points at the new files (or no back); the old ones are no longer used.
      var stale = [];
      if(uploaded && fr.old && fr.old !== uploaded) stale.push(fr.old);
      if((uploadedBack || bk.cleared) && bk.old && bk.old !== uploadedBack) stale.push(bk.old);
      removeFiles(stale);
      // Previews are kept as the thumbnails until signed links replace them.
      if(uploaded && fr.preview){ thumbs[uploaded] = { url: fr.preview, exp: Date.now() + 50 * 60 * 1000 }; fr.preview = null; }
      if(uploadedBack && bk.preview){ thumbs[uploadedBack] = { url: bk.preview, exp: Date.now() + 50 * 60 * 1000 }; bk.preview = null; }
      if(mine.isNew) cat.items.push(Object.assign({ image_path: uploaded, back_image_path: uploadedBack }, row));
      else Object.assign(itemById(mine.id) || {}, v);
      say();
    }catch(e){
      removeFiles([uploaded, uploadedBack]);   // the row doesn't point at them
      throw e;
    }
  }
  // The React item sheet's save. o = { item (null for a new one), name, category, description, price, sizes (text),
  // front: Blob | null, back: Blob | null, clearBack: bool }. Checks the values the same way as the dialog; resolves
  // { errors: { field: message } } when something is wrong, else saves (throws when the save fails) and resolves {}.
  async function saveItemData(o){
    var errors = {}, name = String(o.name || '').trim(), category = String(o.category || '').trim(), desc = String(o.description || '').trim();
    var priceRaw = String(o.price == null ? '' : o.price).trim(), price = Number(priceRaw), sz = parseSizes(o.sizes);
    if(!name) errors.name = 'Enter a name.'; else if(name.length > 80) errors.name = 'Keep the name to 80 characters or fewer.';
    if(category.length > MAX_CAT) errors.category = 'Keep the category to ' + MAX_CAT + ' characters or fewer.';
    if(desc.length > 300) errors.desc = 'Keep the description to 300 characters or fewer.';
    if(priceRaw === '' || !isFinite(price) || price < 0) errors.price = 'Enter a price of $0.00 or more.';
    else if(price > MAX_PRICE) errors.price = 'That price is too high.';
    if(sz.error) errors.sizes = sz.error;
    if(Object.keys(errors).length) return { errors: errors };
    var it = o.item || null;
    var mine = { id: it ? it.id : newId(), isNew: !it,
      front: { old: it ? it.image_path || null : null, blobP: o.front ? Promise.resolve(o.front) : null, preview: o.front ? URL.createObjectURL(o.front) : null, cleared: false },
      back: { old: it ? it.back_image_path || null : null, blobP: o.back ? Promise.resolve(o.back) : null, preview: o.back ? URL.createObjectURL(o.back) : null, cleared: !o.back && !!o.clearBack } };
    try{ await saveCore(mine, { name: name, category: category, description: desc, price: Math.round(price * 100) / 100, sizes: sz.sizes }); }
    catch(e){ ['front', 'back'].forEach(function(k){ if(mine[k].preview) URL.revokeObjectURL(mine[k].preview); }); throw e; }
    refresh();
    return {};
  }

  // ---------- category manager ----------
  // Rows keep the name they had when the dialog opened (orig; null for new rows), so Save can rename items
  // (update category = new where category = old) and clear the deleted ones (category = '').
  var mgr = null;
  function mgrDialog(){
    var d = document.getElementById('uni-cat-dialog');
    if(d) return d;
    d = document.createElement('div'); d.id = 'uni-cat-dialog'; d.className = 'sa-dialog uni-dialog uni-cat-dialog'; d.hidden = true;
    document.body.appendChild(d);
    d.addEventListener('click', function(e){
      if(!mgr) return;
      if((e.target === d || e.target.closest('[data-uni-cat-close]')) && !mgr.saving){ closeMgr(); return; }
      var b = e.target.closest('button'); if(!b || b.disabled || mgr.saving) return;
      var row = b.closest('[data-uni-catm-row]'), i = row ? Number(row.getAttribute('data-uni-catm-row')) : -1;
      if(b.id === 'uni-catm-add'){ mgrAdd(); return; }
      if(b.id === 'uni-catm-save'){ mgrSave(); return; }
      if(i < 0) return;
      var act = b.getAttribute('data-catm');
      if(act === 'up' || act === 'down') mgrMove(i, act === 'up' ? -1 : 1);
      else if(act === 'delete') mgrDelete(i);
    });
    d.addEventListener('keydown', function(e){ if(e.key === 'Enter' && e.target.id === 'uni-catm-new'){ e.preventDefault(); mgrAdd(); } });
    d.addEventListener('input', function(e){
      var row = e.target.closest('[data-uni-catm-row]');
      if(row && mgr){ mgr.rows[Number(row.getAttribute('data-uni-catm-row'))].name = e.target.value; e.target.removeAttribute('aria-invalid'); }
    });
    return d;
  }
  function openCatManager(){
    var d = mgrDialog();
    mgr = { rows: catList().map(function(c){ return { orig: c, name: c }; }), deleted: [], retry: [], saving: false, back: document.activeElement };
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="uni-cat-title">'
      + '<div class="sa-dialog-head"><h5 id="uni-cat-title">Categories</h5><button type="button" class="m-icon-btn" aria-label="Close" data-uni-cat-close>' + icon('x', 22) + '</button></div>'
      + '<div class="sa-dialog-body uni-catm">'
      +   '<p class="uni-field-hint">Staff see the catalog tabs in this order. Renaming a category renames it on its items.</p>'
      +   '<ul class="uni-catm-list" id="uni-catm-list"></ul>'
      +   '<div class="uni-catm-addrow"><input type="text" id="uni-catm-new" maxlength="' + MAX_CAT + '" autocomplete="off" placeholder="New category" aria-label="New category name">'
      +     '<button type="button" class="btn-secondary" id="uni-catm-add">' + icon('plus', 18) + '<span>Add category</span></button></div>'
      +   '<p class="uni-err" id="uni-catm-err" role="alert" hidden></p>'
      +   '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-uni-cat-close>Cancel</button><button type="button" class="btn-primary" id="uni-catm-save">Save</button></div>'
      + '</div></div>';
    mgrList();
    openDialog(d);
    setTimeout(function(){ var f = d.querySelector('.uni-catm-name') || d.querySelector('#uni-catm-new'); if(f) f.focus(); }, 40);
  }
  function closeMgr(){
    var d = document.getElementById('uni-cat-dialog'), back = mgr && mgr.back;
    mgr = null; closeDialog(d);
    if(back && back.focus && document.contains(back)) back.focus();
  }
  function mgrList(focusSel){
    var ul = document.getElementById('uni-catm-list'); if(!ul || !mgr) return;
    var n = mgr.rows.length;
    ul.innerHTML = n ? mgr.rows.map(function(r, i){
      var label = esc(r.name.trim() || 'category');
      return '<li class="uni-catm-row" data-uni-catm-row="' + i + '">'
        + '<input type="text" class="uni-catm-name" maxlength="' + MAX_CAT + '" autocomplete="off" aria-label="Category ' + (i + 1) + ' name" value="' + esc(r.name) + '"' + (r.bad ? ' aria-invalid="true"' : '') + '>'
        + '<div class="uni-admin-move">'
        +   '<button type="button" class="m-icon-btn uni-admin-arrow is-up" data-catm="up" aria-label="Move ' + label + ' up"' + (i === 0 ? ' disabled' : '') + '>' + icon('chevron-right', 18) + '</button>'
        +   '<button type="button" class="m-icon-btn uni-admin-arrow is-down" data-catm="down" aria-label="Move ' + label + ' down"' + (i === n - 1 ? ' disabled' : '') + '>' + icon('chevron-right', 18) + '</button>'
        + '</div>'
        + '<button type="button" class="m-icon-btn uni-catm-del" data-catm="delete" aria-label="Delete ' + label + '">' + icon('trash', 18) + '</button>'
        + '</li>';
    }).join('') : '<li class="uni-catm-empty">No categories yet.</li>';
    if(focusSel){ var f = ul.querySelector(focusSel); if(f) f.focus(); }
  }
  function mgrError(msg){ var el = document.getElementById('uni-catm-err'); if(el){ el.textContent = msg || ''; el.hidden = !msg; } }
  function mgrMove(i, dir){
    var j = i + dir, r = mgr.rows; if(j < 0 || j >= r.length) return;
    var t = r[i]; r[i] = r[j]; r[j] = t;
    var sel = '[data-uni-catm-row="' + j + '"] [data-catm="' + (dir < 0 ? 'up' : 'down') + '"]';
    mgrList(sel);
    var f = document.querySelector('#uni-catm-list ' + sel);
    if(!f || f.disabled){ f = document.querySelector('#uni-catm-list [data-uni-catm-row="' + j + '"] .uni-catm-name'); if(f) f.focus(); }
  }
  async function mgrDelete(i){
    var r = mgr.rows[i], mine = mgr; if(!r) return;
    if(r.orig){
      var ok = await confirmAsk({ title: 'Delete category', message: 'Delete ' + r.orig + '? Its items move to No category.', ok: 'Delete', danger: true });
      if(!ok || mgr !== mine) return;
      mine.deleted.push(r.orig);
    }
    mine.rows.splice(mine.rows.indexOf(r), 1);
    mgrError('');
    mgrList();
    var d = document.getElementById('uni-cat-dialog'), f = d && (d.querySelector('[data-uni-catm-row="' + Math.min(i, mine.rows.length - 1) + '"] .uni-catm-name') || d.querySelector('#uni-catm-new'));
    if(f) f.focus();
  }
  function mgrAdd(){
    var input = document.getElementById('uni-catm-new'); if(!input || !mgr) return;
    var name = input.value.trim(), err = catNameError(name);
    if(!err && mgr.rows.some(function(r){ return sameCat(r.name, name); })) err = name + ' is already in the list.';
    if(!err && mgr.rows.length >= MAX_CATS) err = 'You can have up to ' + MAX_CATS + ' categories.';
    if(err){ mgrError(err); input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    input.removeAttribute('aria-invalid');
    mgr.rows.push({ orig: null, name: name });
    input.value = '';
    mgrError('');
    mgrList();
    input.focus();
  }
  async function mgrSave(){
    if(!mgr || mgr.saving) return;
    var m = mgr, seen = {}, errs = [];
    m.rows.forEach(function(r){
      var name = r.name.trim(), e = catNameError(name);
      if(!e && seen[name.toLowerCase()]) e = name + ' is in the list twice.';
      r.bad = !!e; if(e) errs.push(e);
      seen[name.toLowerCase()] = true;
    });
    if(errs.length){ mgrList('.uni-catm-name[aria-invalid="true"]'); mgrError(errs[0]); return; }
    var names = m.rows.map(function(r){ return r.name.trim(); });
    var ops = catOps(m);
    var d = document.getElementById('uni-cat-dialog'), btn = d.querySelector('#uni-catm-save');
    m.saving = true; btn.disabled = true; btn.classList.add('m-busy'); mgrError('');
    d.querySelectorAll('[data-uni-cat-close]').forEach(function(b){ b.disabled = true; });
    var out = await saveCatsCore(m, names, ops), err = out.err, failed = out.failed;
    m.saving = false;
    if(mgr === m){
      btn.disabled = false; btn.classList.remove('m-busy');
      d.querySelectorAll('[data-uni-cat-close]').forEach(function(b){ b.disabled = false; });
    }
    if(!err) refresh();
    if(err){ if(mgr === m) mgrError('Couldn’t save the categories: ' + err); return; }
    if(failed.length){ if(mgr === m) mgrError('The list is saved, but some items weren’t updated: ' + failed[0].msg + ' Press Save to try again.'); return; }
    toast('Categories saved');
    if(mgr === m) closeMgr();
  }
  // Renames and deletions as item updates, earlier failures first. A rename onto a name another rename/delete is moving
  // away from would merge them: those move through a temporary name first.
  function catOps(m){
    var ops = m.retry.slice();
    m.rows.forEach(function(r){ if(r.orig && r.orig !== r.name.trim()) ops.push({ from: r.orig, to: r.name.trim() }); });
    m.deleted.forEach(function(c){ ops.push({ from: c, to: '' }); });
    var froms = ops.map(function(o){ return o.from; }), staged = [], finals = [];
    ops.forEach(function(o, k){
      if(o.to && froms.indexOf(o.to) >= 0){ var tmp = '\u2060' + o.to.slice(0, MAX_CAT - 8) + '~' + k; staged.push({ from: o.from, to: tmp }); finals.push({ from: tmp, to: o.to }); }
      else staged.push(o);
    });
    return staged.concat(finals);
  }
  // Saves the list, then updates the items. m = { rows: [{ orig, name }], deleted: [names], retry: [ops] }; on return
  // the rows start from their new names and m.retry holds only the item updates that failed. -> { err, failed }
  async function saveCatsCore(m, names, ops){
    var res = await saveCatList(names), err = errText(res), failed = [];
    if(!err){
      cats.list = names;
      // The list is saved: rows now start from their new names; only failed item updates are kept for a retry.
      m.rows.forEach(function(r){ r.orig = r.name.trim(); }); m.deleted = [];
      for(var k = 0; k < ops.length; k++){
        var o = ops[k], r2 = await safe(HubDB.client.from(TABLE).update({ category: o.to }).eq('category', o.from)), e2 = errText(r2);
        if(e2) failed.push({ op: o, msg: e2 });
      }
      m.retry = failed.map(function(f){ return f.op; });
      say();
    }
    return { err: err, failed: failed };
  }
  // The React categories sheet's save. m as above (the sheet keeps it between tries). Resolves { error } or
  // { failed: message } (the list saved, some items not: Save again retries them) or {} when all is done.
  async function saveCategories(m){
    var seen = {}, errs = [];
    m.rows.forEach(function(r){
      var name = String(r.name || '').trim(), e = catNameError(name);
      if(!e && seen[name.toLowerCase()]) e = name + ' is in the list twice.';
      r.bad = !!e; if(e) errs.push(e);
      seen[name.toLowerCase()] = true;
    });
    if(errs.length) return { error: errs[0] };
    var names = m.rows.map(function(r){ return r.name.trim(); });
    var out = await saveCatsCore(m, names, catOps(m));
    if(!out.err) refresh();
    if(out.err) return { error: 'Couldn’t save the categories: ' + out.err };
    if(out.failed.length) return { failed: 'The list is saved, but some items weren’t updated: ' + out.failed[0].msg + ' Press Save to try again.' };
    toast('Categories saved');
    return {};
  }

  // ---------- events ----------
  var bound = false;
  function bind(r){
    if(bound) return; bound = true;
    r.addEventListener('click', function(e){
      var t = e.target.closest('button'); if(!t || !r.contains(t) || t.disabled) return;
      if(t.hasAttribute('data-uni-tab')){ selectTab(t.getAttribute('data-uni-tab')); return; }
      if(t.hasAttribute('data-uni-admin-add')){ openEditor(null); return; }
      if(t.hasAttribute('data-uni-admin-cats')){ openCatManager(); return; }
      if(t.hasAttribute('data-uni-admin-retry')){ loadItems(); return; }
      var row = t.closest('[data-uni-admin-item]'), it = row && itemById(row.getAttribute('data-uni-admin-item')), act = t.getAttribute('data-act');
      if(!it || !act || cat.busy[it.id]) return;
      if(act === 'edit') openEditor(it);
      else if(act === 'hide') setActive(it, it.active === false);
      else if(act === 'up') move(it, -1);
      else if(act === 'down') move(it, 1);
      else if(act === 'delete') removeItem(it);
    });
    // Arrow keys move between tabs (WAI-ARIA tabs pattern).
    r.addEventListener('keydown', function(e){
      var t = e.target.closest('[data-uni-tab]'); if(!t) return;
      var i = TABS.map(function(x){ return x.id; }).indexOf(t.getAttribute('data-uni-tab')), n = TABS.length, j = -1;
      if(e.key === 'ArrowRight') j = (i + 1) % n; else if(e.key === 'ArrowLeft') j = (i - 1 + n) % n; else if(e.key === 'Home') j = 0; else if(e.key === 'End') j = n - 1;
      if(j < 0) return;
      e.preventDefault(); selectTab(TABS[j].id, true);
    });
    document.addEventListener('keydown', function(e){
      if(e.key !== 'Escape') return;
      var c = document.getElementById('uni-admin-confirm');
      if(c && !c.hidden){ var x = c.querySelector('[data-uni-confirm-cancel]'); if(x) x.click(); return; }
      var m = document.getElementById('uni-cat-dialog');
      if(m && !m.hidden && mgr && !mgr.saving){ closeMgr(); return; }
      var d = document.getElementById('uni-item-dialog');
      if(d && !d.hidden && !(ed && ed.saving)) closeEditor();
    });
  }

  // The staff view tells us when it (re)loads: mount for admins, clear for everyone else, refresh the catalog.
  function onStaffChange(){
    if(reactOn()){ if(isAdmin() && cat.loaded) loadItems(); say(); return; }
    var r = root(); if(!r) return;
    if(!isAdmin()){ if(r.innerHTML) r.innerHTML = ''; mountedFor = null; return; }
    if(mountedFor !== (window.authUser.uid || 'admin') || !r.querySelector('.uni-admin')) render();
    else if(current === 'catalog') loadItems();
  }
  var hook = setInterval(function(){
    if(!window.hqUniforms || typeof hqUniforms.onChange !== 'function') return;
    clearInterval(hook);
    hqUniforms.onChange(onStaffChange);
    if(hqUniforms.state && hqUniforms.state.loaded) onStaffChange();
  }, 50);

  window.hqUniformAdmin = {
    render: render,
    get tab(){ return current; },
    set tab(id){ selectTab(id); },
    tabs: TABS,
    registerTab: registerTab,
    confirm: confirmAsk,
    openCategories: openCatManager,
    // The staff catalog's empty state: jump to Catalog and start a new item.
    addItem: function(){ selectTab('catalog'); openEditor(null); },
    get categories(){ return catList(); },
    reloadCatalog: loadItems,
    parseSizes: parseSizes,
    // For the React page (src/uniforms): data and saves only, no drawing.
    isAdmin: isAdmin,
    catalog: function(){ return { items: cat.items, loaded: cat.loaded && cat.uid === (window.authUser && window.authUser.uid), err: cat.err, busy: Object.assign({}, cat.busy) }; },
    loadCatalog: function(){ var u = window.authUser && window.authUser.uid; if(cat.uid !== u){ cat.uid = u; cat.items = []; cat.loaded = false; } return loadItems(); },
    thumb: thumbUrl, sign: signed,
    sizesText: sizesText, sizesSummary: sizesSummary,
    shrink: shrink, saveItem: saveItemData,
    setActive: function(id, active){ var it = itemById(id); return it ? setActive(it, active) : Promise.resolve(); },
    move: function(id, dir){ var it = itemById(id); return it ? move(it, dir) : Promise.resolve(); },
    remove: function(id){ var it = itemById(id); return it ? removeItem(it) : Promise.resolve(); },
    addCategory: addCategory, saveCategories: saveCategories, catNameError: catNameError,
    MAX_CAT: MAX_CAT, MAX_CATS: MAX_CATS
  };
})();
