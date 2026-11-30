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
var CATEGORIES={jobs:{label:'Jobs',emoji:'🪟'},revenue:{label:'Revenue',emoji:'💰'},star5:{label:'5★ Reviews',emoji:'⭐'},'5star':{label:'5★ Reviews',emoji:'⭐'},upsells:{label:'Upsells',emoji:'📈'}};

function lbCanManage(){return !!(window.authUser&&String(authUser.role||'').toLowerCase()==='admin');}
function lbEscape(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function lbMoney(v){var n=Number(v)||0;return '$'+n.toLocaleString();}
function lbEntryLabel(e){var cat=CATEGORIES[e.category]||{emoji:'📊',label:e.category||'Entry'};var value=e.category==='revenue'?lbMoney(e.value):Number(e.value||0).toLocaleString();return cat.emoji+' '+value+' '+cat.label;}
function lbAttrArg(v){return JSON.stringify(String(v==null?'':v)).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
async function lbDeleteEntry(id, label){
  if(!lbCanManage()){alert('Only admins can remove leaderboard entries.');return;}
  if(!id)return;
  var ok=confirm('Remove this leaderboard entry?\n\n'+(label||'This cannot be undone.'));
  if(!ok)return;
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/leaderboard/'+encodeURIComponent(id)+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{method:'DELETE'});
    if(!r.ok)throw new Error('Delete failed');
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
  // Pre-fill logged-in user
  if(authUser){var sel=document.getElementById('lb-emp');if(sel)sel.value=authUser.username;}
  var d=document.getElementById('lb-date');
  if(d&&!d.value)d.value=new Date().toISOString().split('T')[0];
}

async function lbSave(){
  var emp=document.getElementById('lb-emp').value;
  var cat=document.getElementById('lb-cat').value;
  var val=parseFloat(document.getElementById('lb-value').value);
  var date=document.getElementById('lb-date').value||new Date().toISOString().split('T')[0];
  if(!emp||!cat||isNaN(val)||val<=0){alert('Please fill in all fields.');return;}
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/leaderboard/'+id+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{
    method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:id,employee:emp,category:cat,value:val,date:date,ts:Date.now()})
  });
  document.getElementById('lb-log-form').style.display='none';
  ['lb-emp','lb-value'].forEach(function(i){document.getElementById(i).value='';});
  lbRender();
  pwShowToast('✓ Logged for '+emp,'green');
}

