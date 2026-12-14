// ServiceMinder jobs (Jobs page for techs), shown only to people on the pilot access list.
// Jobs are copied from ServiceMinder by a scheduled sync; this page only reads them through two database functions:
//   hub_sm_me()                      -> { can, owner, admin, view, linked, truck, last_ok }  ({ can: false } for anyone not on the list)
//   hub_sm_jobs(p_from, p_to, p_as)  -> [{ id, start, dur, status, service, total, lines: [{ name, price }], cust: { name, street,
//                                        city, zip, phone }, agents: [{ id, name, kind, user_id, truck, linked }], look }]
// Line prices are final amounts (never multiplied) and `total` is the figure to show.
// The gate: until hub_sm_me says can === true, nothing here fetches jobs or draws them, even when the page is opened
// directly (an admin can goTo any page). A failed hub_sm_me counts as "no". Days and times are always Eastern time.
// Nothing is stored on the device; the jobs live in memory for this visit only.
// window.hqSm = { me, can(), refresh(), open(), jobsFor(fromKey, toKey, asUser) }   (keys are 'YYYY-MM-DD' Eastern days)
(function(){
  'use strict';
  var TZ = 'America/New_York', DAYS = 15, STALE_MS = 2 * 3600000;
  var S = { me: null, meUid: '', meErr: false, meLoading: null, jobs: [], loaded: false, jobsLoading: null, err: false, day: '', today: '' };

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
  function money(n){ n = Math.round(num(n) * 100) / 100; return (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function jobDay(j){ var t = Date.parse(j && j.start); return isFinite(t) ? etKey(t) : ''; }
  function dayKeys(){ var out = [], i; for(i = 0; i < DAYS; i++) out.push(addDays(S.today, i)); return out; }

  // ---------- data ----------
  function clear(){ S.jobs = []; S.loaded = false; S.err = false; S.jobsLoading = null; }
  // The signed-in person changed (sign-out and back in, or another person): forget everything about the last one.
  function checkUser(){
    if(S.meUid && S.meUid !== uid()){ S.me = null; S.meUid = ''; S.meErr = false; S.meLoading = null; clear(); S.day = ''; }
  }
  function loadMe(){
    checkUser();
    if(!db() || !uid()) return Promise.resolve(null);
    if(S.meLoading) return S.meLoading;
    var who = uid();
    var p = rpc('hub_sm_me').then(function(d){
      if(who !== uid()) return;
      S.me = d && d.can === true ? d : { can: false }; S.meUid = who; S.meAt = now(); S.meErr = false;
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
    var p = jobsFor(S.today, addDays(S.today, DAYS - 1)).then(function(rows){
      if(S.jobsLoading !== p || !can() || who !== uid()) return;
      S.jobs = rows; S.loaded = true; S.err = false;
    }).catch(function(e){
      if(S.jobsLoading !== p) return;
      if(window.console) console.warn('Hero HQ: ServiceMinder jobs', e && e.message);
      S.err = true;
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
    if(!can()) clear();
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
  function hookGlobals(){
    var a = wrap('hh50PersistUser', function(u){ syncTile(u); });
    var b = wrap('hubApplyRoleTabs', function(){ syncRow(); });
    return a && b;
  }

  // ---------- words ----------
  function staleNote(){
    var t = Date.parse(S.me && S.me.last_ok), n = now(), p = F_HM.formatToParts(new Date(n));
    var wd = part(p, 'weekday'), hr = +part(p, 'hour') % 24;
    var work = wd !== 'Sun' && hr >= 8 && hr < 20;   // the sync runs Monday to Saturday, 6 AM to 8 PM Eastern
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
    else if(S.me.linked === false) html = hero('', '') + emptyCard('You’re not linked yet', 'An admin needs to link you to your ServiceMinder name before jobs show here.');
    else if(S.err && !S.loaded) html = hero('', '') + emptyCard('Couldn’t load jobs', 'Check your signal, then try again.', true);
    else if(!S.loaded) html = '<div class="smj"><div class="smj-skel" aria-hidden="true"><i></i><i></i><i></i></div></div>';
    else html = mainHtml();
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
    var m = byDay(), keys = dayKeys(), list = m[S.day] || [], n = list.length, note = staleNote();
    var big = n ? '<div class="pgh-big">' + n + '<u>' + (n === 1 ? 'job' : 'jobs') + (S.day === S.today ? ' today' : ' that day') + '</u></div>' : '';
    var strip = '<div class="smj-strip" role="group" aria-label="Pick a day" data-no-tc>' + keys.map(function(k){
      var c = (m[k] || []).length, sel = k === S.day;
      var label = fmtKey(k, { weekday: 'long', month: 'long', day: 'numeric' }) + (k === S.today ? ', today' : '') + ', ' + (c ? c + (c === 1 ? ' job' : ' jobs') : 'No jobs');
      return '<button type="button" class="smj-day" data-sj-day="' + k + '" aria-pressed="' + sel + '" aria-label="' + esc(label) + '"><span>' + fmtKey(k, { weekday: 'short' }) + '</span><b>' + (+k.slice(8)) + '</b><i class="' + (c ? '' : 'none') + '"></i></button>';
    }).join('') + '</div>';
    var head = '<h2 class="smj-dayh" data-no-tc>' + esc(S.day === S.today ? 'Today, ' + fmtKey(S.day, { month: 'long', day: 'numeric' }) : fmtKey(S.day, { weekday: 'long', month: 'long', day: 'numeric' })) + '</h2>';
    var body = n ? list.map(jobHtml).join('') : emptyCard('Nothing booked', 'Jobs come from ServiceMinder.');
    return hero(big, S.me.truck ? 'On ' + S.me.truck : 'Next 15 days') +
      '<div class="smj"><div class="smj-up" role="status">' + esc(updatedText()) + '</div>' +
      (note ? '<div class="smj-note" role="status">' + esc(note) + '</div>' : '') + strip + head + body + '</div>';
  }
  function jobHtml(j){
    var t = Date.parse(j.start), c = j.cust || {}, me = uid();
    var when = clock(t) + (dur(j.dur) ? ' · ' + dur(j.dur) : '');
    var addr = [c.street, c.city].map(function(x){ return String(x || '').trim(); }).filter(Boolean).join(', ');
    var q = [c.street, c.city, c.zip].map(function(x){ return String(x || '').trim(); }).filter(Boolean).join(', ');
    var digits = String(c.phone || '').replace(/\D/g, '');
    var lines = (Array.isArray(j.lines) ? j.lines : []).filter(function(l){ return l && l.name; });
    var hasTotal = j.total != null && isFinite(Number(j.total));
    var crew = (Array.isArray(j.agents) ? j.agents : []).filter(function(a){ return a && a.kind === 'person' && a.name && !(a.user_id && String(a.user_id) === me); }).map(function(a){ return String(a.name).trim(); });
    var hasPlace = !!(String(c.street || '').trim() || String(c.city || '').trim());
    var btns = (q && hasPlace ? '<a class="smj-btn" data-sj="map" href="https://maps.google.com/?q=' + encodeURIComponent(q) + '" target="_blank" rel="noopener">' + ic('pin', 18) + '<span>Map</span></a>' : '') +
      (digits ? '<a class="smj-btn is-fill" data-sj="call" href="tel:' + digits + '"><span>Call</span></a>' : '');
    return '<article class="smj-card" data-sj-job="' + esc(j.id) + '"><div class="smj-top"><span class="smj-when">' + esc(when) + '</span>' + (j.status === 3 ? '<span class="smj-chip ok">Done</span>' : '') + '</div>' +
      '<h3 class="smj-name" data-no-tc>' + esc(c.name || 'No name') + '</h3>' +
      (addr ? '<p class="smj-addr">' + esc(addr) + '</p>' : '') +
      (j.service ? '<p class="smj-svc">' + esc(j.service) + '</p>' : '') +
      (lines.length || hasTotal ? '<div class="smj-lines">' + lines.map(function(l){ return '<div><span>' + esc(l.name) + '</span><span>' + money(l.price) + '</span></div>'; }).join('') +
        (hasTotal ? '<div class="tot"><span>Total</span><span>' + money(j.total) + '</span></div>' : '') + '</div>' : '') +
      (crew.length ? '<p class="smj-crew">With you: ' + esc(crew.join(', ')) + '</p>' : '') +
      (btns ? '<div class="smj-btns">' + btns + '</div>' : '') + '</article>';
  }

  // ---------- wiring ----------
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('#smjobs-root [data-sj-day], #smjobs-root [data-sj="retry"]'); if(!t) return;
    if(t.hasAttribute('data-sj-day')){ S.day = t.getAttribute('data-sj-day'); render(); return; }
    S.meErr = false; S.err = false; S.me = null; S.meUid = ''; S.meLoading = null; clear(); render(); refresh();
  });
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible' && onPage()) refresh(); });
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
    (function hook(){ var a = hookGoTo(), b = hookGlobals(); if(!(a && b) && tries++ < 40) setTimeout(hook, 100); })();
    var waits = 0;
    (function wait(){ if(uid() && db()) signedIn(); else if(waits++ < 120) setTimeout(wait, 500); })();
  }
  wrap('hhAfterSignIn', signedIn);
  window.addEventListener('hh:signed-in', signedIn);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.hqSm = { get me(){ return can() ? S.me : null; }, can: can, refresh: refresh, open: open, jobsFor: jobsFor };
})();
