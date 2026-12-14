// Demo mode (?demo): a fake Supabase client that reads and writes an in-memory store, so the whole app runs on sample
// data and never talks to the real database. js/demo/demo-boot.js swaps window.supabase.createClient for this before
// js/hub-db.js runs. Loads in Node too (tests/demo/client-test.js), where it makes its own HQDemo.
(function(root){
  'use strict';
  if(!root.HQDemo){
    if(typeof window !== 'undefined') return; // a browser without ?demo: nothing to do
    root.HQDemo = { active: true, persona: 'manager' };
  }
  var D = root.HQDemo;
  D.store = D.store || null;
  D.seeders = D.seeders || [];
  D.rpcs = D.rpcs || {};
  D.fns = D.fns || {};
  // ServiceMinder jobs are for the pilot list only: the demo answers locally that nobody is on it (no request leaves the page)
  // and carries no made-up jobs.
  D.rpcs.hub_sm_me = function(){ return { can: false }; };
  D.blocked = D.blocked || [];

  var NA = 'Not available in the demo';
  var PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var FALLBACK_ME = { user_id: 'demo-manager', email: 'manager@demo.hero-hub.test', display_name: 'Demo Manager', role: 'admin', active: true };

  function clone(v){ return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function uuid(){
    var h = '0123456789abcdef', s = '';
    for(var i = 0; i < 32; i++) s += h[Math.floor(Math.random() * 16)];
    return s.slice(0, 8) + '-' + s.slice(8, 12) + '-4' + s.slice(13, 16) + '-a' + s.slice(17, 20) + '-' + s.slice(20);
  }
  function naErr(){ return { message: NA, code: 'demo' }; }

  // ---------- the snack for server-only actions ----------
  var lastSnack = 0;
  if(!D.unavailable) D.unavailable = function(what){
    if(what) try{ console.info('Hero HQ demo: ' + what + ' is not available in the demo'); }catch(e){}
    if(Date.now() - lastSnack < 1500) return;
    lastSnack = Date.now();
    try{
      // An info snack, not an error: nothing went wrong, the demo just has no server.
      if(typeof root.hhSnack === 'function') root.hhSnack(NA, { kind: 'info' });
      else if(typeof root.pwShowToast === 'function') root.pwShowToast(NA);
      else if(typeof root.hhNotice === 'function') root.hhNotice(NA, 'info');
    }catch(e){}
  };

  // ---------- realtime ----------
  // Every subscribed channel's postgres_changes handlers, shared by every fake client.
  var subs = D._subs || (D._subs = []);
  function filterOk(filter, row){
    // Supabase realtime filters look like 'user_id=eq.abc'.
    if(!filter) return true;
    var m = /^([^=]+)=(eq|neq|in)\.(.*)$/.exec(filter);
    if(!m || !row) return true;
    var v = row[m[1]] == null ? '' : String(row[m[1]]);
    if(m[2] === 'eq') return v === m[3];
    if(m[2] === 'neq') return v !== m[3];
    return m[3].replace(/^\(|\)$/g, '').split(',').indexOf(v) >= 0;
  }
  D.emit = function(table, eventType, newRow, oldRow){
    var payload = { eventType: eventType, table: table, schema: 'public', commit_timestamp: new Date().toISOString(), new: clone(newRow) || {}, old: clone(oldRow) || {}, errors: null };
    subs.slice().forEach(function(s){
      var f = s.filter || {};
      if(f.table && f.table !== table) return;
      if(f.event && f.event !== '*' && f.event !== eventType) return;
      if(!filterOk(f.filter, newRow || oldRow)) return;
      try{ s.fn(payload); }catch(e){ console.warn('Hero HQ demo: live update for ' + table + ' threw', e); }
    });
  };
  function makeChannel(name){
    var handlers = [], on = false;
    var ch = {
      topic: 'realtime:' + name,
      on: function(type, filter, fn){
        if(typeof filter === 'function'){ fn = filter; filter = {}; }
        handlers.push({ type: type, filter: filter || {}, fn: fn, ch: ch });
        return ch;
      },
      subscribe: function(cb){
        if(!on){ on = true; handlers.forEach(function(h){ if(h.type === 'postgres_changes') subs.push(h); }); }
        if(typeof cb === 'function') setTimeout(function(){ try{ cb('SUBSCRIBED'); }catch(e){} }, 0);
        return ch;
      },
      unsubscribe: function(){
        on = false;
        for(var i = subs.length - 1; i >= 0; i--) if(subs[i].ch === ch) subs.splice(i, 1);
        return Promise.resolve('ok');
      },
      track: function(){ return Promise.resolve('ok'); },
      untrack: function(){ return Promise.resolve('ok'); },
      send: function(){ return Promise.resolve('ok'); },
      presenceState: function(){ return {}; }
    };
    return ch;
  }

  // ---------- reading rows ----------
  // A column may be a JSON path: data->>key (text) or data->key (raw), nested as data->a->>b.
  function colVal(row, col){
    col = String(col).trim();
    if(col.indexOf('->') < 0) return row == null ? undefined : row[col];
    var parts = col.split(/(->>|->)/), v = row ? row[parts[0].trim()] : undefined, text = false;
    for(var i = 1; i < parts.length; i += 2){
      text = parts[i] === '->>';
      var k = parts[i + 1].trim().replace(/^'|'$/g, '');
      v = v == null ? undefined : v[k];
    }
    if(text && v != null && typeof v === 'object') return JSON.stringify(v);
    if(text && v != null) return String(v);
    return v;
  }
  function same(a, b){
    if(a === b) return true;
    if(a == null || b == null) return false;
    return String(a) === String(b);
  }
  function cmp(a, b){
    var na = Number(a), nb = Number(b);
    if(typeof a !== 'boolean' && typeof b !== 'boolean' && a !== '' && b !== '' && !isNaN(na) && !isNaN(nb)) return na < nb ? -1 : na > nb ? 1 : 0;
    a = String(a); b = String(b);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  function likeRe(pat, flags){
    var s = String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '%').replace(/%/g, '.*').replace(/_/g, '.');
    return new RegExp('^' + s + '$', flags);
  }
  function contains(have, want){
    if(have == null) return false;
    if(typeof have === 'string'){ try{ have = JSON.parse(have); }catch(e){ return false; } }
    if(typeof want === 'string'){
      var m = /^\{(.*)\}$/.exec(want);
      if(m) want = m[1] ? m[1].split(',') : [];
      else try{ want = JSON.parse(want); }catch(e){}
    }
    if(Array.isArray(want)){
      if(!Array.isArray(have)) return false;
      return want.every(function(w){ return have.some(function(h){ return typeof w === 'object' ? contains(h, w) : same(h, w); }); });
    }
    if(want && typeof want === 'object'){
      if(typeof have !== 'object') return false;
      return Object.keys(want).every(function(k){ var w = want[k]; return w && typeof w === 'object' ? contains(have[k], w) : same(have[k], w); });
    }
    return same(have, want);
  }
  // A value written in PostgREST text form (or() strings, filter(), not()).
  function textVal(op, v){
    if(typeof v !== 'string') return v;
    if(op === 'is'){ return v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v; }
    if(op === 'in'){ return v.replace(/^\(|\)$/g, '').split(',').map(function(x){ return x.trim().replace(/^"|"$/g, ''); }); }
    return v.replace(/^"|"$/g, '');
  }
  function test(row, op, col, val){
    var v = colVal(row, col);
    switch(op){
      case 'eq': return same(v, val);
      case 'neq': return !same(v, val);
      case 'gt': return v != null && cmp(v, val) > 0;
      case 'gte': return v != null && cmp(v, val) >= 0;
      case 'lt': return v != null && cmp(v, val) < 0;
      case 'lte': return v != null && cmp(v, val) <= 0;
      case 'is': return val === null ? v == null : v === val;
      case 'in': return (Array.isArray(val) ? val : textVal('in', val)).some(function(x){ return same(v, x); });
      case 'like': return v != null && likeRe(val, '').test(String(v));
      case 'ilike': return v != null && likeRe(val, 'i').test(String(v));
      case 'cs': case 'contains': return contains(v, val);
      case 'cd': case 'containedBy': return contains(val, v);
      case 'ov': case 'overlaps':
        var list = Array.isArray(val) ? val : textVal('in', String(val).replace(/^\{|\}$/g, ''));
        return Array.isArray(v) && v.some(function(x){ return list.some(function(y){ return same(x, y); }); });
      case 'match': return Object.keys(val || {}).every(function(k){ return same(colVal(row, k), val[k]); });
    }
    return true;
  }
  // Splits 'a.eq.1,and(b.eq.2,c.eq.3),d.in.(4,5)' at top-level commas.
  function splitTop(s){
    var out = [], depth = 0, cur = '', q = false;
    for(var i = 0; i < s.length; i++){
      var ch = s[i];
      if(ch === '"') q = !q;
      if(!q && ch === '(') depth++;
      if(!q && ch === ')') depth--;
      if(!q && ch === ',' && depth === 0){ out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    if(cur) out.push(cur);
    return out;
  }
  function orTest(row, expr){
    return splitTop(expr).some(function(part){ return condTest(row, part.trim()); });
  }
  function condTest(row, part){
    var m = /^(and|or)\((.*)\)$/.exec(part);
    if(m){
      var bits = splitTop(m[2]);
      return m[1] === 'and' ? bits.every(function(b){ return condTest(row, b.trim()); }) : bits.some(function(b){ return condTest(row, b.trim()); });
    }
    // col.op.value or col.not.op.value; the column itself may contain dots only inside a JSON path (rare): take the
    // first segment that is followed by a known operator.
    var pm = /^(.+?)\.(not\.)?(eq|neq|gt|gte|lt|lte|is|in|like|ilike|cs|cd|ov)\.(.*)$/.exec(part);
    if(!pm) return true;
    var ok = test(row, pm[3], pm[1], textVal(pm[3], pm[4]));
    return pm[2] ? !ok : ok;
  }

  // Columns asked for: '*' (or anything with an embed) returns the whole row; 'id, sig:data->>signature' returns
  // just those keys.
  function project(row, cols){
    if(!cols || /\*|\(/.test(cols)) return row;
    var out = {};
    String(cols).split(',').forEach(function(c){
      c = c.trim(); if(!c) return;
      var alias = null, m = /^([A-Za-z_][\w]*)\s*:\s*(.+)$/.exec(c);
      if(m){ alias = m[1]; c = m[2].trim(); }
      c = c.replace(/::\w+$/, '');
      var key = alias || c.split(/->>|->/).pop().trim().replace(/^'|'$/g, '');
      out[key] = colVal(row, c);
      if(out[key] === undefined) out[key] = null;
    });
    return out;
  }

  // ---------- the query builder ----------
  var warned = {};
  var SENDER_TABLES = { hub_messages: 1, hub_direct_messages: 1, hub_group_messages: 1 };
  // The live database's row rules, where they hide other people's rows from staff (field techs and sales): their own
  // time off requests (everyone else's dates come from the hub_team_time_off rpc) and the signed forms they collected.
  // Managers and admins read every row.
  var OWN_ROWS = {
    hub_time_off_requests: function(r, uid){ return r.created_by === uid || (r.data && r.data.staff_id === uid); },
    hub_form_submissions: function(r, uid){ return r.created_by === uid || (r.data && r.data.collectedById === uid); }
  };
  // Rows that are private to their owner for every role, managers included.
  var ALWAYS_OWN = {
    hub_notifications: function(r, uid){ return r.user_id === uid; },
    hub_push_subscriptions: function(r, uid){ return r.user_id === uid; }
  };
  // What the database fills in on insert, whatever the browser sent. hub_message_reactions: user_id defaults to
  // auth.uid() and the hub_stamp_reaction trigger sets it and user_name from the reacting person's staff record.
  // hub_announcement_reactions uses the same trigger.
  var STAMP = {
    hub_message_reactions: function(r, me){ r.user_id = me.user_id; r.user_name = me.display_name || ''; },
    hub_announcement_reactions: function(r, me){ r.user_id = me.user_id; r.user_name = me.display_name || ''; }
  };
  // The live table's primary key, where it isn't just id (a second identical row is a duplicate-key error there).
  var PKEY = { hub_message_reactions: ['message_id', 'emoji', 'user_id'], hub_announcement_reactions: ['announcement_id', 'emoji', 'user_id'] };
  function visible(client, table, row){
    var own = ALWAYS_OWN[table];
    if(own && !own(row || {}, client.me.user_id)) return false;
    var rule = OWN_ROWS[table];
    if(!rule || /^(admin|manager)$/.test(String(client.me.role || ''))) return true;
    return rule(row || {}, client.me.user_id);
  }
  var NOOPS = ['throwOnError', 'abortSignal', 'returns', 'explain', 'csv', 'geojson', 'overrideTypes', 'setHeader'];
  function builder(client, table){
    var st = { filters: [], orders: [], limit: null, range: null, single: 0, cols: '*', count: null, head: false, write: null, rows: null, patch: null, opts: {}, selectAfter: false };
    var promise = null, proxy;
    function rowsOf(){ return client.store[table] || (client.store[table] = []); }
    function add(op){ return function(col, val){ st.filters.push({ op: op, col: col, val: val }); return proxy; }; }
    function matches(row){
      if(!visible(client, table, row)) return false;
      return st.filters.every(function(f){
        if(f.op === 'or') return orTest(row, f.col);
        if(f.op === 'not') return !test(row, f.col, f.notCol, textVal(f.col, f.val));
        return test(row, f.op, f.col, f.val);
      });
    }
    function fill(r){
      r = clone(r) || {};
      if(r.id == null) r.id = uuid();
      if(!r.created_at) r.created_at = new Date().toISOString();
      if(r.created_by == null) r.created_by = client.me.user_id;
      if(r.created_by_name == null) r.created_by_name = client.me.display_name || '';
      // Team Chat's live insert triggers stamp the sender; the app sends only the text.
      if(SENDER_TABLES[table]){
        if(r.sender_id == null) r.sender_id = client.me.user_id;
        if(r.sender == null) r.sender = client.me.display_name || '';
      }
      return r;
    }
    function keysOf(){ return String(st.opts.onConflict || 'id').split(',').map(function(s){ return s.trim(); }); }
    function exec(){
      var rows = rowsOf(), out = [], error = null, count = null;
      if(st.write === 'insert' || st.write === 'upsert'){
        var keys = st.write === 'insert' && PKEY[table] ? PKEY[table] : keysOf();
        [].concat(st.rows || []).forEach(function(r){
          if(STAMP[table]){ r = clone(r) || {}; STAMP[table](r, client.me); }
          var have = rows.filter(function(x){ return keys.every(function(k){ return r[k] != null && same(x[k], r[k]); }); })[0];
          if(have && st.write === 'insert'){ error = error || { message: 'duplicate key value violates unique constraint', code: '23505' }; return; }
          if(have){
            if(st.opts.ignoreDuplicates) return;
            var old = clone(have);
            Object.assign(have, clone(r));
            out.push(clone(have));
            D.emit(table, 'UPDATE', have, old);
            return;
          }
          var row = fill(r);
          // BEFORE INSERT triggers the live database runs (they may change the row, or refuse it by throwing).
          var before = D.beforeWrite && D.beforeWrite[table];
          if(before) try{ before('INSERT', row, null, client.ctx); }catch(e){ error = error || { message: String(e && e.message || e), code: 'P0001' }; return; }
          rows.push(row);
          out.push(clone(row));
          D.emit(table, 'INSERT', row, null);
          // AFTER INSERT triggers the live database runs (e.g. a weather call notifies the team; see seed-chat.js).
          var after = D.afterInsert && D.afterInsert[table];
          if(after) try{ after(clone(row), client.ctx); }catch(e){ console.warn('Hero HQ demo: ' + table + ' trigger threw', e); }
        });
      }else if(st.write === 'update'){
        rows.forEach(function(x){
          if(!matches(x) || error) return;
          var old = clone(x);
          var before = D.beforeWrite && D.beforeWrite[table];
          if(before){
            var next = Object.assign(clone(x), clone(st.patch));
            try{ before('UPDATE', next, clone(old), client.ctx); }catch(e){ error = { message: String(e && e.message || e), code: 'P0001' }; return; }
            Object.keys(next).forEach(function(k){ x[k] = next[k]; });
          }else Object.assign(x, clone(st.patch));
          out.push(clone(x));
          D.emit(table, 'UPDATE', x, old);
        });
      }else if(st.write === 'delete'){
        for(var i = rows.length - 1; i >= 0; i--){
          if(!matches(rows[i])) continue;
          var gone = rows.splice(i, 1)[0];
          out.unshift(clone(gone));
          D.emit(table, 'DELETE', null, gone);
        }
      }else{
        out = rows.filter(matches).map(clone);
      }
      if(error) return { data: null, error: error, count: null, status: 409, statusText: 'Conflict' };
      // Order, then page.
      if(st.orders.length){
        out.sort(function(a, b){
          for(var i = 0; i < st.orders.length; i++){
            var o = st.orders[i], va = colVal(a, o.col), vb = colVal(b, o.col);
            var an = va == null, bn = vb == null;
            if(an || bn){
              if(an && bn) continue;
              var nullsFirst = o.nullsFirst == null ? !o.asc : o.nullsFirst;
              return (an ? -1 : 1) * (nullsFirst ? 1 : -1);
            }
            var c = cmp(va, vb);
            if(c) return o.asc ? c : -c;
          }
          return 0;
        });
      }
      if(st.count) count = out.length;
      if(st.range) out = out.slice(st.range[0], st.range[1] + 1);
      if(st.limit != null) out = out.slice(0, st.limit);
      out = out.map(function(r){ return project(r, st.cols); });
      var data = out;
      if(st.write && !st.selectAfter) data = null;
      if(st.head) data = null;
      if(st.single && data){
        if(data.length === 1) data = data[0];
        else if(!data.length && st.single === 2) data = null;
        else return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: 'The result contains ' + data.length + ' rows' }, count: count, status: 406, statusText: 'Not Acceptable' };
      }
      return { data: data, error: null, count: count, status: 200, statusText: 'OK' };
    }
    function run(){
      if(!promise) promise = Promise.resolve().then(function(){
        try{ return exec(); }catch(e){ console.warn('Hero HQ demo: query on ' + table + ' threw', e); return { data: null, error: { message: String(e && e.message || e) }, count: null }; }
      });
      return promise;
    }
    var api = {
      select: function(cols, o){
        if(st.write) st.selectAfter = true;
        st.cols = cols || '*';
        o = o || {};
        if(o.count) st.count = o.count;
        if(o.head) st.head = true;
        return proxy;
      },
      insert: function(rows, o){ st.write = 'insert'; st.rows = rows; st.opts = o || {}; if(st.opts.count) st.count = st.opts.count; return proxy; },
      upsert: function(rows, o){ st.write = 'upsert'; st.rows = rows; st.opts = o || {}; if(st.opts.count) st.count = st.opts.count; return proxy; },
      update: function(patch, o){ st.write = 'update'; st.patch = patch; st.opts = o || {}; return proxy; },
      delete: function(o){ st.write = 'delete'; st.opts = o || {}; return proxy; },
      eq: add('eq'), neq: add('neq'), gt: add('gt'), gte: add('gte'), lt: add('lt'), lte: add('lte'),
      is: add('is'), in: add('in'), like: add('like'), ilike: add('ilike'), contains: add('contains'),
      containedBy: add('containedBy'), overlaps: add('overlaps'),
      match: function(obj){ st.filters.push({ op: 'match', col: null, val: obj }); return proxy; },
      not: function(col, op, val){ st.filters.push({ op: 'not', col: op, notCol: col, val: val }); return proxy; },
      filter: function(col, op, val){
        var neg = /^not\./.test(op); op = op.replace(/^not\./, '');
        if(neg) st.filters.push({ op: 'not', col: op, notCol: col, val: val });
        else st.filters.push({ op: op, col: col, val: textVal(op, val) });
        return proxy;
      },
      or: function(expr){ st.filters.push({ op: 'or', col: String(expr) }); return proxy; },
      order: function(col, o){ o = o || {}; st.orders.push({ col: col, asc: o.ascending !== false, nullsFirst: o.nullsFirst }); return proxy; },
      limit: function(n){ st.limit = n; return proxy; },
      range: function(a, b){ st.range = [a, b]; return proxy; },
      single: function(){ st.single = 1; return proxy; },
      maybeSingle: function(){ st.single = 2; return proxy; },
      then: function(ok, bad){ return run().then(ok, bad); },
      catch: function(bad){ return run().catch(bad); },
      finally: function(fn){ return run().finally(fn); }
    };
    NOOPS.forEach(function(k){ api[k] = function(){ return proxy; }; });
    proxy = new Proxy(api, {
      get: function(t, k){
        if(k in t) return t[k];
        if(typeof k === 'symbol' || k === 'toJSON' || k === 'constructor' || k === 'inspect' || k === 'nodeType' || k === '$$typeof') return undefined;
        if(!warned[k]){ warned[k] = true; console.warn('Hero HQ demo: query method ' + String(k) + ' is not faked; ignored'); }
        return function(){ return proxy; };
      }
    });
    return proxy;
  }

  // A thenable for rpc() that also takes the chain callers sometimes add (.single(), .select()).
  function thenable(make){
    var p = null, t;
    function run(){ return p || (p = Promise.resolve().then(make)); }
    t = {
      then: function(ok, bad){ return run().then(ok, bad); },
      catch: function(bad){ return run().catch(bad); },
      finally: function(fn){ return run().finally(fn); }
    };
    ['single', 'maybeSingle', 'select', 'throwOnError', 'abortSignal', 'returns', 'order', 'limit', 'eq'].forEach(function(k){ t[k] = function(){ return t; }; });
    return t;
  }

  // ctx for seeders and rpcs. staff and me read live, so a seeder that fills hub_staff or sets HQDemo.me is seen by
  // the ones after it.
  function mulberry(seed){
    return function(){
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  D.makeCtx = function(store, me, now){
    var base = now ? new Date(now) : new Date();
    var rnd = mulberry(20261209);
    function at(n){ var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + (n || 0)); return d; }
    var ctx = {
      store: store,
      rnd: rnd,
      now: base,
      day: function(n){ var d = at(n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); },
      iso: function(n, hour){
        var d = at(n);
        if(hour == null){ d.setHours(base.getHours(), base.getMinutes(), 0, 0); }
        else { var h = Math.floor(hour); d.setHours(h, Math.round((hour - h) * 60), 0, 0); }
        return d.toISOString();
      },
      pick: function(arr){ return arr[Math.floor(rnd() * arr.length)]; },
      id: uuid
    };
    Object.defineProperty(ctx, 'staff', { enumerable: true, get: function(){ return store.hub_staff || []; } });
    Object.defineProperty(ctx, 'techs', { enumerable: true, get: function(){ return (store.hub_staff || []).filter(function(s){ return s.role === 'field'; }); } });
    Object.defineProperty(ctx, 'manager', { enumerable: true, get: function(){ var l = store.hub_staff || []; return l.filter(function(s){ return s.role === 'admin'; })[0] || l[0] || null; } });
    Object.defineProperty(ctx, 'me', { enumerable: true, get: function(){ return (typeof me === 'function' ? me() : me) || FALLBACK_ME; } });
    return ctx;
  };

  // Builds the sample company: runs every seeder in order on a fresh store. Makes sure "me" has a staff record so
  // sign-in goes straight through.
  D.buildStore = function(now){
    var store = {};
    D.store = store;
    var ctx = D.makeCtx(store, function(){ return D.me; }, now);
    D.ctx = ctx;
    D.seeders.forEach(function(fn, i){
      try{ fn(ctx); }catch(e){ console.warn('Hero HQ: demo seeder ' + (fn.name || i) + ' failed', e); }
    });
    if(!D.me) D.me = clone(FALLBACK_ME);
    var staff = store.hub_staff || (store.hub_staff = []);
    if(!staff.some(function(s){ return s.user_id === D.me.user_id; })){
      staff.push(Object.assign({ created_at: new Date().toISOString(), title: '' }, clone(D.me)));
    }
    return store;
  };
  D.ensureStore = function(){ return D.store || D.buildStore(); };

  // ---------- the client ----------
  D.makeClient = function(store, me){
    me = me || D.me || FALLBACK_ME;
    var client = { store: store, me: me };
    var ctx = D.makeCtx(store, me);
    client.ctx = ctx;
    var user = { id: me.user_id, email: me.email, aud: 'authenticated', role: 'authenticated', user_metadata: { name: me.display_name || '' }, app_metadata: {} };
    var session = { access_token: 'demo', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'demo', user: user };
    function ok(data){ return Promise.resolve({ data: data, error: null }); }
    // The real client reads the saved session asynchronously, so by the time it answers every deferred app script
    // (js/auth.js defines authUser near the end) has run. Answering at once let early callers such as the Tools &
    // Equipment log render before authUser existed. Wait for the page's scripts, then one more tick.
    function pageReady(){
      if(typeof document === 'undefined' || document.readyState !== 'loading') return new Promise(function(r){ setTimeout(r, 0); });
      return new Promise(function(r){ document.addEventListener('DOMContentLoaded', function(){ setTimeout(r, 0); }, { once: true }); });
    }
    function okReady(data){ return pageReady().then(function(){ return { data: data, error: null }; }); }

    var auth = {
      getSession: function(){ return okReady({ session: session }); },
      getUser: function(){ return okReady({ user: user }); },
      onAuthStateChange: function(cb){
        var live = true;
        pageReady().then(function(){ if(live) try{ cb('SIGNED_IN', session); }catch(e){ console.warn('Hero HQ demo: auth listener threw', e); } });
        return { data: { subscription: { id: uuid(), unsubscribe: function(){ live = false; } } } };
      },
      signInWithPassword: function(){ return ok({ user: user, session: session }); },
      signOut: function(){
        try{
          if(typeof location !== 'undefined' && location.replace) location.replace(location.pathname);
        }catch(e){}
        return Promise.resolve({ error: null });
      },
      updateUser: function(){ return Promise.resolve({ data: { user: null }, error: naErr() }); },
      resetPasswordForEmail: function(){ return Promise.resolve({ data: null, error: naErr() }); },
      refreshSession: function(){ return okReady({ session: session, user: user }); },
      setSession: function(){ return ok({ session: session, user: user }); }
    };
    var authProxy = new Proxy(auth, {
      get: function(t, k){
        if(k in t || typeof k === 'symbol') return t[k];
        return function(){ return Promise.resolve({ data: null, error: naErr() }); };
      }
    });

    function bucket(){
      return {
        upload: function(){ D.unavailable('uploading files'); return Promise.resolve({ data: null, error: naErr() }); },
        update: function(){ D.unavailable('uploading files'); return Promise.resolve({ data: null, error: naErr() }); },
        download: function(){ return Promise.resolve({ data: null, error: naErr() }); },
        remove: function(paths){ return ok([].concat(paths || []).map(function(p){ return { name: p }; })); },
        list: function(){ return ok([]); },
        createSignedUrl: function(){ return ok({ signedUrl: PIXEL }); },
        createSignedUrls: function(paths){ return ok([].concat(paths || []).map(function(p){ return { path: p, signedUrl: PIXEL, error: null }; })); },
        getPublicUrl: function(){ return { data: { publicUrl: PIXEL } }; }
      };
    }

    client.from = function(table){ return builder(client, String(table)); };
    client.rpc = function(name, args){
      return thenable(function(){
        var fn = D.rpcs[name];
        if(typeof fn !== 'function'){ D.unavailable('rpc ' + name); return { data: null, error: naErr() }; }
        return Promise.resolve().then(function(){ return fn(args || {}, ctx); }).then(
          function(data){ return { data: data === undefined ? null : data, error: null }; },
          function(e){ console.warn('Hero HQ demo: rpc ' + name + ' threw', e); return { data: null, error: { message: String(e && e.message || e) } }; }
        );
      });
    };
    client.auth = authProxy;
    client.channel = function(name){ return makeChannel(name); };
    client.removeChannel = function(ch){ try{ if(ch && ch.unsubscribe) ch.unsubscribe(); }catch(e){} return Promise.resolve('ok'); };
    client.removeAllChannels = function(){ return Promise.resolve([]); };
    client.getChannels = function(){ return []; };
    client.storage = { from: bucket };
    // Edge Functions a demo seeder stands in for (HQDemo.fns[name](body, ctx)); any other name is unavailable.
    client.functions = { invoke: function(name, opts){
      var fn = D.fns && D.fns[name];
      if(typeof fn !== 'function') return Promise.resolve({ data: null, error: naErr() });
      return Promise.resolve().then(function(){ return fn((opts && opts.body) || {}, ctx); }).then(
        function(data){ return { data: data === undefined ? null : data, error: null }; },
        function(e){ return { data: null, error: { message: String(e && e.message || e) } }; });
    } };
    client.realtime = { setAuth: function(){}, connect: function(){}, disconnect: function(){} };
    return client;
  };
})(typeof window !== 'undefined' ? window : globalThis);
