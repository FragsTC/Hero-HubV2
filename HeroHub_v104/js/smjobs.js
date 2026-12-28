// ServiceMinder jobs (Jobs page for techs), shown only to people on the pilot access list.
// Jobs are copied from ServiceMinder by a scheduled sync; this page only reads them through two database functions:
//   hub_sm_me()                      -> { can, owner, admin, view, linked, truck, last_ok }  ({ can: false } for anyone not on the list)
//   hub_sm_jobs(p_from, p_to, p_as)  -> [{ id, start, dur, status, service, total, lines: [{ name, price, desc?, notes? }], cust: { name, street,
//                                        city, zip, phone }, cust_notes, int_notes: [text], agents: [{ id, name, kind, user_id, truck, linked }], look }]
// A line's desc is what was typed on it in ServiceMinder (the part's standard wording is left out by the sync), notes its line
// notes; cust_notes are the proposal's customer-facing notes and int_notes its internal notes. All are plain text with **bold**.
// Line prices are final amounts (never multiplied) and `total` is the figure to show.
// The gate: until hub_sm_me says can === true, nothing here fetches jobs or draws them, even when the page is opened
// directly (an admin can goTo any page). A failed hub_sm_me counts as "no". Days and times are always Eastern time.
// Device cache: a tech's own jobs for today and tomorrow are kept in localStorage under 'hh-smjobs:<user id>' as { at, jobs }
// so a bad signal still shows something. It is read only while the gate is open (hub_sm_me said can === true for the person
// signed in now) and a jobs call has failed; the manager view is never stored. It is removed when hub_sm_me says no, when
// the person signs out (auth.js calls hqSm.clearCache()) and when a different person signs in.
// Owner preview: hqSm.previewAs(userId, name) shows the tech layout for that person (hub_sm_jobs p_as) under a "Viewing as" banner
// with Stop; it never touches the device cache.
// Views (all trucks only, 900px and wider): Wall (one clipboard per truck, drawn by src/jobs/Wall.jsx; the first view when
// React is on, and missing when it is not), Day (a time grid, trucks as columns), Week (trucks by days) and Month (a calendar).
// One hub_sm_jobs call per visible range, clipped to today -90..+90. The chosen view is kept per device in localStorage under
// 'hh-smjobs-view' (the view name only, never job data). Under 900px the switch is hidden and the one-day card list shows.
// window.hqSm = { me, can(), refresh(), open(), jobsFor(fromKey, toKey, asUser), clearCache(), previewAs(), stopPreview(), syncTile(user), syncRow() }   (keys are 'YYYY-MM-DD' Eastern days)
(function(){
  'use strict';
  var TZ = 'America/New_York', DAYS = 15, MAXD = 90, STALE_MS = 2 * 3600000;
  var VK = 'hh-smjobs-view', VIEWS = ['wall', 'day', 'week', 'month'];
  var S = { me: null, meUid: '', meErr: false, meLoading: null, jobs: [], loaded: false, jobsLoading: null, err: false, day: '', today: '', mday: '', showCancel: false, sheet: null, as: null, view: readView(), want: '' };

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
  var F_MIN = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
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
  function etMin(ms){ var p = F_MIN.formatToParts(new Date(ms)); return (+part(p, 'hour') % 24) * 60 + (+part(p, 'minute')); }   // minutes since Eastern midnight
  function dow(key){ return keyDate(key).getUTCDay(); }   // 0 is Sunday
  function monthOf(key, n){ var a = key.split('-'), d = new Date(Date.UTC(+a[0], +a[1] - 1 + (n || 0), 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-01'; }

  // ---------- views ----------
  // 'list' is the one-day card list: phones and narrow windows, and anyone not in the all-trucks view.
  var WQ = window.matchMedia ? window.matchMedia('(min-width: 900px)') : null;
  // 900 to 1179 px (iPad, the Duo's inner screen, split screen): Day and Week fit the width instead of scrolling sideways.
  var CQ = window.matchMedia ? window.matchMedia('(max-width: 1179px)') : null;
  function compact(){ return !!(CQ && CQ.matches); }
  function readView(){ try{ var v = localStorage.getItem(VK); return VIEWS.indexOf(v) >= 0 ? v : 'wall'; }catch(e){ return 'wall'; } }
  function saveView(v){ try{ localStorage.setItem(VK, v); }catch(e){} }
  function wallOn(){ var g = window.hqJobsGrid; return !!(g && g.attachWall && g.on()); }
  function views(){ return wallOn() ? VIEWS : VIEWS.slice(1); }
  function curView(){ return !(isAll() && WQ && WQ.matches) ? 'list' : S.view === 'wall' && !wallOn() ? 'day' : S.view; }
  // The days a view shows around a day: from..to is what is drawn (Month shows whole weeks), lo..hi is the range itself.
  function span(v, k){
    if(v === 'week'){ var m = addDays(k, -((dow(k) + 6) % 7)); return { from: m, to: addDays(m, 6), lo: m, hi: addDays(m, 6) }; }
    if(v === 'month'){ var f = monthOf(k), l = addDays(monthOf(k, 1), -1); return { from: addDays(f, -dow(f)), to: addDays(l, 6 - dow(l)), lo: f, hi: l }; }
    return { from: k, to: k, lo: k, hi: k };
  }
  function winLo(){ return addDays(S.today, -MAXD); }
  function winHi(){ return addDays(S.today, MAXD); }
  function inWin(k){ return k >= winLo() && k <= winHi(); }
  function fetchSpan(){ var s = span(curView(), S.mday), lo = winLo(), hi = winHi(); return { from: s.from < lo ? lo : s.from, to: s.to > hi ? hi : s.to }; }
  function fetchKey(){ var r = fetchSpan(); return r.from + '|' + r.to; }
  function stepKey(v, k, n){ return v === 'week' ? addDays(k, 7 * n) : v === 'month' ? monthOf(k, n) : addDays(k, n); }
  // Back and Next stop when the range they lead to lies wholly outside the 90-day window.
  function canStep(n){ var v = curView(), s = span(v, stepKey(v, S.mday, n)); return n < 0 ? s.hi >= winLo() : s.lo <= winHi(); }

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
    var r = all ? fetchSpan() : null;
    S.want = all ? r.from + '|' + r.to : '';
    var p = (all ? jobsFor(r.from, r.to) : jobsFor(S.today, addDays(S.today, DAYS - 1), S.as && S.as.uid)).then(function(rows){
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
    return '<section class="smj-card smj-plain">' + window.hqEmpty({ title: title, text: text, action: retry ? { label: 'Try again', icon: false, attrs: 'data-sj="retry"' } : null }) + '</section>';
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
    // Keep keyboard focus on the switch, Back, Next and Today, and the grid's scroll, across a redraw of the same range.
    var ae = box.contains(document.activeElement) ? document.activeElement : null, keep = null;
    ['data-sj-view', 'data-sj-nav', 'data-sj-open', 'data-sj'].some(function(a){ if(ae && ae.hasAttribute(a)){ keep = '[' + a + '="' + (window.CSS && CSS.escape ? CSS.escape(ae.getAttribute(a)) : ae.getAttribute(a)) + '"]'; return true; } return false; });
    var sc = box.querySelector('.smj-scroll'), scKey = curView() + S.want, scAt = sc && box.getAttribute('data-sc') === scKey ? [sc.scrollLeft, sc.scrollTop] : null;
    box.innerHTML = html;
    if(box.querySelector('#hq-sj-wall') && wallOn()) try{ window.hqJobsGrid.attachWall(S.wall); }catch(e){ if(window.console) console.warn('Hero HQ: the clipboard wall did not draw', e); }
    if(box.querySelector('#hq-sj-grid') && window.hqJobsGrid) try{ window.hqJobsGrid.attach(S.grid); }catch(e){}
    box.setAttribute('data-sc', scKey);
    var sg = box.querySelector('.hq-seg[data-to]'); if(sg && sg.style.getPropertyValue('--i') !== sg.getAttribute('data-to')){ sg.getBoundingClientRect(); sg.style.setProperty('--i', sg.getAttribute('data-to')); }
    sc = box.querySelector('.smj-scroll'); if(sc && scAt){ sc.scrollLeft = scAt[0]; sc.scrollTop = scAt[1]; }
    if(keep && !had){ var kb = box.querySelector(keep); if(kb && !kb.disabled) try{ kb.focus({ preventScroll: true }); }catch(e){} }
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
  // Text typed in ServiceMinder: escaped, **bold** kept as bold, line breaks kept.
  function rich(s){ return esc(String(s == null ? '' : s).trim()).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/\*\*/g, '').replace(/\n/g, '<br>'); }
  function lineHtml(l){
    return '<div><span>' + esc(l.name) + '</span><span>' + (hasPrice(l.price) ? money(l.price) : '') + '</span></div>' +
      (l.desc ? '<p class="smj-ld">' + rich(l.desc) + '</p>' : '') +
      (l.notes ? '<p class="smj-ld"><b>Note:</b> ' + rich(l.notes) + '</p>' : '');
  }
  function notesHtml(j){
    var cust = String(j.cust_notes == null ? '' : j.cust_notes).trim();
    var ints = (Array.isArray(j.int_notes) ? j.int_notes : []).map(function(x){ return String(x == null ? '' : x).trim(); }).filter(Boolean);
    return (cust ? '<div class="smj-notes" data-sj-notes="cust"><h4>Customer notes</h4><p>' + rich(cust) + '</p></div>' : '') +
      (ints.length ? '<div class="smj-notes is-int" data-sj-notes="int"><h4>Internal notes</h4>' + ints.map(function(x){ return '<p>' + rich(x) + '</p>'; }).join('') + '</div>' : '');
  }
  // Jobs from the Cary ServiceMinder account carry acct 'cary', so the office knows which account to open.
  function acctChip(j){ return j && j.acct === 'cary' ? '<span class="smj-chip" data-sj-acct="cary">Cary</span>' : ''; }
  function jobHtml(j, mgrView){
    var t = Date.parse(j.start), c = j.cust || {}, me = S.as ? S.as.uid : uid();
    var when = clock(t) + (dur(j.dur) ? ', ' + dur(j.dur) : '');
    var addr = [c.street, c.city].map(function(x){ return String(x || '').trim(); }).filter(Boolean).join(', ');
    var q = [c.street, c.city, c.zip].map(function(x){ return String(x || '').trim(); }).filter(Boolean).join(', ');
    var digits = String(c.phone || '').replace(/\D/g, '');
    var lines = (Array.isArray(j.lines) ? j.lines : []).filter(function(l){ return l && l.name; });
    var hasTotal = j.total != null && isFinite(Number(j.total));
    var crew = mgrView ? [] : (Array.isArray(j.agents) ? j.agents : []).filter(function(a){ return a && a.kind === 'person' && a.name && !(a.user_id && String(a.user_id) === me); }).map(function(a){ return String(a.name).trim(); });
    var hasPlace = !!(String(c.street || '').trim() || String(c.city || '').trim());
    var btns = (q && hasPlace ? '<a class="smj-btn" data-sj="map" href="https://maps.google.com/?q=' + encodeURIComponent(q) + '" target="_blank" rel="noopener">' + ic('pin', 18) + '<span>Map</span></a>' : '') +
      (digits ? '<a class="smj-btn is-fill" data-sj="call" href="tel:' + digits + '"><span>Call</span></a>' : '');
    return '<article class="smj-card" data-sj-job="' + esc(j.id) + '"><div class="smj-top"><span class="smj-when">' + esc(when) + '</span>' + ((j.acct === 'cary' || j.status === 3) ? '<span class="smj-chips">' + acctChip(j) + (j.status === 3 ? '<span class="smj-chip ok">Done</span>' : '') + '</span>' : '') + '</div>' +
      '<h3 class="smj-name" data-no-tc>' + esc(c.name || 'No name') + '</h3>' +
      (addr ? '<p class="smj-addr">' + esc(addr) + '</p>' : '') +
      (j.service ? '<p class="smj-svc">' + esc(j.service) + '</p>' : '') +
      (lines.length || hasTotal ? '<div class="smj-lines">' + lines.map(lineHtml).join('') +
        (hasTotal ? '<div class="tot"><span>Total</span><span>' + money(j.total) + '</span></div>' : '') + '</div>' : '') +
      notesHtml(j) +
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
    var chips = acctChip(j) + (isCanceled(j) ? '<span class="smj-chip bad">Canceled</span>' : j.status === 3 ? '<span class="smj-chip ok">Done</span>' : '') +
      lookChips(j);
    return '<button type="button" class="smj-row' + (isCanceled(j) ? ' is-cancel' : '') + '" data-sj-open="' + esc(j.id) + '"><span class="r1"><span class="smj-when">' + esc(clock(t) + (dur(j.dur) ? ', ' + dur(j.dur) : '')) + '</span><span class="smj-chips">' + chips + '</span></span>' +
      '<span class="r2" data-no-tc>' + esc(c.name || 'No name') + (c.city ? ', ' + esc(c.city) : '') + '</span>' +
      '<span class="r3"><span>' + esc(j.service || '') + '</span><span>' + (hasTotal ? money(j.total) : '') + '</span></span></button>';
  }
  // Jobs that cannot go on a truck or calendar column (set up wrong in ServiceMinder) go to Needs a Look.
  function isLook(j){ return looksOf(j).length > 0 || !groupOf(j); }
  // Estimate visits: the QUOTES calendar (or a "(Q/L)" agent) in either ServiceMinder account. Not revenue.
  function isEstimate(j){ return agentsOf(j).some(function(a){ var n = String(a.name || '').trim(); return /^quotes$/i.test(n) || /\(q\/l\)/i.test(n); }); }
  // "Booked" dollars, counted the same way as the Hero HQ widgets (Tim, 2026-12-15): every job that is not canceled
  // and not an estimate visit, including jobs that need a look (calendar groups carry no dollar total).
  function booked(j){ return !isCanceled(j) && !isEstimate(j) && !(groupOf(j) || {}).cal ? num(j.total) : 0; }
  function shows(j){ return S.showCancel || !isCanceled(j); }
  function byStart(a, b){ return Date.parse(a.start) - Date.parse(b.start); }
  function between(lo, hi){ return S.jobs.filter(function(j){ var d = jobDay(j); return d >= lo && d <= hi; }); }
  // n: jobs not canceled (estimate visits included, so day and truck cells list every visit); est: estimate visits;
  // look / lookUsd: work jobs that need a look, and their dollars (already inside usd).
  function tally(list){ var t = { n: 0, usd: 0, look: 0, lookUsd: 0, est: 0, cx: 0 }; list.forEach(function(j){ if(isCanceled(j)){ t.cx++; return; } t.n++; t.usd += booked(j); if(isEstimate(j)){ t.est++; return; } if(isLook(j)){ t.look++; t.lookUsd += booked(j); } }); return t; }
  // Header numbers: work jobs, then estimate visits and jobs to look at on their own lines.
  function headNums(t){ var w = t.n - t.est; return { w: w, est: t.est ? t.est + (t.est === 1 ? ' estimate' : ' estimates') : '', look: t.look ? t.look + ' to look at' + (t.lookUsd ? ', ' + money(t.lookUsd) : '') : '' }; }
  function nJobs(n){ return n + (n === 1 ? ' job' : ' jobs'); }
  // Trucks first in natural order, then calendar groups (quotes, location manager) by name.
  function groupsFor(list){
    var look = [], groups = {}, order = [];
    list.forEach(function(j){
      if(isLook(j)){ look.push(j); return; }
      var g = groupOf(j), id = (g.cal ? 'c:' : 't:') + g.name;
      if(!groups[id]){ groups[id] = { name: g.name, cal: g.cal, jobs: [] }; order.push(id); }
      groups[id].jobs.push(j);
    });
    order.sort(function(a, b){ var x = groups[a], y = groups[b]; return x.cal !== y.cal ? (x.cal ? 1 : -1) : x.name.localeCompare(y.name, 'en', { numeric: true }); });
    return { look: look, list: order.map(function(id){ return groups[id]; }) };
  }
  function lookHtml(look){
    return look.length ? '<section class="smj-card smj-look" aria-label="Needs a look"><h2>Needs a look</h2><p>These jobs are set up wrong in ServiceMinder. Fix them there.</p>' + look.map(rowHtml).join('') + '</section>' : '';
  }
  function titleFor(v){
    var k = S.mday;
    if(v === 'week') return 'Week of ' + fmtKey(span('week', k).lo, { month: 'long', day: 'numeric' });
    if(v === 'month') return fmtKey(k, { month: 'long', year: 'numeric' });
    return (k === S.today ? 'Today, ' : '') + fmtKey(k, { weekday: 'long', month: 'long', day: 'numeric' });
  }
  function mgrHtml(){
    var v = curView(), sp = span(v, S.mday), t = tally(between(sp.lo, sp.hi)), title = titleFor(v);
    var hn = headNums(t);
    var big = t.n ? '<div class="pgh-big">' + hn.w + '<u>' + (hn.w === 1 ? 'job' : 'jobs') + '</u></div><div class="pgh-chips"><span class="pgh-chip">' + money(t.usd) + ' booked</span>' +
      (hn.est ? '<span class="pgh-chip">' + hn.est + '</span>' : '') +
      (hn.look ? '<span class="pgh-chip is-warn">' + hn.look + '</span>' : '') + '</div>' : '';
    // The view switch draws its thumb at the last view, and render() slides it to this one (data-to).
    var VS = views(), vi = VS.indexOf(v), from = S.segAt == null || S.segAt < 0 || vi < 0 ? vi : S.segAt; S.segAt = vi;
    var sw = v === 'list' ? '' : '<div class="smj-seg hq-seg" role="group" aria-label="View" style="--n:' + VS.length + ';--i:' + from + '" data-to="' + vi + '">' + VS.map(function(x){
      return '<button type="button" data-sj-view="' + x + '" aria-pressed="' + (x === v) + '">' + x.charAt(0).toUpperCase() + x.slice(1) + '</button>';
    }).join('') + '</div>';
    var unit = v === 'week' ? 'week' : v === 'month' ? 'month' : 'day', here = sp.lo <= S.today && S.today <= sp.hi;
    var bar = '<div class="smj-bar"><div class="smj-nav"><button type="button" class="hq-tbtn" data-sj-nav="0"' + (here ? ' disabled' : '') + '>Today</button>' +
      '<div class="hq-step" role="group" aria-label="Change ' + unit + '"><button type="button" data-sj-nav="-1" aria-label="Previous ' + unit + '"' + (canStep(-1) ? '' : ' disabled') + '>' + ic('chevron-left', 18) + '</button>' +
      '<button type="button" data-sj-nav="1" aria-label="Next ' + unit + '"' + (canStep(1) ? '' : ' disabled') + '>' + ic('chevron-right', 18) + '</button></div>' +
      '<h2 class="smj-date" data-no-tc>' + esc(title) + '</h2>' + sw + '</div>' +
      '<div class="smj-chips"><button type="button" class="hq-toggle" role="switch" data-sj="cancel" aria-checked="' + S.showCancel + '">Show Canceled<span class="sb-switch" aria-hidden="true"><span></span></span></button>' +
      '<i class="hq-vr" aria-hidden="true"></i><span class="smj-up hq-live' + (staleNote() ? ' is-stale' : '') + '">' + esc(updatedText()) +
      '<button type="button" class="hq-ibtn" data-sj="sync" aria-label="Refresh"' + (S.refreshing ? ' disabled' : '') + '>' + ic('refresh', 18) + '</button></span>' + failLine() + '</div></div>';
    var note = staleNote();
    if(!S.loaded) return hero('', title) + '<div class="smj is-mgr' + (v === 'list' ? '' : ' is-wide') + '">' + bar + (S.err ? emptyCard('Couldn’t load jobs', 'Check your signal, then try again.', true) : '<div class="smj-skel" aria-hidden="true"><i></i><i></i></div>') + '</div>';
    // On laptops the phone page header is hidden, so the same numbers sit under the bar.
    var sum = v === 'list' ? '' : t.n ? '<p class="smj-sum"><b>' + nJobs(hn.w) + '</b>' + (v === 'wall' ? '<span data-sj-done></span>' : '') + '<span>' + money(t.usd) + ' booked</span>' + (hn.est ? '<span>' + hn.est + '</span>' : '') + (hn.look ? '<span class="hq-flag">' + hn.look + '</span>' : '') + '</p>' :
      v === 'month' ? '<p class="smj-sum"><span>Nothing booked this month</span></p>' : '';
    var body = v === 'wall' ? wallHtml() : v === 'day' ? dayHtml() : v === 'week' ? weekHtml() : v === 'month' ? monthHtml() : listHtml();
    return hero(big, title) + '<div class="smj is-mgr' + (v === 'list' ? '' : ' is-wide') + '">' + bar + sum + (note ? '<div class="smj-note" role="status">' + esc(note) + '</div>' : '') + body + '</div>';
  }
  // Under 900px: one card per truck or calendar for the day.
  function listHtml(){
    var g = groupsFor(between(S.mday, S.mday).filter(shows).sort(byStart));
    var cards = g.list.map(function(x){
      var sum = x.jobs.reduce(function(a, j){ return a + booked(j); }, 0);
      return '<section class="smj-card smj-grp" data-grp="' + esc(x.name) + '" aria-label="' + esc(x.name) + '"><div class="smj-ghead"><h2 data-no-tc>' + esc(x.name) + '</h2>' + (x.cal ? '' : '<b>' + money(sum) + '</b>') + '</div>' + x.jobs.map(rowHtml).join('') + '</section>';
    }).join('');
    var empty = !g.look.length && !g.list.length ? emptyCard('Nothing booked', 'Jobs come from ServiceMinder.') : '';
    return lookHtml(g.look) + (cards ? '<div class="smj-grid">' + cards + '</div>' : '') + empty;
  }
  function blockLabel(j, g){
    var c = j.cust || {}, hasTotal = j.total != null && isFinite(Number(j.total)) && !g.cal;
    return [clock(Date.parse(j.start)), dur(j.dur), c.name || 'No name', c.city, hasTotal ? money(j.total) : '', g.name, j.status === 3 ? 'Done' : '', isCanceled(j) ? 'Canceled' : ''].filter(Boolean).join(', ');
  }
  // ---------- Day: a time grid, one column per truck or calendar with a job that day ----------
  var HPX = 64, PADT = 12;   // pixels per hour; room above the first hour line for its label
  function hourText(h){ h = h % 24; return (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'); }
  // Side by side: each job takes the first free lane in its run of overlapping jobs, and the run splits the width evenly.
  function lanes(items){
    var run = [], ends = [], runEnd = -1;
    function flush(){ var n = 0; run.forEach(function(x){ n = Math.max(n, x.lane + 1); }); run.forEach(function(x){ x.n = n; }); run = []; ends = []; }
    items.forEach(function(x){
      if(run.length && x.s >= runEnd) flush();
      var L = 0; while(ends[L] != null && ends[L] > x.s) L++;
      ends[L] = x.e; x.lane = L; run.push(x); runEnd = Math.max(runEnd, x.e);
    });
    flush();
  }
  function dayHtml(){
    var k = S.mday, g = groupsFor(between(k, k).filter(shows).sort(byStart));
    if(!g.list.length) return lookHtml(g.look) + (g.look.length ? '' : emptyCard('Nothing booked', 'Jobs come from ServiceMinder.'));
    // The React grid (src/jobs) draws the day when it is on: this file hands it plain columns and keeps everything else
    // (the gate, the fetch, the bar above, the job sheet). ?jobs=old turns it off for this device.
    if(window.hqJobsGrid && window.hqJobsGrid.on()){
      S.grid = { day: k, today: k === S.today, nowMin: k === S.today ? etMin(now()) : -1, label: 'Jobs by truck, ' + titleFor('day'), cols: g.list.map(function(x){
        var t = tally(x.jobs);
        return { name: x.name, cal: !!x.cal, note: nJobs(t.n) + (x.cal ? '' : ', ' + money(t.usd)), items: x.jobs.map(function(j){
          var st = etMin(Date.parse(j.start)), cu = j.cust || {};
          return { id: String(j.id), s: st, e: st + Math.max(30, Math.round(num(j.dur))), title: cu.name || 'No name', sub: [j.service, cu.city].filter(Boolean).join(' \u00b7 '),
            amt: !x.cal && j.total != null && isFinite(Number(j.total)) ? money(j.total) : '', tone: isCanceled(j) ? 'cancel' : j.status === 3 ? 'done' : isEstimate(j) ? 'dashed' : '',
            chip: isCanceled(j) ? 'Canceled' : j.status === 3 ? 'Done' : j.status === 2 ? 'On site' : '', label: blockLabel(j, x) };
        }) };
      }) };
      return lookHtml(g.look) + '<section class="smj-cal smj-tg is-react" aria-label="' + esc(S.grid.label) + '"><div id="hq-sj-grid"></div></section>';
    }
    var lo = 7 * 60, hi = 18 * 60;
    var cols = g.list.map(function(x){
      var items = x.jobs.map(function(j){ var s = etMin(Date.parse(j.start)); return { j: j, s: s, e: s + Math.max(30, Math.round(num(j.dur))) }; });
      items.forEach(function(it){ lo = Math.min(lo, it.s); hi = Math.max(hi, it.e); });
      lanes(items);
      return { g: x, items: items };
    });
    var h0 = Math.floor(lo / 60), h1 = Math.min(24, Math.ceil(hi / 60)), height = PADT * 2 + (h1 - h0) * HPX;
    var y = function(min){ return PADT + (min - h0 * 60) * HPX / 60; };
    var nowAt = k === S.today ? etMin(now()) : -1, nowLine = nowAt >= h0 * 60 && nowAt <= h1 * 60 ? '<i class="smj-now" style="top:' + Math.round(y(nowAt)) + 'px" aria-hidden="true"></i>' : '';
    var hours = ''; for(var h = h0; h <= h1; h++) hours += '<span data-hour style="top:' + y(h * 60) + 'px">' + hourText(h) + '</span>';
    var heads = cols.map(function(c){
      var t = tally(c.g.jobs);
      return '<div class="smj-tg-h" data-col-head><h3 data-no-tc title="' + esc(c.g.name) + '">' + esc(c.g.name) + '</h3><span>' + nJobs(t.n) + (c.g.cal ? '' : ', ' + money(t.usd)) + '</span></div>';
    }).join('');
    var bodies = cols.map(function(c){
      return '<div class="smj-tg-c' + (c.g.cal ? ' is-cal' : '') + '" data-col="' + esc(c.g.name) + '" style="height:' + height + 'px">' + nowLine + c.items.map(function(it){
        var j = it.j, cu = j.cust || {}, top = y(Math.min(it.s, h1 * 60)), hh = Math.max(14, Math.min(it.e, h1 * 60) * HPX / 60 - Math.min(it.s, h1 * 60) * HPX / 60 - 2);
        var w = 100 / it.n, when = clock(Date.parse(j.start)), amt = !c.g.cal && j.total != null && isFinite(Number(j.total)) ? money(j.total) : '';
        var lines = hh < 40 ? 1 : hh < 58 ? 2 : 3, inner;
        if(lines === 1) inner = '<span class="r"><span class="t">' + esc(when) + '</span><span class="n">' + esc(cu.name || 'No name') + '</span>' + (amt ? '<span class="m">' + amt + '</span>' : '') + '</span>';
        else inner = '<span class="r"><span class="t">' + esc(when) + (dur(j.dur) ? '<span class="l">, ' + esc(dur(j.dur)) + '</span>' : '') + '</span>' + (amt ? '<span class="m">' + amt + '</span>' : '') + '</span>' +
          '<span class="n">' + esc(cu.name || 'No name') + '</span>' + (lines === 3 && cu.city ? '<span class="c">' + esc(cu.city) + '</span>' : '');
        return '<button type="button" class="smj-blk is-l' + lines + (isCanceled(j) ? ' is-cancel' : j.status === 3 ? ' is-done' : '') + '" data-sj-open="' + esc(j.id) + '" data-no-tc aria-label="' + esc(blockLabel(j, c.g)) + '" ' +
          'style="top:' + (top + 1) + 'px;height:' + hh + 'px;left:calc(' + (it.lane * w) + '% + 3px);width:calc(' + w + '% - 6px)">' + inner + '</button>';
      }).join('') + '</div>';
    }).join('');
    return lookHtml(g.look) + '<section class="smj-cal smj-tg" aria-label="' + esc('Jobs by truck, ' + titleFor('day')) + '"><div class="smj-scroll">' +
      '<div class="smj-tg-in" style="grid-template-columns:' + (compact() ? '56px repeat(' + cols.length + ',minmax(100px,1fr))' : '64px repeat(' + cols.length + ',minmax(176px,1fr))') + '"><div class="smj-tg-x"></div>' + heads +
      '<div class="smj-tg-g" style="height:' + height + 'px" aria-hidden="true">' + hours + '</div>' + bodies + '</div></div></section>';
  }
  // ---------- Wall: one clipboard per truck, then estimates, calendars and jobs with no truck yet ----------
  // Unlike the other views, a job that needs a look stays on its truck (with what is wrong on its line), so a clipboard is
  // the truck's whole day. The React side draws it, reads the hand checks and opens jobs through jobView().
  function firstName(n){ n = String(n || '').trim().split(/\s+/)[0]; return n === n.toUpperCase() ? n.charAt(0) + n.slice(1).toLowerCase() : n; }
  // A stop's work in a few words, from its line items ("Gutters + 1"). Discounts and plan lines are not work. The service
  // name is the fallback, without ServiceMinder's leading star.
  var WORK = [[/gutter guard brush/i, 'Guard brush-off'], [/gutter leaf/i, 'Gutters'], [/window.*(interior & exterior|in & out)/i, 'Windows in and out'], [/window.*(exterior|out) only/i, 'Windows out'], [/window.*(interior|in) only/i, 'Windows in'], [/soft ?wash/i, 'Soft wash'], [/house wash/i, 'House wash'], [/pressure wash/i, 'Pressure wash']];
  function shortWork(j){
    var L = (Array.isArray(j.lines) ? j.lines : []).map(function(l){ return String(l && l.name || '').trim(); }).filter(function(n){ return n && !/discount|surcharge|^rm ?\d+%|% ?off|per year/i.test(n); });
    if(isEstimate(j)) return 'Estimate';
    if(!L.length) return String(j.service || '').replace(/^\*\s*/, '').replace(/ Appointment$/i, ' job').trim();
    var n = L[0].replace(/^Commercial /i, ''); WORK.some(function(w){ if(w[0].test(L[0])){ n = w[1]; return true; } return false; });
    return n + (L.length > 1 ? ' + ' + (L.length - 1) : '');
  }
  function wallHtml(){
    var k = S.mday, by = {}, order = [];
    between(k, k).filter(shows).sort(byStart).forEach(function(j){
      var est = isEstimate(j), g = est ? null : groupOf(j);
      var kind = est ? 'est' : !g ? 'none' : g.cal ? 'cal' : 'truck', name = est ? 'Estimates' : g ? g.name : 'No truck yet', id = kind + ':' + name;
      if(!by[id]){ by[id] = { key: id, kind: kind, name: name, jobs: [], crew: [], usd: 0 }; order.push(id); }
      var b = by[id], c = j.cust || {}, st = etMin(Date.parse(j.start)), seen = {};
      if(!isCanceled(j)) agentsOf(j).forEach(function(a){ if(a.kind === 'person' && a.name){ var f = firstName(a.name); if(b.crew.indexOf(f) < 0) b.crew.push(f); } });
      b.usd += booked(j);
      b.jobs.push({ id: String(j.id), s: st, e: st + Math.max(30, Math.round(num(j.dur))), time: clock(Date.parse(j.start)).replace(/ [AP]M$/, ''), name: String(c.name || '').trim() || 'No name', city: String(c.city || '').trim(), what: shortWork(j),
        done: j.status === 3, onsite: j.status === 2, canceled: isCanceled(j), cary: j.acct === 'cary', est: est,
        looks: est || isCanceled(j) || kind === 'none' ? [] : looksOf(j).map(function(x){ return LOOK[x] || 'Needs a look'; }).filter(function(l){ if(seen[l]) return false; seen[l] = 1; return true; }) });
    });
    var rank = { truck: 0, est: 1, cal: 2, none: 3 };
    var boards = order.map(function(id){ var b = by[id]; b.money = b.kind === 'truck' || b.kind === 'none' ? money(b.usd) : ''; return b; }).sort(function(a, b){ return rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name, 'en', { numeric: true }); });
    S.wall = { day: k, title: fmtKey(k, { weekday: 'long' }), today: k === S.today, started: k <= S.today, nowMin: k === S.today ? etMin(now()) : -1, boards: boards };
    return '<section class="smj-wall" aria-label="' + esc('Clipboards by truck, ' + titleFor('day')) + '"><div id="hq-sj-wall"></div></section>';
  }
  // ---------- Week: trucks down the side, Monday to Saturday across (Sunday when it has a job) ----------
  function dayHead(k, label){
    var off = !inWin(k);
    return '<button type="button" data-sj-drill="' + k + '"' + (off ? ' disabled' : '') + ' aria-label="' + esc('Open ' + fmtKey(k, { weekday: 'long', month: 'long', day: 'numeric' }) + (k === S.today ? ', today,' : '') + ' in Day view') + '">' + label + '</button>';
  }
  function weekHtml(){
    var sp = span('week', S.mday), days = [], i;
    for(i = 0; i < 7; i++) days.push(addDays(sp.lo, i));
    var shown = between(sp.lo, sp.hi).filter(shows).sort(byStart);
    if(!shown.some(function(j){ return jobDay(j) === days[6]; })) days.pop();
    var g = groupsFor(shown);
    if(!g.list.length && !g.look.length) return emptyCard('Nothing booked', 'Jobs come from ServiceMinder.');
    var rows = g.list.slice(); if(g.look.length) rows.push({ name: 'Needs a look', look: true, jobs: g.look });
    var dc = function(k){ return (k === S.today ? ' is-today' : '') + (inWin(k) ? '' : ' is-off'); };
    var cw = compact();
    var html = '<div class="smj-wk-x"></div>' + days.map(function(k){
      return '<div class="smj-wk-h' + dc(k) + '" data-day="' + k + '">' + dayHead(k, '<span>' + fmtKey(k, { weekday: 'short' }) + '</span><b>' + (+k.slice(8)) + '</b>') + '</div>';
    }).join('') + (cw ? '' : '<div class="smj-wk-h is-sum"><span>Week</span></div>');
    var sumLine = function(t, cal){ return t.n ? '<span>' + nJobs(t.n) + '</span>' + (cal || !t.usd ? '' : '<span>' + money(t.usd) + '</span>') : ''; };
    rows.forEach(function(r){
      var truck = !r.cal && !r.look;
      var rt = tally(r.jobs.filter(function(j){ return days.indexOf(jobDay(j)) >= 0; }));
      var under = cw ? '<small data-row-total>' + nJobs(rt.n) + (truck && rt.usd ? ', ' + money(rt.usd) : '') + '</small>' : '';
      html += '<div class="smj-wk-r" data-row="' + esc(r.name) + '"><div class="smj-wk-n' + (r.look ? ' is-look' : r.cal ? ' is-cal' : '') + '"><span data-no-tc title="' + esc(r.name) + '">' + esc(r.name) + '</span>' + under + '</div>' + days.map(function(k){
        var js = r.jobs.filter(function(j){ return jobDay(j) === k; }), t = tally(js);
        var body = js.length ? js.map(function(j){
          return '<button type="button" class="smj-wj' + (isCanceled(j) ? ' is-cancel' : '') + '" data-sj-open="' + esc(j.id) + '" data-no-tc aria-label="' + esc(blockLabel(j, r.look ? { name: 'Needs a look', cal: true } : r)) + '"><span class="t">' + esc(clock(Date.parse(j.start))) + '</span> <span class="r"><span class="n">' + esc((j.cust || {}).name || 'No name') + '</span>' + (!r.cal && hasPrice(j.total) ? '<span class="p">' + money(j.total) + '</span>' : '') + '</span></button>';
        }).join('') + (t.n ? '<span class="smj-wk-s">' + sumLine(t, !truck) + '</span>' : '') : truck && inWin(k) ? '<span class="smj-wk-o">Open</span>' : '';
        return '<div class="smj-wk-c' + dc(k) + '" data-cell="' + k + '">' + body + '</div>';
      }).join('');
      html += (cw ? '' : '<div class="smj-wk-t" data-row-total><b>' + nJobs(rt.n) + '</b>' + (truck ? '<span>' + money(rt.usd) + '</span>' : '') + '</div>') + '</div>';
    });
    html += '<div class="smj-wk-n is-foot"><span>Day total</span></div>' + days.map(function(k){
      var t = tally(shown.filter(function(j){ return jobDay(j) === k; }));
      return '<div class="smj-wk-f' + dc(k) + '" data-foot>' + (t.n ? '<b>' + nJobs(t.n) + '</b><span>' + money(t.usd) + '</span>' : '<span>No jobs</span>') + '</div>';
    }).join('');
    var wt = tally(shown.filter(function(j){ return days.indexOf(jobDay(j)) >= 0; }));
    if(!cw) html += '<div class="smj-wk-f is-sum" data-foot><b>' + nJobs(wt.n) + '</b><span>' + money(wt.usd) + '</span></div>';
    var cols = cw ? 'minmax(92px,120px) repeat(' + days.length + ',minmax(0,1fr))' : 'minmax(150px,180px) repeat(' + days.length + ',minmax(140px,1fr)) minmax(112px,128px)';
    return '<section class="smj-cal smj-wk' + (cw ? ' is-compact' : '') + '" aria-label="' + esc('Jobs by truck, ' + titleFor('week')) + '"><div class="smj-scroll"><div class="smj-wk-in" style="grid-template-columns:' + cols + '">' + html + '</div></div></section>';
  }
  // ---------- Month: whole weeks, Sunday to Saturday ----------
  function monthHtml(){
    var sp = span('month', S.mday), cells = '', k, i;
    for(k = sp.from; k <= sp.to; k = addDays(k, 1)){
      var t = tally(between(k, k)), out = k < sp.lo || k > sp.hi, off = !inWin(k);
      var label = [fmtKey(k, { weekday: 'long', month: 'long', day: 'numeric' }), k === S.today ? 'today' : '', t.n ? nJobs(t.n) : 'no jobs', t.usd ? money(t.usd) + ' booked' : '',
        t.look ? t.look + ' to look at' : '', S.showCancel && t.cx ? t.cx + ' canceled' : '', 'open in Day view'].filter(Boolean).join(', ');
      cells += '<button type="button" class="smj-mo-d' + (out ? ' is-out' : '') + (k === S.today ? ' is-today' : '') + (off ? ' is-off' : '') + '" data-sj-drill="' + k + '" data-no-tc' + (off ? ' disabled' : '') + ' aria-label="' + esc(label) + '">' +
        '<span class="d">' + (+k.slice(8)) + '</span>' + (t.n ? '<span class="n">' + nJobs(t.n) + '</span>' : '') + (t.usd ? '<span class="u">' + money(t.usd) + '</span>' : '') +
        (t.look ? '<span class="smj-chip warn">' + t.look + ' to look at</span>' : '') + (S.showCancel && t.cx ? '<span class="x">' + t.cx + ' canceled</span>' : '') + '</button>';
    }
    var wd = ''; for(k = sp.from, i = 0; i < 7; i++, k = addDays(k, 1)) wd += '<div class="smj-mo-w" aria-hidden="true">' + fmtKey(k, { weekday: 'short' }) + '</div>';
    return '<section class="smj-cal smj-mo" aria-label="' + esc('Jobs in ' + titleFor('month')) + '"><div class="smj-scroll"><div class="smj-mo-in">' + wd + cells + '</div></div></section>';
  }
  // The job sheet's content as plain data, no DOM: the React sheet (src/jobs/JobSheet.jsx) draws it. Text typed in
  // ServiceMinder comes back raw (the sheet keeps **bold** and line breaks itself). Null when the job is not loaded.
  function jobView(id){
    var j = null; S.jobs.forEach(function(x){ if(String(x.id) === String(id)) j = x; });
    if(!j || !can()) return null;
    var t = Date.parse(j.start), c = j.cust || {}, str = function(x){ return String(x == null ? '' : x).trim(); };
    var q = [c.street, c.city, c.zip].map(str).filter(Boolean).join(', ');
    var hasPlace = !!(str(c.street) || str(c.city));
    var hasTotal = j.total != null && isFinite(Number(j.total));
    var seen = {}, looks = looksOf(j).map(function(k){ return LOOK[k] || 'Needs a look'; }).filter(function(l){ if(seen[l]) return false; seen[l] = 1; return true; });
    return {
      id: String(j.id),
      title: fmtKey(jobDay(j) || S.mday, { weekday: 'long', month: 'long', day: 'numeric' }),
      when: isFinite(t) ? clock(t) + (dur(j.dur) ? ', ' + dur(j.dur) : '') : '',
      name: str(c.name) || 'No name',
      addr: [c.street, c.city].map(str).filter(Boolean).join(', '),
      map: q && hasPlace ? 'https://maps.google.com/?q=' + encodeURIComponent(q) : '',
      tel: String(c.phone || '').replace(/\D/g, ''),
      service: str(j.service),
      lines: (Array.isArray(j.lines) ? j.lines : []).filter(function(l){ return l && l.name; }).map(function(l){ return { name: String(l.name), price: hasPrice(l.price) ? money(l.price) : '', desc: str(l.desc), notes: str(l.notes) }; }),
      total: hasTotal ? money(j.total) : '',
      custNotes: str(j.cust_notes),
      intNotes: (Array.isArray(j.int_notes) ? j.int_notes : []).map(str).filter(Boolean),
      cary: j.acct === 'cary', done: j.status === 3, canceled: isCanceled(j), looks: looks,
      crew: agentsOf(j).map(function(a){ return str((a.kind === 'truck' && a.truck) || a.name); }).filter(Boolean)
    };
  }
  // The React sheet when the Jobs page is on React (?jobs=new, the default); ?jobs=old keeps the sheet below.
  function reactSheet(){ var g = window.hqJobsGrid; return g && g.openSheet && g.on && g.on() ? g : null; }
  function openSheet(id){
    var g = reactSheet();
    if(g && can() && jobView(id)){
      if(S.sheet && !S.sheet.react){ try{ S.sheet.close(); }catch(e){} }
      g.openSheet(String(id));
      S.sheet = { react: true, close: function(){ g.closeSheet(); } };
      return;
    }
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
  // A new range shows the loading state and asks once; the same range only redraws.
  function reload(){
    S.loaded = false; S.err = false; S.jobsLoading = null; S.refreshFailed = false;
    if(S.sheet){ try{ S.sheet.close(); }catch(e){} }
    render(); loadJobs();
  }
  function settle(){ if(fetchKey() === S.want && (S.loaded || S.jobsLoading)) render(); else reload(); }
  function nav(n){
    var v = curView(), k = n === 0 ? S.today : stepKey(v, S.mday, n), lo = winLo(), hi = winHi();
    if(n && !canStep(n)) return;
    S.mday = k < lo ? lo : k > hi ? hi : k;
    settle();
  }
  function setView(v, day){
    if(VIEWS.indexOf(v) < 0) return;
    S.view = v; saveView(v);
    if(day) S.mday = day < winLo() ? winLo() : day > winHi() ? winHi() : day;
    settle();
  }
  // Crossing 900px swaps the card list and the views; asks again only when the range changes.
  function onWide(){
    if(!isAll() || !S.mday || !S.today) return;
    if(onPage()) settle();
    else if(fetchKey() !== S.want){ S.loaded = false; S.jobsLoading = null; }
  }
  if(WQ){ if(WQ.addEventListener) WQ.addEventListener('change', onWide); else if(WQ.addListener) WQ.addListener(onWide); }
  if(CQ){ var onCompact = function(){ if(onPage() && isAll()) render(); }; if(CQ.addEventListener) CQ.addEventListener('change', onCompact); else if(CQ.addListener) CQ.addListener(onCompact); }

  // ---------- wiring ----------
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('#smjobs-root [data-sj-day], #smjobs-root [data-sj="retry"], #smjobs-root [data-sj-nav], #smjobs-root [data-sj="cancel"], #smjobs-root [data-sj="sync"], #smjobs-root [data-sj="stop"], #smjobs-root [data-sj-open], #smjobs-root [data-sj-view], #smjobs-root [data-sj-drill]'); if(!t) return;
    if(!can() && !t.hasAttribute('data-sj-day') && t.getAttribute('data-sj') !== 'retry') return;
    if(t.hasAttribute('data-sj-nav')){ if(isAll()) nav(Number(t.getAttribute('data-sj-nav'))); return; }
    if(t.hasAttribute('data-sj-view')){ if(isAll()) setView(t.getAttribute('data-sj-view')); return; }
    if(t.hasAttribute('data-sj-drill')){ if(isAll() && !t.disabled) setView('day', t.getAttribute('data-sj-drill')); return; }
    if(t.getAttribute('data-sj') === 'stop'){ stopPreview(); return; }
    if(t.getAttribute('data-sj') === 'sync'){ if(!t.disabled){ refresh().then(render); render(); } return; }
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
    syncTile: syncTile, syncRow: syncRow,
    // For the React day grid (src/jobs): open a job's sheet, and redraw the page once the grid has loaded.
    openJob: function(id){ if(can()) openSheet(id); }, jobView: jobView, sheetClosed: function(){ if(S.sheet && S.sheet.react) S.sheet = null; }, repaint: function(){ if(onPage()) render(); }, showWall: function(){ S.view = 'wall'; saveView('wall'); } };
})();
