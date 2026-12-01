// Extracted from original index.html inline script content inside an external script tag.

// ══════════════════════════════════════════
function toggleDarkMode(){
  var dark=document.documentElement.getAttribute('data-theme')==='dark';
  var nextTheme=dark?'light':'dark';
  document.documentElement.setAttribute('data-theme',nextTheme);
  var btn=document.getElementById('dark-mode-btn');
  if(btn)btn.textContent=nextTheme==='dark'?'☀️':'🌙';
  // Persist theme using hh-theme key for consistency across Hub
  try{localStorage.setItem('hh-theme',nextTheme);}catch(e){}
  // Re-render the chat thread so its theme-aware inline colors update live.
  try{ if(typeof tcRenderMessages==='function'){ var b=document.getElementById('tc-messages'); if(b)b.dataset.tcRenderSig=''; tcRenderMessages(); } }catch(e){}
  // NOTE: `linear-theme` is the app SHELL class (dock + tab system),
  // not a dark-mode flag. It must stay on the body in BOTH themes.
  // Colors are handled entirely by the data-theme attribute.
}
// Initialize theme from hh-theme storage key.  Default to light mode
// instead of dark so that the hub loads in a light state on first visit.
(function(){
  var saved;
  try{saved=localStorage.getItem('hh-theme');}catch(e){saved=null;}
  // If no saved value, start in light mode to avoid dark backgrounds by default.
  if(!saved) saved='light';
  document.documentElement.setAttribute('data-theme', saved);
  window.addEventListener('load', function(){
    var btn=document.getElementById('dark-mode-btn');
    if(btn) btn.textContent = saved === 'dark' ? '☀️' : '🌙';
  });
})();

// ══════════════════════════════════════════
async function loadWeather(){
  try{
    // Open-Meteo free API - no key needed, using Durham NC coords
    var r=await fetch('https://api.open-meteo.com/v1/forecast?latitude=35.994&longitude=-78.8986&current=temperature_2m,weathercode,windspeed_10m&temperature_unit=fahrenheit&windspeed_unit=mph&forecast_days=1');
    var data=await r.json();
    var temp=Math.round(data.current.temperature_2m);
    var code=data.current.weathercode;
    var icon='☀️';
    var desc='Clear';
    if(code===0){icon='☀️';desc='Clear';}
    else if(code<=2){icon='⛅';desc='Partly cloudy';}
    else if(code===3){icon='☁️';desc='Overcast';}
    else if(code<=49){icon='🌫️';desc='Foggy';}
    else if(code<=69){icon='🌧️';desc='Rain';}
    else if(code<=79){icon='❄️';desc='Snow';}
    else if(code<=82){icon='🌦️';desc='Showers';}
    else if(code<=99){icon='⛈️';desc='Thunderstorm';}
    var wi=document.getElementById('weather-icon');
    var wt=document.getElementById('weather-temp');
    var wd=document.getElementById('weather-desc');
    if(wi)wi.textContent=icon;
    if(wt)wt.textContent=temp+'°F';
    if(wd)wd.textContent=desc;
  }catch(e){console.log('Weather error:',e);}
}
window.addEventListener('load',function(){
  loadWeather();
  setInterval(loadWeather,10*60*1000);
});

// ══════════════════════════════════════════
var lbPeriod='week';
var lbSort='overall';
function lbSortBy(c){lbSort=c;lbRender();}
var CATEGORIES={jobs:{label:'Jobs',emoji:'🪟'},revenue:{label:'Revenue',emoji:'💰'},star5:{label:'5★ Reviews',emoji:'⭐'},'5star':{label:'5★ Reviews',emoji:'⭐'},upsells:{label:'Upsells',emoji:'📈'}};

