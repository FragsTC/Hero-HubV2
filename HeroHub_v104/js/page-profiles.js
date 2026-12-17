// Hero HQ Team Directory: profile photos. Managers upload a photo in the profile editor; it is resized in the
// browser (max 512 px, JPEG) and stored in the private hub-profile-photos bucket. The profile keeps the file path;
// pages show it through a short-lived signed link.
(function(){
  'use strict';
  var BUCKET = 'hub-profile-photos', cache = {};
  function $(id){ return document.getElementById(id); }
  function initials(n){ return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function(x){ return x[0] || ''; }).join('').toUpperCase() || '?'; }
  async function signed(path){
    if(!path) return '';
    var c = cache[path]; if(c && c.exp > Date.now()) return c.url;
    var url = await HubDB.fileUrl(BUCKET, path);
    if(url) cache[path] = { url: url, exp: Date.now() + 50 * 60 * 1000 };
    return url;
  }
  function shrink(file){
    return new Promise(function(res, rej){
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function(){
        var s = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - s) / 2, sy = (img.naturalHeight - s) / 2, out = Math.min(512, s);
        var c = document.createElement('canvas'); c.width = c.height = out;
        c.getContext('2d').drawImage(img, sx, sy, s, s, 0, 0, out, out);
        URL.revokeObjectURL(u);
        c.toBlob(function(b){ b ? res(b) : rej(new Error('Could not read that photo.')); }, 'image/jpeg', .86);
      };
      img.onerror = function(){ URL.revokeObjectURL(u); rej(new Error('That file isn’t a photo this browser can open. Try a JPG or PNG.')); };
      img.src = u;
    });
  }
  // Shrinks a picked photo and uploads it. Resolves { path, url } (url: a local preview). Throws with a plain message.
  async function upload(f, idOrName){
    if(!/^image\//.test(f.type || '') && !/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)) throw new Error('Please choose a photo.');
    var blob = await shrink(f);
    var base = String(idOrName || 'profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'profile';
    var me = window.authUser || {}, mgr = /^(admin|manager)$/i.test(me.role || '');
    var path = mgr ? 'profiles/' + base + '-' + Date.now() + '.jpg' : 'profiles/self-' + me.uid + '-' + Date.now() + '.jpg';
    await HubDB.upload(BUCKET, path, new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
    return { path: path, url: URL.createObjectURL(blob) };
  }
  window.hqProfilePhoto = { url: signed, upload: upload };
  window.empProfilePhotoPreview = async function(path, name, localUrl){
    var box = $('emp-profile-photo-preview'), rm = $('emp-profile-photo-remove'); if(!box) return;
    if(rm) rm.hidden = !path;
    var st = $('emp-profile-photo-status'); if(st && !localUrl) st.textContent = 'JPG or PNG. Square photos look best.';
    var nm = name || (($('emp-profile-name') || {}).value || '');
    box.innerHTML = '<span>' + hhEsc(initials(nm)) + '</span>';
    var url = localUrl || (path ? await signed(path) : '');
    if(url) box.innerHTML = '<img alt="" src="' + hhEsc(url) + '">';
  };
  window.empProfilePhotoPick = async function(input){
    var f = input.files && input.files[0]; input.value = ''; if(!f) return;
    var st = $('emp-profile-photo-status');
    if(!/^image\//.test(f.type || '') && !/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)){ alert('Please choose a photo.'); return; }
    try{
      if(st) st.textContent = 'Uploading…';
      var up = await upload(f, ($('emp-profile-id') || {}).value || ($('emp-profile-name') || {}).value);
      $('emp-profile-photo').value = up.path;
      await window.empProfilePhotoPreview(up.path, null, up.url);
      if(st) st.textContent = 'Photo ready — tap Save profile to keep it.';
    }catch(e){ if(st) st.textContent = 'JPG or PNG. Square photos look best.'; alert('Couldn’t upload the photo: ' + e.message); }
  };
  window.empProfilePhotoRemove = function(){
    $('emp-profile-photo').value = '';
    window.empProfilePhotoPreview('', null);
    var st = $('emp-profile-photo-status'); if(st) st.textContent = 'Photo removed — tap Save profile to confirm.';
  };
  // ---- Editing your own profile ----
  function mgr(){ return /^(admin|manager)$/i.test((window.authUser || {}).role || ''); }
  window.empProfileIsMine = function(id){
    var u = window.authUser || {}; if(!u.uid || !id) return false;
    if(id === 'login-' + u.uid) return true;
    var x = (window.empProfileData || []).filter(function(r){ return r.id === id; })[0];
    return !!(x && (x.staffId === u.uid || x.userId === u.uid));
  };
  var LOCKED = ['emp-profile-name', 'emp-profile-role', 'emp-profile-hire', 'emp-profile-truck', 'emp-profile-notes'];
  window.empProfileSelfMode = function(on){
    var card = $('emp-profile-editor'); if(card) card.classList.toggle('is-self', !!on);
    LOCKED.forEach(function(id){ var el = $(id); if(el){ el.disabled = !!on; el.title = on ? 'Set by a manager' : ''; } });
    document.querySelectorAll('#emp-profile-skills input').forEach(function(c){ c.disabled = !!on; });
    var n = $('emp-ed-self-note'); if(n) n.hidden = !on;
    var t = $('emp-profile-editor-title'); if(t) t.textContent = on ? 'My profile' : 'Employee profile';
  };
  window.empProfileEditMine = function(){
    var u = window.authUser || {}; if(!u.uid) return;
    var rows = window.empProfileData || (window.empProfileData = []);
    var mine = rows.filter(function(x){ return x.staffId === u.uid || x.userId === u.uid || x.id === 'login-' + u.uid; })[0]
      || rows.filter(function(x){ return String(x.name || '').trim().toLowerCase() === String(u.username || '').trim().toLowerCase(); })[0];
    if(!mine){ mine = { id: 'login-' + u.uid, name: u.username || '', staffId: u.uid, fromLogin: true }; rows.push(mine); }
    window.empProfileEdit(mine.id);
  };
  var edit = window.empProfileEdit;
  window.empProfileEdit = function(id){
    edit.apply(this, arguments);
    window.empProfileSelfMode(!mgr() && window.empProfileIsMine(id));
  };

  // Directory rows: swap initials for the photo once its link is ready.
  window.empProfileLoadPhotos = function(root){
    (root || document).querySelectorAll('.m-avatar[data-photo]').forEach(function(el){
      var path = el.getAttribute('data-photo');
      signed(path).then(function(url){ if(url && el.isConnected){ el.innerHTML = '<img alt="" loading="lazy" decoding="async" src="' + hhEsc(url) + '">'; el.classList.add('is-photo'); } });
    });
  };
})();
