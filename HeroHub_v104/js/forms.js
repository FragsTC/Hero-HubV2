// Hero HQ Forms (#forms): a tech fills in a form with the customer's details (the first form is a Damage waiver),
// hands the phone to the customer, and the customer reads it and signs on the screen.
//
// Owner decisions: the customer gets no copy (no email, no share); signed forms are kept in Hero HQ only. Customers
// and jobs live in the CRM (ServiceMinder), so a form holds only what the tech types on it.
//
// Data (migration 20261205020000_hub_forms.sql):
//   hub_form_templates   { title, intro, clause, fields: { phone, email, notes, photos }, version, archived, previous }
//                        Staff read; managers edit. Editing bumps the version; signed forms keep their own copy.
//   hub_form_submissions one signed form: a snapshot of the wording, the field values, printed name, signature (PNG
//                        data URL), photos (paths in the private hub-form-files bucket), who collected it and when.
//                        Added with HubDB.insert (the rules allow adding, never changing); a manager may only void it.
//                        Staff read the forms they collected; managers and admins read all.
// Offline: HubDB.insert and the photo uploads go through js/outbox.js, so a form signed with no signal waits on the
// phone and sends itself later. The form list is cached on the phone so a form can be opened with no signal.
//
// Screens: home (forms to fill + signed forms), fill, customer view (full screen, no app chrome), signed form detail,
// manage forms (managers). The customer view is an overlay on top of the whole app.
(function(){
  'use strict';
  var TPL = 'hub_form_templates', SUB = 'hub_form_submissions', BUCKET = 'hub-form-files';
  var CACHE_KEY = 'hh-form-templates-v1';
  var SIG_MAX = 60000;   // the signature data URL is kept under ~60 KB
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  function toast(msg, kind){ if(typeof window.hhToast === 'function') window.hhToast(msg, kind); }
  function me(){ return window.authUser || window.currentUser || null; }
  function myId(){ var u = me(); return (u && (u.uid || u.user_id)) || ''; }
  function myName(){ var u = me(); return (u && u.username) || ''; }
  function isMgr(){ var r = String((me() || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function root(){ return document.getElementById('forms-root'); }
  function db(){ return window.HubDB; }

  // The starting Damage waiver, the same as the seed in the migration. Used only when the database has no forms yet
  // (or none can be read and none were saved on this phone). Starting wording: have an attorney review it.
  var DEFAULT_WAIVER = {
    id: 'damage-waiver', title: 'Damage waiver', version: 1, archived: false, builtin: true,
    intro: 'Please read this before we start. It explains how we handle conditions that were already there before our visit.',
    clause: [
      'You are asking Window Hero to clean the windows, screens, gutters and/or exterior surfaces at the service address above, as described by your technician. You confirm that you own the property or are allowed to approve this work.',
      'Some homes and buildings have conditions that make normal cleaning riskier. These include old, brittle or failing window seals; fogged or cloudy glass between panes; loose, bent or torn screens; sashes that are painted shut, stuck or broken; worn or cracked caulking; oxidized, chalky or fragile siding, paint or trim; loose shingles, gutters or downspouts; and delicate plants, decorations or outdoor items near where we work.',
      'Please tell your technician about any problems you already know of before we start. Your technician has noted above any existing damage or concerns they found, including any photos taken before work began.',
      'Window Hero will do the work with reasonable care. When it does, Window Hero is not responsible for damage that comes from a condition that was already there, such as a seal that fails, a screen that tears, a sash that breaks when it is opened, or paint or siding that lifts while it is washed. This includes any damage noted or photographed above.',
      'Window Hero remains responsible for damage caused by its own negligence. Nothing in this form takes away any right you have that the law does not allow to be waived.',
      'By signing, you confirm that you have read this form, have had the chance to ask questions, and agree to it.'
    ].join('\n\n'),
    fields: { phone: true, email: true, notes: true, photos: true }
  };
  function agreeText(hasPhotos){ return hasPhotos ? 'I have read this and agree the items shown were damaged before work began.' : 'I have read and agree to this form.'; }
  var FIELD_LABELS = { phone: 'Phone', email: 'Email', notes: 'Notes about existing damage', photos: 'Photos of existing damage' };

  var state = {
    view: 'home', templates: null, subs: null, err: '', q: '', from: '', to: '',
    tpl: null, draft: null, detail: null, detailErr: '', editing: null, busy: false, loaded: false
  };
  window.hqForms = { state: state };
  // The React page (src/forms, html.hq-rforms) draws this page, the customer view and every dialog; this file keeps the
  // data and the saves (window.hqForms below) and says hq:forms-changed whenever there is something new to draw.
  // ?forms=old turns the React page off on this device and this file draws again.
  function reactOn(){ return document.documentElement.classList.contains('hq-rforms') && !!window.hqFormsUI; }
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:forms-changed')); }catch(e){} }

  // ---------- helpers ----------
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function localDay(iso){ var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmtDate(ymd){ if(!ymd) return ''; var p = String(ymd).split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); return isNaN(d) ? ymd : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
  function fmtWhen(iso){ var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function paras(text){ return String(text || '').split(/\n\s*\n/).map(function(p){ return p.trim(); }).filter(Boolean); }
  function parasHtml(text){ return paras(text).map(function(p){ return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); }
  function first(name){ return String(name || '').trim().split(/\s+/)[0] || ''; }
  function device(){ var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches; return coarse || window.innerWidth < 760 ? 'phone' : 'desktop'; }
  function fieldsOf(t){ var f = (t && t.fields) || {}; return { phone: f.phone !== false, email: f.email !== false, notes: f.notes !== false, photos: f.photos !== false }; }
  function errText(e){ var m = (e && e.message) || String(e || ''); if(/row-level security|permission|42501/i.test(m)) return 'You don’t have permission to do that.'; return m || 'Something went wrong.'; }

  // ---------- loading ----------
  function readCache(){ try{ return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); }catch(e){ return null; } }
  function writeCache(list){ try{ localStorage.setItem(CACHE_KEY, JSON.stringify(list)); }catch(e){} }
  async function loadTemplates(){
    var list = null;
    try{
      var map = await db().getMap(TPL);
      list = Object.keys(map).map(function(k){ var t = map[k]; delete t.createdBy; return t; });
      if(list.length) writeCache(list);
    }catch(e){
      list = readCache();
      if(!list) state.err = errText(e);
    }
    if(!list || !list.length) list = readCache() || [Object.assign({}, DEFAULT_WAIVER)];
    list.sort(function(a, b){ return (a.id === 'damage-waiver' ? -1 : 0) - (b.id === 'damage-waiver' ? -1 : 0) || String(a.title || '').localeCompare(String(b.title || '')); });
    state.templates = list;
    if(reactOn()) say();
  }
  // The list reads only what the list shows (not the signatures), newest first.
  var LIST_COLS = 'id, created_at, created_by, created_by_name, templateTitle:data->>templateTitle, customerName:data->fields->>customerName, address:data->fields->>address, signedAt:data->>signedAt, status:data->>status, collectedBy:data->>collectedBy, collectedById:data->>collectedById, photos:data->photos';
  async function loadSubs(){
    var rows = [];
    try{
      var res = await db().client.from(SUB).select(LIST_COLS).order('created_at', { ascending: false }).limit(1000);
      if(res.error) throw res.error;
      rows = (res.data || []).map(function(r){ return { id: r.id, templateTitle: r.templateTitle, customerName: r.customerName, address: r.address, signedAt: r.signedAt || r.created_at, status: r.status || 'signed', collectedBy: r.collectedBy || r.created_by_name, collectedById: r.collectedById || r.created_by, photoCount: Array.isArray(r.photos) ? r.photos.length : 0 }; });
      state.subsErr = '';
    }catch(e){ state.subsErr = (window.HQOutbox && window.HQOutbox.isNetworkError(e)) ? 'No signal. Signed forms will show when you’re back online.' : errText(e); }
    // Forms signed on this phone that are still waiting for signal.
    queued().forEach(function(r){ if(!rows.some(function(x){ return x.id === r.id; })) rows.unshift({ id: r.id, templateTitle: r.templateTitle, customerName: (r.fields || {}).customerName, address: (r.fields || {}).address, signedAt: r.signedAt, status: 'signed', collectedBy: r.collectedBy, collectedById: r.collectedById, photoCount: (r.photos || []).length, waiting: true }); });
    if(!isMgr()){ var uid = myId(); rows = rows.filter(function(r){ return !r.collectedById || r.collectedById === uid; }); }
    rows.sort(function(a, b){ return String(b.signedAt || '').localeCompare(String(a.signedAt || '')); });
    state.subs = rows;
    if(reactOn()) say();
  }
  function queued(){
    if(!window.HQOutbox) return [];
    return window.HQOutbox.items().filter(function(i){ return i.kind === 'insert' && i.table === SUB; }).map(function(i){ return Object.assign({}, i.record, { id: i.id }); });
  }
  async function loadAll(){
    state.err = '';
    await Promise.all([loadTemplates(), loadSubs()]);
    state.loaded = true;
    // Never redraw a form someone is typing into.
    if(state.view === 'home' || state.view === 'manage') render();
  }

  // ---------- rendering ----------
  function render(){
    if(reactOn()){ say(); return; }
    var el = root(); if(!el) return;
    var v = state.view;
    if(v !== 'home' && window.hhFab) window.hhFab('forms', null);
    if(v === 'fill') return renderFill(el);
    if(v === 'detail') return renderDetail(el);
    if(v === 'manage') return renderManage(el);
    if(v === 'edit') return renderEdit(el);
    renderHome(el);
  }
  function back(label, fn){ return '<button type="button" class="fx-link fm-back" onclick="' + fn + '">' + icon('chevron-left', 16) + '<span>' + esc(label) + '</span></button>'; }

  function renderHome(el){
    if(!state.loaded){ el.innerHTML = '<div class="fm-head"><div><h2 class="fx-h2">Forms</h2></div></div><div class="fm-cards" aria-busy="true"><div class="fx-card fm-card is-skel"></div><div class="fx-card fm-card is-skel"></div></div>'; return; }
    var mgr = isMgr();
    var live = (state.templates || []).filter(function(t){ return !t.archived; });
    var head = '<div class="fm-head"><div><h2 class="fx-h2">Forms</h2><p class="fx-help">Fill in the customer’s details, then hand them the phone to read and sign.</p></div>' +
      (mgr ? '<button type="button" class="fx-btn" onclick="hqForms.manage()">' + icon('settings', 18) + '<span>Manage forms</span></button>' : '') + '</div>';
    var cards = live.length ? '<div class="fm-cards">' + live.map(function(t){
      return '<button type="button" class="fx-card fm-card" onclick="hqForms.fill(\'' + esc(t.id) + '\')">' +
        '<span class="fm-card-ic">' + icon(t.id === 'damage-waiver' ? 'shield-check' : 'document', 24) + '</span>' +
        '<span class="fm-card-t"><strong>' + esc(t.title || 'Untitled form') + '</strong><span>' + esc(t.intro || 'Customer details and a signature.') + '</span></span>' +
        '<span class="fm-card-go">' + icon('pen-new', 18) + '<span>Fill in</span></span></button>';
    }).join('') + '</div>' : (window.hqEmpty ? window.hqEmpty({ icon: 'document', title: 'No forms yet', text: mgr ? 'Add a form in Manage forms.' : 'A manager hasn’t added any forms yet.', card: true, compact: true }) : '');

    // Phones and small tablets (css/pgx-gear.css): the blue hero card (js/page-hero.js) carries the first form with
    // Fill in, and quick date chips sit over the signed list. Laptops keep the cards and date fields as they were.
    var hero = heroHtml(live), wk = weekStart(), mo = today().slice(0, 8) + '01', rng = !state.from && !state.to ? 'all' : state.from === wk && !state.to ? 'week' : state.from === mo && !state.to ? 'month' : '';
    var chips = '<div class="gx-fm-chips gx-only" role="group" aria-label="Signed when">' + [['week', 'This week', wk], ['month', 'This month', mo], ['all', 'All', '']].map(function(c){
      return '<button type="button" class="' + (rng === c[0] ? 'on' : '') + '" aria-pressed="' + (rng === c[0]) + '" onclick="hqForms.range(\'' + c[2] + '\')">' + c[1] + '</button>'; }).join('') + '</div>';
    var rows = filtered();
    var tools = mgr ? '<div class="fm-tools' + (state.find || state.q ? ' gx-find' : '') + '">' +
        '<label class="fx-search fm-q">' + icon('search', 18) + '<input type="search" class="fx-input" id="fm-q" placeholder="Search customer or address" aria-label="Search signed forms by customer or address" value="' + esc(state.q) + '"></label>' +
        '<label class="fm-date"><span>From</span><input type="date" class="fx-input" id="fm-from" value="' + esc(state.from) + '" aria-label="Signed from"></label>' +
        '<label class="fm-date"><span>To</span><input type="date" class="fx-input" id="fm-to" value="' + esc(state.to) + '" aria-label="Signed to"></label>' +
        ((state.q || state.from || state.to) ? '<button type="button" class="fx-btn ghost sm" onclick="hqForms.clearFilter()">Clear</button>' : '') +
      '</div>' : '';
    var list;
    if(state.subsErr && !(state.subs || []).length) list = '<div class="fx-banner info fm-msg">' + icon('info', 20) + '<div><strong>Couldn’t load signed forms</strong><span>' + esc(state.subsErr) + '</span></div></div>';
    else if(!rows.length) list = (state.q || state.from || state.to) ? '<div class="pc-s fm-none">No signed forms match. Try another search or dates.</div>' : '';
    // Soft rows (css/pp-cards.css): customer, where and when; Waiting to send and Void as coloured words. The whole row
    // opens the form. Phones also draw the customer's signature at the right.
    else list = '<ul class="fm-list pc-rows">' + rows.map(function(r){
      var st = r.waiting ? '<em class="is-y">Waiting to send</em>, ' : r.status === 'void' ? '<em>Void</em>, ' : '';
      var ph = r.photoCount ? ', <span class="fm-row-ph">' + r.photoCount + (r.photoCount === 1 ? ' photo' : ' photos') + '</span>' : '';
      return '<li><button type="button" class="fm-row pc-r' + (r.status === 'void' ? ' is-void' : '') + '" onclick="hqForms.open(\'' + esc(r.id) + '\')">' +
        '<span class="pc-ic" aria-hidden="true">' + icon('pen-new', 20) + '</span>' +
        '<span class="pc-t fm-row-main"><b>' + esc(r.customerName || 'Customer') + '</b><span>' + st + esc([shortDay(r.signedAt), r.address].filter(Boolean).join(', ')) + ph + '</span></span>' +
        '<span class="gx-sig gx-only" data-sig="' + esc(r.id) + '" aria-hidden="true">' + sigImg(r) + '</span>' +
        icon('chevron-right', 16) + '</button></li>';
    }).join('') + '</ul>';
    // The card's headline: how many are signed in the list as filtered, with a dot legend of the rest.
    var nSigned = rows.filter(function(r){ return !r.waiting && r.status !== 'void'; }).length, nWait = rows.filter(function(r){ return r.waiting; }).length, nVoid = rows.filter(function(r){ return !r.waiting && r.status === 'void'; }).length;
    var filt = state.q || state.from || state.to;
    var hd = state.subsErr && !(state.subs || []).length ? '' : rows.length ? '<div class="pc-h">' + (nWait || nVoid ? rows.length + ' <small>' + (rows.length === 1 ? 'form' : 'forms') : nSigned + ' <small>signed') + (filt ? ', filtered' : '') + '</small></div>' +
        ((nWait || nVoid) ? '<div class="pc-lg"><span><i class="pc-d is-g"></i>' + nSigned + ' signed</span>' + (nWait ? '<span><i class="pc-d is-y"></i>' + nWait + ' waiting to send</span>' : '') + (nVoid ? '<span><i class="pc-d is-r"></i>' + nVoid + ' void</span>' : '') + '</div>' : '')
      : filt ? '<div class="pc-h">No matches</div>' : '<div class="pc-h">' + (mgr ? 'No signed forms yet' : 'None collected yet') + '</div><div class="pc-s">When a customer signs, the form shows up here.</div>';
    el.innerHTML = hero + head + (state.err ? '<div class="fx-banner warn fm-msg">' + icon('alert-triangle', 20) + '<div><strong>Couldn’t load the forms</strong><span>' + esc(state.err) + '</span></div></div>' : '') +
      '<div class="fm-start' + (live.length === 1 ? ' gx-one' : '') + '"><h3 class="fm-sec">' + (live.length > 1 ? '<span class="gx-only">More forms</span><span class="gx-no">Start a form</span>' : 'Start a form') + '</h3>' + cards + '</div>' + chips +
      '<section class="fx-card fm-signed pc pc-g" aria-label="' + (mgr ? 'Signed forms' : 'Forms you collected') + '"><div class="pc-top fm-signed-h"><h3 class="pc-l">' + (mgr ? 'Signed forms' : 'Forms you collected') + '</h3></div>' + hd + tools + list + '</section>' +
      (mgr ? '<div class="gx-fm-more gx-only"><button type="button" class="gx-morebtn" onclick="hqForms.find()">' + icon('search', 18) + '<span>Search</span></button><button type="button" class="gx-morebtn" onclick="hqForms.manage()">' + icon('settings', 18) + '<span>Manage forms</span></button></div>' : '');
    fabSet(live);
    loadSigs(rows);
    var q = document.getElementById('fm-q');
    if(q) q.oninput = function(){ state.q = q.value; var pos = q.selectionStart; renderHome(el); var n = document.getElementById('fm-q'); if(n){ n.focus(); try{ n.setSelectionRange(pos, pos); }catch(e){} } };
    ['from', 'to'].forEach(function(k){ var i = document.getElementById('fm-' + k); if(i) i.onchange = function(){ state[k] = i.value; renderHome(el); }; });
  }
  function shortDay(iso){ var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  // Phones: each signed row shows the customer's signature. The list query leaves signatures out (they are up to
  // 60 KB each), so the first dozen rows on screen fetch theirs afterwards; a row without one just shows no image.
  var SIGS = {}, SIG_ROWS = 12;
  function sigImg(r){ var u = r.waiting ? (queued().filter(function(q){ return q.id === r.id; })[0] || {}).signature : SIGS[r.id]; return u ? sigInk(u) : ''; }
  // The signature drawn in Hero HQ blue: the saved PNG is the mask, so it reads in light and dark.
  function sigInk(u){ if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(String(u))) return ''; var url = 'url(&quot;' + esc(u) + '&quot;)'; return '<i style="-webkit-mask-image:' + url + ';mask-image:' + url + '"></i>'; }
  async function loadSigs(rows){
    if(!window.hqHero || !window.hqHero.phone() || !db()) return;
    var ids = rows.filter(function(r){ return !r.waiting && !(r.id in SIGS); }).slice(0, SIG_ROWS).map(function(r){ return r.id; });
    if(!ids.length) return;
    ids.forEach(function(id){ SIGS[id] = ''; });
    try{
      var q = db().client.from(SUB).select('id, sig:data->>signature');
      if(typeof q.in === 'function'){
        var res = await q.in('id', ids); if(res.error) throw res.error;
        (res.data || []).forEach(function(r){ SIGS[r.id] = r.sig || ''; });
      } else {
        await Promise.all(ids.map(function(id){ return db().get(SUB, id).then(function(r){ SIGS[id] = (r && r.signature) || ''; }); }));
      }
    }catch(e){ ids.forEach(function(id){ if(!SIGS[id]) delete SIGS[id]; }); return; }
    if(reactOn()){ say(); return; }
    var box = root(); if(!box) return;
    ids.forEach(function(id){ var u = SIGS[id], el = box.querySelector('.gx-sig[data-sig="' + id + '"]'); if(u && el && !el.firstChild){ el.innerHTML = sigInk(u); el.classList.add('gx-drawn'); } });
  }
  // Phones: "Start a form" floats over the home view (js/m3.js); one form opens straight to filling it in.
  function fabSet(live){
    if(!window.hhFab) return;
    window.hhFab('forms', live.length ? { label: 'Start a form', icon: 'plus', show: function(){ return state.view === 'home'; }, run: function(){
      if(live.length === 1) return window.hqForms.fill(live[0].id);
      var s = root() && root().querySelector('.fm-start'); if(s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } } : null);
  }
  function weekStart(){ var d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // A short line for the hero: the waiver's own, else the intro's first sentence (CSS clamps it to two lines).
  function shortIntro(t){ if(t.id === 'damage-waiver') return 'For damage that was there before we arrived.'; var m = /^[^.!?]*[.!?]?/.exec(String(t.intro || '').trim()); return (m && m[0]) || 'Customer details and a signature.'; }
  function heroHtml(live){
    if(!window.hqHero) return '';
    var t = live[0];
    var body = t ? '<div class="gx-ftpl"><span class="gx-ftpl-ic" aria-hidden="true">' + icon(t.id === 'damage-waiver' ? 'shield-check' : 'document', 22) + '</span><span class="gx-ftpl-t"><b>' + esc(t.title || 'Untitled form') + '</b><small>' + esc(shortIntro(t)) + '</small></span>' +
        '<button type="button" class="gx-fill" onclick="hqForms.fill(\'' + esc(t.id) + '\')">Fill In</button></div>'
      : '<div class="pgh-sub" style="margin-top:18px">' + (isMgr() ? 'No forms yet. Add one in Manage forms.' : 'A manager hasn’t added any forms yet.') + '</div>';
    return window.hqHero({ icon: 'pen-new', title: 'Forms', sub: 'Customer signs', body: body + heroWeek(), cls: 'gx-hero fmh', aside: heroAside() });
  }
  // The signed forms the header counts: the ones the viewer's own list shows (state.subs is already cut to a tech's
  // own forms), not voided, newest first. Search and date filters on the list don't change it.
  function heroSigned(){ return (state.subs || []).filter(function(r){ return r.status !== 'void'; }); }
  function inThisWeek(r){ var d = localDay(r.signedAt); return !!d && d >= weekStart(); }
  // "today 2:40 PM", "Wed" for this week, "Nov 20" before that.
  function heroWhen(iso){
    var d = new Date(iso); if(isNaN(d)) return '';
    if(localDay(iso) === today()) return 'today ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return Date.now() - d.getTime() < 6 * 864e5 ? d.toLocaleDateString([], { weekday: 'short' }) : shortDay(iso);
  }
  function heroWeek(){
    if(state.subsErr && !(state.subs || []).length) return '';
    var all = heroSigned(), n = all.filter(inThisWeek).length, last = all[0];
    if(n) return '<div class="pgh-big fmh-big">' + n + '<u>signed this week</u></div>' +
      '<div class="pgh-sub fmh-sub">Last one ' + esc(heroWhen(last.signedAt)) + (isMgr() && last.collectedBy ? ', by ' + esc(first(last.collectedBy)) : '') + '</div>';
    return '<div class="fmh-zero">A quiet week</div><div class="pgh-sub fmh-sub">No forms signed yet this week.' +
      (last ? ' The last was ' + esc(shortDay(last.signedAt)) + '.' : '') + '</div>';
  }
  // Duo (css/page-hero.css): beside the hero on the inner screen, under it on the cover screen. The last three signed
  // forms; each opens in the signed form view (click handling below, data-fm-aopen).
  function heroAside(){
    var all = heroSigned(), n = all.filter(inThisWeek).length;
    var base = { title: 'Recently signed', label: 'Recently signed forms', cls: 'fmh-split kc-aside', meta: '' };
    if(state.subsErr && !(state.subs || []).length) return Object.assign(base, { html: '<div class="pc-h">Not loaded</div><div class="pc-s">Couldn’t load signed forms. Check your signal, then try again.</div>' });
    if(!all.length) return Object.assign(base, { html: '<div class="pc-h">None yet</div><div class="pc-s">When a customer signs, the form shows up here.</div>' });
    var wait = all.filter(function(r){ return r.waiting; }).length;
    // The same build as Home's cards: one headline, a dot legend, then soft rows that open the signed form (data-fm-aopen).
    return Object.assign(base, { html: '<div class="pc-h">' + n + ' <small>this week</small></div>' +
      '<div class="pc-lg"><span><i class="pc-d is-g"></i>' + (all.length - wait) + ' signed</span>' + (wait ? '<span><i class="pc-d is-y"></i>' + wait + ' waiting to send</span>' : '') + '</div>' +
      '<div class="pc-rows">' + all.slice(0, 3).map(function(r){
      var when = heroWhen(r.signedAt);
      return '<button type="button" class="pc-r" data-fm-aopen="' + esc(r.id) + '" aria-label="Open the signed form for ' + esc(r.address || r.customerName || 'this customer') + '"><span class="pc-ic" aria-hidden="true">' + icon('pen-new', 18) + '</span>' +
        '<span class="pc-t"><b>' + esc(r.address || r.customerName || 'Customer') + '</b><span>' + (r.waiting ? '<em class="is-y">Waiting</em>, ' : '') + esc(when.charAt(0).toUpperCase() + when.slice(1)) + '</span></span>' + icon('chevron-right', 16) + '</button>';
    }).join('') + '</div>' });
  }
  document.addEventListener('click', function(e){
    if(reactOn()) return;
    var b = e.target.closest && e.target.closest('#forms-root [data-fm-aopen]'); if(!b) return;
    e.preventDefault(); openDetail(b.getAttribute('data-fm-aopen'));
  });
  // Managers look a form up by address when a customer calls later, so the search ignores case, punctuation, extra
  // spaces and the usual street abbreviations ("123 Main Street" finds "123 main st.").
  var ABBR = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', place: 'pl', boulevard: 'blvd', circle: 'cir', terrace: 'ter', highway: 'hwy', parkway: 'pkwy', apartment: 'apt', suite: 'ste', north: 'n', south: 's', east: 'e', west: 'w' };
  function norm(v){ return String(v || '').toLowerCase().replace(/[.,#'’]/g, ' ').replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(Boolean).map(function(w){ return ABBR[w] || w; }).join(' '); }
  function filtered(){
    var q = norm(state.q);
    return (state.subs || []).filter(function(r){
      if(q && norm(r.customerName).indexOf(q) < 0 && norm(r.address).indexOf(q) < 0) return false;
      var d = localDay(r.signedAt);
      if(state.from && d < state.from) return false;
      if(state.to && d > state.to) return false;
      return true;
    });
  }

  // ---------- fill ----------
  function renderFill(el){
    var t = state.tpl, d = state.draft, f = fieldsOf(t);
    var input = function(key, label, type, req, extra){
      return '<div class="fx-field"><label for="fm-f-' + key + '">' + esc(label) + (req ? '' : ' <span class="fx-muted">(optional)</span>') + '</label>' +
        '<input class="fx-input" id="fm-f-' + key + '" data-k="' + key + '" type="' + type + '" value="' + esc(d.fields[key] || '') + '"' + (req ? ' required aria-required="true"' : '') + (extra || '') + '>' +
        '<small class="fm-err" id="fm-e-' + key + '" hidden></small></div>';
    };
    el.innerHTML = back('Forms', 'hqForms.home()') +
      '<div class="fm-head"><div><h2 class="fx-h2">' + esc(t.title) + '</h2><p class="fx-help">Fill in the customer’s details. They’ll check them before they sign.</p></div></div>' +
      '<div class="fx-card fm-form">' +
        '<div class="fm-grid">' +
          input('customerName', 'Customer name', 'text', true, ' autocomplete="off" maxlength="120"') +
          input('address', 'Service address', 'text', true, ' autocomplete="off" maxlength="200"') +
          (f.phone ? input('phone', 'Phone', 'tel', false, ' autocomplete="off" maxlength="40"') : '') +
          (f.email ? input('email', 'Email', 'email', false, ' autocomplete="off" maxlength="120"') : '') +
          input('date', 'Date', 'date', true) +
        '</div>' +
        (f.notes ? '<div class="fx-field"><label for="fm-f-notes">Notes about existing damage or concerns <span class="fx-muted">(optional)</span></label><textarea class="fx-input" id="fm-f-notes" data-k="notes" rows="3" maxlength="2000" placeholder="E.g. cracked seal on the back slider, two screens already torn">' + esc(d.fields.notes || '') + '</textarea></div>' : '') +
      '</div>' +
      (f.photos ? '<section class="fx-card fm-form fm-shoot"><div class="fm-shoot-h"><span class="fm-card-ic">' + icon('camera', 22) + '</span><div><h3>Photograph anything already damaged</h3><p class="fx-help">Cracked glass, failed seals, torn screens, loose gutters. Add a short label to each. The customer sees these before they sign. Optional.</p></div></div>' +
        '<div class="fm-photos is-edit" id="fm-photos">' + photosHtml(true) + '</div></section>' : '') +
      '<div class="fm-foot"><button type="button" class="fx-btn ghost" onclick="hqForms.home()">Cancel</button><button type="button" class="fx-btn primary lg" id="fm-hand" onclick="hqForms.handOver()">' + icon('user', 20) + '<span>Hand to customer</span></button></div>';
    el.querySelectorAll('[data-k]').forEach(function(i){ i.oninput = function(){ d.fields[i.getAttribute('data-k')] = i.value; var e = document.getElementById('fm-e-' + i.getAttribute('data-k')); if(e) e.hidden = true; i.removeAttribute('aria-invalid'); }; });
    wirePhotos();
  }
  var MAX_PHOTOS = 8;
  function photosHtml(editable){
    var d = state.draft;
    if(!editable) return photoTiles(d.photos.map(function(p){ return { url: p.url, label: p.label }; }));
    return d.photos.map(function(p, i){
      return '<div class="fm-phe"><span class="fm-ph"><img src="' + esc(p.url) + '" alt="Photo ' + (i + 1) + '" loading="lazy" decoding="async"><button type="button" class="fm-ph-x" aria-label="Remove photo ' + (i + 1) + '" data-rm="' + i + '">' + icon('x', 16) + '</button></span>' +
        '<input class="fx-input fm-ph-label" data-lbl="' + i + '" maxlength="120" placeholder="Where and what, e.g. back bedroom, cracked lower pane" aria-label="Label for photo ' + (i + 1) + '" value="' + esc(p.label || '') + '"></div>';
    }).join('') + (d.photos.length < MAX_PHOTOS ? '<label class="fm-ph-add">' + icon('camera', 22) + '<span>' + (d.photos.length ? 'Add another photo' : 'Add photo') + '</span><input type="file" accept="image/*" multiple id="fm-ph-in"></label>' : '');
  }
  // Read-only thumbnails with their labels; tapping one shows it large.
  function photoTiles(list){
    return '<ul class="fm-tiles">' + list.map(function(p, i){
      return '<li><button type="button" class="fm-tile" data-zoom="' + i + '" aria-label="Show photo ' + (i + 1) + (p.label ? ': ' + esc(p.label) : '') + ' larger">' +
        (p.url ? '<img src="' + esc(p.url) + '" alt="" decoding="async">' : '<span class="fm-ph-load">Photo ' + (i + 1) + '</span>') + '</button>' +
        '<span class="fm-tile-l">' + (p.label ? esc(p.label) : '<span class="fx-muted">Photo ' + (i + 1) + '</span>') + '</span></li>';
    }).join('') + '</ul>';
  }
  function wireZoom(box, list){
    if(!box) return;
    box.querySelectorAll('[data-zoom]').forEach(function(b){ b.onclick = function(){ var i = +b.getAttribute('data-zoom'), p = list[i]; if(p && p.url) zoom(p.url, p.label, i); }; });
  }
  function zoom(url, label, i){
    var z = document.createElement('div'); z.className = 'fm-zoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', 'Photo ' + (i + 1));
    z.innerHTML = '<button type="button" class="fm-zoom-x" aria-label="Close photo">' + icon('x', 26) + '</button><figure><img src="' + esc(url) + '" alt="Photo ' + (i + 1) + '"><figcaption>' + esc(label || ('Photo ' + (i + 1))) + '</figcaption></figure>';
    var prev = document.activeElement;
    var key = function(e){ if(e.key === 'Escape'){ e.stopPropagation(); close(); } };
    var close = function(){ z.remove(); document.removeEventListener('keydown', key, true); if(prev && prev.focus) try{ prev.focus({ preventScroll: true }); }catch(e){} };
    z.onclick = close; document.addEventListener('keydown', key, true);
    ['touchstart', 'touchend'].forEach(function(ev){ z.addEventListener(ev, function(e){ e.stopPropagation(); }, { passive: true }); });
    document.body.appendChild(z); z.querySelector('button').focus();
  }
  function wirePhotos(){
    var box = document.getElementById('fm-photos'); if(!box) return;
    var inp = document.getElementById('fm-ph-in');
    if(inp) inp.onchange = async function(){
      var files = Array.prototype.slice.call(inp.files || []).slice(0, MAX_PHOTOS - state.draft.photos.length);
      for(var i = 0; i < files.length; i++){
        // takenAt: when the photo was taken if the phone says so and it's from today, otherwise when it was added.
        var lm = files[i].lastModified, taken = lm && Date.now() - lm < 864e5 && lm <= Date.now() ? lm : Date.now();
        try{ var s = await shrink(files[i]); state.draft.photos.push({ blob: s, url: URL.createObjectURL(s), label: '', takenAt: new Date(taken).toISOString() }); }
        catch(e){ toast('Couldn’t read that photo.', 'error'); }
      }
      box.innerHTML = photosHtml(true); wirePhotos();
      var last = box.querySelectorAll('[data-lbl]'); if(last.length) last[last.length - 1].focus();
    };
    box.querySelectorAll('[data-lbl]').forEach(function(i){ i.oninput = function(){ var p = state.draft.photos[+i.getAttribute('data-lbl')]; if(p) p.label = i.value; }; });
    box.querySelectorAll('[data-rm]').forEach(function(b){ b.onclick = function(){ var i = +b.getAttribute('data-rm'); var p = state.draft.photos.splice(i, 1)[0]; try{ URL.revokeObjectURL(p.url); }catch(e){} box.innerHTML = photosHtml(true); wirePhotos(); }; });
  }
  function shrink(file){
    return new Promise(function(res, rej){
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function(){
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function(b){ URL.revokeObjectURL(u); b ? res(b) : rej(new Error('Couldn’t read that photo.')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function(){ URL.revokeObjectURL(u); rej(new Error('Couldn’t read that photo.')); };
      img.src = u;
    });
  }
  function validate(){
    var d = state.draft, bad = null;
    [['customerName', 'Enter the customer’s name.'], ['address', 'Enter the service address.'], ['date', 'Pick the date.']].forEach(function(p){
      if(!String(d.fields[p[0]] || '').trim()){
        var e = document.getElementById('fm-e-' + p[0]), i = document.getElementById('fm-f-' + p[0]);
        if(e){ e.textContent = p[1]; e.hidden = false; } if(i) i.setAttribute('aria-invalid', 'true');
        if(!bad) bad = i;
      }
    });
    var em = String(d.fields.email || '').trim();
    if(em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){
      var ee = document.getElementById('fm-e-email'), ei = document.getElementById('fm-f-email');
      if(ee){ ee.textContent = 'Check the email address.'; ee.hidden = false; } if(ei) ei.setAttribute('aria-invalid', 'true');
      if(!bad) bad = ei;
    }
    if(bad){ bad.focus(); return false; }
    return true;
  }

  // ---------- customer view (full screen, no app chrome) ----------
  var kiosk = null, sigPad = null;
  function keyGuard(e){
    if(!kiosk) return;
    var k = String(e.key || '').toLowerCase();
    var inField = /input|textarea|select/i.test((e.target && e.target.tagName) || '');
    if(((e.ctrlKey || e.metaKey) && k === 'k') || (k === '/' && !inField)){ e.preventDefault(); e.stopImmediatePropagation(); }
  }
  function openKiosk(){
    var t = state.tpl, d = state.draft, f = fieldsOf(t);
    kiosk = document.createElement('div'); kiosk.id = 'fm-kiosk'; kiosk.className = 'fm-kiosk fd';
    kiosk.setAttribute('role', 'dialog'); kiosk.setAttribute('aria-modal', 'true'); kiosk.setAttribute('aria-labelledby', 'fm-k-title');
    var row = function(label, v){ return v ? '<div><dt>' + esc(label) + '</dt><dd>' + esc(v) + '</dd></div>' : ''; };
    kiosk.innerHTML =
      '<div class="fm-k-bar"><button type="button" class="fx-btn ghost sm" id="fm-k-back">' + icon('chevron-left', 16) + '<span>Back</span></button><span class="fm-k-brand"><img src="assets/hero-hq-icon.svg" alt=""><span>Window Hero</span></span><span class="fm-k-sp"></span></div>' +
      '<div class="fm-k-body"><div class="fm-k-page">' +
        '<h1 id="fm-k-title">' + esc(t.title) + '</h1>' +
        (t.intro ? '<p class="fm-k-intro">' + esc(t.intro) + '</p>' : '') +
        '<section class="fm-k-sec"><h2>Your details</h2><dl class="fm-k-dl">' +
          row('Name', d.fields.customerName) + row('Service address', d.fields.address) + (f.phone ? row('Phone', d.fields.phone) : '') + (f.email ? row('Email', d.fields.email) : '') + row('Date', fmtDate(d.fields.date)) +
        '</dl>' +
        (f.notes && String(d.fields.notes || '').trim() ? '<h3>Noted before we start</h3><p class="fm-k-notes">' + esc(d.fields.notes).replace(/\n/g, '<br>') + '</p>' : '') +
        '</section>' +
        (f.photos && d.photos.length ? '<section class="fm-k-sec fm-k-dmg"><h2>Already damaged before we started</h2><p class="fm-k-sub">Your technician photographed these before any work. Tap a photo to see it larger.</p><div id="fm-k-photos">' + photosHtml(false) + '</div></section>' : '') +
        '<section class="fm-k-sec fm-k-clause">' + parasHtml(t.clause) + '</section>' +
        '<label class="fm-k-agree"><input type="checkbox" id="fm-k-agree"><span>' + esc(agreeText(f.photos && d.photos.length)) + '</span></label>' +
        '<div class="fx-field fm-k-name"><label for="fm-k-name">Print your name</label><input class="fx-input" id="fm-k-name" type="text" autocomplete="off" autocapitalize="words" maxlength="120"></div>' +
        '<div class="fm-k-sig"><div class="fm-k-sig-h"><span id="fm-k-sig-l">Sign here</span><span class="fm-k-signed" aria-hidden="true">' + icon('tick', 14) + 'Signed</span><button type="button" class="fx-btn ghost sm" id="fm-k-clear">' + icon('refresh', 16) + '<span>Clear</span></button></div>' +
          '<div class="fm-pad" id="fm-pad"><canvas id="fm-canvas" aria-labelledby="fm-k-sig-l" role="img"></canvas><span class="fm-pad-line" aria-hidden="true"></span><span class="fm-pad-hint" id="fm-pad-hint" aria-hidden="true">Sign with your finger or mouse</span></div></div>' +
        '<p class="fm-err fm-k-err" id="fm-k-err" role="alert" hidden></p>' +
        '<button type="button" class="fx-btn primary lg fm-k-sign" id="fm-k-sign" disabled>' + icon('pen-new', 20) + '<span>Sign</span></button>' +
        '<p class="fm-k-why" id="fm-k-why">Tick the box, print your name and sign to continue.</p>' +
      '</div></div>';
    document.body.appendChild(kiosk);
    document.body.classList.add('fm-kiosk-on');
    wireZoom(kiosk.querySelector('#fm-k-photos'), d.photos);
    // Swipes on the customer screen never open the app menu, and the search shortcut does nothing.
    ['touchstart', 'touchend'].forEach(function(ev){ kiosk.addEventListener(ev, function(e){ e.stopPropagation(); }, { passive: true }); });
    window.addEventListener('keydown', keyGuard, true);
    kiosk.querySelector('#fm-k-back').onclick = function(){
      confirmDlg('Back to the form?', 'Hand the phone back to your technician. The signature will be cleared.', 'Go back', false, function(){ closeKiosk(); render(); });
    };
    var agree = kiosk.querySelector('#fm-k-agree'), nm = kiosk.querySelector('#fm-k-name');
    agree.onchange = refreshSign; nm.oninput = refreshSign;
    kiosk.querySelector('#fm-k-clear').onclick = function(){ sigPad.clear(); refreshSign(); };
    kiosk.querySelector('#fm-k-sign').onclick = sign;
    sigPad = makePad(kiosk.querySelector('#fm-pad'), kiosk.querySelector('#fm-canvas'), refreshSign);
    kiosk.scrollTop = 0;
    var h1 = kiosk.querySelector('h1'); h1.tabIndex = -1; h1.focus({ preventScroll: true });
  }
  function closeKiosk(){
    if(sigPad) sigPad.destroy(); sigPad = null;
    if(kiosk) kiosk.remove(); kiosk = null;
    document.body.classList.remove('fm-kiosk-on');
    window.removeEventListener('keydown', keyGuard, true);
  }
  function ready(){ return !!(kiosk && kiosk.querySelector('#fm-k-agree').checked && kiosk.querySelector('#fm-k-name').value.trim().length >= 2 && sigPad && sigPad.enough()); }
  function refreshSign(){
    if(!kiosk) return;
    var ok = ready(), b = kiosk.querySelector('#fm-k-sign'), why = kiosk.querySelector('#fm-k-why');
    if(!state.busy) b.disabled = !ok;
    var hint = kiosk.querySelector('#fm-pad-hint'); if(hint) hint.hidden = !!(sigPad && sigPad.count());
    var sg = kiosk.querySelector('.fm-k-sig'); if(sg){ sg.classList.toggle('has-ink', !!(sigPad && sigPad.count())); sg.classList.toggle('is-signed', !!(sigPad && sigPad.enough())); }
    var miss = [];
    if(!kiosk.querySelector('#fm-k-agree').checked) miss.push('tick the box');
    if(kiosk.querySelector('#fm-k-name').value.trim().length < 2) miss.push('print your name');
    if(!(sigPad && sigPad.enough())) miss.push('sign');
    why.textContent = miss.length ? 'To continue, ' + miss.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.' : 'Tap Sign to finish.';
  }

  // The signature pad: pointer events (finger, pen or mouse), drawn crisp at the screen's pixel density. Strokes are
  // kept as points so the pad can be redrawn after a resize and exported trimmed and scaled down.
  function makePad(box, canvas, onChange){
    var ctx = canvas.getContext('2d'), strokes = [], cur = null, w = 0, h = 0, dpr = 1;
    function size(){
      var nw = box.clientWidth, nh = Math.round(Math.max(170, Math.min(280, window.innerHeight * 0.3)));
      if(nw === w && nh === h) return;
      if(w && h && nw) strokes.forEach(function(s){ s.forEach(function(p){ p.x = p.x * nw / w; p.y = p.y * nh / h; }); });
      w = nw; h = nh; dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      redraw();
    }
    function line(c, s, k, lw){
      c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#111c2d'; c.fillStyle = '#111c2d'; c.lineWidth = lw;
      if(s.length === 1){ c.beginPath(); c.arc(s[0].x * k.s + k.x, s[0].y * k.s + k.y, lw / 2, 0, Math.PI * 2); c.fill(); return; }
      c.beginPath(); c.moveTo(s[0].x * k.s + k.x, s[0].y * k.s + k.y);
      for(var i = 1; i < s.length - 1; i++){
        var mx = (s[i].x + s[i + 1].x) / 2, my = (s[i].y + s[i + 1].y) / 2;
        c.quadraticCurveTo(s[i].x * k.s + k.x, s[i].y * k.s + k.y, mx * k.s + k.x, my * k.s + k.y);
      }
      var l = s[s.length - 1]; c.lineTo(l.x * k.s + k.x, l.y * k.s + k.y); c.stroke();
    }
    function redraw(){
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      strokes.forEach(function(s){ line(ctx, s, { s: 1, x: 0, y: 0 }, 2.6); });
    }
    function pt(e){ var r = canvas.getBoundingClientRect(); return { x: Math.max(0, Math.min(w, e.clientX - r.left)), y: Math.max(0, Math.min(h, e.clientY - r.top)) }; }
    function down(e){
      if(e.button != null && e.button > 0) return;
      e.preventDefault();
      try{ canvas.setPointerCapture(e.pointerId); }catch(err){}
      cur = [pt(e)]; strokes.push(cur); redraw();
    }
    function move(e){
      if(!cur) return;
      e.preventDefault();
      var list = (typeof e.getCoalescedEvents === 'function' && e.getCoalescedEvents()) || [];
      if(!list.length) list = [e];
      list.forEach(function(ev){ var p = pt(ev), l = cur[cur.length - 1]; if(Math.abs(p.x - l.x) + Math.abs(p.y - l.y) >= 0.8) cur.push(p); });
      redraw();
    }
    function up(){ if(!cur) return; cur = null; onChange(); }
    // Some phones scroll the page on a touch even with touch-action set; the pad never does.
    function noScroll(e){ e.preventDefault(); }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('touchmove', noScroll, { passive: false });
    canvas.addEventListener('touchstart', noScroll, { passive: false });
    var ro = null;
    if(window.ResizeObserver){ ro = new ResizeObserver(function(){ size(); }); ro.observe(box); }
    window.addEventListener('resize', size);
    size();
    function bbox(){
      var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, len: 0, n: 0 };
      strokes.forEach(function(s){ s.forEach(function(p, i){ b.n++; b.x0 = Math.min(b.x0, p.x); b.y0 = Math.min(b.y0, p.y); b.x1 = Math.max(b.x1, p.x); b.y1 = Math.max(b.y1, p.y); if(i) b.len += Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y); }); });
      return b;
    }
    return {
      count: function(){ return strokes.length; },
      // A real signature, not a tap or a dot: enough ink, spread over a reasonable area.
      enough: function(){ var b = bbox(); return b.n >= 8 && b.len >= 80 && Math.max(b.x1 - b.x0, b.y1 - b.y0) >= 40; },
      clear: function(){ strokes = []; cur = null; redraw(); },
      // A PNG of the signature trimmed to its ink, at most 600 x 200, under SIG_MAX characters.
      toDataURL: function(){
        var b = bbox(); if(!b.n) return '';
        var padPx = 8, bw = b.x1 - b.x0 + padPx * 2, bh = b.y1 - b.y0 + padPx * 2;
        var scale = Math.min(1.5, 600 / bw, 200 / bh), out = '';
        for(var tries = 0; tries < 6; tries++){
          var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bw * scale)); c.height = Math.max(1, Math.round(bh * scale));
          var cx = c.getContext('2d');
          strokes.forEach(function(s){ line(cx, s, { s: scale, x: (padPx - b.x0) * scale, y: (padPx - b.y0) * scale }, Math.max(1.5, 2.6 * scale)); });
          out = c.toDataURL('image/png');
          if(out.length <= SIG_MAX) break;
          scale *= 0.75;
        }
        return out;
      },
      destroy: function(){ if(ro) ro.disconnect(); window.removeEventListener('resize', size); }
    };
  }

  // Saves the signed form: uploads the photos, then adds the record (both through the outbox when there's no signal).
  // Resolves the saved record (with waiting: true when it is still on this phone); throws when it couldn't be saved.
  async function submit(printedName, sig){
    var t = state.tpl, d = state.draft, f = fieldsOf(t);
    var id = d.id, uid = myId();
    var rec = {
      templateId: t.id, templateTitle: t.title, templateVersion: t.version || 1, intro: t.intro || '', clause: t.clause || '',
      fields: { customerName: d.fields.customerName.trim(), address: d.fields.address.trim(), phone: f.phone ? String(d.fields.phone || '').trim() : '', email: f.email ? String(d.fields.email || '').trim() : '', date: d.fields.date, notes: f.notes ? String(d.fields.notes || '').trim() : '' },
      shownFields: f, photos: [], agreeText: agreeText(f.photos && d.photos.length), printedName: printedName, signature: sig, agreed: true,
      signedAt: new Date().toISOString(), collectedBy: myName(), collectedById: uid, device: device(), status: 'signed'
    };
    var since = Date.now();
    if(f.photos){
      for(var i = 0; i < d.photos.length; i++){
        var path = (uid || 'unknown') + '/' + id + '/' + (i + 1) + '.jpg';
        var file; try{ file = new File([d.photos[i].blob], (i + 1) + '.jpg', { type: 'image/jpeg' }); }catch(e){ file = d.photos[i].blob; }
        if(!d.photos[i].path){ await db().upload(BUCKET, path, file); d.photos[i].path = path; }
        rec.photos.push({ path: d.photos[i].path, label: String(d.photos[i].label || '').trim().slice(0, 120), takenAt: d.photos[i].takenAt || rec.signedAt });
      }
    }
    await db().insert(SUB, id, rec);
    rec.id = id; rec.waiting = !!(window.HQOutbox && window.HQOutbox.queuedSince(since));
    state.detail = rec; state.lastSaved = rec;
    return rec;
  }
  async function sign(){
    if(!ready() || state.busy) return;
    var btn = kiosk.querySelector('#fm-k-sign'), err = kiosk.querySelector('#fm-k-err');
    var sig = sigPad.toDataURL();
    if(!sig || sig.length > SIG_MAX * 1.5){ err.textContent = 'Couldn’t save the signature. Clear it and sign again.'; err.hidden = false; return; }
    state.busy = true; btn.disabled = true; btn.querySelector('span').textContent = 'Saving…'; err.hidden = true;
    var rec;
    try{ rec = await submit(kiosk.querySelector('#fm-k-name').value.trim(), sig); }
    catch(e){
      state.busy = false; btn.querySelector('span').textContent = 'Sign'; refreshSign();
      err.textContent = 'Couldn’t save the form. ' + errText(e) + ' Try again.'; err.hidden = false;
      return;
    }
    state.busy = false;
    showDone(rec);
  }
  // After the customer hands the phone back: the signed form opens, and the list catches up.
  function finish(rec){
    state.draft = null; state.view = 'detail'; state.detailErr = '';
    render();
    loadSubs().then(function(){ if(state.view === 'home') render(); });
    toast(rec.waiting ? 'Saved on this phone. It will send when you have signal.' : 'Signed form saved');
  }
  function showDone(rec){
    if(sigPad) sigPad.destroy(); sigPad = null;
    var page = kiosk.querySelector('.fm-k-page');
    kiosk.querySelector('#fm-k-back').hidden = true;
    page.innerHTML = '<div class="fm-k-done"><span class="fm-k-done-ic">' + icon('check-circle', 44) + '</span>' +
      '<h1 id="fm-k-title" tabindex="-1">Signed — hand the phone back</h1>' +
      '<p>Thank you' + (first(rec.printedName) ? ', ' + esc(first(rec.printedName)) : '') + '. Your signed form is saved with Window Hero.</p>' +
      '<button type="button" class="fx-btn primary lg" id="fm-k-cont">' + icon('chevron-right', 20) + '<span>Continue</span></button></div>';
    kiosk.scrollTop = 0;
    page.querySelector('h1').focus({ preventScroll: true });
    page.querySelector('#fm-k-cont').onclick = function(){ closeKiosk(); finish(rec); };
  }

  // ---------- small dialog (confirm / reason) ----------
  function confirmDlg(title, msg, okLabel, danger, onOk, reason){
    var d = document.createElement('div'); d.className = 'sa-dialog fm-dlg';
    d.innerHTML = '<div class="sa-dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="fm-dlg-h" aria-describedby="fm-dlg-m">' +
      '<div class="sa-dialog-head"><h5 id="fm-dlg-h">' + esc(title) + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-x>' + icon('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body fd"><p id="fm-dlg-m" class="fm-dlg-msg">' + esc(msg) + '</p>' +
      (reason ? '<div class="fx-field"><label for="fm-dlg-r">' + esc(reason) + '</label><textarea class="fx-input" id="fm-dlg-r" rows="3" maxlength="500"></textarea></div>' : '') +
      '<p class="fm-err" id="fm-dlg-e" role="alert" hidden></p>' +
      '<div class="fm-dlg-foot"><button type="button" class="fx-btn ghost" data-x>Cancel</button><button type="button" class="fx-btn primary' + (danger ? ' danger' : '') + '" data-ok>' + esc(okLabel) + '</button></div></div></div>';
    document.body.appendChild(d); document.body.classList.add('sa-dialog-open');
    var prev = document.activeElement;
    function close(){ d.remove(); if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(prev && prev.focus) try{ prev.focus({ preventScroll: true }); }catch(e){} }
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ e.stopPropagation(); close(); } });
    d.addEventListener('click', function(e){ if(e.target === d) close(); });
    var ok = d.querySelector('[data-ok]');
    ok.onclick = async function(){
      var r = reason ? d.querySelector('#fm-dlg-r').value.trim() : '';
      if(reason && !r){ var e = d.querySelector('#fm-dlg-e'); e.textContent = 'Enter a reason.'; e.hidden = false; d.querySelector('#fm-dlg-r').focus(); return; }
      ok.disabled = true;
      try{ var res = await onOk(r); if(res === false){ ok.disabled = false; return; } close(); }
      catch(err){ ok.disabled = false; var ee = d.querySelector('#fm-dlg-e'); ee.textContent = errText(err); ee.hidden = false; }
    };
    (d.querySelector('#fm-dlg-r') || ok).focus();
    return d;
  }

  // ---------- signed form detail ----------
  async function openDetail(id){
    state.view = 'detail'; state.detail = null; state.detailErr = '';
    render();
    var q = queued().filter(function(r){ return r.id === id; })[0];
    if(q){ state.detail = Object.assign({ waiting: true }, q); render(); return; }
    try{
      var rec = await db().get(SUB, id);
      if(!rec) throw new Error('This form couldn’t be found.');
      state.detail = rec;
    }catch(e){ state.detailErr = errText(e); }
    if(state.view === 'detail') render();
  }
  function renderDetail(el){
    var r = state.detail, mgr = isMgr();
    if(state.detailErr){ el.innerHTML = back('Forms', 'hqForms.home()') + '<div class="fx-banner bad fm-msg">' + icon('alert-triangle', 20) + '<div><strong>Couldn’t open the form</strong><span>' + esc(state.detailErr) + '</span></div></div>'; return; }
    if(!r){ el.innerHTML = back('Forms', 'hqForms.home()') + '<div class="fx-card fm-doc is-skel"></div>'; return; }
    var fl = r.fields || {}, shown = r.shownFields || {}, isVoid = r.status === 'void';
    var row = function(label, v, always){ return (v || always) ? '<div><dt>' + esc(label) + '</dt><dd>' + (v ? esc(v) : '<span class="fx-muted">—</span>') + '</dd></div>' : ''; };
    var pill = r.waiting ? '<span class="fx-pill warn"><span class="d"></span>Waiting to send</span>' : isVoid ? '<span class="fx-pill bad">Void</span>' : '<span class="fx-pill ok">Signed</span>';
    var actions = mgr && !r.waiting ? '<div class="fm-actions"><button type="button" class="fx-btn" onclick="hqForms.print()">' + icon('document', 18) + '<span>Print / save as PDF</span></button>' +
      (isVoid ? '' : '<button type="button" class="fx-btn" onclick="hqForms.voidForm()">' + icon('x', 18) + '<span>Void</span></button>') + '</div>' : '';
    el.innerHTML = back('Forms', 'hqForms.home()') +
      '<div class="fm-head"><div><h2 class="fx-h2">' + esc(fl.customerName || 'Signed form') + ' ' + pill + '</h2><p class="fx-help">' + esc(r.templateTitle || 'Form') + ', signed ' + esc(fmtWhen(r.signedAt)) + '</p></div>' + actions + '</div>' +
      (r.waiting ? '<div class="fx-banner warn fm-msg">' + icon('w-cloud', 20) + '<div><strong>Saved on this phone</strong><span>It will send when you have signal. Keep Hero HQ installed until it does.</span></div></div>' : '') +
      (isVoid ? '<div class="fx-banner bad fm-msg">' + icon('alert-triangle', 20) + '<div><strong>Void</strong><span>Voided by ' + esc(r.voidedBy || 'a manager') + (r.voidedAt ? ' on ' + esc(fmtWhen(r.voidedAt)) : '') + '. Reason: ' + esc(r.voidReason || '') + '</span></div></div>' : '') +
      '<article class="fx-card fm-doc' + (isVoid ? ' is-void' : '') + '" id="fm-doc">' +
        (isVoid ? '<div class="fm-doc-void" aria-hidden="true">VOID</div>' : '') +
        '<header class="fm-doc-h"><div><span class="fm-doc-co">Window Hero</span><h3>' + esc(r.templateTitle || 'Form') + '</h3></div><span class="fm-doc-ver">Form version ' + esc(r.templateVersion || 1) + '</span></header>' +
        (r.intro ? '<p class="fm-doc-intro">' + esc(r.intro) + '</p>' : '') +
        '<h4>Customer</h4><dl class="fm-dl">' + row('Name', fl.customerName, true) + row('Service address', fl.address, true) +
          row('Phone', fl.phone, shown.phone) + row('Email', fl.email, shown.email) + row('Date', fmtDate(fl.date), true) + '</dl>' +
        ((fl.notes || shown.notes) ? '<h4>Noted before work</h4><p class="fm-doc-notes">' + (fl.notes ? esc(fl.notes).replace(/\n/g, '<br>') : '<span class="fx-muted">None</span>') + '</p>' : '') +
        ((r.photos || []).length ? '<h4>Already damaged before work (' + r.photos.length + (r.photos.length === 1 ? ' photo' : ' photos') + ')</h4><div id="fm-doc-photos">' + photoTiles(photoList(r).map(function(p){ return { label: p.label }; })) + '</div>' : '') +
        '<h4>Agreement</h4><div class="fm-doc-clause">' + parasHtml(r.clause) + '</div>' +
        '<p class="fm-doc-agree">' + icon('check', 18) + '<span>' + (r.agreed ? 'The customer ticked “' + esc(r.agreeText || agreeText((r.photos || []).length)) + '”' : 'Not agreed') + '</span></p>' +
        '<div class="fm-doc-sign"><div class="fm-doc-sigbox">' + (r.signature ? '<img src="' + esc(r.signature) + '" alt="Signature of ' + esc(r.printedName || 'the customer') + '" decoding="async">' : '') + '</div>' +
          '<dl class="fm-dl">' + row('Printed name', r.printedName, true) + row('Signed', fmtWhen(r.signedAt), true) + row('Collected by', r.collectedBy, true) + row('Signed on', r.device === 'desktop' ? 'Computer' : r.device === 'phone' ? 'Phone or tablet' : '', false) + '</dl></div>' +
      '</article>';
    var ph = document.getElementById('fm-doc-photos');
    if(ph){
      var plist = photoList(r);
      photoUrls(r).then(function(urls){
        if(state.detail !== r || !document.getElementById('fm-doc-photos')) return;
        var full = plist.map(function(p, i){ return { url: urls[i], label: p.label }; });
        ph.innerHTML = photoTiles(full); wireZoom(ph, full);
      });
    }
  }

  // The signed form's photo links: the copies still on this phone right after signing, otherwise signed links.
  function photoUrls(r){
    return Promise.all(photoList(r).map(function(p, i){
      var local = state.lastSaved && state.lastSaved.id === r.id && state.draftPhotos && state.draftPhotos[i];
      return local ? local : Promise.resolve(db().fileUrl(BUCKET, p.path)).catch(function(){ return ''; });
    }));
  }
  // Photos are { path, label, takenAt }; a bare path string is read as an unlabelled photo.
  function photoList(r){ return (r.photos || []).map(function(p){ return typeof p === 'string' ? { path: p, label: '', takenAt: '' } : { path: p.path, label: p.label || '', takenAt: p.takenAt || '' }; }); }

  // ---------- manage forms (managers) ----------
  function renderManage(el){
    if(!isMgr()){ state.view = 'home'; return renderHome(el); }
    var all = state.templates || [];
    var item = function(t){
      return '<li class="fm-tpl' + (t.archived ? ' is-arch' : '') + '"><span class="fm-card-ic">' + icon(t.id === 'damage-waiver' ? 'shield-check' : 'document', 22) + '</span>' +
        '<span class="fm-tpl-t"><strong>' + esc(t.title || 'Untitled form') + '</strong><span>Version ' + esc(t.version || 1) + (t.updatedBy ? ', edited by ' + esc(t.updatedBy) : '') + (t.archived ? ', archived' : '') + '</span></span>' +
        '<span class="fm-tpl-a"><button type="button" class="fx-btn sm" onclick="hqForms.edit(\'' + esc(t.id) + '\')">' + icon('edit', 16) + '<span>Edit</span></button>' +
        '<button type="button" class="fx-btn sm ghost" onclick="hqForms.archive(\'' + esc(t.id) + '\',' + (t.archived ? 'false' : 'true') + ')">' + (t.archived ? 'Restore' : 'Archive') + '</button></span></li>';
    };
    var live = all.filter(function(t){ return !t.archived; }), arch = all.filter(function(t){ return t.archived; });
    el.innerHTML = back('Forms', 'hqForms.home()') +
      '<div class="fm-head"><div><h2 class="fx-h2">Manage forms</h2><p class="fx-help">Change the wording and which details a form asks for. Forms already signed keep the wording they were signed with.</p></div>' +
      '<button type="button" class="fx-btn primary" onclick="hqForms.edit(null)">' + icon('plus', 18) + '<span>New form</span></button></div>' +
      '<div class="fx-banner warn fm-msg fm-legal">' + icon('alert-triangle', 20) + '<div><strong>Starting wording — have your attorney review before relying on it.</strong><span>The Damage waiver text was drafted as a starting point, not legal advice.</span></div></div>' +
      '<section class="fx-card fm-signed"><div class="fm-signed-h"><h3>Forms</h3></div><ul class="fm-tpls">' + (live.length ? live.map(item).join('') : '<li class="fm-none">No forms. Add one with New form.</li>') + '</ul></section>' +
      (arch.length ? '<section class="fx-card fm-signed"><div class="fm-signed-h"><h3>Archived</h3><span class="fx-muted">Hidden from techs</span></div><ul class="fm-tpls">' + arch.map(item).join('') + '</ul></section>' : '');
  }
  function renderEdit(el){
    var t = state.editing, f = fieldsOf(t), isNew = !t.id;
    var nextV = isNew ? 1 : (t.builtin ? (t.version || 1) : (t.version || 1) + 1);
    el.innerHTML = back('Manage forms', 'hqForms.manage()') +
      '<div class="fm-head"><div><h2 class="fx-h2">' + (isNew ? 'New form' : 'Edit ' + esc(t.title || 'form')) + '</h2><p class="fx-help">' + (isNew ? 'A title, the wording the customer agrees to, and the standard customer details.' : 'Saving makes version ' + nextV + '. Forms already signed keep the wording they were signed with.') + '</p></div></div>' +
      '<div class="fx-banner warn fm-msg fm-legal">' + icon('alert-triangle', 20) + '<div><strong>Starting wording — have your attorney review before relying on it.</strong></div></div>' +
      '<div class="fx-card fm-form">' +
        '<div class="fx-field"><label for="fm-t-title">Title</label><input class="fx-input" id="fm-t-title" maxlength="80" value="' + esc(t.title || '') + '"><small class="fm-err" id="fm-t-e-title" hidden></small></div>' +
        '<div class="fx-field"><label for="fm-t-intro">Intro <span class="fx-muted">(optional, shown under the title)</span></label><textarea class="fx-input" id="fm-t-intro" rows="2" maxlength="400">' + esc(t.intro || '') + '</textarea></div>' +
        '<div class="fx-field"><label for="fm-t-clause">Wording the customer agrees to</label><textarea class="fx-input fm-clause-in" id="fm-t-clause" rows="14" maxlength="12000">' + esc(t.clause || '') + '</textarea><small class="fx-muted">Leave a blank line between paragraphs.</small><small class="fm-err" id="fm-t-e-clause" hidden></small></div>' +
        '<fieldset class="fm-opts"><legend>Details the form asks for</legend><p class="fx-muted">Customer name, service address and date are always asked for.</p>' +
          ['phone', 'email', 'notes', 'photos'].map(function(k){ return '<label class="fm-opt"><input type="checkbox" data-opt="' + k + '"' + (f[k] ? ' checked' : '') + '><span>' + esc(FIELD_LABELS[k]) + '</span></label>'; }).join('') +
        '</fieldset>' +
      '</div>' +
      '<p class="fm-err" id="fm-t-err" role="alert" hidden></p>' +
      '<div class="fm-foot"><button type="button" class="fx-btn ghost" onclick="hqForms.manage()">Cancel</button><button type="button" class="fx-btn primary lg" id="fm-t-save" onclick="hqForms.saveTemplate()">' + icon('check', 20) + '<span>' + (isNew ? 'Add form' : 'Save version ' + nextV) + '</span></button></div>';
  }
  // Saves a form's wording: a new form, or the next version of one (the old wording is kept in previous).
  // vals: { title, intro, clause, fields }. Resolves the saved record; throws when it couldn't be saved.
  async function putTemplate(t, vals){
    var isNew = !t.id, rec;
    if(isNew) rec = { title: vals.title, intro: vals.intro, clause: vals.clause, fields: vals.fields, version: 1, archived: false, updatedBy: myName(), updatedAt: new Date().toISOString() };
    else{
      var prev = (t.previous || []).slice();
      if(!t.builtin) prev.push({ version: t.version || 1, title: t.title, intro: t.intro || '', clause: t.clause, fields: t.fields || {}, savedAt: t.updatedAt || '', savedBy: t.updatedBy || '' });
      rec = Object.assign({}, t, { title: vals.title, intro: vals.intro, clause: vals.clause, fields: vals.fields, version: t.builtin ? (t.version || 1) : (t.version || 1) + 1, previous: prev.slice(-20), updatedBy: myName(), updatedAt: new Date().toISOString() });
      delete rec.builtin; delete rec.createdBy;
    }
    var id = t.id || ('form-' + db().newId());
    var saved = await db().put(TPL, id, rec);
    var list = (state.templates || []).filter(function(x){ return x.id !== id && !x.builtin; });
    list.push(Object.assign({}, saved, { id: id })); state.templates = list; writeCache(list);
    toast(isNew ? 'Form added' : 'Saved version ' + rec.version);
    state.view = 'manage'; render();
    loadTemplates().then(function(){ if(state.view === 'manage') render(); });
    return rec;
  }
  async function saveTemplate(){
    var t = state.editing;
    var title = document.getElementById('fm-t-title').value.trim(), intro = document.getElementById('fm-t-intro').value.trim(), clause = document.getElementById('fm-t-clause').value.replace(/\r/g, '').trim();
    var bad = false;
    [['title', title, 'Enter a title.'], ['clause', clause, 'Enter the wording.']].forEach(function(p){ var e = document.getElementById('fm-t-e-' + p[0]); e.hidden = !!p[1]; e.textContent = p[2]; if(!p[1]) bad = true; });
    if(bad) return;
    var fields = {}; document.querySelectorAll('[data-opt]').forEach(function(c){ fields[c.getAttribute('data-opt')] = c.checked; });
    var btn = document.getElementById('fm-t-save'); btn.disabled = true;
    try{ await putTemplate(t, { title: title, intro: intro, clause: clause, fields: fields }); }
    catch(e){ btn.disabled = false; var er = document.getElementById('fm-t-err'); er.textContent = 'Couldn’t save. ' + errText(e); er.hidden = false; }
  }
  async function setArchived(id, on){
    var t = (state.templates || []).filter(function(x){ return x.id === id; })[0]; if(!t) return;
    var rec = Object.assign({}, t, { archived: !!on, updatedBy: myName(), updatedAt: new Date().toISOString() }); delete rec.builtin; delete rec.createdBy;
    await db().put(TPL, id, rec);
    t.archived = !!on; delete t.builtin; writeCache(state.templates);
    toast(on ? 'Form archived' : 'Form restored'); render();
  }
  async function archive(id, on){
    var t = (state.templates || []).filter(function(x){ return x.id === id; })[0]; if(!t) return;
    var go = function(){ return setArchived(id, on); };
    if(!on) return go().catch(function(e){ toast('Couldn’t restore. ' + errText(e), 'error'); });
    if(reactOn() && window.hqConfirm){
      var yes = await window.hqConfirm('Techs won’t see it in the list. Forms already signed stay as they are. You can restore it later.', { title: 'Archive ' + (t.title || 'this form') + '?', ok: 'Archive' });
      if(yes) return go().catch(function(e){ toast('Couldn’t archive. ' + errText(e), 'error'); });
      return;
    }
    confirmDlg('Archive ' + (t.title || 'this form') + '?', 'Techs won’t see it in the list. Forms already signed stay as they are. You can restore it later.', 'Archive', false, go);
  }

  // Voids the open signed form with a reason. Throws when the database refuses.
  async function voidSub(reason){
    var r = state.detail; if(!r || !isMgr()) return;
    var next = Object.assign({}, r, { status: 'void', voidReason: reason, voidedBy: myName(), voidedById: myId(), voidedAt: new Date().toISOString() });
    delete next.createdBy; delete next.waiting; delete next.ts;
    // An update, never an upsert: the database only lets a manager change the status to void (with a reason).
    var res = await db().client.from(SUB).update({ data: next }).eq('id', r.id);
    if(res && res.error) throw res.error;
    state.detail = next; render(); toast('Form voided');
    loadSubs();
  }

  // ---------- actions ----------
  window.hqForms = Object.assign(window.hqForms, {
    home: function(){ state.view = 'home'; render(); if(!state.loaded) loadAll(); else loadSubs().then(function(){ if(state.view === 'home') render(); }); },
    fill: function(id){
      var t = (state.templates || []).filter(function(x){ return x.id === id; })[0]; if(!t) return;
      if(state.draft) state.draft.photos.forEach(function(p){ try{ URL.revokeObjectURL(p.url); }catch(e){} });
      state.tpl = t; state.draft = { id: 'fs-' + db().newId(), fields: { customerName: '', address: '', phone: '', email: '', date: today(), notes: '' }, photos: [] };
      state.view = 'fill'; render(); window.scrollTo(0, 0);
      var nameIn = document.getElementById('fm-f-customerName'); if(nameIn) nameIn.focus({ preventScroll: true });
    },
    handOver: function(){
      if(!state.draft || !validate()) return;
      state.draftPhotos = state.draft.photos.map(function(p){ return p.url; });
      openKiosk(); refreshSign();
    },
    open: openDetail,
    print: function(){
      document.body.classList.add('fm-print');
      var done = function(){ document.body.classList.remove('fm-print'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      try{ window.print(); }finally{ setTimeout(done, 1000); }
    },
    voidForm: function(){
      var r = state.detail; if(!r || !isMgr()) return;
      if(reactOn()) return window.hqFormsUI.voidForm();
      confirmDlg('Void this form?', 'The form stays in Hero HQ, marked void with your reason. It can’t be undone.', 'Void form', true, voidSub, 'Reason');
    },
    manage: function(){ if(!isMgr()) return; state.view = 'manage'; render(); if(!state.templates) loadAll(); },
    edit: function(id){
      var t = id ? (state.templates || []).filter(function(x){ return x.id === id; })[0] : null;
      state.editing = t ? Object.assign({}, t) : { title: '', intro: '', clause: '', fields: { phone: true, email: true, notes: true, photos: true } };
      state.view = 'edit'; render(); window.scrollTo(0, 0);
    },
    saveTemplate: saveTemplate,
    archive: archive,
    clearFilter: function(){ state.q = ''; state.from = ''; state.to = ''; render(); },
    // Phones: managers open the search from under the list (it stays open while it has text).
    find: function(){ state.find = true; render(); var q = document.getElementById('fm-q'); if(q){ q.focus({ preventScroll: true }); q.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
    range: function(from){ state.from = from || ''; state.to = ''; render(); },
    load: loadAll, render: render, makePad: makePad,
    // For the menu (js/layout.js): the forms people can fill in, and opening one straight to filling it in.
    templates: function(){
      var list = state.templates || readCache() || [DEFAULT_WAIVER];
      return list.filter(function(t){ return t && !t.archived; }).map(function(t){ return { id: t.id, title: t.title || 'Form' }; });
    },
    start: async function(id){
      if(typeof window.goTo === 'function') window.goTo('forms');
      if(!state.templates){ try{ await loadTemplates(); }catch(e){} }
      var live = (state.templates || []).filter(function(t){ return !t.archived; });
      var t = live.filter(function(x){ return x.id === id; })[0] || live[0];
      if(t) window.hqForms.fill(t.id);
    }
  });

  // The data and saves the React page uses (src/forms/data.js).
  window.hqForms.fn = {
    isMgr: isMgr, fieldsOf: fieldsOf, agreeText: agreeText, filtered: filtered, heroHtml: heroHtml, weekStart: weekStart, today: today,
    fmtDate: fmtDate, fmtWhen: fmtWhen, shortDay: shortDay, paras: paras, first: first, photoList: photoList, queued: queued,
    errText: errText, FIELD_LABELS: FIELD_LABELS, MAX_PHOTOS: MAX_PHOTOS, SIG_MAX: SIG_MAX,
    // The phone list's signature for a row (a data URL, or '' until loadSigs has fetched it).
    sigOf: function(r){ return r.waiting ? (queued().filter(function(q){ return q.id === r.id; })[0] || {}).signature || '' : SIGS[r.id] || ''; },
    loadSigs: loadSigs
  };
  Object.assign(window.hqForms, {
    setFilter: function(k, v){ state[k] = v || ''; say(); },
    setField: function(k, v){ if(state.draft){ state.draft.fields[k] = v; say(); } },
    addPhotos: async function(files){
      files = Array.prototype.slice.call(files || []).slice(0, MAX_PHOTOS - state.draft.photos.length);
      for(var i = 0; i < files.length; i++){
        var lm = files[i].lastModified, taken = lm && Date.now() - lm < 864e5 && lm <= Date.now() ? lm : Date.now();
        try{ var b = await shrink(files[i]); state.draft.photos.push({ blob: b, url: URL.createObjectURL(b), label: '', takenAt: new Date(taken).toISOString() }); }
        catch(e){ toast('Couldn’t read that photo.', 'error'); }
      }
      say();
    },
    removePhoto: function(i){ var p = state.draft && state.draft.photos.splice(i, 1)[0]; if(p) try{ URL.revokeObjectURL(p.url); }catch(e){} say(); },
    setPhotoLabel: function(i, v){ var p = state.draft && state.draft.photos[i]; if(p){ p.label = v; say(); } },
    // Before the customer view opens: the draft's photo links, so the signed form can show them at once.
    handedOver: function(){ state.draftPhotos = state.draft.photos.map(function(p){ return p.url; }); },
    submit: submit, finish: finish, photoUrls: photoUrls, putTemplate: putTemplate, setArchived: setArchived, voidSub: voidSub,
    // The legacy page draws again (the React page could not); used by src/forms/start.js.
    drawLegacy: function(){ render(); }
  });

  // Load when the screen opens, however it was opened; follow changes while it's open.
  var unsub = [];
  function watch(){
    var scr = document.getElementById('forms'); if(!scr){ return setTimeout(watch, 300); }
    var was = false;
    new MutationObserver(function(){
      var on = scr.classList.contains('active');
      if(on && !was){
        if(state.view !== 'fill' && state.view !== 'edit') state.view = 'home';
        render(); loadAll();
        if(!unsub.length && db() && db().subscribe){
          unsub.push(db().subscribe(SUB, function(){ if(state.view === 'home') loadSubs().then(render); }));
          unsub.push(db().subscribe(TPL, function(){ if(state.view === 'home' || state.view === 'manage') loadTemplates().then(render); }));
        }
      }
      if(!on && was){ unsub.forEach(function(f){ try{ f(); }catch(e){} }); unsub = []; }
      was = on;
    }).observe(scr, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('hh-outbox-sent', function(){ if(scr.classList.contains('active') && state.view === 'home') loadSubs().then(render); });
  }
  watch();
  say();
})();
