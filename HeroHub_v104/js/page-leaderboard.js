// Hero HQ Leaderboard (mockup V.lb, "leaderboard v3"): a blue hero card with the period tabs, the viewer's banner,
// their stats and where their points came from, a countdown and a 3D podium; then a white list sheet with everyone.
// Replaces lbRender from preload.js; keeps its period tabs, Log a win sheet and manager clean-up.
// Points come from the database's hub_points() through window.hqPoints (js/preload.js), so the board, Home, Tech of
// the Month and the shop TV agree. The ways to score are window.hqPointKinds.
(function(){
  'use strict';
  var esc = function(v){ return lbEscape(v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; };
  // Initials from letters only: each word loses anything that isn't a letter (markup, brackets, punctuation) first.
  var init = function(n){ return String(n || '').trim().split(/\s+/).map(function(x){ return x.replace(/[^\p{L}]+/gu, ''); }).filter(Boolean).slice(0, 2).map(function(x){ return x[0]; }).join('').toUpperCase() || '?'; };
  var reduced = function(){ return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var CATS = [['overall', 'Overall'], ['star5', '5★'], ['upsell', 'Upsells'], ['asked', 'Asked for']];
  var CAT_ARIA = { star5: 'Five-star reviews', upsell: 'Upsells', asked: 'Asked for by name' };
  var PERIODS = [['week', 'Weekly'], ['month', 'Monthly'], ['all', 'All time']];
  var WAYS = 'Points come from approved upsells, five-star reviews, customers asking for you, clean weeks, photos and compliments.';
  function kinds(){ return window.hqPointKinds || []; }
  function kind(k){ return kinds().filter(function(x){ return x[0] === k; })[0] || [k, k, 0, '--m-text-3']; }
  // The parts of a total, upsell dollars counted with upsells: [key, short name, colour].
  var SHORT = { upsell: 'Upsells', star5: '5★ reviews', asked: 'Asked for', clean: 'Clean weeks', photo: 'Photos', compliment: 'Compliments' };
  function parts(){ return kinds().filter(function(x){ return x[0] !== 'dollar'; }).map(function(x){ return [x[0], SHORT[x[0]] || x[1], 'var(' + x[3] + ')']; }); }
  // One "How points work" line per way to score; the upsell line carries the $100 point.
  function wayLines(){
    var d = kind('dollar');
    return kinds().filter(function(x){ return x[0] !== 'dollar'; }).map(function(x){
      return [x, x[0] === 'upsell' ? ' + ' + d[2] + ' per $100' : ''];
    });
  }
  var WAY_DESC = { star5: 'A customer names you in a five-star review', asked: 'A customer asks for you when they book', clean: 'No touch-ups on your jobs, 3 or more days worked', photo: 'Your before-and-after shots get posted', compliment: 'A customer calls or writes in to thank you' };
  var AVC = ['#FFE1A8', '#C9EFE6', '#FBD3DD', '#D3E8FA', '#FFE7C2', '#DDE5EE', '#CDEBD3', '#FAD9C7'];
  var CROWN_PATH = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor"/></svg>';
  var PODY = { p2: 52, p1: 14, p3: 80 };
  var lastKey = '';

  function avc(name){ var h = 0, s = String(name || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return AVC[h % AVC.length]; }
  function avp(p, cls){ return '<span class="lb-avp' + (cls ? ' ' + cls : '') + '" style="--avc:' + avc(p.name) + '" aria-hidden="true">' + esc(init(p.name)) + '</span>'; }
  function sortKey(){ return CATS.some(function(c){ return c[0] === lbSort; }) ? lbSort : 'overall'; }
  function val(p, c){ return c === 'overall' ? p.t : p.p[c]; }
  function n(v){ return Number(v || 0).toLocaleString(); }

  // Period windows in New York time (window.hqPointRange): weeks Monday to Sunday, months from the 1st.
  // prev is the period before, for movement; all time has none.
  function windows(){
    var r = window.hqPointRange(lbPeriod, 0);
    if(lbPeriod === 'all') return { start: r.from.getTime(), end: r.to.getTime(), prev: null };
    var b = window.hqPointRange(lbPeriod, 1);
    return { start: r.from.getTime(), end: r.to.getTime(), prev: [b.from.getTime(), b.to.getTime()] };
  }
  // hub_points rows as the board's people: { key, name, p: points per part (see parts()), t: total }.
  function toRows(list){
    var pts = function(k){ return kind(k)[2]; };
    return (list || []).map(function(r){
      var p = { upsell: r.upsells * pts('upsell') + r.dollar_pts * pts('dollar'), star5: r.reviews * pts('star5'), asked: r.asked * pts('asked'),
        clean: r.clean_weeks * pts('clean'), photo: r.photos * pts('photo'), compliment: r.compliments * pts('compliment') };
      return { key: 'id:' + r.staff_id, name: r.name, p: p, t: r.total };
    }).filter(function(r){ return r.t > 0; });
  }
  function points(from, to){ return window.hqPoints(new Date(from), new Date(to)).then(toRows); }
  function rank(rows, c){ return rows.slice().sort(function(a, b){ return val(b, c) - val(a, c) || b.t - a.t || String(a.name).localeCompare(String(b.name)); }); }
  function findMe(rows){
    var myId = String((window.authUser && authUser.uid) || '').toLowerCase(), myName = (window.authUser && authUser.username) || '';
    for(var i = 0; i < rows.length; i++){ if(myId ? rows[i].key === 'id:' + myId : (myName && rows[i].name === myName)) return i; }
    return -1;
  }
  function moveOf(p, i, prevRank){
    if(!prevRank) return null;
    var was = prevRank[p.key]; if(!was) return 'new';
    return was - (i + 1);
  }

  // Phone rows: an arrow when someone moved since the last period (nothing for the same place or someone new).
  function moveChip(mv){
    if(typeof mv !== 'number' || !mv) return '';
    return '<span class="lbp-mv ' + (mv > 0 ? 'up' : 'dn') + '" title="' + (mv > 0 ? 'Up ' + mv : 'Down ' + (-mv)) + ' since last ' + lbPeriod + '">' + (mv > 0 ? '▲' + mv : '▼' + (-mv)) + '</span>';
  }
  function countdown(){
    if(lbPeriod === 'all') return ic('medal', 16) + '<span>Since Hero HQ started</span>';
    var w = windows(), m = Math.max(0, Math.floor((w.end - Date.now()) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = m % 60, z = function(x){ return String(x).padStart(2, '0'); };
    return ic('clock-hour-4', 16) + '<span><span class="lb-cdl">' + (lbPeriod === 'week' ? 'Week' : 'Month') + ' ends in </span><b>' + z(d) + 'd ' + z(h) + 'h ' + z(mi) + 'm</b></span>';
  }
  if(!window.__lbCdTimer) window.__lbCdTimer = setInterval(function(){ var c = document.getElementById('lb-cd'); if(c && lbPeriod !== 'all') c.innerHTML = countdown(); }, 30000);

  function podiumSVG(){
    return '<svg class="lb-pods" viewBox="0 0 360 200" preserveAspectRatio="none" aria-hidden="true"><defs>'
      + '<linearGradient id="lb-pf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset="1" stop-color="#fff" stop-opacity=".06"/></linearGradient>'
      + '<linearGradient id="lb-pf1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity=".1"/></linearGradient></defs>'
      + '<g class="lb-pbk" style="--j:1"><path d="M12 52H112L120 70H0Z" fill="#fff" fill-opacity=".34"/><path d="M0 70H120V200H0Z" fill="url(#lb-pf)"/><text x="60" y="128" text-anchor="middle">2</text></g>'
      + '<g class="lb-pbk" style="--j:2"><path d="M248 80H348L360 96H240Z" fill="#fff" fill-opacity=".34"/><path d="M240 96H360V200H240Z" fill="url(#lb-pf)"/><text x="300" y="152" text-anchor="middle">3</text></g>'
      + '<g class="lb-pbk" style="--j:0"><path d="M128 14H232L242 32H118Z" fill="#fff" fill-opacity=".5"/><path d="M118 32H242V200H118Z" fill="url(#lb-pf1)"/><text x="180" y="98" text-anchor="middle">1</text></g></svg>';
  }
  function podium(rows, c, prevRank){
    var order = [[1, 'p2'], [0, 'p1'], [2, 'p3']];
    return podiumSVG() + order.map(function(o, j){
      var k = o[0], cls = o[1], p = rows[k], style = 'style="--j:' + [1, 0, 2][j] + ';--top:' + PODY[cls] + '"';
      if(!p) return '<div class="lb-pc ' + cls + ' is-open" ' + style + '><div class="lb-pa"><span class="lb-avp is-open" aria-hidden="true">?</span></div><span class="lb-nm">Open spot</span><span class="lb-pt">0 pts</span></div>';
      var mv = moveOf(p, k, prevRank), badge = '';
      if(mv === 'new') badge = '<span class="lb-mvb is-new" title="New this period">New</span>';
      else if(mv !== null) badge = '<span class="lb-mvb ' + (mv > 0 ? 'up' : mv < 0 ? 'dn' : 'eq') + '" title="' + (mv > 0 ? 'Up ' + mv : mv < 0 ? 'Down ' + (-mv) : 'Same place') + ' since last ' + lbPeriod + '">' + (mv > 0 ? '▲' + mv : mv < 0 ? '▼' + (-mv) : '–') + '</span>';
      return '<div class="lb-pc ' + cls + '" ' + style + '><div class="lb-pa">' + (k === 0 ? '<span class="lb-crown" aria-hidden="true">' + CROWN_PATH + '</span>' : '') + avp(p) + badge + '</div>'
        + '<span class="lb-nm" title="' + esc(p.name) + '">' + esc(p.name) + '</span><span class="lb-pt"><b>' + n(val(p, c)) + '</b> pts</span></div>';
    }).join('');
  }

  var WHEN = { week: 'this week', month: 'this month', all: 'yet' };
  function banner(rows, c, i){
    if(i < 0) return '<div class="lb-you is-none" id="lb-you"><span class="lb-yb">' + ic('star', 22) + '</span><div><b>No points yet' + (lbPeriod === 'all' ? '' : ' ' + WHEN[lbPeriod]) + '</b><span>' + WAYS + '</span></div></div>';
    var on = i < 3, pct = rows.length > 1 ? Math.round((rows.length - 1 - i) / (rows.length - 1) * 100) : 100;
    var gap = on ? 0 : Math.max(1, val(rows[2], c) - val(rows[i], c) + 1);
    return '<div class="lb-you" id="lb-you"><span class="lb-yb">#' + (i + 1) + '</span><div><b>' + (on ? 'You’re on the podium' : 'You’re doing better than ' + pct + '% of the team!') + '</b><span>'
      + (on ? 'Keep it up to hold your spot.' : n(gap) + ' more point' + (gap === 1 ? '' : 's') + ' gets you on the podium.') + '</span></div></div>';
  }
  function stats(rows, c, i, allRank){
    var me = i >= 0 ? rows[i] : null;
    var S = [['Your points', me ? val(me, c) : 0, 'star', ''], ['Rank', me ? i + 1 : null, 'trophy', '#'], ['All-time rank', allRank > 0 ? allRank : null, 'medal', '#']];
    return '<div class="lb-stats">' + S.map(function(x, k){
      return '<div>' + ic(x[2], 18) + '<span class="lb-lbl">' + x[0] + '</span><b id="lb-st-' + k + '"' + (x[1] != null ? ' data-count="' + x[1] + '" data-pre="' + x[3] + '"' : '') + '>' + (x[1] != null ? x[3] + n(x[1]) : '—') + '</b></div>';
    }).join('') + '</div>';
  }
  // The legend links to the full guide (#points, js/page-points.js).
  function ptsLink(cls){ return '<a' + (cls ? ' class="' + cls + '"' : '') + ' href="#points" data-hq-points>How points work</a>'; }
  function why(over){
    var k = findMe(over), me = k >= 0 ? over[k] : null;
    if(!me) return '<div class="lb-why" id="lb-why"><div class="lb-why-h">' + ptsLink() + '</div><div class="lb-why-bar is-empty"></div><div class="lb-why-leg">'
      + wayLines().map(function(w){ return '<span><i style="background:var(' + w[0][3] + ')"></i>' + esc(w[0][1]) + ' <b>' + w[0][2] + '</b>' + esc(w[1]) + '</span>'; }).join('') + '</div></div>';
    var t = me.t || 1, P = parts();
    var bar = P.map(function(c){ return me.p[c[0]] ? '<i style="--w:' + (me.p[c[0]] / t * 100) + '%;background:' + c[2] + '"></i>' : ''; }).join('');
    var leg = P.filter(function(c){ return me.p[c[0]]; }).map(function(c){ return '<span><i style="background:' + c[2] + '"></i>' + c[1] + ' <b>' + n(me.p[c[0]]) + '</b></span>'; }).join('');
    var up = k > 0 ? over[k - 1] : null, chase;
    if(up){ var need = up.t - me.t + 1; chase = avp(up) + '<div><b>Next up: ' + esc(up.name) + '</b><span>' + n(need) + ' point' + (need === 1 ? '' : 's') + ' to pass them for #' + k + '</span></div><div class="lb-why-r"><div class="lb-why-tr"><i style="--w:' + Math.min(100, me.t / Math.max(1, up.t) * 100) + '%"></i></div><span>' + n(me.t) + ' / ' + n(up.t) + '</span></div>'; }
    else chase = '<span class="lb-hx">' + ic('trophy', 16) + '</span><div><b>You’re in first</b><span>' + (over[1] ? n(me.t - over[1].t) + ' points ahead of #2' : 'Nobody else on the board yet') + '</span></div>';
    return '<div class="lb-why" id="lb-why"><div class="lb-why-h">Where your ' + n(me.t) + ' point' + (me.t === 1 ? '' : 's') + ' came from' + ptsLink('lb-why-more') + '</div><div class="lb-why-bar">' + bar + '</div><div class="lb-why-leg">' + leg + '</div><div class="lb-why-c">' + chase + '</div></div>';
  }
  function rowsHTML(rows, c, i, prevRank){
    return rows.map(function(p, k){
      var isMe = k === i, mv = moveOf(p, k, prevRank), end;
      if(k === 0) end = '<span class="lb-hx" role="img" aria-label="First place">' + CROWN_PATH + '</span>';
      else if(mv === null) end = '';
      else if(mv === 'new') end = '<span class="lb-mv is-new">New</span>';
      else end = '<span class="lb-mv ' + (mv > 0 ? 'up' : mv < 0 ? 'dn' : 'eq') + '" aria-label="' + (mv > 0 ? 'Up ' + mv : mv < 0 ? 'Down ' + (-mv) : 'Same place') + '">' + (mv > 0 ? '▲ ' + mv : mv < 0 ? '▼ ' + (-mv) : '—') + '</span>';
      return '<li class="lb-lr' + (isMe ? ' is-me' : '') + '" style="--i:' + k + '" data-k="' + esc(p.key) + '"><span class="lb-rk">' + (k + 1) + '</span>' + avp(p)
        + '<div class="lb-lr-n"><b>' + esc(p.name) + (isMe ? ' <span class="lb-you-t">You</span>' : '') + '</b><span><b>' + n(val(p, c)) + '</b> point' + (val(p, c) === 1 ? '' : 's') + '</span></div><span class="lb-lr-e">' + end + '</span></li>';
    }).join('');
  }
  function manage(entries, staffNames){
    var recent = entries.slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).slice(0, 30);
    return '<details class="lb-manage-card"><summary>Manage entries <span>' + recent.length + ' recent</span></summary>'
      + (recent.length ? '<ul class="lb-manage">' + recent.map(function(e){
        var who = (e.staff_id && staffNames[e.staff_id]) || e.employee || 'Unknown', day = e.date ? (window.hqDayLabel ? hqDayLabel(e.date) : e.date) : 'No date', label = who + ' - ' + lbEntryLabel(e) + ' - ' + day;
        return '<li><div><strong>' + esc(who) + '</strong><span>' + esc(lbEntryLabel(e)) + ', ' + esc(day) + (e.note ? ', ' + esc(e.note) : '') + '</span></div><button class="m-icon-btn is-danger" aria-label="Remove ' + esc(label) + '" title="Remove" onclick="lbDeleteEntry(' + lbAttrArg(e.id || '') + ',' + lbAttrArg(label) + ')">' + ic('trash', 18) + '</button></li>';
      }).join('') + '</ul>' : '<div class="m-empty">No entries for this period.</div>') + '</details>';
  }
  // Recent wins with a heart each (js/shop-tv.js): approved upsells and logged wins this period, newest first, for
  // everyone. No heart on your own. Only the person and the kind of win show: never an amount, a customer or the note.
  var WIN_KIND = { upsells: 'upsell', '5star': 'star5', star5: 'star5', asked: 'asked', photo: 'photo', compliment: 'compliment' };
  function agoShort(ts){
    var m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if(m < 1) return 'just now'; if(m < 60) return m + 'm ago'; var h = Math.round(m / 60); if(h < 24) return h + 'h ago'; return Math.round(h / 24) + 'd ago';
  }
  function recentHtml(entries, from, staffNames){
    var C = window.hqCheers; if(!C) return '';
    var list = entries.filter(function(e){ return e && e.staff_id && WIN_KIND[e.category] && C.target(e) && (!from || (e.ts || 0) >= from); })
      .sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).slice(0, 8);
    if(!list.length) return '';
    var myId = (window.authUser && authUser.uid) || '';
    return '<section class="hq-cheers" aria-labelledby="lb-cheers-t"><div class="hq-cheers-h"><h3 id="lb-cheers-t">Recent wins</h3><span>Tap the heart to cheer</span></div><ul>' + list.map(function(e){
      var t = C.target(e), who = staffNames[e.staff_id] || e.employee || 'A teammate', k = kind(WIN_KIND[e.category]);
      var what = (e.source === 'upsell' || e.category === 'upsells') ? 'Approved upsell' : k[1];
      return '<li><span class="hq-cheers-av" aria-hidden="true">' + esc(init(who)) + '</span><div class="hq-cheers-t"><b>' + esc(e.staff_id === myId ? 'You' : who) + '</b><span>' + esc(what) + ', ' + agoShort(e.ts || 0) + '</span>'
        + '<span class="hq-cheer-who" data-hq-cheer-who="' + esc(t) + '">' + esc(C.who(t)) + '</span></div>'
        + (e.staff_id === myId ? '' : C.button(t, e.staff_id)) + '</li>';
    }).join('') + '</ul></section>';
  }
  function countUp(root){
    if(reduced()) return;
    root.querySelectorAll('[data-count]').forEach(function(el){
      var to = +el.getAttribute('data-count'), pre = el.getAttribute('data-pre') || '', t0 = performance.now(); if(!to) return;
      (function step(t){ var k = Math.min(1, (t - t0) / 800), v = Math.round(to * (1 - Math.pow(1 - k, 3))); el.textContent = pre + v.toLocaleString(); if(k < 1) requestAnimationFrame(step); })(t0);
    });
  }
  // ---------- phones (js/page-hero.js; css/pgx-money.css), as the approved mockup ----------
  // Hero with a podium (second, first, third rise in turn) over the period switch; then Everyone with coloured bars and
  // how points work. Logging a win is the floating button. Ranking by category, entries and Tech of the Month open
  // from the last row.
  // Colours follow the ranking, so neighbours never share one.
  var TONES = ['mint', 'sky', 'peach', 'butter'], phoneMore = false;
  function shortName(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : (p[0] || 'Unknown'); }
  function shortLeft(){
    if(lbPeriod === 'all') return 'Since Hero HQ started';
    if(lbPeriod === 'month') return new Date().toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
    var m = Math.max(0, Math.floor((windows().end - Date.now()) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60);
    return 'Week ends in ' + (d >= 1 ? d + ' day' + (d === 1 ? '' : 's') : h >= 1 ? h + ' hour' + (h === 1 ? '' : 's') : 'under an hour');
  }
  function heroHtml(rows, c){
    if(!window.hqHero) return '';
    // Places nobody holds yet are dashed outlines (2nd, 1st, 3rd): no "?" and no 0. With nobody on the board at all,
    // one sentence says so above them.
    var H = [70, 96, 54], ORD = ['1st', '2nd', '3rd'];
    var say = rows.length ? '' : '<div class="pgx-say">Nobody’s on the board yet</div><p class="pgh-sub">The first approved upsell or logged win takes the top spot.</p>';
    var pod = '<div class="pgx-pod' + (rows.length ? '' : ' is-empty') + '" aria-label="' + (rows.length ? 'Top three' : 'Top three: no one yet') + '">' + [[1, 0], [0, 1], [2, 2]].map(function(o){
      var p = rows[o[0]], d = [.15, 0, .3][o[1]];
      if(!p) return '<div class="pgx-pc is-open"><i class="pgx-rise" style="--h:' + H[o[1]] + 'px;animation-delay:' + d + 's"><em>' + ORD[o[0]] + '</em></i></div>';
      return '<div class="pgx-pc" data-k="' + esc(p.key) + '" title="' + esc(p.name) + '">' + (o[0] === 0 ? '<span class="pgx-crown" aria-hidden="true">' + CROWN_PATH + '</span>' : '') + '<span class="pgx-pa" style="--avc:' + avc(p.name) + '">' + esc(init(p.name)) + '</span><b>' + n(val(p, c)) + '</b>'
        + '<i class="pgx-rise" style="--h:' + H[o[1]] + 'px;animation-delay:' + d + 's"><em>' + (o[0] + 1) + '</em></i></div>';
    }).join('') + '</div>';
    var on = PERIODS.map(function(t){ return t[0]; }).indexOf(lbPeriod);
    var seg = '<div class="pgx-seg" role="group" aria-label="Period"><i class="pgx-th" style="transform:translateX(' + (on * 100) + '%)"></i>' + PERIODS.map(function(t, k){
      return '<button type="button" class="' + (k === on ? 'on' : '') + '" aria-pressed="' + (k === on) + '" data-lb-hp="' + t[0] + '" data-k="' + k + '">' + t[1] + '</button>'; }).join('') + '</div>';
    return hqHero({ icon: 'trophy', title: 'Leaderboard', sub: shortLeft(), cls: 'pgx-lb', body: say + pod + seg });
  }
  // Home-style cards (css/pp-cards.css, css/pp-cards-score.css): a small label, one headline, rows in soft panels.
  var WAY_IC = { upsell: 'dollar', asked: 'user', star5: 'star', clean: 'shield-check', photo: 'camera', compliment: 'chat' };
  function everyoneHead(rows, c, i){
    var when = { week: 'this week', month: 'this month', all: 'yet' }[lbPeriod];
    if(!rows.length) return '<div class="pc-h">No points ' + when + '</div><div class="pc-s">' + WAYS + '</div>';
    var pl = function(v){ return n(v) + ' point' + (v === 1 ? '' : 's'); };
    if(i < 0) return '<div class="pc-h">' + esc(shortName(rows[0].name)) + ' <small>leads with ' + pl(val(rows[0], c)) + '</small></div>'
      + '<div class="pc-s">You haven’t scored ' + when + '. Your first win puts you on the board.</div>';
    var me = val(rows[i], c), sub;
    if(i === 0) sub = rows[1] ? pl(me - val(rows[1], c)) + ' ahead of ' + esc(shortName(rows[1].name)) : 'Nobody else on the board yet';
    else sub = pl(val(rows[i - 1], c) - me + 1) + ' to pass ' + esc(shortName(rows[i - 1].name));
    return '<div class="pc-h">You’re #' + (i + 1) + ' <small>with ' + pl(me) + '</small></div><div class="pc-s">' + sub + '</div>';
  }
  function phoneHtml(rows, c, i, canLog, recent, prevRank){
    var mx = rows.length ? val(rows[0], c) || 1 : 1;
    var label = 'Everyone, ' + { week: 'this week', month: 'this month', all: 'all time' }[lbPeriod];
    var list = rows.length ? '<div class="pc-rows">' + rows.map(function(p, k){
      // bars follow the ranking (neighbours never share a colour); the avatar takes the podium's colour for this person
      // (from their name), so nobody changes colour between the podium and the list
      var t = TONES[k % TONES.length];
      return '<div class="pc-r lbp-row' + (k === i ? ' is-me' : '') + '" data-k="' + esc(p.key) + '" title="' + esc(p.name) + '"><span class="lbp-rk">' + (k + 1) + '</span><span class="lbp-av" style="background:' + avc(p.name) + ';color:#1B2B3E" aria-hidden="true">' + esc(init(p.name)) + '</span>'
        + '<span class="pc-t"><b>' + (k === i ? 'You' : esc(shortName(p.name))) + '</b><span class="lbp-bar"><i style="--w:' + (val(p, c) / mx * 100).toFixed(1) + '%;--c:var(--pgx-' + t + 'k)"></i></span></span>' + moveChip(moveOf(p, k, prevRank)) + '<span class="pc-amt">' + n(val(p, c)) + '</span></div>';
    }).join('') + '</div>' : '';
    var ways = wayLines();
    return '<div class="pgm"><section class="pc pc-b lbp-every" aria-label="' + label + '"><div class="pc-top"><span class="pc-l">' + label + '</span></div>' + everyoneHead(rows, c, i) + list + '</section>'
      + '<section class="pc pc-y lbp-ways" aria-label="Ways to earn points"><div class="pc-top"><span class="pc-l">Ways to earn points</span>'
      + '<a class="pc-go" href="#points" data-hq-points>How points work' + ic('chevron-right', 15) + '</a></div>'
      + '<div class="pc-h">' + ways.length + ' ways <small>to score</small></div><div class="pc-rows">' + ways.map(function(w){
        var up = w[0][0] === 'upsell';
        return '<div class="pc-r lbp-way"><span class="pc-ic" aria-hidden="true">' + ic(WAY_IC[w[0][0]] || 'star', 20) + '</span><span class="pc-t"><b>' + esc(w[0][1]) + '</b><span>' + esc(up ? w[0][2] + ' points, plus ' + kind('dollar')[2] + ' for every $100' : (WAY_DESC[w[0][0]] || '')) + '</span></span><em class="lbp-pts">' + w[0][2] + (up ? '+' : '') + '</em></div>'; }).join('') + '</div></section>' + (recent || '')
      + '<button type="button" class="pgm-card pgm-morebtn" data-lb-pmore aria-expanded="' + phoneMore + '"><span class="pgm-grow"><b>More</b><small>Rank by category' + (canLog ? ', recent entries' : '') + ' and Tech of the Month</small></span>' + ic('chevron-down', 20) + '</button></div>';
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-lb-pmore]'); if(!b) return;
    phoneMore = !phoneMore; b.setAttribute('aria-expanded', String(phoneMore));
    var sc = document.getElementById('leaderboard'); if(sc) sc.classList.toggle('pgm-open', phoneMore);
  });
  // js/m3.js loads after this file.
  (function fab(n){ if(window.hhFab) hhFab('leaderboard', { label: 'Log a win', icon: 'plus', show: function(){ return typeof lbCanManage === 'function' && lbCanManage(); }, run: function(){ lbAddEntry(); } }); else if(n < 40) setTimeout(function(){ fab(n + 1); }, 100); })(0);
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-lb-hp]'); if(!b) return;
    var seg = b.parentNode, th = seg.querySelector('.pgx-th'), p = b.getAttribute('data-lb-hp');
    if(p === lbPeriod) return;
    if(th) th.style.transform = 'translateX(' + (+b.getAttribute('data-k') * 100) + '%)';
    seg.querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    setTimeout(function(){ window.lbTab(p); }, reduced() ? 0 : 240);
  });

  // Tech of the Month sits under the board, as in the mockup.
  function placeTom(board){ var t = document.getElementById('hq-tom'); if(t && board.parentNode && t.nextElementSibling === board) board.parentNode.insertBefore(t, board.nextSibling); }

  window.lbRender = async function(quiet){
    if(typeof lbReactOn === 'function' && lbReactOn()) return;   // the React page (src/points) draws instead
    var board = document.getElementById('lb-board'); if(!board) return;
    lbStartLive(); placeTom(board);
    if(sortKey() !== lbSort) lbSort = 'overall';
    if(quiet !== true && !board.querySelector('.lb-hero')) board.innerHTML = '<div class="lb-loading">Loading…</div>';
    try{
      var w = windows(), c = lbSort, canLog = lbCanManage(), allR = window.hqPointRange('all');
      // This period, the one before (for movement), all time (for the all-time rank), and for managers the ledger.
      var got = await Promise.all([points(w.start, w.end), w.prev ? points(w.prev[0], w.prev[1]) : null,
        lbPeriod === 'all' ? null : points(allR.from, allR.to), HubDB.getMap('hub_leaderboard').catch(function(){ return {}; }),
        window.hqCheers ? window.hqCheers.ready().catch(function(){}) : null]);
      var cur = got[0], all = Object.values(got[3] || {}).filter(Boolean);
      var staffNames = {};
      try{ (await HubDB.staffDirectory()).forEach(function(x){ staffNames[x.user_id] = x.display_name; }); }catch(e){}
      var phone = !!(window.hqHero && window.hqHero.phone && window.hqHero.phone()), recent = recentHtml(all, lbPeriod === 'all' ? 0 : w.start, staffNames);
      var rows = rank(cur, c), over = rank(cur, 'overall');
      var prevRank = null;
      if(got[1]){ prevRank = {}; rank(got[1], c).forEach(function(p, k){ prevRank[p.key] = k + 1; }); }
      var allRank = findMe(rank(got[2] || cur, 'overall')) + 1;
      var i = findMe(rows);
      var periodWord = { week: 'this week', month: 'this month', all: 'all time' }[lbPeriod];
      var tabs = PERIODS.map(function(t){ return '<button type="button" class="' + (lbPeriod === t[0] ? 'on' : '') + '" aria-pressed="' + (lbPeriod === t[0]) + '" onclick="lbTab(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('');
      var cats = CATS.map(function(x){ return '<button type="button" class="' + (c === x[0] ? 'on' : '') + '" aria-pressed="' + (c === x[0]) + '" aria-label="' + (CAT_ARIA[x[0]] || x[1]) + '" onclick="lbSortBy(\'' + x[0] + '\')">' + x[1] + '</button>'; }).join('');
      var html = heroHtml(rows, c) + phoneHtml(rows, c, i, canLog, phone ? recent : '', prevRank) + '<section class="lb-hero" aria-label="Leaderboard ' + periodWord + '"><div class="lb-hero-in"><div class="lb-hero-l">'
        + '<div class="lb-hero-top"><h2>Leaderboard</h2><span class="lb-seg is-glass" role="group" aria-label="Period">' + tabs + '</span>'
        + '</div>'
        + banner(rows, c, i) + stats(rows, c, i, allRank) + why(over) + '</div>'
        + '<div class="lb-hero-r"><div class="lb-hero-act">' + (canLog ? '<button type="button" class="lb-log" onclick="lbAddEntry()">' + ic('plus', 18) + '<span>Log a win</span></button>' : '') + '<span class="lb-cd" id="lb-cd">' + countdown() + '</span></div><div class="lb-pod" id="lb-pod">' + podium(rows, c, prevRank) + '</div></div></div></section>'
        + '<section class="lb-sheet"><svg class="lb-notch" viewBox="0 0 140 22" aria-hidden="true"><path d="M0 22C30 22 38 2 70 2S110 22 140 22Z"/><circle cx="70" cy="12" r="4"/></svg>'
        + '<div class="lb-sheet-h"><h3>Everyone</h3><span class="lb-sub">' + (rows.length ? rows.length + ' on the board' : 'Nobody yet') + '</span><span class="lb-seg" role="group" aria-label="Rank by">' + cats + '</span></div>'
        + (rows.length ? '<ol class="lb-lrs">' + rowsHTML(rows, c, i, prevRank) + '</ol>'
          : window.hqEmpty({ icon: 'trophy', title: 'No points ' + periodWord, text: WAYS, action: canLog ? { label: 'Log a win', onclick: 'lbAddEntry()' } : null }))
        + '</section>' + (phone ? '' : recent);
      if(canLog){ var list = lbPeriod === 'all' ? all : all.filter(function(e){ return (e.ts || 0) >= w.start; }); html += manage(list, staffNames); }
      var key = lbPeriod + '|' + c, entering = key !== lastKey || !board.querySelector('.lb-hero');
      var before = {};
      if(!entering) board.querySelectorAll('.lb-lr[data-k]').forEach(function(r){ before[r.getAttribute('data-k')] = r.getBoundingClientRect().top; });
      // js/hq-motion.js: on phones the list glides to its new order instead of being redrawn from scratch.
      var mo = phone && window.hqMotion ? window.hqMotion.lbBefore(board) : null;
      if(mo && mo.rows) entering = false;
      board.innerHTML = html;
      var scr = document.getElementById('leaderboard'); if(scr) scr.classList.toggle('pgm-open', phoneMore);
      board.classList.toggle('lb-animate', entering);
      var ph = board.querySelector('.pgh'); if(ph && !entering) ph.classList.add('pgx-still');
      lastKey = key;
      if(phone && window.hqMotion) window.hqMotion.lbAfter(board, mo, entering);
      if(entering) countUp(board);
      else if(!reduced()){
        var moved = [];
        board.querySelectorAll('.lb-lr[data-k]').forEach(function(r){
          var was = before[r.getAttribute('data-k')]; if(was == null) return;
          var dy = was - r.getBoundingClientRect().top; if(Math.abs(dy) < 1) return;
          r.style.transform = 'translateY(' + dy + 'px)'; moved.push(r);
        });
        if(moved.length){ void board.offsetHeight; moved.forEach(function(r){ r.classList.add('is-moving'); r.style.transform = ''; r.addEventListener('transitionend', function(){ r.classList.remove('is-moving'); }, { once: true }); }); }
      }
    }catch(e){ console.warn('Leaderboard', e); board.innerHTML = '<div class="empty-state m-error-text">Couldn’t load the leaderboard.</div>'; }
  };
  var oldTab = window.lbTab;
  window.lbTab = function(p){ lbPeriod = p; try{ oldTab(p); }catch(e){ window.lbRender(); } };
})();
