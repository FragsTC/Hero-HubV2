// ServiceMinder jobs (Jobs page for techs), shown only to people on the pilot access list.
// Jobs are copied from ServiceMinder by a scheduled sync; this page only reads them through two database functions:
//   hub_sm_me()                      -> { can, owner, admin, view, linked, truck, last_ok }  ({ can: false } for anyone not on the list)
//   hub_sm_jobs(p_from, p_to, p_as)  -> [{ id, start, dur, status, service, total, lines: [{ name, price }], cust: { name, street,
//                                        city, zip, phone }, agents: [{ id, name, kind, user_id, truck, linked }], look }]
// Line prices are final amounts (never multiplied) and `total` is the figure to show.
// The gate: until hub_sm_me says can === true, nothing here fetches jobs or draws them, even when the page is opened
// directly (an admin can goTo any page). A failed hub_sm_me counts as "no". Days and times are always Eastern time.
// Device cache: a tech's own jobs for today and tomorrow are kept in localStorage under 'hh-smjobs:<user id>' as { at, jobs }
// so a bad signal still shows something. It is read only while the gate is open (hub_sm_me said can === true for the person
// signed in now) and a jobs call has failed; the manager view is never stored. It is removed when hub_sm_me says no, when
// the person signs out (auth.js calls hqSm.clearCache()) and when a different person signs in.
// Owner preview: hqSm.previewAs(userId, name) shows the tech layout for that person (hub_sm_jobs p_as) under a "Viewing as" banner
// with Stop; it never touches the device cache.
// window.hqSm = { me, can(), refresh(), open(), jobsFor(fromKey, toKey, asUser), clearCache(), previewAs(), stopPreview(), syncTile(user), syncRow() }   (keys are 'YYYY-MM-DD' Eastern days)
(function(){
  'use strict';
  var TZ = 'America/New_York', DAYS = 15, MAXD = 90, STALE_MS = 2 * 3600000;
  var S = { me: null, meUid: '', meErr: false, meLoading: null, jobs: [], loaded: false, jobsLoading: null, err: false, day: '', today: '', mday: '', showCancel: false, sheet: null, as: null };

  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function user(){ return window.authUser || null; }
  function uid(){ var u = user(); return u && u.uid ? String(u.uid) : ''; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function now(){ return Date.now(); }
  async function rpc(fn, args){ var r = await db().rpc(fn, args); if(r.error) throw r.error; return r.data; }

  // ---------- the gate ----------
  // Only a hub_sm_me answer of exactly can === true, for the person signed in right now, opens anything.
  function can(){ return !!(S.me && S.me.can === true && S.meUid && S.meUid === uid()); }

  // ---------- Eastern days and times ----------
  var F_DAY = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  var F_TIME = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  var F_HM = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hour12: false, weekday: 'short' });
  function part(parts, t){ for(var i = 0; i < parts.length; i++) if(parts[i].type === t) return parts[i].value; return ''; }
  function etKey(ms){ var p = F_DAY.formatToParts(new Date(ms)); return part(p, 'year') + '-' + part(p, 'month') + '-' + part(p, 'day'); }
  function addDays(key, n){ var a = key.split('-'), d = new Date(Date.UTC(+a[0], +a[1] - 1, +a[2] + n)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function keyDate(key){ var a = key.split('-'); return new Date(Date.UTC(+a[0], +a[1] - 1, +a[2], 12)); }
  function fmtKey(key, o){ return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'UTC' }, o)).format(keyDate(key)); }
  function clock(ms){ return F_TIME.format(new Date(ms)).replace(/[  ]/g, ' '); }
  function dur(min){ min = Math.round(num(min)); if(min <= 0) return ''; var h = Math.floor(min / 60), m = min % 60; return (h ? h + ' hr' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : ''); }
  function hasPrice(v){ return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); }   // no price: show no amount, not $0.00
  function money(n){ n = Math.round(num(n) * 100) / 100; return (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function jobDay(j){ var t = Date.parse(j && j.start); return isFinite(t) ? etKey(t) : ''; }
  function dayKeys(){ var out = [], i; for(i = 0; i < DAYS; i++) out.push(addDays(S.today, i)); return out; }

  // ---------- data ----------
  function clear(){
    S.jobs = []; S.loaded = false; S.err = false; S.jobsLoading = null; S.refreshFailed = false; S.fromCache = false;
    if(S.sheet){ try{ S.sheet.close(); }catch(e){} S.sheet = null; }
  }
  // Managers and admins (hub_sm_me view 'all') see one day at a time, 90 days either way; everyone else sees their own 15 days.
  function isAll(){ return can() && !S.as && S.me.view === 'all'; }
  // The signed-in person changed (sign-out and back in, or another person): forget everything about the last one.
  function checkUser(){
    if(S.meUid && S.meUid !== uid()){ clearCache(); S.as = null; S.me = null; S.meUid = ''; S.meErr = false; S.meLoading = null; clear(); S.day = ''; S.mday = ''; }
  }
  // ---------- device cache ----------
  var CK = 'hh-smjobs:', CACHE_NOTE = 'Showing the last copy saved on this phone.', FAIL_NOTE = 'Could not refresh. Showing the last copy loaded.';
  function failLine(){ return S.refreshFailed ? '<span class="smj-fail" role="status">' + FAIL_NOTE + '</span>' : ''; }
  function dropOwn(){ try{ if(uid()) localStorage.removeItem(CK + uid()); }catch(e){} }
  function clearCache(){
    S.as = null;
    try{ var k = [], i; for(i = 0; i < localStorage.length; i++){ var n = localStorage.key(i); if(n && n.indexOf(CK) === 0) k.push(n); } k.forEach(function(n){ localStorage.removeItem(n); }); }catch(e){}
    clear();
  }
  function cacheOn(){ return can() && !S.as && S.me.view !== 'all' && S.me.linked !== false && !!uid(); }
  function cacheWrite(rows){
    if(!cacheOn()) return;
    var lo = S.today, hi = addDays(S.today, 1);
    var keep = rows.filter(function(j){ var d = jobDay(j); return d >= lo && d <= hi; });
    try{ localStorage.setItem(CK + uid(), JSON.stringify({ at: now(), jobs: keep })); }catch(e){}
  }
  function cacheRead(){
    if(!cacheOn()) return null;
    try{
      var o = JSON.parse(localStorage.getItem(CK + uid()));
      if(o && Array.isArray(o.jobs)) return o.jobs.filter(function(j){ return j && jobDay(j) >= S.today; });
    }catch(e){}
    return null;
  }
  function loadMe(){
    checkUser();
    if(!db() || !uid()) return Promise.resolve(null);
    if(S.meLoading) return S.meLoading;
    var who = uid();
    var p = rpc('hub_sm_me').then(function(d){
      if(who !== uid()) return;
      S.me = d && d.can === true ? d : { can: false }; S.meUid = who; S.meAt = now(); S.meErr = false;
      if(S.me.can !== true) clearCache(); else if(S.me.view === 'all') dropOwn();
    }).catch(function(e){
      if(who !== uid()) return;
      if(window.console) console.warn('Hero HQ: ServiceMinder access check', e && e.message);
      S.me = { can: false }; S.meUid = who; S.meAt = now(); S.meErr = true;
    }).then(function(){
      if(S.meLoading === p) S.meLoading = null;
      applyGate();
    });
    S.meLoading = p;
    return p;
  }
  function loadJobs(){
    if(!can()) return Promise.resolve([]);
    if(S.jobsLoading) return S.jobsLoading;
    var who = uid();
    S.today = etKey(now()); if(!S.day || dayKeys().indexOf(S.day) < 0) S.day = S.today;
    var all = isAll();
    if(all && (!S.mday || S.mday < addDays(S.today, -MAXD) || S.mday > addDays(S.today, MAXD))) S.mday = S.today;
    var p = (all ? jobsFor(S.mday, S.mday) : jobsFor(S.today, addDays(S.today, DAYS - 1), S.as && S.as.uid)).then(function(rows){
      if(S.jobsLoading !== p || !can() || who !== uid()) return;
      S.jobs = rows; S.loaded = true; S.err = false; S.fromCache = false; S.refreshFailed = false;
      if(!all) cacheWrite(rows);
    }).catch(function(e){
      if(S.jobsLoading !== p) return;
      if(window.console) console.warn('Hero HQ: ServiceMinder jobs', e && e.message);
      if(S.jobsLoading !== p || !can() || who !== uid()) return;
      var c = all ? null : cacheRead();
      if(S.loaded){ if(!S.fromCache) S.refreshFailed = true; }   // keep what is on screen and say so
      else if(c){ S.jobs = c; S.loaded = true; S.fromCache = true; S.err = false; }
      else S.err = true;
    }).then(function(){ if(S.jobsLoading === p) S.jobsLoading = null; render(); });
    S.jobsLoading = p;
    render();
    return p;
  }
  // The read other parts use (Home, the owner's preview): refuses to ask unless the gate is open.
  function jobsFor(fromKey, toKey, asUser){
    if(!can()) return Promise.resolve([]);
    return rpc('hub_sm_jobs', { p_from: fromKey, p_to: toKey, p_as: asUser || null }).then(function(d){ return can() && Array.isArray(d) ? d : []; });
  }
  // One refresh at a time: goTo can be wrapped by several files, so an open may arrive more than once.
  function refresh(){
    if(S.refreshing) return S.refreshing;
    var p = loadMe().then(function(){ return onPage() && can() ? loadJobs() : null; }).then(function(){ S.refreshing = null; }, function(){ S.refreshing = null; });
    S.refreshing = p;
    return p;
  }
  function onPage(){ var s = $('smjobs'); return !!(s && s.classList.contains('active')); }

  // ---------- menu and bar ----------
  // The page's menu row and tile exist only while can() is true. Admins normally see every page, so the row is hidden by hand.
  // auth.js hh50PersistUser calls hqSm.syncTile and app.js hubApplyRoleTabs calls hqSm.syncRow, so every saved user and
  // every menu pass settles on the gate.
  function syncTile(u){
    if(!u) return;
    var t = Array.isArray(u.tiles) ? u.tiles : (u.tiles = []), i = t.indexOf('smjobs');
    if(can() && i < 0) t.push('smjobs'); else if(!can() && i >= 0) t.splice(i, 1);
  }
  function syncRow(){
    if(can()) return;
    var row = document.querySelector('#hh-desktop-sidebar .m-nav-item[data-item="smjobs"]'), changed = false;
    if(row && row.style.display !== 'none'){ row.style.display = 'none'; changed = true; }
    // A pinned copy at the top of the menu goes too; the nav is repainted so it and the phone bar settle on the gate.
    document.querySelectorAll('#hh-desktop-sidebar [data-pin-item="smjobs"]').forEach(function(p){ p.style.display = 'none'; changed = true; });
    if(changed){ try{ if(window.hhPaintNav) window.hhPaintNav(); }catch(e){} try{ if(window.hhM3Apply) window.hhM3Apply(); }catch(e){} }
  }
  function applyGate(){
    if(!can()){ S.as = null; clear(); }
    syncTile(user()); syncRow();
    try{ if(typeof window.hubApplyRoleTabs === 'function') window.hubApplyRoleTabs(); }catch(e){}
    try{ if(window.hhM3Apply) window.hhM3Apply(); }catch(e){}
    render();
  }
  function wrap(name, after){
    var f = window[name]; if(typeof f !== 'function' || f.__hqSm) return typeof f === 'function';
    var w = function(){ var r = f.apply(this, arguments); try{ after(r); }catch(e){} return r; };
    w.__hqSm = true; for(var k in f) if(f.hasOwnProperty(k)) w[k] = f[k];
    window[name] = w; return true;
  }

  // ---------- words ----------
  function staleNote(){
    var t = Date.parse(S.me && S.me.last_ok), n = now(), p = F_HM.formatToParts(new Date(n));
    var wd = part(p, 'weekday'), hr = +part(p, 'hour') % 24;
    var work = wd !== 'Sun' && hr >= 8 && hr < 20;   // notice only Monday to Saturday, 8 AM to 8 PM Eastern (the sync runs 6 AM to 8 PM)
    return work && (!isFinite(t) || n - t > STALE_MS) ? 'This copy is more than 2 hours old. Check ServiceMinder for the latest.' : '';
  }
  function updatedText(){
    var t = Date.parse(S.me && S.me.last_ok); if(!isFinite(t)) return 'Not updated yet';
    var m = Math.max(0, Math.floor((now() - t) / 60000));
    if(m < 1) return 'Updated just now';
    if(m < 60) return 'Updated ' + m + ' min ago';
    if(m < 1440) return 'Updated ' + Math.floor(m / 60) + ' hr ago';
    return 'Updated ' + Math.floor(m / 1440) + (m < 2880 ? ' day ago' : ' days ago');
  }

  // ---------- render ----------
  function root(){
    var r = $('smjobs-root'); if(r) return r;
    var s = $('smjobs'); if(!s) return null;
    r = document.createElement('div'); r.id = 'smjobs-root'; (s.querySelector('.tool-body') || s).appendChild(r);
    return r;
  }
  function hero(body, sub){
    return window.hqHero ? window.hqHero({ icon: 'calendar-event', title: 'Jobs', sub: sub || '', body: body || '', cls: 'pgx-smj' }) : '';
  }
  function emptyCard(title, text, retry){
    return '<section class="smj-card smj-plain">' + window.hqEmpty({ title: title, text: text, action: retry ? { label: 'Try Again', icon: false, attrs: 'data-sj="retry"' } : null }) + '</section>';
  }
  function render(){
    var box = root(); if(!box) return;
    var html;
    if(S.meErr) html = hero('', '') + emptyCard('Couldn’t load Jobs', 'Check your signal, then try again.', true);
    else if(!S.me || S.meUid !== uid()) html = '<div class="smj"><div class="smj-skel" aria-hidden="true"><i></i><i></i><i></i></div></div>';
    else if(!can()) html = hero('', '') + emptyCard('Jobs aren’t available', 'Ask an admin if you think you should see this page.');
    else if(S.me.linked === false && S.me.view !== 'all' && !S.as) html = hero('', '') + emptyCard('You’re not linked yet', 'An admin needs to link you to your ServiceMinder name before jobs show here.');
    else if(isAll() && S.mday && S.today) html = mgrHtml();
    else if(S.err && !S.loaded) html = hero('', '') + emptyCard('Couldn’t load jobs', 'Check your signal, then try again.', true);
    else if(!S.loaded) html = '<div class="smj"><div class="smj-skel" aria-hidden="true"><i></i><i></i><i></i></div></div>';
    else html = isAll() ? mgrHtml() : mainHtml();
    if(S.as && can()) html = '<div class="smj-prev" role="status"><span>Viewing as ' + esc(S.as.name) + '</span><button type="button" class="smj-btn is-slim is-fill" data-sj="stop">Stop</button></div>' + html;
    var strip = box.querySelector('.smj-strip'), left = strip ? strip.scrollLeft : null;
    var had = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-sj-day');
    box.innerHTML = html;
    strip = box.querySelector('.smj-strip');
    if(strip){
      if(left != null && left > 0) strip.scrollLeft = left;
      else { var cur = strip.querySelector('[aria-pressed="true"]'); if(cur && cur.offsetLeft > strip.clientWidth - 60) strip.scrollLeft = cur.offsetLeft - 8; }
    }
    if(had){ var b = box.querySelector('[data-sj-day="' + had + '"]'); if(b) try{ b.focus({ preventScroll: true }); }catch(e){} }
  }
  function byDay(){
    var m = {}; S.jobs.forEach(function(j){ var k = jobDay(j); if(k) (m[k] = m[k] || []).push(j); });
    Object.keys(m).forEach(function(k){ m[k].sort(function(a, b){ return Date.parse(a.start) - Date.parse(b.start); }); });
    return m;
  }
  function mainHtml(){
    var m = byDay(), keys = dayKeys(), list = m[S.day] || [], n = list.length, note = S.fromCache ? CACHE_NOTE : staleNote();
    var big = n ? '<div class="pgh-big">' + n + '<u>' + (n === 1 ? 'job' : 'jobs') + (S.day === S.today ? ' today' : ' that day') + '</u></div>' : '';
    var strip = '<div class="smj-strip" role="group" aria-label="Pick a day" data-no-tc>' + keys.map(function(k){
      var c = (m[k] || []).length, sel = k === S.day;
      var label = fmtKey(k, { weekday: 'long', month: 'long', day: 'numeric' }) + (k === S.today ? ', today' : '') + ', ' + (c ? c + (c === 1 ? ' job' : ' jobs') : 'No jobs');
      return '<button type="button" class="smj-day" data-sj-day="' + k + '" aria-pressed="' + sel + '" aria-label="' + esc(label) + '"><span>' + fmtKey(k, { weekday: 'short' }) + '</span><b>' + (+k.slice(8)) + '</b><i class="' + (c ? '' : 'none') + '"></i></button>';
    }).join('') + '</div>';
    var head = '<h2 class="smj-dayh" data-no-tc>' + esc(S.day === S.today ? 'Today, ' + fmtKey(S.day, { month: 'long', day: 'numeric' }) : fmtKey(S.day, { weekday: 'long', month: 'long', day: 'numeric' })) + '</h2>';
    var body = n ? list.map(jobHtml).join('') : emptyCard('Nothing booked', 'Jobs come from ServiceMinder.');
    return hero(big, S.me.truck && !S.as ? 'On ' + S.me.truck : 'Next 15 days') +
      '<div class="smj"><div class="smj-up" role="status">' + esc(updatedText()) + failLine() + '</div>' +
      (note ? '<div class="smj-note" role="status">' + esc(note) + '</div>' : '') + strip + head + body + '</div>';
  }
  function jobHtml(j, mgrView){
    var t = Date.parse(j.start), c = j.cust || {}, me = S.as ? S.as.uid : uid();
    var when = clock(t) + (dur(j.dur) ? ' · ' + dur(j.dur) : '');
    var addr = [c.street, c.city].map(function(x){ return String(x || '').trim(); }).filter(Boolean).join(', ');
    var q = [c.street, c.city, c.zip].map(function(x){ return String(x || '').trim(); }).filter(Boolean).join(', ');
    var digits = String(c.phone || '').replace(/\D/g, '');
    var lines = (Array.isArray(j.lines) ? j.lines : []).filter(function(l){ return l && l.name; });
    var hasTotal = j.total != null && isFinite(Number(j.total));
    var crew = mgrView ? [] : (Array.isArray(j.agents) ? j.agents : []).filter(function(a){ return a && a.kind === 'person' && a.name && !(a.user_id && String(a.user_id) === me); }).map(function(a){ return String(a.name).trim(); });
    var hasPlace = !!(String(c.street || '').trim() || String(c.city || '').trim());
    var btns = (q && hasPlace ? '<a class="smj-btn" data-sj="map" href="https://maps.google.com/?q=' + encodeURIComponent(q) + '" target="_blank" rel="noopener">' + ic('pin', 18) + '<span>Map</span></a>' : '') +
      (digits ? '<a class="smj-btn is-fill" data-sj="call" href="tel:' + digits + '"><span>Call</span></a>' : '');
    return '<article class="smj-card" data-sj-job="' + esc(j.id) + '"><div class="smj-top"><span class="smj-when">' + esc(when) + '</span>' + (j.status === 3 ? '<span class="smj-chip ok">Done</span>' : '') + '</div>' +
      '<h3 class="smj-name" data-no-tc>' + esc(c.name || 'No name') + '</h3>' +
      (addr ? '<p class="smj-addr">' + esc(addr) + '</p>' : '') +
      (j.service ? '<p class="smj-svc">' + esc(j.service) + '</p>' : '') +
      (lines.length || hasTotal ? '<div class="smj-lines">' + lines.map(function(l){ return '<div><span>' + esc(l.name) + '</span><span>' + (hasPrice(l.price) ? money(l.price) : '') + '</span></div>'; }).join('') +
        (hasTotal ? '<div class="tot"><span>Total</span><span>' + money(j.total) + '</span></div>' : '') + '</div>' : '') +
      (crew.length ? '<p class="smj-crew">With you: ' + esc(crew.join(', ')) + '</p>' : '') +
      (btns ? '<div class="smj-btns">' + btns + '</div>' : '') + '</article>';
  }


  // ---------- manager and admin view ----------
  var LOOK = { no_person: 'No tech', no_truck: 'No truck', unlinked: 'Not linked', unknown_kind: 'Agent not set up', status: 'Unknown status' };
  function agentsOf(j){ return Array.isArray(j.agents) ? j.agents.filter(Boolean) : []; }
  // Any non-empty look value routes a job to Needs a Look; values this page does not know get the chip 'Needs a look'.
  function looksOf(j){ return Array.isArray(j.look) ? j.look.filter(function(x){ return x != null && x !== ''; }) : []; }
  function lookChips(j){ var seen = {}; return looksOf(j).map(function(k){ return LOOK[k] || 'Needs a look'; }).filter(function(l){ if(seen[l]) return false; seen[l] = 1; return true; }).map(function(l){ return '<span class="smj-chip warn">' + l + '</span>'; }).join(''); }
  // A job's group: its first linked truck agent (by Hero HQ truck name), else its first calendar agent.
  function groupOf(j){
    var a = agentsOf(j), i;
    for(i = 0; i < a.length; i++) if(a[i].kind === 'truck' && String(a[i].truck || '').trim()) return { name: String(a[i].truck).trim(), cal: false };
    for(i = 0; i < a.length; i++) if(a[i].kind === 'calendar' && String(a[i].name || '').trim()) return { name: String(a[i].name).trim(), cal: true };
    return null;
  }
  function isCanceled(j){ return j.status === 4; }
  function rowHtml(j){
    var t = Date.parse(j.start), c = j.cust || {}, hasTotal = j.total != null && isFinite(Number(j.total)) && !(groupOf(j) || {}).cal;
    var chips = (isCanceled(j) ? '<span class="smj-chip bad">Canceled</span>' : j.status === 3 ? '<span class="smj-chip ok">Done</span>' : '') +
      lookChips(j);
    return '<button type="button" class="smj-row' + (isCanceled(j) ? ' is-cancel' : '') + '" data-sj-open="' + esc(j.id) + '"><span class="r1"><span class="smj-when">' + esc(clock(t) + (dur(j.dur) ? ' · ' + dur(j.dur) : '')) + '</span><span class="smj-chips">' + chips + '</span></span>' +
      '<span class="r2" data-no-tc>' + esc(c.name || 'No name') + (c.city ? ' · ' + esc(c.city) : '') + '</span>' +
      '<span class="r3"><span>' + esc(j.service || '') + '</span><span>' + (hasTotal ? money(j.total) : '') + '</span></span></button>';
  }
  function mgrHtml(){
    var k = S.mday, shown = S.jobs.filter(function(j){ return jobDay(j) === k && (S.showCancel || !isCanceled(j)); });
    shown.sort(function(a, b){ return Date.parse(a.start) - Date.parse(b.start); });
    var look = shown.filter(function(j){ return looksOf(j).length || !groupOf(j); }), live = shown.filter(function(j){ return !looksOf(j).length && groupOf(j); });
    var groups = {}, order = [];
    live.forEach(function(j){ var g = groupOf(j), id = (g.cal ? 'c:' : 't:') + g.name; if(!groups[id]){ groups[id] = { name: g.name, cal: g.cal, jobs: [] }; order.push(id); } groups[id].jobs.push(j); });
    order.sort(function(a, b){ var x = groups[a], y = groups[b]; return x.cal !== y.cal ? (x.cal ? 1 : -1) : x.name.localeCompare(y.name, 'en', { numeric: true }); });
    var booked = S.jobs.filter(function(j){ return jobDay(j) === k && !isCanceled(j) && !looksOf(j).length && groupOf(j) && !groupOf(j).cal; }).reduce(function(a, j){ return a + num(j.total); }, 0);
    var nLive = S.jobs.filter(function(j){ return jobDay(j) === k && !isCanceled(j); }).length, nLook = S.jobs.filter(function(j){ return jobDay(j) === k && !isCanceled(j) && (looksOf(j).length || !groupOf(j)); }).length;
    var title = (k === S.today ? 'Today, ' : '') + fmtKey(k, { weekday: 'long', month: 'long', day: 'numeric' });
    var big = nLive ? '<div class="pgh-big">' + nLive + '<u>' + (nLive === 1 ? 'job' : 'jobs') + '</u></div><div class="pgh-chips"><span class="pgh-chip">' + money(booked) + ' booked</span>' +
      (nLook ? '<span class="pgh-chip is-warn">' + nLook + ' to look at</span>' : '') + '</div>' : '';
    var back = k <= addDays(S.today, -MAXD), next = k >= addDays(S.today, MAXD);
    var bar = '<div class="smj-bar"><div class="smj-nav"><button type="button" class="smj-btn is-slim" data-sj-nav="-1"' + (back ? ' disabled' : '') + '>Back</button><h2 class="smj-date" data-no-tc>' + esc(title) + '</h2>' +
      '<button type="button" class="smj-btn is-slim" data-sj-nav="1"' + (next ? ' disabled' : '') + '>Next</button><button type="button" class="smj-btn is-slim is-fill" data-sj-nav="0">Today</button></div>' +
      '<div class="smj-chips"><button type="button" class="smj-btn is-slim" data-sj="cancel" aria-pressed="' + S.showCancel + '">Show Canceled</button><span class="smj-up">' + esc(updatedText()) + failLine() + '</span></div></div>';
    var note = staleNote();
    if(!S.loaded) return hero('', title) + '<div class="smj is-mgr">' + bar + (S.err ? emptyCard('Couldn’t load jobs', 'Check your signal, then try again.', true) : '<div class="smj-skel" aria-hidden="true"><i></i><i></i></div>') + '</div>';
    var lookCard = look.length ? '<section class="smj-card smj-look" aria-label="Needs a Look"><h2>Needs a Look</h2><p>These jobs are set up wrong in ServiceMinder. Fix them there.</p>' + look.map(rowHtml).join('') + '</section>' : '';
    var cards = order.map(function(id){
      var g = groups[id], sum = g.jobs.filter(function(j){ return !isCanceled(j); }).reduce(function(a, j){ return a + num(j.total); }, 0);
      return '<section class="smj-card smj-grp" data-grp="' + esc(g.name) + '" aria-label="' + esc(g.name) + '"><div class="smj-ghead"><h2 data-no-tc>' + esc(g.name) + '</h2>' + (g.cal ? '' : '<b>' + money(sum) + '</b>') + '</div>' + g.jobs.map(rowHtml).join('') + '</section>';
    }).join('');
    var empty = !look.length && !order.length ? emptyCard('Nothing booked', 'Jobs come from ServiceMinder.') : '';
    return hero(big, title) + '<div class="smj is-mgr">' + bar + (note ? '<div class="smj-note" role="status">' + esc(note) + '</div>' : '') + lookCard + (cards ? '<div class="smj-grid">' + cards + '</div>' : '') + empty + '</div>';
  }
  function openSheet(id){
    var j = null; S.jobs.forEach(function(x){ if(String(x.id) === String(id)) j = x; });
    if(!j || !can() || !window.hhSheet) return;
    var el = document.createElement('div'); el.className = 'smj';
    var names = agentsOf(j).map(function(a){ return String((a.kind === 'truck' && a.truck) || a.name || '').trim(); }).filter(Boolean);
    var chips = lookChips(j);
    el.innerHTML = jobHtml(j, true).replace(/^<article class="smj-card"/, '<article class="smj-card smj-flat"') + (chips ? '<div class="smj-chips">' + chips + '</div>' : '') +
      '<p class="smj-crew">' + (names.length ? 'On the job: ' + esc(names.join(', ')) : 'No one is on this job in ServiceMinder') + '</p>';
    if(S.sheet){ try{ S.sheet.close(); }catch(e){} }
    S.sheet = window.hhSheet({ title: fmtKey(jobDay(j) || S.mday, { weekday: 'long', month: 'long', day: 'numeric' }), body: el, onClose: function(){ S.sheet = null; } });
  }
  function nav(n){
    var k = n === 0 ? S.today : addDays(S.mday, n), lo = addDays(S.today, -MAXD), hi = addDays(S.today, MAXD);
    k = k < lo ? lo : k > hi ? hi : k;
    if(k === S.mday && S.loaded) return;
    S.mday = k; S.loaded = false; S.err = false; S.jobsLoading = null; S.refreshFailed = false;
    if(S.sheet){ try{ S.sheet.close(); }catch(e){} }
    render(); loadJobs();
  }

  // ---------- wiring ----------
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('#smjobs-root [data-sj-day], #smjobs-root [data-sj="retry"], #smjobs-root [data-sj-nav], #smjobs-root [data-sj="cancel"], #smjobs-root [data-sj="stop"], #smjobs-root [data-sj-open]'); if(!t) return;
    if(!can() && !t.hasAttribute('data-sj-day') && t.getAttribute('data-sj') !== 'retry') return;
    if(t.hasAttribute('data-sj-nav')){ if(isAll()) nav(Number(t.getAttribute('data-sj-nav'))); return; }
    if(t.getAttribute('data-sj') === 'stop'){ stopPreview(); return; }
    if(t.getAttribute('data-sj') === 'cancel'){ S.showCancel = !S.showCancel; render(); return; }
    if(t.hasAttribute('data-sj-open')){ openSheet(t.getAttribute('data-sj-open')); return; }
    if(t.hasAttribute('data-sj-day')){ S.day = t.getAttribute('data-sj-day'); render(); return; }
    S.meErr = false; S.err = false; S.me = null; S.meUid = ''; S.meLoading = null; clear(); render(); refresh();
  });
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible' && onPage()) refresh(); });
  // Owner only (the database refuses p_as for anyone else): the Jobs page as one person sees it, in the tech layout.
  // Nothing from a preview is written to the device cache (cacheOn is false while previewing) and a failed preview never
  // falls back to the owner's own saved copy. Stop, signing out or the gate closing returns to the owner's own view.
  function previewAs(who, name){
    if(!can() || S.me.owner !== true || !who || String(who) === uid()) return false;
    S.as = { uid: String(who), name: String(name || 'this person') };
    clear(); S.day = '';
    open(); render(); loadJobs();
    return true;
  }
  function stopPreview(){ if(!S.as) return; S.as = null; clear(); S.day = ''; render(); loadJobs(); }
  function open(){ if(typeof window.goTo === 'function') window.goTo('smjobs'); }
  function hookGoTo(){
    var og = window.goTo; if(typeof og !== 'function' || og.__hqSm) return !!og;
    var w = function(s){ var r = og.apply(this, arguments); if(s === 'smjobs' && now() - (S.openedAt || 0) > 400){ S.openedAt = now(); setTimeout(function(){ render(); refresh(); }, 0); } return r; };
    for(var k in og) if(og.hasOwnProperty(k)) w[k] = og[k];
    w.__hqSm = true; window.goTo = w; return true;
  }
  function signedIn(){ checkUser(); if(uid() && !(S.meUid === uid() && now() - S.meAt < 3000)) loadMe(); }
  function start(){
    var tries = 0;
    (function hook(){ if(!hookGoTo() && tries++ < 40) setTimeout(hook, 100); })();
    var waits = 0;
    (function wait(){ if(uid() && db()) signedIn(); else if(waits++ < 120) setTimeout(wait, 500); })();
  }
  wrap('hhAfterSignIn', signedIn);
  window.addEventListener('hh:signed-in', signedIn);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.hqSm = { get me(){ return can() ? S.me : null; }, can: can, refresh: refresh, open: open, jobsFor: jobsFor, clearCache: clearCache, previewAs: previewAs, stopPreview: stopPreview,
    syncTile: syncTile, syncRow: syncRow };
})();
