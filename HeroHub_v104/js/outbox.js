// Hero HQ outbox: field saves made with no signal wait on the phone and send themselves when service returns.
//
// Covers the crews' field writes: truck inspections (hub_truck_inspections), Start / End Day hours (hub_pw_logs),
// tool check-outs, returns and the inspection's maintenance entry (hub_asset_events), and the photos those flows
// upload (hub-asset-uploads bucket), and signed customer forms (hub_form_submissions, with their photos in
// hub-form-files). Signed forms are added with an insert (HubDB.insert), never an upsert, because their rules allow
// adding but not changing; a form sent twice comes back as a duplicate key, which means it's already saved.
// Every other one of them already picks its own id on the phone and saves with an
// upsert (HubDB.put), and photo paths are chosen on the phone too, so sending a saved item twice changes nothing.
//
// Only a missing connection queues a write: the phone says it's offline, or the request itself never reached the
// server (fetch TypeError). Anything the server answers, such as a permission (RLS) or validation error, still
// fails the save as before. Online, nothing changes: the write goes straight through.
//
// Saved items live in IndexedDB (localStorage if that isn't available) with the photo Blobs, keyed by the person
// who saved them. They're sent in order, one at a time: on the `online` event, when the app opens, when it comes
// back to the front, and every 30 seconds while any are waiting. A network failure stops the run (try later); any
// other error keeps the item, marked with the reason, and moves on. The top bar shows "2 waiting to send" with a
// list, "Try now", and "Discard" for an item the server refused.
//
// While an item waits, reads of its table include it (HubDB.getMap), and a read that fails for want of signal
// returns the last copy this session loaded, so a truck shows inspected and a tool shows checked out straight away.
(function(){
  'use strict';
  var H = window.HubDB;
  if(!H || H.__outbox) return;

  var TABLES = { hub_truck_inspections: 1, hub_pw_logs: 1, hub_asset_events: 1 };
  var INSERTS = { hub_form_submissions: 1 };   // add-only tables: sent with HubDB.insert
  var BUCKETS = { 'hub-asset-uploads': 1, 'hub-form-files': 1 };
  var DB_NAME = 'hero-hq-outbox', STORE = 'items', LS_KEY = 'hh-outbox-v1';
  var RETRY_MS = 30000;
  var OFFLINE_MSG = 'Saved on this phone. It will send when you have signal.';

  var items = [];            // every saved item, oldest first (all users; mine() filters)
  var seq = 0, idb = null, useLS = false;
  var raw = { put: H.put, insert: H.insert, upload: H.upload, getMap: H.getMap };
  var lastGood = {};         // table|limit -> the last map read from the server this session
  var listeners = [];

  function esc(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v); }
  function icon(n, s){ return window.hhIcon ? window.hhIcon(n, s) : ''; }
  function uid(){ var u = window.authUser || window.currentUser; return (u && (u.uid || u.user_id)) || ''; }
  function mine(){ var me = uid(); return items.filter(function(i){ return !i.uid || i.uid === me; }); }
  function waiting(){ return mine().filter(function(i){ return i.status !== 'failed'; }); }
  function online(){ return navigator.onLine !== false; }

  // ---------- is this "no signal"? ----------
  var NET_RE = /failed to fetch|networkerror|network ?error|network request failed|load failed|fetch failed|internet disconnected|err_internet|err_network|err_connection|the network connection was lost/i;
  function isNetworkError(e){
    if(!online()) return true;
    for(var x = e, n = 0; x && n < 5; x = x.cause || x.originalError || x.error, n++){
      if(typeof x === 'string') return NET_RE.test(x);
      var m = String(x.message || '') + ' ' + String(x.details || '');
      if(x.name === 'TypeError' && /fetch|network|load failed/i.test(m)) return true;
      if(NET_RE.test(m) && !x.code && !x.status && !x.statusCode) return true;
      if(/^TypeError: /.test(x.message || '') && NET_RE.test(m)) return true;
    }
    return false;
  }
  function message(e){ return (e && (e.message || e.error_description || e.error)) || String(e || 'Unknown error'); }
  // The reason shown on an item the server refused, in plain words where we know them.
  function reason(msg){
    if(/row-level security|permission denied|not allowed|42501/i.test(msg)) return 'You don\u2019t have permission to save this. Ask a manager.';
    if(/jwt|token|not signed in|auth/i.test(msg)) return 'You\u2019re signed out. Sign in again, then try now.';
    if(/too large|payload|413/i.test(msg)) return 'The photo is too large to send.';
    return msg;
  }

  // ---------- storage ----------
  function openIdb(){
    return new Promise(function(res, rej){
      if(!window.indexedDB) return rej(new Error('no indexedDB'));
      var r; try{ r = indexedDB.open(DB_NAME, 1); }catch(e){ return rej(e); }
      r.onupgradeneeded = function(){ var db = r.result; if(!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'qid' }); };
      r.onsuccess = function(){ res(r.result); };
      r.onerror = function(){ rej(r.error); };
      r.onblocked = function(){ rej(new Error('blocked')); };
    });
  }
  function tx(mode, fn){
    return new Promise(function(res, rej){
      var t = idb.transaction(STORE, mode), st = t.objectStore(STORE), out;
      out = fn(st);
      t.oncomplete = function(){ res(out && out.result); };
      t.onerror = t.onabort = function(){ rej(t.error || new Error('outbox write failed')); };
    });
  }
  function blobToData(b){ return new Promise(function(res, rej){ var r = new FileReader(); r.onload = function(){ res(r.result); }; r.onerror = function(){ rej(r.error); }; r.readAsDataURL(b); }); }
  function dataToBlob(d, type){
    var parts = String(d).split(','), bin = atob(parts[1] || ''), arr = new Uint8Array(bin.length);
    for(var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: type || 'application/octet-stream' });
  }
  async function lsWrite(){
    var out = [];
    for(var i = 0; i < items.length; i++){
      var it = Object.assign({}, items[i]);
      if(it.blob instanceof Blob){ it.blobData = await blobToData(it.blob); delete it.blob; }
      out.push(it);
    }
    localStorage.setItem(LS_KEY, JSON.stringify(out));
  }
  function lsRead(){
    var a = []; try{ a = JSON.parse(localStorage.getItem(LS_KEY) || '[]') || []; }catch(e){}
    return a.map(function(it){ if(it.blobData){ it.blob = dataToBlob(it.blobData, it.contentType); delete it.blobData; } return it; });
  }
  async function store(it){
    if(idb && !useLS){ try{ await tx('readwrite', function(st){ return st.put(it); }); return; }catch(e){ console.warn('Hero HQ: outbox (IndexedDB) failed, using local storage', e); useLS = true; } }
    await lsWrite();
  }
  async function unstore(it){
    if(idb && !useLS){ try{ await tx('readwrite', function(st){ return st.delete(it.qid); }); return; }catch(e){ useLS = true; } }
    await lsWrite();
  }
  var ready = (async function(){
    try{ idb = await openIdb(); var all = await tx('readonly', function(st){ return st.getAll(); }); items = all || []; }
    catch(e){ useLS = true; items = lsRead(); }
    if(useLS && !items.length) items = lsRead();
    items.sort(function(a, b){ return a.seq - b.seq; });
    items.forEach(function(i){ seq = Math.max(seq, i.seq || 0); });
  })();

  // ---------- adding ----------
  function describe(it){
    var r = it.record || {};
    if(it.kind === 'upload') return { icon: 'camera', title: 'Photo', meta: it.name || 'photo' };
    if(it.table === 'hub_form_submissions'){
      // The customer's first name only: the list shows on a phone other people may see.
      var first = String(((r.fields || {}).customerName) || '').trim().split(/\s+/)[0] || '';
      return { icon: 'document', title: 'Signed form', meta: first };
    }
    if(it.table === 'hub_truck_inspections') return { icon: 'clipboard-check', title: 'Truck inspection', meta: [r.truck, r.status].filter(Boolean).join(' · ') };
    if(it.table === 'hub_pw_logs') return { icon: 'gauge', title: r.type === 'End' ? 'End of Day Hours' : 'Start of Day Hours', meta: [r.truck, (r.type === 'End' ? r.end : r.start) != null ? (r.type === 'End' ? r.end : r.start) + ' h' : ''].filter(Boolean).join(' · ') };
    if(it.table === 'hub_asset_events'){
      var t = r.type === 'Check Out' ? 'Check out' : r.type === 'Check In' ? 'Return' : r.type === 'Maintenance' ? (r.inspectionId ? 'Inspection follow-up' : 'Repair report') : (r.type || 'Tool update');
      return { icon: r.inspectionId ? 'truck' : 'tool', title: t, meta: [r.tag, r.asset && String(r.asset).toUpperCase() !== String(r.tag).toUpperCase() ? r.asset : ''].filter(Boolean).join(' · ') };
    }
    return { icon: 'document', title: 'Saved change', meta: it.table || '' };
  }
  var lastQueuedAt = 0, lastOfflineToast = 0;
  async function enqueue(it){
    await ready;
    it.qid = 'ob-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    seq = Math.max(seq + 1, Date.now() * 1000); it.seq = seq;
    it.uid = uid(); it.at = Date.now(); it.status = 'pending'; it.error = ''; it.tries = 0;
    items.push(it);
    try{ await store(it); }
    catch(e){ items.splice(items.indexOf(it), 1); throw e; }
    lastQueuedAt = Date.now();
    wrapToasts();
    if(Date.now() - lastOfflineToast > 4000){ lastOfflineToast = Date.now(); rawToast(OFFLINE_MSG, 'ok'); }
    changed(); schedule();
  }
  function queuePut(table, id, data, why){
    return enqueue({ kind: 'put', table: table, id: id, record: data, cause: why || '' }).then(function(){ return data; });
  }
  function queueInsert(table, id, data, why){
    return enqueue({ kind: 'insert', table: table, id: id, record: data, cause: why || '' }).then(function(){ return data; });
  }
  function queueUpload(bucket, path, file, why){
    var blob = file instanceof Blob ? file : new Blob([file]);
    return enqueue({ kind: 'upload', bucket: bucket, path: path, blob: blob, name: (file && file.name) || 'photo.jpg', contentType: (file && file.type) || 'application/octet-stream', size: blob.size, cause: why || '' })
      .then(function(){ return path; });
  }

  // ---------- the HubDB calls ----------
  // A test (or anything else) that swaps HubDB.put / upload / getMap swaps the connection underneath; the outbox
  // stays in front of it.
  function hold(name, fn){
    Object.defineProperty(H, name, { configurable: true, enumerable: true, get: function(){ return fn; }, set: function(v){ raw[name] = v; } });
  }
  hold('put', async function(table, id, record){
    if(!TABLES[table]) return raw.put.apply(H, arguments);
    id = String(id || (record && record.id) || H.newId());
    var data = Object.assign({}, record || {}, { id: id });
    // Saved items go first, so the server sees this person's changes in the order they made them.
    if(online() && waiting().length) await flush();
    if(!online()) return queuePut(table, id, data, 'offline');
    if(waiting().length) return queuePut(table, id, data, 'behind');
    try{ return await raw.put.call(H, table, id, data); }
    catch(e){ if(isNetworkError(e)) return queuePut(table, id, data, message(e)); throw e; }
  });
  hold('insert', async function(table, id, record){
    if(!INSERTS[table]) return raw.insert.apply(H, arguments);
    id = String(id || (record && record.id) || H.newId());
    var data = Object.assign({}, record || {}, { id: id });
    if(online() && waiting().length) await flush();
    if(!online()) return queueInsert(table, id, data, 'offline');
    if(waiting().length) return queueInsert(table, id, data, 'behind');
    try{ return await raw.insert.call(H, table, id, data); }
    catch(e){ if(isNetworkError(e)) return queueInsert(table, id, data, message(e)); throw e; }
  });
  hold('upload', async function(bucket, path, file){
    if(!BUCKETS[bucket]) return raw.upload.apply(H, arguments);
    if(online() && waiting().length) await flush();
    if(!online()) return queueUpload(bucket, path, file, 'offline');
    if(waiting().length) return queueUpload(bucket, path, file, 'behind');
    try{ return await raw.upload.call(H, bucket, path, file); }
    catch(e){ if(isNetworkError(e)) return queueUpload(bucket, path, file, message(e)); throw e; }
  });
  hold('getMap', async function(table, opts){
    if(!TABLES[table] && !INSERTS[table]) return raw.getMap.apply(H, arguments);
    var key = table + '|' + ((opts && opts.limit) || ''), map;
    try{ map = await raw.getMap.apply(H, arguments); lastGood[key] = map; map = Object.assign({}, map); }
    catch(e){
      if(!isNetworkError(e) || !lastGood[key]) throw e;
      map = Object.assign({}, lastGood[key]);
    }
    mine().forEach(function(it){ if((it.kind === 'put' || it.kind === 'insert') && it.table === table) map[it.id] = Object.assign({}, it.record); });
    return map;
  });
  H.__outbox = true;

  // ---------- sending ----------
  async function send(it){
    if(it.kind === 'put'){ await raw.put.call(H, it.table, it.id, it.record); return; }
    if(it.kind === 'insert'){
      try{ await raw.insert.call(H, it.table, it.id, it.record); }
      catch(e){
        // Sent before but the answer was lost: it's already saved under the same id.
        var ic = e && e.cause;
        if((ic && String(ic.code) === '23505') || /duplicate key/i.test(message(e))) return;
        throw e;
      }
      return;
    }
    var blob = it.blob, file;
    try{ file = new File([blob], it.name || 'photo.jpg', { type: it.contentType || blob.type }); }catch(e){ file = blob; }
    try{ await raw.upload.call(H, it.bucket, it.path, file); }
    catch(e){
      // Sent before but the answer was lost: the photo is already there under the same path.
      var c = e && e.cause, code = c && (c.statusCode || c.status);
      if(String(code) === '409' || /already exists|duplicate/i.test(message(e))) return;
      throw e;
    }
  }
  var flushing = null;
  function flush(opts){
    if(flushing) return flushing;
    flushing = run(opts || {}).finally(function(){ flushing = null; });
    return flushing;
  }
  async function run(opts){
    await ready;
    if(!online() || !uid()) return { sent: 0 };
    var list = mine().filter(function(i){ return opts.all || i.status !== 'failed'; });
    if(!list.length) return { sent: 0 };
    var sent = 0, failed = 0, stopped = false;
    busy = true; paint();
    for(var k = 0; k < list.length; k++){
      var it = list[k];
      if(items.indexOf(it) < 0) continue;   // discarded meanwhile
      try{
        await send(it);
        items.splice(items.indexOf(it), 1);
        await unstore(it).catch(function(){});
        sent++;
      }catch(e){
        if(isNetworkError(e)){ stopped = true; break; }
        it.status = 'failed'; it.error = message(e); it.tries = (it.tries || 0) + 1;
        await store(it).catch(function(){});
        failed++;
        console.warn('Hero HQ: a saved item could not be sent', e);
      }
      changed();
    }
    busy = false; changed();
    var left = mine(), bad = left.filter(function(i){ return i.status === 'failed'; }).length;
    if(sent){
      var n = sent + ' saved item' + (sent === 1 ? '' : 's');
      if(!left.length) rawToast('All caught up — sent ' + n + '.', 'ok');
      else if(bad) rawToast('Sent ' + n + '. ' + bad + ' couldn’t send. Tap the count at the top to see why.', 'error');
      else rawToast('Sent ' + n + '. ' + left.length + ' still waiting.', 'ok');
      refreshScreens();
    }else if(failed && !opts.quiet) rawToast(failed + ' saved item' + (failed === 1 ? '' : 's') + ' couldn’t send. Tap the count at the top to see why.', 'error');
    else if(opts.manual && stopped) rawToast('Still no signal. It will send when you have signal.', 'error');
    return { sent: sent, failed: failed, stopped: stopped };
  }
  // Screens re-read what was just sent (live updates usually do this too).
  function refreshScreens(){
    try{ if(typeof window.hh51DashCache !== 'undefined'){ window.hh51DashCache.inspectionsTs = 0; window.hh51DashCache.assetLogTs = 0; } }catch(e){}
    try{ window.dispatchEvent(new CustomEvent('hh-outbox-sent')); }catch(e){}
  }

  var timer = null;
  function schedule(){
    if(timer || !waiting().length) return;
    timer = setInterval(function(){
      if(!waiting().length){ clearInterval(timer); timer = null; return; }
      flush({ quiet: true });
    }, RETRY_MS);
  }
  window.addEventListener('online', function(){ flush({ quiet: true }); });
  window.addEventListener('offline', function(){ changed(); });
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible' && waiting().length) flush({ quiet: true }); });
  ready.then(function(){
    changed();
    // On open: once someone is signed in (authUser is set during start-up).
    var tries = 0, t = setInterval(function(){
      if(uid() || ++tries > 40){ clearInterval(t); paint(); if(waiting().length){ flush({ quiet: true }); schedule(); } }
    }, 500);
  });

  // ---------- toasts ----------
  // Offline, the save flows still show their own "saved" toast; within a few seconds of queuing, those are replaced by
  // the one "Saved on this phone" toast. Error toasts (an out-of-service truck) still show.
  var origToast = null;
  function rawToast(msg, kind){
    var f = origToast || window.hhToast;
    if(typeof f === 'function') f(msg, kind); else if(kind === 'error') console.warn(msg);
  }
  function wrapToasts(){
    if(typeof window.hhToast === 'function' && !window.hhToast.__ob){
      origToast = window.hhToast;
      var t = function(msg, kind){ if(kind !== 'error' && Date.now() - lastQueuedAt < 4000) return; return origToast.apply(this, arguments); };
      t.__ob = 1; window.hhToast = t;
    }
    if(typeof window.pwShowToast === 'function' && !window.pwShowToast.__ob){
      var orig = window.pwShowToast;
      var p = function(msg, color){ if((color === 'green' || color === 'blue') && Date.now() - lastQueuedAt < 4000) return; return orig.apply(this, arguments); };
      p.__ob = 1; window.pwShowToast = p;
      try{ pwShowToast = p; }catch(e){}
    }
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrapToasts); else wrapToasts();

  // ---------- top bar pill + list ----------
  var busy = false, pop = null;
  function pillText(){ var n = mine().length; return n + ' waiting to send'; }
  function changed(){ paint(); listeners.slice().forEach(function(fn){ try{ fn(); }catch(e){} }); }
  function paint(){
    var host = document.getElementById('m-outbox');
    var list = mine(), n = list.length, bad = list.filter(function(i){ return i.status === 'failed'; }).length;
    if(host){
      host.hidden = !n;
      if(n){
        var label = pillText() + (bad ? ', ' + bad + ' not sent' : '') + (online() ? '' : '. No signal');
        host.innerHTML = '<button type="button" class="m-outbox-pill' + (bad ? ' is-bad' : '') + (busy ? ' is-busy' : '') + '" id="m-outbox-btn" aria-haspopup="dialog" aria-expanded="' + (pop && !pop.hidden ? 'true' : 'false') + '" aria-label="' + esc(label) + '">' +
          '<span class="m-outbox-ic" aria-hidden="true">' + icon(busy ? 'refresh' : bad ? 'alert-triangle' : 'w-cloud', 16) + '</span>' +
          '<span class="m-outbox-n">' + n + '</span><span class="m-outbox-txt">waiting</span> to send</button>';
        host.querySelector('button').onclick = function(e){ e.stopPropagation(); toggle(); };
      }else host.innerHTML = '';
    }
    if(pop && !pop.hidden){ if(n) renderPop(); else close(); }
  }
  function when(ts){ try{ var d = new Date(ts), today = new Date().toDateString() === d.toDateString(); return 'Saved ' + (today ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ') + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }catch(e){ return ''; } }
  function renderPop(){
    var list = mine(), off = !online();
    pop.innerHTML = '<div class="hh-np-head"><strong>Waiting to send</strong><span class="m-ob-state' + (off ? ' is-off' : '') + '">' + (busy ? 'Sending…' : off ? 'No signal' : 'Online') + '</span></div>' +
      '<p class="m-ob-lead">' + (off ? 'These are saved on this phone. They send on their own when you have signal.' : 'These are saved on this phone and send on their own. Try now to send them straight away.') + '</p>' +
      '<ul class="hh-np-list m-ob-list">' + list.map(function(it){
        var d = describe(it), bad = it.status === 'failed';
        return '<li class="m-ob-item' + (bad ? ' is-bad' : '') + '" data-qid="' + esc(it.qid) + '"><span class="hh-np-ic ' + (bad ? 'is-error' : 'is-warning') + '">' + icon(bad ? 'alert-triangle' : d.icon, 20) + '</span>' +
          '<span class="hh-np-text"><strong>' + esc(d.title) + '</strong>' + (d.meta ? '<span>' + esc(d.meta) + '</span>' : '') +
          (bad ? '<em class="m-ob-err" title="' + esc(it.error || '') + '">Not sent. ' + esc(reason(it.error || 'The server refused it.')) + '</em>' : '') +
          '<time>' + esc(when(it.at)) + '</time></span>' +
          (bad ? '<button type="button" class="m-ob-discard" data-discard="' + esc(it.qid) + '" aria-label="Discard ' + esc(d.title) + '">' + icon('trash', 16) + '<span>Discard</span></button>' : '') + '</li>';
      }).join('') + '</ul>' +
      '<div class="m-ob-foot"><button type="button" class="btn-primary m-ob-try" id="m-ob-try"' + (busy ? ' disabled' : '') + '>' + icon('refresh', 18) + '<span>' + (busy ? 'Sending…' : 'Try now') + '</span></button></div>';
    pop.querySelector('#m-ob-try').onclick = function(e){ e.stopPropagation(); flush({ all: true, manual: true }); };
    pop.querySelectorAll('[data-discard]').forEach(function(b){ b.onclick = function(e){ e.stopPropagation(); discard(b.getAttribute('data-discard')); }; });
  }
  async function discard(qid){
    var it = items.filter(function(i){ return i.qid === qid; })[0]; if(!it) return;
    var d = describe(it);
    if(!window.confirm('Discard this ' + d.title.toLowerCase() + (d.meta ? ' (' + d.meta + ')' : '') + '? It was never sent, and it will be gone from this phone.')) return;
    items.splice(items.indexOf(it), 1);
    await unstore(it).catch(function(){});
    changed(); rawToast('Discarded', 'ok');
  }
  function place(){
    var b = document.getElementById('m-outbox-btn'); if(!b || !pop) return;
    var r = b.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.right = Math.max(10, Math.round(window.innerWidth - r.right - 8)) + 'px';
  }
  function open(){
    if(!pop){
      pop = document.createElement('div'); pop.id = 'm-outbox-pop'; pop.className = 'hh-notify-panel m-ob-pop'; pop.hidden = true;
      pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Waiting to send');
      document.body.appendChild(pop);
      document.addEventListener('click', function(e){ if(pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest('#m-outbox')) close(); });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && pop && !pop.hidden) close(); });
      window.addEventListener('resize', function(){ if(pop && !pop.hidden) place(); });
    }
    renderPop(); pop.hidden = false; place(); paint();
    var f = pop.querySelector('button'); if(f) f.focus({ preventScroll: true });
  }
  function close(){ if(pop && !pop.hidden){ pop.hidden = true; paint(); } }
  function toggle(){ if(pop && !pop.hidden) close(); else open(); }

  window.HQOutbox = {
    ready: ready,
    flush: function(){ return flush({ all: true, manual: true }); },
    items: function(){ return mine().map(function(i){ var o = Object.assign({}, i); delete o.blob; return o; }); },
    count: function(){ return mine().length; },
    // How many items were queued at or after `since` (ms), e.g. so a result screen can say it was saved on the phone.
    queuedSince: function(since){ return mine().filter(function(i){ return i.at >= since; }).length; },
    isNetworkError: isNetworkError,
    onChange: function(fn){ listeners.push(fn); },
    paint: paint, open: open, close: close,
    OFFLINE_MSG: OFFLINE_MSG
  };
})();
