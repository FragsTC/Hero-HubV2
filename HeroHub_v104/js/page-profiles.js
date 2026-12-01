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
  window.hhProfilePhotoUrl = signed;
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
      var blob = await shrink(f);
      var base = (($('emp-profile-id') || {}).value || ($('emp-profile-name') || {}).value || 'profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'profile';
      var path = 'profiles/' + base + '-' + Date.now() + '.jpg';
      await HubDB.upload(BUCKET, path, new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
      $('emp-profile-photo').value = path;
      await window.empProfilePhotoPreview(path, null, URL.createObjectURL(blob));
      if(st) st.textContent = 'Photo ready — tap Save profile to keep it.';
    }catch(e){ if(st) st.textContent = 'JPG or PNG. Square photos look best.'; alert('Couldn’t upload the photo: ' + e.message); }
  };
  window.empProfilePhotoRemove = function(){
    $('emp-profile-photo').value = '';
    window.empProfilePhotoPreview('', null);
    var st = $('emp-profile-photo-status'); if(st) st.textContent = 'Photo removed — tap Save profile to confirm.';
  };
  // Directory rows: swap initials for the photo once its link is ready.
  window.empProfileLoadPhotos = function(root){
    (root || document).querySelectorAll('.m-avatar[data-photo]').forEach(function(el){
      var path = el.getAttribute('data-photo');
      signed(path).then(function(url){ if(url && el.isConnected){ el.innerHTML = '<img alt="" src="' + hhEsc(url) + '">'; el.classList.add('is-photo'); } });
    });
  };
})();
