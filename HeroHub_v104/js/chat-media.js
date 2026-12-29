// Team Chat photos and videos.
//
// The paperclip in the message box picks photos/videos (or opens the camera on a phone). They wait in a tray above the
// box until the message is sent; photos are shrunk to at most 1600px first (a phone photo goes from ~4 MB to ~300 KB),
// videos go as they are (up to 50 MB). Files go to the private hub-chat-media bucket in the conversation's folder, so
// only people who can read the conversation can open them (database rules, migration hub_chat_media_projects):
//   ch/<channel or project>/<me>/<file>   dm/<uidA>_<uidB>/<me>/<file>   gr/<group>/<me>/<file>
// Messages show them through short-lived signed links; tapping a photo opens it full size.
(function(){
  'use strict';
  var BUCKET = 'hub-chat-media', MAX_VIDEO = 50 * 1024 * 1024, MAX_FILES = 10, MAX_SIDE = 1600;
  var staged = [], urlCache = {}, inflight = null, wanted = {};

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 20) : ''; }
  function toast(m, ok){ if(window.pwShowToast) pwShowToast(m, ok ? 'green' : 'red'); }
  function uuid(){ return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c){ var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  function isVideo(t){ return /^video\//.test(t || ''); }
  function me(){ return (window.authUser && window.authUser.uid) || ''; }

  // The conversation's folder in the bucket.
  function folder(conv){
    if(/^dm-/.test(conv)){ var pair = [me(), conv.slice(3)].sort(); return 'dm/' + pair[0] + '_' + pair[1]; }
    if(/^gr-/.test(conv)) return 'gr/' + conv.slice(3);
    return 'ch/' + conv;
  }

  // ---------- picking ----------
  function ensureUi(){
    var bar = $('tc-inputbar'); if(!bar || $('tc-attach-btn')) return;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'tc-attach-btn'; btn.setAttribute('aria-label', 'Add photos or videos'); btn.title = 'Add photos or videos';
    btn.innerHTML = ic('paperclip', 20);
    var inp = document.createElement('input');
    inp.type = 'file'; inp.id = 'tc-attach-input'; inp.accept = 'image/*,video/*'; inp.multiple = true; inp.hidden = true;
    btn.onclick = function(){ inp.click(); };
    inp.onchange = function(){ add(Array.prototype.slice.call(inp.files || [])); inp.value = ''; };
    var input0 = $('tc-input');
    bar.insertBefore(btn, input0 || bar.firstChild); bar.appendChild(inp);
    var tray = document.createElement('div'); tray.id = 'tc-attach-tray'; tray.hidden = true; tray.setAttribute('aria-label', 'Photos and videos to send');
    bar.parentNode.insertBefore(tray, bar);
    // Pasting a screenshot or dropping files on the conversation adds them too.
    var input = $('tc-input');
    if(input) input.addEventListener('paste', function(e){ var f = Array.prototype.slice.call((e.clipboardData && e.clipboardData.files) || []); if(f.length){ e.preventDefault(); add(f); } });
    var pane = bar.closest('.m-chat-pane') || bar.parentNode;
    pane.addEventListener('dragover', function(e){ if(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0){ e.preventDefault(); pane.classList.add('is-drop'); } });
    pane.addEventListener('dragleave', function(e){ if(e.target === pane) pane.classList.remove('is-drop'); });
    pane.addEventListener('drop', function(e){ pane.classList.remove('is-drop'); var f = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []); if(f.length){ e.preventDefault(); add(f); } });
  }
  function add(files){
    files.forEach(function(f){
      if(!/^(image|video)\//.test(f.type || '') && !/\.(heic|heif)$/i.test(f.name || '')){ toast(f.name + ' isn’t a photo or video.'); return; }
      if(isVideo(f.type) && f.size > MAX_VIDEO){ toast(f.name + ' is over 50 MB. Trim it or send a shorter clip.'); return; }
      if(staged.length >= MAX_FILES){ toast('Up to ' + MAX_FILES + ' at a time.'); return; }
      staged.push({ id: uuid(), file: f, type: f.type || 'image/heic', url: URL.createObjectURL(f) });
    });
    paintTray(); notifyInput();
    var input = $('tc-input'); if(input && window.matchMedia('(min-width: 861px)').matches) input.focus();
  }
  function remove(id){
    staged = staged.filter(function(s){ if(s.id === id){ URL.revokeObjectURL(s.url); return false; } return true; });
    paintTray(); notifyInput();
  }
  function paintTray(){
    if(window.hqChatUI){ window.hqChatUI.input(); return; }
    var tray = $('tc-attach-tray'); if(!tray) return;
    tray.hidden = !staged.length;
    tray.innerHTML = staged.map(function(s){
      return '<div class="tc-att-chip">' + (isVideo(s.type) ? '<video src="' + esc(s.url) + '" muted playsinline preload="metadata"></video><span class="tc-att-play">' + '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>' + '</span>' : '<img src="' + esc(s.url) + '" alt="">')
        + '<button type="button" data-att-x="' + s.id + '" aria-label="Remove ' + esc(s.file.name || 'this file') + '">' + ic('x', 18) + '</button></div>';
    }).join('');
    tray.querySelectorAll('[data-att-x]').forEach(function(b){ b.onclick = function(){ remove(b.getAttribute('data-att-x')); }; });
  }
  function notifyInput(){ var i = $('tc-input'); if(i && window.tcInputChange) try{ window.tcInputChange(i); }catch(e){} }

  // ---------- shrinking and uploading ----------
  function shrink(file){
    return new Promise(function(resolve){
      if(isVideo(file.type) || file.type === 'image/gif'){ resolve({ blob: file, type: file.type }); return; }
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function(){
        try{
          var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w, h));
          var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function(b){ URL.revokeObjectURL(u); resolve(b && b.size < file.size ? { blob: b, type: 'image/jpeg', w: c.width, h: c.height } : { blob: file, type: file.type, w: w, h: h }); }, 'image/jpeg', 0.82);
        }catch(e){ URL.revokeObjectURL(u); resolve({ blob: file, type: file.type }); }
      };
      img.onerror = function(){ URL.revokeObjectURL(u); resolve({ blob: file, type: file.type || 'image/heic' }); };   // a browser that can't read HEIC sends it as is
      img.src = u;
    });
  }
  async function upload(conv, items){
    var out = [], base = folder(conv) + '/' + me() + '/';
    for(var i = 0; i < items.length; i++){
      var s = items[i], r = await shrink(s.file);
      var ext = r.type === 'image/jpeg' ? 'jpg' : (String(s.file.name || '').split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
      var path = base + uuid() + '.' + ext;
      var res = await HubDB.client.storage.from(BUCKET).upload(path, r.blob, { contentType: r.type, upsert: false, cacheControl: '3600' });
      if(res.error) throw new Error(res.error.message || 'upload failed');
      var a = { path: path, type: r.type, name: String(s.file.name || '').slice(0, 120), size: r.blob.size };
      if(r.w){ a.w = r.w; a.h = r.h; }
      out.push(a);
      urlCache[path] = { url: s.url, until: Date.now() + 36e5, local: true };   // show the copy already on this device
    }
    return out;
  }

  // ---------- showing ----------
  // Signed links for every file on screen, fetched together and reused for most of their hour.
  function signed(paths){
    var now = Date.now(), need = paths.filter(function(p){ var c = urlCache[p]; return !c || c.until < now + 6e5; });
    if(!need.length) return Promise.resolve();
    need.forEach(function(p){ wanted[p] = 1; });
    if(inflight) return inflight.then(function(){ return signed(paths); });
    var batch = Object.keys(wanted); wanted = {};
    inflight = HubDB.client.storage.from(BUCKET).createSignedUrls(batch, 3600).then(function(res){
      ((res && res.data) || []).forEach(function(d){ if(d && d.signedUrl && d.path) urlCache[d.path] = { url: d.signedUrl, until: Date.now() + 36e5 }; });
    }, function(){}).then(function(){ inflight = null; });
    return inflight;
  }
  // The media part of a message (photos in a grid, videos with controls).
  function html(m){
    var list = (m && m.attachments) || []; if(!list.length) return '';
    var n = Math.min(list.length, 4);
    return '<div class="tc-media is-n' + n + (m.uploading ? ' is-uploading' : '') + '">' + list.map(function(a, i){
      var src = a.local || '', ratio = a.w && a.h ? ' style="aspect-ratio:' + a.w + '/' + a.h + '"' : '';
      if(isVideo(a.type)) return '<div class="tc-media-item is-video"' + (list.length === 1 ? ratio : '') + '><video ' + (src ? 'src="' + esc(src) + '"' : 'data-path="' + esc(a.path) + '"') + ' controls playsinline preload="metadata"></video></div>';
      return '<button type="button" class="tc-media-item" data-media-i="' + i + '"' + (list.length === 1 ? ratio : '') + ' aria-label="Open photo' + (a.name ? ' ' + esc(a.name) : '') + '"><img ' + (src ? 'src="' + esc(src) + '"' : 'data-path="' + esc(a.path) + '"') + ' alt="" loading="lazy" decoding="async"></button>';
    }).join('') + (m.uploading ? '<span class="tc-media-up">' + ic('refresh', 16) + 'Sending…</span>' : '') + '</div>';
  }
  // Fill in the links after the messages are drawn.
  function hydrate(box){
    var els = Array.prototype.slice.call(box.querySelectorAll('[data-path]')); if(!els.length) return;
    var paths = els.map(function(e){ return e.getAttribute('data-path'); });
    signed(paths).then(function(){
      els.forEach(function(e){ var c = urlCache[e.getAttribute('data-path')]; if(c && e.isConnected && !e.src){ e.src = c.url; } });
    });
  }

  // ---------- full-size viewer ----------
  var viewer = null;
  function openViewer(list, i){
    var photos = list.filter(function(a){ return !isVideo(a.type); }); if(!photos.length) return;
    var at = Math.max(0, photos.indexOf(list[i]));
    if(!viewer){
      viewer = document.createElement('div'); viewer.className = 'tc-viewer'; viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true'); viewer.setAttribute('aria-label', 'Photo');
      viewer.innerHTML = '<img alt=""><button type="button" class="tc-viewer-x" aria-label="Close">' + ic('x', 26) + '</button><button type="button" class="tc-viewer-prev" aria-label="Previous photo">' + ic('chevron-left', 28) + '</button><button type="button" class="tc-viewer-next" aria-label="Next photo">' + ic('chevron-right', 28) + '</button><a class="tc-viewer-dl" target="_blank" rel="noopener" aria-label="Open the original">' + ic('document', 22) + '</a>';
      document.body.appendChild(viewer);
      viewer.addEventListener('click', function(e){ if(e.target === viewer) close(); });
      viewer.querySelector('.tc-viewer-x').onclick = close;
      document.addEventListener('keydown', function(e){ if(!viewer.classList.contains('is-open')) return; if(e.key === 'Escape') close(); if(e.key === 'ArrowLeft') step(-1); if(e.key === 'ArrowRight') step(1); });
    }
    var show = function(){
      var a = photos[at], img = viewer.querySelector('img'), dl = viewer.querySelector('.tc-viewer-dl');
      img.removeAttribute('src');
      var set = function(){ var c = urlCache[a.path]; var u = a.local || (c && c.url) || ''; img.src = u; dl.href = u; };
      if(a.local || urlCache[a.path]) set(); else signed([a.path]).then(set);
      viewer.querySelector('.tc-viewer-prev').hidden = viewer.querySelector('.tc-viewer-next').hidden = photos.length < 2;
    };
    var step = function(d){ at = (at + d + photos.length) % photos.length; show(); };
    viewer.querySelector('.tc-viewer-prev').onclick = function(){ step(-1); };
    viewer.querySelector('.tc-viewer-next').onclick = function(){ step(1); };
    show(); viewer.classList.add('is-open'); document.body.classList.add('sa-dialog-open');
    viewer.querySelector('.tc-viewer-x').focus();
    function close(){ viewer.classList.remove('is-open'); if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); }
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('.tc-media-item[data-media-i]'); if(!b) return;
    var row = b.closest('[data-msgid]'), id = row && row.getAttribute('data-msgid');
    var msgs = ((window.tcMessages || {})[window.tcCurrentChannel] || []), m = msgs.filter(function(x){ return String(x.id) === String(id); })[0];
    if(m) openViewer(m.attachments || [], Number(b.getAttribute('data-media-i')));
  });

  window.hqChatMedia = {
    ensureUi: ensureUi,
    // For the React page (src/chat), which draws the tray, the photos and the viewer itself.
    staged: function(){ return staged; }, add: add, remove: remove, signed: signed, isVideo: isVideo,
    url: function(a){ var c = a && urlCache[a.path]; return (a && a.local) || (c && c.url) || ''; },
    html: html, hydrate: hydrate, upload: upload,
    count: function(){ return staged.length; },
    // Hand over what's in the tray for sending (and empty it); put it back if sending fails.
    take: function(){ var t = staged; staged = []; paintTray(); return t; },
    restore: function(items){ staged = items.concat(staged).slice(0, MAX_FILES); paintTray(); notifyInput(); },
    preview: function(items){ return items.map(function(s){ return { local: s.url, type: s.type, name: s.file.name }; }); },
    label: function(m){ var l = (m && m.attachments) || []; if(!l.length) return ''; var v = l.filter(function(a){ return isVideo(a.type); }).length; return v === l.length ? (v > 1 ? v + ' videos' : 'Video') : (l.length > 1 ? l.length + ' photos' : 'Photo'); }
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureUi); else ensureUi();
  setTimeout(ensureUi, 1500);
})();
