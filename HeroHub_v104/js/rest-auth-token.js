// Hero Hub 5.7.20 REST Auth Token Prep
// Adds Firebase Auth ID tokens to Realtime Database REST calls before rules lockdown.
// This is intentionally additive: existing REST callers can continue using fetch(url, opts).
(function(){
  if(window.__HH5720_REST_AUTH_PATCHED__) return;
  window.__HH5720_REST_AUTH_PATCHED__ = true;

  var originalFetch = window.fetch ? window.fetch.bind(window) : null;
  if(!originalFetch) return;

  var TOKEN_CACHE = { token: '', uid: '', exp: 0 };
  var FIREBASE_DB_HOST = 'window-hero-chat-default-rtdb.firebaseio.com';

  function isFirebaseDatabaseUrl(value){
    try{
      var u = new URL(String(value), window.location.href);
      return /firebaseio\.com$/i.test(u.hostname) && /\.json$/i.test(u.pathname);
    }catch(e){ return false; }
  }

  function getAuthInstance(){
    try{
      if(!window.firebase || !firebase.auth) return null;
      var cfg = (window.WH_CONFIG && (window.WH_CONFIG.assetFirebase || {
        apiKey: window.WH_CONFIG.realtimeDatabaseApiKey,
        authDomain: 'window-hero-chat.firebaseapp.com',
        databaseURL: window.WH_CONFIG.realtimeDatabaseUrl,
        projectId: 'window-hero-chat'
      })) || null;
      var app = null;
      try{ app = firebase.app('heroHubAuth'); }
      catch(e){ if(cfg && cfg.apiKey && firebase.initializeApp) app = firebase.initializeApp(cfg, 'heroHubAuth'); }
      if(app) return firebase.auth(app);
      try{ return firebase.auth(); }catch(e2){ return null; }
    }catch(e){ return null; }
  }

  function waitForFirebaseUser(timeoutMs){
    return new Promise(function(resolve){
      var auth = getAuthInstance();
      if(!auth){ resolve(null); return; }
      if(auth.currentUser){ resolve(auth.currentUser); return; }
      var done = false;
      var timer = setTimeout(function(){
        if(done) return;
        done = true;
        try{ if(unsub) unsub(); }catch(e){}
        resolve(auth.currentUser || null);
      }, timeoutMs || 1800);
      var unsub = null;
      try{
        unsub = auth.onAuthStateChanged(function(user){
          if(done) return;
          done = true;
          clearTimeout(timer);
          try{ if(unsub) unsub(); }catch(e){}
          resolve(user || null);
        }, function(){
          if(done) return;
          done = true;
          clearTimeout(timer);
          resolve(auth.currentUser || null);
        });
      }catch(e){
        if(!done){ done = true; clearTimeout(timer); resolve(auth.currentUser || null); }
      }
    });
  }

  async function getIdToken(){
    try{
      var user = await waitForFirebaseUser(1800);
      if(!user) return '';
      var now = Date.now();
      if(TOKEN_CACHE.token && TOKEN_CACHE.uid === user.uid && TOKEN_CACHE.exp > now + 60000) return TOKEN_CACHE.token;
      var token = await user.getIdToken(false);
      TOKEN_CACHE = { token: token || '', uid: user.uid || '', exp: now + (50 * 60 * 1000) };
      return TOKEN_CACHE.token;
    }catch(e){ return ''; }
  }

  async function tokenizedInput(input){
    var rawUrl = (typeof input === 'string' || input instanceof URL) ? String(input) : (input && input.url ? String(input.url) : '');
    if(!rawUrl || !isFirebaseDatabaseUrl(rawUrl)) return input;
    var token = await getIdToken();
    if(!token) return input;
    var url = new URL(rawUrl, window.location.href);
    // Replace legacy API-key auth params with Firebase Auth ID tokens.
    url.searchParams.set('auth', token);
    if(typeof input === 'string' || input instanceof URL) return url.toString();
    try{
      var cloned = new Request(input, { url: url.toString() });
      return cloned;
    }catch(e){
      return url.toString();
    }
  }

  window.hh5720GetRtdbAuthToken = getIdToken;
  window.hh5720IsRestAuthTokenPrepActive = function(){ return true; };

  window.fetch = function(input, init){
    return tokenizedInput(input).then(function(nextInput){
      return originalFetch(nextInput, init);
    });
  };
})();