async function lbRender(){
  var board=document.getElementById('lb-board');
  if(!board)return;
  board.innerHTML='<div style="text-align:center;color:var(--text2);padding:20px;font-size:13px">Loading...</div>';
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/leaderboard.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var data=await r.json();
    if(!data){board.innerHTML='<div style="text-align:center;color:var(--text2);padding:20px;font-size:13px">No entries yet. Tap + Log to add.</div>';return;}
    var entries=Object.values(data);
    // Filter by period
    var now=Date.now();
    var cutoff=0;
    if(lbPeriod==='week'){var d=new Date();d.setDate(d.getDate()-d.getDay());cutoff=d.getTime();}
    else if(lbPeriod==='month'){var d=new Date();d.setDate(1);cutoff=d.getTime();}
    if(cutoff>0)entries=entries.filter(function(e){return e.ts>=cutoff;});
    // Aggregate by employee
    var totals={};
    entries.forEach(function(e){
      if(!totals[e.employee])totals[e.employee]={jobs:0,revenue:0,'5star':0,star5:0,upsells:0};
      totals[e.employee][e.category]=(totals[e.employee][e.category]||0)+e.value;
    });
    // Sort by total score (jobs×10 + revenue/100 + 5star×5 + upsells×3)
    var ranked=Object.entries(totals).map(function(kv){
      var n=kv[0],s=kv[1];
      var score=(s.jobs||0)*10+(s.revenue||0)/100+((s['5star']||0)+(s.star5||0))*5+(s.upsells||0)*3;
      return{name:n,stats:s,score:score};
    }).sort(function(a,b){return b.score-a.score;});
    if(!ranked.length){board.innerHTML='<div style="text-align:center;color:var(--text2);padding:20px;font-size:13px">No entries for this period.</div>';return;}
    var medals=['🥇','🥈','🥉'];
    var leaderboardHtml=ranked.map(function(p,i){
      var isMe=authUser&&authUser.username===p.name;
      return '<div style="background:var(--white);border:1px solid '+(isMe?'var(--blue)':'var(--border)')+';border-radius:12px;padding:14px 16px;margin-bottom:8px;display:flex;align-items:center;gap:12px">'
        +'<div style="font-size:24px;width:32px;text-align:center">'+(medals[i]||'#'+(i+1))+'</div>'
        +'<div style="flex:1">'
          +'<div style="font-weight:800;font-size:15px;color:#f8fbff;text-shadow:0 1px 2px rgba(0,0,0,.35)">'+(isMe?'<strong>'+lbEscape(p.name)+' (you)</strong>':lbEscape(p.name))+'</div>'
          +'<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:5px">'
          +Object.entries(p.stats).filter(function(kv){return kv[1]>0;}).map(function(kv){
            var cat=CATEGORIES[kv[0]]||{emoji:'📊',label:kv[0]};
            return '<span style="font-size:11px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.10);border-radius:100px;padding:2px 8px;color:var(--text-secondary)">'+cat.emoji+' '+(kv[0]==='revenue'?'$'+kv[1].toLocaleString():kv[1])+' '+lbEscape(cat.label)+'</span>';
          }).join('')
          +'</div>'
        +'</div>'
        +'<div style="font-size:22px;font-weight:900;color:#f8fbff;text-shadow:0 1px 2px rgba(0,0,0,.35);font-family:\'Barlow Condensed\',sans-serif">'+Math.round(p.score)+'<div style="font-size:9px;color:var(--text-secondary);font-weight:700;letter-spacing:1px">PTS</div></div>'
        +'</div>';
    }).join('');
    if(lbCanManage()){
      var recent=entries.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,30);
      leaderboardHtml+='<div style="margin-top:18px;background:var(--white);border:1px solid var(--border);border-radius:14px;padding:14px">'
        +'<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:10px">'
          +'<div style="font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:.08em;color:var(--text-secondary)">Manage Entries</div>'
          +'<div style="font-size:11px;color:var(--text-secondary)">Showing '+recent.length+' recent</div>'
        +'</div>'
        +(recent.length?recent.map(function(e){
          var label=(e.employee||'Unknown')+' - '+lbEntryLabel(e)+' - '+(e.date||'No date');
          return '<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--border)">'
            +'<div style="flex:1;min-width:0">'
              +'<div style="font-size:13px;font-weight:800;color:#f8fbff;text-shadow:0 1px 2px rgba(0,0,0,.35);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+lbEscape(e.employee||'Unknown')+'</div>'
              +'<div style="font-size:12px;color:var(--text-secondary);margin-top:2px">'+lbEscape(lbEntryLabel(e))+' · '+lbEscape(e.date||'No date')+'</div>'
            +'</div>'
            +'<button onclick="lbDeleteEntry('+lbAttrArg(e.id||'')+','+lbAttrArg(label)+')" style="background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.35);color:var(--red);border-radius:9px;padding:7px 10px;font-size:12px;font-weight:800;cursor:pointer">Remove</button>'
          +'</div>';
        }).join(''):'<div style="font-size:13px;color:var(--text-secondary);padding:10px 0">No entries to manage for this period.</div>')
      +'</div>';
    }
    board.innerHTML=leaderboardHtml;
  }catch(e){board.innerHTML='<div style="color:var(--red);padding:20px;font-size:13px">Error loading leaderboard.</div>';}
}

// ══════════════════════════════════════════
var annLastSeen=parseInt(localStorage.getItem('wh-ann-last')||'0');
var annLiveStarted=false;
var annItems=[];
var annDbApp=null;
var annKnownUsers=['Tim','Ryan','Sammy','Troy','James','Gus','Zach','Daniel','Max'];

