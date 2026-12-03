// Upsells: techs log the extra work they sell on a job; a manager approves or declines it. Approved upsells earn the
// tech a commission (10% of the upsell, kept on each record as data.rate so a later change doesn't rewrite history),
// totalled per month for payroll, and count on the Leaderboard (the database adds the Leaderboard entry itself).
// Table hub_upsells (calculator repo migration hub_upsells): techs see their own, managers see and decide everyone's.
(function(){
  'use strict';
  var TABLE = 'hub_upsells', RATE = 0.10;
  var SERVICES = ['Screen detailing', 'Sill detailing', 'Interior windows', 'Gutter cleaning', 'Gutter guard brush-off', 'House washing',
    'Pressure washing', 'Roof washing', 'Solar panels', 'Skylights', 'Hero Club membership', 'Other'];
  var rows = null, month = monthKey(new Date()), filter = 'all', loading = false, animNext = true;

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function isManager(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function money(n){ n = Math.round((Number(n) || 0) * 100) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function money2(n){ return '$' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dkey(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function monthKey(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function monthName(k){ var p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); }
  function shiftMonth(k, n){ var p = k.split('-'); return monthKey(new Date(+p[0], +p[1] - 1 + n, 1)); }
  function fmtDay(k){ return k ? new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
  function initials(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function status(x){ return x.status || 'submitted'; }
  function earned(x){ return status(x) === 'approved' ? (Number(x.amount) || 0) * (x.rate != null ? Number(x.rate) : RATE) : 0; }
  function mine(x){ return x.staff_id === me().uid || x.by === me().uid; }
  function who(x){ return x.employee || x.byName || 'Someone'; }

  async function load(){
    if(!window.HubDB || !me().uid || loading) return;
    loading = true;
    try{
      var r = await HubDB.client.from(TABLE).select('id, data, created_by, created_by_name, created_at').order('created_at', { ascending: false }).limit(1000);
      if(r.error) throw r.error;
      rows = (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); });
    }catch(e){ rows = rows || null; if(!rows) rows = 'error'; }
    loading = false;
    render();
  }

  // ---------- page ----------
  function render(){
    var host = $('up-body'); if(!host) return;
    if(rows === null){ host.innerHTML = '<div class="up-loading">' + (window.hhSkeleton ? '' : 'Loading…') + '</div>'; if(window.hhSkeleton) hhSkeleton(host.firstChild, 4); return; }
    if(rows === 'error'){ host.innerHTML = '<div class="empty-state">Upsells couldn’t load. Check your signal and reopen this page.</div>'; return; }
    var mgr = isManager();
    var inMonth = rows.filter(function(x){ return String(x.date || x.at || '').slice(0, 7) === month; });
    var scope = mgr ? inMonth : inMonth.filter(mine);
    var appr = scope.filter(function(x){ return status(x) === 'approved'; });
    var sold = appr.reduce(function(t, x){ return t + (Number(x.amount) || 0); }, 0);
    var earn = appr.reduce(function(t, x){ return t + earned(x); }, 0);
    var waitingAll = rows.filter(function(x){ return status(x) === 'submitted' && (mgr || mine(x)); });
    var html = '';

    html += '<div class="up-month"><button type="button" class="rq-icon-btn" data-up-month="-1" aria-label="Previous month">' + ic('chevron-left', 20) + '</button>'
      + '<strong>' + esc(monthName(month)) + '</strong>'
      + '<button type="button" class="rq-icon-btn" data-up-month="1" aria-label="Next month"' + (month >= monthKey(new Date()) ? ' disabled' : '') + '>' + ic('chevron-right', 20) + '</button>'
      + (month !== monthKey(new Date()) ? '<button type="button" class="rq-link" data-up-month="0">This month</button>' : '') + '</div>';

    // headline numbers
    html += '<section class="up-stats' + (mgr ? '' : ' is-me') + '">'
      + '<div class="up-stat up-earn"><span>' + (mgr ? 'Commission owed' : 'You’ve earned') + '</span><b data-up-count="' + earn + '">' + money2(earn) + '</b><small>' + Math.round(RATE * 100) + '% of approved upsells</small></div>'
      + '<div class="up-stat"><span>Upsells approved</span><b>' + appr.length + '</b><small>' + (appr.length ? 'each one counts on the Leaderboard' : 'approved ones count on the Leaderboard') + '</small></div>'
      + '<div class="up-stat"><span>Upsells sold</span><b>' + money(sold) + '</b><small>approved this month</small></div>'
      + '<div class="up-stat' + (waitingAll.length ? ' is-wait' : '') + '"><span>Waiting for approval</span><b>' + waitingAll.length + '</b><small>' + (mgr ? 'from the team' : 'yours, all months') + '</small></div>'
      + '</section>';

    // managers: approvals first
    if(mgr && waitingAll.length){
      html += '<section class="up-card up-queue"><div class="up-card-head"><h3>Waiting for your approval</h3><span class="badge badge-pending">' + waitingAll.length + '</span></div><ul class="up-list">'
        + waitingAll.map(function(x, i){ return item(x, true, i); }).join('') + '</ul></section>';
    }

    // managers: payroll by tech
    if(mgr){
      var byTech = {};
      appr.forEach(function(x){ var k = x.staff_id || who(x); var t = byTech[k] || (byTech[k] = { name: who(x), n: 0, sold: 0, earn: 0 }); t.n++; t.sold += Number(x.amount) || 0; t.earn += earned(x); });
      var techs = Object.keys(byTech).map(function(k){ return byTech[k]; }).sort(function(a, b){ return b.earn - a.earn; });
      html += '<section class="up-card up-pay"><div class="up-card-head"><h3>Payroll · ' + esc(monthName(month)) + '</h3>' + (techs.length ? '<button type="button" class="btn-secondary up-copy" data-up-copy>' + ic('document', 16) + '<span>Copy for payroll</span></button>' : '') + '</div>'
        + (techs.length ? '<div class="up-table-wrap"><table class="up-table"><thead><tr><th>Tech</th><th class="m-num">Upsells</th><th class="m-num">Sold</th><th class="m-num">Commission</th></tr></thead><tbody>'
          + techs.map(function(t){ return '<tr><td><span class="up-who"><span class="rq-av">' + esc(initials(t.name)) + '</span>' + esc(t.name) + '</span></td><td class="m-num">' + t.n + '</td><td class="m-num">' + money(t.sold) + '</td><td class="m-num"><b>' + money2(t.earn) + '</b></td></tr>'; }).join('')
          + '</tbody><tfoot><tr><td>Total</td><td class="m-num">' + appr.length + '</td><td class="m-num">' + money(sold) + '</td><td class="m-num"><b>' + money2(earn) + '</b></td></tr></tfoot></table></div>'
          : '<p class="up-empty">No approved upsells in ' + esc(monthName(month)) + ' yet.</p>')
        + '</section>';
    }

    // the month's list
    var list = scope.filter(function(x){ return filter === 'all' || status(x) === filter; });
    var counts = { all: scope.length, submitted: 0, approved: 0, declined: 0 }; scope.forEach(function(x){ counts[status(x)] = (counts[status(x)] || 0) + 1; });
    html += '<section class="up-card"><div class="up-card-head"><h3>' + (mgr ? 'All upsells' : 'Your upsells') + '</h3>'
      + '<div class="up-filters" role="tablist" aria-label="Filter by status">' + [['all', 'All'], ['submitted', 'Waiting'], ['approved', 'Approved'], ['declined', 'Declined']].map(function(f){
          return '<button type="button" role="tab" class="up-filter' + (filter === f[0] ? ' is-on' : '') + '" aria-selected="' + (filter === f[0]) + '" data-up-filter="' + f[0] + '">' + f[1] + (counts[f[0]] ? ' <em>' + counts[f[0]] + '</em>' : '') + '</button>';
        }).join('') + '</div></div>'
      + (list.length ? '<ul class="up-list">' + list.map(function(x, i){ return item(x, false, i); }).join('') + '</ul>'
        : window.hqEmpty({ icon: 'dollar', title: scope.length ? 'Nothing with this status' : 'No upsells in ' + monthName(month) + ' yet',
            text: scope.length ? 'Pick another filter to see the rest.' : (mgr ? 'When a tech logs an upsell, it shows up here for you to approve.' : 'Sold a customer something extra on a job? Log it and earn ' + Math.round(RATE * 100) + '% once a manager approves it.'),
            action: scope.length ? null : { label: 'Log an upsell', onclick: 'hqUpsellLog()' } }))
      + '</section>';

    host.innerHTML = html;
    host.classList.toggle('up-anim', animNext); animNext = false;
    var b = host.querySelector('.up-earn b'); if(b && window.hhCountUp) try{ hhCountUp(b); }catch(e){}
  }

  function item(x, queue, i){
    var st = status(x), mgr = isManager();
    var badge = { submitted: ['pending', 'Waiting'], approved: ['approved', 'Approved'], declined: ['denied', 'Declined'] }[st] || ['pending', 'Waiting'];
    var acts = '';
    if(mgr && st === 'submitted' && queue) acts = '<button type="button" class="btn-primary up-approve" data-up-set="approved" data-id="' + esc(x.id) + '">' + ic('check', 16) + '<span>Approve</span></button><button type="button" class="btn-secondary" data-up-set="declined" data-id="' + esc(x.id) + '">Decline</button>';
    else if(mgr && st !== 'submitted') acts = '<button type="button" class="rq-link up-undo" data-up-set="submitted" data-id="' + esc(x.id) + '">Undo ' + (st === 'approved' ? 'approval' : 'decline') + '</button>';
    var canDel = mgr || (mine(x) && st === 'submitted');
    return '<li class="up-item is-' + st + '" style="--i:' + Math.min(i, 12) + '">'
      + '<span class="up-item-ic">' + ic('dollar', 20) + '</span>'
      + '<div class="up-item-main"><strong>' + esc(x.service || 'Upsell') + (x.customer ? ' <span class="up-for">for ' + esc(x.customer) + '</span>' : '') + '</strong>'
        + '<span class="up-meta">' + esc(fmtDay(x.date)) + (mgr || !mine(x) ? ' · ' + esc(who(x)) : '') + (x.address ? ' · ' + esc(x.address) : '') + '</span>'
        + (x.notes ? '<p class="up-note">' + esc(x.notes) + '</p>' : '')
        + (x.managerNote ? '<p class="up-note is-mgr">' + ic('info', 14) + esc(x.managerNote) + '</p>' : '')
        + (acts ? '<div class="up-acts">' + acts + '</div>' : '') + '</div>'
      + '<div class="up-item-side"><b>' + money(x.amount) + '</b>'
        + (st === 'approved' ? '<small class="up-earned">+' + money2(earned(x)) + '</small>' : st === 'submitted' ? '<small>earns ' + money2((Number(x.amount) || 0) * (x.rate != null ? Number(x.rate) : RATE)) + '</small>' : '')
        + '<span class="badge badge-' + badge[0] + '">' + badge[1] + '</span>'
        + (canDel ? '<button type="button" class="rq-icon-btn up-del" data-up-del="' + esc(x.id) + '" aria-label="Delete this upsell">' + ic('trash', 16) + '</button>' : '') + '</div>'
      + '</li>';
  }

  // ---------- dashboard widget: upsells waiting for approval (managers) ----------
  var queue = null;
  // The waiting list for managers: the dashboard card and the count on the menu's Upsells item.
  async function loadQueue(){
    if(!isManager() || !window.HubDB) return;
    try{
      var r = await HubDB.client.from(TABLE).select('id, data, created_by, created_by_name, created_at').eq('data->>status', 'submitted').order('created_at', { ascending: false }).limit(50);
      if(r.error) throw r.error;
      queue = (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); })
        .filter(function(x){ return status(x) === 'submitted'; });
    }catch(e){ if(!queue){ var ul = $('hq-upq-list'); if(ul) ul.innerHTML = '<li class="hq-upq-empty">Upsells couldn\u2019t load. Check your signal and tap Refresh on the dashboard.</li>'; } return; }
    renderWidget();
  }
  function renderWidget(){
    if(queue && window.hhNavCount) window.hhNavCount('upsells', queue.length);
    var ul = $('hq-upq-list'), count = $('hq-upq-count'); if(!ul || !queue) return;
    var n = queue.length;
    if(count){ var was = count.textContent; count.textContent = n; count.hidden = !n; if(n && String(n) !== was){ count.classList.remove('rq-bump'); void count.offsetWidth; count.classList.add('rq-bump'); } }
    var card = $('hq-upsell-card'); if(card) card.classList.toggle('has-waiting', n > 0);
    if(!n){ ul.innerHTML = '<li class="hq-upq-empty"><span class="hq-upq-done">' + ic('check-circle', 22) + '</span><span><strong>All caught up</strong>No upsells waiting for approval.</span></li>'; return; }
    var show = queue.slice(0, 4);
    ul.innerHTML = show.map(function(x){
      return '<li><span class="rq-av">' + esc(initials(who(x))) + '</span>'
        + '<div class="hq-upq-main"><strong>' + esc(x.service || 'Upsell') + (x.customer ? ' <span>for ' + esc(x.customer) + '</span>' : '') + '</strong>'
        + '<small>' + esc(who(x)) + ' \u00b7 ' + esc(fmtDay(x.date)) + (x.notes ? ' \u00b7 ' + esc(String(x.notes).slice(0, 60)) : '') + '</small></div>'
        + '<div class="hq-upq-side"><b>' + money(x.amount) + '</b><small>earns ' + money2((Number(x.amount) || 0) * (x.rate != null ? Number(x.rate) : RATE)) + '</small></div>'
        + '<div class="hq-upq-acts"><button type="button" class="btn-primary hq-upq-yes" data-upq-set="approved" data-id="' + esc(x.id) + '" aria-label="Approve ' + esc((x.service || 'upsell') + ' from ' + who(x)) + '">' + ic('check', 16) + '<span>Approve</span></button>'
        + '<button type="button" class="btn-secondary hq-upq-no" data-upq-set="declined" data-id="' + esc(x.id) + '" aria-label="Decline ' + esc((x.service || 'upsell') + ' from ' + who(x)) + '">Decline</button></div></li>';
    }).join('') + (n > show.length ? '<li class="hq-upq-more"><button type="button" class="rq-link" onclick="goTo(\'upsells\')">' + (n - show.length) + ' more waiting ' + ic('chevron-right', 16) + '</button></li>' : '');
  }
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('#hq-upq-list [data-upq-set]'); if(!t) return;
    setStatus(t.getAttribute('data-id'), t.getAttribute('data-upq-set'));
  });

  // ---------- actions ----------
  async function setStatus(id, st){
    var x = (Array.isArray(rows) ? rows : []).concat(queue || []).filter(function(r){ return r.id === id; })[0]; if(!x) return;
    var note = '';
    if(st === 'declined'){
      note = prompt('Why is this upsell declined? The tech will see this.', '');
      if(note === null) return;
    }
    var data = Object.assign({}, x); ['id', 'by', 'byName', 'at'].forEach(function(k){ delete data[k]; });
    data.status = st;
    if(st === 'submitted'){ delete data.decidedBy; delete data.decidedAt; delete data.managerNote; }
    else { data.decidedBy = me().username || ''; data.decidedAt = Date.now(); if(note) data.managerNote = note.trim(); }
    if(st === 'approved' && data.rate == null) data.rate = RATE;
    var li = document.querySelector('#up-body [data-id="' + CSS.escape(id) + '"]'); li = li && li.closest('.up-item');
    var wli = document.querySelector('#hq-upq-list [data-id="' + CSS.escape(id) + '"]'); wli = wli && wli.closest('li');
    if(wli) wli.classList.add(st === 'approved' ? 'is-leaving-ok' : 'is-leaving');
    if(li) li.classList.add(st === 'approved' ? 'is-leaving-ok' : 'is-leaving');
    try{
      var r = await HubDB.client.from(TABLE).update({ data: data }).eq('id', id);
      if(r.error) throw r.error;
    }catch(e){ if(li) li.classList.remove('is-leaving', 'is-leaving-ok'); if(wli) wli.classList.remove('is-leaving', 'is-leaving-ok'); hhNotice('That didn’t save. Check your signal and try again.', 'error'); return; }
    Object.assign(x, data);
    if(Array.isArray(rows)){ var inRows = rows.filter(function(r){ return r.id === id; })[0]; if(inRows && inRows !== x) Object.assign(inRows, data); }
    queue = (queue || []).filter(function(r){ return r.id !== id; }).concat(st === 'submitted' ? [x] : []);
    setTimeout(renderWidget, wli ? 320 : 0);
    if(st === 'approved') hhNotice('Approved. ' + who(x) + ' earns ' + money2(earned(x)) + '.', 'success');
    else if(st === 'declined') hhNotice('Declined. ' + who(x) + ' has been told.', 'success');
    if($('up-body') && document.querySelector('#upsells.active')) setTimeout(render, li ? 320 : 0);
  }
  async function remove(id){
    var x = (rows || []).filter(function(r){ return r.id === id; })[0]; if(!x) return;
    if(!confirm('Delete this upsell (' + (x.service || 'upsell') + ', ' + money(x.amount) + ')?' + (status(x) === 'approved' ? ' It also comes off the Leaderboard and payroll.' : ''))) return;
    try{ var r = await HubDB.client.from(TABLE).delete().eq('id', id); if(r.error) throw r.error; }
    catch(e){ hhNotice('That upsell couldn’t be deleted. Check your signal and try again.', 'error'); return; }
    rows = rows.filter(function(r){ return r.id !== id; }); render(); hhNotice('Upsell deleted.', 'success');
  }
  function copyPayroll(){
    var appr = (rows || []).filter(function(x){ return String(x.date || x.at || '').slice(0, 7) === month && status(x) === 'approved'; });
    var byTech = {};
    appr.forEach(function(x){ var k = who(x); var t = byTech[k] || (byTech[k] = { n: 0, sold: 0, earn: 0 }); t.n++; t.sold += Number(x.amount) || 0; t.earn += earned(x); });
    var lines = ['Upsell commission, ' + monthName(month) + ' (' + Math.round(RATE * 100) + '% of approved upsells)'];
    Object.keys(byTech).sort().forEach(function(k){ var t = byTech[k]; lines.push(k + ': ' + money2(t.earn) + ' (' + t.n + ' upsell' + (t.n === 1 ? '' : 's') + ', ' + money2(t.sold) + ' sold)'); });
    var total = appr.reduce(function(t, x){ return t + earned(x); }, 0);
    lines.push('Total: ' + money2(total));
    var text = lines.join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function(){ hhNotice('Copied. Paste it into payroll or a message.', 'success'); }, function(){ prompt('Copy this for payroll:', text); });
  }

  // ---------- log dialog ----------
  window.hqUpsellLog = async function(){
    var mgr = isManager(), uid = me().uid, name = me().username || '';
    var d = document.getElementById('up-dialog');
    if(!d){ d = document.createElement('div'); d.id = 'up-dialog'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    var opener = document.activeElement;
    var staffSel = '';
    if(mgr){
      var list = [];
      try{ list = (await HubDB.staffDirectory()).filter(function(s){ return s.active !== false; }); }catch(e){}
      if(!list.some(function(s){ return s.user_id === uid; })) list.unshift({ user_id: uid, display_name: name });
      staffSel = '<div class="field-row"><label class="field-label" for="up-staff">Who sold it?</label><select class="field-input" id="up-staff">' + list.map(function(s){ return '<option value="' + esc(s.user_id) + '"' + (s.user_id === uid ? ' selected' : '') + '>' + esc(s.display_name) + (s.user_id === uid ? ' (you)' : '') + '</option>'; }).join('') + '</select></div>';
    }
    d.innerHTML = '<div class="sa-dialog-card up-dialog-card" role="dialog" aria-modal="true" aria-labelledby="up-dialog-t"><div class="sa-dialog-head"><h5 id="up-dialog-t">Log an upsell</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>'
      + staffSel
      + '<div class="field-row"><label class="field-label" for="up-svc">What did you sell?</label><select class="field-input" id="up-svc"><option value="" selected disabled>Choose a service</option>'
        + SERVICES.map(function(s){ return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') + '</select>'
        + '<input class="field-input up-other" id="up-other" type="text" maxlength="80" placeholder="What was it?" hidden></div>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="up-amt">Upsell amount</label><div class="up-amt"><span>$</span><input class="field-input" id="up-amt" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></div></div>'
        + '<div class="field-row"><label class="field-label" for="up-date">Job date</label><input class="field-input" id="up-date" type="date" value="' + dkey(new Date()) + '" max="' + dkey(new Date()) + '"></div></div>'
      + '<p class="up-preview" id="up-preview" aria-live="polite"></p>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="up-cust">Customer name <span class="sa-req" aria-hidden="true">*</span></label><input class="field-input" id="up-cust" type="text" maxlength="80" placeholder="Sarah Miller" required aria-required="true" autocomplete="off"></div>'
        + '<div class="field-row"><label class="field-label" for="up-addr">Customer address <span class="sa-req" aria-hidden="true">*</span></label><input class="field-input" id="up-addr" type="text" maxlength="120" placeholder="412 Hope Valley Rd, Durham" required aria-required="true" autocomplete="off"></div></div>'
      + '<div class="field-row"><label class="field-label" for="up-notes">Notes <span class="up-opt">(optional)</span></label><textarea class="field-input" id="up-notes" rows="2" maxlength="400" placeholder="Anything the manager should know, like the invoice number"></textarea></div>'
      + '<p class="up-err" id="up-err" role="alert" hidden></p>'
      + '<div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>' + (mgr ? 'Save upsell' : 'Send for approval') + '</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    var svc = '';
    var preview = function(){
      var a = parseFloat($('up-amt').value) || 0, p = $('up-preview');
      p.innerHTML = a > 0 ? ic('dollar', 16) + '<span>' + (mgr && $('up-staff') && $('up-staff').value !== uid ? 'They earn ' : 'You earn ') + '<b>' + money2(a * RATE) + '</b> (' + Math.round(RATE * 100) + '%)' + (mgr ? '' : ' once a manager approves it') + '.</span>' : '';
      p.classList.toggle('is-on', a > 0);
    };
    $('up-svc').onchange = function(){ svc = this.value; var o = $('up-other'); o.hidden = svc !== 'Other'; if(!o.hidden) o.focus(); };
    $('up-amt').oninput = preview; if($('up-staff')) $('up-staff').onchange = preview;
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var err = $('up-err'), fail = function(m, f){ err.textContent = m; err.hidden = false; if(f && $(f)) $(f).focus(); return false; };
      err.hidden = true;
      var service = svc === 'Other' ? $('up-other').value.trim() : svc;
      var amount = Math.round((parseFloat($('up-amt').value) || 0) * 100) / 100;
      var customer = $('up-cust').value.trim();
      if(!service) return fail(svc === 'Other' ? 'Say what you sold.' : 'Pick what you sold.', svc === 'Other' ? 'up-other' : 'up-svc');
      if(!(amount > 0)) return fail('Enter the upsell amount in dollars.', 'up-amt');
      if(!customer) return fail('Add the customer’s name so a manager can check the invoice.', 'up-cust');
      if(!$('up-addr').value.trim()) return fail('Add the customer’s address so a manager can match it to the job.', 'up-addr');
      var staff = mgr && $('up-staff') ? $('up-staff').value : uid;
      var staffName = mgr && $('up-staff') ? $('up-staff').options[$('up-staff').selectedIndex].text.replace(/ \(you\)$/, '') : name;
      var data = { staff_id: staff, employee: staffName, service: service, amount: amount, customer: customer, address: $('up-addr').value.trim(),
        date: $('up-date').value || dkey(new Date()), notes: $('up-notes').value.trim(), rate: RATE, status: mgr ? 'approved' : 'submitted', ts: Date.now() };
      if(mgr){ data.decidedBy = name; data.decidedAt = Date.now(); }
      var btn = d.querySelector('[data-save]'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
      try{
        var id = HubDB.newId();
        var r = await HubDB.client.from(TABLE).insert({ id: id, data: data });
        if(r.error) throw r.error;
        data.id = id; data.by = uid; data.byName = name; data.at = new Date().toISOString();
        if(Array.isArray(rows)) rows.unshift(data);
        month = String(data.date).slice(0, 7); filter = 'all';
        close(); render();
        hhNotice(mgr ? 'Saved and approved. ' + staffName + ' earns ' + money2(amount * RATE) + '.' : 'Sent to a manager for approval. You’ll get a notification when it’s decided.', 'success');
        var first = document.querySelector('#up-body .up-item'); if(first) first.classList.add('is-new');
      }catch(ex){ fail('That didn’t save. Check your signal and try again.'); }
      btn.disabled = false; btn.textContent = label;
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = mgr ? $('up-staff') : $('up-svc'); if(f) f.focus(); }, 60);
  };

  // ---------- events and wiring ----------
  document.addEventListener('click', function(e){
    var host = $('up-body'); if(!host || !host.contains(e.target)) return;
    var t = e.target.closest('button'); if(!t) return;
    if(t.hasAttribute('data-up-month')){ var n = +t.getAttribute('data-up-month'); month = n === 0 ? monthKey(new Date()) : shiftMonth(month, n); render(); return; }
    if(t.hasAttribute('data-up-filter')){ filter = t.getAttribute('data-up-filter'); render(); return; }
    if(t.hasAttribute('data-up-set')){ setStatus(t.getAttribute('data-id'), t.getAttribute('data-up-set')); return; }
    if(t.hasAttribute('data-up-del')){ remove(t.getAttribute('data-up-del')); return; }
    if(t.hasAttribute('data-up-copy')){ copyPayroll(); return; }
  });
  function wire(){
    var screen = $('upsells'); if(!screen || screen.__wired) return; screen.__wired = true;
    new MutationObserver(function(){ if(screen.classList.contains('active')){ animNext = true; render(); signedIn(); } }).observe(screen, { attributes: true, attributeFilter: ['class'] });
  }
  var live = false, liveT = 0;
  var liveQ = false;
  function signedIn(){
    wire();
    if(isManager()){
      loadQueue();
      if(!liveQ && window.HubDB && HubDB.subscribe){ liveQ = true; var qt = 0; HubDB.subscribe(TABLE, function(){ clearTimeout(qt); qt = setTimeout(loadQueue, 500); }); }
    }
    var s = $('upsells'); if(!(s && s.classList.contains('active'))) return;
    load();
    if(!live && window.HubDB && HubDB.subscribe){ live = true; HubDB.subscribe(TABLE, function(){ clearTimeout(liveT); liveT = setTimeout(function(){ var s = $('upsells'); if(s && s.classList.contains('active')) load(); else rows = rows && rows !== 'error' ? rows : null; }, 400); }); }
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(signedIn, 1000); };
  if(window.authUser) setTimeout(signedIn, 1000);
  window.hqUpsells = { reload: load, reloadQueue: loadQueue, _rows: function(){ return rows; } };
})();
