// Hero HQ error reporting: sends problems in the app to public.hub_client_errors so admins see them (Settings > App
// errors, and a weekday morning notification) before anyone has to report them.
//   Catches  - uncaught errors, unhandled promise rejections, console.error, and failed HubDB reads/writes (hub-db.js
//              logs those as console.warn('Hero HQ: … failed: …')).
//   Ignores  - browser extensions, "ResizeObserver loop", cross-origin "Script error.", AbortError, and network
//              failures (offline, or a fetch that never reached the server).
//   Privacy  - never form values, message text, notes, tokens or emails: only the error message and stack (trimmed,
//              with emails, long numbers, tokens and query strings removed), the file/line, app version, the screen
//              (hash without its ':detail' part), phone/desktop, browser + OS, role and whether it runs as an app.
//              The database fills in user_id itself (auth.uid()).
//   Limits   - one report per distinct error per page load, at most 10 per page load, sent together 2s after the last
//              one. Offline: up to 20 wait in localStorage and go when the device is back online. Signed out: dropped.
// The reporter never throws, never shows anything and never reports its own failures.
(function(){
  'use strict';
  if(window.hhErrorReport) return;

  var MAX_PER_LOAD = 10, MAX_STORED = 20, DEBOUNCE = 2000, STORE_KEY = 'hh-error-queue';
  var seen = {}, sent = 0, queue = [], timer = null, busy = false, flushing = false;
  var scriptVersion = (function(){ try{ var m = /[?&]v=([^&]+)/.exec((document.currentScript && document.currentScript.src) || ''); return m ? decodeURIComponent(m[1]) : ''; }catch(e){ return ''; } })();

  // ---------- redaction ----------
  function redact(s){
    return String(s == null ? '' : s)
      .replace(/\bBearer\s+[^\s"',;]+/gi, 'Bearer [token]')
      .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[token]')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
      .replace(/\b(access_token|refresh_token|apikey|api_key|token|key|password)=([^&\s"']+)/gi, '$1=[redacted]')
      .replace(/[A-Za-z0-9_-]{40,}/g, '[token]')
      .replace(/\d[\d\s().-]{5,}\d/g, function(m){ return m.replace(/\D/g, '').length >= 7 ? '[number]' : m; });
  }
  // A URL in a stack line or source: keep the path, drop the origin and any query string or hash.
  function cleanUrl(u){
    return String(u || '').replace(/(https?:\/\/[^\s/()]+)?(\/[^\s?#():]*)?[?#][^\s():]*/g, function(m, o, p){ return p || ''; })
      .replace(/https?:\/\/[^\s/()]+/g, '');
  }
  function clip(s, n){ s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  // ---------- noise ----------
  var EXT = /(chrome|moz|safari|safari-web)-extension:\/\//;
  function fromExtension(stack, source){
    var lines = String(stack || '').split('\n').filter(function(l){ return /:\d+(:\d+)?\)?\s*$/.test(l) || /https?:|-extension:/.test(l); });
    if(EXT.test(source || '')) return true;
    if(!lines.length) return false;
    return lines.every(function(l){ return EXT.test(l); });
  }
  function isNoise(msg, stack, source, name, kind){
    msg = String(msg || '');
    if(/ResizeObserver loop/i.test(msg)) return true;
    if(/^\s*Script error\.?\s*$/i.test(msg) && !stack) return true;
    if(name === 'AbortError' || /AbortError|aborted a request|signal is aborted|The operation was aborted/i.test(msg)) return true;
    if(/Failed to fetch|NetworkError when attempting|Load failed|Network request failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/i.test(msg)) return true;
    // Offline, anything that looks like a network failure (including HubDB calls that couldn't reach the server).
    if(navigator.onLine === false && (kind === 'HubDB' || /network|fetch|offline|timeout|timed out|connection/i.test(msg))) return true;
    if(fromExtension(stack, source)) return true;
    return false;
  }

  // ---------- context ----------
  function appVersion(){ return String(window.HERO_HUB_VERSION || scriptVersion || ''); }
  function route(){ var h = String(location.hash || ''); return clip(h.split(':')[0].replace(/[?&].*$/, ''), 60); }
  function device(){ return (window.innerWidth || 1024) < 768 ? 'phone' : 'desktop'; }
  function ua(){
    var u = navigator.userAgent || '', b = 'Other', o = 'Other';
    if(/Edg\//.test(u)) b = 'Edge'; else if(/SamsungBrowser/.test(u)) b = 'Samsung'; else if(/CriOS|Chrome\//.test(u)) b = 'Chrome';
    else if(/FxiOS|Firefox\//.test(u)) b = 'Firefox'; else if(/Safari\//.test(u)) b = 'Safari';
    if(/iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) o = 'iOS'; else if(/Android/.test(u)) o = 'Android';
    else if(/Windows/.test(u)) o = 'Windows'; else if(/Mac OS X|Macintosh/.test(u)) o = 'macOS'; else if(/CrOS/.test(u)) o = 'ChromeOS'; else if(/Linux/.test(u)) o = 'Linux';
    return b + ' on ' + o;
  }
  function standalone(){ try{ return !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone); }catch(e){ return false; } }
  function user(){ var u = window.authUser; return u && u.uid ? u : null; }
  function fingerprint(msg, source, line){
    var s = msg + '|' + source + '|' + line, h = 5381;
    for(var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // ---------- capture ----------
  function report(kind, msg, source, line, col, stack, name){
    if(busy) return;
    busy = true;
    try{
      if(isNoise(msg, stack, source, name, kind)) return;
      var m = clip(redact(String(msg || 'Unknown error').replace(/\s+/g, ' ').trim()), 300);
      var stackLines = String(stack || '').split('\n').map(function(l){ return l.trim(); })
        .filter(function(l){ return /^at\s|@|:\d+:\d+\)?$/.test(l); })
        .filter(function(l){ return !/error-report\.js/.test(l); }).slice(0, 6)
        .map(function(l){ return clip(redact(cleanUrl(l)), 300); });
      var src = clip(cleanUrl(source || ''), 200);
      if(!src && stackLines.length){ var mm = /([\w./-]+\.js):(\d+):(\d+)/.exec(stackLines[0]); if(mm){ src = mm[1]; line = line || +mm[2]; col = col || +mm[3]; } }
      var fp = fingerprint(m, src, line || 0);
      if(seen[fp]) return;
      seen[fp] = 1;
      if(sent >= MAX_PER_LOAD) return;
      sent++;
      var u = user();
      queue.push({
        fingerprint: fp, message: (kind === 'error' ? '' : kind + ': ') + m, source: src || null,
        line: line ? Math.max(0, Math.min(+line || 0, 2e9)) : null, col: col ? Math.max(0, Math.min(+col || 0, 2e9)) : null,
        stack: stackLines.join('\n').slice(0, 3000) || null, app_version: clip(appVersion(), 40) || null, route: route() || null,
        device: device(), ua: ua(), role: u ? clip(String(u.role || ''), 20) || null : null, standalone: standalone()
      });
      schedule();
    }catch(e){}
    finally{ busy = false; }
  }
  function schedule(){ try{ clearTimeout(timer); timer = setTimeout(flush, DEBOUNCE); }catch(e){} }

  function readStored(){ try{ var v = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); return Array.isArray(v) ? v : []; }catch(e){ return []; } }
  function writeStored(list){ try{ if(list.length) localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(-MAX_STORED))); else localStorage.removeItem(STORE_KEY); }catch(e){} }

  function flush(){
    try{
      if(flushing) return;
      var batch = queue.splice(0, queue.length);
      if(navigator.onLine === false){ if(batch.length) writeStored(readStored().concat(batch)); return; }
      var stored = readStored();
      var db = window.HubDB && window.HubDB.client;
      if(!db || !user()) return; // signed out: new reports are dropped; any saved offline wait for the next sign-in
      var rows = stored.concat(batch).slice(-MAX_STORED);
      if(!rows.length) return;
      flushing = true;
      var done = function(){ flushing = false; };
      var q = db.from('hub_client_errors').insert(rows);
      Promise.resolve(q).then(function(res){
        done();
        if(res && res.error){ if(navigator.onLine === false) writeStored(rows); return; }
        if(stored.length) writeStored([]);
      }, function(){ done(); try{ if(navigator.onLine === false) writeStored(rows); }catch(e){} });
    }catch(e){ flushing = false; }
  }

  window.addEventListener('error', function(e){
    try{
      if(!(e instanceof ErrorEvent)) return; // failed <img>/<script> loads are plain Events
      var err = e.error;
      report('error', (err && err.message) || e.message, e.filename, e.lineno, e.colno, err && err.stack, err && err.name);
    }catch(x){}
  }, true);
  window.addEventListener('unhandledrejection', function(e){
    try{
      var r = e && e.reason, msg;
      if(r instanceof Error || (r && typeof r.message === 'string')) msg = r.message;
      else if(typeof r === 'string') msg = r;
      else msg = 'Promise rejected with ' + (r == null ? String(r) : (r.constructor && r.constructor.name) || typeof r);
      // Realtime refuses an expired token for a moment after the device wakes; the session refreshes itself, so it isn't a fault.
      if(/^InvalidJWTToken: Invalid value for JWT claim "exp"/.test(msg)) return;
      report('Unhandled rejection', msg, '', 0, 0, r && r.stack, r && r.name);
    }catch(x){}
  });
  // console.error: the first text argument (usually a fixed label) and any Error; objects are never sent.
  try{
    var origError = console.error;
    console.error = function(){
      var a = arguments;
      try{ origError.apply(console, a); }catch(x){}
      try{
        if(busy) return;
        var text = '', err = null;
        for(var i = 0; i < a.length; i++){
          if(!err && a[i] instanceof Error) err = a[i];
          else if(!text && typeof a[i] === 'string') text = a[i];
        }
        var msg = [text, err && err.message].filter(Boolean).join(' ');
        if(msg) report('console.error', msg, '', 0, 0, err ? err.stack : '', err && err.name);
      }catch(x){}
    };
    // HubDB reads and writes that the server refused (js/hub-db.js fail()).
    var origWarn = console.warn;
    console.warn = function(){
      var a = arguments;
      try{ origWarn.apply(console, a); }catch(x){}
      try{
        var t = typeof a[0] === 'string' ? a[0] : '';
        if(!busy && /^Hero HQ: .+ failed: /.test(t)) report('HubDB', t.replace(/^Hero HQ: /, ''), 'js/hub-db.js', 0, 0, '', '');
      }catch(x){}
    };
  }catch(e){}

  window.addEventListener('online', function(){ try{ setTimeout(flush, 1500); }catch(e){} });
  // Reports saved while offline go out once someone is signed in and online.
  window.addEventListener('load', function(){ try{ if(readStored().length) setTimeout(flush, 8000); }catch(e){} });

  window.hhErrorReport = { report: function(msg, extra){ try{ extra = extra || {}; report('report', msg, extra.source, extra.line, extra.col, extra.stack, ''); }catch(e){} },
    flush: flush, _redact: redact, _queue: function(){ return queue.slice(); } };
})();
