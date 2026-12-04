// Extracted from original index.html inline script content inside an external script tag.

// ══════════════════════════════════════════
// Initialize theme from hh-theme storage key.  Default to light mode
// instead of dark so that the hub loads in a light state on first visit.
(function(){
  var saved;
  try{saved=localStorage.getItem('hh-theme');}catch(e){saved=null;}
  // If no saved value, start in light mode to avoid dark backgrounds by default.
  if(!saved) saved='light';
  document.documentElement.setAttribute('data-theme', saved);
})();

// ══════════════════════════════════════════
// (The old header weather lookup lived here; its screen elements are gone. The dashboard's Weather widget loads weather.)

// ══════════════════════════════════════════
var lbPeriod='week';
var lbSort='overall';
function lbSortBy(c){lbSort=c;lbRender();}
// Scored categories. Old 'jobs' rows stay in the database but no longer count.
var CATEGORIES={jobs:{label:'jobs (not scored)'},revenue:{label:'revenue'},star5:{label:'5★ reviews'},'5star':{label:'5★ reviews'},upsells:{label:'upsells'}};

function lbCanManage(){var r=String((window.authUser&&authUser.role)||'').toLowerCase();return r==='admin'||r==='manager';}
function lbEscape(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function lbMoney(v){var n=Number(v)||0;return '$'+n.toLocaleString();}
function lbEntryLabel(e){var cat=CATEGORIES[e.category]||{label:e.category||'entry'};if(e.category==='revenue')return lbMoney(e.value)+' revenue';return Number(e.value||0).toLocaleString()+' '+cat.label;}
function lbAttrArg(v){return JSON.stringify(String(v==null?'':v)).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
async function lbDeleteEntry(id, label){
  if(!lbCanManage()){alert('Only admins and managers can remove leaderboard entries.');return;}
  if(!id)return;
  var ok=await hqConfirm('Remove this leaderboard entry?\n\n'+(label||'This cannot be undone.'));
  if(!ok)return;
  try{
    await HubDB.remove('hub_leaderboard',id);
    if(typeof pwShowToast==='function')pwShowToast('✓ Leaderboard entry removed','green');
    lbRender();
  }catch(e){
    console.error('Leaderboard delete error:',e);
    alert('Could not remove this entry. Please check connection and try again.');
  }
}

function lbTab(period){
  lbPeriod=period;
  ['week','month','all'].forEach(function(t){
    var btn=document.getElementById('lb-tab-'+t+'-btn');
    if(btn)btn.classList.toggle('on',t===period);
  });
  lbRender();
}

// Only managers and admins log wins (the database rejects inserts from other staff). They pick who it's for.
function lbAddEntry(){
  if(!lbCanManage()){if(window.hhNotice)hhNotice('Only managers can log wins.');return;}
  var form=document.getElementById('lb-log-form');
  if(!form)return;
  // Jobs are no longer scored: the dialog offers 5★ reviews and revenue (upsells come from the Upsells page).
  var cat=document.getElementById('lb-cat');
  if(cat){Array.prototype.slice.call(cat.options).forEach(function(o){if(o.value==='jobs')o.remove();});if(!cat.value)cat.value='5star';}
  var v=document.getElementById('lb-value');if(v)v.placeholder='e.g. 2 reviews or $850';
  form.style.display=form.style.display==='none'?'block':'none';
  var sel=document.getElementById('lb-emp');
  if(sel&&window.HubDB){
    var me=(window.authUser&&authUser.uid)||'', myName=(window.authUser&&authUser.username)||'';
    var label=document.querySelector('label[for="lb-emp"]');
    if(label)label.textContent='On behalf of';
    sel.disabled=false;
    HubDB.staffDirectory().then(function(rows){
      var list=rows.filter(function(x){return x.active;});
      if(me&&!list.some(function(x){return x.user_id===me;}))list.unshift({user_id:me,display_name:myName});
      sel.innerHTML=list.map(function(x){return '<option value="'+lbEscape(x.user_id)+'">'+lbEscape(x.display_name)+(x.user_id===me?' (you)':'')+'</option>';}).join('');
      sel.value=me;
    }).catch(function(){});
  }
  var d=document.getElementById('lb-date');
  if(d&&!d.value)d.value=new Date().toISOString().split('T')[0];
}

async function lbSave(){
  if(!lbCanManage()){alert('Only managers can log wins.');return;}
  var empSel=document.getElementById('lb-emp');
  var staffId=empSel.value;
  var emp=empSel.selectedIndex>=0?String(empSel.options[empSel.selectedIndex].text||'').replace(/ \(you\)$/,''):'';
  var cat=document.getElementById('lb-cat').value;
  var val=parseFloat(document.getElementById('lb-value').value);
  var date=document.getElementById('lb-date').value||new Date().toISOString().split('T')[0];
  if(!staffId||['5star','revenue','upsells'].indexOf(cat)<0||isNaN(val)||val<=0){alert('Please fill in all fields.');return;}
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  try{await HubDB.put('hub_leaderboard',id,{id:id,staff_id:staffId,employee:emp,category:cat,value:val,date:date,ts:Date.now()});}
  catch(e){alert('Couldn\u2019t save the entry: '+e.message);return;}
  document.getElementById('lb-log-form').style.display='none';
  document.getElementById('lb-value').value='';
  lbRender();
  pwShowToast('Logged for '+emp,'green');
}

// Live: while the Leaderboard is open, new or removed entries show up without a reload.
var lbLiveStarted=false, lbLiveTimer=null;
function lbStartLive(){
  if(lbLiveStarted||!window.HubDB)return; lbLiveStarted=true;
  HubDB.subscribe('hub_leaderboard',function(){
    clearTimeout(lbLiveTimer);
    lbLiveTimer=setTimeout(function(){var s=document.getElementById('leaderboard');if(s&&s.classList.contains('active'))lbRender(true);},300);
  });
}
// The board itself is drawn by js/page-leaderboard.js (it replaces this). Points: 5★ review 5, upsell 3, every $100 1.
async function lbRender(){var b=document.getElementById('lb-board');if(b&&!b.innerHTML)b.innerHTML='<div class="lb-loading">Loading…</div>';}

// ══════════════════════════════════════════
var annLastSeen=parseInt(localStorage.getItem('wh-ann-last')||'0');
var annLiveStarted=false;
var annItems=[];
var annLoaded=false;
var annKnownUsers=[];
var annStopLive=null;

function annHtmlEscape(v){return String(v||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function annSetStatus(txt,ok){var el=document.getElementById('ann-sync-status');if(el){el.textContent=txt;el.style.color=ok?'var(--green)':'var(--red)';}}
function annCurrentUser(){return (authUser&&authUser.username)||localStorage.getItem('wh-chat-user')||'Team';}
function annUserKey(name){return String(name||'Team').replace(/[^A-Za-z0-9_-]/g,'_');}
function annIsAdmin(){var r=(window.authUser&&authUser.role)||'';return r==='admin'||r==='manager';}
function annIsViewing(){return !!(document.getElementById('announcements')&&document.getElementById('announcements').classList.contains('active'));}
function annNow(){return Date.now();}
function annIsExpired(ann){return ann.expiresTs&&ann.expiresTs<annNow();}
function annVisibleItems(){return annItems.filter(function(a){return annIsAdmin()||!annIsExpired(a);});}
function annReadMap(ann){return ann.reads||{};}
function annAckMap(ann){return ann.acks||{};}
function annReadNames(ann){return Object.keys(annReadMap(ann)).map(function(k){return annReadMap(ann)[k].name||k;});}
function annAckNames(ann){return Object.keys(annAckMap(ann)).map(function(k){return annAckMap(ann)[k].name||k;});}
function annExpectedUsers(){
  var names=annKnownUsers.slice();
  if(authUser&&authUser.username&&names.indexOf(authUser.username)<0)names.push(authUser.username);
  return names;
}
function annReceiptHtml(ann){
  if(!annIsAdmin())return '';
  // Whoever posted it has obviously seen it, so they aren't listed as unread.
  var poster=String(ann.author||ann.createdBy||'').toLowerCase();
  var readNames=annReadNames(ann), ackNames=annAckNames(ann), expected=annExpectedUsers().filter(function(n){return String(n).toLowerCase()!==poster;});
  readNames=readNames.filter(function(n){return String(n).toLowerCase()!==poster;}); ackNames=ackNames.filter(function(n){return String(n).toLowerCase()!==poster;});
  var unread=expected.filter(function(n){return readNames.indexOf(n)<0;});
  var unacked=ann.requireAck?expected.filter(function(n){return ackNames.indexOf(n)<0;}):[];
  return '<details class="ann-receipts">'
    +'<summary>Read receipts: '+readNames.length+'/'+expected.length+(ann.requireAck?' · Acknowledged: '+ackNames.length+'/'+expected.length:'')+'</summary>'
    +'<div><strong>Read:</strong> '+(readNames.length?annHtmlEscape(readNames.join(', ')):'None yet')+'<br>'
    +'<strong>Unread:</strong> '+(unread.length?annHtmlEscape(unread.join(', ')):'None')
    +(ann.requireAck?'<br><strong>Not acknowledged:</strong> '+(unacked.length?annHtmlEscape(unacked.join(', ')):'None'):'')
    +'</div></details>';
}
function annMetaBadges(ann){
  var pr=ann.priority||'normal';
  var pieces=['<span class="pill '+(pr==='urgent'?'pill-red':pr==='important'?'pill-amber':'')+'">'+annHtmlEscape(pr)+'</span>'];
  if(ann.pinned)pieces.push('<span class="pill pill-violet">Pinned</span>');
  if(ann.requireAck)pieces.push('<span class="pill pill-amber">Ack required</span>');
  if(ann.expiresTs)pieces.push('<span class="pill '+(annIsExpired(ann)?'pill-red':'')+'">'+(annIsExpired(ann)?'Expired ':'Expires ')+new Date(ann.expiresTs).toLocaleDateString()+'</span>');
  return pieces.join(' ');
}

// Announcements and who has read them come from Supabase, and reload live when either changes.
async function annLoadData(){
  var data=await HubDB.getMap('hub_announcements',{limit:100});
  var rx=await HubDB.client.from('hub_announcement_receipts').select('announcement_id, user_name, read_at, acked_at');
  if(rx.error)throw rx.error;
  (rx.data||[]).forEach(function(r){
    var ann=data[r.announcement_id]; if(!ann)return;
    var key=annUserKey(r.user_name);
    ann.reads=ann.reads||{}; ann.acks=ann.acks||{};
    if(r.read_at)ann.reads[key]={name:r.user_name,ts:Date.parse(r.read_at)};
    if(r.acked_at)ann.acks[key]={name:r.user_name,ts:Date.parse(r.acked_at)};
  });
  {try{annKnownUsers=(await HubDB.staff()).filter(function(x){return x.active;}).map(function(x){return x.display_name;});}catch(e){}}
  var previousLatest=annItems.length?annItems[0].ts:0;
  annItems=Object.values(data).map(function(a){a.reads=a.reads||{};a.acks=a.acks||{};return a;}).sort(function(a,b){
    if(!!b.pinned!==!!a.pinned)return b.pinned?1:-1;
    return (b.ts||0)-(a.ts||0);
  });
  annLoaded=true;
  annRender();
  annUpdateBadge();
  // Keep the dashboard's Urgent and Acknowledgments counts live too.
  if(typeof window.employeeDashboardLoad==='function'){try{window.employeeDashboardLoad();}catch(e){}}
  annSetStatus('Live announcement sync active',true);
  if(previousLatest&&annItems.length&&annItems[0].ts>previousLatest&&!annIsViewing())annNotifyLocal(annItems[0]);
}

function annEnsureLive(){
  if(annLiveStarted||!window.authUser)return;
  annLiveStarted=true;
  annSetStatus('Connecting to live announcements...',false);
  var timer=null;
  var reload=function(){if(annItems.length&&window.hhMarkLive)hhMarkLive('ann-feed');clearTimeout(timer);timer=setTimeout(function(){annLoadData().then(function(){annLoaded=true;},function(e){annLoaded=true;annSetStatus('Announcement sync disconnected',false);var f=document.getElementById('ann-feed');if(f&&!annItems.length)f.innerHTML='<div class="empty-state m-error-text">Announcement sync disconnected.</div>';});},250);};
  var stopA=HubDB.subscribe('hub_announcements',reload);
  var stopR=HubDB.subscribe('hub_announcement_receipts',reload);
  annStopLive=function(){stopA();stopR();};
  reload();
}

function annRender(){
  var feed=document.getElementById('ann-feed');
  var postForm=document.getElementById('ann-post-form');
  if(postForm)postForm.style.display=annIsAdmin()?'block':'none';
  if(!feed)return;
  var items=annVisibleItems();
  if(!items.length){
    // Until the first load is in, a signed-in person sees shimmering rows instead of "No active announcements".
    if(!annLoaded&&window.authUser&&window.hhSkeleton){if(!feed.querySelector('.m-skel-list'))hhSkeleton(feed,5);return;}
    feed.innerHTML='<div class="empty-state">No active announcements.</div>';return;}
  // List and reading pane, after the MaterialM email app.
  if(!items.some(function(a){return a.id===window.annSelectedId;}))window.annSelectedId=items[0].id;
  var sel=items.filter(function(a){return a.id===window.annSelectedId;})[0];
  var fmtDate=function(ts){return new Date(ts||Date.now()).toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});};
  var key=annUserKey(annCurrentUser());
  var list=items.map(function(ann){
    var isNew=(ann.ts||0)>annLastSeen;
    return '<li data-key="'+annHtmlEscape(ann.id)+'"><button type="button" class="ann-item is-'+annHtmlEscape(ann.priority||'normal')+(ann.id===sel.id?' is-active':'')+(isNew?' is-new':'')+'" onclick="window.annSelectedId=\''+annHtmlEscape(ann.id)+'\';annRender();if(window.innerWidth<900){var p=document.querySelector(\'.ann-pane\');if(p)p.scrollIntoView({behavior:\'smooth\'});}">'
      +'<span class="ann-item-top"><strong>'+annHtmlEscape(ann.author||'Team')+'</strong>'+annMetaBadges(ann)+'</span>'
      +'<span class="ann-item-title">'+annHtmlEscape(ann.title)+'</span>'
      +'<span class="ann-item-meta">'+(ann.pinned?(window.hhIcon?window.hhIcon('pin',14):'')+' ':'')+(isNew?'<b>New</b> · ':'')+fmtDate(ann.ts)+'</span></button></li>';
  }).join('');
  var hasAck=!!(sel.acks&&sel.acks[key]);
  var pane='<article class="ann-pane">'
    +'<div class="ann-pane-head"><span class="m-avatar is-lg">'+annHtmlEscape(String(sel.author||'T').slice(0,2).toUpperCase())+'</span><div><strong>'+annHtmlEscape(sel.author||'Team')+'</strong><span>'+fmtDate(sel.ts)+'</span></div><div class="ann-badges">'+annMetaBadges(sel)+'</div></div>'
    +'<h3>'+annHtmlEscape(sel.title)+'</h3>'
    +'<div class="ann-body">'+annHtmlEscape(sel.body)+'</div>'
    +(sel.requireAck&&!hasAck?'<button onclick="annAcknowledge(\''+annHtmlEscape(sel.id)+'\')" class="btn-primary ann-ack">I have read this</button>':(sel.requireAck?'<div class="ann-acked">✓ Acknowledged</div>':''))
    +annReceiptHtml(sel)
    +(annIsAdmin()?'<div class="ann-admin"><button class="btn-ghost" onclick="annTogglePin(\''+annHtmlEscape(sel.id)+'\')">'+(sel.pinned?'Unpin':'Pin to top')+'</button><button class="btn-ghost is-danger" onclick="annDelete(\''+annHtmlEscape(sel.id)+'\')">Delete</button></div>':'')
    +'</article>';
  feed.innerHTML='<div class="card ann-mail"><div class="ann-list-col"><div class="m-card-title">Announcements <span class="m-muted">('+items.length+')</span></div><ul class="ann-list">'+list+'</ul></div>'+pane+'</div>';
}

function annSaveReceipt(id,fields){
  var u=window.authUser; if(!u||!u.uid)return Promise.resolve();
  var row=Object.assign({announcement_id:id,user_id:u.uid,user_name:u.username},fields);
  return HubDB.client.from('hub_announcement_receipts').upsert(row,{onConflict:'announcement_id,user_id'}).then(function(res){if(res.error)throw res.error;});
}

function annMarkVisibleRead(){
  if(!annIsViewing()||!annItems.length)return;
  var key=annUserKey(annCurrentUser()), now=new Date().toISOString();
  annVisibleItems().forEach(function(ann){
    if(!ann.id||(ann.reads&&ann.reads[key]))return;
    annSaveReceipt(ann.id,{read_at:now}).catch(function(){});
  });
}

function annUpdateBadge(){
  var unread=annVisibleItems().filter(function(a){return (a.ts||0)>annLastSeen;}).length;
  var badge=document.getElementById('home-ann-badge');
  if(badge){if(unread>0){badge.textContent=unread>9?'!':unread;badge.style.display='flex';}else badge.style.display='none';}
}

async function annLoad(){
  annEnsureLive();
  annRender();
  setTimeout(annMarkVisibleRead,400);
  if(annVisibleItems().length){annLastSeen=annVisibleItems()[0].ts||Date.now();localStorage.setItem('wh-ann-last',annLastSeen);annUpdateBadge();}
}

async function annPost(){
  var title=document.getElementById('ann-title').value.trim();
  var body=document.getElementById('ann-body').value.trim();
  var priority=document.getElementById('ann-priority').value;
  var pinned=!!document.getElementById('ann-pinned').checked;
  var requireAck=!!document.getElementById('ann-ack-required').checked;
  var expiresVal=document.getElementById('ann-expires').value;
  if(!title||!body){alert('Please fill in title and message.');return;}
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  var expiresTs=expiresVal?new Date(expiresVal+'T23:59:59').getTime():null;
  var ann={id:id,title:title,body:body,priority:priority,pinned:pinned,requireAck:requireAck,expiresTs:expiresTs,author:annCurrentUser(),target:'all',ts:Date.now()};
  try{
    await HubDB.put('hub_announcements',id,ann);
    document.getElementById('ann-title').value='';
    document.getElementById('ann-body').value='';
    document.getElementById('ann-expires').value='';
    document.getElementById('ann-pinned').checked=false;
    document.getElementById('ann-ack-required').checked=false;
    annLoadData().catch(function(){});
    if(window.pwShowToast)pwShowToast('✓ Announcement posted','green');
  }catch(e){alert('Could not post announcement: '+e.message);}
}

async function annAcknowledge(id){
  var now=new Date().toISOString();
  try{
    await annSaveReceipt(id,{read_at:now,acked_at:now});
    annLoadData().catch(function(){});
    if(window.pwShowToast)pwShowToast('✓ Acknowledged','green');
  }catch(e){alert('Could not acknowledge: '+e.message);}
}

async function annTogglePin(id){
  var ann=annItems.find(function(a){return a.id===id;}); if(!ann)return;
  try{var rec=Object.assign({},ann);delete rec.reads;delete rec.acks;rec.pinned=!ann.pinned;await HubDB.patch('hub_announcements',id,rec);await annLoadData();}catch(e){alert('Could not update pin: '+e.message);}
}

async function annDelete(id){
  if(!await hqConfirm('Delete this announcement? Everyone stops seeing it. This can\u2019t be undone.'))return;
  try{
    await HubDB.remove('hub_announcements',id);
    await annLoadData();
  }catch(e){alert('Could not delete: '+e.message);}
}

function annNotifyLocal(ann){
  try{
    if(window.pwShowToast)pwShowToast('📣 '+(ann.title||'New announcement'),'blue');
    if('Notification' in window&&Notification.permission==='granted'){
      new Notification('Window Hero Announcement',{body:(ann.title||'New announcement')+'\n'+(ann.body||''),tag:'wh-announcement-'+ann.id});
    }
  }catch(e){}
}

async function annEnableNotifications(){
  if(!('Notification' in window)){alert('This browser does not support notifications. On iPhone, install the app to the Home Screen first.');return;}
  try{
    var perm=await Notification.requestPermission();
    if(perm==='granted'){
      if(window.pwShowToast)pwShowToast('✓ Notifications enabled','green');
      else alert('Notifications enabled.');
    }else{
      alert('Notifications were not enabled. On iPhone, add this site to your Home Screen and open it from there.');
    }
  }catch(e){alert('Notifications could not be enabled. On iPhone, add this site to your Home Screen and open it from there.');}
}

setInterval(function(){annEnsureLive();annUpdateBadge(); if(annIsViewing())annMarkVisibleRead();},30000);