function lbCanManage(){var r=String((window.authUser&&authUser.role)||'').toLowerCase();return r==='admin'||r==='manager';}
function lbEscape(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function lbMoney(v){var n=Number(v)||0;return '$'+n.toLocaleString();}
function lbEntryLabel(e){var cat=CATEGORIES[e.category]||{emoji:'📊',label:e.category||'Entry'};var value=e.category==='revenue'?lbMoney(e.value):Number(e.value||0).toLocaleString();return cat.emoji+' '+value+' '+cat.label;}
function lbAttrArg(v){return JSON.stringify(String(v==null?'':v)).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
async function lbDeleteEntry(id, label){
  if(!lbCanManage()){alert('Only admins and managers can remove leaderboard entries.');return;}
  if(!id)return;
  var ok=confirm('Remove this leaderboard entry?\n\n'+(label||'This cannot be undone.'));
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

function lbAddEntry(){
  var form=document.getElementById('lb-log-form');
  if(form)form.style.display=form.style.display==='none'?'block':'none';
  // An entry is about a person by staff_id. Everyone but managers logs their own wins (the database files it under
  // them whatever is sent), so they see their name, fixed. Managers pick "On behalf of" from the active staff list,
  // starting with themselves.
  var sel=document.getElementById('lb-emp');
  if(sel&&window.HubDB){
    var me=(window.authUser&&authUser.uid)||'', myName=(window.authUser&&authUser.username)||'';
    var label=document.querySelector('label[for="lb-emp"]');
    if(!lbCanManage()){
      if(label)label.textContent='Employee';
      sel.innerHTML='<option value="'+lbEscape(me)+'">'+lbEscape(myName)+'</option>';sel.value=me;sel.disabled=true;
    }else{
      if(label)label.textContent='On behalf of';
      sel.disabled=false;
      HubDB.staffDirectory().then(function(rows){
        var list=rows.filter(function(x){return x.active;});
        if(me&&!list.some(function(x){return x.user_id===me;}))list.unshift({user_id:me,display_name:myName});
        sel.innerHTML=list.map(function(x){return '<option value="'+lbEscape(x.user_id)+'">'+lbEscape(x.display_name)+(x.user_id===me?' (you)':'')+'</option>';}).join('');
        sel.value=me;
      }).catch(function(){});
    }
  }
  var d=document.getElementById('lb-date');
  if(d&&!d.value)d.value=new Date().toISOString().split('T')[0];
}

async function lbSave(){
  var empSel=document.getElementById('lb-emp');
  var staffId=empSel.value;
  var emp=empSel.selectedIndex>=0?String(empSel.options[empSel.selectedIndex].text||'').replace(/ \(you\)$/,''):'';
  var cat=document.getElementById('lb-cat').value;
  var val=parseFloat(document.getElementById('lb-value').value);
  var date=document.getElementById('lb-date').value||new Date().toISOString().split('T')[0];
  if(!staffId||!cat||isNaN(val)||val<=0){alert('Please fill in all fields.');return;}
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  try{await HubDB.put('hub_leaderboard',id,{id:id,staff_id:staffId,employee:emp,category:cat,value:val,date:date,ts:Date.now()});}
  catch(e){alert('Couldn\u2019t save the entry: '+e.message);return;}
  document.getElementById('lb-log-form').style.display='none';
  document.getElementById('lb-value').value='';
  lbRender();
  pwShowToast('✓ Logged for '+emp,'green');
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
async function lbRender(quiet){
  var board=document.getElementById('lb-board');
  if(!board)return;
  lbStartLive();
  if(quiet!==true){if(window.hhSkeleton)hhSkeleton(board,5);else board.innerHTML='<div class="empty-state">Loading…</div>';}
  try{
    var data=await HubDB.getMap('hub_leaderboard');
    // Entries name their person by staff_id; show the person's current name (older entries: the name saved on them).
    var staffNames={};try{(await HubDB.staffDirectory()).forEach(function(x){staffNames[x.user_id]=x.display_name;});}catch(e){}
    var myId=(window.authUser&&authUser.uid)||'';
    if(!Object.keys(data).length){board.innerHTML='<div class="empty-state">No entries yet. Tap + Log to add.</div>';return;}
    var entries=Object.values(data);
    // Filter by period
    var now=Date.now();
    var cutoff=0;
    if(lbPeriod==='week'){var d=new Date();d.setDate(d.getDate()-d.getDay());cutoff=d.getTime();}
    else if(lbPeriod==='month'){var d=new Date();d.setDate(1);cutoff=d.getTime();}
    if(cutoff>0)entries=entries.filter(function(e){return e.ts>=cutoff;});
    // Aggregate by employee
    var totals={}, names={};
    entries.forEach(function(e){
      var k=e.staff_id?('id:'+e.staff_id):('name:'+(e.employee||'Unknown'));
      names[k]=(e.staff_id&&staffNames[e.staff_id])||e.employee||'Unknown';
      if(!totals[k])totals[k]={jobs:0,revenue:0,'5star':0,star5:0,upsells:0};
      totals[k][e.category]=(totals[k][e.category]||0)+(Number(e.value)||0);
    });
    // Sort by total score (jobs×10 + revenue/100 + 5star×5 + upsells×3)
    var ranked=Object.entries(totals).map(function(kv){
      var k=kv[0],s=kv[1];
      var score=(s.jobs||0)*10+(s.revenue||0)/100+((s['5star']||0)+(s.star5||0))*5+(s.upsells||0)*3;
      return{key:k,name:names[k],stats:s,score:score};
    }).sort(function(a,b){return b.score-a.score;});
    if(!ranked.length){board.innerHTML='<div class="empty-state">No entries for this period.</div>';return;}
    // Category view: "Overall" keeps the points ranking; a category re-orders the same rows by that metric.
    var catVal=function(p,c){return c==='5star'?((p.stats['5star']||0)+(p.stats.star5||0)):(p.stats[c]||0);};
    if(lbSort!=='overall'){ranked=ranked.slice().sort(function(a,b){return catVal(b,lbSort)-catVal(a,lbSort)||b.score-a.score;});}
    var lbInit=function(n){return String(n||'?').trim().split(/\s+/).slice(0,2).map(function(x){return x[0]||'';}).join('').toUpperCase();};
    var ic=function(n,sz){return window.hhIcon?window.hhIcon(n,sz||20):'';};
    var periodLabel={week:'this week',month:'this month',all:'all time'}[lbPeriod]||'';
    var fmtCat=function(p,c){var v=catVal(p,c);return c==='revenue'?lbMoney(v):Number(v).toLocaleString();};
    var top=ranked[0];
    var topRows=[['jobs','check-circle','primary','Jobs'],['revenue','dollar','secondary','Revenue'],['5star','star','warning','5★ Reviews'],['upsells','activity','success','Upsells']];
    // Top performer, after the analytics Congratulation card
    var leaderboardHtml='<div class="sb-lb-congrats"><div class="sb-lb-congrats-main"><h5>Congratulations '+lbEscape(top.name)+'</h5>'
      +'<p>Top performer '+periodLabel+' with '+Math.round(top.score).toLocaleString()+' points</p>'
      +'<div class="sb-lb-congrats-stats">'+topRows.map(function(r){return '<div class="sb-lb-stat"><span class="sb-pill-ic is-'+r[2]+'">'+ic(r[1],22)+'</span><div><b>'+fmtCat(top,r[0])+'</b><span>'+r[3]+'</span></div></div>';}).join('')+'</div></div>'
      +'<div class="sb-lb-congrats-art" aria-hidden="true"><span class="sb-lb-ring">'+ic('trophy',64)+'</span><span class="sb-lb-initials">'+lbEscape(lbInit(top.name))+'</span></div></div>';
    // Ranked table, after the eCommerce Top Performing table
    var cats=[['overall','Overall'],['jobs','Jobs'],['revenue','Revenue'],['5star','5★ Reviews'],['upsells','Upsells']];
    var rankChip=function(i){return '<span class="sb-rank-chip'+(i<3?' is-top'+(i+1):'')+'">'+(i===0?ic('medal',14):'')+'#'+(i+1)+'</span>';};
    leaderboardHtml+='<div class="card m-table-card sb-lb-card"><div class="sb-lb-card-head"><div><div class="m-card-title">Top Performers</div><div class="m-card-sub">Ranked '+(lbSort==='overall'?'by points':'by '+lbEscape((cats.filter(function(c){return c[0]===lbSort;})[0]||[])[1]||lbSort))+', '+periodLabel+'</div></div>'
      +'<div class="sb-tabs is-pills" role="tablist" aria-label="Category">'+cats.map(function(c){return '<button class="sb-tab'+(lbSort===c[0]?' on':'')+'" role="tab" aria-selected="'+(lbSort===c[0])+'" onclick="lbSortBy(\''+c[0]+'\')">'+c[1]+'</button>';}).join('')+'</div></div>'
      +'<div class="m-table-wrap"><table class="m-table lb-table sb-lb-table"><thead><tr><th>Employee</th><th>Rank</th><th class="m-num">Jobs</th><th class="m-num">Revenue</th><th class="m-num">5★ Reviews</th><th class="m-num">Upsells</th><th class="m-num">Points</th></tr></thead><tbody>'+ranked.map(function(p,i){
      var isMe=myId?p.key==='id:'+myId:!!(authUser&&authUser.username===p.name);
      var cell=function(c){return '<td class="m-num'+(lbSort===c?' is-sorted':'')+'">'+fmtCat(p,c)+'</td>';};
      return '<tr class="'+(isMe?'is-me':'')+'">'
        +'<td><div class="m-user-cell"><span class="m-avatar sb-lb-avatar">'+lbEscape(lbInit(p.name))+'</span><div><strong>'+lbEscape(p.name)+'</strong><span>'+(isMe?'You':'Team member')+'</span></div></div></td>'
        +'<td>'+rankChip(i)+'</td>'+cell('jobs')+cell('revenue')+cell('5star')+cell('upsells')
        +'<td class="m-num lb-score">'+Math.round(p.score)+'</td></tr>';
    }).join('')+'</tbody></table></div></div>';
    if(lbCanManage()){
      var recent=entries.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,30);
      leaderboardHtml+='<div class="card m-table-card lb-manage"><div class="sb-lb-card-head"><div><div class="m-card-title">Manage entries</div><div class="m-card-sub">Showing '+recent.length+' recent</div></div></div>'
        +(recent.length?'<div class="m-table-wrap"><table class="m-table"><thead><tr><th>Employee</th><th>Entry</th><th>Date</th><th class="m-actions-col">Actions</th></tr></thead><tbody>'+recent.map(function(e){
          var who=(e.staff_id&&staffNames[e.staff_id])||e.employee||'Unknown';
          var label=who+' - '+lbEntryLabel(e)+' - '+(e.date||'No date');
          return '<tr><td><strong class="lb-name">'+lbEscape(who)+'</strong></td><td>'+lbEscape(lbEntryLabel(e))+'</td><td>'+lbEscape(e.date||'No date')+'</td>'
            +'<td class="m-actions-col"><button class="m-icon-btn is-danger" aria-label="Remove '+lbEscape(label)+'" title="Remove" onclick="lbDeleteEntry('+lbAttrArg(e.id||'')+','+lbAttrArg(label)+')">'+(window.hhIcon?window.hhIcon('trash',18):'Remove')+'</button></td></tr>';
        }).join('')+'</tbody></table></div>':'<div class="m-empty">No entries to manage for this period.</div>')
      +'</div>';
    }
    board.innerHTML=leaderboardHtml;
  }catch(e){board.innerHTML='<div class="empty-state m-error-text">Error loading leaderboard.</div>';}
}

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
  if(!confirm('Delete this announcement? Everyone stops seeing it. This can\u2019t be undone.'))return;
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

function annCheckUnread(){annEnsureLive();annUpdateBadge();}
setInterval(function(){annEnsureLive();annUpdateBadge(); if(annIsViewing())annMarkVisibleRead();},30000);

// ══════════════════════════════════════════
// Direct messages were never reachable in the app and were removed with the move to Supabase.
function hubUpdateDmBadge(){}