function annHtmlEscape(v){return String(v||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function annDbUrl(path){return 'https://window-hero-chat-default-rtdb.firebaseio.com/'+path+'.json';}
function annSetStatus(txt,ok){var el=document.getElementById('ann-sync-status');if(el){el.textContent=txt;el.style.color=ok?'var(--green)':'var(--red)';}}
function annCurrentUser(){return (authUser&&authUser.username)||localStorage.getItem('wh-chat-user')||'Team';}
function annUserKey(name){return String(name||'Team').replace(/[^A-Za-z0-9_-]/g,'_');}
function annIsAdmin(){return !!(authUser&&authUser.role==='admin');}
function annIsViewing(){return !!(document.getElementById('announcements')&&document.getElementById('announcements').classList.contains('active'));}
function annNow(){return Date.now();}
function annIsExpired(ann){return ann.expiresTs&&ann.expiresTs<annNow();}
function annVisibleItems(){return annItems.filter(function(a){return annIsAdmin()||!annIsExpired(a);});}
function annGetDb(){
  if(!(window.firebase&&firebase.database))return null;
  if(!annDbApp){try{annDbApp=firebase.app('wh-announcements');}catch(e){annDbApp=firebase.initializeApp({apiKey:'AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',authDomain:'window-hero-chat.firebaseapp.com',databaseURL:'https://window-hero-chat-default-rtdb.firebaseio.com',projectId:'window-hero-chat'},'wh-announcements');}}
  return firebase.database(annDbApp);
}
function annReadMap(ann){return ann.reads||{};}
function annAckMap(ann){return ann.acks||{};}
function annReadNames(ann){return Object.keys(annReadMap(ann)).map(function(k){return annReadMap(ann)[k].name||k;});}
function annAckNames(ann){return Object.keys(annAckMap(ann)).map(function(k){return annAckMap(ann)[k].name||k;});}
function annExpectedUsers(){
  var names=(window.DM_NAMES&&Array.isArray(window.DM_NAMES))?window.DM_NAMES.slice():annKnownUsers.slice();
  if(authUser&&authUser.username&&names.indexOf(authUser.username)<0)names.push(authUser.username);
  return names;
}
function annReceiptHtml(ann){
  if(!annIsAdmin())return '';
  var readNames=annReadNames(ann), ackNames=annAckNames(ann), expected=annExpectedUsers();
  var unread=expected.filter(function(n){return readNames.indexOf(n)<0;});
  var unacked=ann.requireAck?expected.filter(function(n){return ackNames.indexOf(n)<0;}):[];
  return '<details style="margin-top:10px;background:var(--off);border:1px solid var(--border);border-radius:10px;padding:9px 11px">'
    +'<summary style="font-size:12px;font-weight:800;color:var(--text-primary);cursor:pointer">Read receipts: '+readNames.length+'/'+expected.length+(ann.requireAck?' · Acknowledged: '+ackNames.length+'/'+expected.length:'')+'</summary>'
    +'<div style="font-size:12px;color:var(--text2);line-height:1.5;margin-top:8px">'
    +'<strong>Read:</strong> '+(readNames.length?annHtmlEscape(readNames.join(', ')):'None yet')+'<br>'
    +'<strong>Unread:</strong> '+(unread.length?annHtmlEscape(unread.join(', ')):'None')
    +(ann.requireAck?'<br><strong>Not acknowledged:</strong> '+(unacked.length?annHtmlEscape(unacked.join(', ')):'None'):'')
    +'</div></details>';
}
function annMetaBadges(ann,color,bg){
  var pieces=[];
  pieces.push('<span style="font-size:10px;background:'+bg+';color:'+color+';border-radius:100px;padding:3px 8px;font-weight:800;text-transform:uppercase">'+annHtmlEscape(ann.priority||'normal')+'</span>');
  if(ann.pinned)pieces.push('<span style="font-size:10px;background:#fff7ed;color:#c2410c;border-radius:100px;padding:3px 8px;font-weight:800;text-transform:uppercase">Pinned</span>');
  if(ann.requireAck)pieces.push('<span style="font-size:10px;background:#fef3c7;color:#92400e;border-radius:100px;padding:3px 8px;font-weight:800;text-transform:uppercase">Ack Required</span>');
  if(ann.expiresTs)pieces.push('<span style="font-size:10px;background:'+(annIsExpired(ann)?'#fee2e2':'#eef2ff')+';color:'+(annIsExpired(ann)?'#991b1b':'#3730a3')+';border-radius:100px;padding:3px 8px;font-weight:800;text-transform:uppercase">'+(annIsExpired(ann)?'Expired ':'Expires ')+new Date(ann.expiresTs).toLocaleDateString()+'</span>');
  return pieces.join(' ');
}

function annEnsureLive(){
  if(annLiveStarted)return;
  annLiveStarted=true;
  annSetStatus('Connecting to live announcements...',false);
  try{
    var db=annGetDb();
    if(db){
      db.ref('announcements').limitToLast(100).on('value',function(snap){
        var data=snap.val()||{};
        var previousLatest=annItems.length?annItems[0].ts:0;
        annItems=Object.values(data).sort(function(a,b){
          if(!!b.pinned!==!!a.pinned)return b.pinned?1:-1;
          return (b.ts||0)-(a.ts||0);
        });
        annRender();
        annUpdateBadge();
        annSetStatus('Live announcement sync active',true);
        if(previousLatest && annItems.length && annItems[0].ts>previousLatest && !annIsViewing())annNotifyLocal(annItems[0]);
      },function(err){annSetStatus('Live sync disconnected: '+err.message,false);annFallbackLoad();});
    } else {
      annFallbackLoad();
      setInterval(annFallbackLoad,30000);
    }
  }catch(e){annSetStatus('Live sync disconnected: '+e.message,false);annFallbackLoad();}
}

async function annFallbackLoad(){
  try{
    var r=await fetch(annDbUrl('announcements'));
    if(!r.ok)throw new Error('HTTP '+r.status);
    var data=await r.json();
    annItems=data?Object.values(data).sort(function(a,b){if(!!b.pinned!==!!a.pinned)return b.pinned?1:-1;return (b.ts||0)-(a.ts||0);}):[];
    annRender();annUpdateBadge();annSetStatus('Announcement sync active (refresh mode)',true);
  }catch(e){annSetStatus('Announcement sync disconnected',false);}
}

function annRender(){
  var feed=document.getElementById('ann-feed');
  var postForm=document.getElementById('ann-post-form');
  if(postForm)postForm.style.display=annIsAdmin()?'block':'none';
  if(!feed)return;
  var items=annVisibleItems();
  if(!items.length){feed.innerHTML='<div style="text-align:center;color:var(--text2);padding:40px 20px;font-size:13px">No active announcements.</div>';return;}
  var priorityColors={urgent:'#ef4444',important:'#f59e0b',normal:'var(--blue)'};
  var priorityBg={urgent:'rgba(239,68,68,0.08)',important:'rgba(245,158,11,0.08)',normal:'rgba(91,155,213,0.06)'};
  feed.innerHTML=items.map(function(ann){
    var color=priorityColors[ann.priority]||'var(--blue)';
    var bg=priorityBg[ann.priority]||'rgba(91,155,213,0.06)';
    var date=new Date(ann.ts||Date.now()).toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
    var isNew=(ann.ts||0)>annLastSeen;
    var key=annUserKey(annCurrentUser());
    var hasAck=!!(ann.acks&&ann.acks[key]);
    return '<div style="background:var(--white);border:1px solid var(--border);border-left:4px solid '+color+';border-radius:12px;padding:16px;margin-bottom:10px;'+(isNew?'box-shadow:0 0 0 2px '+color+'33;':'')+'">'
      +(isNew?'<span style="font-size:9px;font-weight:800;color:'+color+';letter-spacing:1px;text-transform:uppercase;margin-bottom:6px;display:block">NEW</span>':'')
      +'<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px"><div style="font-weight:800;font-size:16px;color:var(--text-primary)">'+annHtmlEscape(ann.title)+'</div><div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">'+annMetaBadges(ann,color,bg)+'</div></div>'
      +'<div style="font-size:13px;color:var(--text2);margin-bottom:8px;line-height:1.5;white-space:pre-wrap">'+annHtmlEscape(ann.body)+'</div>'
      +'<div style="font-size:11px;color:var(--text-secondary)">'+annHtmlEscape(ann.author||'Team')+' · '+date+'</div>'
      +(ann.requireAck&&!hasAck?'<button onclick="annAcknowledge(\''+annHtmlEscape(ann.id)+'\')" class="btn-primary" style="margin-top:10px;padding:9px 12px;font-size:13px">I Have Read This</button>':(ann.requireAck?'<div style="margin-top:10px;font-size:12px;color:var(--green);font-weight:800">✓ Acknowledged</div>':''))
      +annReceiptHtml(ann)
      +(annIsAdmin()?'<div style="display:flex;gap:12px;margin-top:10px;flex-wrap:wrap"><button onclick="annTogglePin(\''+annHtmlEscape(ann.id)+'\')" style="background:none;border:none;color:var(--blue);font-size:11px;cursor:pointer;padding:0">'+(ann.pinned?'Unpin':'Pin')+'</button><button onclick="annDelete(\''+annHtmlEscape(ann.id)+'\')" style="background:none;border:none;color:var(--text2);font-size:11px;cursor:pointer;padding:0">Delete</button></div>':'')
      +'</div>';
  }).join('');
}

function annMarkVisibleRead(){
  if(!annIsViewing()||!annItems.length)return;
  var db=annGetDb();
  var name=annCurrentUser(), key=annUserKey(name), ts=Date.now();
  annVisibleItems().forEach(function(ann){
    if(!ann.id)return;
    if(ann.reads&&ann.reads[key])return;
    var payload={name:name,ts:ts};
    if(db)db.ref('announcements/'+ann.id+'/reads/'+key).set(payload).catch(function(){});
    else fetch(annDbUrl('announcements/'+ann.id+'/reads/'+key),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}).catch(function(){});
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
  var ann={id:id,title:title,body:body,priority:priority,pinned:pinned,requireAck:requireAck,expiresTs:expiresTs,author:annCurrentUser(),target:'all',ts:Date.now(),reads:{},acks:{}};
  try{
    var db=annGetDb();
    if(db){
      await db.ref('announcements/'+id).set(ann);
      await db.ref('notify-queue/'+id).set({type:'announcement',title:title,body:body,priority:priority,target:'all',createdBy:ann.author,ts:ann.ts,status:'queued',requireAck:requireAck,pinned:pinned,expiresTs:expiresTs});
    } else {
      await fetch(annDbUrl('announcements/'+id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(ann)});
      await fetch(annDbUrl('notify-queue/'+id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'announcement',title:title,body:body,priority:priority,target:'all',createdBy:ann.author,ts:ann.ts,status:'queued',requireAck:requireAck,pinned:pinned,expiresTs:expiresTs})});
    }
    document.getElementById('ann-title').value='';
    document.getElementById('ann-body').value='';
    document.getElementById('ann-expires').value='';
    document.getElementById('ann-pinned').checked=false;
    document.getElementById('ann-ack-required').checked=false;
    if(window.pwShowToast)pwShowToast('✓ Announcement posted','green');
  }catch(e){alert('Could not post announcement: '+e.message);}
}

async function annAcknowledge(id){
  var name=annCurrentUser(), key=annUserKey(name), payload={name:name,ts:Date.now()};
  try{
    var db=annGetDb();
    if(db){await db.ref('announcements/'+id+'/acks/'+key).set(payload);await db.ref('announcements/'+id+'/reads/'+key).set(payload);}
    else {await fetch(annDbUrl('announcements/'+id+'/acks/'+key),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});await fetch(annDbUrl('announcements/'+id+'/reads/'+key),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}
    if(window.pwShowToast)pwShowToast('✓ Acknowledged','green');
  }catch(e){alert('Could not acknowledge: '+e.message);}
}

async function annTogglePin(id){
  var ann=annItems.find(function(a){return a.id===id;}); if(!ann)return;
  try{var db=annGetDb(); if(db)await db.ref('announcements/'+id+'/pinned').set(!ann.pinned); else await fetch(annDbUrl('announcements/'+id+'/pinned'),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(!ann.pinned)});}catch(e){alert('Could not update pin: '+e.message);}
}

