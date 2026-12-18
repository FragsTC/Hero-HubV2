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

// ── Points (one rule for the Leaderboard, Home, Tech of the Month, the Points guide and the shop TV) ──
// The database works the totals out: hub_points(p_from, p_to) (migration 20261210010000_hub_points.sql). These are
// here, not in the lazily loaded js/page-leaderboard.js, so Home and other pages can use them before anyone opens it.
// window.hqPointKinds: the ways to score, in order: [key, label, points, colour variable].
window.hqPointKinds=[['upsell','Approved upsell',3,'--m-success'],['dollar','Every $100 of upsell work',1,'--m-success'],['star5','Five-star review',5,'--m-warning'],
  ['asked','Asked for by name',5,'--m-info'],['clean','No touch-ups all week',5,'--m-text-3'],['photo','Photo or video used',3,'--m-on-tint-primary'],['compliment','Customer compliment',2,'--m-secondary']];
// What a manager can log with Log a win (the rest are worked out from upsells and callbacks).
var LB_WIN_KINDS=['star5','asked','photo','compliment'];
// Periods follow the shop's clock (America/New_York): weeks run Monday 00:00 to Sunday 23:59, months from the 1st.
var HQ_TZ='America/New_York';
function hqEtParts(ms){
  var f=new Intl.DateTimeFormat('en-US',{timeZone:HQ_TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));
  var g=function(t){var x=f.filter(function(p){return p.type===t;})[0];return x?+x.value:0;};
  return {y:g('year'),m:g('month'),d:g('day'),h:g('hour')%24,mi:g('minute'),s:g('second')};
}
// The UTC instant of 00:00 New York time on y-m-d (month 1-12; days and months may overflow, as with Date.UTC).
function hqEtMidnight(y,m,d){
  var off=function(ms){var p=hqEtParts(ms);return Date.UTC(p.y,p.m-1,p.d,p.h,p.mi,p.s)-Math.floor(ms/1000)*1000;};
  var guess=Date.UTC(y,m-1,d),t=guess-off(guess);return guess-off(t);
}
// hqEtToday(): { y, m (1-12), d } for today in New York.
window.hqEtToday=function(){var p=hqEtParts(Date.now());return {y:p.y,m:p.m,d:p.d};};
// hqPointRange('week'|'month'|'all', back): { from: Date, to: Date } for this period, or back periods before it.
window.hqPointRange=function(period,back){
  back=back||0;var p=hqEtParts(Date.now());
  if(period==='week'){var dow=new Date(Date.UTC(p.y,p.m-1,p.d)).getUTCDay(),mon=p.d-(dow+6)%7-7*back;return {from:new Date(hqEtMidnight(p.y,p.m,mon)),to:new Date(hqEtMidnight(p.y,p.m,mon+7))};}
  if(period==='month')return {from:new Date(hqEtMidnight(p.y,p.m-back,1)),to:new Date(hqEtMidnight(p.y,p.m-back+1,1))};
  return {from:new Date(Date.UTC(2020,0,1)),to:new Date(Date.now()+864e5)};
};
// hqPoints(from, to) -> [{ staff_id, name, upsells, dollar_pts, reviews, asked, photos, compliments, clean_weeks, total }]:
// counts per kind (dollar_pts is already points), total in points, best first. Nobody at 0. No dollar amounts.
window.hqPoints=async function(from,to){
  if(!window.HubDB||!HubDB.client)throw new Error('Not connected');
  var iso=function(d){return new Date(d).toISOString();};
  var res=await HubDB.client.rpc('hub_points',{p_from:iso(from),p_to:iso(to)});
  if(res.error)throw res.error;
  var N=function(v){return Number(v)||0;};
  return (res.data||[]).map(function(r){
    return {staff_id:String(r.staff_id||'').toLowerCase(),name:r.name||'Unknown',upsells:N(r.upsells),dollar_pts:N(r.dollar_pts),reviews:N(r.reviews),asked:N(r.asked),
      photos:N(r.photos),compliments:N(r.compliments),clean_weeks:N(r.clean_weeks),total:N(r.total)};
  }).filter(function(r){return r.total>0;}).sort(function(a,b){return b.total-a.total||String(a.name).localeCompare(String(b.name));});
};
function hqPointKind(k){return (window.hqPointKinds.filter(function(x){return x[0]===k;})[0])||null;}

