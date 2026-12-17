// ServiceMinder panel in Settings (admins on the pilot list only). window.hqSmSetup = { sectionHtml(), bind(rootEl), load() }.
// js/settings.js wraps sectionHtml() in its own section card (id "sm", title "ServiceMinder") after App Errors, binds the
// Settings root once and calls load() each time Settings opens.
// The gate: nothing here renders or asks the database unless hqSm.can() is true and hqSm.me.admin is true (js/smjobs.js).
// The pilot list block and View Jobs As show only when hqSm.me.owner is true. The database enforces all of this too;
// these checks only keep screens and requests from happening for no reason.
// Reads hub_sm_setup() -> { runs[{started_at, finished_at, kind, ok, upserted, removed, error}], running, agents[{id, name, kind,
//   user_id, truck, jobs_30d}], homes[{user_id, agent_id}], staff[{user_id, name}], trucks[name], access{everyone, users[]}, owner }.
// Writes hub_sm_agent_set(p_id, p_kind, p_user, p_truck), hub_sm_home_set(p_user, p_agent), hub_sm_access_set(p_users, p_everyone).
// Sync Now calls the hub-sm-sync function with { kind: 'manual' }: replies { skip: 'running' }, { ok: true, upserted, removed },
// { ok: false, error } or a 401 { error: 'denied' }. Selects and switches only, no free text. A failed save shows a snack
// with the message and the control goes back to its old value (the screen is redrawn from the last saved data).
(function(){
  'use strict';
  var TZ = 'America/New_York';
  var S = { uid: '', data: null, err: false, loading: null, sync: false, busy: {}, draft: null };

  function $(id){ return document.getElementById(id); }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sm(){ return window.hqSm || null; }
  function db(){ return window.HubDB && window.HubDB.client; }
  function uid(){ var u = window.authUser; return u && u.uid ? String(u.uid) : ''; }
  function snack(m, kind){ if(window.hhSnack) window.hhSnack(m, { kind: kind || 'ok' }); }
  async function rpc(fn, args){ var r = await db().rpc(fn, args); if(r.error) throw r.error; return r.data; }
  // The gate: the database said can === true for the person signed in now, and that person is an admin.
  function allowed(){ var h = sm(); return !!(h && h.can() && h.me && h.me.admin === true); }
  function owner(){ var h = sm(); return !!(allowed() && h.me.owner === true); }
  function forget(){ S.data = null; S.err = false; S.draft = null; S.busy = {}; S.sync = false; }
  function checkUser(){ if(S.uid !== uid()){ S.uid = uid(); forget(); } }

  // ---------- words ----------
  var F_DAY = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  var F_WHEN = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  var F_CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  function fix(s){ return String(s).replace(/[  ]/g, ' '); }
  function when(t){
    var ms = Date.parse(t); if(!isFinite(ms)) return 'Unknown time';
    if(F_DAY.format(new Date(ms)) === F_DAY.format(new Date(Date.now()))) return 'Today, ' + fix(F_CLOCK.format(new Date(ms)));
    return fix(F_WHEN.format(new Date(ms)));
  }
  function ago(t){
    var m = Math.max(0, Math.floor((Date.now() - Date.parse(t)) / 60000));
    if(!isFinite(m)) return '';
    if(m < 1) return 'just now';
    if(m < 60) return m + ' min ago';
    if(m < 1440) return Math.floor(m / 60) + ' hr ago';
    return Math.floor(m / 1440) + (m < 2880 ? ' day ago' : ' days ago');
  }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  var KIND = { incremental: 'Scheduled', full: 'Nightly check', manual: 'Run by hand' };
  function runLine(r){
    if(r.ok === false) return 'Failed' + (r.error ? ': ' + r.error : '');
    if(r.ok !== true) return 'Did not finish';
    var n = +r.upserted || 0, x = +r.removed || 0;
    return (n || x ? plural(n, 'job', 'jobs') + ' updated' + (x ? ', ' + x + ' removed' : '') : 'No changes');
  }

  // ---------- data helpers ----------
  function agents(){ return (S.data && S.data.agents) || []; }
  function staff(){ return (S.data && S.data.staff) || []; }
  function isLinked(a){
    if(a.kind === 'calendar') return true;
    if(a.kind === 'truck') return !!String(a.truck || '').trim();
    if(a.kind === 'person') return !!a.user_id;
    return false;
  }
  // An agent needs linking when it is not linked and is either a truck or person, or has recent jobs to place.
  function needsLink(a){ return !isLinked(a) && (a.kind === 'truck' || a.kind === 'person' || (+a.jobs_30d || 0) > 0); }
  function sorted(){
    var list = agents().slice();
    function rank(a){ return needsLink(a) && (+a.jobs_30d || 0) > 0 ? 0 : needsLink(a) ? 1 : 2; }
    return list.map(function(a, i){ return { a: a, i: i }; }).sort(function(x, y){
      return rank(x.a) - rank(y.a) || (rank(x.a) === 0 ? (+y.a.jobs_30d || 0) - (+x.a.jobs_30d || 0) : 0) || String(x.a.name || '').localeCompare(String(y.a.name || ''), 'en', { numeric: true }) || x.i - y.i;
    }).map(function(x){ return x.a; });
  }
  function homeOf(u){ var h = ((S.data && S.data.homes) || []).filter(function(x){ return String(x.user_id) === String(u); })[0]; return h ? String(h.agent_id) : ''; }
  function truckAgents(){ return agents().filter(function(a){ return a.kind === 'truck'; }); }
  function resetDraft(){
    var a = (S.data && S.data.access) || {}, u = {}, o = S.data && S.data.owner;
    (a.users || []).forEach(function(x){ u[x] = true; });
    if(o) u[o] = true;
    S.draft = { everyone: !!a.everyone, users: u };
  }
  function dirty(){
    if(!S.draft || !S.data) return false;
    var a = S.data.access || {}, saved = {}, o = S.data.owner;
    (a.users || []).forEach(function(x){ saved[x] = true; }); if(o) saved[o] = true;
    if(!!a.everyone !== S.draft.everyone) return true;
    var k1 = Object.keys(saved).sort().join(), k2 = Object.keys(S.draft.users).filter(function(k){ return S.draft.users[k]; }).sort().join();
    return k1 !== k2;
  }

  // ---------- markup ----------
  function opt(v, label, cur){ return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function syncHtml(){
    var d = S.data, runs = d.runs || [], r = runs[0], busy = S.sync || !!d.running, chip, line;
    if(busy){ chip = '<span class="smj-chip">Syncing</span>'; line = '<b>Checking ServiceMinder for changes</b>'; }
    else if(!r){ chip = '<span class="smj-chip">Waiting</span>'; line = '<b>No syncs yet</b>'; }
    else if(r.ok === true){ chip = '<span class="smj-chip ok">Healthy</span>'; line = '<b>Last sync ' + esc(when(r.started_at)) + '</b> (' + esc(ago(r.started_at)) + ')'; }
    else {
      chip = r.ok === false ? '<span class="smj-chip bad">Failed</span>' : '<span class="smj-chip warn">Did not finish</span>';
      line = '<b>' + (r.ok === false ? 'Last sync failed' : 'Last sync did not finish') + '</b>, ' + esc(when(r.started_at)) + (r.ok === false && r.error ? '<br>' + esc(r.error) : '');
    }
    return '<div class="sm-blk"><div class="smj-top"><h4>Sync</h4>' + chip + '</div><p>' + line + '</p>' +
      '<p>Runs every 20 minutes, 6 AM to 8 PM, Monday to Saturday, and a full check runs each night. Hero HQ never changes anything in ServiceMinder.</p>' +
      '<div class="smj-btns"><button type="button" class="smj-btn is-slim is-fill" data-sm-sync' + (busy ? ' disabled' : '') + '>' + (S.sync ? 'Syncing' : 'Sync now') + '</button></div>' +
      (runs.length ? '<div class="smj-runs">' + runs.slice(0, 4).map(function(x){ return '<div><b>' + esc(when(x.started_at)) + '</b><span>' + esc((KIND[x.kind] || 'Run') + ': ' + runLine(x)) + '</span></div>'; }).join('') + '</div>' : '') + '</div>';
  }
  function agentRow(a){
    var id = String(a.id), kind = a.kind === 'truck' || a.kind === 'person' || a.kind === 'calendar' ? a.kind : 'unknown', b = !!S.busy['a' + id];
    var jobs = +a.jobs_30d || 0, sub = jobs ? 'On ' + plural(jobs, 'job', 'jobs') + ' in the last 30 days' : 'No jobs in the last 30 days';
    var link = '', cur = '';
    if(kind === 'truck'){
      cur = String(a.truck || '').trim();
      var names = ((S.data && S.data.trucks) || []).slice(); if(cur && names.indexOf(cur) < 0) names.push(cur);
      link = opt('', 'Not linked', cur) + names.map(function(n){ return opt(n, n, cur); }).join('');
    } else if(kind === 'person'){
      cur = a.user_id ? String(a.user_id) : '';
      link = opt('', 'Not linked', cur) + staff().map(function(p){ return opt(p.user_id, p.name, cur); }).join('');
    } else link = opt('', kind === 'calendar' ? 'No link needed' : 'Pick a kind first', '');
    var st = kind === 'calendar' ? ['', 'Calendar'] : isLinked(a) ? ['ok', 'Linked'] : kind === 'unknown' ? ['warn', 'Not set'] : ['warn', 'Not linked'];
    return '<div class="smj-set" data-sm-agent="' + esc(id) + '"><div class="who" data-no-tc>' + esc(a.name) + '<small>' + esc(sub) + '</small></div>' +
      '<label data-no-tc>Kind<select data-sm-kind="' + esc(id) + '"' + (b ? ' disabled' : '') + '>' + opt('unknown', 'Not set', kind) + opt('truck', 'Truck', kind) + opt('person', 'Person', kind) + opt('calendar', 'Calendar', kind) + '</select></label>' +
      '<label data-no-tc>Links to<select data-sm-link="' + esc(id) + '"' + (b || kind === 'calendar' || kind === 'unknown' ? ' disabled' : '') + '>' + link + '</select></label>' +
      '<span class="smj-chip ' + st[0] + '">' + st[1] + '</span></div>';
  }
  function agentsHtml(){
    var n = agents().filter(needsLink).length;
    var head = n === 0 ? 'Every agent is linked' : n === 1 ? '1 Agent Needs Linking' : n + ' Agents Need Linking';
    return '<div class="sm-blk"><h4>' + head + '</h4><p>Tell Hero HQ what each ServiceMinder agent is. A job reaches a tech’s phone once its truck and people are linked.</p>' +
      (agents().length ? sorted().map(agentRow).join('') : '<p>No agents yet. They appear after the first sync.</p>') + '</div>';
  }
  function homesHtml(){
    var trucks = truckAgents();
    return '<div class="sm-blk"><h4>Home trucks</h4><p>A tech also sees every job on their home truck, even one they were not added to.</p>' +
      (staff().length ? staff().map(function(p){
        var cur = homeOf(p.user_id), b = !!S.busy['h' + p.user_id];
        return '<div class="smj-set"><div class="who" data-no-tc>' + esc(p.name) + '</div><label data-no-tc>Home truck<select data-sm-home="' + esc(p.user_id) + '"' + (b ? ' disabled' : '') + '>' + opt('', 'No home truck', cur) +
          trucks.map(function(a){ return opt(a.id, String(a.truck || '').trim() || a.name, cur); }).join('') + '</select></label></div>';
      }).join('') : '<p>No staff found.</p>') + '</div>';
  }
  function accessHtml(){
    var d = S.draft || { everyone: false, users: {} }, own = (S.data && S.data.owner) || uid(), b = !!S.busy.access;
    return '<div class="sm-blk"><h4>Who can see ServiceMinder</h4><p>Only people on this list get the Jobs page. You always stay on it.</p>' +
      '<div class="smj-set sm-switch"><div class="who">Everyone<small>Turn on to give every signed-in person the Jobs page.</small></div>' +
      '<button type="button" role="switch" class="sm-hit" aria-checked="' + !!d.everyone + '" aria-label="Everyone" data-sm-everyone' + (b ? ' disabled' : '') + '><span class="sb-switch' + (d.everyone ? ' is-on' : '') + '"><span></span></span></button></div>' +
      staff().map(function(p){
        var mine = String(p.user_id) === String(own);
        return '<label class="smj-set sm-check"><input type="checkbox" data-sm-user="' + esc(p.user_id) + '"' + (d.users[p.user_id] || mine ? ' checked' : '') + (mine || b ? ' disabled' : '') + '><span class="who" data-no-tc>' + esc(p.name) + (mine ? '<small>You</small>' : '') + '</span></label>';
      }).join('') +
      '<div class="smj-btns"><button type="button" class="smj-btn is-slim is-fill" data-sm-access-save' + (b || !dirty() ? ' disabled' : '') + '>' + (b ? 'Saving' : 'Save') + '</button></div></div>';
  }
  function previewHtml(){
    var me = uid();
    return '<div class="sm-blk"><h4>View Jobs as</h4><p>Open the Jobs page the way one person sees it. Nothing is saved on this device, and Stop brings you back to your own view.</p>' +
      '<div class="smj-set"><label data-no-tc>Person<select data-sm-as>' + opt('', 'Pick a person', '') + staff().filter(function(p){ return String(p.user_id) !== me; }).map(function(p){ return opt(p.user_id, p.name, ''); }).join('') + '</select></label></div></div>';
  }
  function bodyHtml(){
    if(S.err && !S.data) return '<p class="sm-note">Couldn’t load the ServiceMinder setup. <button type="button" class="fx-link" data-sm-reload>Try again</button></p>';
    if(!S.data) return '<p class="sm-note fx-muted">Loading…</p>';
    return '<div class="sm-wrap">' + syncHtml() + agentsHtml() + homesHtml() + (owner() ? accessHtml() + previewHtml() : '') + '</div>';
  }
  // The inside of the Settings section, or '' when this person may not see it.
  function sectionHtml(){ checkUser(); return allowed() ? bodyHtml() : ''; }

  // ---------- painting ----------
  function focusKey(el){
    if(!el || !el.attributes) return '';
    for(var i = 0; i < el.attributes.length; i++) if(el.attributes[i].name.indexOf('data-sm-') === 0) return el.attributes[i].name + '=' + el.attributes[i].value;
    return '';
  }
  function paint(){
    var body = document.querySelector('#st-sm .st-rows');
    if(body){
      if(!allowed()){ document.dispatchEvent(new CustomEvent('hq-sm-setup-change')); return; }
      var key = focusKey(document.activeElement), top = body.contains(document.activeElement);
      body.innerHTML = bodyHtml();
      if(top && key){ var m = body.querySelectorAll('[' + key.split('=')[0] + ']'), i; for(i = 0; i < m.length; i++) if(focusKey(m[i]) === key){ try{ m[i].focus({ preventScroll: true }); }catch(e){} break; } }
    } else document.dispatchEvent(new CustomEvent('hq-sm-setup-change'));
  }
  function fetchSetup(){
    return rpc('hub_sm_setup').then(function(d){
      if(!allowed()) return;
      S.data = d || {}; S.err = false; if(!S.draft || !dirty()) resetDraft();
    });
  }
  function load(){
    checkUser();
    if(S.loading) return S.loading;
    var h = sm(); if(!h) return Promise.resolve();
    var p = Promise.resolve(h.refresh()).then(function(){
      if(!allowed()){ forget(); return; }
      return fetchSetup().catch(function(e){ if(window.console) console.warn('Hero HQ: ServiceMinder setup', e && e.message); if(!S.data) S.err = true; });
    }).then(function(){ if(S.loading === p) S.loading = null; paint(); });
    S.loading = p;
    return p;
  }

  // ---------- actions ----------
  function fail(e, what){ snack((e && e.message) || ('Couldn’t ' + what + '. Try again.'), 'error'); }
  async function errText(e){
    try{ if(e && e.context && typeof e.context.json === 'function'){ var j = await e.context.json(); if(j && j.error) return j.error === 'denied' ? 'you are not allowed to run it' : String(j.error); } }catch(x){}
    return (e && e.message) || 'try again';
  }
  async function syncNow(){
    if(!allowed() || S.sync || (S.data && S.data.running)) return;
    S.sync = true; paint();
    var msg, kind = 'ok';
    try{
      var r = await db().functions.invoke('hub-sm-sync', { body: { kind: 'manual' } });
      if(r.error) throw r.error;
      var d = r.data || {};
      if(d.skip === 'running'){ msg = 'A sync is already running.'; kind = 'info'; }
      else if(d.ok === true){ var n = +d.upserted || 0, x = +d.removed || 0; msg = 'Sync finished. ' + (n || x ? plural(n, 'job', 'jobs') + ' updated' + (x ? ', ' + x + ' removed' : '') + '.' : 'No changes.'); }
      else { msg = 'Sync failed: ' + (d.error ? String(d.error) : d.ok === false ? 'try again' : 'ServiceMinder gave no answer'); kind = 'error'; }
    }catch(e){ msg = 'Sync failed: ' + await errText(e); kind = 'error'; }
    S.sync = false;
    snack(msg, kind);
    try{ await fetchSetup(); }catch(e){}
    paint();
  }
  async function setAgent(id, kind, user, truck){
    var a = agents().filter(function(x){ return String(x.id) === String(id); })[0]; if(!a || S.busy['a' + id]) return;
    S.busy['a' + id] = true; paint();
    try{
      await rpc('hub_sm_agent_set', { p_id: a.id, p_kind: kind, p_user: user, p_truck: truck });
      a.kind = kind; a.user_id = kind === 'person' ? user : null; a.truck = kind === 'truck' ? truck : null;
      if(kind !== 'truck') S.data.homes = (S.data.homes || []).filter(function(h){ return String(h.agent_id) !== String(a.id); });
      snack('Saved');
    }catch(e){ fail(e, 'save that agent'); }
    delete S.busy['a' + id]; paint();
  }
  async function setHome(user, agentId){
    var key = 'h' + user; if(S.busy[key]) return;
    S.busy[key] = true; paint();
    try{
      var a = agentId === '' ? null : truckAgents().filter(function(x){ return String(x.id) === String(agentId); })[0];
      await rpc('hub_sm_home_set', { p_user: user, p_agent: a ? a.id : null });
      S.data.homes = (S.data.homes || []).filter(function(h){ return String(h.user_id) !== String(user); });
      if(a) S.data.homes.push({ user_id: user, agent_id: a.id });
      snack('Saved');
    }catch(e){ fail(e, 'save that home truck'); }
    delete S.busy[key]; paint();
  }
  async function saveAccess(){
    if(!owner() || S.busy.access || !dirty()) return;
    var users = Object.keys(S.draft.users).filter(function(k){ return S.draft.users[k]; }), every = !!S.draft.everyone;
    S.busy.access = true; paint();
    try{
      await rpc('hub_sm_access_set', { p_users: users, p_everyone: every });
      S.data.access = { everyone: every, users: users };
      snack('Saved');
    }catch(e){ fail(e, 'save who can see ServiceMinder'); resetDraft(); }
    delete S.busy.access; paint();
  }
  function accessInPlace(){
    try{ document.dispatchEvent(new CustomEvent('hq-sm-setup-change')); }catch(e){}
    var b = document.querySelector('#st-sm [data-sm-access-save]'); if(b) b.disabled = !dirty();
    var sw = document.querySelector('#st-sm [data-sm-everyone]');
    if(sw && S.draft){ var tr = sw.querySelector('.sb-switch'); if(tr) tr.classList.toggle('is-on', S.draft.everyone); sw.setAttribute('aria-checked', String(S.draft.everyone)); }
  }

  function onClick(e){
    var t = e.target.closest && e.target.closest('#st-sm [data-sm-sync], #st-sm [data-sm-everyone], #st-sm [data-sm-access-save], #st-sm [data-sm-reload]');
    if(!t || !allowed()) return;
    if(t.hasAttribute('data-sm-sync')) syncNow();
    else if(t.hasAttribute('data-sm-reload')){ S.err = false; S.data = null; paint(); load(); }
    else if(!owner()) return;
    else if(t.hasAttribute('data-sm-everyone')){ if(S.draft && !S.busy.access){ S.draft.everyone = !S.draft.everyone; accessInPlace(); } }
    else if(t.hasAttribute('data-sm-access-save')) saveAccess();
  }
  function onChange(e){
    var t = e.target; if(!t || !t.closest || !t.closest('#st-sm') || !allowed() || !S.data) return;
    var id;
    if((id = t.getAttribute('data-sm-kind')) != null){ setAgent(id, t.value, null, null); return; }
    if((id = t.getAttribute('data-sm-link')) != null){
      var a = agents().filter(function(x){ return String(x.id) === id; })[0]; if(!a) return;
      if(a.kind === 'truck') setAgent(id, 'truck', null, t.value || null);
      else if(a.kind === 'person') setAgent(id, 'person', t.value || null, null);
      return;
    }
    if((id = t.getAttribute('data-sm-home')) != null){ setHome(id, t.value); return; }
    if((id = t.getAttribute('data-sm-user')) != null){ if(owner() && S.draft){ S.draft.users[id] = !!t.checked; accessInPlace(); } return; }
    if(t.hasAttribute('data-sm-as')){
      var who = t.value; if(!who || !owner()) return;
      var p = staff().filter(function(x){ return String(x.user_id) === who; })[0];
      t.value = '';
      if(sm() && sm().previewAs) sm().previewAs(who, p ? p.name : 'this person');
    }
  }
  function bind(root){
    if(!root || root.__smBound) return;
    root.__smBound = true;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
  }

  // For the React Settings page (src/settings/ServiceMinder.jsx): the same state and saves, read again on
  // 'hq-sm-setup-change' (paint() fires it whenever there is no legacy section on the page).
  var api = {
    allowed: function(){ checkUser(); return allowed(); },
    owner: owner,
    state: function(){ return { data: S.data, err: S.err, sync: S.sync, busy: Object.assign({}, S.busy), draft: S.draft ? { everyone: S.draft.everyone, users: Object.assign({}, S.draft.users) } : null, dirty: dirty() }; },
    load: load,
    reload: function(){ S.err = false; S.data = null; paint(); return load(); },
    syncNow: syncNow,
    setKind: function(id, kind){ return setAgent(id, kind, null, null); },
    setLink: function(id, value){
      var a = agents().filter(function(x){ return String(x.id) === String(id); })[0]; if(!a) return Promise.resolve();
      if(a.kind === 'truck') return setAgent(id, 'truck', null, value || null);
      if(a.kind === 'person') return setAgent(id, 'person', value || null, null);
      return Promise.resolve();
    },
    setHome: setHome,
    setEveryone: function(on){ if(owner() && S.draft && !S.busy.access){ S.draft.everyone = !!on; accessInPlace(); } },
    setUser: function(id, on){ if(owner() && S.draft){ S.draft.users[id] = !!on; accessInPlace(); } },
    saveAccess: saveAccess,
    previewAs: function(who){ if(!who || !owner()) return; var p = staff().filter(function(x){ return String(x.user_id) === String(who); })[0]; if(sm() && sm().previewAs) sm().previewAs(who, p ? p.name : 'this person'); },
    sorted: sorted, needsLink: needsLink, isLinked: isLinked, homeOf: homeOf, truckAgents: truckAgents, agents: agents, staff: staff,
    when: when, ago: ago, runLine: runLine, plural: plural, KIND: KIND, me: uid
  };
  window.hqSmSetup = { sectionHtml: sectionHtml, bind: bind, load: load, api: api };
})();