async function annDelete(id){
  if(!confirm('Delete this announcement?'))return;
  try{
    var db=annGetDb();
    if(db)await db.ref('announcements/'+id).remove();
    else await fetch(annDbUrl('announcements/'+id),{method:'DELETE'});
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
annEnsureLive();
setInterval(function(){annUpdateBadge(); if(annIsViewing())annMarkVisibleRead();},30000);

// ══════════════════════════════════════════
var dmCurrentThread=null;
var dmPollTimer=null;
var DM_NAMES=['Tim','Ryan','Sammy','Troy','James','Gus','Zach','Daniel','Max'];

function dmThreadId(a,b){return [a,b].sort().join('__');}

function dmInit(){
  var listEl=document.getElementById('dm-conversations');
  var newEl=document.getElementById('dm-new-list');
  var chatView=document.getElementById('dm-chat-view');
  var listView=document.getElementById('dm-list-view');
  if(chatView)chatView.style.display='none';
  if(listView)listView.style.display='block';
  document.getElementById('dm-topbar-title').textContent='Messages';
  if(dmPollTimer){clearInterval(dmPollTimer);dmPollTimer=null;}
  // Build new conversation list
  var currentUser=(authUser&&authUser.username)||localStorage.getItem('wh-chat-user')||'';
  if(newEl){
    newEl.innerHTML='';
    DM_NAMES.filter(function(n){return n!==currentUser;}).forEach(function(name){
      var d=document.createElement('div');
      d.style.cssText='padding:8px 14px;border-radius:100px;border:1px solid var(--border2);background:var(--off);color:var(--text2);font-size:13px;font-weight:600;cursor:pointer';
      d.textContent=name;
      d.onclick=function(){dmOpenThread(name);};
      newEl.appendChild(d);
    });
  }
  dmLoadConversations();
}

async function dmLoadConversations(){
  var listEl=document.getElementById('dm-conversations');
  if(!listEl||!authUser)return;
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/dms.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var data=await r.json();
    if(!data){listEl.innerHTML='';return;}
    var myThreads=[];
    Object.entries(data).forEach(function(kv){
      var threadId=kv[0],msgs=kv[1];
      if(!threadId.includes(authUser.username))return;
      var other=threadId.replace(authUser.username,'').replace('__','');
      var msgList=Object.values(msgs).sort(function(a,b){return b.ts-a.ts;});
      var last=msgList[0];
      var unread=msgList.filter(function(m){return m.sender!==authUser.username&&m.ts>(parseInt(localStorage.getItem('wh-dm-seen-'+threadId))||0);}).length;
      myThreads.push({threadId:threadId,other:other,last:last,unread:unread});
    });
    myThreads.sort(function(a,b){return(b.last?b.last.ts:0)-(a.last?a.last.ts:0);});
    listEl.innerHTML=myThreads.map(function(t){
      return '<div onclick="dmOpenThread(\''+t.other+'\')" style="background:var(--white);border:1px solid '+(t.unread?'var(--blue)':'var(--border)')+';border-radius:12px;padding:12px 14px;display:flex;align-items:center;gap:10px;cursor:pointer">'
        +'<div style="width:38px;height:38px;border-radius:50%;background:var(--navy);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:13px;flex-shrink:0">'+t.other.slice(0,2).toUpperCase()+'</div>'
        +'<div style="flex:1;min-width:0">'
          +'<div style="font-weight:700;font-size:14px;color:var(--text-primary)">'+t.other+'</div>'
          +(t.last?'<div style="font-size:12px;color:var(--text2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+(t.last.sender===authUser.username?'You: ':'')+t.last.text+'</div>':'')
        +'</div>'
        +(t.unread?'<div style="background:var(--blue);border-radius:100px;min-width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;padding:0 5px">'+t.unread+'</div>':'')
        +'</div>';
    }).join('');
  }catch(e){}
}

function dmOpenThread(otherUser){
  var currentUser=(authUser&&authUser.username)||localStorage.getItem('wh-chat-user')||'';
  if(!currentUser)return;
  if(!authUser)authUser={username:currentUser,role:'field',tiles:[]};
  dmCurrentThread=dmThreadId(currentUser,otherUser);
  document.getElementById('dm-topbar-title').textContent=otherUser;
  document.getElementById('dm-list-view').style.display='none';
  var cv=document.getElementById('dm-chat-view');
  cv.style.display='-webkit-flex';cv.style.display='flex';cv.style.flexDirection='column';
  // Mark as seen
  localStorage.setItem('wh-dm-seen-'+dmCurrentThread,Date.now());
  dmRenderMessages();
  dmPollTimer=setInterval(dmRenderMessages,3000);
  // Update badge
  hubUpdateDmBadge();
}

async function dmRenderMessages(){
  if(!dmCurrentThread)return;
  var box=document.getElementById('dm-messages');
  if(!box)return;
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/dms/'+dmCurrentThread+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var data=await r.json();
    if(!data){box.innerHTML='<div style="text-align:center;color:var(--text2);padding:40px 20px;font-size:13px">No messages yet. Say hi!</div>';return;}
    var msgs=Object.values(data).sort(function(a,b){return a.ts-b.ts;});
    var atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80;
    box.innerHTML=msgs.map(function(m){
      var isMe=m.sender===authUser.username;
      return '<div style="display:flex;flex-direction:'+(isMe?'row-reverse':'row')+';align-items:flex-end;gap:6px;margin-bottom:8px;padding:0 '+(isMe?'4px 0 40px':'4px 40px 0 4px')+'">'
        +'<div style="max-width:100%">'
          +(isMe?'':'<div style="font-size:11px;color:var(--blue);font-weight:600;margin-bottom:2px">'+m.sender+'</div>')
          +'<div style="background:'+(isMe?'var(--navy)':'var(--white)')+';border:1px solid '+(isMe?'transparent':'var(--border)')+';border-radius:'+(isMe?'18px 18px 4px 18px':'18px 18px 18px 4px')+';padding:10px 14px;font-size:14px;color:'+(isMe?'#e8f2ff':'var(--text)')+';word-break:break-word">'+m.text+'</div>'
          +'<div style="font-size:10px;color:var(--text2);margin-top:3px;text-align:'+(isMe?'right':'left')+'">'+new Date(m.ts).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'</div>'
        +'</div></div>';
    }).join('');
    if(atBottom)box.scrollTop=box.scrollHeight;
  }catch(e){}
}

async function dmSend(){
  var inp=document.getElementById('dm-input');
  var text=(inp.value||'').trim();
  if(!text||!authUser||!dmCurrentThread)return;
  inp.value='';inp.style.height='auto';
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  var msg={id:id,sender:authUser.username,text:text,ts:Date.now()};
  await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/dms/'+dmCurrentThread+'/'+id+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(msg)
  });
  dmRenderMessages();
}

async function hubUpdateDmBadge(){
  var badge=document.getElementById('home-dm-badge');
  if(!badge||!authUser)return;
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/dms.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var data=await r.json();
    if(!data){badge.style.display='none';return;}
    var total=0;
    Object.entries(data).forEach(function(kv){
      var threadId=kv[0],msgs=kv[1];
      if(!threadId.includes(authUser.username))return;
      var lastSeen=parseInt(localStorage.getItem('wh-dm-seen-'+threadId)||'0');
      total+=Object.values(msgs).filter(function(m){return m.sender!==authUser.username&&m.ts>lastSeen;}).length;
    });
    if(total>0){badge.textContent=total>9?'9+':total;badge.style.display='flex';}
    else badge.style.display='none';
  }catch(e){}
}
setInterval(hubUpdateDmBadge,10000);
