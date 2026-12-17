// Bids (Sales > Bids, managers and admins): public bids, RFPs and posted work in our scope.
// A weekday scan looks through state, federal, city, county, school and authority bid pages around the Triangle and
// adds what it finds here as "New" (database functions hub_bids_checkin_*, which the app can't call). A manager reads
// the posting, picks it up or passes, and tracks it to submitted, won or lost. Managers can also add a bid by hand.
// Database: hub_bids and the hub_bid_* functions (docs/migrations/20261205210000_hub_bids.sql).
(function(){
  'use strict';
  var rows = [], loaded = false, loading = false, loadErr = '', chan = null, filter = 'open', staffList = [];
  var STATUS = [['new', 'New'], ['reviewing', 'Reviewing'], ['bidding', 'Bidding'], ['submitted', 'Submitted'], ['won', 'Won'], ['lost', 'Lost'], ['passed', 'Passed']];
  var TONE = { 'new': 'is-info', reviewing: 'is-warn', bidding: 'is-warn', submitted: '', won: 'is-ok', lost: '', passed: '' };
  var SERVICES = [['windows', 'Windows'], ['pressure', 'Pressure washing'], ['gutters', 'Gutters'], ['janitorial', 'Janitorial']];
  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function isMgr(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function errText(e){ var m = e && (e.message || e.error_description) || String(e || ''); return m.replace(/^.*?:\s*(?=[A-Z])/, ''); }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function daysTo(k){ return Math.round((new Date(k + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5); }
  function fmtDate(k){ return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  function label(st){ var s = STATUS.filter(function(x){ return x[0] === st; })[0]; return s ? s[1] : st; }
  function svcName(k){ var s = SERVICES.filter(function(x){ return x[0] === k; })[0]; return s ? s[1] : k; }
  // The React page (src/bids, html.hq-rbids) draws this page and its sheets; this file keeps the data and the saves
  // (window.hqBids below) and says hq:bids-changed whenever there is something new to draw.
  function reactOn(){ return document.documentElement.classList.contains('hq-rbids'); }
  function ui(){ return reactOn() && window.hqBidsUI ? window.hqBidsUI : null; }
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:bids-changed')); }catch(e){} }
  function closed(r){ return r.status === 'won' || r.status === 'lost' || r.status === 'passed'; }
  function open(r){ return !closed(r); }
  // Still ours to act on: not yet sent in and not closed.
  function todo(r){ return r.status === 'new' || r.status === 'reviewing' || r.status === 'bidding'; }
  function pastDue(r){ return todo(r) && r.due_date && daysTo(r.due_date) < 0; }
  function dueSoon(r){ return todo(r) && r.due_date && daysTo(r.due_date) >= 0 && daysTo(r.due_date) <= 7; }
  function safeUrl(u){ return /^https?:\/\/[^\s<>"']+$/i.test(String(u || '')) ? String(u) : ''; }
  function host(u){ try{ return new URL(u).hostname.replace(/^www\./, ''); }catch(e){ return ''; } }
  // List order: what still needs us (soonest due first), then bids we've sent in, then ones whose deadline passed, then closed.
  function rank(r){ return closed(r) ? 3 : pastDue(r) ? 2 : r.status === 'submitted' ? 1 : 0; }
  function byDue(a, b){ return (a.due_date || '9999').localeCompare(b.due_date || '9999') || String(b.created_at).localeCompare(String(a.created_at)); }

  // ---------- data ----------
  async function load(){
    if(!db() || !window.authUser || !isMgr()) return;
    if(!loaded){ loading = true; loadErr = ''; paintStatus(); }
    var res;
    try{
      res = await Promise.race([
        db().from('hub_bids').select('*').order('created_at', { ascending: false }).limit(500),
        new Promise(function(_, rej){ setTimeout(function(){ var e = new Error('It’s taking too long to reach Hero HQ. Try again in a moment.'); e.slow = true; rej(e); }, 20000); })
      ]);
    }catch(e){ res = { error: e }; }
    if(res.error){
      if(window.console) console.warn('Hero HQ: bids', res.error);
      loading = false;
      if(!loaded){ loadErr = navigator.onLine === false ? 'You’re offline. Bids will load when you’re back online.' : (res.error.slow ? res.error.message : 'Check your connection and try again.'); paintStatus(); }
      return;
    }
    rows = res.data || []; loaded = true; loading = false; loadErr = '';
    render();
    if(!chan && db().channel){
      chan = db().channel('hub-bids-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_bids' }, function(){ clearTimeout(load.t); load.t = setTimeout(load, 250); })
        .subscribe();
    }
  }
  async function rpc(fn, args){ var res = await db().rpc(fn, args); if(res.error) throw res.error; return res.data; }
  async function staff(){
    if(staffList.length) return staffList;
    try{ var st = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; staffList = (st || []).filter(function(s){ return s.active !== false && s.user_id && /^(admin|manager)$/.test(String(s.role || '')); }); }catch(e){}
    return staffList;
  }

  // ---------- pieces ----------
  // short: the overview cards' rows, where the title needs the room ("Mon, Dec 7" instead of "Due Mon, Dec 7, 2 days").
  function duePill(r, short){
    if(!r.due_date) return '<span class="hq-dot-badge bq-pill">No due date</span>';
    var d = daysTo(r.due_date);
    if(closed(r) || r.status === 'submitted') return '<span class="hq-dot-badge bq-pill">' + (d < 0 ? 'Was due ' : 'Due ') + esc(fmtDate(r.due_date)) + '</span>';
    if(d < 0) return '<span class="hq-dot-badge bq-pill is-bad">Closed ' + esc(fmtDate(r.due_date)) + '</span>';
    if(short === true) return '<span class="hq-dot-badge bq-pill ' + (d <= 2 ? 'is-bad' : d <= 7 ? 'is-warn' : '') + '">' + esc(d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : fmtDate(r.due_date)) + '</span>';
    var when = d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : 'Due ' + fmtDate(r.due_date);
    return '<span class="hq-dot-badge bq-pill ' + (d <= 2 ? 'is-bad' : d <= 7 ? 'is-warn' : '') + '">' + esc(when) + (d > 1 ? ', ' + d + ' days' : '') + '</span>';
  }
  function statusPill(r){ return '<span class="hq-dot-badge bq-pill bq-st ' + (TONE[r.status] || '') + '">' + esc(label(r.status)) + '</span>'; }
  function tags(r){ return (r.services || []).map(function(s){ return '<span class="bq-tag">' + esc(svcName(s)) + '</span>'; }).join(''); }
  function sub(r){ return [r.agency, r.area && r.area.toLowerCase() !== String(r.agency || '').toLowerCase() ? r.area : ''].filter(Boolean).join(', ') || 'No agency listed'; }
  function money(n){ return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
  function miniRows(list, right){
    return '<div class="bq-mini">' + list.map(function(r){
      return '<button type="button" class="bq-minirow" data-bq-open="' + esc(r.id) + '"><span class="bq-grow"><b>' + esc(r.title) + '</b><small>' + esc(sub(r)) + '</small></span>' + right(r) + '</button>';
    }).join('') + '</div>';
  }
  function card(id, icon, tone, title, n, body){
    return '<section class="bq-card" id="' + id + '"><div class="bq-ch"><span class="bq-ico ' + tone + '" aria-hidden="true">' + ic(icon, 20) + '</span><h3 class="m-card-title">' + title + '</h3></div>' + (n ? '<div class="bq-big">' + n + '</div>' : '') + body + '</section>';
  }
  function zero(head, text){ return '<div class="bq-zero">' + head + '</div><p class="bq-quiet">' + text + '</p>'; }
  function overviewHtml(){
    var soon = rows.filter(dueSoon).sort(byDue), fresh = rows.filter(function(r){ return r.status === 'new' && !pastDue(r); }).sort(byDue), sent = rows.filter(function(r){ return r.status === 'submitted'; }).sort(byDue);
    var yr = String(new Date().getFullYear()), won = rows.filter(function(r){ return r.status === 'won' && String(r.status_at || '').slice(0, 4) === yr; }).length;
    return { soon: card('bq-soon', 'calendar-event', 'is-warn', 'Due in the next 7 days', soon.length, soon.length ? miniRows(soon.slice(0, 3), function(r){ return duePill(r, true); }) : zero('A quiet week', 'Bids show here when they’re due within 7 days.')),
      fresh: card('bq-fresh', 'bell', '', 'New to review', fresh.length, fresh.length ? miniRows(fresh.slice(0, 3), function(r){ return duePill(r, true); }) : zero('Nothing new', 'You’ve looked at everything the scan found.')),
      sent: card('bq-sent', 'send', 'is-ok', 'Submitted, waiting to hear', sent.length, (sent.length ? miniRows(sent.slice(0, 3), function(r){ return r.amount != null ? '<span class="hq-dot-badge bq-pill">' + money(r.amount) + '</span>' : ''; }) : zero('No bids out', 'Bids you mark Submitted wait here until you hear back.')) + (won ? '<p class="bq-quiet">' + plural(won, 'bid', 'bids') + ' won this year.</p>' : '')) };
  }
  // The phone page header: how many bids are open, how many are due this week and where they stand (one bar, split by stage).
  var STAGES = [['is-new', 'New'], ['is-rev', 'Reviewing'], ['is-bid', 'Bidding'], ['is-sent', 'Submitted'], ['is-past', 'Deadline passed']];
  function stageOf(r){ return pastDue(r) ? 4 : r.status === 'new' ? 0 : r.status === 'reviewing' ? 1 : r.status === 'bidding' ? 2 : 3; }
  function initials(n){ return String(n || '').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  // Wide phones only (css/bids.css): the account button in a cut-out at the row's top left corner, as on Home.
  function accountNotch(){
    var u = window.authUser || {};
    return '<div class="bq-lnotch"><button type="button" class="bq-av" data-bq-account aria-haspopup="menu" aria-expanded="false" aria-label="Account and settings">' + esc(initials(u.username || u.email)) + '</button></div>';
  }
  function heroHtml(){
    if(!window.hqHero) return '';
    var act = rows.filter(open), soon = rows.filter(dueSoon).length, body;
    if(act.length){
      var n = [0, 0, 0, 0, 0]; act.forEach(function(r){ n[stageOf(r)]++; });
      // Lead with the next deadline, then the count by stage.
      var nx = rows.filter(function(r){ return todo(r) && r.due_date && daysTo(r.due_date) >= 0; }).sort(byDue)[0], nd = nx ? daysTo(nx.due_date) : 0;
      body = (nx ? '<div class="bq-next"><small>Next due ' + esc(nd === 0 ? 'today' : nd === 1 ? 'tomorrow' : fmtDate(nx.due_date)) + '</small>' +
          '<button type="button" class="bq-nx" data-bq-open="' + esc(nx.id) + '">' + esc(nx.title) + '</button></div>' +
          '<p class="pgh-sub">' + act.length + (act.length === 1 ? ' open bid' : ' open bids') + '</p>'
        : '<div class="pgh-big">' + act.length + '<u>' + (act.length === 1 ? 'open bid' : 'open bids') + '</u></div>') +
        '<div class="bq-segs" aria-hidden="true">' + STAGES.map(function(s, i){ return n[i] ? '<b class="' + s[0] + '" style="flex-grow:' + n[i] + '"></b>' : ''; }).join('') + '</div>' +
        '<div class="bq-lg">' + STAGES.map(function(s, i){ return n[i] ? '<span><i class="' + s[0] + '"></i>' + s[1] + ' ' + n[i] + '</span>' : ''; }).join('') + '</div>' +
        // wide phones show the same counts as tiles, which fill the taller card (css/bids.css)
        '<div class="bq-tiles" aria-hidden="true">' + STAGES.map(function(s, i){ return n[i] ? '<div><b>' + n[i] + '</b><span><i class="' + s[0] + '"></i>' + s[1] + '</span></div>' : ''; }).join('') + '</div>';
    } else {
      body = '<div class="pgh-big bq-calm">No open bids</div><p class="pgh-sub">The scan checks bid pages every weekday morning and adds what fits here.</p>';
    }
    return hqHero({ icon: 'clipboard-check', title: 'Bids', sub: !act.length ? 'All caught up' : soon ? soon + ' due this week' : 'Nothing due this week', body: body, cls: 'pgx-bq' });
  }
  function matches(r){
    if(filter === 'all') return true;
    if(filter === 'open') return open(r);
    if(filter === 'working') return r.status === 'reviewing' || r.status === 'bidding';
    if(filter === 'closed') return closed(r);
    return r.status === filter;
  }
  // The due date as a coloured word for the list rows (the same wording as the pills): red when it's close or gone,
  // amber within the week.
  function dueText(r){
    if(!r.due_date) return ['No due date', 'is-m'];
    var d = daysTo(r.due_date);
    if(closed(r) || r.status === 'submitted') return [(d < 0 ? 'Was due ' : 'Due ') + fmtDate(r.due_date), 'is-m'];
    if(d < 0) return ['Closed ' + fmtDate(r.due_date), ''];
    return [(d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : 'Due ' + fmtDate(r.due_date)) + (d > 1 ? ', ' + d + ' days' : ''), d <= 2 ? '' : d <= 7 ? 'is-y' : 'is-m'];
  }
  // One soft row per bid (css/pp-cards.css): title, then the due date in colour, the agency and who's on it; the
  // stage at the right. The whole row opens the bid.
  function rowHtml(r){
    var due = dueText(r);
    return '<button type="button" class="bq-row pc-r' + (pastDue(r) ? ' is-past' : '') + '" data-bq-open="' + esc(r.id) + '">' +
      '<span class="bq-tx pc-t"><b>' + esc(r.title) + '</b><span><em class="' + due[1] + '">' + esc(due[0]) + '</em>, <span class="bq-stx">' + esc(label(r.status)) + ', </span>' + esc(sub(r)) + '<span class="bq-who">' + (r.owner_name ? ', ' + esc(r.owner_name.split(' ')[0]) : '') + '</span></span></span>' +
      '<span class="bq-end">' + statusPill(r) + '</span>' + ic('chevron-right', 16) + '</button>';
  }
  // The list card's headline and legend follow the tab: what's due this week on Open, what's left to read on New,
  // what's out on Submitted, what was won on Closed.
  function listHead(){
    var act = rows.filter(open), soon = rows.filter(dueSoon).length, yr = String(new Date().getFullYear());
    if(filter === 'new'){ var n = rows.filter(function(r){ return r.status === 'new'; }).length; return [n ? n + ' <small>to review</small>' : 'Nothing new', '']; }
    if(filter === 'submitted'){ var sn = rows.filter(function(r){ return r.status === 'submitted'; }).length; return [sn ? sn + ' <small>waiting to hear</small>' : 'No bids out', '']; }
    if(filter === 'closed'){
      var won = rows.filter(function(r){ return r.status === 'won' && String(r.status_at || '').slice(0, 4) === yr; }).length, cl = rows.filter(closed).length;
      return [won ? won + ' <small>won this year</small>' : cl + ' <small>closed</small>', ''];
    }
    if(!rows.length) return ['No bids yet', ''];
    if(!act.length) return ['No open bids', ''];
    var n5 = [0, 0, 0, 0, 0]; act.forEach(function(r){ n5[stageOf(r)]++; });
    var DOT = ['', 'is-y', 'is-y', 'is-g', 'is-r'];
    return [soon ? soon + ' <small>due this week</small>' : act.length + ' <small>open</small>',
      '<div class="pc-lg">' + STAGES.map(function(st, i){ return n5[i] ? '<span><i class="pc-d ' + DOT[i] + '"></i>' + n5[i] + ' ' + st[1].toLowerCase() + '</span>' : ''; }).join('') + '</div>'];
  }

  // ---------- the page ----------
  function paintStatus(){
    if(reactOn()){ say(); return; }
    var box = $('bids-root'); if(!box || loaded) return;
    var err = !loading && loadErr, hero = '';
    if(window.hqHero) hero = err
      ? hqHero({ icon: 'clipboard-check', title: 'Bids', sub: 'Not loaded', cls: 'pgx-bq', body: '<div class="pgh-big bq-calm">Couldn’t load bids</div><p class="pgh-sub">' + esc(loadErr) + '</p><button type="button" class="pgh-btn" data-bq-retry>' + ic('refresh', 20) + '<span>Try again</span></button>' })
      : hqHero({ icon: 'clipboard-check', title: 'Bids', sub: 'Loading…', cls: 'pgx-bq', body: '<p class="pgh-sub" role="status">Loading bids…</p>' });
    var desk = err
      ? '<div class="bq-state" role="alert">' + (window.hqEmpty ? window.hqEmpty({ icon: 'alert-triangle', card: true, title: 'Couldn’t load bids', text: loadErr, action: { label: 'Try again', icon: 'refresh', attrs: 'data-bq-retry' } }) : '<p>Couldn’t load bids. <button type="button" data-bq-retry>Try again</button></p>') + '</div>'
      : '<div class="bq-state" aria-busy="true"><span class="m-skel-sr">Loading bids…</span><div class="bq-skel"><section class="bq-card m-skel-card"><span class="m-skel m-skel-line" style="width:40%"></span><span class="m-skel m-skel-block"></span></section><section class="bq-card m-skel-card"><span class="m-skel m-skel-line" style="width:40%"></span><span class="m-skel m-skel-block"></span></section><section class="bq-card m-skel-card"><span class="m-skel m-skel-line" style="width:40%"></span><span class="m-skel m-skel-block"></span></section></div></div>';
    box.innerHTML = '<div class="bq-page">' + hero + desk + '</div>';
  }
  function render(){
    if(reactOn()){ say(); return; }
    var box = $('bids-root'); if(!box || !loaded) return;
    var nNew = rows.filter(function(r){ return r.status === 'new'; }).length;
    // Four tabs across the top of the list (the shared Tabs part): they share the width on phones, so nothing scrolls or wraps.
    var tabs = [['open', 'Open'], ['new', 'New'], ['submitted', 'Submitted'], ['closed', 'Closed']];
    var ov = overviewHtml();
    var html = '<div class="bq-top">' + accountNotch() + heroHtml() + ov.soon + '</div><div class="bq-cols"><div class="bq-side">' + ov.fresh + ov.sent + '</div><section class="bq-card bq-listcard pc pc-b" aria-label="Bids"><div class="pc-top"><span class="pc-l">Bids</span></div><div class="pc-h">' + listHead()[0] + '</div>' + listHead()[1] + '<div class="bq-head"><div class="m3-tabs is-fill bq-tabs" role="tablist" aria-label="Show">' + tabs.map(function(c){
      var on = filter === c[0];
      return '<button type="button" class="m3-tab" role="tab" data-bq-filter="' + c[0] + '" aria-selected="' + on + '">' + c[1] + (c[0] === 'new' && nNew ? '<span class="m3-tab-n" aria-label="' + nNew + ' new">' + nNew + '</span>' : '') + '</button>';
    }).join('') + '</div><button type="button" class="btn-primary bq-new-btn" data-bq-new>' + ic('plus', 20) + '<span>Add a bid</span></button></div>';
    var list = rows.filter(matches);
    list = filter === 'closed' ? list.slice().sort(function(a, b){ return String(b.status_at).localeCompare(String(a.status_at)); })
      : list.slice().sort(function(a, b){ return (rank(a) - rank(b)) || byDue(a, b); });
    if(!list.length){
      var none = !rows.length;
      html += '<p class="pc-s bq-none">' + (none || filter === 'open' || filter === 'new' ? 'The scan checks state, federal, city, county and school bid pages every weekday morning. Anything in our scope shows up here.' : 'Bids move here as you update their status.') + '</p>';
    } else {
      html += '<div class="bq-list pc-rows">' + list.map(rowHtml).join('') + '</div>';
    }
    html += '</section></div><p class="bq-foot">' + ic('search', 20) + '<span>The scan looks every weekday morning for window cleaning, pressure washing, gutter and janitorial bids around the Triangle.</span></p>';
    box.innerHTML = '<div class="bq-page">' + html + '</div>';
  }

  // ---------- saves (the legacy sheets below and the React page both use these) ----------
  // Status, owner, amount and notes. Rejects with the message to show when the amount doesn't look right.
  function saveStatus(id, f){
    var amt = String(f.amount == null ? '' : f.amount).replace(/[$,\s]/g, '');
    if(amt && !(parseFloat(amt) >= 0 && parseFloat(amt) < 1e9)) return Promise.reject(new Error('That amount doesn’t look right.'));
    var p = { status: f.status, owner: f.owner || '', amount: amt ? String(Math.round(parseFloat(amt) * 100) / 100) : '', notes: f.notes || '' };
    return rpc('hub_bid_save', { p_id: id, p: p }).then(function(){ load(); });
  }
  // Add (id null) or edit the posting details. Rejects with the message to show when something is missing.
  function saveDetails(id, f){
    var v = function(k){ return String(f[k] == null ? '' : f[k]).trim(); }, u = v('url');
    var why = !v('title') ? 'Say what the work is.' : u && !safeUrl(u) ? 'The link must start with http:// or https://' : '';
    if(why) return Promise.reject(new Error(why));
    var p = { title: v('title'), agency: v('agency'), solicitation_no: v('solicitation_no'), area: v('area'), due_date: v('due_date'), site_visit: v('site_visit'), site_visit_note: v('site_visit_note'), url: u, summary: v('summary'),
      services: (f.services || []).slice() };
    if(!id) p.status = 'reviewing';
    return rpc('hub_bid_save', { p_id: id || null, p: p }).then(function(){ if(!id && filter !== 'all') filter = 'open'; load(); });
  }
  function deleteBid(id){ return rpc('hub_bid_delete', { p_id: id }).then(function(){ load(); }); }

  // ---------- one bid ----------
  function openBid(r){
    if(r && ui()){ ui().open(r.id); return; }
    if(!window.hhSheet || !r) return;
    var url = safeUrl(r.url), body = document.createElement('div'); body.className = 'bq-detail';
    var kv = '<dt>Due</dt><dd>' + (r.due_date ? esc(fmtDate(r.due_date)) + (open(r) && r.status !== 'submitted' ? ', ' + (daysTo(r.due_date) < 0 ? 'closed' : daysTo(r.due_date) === 0 ? 'today' : plural(daysTo(r.due_date), 'day', 'days') + ' left') : '') : 'Not stated') + '</dd>' +
      (r.site_visit || r.site_visit_note ? '<dt>Site visit</dt><dd>' + esc([r.site_visit ? fmtDate(r.site_visit) : '', r.site_visit_note].filter(Boolean).join(', ')) + '</dd>' : '') +
      (r.solicitation_no ? '<dt>Number</dt><dd>' + esc(r.solicitation_no) + '</dd>' : '') +
      ((r.services || []).length ? '<dt>Work</dt><dd><span class="bq-tags">' + tags(r) + '</span></dd>' : '') +
      (r.area ? '<dt>Where</dt><dd>' + esc(r.area) + '</dd>' : '') +
      '<dt>Found</dt><dd>' + esc(r.found_by === 'scan' ? 'By the scan' + (r.source ? ' on ' + r.source : '') : (r.source || 'Added by hand')) + ', ' + esc(fmtDate(key(new Date(r.created_at)))) + '</dd>';
    body.innerHTML = '<div class="bq-dh"><h3>' + esc(r.title) + '</h3><p>' + esc(r.agency || 'No agency listed') + '</p></div>' +
      (r.scan_note ? '<div class="hq-alert is-warn bq-change" role="note">' + ic('alert-triangle', 20) + '<span>' + esc(r.scan_note) + '</span></div>' : '') +
      '<dl class="bq-kv">' + kv + '</dl>' +
      (r.summary ? '<p class="bq-sum">' + esc(r.summary) + '</p>' : '') +
      (url ? '<a class="bq-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + ic('document', 20) + '<span>Open the posting<small>' + esc(host(url)) + '</small></span>' + ic('chevron-right', 20) + '</a>' : '') +
      '<div class="bq-form"><div class="bq-lab" id="bq-st-lab">Status</div><div class="m3-chips bq-status" role="radiogroup" aria-labelledby="bq-st-lab">' + STATUS.map(function(s){
        return '<button type="button" class="m3-chip" role="radio" data-bq-st="' + s[0] + '" aria-checked="' + (r.status === s[0]) + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      '<label class="m3-field"><span>Who’s on it</span><select id="bq-owner"><option value="">Nobody yet</option></select></label>' +
      '<label class="m3-field"><span>Our bid amount (optional)</span><input id="bq-amount" inputmode="decimal" autocomplete="off" value="' + esc(r.amount == null ? '' : Number(r.amount).toFixed(2)) + '"></label>' +
      '<label class="m3-field"><span>Notes</span><textarea id="bq-notes" maxlength="4000" rows="4">' + esc(r.notes || '') + '</textarea></label></div>';
    var st = r.status;
    body.querySelectorAll('[data-bq-st]').forEach(function(b){ b.addEventListener('click', function(){
      st = b.getAttribute('data-bq-st');
      body.querySelectorAll('[data-bq-st]').forEach(function(x){ x.setAttribute('aria-checked', String(x === b)); });
    }); });
    staff().then(function(list){
      var sel = body.querySelector('#bq-owner'); if(!sel) return;
      var have = false;
      list.forEach(function(s){ var o = document.createElement('option'); o.value = s.user_id; o.textContent = s.display_name || s.email; if(s.user_id === r.owner){ o.selected = true; have = true; } sel.appendChild(o); });
      if(r.owner && !have){ var o = document.createElement('option'); o.value = r.owner; o.textContent = r.owner_name || 'Someone'; o.selected = true; sel.appendChild(o); }
    });
    function save(){
      return saveStatus(r.id, { status: st, owner: body.querySelector('#bq-owner').value, amount: body.querySelector('#bq-amount').value, notes: body.querySelector('#bq-notes').value })
        .then(function(){ snack(st !== r.status ? 'Marked ' + label(st).toLowerCase() : 'Bid saved'); return true; })
        .catch(function(e){ snack(/look right/.test(e.message) ? e.message : 'Couldn’t save: ' + errText(e), { kind: 'error' }); return false; });
    }
    var sheet = window.hhSheet({ title: 'Bid', body: body, wide: 520, actions: [
      { label: 'Delete', kind: 'text', run: function(){ remove(r, sheet); return false; } },
      { label: 'Edit details', kind: 'outlined', run: function(){ setTimeout(function(){ openForm(r); }, 240); } },
      { label: 'Save', kind: 'filled', run: save }
    ] });
  }
  async function remove(r, sheet){
    var ok = window.hqConfirm ? await window.hqConfirm('Delete this bid?\n\n' + r.title + '\n\nIf the scan finds the posting again it will add it back. To stop that, mark it Passed.') : window.confirm('Delete this bid?');
    if(!ok) return;
    try{ await rpc('hub_bid_delete', { p_id: r.id }); if(sheet) sheet.close(); snack('Bid deleted'); load(); }
    catch(e){ snack('Couldn’t delete: ' + errText(e), { kind: 'error' }); }
  }

  // ---------- add / edit the posting details ----------
  function openForm(edit){
    if(ui()){ ui().form(edit ? edit.id : null); return; }
    if(!window.hhSheet) return;
    var body = document.createElement('div'); body.className = 'bq-form';
    var f = function(id, lab, v, extra){ return '<label class="m3-field"><span>' + lab + '</span><input id="' + id + '" value="' + esc(v == null ? '' : v) + '"' + (extra || '') + '></label>'; };
    var has = function(s){ return edit && (edit.services || []).indexOf(s) >= 0; };
    body.innerHTML = f('bq-title', 'What the work is', edit && edit.title, ' maxlength="200" autocomplete="off"') +
      f('bq-agency', 'Agency or customer', edit && edit.agency, ' maxlength="160" autocomplete="off"') +
      '<div class="bq-two">' + f('bq-sol', 'Bid number (optional)', edit && edit.solicitation_no, ' maxlength="80" autocomplete="off"') + f('bq-area', 'City or county', edit && edit.area, ' maxlength="120" autocomplete="off"') + '</div>' +
      '<fieldset class="bq-svc"><legend>Work it covers</legend>' + SERVICES.map(function(s){ return '<label><input type="checkbox" value="' + s[0] + '"' + (has(s[0]) ? ' checked' : '') + '><span>' + s[1] + '</span></label>'; }).join('') + '</fieldset>' +
      '<div class="bq-two">' + f('bq-due', 'Bids due', edit && edit.due_date, ' type="date"') + f('bq-visit', 'Site visit (optional)', edit && edit.site_visit, ' type="date"') + '</div>' +
      f('bq-visitnote', 'Site visit details (optional)', edit && edit.site_visit_note, ' maxlength="200" autocomplete="off"') +
      f('bq-url', 'Link to the posting', edit && edit.url, ' type="url" inputmode="url" maxlength="600" autocomplete="off"') +
      '<label class="m3-field"><span>Summary</span><textarea id="bq-summary" maxlength="1500" rows="4">' + esc(edit && edit.summary || '') + '</textarea></label>';
    function val(id){ return body.querySelector('#' + id).value.trim(); }
    function save(){
      var f = { title: val('bq-title'), agency: val('bq-agency'), solicitation_no: val('bq-sol'), area: val('bq-area'), due_date: val('bq-due'), site_visit: val('bq-visit'), site_visit_note: val('bq-visitnote'), url: val('bq-url'), summary: val('bq-summary'),
        services: Array.prototype.map.call(body.querySelectorAll('.bq-svc input:checked'), function(i){ return i.value; }) };
      return saveDetails(edit ? edit.id : null, f).then(function(){ snack(edit ? 'Bid updated' : 'Bid added'); return true; })
        .catch(function(e){ snack(/^(Say what|The link)/.test(e.message) ? e.message : 'Couldn’t save: ' + errText(e), { kind: 'error' }); return false; });
    }
    window.hhSheet({ title: edit ? 'Edit bid details' : 'Add a bid', body: body, wide: 520, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: edit ? 'Save' : 'Add bid', kind: 'filled', run: save }
    ] });
    if(!edit) setTimeout(function(){ var c = body.querySelector('#bq-title'); if(c) c.focus(); }, 250);
  }

  // ---------- wiring ----------
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('[data-bq-open],[data-bq-new],[data-bq-filter],[data-bq-retry],[data-bq-account]'); if(!t) return;
    if(t.hasAttribute('data-bq-account')){ if(window.hhAccountMenu) window.hhAccountMenu(t); else if(window.goTo) window.goTo('settings'); return; }
    if(t.hasAttribute('data-bq-retry')){ if(!loading){ t.disabled = true; load(); } return; }
    if(t.hasAttribute('data-bq-filter')){ filter = t.getAttribute('data-bq-filter'); render(); return; }
    if(t.hasAttribute('data-bq-new')){ openForm(null); return; }
    var r = rows.filter(function(x){ return x.id === t.getAttribute('data-bq-open'); })[0]; if(r) openBid(r);
  });
  window.addEventListener('online', function(){ if(!loaded && !loading && loadErr) load(); });
  function openId(id){
    if(!id) return; var tries = 0;
    (function go(){ var r = rows.filter(function(x){ return x.id === id; })[0]; if(r) openBid(r); else if(tries++ < 20) setTimeout(go, 300); })();
  }
  function start(){
    var fabTries = 0;
    (function fab(){ if(window.hhFab) window.hhFab('bids', { label: 'Add a bid', icon: 'plus', show: isMgr, run: function(){ openForm(null); } }); else if(fabTries++ < 40) setTimeout(fab, 100); })();
    var tries = 0;
    (function wait(){ if(window.authUser && db()){ load(); } else if(tries++ < 120) setTimeout(wait, 500); })();
  }
  window.addEventListener('hh:signed-in', function(){ rows = []; loaded = false; filter = 'open'; staffList = []; if(chan && db()){ try{ db().removeChannel(chan); }catch(e){} chan = null; } load(); });
  // "Due in 3 days" moves on at midnight without a database change.
  setInterval(function(){ if(loaded && $('bids') && $('bids').classList.contains('active')) render(); }, 600000);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.hqBids = { reload: load, open: openId, add: function(){ openForm(null); }, rows: function(){ return rows; },
    // Data only, for the React page (src/bids): what to draw, and the saves.
    state: function(){ return { rows: rows, loaded: loaded, loading: loading, error: loadErr, filter: filter, mgr: isMgr(), signedIn: !!window.authUser }; },
    setFilter: function(f){ filter = f; say(); },
    saveStatus: saveStatus, saveDetails: saveDetails, remove: deleteBid, staff: staff,
    STATUS: STATUS, SERVICES: SERVICES,
    // The legacy drawing, for the per-device fallback when the React page cannot load.
    drawLegacy: function(){ if(loaded) render(); else paintStatus(); } };
  say();
})();
