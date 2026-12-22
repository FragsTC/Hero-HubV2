// Hero HQ in-app QR scanner. Opens the camera inside the app (so it works from the Home Screen app on iPhone too).
// Reads a Hero HQ asset label (a link ending in #asset=TAG, or a bare tag) and then either fills the Check Out /
// Check In tag field, or opens that tool's panel (Check out to me / Check in / Report damage, in fieldops.js).
// Uses the browser's BarcodeDetector where it exists; otherwise loads jsQR (js/vendor/jsqr.min.js) on first use.
(function(){
  'use strict';
  var V = '8.100.0-materialm';
  var stream = null, raf = 0, mode = 'sheet', detector = null, busy = false, lastTry = 0, done = false;
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; }
  function toast(m, c){ if(typeof pwShowToast === 'function') pwShowToast(m, c || 'green'); }

  function tagFrom(text){
    var s = String(text || '').trim();
    var m = /(?:^|[#&?])asset=([^&#\s]+)/i.exec(s);
    if(m){ try{ return decodeURIComponent(m[1]).trim().toUpperCase(); }catch(e){ return m[1].trim().toUpperCase(); } }
    if(/^[A-Z0-9][A-Z0-9-]{1,30}$/i.test(s)) return s.toUpperCase();
    return '';
  }
  function loadJsQR(){
    if(window.jsQR) return Promise.resolve();
    return new Promise(function(res, rej){
      var s = document.createElement('script'); s.src = 'js/vendor/jsqr.min.js?v=' + V; s.onload = res; s.onerror = function(){ rej(new Error('Could not load the QR reader.')); };
      document.head.appendChild(s);
    });
  }
  function el(){
    var d = document.getElementById('hq-scan');
    if(!d){
      d = document.createElement('div'); d.id = 'hq-scan'; d.className = 'sa-dialog hq-scan'; d.hidden = true;
      d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Scan a tool label');
      d.innerHTML = '<div class="hq-scan-card"><div class="hq-scan-view"><video playsinline muted autoplay></video><div class="hq-scan-frame" aria-hidden="true"><i></i><i></i><i></i><i></i><span></span></div></div>'
        + '<div class="hq-scan-foot"><p class="hq-scan-msg">Point the camera at a tool’s QR label</p>'
        + '<button type="button" class="btn-secondary hq-scan-close">' + ic('x', 18) + '<span>Cancel</span></button></div></div>';
      d.querySelector('.hq-scan-close').onclick = close;
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(); });
      document.body.appendChild(d);
    }
    return d;
  }
  function msg(t, err){ var m = el().querySelector('.hq-scan-msg'); m.textContent = t; m.classList.toggle('is-err', !!err); }

  async function open(m){
    mode = m || 'sheet'; done = false;
    var d = el(); d.hidden = false; document.body.classList.add('sa-dialog-open');
    msg('Point the camera at a tool’s QR label');
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ msg('This browser can’t open the camera. Type the tag instead.', true); return; }
    try{
      if('BarcodeDetector' in window){
        try{ var f = await window.BarcodeDetector.getSupportedFormats(); if(f.indexOf('qr_code') >= 0) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); }catch(e){ detector = null; }
      }
      var loading = detector ? null : loadJsQR();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if(d.hidden){ stop(); return; }
      var v = d.querySelector('video'); v.srcObject = stream; await v.play().catch(function(){});
      if(loading) await loading;
      loop();
    }catch(e){
      var denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      msg(denied ? 'Camera access is blocked. Allow the camera for Hero HQ in your phone’s settings, then try again.' : (e && e.name === 'NotFoundError' ? 'No camera found on this device.' : (e.message || 'Couldn’t start the camera.')), true);
      stop();
    }
  }
  function loop(){
    raf = requestAnimationFrame(loop);
    var now = Date.now(); if(busy || done || now - lastTry < 140) return; lastTry = now;
    var v = el().querySelector('video'); if(!v || v.readyState < 2 || !v.videoWidth) return;
    busy = true;
    read(v).then(function(text){ busy = false; if(text && !done) found(text); }, function(){ busy = false; });
  }
  var cv = null;
  async function read(v){
    if(detector){ var r = await detector.detect(v); return r && r[0] ? r[0].rawValue : ''; }
    if(!window.jsQR) return '';
    cv = cv || document.createElement('canvas');
    var scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
    cv.width = w; cv.height = h; var ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, w, h);
    var q = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
    return q ? q.data : '';
  }
  function found(text){
    var tag = tagFrom(text);
    if(!tag){ msg('That QR code isn’t a Hero HQ tool label.', true); return; }
    done = true;
    if(navigator.vibrate) try{ navigator.vibrate(40); }catch(e){}
    close();
    var inv = typeof assetBuildInventory === 'function' ? assetBuildInventory() : {};
    if(mode === 'out' || mode === 'in'){
      var f = document.getElementById(mode === 'out' ? 'a-tag-out' : 'a-tag-in');
      if(f){ f.value = tag; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); }
      var item = inv[tag];
      if(mode === 'out'){ var eq = document.getElementById('a-equip-out'); if(eq && item) eq.value = item.asset || eq.value; }
      toast(item ? '✓ ' + tag + ', ' + (item.asset || 'tool') : 'Scanned ' + tag + ' (not in inventory yet)', item ? 'green' : 'red');
      return;
    }
    // Open the tool's panel through the same path a scanned sticker link takes.
    location.hash = 'asset=' + encodeURIComponent(tag);
  }
  function stop(){
    cancelAnimationFrame(raf); raf = 0;
    if(stream){ stream.getTracks().forEach(function(t){ t.stop(); }); stream = null; }
    var v = document.querySelector('#hq-scan video'); if(v) v.srcObject = null;
  }
  function close(){
    stop();
    var d = document.getElementById('hq-scan'); if(d) d.hidden = true;
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
  }
  document.addEventListener('visibilitychange', function(){ if(document.hidden && stream) close(); });
  // The reading with no screen attached (the React Equipment page draws its own camera view): resolves to
  // { read(video) -> Promise<string> }, using BarcodeDetector where it exists and jsQR otherwise.
  async function reader(){
    var det = null;
    if('BarcodeDetector' in window){
      try{ var f = await window.BarcodeDetector.getSupportedFormats(); if(f.indexOf('qr_code') >= 0) det = new window.BarcodeDetector({ formats: ['qr_code'] }); }catch(e){ det = null; }
    }
    if(!det) await loadJsQR();
    var c = null;
    return { read: async function(v){
      if(!v || v.readyState < 2 || !v.videoWidth) return '';
      if(det){ var r = await det.detect(v); return r && r[0] ? r[0].rawValue : ''; }
      if(!window.jsQR) return '';
      c = c || document.createElement('canvas');
      var scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
      c.width = w; c.height = h; var ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, w, h);
      var q = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      return q ? q.data : '';
    } };
  }
  window.HHScan = { open: open, close: close, tagFrom: tagFrom, reader: reader };
})();
