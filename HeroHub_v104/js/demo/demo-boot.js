// Demo mode (?demo or ?demo=tech): a guest tour of Hero HQ on sample data. Without "demo" in the address this file
// does nothing at all. With it, before any app script runs, it:
//  - gives the page its own in-memory localStorage and sessionStorage (and no IndexedDB), so the demo never sees or
//    changes a real sign-in or saved setting on this device;
//  - blocks every request that is not to this site, the weather services or Google Fonts;
//  - makes window.supabase.createClient hand back the fake client from js/demo/demo-client.js.
(function(){
  if(!/[?&]demo(?:[=&]|$)/.test(location.search)) return;

  // ---------- network backstop ----------
  // A Content-Security-Policy for this page only, so even a load the JS guard below can't see (an <iframe>, an <img>,
  // a worker, code that kept the real fetch) can't reach the live database. Script and style sources stay open: the
  // app's own inline scripts must run.
  var HOSTS = 'https://api.weather.gov https://api.open-meteo.com https://geocoding-api.open-meteo.com https://fonts.googleapis.com https://fonts.gstatic.com';
  try{
    var csp = document.createElement('meta');
    csp.httpEquiv = 'Content-Security-Policy';
    csp.content = "connect-src 'self' data: blob: " + HOSTS + "; frame-src 'self'; worker-src 'self' blob:; " +
      "img-src 'self' data: blob: " + HOSTS + ' https://api.qrserver.com';
    (document.head || document.documentElement).appendChild(csp);
  }catch(e){}

  var D = window.HQDemo = {
    active: true,
    persona: /[?&]demo=tech(?:&|$)/.test(location.search) ? 'tech' : 'manager',
    store: null,
    seeders: [],
    rpcs: {},
    blocked: []
  };

  // ---------- storage ----------
  function memStorage(){
    var items = Object.create(null);
    var api = {
      getItem: function(k){ k = String(k); return k in items ? items[k] : null; },
      setItem: function(k, v){ items[String(k)] = String(v); },
      removeItem: function(k){ delete items[String(k)]; },
      clear: function(){ items = Object.create(null); },
      key: function(i){ var ks = Object.keys(items); return i >= 0 && i < ks.length ? ks[i] : null; }
    };
    // Property access (localStorage.foo, Object.keys(localStorage)) reads and writes the same items.
    return new Proxy(api, {
      get: function(t, k){
        if(k === 'length') return Object.keys(items).length;
        if(typeof k === 'symbol' || k in t) return t[k];
        return k in items ? items[k] : undefined;
      },
      set: function(t, k, v){ if(k in t) return false; items[String(k)] = String(v); return true; },
      has: function(t, k){ return k in t || k in items; },
      deleteProperty: function(t, k){ delete items[String(k)]; return true; },
      ownKeys: function(){ return Object.keys(items); },
      getOwnPropertyDescriptor: function(t, k){ return k in items ? { value: items[k], writable: true, enumerable: true, configurable: true } : undefined; }
    });
  }
  ['localStorage', 'sessionStorage'].forEach(function(name){
    try{ Object.defineProperty(window, name, { value: memStorage(), configurable: true }); }
    catch(e){ console.warn('Hero HQ demo: could not replace ' + name, e); }
  });
  try{ Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); }catch(e){}

  // ---------- network guard ----------
  var ALLOW = ['api.weather.gov', 'api.open-meteo.com', 'geocoding-api.open-meteo.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
  function allowed(url){
    var u;
    try{ u = new URL(String(url), location.href); }catch(e){ return false; } // fail closed
    if(u.protocol === 'data:' || u.protocol === 'blob:') return true;
    if(u.origin === location.origin) return true;
    return ALLOW.indexOf(u.hostname) >= 0;
  }
  function block(url){
    var s = String(url);
    D.blocked.push(s);
    console.warn('Hero HQ demo: blocked ' + s);
  }
  if(window.fetch){
    var realFetch = window.fetch;
    window.fetch = function(input, init){
      var url = input && typeof input === 'object' && 'url' in input ? input.url : input;
      if(!allowed(url)){ block(url); return Promise.reject(new TypeError('Blocked in the demo')); }
      return realFetch.apply(this, arguments);
    };
  }
  if(window.XMLHttpRequest){
    var realOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url){
      if(!allowed(url)){ block(url); throw new TypeError('Blocked in the demo'); }
      return realOpen.apply(this, arguments);
    };
  }
  function guardClass(name){
    var Real = window[name];
    if(typeof Real !== 'function') return;
    var Guarded = function(url){
      if(!allowed(url)){ block(url); throw new TypeError('Blocked in the demo'); }
      return Reflect.construct(Real, arguments, new.target || Guarded);
    };
    Guarded.prototype = Real.prototype;
    Object.setPrototypeOf(Guarded, Real);
    try{ Object.defineProperty(window, name, { value: Guarded, configurable: true, writable: true }); }catch(e){ window[name] = Guarded; }
  }
  guardClass('WebSocket');
  guardClass('EventSource');
  if(navigator.sendBeacon){
    var realBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url){
      if(!allowed(url)){ block(url); return false; }
      return realBeacon.apply(null, arguments);
    };
  }

  // Phone notifications would register with the browser's push service; not in the demo.
  if(window.PushManager && PushManager.prototype.subscribe){
    PushManager.prototype.subscribe = function(){ return Promise.reject(new Error('Not available in the demo')); };
  }

  // The demo never installs the offline worker: it would cache demo pages on the guest's device, and a page served by it
  // crashed the browser tab when View as Tech reloaded the demo.
  try{ if(navigator.serviceWorker) navigator.serviceWorker.register = function(){ return new Promise(function(){}); }; }catch(e){}

  // ---------- styles ----------
  var ver = '';
  try{ var me = document.currentScript; ver = me && /\?v=([^&#]+)/.exec(me.src) ? /\?v=([^&#]+)/.exec(me.src)[1] : ''; }catch(e){}
  var link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'css/demo.css' + (ver ? '?v=' + ver : '');
  document.head.appendChild(link);

  // ---------- the fake database ----------
  // js/vendor/supabase.min.js has run by now (it loads just before this file). js/hub-db.js calls createClient later,
  // after js/demo/demo-client.js and the seed files have loaded, so the store is built then, with every seeder in.
  function createClient(){
    D.ensureStore();
    return D.makeClient(D.store, D.me);
  }
  createClient.__demo = true; // tests tell the fake from the vendor's createClient by this
  if(!window.supabase) window.supabase = {};
  try{ window.supabase.createClient = createClient; }catch(e){}
  // The bundle's exports can be read-only; then put a copy in front of it that has the fake createClient.
  if(window.supabase.createClient !== createClient){
    var wrapped = Object.create(window.supabase);
    Object.defineProperty(wrapped, 'createClient', { value: createClient, writable: true, configurable: true });
    window.supabase = wrapped;
  }
})();
