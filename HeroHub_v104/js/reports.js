// Field Reports: damage and injury reports, callbacks and expenses (handbook sections 3, 7, 11, 13, 15).
// Tables hub_incidents, hub_callbacks, hub_expenses (migration hub_field_reports): anyone files incidents and
// expenses and sees their own; managers see everything, decide expenses and log callbacks. Photos and receipts go in
// the private bucket hub-asset-uploads. The database notifies managers (and the right people) on its own.
(function(){
  'use strict';
  var BUCKET = 'hub-asset-uploads', tab = 'incidents', cache = { incidents: [], callbacks: [], expenses: [] };
  var KINDS = [['damage','Property damage'],['injury','Injury'],['vehicle','Vehicle accident'],['other','Other']];
  var CATS = [['supplies','Supplies'],['fuel','Fuel (not on the fuel card)'],['equipment','Equipment / parts'],['training','Training / certification'],['other','Other']];
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function isManager(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function plusDays(k, n){ var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
  function fmt(k){ return k ? new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
  function money(n){ return '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function table(t){ return 'hub_' + t; }
  // The React page (src/reports, html.hq-rreports) draws this page and its dialogs; this file keeps the data and the
  // saves (window.hqReports below) and says hq:reports-changed whenever there is something new to draw.
  // ?reports=old turns the React page off on this device and this file draws again.
  function reactOn(){ return document.documentElement.classList.contains('hq-rreports'); }
  function ui(){ return reactOn() && window.hqReportsUI ? window.hqReportsUI : null; }
  var loaded = { incidents: false, callbacks: false, expenses: false };
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:reports-changed')); }catch(e){} }

  async function load(t){
    if(!window.HubDB || !me().uid) return;
    try{
      var r = await HubDB.client.from(table(t)).select('id, data, created_by, created_by_name, created_at').order('created_at', { ascending: false }).limit(200);
      if(r.error) throw r.error;
      cache[t] = (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); });
    }catch(e){ cache[t] = null; }
    loaded[t] = true;
    if(t === tab) render();
    say();
  }
  function loadAll(){ ['incidents', 'callbacks', 'expenses'].forEach(load); }
  window.hqReportsTab = function(t){ if(!cache.hasOwnProperty(t)) return; tab = t; try{ sessionStorage.setItem('hq-reports-tab', t); }catch(e){} render(); say(); load(t); };

  // ---------- a small dialog helper ----------
  function dialog(id, title, body, saveLabel, onSave){
    var opener = document.activeElement, d = $(id);
    if(!d){ d = document.createElement('div'); d.id = id; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="' + id + '-t"><div class="sa-dialog-head"><h5 id="' + id + '-t">' + esc(title) + '</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>' + body + '<div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>' + esc(saveLabel) + '</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelectorAll('.hq-chips').forEach(function(g){ g.querySelectorAll('button').forEach(function(b){ b.onclick = function(){ g.querySelectorAll('button').forEach(function(x){ var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', String(on)); }); }; }); });
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var btn = d.querySelector('[data-save]'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
      try{ if(await onSave(d) !== false) close(); }
      catch(err){ hhNotice('Couldn’t save: ' + (err && err.message || '')); }
      btn.disabled = false; btn.textContent = label;
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = d.querySelector('input:not([type=hidden]), textarea, select, .hq-chips button.is-on'); if(f) f.focus(); }, 60);
    return d;
  }
  function chips(name, list, on){ return '<div class="hq-chips hq-wx-reasons" role="radiogroup" data-name="' + name + '">' + list.map(function(x){ return '<button type="button" role="radio" class="hq-wx-reason' + (x[0] === on ? ' is-on' : '') + '" aria-checked="' + (x[0] === on) + '" data-v="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>'; }
  function chipVal(d, name){ var b = d.querySelector('.hq-chips[data-name="' + name + '"] .is-on'); return b ? b.getAttribute('data-v') : ''; }
  async function uploadAll(files, folder){
    var out = [];
    for(var i = 0; i < files.length; i++){
      var f = files[i]; if(!/^image\//.test(f.type) && f.type !== 'application/pdf') continue;
      if(f.size > 15 * 1024 * 1024){ hhNotice('“' + f.name + '” is too big (over 15 MB), so it was left out.'); continue; }
      out.push(await HubDB.upload(BUCKET, folder + '/' + Date.now() + '-' + i + '-' + f.name.replace(/[^\w.\-]+/g, '-'), f));
    }
    return out;
  }
  async function insert(t, data){
    var r = await HubDB.client.from(table(t)).insert({ id: HubDB.newId(), data: data });
    if(r.error) throw r.error;
  }
  async function patch(t, id, changes){
    var row = (cache[t] || []).filter(function(x){ return x.id === id; })[0] || {};
    var data = Object.assign({}, row); ['id', 'by', 'byName', 'at'].forEach(function(k){ delete data[k]; });
    Object.assign(data, changes);
    var r = await HubDB.client.from(table(t)).update({ data: data }).eq('id', id);
    if(r.error) throw r.error;
    await load(t);
  }
  window.hqReportOpenFile = async function(path){ var u = await HubDB.fileUrl(BUCKET, path); if(u) window.open(u, '_blank', 'noopener'); else hhNotice('That file couldn’t be opened. Refresh and try again.'); };

  // ---------- damage and injury ----------
  async function addIncident(f, files){
    var photos = await uploadAll(files || [], 'incidents/' + today());
    await insert('incidents', { kind: f.kind || 'damage', where: f.where, when: f.when || '', what: f.what, hurt: !!f.hurt, customerTold: !!f.customerTold, photos: photos, status: 'open' });
    window.hqReportsTab('incidents');
  }
  async function resolveIncident(id, note){
    await patch('incidents', id, { status: 'resolved', resolvedBy: me().username || '', resolvedAt: new Date().toISOString(), resolution: String(note || '').trim() });
  }
  window.hqReportIncident = function(){
    if(ui()) return ui().incident();
    var now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    dialog('hq-inc-dlg', 'Report damage or an injury',
      '<p class="sa-help">Report it the same day. Being honest about damage is never punished; hiding it is.</p>'
      + '<div class="field-row"><span class="field-label">What kind</span>' + chips('kind', KINDS, 'damage') + '</div>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="hq-inc-where">Where <span class="sa-req">*</span></label><input class="field-input" id="hq-inc-where" maxlength="120" placeholder="Customer or address" required></div>'
      + '<div class="field-row"><label class="field-label" for="hq-inc-when">When</label><input class="field-input" id="hq-inc-when" type="datetime-local" value="' + now.toISOString().slice(0, 16) + '"></div></div>'
      + '<div class="field-row"><label class="field-label" for="hq-inc-what">What happened <span class="sa-req">*</span></label><textarea class="field-input" id="hq-inc-what" rows="3" maxlength="1000" placeholder="What happened, and what was damaged or how someone was hurt" required></textarea></div>'
      + '<label class="hq-check"><input type="checkbox" id="hq-inc-hurt"> <span>Someone was hurt</span></label>'
      + '<label class="hq-check"><input type="checkbox" id="hq-inc-customer"> <span>The customer has been told</span></label>'
      + '<div class="field-row"><label class="field-label" for="hq-inc-photos">Photos</label><input class="field-input" id="hq-inc-photos" type="file" accept="image/*" capture="environment" multiple></div>'
      + '<p class="sa-help">Managers are notified as soon as you send it. If anyone is in danger, call 911 first.</p>',
      'Send report', async function(d){
        var where = d.querySelector('#hq-inc-where').value.trim(), what = d.querySelector('#hq-inc-what').value.trim();
        if(!where || !what){ hhNotice('Add where it happened and what happened.'); return false; }
        await addIncident({ kind: chipVal(d, 'kind'), where: where, when: d.querySelector('#hq-inc-when').value, what: what,
          hurt: d.querySelector('#hq-inc-hurt').checked, customerTold: d.querySelector('#hq-inc-customer').checked }, d.querySelector('#hq-inc-photos').files);
        hhNotice('Report sent. Managers have been notified.', 'success');
      });
  };
  window.hqIncidentResolve = async function(id){
    if(ui()) return ui().resolve(id);
    var note = window.prompt('How was it resolved? (optional)', ''); if(note === null) return;
    try{ await resolveIncident(id, note); }
    catch(e){ hhNotice('Couldn’t update the report: ' + (e && e.message || '')); }
  };

  // ---------- callbacks ----------
  // Callbacks moved to their own page (js/touchups.js); old links and buttons go there.
  window.hqReportCallback = function(){ if(window.hqLogTouchup) return window.hqLogTouchup(); if(window.goTo) window.goTo('touchups'); };
  window.hqReportCallbackOld = function(){
    if(!isManager()){ hhNotice('Only managers can log a callback.'); return; }
    var staff = []; try{ staff = (window.__hqStaff || []); }catch(e){}
    dialog('hq-cb-dlg', 'Log a callback',
      '<div class="field-row"><label class="field-label" for="hq-cb-customer">Customer <span class="sa-req">*</span></label><input class="field-input" id="hq-cb-customer" maxlength="120" placeholder="Name or address" required></div>'
      + '<div class="field-row"><label class="field-label" for="hq-cb-issue">What needs fixing <span class="sa-req">*</span></label><textarea class="field-input" id="hq-cb-issue" rows="2" maxlength="500" placeholder="e.g. Streaks on the back windows" required></textarea></div>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="hq-cb-job">Original job date</label><input class="field-input" id="hq-cb-job" type="date"></div>'
      + '<div class="field-row"><label class="field-label" for="hq-cb-due">Fix by</label><input class="field-input" id="hq-cb-due" type="date" value="' + plusDays(today(), 7) + '"></div></div>'
      + '<div class="field-row"><span class="field-label">Original crew</span><div class="hq-crew">' + staff.map(function(s){ return '<label class="hq-check"><input type="checkbox" class="hq-cb-crew" value="' + esc(s.user_id) + '" data-name="' + esc(s.display_name) + '"> <span>' + esc(s.display_name) + '</span></label>'; }).join('') + '</div></div>'
      + '<label class="hq-check"><input type="checkbox" id="hq-cb-other"> <span>The customer asked for a different crew</span></label>'
      + '<p class="sa-help">The original crew fixes it within a week and gets a notification. If the customer asked for a different crew, the original crew gets no performance pay for this job (per their pay agreement).</p>',
      'Log callback', async function(d){
        var customer = d.querySelector('#hq-cb-customer').value.trim(), issue = d.querySelector('#hq-cb-issue').value.trim();
        if(!customer || !issue){ hhNotice('Add the customer and what needs fixing.'); return false; }
        var crew = [].filter.call(d.querySelectorAll('.hq-cb-crew'), function(c){ return c.checked; });
        await insert('callbacks', { customer: customer, issue: issue, jobDate: d.querySelector('#hq-cb-job').value, reported: today(), due: d.querySelector('#hq-cb-due').value || plusDays(today(), 7),
          crew: crew.map(function(c){ return c.value; }), crewNames: crew.map(function(c){ return c.getAttribute('data-name'); }),
          differentCrew: d.querySelector('#hq-cb-other').checked, status: 'open' });
        hhNotice('Callback logged' + (crew.length ? '. The crew has been notified.' : '.'), 'success');
        window.hqReportsTab('callbacks');
      });
  };
  window.hqCallbackFixed = async function(id){
    try{ await patch('callbacks', id, { status: 'fixed', fixedOn: today(), fixedBy: me().username || '' }); hhNotice('Marked fixed.', 'success'); }
    catch(e){ hhNotice('Couldn’t update the callback: ' + (e && e.message || '')); }
  };

  // ---------- expenses ----------
  async function addExpense(f, files){
    var receipt = await uploadAll(files || [], 'receipts/' + today());
    if(!receipt.length) throw new Error('The receipt needs to be a photo or a PDF.');
    await insert('expenses', { amount: Math.round(Number(f.amount) * 100) / 100, what: f.what, date: f.date || today(), category: f.category || 'supplies',
      approvedBy: String(f.approvedBy || '').trim(), receipt: receipt, status: 'submitted' });
    window.hqReportsTab('expenses');
  }
  async function setExpense(id, status, note){
    var extra = { status: status, decidedBy: me().username || '', decidedAt: new Date().toISOString() };
    if(status === 'declined') extra.managerNote = String(note || '').trim();
    await patch('expenses', id, extra);
  }
  window.hqReportExpense = function(){
    if(ui()) return ui().expense();
    dialog('hq-exp-dlg', 'Add an expense',
      '<div class="row2"><div class="field-row"><label class="field-label" for="hq-exp-amount">Amount <span class="sa-req">*</span></label><input class="field-input" id="hq-exp-amount" type="number" inputmode="decimal" min="0.01" max="5000" step="0.01" placeholder="0.00" required></div>'
      + '<div class="field-row"><label class="field-label" for="hq-exp-date">Date</label><input class="field-input" id="hq-exp-date" type="date" value="' + today() + '"></div></div>'
      + '<div class="field-row"><label class="field-label" for="hq-exp-what">What for <span class="sa-req">*</span></label><input class="field-input" id="hq-exp-what" maxlength="160" placeholder="e.g. Squeegee rubbers from Home Depot" required></div>'
      + '<div class="field-row"><span class="field-label">Category</span>' + chips('cat', CATS, 'supplies') + '</div>'
      + '<div class="field-row"><label class="field-label" for="hq-exp-ok">Who approved it</label><input class="field-input" id="hq-exp-ok" maxlength="80" placeholder="Your lead or the office"></div>'
      + '<div class="field-row"><label class="field-label" for="hq-exp-receipt">Receipt photo <span class="sa-req">*</span></label><input class="field-input" id="hq-exp-receipt" type="file" accept="image/*,application/pdf" capture="environment" required></div>'
      + '<p class="sa-help">Expenses need approval before you buy, and a receipt. Approved expenses are paid back on the next payroll.</p>',
      'Send expense', async function(d){
        var amt = Number(d.querySelector('#hq-exp-amount').value), what = d.querySelector('#hq-exp-what').value.trim(), f = d.querySelector('#hq-exp-receipt').files;
        if(!(amt > 0) || amt > 5000){ hhNotice('Enter the amount (up to $5,000).'); return false; }
        if(!what){ hhNotice('Add what the expense was for.'); return false; }
        if(!f.length){ hhNotice('Add a photo of the receipt.'); return false; }
        try{ await addExpense({ amount: amt, what: what, date: d.querySelector('#hq-exp-date').value, category: chipVal(d, 'cat'), approvedBy: d.querySelector('#hq-exp-ok').value }, f); }
        catch(e){ if(/photo or a PDF/.test(e && e.message || '')){ hhNotice(e.message); return false; } throw e; }
        hhNotice('Expense sent for approval.', 'success');
      });
  };
  window.hqExpenseSet = async function(id, status){
    var n = '';
    if(status === 'declined'){ if(ui()) return ui().decline(id); n = window.prompt('Why is it declined? They’ll see this.', ''); if(n === null) return; }
    try{ await setExpense(id, status, n); hhNotice({ approved: 'Approved. It goes on the next payroll.', paid: 'Marked paid.', declined: 'Declined.' }[status], 'success'); }
    catch(e){ hhNotice('Couldn’t update the expense: ' + (e && e.message || '')); }
  };

  // ---------- the page ----------
  // One Hero card per tab (css/pp-cards.css, css/pp-cards-time.css): a small label, one headline (what's open), a dot
  // legend, the tab's main button, then each report as a soft panel with its details and actions.
  function legend(items){ var on = items.filter(function(x){ return x[1] > 0; }); return on.length ? '<div class="pc-lg">' + on.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + ' ' + esc(x[2]) + '</span>'; }).join('') + '</div>' : ''; }
  function row(icon, title, sub, body, side, amt, cls){
    return '<div class="pc-r rp-r' + (cls ? ' ' + cls : '') + '"><div class="rp-top"><span class="pc-ic" aria-hidden="true">' + ic(icon, 20) + '</span><span class="pc-t"><b>' + esc(title) + '</b><span>' + sub + '</span></span>' + (amt ? '<span class="pc-amt">' + amt + '</span>' : '') + '</div>'
      + (body ? '<div class="rp-body">' + body + '</div>' : '') + (side ? '<div class="rp-acts">' + side + '</div>' : '') + '</div>';
  }
  function bits(list){ return list.filter(Boolean).map(function(x){ return esc(x); }).join(', '); }
  // Phones and the Duo: the same blue page header as every other page (js/page-hero.js), so the page starts at the top
  // instead of under an empty top bar. Laptops keep their top bar.
  var heroMQ = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : null;
  function paintHero(){
    var scr = $('reports'); if(!scr || !window.hqHero) return;
    var box = $('hq-rep-hero');
    if(!box){ box = document.createElement('div'); box.id = 'hq-rep-hero'; scr.insertBefore(box, scr.firstChild); }
    if(!window.hqHero.phone()){ if(box.innerHTML) box.innerHTML = ''; return; }
    if(box.firstChild) return;
    box.innerHTML = window.hqHero({ icon: 'clipboard-check', title: 'Field Reports', sub: 'Damage, injuries and expenses' });
  }
  if(heroMQ){ if(heroMQ.addEventListener) heroMQ.addEventListener('change', paintHero); else if(heroMQ.addListener) heroMQ.addListener(paintHero); }
  function render(){
    if(reactOn()) return;
    paintHero();
    var host = $('hq-reports'); if(!host) return;
    host.classList.add('pc', 'pc-b');
    var mgr = isManager(), list = cache[tab];
    document.querySelectorAll('#reports [data-rtab]').forEach(function(b){ var on = b.getAttribute('data-rtab') === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    var head = { incidents: ['Damage & injury reports', mgr ? 'Everyone’s reports, newest first.' : 'Your reports. Managers see every report.', 'Report damage or an injury', 'hqReportIncident()'],
      callbacks: ['Touch-Ups', 'Touch-Ups have their own page now.', 'Open Touch-Ups', 'goTo(\'touchups\')'],
      expenses: ['Expenses', mgr ? 'Approve, then mark paid once it’s on payroll.' : 'Your expenses. Get approval before you buy, and keep the receipt.', 'Add an expense', 'hqReportExpense()'] }[tab];
    var top = '<div class="pc-top"><span class="pc-l">' + esc(head[0]) + '</span></div>';
    var btn = head[2] ? '<button type="button" class="btn-primary rp-add" onclick="' + head[3] + '">' + ic('plus', 18) + esc(head[2]) + '</button>' : '';
    var html;
    if(list === null) html = top + '<div class="pc-h">Couldn’t load these</div><div class="pc-s">Check your signal, then come back to this tab.</div>';
    else if(!list.length) html = top + '<div class="pc-h">' + esc({ incidents: 'No damage or injuries reported', callbacks: 'Touch-Ups have their own page', expenses: 'No expenses yet' }[tab]) + '</div>'
        + '<div class="pc-s">' + esc({ incidents: 'If something breaks or someone gets hurt on a job, report it here the same day.', callbacks: 'Log them, set the return visit, give the verdict and mark them fixed on the Touch-Ups page.', expenses: 'Get approval first, then send the receipt here to be paid back.' }[tab]) + '</div>' + btn;
    else if(tab === 'incidents'){
      var open = list.filter(function(x){ return x.status !== 'resolved'; }).length, hurt = list.filter(function(x){ return x.hurt && x.status !== 'resolved'; }).length;
      html = top + '<div class="pc-h">' + (open ? open + ' <small>open</small>' : 'All resolved') + '</div>'
        + legend([['is-r', hurt, 'with someone hurt'], ['is-g', list.length - open, 'resolved']]) + btn
        + '<div class="pc-rows">' + list.map(function(x){
          var k = (KINDS.filter(function(k){ return k[0] === x.kind; })[0] || ['', 'Incident'])[1], op = x.status !== 'resolved';
          var sub = '<em class="' + (op ? 'is-y' : 'is-g') + '">' + (op ? 'Open' : 'Resolved') + '</em>, ' + bits([k, fmt(x.when || x.at)]) + (x.hurt ? ', <em>someone hurt</em>' : '');
          var body = (x.what ? '<p>' + esc(x.what) + '</p>' : '') + (mgr && x.byName || x.customerTold ? '<p class="rp-mut">' + bits([mgr && x.byName ? 'Reported by ' + x.byName : '', x.customerTold ? (mgr && x.byName ? 'the customer has been told' : 'The customer has been told') : '']) + '</p>' : '') + photoLinks(x.photos)
            + (x.resolution ? '<p class="rp-mut">Resolved' + (x.resolvedBy ? ' by ' + esc(x.resolvedBy) : '') + ': ' + esc(x.resolution) + '</p>' : '');
          return row(x.kind === 'injury' ? 'user' : x.kind === 'vehicle' ? 'truck' : 'alert-triangle', x.where || k, sub, body,
            mgr && op ? '<button type="button" class="btn-ghost" onclick="hqIncidentResolve(\'' + esc(x.id) + '\')">Resolve</button>' : '', '', op ? 'is-open' : '');
        }).join('') + '</div>';
    }
    else if(tab === 'callbacks'){
      html = top + '<div class="pc-h">Touch-Ups have their own page</div><div class="pc-s">Log them, set the return visit, give the verdict and mark them fixed on the Touch-Ups page.</div><button type="button" class="btn-primary rp-add" onclick="goTo(\'touchups\')">' + ic('brush', 18) + 'Open Touch-Ups</button>';
    }
    else if(false){
      var t0 = today(), late = list.filter(function(x){ return x.status !== 'fixed' && x.due && x.due < t0; }).length, opn = list.filter(function(x){ return x.status !== 'fixed'; }).length;
      html = top + '<div class="pc-h">' + (late ? late + ' <small>overdue</small>' : opn ? opn + ' <small>open</small>' : 'All fixed') + '</div>'
        + legend([['is-y', late ? opn - late : 0, 'open'], ['is-g', list.length - opn, 'fixed']]) + btn
        + '<div class="pc-rows">' + list.map(function(x){
          var op = x.status !== 'fixed', lt = op && x.due && x.due < t0, days = x.due ? Math.round((new Date(x.due + 'T12:00:00') - new Date(t0 + 'T12:00:00')) / 864e5) : null;
          var sub = op ? (lt ? '<em>Overdue</em>, since ' + esc(fmt(x.due)) : '<em class="is-y">Fix by ' + esc(fmt(x.due)) + '</em>' + (days != null && days >= 0 ? ', ' + (days === 0 ? 'today' : days + ' day' + (days === 1 ? '' : 's') + ' left') : ''))
            : '<em class="is-g">Fixed</em>, ' + bits([fmt(x.fixedOn), x.fixedBy]);
          var body = (x.issue ? '<p>' + esc(x.issue) + '</p>' : '') + '<p class="rp-mut">Crew: ' + esc((x.crewNames || []).join(', ') || 'not set') + (x.differentCrew ? '. The customer asked for a different crew' : '') + (x.jobDate ? '. Job on ' + esc(fmt(x.jobDate)) : '') + '</p>';
          return row('refresh', x.customer || 'Callback', sub, body, mgr && op ? '<button type="button" class="btn-ghost" onclick="hqCallbackFixed(\'' + esc(x.id) + '\')">Mark fixed</button>' : '', '', lt ? 'is-late' : op ? 'is-open' : '');
        }).join('') + '</div>';
    }
    else {
      var owed = list.filter(function(x){ return x.status === 'approved'; }).reduce(function(n, x){ return n + (Number(x.amount) || 0); }, 0);
      var waiting = list.filter(function(x){ return (x.status || 'submitted') === 'submitted'; }).length;
      var declined = list.filter(function(x){ return x.status === 'declined'; }).length, paid = list.filter(function(x){ return x.status === 'paid'; }).length;
      html = top + '<div class="pc-h">' + money(owed) + ' <small>approved, to pay back</small></div>'
        + legend([['is-y', waiting, 'waiting for approval'], ['is-g', paid, 'paid'], ['is-r', declined, 'declined']]) + btn
        + '<div class="pc-rows">' + list.map(function(x){
          var st = x.status || 'submitted';
          var acts = mgr ? (st === 'submitted' ? '<button type="button" class="btn-ghost" onclick="hqExpenseSet(\'' + esc(x.id) + '\',\'declined\')">Decline</button><button type="button" class="btn-ghost rp-yes" onclick="hqExpenseSet(\'' + esc(x.id) + '\',\'approved\')">Approve</button>' : st === 'approved' ? '<button type="button" class="btn-ghost" onclick="hqExpenseSet(\'' + esc(x.id) + '\',\'paid\')">Mark paid</button>' : '') : '';
          var sub = '<em class="' + (st === 'declined' ? '' : { approved: 'is-b', paid: 'is-g' }[st] || 'is-y') + '">' + esc({ submitted: 'Waiting', approved: 'Approved', paid: 'Paid', declined: 'Declined' }[st] || st) + '</em>, ' + bits([fmt(x.date)]);
          var body = (mgr && x.byName ? '<p class="rp-mut">From ' + esc(x.byName) + '</p>' : '') + photoLinks(x.receipt, 'Receipt') + (x.managerNote ? '<p class="rp-mut">' + esc(x.managerNote) + '</p>' : '');
          return row('dollar', x.what || 'Expense', sub, body, acts, esc(money(x.amount)), st === 'submitted' ? 'is-open' : '');
        }).join('') + '</div>';
    }
    host.innerHTML = html;
  }
  function photoLinks(paths, label){
    if(!Array.isArray(paths) || !paths.length) return '';
    return '<div class="hq-rep-files">' + paths.map(function(p, i){ return '<button type="button" class="hq-rep-file" onclick="hqReportOpenFile(\'' + esc(p) + '\')">' + ic('camera', 16) + esc(label || 'Photo') + (paths.length > 1 ? ' ' + (i + 1) : '') + '</button>'; }).join('') + '</div>';
  }

  // The data and saves the React page uses (src/reports/data.js). The saves throw on failure; the page shows the error.
  window.hqReports = {
    KINDS: KINDS, CATS: CATS,
    state: function(){ return { tab: tab, mgr: isManager(), uid: me().uid || '', incidents: cache.incidents, callbacks: cache.callbacks, expenses: cache.expenses, loaded: Object.assign({}, loaded) }; },
    setTab: function(t){ window.hqReportsTab(t); },
    reload: function(t){ return load(t || tab); },
    addIncident: addIncident, resolveIncident: resolveIncident,
    addExpense: addExpense, setExpense: setExpense,
    fileUrl: function(path){ return HubDB.fileUrl(BUCKET, path); },
    // The legacy page draws again (the React page could not); used by src/reports/start.js.
    drawLegacy: function(){ render(); }
  };
  say();

  // Open the right tab from a notification link (#reports:expenses) or the last visit; refresh when the page opens.
  function wire(){
    var screen = $('reports'); if(!screen || screen.__wired) return; screen.__wired = true;
    try{ tab = sessionStorage.getItem('hq-reports-tab') || tab; }catch(e){}
    new MutationObserver(function(){ if(screen.classList.contains('active')){ render(); load(tab); } }).observe(screen, { attributes: true, attributeFilter: ['class'] });
  }
  async function signedIn(){
    wire();
    try{ window.__hqStaff = (await HubDB.staffDirectory()).filter(function(s){ return s.active !== false; }); }catch(e){}
    // The reports load when the page opens (see wire); loading them on sign-in only slowed the dashboard.
    var s = $('reports'); if(s && s.classList.contains('active')) loadAll();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(signedIn, 900); };
  if(window.authUser) setTimeout(signedIn, 900);
})();