// Ledger labels for Manage entries. Old 'jobs', 'upsells' and 'revenue' rows stay in the database; jobs don't count.
var CATEGORIES={jobs:{label:'jobs (not scored)'},revenue:{label:'revenue'},star5:{label:'Five-star review'},'5star':{label:'Five-star review'},upsells:{label:'upsells'},
  asked:{label:'Asked for by name'},photo:{label:'Photo or video used'},compliment:{label:'Customer compliment'}};

// A YYYY-MM-DD day as people say it: "Today", "Yesterday", "Wed, Dec 9" (with the year when it isn't this year).
// Used for wins and shout outs, which store the day as an ISO key.
window.hqDayLabel=function(k){
  k=String(k||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(k))return k;
  var n=new Date(),key=function(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  var y=new Date(n.getFullYear(),n.getMonth(),n.getDate()-1);
  if(k===key(n))return 'Today';if(k===key(y))return 'Yesterday';
  var d=new Date(k+'T12:00:00'),o={weekday:'short',month:'short',day:'numeric'};if(d.getFullYear()!==n.getFullYear())o.year='numeric';
  return d.toLocaleDateString('en-US',o);
};
function lbCanManage(){var r=String((window.authUser&&authUser.role)||'').toLowerCase();return r==='admin'||r==='manager';}
function lbEscape(v){return window.hhEsc?hhEsc(v):String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function lbMoney(v){var n=Number(v)||0;return '$'+n.toLocaleString();}
function lbEntryLabel(e){
  var cat=CATEGORIES[e.category]||{label:e.category||'entry'},n=Number(e.value||0);
  if(e.category==='revenue')return lbMoney(e.value)+' revenue';
  if(e.category==='jobs'||e.category==='upsells')return n.toLocaleString()+' '+cat.label;
  return (n===1?'':n.toLocaleString()+' × ')+cat.label;
}
function lbAttrArg(v){return JSON.stringify(String(v==null?'':v)).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function lbSnack(msg,opts){if(window.hhSnack)return hhSnack(msg,opts||{});if(typeof pwShowToast==='function')pwShowToast(msg,(opts&&opts.kind)==='error'?'red':'green');}
async function lbDeleteEntry(id, label){
  if(!lbCanManage()){lbSnack('Only managers can remove wins.',{kind:'error'});return;}
  if(!id)return;
  var ok=await hqConfirm('Remove this leaderboard entry?\n\n'+(label||'This cannot be undone.'));
  if(!ok)return;
  try{
    await HubDB.remove('hub_leaderboard',id);
    lbSnack('Entry removed');
    lbRender();
  }catch(e){
    console.error('Leaderboard delete error:',e);
    lbSnack('Couldn’t remove the entry. Check your signal, then try again.',{kind:'error'});
  }
}

function lbTab(period){lbPeriod=period;lbRender();}

// Log a win (managers and admins only; the database refuses anyone else). A person, what it was for and an optional
// note; each win counts once (value 1). Upsells aren't logged here: they count once a manager approves them.
function lbAddEntry(){
  if(!lbCanManage()){if(window.hhNotice)hhNotice('Only managers can log wins.');return;}
  if(!window.hhSheet||!window.HubDB)return;
  var me=String((window.authUser&&authUser.uid)||'');
  var body=document.createElement('div');body.className='lb-win';
  body.innerHTML='<p class="lb-up-note">Sold an upsell? Log it on the <button type="button" class="rq-link" data-lb-up>Upsells page</button>. Once a manager approves it, it counts here.</p>'
    +'<div class="field-row"><label class="field-label" for="lb-emp">Who</label><select class="field-input" id="lb-emp"><option value="">Pick a person</option></select></div>'
    +'<div class="field-row"><label class="field-label" for="lb-cat">What for</label><select class="field-input" id="lb-cat" aria-describedby="lb-win-pts">'
    +LB_WIN_KINDS.map(function(k){var x=hqPointKind(k);return '<option value="'+k+'">'+lbEscape(x[1])+'</option>';}).join('')+'</select>'
    +'<p class="lb-win-pts" id="lb-win-pts"></p></div>'
    +'<div class="field-row"><label class="field-label" for="lb-note">Note <span class="m-muted">(optional)</span></label><textarea class="field-input" id="lb-note" rows="2" maxlength="200" placeholder="Where the win came from"></textarea></div>';
  var emp=body.querySelector('#lb-emp'),cat=body.querySelector('#lb-cat'),pts=body.querySelector('#lb-win-pts');
  var worth=function(){var x=hqPointKind(cat.value);pts.textContent=x?'Worth '+x[2]+' points':'';};
  cat.onchange=worth;worth();
  HubDB.staffDirectory().then(function(rows){
    var list=rows.filter(function(x){return x.active!==false;}).sort(function(a,b){return String(a.display_name||'').localeCompare(String(b.display_name||''));});
    emp.innerHTML='<option value="">Pick a person</option>'+list.map(function(x){return '<option value="'+lbEscape(x.user_id)+'">'+lbEscape(x.display_name)+(x.user_id===me?' (you)':'')+'</option>';}).join('');
  }).catch(function(){lbSnack('Couldn\u2019t load the team list.',{kind:'error'});});
  // One win per sheet: a second click while saving (or after) does nothing.
  var saving=false,saved=false;
  async function save(){
    if(saving||saved)return false;
    var staffId=emp.value,kind=cat.value,note=body.querySelector('#lb-note').value.trim().slice(0,200);
    if(!staffId){lbSnack('Pick who the win is for.',{kind:'error'});emp.focus();return false;}
    if(LB_WIN_KINDS.indexOf(kind)<0)return false;
    var name=String(emp.options[emp.selectedIndex].text||'').replace(/ \(you\)$/,'');
    var id=Date.now()+'-'+Math.random().toString(36).slice(2);
    var row={staff_id:staffId,employee:name,category:kind,value:1,date:new Date().toLocaleDateString('en-CA',{timeZone:HQ_TZ}),ts:Date.now()};
    if(note)row.note=note;
    saving=true;
    try{await (HubDB.insert||HubDB.put).call(HubDB,'hub_leaderboard',id,row);}
    catch(e){saving=false;lbSnack('Couldn’t log the win. Check your signal, then try again.',{kind:'error'});return false;}
    saving=false;saved=true;
    lbRender(true);
    lbSnack('Win logged for '+name,{action:'Undo',onAction:async function(){
      try{await HubDB.remove('hub_leaderboard',id);lbSnack('Win removed');}
      catch(e){lbSnack('Couldn’t undo. Remove it under Manage entries.',{kind:'error'});}
      lbRender(true);
    }});
    return true;
  }
  var sh=hhSheet({title:'Log a win',body:body,actions:[{label:'Cancel',kind:'text'},{label:'Log win',kind:'filled',run:function(){return save();}}]});
  body.querySelector('[data-lb-up]').onclick=function(){sh.close();goTo('upsells');setTimeout(function(){if(window.hqUpsellLog)hqUpsellLog();},250);};
  setTimeout(function(){try{emp.focus({preventScroll:true});}catch(e){}},250);
}

// Live: while the Leaderboard is open, new or removed wins and upsell approvals show up without a reload.
var lbLiveStarted=false, lbLiveTimer=null;
function lbStartLive(){
  if(lbLiveStarted||!window.HubDB)return; lbLiveStarted=true;
  var again=function(){
    clearTimeout(lbLiveTimer);
    lbLiveTimer=setTimeout(function(){var s=document.getElementById('leaderboard');if(s&&s.classList.contains('active'))lbRender(true);},300);
  };
  HubDB.subscribe('hub_leaderboard',again);
  HubDB.subscribe('hub_upsells',again);
}
// The board itself is drawn by js/page-leaderboard.js (it replaces this), from hqPoints().
// While the React Leaderboard is on (src/points, html.hq-rpoints), a redraw is a 'read again' for it instead.
function lbReactOn(){if(window.hqPointsReact&&window.hqPointsReact()){document.dispatchEvent(new CustomEvent('hq:points-changed'));return true;}return false;}
async function lbRender(){if(lbReactOn())return;var b=document.getElementById('lb-board');if(b&&!b.innerHTML)b.innerHTML='<div class="lb-loading">Loading…</div>';}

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
    +'<summary>Read receipts: '+readNames.length+'/'+expected.length+(ann.requireAck?', Acknowledged: '+ackNames.length+'/'+expected.length:'')+'</summary>'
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
  // ack_version and nudged_at come with docs/migrations/20261218160000_announcement_ack_version_nudge.sql. Until that
  // is applied the read falls back to the older columns, and every confirmation counts as version 1.
  var rx=annRxCols?await HubDB.client.from('hub_announcement_receipts').select('announcement_id, user_name, read_at, acked_at, ack_version, nudged_at'):{error:{code:'42703'}};
  if(rx.error&&annMissingCol(rx.error)){annRxCols=false;rx=await HubDB.client.from('hub_announcement_receipts').select('announcement_id, user_name, read_at, acked_at');}
  if(rx.error)throw rx.error;
  (rx.data||[]).forEach(function(r){
    var ann=data[r.announcement_id]; if(!ann)return;
    var key=annUserKey(r.user_name);
    ann.reads=ann.reads||{}; ann.acks=ann.acks||{}; ann.nudges=ann.nudges||{};
    if(r.read_at)ann.reads[key]={name:r.user_name,ts:Date.parse(r.read_at)};
    if(r.acked_at)ann.acks[key]={name:r.user_name,ts:Date.parse(r.acked_at),v:+r.ack_version||1};
    if(r.nudged_at)ann.nudges[key]={name:r.user_name,ts:Date.parse(r.nudged_at)};
  });
  // Reactions (hub_announcement_reactions, one row per person per emoji). A read that fails (the table not there yet)
  // leaves the posts without reactions rather than failing the whole page.
  try{
    var rr=await HubDB.client.from('hub_announcement_reactions').select('announcement_id, emoji, user_id, user_name, created_at').order('created_at',{ascending:true});
    if(!rr.error)(rr.data||[]).forEach(function(r){
      var ann=data[r.announcement_id]; if(!ann)return;
      var by=ann.reactions=ann.reactions||{};
      (by[r.emoji]=by[r.emoji]||[]).push({uid:r.user_id,name:r.user_name||'Someone'});
    });
  }catch(e){}
  {try{var st=(await HubDB.staff()).filter(function(x){return x.active;});annKnownUsers=st.map(function(x){return x.display_name;});window.annStaff=st.map(function(x){return {name:x.display_name,role:x.role||'',title:x.title||x.job_title||''};});}catch(e){}}
  var previousLatest=annItems.length?annItems[0].ts:0;
  annItems=Object.values(data).map(function(a){a.reads=a.reads||{};a.acks=a.acks||{};a.reactions=a.reactions||{};return a;}).sort(function(a,b){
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
  var stopX=HubDB.subscribe('hub_announcement_reactions',reload);
  annStopLive=function(){stopA();stopR();stopX();};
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
      +'<span class="ann-item-meta">'+(ann.pinned?(window.hhIcon?window.hhIcon('pin',14):'')+' ':'')+(isNew?'<b>New</b>, ':'')+fmtDate(ann.ts)+'</span></button></li>';
  }).join('');
  var hasAck=annAckedNow(sel,key);
  var pane='<article class="ann-pane">'
    +'<div class="ann-pane-head"><span class="m-avatar is-lg">'+annHtmlEscape(String(sel.author||'T').slice(0,2).toUpperCase())+'</span><div><strong>'+annHtmlEscape(sel.author||'Team')+'</strong><span>'+fmtDate(sel.ts)+'</span></div><div class="ann-badges">'+annMetaBadges(sel)+'</div></div>'
    +'<h3>'+annHtmlEscape(sel.title)+'</h3>'
    +'<div class="ann-body">'+annHtmlEscape(sel.body)+'</div>'
    +(sel.requireAck&&!hasAck?'<button onclick="annAcknowledge(\''+annHtmlEscape(sel.id)+'\')" class="btn-primary ann-ack">Got it</button>':(sel.requireAck?'<div class="ann-acked">✓ Acknowledged</div>':''))
    +annReceiptHtml(sel)
    +(annIsAdmin()?'<div class="ann-admin"><button class="btn-ghost" onclick="annTogglePin(\''+annHtmlEscape(sel.id)+'\')">'+(sel.pinned?'Unpin':'Pin to top')+'</button><button class="btn-ghost is-danger" onclick="annDelete(\''+annHtmlEscape(sel.id)+'\')">Delete</button></div>':'')
    +'</article>';
  feed.innerHTML='<div class="card ann-mail"><div class="ann-list-col"><div class="m-card-title">Announcements <span class="m-muted">('+items.length+')</span></div><ul class="ann-list">'+list+'</ul></div>'+pane+'</div>';
}

// A column the database doesn't have yet (the ack_version migration not applied): Postgres 42703, PostgREST PGRST204.
var annRxCols=true;
function annMissingCol(e){return !!e&&(e.code==='42703'||e.code==='PGRST204'||/ack_version|nudged_at/.test(e.message||''));}
function annSaveReceipt(id,fields){
  var u=window.authUser; if(!u||!u.uid)return Promise.resolve();
  var row=Object.assign({announcement_id:id,user_id:u.uid,user_name:u.username},fields);
  if(!annRxCols)delete row.ack_version;
  return HubDB.client.from('hub_announcement_receipts').upsert(row,{onConflict:'announcement_id,user_id'}).then(function(res){
    if(res.error&&'ack_version' in row&&annMissingCol(res.error)){annRxCols=false;return annSaveReceipt(id,fields);}
    if(res.error)throw res.error;
  });
}
// The version a confirmation has to match: it goes up when a manager edits a post and asks everyone to confirm again.
function annVersion(ann){return Math.max(1,+(ann&&ann.version)||1);}
function annAckedNow(ann,key){var k=ann&&ann.acks&&ann.acks[key];return !!k&&(k.v||1)>=annVersion(ann);}
window.annAckedNow=annAckedNow;
// Seen: one post, when this person opens it or it has been on their screen (the React page calls this).
function annMarkRead(id){
  var ann=annItems.find(function(a){return a.id===id;}),key=annUserKey(annCurrentUser());
  if(!ann||(ann.reads&&ann.reads[key]))return Promise.resolve(false);
  ann.reads=ann.reads||{};ann.reads[key]={name:annCurrentUser(),ts:Date.now()};
  return annSaveReceipt(id,{read_at:new Date().toISOString()}).then(function(){return true;},function(){delete ann.reads[key];return false;});
}
window.annMarkRead=annMarkRead;
// Nudge: a manager reminds everyone who hasn't confirmed (or, on a post that doesn't ask, hasn't seen it). The
// database sends the bell notification and phone push and stamps nudged_at. Resolves how many were reminded.
async function annNudge(id){
  var res=await HubDB.client.rpc('hub_announcement_nudge',{p_id:id});
  if(res.error){var e=new Error(res.error.message||'Couldn’t send the reminder');e.code=res.error.code;throw e;}
  annLoadData().catch(function(){});
  return +res.data||0;
}
window.annNudge=annNudge;

function annMarkVisibleRead(){
  if(!annIsViewing()||!annItems.length)return;
  // The React page records seen one post at a time (opened, or on screen for a moment), not everything at once.
  if(document.documentElement.classList.contains('hq-rann'))return;
  var key=annUserKey(annCurrentUser()), now=new Date().toISOString();
  annVisibleItems().forEach(function(ann){
    if(!ann.id||(ann.reads&&ann.reads[key]))return;
    annSaveReceipt(ann.id,{read_at:now}).catch(function(){});
  });
}

// Unread announcements: the one count the menu, the bell, the Home tiles, Admin and this page all use. A post is
// unread when it is newer than the last time you opened Announcements and hasn't expired.
function annUnreadCount(){
  var last=Math.max(annLastSeen||0,parseInt(localStorage.getItem('wh-ann-last')||'0',10)||0);
  return annItems.filter(function(a){return a&&!annIsExpired(a)&&(a.ts||0)>last;}).length;
}
window.hhAnnUnread=annUnreadCount;
// Announcement counts for Home (src/home reads them with useAnnCounts): how many are unread, how many are urgent, and
// how many still need this person's acknowledgement. One place works them out; the 'hq:ann-count' event fires
// whenever one of the three numbers changes, so nothing has to read them off another card.
function annCounts(){
  var key=annUserKey(annCurrentUser());
  var live=annItems.filter(function(a){return a&&!annIsExpired(a);});
  return {
    unread:annUnreadCount(),
    urgent:live.filter(function(a){return a.priority==='urgent';}).length,
    ack:live.filter(function(a){return a.requireAck&&!annAckedNow(a,key)&&!annSameName(a.author,annCurrentUser());}).length
  };
}
window.hhAnnCounts=annCounts;
var annCountsSig='';
function annCountsChanged(){
  var c=annCounts(), sig=c.unread+'|'+c.urgent+'|'+c.ack;
  if(sig===annCountsSig)return c;
  annCountsSig=sig;
  try{document.dispatchEvent(new CustomEvent('hq:ann-count',{detail:c}));}catch(e){}
  return c;
}
window.hhAnnCountsRefresh=annCountsChanged;
function annUpdateBadge(){
  var unread=annUnreadCount();
  annCountsChanged();
  var badge=document.getElementById('home-ann-badge');
  if(badge){if(unread>0){badge.textContent=unread>9?'!':unread;badge.style.display='flex';}else badge.style.display='none';}
}

async function annLoad(){
  annEnsureLive();
  annRender();
  setTimeout(annMarkVisibleRead,400);
  // Seen up to the newest post (the list starts with pinned ones, which can be older).
  if(annVisibleItems().length){annLastSeen=Math.max(annLastSeen||0,annVisibleItems().reduce(function(m,a){return Math.max(m,a.ts||0);},0))||Date.now();localStorage.setItem('wh-ann-last',annLastSeen);annUpdateBadge();if(window.hhPaintNav)window.hhPaintNav();}
}

// Saves a new post. Both pages call this: the legacy form through annPost, the React page (src/announcements) with
// its own fields. Resolves the saved post, or throws.
async function annCreate(f){
  var title=String(f.title||'').trim(), body=String(f.body||'').trim();
  if(!title||!body)throw new Error('Fill in the title and the message.');
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  var ann={id:id,title:title,body:body,priority:f.priority||'normal',pinned:!!f.pinned,requireAck:!!f.requireAck,expiresTs:f.expiresTs||null,author:annCurrentUser(),target:'all',ts:Date.now(),version:1};
  await HubDB.put('hub_announcements',id,ann);
  annLoadData().catch(function(){});
  return ann;
}
window.annCreate=annCreate;

async function annPost(){
  var title=document.getElementById('ann-title').value.trim();
  var body=document.getElementById('ann-body').value.trim();
  var priority=document.getElementById('ann-priority').value;
  var pinned=!!document.getElementById('ann-pinned').checked;
  var requireAck=!!document.getElementById('ann-ack-required').checked;
  var expiresVal=document.getElementById('ann-expires').value;
  if(!title||!body){hhNotice('Fill in the title and the message.');return;}
  var expiresTs=expiresVal?new Date(expiresVal+'T23:59:59').getTime():null;
  try{
    await annCreate({title:title,body:body,priority:priority,pinned:pinned,requireAck:requireAck,expiresTs:expiresTs});
    document.getElementById('ann-title').value='';
    document.getElementById('ann-body').value='';
    document.getElementById('ann-expires').value='';
    document.getElementById('ann-pinned').checked=false;
    document.getElementById('ann-ack-required').checked=false;
    if(window.pwShowToast)pwShowToast('✓ Announcement posted','green');
  }catch(e){hhNotice('Couldn’t post the announcement: '+(e&&e.message||''));}
}

async function annAcknowledge(id){
  var now=new Date().toISOString();
  try{
    var ann=annItems.find(function(a){return a.id===id;}),key=annUserKey(annCurrentUser()),seen=ann&&ann.reads&&ann.reads[key];
    // Keep the first time it was seen; the confirmation carries the version it confirms.
    await annSaveReceipt(id,{read_at:seen&&seen.ts?new Date(seen.ts).toISOString():now,acked_at:now,ack_version:annVersion(ann)});
    annLoadData().catch(function(){});
    if(window.pwShowToast)pwShowToast('✓ Acknowledged','green');
  }catch(e){hhNotice('Couldn’t confirm you read it: '+(e&&e.message||''));}
}

// Only the pin changes: HubDB.patch reads the saved post and keeps its words, so a stale copy here can never undo
// someone's edit (the database refuses word changes from anyone but the poster or an admin).
async function annTogglePin(id){
  var ann=annItems.find(function(a){return a.id===id;}); if(!ann)return;
  try{await HubDB.patch('hub_announcements',id,{pinned:!ann.pinned});await annLoadData();}catch(e){hhNotice('Couldn’t update the pin: '+(e&&e.message||''));}
}

// ---- Editing: whoever can post (admins and managers) edits their own posts; admins edit any. The database decides
// (docs/migrations/20261213120000_hub_announcement_edit_reactions.sql); this only shows the Edit button. ----
function annSameName(a,b){return !!a&&!!b&&String(a).trim().toLowerCase()===String(b).trim().toLowerCase();}
function annIsMine(ann){
  if(!ann)return false;
  if(ann.createdBy)return annSameName(ann.createdBy,annCurrentUser());
  return annSameName(ann.author,annCurrentUser());
}
function annCanEdit(ann){
  var r=(window.authUser&&authUser.role)||'';
  return r==='admin'||(r==='manager'&&annIsMine(ann));
}
window.annCanEdit=annCanEdit;
// Saves the words (and pin, priority, confirm, hide date). The post keeps its time, its read and confirmed state, and
// nobody is notified again. Resolves true when saved.
async function annSaveEdit(id,patch){
  try{
    var res=await HubDB.client.rpc('hub_announcement_edit',{p_id:id,p_patch:patch});
    if(res.error)throw res.error;
    await annLoadData().catch(function(){});
    return true;
  }catch(e){
    var msg=(e&&e.message)||'';
    if(window.hhSnack)hhSnack('Couldn’t save your changes. '+(/posted this|only managers/i.test(msg)?'Only the person who posted it, or an admin, can edit it.':'Check your signal, then try again.'),{kind:'error'});
    else hhNotice('Couldn’t save your changes: '+msg);
    return false;
  }
}
window.annSaveEdit=annSaveEdit;

// ---- Reactions: the Team Chat set, one per person per emoji; tap again to take yours back. ----
var ANN_REACT_EMOJIS=['👍','👎','❤️','😂','🔥','✅','😮','🙌','💪','👀','😢','🎉'];
function annReactEmojis(){return (window.TC_REACT_EMOJIS&&window.TC_REACT_EMOJIS.length)?window.TC_REACT_EMOJIS:ANN_REACT_EMOJIS;}
function annIsMe(who){var u=window.authUser;return !!who&&((u&&u.uid&&who.uid)?who.uid===u.uid:annSameName(who.name,annCurrentUser()));}
function annMyReaction(ann,emoji){return ((ann&&ann.reactions&&ann.reactions[emoji])||[]).some(annIsMe);}
window.annMyReaction=annMyReaction;
window.annReactEmojis=annReactEmojis;
async function annReact(id,emoji){
  var ann=annItems.find(function(a){return a.id===id;}); if(!ann||annReactEmojis().indexOf(emoji)<0)return;
  var u=window.authUser||{}, had=annMyReaction(ann,emoji);
  // Show it at once; the reload after the save (and the live update) settles it.
  var by=ann.reactions=ann.reactions||{}, list=(by[emoji]||[]).slice();
  if(had)list=list.filter(function(w){return !annIsMe(w);}); else list.push({uid:u.uid||'',name:annCurrentUser()});
  if(list.length)by[emoji]=list; else delete by[emoji];
  if(window.annRender)window.annRender();
  var q=HubDB.client.from('hub_announcement_reactions');
  var res=had?await q.delete().match({announcement_id:id,emoji:emoji,user_id:u.uid})
    :await q.insert(u.uid?{announcement_id:id,emoji:emoji,user_id:u.uid,user_name:annCurrentUser()}:{announcement_id:id,emoji:emoji,user_name:annCurrentUser()});
  if(res&&res.error&&!/duplicate/i.test(res.error.message||'')){
    if(window.hhSnack)hhSnack('Couldn’t save your reaction. Check your signal, then try again.',{kind:'error'});
  }
  annLoadData().catch(function(){});
}
window.annReact=annReact;

async function annDelete(id){
  if(!await hqConfirm('Delete this announcement? Everyone stops seeing it. This can\u2019t be undone.'))return;
  try{
    await HubDB.remove('hub_announcements',id);
    await annLoadData();
  }catch(e){hhNotice('Couldn’t delete the announcement: '+(e&&e.message||''));}
}

function annNotifyLocal(ann){
  try{
    if(window.pwShowToast)pwShowToast('📣 '+(ann.title||'New announcement'),'blue');
    if('Notification' in window&&Notification.permission==='granted'){
      new Notification('Window Hero announcement',{body:(ann.title||'New announcement')+'\n'+(ann.body||''),tag:'wh-announcement-'+ann.id});
    }
  }catch(e){}
}

async function annEnableNotifications(){
  if(!('Notification' in window)){hhNotice('This browser does not support notifications. On iPhone, install the app to the Home Screen first.');return;}
  try{
    var perm=await Notification.requestPermission();
    if(perm==='granted'){
      if(window.pwShowToast)pwShowToast('✓ Notifications enabled','green');
      else hhNotice('Notifications enabled.');
    }else{
      hhNotice('Notifications were not enabled. On iPhone, add this site to your Home Screen and open it from there.');
    }
  }catch(e){hhNotice('Notifications could not be enabled. On iPhone, add this site to your Home Screen and open it from there.');}
}

setInterval(function(){annEnsureLive();annUpdateBadge(); if(annIsViewing())annMarkVisibleRead();},30000);

