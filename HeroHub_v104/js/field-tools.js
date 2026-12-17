// Hero HQ Tools & Equipment: the "All equipment" tab. One list of every tool with its status and where / who, a
// "With you today" strip with Return buttons, search and filter chips, and a side panel (a bottom sheet on phones)
// to check a tool out or back in right from its row. The old Check out / Check in forms (assetCheckOut and
// assetCheckIn in app.js) stay reachable for scans and old links; this writes the same Check Out / Check In events
// to hub_asset_events, plus:
//   Check Out: condition as it leaves (Good / Fair / Poor / Needs Repair) and goingOn (the truck it rides on today).
//   Edit Asset: location (where the tool is kept, e.g. "Shop, rack B"); managers set it from the panel or row menu.
// Location reads the newest event that carries one (window.hqAssetLocation).
(function(){
  'use strict';
  var F = function(){ return window.HQField; };
  function $(id){ return document.getElementById(id); }
  var esc = function(v){ return typeof assetHtml === 'function' ? assetHtml(v) : String(v == null ? '' : v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 18) : ''; };
  var norm = function(v){ return String(v || '').trim().toLowerCase(); };
  function me(){ return window.authUser || {}; }
  function mgr(){ try{ return assetCanManageAssignments(); }catch(e){ return false; } }
  function inv(){ try{ return assetBuildInventory(); }catch(e){ return {}; } }
  function isMe(name, sid){ var u = me(); return (sid && u.uid && sid === u.uid) || (!!name && norm(name) === norm(u.username)); }

  // Where a tool is kept: the newest event that set a location.
  window.hqAssetLocation = function(item){
    var h = (item && item.history) || [];
    for(var i = h.length - 1; i >= 0; i--) if(h[i] && h[i].location) return String(h[i].location);
    return '';
  };
  function lastOf(item, types){ var h = item.history || []; for(var i = h.length - 1; i >= 0; i--) if(types.indexOf(h[i].type) >= 0) return h[i]; return null; }

  var GROUPS = [['washer', 'Pressure washers'], ['ladder', 'Ladders'], ['pole', 'Poles'], ['generator', 'Generators'], ['hose', 'Hoses'], ['squeegee', 'Squeegees'], ['gutter', 'Gutter'], ['harness', 'Safety'], ['tool', 'Other']];
  function group(i){ var g = F() ? F().itemIcon(i) : 'tool'; return GROUPS.some(function(x){ return x[0] === g; }) ? g : 'tool'; }
  var STATUS = [['', 'All'], ['Available', 'Available'], ['Checked Out', 'Checked out'], ['On Truck', 'On a truck'], ['Needs Repair', 'Needs repair']];
  var PILL = { 'Available': ['ok', 'Available'], 'Checked Out': ['warn', 'Checked out'], 'On Truck': ['pri', 'On a truck'], 'Needs Repair': ['bad', 'Needs repair'], 'Retired': ['bad', 'Retired'] };
  function pill(s){ var p = PILL[s] || ['pri', s || 'Unknown']; return '<span class="fx-pill ' + p[0] + '"><span class="d"></span>' + esc(p[1]) + '</span>'; }

  // ---------- state ----------
  var FT = { q: '', status: '', cat: '', sel: '', mode: '', cond: 'Good', truck: '', who: '', note: '', photo: null, open: {}, pw: null, insp: null, busy: false };
  function items(){
    return Object.values(inv()).filter(function(i){ return i.tag !== 'CONSUMABLE' && i.status !== 'Retired'; })
      .sort(function(a, b){ return String(a.tag).localeCompare(String(b.tag), undefined, { numeric: true }); });
  }
  function mine(){ var u = me(); return items().filter(function(i){ return (i.status === 'Checked Out' || (i.status === 'Needs Repair' && i.employee)) && isMe(i.employee, (lastOf(i, ['Check Out']) || {}).staff_id); }); }
  function shown(){
    var q = norm(FT.q), my = FT.mine ? mine().map(function(i){ return i.tag; }) : null;
    return items().filter(function(i){
      if(my && my.indexOf(i.tag) < 0) return false;
      if(FT.status && i.status !== FT.status) return false;
      if(FT.cat && group(i) !== FT.cat) return false;
      return !q || norm([i.tag, i.asset, i.category, i.employee, i.truck, window.hqAssetLocation(i)].join(' ')).indexOf(q) >= 0;
    });
  }

  // ---------- markup ----------
  function shell(root){
    root.innerHTML = '<div class="tl-grid no-panel" id="fd-tl-grid"><div class="tl-main">' +
      '<div id="fd-tl-mine"></div>' +
      '<div class="tl-bar"><div class="fx-search">' + ic('search', 18) + '<input class="fx-input" id="fd-tl-q" type="search" placeholder="Search by name or tag, e.g. PW-004" aria-label="Search tools" oninput="fdToolsSearch(this.value)"></div><div class="tl-mgr" id="fd-tl-mgr"></div></div>' +
      '<div class="tl-chips" id="fd-tl-chips" role="group" aria-label="Filter tools"></div>' +
      '<section class="fx-card tl-list pc pc-b" id="fd-tl-list" aria-label="Tools"></section><div class="gx-only" id="fd-tl-more"></div></div>' +
      '<div id="fd-tl-side"></div></div>';
  }
  // "With you today" (laptops; phones use the My tools switch): a Home-style card (css/pp-cards.css), one row per tool
  // you have out. The whole row opens its return panel.
  function mineHtml(){
    var list = mine();
    if(!list.length) return '';
    return '<section class="pc pc-y tl-mine" aria-label="With you today"><div class="pc-top"><span class="pc-l">With you today</span></div>' +
      '<div class="pc-h">' + list.length + ' <small>' + (list.length === 1 ? 'tool' : 'tools') + ' to return</small></div><div class="pc-s">Bring ' + (list.length === 1 ? 'it' : 'them') + ' back at the end of the day.</div><div class="pc-rows">' + list.map(function(i){
      var co = lastOf(i, ['Check Out']);
      return '<button type="button" class="pc-r tl-mi" onclick="fdToolsOpen(\'' + esc(i.tag) + '\',\'return\')" aria-label="' + esc('Return ' + (i.asset || i.tag)) + '"><span class="pc-ic" aria-hidden="true">' + ic(F().itemIcon(i), 20) + '</span>' +
        '<span class="pc-t"><b>' + esc(i.asset || i.tag) + '</b><span>' + esc([i.tag, co && co.ts ? 'since ' + F().clock(co.ts) : '', co && co.goingOn].filter(Boolean).join(', ')) + '</span></span>' +
        '<span class="kc-go">Return</span>' + ic('chevron-right', 16) + '</button>';
    }).join('') + '</div></section>';
  }
  function chipsHtml(){
    var all = items(), c = {}, g = {};
    all.forEach(function(i){ c[i.status] = (c[i.status] || 0) + 1; var k = group(i); g[k] = (g[k] || 0) + 1; });
    return STATUS.map(function(s){
      var n = s[0] ? (c[s[0]] || 0) : all.length, on = FT.status === s[0];
      if(s[0] && !n && !on) return '';
      return '<button type="button" class="fx-chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="fdToolsStatus(\'' + s[0] + '\')">' + (s[0] === 'Needs Repair' ? '<span class="fx-dot bad"></span>' : '') + esc(s[1]) + ' <b>' + n + '</b></button>';
    }).join('') + '<span class="sep" aria-hidden="true"></span>' + GROUPS.filter(function(x){ return g[x[0]]; }).map(function(x){
      var on = FT.cat === x[0];
      return '<button type="button" class="fx-chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="fdToolsCat(\'' + x[0] + '\')">' + ic(x[0], 16) + esc(x[1]) + ' <b>' + g[x[0]] + '</b></button>';
    }).join('');
  }
  function whereHtml(i){
    var f = F(), co = lastOf(i, ['Check Out']);
    if(i.status === 'On Truck') return '<span class="tk">' + ic('pickup', 20) + '</span><span><b>' + esc(i.truck || 'A truck') + '</b><small>Lives on the truck</small></span>';
    if(i.status === 'Checked Out'){
      var you = isMe(i.employee, co && co.staff_id), since = co && co.ts ? 'Since ' + f.clock(co.ts) + (co.date === assetToday() ? ' today' : ', ' + f.when(co.date)) : '';
      return '<span class="fx-av sm' + (you ? '' : ' t2') + '">' + esc(f.initials(you ? me().username : i.employee)) + '</span><span><b>' + (you ? 'You' : esc(i.employee || 'Someone')) + '</b><small>' + esc(since) + (co && co.goingOn ? ', ' + esc(co.goingOn) : '') + '</small></span>';
    }
    if(i.status === 'Needs Repair'){
      var r = lastOf(i, ['Maintenance', 'Check In', 'Edit Asset']) || {};
      var who = r.employee || r.createdBy || '';
      return '<span class="tk bad">' + ic('alert-triangle', 20) + '</span><span><b>' + esc(r.notes || i.condition || 'Needs repair') + '</b><small>' + esc((who ? f.first(who) + (who.split(/\s+/)[1] ? ' ' + who.split(/\s+/)[1].charAt(0) + '.' : '') + ', ' : '') + f.when(r.date || i.lastDate)) + '</small></span>';
    }
    var loc = window.hqAssetLocation(i);
    return '<span class="tk">' + ic('home', 20) + '</span><span><b>' + esc(loc || 'Shop') + '</b><small>Condition: ' + esc(i.condition || 'Good') + '</small></span>';
  }
  function actHtml(i){
    var t = esc(i.tag), co = lastOf(i, ['Check Out']), menu = '<button type="button" class="fx-btn ghost ico" aria-label="More for ' + t + '" aria-haspopup="menu" onclick="event.stopPropagation();fdToolsMenu(event,\'' + t + '\')">' + ic('menu-dots', 18) + '</button>';
    if(i.status === 'Available') return '<button type="button" class="fx-btn ' + (FT.sel === i.tag ? 'primary' : 'soft') + '" onclick="event.stopPropagation();fdToolsOpen(\'' + t + '\',\'out\')">Check out</button>';
    if(i.status === 'Checked Out' && (isMe(i.employee, co && co.staff_id) || mgr())) return '<button type="button" class="fx-btn' + (isMe(i.employee, co && co.staff_id) ? '' : ' gx-notmine') + '" onclick="event.stopPropagation();fdToolsOpen(\'' + t + '\',\'return\')">' + ic('swap', 16) + 'Return</button>';
    if(i.status === 'Needs Repair') return '<button type="button" class="fx-btn ghost" aria-expanded="' + !!FT.open[i.tag] + '" onclick="event.stopPropagation();fdToolsDetail(\'' + t + '\')">Details</button>';
    return menu;
  }
  // Phones (css/pgx-gear.css): a coloured tile per tool and one status line (status tag, who or where, tag).
  var TILE = { washer: 'peach', ladder: 'butter', pole: 'sky', generator: 'peach', hose: 'mint', squeegee: 'mint', gutter: 'sky', harness: 'butter', tool: 'sky' };
  var TAG = { 'Available': ['ok', 'In the yard'], 'Checked Out': ['warn', 'Out'], 'On Truck': ['pri', 'On a truck'], 'Needs Repair': ['r', 'Needs repair'] };
  function tileHtml(i){ var g = F().itemIcon(i); return '<span class="gx-tl gx-' + (TILE[g] || 'sky') + '" aria-hidden="true">' + ic(g, 22) + '</span>'; }
  // Phones: Check out on tools in the yard, Return only on your own; everything else opens from a row tap.
  function phActHtml(i){
    var co = lastOf(i, ['Check Out']);
    var verb = i.status === 'Available' ? 'Check out' : i.status === 'Checked Out' && isMe(i.employee, co && co.staff_id) ? 'Return' : '';
    return (verb ? '<span class="kc-go">' + verb + '</span>' : '') + ic('chevron-right', 16);
  }
  function shortName(n){ var p = String(n || '').trim().split(/\s+/); return p[0] + (p[1] ? ' ' + p[1].charAt(0) + '.' : ''); }
  var EM = { ok: 'is-g', warn: 'is-y', pri: 'is-b', r: '' };
  function lineHtml(i){
    var p = TAG[i.status] || ['pri', i.status || 'Unknown'], co = lastOf(i, ['Check Out']), where;
    if(i.status === 'Checked Out') where = isMe(i.employee, co && co.staff_id) ? 'You' : shortName(i.employee || 'Someone');
    else if(i.status === 'On Truck') where = i.truck || 'A truck';
    else if(i.status === 'Needs Repair') where = ((lastOf(i, ['Maintenance', 'Check In', 'Edit Asset']) || {}).notes || '');
    else where = window.hqAssetLocation(i) || i.tag;
    return '<small class="gx-ln"><em class="' + EM[p[0]] + '">' + esc(p[1]) + '</em>' + (where ? '<span class="gx-wh">, ' + (i.status === 'On Truck' && i.truck ? '<span class="hq-plate">' + esc(where) + '</span>' : esc(where)) + '</span>' : '') + '</small>';
  }
  // Phones: the blue hero card (js/page-hero.js) with the tool count, what's out or broken, and the All / My tools /
  // Requests switch. The long tab row, scan, search and filters move into the More card under the list.
  var heroLast = null;
  function segOn(){ var rq = $('asset-requests'); if(rq && rq.style.display === 'block') return 2; var a = $('asset-all'); if(a && a.style.display === 'none') return -1; return FT.mine ? 1 : 0; }
  function heroRender(){
    if(!window.hqHero || document.documentElement.classList.contains('hq-rassets')) return;
    var body = document.querySelector('#assets .tool-body'), tabs = $('asset-tabs'); if(!body) return;
    var h = $('gx-eq-hero');
    if(!h){ h = document.createElement('div'); h.id = 'gx-eq-hero'; body.insertBefore(h, tabs || body.firstChild); }
    var all = items(), out = 0, fix = 0;
    all.forEach(function(i){ if(i.status === 'Checked Out') out++; else if(i.status === 'Needs Repair') fix++; });
    var n = all.length, from = heroLast == null ? 0 : heroLast, on = segOn();
    var seg = '<div class="gx-seg" role="tablist" aria-label="Show">' + [['all', 'All'], ['mine', 'My tools'], ['requests', 'Requests']].map(function(x, i){
      return '<button type="button" role="tab" aria-selected="' + (on === i) + '" class="' + (on === i ? 'on' : '') + '" onclick="fdToolsSeg(\'' + x[0] + '\',this)">' + x[1] + '</button>'; }).join('') +
      '<i class="gx-th" style="' + (on < 0 ? 'opacity:0' : 'transform:translateX(' + (on * 100) + '%)') + '"></i></div>';
    h.innerHTML = window.hqHero({ icon: 'tool', title: 'Equipment', sub: 'Tools and supplies', cls: 'gx-hero',
      // Lead with the job: what needs fixing first, then the plain count.
      body: (n ? (fix ? '<div class="pgh-big"><span id="gx-eq-n">' + fix + '</span><u>tool' + (fix === 1 ? ' needs' : 's need') + ' repair</u></div>' +
          '<div class="pgh-sub">' + n + ' tool' + (n === 1 ? '' : 's') + (out ? ', ' + out + ' checked out' : '') + '</div>'
        : '<div class="pgh-big"><span id="gx-eq-n">' + n + '</span><u>tool' + (n === 1 ? '' : 's') + ', all working</u></div>' +
          '<div class="pgh-sub">' + (out ? out + ' checked out right now' : 'Nothing checked out') + '</div>') +
        '<div class="pgh-acts">' + (window.HHScan ? '<button type="button" onclick="HHScan.open(\'sheet\')">' + ic('qr-code', 18) + 'Scan a tool</button>' : '') +
          (fix && mgr() ? '<button type="button" onclick="assetTab(\'maintenance\')">See repairs</button>' : '') + '</div>'
        // No tools at all: a sentence in place of "0 tools" and the "0 checked out" pill.
        : '<div class="gx-none"><div class="gx-say">No tools added yet</div><div class="pgh-sub">Add each tool once, then the team checks it out and back in here.</div></div>') + seg });
    var big = fix || n; if(n && from !== big && window.hqHero.phone()) window.hqHero.count($('gx-eq-n'), big, function(x){ return String(Math.round(x)); }, from);
    heroLast = fix || n;
  }
  window.fdToolsSeg = function(k, btn){
    var th = btn && btn.parentNode.querySelector('.gx-th'), i = k === 'mine' ? 1 : k === 'requests' ? 2 : 0;
    if(th){ th.style.opacity = ''; th.style.transform = 'translateX(' + (i * 100) + '%)'; }
    if(btn) btn.parentNode.querySelectorAll('button').forEach(function(b, j){ b.classList.toggle('on', j === i); b.setAttribute('aria-selected', String(j === i)); });
    setTimeout(function(){
      if(k === 'requests'){ FT.mine = false; window.assetTab('requests'); return; }
      FT.mine = k === 'mine'; window.assetTab('all');
    }, 200);
  };
  // The More card: the app's other tool pages and actions, reachable on phones without a tab row.
  function moreHtml(){
    var m = mgr(), rows = [['search', 'Search and filter', 'By name, tag or status', "fdToolsFind()"]];
    if(window.HHScan) rows.push(['qr-code', 'Scan a tool', 'Check it out or in from its label', "HHScan.open('sheet')"]);
    if(m) rows.push(['tag', 'Supplies', 'Levels and reorders', "assetTab('supplies')"], ['history', 'Activity log', 'Every check out and return', "assetTab('log')"], ['settings', 'Maintenance', 'Service and repairs', "assetTab('maintenance')"]);
    if(m && window.HHLabels) rows.push(['qr-code', 'Print labels', 'QR stickers for tools', 'HHLabels.openBatch()']);
    rows.push(['info', 'Tool rules', 'How we look after the gear', "assetTab('rules')"]);
    var open = !!FT.more;
    return '<button type="button" class="gx-morebtn" aria-haspopup="dialog" aria-expanded="' + open + '" onclick="fdToolsMore(true)">' + ic('menu-dots', 18) + 'Scan, search, supplies and more</button>' +
      '<div class="gx-scrim" onclick="fdToolsMore(false)"></div>' +
      '<section class="gx-msheet" role="dialog" aria-modal="true" aria-label="More for equipment"><div class="gx-ch"><h3>Equipment</h3><button type="button" class="gx-x" aria-label="Close" onclick="fdToolsMore(false)">' + ic('x', 18) + '</button></div>' +
      '<div class="gx-more">' + rows.map(function(r){
      return '<button type="button" class="gx-mrow" onclick="fdToolsMore(false);' + r[3] + '"><span class="gx-tl gx-sky" aria-hidden="true">' + ic(r[0], 20) + '</span><span class="gx-mt"><b>' + r[1] + '</b><small>' + r[2] + '</small></span>' + ic('chevron-right', 18) + '</button>';
    }).join('') + '</div></section>';
  }
  window.fdToolsMore = function(on){
    FT.more = !!on; var r = root(); if(!r) return;
    r.classList.toggle('gx-msheet-open', FT.more); document.body.classList.toggle('gx-sheet-open', FT.more);
    var b = r.querySelector('.gx-morebtn'); if(b) b.setAttribute('aria-expanded', String(FT.more));
    if(FT.more){ var x = r.querySelector('.gx-msheet .gx-mrow'); if(x) setTimeout(function(){ x.focus({ preventScroll: true }); }, 30); }
  };
  window.fdToolsFind = function(){
    var r = root(); if(!r) return; r.classList.toggle('gx-find');
    if(r.classList.contains('gx-find')){ var q = $('fd-tl-q'); if(q){ q.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(function(){ q.focus({ preventScroll: true }); }, 250); } }
  };
  // Phones: the floating button adds a tool (managers) or scans one.
  window.hqAssetsFab = function(){
    try{ if(mgr()) return { label: 'Add tool', icon: 'plus', run: function(){ window.assetTab('add'); } }; }catch(e){}
    return window.HHScan ? { label: 'Scan tool', icon: 'qr-code', run: function(){ HHScan.open('sheet'); } } : null;
  };
  var fabSet = '';
  function fabPaint(){ if(document.documentElement.classList.contains('hq-rassets')) return; var f = window.hqAssetsFab(), k = f ? f.label : ''; if(k === fabSet || !window.hhFab) return; fabSet = k; var rq = $('asset-requests'); if(rq && rq.style.display === 'block') return; window.hhFab('assets', f); }
  function detailHtml(i){
    var h = (i.history || []).slice(-6).reverse();
    return '<div class="tl-detail" id="fd-tl-d-' + esc(i.tag) + '">' + (i.notes ? '<div>' + esc(i.notes) + '</div>' : '') +
      '<ul>' + h.map(function(e){ return '<li><strong>' + esc(e.type || 'Update') + '</strong> <span>' + esc(F().when(e.date, e.ts, true)) + (e.employee ? ', ' + esc(e.employee) : '') + (e.condition ? ', ' + esc(e.condition) : '') + (e.location ? ', kept at ' + esc(e.location) : '') + (e.notes ? ', ' + esc(e.notes) : '') + '</span></li>'; }).join('') + '</ul>' +
      (typeof assetFileLinks === 'function' ? assetFileLinks(i.files) : '') + '</div>';
  }
  // The list card (Home style, css/pp-cards.css): a label, one headline (what needs attention), a dot legend of where
  // the tools are, then the tools as soft rows. Laptops keep the column heads and the row actions inside it.
  function cardHead(){
    var all = items(), c = { 'Available': 0, 'Checked Out': 0, 'On Truck': 0, 'Needs Repair': 0 };
    all.forEach(function(i){ if(i.status in c) c[i.status]++; });
    var go = mgr() ? '<button type="button" class="pc-go" onclick="assetTab(\'add\')">Add tool' + ic('chevron-right', 15) + '</button>' : '';
    if(!all.length) return '<div class="pc-top"><span class="pc-l">All tools</span>' + go + '</div><div class="pc-h">No tools yet</div><div class="pc-s">' + (mgr() ? 'Add each tool once, then the team checks it out and back in here.' : 'A manager adds the company’s tools here.') + '</div>';
    if(FT.mine){
      var n = mine().length;
      return '<div class="pc-top"><span class="pc-l">My tools</span></div><div class="pc-h">' + (n ? n + ' <small>with you</small>' : 'Nothing checked out') + '</div><div class="pc-s">' + (n ? 'Return ' + (n === 1 ? 'it' : 'them') + ' at the end of the day.' : 'Tools you check out show up here.') + '</div>';
    }
    var fix = c['Needs Repair'], out = c['Checked Out'];
    var head = fix ? fix + ' <small>need' + (fix === 1 ? 's' : '') + ' repair</small>' : out ? out + ' <small>checked out</small>' : 'All in the yard';
    var lg = [['is-g', c['Available'] + ' in the yard'], ['', c['On Truck'] + ' on a truck'], ['is-y', out + ' out'], ['is-r', fix + ' to fix']].filter(function(x, k){ return k !== 1 || c['On Truck']; });
    return '<div class="pc-top"><span class="pc-l">All tools</span></div><div class="pc-h">' + head + '</div>' +
      '<div class="pc-lg">' + lg.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>';
  }
  function listHtml(){
    var list = shown(), total = items().length;
    if(!total) return cardHead();
    return cardHead() + '<div class="tl-head" aria-hidden="true"><span>Item</span><span>Status</span><span>Where / who</span><span></span></div>' +
      (list.length ? '<div class="pc-rows tl-rows">' + list.map(function(i){
        var t = esc(i.tag);
        return '<div class="tl-row' + (FT.sel === i.tag ? ' sel' : '') + '" data-tag="' + t + '" role="button" tabindex="0" aria-label="' + esc((i.asset || i.tag) + ', ' + (PILL[i.status] || [0, i.status])[1]) + '" onclick="fdToolsRow(\'' + t + '\')" onkeydown="if(event.key===\'Enter\'&&event.target===this)fdToolsRow(\'' + t + '\')">' +
          '<span class="tl-item">' + tileHtml(i) + '<span class="gl">' + ic(F().itemIcon(i), 22) + '</span><span><strong>' + esc(i.asset || 'Unnamed tool') + '</strong><small>' + t + ', ' + esc(i.category || 'Other') + '</small>' + lineHtml(i) + '</span></span>' +
          '<span class="tl-st">' + pill(i.status) + '</span><span class="tl-where">' + whereHtml(i) + '</span><span class="tl-act">' + actHtml(i) + '</span><span class="gx-act">' + phActHtml(i) + '</span></div>' + (FT.open[i.tag] ? detailHtml(i) : '');
      }).join('') + '</div>' : FT.mine && !FT.q && !FT.status && !FT.cat ? '' : '<div class="pc-s tl-none"><b>Nothing matches.</b> Try another search or filter.</div>') +
      '<div class="tl-foot"><span>Showing ' + list.length + ' of ' + total + '</span><span>Tap a row for details' + (mgr() ? '; ⋯ for edit, truck and QR' : '') + '</span></div>';
  }
  function mgrHtml(){
    var scan = window.HHScan ? '<button type="button" class="fx-btn primary" onclick="HHScan.open(\'sheet\')">' + ic('qr-code', 18) + 'Scan tool</button>' : '';
    if(!mgr()) return scan;
    return scan + '<button type="button" class="fx-btn" onclick="assetTab(\'add\')" aria-label="Add tool">' + ic('plus', 18) + '<span class="lbl">Add tool</span></button>' +
      '<button type="button" class="fx-btn" onclick="assetTab(\'maintenance\')" aria-label="Maintenance">' + ic('settings', 18) + '<span class="lbl">Maintenance</span></button>' +
      (window.HHLabels ? '<button type="button" class="fx-btn" onclick="HHLabels.openBatch()" aria-label="Print labels">' + ic('qr-code', 18) + '<span class="lbl">Print labels</span></button>' : '');
  }

  // ---------- side panel ----------
  function trucksList(){ return F() ? F().trucks(FT.insp || []) : []; }
  function staffOpts(sel){
    var u = me(), rows = (window.fieldStaffCache || []);
    var opts = [{ v: u.username || '', n: (u.username || 'Me') + ' (you)' }].concat(rows.filter(function(s){ return s.user_id !== u.uid; }).map(function(s){ return { v: s.display_name, n: s.display_name }; }));
    return opts.map(function(o){ return '<option value="' + esc(o.v) + '"' + (norm(o.v) === norm(sel) ? ' selected' : '') + '>' + esc(o.n) + '</option>'; }).join('');
  }
  function panelHtml(){
    var i = inv()[FT.sel]; if(!i) return '';
    var f = F(), t = esc(i.tag), ret = lastOf(i, ['Check In']), month = assetToday().slice(0, 7);
    var outs = (i.history || []).filter(function(e){ return e.type === 'Check Out' && String(e.date || '').slice(0, 7) === month; }).length;
    var loc = window.hqAssetLocation(i);
    var head = '<div class="tl-p-h"><span class="gl">' + ic(f.itemIcon(i), 26) + '</span><div><strong id="fd-tl-p-t">' + esc(i.asset || 'Unnamed tool') + '</strong><small>' + t + ', ' + esc(i.category || 'Other') + '</small></div><button type="button" class="fx-btn ghost" aria-label="Close" onclick="fdToolsClose()">' + ic('x', 18) + '</button></div>' +
      '<div class="tl-facts"><div><span>Last returned</span><b>' + (ret ? esc(f.when(ret.date)) + (ret.employee ? ', ' + esc(f.first(ret.employee)) : '') : '—') + '</b></div><div><span>Condition</span><b>' + esc(i.condition || 'Good') + '</b></div>' +
      '<div><span>Out this month</span><b>' + outs + ' time' + (outs === 1 ? '' : 's') + '</b></div><div><span>Location</span><b>' + esc(loc || 'Shop') + '</b>' + (mgr() ? '<button type="button" class="fx-link" onclick="fdToolsLocation(\'' + t + '\')">Edit</button>' : '') + '</div></div>';
    var cond = function(){ return '<div class="fx-field"><span class="lbl" id="fd-tl-cond-l">' + (FT.mode === 'out' ? 'Condition as it leaves' : 'Condition coming back') + '</span><div class="fx-seg tl-cond" role="radiogroup" aria-labelledby="fd-tl-cond-l">' + [['Good', 'Good'], ['Fair', 'Fair'], ['Poor', 'Poor'], ['Needs Repair', 'Repair']].map(function(c){ var on = FT.cond === c[0]; return '<button type="button" role="radio" aria-checked="' + on + '" class="' + (on ? 'on' : '') + '" onclick="fdToolsCond(\'' + c[0] + '\')">' + c[1] + '</button>'; }).join('') + '</div></div>'; };
    var photo = function(need){ return '<label class="tl-drop">' + (FT.photo ? '<img src="' + esc(FT.photoUrl || '') + '" alt="">' : ic('camera', 22)) + '<span>' + (FT.photo ? esc(FT.photo.name || 'Photo added') + '<small>Tap to change</small>' : 'Add a photo<small>' + (need ? 'Needed when something’s off' : 'Optional unless something’s off') + '</small>') + '</span><input type="file" id="fd-tl-file" accept="image/*" capture="environment" aria-label="Add a photo" onchange="fdToolsPhoto(this)"></label>'; };
    var body = '', foot = '';
    if(FT.mode === 'out'){
      var tr = trucksList();
      body = '<div class="fx-field"><label for="fd-tl-who">Who’s taking it?</label>' + (mgr() ? '<select class="fx-input" id="fd-tl-who" onchange="fdToolsWho(this.value)">' + staffOpts(FT.who) + '</select>' : '<div class="md-who" style="margin:0"><span class="fx-av">' + esc(f.initials(me().username)) + '</span><div><strong>' + esc(me().username || '') + ' <span class="fx-muted">(you)</span></strong></div></div>') + '</div>' +
        (tr.length ? '<div class="fx-field"><span class="lbl" id="fd-tl-tr-l">Going on <span class="fx-muted">Optional</span></span><div class="tl-trucks" role="radiogroup" aria-labelledby="fd-tl-tr-l">' + tr.map(function(x){
          var st = f.state(x.name, FT.pw || [], FT.insp || []), on = FT.truck === x.name;
          return '<button type="button" role="radio" aria-checked="' + on + '" class="' + (on ? 'on' : '') + '"' + (st.shop ? ' disabled title="In the shop"' : '') + ' onclick="fdToolsTruck(this.getAttribute(\'data-t\'))" data-t="' + esc(x.name) + '">' + (on ? ic('pickup', 16) : '') + esc(x.name) + '</button>';
        }).join('') + '</div></div>' : '') + cond() + photo(FT.cond !== 'Good');
      foot = '<button type="button" class="fx-btn primary lg" id="fd-tl-go" onclick="fdToolsSubmit()">Check out ' + t + '</button><p class="tl-rule">Every tool is checked out before it leaves the shop or truck.</p>';
    }else if(FT.mode === 'return'){
      body = '<div class="fx-field"><span class="lbl">Returning</span><div class="md-who" style="margin:0"><span class="fx-av">' + esc(f.initials(i.employee)) + '</span><div><strong>' + esc(i.employee || '—') + (isMe(i.employee) ? ' <span class="fx-muted">(you)</span>' : '') + '</strong><small>Goes back to ' + esc(loc || 'the shop') + '</small></div></div></div>' + cond() +
        '<div class="fx-field"><label for="fd-tl-note">Note ' + (FT.cond === 'Good' ? '<span class="fx-muted">Optional</span>' : '<span class="fx-muted">What’s wrong?</span>') + '</label><textarea class="fx-input" id="fd-tl-note" rows="2" placeholder="' + (FT.cond === 'Good' ? 'Anything to report?' : 'Describe the damage or what’s missing') + '" oninput="fdToolsNote(this.value)">' + esc(FT.note) + '</textarea></div>' + photo(FT.cond !== 'Good');
      foot = '<button type="button" class="fx-btn primary lg" id="fd-tl-go" onclick="fdToolsSubmit()">Return ' + t + '</button><p class="tl-rule">Damaged or poor-condition tools need a note and photo.</p>';
    }else{
      var h = (i.history || []).slice(-5).reverse();
      body = '<div class="fx-field"><span class="lbl">Status</span><div>' + pill(i.status) + '</div></div><div class="fx-field"><span class="lbl">Recent history</span><ul class="tl-p-hist">' + h.map(function(e){ return '<li>' + esc(e.type || 'Update') + ' <span>· ' + esc(f.when(e.date, e.ts, true)) + (e.employee ? ', ' + esc(e.employee) : '') + (e.notes ? ', ' + esc(e.notes) : '') + '</span></li>'; }).join('') + '</ul></div>';
      foot = mgr() ? '<button type="button" class="fx-btn" onclick="assetLogMaintenanceFor(\'' + t + '\')">' + ic('settings', 18) + 'Log maintenance</button>' : '';
    }
    return '<div class="tl-panel-scrim" onclick="fdToolsClose()"></div><aside class="fx-card tl-panel" role="dialog" aria-labelledby="fd-tl-p-t">' + head + '<div class="tl-p-b">' + body + '</div>' + (foot ? '<div class="tl-p-f">' + foot + '</div>' : '') + '</aside>';
  }

  // ---------- render ----------
  function root(){ return $('asset-all'); }
  function render(){
    var r = root(); if(!r || !F() || reactOn()) return;
    F().watch(r);
    heroRender(); fabPaint();
    if(!$('fd-tl-grid')) shell(r);
    $('fd-tl-more').innerHTML = moreHtml();
    $('fd-tl-mine').innerHTML = mineHtml();
    $('fd-tl-mgr').innerHTML = mgrHtml();
    $('fd-tl-chips').innerHTML = chipsHtml();
    $('fd-tl-list').innerHTML = listHtml();
    renderPanel();
    var b = $('fd-my-count'); if(b){ var n = mine().length; b.textContent = n ? String(n) : ''; }
  }
  function renderPanel(){
    var side = $('fd-tl-side'), grid = $('fd-tl-grid'); if(!side) return;
    if(FT.sel && !inv()[FT.sel]) FT.sel = '';
    side.innerHTML = FT.sel ? panelHtml() : '';
    grid.classList.toggle('no-panel', !FT.sel);
    document.body.classList.toggle('fd-sheet-open', !!FT.sel && root().classList.contains('fd-lt900'));
  }
  function visible(){ var r = root(); return r && r.style.display !== 'none' && r.offsetParent !== null; }

  // ---------- actions ----------
  window.fdToolsSearch = function(v){ FT.q = v; $('fd-tl-list').innerHTML = listHtml(); };
  window.fdToolsStatus = function(s){ FT.status = FT.status === s ? '' : s; render(); };
  window.fdToolsCat = function(c){ FT.cat = FT.cat === c ? '' : c; render(); };
  window.fdToolsDetail = function(tag){ FT.open[tag] = !FT.open[tag]; $('fd-tl-list').innerHTML = listHtml(); };
  window.fdToolsRow = function(tag){
    var i = inv()[tag]; if(!i) return;
    var co = lastOf(i, ['Check Out']);
    if(i.status === 'Available') return window.fdToolsOpen(tag, 'out');
    if(i.status === 'Checked Out' && (isMe(i.employee, co && co.staff_id) || mgr())) return window.fdToolsOpen(tag, 'return');
    window.fdToolsOpen(tag, 'info');
  };
  window.fdToolsOpen = function(tag, mode){
    tag = String(tag || '').toUpperCase();
    var opener = document.activeElement;
    FT.sel = tag; FT.mode = mode || 'info'; FT.cond = 'Good'; FT.note = ''; FT.photo = null; FT.photoUrl = ''; FT.who = me().username || ''; FT.truck = '';
    if(FT.mode === 'out') FT.truck = todaysTruck();
    loadSide().then(function(){ if(FT.sel === tag && FT.mode === 'out' && !FT.truck){ FT.truck = todaysTruck(); renderPanel(); } });
    if(mgr() && typeof fieldStaffList === 'function') fieldStaffList().then(function(){ if(FT.sel === tag && FT.mode === 'out') renderPanel(); });
    FT.opener = opener;
    render();
    var r = root();
    if(r && r.classList.contains('fd-lt900')){ var go = $('fd-tl-go') || document.querySelector('.tl-panel .fx-btn'); if(go) setTimeout(function(){ go.focus({ preventScroll: true }); }, 30); }
    else { var p = document.querySelector('.tl-panel'); if(p && p.getBoundingClientRect().top < 0) p.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  };
  window.fdToolsClose = function(){ FT.sel = ''; render(); if(FT.opener && FT.opener.focus && document.contains(FT.opener)) FT.opener.focus(); };
  window.fdToolsCond = function(c){ FT.cond = c; renderPanel(); };
  window.fdToolsTruck = function(t){ FT.truck = FT.truck === t ? '' : t; renderPanel(); };
  window.fdToolsWho = function(v){ FT.who = v; };
  window.fdToolsNote = function(v){ FT.note = v; };
  window.fdToolsPhoto = function(input){
    var f = input.files && input.files[0]; if(!f) return;
    FT.photo = f; try{ FT.photoUrl = URL.createObjectURL(f); }catch(e){ FT.photoUrl = ''; }
    // Keep the chosen file on a live input for assetUploadFiles: re-render, then put the same FileList back.
    var files = input.files; renderPanel(); var n = $('fd-tl-file'); try{ if(n) n.files = files; }catch(e){}
  };
  // The truck this person is on today (their open PW Hours start), for "Going on".
  function todaysTruck(){
    var pw = FT.pw || [], u = me(), t = assetToday(), s = null;
    pw.forEach(function(p){ if(p.type === 'Start' && p.date === t && isMe(p.employee, p.staff_id) && (!s || (p.ts || 0) > (s.ts || 0))) s = p; });
    if(!s) return '';
    var ended = pw.some(function(p){ return p.type === 'End' && p.date === t && p.truck === s.truck && (p.ts || 0) > (s.ts || 0); });
    return ended ? '' : s.truck;
  }
  var sideLoad = null;
  function loadSide(){
    if(!sideLoad) sideLoad = Promise.all([
      HubDB.getMap('hub_pw_logs').catch(function(){ return {}; }),
      HubDB.getMap('hub_truck_inspections').catch(function(){ return {}; }),
      F() ? F().loadFleet().catch(function(){ return null; }) : null
    ]).then(function(r){ FT.pw = Object.values(r[0]).filter(Boolean); FT.insp = Object.values(r[1]).filter(Boolean); setTimeout(function(){ sideLoad = null; }, 60000); });
    return sideLoad;
  }
  function baseEvent(i, extra){
    return Object.assign({ id: Date.now() + '-' + Math.random().toString(36).slice(2), tag: i.tag, asset: i.asset || '', category: i.category || 'Other', date: assetToday(),
      lastService: i.lastService || '', nextService: i.nextService || '', serviceInterval: i.serviceInterval || '', hours: i.hours || '', ts: Date.now(), createdBy: assetCurrentUserName() }, extra);
  }
  // Check a tool out or back in, with no screen attached (the React Equipment page calls this too).
  // o: { tag, mode: 'out' | 'return', who, cond, truck, note, files: [File] }. Returns the saved event.
  function plain(m){ var e = new Error(m); e.plain = true; return e; }
  async function saveMove(o){
    var i = inv()[String(o.tag || '').toUpperCase()]; if(!i) throw plain('That tool wasn’t found. Refresh and try again.');
    var cond = o.cond || 'Good', note = String(o.note || '').trim();
    if(o.mode === 'return' && cond !== 'Good' && !note) throw plain('Add a note about what’s wrong.');
    if(o.mode === 'out' && i.status !== 'Available' && i.status !== 'On Truck') throw plain(i.tag + ' isn’t available right now.');
    var e;
    if(o.mode === 'out'){
      var who = mgr() ? (o.who || me().username) : me().username, sid = '';
      if(norm(who) === norm(me().username)) sid = me().uid || '';
      else { var s = (window.fieldStaffCache || []).filter(function(r){ return norm(r.display_name) === norm(who); })[0]; if(s) sid = s.user_id; }
      e = baseEvent(i, { type: 'Check Out', status: 'Checked Out', employee: who, condition: cond, notes: note, files: [] });
      if(sid) e.staff_id = sid;
      if(o.truck) e.goingOn = o.truck;
    }else{
      var bad = cond === 'Poor' || cond === 'Needs Repair';
      e = baseEvent(i, { type: 'Check In', status: bad ? 'Needs Repair' : 'Available', employee: i.employee || '', condition: cond, notes: note, files: [] });
    }
    if(o.files && o.files.length) e.files = await assetUploadList(o.files, e.id, i.tag);
    await assetSaveEntry(e);
    return e;
  }
  // Managers: where a tool is kept (an Edit Asset entry that repeats its details and adds location).
  async function saveLocation(tag, v){
    if(!mgr()) throw plain('Only managers can change where a tool is kept.');
    var i = inv()[String(tag || '').toUpperCase()]; if(!i) throw plain('That tool wasn’t found. Refresh and try again.');
    v = String(v || '').trim(); if(!v) throw plain('Type where it’s kept.');
    var e = baseEvent(i, { id: 'asset-edit-' + Date.now(), type: 'Edit Asset', status: i.status || 'Available', employee: i.employee || '', condition: i.condition || 'Good', notes: i.notes || '', location: v });
    await assetSaveEntry(e);
    return e;
  }
  window.fdToolsData = { save: saveMove, setLocation: saveLocation, lastOf: lastOf, isMe: isMe, mine: function(){ return mine(); }, items: function(){ return items(); },
    todaysTruck: function(pw){ var keep = FT.pw; FT.pw = pw || []; try{ return todaysTruck(); } finally { FT.pw = keep; } } };
  // While the React Equipment page is on (html.hq-rassets, src/assets/mode.js) this file draws nothing.
  function reactOn(){ return document.documentElement.classList.contains('hq-rassets'); }
  window.fdToolsSubmit = async function(){
    if(FT.busy) return;
    var i = inv()[FT.sel]; if(!i) return;
    var btn = $('fd-tl-go'), label = btn ? btn.textContent : '';
    if(FT.mode === 'return' && FT.cond !== 'Good' && !String(FT.note || '').trim()){ hhToast('Add a note about what’s wrong.', 'error'); var n = $('fd-tl-note'); if(n) n.focus(); return; }
    if(FT.mode === 'out' && i.status !== 'Available' && i.status !== 'On Truck'){ hhToast(i.tag + ' isn’t available right now.', 'error'); return; }
    FT.busy = true; if(btn){ btn.disabled = true; btn.textContent = 'Saving…'; }
    try{
      var fl = $('fd-tl-file') && $('fd-tl-file').files ? Array.from($('fd-tl-file').files) : [];
      var e = await saveMove({ tag: i.tag, mode: FT.mode, who: FT.who, cond: FT.cond, truck: FT.truck, note: FT.note, files: fl });
      (window.pwShowToast || hhToast)(FT.mode === 'out' ? '✓ ' + i.tag + ' checked out to ' + e.employee + (e.goingOn ? ', ' + e.goingOn : '') : '✓ ' + i.tag + ' returned' + (e.status === 'Needs Repair' ? ', flagged for repair' : ''), 'green');
      FT.sel = ''; FT.busy = false;
      try{ assetRenderAll(); }catch(x){ render(); }
    }catch(err){
      FT.busy = false; if(btn){ btn.disabled = false; btn.textContent = label; }
      (window.hhNotice || alert)('Couldn’t save: ' + (err && err.message || ''));
    }
  };
  // Managers: where the tool is kept. An Edit Asset entry that repeats the tool's details and adds location.
  window.fdToolsLocation = function(tag){
    if(!mgr()){ hhNotice('Only managers can change where a tool is kept.'); return; }
    var i = inv()[String(tag || '').toUpperCase()]; if(!i) return;
    var d = $('fd-loc-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'fd-loc-dlg'; d.className = 'sa-dialog fd-view'; d.hidden = true; document.body.appendChild(d); d.addEventListener('click', function(e){ if(e.target === d) truckCloseDialog(d); }); }
    var known = {}; items().forEach(function(x){ var l = window.hqAssetLocation(x); if(l) known[l] = 1; });
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fd-loc-t"><div class="sa-dialog-head"><h5 id="fd-loc-t">Where is ' + esc(i.tag) + ' kept?</h5><button type="button" class="m-icon-btn" aria-label="Close" data-x>' + ic('x', 22) + '</button></div>' +
      '<form class="sa-dialog-body" novalidate><div class="fx-field"><label for="fd-loc-in">Location</label><input class="fx-input field-input" id="fd-loc-in" list="fd-loc-list" maxlength="60" placeholder="e.g. Shop, rack B" value="' + esc(window.hqAssetLocation(i)) + '"><datalist id="fd-loc-list">' + Object.keys(known).sort().map(function(l){ return '<option value="' + esc(l) + '">'; }).join('') + '</datalist></div>' +
      '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary">Save location</button></div></form></div>';
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = function(){ truckCloseDialog(d); }; });
    d.querySelector('form').onsubmit = async function(ev){
      ev.preventDefault();
      var v = $('fd-loc-in').value.trim(); if(!v){ $('fd-loc-in').focus(); return; }
      var sb = d.querySelector('[type=submit]'); sb.disabled = true;
      try{
        await saveLocation(i.tag, v);
        truckCloseDialog(d); (window.pwShowToast || hhToast)('✓ ' + i.tag + ' is kept at ' + v, 'green'); assetRenderAll();
      }catch(err){ sb.disabled = false; hhNotice('Couldn’t save the location: ' + (err && err.message || '')); }
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var x = $('fd-loc-in'); if(x){ x.focus(); x.select(); } }, 40);
  };
  // Row menu: the usual one (edit, assign, truck, maintenance, history, QR) plus Set location and Check in for managers.
  window.fdToolsMenu = function(ev, tag){
    var m = mgr();
    saOpenRowMenu(ev, tag, m ? 1 : 0);
    var menu = $('sa-row-menu'); if(!menu) return;
    menu.querySelectorAll('button').forEach(function(b){ if(/saToggleDetail/.test(b.getAttribute('onclick') || '')) b.setAttribute('onclick', 'saCloseRowMenu();fdToolsDetail(\'' + esc(tag) + '\')'); });
    if(m){
      var add = function(icon, text, fn){ var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.innerHTML = ic(icon, 18) + '<span>' + text + '</span>'; b.onclick = function(){ saCloseRowMenu(); fn(); }; menu.insertBefore(b, menu.children[1] || null); };
      var i = inv()[tag];
      add('home', 'Set location', function(){ window.fdToolsLocation(tag); });
      if(i && i.status === 'Checked Out') add('swap', 'Check it in', function(){ window.fdToolsOpen(tag, 'return'); });
    }
  };
  // Older links (My Tools "Return", dashboard) open the return panel here.
  window.fdToolsReturn = function(tag){ if(typeof assetTab === 'function') assetTab('all'); window.fdToolsOpen(tag, 'return'); };

  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && FT.more){ window.fdToolsMore(false); return; } });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && FT.sel && visible() && !document.querySelector('.sa-dialog:not([hidden])')) window.fdToolsClose(); });
  // Re-render with the rest of Tools & Equipment (assetRenderAll runs after every load and save).
  function hook(){
    var prev = window.assetRenderAll;
    if(typeof prev !== 'function' || prev.__fd) return;
    var wrapped = function(){ var r = prev.apply(this, arguments); try{ render(); }catch(e){ console.warn('Hero HQ: tools list', e); } return r; };
    wrapped.__fd = 1; window.assetRenderAll = wrapped;
    try{ assetRenderAll = wrapped; }catch(e){}
  }
  hook();
  // Phones: "My tools" is the same list filtered to yours, under the hero's switch; the hero follows every tab change.
  function wrapTab(){
    var prev = window.assetTab; if(typeof prev !== 'function' || prev.__gx) return;
    var w = function(tab){
      if(window.hqHero && window.hqHero.phone() && tab === 'my-tools'){ FT.mine = true; tab = 'all'; }
      else if(tab !== 'all') FT.mine = false;
      var out = prev.apply(this, [tab].concat([].slice.call(arguments, 1)));
      setTimeout(heroRender, 0);
      return out;
    };
    w.__gx = 1; w.__eq = prev.__eq; window.assetTab = w;
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(wrapTab, 0); }); else setTimeout(wrapTab, 0);
  window.addEventListener('load', wrapTab);
  // Phones: the rows rise in once each time the screen opens (css/pgx-gear.css .gx-in), not on every re-render.
  (function(){
    function go(){
      var s = $('assets'); if(!s || !window.MutationObserver) return;
      var was = s.classList.contains('active');
      new MutationObserver(function(){ var now = s.classList.contains('active'); if(now && !was){ var l = $('fd-tl-list'); if(l){ l.classList.add('gx-in'); setTimeout(function(){ l.classList.remove('gx-in'); }, 900); } } was = now; }).observe(s, { attributes: true, attributeFilter: ['class'] });
    }
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  })();
  if(F()) F().onChange(function(){ if(visible()) render(); });
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ hook(); render(); }); else render();
})();
