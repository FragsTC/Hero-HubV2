// Hero HQ Leaderboard, redesigned as the app's focal point: a header card with a 1st/2nd/3rd podium, a "where you
// stand" card, then everyone else as rows with progress bars. Replaces lbRender from preload.js; keeps its data,
// scoring (jobs×10 + revenue/100 + 5★×5 + upsells×3), period tabs, log-entry dialog and manager clean-up.
(function(){
  'use strict';
  var esc = function(v){ return lbEscape(v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; };
  var init = function(n){ return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function(x){ return x[0] || ''; }).join('').toUpperCase() || '?'; };
  var CATS = [['overall', 'Overall'], ['jobs', 'Jobs'], ['revenue', 'Revenue'], ['5star', '5★ Reviews'], ['upsells', 'Upsells']];
  var PERIODS = [['week', 'This week'], ['month', 'This month'], ['all', 'All time']];
  var lastKey = '';

  function catVal(p, c){ return c === '5star' ? ((p.stats['5star'] || 0) + (p.stats.star5 || 0)) : (p.stats[c] || 0); }
  function fmt(p, c){ var v = c === 'overall' ? Math.round(p.score) : catVal(p, c); return c === 'revenue' ? lbMoney(v) : Number(v).toLocaleString(); }
  function unit(c){ return { overall: 'pts', jobs: 'jobs', revenue: '', '5star': 'reviews', upsells: 'upsells' }[c]; }
  function metric(p){ return lbSort === 'overall' ? p.score : catVal(p, lbSort); }

  function spot(p, place, delay){
    var cls = 'lb-spot is-' + place;
    if(!p) return '<div class="' + cls + ' is-empty" style="--d:' + delay + 's"><div class="lb-av"><span>?</span></div><strong>Open spot</strong><span class="lb-pts">Log a win</span><div class="lb-block"><b>' + place + '</b></div></div>';
    return '<div class="' + cls + '" style="--d:' + delay + 's">'
      + (place === 1 ? '<div class="lb-crown" aria-hidden="true">👑</div>' : '')
      + '<div class="lb-av"><span>' + esc(init(p.name)) + '</span></div>'
      + '<strong title="' + esc(p.name) + '">' + esc(p.name) + '</strong>'
      + '<span class="lb-pts"><b data-lb-count="' + Math.round(metric(p)) + '">' + fmt(p, lbSort) + '</b> ' + unit(lbSort) + '</span>'
      + '<div class="lb-block"><b>' + place + '</b></div></div>';
  }
  function hero(ranked, periodLabel){
    var tabs = PERIODS.map(function(t){ return '<button type="button" class="lb-ptab' + (lbPeriod === t[0] ? ' on' : '') + '" aria-pressed="' + (lbPeriod === t[0]) + '" onclick="lbTab(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('');
    return '<section class="lb-hero" aria-label="Top three ' + esc(periodLabel) + '">'
      + '<div class="lb-hero-cover"><div class="lb-hero-title"><span>' + ic('trophy', 20) + ({ week: 'This week\u2019s top 3', month: 'This month\u2019s top 3', all: 'All-time top 3' }[lbPeriod] || 'Top 3') + '</span></div>'
      + '<i class="lb-spark s1"></i><i class="lb-spark s2"></i><i class="lb-spark s3"></i><i class="lb-spark s4"></i>'
      + '<div class="lb-podium">' + spot(ranked[1], 2, .15) + spot(ranked[0], 1, .3) + spot(ranked[2], 3, 0) + '</div></div>'
      + '<div class="lb-hero-bar"><div class="lb-ptabs" role="group" aria-label="Period">' + tabs + '</div>'
      + '<button type="button" class="btn-primary lb-log" onclick="lbAddEntry()">' + ic('plus', 18) + '<span>Log a win</span></button></div></section>';
  }
  function you(ranked){
    var myId = (window.authUser && authUser.uid) || '', myName = (window.authUser && authUser.username) || '';
    var i = -1; ranked.forEach(function(p, k){ if(i < 0 && (myId ? p.key === 'id:' + myId : p.name === myName)) i = k; });
    var u = unit(lbSort);
    if(i < 0) return '<div class="lb-you is-none"><div class="lb-you-rank">—</div><div class="lb-you-main"><strong>You’re not on the board yet</strong><span>Log a job, a 5★ review or an upsell to get on it.</span></div><button type="button" class="btn-secondary" onclick="lbAddEntry()">Log a win</button></div>';
    var me = ranked[i], mine = metric(me);
    var line, pct;
    if(i === 0){ var next = ranked[1]; line = next ? 'You’re on top, ' + Math.round(mine - metric(next)).toLocaleString() + ' ' + u + ' ahead of ' + esc(next.name) : 'You’re on top. Keep it going!'; pct = 100; }
    else { var ahead = ranked[i - 1], gap = Math.max(0, metric(ahead) - mine); line = Math.ceil(gap).toLocaleString() + ' ' + u + ' to pass ' + esc(ahead.name) + ' for #' + i; pct = metric(ahead) ? Math.round(mine / metric(ahead) * 100) : 0; }
    return '<div class="lb-you"><div class="lb-you-rank">#' + (i + 1) + '</div><div class="lb-you-main"><strong>' + fmt(me, lbSort) + ' ' + u + ' · that’s you</strong><span>' + line + '</span><div class="lb-bar"><i style="--w:' + pct + '%"></i></div></div></div>';
  }
  function rows(ranked, myKey){
    var lead = Math.max(1, metric(ranked[0] || { score: 0, stats: {} }));
    return ranked.map(function(p, i){
      var w = Math.max(3, Math.round(metric(p) / lead * 100));
      var chips = [['jobs', 'Jobs'], ['revenue', 'Revenue'], ['5star', '5★'], ['upsells', 'Upsells']].map(function(c){ return '<span class="lb-chip' + (lbSort === c[0] ? ' is-on' : '') + '">' + c[1] + ' <b>' + fmt(p, c[0]) + '</b></span>'; }).join('');
      return '<li class="lb-row' + (i < 3 ? ' is-top' + (i + 1) : '') + (p.key === myKey ? ' is-me' : '') + '" style="--i:' + i + '" data-k="' + esc(p.key) + '">'
        + '<span class="lb-rank">' + (i + 1) + '</span><span class="m-avatar lb-row-av">' + esc(init(p.name)) + '</span>'
        + '<div class="lb-row-main"><div class="lb-row-top"><strong>' + esc(p.name) + (p.key === myKey ? ' <em>you</em>' : '') + '</strong><span class="lb-row-pts">' + fmt(p, lbSort) + ' <small>' + unit(lbSort) + '</small></span></div>'
        + '<div class="lb-bar"><i style="--w:' + w + '%"></i></div><div class="lb-chips">' + chips + '</div></div></li>';
    }).join('');
  }

  window.lbRender = async function(quiet){
    var board = document.getElementById('lb-board'); if(!board) return;
    lbStartLive();
    var periodLabel = { week: 'This week', month: 'This month', all: 'All time' }[lbPeriod] || '';
    if(quiet !== true && !board.querySelector('.lb-hero')) board.innerHTML = hero([], periodLabel) + '<div class="lb-loading">Loading…</div>';
    try{
      var data = await HubDB.getMap('hub_leaderboard');
      var staffNames = {}; try{ (await HubDB.staffDirectory()).forEach(function(x){ staffNames[x.user_id] = x.display_name; }); }catch(e){}
      var myId = (window.authUser && authUser.uid) || '';
      var entries = Object.values(data || {});
      var cutoff = 0;
      if(lbPeriod === 'week'){ var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); cutoff = d.getTime(); }
      else if(lbPeriod === 'month'){ var m = new Date(); m.setHours(0, 0, 0, 0); m.setDate(1); cutoff = m.getTime(); }
      if(cutoff) entries = entries.filter(function(e){ return (e.ts || 0) >= cutoff; });
      var totals = {}, names = {};
      entries.forEach(function(e){
        var k = e.staff_id ? ('id:' + e.staff_id) : ('name:' + (e.employee || 'Unknown'));
        names[k] = (e.staff_id && staffNames[e.staff_id]) || e.employee || 'Unknown';
        if(!totals[k]) totals[k] = { jobs: 0, revenue: 0, '5star': 0, star5: 0, upsells: 0 };
        totals[k][e.category] = (totals[k][e.category] || 0) + (Number(e.value) || 0);
      });
      var ranked = Object.keys(totals).map(function(k){ var s = totals[k]; return { key: k, name: names[k], stats: s, score: (s.jobs || 0) * 10 + (s.revenue || 0) / 100 + ((s['5star'] || 0) + (s.star5 || 0)) * 5 + (s.upsells || 0) * 3 }; });
      ranked.sort(function(a, b){ return metric(b) - metric(a) || b.score - a.score; });
      var myKey = myId ? 'id:' + myId : '';
      var cats = '<div class="lb-cats" role="group" aria-label="Rank by">' + CATS.map(function(c){ return '<button type="button" class="lb-cat' + (lbSort === c[0] ? ' on' : '') + '" aria-pressed="' + (lbSort === c[0]) + '" onclick="lbSortBy(\'' + c[0] + '\')">' + c[1] + '</button>'; }).join('') + '</div>';
      var how = '<p class="lb-how">' + ic('info', 16) + '<span>Points: job = 10 · 5★ review = 5 · upsell = 3 · every $100 = 1</span></p>';
      var html = hero(ranked, periodLabel) + you(ranked)
        + '<section class="lb-list-card"><div class="lb-list-head"><div><h3>Everyone</h3><span>' + ranked.length + ' on the board · ' + esc(periodLabel.toLowerCase()) + '</span></div>' + cats + '</div>'
        + (ranked.length ? '<ol class="lb-list">' + rows(ranked, myKey) + '</ol>' : window.hqEmpty({ icon: 'trophy', title: 'No wins logged ' + periodLabel.toLowerCase(), text: 'Log a job, a 5-star review or an upsell to get on the board.', action: { label: 'Log a win', onclick: 'lbAddEntry()' } })) + how + '</section>';
      if(lbCanManage()){
        var recent = entries.slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).slice(0, 30);
        html += '<details class="lb-manage-card"><summary>Manage entries <span>' + recent.length + ' recent</span></summary>'
          + (recent.length ? '<ul class="lb-manage">' + recent.map(function(e){
            var who = (e.staff_id && staffNames[e.staff_id]) || e.employee || 'Unknown', label = who + ' - ' + lbEntryLabel(e) + ' - ' + (e.date || 'No date');
            return '<li><div><strong>' + esc(who) + '</strong><span>' + esc(lbEntryLabel(e)) + ' · ' + esc(e.date || 'No date') + '</span></div><button class="m-icon-btn is-danger" aria-label="Remove ' + esc(label) + '" title="Remove" onclick="lbDeleteEntry(' + lbAttrArg(e.id || '') + ',' + lbAttrArg(label) + ')">' + ic('trash', 18) + '</button></li>';
          }).join('') + '</ul>' : '<div class="m-empty">No entries for this period.</div>') + '</details>';
      }
      var key = lbPeriod + '|' + lbSort, entering = key !== lastKey || quiet !== true;
      // Live update of the same view: remember where each row sat so it can travel to its new place.
      var before = {};
      if(!entering) board.querySelectorAll('.lb-row[data-k]').forEach(function(r){ before[r.getAttribute('data-k')] = r.getBoundingClientRect().top; });
      board.innerHTML = html;
      board.classList.toggle('lb-animate', entering);
      lastKey = key;
      if(!entering && !matchMedia('(prefers-reduced-motion: reduce)').matches){
        var moved = [];
        board.querySelectorAll('.lb-row[data-k]').forEach(function(r){
          var was = before[r.getAttribute('data-k')]; if(was == null) return;
          var dy = was - r.getBoundingClientRect().top; if(Math.abs(dy) < 1) return;
          r.style.transform = 'translateY(' + dy + 'px)'; moved.push(r);
        });
        if(moved.length){
          void board.offsetHeight;
          moved.forEach(function(r){
            r.classList.add('is-moving'); r.style.transform = '';
            r.addEventListener('transitionend', function(){ r.classList.remove('is-moving'); }, { once: true });
          });
        }
      }
      if(entering) board.querySelectorAll('[data-lb-count]').forEach(function(el){ var to = +el.getAttribute('data-lb-count'), txt = el.textContent; if(!to || matchMedia('(prefers-reduced-motion: reduce)').matches) return; var money = txt.charAt(0) === '$', t0 = performance.now(); (function step(t){ var k = Math.min(1, (t - t0) / 900), v = Math.round(to * (1 - Math.pow(1 - k, 3))); el.textContent = money ? '$' + v.toLocaleString() : v.toLocaleString(); if(k < 1) requestAnimationFrame(step); else el.textContent = txt; })(t0); });
    }catch(e){ console.warn('Leaderboard', e); board.innerHTML = '<div class="empty-state m-error-text">Couldn’t load the leaderboard.</div>'; }
  };
  // The period and category buttons now live inside the board; keep lbTab's old buttons in sync if present.
  var oldTab = window.lbTab;
  window.lbTab = function(p){ lbPeriod = p; try{ oldTab(p); }catch(e){ window.lbRender(); } };
})();
