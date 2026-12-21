// Hero HQ Uniforms (admins): the Orders, Deductions and Allotments tabs, plus the "Uniforms: $X left of $Y" line on
// employee profiles (window.hqUniformProfileLine, used by the profile card in js/app.js).
// The tabs plug into the admin tab framework in js/uniforms-admin.js (hqUniformAdmin.registerTab, or the
// window.hqUniformAdminTabs list when this file loads first). Each tab's render(el) fills the element it is given.
// Writes: order status and deductions only through the hub_uniform_set_status / hub_uniform_mark_deducted RPCs (their
// error messages are shown as they are); allotments are upserted into hub_uniform_allotments and the company default
// updated in hub_uniform_settings (admins only, under RLS). Balances come from hub_uniform_balance({ p_staff }).
// Styles: the "admin ops" block at the end of css/uniforms.css.
(function(){
  'use strict';
  var MAX_AMOUNT = 100000, NOTE_MAX = 500, PROFILE_TTL = 60000;
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return '&#' + c.charCodeAt(0) + ';'; }); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  var toast = function(m, k){ if(typeof window.hhToast === 'function') window.hhToast(m, k); };
  var fmt = function(n){ return window.hqUniforms ? window.hqUniforms.fmt(n) : '$' + (Number(n) || 0).toFixed(2); };
  function uid(){ return window.authUser && window.authUser.uid || ''; }
  function isAdmin(){ return !!(window.authUser && window.authUser.role === 'admin'); }
  // The React page (src/uniforms, html.hq-runiforms) draws these tabs and dialogs; this file keeps the data and the
  // saves (window.hqUniformOps below) and says hq:uniforms-changed when there is something new to draw.
  function reactOn(){ return document.documentElement.classList.contains('hq-runiforms'); }
  var sayT = null;
  function say(){ if(sayT) return; sayT = setTimeout(function(){ sayT = null; try{ document.dispatchEvent(new CustomEvent('hq:uniforms-changed')); }catch(e){} }, 0); }
  function nyYear(){ try{ return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric' }).format(new Date())); }catch(e){ return new Date().getFullYear(); } }
  function fmtDate(iso){ try{ return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) : ''; }catch(e){ return ''; } }
  async function safe(p){ try{ return await p; }catch(e){ return { data: null, error: { message: e && e.message || 'Could not reach the server.' } }; } }
  function errText(res){ return res && res.error ? (res.error.message || 'Something went wrong') : ''; }
  function cssId(id){ return String(id).replace(/["\\]/g, '\\$&'); }
  function num(v){ return v == null || v === '' ? null : Number(v); }
  function amountText(v){ return v == null || !isFinite(v) ? '' : String(Math.round(v * 100) / 100); }
  function connected(el){ return !!(el && el.isConnected); }
  // An amount typed by an admin: blank is null, otherwise 0..100000 with at most two decimals.
  function parseAmount(raw){
    var s = String(raw == null ? '' : raw).trim().replace(/^\$/, '').replace(/,/g, '');
    if(!s) return { value: null };
    if(!/^\d+(\.\d{1,2})?$/.test(s) || Number(s) > MAX_AMOUNT) return { error: 'Enter an amount like 250 or 125.50, or leave it blank.' };
    return { value: Math.round(Number(s) * 100) / 100 };
  }
  function balanceRow(data){
    var rows = Array.isArray(data) ? data : (data ? [data] : []), y = nyYear();
    var r = rows.filter(function(x){ return Number(x.year) === y; })[0] || rows[0];
    return r ? { year: Number(r.year), allotment: Number(r.allotment) || 0, used: Number(r.used) || 0, remaining: Math.max(Number(r.remaining) || 0, 0) } : null;
  }
  async function fetchBalance(staffId){
    var res = await safe(HubDB.client.rpc('hub_uniform_balance', { p_staff: staffId }));
    var err = errText(res), b = err ? null : balanceRow(res.data);
    if(!b) throw new Error(err || 'No balance for this person.');
    return b;
  }

  // ---------- shared order data ----------
  var STATUS = { pending: ['Pending', 'pill-amber'], ordered: ['Ordered', ''], delivered: ['Delivered', 'pill-green'], declined: ['Declined', 'pill-red'], cancelled: ['Cancelled', 'uni-pill-muted'] };
  // list: the newest 500 orders (Orders tab, Deducted history). open: every order with an overage not yet deducted
  // (To deduct / Upcoming), in its own uncapped query so the payroll lists are always complete.
  var ord = { list: [], open: [], loaded: false, err: '', loading: null, again: false };
  var mounts = { orders: null, deductions: null, allotments: null };
  // The element a tab paints into, or null when that tab isn't the one showing. The admin framework renders every tab
  // into the same panel element, so a load that finishes after a tab switch must not paint over the new tab.
  function mountFor(id){
    var el = mounts[id];
    if(!connected(el) || el.__uniOpTab !== id) return null;
    var A = window.hqUniformAdmin;
    if(A && typeof A.registerTab === 'function' && el.closest('.uni-admin') && A.tab !== id) return null;
    return el;
  }
  function findOrder(id){ return ord.list.concat(ord.open).filter(function(x){ return String(x.id) === String(id); })[0] || null; }
  function byNewest(a, b){ return String(b.created_at).localeCompare(String(a.created_at)); }
  var rowErr = {};   // order id -> message from the last failed action on it
  function normOrder(o){
    ['allotment', 'total', 'allotment_used', 'overage'].forEach(function(k){ o[k] = Number(o[k]) || 0; });
    o.hub_uniform_order_lines = (o.hub_uniform_order_lines || []).map(function(l){
      return Object.assign({}, l, { qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0, line_total: Number(l.line_total) || 0 });
    }).sort(function(a, b){ return Number(a.id) - Number(b.id); });
    return o;
  }
  function loadOrders(){
    if(ord.loading){ ord.again = true; return ord.loading; }
    ord.loading = (async function(){
      var SEL = '*, hub_uniform_order_lines(*)';
      var r = await Promise.all([
        safe(HubDB.client.from('hub_uniform_orders').select(SEL).order('created_at', { ascending: false }).limit(500)),
        safe(HubDB.client.from('hub_uniform_orders').select(SEL).gt('overage', 0).is('deducted_at', null).in('status', ['pending', 'ordered', 'delivered']).order('created_at', { ascending: false }))
      ]);
      var err = errText(r[0]) || errText(r[1]);
      if(!err){
        ord.list = (r[0].data || []).map(normOrder).sort(byNewest);
        ord.open = (r[1].data || []).map(normOrder).filter(function(o){ return o.overage > 0 && !o.deducted_at; }).sort(byNewest);
      }
      ord.err = err; ord.loaded = true;
      paintOrders(); paintDeductions(); say();
    })().finally(function(){ ord.loading = null; if(ord.again){ ord.again = false; loadOrders(); } });
    return ord.loading;
  }
  function summary(o){ return o.hub_uniform_order_lines.map(function(l){ return l.qty + '× ' + l.item_name + (l.size ? ' (' + l.size + ')' : ''); }).join(', '); }
  function gone(o){ return o.status === 'declined' || o.status === 'cancelled'; }
  function initials(n){ return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function(x){ return x[0] || ''; }).join('').toUpperCase() || '?'; }
  function statusPill(o){ var st = STATUS[o.status] || [o.status, '']; return '<span class="pill uni-status ' + st[1] + '">' + esc(st[0]) + '</span>'; }
  function whoHtml(o){
    return '<div class="m-user-cell uni-op-who"><span class="m-avatar">' + esc(initials(o.employee)) + '</span><div><strong>' + esc(o.employee || 'Someone') + '</strong><span>' + esc(fmtDate(o.created_at)) + '</span></div></div>';
  }
  function loadErrHtml(){ return '<div class="uni-err uni-load-err" role="alert"><span>Couldn’t load uniform orders: ' + esc(ord.err) + '</span><button type="button" class="btn-secondary uni-retry" data-uni-op-retry="orders">Try again</button></div>'; }
  function loadingHtml(){ return '<div class="m-card uni-loading" aria-busy="true">Loading…</div>'; }
  function emptyHtml(text){ return window.hqEmpty ? window.hqEmpty({ card: true, title: text }) : '<div class="m-card m-empty uni-empty"><span>' + esc(text) + '</span></div>'; }

  // ---------- Orders tab ----------
  var FILTERS = [['all', 'All'], ['pending', 'Pending'], ['ordered', 'Ordered'], ['delivered', 'Delivered'], ['declined', 'Declined']];
  var filter = 'pending';
  function actionsFor(o){
    var a = [];
    if(o.status === 'pending') a.push(['ordered', 'Ordered']);
    if(o.status === 'ordered') a.push(['delivered', 'Delivered']);
    // Declinable until the deduction is marked: a deduction payroll already took can't be undone here.
    if((o.status === 'pending' || o.status === 'ordered' || o.status === 'delivered') && !o.deducted_at) a.push(['declined', 'Decline']);
    return a;
  }
  function orderHtml(o){
    var over = !gone(o) && o.overage > 0, acts = actionsFor(o);
    return '<article class="pc-r kc-stack uni-op-order" data-uni-op-order="' + esc(o.id) + '">'
      + '<div class="uni-op-top">' + whoHtml(o) + '<div class="uni-op-right">' + statusPill(o) + '<strong class="uni-op-total">' + fmt(o.total) + '</strong></div></div>'
      + '<p class="uni-order-lines">' + esc(summary(o)) + '</p>'
      + (over || o.deducted_at ? '<div class="uni-op-meta">'
          + (over ? '<span class="pill pill-amber uni-op-over">' + fmt(o.overage) + ' payroll</span>' : '')
          + (o.deducted_at ? '<span class="uni-op-done">' + icon('check', 16) + 'Deducted ' + esc(fmtDate(o.deducted_at)) + '</span>' : '')
          + '</div>' : '')
      + (o.note ? '<p class="uni-order-note"><span>Note:</span> ' + esc(o.note) + '</p>' : '')
      + (rowErr[o.id] ? '<p class="uni-err" role="alert">' + esc(rowErr[o.id]) + '</p>' : '')
      + (acts.length ? '<div class="uni-op-actions">' + acts.map(function(a){
          return '<button type="button" class="' + (a[0] === 'declined' ? 'btn-secondary uni-op-decline' : 'btn-primary') + ' uni-op-btn" data-uni-op-act="' + a[0] + '" aria-label="' + esc((a[0] === 'declined' ? 'Decline' : 'Mark as ' + a[1].toLowerCase()) + ': ' + (o.employee || '') + ', ' + fmt(o.total)) + '">' + esc(a[1]) + '</button>';
        }).join('') + '</div>' : '')
      + '</article>';
  }
  function paintOrders(){
    var el = mountFor('orders'); if(!el) return;
    if(!ord.loaded){ el.innerHTML = loadingHtml(); return; }
    var counts = {}; ord.list.forEach(function(o){ counts[o.status] = (counts[o.status] || 0) + 1; });
    var list = filter === 'all' ? ord.list : ord.list.filter(function(o){ return o.status === filter; });
    var EMPTY = { all: 'No uniform orders yet.', pending: 'No orders waiting. New orders show up here.', ordered: 'Nothing on order right now.', delivered: 'No delivered orders yet.', declined: 'No declined orders.' };
    el.innerHTML = '<div class="uni-op">'
      + (ord.err ? loadErrHtml() : '')
      + '<div class="uni-op-chips" role="group" aria-label="Show orders">' + FILTERS.map(function(f){
          var n = f[0] === 'all' ? ord.list.length : (counts[f[0]] || 0), on = filter === f[0];
          return '<button type="button" class="uni-op-chip' + (on ? ' on' : '') + '" data-uni-op-filter="' + f[0] + '" aria-pressed="' + on + '">' + esc(f[1]) + '<span class="uni-op-count">' + n + '</span></button>';
        }).join('') + '</div>'
      + (ord.err && !list.length ? '' : ordersCard(list, counts, EMPTY[filter]))
      + '</div>';
  }
  // The list is one Home-style card (css/pp-cards.css): what's waiting on a manager as the headline, then the orders
  // as soft panels with their actions.
  function ordersCard(list, counts, empty){
    var pend = counts.pending || 0, f = (FILTERS.filter(function(x){ return x[0] === filter; })[0] || [0, 'All'])[1];
    var hd = pend ? pend + ' <small>waiting for you</small>' : 'Nothing waiting';
    return '<section class="pc pc-y uni-op-card" aria-label="Uniform orders"><div class="pc-top"><span class="pc-l">Orders' + (filter === 'all' ? '' : ', ' + esc(f.toLowerCase())) + '</span></div>'
      + '<div class="pc-h">' + hd + '</div>'
      + (list.length ? '<div class="pc-rows uni-op-list">' + list.map(orderHtml).join('') + '</div>' : '<div class="pc-s">' + esc(empty) + '</div>')
      + '</section>';
  }
  async function setStatus(id, status, note){
    var res = await safe(HubDB.client.rpc('hub_uniform_set_status', { p_order: id, p_status: status, p_note: note }));
    var err = errText(res); if(err) throw new Error(err);
    delete rowErr[id];
    afterOrderWrite();
  }
  function afterOrderWrite(){
    loadOrders();
    profCache = {};
    if(window.hqUniforms && typeof hqUniforms.load === 'function') hqUniforms.load().catch(function(){});
  }

  // ---------- Deductions tab ----------
  var historyOpen = false;
  function deductRowHtml(o, kind){
    return '<article class="pc-r kc-stack uni-op-order uni-op-ded" data-uni-op-order="' + esc(o.id) + '">'
      + '<div class="uni-op-top">' + whoHtml(o) + '<div class="uni-op-right">' + statusPill(o) + '<strong class="uni-op-total">' + fmt(o.overage) + '</strong></div></div>'
      + '<p class="uni-order-lines">' + esc(summary(o)) + '</p>'
      + '<p class="uni-order-meta">Order ' + fmt(o.total) + ', ' + fmt(o.allotment_used) + ' from the allotment, ' + fmt(o.overage) + ' payroll deduction</p>'
      + (kind === 'done' ? '<p class="uni-op-done">' + icon('check', 16) + 'Deducted ' + esc(fmtDate(o.deducted_at)) + (o.deduction_note ? ', ' + esc(o.deduction_note) : '') + '</p>' : '')
      + (rowErr[o.id] ? '<p class="uni-err" role="alert">' + esc(rowErr[o.id]) + '</p>' : '')
      + (kind === 'todo' ? '<div class="uni-op-actions"><button type="button" class="btn-primary uni-op-btn" data-uni-op-deduct aria-label="' + esc('Mark ' + fmt(o.overage) + ' deducted for ' + (o.employee || '')) + '">Mark deducted</button></div>' : '')
      + '</article>';
  }
  function paintDeductions(){
    var el = mountFor('deductions'); if(!el) return;
    if(!ord.loaded){ el.innerHTML = loadingHtml(); return; }
    var todo = [], upcoming = [], done = [];
    ord.list.forEach(function(o){ if(o.overage > 0 && o.deducted_at) done.push(o); });
    ord.open.forEach(function(o){
      if(o.status === 'ordered' || o.status === 'delivered') todo.push(o);
      else if(o.status === 'pending') upcoming.push(o);
    });
    done.sort(function(a, b){ return String(b.deducted_at).localeCompare(String(a.deducted_at)); });
    var sum = todo.reduce(function(s, o){ return s + Math.round(o.overage * 100); }, 0) / 100;
    el.innerHTML = '<div class="uni-op">'
      + (ord.err ? loadErrHtml() : '')
      + '<section class="pc pc-y uni-op-group" data-uni-op-group="todo" aria-labelledby="uni-op-todo-h">'
      +   '<div class="pc-top"><h3 class="pc-l" id="uni-op-todo-h">To deduct</h3></div>'
      +   '<div class="pc-h uni-op-sum-amt">' + (todo.length ? fmt(sum) : 'All taken') + '</div>'
      +   '<div class="pc-s">' + (todo.length ? todo.length + (todo.length === 1 ? ' order' : ' orders') + ' ordered or delivered and not yet taken from payroll. Mark each one once payroll has run it.' : 'Nothing to take from payroll right now.') + '</div>'
      +   (todo.length ? '<div class="pc-rows">' + todo.map(function(o){ return deductRowHtml(o, 'todo'); }).join('') + '</div>' : '')
      + '</section>'
      + '<section class="pc pc-b uni-op-group" data-uni-op-group="upcoming" aria-labelledby="uni-op-up-h">'
      +   '<div class="pc-top"><h3 class="pc-l" id="uni-op-up-h">Upcoming</h3></div>'
      +   (upcoming.length ? '<div class="pc-h">' + fmt(upcoming.reduce(function(s, o){ return s + Math.round(o.overage * 100); }, 0) / 100) + ' <small>in pending orders</small></div>' : '<div class="pc-h">None</div><div class="pc-s">No pending orders go over an allotment.</div>')
      +   (upcoming.length ? '<div class="pc-rows">' + upcoming.map(function(o){ return deductRowHtml(o, 'upcoming'); }).join('') + '</div>' : '')
      + '</section>'
      + '<details class="pc pc-g uni-op-group uni-op-history" data-uni-op-group="done"' + (historyOpen ? ' open' : '') + '>'
      +   '<summary class="pc-top uni-op-h"><span class="pc-l">Deducted</span><span class="kc-sum">' + done.length + icon('chevron-right', 18) + '</span></summary>'
      +   (done.length ? '<div class="pc-rows">' + done.map(function(o){ return deductRowHtml(o, 'done'); }).join('') + '</div>' : '<p class="pc-s uni-op-none">No deductions marked yet.</p>')
      + '</details>'
      + '</div>';
  }

  // ---------- dialog: optional note, then run ----------
  var dlgRun = null, dlgBusy = false;
  function dlg(){
    var d = document.getElementById('uni-op-dialog');
    if(!d){
      d = document.createElement('div'); d.id = 'uni-op-dialog'; d.className = 'sa-dialog fo-dialog uni-dialog'; d.hidden = true;
      document.body.appendChild(d);
      d.addEventListener('click', function(e){
        if(e.target === d || e.target.closest('[data-uni-op-close]')){ if(!dlgBusy) closeDlg(); return; }
        if(e.target.closest('[data-uni-op-confirm]')) runDlg();
      });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && !d.hidden && !dlgBusy) closeDlg(); });
    }
    return d;
  }
  function closeDlg(){
    var d = document.getElementById('uni-op-dialog'); if(d) d.hidden = true; dlgRun = null;
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
  }
  function askNote(o){
    var d = dlg();
    dlgRun = o.run;
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="uni-op-dlg-title">'
      + '<div class="sa-dialog-head"><h5 id="uni-op-dlg-title">' + esc(o.title) + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-uni-op-close>' + icon('x', 22) + '</button></div>'
      + '<div class="sa-dialog-body">'
      +   '<p class="uni-op-lead">' + o.lead + '</p>'
      +   '<label class="field-label" for="uni-op-note">' + esc(o.label) + ' <span class="uni-op-opt">(optional)</span></label>'
      +   '<textarea id="uni-op-note" maxlength="' + NOTE_MAX + '" placeholder="' + esc(o.placeholder) + '"></textarea>'
      +   '<p class="uni-err" id="uni-op-dlg-err" role="alert" hidden></p>'
      +   '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-uni-op-close>Back</button><button type="button" class="' + (o.danger ? 'btn-deny' : 'btn-primary') + '" data-uni-op-confirm>' + esc(o.confirm) + '</button></div>'
      + '</div></div>';
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var t = d.querySelector('textarea'); if(t) t.focus(); }, 40);
  }
  function runDlg(){
    if(dlgBusy || !dlgRun) return;
    var d = dlg(), note = (d.querySelector('#uni-op-note').value || '').trim().slice(0, NOTE_MAX) || null;
    var btn = d.querySelector('[data-uni-op-confirm]'), err = d.querySelector('#uni-op-dlg-err'), run = dlgRun;
    dlgBusy = true; btn.disabled = true; btn.classList.add('m-busy'); err.hidden = true;
    d.querySelectorAll('[data-uni-op-close], textarea').forEach(function(x){ x.disabled = true; });
    Promise.resolve().then(function(){ return run(note); }).then(function(){
      dlgBusy = false; closeDlg();
    }, function(e){
      dlgBusy = false; btn.disabled = false; btn.classList.remove('m-busy');
      d.querySelectorAll('[data-uni-op-close], textarea').forEach(function(x){ x.disabled = false; });
      err.textContent = e && e.message || 'Something went wrong'; err.hidden = false;
    });
  }

  // ---------- Allotments tab ----------
  var al = { staff: [], rows: {}, def: null, bal: {}, balErr: {}, loaded: false, err: '', loading: null, again: false };
  var drafts = {}, rowMsg = {}, defDraft = null, defMsg = '', pendingFocus = null;
  function loadAllotments(){
    if(al.loading){ al.again = true; return al.loading; }
    al.loading = (async function(){
      var r = await Promise.all([
        safe(HubDB.staff().then(function(d){ return { data: d, error: null }; })),
        safe(HubDB.client.from('hub_uniform_allotments').select('*')),
        safe(HubDB.client.from('hub_uniform_settings').select('*'))
      ]);
      var err = errText(r[0]) || errText(r[1]) || errText(r[2]);
      if(!err){
        al.staff = (r[0].data || []).filter(function(s){ return s && s.active && s.user_id; })
          .sort(function(a, b){ return String(a.display_name || a.email || '').localeCompare(String(b.display_name || b.email || '')); });
        al.rows = {}; (r[1].data || []).forEach(function(x){ al.rows[x.staff_id] = x; });
        var set = (r[2].data || [])[0];
        al.def = set ? num(set.default_allotment) : null;
        al.loaded = true;
        paintAllotments();
        await loadBalances(al.staff.map(function(s){ return s.user_id; }));
      } else { al.err = err; al.loaded = true; }
      if(!err) al.err = '';
      paintAllotments(); say();
    })().finally(function(){ al.loading = null; if(al.again){ al.again = false; loadAllotments(); } });
    return al.loading;
  }
  async function loadBalances(ids){
    say();
    await Promise.all(ids.map(function(id){
      return fetchBalance(id).then(function(b){ al.bal[id] = b; delete al.balErr[id]; profCache[id] = { bal: b, at: Date.now() }; }, function(e){ al.balErr[id] = e.message; });
    }));
  }
  function staffName(s){ return s.display_name || s.email || 'Unnamed'; }
  var ROLE = { admin: 'Admin', manager: 'Manager', field: 'Field Tech', sales: 'Sales' };
  function staffRowHtml(s){
    var id = s.user_id, row = al.rows[id] || {}, y = nyYear(), d = drafts[id] || {};
    var yearly = d.yearly != null ? d.yearly : amountText(num(row.yearly));
    var yr = d.year != null ? d.year : (row.year_amount != null && Number(row.year_amount_year) === y ? amountText(num(row.year_amount)) : '');
    var b = al.bal[id], k = 'uni-op-' + String(id).replace(/[^A-Za-z0-9_-]/g, '');
    var msg = rowMsg[id];
    return '<div class="uni-op-staff" data-uni-op-staff="' + esc(id) + '">'
      + '<div class="m-user-cell uni-op-who"><span class="m-avatar">' + esc(initials(staffName(s))) + '</span><div><strong>' + esc(staffName(s)) + '</strong><span>' + esc(ROLE[s.role] || 'Team member') + '</span></div></div>'
      + '<div class="uni-op-field"><label for="' + k + '-yearly">Yearly</label><div class="uni-op-money"><span aria-hidden="true">$</span><input type="text" inputmode="decimal" id="' + k + '-yearly" data-uni-op-yearly value="' + esc(yearly) + '" placeholder="Default" autocomplete="off"></div></div>'
      + '<div class="uni-op-field"><label for="' + k + '-year">This year only</label><div class="uni-op-money"><span aria-hidden="true">$</span><input type="text" inputmode="decimal" id="' + k + '-year" data-uni-op-year value="' + esc(yr) + '" placeholder="None" autocomplete="off"></div></div>'
      + '<div class="uni-op-fig"><span>Used</span><strong>' + (b ? fmt(b.used) : (al.balErr[id] ? '—' : '…')) + '</strong></div>'
      + '<div class="uni-op-fig"><span>Left</span><strong>' + (b ? fmt(b.remaining) : (al.balErr[id] ? '—' : '…')) + '</strong>' + (b ? '<em>of ' + fmt(b.allotment) + '</em>' : '') + '</div>'
      + '<button type="button" class="btn-secondary uni-op-btn uni-op-save" data-uni-op-save aria-label="Save allotment for ' + esc(staffName(s)) + '">Save</button>'
      + (msg ? '<p class="' + (msg.ok ? 'uni-op-ok' : 'uni-err') + ' uni-op-rowmsg" role="' + (msg.ok ? 'status' : 'alert') + '">' + esc(msg.text) + '</p>' : '')
      + '</div>';
  }
  function paintAllotments(){
    var el = mountFor('allotments'); if(!el) return;
    if(!al.loaded){ el.innerHTML = loadingHtml(); return; }
    // Keep focus (and the caret) on the field being typed in when the list repaints.
    var a = document.activeElement, keep = null;
    if(a && el.contains(a) && a.id){ keep = { id: a.id, s: a.selectionStart, e: a.selectionEnd }; }
    var y = nyYear();
    el.innerHTML = '<div class="uni-op">'
      + (al.err ? '<div class="uni-err uni-load-err" role="alert"><span>Couldn’t load allotments: ' + esc(al.err) + '</span><button type="button" class="btn-secondary uni-retry" data-uni-op-retry="allotments">Try again</button></div>' : '')
      + '<section class="pc pc-g uni-op-default" aria-labelledby="uni-op-default-h">'
      +   '<div class="uni-op-default-main"><h3 class="pc-l uni-op-h" id="uni-op-default-h">Company default</h3><p class="uni-bal-sub">Everyone gets this each calendar year unless they have their own amount below.</p></div>'
      +   '<div class="uni-op-default-form"><label class="m-sr" for="uni-op-default">Default yearly allotment</label><div class="uni-op-money"><span aria-hidden="true">$</span><input type="text" inputmode="decimal" id="uni-op-default" value="' + esc(defDraft != null ? defDraft : amountText(al.def)) + '" autocomplete="off"></div>'
      +   '<button type="button" class="btn-primary uni-op-btn" data-uni-op-save-default>Save</button></div>'
      +   (defMsg ? '<p class="uni-err" role="alert">' + esc(defMsg) + '</p>' : '')
      + '</section>'
      + '<section class="pc pc-b uni-op-people" aria-labelledby="uni-op-people-h">'
      +   '<div class="uni-op-people-head"><h3 class="pc-l uni-op-h" id="uni-op-people-h">Per person, ' + y + '</h3><p class="uni-bal-sub"><strong>Yearly</strong> replaces the default every year. <strong>This year only</strong> replaces both for ' + y + ' and falls away on Jan 1. Leave a field blank to clear it.</p></div>'
      +   (al.staff.length ? al.staff.map(staffRowHtml).join('') : '<p class="uni-op-none">No active staff.</p>')
      + '</section>'
      + '</div>';
    if(keep){ var n = document.getElementById(keep.id); if(n){ n.focus(); try{ n.setSelectionRange(keep.s, keep.e); }catch(e){} } }
    applyPendingFocus();
  }
  function applyPendingFocus(){
    if(!pendingFocus) return;
    var el = mountFor('allotments'); if(!el) return;
    var row = el.querySelector('[data-uni-op-staff="' + cssId(pendingFocus) + '"]'); if(!row) return;
    pendingFocus = null;
    row.classList.add('is-flash'); setTimeout(function(){ row.classList.remove('is-flash'); }, 1800);
    try{ row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }catch(e){ row.scrollIntoView(); }
    var inp = row.querySelector('[data-uni-op-yearly]'); if(inp) inp.focus({ preventScroll: true });
  }
  async function saveRow(row, btn){
    var id = row.getAttribute('data-uni-op-staff');
    var yv = parseAmount(row.querySelector('[data-uni-op-yearly]').value), tv = parseAmount(row.querySelector('[data-uni-op-year]').value);
    if(yv.error || tv.error){ rowMsg[id] = { text: yv.error || tv.error }; paintAllotments(); return; }
    btn.disabled = true; btn.classList.add('m-busy');
    var rec = { staff_id: id, yearly: yv.value, year_amount: tv.value, year_amount_year: tv.value == null ? null : nyYear() };
    var res = await safe(HubDB.client.from('hub_uniform_allotments').upsert(rec, { onConflict: 'staff_id' }));
    var err = errText(res);
    btn.disabled = false; btn.classList.remove('m-busy');
    if(err){ rowMsg[id] = { text: err }; paintAllotments(); return; }
    delete drafts[id];
    al.rows[id] = Object.assign({}, al.rows[id] || {}, rec);
    rowMsg[id] = { ok: true, text: 'Saved' };
    delete profCache[id];
    paintAllotments();
    setTimeout(function(){ if(rowMsg[id] && rowMsg[id].ok){ delete rowMsg[id]; paintAllotments(); } }, 2500);
    await loadBalances([id]); paintAllotments();
    if(id === uid() && window.hqUniforms) hqUniforms.load().catch(function(){});
  }
  async function saveDefault(btn){
    var inp = document.getElementById('uni-op-default'), v = parseAmount(inp && inp.value);
    if(v.error || v.value == null){ defMsg = v.error || 'Enter the default yearly amount, e.g. 250.'; paintAllotments(); return; }
    btn.disabled = true; btn.classList.add('m-busy');
    var res = await safe(HubDB.client.from('hub_uniform_settings').update({ default_allotment: v.value }).eq('id', true));
    var err = errText(res);
    btn.disabled = false; btn.classList.remove('m-busy');
    if(err){ defMsg = err; paintAllotments(); return; }
    defMsg = ''; defDraft = null; al.def = v.value; profCache = {};
    toast('Default allotment saved');
    paintAllotments();
    await loadBalances(al.staff.map(function(s){ return s.user_id; })); paintAllotments();
    if(window.hqUniforms) hqUniforms.load().catch(function(){});
  }

  // ---------- events (one delegated handler per panel element) ----------
  function bindPanel(el){
    if(el.__uniOps) return; el.__uniOps = true;
    el.addEventListener('click', function(e){
      var t = e.target.closest('button'); if(!t || !el.contains(t)) return;
      var card = t.closest('[data-uni-op-order]'), oid = card && card.getAttribute('data-uni-op-order');
      var o = oid && findOrder(oid);
      if(t.hasAttribute('data-uni-op-filter')){ filter = t.getAttribute('data-uni-op-filter'); paintOrders(); var b = el.querySelector('[data-uni-op-filter="' + filter + '"]'); if(b) b.focus(); }
      else if(t.hasAttribute('data-uni-op-retry')){ if(t.getAttribute('data-uni-op-retry') === 'allotments') loadAllotments(); else loadOrders(); }
      else if(t.hasAttribute('data-uni-op-act') && o){
        var st = t.getAttribute('data-uni-op-act');
        if(st === 'declined'){
          askNote({ title: 'Decline order', danger: true, confirm: 'Decline order', label: 'Note to ' + (o.employee || 'the employee'), placeholder: 'e.g. Out of stock in that size',
            lead: esc(o.employee || 'This person') + '’s order (' + esc(summary(o)) + ', ' + fmt(o.total) + ') is declined and nothing is charged. They get a notification with your note.',
            run: function(note){ return setStatus(o.id, 'declined', note).then(function(){ toast('Order declined'); }); } });
          return;
        }
        t.disabled = true; t.classList.add('m-busy');
        setStatus(o.id, st, null).then(function(){ toast(st === 'ordered' ? 'Marked as ordered' : 'Marked as delivered'); }, function(err){
          rowErr[o.id] = err.message; paintOrders(); paintDeductions(); toast(err.message, 'error');
        });
      }
      else if(t.hasAttribute('data-uni-op-deduct') && o){
        askNote({ title: 'Mark deducted', confirm: 'Mark deducted', label: 'Note', placeholder: 'e.g. split over 2 checks',
          lead: 'Payroll took <strong>' + fmt(o.overage) + '</strong> from ' + esc(o.employee || 'this person') + ' for this order (' + esc(summary(o)) + '). Once marked, the order can no longer be declined.',
          run: async function(note){
            var res = await safe(HubDB.client.rpc('hub_uniform_mark_deducted', { p_order: o.id, p_note: note }));
            var err = errText(res); if(err) throw new Error(err);
            delete rowErr[o.id];
            await loadOrders();
            toast('Marked deducted');
          } });
      }
      else if(t.hasAttribute('data-uni-op-save')){ var row = t.closest('[data-uni-op-staff]'); if(row) saveRow(row, t); }
      else if(t.hasAttribute('data-uni-op-save-default')) saveDefault(t);
    });
    el.addEventListener('input', function(e){
      var t = e.target, row = t.closest && t.closest('[data-uni-op-staff]');
      if(t.id === 'uni-op-default'){ defDraft = t.value; return; }
      if(!row) return;
      var id = row.getAttribute('data-uni-op-staff'), d = drafts[id] || (drafts[id] = {});
      if(t.hasAttribute('data-uni-op-yearly')) d.yearly = t.value;
      if(t.hasAttribute('data-uni-op-year')) d.year = t.value;
    });
    el.addEventListener('keydown', function(e){
      if(e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      var row = e.target.closest('[data-uni-op-staff]');
      var b = row ? row.querySelector('[data-uni-op-save]') : (e.target.id === 'uni-op-default' ? el.querySelector('[data-uni-op-save-default]') : null);
      if(b){ e.preventDefault(); b.click(); }
    });
    el.addEventListener('toggle', function(e){ if(e.target.matches && e.target.matches('[data-uni-op-group="done"]')) historyOpen = e.target.open; }, true);
  }

  // ---------- live updates ----------
  var subscribed = false, liveTimer = null;
  function subscribe(){
    if(subscribed || !window.HubDB || typeof HubDB.subscribe !== 'function') return;
    subscribed = true;
    try{
      HubDB.subscribe('hub_uniform_orders', function(){
        profCache = {};
        clearTimeout(liveTimer);
        liveTimer = setTimeout(function(){ if(mountFor('orders') || mountFor('deductions') || (reactOn() && ord.loaded)) loadOrders(); }, 250);
      });
    }catch(e){ console.warn('Hero HQ: uniform admin live updates unavailable', e); }
  }

  // ---------- tab registration ----------
  function tab(id, label, paint, load){
    return { id: id, label: label, render: function(el){
      if(!el) return;
      // One element can host several tabs in turn: only the tab rendered last owns it.
      Object.keys(mounts).forEach(function(k){ if(mounts[k] === el) mounts[k] = null; });
      mounts[id] = el; el.__uniOpTab = id; bindPanel(el); subscribe();
      paint();
      load();
    } };
  }
  var TABS = [
    tab('orders', 'Orders', paintOrders, loadOrders),
    tab('deductions', 'Deductions', paintDeductions, loadOrders),
    tab('allotments', 'Allotments', paintAllotments, loadAllotments)
  ];
  if(window.hqUniformAdmin && typeof window.hqUniformAdmin.registerTab === 'function') TABS.forEach(function(t){ window.hqUniformAdmin.registerTab(t); });
  else TABS.forEach(function(t){ (window.hqUniformAdminTabs = window.hqUniformAdminTabs || []).push(t); });

  // Opens Uniforms → Allotments with that person's row focused (the Edit link on a profile).
  window.hqUniformEditAllotment = function(staffId){
    if(!isAdmin() || !staffId) return;
    if(reactOn() && window.hqUniformsUI){
      if(typeof window.goTo === 'function') window.goTo('uniforms');
      window.hqUniformsUI.editAllotment(String(staffId));
      return;
    }
    pendingFocus = String(staffId);
    if(typeof window.goTo === 'function') window.goTo('uniforms');
    setTimeout(function(){
      if(window.hqUniformAdmin && typeof window.hqUniformAdmin.registerTab === 'function'){
        try{ window.hqUniformAdmin.tab = 'allotments'; }catch(e){}
        if(!mountFor('allotments') && typeof window.hqUniformAdmin.render === 'function'){ window.hqUniformAdmin.render(); try{ window.hqUniformAdmin.tab = 'allotments'; }catch(e){} }
      } else {
        // No admin tab framework on this page: show the Allotments editor on its own under the staff view.
        var r = document.getElementById('uni-admin-root'); if(!r) return;
        var host = document.getElementById('uni-op-standalone');
        if(!host){ host = document.createElement('div'); host.id = 'uni-op-standalone'; r.appendChild(host); }
        TABS[2].render(host);
      }
      applyPendingFocus();
    }, 60);
  };

  // ---------- profile line ----------
  var profCache = {}, profFor = '';   // staffId -> { bal, err, at, pending }
  function profLineHtml(id, b){
    var edit = isAdmin() ? ' <button type="button" class="uni-prof-edit" data-uni-prof-edit data-staff="' + esc(id) + '" onclick="event.stopPropagation();hqUniformEditAllotment(this.getAttribute(\'data-staff\'))">Edit</button>' : '';
    return '<div><strong>Uniforms:</strong> ' + fmt(b.remaining) + ' left of ' + fmt(b.allotment) + edit + '</div>';
  }
  function fetchProf(id){
    var c = profCache[id] || (profCache[id] = {});
    if(c.pending) return;
    c.pending = true;
    fetchBalance(id).then(function(b){ c.bal = b; c.err = ''; }, function(e){ c.err = e.message; }).then(function(){
      c.pending = false; c.at = Date.now();
      // Fill the placeholders from this answer even if the cache was replaced meanwhile (no newer fetch fills them).
      document.querySelectorAll('[data-uni-prof="' + cssId(id) + '"]').forEach(function(n){
        if(c.bal) n.outerHTML = profLineHtml(id, c.bal); else n.remove();
      });
    });
  }
  // HTML for the profile card: your own balance, or anyone's for admins (with an Edit link). '' otherwise.
  window.hqUniformProfileLine = function(x){
    var id = x && x.staffId, me = uid();
    if(!id || !me || !window.HubDB || !HubDB.client) return '';
    if(!isAdmin() && id !== me) return '';
    if(profFor !== me){ profCache = {}; profFor = me; }
    var c = profCache[id];
    if(!c || (!c.pending && Date.now() - (c.at || 0) > PROFILE_TTL)) fetchProf(id);
    c = profCache[id];
    if(c.bal) return profLineHtml(id, c.bal);
    if(c.err && !c.pending) return '';
    return '<div class="uni-prof-line" data-uni-prof="' + esc(id) + '"><strong>Uniforms:</strong> <span class="uni-prof-wait">Loading…</span></div>';
  };
  // The same balance as figures, for the Team Directory's locker: a promise of { remaining, allotment }, or null when
  // this person isn't yours to see (same rule as above).
  window.hqUniformBalanceOf = function(x){
    var id = x && x.staffId, me = uid();
    if(!id || !me || !window.HubDB || !HubDB.client || (!isAdmin() && id !== me)) return null;
    return fetchBalance(id).then(function(b){ return { remaining: b.remaining, allotment: b.allotment, canEdit: isAdmin() }; });
  };
  if(window.hqUniforms && typeof hqUniforms.onChange === 'function') hqUniforms.onChange(function(){ delete profCache[uid()]; });

  // ---------- data and saves for the React page (src/uniforms); no drawing ----------
  // Saves one person's Yearly and This year only amounts. Resolves { error } or {}.
  async function saveAllotment(id, yearlyRaw, yearRaw){
    var yv = parseAmount(yearlyRaw), tv = parseAmount(yearRaw);
    if(yv.error || tv.error) return { error: yv.error || tv.error };
    var rec = { staff_id: id, yearly: yv.value, year_amount: tv.value, year_amount_year: tv.value == null ? null : nyYear() };
    var res = await safe(HubDB.client.from('hub_uniform_allotments').upsert(rec, { onConflict: 'staff_id' }));
    var err = errText(res); if(err) return { error: err };
    delete drafts[id];
    al.rows[id] = Object.assign({}, al.rows[id] || {}, rec);
    delete profCache[id];
    say();
    loadBalances([id]).then(say);
    if(id === uid() && window.hqUniforms) hqUniforms.load().catch(function(){});
    return {};
  }
  async function saveDefaultData(raw){
    var v = parseAmount(raw);
    if(v.error || v.value == null) return { error: v.error || 'Enter the default yearly amount, e.g. 250.' };
    var res = await safe(HubDB.client.from('hub_uniform_settings').update({ default_allotment: v.value }).eq('id', true));
    var err = errText(res); if(err) return { error: err };
    defDraft = null; al.def = v.value; profCache = {};
    toast('Default allotment saved');
    say();
    loadBalances(al.staff.map(function(s){ return s.user_id; })).then(say);
    if(window.hqUniforms) hqUniforms.load().catch(function(){});
    return {};
  }
  async function markDeducted(id, note){
    var res = await safe(HubDB.client.rpc('hub_uniform_mark_deducted', { p_order: id, p_note: note || null }));
    var err = errText(res); if(err) throw new Error(err);
    delete rowErr[id];
    await loadOrders();
    profCache = {};
  }
  window.hqUniformOps = {
    reactOn: reactOn,
    orders: function(){ return { list: ord.list, open: ord.open, loaded: ord.loaded, err: ord.err, rowErr: Object.assign({}, rowErr) }; },
    loadOrders: function(){ subscribe(); return loadOrders(); },
    setStatus: function(id, status, note){ return setStatus(id, status, note || null).catch(function(e){ rowErr[id] = e.message; say(); throw e; }); },
    markDeducted: markDeducted,
    actionsFor: actionsFor, summary: summary,
    allotments: function(){ return { staff: al.staff, rows: al.rows, def: al.def, bal: al.bal, balErr: al.balErr, loaded: al.loaded, err: al.err }; },
    loadAllotments: loadAllotments,
    saveAllotment: saveAllotment, saveDefault: saveDefaultData,
    parseAmount: parseAmount, amountText: amountText, num: num, year: nyYear,
    ROLE: ROLE, NOTE_MAX: NOTE_MAX
  };
  say();
})();
