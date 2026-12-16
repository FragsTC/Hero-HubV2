

/**
 * Compute the appropriate background color for hub screens based on the current
 * UI theme.  When the root <html> element has data-theme="light", we return
 * an empty string so that any inline dark background styles are removed and
 * the default CSS variables (e.g. var(--off)) take over.  Otherwise we
 * return the dark hub background.
 */
function hhGetBgColor(){
  try{
    var root=document.documentElement;
    var mode=root&&root.getAttribute('data-theme');
    return '';
  }catch(e){return '';}
}


// The dashboard. The phone dock and its Chat / Tools / Operations / Admin category screens are gone: every screen
// is one tap away in the menu. Older buttons still call hubSwitchTab(tab) before goTo(screen); for 'home' it opens
// the dashboard, for anything else it does nothing and goTo() does the navigating.
function hubSwitchTab(tab){
  if(tab && tab !== 'home') return;
  var home=document.getElementById('home');
  if(!home)return;
  document.querySelectorAll('.screen').forEach(function(s){ s.classList.remove('active'); s.style.display='none'; });
  home.style.display='flex';
  home.classList.add('active');
  window.scrollTo(0,0);
}
function hubApplyRoleTabs(){
  var user=(typeof hh50GetUser==='function'?hh50GetUser():null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
  var isAdmin=!!(user&&String(user.role||'').toLowerCase()==='admin');
  var tiles=(user&&user.tiles)||[];

  // ── Admin sees everything ──
  // The menu (js/layout.js): each item sits in a .m-nav-item row (with any links under it) inside a section.
  function row(b){return b.closest('.m-nav-item')||b;}
  if(isAdmin){
    var side=document.getElementById('hh-desktop-sidebar');
    if(side){
      side.querySelectorAll('button[data-go]').forEach(function(b){row(b).style.display='';});
      side.querySelectorAll('.m-nav-sec, .m-nav-label').forEach(function(l){l.style.display='';});
    }
    if(window.hhPaintNav)window.hhPaintNav();
    try{if(window.hqSm&&window.hqSm.syncRow)window.hqSm.syncRow();}catch(e){}   // admins too: Jobs only while the pilot gate is open
    return;
  }

  // ── Non-admin: filter everything by tiles ──

  // The menu shows only the screens this person can open.
  var side=document.getElementById('hh-desktop-sidebar');
  if(side){
    side.querySelectorAll('button[data-go]').forEach(function(btn){
      var go=btn.getAttribute('data-go');
      if(!go||go==='home') return; // dashboard always visible
      // Review time off: managers who have Time Off.
      if(go==='timeoff-review'){row(btn).style.display=(String((user&&user.role)||'').toLowerCase()==='manager'&&tiles.indexOf('timeoff')>=0)?'':'none';return;}
      row(btn).style.display=tiles.indexOf(go)>=0?'':'none';
    });
    // Hide a section when none of its items show.
    side.querySelectorAll('.m-nav-sec').forEach(function(sec){
      var any=[].some.call(sec.querySelectorAll('.m-nav-item'),function(r){return r.style.display!=='none';});
      sec.style.display=any?'':'none';
    });
  }
  if(window.hhPaintNav)window.hhPaintNav();
  try{if(window.hqSm&&window.hqSm.syncRow)window.hqSm.syncRow();}catch(e){}   // Jobs only while the pilot gate is open
}


// Extracted from original index.html inline script block.

// ── NAV ──
function goTo(id){
  // ── Access control: block navigation to screens not in the user's tiles ──
  var _navUser=window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null);
  if(_navUser&&String(_navUser.role||'').toLowerCase()!=='admin'){
    var _navTiles=_navUser.tiles||[];
    // Always allow home, login, and the hub container
    if(id!=='home'&&id!=='login'&&id!=='settings'&&_navTiles.indexOf(id)<0){
      return; // silently block unauthorized navigation
    }
  }
  // Pages loaded on first open (js/lazy.js): this opens the page once its files are in.
  if(window.hqLazyGate&&window.hqLazyGate(id))return;
  // Apply backgrounds based on current theme
  var __hh_bg = hhGetBgColor();
  document.documentElement.style.backgroundColor = __hh_bg;
  document.body.style.backgroundColor = __hh_bg;
  document.querySelectorAll('.screen').forEach(function(s){
    s.classList.remove('active');
    s.style.display='none';
    s.style.backgroundColor = __hh_bg;
  });
  var target=document.getElementById(id);
  if(target){
    target.style.backgroundColor = __hh_bg;
    target.style.display=(id==='teamchat'||id==='dms')?'flex':'block';
    target.classList.add('active');
  }
  window.scrollTo(0,0);
}
function goHome(){
  // Apply background depending on theme
  var __hh_bg = hhGetBgColor();
  document.documentElement.style.backgroundColor = __hh_bg;
  document.body.style.backgroundColor = __hh_bg;
  if(typeof hubSwitchTab==='function')hubSwitchTab('home');
  else {
    document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active');s.style.display='none';s.style.backgroundColor = __hh_bg;});
    var home=document.getElementById('home');
    if(home){home.style.display='block';home.classList.add('active');}
  }
  window.scrollTo(0,0);
}

const fmt=v=>'$'+Math.round(v).toLocaleString();

// ═══════════════════════════
// TOUCH-UP CALCULATOR
// ═══════════════════════════
let tuFullDay=true;
const tuTracker={};

function tuSetFull(v){
  tuFullDay=v;
  document.getElementById('tu-full-yes').classList.toggle('on',v);
  document.getElementById('tu-full-no').classList.toggle('on',!v);
  document.getElementById('tu-rev-wrap').style.display=v?'none':'block';
  tuCalc();
}

function updateSliderFill(el){
  var min=parseFloat(el.min)||0, max=parseFloat(el.max)||100, val=parseFloat(el.value)||0;
  var pct=((val-min)/(max-min))*100;
  el.style.setProperty('--fill',pct+'%');
}
// Init all sliders on load
function initSliders(){
  document.querySelectorAll('input[type=range]').forEach(function(el){
    updateSliderFill(el);
    el.addEventListener('input',function(){updateSliderFill(el);});
  });
}
document.addEventListener('DOMContentLoaded',initSliders);
setTimeout(initSliders,500);

function tuCalc(){
  const time=parseFloat(document.getElementById('tu-time').value);
  const miles=parseFloat(document.getElementById('tu-miles').value);
  const mpm=parseFloat(document.getElementById('tu-mpm').value)/100;
  const laborPct=parseFloat(document.getElementById('tu-labor').value)/100;
  const adminMin=parseFloat(document.getElementById('tu-admin').value);
  const revHr=parseFloat(document.getElementById('tu-rev').value);
  const baseRev=200*time;
  const labor=Math.round(baseRev*laborPct*time/1)*1;
  const laborActual=Math.round(200*time*laborPct);
  const vehicle=Math.round(miles*mpm);
  const admin=Math.round((adminMin/60)*40);
  const gap=tuFullDay?0:Math.round(revHr*time);
  const total=laborActual+vehicle+admin+gap;

  document.getElementById('tu-time-val').textContent=time+' hrs';
  document.getElementById('tu-miles-val').textContent=miles+' mi';
  document.getElementById('tu-mpm-val').textContent='$'+mpm.toFixed(2)+'/mi';
  document.getElementById('tu-labor-val').textContent=parseFloat(document.getElementById('tu-labor').value)+'%';
  document.getElementById('tu-admin-val').textContent=adminMin+' min';
  document.getElementById('tu-rev-val').textContent='$'+revHr+'/hr';
  document.getElementById('tu-total').textContent=fmt(total);
  document.getElementById('tu-r-labor').textContent=fmt(laborActual);
  document.getElementById('tu-r-vehicle').textContent=fmt(vehicle);
  document.getElementById('tu-r-admin').textContent=fmt(admin);
  document.getElementById('tu-r-gap').textContent=gap>0?fmt(gap):'$0 (full day)';
  const rec=document.getElementById('tu-rec');
  if(total<75){rec.textContent='Low cost touch-up — send without hesitation.';rec.className='tu-rec is-good';}
  else if(total<150){rec.textContent='Moderate cost. Document root cause to prevent repeat.';rec.className='tu-rec is-warn';}
  else{rec.textContent='High cost. Consider whether a redo at a discount is better.';rec.className='tu-rec is-bad';}
}
// Touch-Up cards in the Home look (css/pp-cards-field.css): each section card takes the pc surface, its title becomes
// the small label at the top (sentence case).
(function tuCards(){
  var LABEL={'Touch-Up Visit Details':'Touch-up visit details','Service type tracker':'Service type tracker'};
  function go(){
    document.querySelectorAll('#touchup .sb-inv').forEach(function(c,i){
      if(c.classList.contains('pc'))return;
      c.classList.add('pc',i?'pc-y':'pc-b');
      var h=c.querySelector('.sb-inv-title'); if(!h)return;
      var top=document.createElement('div'); top.className='pc-top';
      h.classList.add('pc-l'); if(LABEL[h.textContent.trim()])h.textContent=LABEL[h.textContent.trim()];
      c.insertBefore(top,h); top.appendChild(h);
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();
})();
function tuTrack(type){
  tuTracker[type]=(tuTracker[type]||0)+1;
  const el=document.getElementById('tu-tracker');
  el.innerHTML=Object.entries(tuTracker).map(([k,v])=>`<span class="pill pill-amber" style="margin:3px">${k}: ${v}</span>`).join('');
}
function tuResetTracker(){
  Object.keys(tuTracker).forEach(k=>delete tuTracker[k]);
  document.getElementById('tu-tracker').innerHTML='';
}

// ═══════════════════════════
// PW HOURS LOG — operational log
// ═══════════════════════════

// 'start' / 'end' open the entry dialog on that form; 'log' closes it and refreshes the list.
async function pwTab(tab){
  var dlg=document.getElementById('pw-dialog');
  if(tab==='log'){if(dlg)dlg.hidden=true;document.body.classList.remove('sa-dialog-open');pwRender();return;}
  ['start','end'].forEach(function(t){
    document.getElementById('pw-tab-'+t).style.display=t===tab?'block':'none';
    document.getElementById('pw-tab-'+t+'-btn').classList.toggle('on',t===tab);
  });
  var today=assetToday();
  fieldLockPersonInputs(['pw-emp-start','pw-emp-end']);
  pwFillTrucks();
  // The checks on save compare with earlier readings, so have them on hand.
  if(!pwEntriesCache){try{var v=await HubDB.getMap('hub_pw_logs');pwEntriesCache=Object.values(v||{}).filter(Boolean).sort(function(a,b){return b.ts-a.ts;});}catch(e){}}
  ['pw-start-date','pw-end-date'].forEach(function(id){var el=document.getElementById(id);if(el&&!el.value)el.value=today;});
  if(dlg){saFillIcons(dlg);dlg.hidden=false;document.body.classList.add('sa-dialog-open');}
}

// Truck # lists the fleet (Edit trucks, js/field-data.js), the same trucks as Truck Inspections; trucks in the shop are marked.
function pwFillTrucks(){
  var F=window.HQField;
  var paint=function(){
    var list=[];try{list=F?F.trucks([]):[];}catch(e){}
    if(!list.length)list=(window.TRUCK_DEFAULTS||['Truck 1','Truck 2','Truck 3','Truck 4','Truck 5']).map(function(n){return {name:n};});
    if(!list.length)return;
    ['pw-truck-start','pw-truck-end'].forEach(function(id){
      var sel=document.getElementById(id);if(!sel)return;
      var keep=sel.value,names=list.map(function(t){return t.name;});
      sel.innerHTML='<option value="">Pick a truck</option>'+list.map(function(t){return '<option value="'+hhEsc(t.name)+'">'+hhEsc(t.name)+(t.active===false?' (in the shop)':'')+'</option>';}).join('')
        +(keep&&names.indexOf(keep)<0?'<option>'+hhEsc(keep)+'</option>':'');
      sel.value=keep;
    });
  };
  paint();
  if(F&&F.loadFleet)Promise.resolve(F.loadFleet()).then(paint).catch(function(){});
}
// The latest hour-meter reading logged for a truck on or before a day (Start or End), from the entries on hand.
function pwLastReading(truck,date){
  var T=String(truck||'').trim().toUpperCase();
  return (pwEntriesCache||[]).filter(function(p){return String(p.truck||'').trim().toUpperCase()===T&&(p.date||'')<=date&&isFinite(parseFloat(p.type==='End'?p.end:p.start));})
    .sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))||(b.ts||0)-(a.ts||0);})[0]||null;
}
// A reading the database refused on purpose (its guards: 0 to 99,999 hours, not below the truck's last reading, one
// open start per truck and day) comes back as a short sentence (P0001); show it as is. Anything else keeps the old notice.
function pwSaveError(which,e){
  var c=e&&(e.cause||e),m=String(c&&c.message||e&&e.message||'').trim();
  if(c&&c.code==='P0001'&&m&&m.length<160){if(window.hhSnack)hhSnack(m,{kind:'error'});else hhNotice(m,'error');return;}
  hhNotice('Couldn’t log the '+which+' hours: '+(e&&e.message||''));
}
function pwSaveStart(){
  var truck=document.getElementById('pw-truck-start').value;
  var emp=document.getElementById('pw-emp-start').value.trim();
  var start=parseFloat(document.getElementById('pw-start-hours').value);
  var date=document.getElementById('pw-start-date').value||assetToday();
  var notes=document.getElementById('pw-start-notes').value.trim();
  if(!truck||!emp||isNaN(start)){hhNotice('Fill in the truck, your name and the starting hours.');return;}
  if(start<0){hhNotice('Starting hours can\u2019t be negative. Check the engine hour meter.');return;}
  // One start per truck per shift: a second start the same day needs an end logged after the first.
  var T=truck.trim().toUpperCase(),same=function(p){return String(p.truck||'').trim().toUpperCase()===T&&p.date===date;};
  var open=(pwEntriesCache||[]).filter(function(p){return p.type==='Start'&&same(p);}).sort(function(a,b){return (b.ts||0)-(a.ts||0);})[0];
  if(open&&!(pwEntriesCache||[]).some(function(p){return p.type==='End'&&same(p)&&(p.ts||0)>(open.ts||0);})){
    hhNotice(truck+' already has starting hours for '+saShortDate(date)+' ('+open.start+' h'+(open.employee?', '+open.employee:'')+'). Log the end of day first.');return;
  }
  // The meter only goes up: a start below the truck's last reading is a misread.
  var last=pwLastReading(truck,date),lastV=last?parseFloat(last.type==='End'?last.end:last.start):NaN;
  if(isFinite(lastV)&&start<lastV){hhNotice('Starting hours ('+start+') are lower than '+truck+'\u2019s last reading ('+lastV+' h on '+saShortDate(last.date)+'). Check the engine hour meter.');return;}
  var btn=document.getElementById('pw-start-btn');
  btn.textContent='Saving…';btn.disabled=true;
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  var who=fieldPerson(emp);
  var entry={id:entryId,type:'Start',truck:truck,employee:who.employee,start:start,end:null,notes:notes,date:date,ts:Date.now()};
  if(who.staff_id)entry.staff_id=who.staff_id;
  return HubDB.put('hub_pw_logs',entryId,entry).then(function(){
    ['pw-truck-start','pw-start-hours','pw-start-notes'].forEach(function(id){document.getElementById(id).value='';});
    pwShowToast('✓ Starting hours logged','green');pwTab('log');
  }).catch(function(e){pwSaveError('starting',e);})
  .finally(function(){btn.textContent='Log starting hours';btn.disabled=false;});
}

function pwSaveEnd(){
  var truck=document.getElementById('pw-truck-end').value;
  var emp=document.getElementById('pw-emp-end').value.trim();
  var end=parseFloat(document.getElementById('pw-end-hours').value);
  var date=document.getElementById('pw-end-date').value||assetToday();
  var notes=document.getElementById('pw-end-notes').value.trim();
  if(!truck||!emp||isNaN(end)){hhNotice('Fill in the truck, your name and the ending hours.');return;}
  if(end<0){hhNotice('Ending hours can\u2019t be negative. Check the engine hour meter.');return;}
  var lastStart=(pwEntriesCache||[]).filter(function(p){return p.type==='Start'&&p.truck===truck&&p.date===date;}).sort(function(a,b){return b.ts-a.ts;})[0];
  if(lastStart&&end<parseFloat(lastStart.start)){hhNotice('Ending hours ('+end+') are lower than this truck\u2019s starting hours today ('+lastStart.start+'). Check the reading.');return;}
  var btn=document.getElementById('pw-end-btn');
  btn.textContent='Saving…';btn.disabled=true;
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  var who=fieldPerson(emp);
  var entry={id:entryId,type:'End',truck:truck,employee:who.employee,start:null,end:end,notes:notes,date:date,ts:Date.now()};
  if(who.staff_id)entry.staff_id=who.staff_id;
  return HubDB.put('hub_pw_logs',entryId,entry).then(function(){
    ['pw-truck-end','pw-end-hours','pw-end-notes'].forEach(function(id){document.getElementById(id).value='';});
    pwShowToast('✓ Ending hours logged','green');pwTab('log');
  }).catch(function(e){pwSaveError('ending',e);})
  .finally(function(){btn.textContent='Log ending hours';btn.disabled=false;});
}

var pwEntriesCache=null, pwFilter='';
async function pwRender(){
  var el=document.getElementById('pw-entries'); if(!el)return;
  saFillIcons(document.getElementById('pwlog'));
  if(!pwEntriesCache){if(window.hhSkeleton)hhSkeleton(el,6);else el.innerHTML='<div class="m-empty">Loading…</div>';}
  else if(window.hhMarkLive)hhMarkLive(el);
  try{
    var val=await HubDB.getMap('hub_pw_logs');
    pwEntriesCache=Object.values(val).filter(Boolean).sort(function(a,b){return b.ts-a.ts;});
    pwRenderList();
  }catch(e){el.innerHTML='<div class="m-error-text">Error loading entries.</div>';}
}
// Hours used per truck and day: each End reading is paired with the Start before it, so two shifts on one day add
// up, and a mistaken reading (lower than its Start) is skipped instead of wiping the day.
function pwUsedMap(entries){
  var open={}, used={};
  entries.slice().sort(function(a,b){return a.ts-b.ts;}).forEach(function(p){
    var k=(p.truck||'')+'|'+(p.date||'');
    if(p.type==='Start'&&p.start!=null&&isFinite(parseFloat(p.start)))open[k]=parseFloat(p.start);
    if(p.type==='End'&&p.end!=null&&open[k]!=null){
      var e=parseFloat(p.end);
      if(isFinite(e)&&e>=open[k]){used[k]=(used[k]||0)+(e-open[k]);delete open[k];}
    }
  });
  return used;
}
function pwSetFilter(f){pwFilter=f;pwRenderList();}
function pwRenderList(){
  var el=document.getElementById('pw-entries'); if(!el||!pwEntriesCache)return;
  var all=pwEntriesCache, used=pwUsedMap(all);
  var now=new Date(), wk=new Date(now); wk.setHours(0,0,0,0); wk.setDate(wk.getDate()-((wk.getDay()+6)%7));
  var wkKey=wk.getFullYear()+'-'+String(wk.getMonth()+1).padStart(2,'0')+'-'+String(wk.getDate()).padStart(2,'0'), monthKey=assetToday().slice(0,7);
  var weekH=0, monthH=0; Object.keys(used).forEach(function(k){var d=k.split('|')[1]||'';if(d>=wkKey)weekH+=used[k];if(d.slice(0,7)===monthKey)monthH+=used[k];});
  var starts=all.filter(function(p){return p.type==='Start';}).length;
  var tiles=[['','Total',all.length+' entries',all.length?'All trucks':'','tag','primary'],['Start','Start of day',starts+' entries','Engine hours in','sun','success'],['End','End of day',(all.length-starts)+' entries','Engine hours out','moon','secondary'],['week','This week',weekH.toFixed(1)+' hrs',monthH.toFixed(1)+' hrs this month','clock-hour-4','warning']];
  var sum=document.getElementById('pw-summary');
  if(sum)sum.innerHTML=tiles.map(function(t){return '<button type="button" class="sa-inv-item'+(pwFilter===t[0]?' is-active':'')+'" onclick="pwSetFilter(&quot;'+t[0]+'&quot;)"><span class="sa-inv-av is-'+t[5]+'">'+saIcon(t[4],25)+'</span><span><strong>'+t[1]+'</strong><span>'+t[2]+'</span><b>'+t[3]+'</b></span></button>';}).join('');
  if(window.pwPhoneHero)pwPhoneHero(all,used,wk);
  var needle=assetNormalize((document.getElementById('pw-search')||{}).value);
  var rows=all.filter(function(p){
    if((pwFilter==='Start'||pwFilter==='End')&&p.type!==pwFilter)return false;
    if(pwFilter==='week'&&!((p.date||'')>=wkKey))return false;
    return !needle||[p.truck,p.employee,p.notes,p.date,p.type].join(' ').toLowerCase().indexOf(needle)>=0;
  });
  if(!rows.length){el.innerHTML=all.length?window.hqEmpty({icon:'search',title:'No entries match',text:'Try another search or card.'}):window.hqEmpty({icon:'clock-hour-4',title:'No engine hours logged yet',text:'Each truck’s hour meter is logged at the start and end of the day.',action:{label:'Log start-of-day hours',onclick:"pwTab('start')"}});return;}
  el.innerHTML='<div class="m-table-wrap"><table class="m-table sa-table"><thead><tr><th>Truck</th><th>Type</th><th>Employee</th><th>Date</th><th class="m-num">Hours</th><th class="m-num">Used</th></tr></thead><tbody>'+rows.map(function(p){
    var isStart=(p.type||'')==='Start', k=(p.truck||'')+'|'+(p.date||'');
    var hoursVal=isStart?(p.start!=null?p.start+' h':'—'):(p.end!=null?p.end+' h':'—');
    var u=(p.start!=null&&p.end!=null)?(parseFloat(p.end)-parseFloat(p.start)):(!isStart&&used[k]!=null?used[k]:null);
    return '<tr data-key="'+hhEsc(String(p.id||p.ts||''))+'"><td><div class="sa-prod is-sm"><span class="sa-avatar">'+saIcon('truck',20)+'</span><div><strong>'+hhEsc(p.truck||'—')+'</strong>'+(p.notes?'<span class="sa-trunc">'+hhEsc(p.notes)+'</span>':'')+'</div></div></td>'
      +'<td>'+saChip(isStart?'Start':'End',isStart?'success':'secondary')+'</td>'
      +'<td>'+hhEsc(p.employee||'—')+'</td><td class="sa-nowrap">'+saShortDate(p.date)+'</td><td class="m-num">'+hoursVal+'</td><td class="m-num">'+(u!=null?u.toFixed(1)+' hrs':'—')+'</td></tr>';
  }).join('')+'</tbody></table></div>';
}

// Phones (under 1024 px; css/pgx-time.css): the blue card with this week's hours and a bar per day, and the latest
// readings (start, end and hours used per truck) under it. Laptops keep the tiles and the table.
var pwHeroPrev=0;
function pwPhoneHero(all,used,wk){
  var scr=document.getElementById('pwlog'), body=scr&&scr.querySelector('.tool-body'); if(!body||!window.hqHero)return;
  var box=document.getElementById('pw-hero');
  if(!box){box=document.createElement('div');box.id='pw-hero';body.insertBefore(box,body.firstChild);}
  if(!hqHero.phone()){box.innerHTML='';return;}
  var dk=function(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  var days=[],tk=assetToday();
  for(var i=0;i<7;i++){var d=new Date(wk);d.setDate(d.getDate()+i);var k=dk(d),h=0;Object.keys(used).forEach(function(x){if(x.split('|')[1]===k)h+=used[x];});days.push({k:k,h:h,n:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]});}
  days=days.filter(function(x,i){return i<5||x.h>0;});
  var tot=days.reduce(function(a,b){return a+b.h;},0), mx=Math.max(1,Math.max.apply(null,days.map(function(x){return x.h;})));
  var none=tot<.05;
  var bars='<div class="hq-daynums pw-hb'+(none?' is-empty':'')+'" role="img" aria-label="'+hhEsc(days.map(function(x){return x.n+' '+x.h.toFixed(1)+' hours';}).join(', '))+'">'+days.map(function(x,i){
    return '<div class="'+(x.k===tk?'is-today':'')+'"><b>'+(x.h>=.05?x.h.toFixed(1):'–')+'</b><small>'+x.n+'</small></div>';}).join('')+'</div>';
  // Latest readings: each End with the Start it closes (same truck and day).
  var rows=[],asc=all.slice().sort(function(a,b){return a.ts-b.ts;}),open={};
  asc.forEach(function(p){var k=(p.truck||'')+'|'+(p.date||'');if(p.type==='Start'&&p.start!=null)open[k]=p;else if(p.type==='End'&&p.end!=null){var s=open[k];rows.push({t:p.truck||'Truck',d:p.date,s:s?parseFloat(s.start):null,e:parseFloat(p.end),who:p.employee||''});delete open[k];}});
  Object.keys(open).forEach(function(k){var s=open[k];if(s.date===tk)rows.push({t:s.truck||'Truck',d:s.date,s:parseFloat(s.start),e:null,who:s.employee||'',ts:s.ts});});
  rows.sort(function(a,b){return (b.d||'').localeCompare(a.d||'')||(b.e==null)-(a.e==null);});
  // Latest readings as a Home card: how many trucks are on the road as the headline, then a soft panel per reading.
  var road=rows.filter(function(r){return r.e==null;}).length;
  var list=rows.slice(0,3).map(function(r){
    return '<div class="pc-r pw-lr"><span class="pc-ic" aria-hidden="true">'+(window.hhIcon?hhIcon('pickup',20):'')+'</span><span class="pc-t"><b>'+hhEsc(r.t)+'</b><span>'+(r.e!=null?(r.s!=null&&isFinite(r.s)?r.s.toFixed(1):'—')+' to '+r.e.toFixed(1):'Started at '+(r.s!=null&&isFinite(r.s)?r.s.toFixed(1):'—')+', on the road')+'</span></span><span class="pc-amt pw-lr-h">'+(r.s!=null&&r.e!=null&&r.e>=r.s?(r.e-r.s).toFixed(1)+' hrs':'—')+'</span></div>';}).join('');
  var lhead=!rows.length?'<div class="pc-h">No readings yet</div><div class="pc-s">Log the hour meter at the start and end of the day.</div>'
    :road?'<div class="pc-h">'+road+' <small>'+(road===1?'truck':'trucks')+' on the road</small></div>'
    :'<div class="pc-h">All trucks in</div>';
  // Lead with the next reading to log: a truck still out needs its end reading; otherwise the week's hours.
  var pwActs='<div class="pgh-acts">'+(road?'<button type="button" onclick="pwTab(\'end\')">Log end of day</button><button type="button" onclick="pwTab(\'start\')">Log start</button>':'<button type="button" onclick="pwTab(\'start\')">Log start of day</button>')+'</div>';
  box.innerHTML=hqHero({icon:'gauge',title:'Engine hours',sub:road?road+(road===1?' truck':' trucks')+' still out':'All trucks in',cls:'pw-hero',body:(none?'<div class="pgh-big pw-none">No hours logged yet</div><div class="pgh-sub">Log the hour meter at the start and end of each day.</div>':'<div class="pgh-big"><span class="pw-hn">'+pwHeroPrev.toFixed(1)+'</span><u>hrs this week</u></div>')+pwActs+bars})+
    '<section class="pc pc-b pw-latest" aria-labelledby="pw-lr-t"><div class="pc-top"><h2 class="pc-l" id="pw-lr-t">Latest readings</h2><span class="pw-lr-k">Start and end</span></div>'+lhead+(list?'<div class="pc-rows">'+list+'</div>':'')+(all.length?'<button type="button" class="pw-lr-all" aria-expanded="'+scr.classList.contains('pw-all')+'" onclick="pwToggleAll(this)"><span>'+(scr.classList.contains('pw-all')?'Hide entries':'See all entries')+'</span><small>'+all.length+'</small>'+(window.hhIcon?hhIcon('chevron-down',18):'')+'</button>':'')+'</section>';
  var n=box.querySelector('.pw-hn');
  if(!n){pwHeroPrev=0;return;}
  if(Math.abs(pwHeroPrev-tot)>.05)hqHero.count(n,tot,function(v){return v.toFixed(1);},pwHeroPrev);else n.textContent=tot.toFixed(1);
  pwHeroPrev=tot;
}
// Phones: the tiles, search and table sit behind "See all entries" under the latest readings.
function pwToggleAll(btn){var scr=document.getElementById('pwlog');if(!scr)return;var on=scr.classList.toggle('pw-all');btn.setAttribute('aria-expanded',on);btn.querySelector('span').textContent=on?'Hide entries':'See all entries';if(on){var c=scr.querySelector('.tool-body > .sa-card');if(c&&c.scrollIntoView)c.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}}
(function pwFab(n){if(window.hhFab)window.hhFab('pwlog',{label:'Log hours',icon:'plus',run:function(){pwTab('end');}});else if(n<40)setTimeout(function(){pwFab(n+1);},100);})(0);

function pwShowToast(msg,color){
  var t=document.getElementById('pw-toast');
  if(!t){t=document.createElement('div');t.id='pw-toast';t.style.cssText='position:fixed;bottom:80px;left:50%;transform:translateX(-50%);padding:10px 20px;border-radius:8px;font-size:13px;font-weight:600;z-index:999;transition:opacity 0.3s';document.body.appendChild(t);}
  t.textContent=msg;t.className='m-snack '+(color==='green'?'is-success':'is-error');t.style.opacity='1';
  setTimeout(function(){t.style.opacity='0';},3000);
}

// Residential Quote lives in js/page-quote.js.

// ═══════════════════════════
// HERO CLUB (from sales tool)
// ═══════════════════════════

const PLANS = {
  small: {
    bronze: { visits:2, value:815, discount:0.12, discountedValue:718, monthly:54, deposit:70, services:['2 gutter cleanings','1 exterior window cleaning','1 house washing'], extras:[], addonDiscount:'10%' },
    silver: { visits:3, value:1240, discount:0.14, discountedValue:1068, monthly:80, deposit:108, services:['3 gutter cleanings','2 exterior window cleanings','1 interior window cleaning','1 house washing'], extras:['Free gutter inspection','Free screen detailing'], addonDiscount:'15%' },
    gold:   { visits:4, value:2130, discount:0.22, discountedValue:1668, monthly:125, deposit:168, services:['4 gutter cleanings','4 exterior window cleanings','2 interior window cleanings','2 house washings'], extras:['Free gutter inspection','Free screen detailing'], addonDiscount:'20%' }
  },
  medium: {
    bronze: { visits:2, value:1000, discount:0.05, discountedValue:948, monthly:71, deposit:96, services:['2 gutter cleanings','1 exterior window cleaning','1 house washing'], extras:[], addonDiscount:'10%' },
    silver: { visits:3, value:1650, discount:0.13, discountedValue:1428, monthly:107, deposit:144, services:['3 gutter cleanings','2 exterior window cleanings','1 interior window cleaning','1 house washing'], extras:['Free gutter inspection','Free screen detailing'], addonDiscount:'15%' },
    gold:   { visits:4, value:2900, discount:0.22, discountedValue:2268, monthly:170, deposit:228, services:['4 gutter cleanings','4 exterior window cleanings','2 interior window cleanings','2 house washings'], extras:['Free gutter inspection','Free screen detailing'], addonDiscount:'20%' }
  }
};

const PLAN_META = {
  bronze: { label:'Bronze', icon:'🥉', color:'bronze', headerClass:'bronze-h', nameClass:'bronze-name', badgeClass:'badge-bronze', popular:false },
  silver: { label:'Silver', icon:'🥈', color:'silver-color', headerClass:'silver-h', nameClass:'silver-name', badgeClass:'badge-silver', popular:true },
  gold:   { label:'Gold',   icon:'🥇', color:'gold-color',   headerClass:'gold-h',   nameClass:'gold-name',   badgeClass:'badge-gold',   popular:false }
};

let selectedSize = null;
let selectedPlan = null;
let calcPlan = 'bronze';

function selectSize(size) {
  selectedSize = size;
  document.querySelectorAll('.size-card').forEach(c => { c.classList.remove('selected'); c.setAttribute('aria-checked', 'false'); });
  const idx = ['small','medium','large'].indexOf(size);
  document.querySelectorAll('.size-card')[idx].classList.add('selected');
  document.querySelectorAll('.size-card')[idx].setAttribute('aria-checked', 'true');

  document.getElementById('step2').style.display = 'block';
  document.getElementById('step3').classList.remove('visible');

  if (size === 'large') {
    document.getElementById('planGrid').innerHTML = '';
    document.getElementById('customBanner').style.display = 'flex';
    document.getElementById('customCalc').style.display = 'block';
    calcCustom();
  } else {
    document.getElementById('customBanner').style.display = 'none';
    document.getElementById('customCalc').style.display = 'none';
    renderPlans(size);
  }
  hcHero();
  if (!hcQuiet) document.getElementById('step2').scrollIntoView({behavior:'smooth', block:'start'});
}

function renderPlans(size) {
  const grid = document.getElementById('planGrid');
  grid.innerHTML = '';
  ['bronze','silver','gold'].forEach(tier => {
    const p = PLANS[size][tier];
    const m = PLAN_META[tier];
    const savings = p.value - p.discountedValue;
    const pct = Math.round(p.discount * 100);
    const isSelected = selectedPlan === tier;
    grid.innerHTML += `
      <div class="plan-card ${m.popular ? 'featured' : ''} ${isSelected ? 'selected' : ''}" id="card-${tier}" onclick="selectPlan('${tier}')">
        <div class="plan-header ${m.headerClass}">
          ${m.popular ? '<div class="popular-badge">Most Popular</div>' : ''}
          <div class="plan-name ${m.nameClass}">${m.label}</div>
          <div class="plan-visits">${p.visits} service visits per year</div>
        </div>
        <div class="plan-body">
          <div class="price-block">
            <div class="monthly-label">Monthly payment</div>
            <div class="monthly-price"><sup>$</sup>${p.monthly}</div>
            <div class="after-deposit">after $${p.deposit} deposit</div>
          </div>
          <div class="divider"></div>
          <div class="price-details">
            <div class="price-row"><span class="lbl">Retail value</span><span class="val muted">$${p.value.toLocaleString()}</span></div>
            <div class="price-row"><span class="lbl">Plan discount</span><span class="val green">–${pct}% ($${savings})</span></div>
            <div class="price-row"><span class="lbl">Annual cost</span><span class="val">$${p.discountedValue.toLocaleString()}</span></div>
          </div>
          <div class="divider"></div>
          <ul class="services-list">
            ${p.services.map(s => `<li>${s}</li>`).join('')}
            ${p.extras.map(e => `<li class="extra">${e}</li>`).join('')}
            <li class="extra">${m.label === 'Bronze' ? '10' : m.label === 'Silver' ? '15' : '20'}% off add-on services</li>
          </ul>
          <div class="select-check">
            <button class="select-btn">${isSelected ? '✓ Selected' : 'Select this plan'}</button>
          </div>
        </div>
      </div>`;
  });
}

function selectPlan(tier) {
  selectedPlan = tier;
  renderPlans(selectedSize);
  showSummary(tier);
}

function showSummary(tier) {
  const p = PLANS[selectedSize][tier];
  const m = PLAN_META[tier];
  const savings = p.value - p.discountedValue;
  const pct = Math.round(p.discount * 100);
  const sizeLabels = { small: 'Small home (under 2,500 sq ft)', medium: 'Medium home (2,501–3,500 sq ft)' };

  document.getElementById('summaryPlanName').innerHTML = `${m.label} <span class="tier-badge ${m.badgeClass}">Hero Club</span>`;
  document.getElementById('summaryHomeSize').textContent = sizeLabels[selectedSize];
  document.getElementById('summaryMonthly').innerHTML = `<sup>$</sup>${p.monthly}`;
  document.getElementById('summaryDeposit').textContent = `$${p.deposit} deposit to start`;
  document.getElementById('summaryVisits').textContent = p.visits;
  document.getElementById('summaryRetail').textContent = `$${p.value.toLocaleString()}`;
  document.getElementById('summarySavings').textContent = `$${savings}`;
  document.getElementById('summaryDiscount').textContent = `${pct}% savings`;

  const allServices = [...p.services, ...p.extras, `${p.addonDiscount} off any add-on service`];
  document.getElementById('servicesList').innerHTML = allServices.map((s, i) => `
    <div class="ss-item">
      <span class="ss-check ${i >= p.services.length ? 'gold' : ''}">✓</span>
      <span>${s}</span>
    </div>`).join('');

  const pitchMap = {
    bronze: [
      `At $${p.monthly}/month, that's less than a single service call every 6 months.`,
      `They save $${savings} compared to booking everything separately.`,
      `Gutters done twice a year — no reminders needed, it's all handled.`,
      `10% off any extras they want to add throughout the year.`
    ],
    silver: [
      `Best value plan — $${p.monthly}/month covers ${p.visits} full service visits.`,
      `Saves $${savings} a year off retail, plus free gutter inspection and screen detailing.`,
      `Interior and exterior windows included — covered inside and out.`,
      `15% discount any time they want something extra done.`
    ],
    gold: [
      `Full coverage, four times a year — their home is always looking its best.`,
      `They're saving $${savings} compared to booking everything individually.`,
      `Two interior cleanings, two house washings, four gutter cleanings — nothing gets missed.`,
      `At $${p.monthly}/month that's roughly $${Math.round(p.monthly / 4)} a week for a fully maintained home.`
    ]
  };

  document.getElementById('pitchPoints').innerHTML = pitchMap[tier].map(pt => `<li>${pt}</li>`).join('');

  document.getElementById('step3').classList.add('visible');
  hcHero();
  if (!hcQuiet) document.getElementById('step3').scrollIntoView({behavior:'smooth', block:'start'});
}

const TIER_DETAILS = {
  bronze: {
    title: 'Bronze — 10% Discount',
    visits: ['2 Gutter Cleanings','1 Exterior Window Cleaning','1 House Washing','10% off add-on services']
  },
  silver: {
    title: 'Silver — 15% Discount',
    visits: ['3 Gutter Cleanings','2 Exterior Window Cleanings','1 Interior Window Cleaning','1 House Washing','Free gutter inspection & screen detailing','15% off add-on services']
  },
  gold: {
    title: 'Gold — 20% Discount',
    visits: ['4 Gutter Cleanings','4 Exterior Window Cleanings','2 Interior Window Cleanings','2 House Washings','Free gutter inspection & screen detailing','20% off add-on services']
  }
};

function updateTierDetail(p){
  var d=TIER_DETAILS[p]; if(!d)return;
  var title=document.getElementById('calc-tier-title');
  var visits=document.getElementById('calc-tier-visits');
  if(title)title.textContent=d.title;
  if(visits)visits.innerHTML=d.visits.map(function(v){return'<span style="display:block">✓ '+v+'</span>';}).join('');
}

function setCalcPlan(plan) {
  calcPlan = plan;
  ['bronze','silver','gold'].forEach(t => {
    const btn = document.getElementById(`cpb-${t}`);
    btn.className = `calc-plan-btn${calcPlan === t ? ` active-${t}` : ''}`;
  });
  updateTierDetail(plan);
  calcCustom();
}

function calcCustom() {
  const gutters = parseFloat(document.getElementById('cc-gutters').value) || 0;
  const ext = parseFloat(document.getElementById('cc-ext').value) || 0;
  const interior = parseFloat(document.getElementById('cc-int').value) || 0;
  const hw = parseFloat(document.getElementById('cc-hw').value) || 0;

  const multipliers = { bronze: { g:2, e:1, i:0, h:1 }, silver: { g:3, e:2, i:1, h:1 }, gold: { g:4, e:4, i:2, h:2 } };
  const discounts = { bronze:0.10, silver:0.15, gold:0.20 };
  const m = multipliers[calcPlan];
  const annual = m.g * gutters + m.e * ext + m.i * interior + m.h * hw;
  const disc = discounts[calcPlan];
  const cost = Math.round(annual * (1 - disc));
  const deposit = Math.round(cost * 0.10);
  const monthly = Math.round((cost - deposit) / 12);

  updateTierDetail(calcPlan);
  document.getElementById('cr-annual').textContent = annual > 0 ? '$' + annual.toLocaleString() : '—';
  document.getElementById('cr-cost').textContent = annual > 0 ? '$' + cost.toLocaleString() : '—';
  document.getElementById('cr-deposit').textContent = annual > 0 ? '$' + deposit.toLocaleString() : '—';
  document.getElementById('cr-monthly').textContent = annual > 0 ? '$' + monthly.toLocaleString() : '—';
  if (typeof hcHero === 'function') hcHero();
}

function startOver() {
  selectedSize = null;
  selectedPlan = null;
  document.querySelectorAll('.size-card').forEach(c => { c.classList.remove('selected'); c.setAttribute('aria-checked', 'false'); });
  document.getElementById('step2').style.display = 'none';
  document.getElementById('step3').classList.remove('visible');
  hcHero();
  window.scrollTo({top: 0, behavior: 'smooth'});
}

calcCustom();

// Home-size picker: a filled house drawing per size (small one-storey, medium with windows, large two-storey with a
// chimney; inline SVG in currentColor, walls at 32% opacity on a ground line), the starting monthly price from PLANS,
// and a check. The picked card's tile fills blue with a white house (css/upsells.css, .hc-szi).
const HC_HOUSES = {
  small: '<path class="b" d="M14 22h12v12H14z"/><path d="M11.5 23.5L20 15l8.5 8.5z"/><path d="M18.5 28h3v6h-3z"/>',
  medium: '<path class="b" d="M10 20h20v14H10z"/><path d="M7.5 21.5L20 10l12.5 11.5z"/><path d="M18 27h4v7h-4zM12.5 24h4v3.5h-4zM23.5 24h4v3.5h-4z"/>',
  large: '<path class="b" d="M6 17h28v17H6z"/><path d="M27 8h3v6h-3z"/><path d="M3.5 18.5L20 5l16.5 13.5z"/><path d="M18 27h4v7h-4zM9 21h4.5v3.5H9zM26.5 21h4.5v3.5h-4.5zM9 27.5h4.5V31H9zM26.5 27.5h4.5V31h-4.5z"/>'
};
function hcSizeCards() {
  const grid = document.querySelector('#step1 .size-grid'); if (!grid || grid.dataset.hcIcons) return;
  grid.dataset.hcIcons = '1';
  grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', 'Home size');
  grid.querySelectorAll('.size-card').forEach((card, i) => {
    const size = ['small', 'medium', 'large'][i]; if (!size) return;
    const from = PLANS[size] ? 'From $' + Math.min(...Object.values(PLANS[size]).map(p => p.monthly)) + '/mo' : 'Custom price';
    card.classList.add('hc-sz');
    card.setAttribute('role', 'radio'); card.setAttribute('tabindex', '0'); card.setAttribute('aria-checked', String(card.classList.contains('selected')));
    const text = document.createElement('div'); text.className = 'hc-sz-text';
    while (card.firstChild) text.appendChild(card.firstChild);
    const price = document.createElement('div'); price.className = 'hc-sz-from'; price.textContent = from; text.appendChild(price);
    card.insertAdjacentHTML('afterbegin', '<span class="hc-szi" aria-hidden="true"><svg viewBox="0 0 40 40" width="40" height="40" fill="currentColor"><path class="gr" d="M2 34h36v1.6H2z"/>' + HC_HOUSES[size] + '</svg></span>');
    card.appendChild(text);
    card.insertAdjacentHTML('beforeend', '<span class="hc-sz-ck" aria-hidden="true">' + (window.hhIcon ? window.hhIcon('check', 24) : '') + '</span>');
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSize(size); } });
  });
}
hcSizeCards();

// Phones and small tablets (js/page-hero.js, css/pgx-money.css, css/page-hero.css "heroclub"), as the approved mockup:
// the blue card shows all three plans across (Bronze, Silver, Gold for the picked home size; tapping one picks that
// tier, like Visits a year) and one line for the picked plan's saving, then Home size, Visits a year (2, 3 or 4 =
// Bronze, Silver, Gold) and what the plan includes. They drive the sales tool below (opened from the last row), which
// keeps the plan cards, talking points and the custom quote for large homes. Phones start on a small home, 2 visits.
var hcHeroLast = {}, hcQuiet = false, hcMore = false;
// Large homes: each tier's monthly price from the custom quote's per-visit prices (same sums as calcCustom).
function hcLargeMonthly(tier) {
  const v = id => { const n = document.getElementById(id); return n ? parseFloat(n.value) || 0 : 0; };
  const m = { bronze: [2, 1, 0, 1], silver: [3, 2, 1, 1], gold: [4, 4, 2, 2] }[tier], d = { bronze: .10, silver: .15, gold: .20 }[tier];
  const annual = m[0] * v('cc-gutters') + m[1] * v('cc-ext') + m[2] * v('cc-int') + m[3] * v('cc-hw');
  if (!(annual > 0)) return null;
  const cost = Math.round(annual * (1 - d)); return Math.round((cost - Math.round(cost * 0.10)) / 12);
}
// One pick from the hero's plan tiles or the cards under it (home size, visits a year, sales tool).
function hcPick(target) {
  const z = target.closest('[data-hc-psize]'), t = target.closest('[data-hc-ptier], [data-hc-htier]'), m = target.closest('[data-hc-pmore]');
  const tv = t && (t.dataset.hcPtier || t.dataset.hcHtier);
  hcQuiet = true;
  try {
    if (z && z.dataset.hcPsize !== selectedSize) {
      const keep = selectedSize === 'large' ? calcPlan : (selectedPlan || calcPlan); selectSize(z.dataset.hcPsize);
      if (z.dataset.hcPsize === 'large') { if (calcPlan !== keep) setCalcPlan(keep); hcOpenMore(true); } else selectPlan(keep);
    } else if (tv) { if (selectedSize === 'large') setCalcPlan(tv); else if (selectedSize) selectPlan(tv); }
  } finally { hcQuiet = false; }
  if (m) hcOpenMore(!hcMore);
}
function hcHero() {
  const inner = document.getElementById('hc-inner'); if (!inner || !window.hqHero) return;
  const TIERS = ['bronze', 'silver', 'gold'], CALC_OFF = { bronze: 10, silver: 15, gold: 20 };
  // no-break spaces keep the size together when the line wraps beside the hero's cut-out
  const SIZE_SUB = { small: 'Small home, under\u00a02,500\u00a0sq\u00a0ft', medium: 'Medium home, 2,501\u2060–\u20603,500\u00a0sq\u00a0ft', large: 'Large home, over\u00a03,500\u00a0sq\u00a0ft' };
  // Phones and desktop both open on a small home, Bronze, so the prices show before anything is tapped.
  if (!selectedSize && !hcQuiet) {
    hcQuiet = true; try { selectSize('small'); selectPlan('bronze'); } finally { hcQuiet = false; } return;
  }
  const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
  // tiles: each tier's monthly price (null = not priced yet) and whether it's a "from" price (no home size yet)
  let sub, pct, tier, items, prices = {}, from = false;
  if (selectedSize === 'large') {
    tier = calcPlan; pct = CALC_OFF[tier];
    TIERS.forEach(t => { prices[t] = hcLargeMonthly(t); });
    sub = prices[tier] == null ? 'Large home: enter its prices in the custom quote below' : PLAN_META[tier].label + ' saves ' + pct + '% vs. booking each visit';
    items = TIER_DETAILS[tier].visits;
  } else if (selectedSize) {
    tier = selectedPlan || 'bronze';
    const p = PLANS[selectedSize][tier];
    pct = Math.round(p.discount * 100);
    TIERS.forEach(t => { prices[t] = PLANS[selectedSize][t].monthly; });
    sub = PLAN_META[tier].label + ' saves ' + pct + '% vs. booking each visit';
    items = [...p.services, ...p.extras, p.addonDiscount + ' off any add-on service'];
  } else {
    tier = null; from = true;
    TIERS.forEach(t => { prices[t] = Math.min(...Object.values(PLANS).map(sz => sz[t].monthly)); });
    sub = 'Pick a home size to see its plans'; items = [];
  }
  let h = document.getElementById('hc-hero');
  if (!h) {
    inner.insertAdjacentHTML('afterbegin', hqHero({ icon: 'star', title: 'Hero Club', sub: 'Membership plans', cls: 'pgx-hc',
      body: '<div class="hc-htiles" role="group" aria-label="Plans">' + TIERS.map(t =>
        '<button type="button" class="hc-ht" data-hc-htier="' + t + '" aria-pressed="false"><b class="hc-htn">' + PLAN_META[t].label + '</b>' +
        '<span class="hc-htp"><i class="hc-htf">from </i><span class="hc-htv"></span></span><span class="hc-htm">a month</span>' +
        '<span class="hc-htx">' + PLANS.small[t].visits + ' visits a year</span></button>').join('') + '</div>' +
        '<div class="pgh-sub" id="hc-hs"></div>' }));
    h = inner.firstElementChild; h.id = 'hc-hero';
    h.querySelector('.hc-htiles').addEventListener('click', e => { const b = e.target.closest('[data-hc-htier]'); if (b) hcPick(b); });
    const sizes = [['small', 'Small', 'Under 2,500 sq ft'], ['medium', 'Medium', '2,501 – 3,500'], ['large', 'Large', 'Over 3,500']];
    h.insertAdjacentHTML('afterend', '<div class="pgm" id="hc-pgm">' +
      '<section class="pc pc-b hcp-card" aria-label="Home size"><div class="pc-top"><span class="pc-l">Home size</span></div><div class="pgm-opts" role="radiogroup" aria-label="Home size">' + sizes.map(z =>
        '<button type="button" role="radio" aria-checked="false" data-hc-psize="' + z[0] + '"><b>' + z[1] + '</b><small>' + z[2] + '</small><em>' + (PLANS[z[0]] ? 'from ' + fmt(Math.min(...Object.values(PLANS[z[0]]).map(p => p.monthly))) : 'Custom') + '</em></button>').join('') + '</div></section>' +
      '<section class="pc pc-b hcp-card" aria-label="Visits a year"><div class="pc-top"><span class="pc-l">Visits a year</span></div><div class="pgx-seg is-lt" role="group" aria-label="Visits a year"><i class="pgx-th"></i>' +
        TIERS.map((t, k) => '<button type="button" data-k="' + k + '" data-hc-ptier="' + t + '" aria-pressed="false" aria-label="' + PLANS.small[t].visits + ' visits a year, ' + PLAN_META[t].label + '">' + PLANS.small[t].visits + ' visits</button>').join('') + '</div></section>' +
      '<section class="pc pc-g hcp-card" aria-label="What’s included"><div class="pc-top"><span class="pc-l" id="hc-pil">What’s included</span></div><div class="pc-h" id="hc-pih"></div><div class="pc-s" id="hc-pis"></div><div class="pc-rows" id="hc-pinc"></div></section>' +
      '<button type="button" class="pgm-card pgm-morebtn" data-hc-pmore aria-expanded="false"><span class="pgm-grow"><b>Sales tool</b><small>Plan cards, talking points, the custom quote and printing</small></span>' + (window.hhIcon ? hhIcon('chevron-down', 20) : '') + '</button></div>');
    const pg = document.getElementById('hc-pgm');
    pg.addEventListener('click', e => hcPick(e.target));
  }
  // Patch the hero in place: the sub line, each plan tile (price counts up on a change), the saving line.
  const st = h.querySelector('.pgh-subt'); if (st) st.textContent = SIZE_SUB[selectedSize] || 'Membership plans';
  h.classList.toggle('hc-from', from);
  h.querySelectorAll('[data-hc-htier]').forEach(b => {
    const t = b.dataset.hcHtier, on = t === tier, v = prices[t], el = b.querySelector('.hc-htv'), last = hcHeroLast[t];
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    if (v == null) el.textContent = selectedSize === 'large' ? 'Custom' : '—';
    else if (last != null && last !== v && hqHero.phone()) hqHero.count(el, v, fmt, last);
    else el.textContent = fmt(v);
    hcHeroLast[t] = v;
    b.setAttribute('aria-label', PLAN_META[t].label + ', ' + (v == null ? 'price from the custom quote' : (from ? 'from ' : '') + fmt(v) + ' a month') + ', ' + PLANS.small[t].visits + ' visits a year');
  });
  document.getElementById('hc-hs').textContent = sub;
  document.querySelectorAll('#hc-pgm [data-hc-psize]').forEach(b => { const on = b.dataset.hcPsize === selectedSize; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  const k = TIERS.indexOf(tier), th = document.querySelector('#hc-pgm .pgx-th');
  if (th) th.style.cssText = k < 0 ? 'opacity:0' : 'transform:translateX(' + k * 100 + '%)';
  document.querySelectorAll('#hc-pgm [data-hc-ptier]').forEach((b, i) => { b.classList.toggle('on', i === k); b.setAttribute('aria-pressed', String(i === k)); });
  const inc = document.getElementById('hc-pinc');
  // What's included (Home-style card): the picked plan's monthly price as the headline, its visits and saving under it.
  const pil = document.getElementById('hc-pil'), pih = document.getElementById('hc-pih'), pis = document.getElementById('hc-pis');
  if (pil) pil.textContent = tier ? 'What’s included, ' + PLAN_META[tier].label : 'What’s included';
  if (pih) pih.innerHTML = !tier ? 'Pick a home size' : prices[tier] == null ? 'Custom price' : fmt(prices[tier]) + ' <small>a month</small>';
  if (pis) pis.textContent = !tier ? 'Each size has three plans.' : prices[tier] == null ? 'Enter its prices in the custom quote under Sales Tool.' : PLANS.small[tier].visits + ' visits a year, saves ' + pct + '%';
  if (inc) inc.innerHTML = items.map(x => '<div class="pc-r hcp-r"><span class="pc-ic" aria-hidden="true">' + (window.hhIcon ? hhIcon('tick', 20) : '') + '</span><span class="pc-t"><b>' + x.replace(/^./, c => c.toUpperCase()) + '</b></span></div>').join('');
  // No emoji on phones: the tier medals in the summary and the custom calculator's tier title.
  if (hqHero.phone()) ['summaryPlanName', 'calc-tier-title'].forEach(id => {
    const n = document.getElementById(id); if (!n) return;
    n.childNodes.forEach(c => { if (c.nodeType === 3) c.textContent = c.textContent.replace(/[\u{1F947}-\u{1F949}]\uFE0F?\s*/gu, ''); });
  });
}
function hcOpenMore(on) {
  hcMore = on; const sc = document.getElementById('heroclub'); if (sc) sc.classList.toggle('pgm-open', on);
  const b = document.querySelector('#hc-pgm [data-hc-pmore]'); if (b) b.setAttribute('aria-expanded', String(on));
}
if (document.readyState === 'complete') hcHero(); else document.addEventListener('DOMContentLoaded', hcHero);


// ═══════════════════════════
// ASSET TRACKER — live inventory, uploads, rules, audit history
// ═══════════════════════════

var assetLiveStream=null;
var assetLatestData=null;
var assetCurrentTab='check-out';

function assetHtml(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function assetSafeName(name){return String(name||'file').replace(/[^a-zA-Z0-9._-]+/g,'-').slice(0,120);}
function assetToday(){return new Date().toISOString().split('T')[0];}
function assetCurrentUserName(){return (authUser&&authUser.username)||localStorage.getItem('wh-chat-user')||'';}
function assetNormalize(s){return String(s||'').trim().toLowerCase();}

function assetSetSyncStatus(text,state){
  var el=document.getElementById('asset-sync-status');
  if(!el)return;
  // Persist the state on the container so CSS can style the status dot. Inline
  // styles are avoided because they can be overridden by external CSS rules
  // using !important; using a data attribute allows CSS selectors to control
  // the colour reliably. Fallback colours are defined in CSS.
  el.dataset.state = state || '';
  // Build the inner HTML without inlining the colour on the dot. The dot
  // element will be styled via CSS using the data-state attribute on the
  // container (see main.css light theme overrides).
  el.innerHTML = '<span class="hub-status-dot"></span><span>'+assetHtml(text)+'</span>';
}

// Photos and files go to the private hub-asset-uploads bucket. The record keeps the file's path; a link that works
// for an hour is made when someone opens it.
async function assetUploadFiles(inputId, entryId, tag, progressId){
  var input=document.getElementById(inputId);
  var progressEl=document.getElementById(progressId||'');
  var files=input&&input.files?Array.from(input.files):[];
  if(progressEl)progressEl.innerHTML='';
  if(!files.length)return [];
  var uploads=[];
  for(var i=0;i<files.length;i++){
    var file=files[i];
    if(progressEl)progressEl.innerHTML='<div class="asset-progress-row"><span>Uploading '+assetHtml(file.name)+' ('+(i+1)+'/'+files.length+')</span></div>';
    var path=(tag||'untagged').replace(/[^A-Za-z0-9_-]+/g,'-')+'/'+entryId+'/'+Date.now()+'-'+i+'-'+assetSafeName(file.name);
    var saved=await HubDB.upload('hub-asset-uploads',path,file);
    uploads.push({name:file.name,type:file.type||'',size:file.size,bucket:'hub-asset-uploads',path:saved,uploadedAt:Date.now()});
  }
  if(progressEl)progressEl.innerHTML='<div class="asset-progress-done">Upload complete</div>';
  input.value='';
  return uploads;
}

async function assetOpenFile(ev, path){
  if(ev)ev.preventDefault();
  var win=window.open('', '_blank');
  var url=await HubDB.fileUrl('hub-asset-uploads', path);
  if(!url){ if(win)win.close(); alert('That file could not be opened.'); return; }
  if(win)win.location.href=url; else location.href=url;
}

function assetTab(tab){
  assetCurrentTab=tab;
  var tabs=['check-out','check-in','add','my-tools','inventory','log','rules','maintenance','consumables'];
  var els=['asset-checkout','asset-checkin','asset-add','asset-my-tools','asset-inventory','asset-log','asset-rules','asset-maintenance','asset-consumables'];
  tabs.forEach(function(t,i){
    var btn=document.querySelectorAll('#asset-tabs .toggle-btn')[i];
    if(btn)btn.classList.toggle('on',t===tab);
    var el=document.getElementById(els[i]);
    if(el)el.style.display=t===tab?'block':'none';
  });
  assetStartLive();
  assetPrefillUser();
  assetRenderAll();
  if(tab==='add'){if(!document.getElementById('a-new-tag').dataset.manual&&!document.getElementById('a-new-tag').value)assetUsedForChanged();else assetSuggestTag();}
}

function assetPrefillUser(){
  var name=assetCurrentUserName();
  ['a-emp-out','a-emp-in','asset-my-name'].forEach(function(id){
    var el=document.getElementById(id);
    if(el&&!el.value&&name)el.value=name;
  });
  ['a-date-out','a-date-in','a-new-date','a-maint-date','ti-date'].forEach(function(id){
    var el=document.getElementById(id);
    if(el&&!el.value)el.value=assetToday();
  });
}

// Entries saved on this device show straight away, even before (or if) a reload brings them back from the server.
var assetPending={};
async function assetSaveEntry(entry){
  entry.ts=entry.ts||Date.now();
  entry.createdBy=entry.createdBy||assetCurrentUserName();
  entry.audit={action:entry.type||'Update',by:entry.createdBy,at:entry.ts};
  assetPending[entry.id]={entry:entry,at:Date.now()};
  try{await HubDB.put('hub_asset_events',entry.id,entry);}
  catch(e){delete assetPending[entry.id];throw e;}
}

async function assetCheckOut(){
  var emp=document.getElementById('a-emp-out').value.trim();
  var tag=document.getElementById('a-tag-out').value.trim().toUpperCase();
  var equip=document.getElementById('a-equip-out').value.trim();
  var date=document.getElementById('a-date-out').value||assetToday();
  var cond=document.getElementById('a-cond-out').value;
  var notes=(document.getElementById('a-notes-out')||{}).value||'';
  var existing=(assetBuildInventory()[tag]||{});
  var lastService=existing.lastService||'';
  var nextService=existing.nextService||'';
  var serviceInterval=existing.serviceInterval||'';
  var hours=existing.hours||'';
  if(!emp||!tag||!equip){alert('Please fill in Employee, Asset Tag, and Equipment Name.');return;}
  var btn=document.querySelector('#asset-checkout .btn-primary');
  btn.textContent='Saving...';btn.disabled=true;assetSetSyncStatus('Saving check-out...','saving');
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    var files=await assetUploadFiles('a-file-out',entryId,tag,'a-progress-out');
    var entry={id:entryId,type:'Check Out',status:'Checked Out',tag:tag,asset:equip,employee:emp,condition:cond,notes:notes,date:date,lastService:lastService,nextService:nextService,serviceInterval:serviceInterval,hours:hours,ts:Date.now(),createdBy:assetCurrentUserName(),files:files};
    await assetSaveEntry(entry);
    ['a-tag-out','a-equip-out','a-date-out','a-notes-out'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
    pwShowToast('✓ Check-out logged for '+tag+(files.length?' with '+files.length+' file(s)':''),'green');
    assetSetSyncStatus('Live asset sync active','ok');
  }catch(e){console.error(e);hhNotice('Couldn’t log the check-out: '+(e&&e.message||''));assetSetSyncStatus('Save failed','error');}
  btn.textContent='Log check-out';btn.disabled=false;
}

async function assetCheckIn(){
  var emp=document.getElementById('a-emp-in').value.trim();
  var tag=document.getElementById('a-tag-in').value.trim().toUpperCase();
  var date=document.getElementById('a-date-in').value||assetToday();
  var cond=document.getElementById('a-cond-in').value;
  var notes=document.getElementById('a-notes-in').value.trim();
  var existing=(assetBuildInventory()[tag]||{});
  var lastService=existing.lastService||'';
  var nextService=existing.nextService||'';
  var serviceInterval=existing.serviceInterval||'';
  var hours=existing.hours||'';
  if(!tag){alert('Please enter the Asset Tag number.');return;}
  var btn=document.querySelector('#asset-checkin .btn-primary');
  btn.textContent='Saving...';btn.disabled=true;assetSetSyncStatus('Saving check-in...','saving');
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    var files=await assetUploadFiles('a-file-in',entryId,tag,'a-progress-in');
    var status=(cond.indexOf('Repair')>=0||cond==='Damaged'||cond==='Missing Parts')?'Needs Repair':'Available';
    var entry={id:entryId,type:'Check In',status:status,tag:tag,employee:emp,condition:cond,notes:notes,date:date,lastService:lastService,nextService:nextService,serviceInterval:serviceInterval,hours:hours,ts:Date.now(),createdBy:assetCurrentUserName(),files:files};
    await assetSaveEntry(entry);
    ['a-tag-in','a-date-in','a-notes-in'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
    document.getElementById('a-cond-in').value='Good';
    pwShowToast('✓ Check-in logged for '+tag+(files.length?' with '+files.length+' file(s)':''),'green');
    assetSetSyncStatus('Live asset sync active','ok');
  }catch(e){console.error(e);hhNotice('Couldn’t log the check-in: '+(e&&e.message||''));assetSetSyncStatus('Save failed','error');}
  btn.textContent='Log check-in';btn.disabled=false;
}

async function assetAddNew(){
  var tag=document.getElementById('a-new-tag').value.trim().toUpperCase();
  var name=document.getElementById('a-new-name').value.trim();
  var cat=document.getElementById('a-new-cat').value;
  var date=document.getElementById('a-new-date').value||assetToday();
  var cond=document.getElementById('a-new-cond').value;
  var status=(document.getElementById('a-new-status')||{}).value||'Available';
  var notes=document.getElementById('a-new-notes').value.trim();
  var lastService=(document.getElementById('a-new-last-service')||{}).value||'';
  var nextService=(document.getElementById('a-new-next-service')||{}).value||'';
  var serviceInterval=(document.getElementById('a-new-service-interval')||{}).value||'';
  var hours=(document.getElementById('a-new-hours')||{}).value||'';
  var usedFor=(document.getElementById('a-new-usedfor')||{}).value||'';
  if(!tag){assetSuggestTag(true);tag=document.getElementById('a-new-tag').value.trim().toUpperCase();}
  if(!tag||!name){alert('Please enter the equipment name.');return;}
  if(assetBuildInventory()[tag]&&!(await hqConfirm(tag+' is already on another tool. Use it for this one too?',{ok:'Use it'})))return;
  var btn=document.querySelector('#asset-add .btn-primary');
  btn.textContent='Saving...';btn.disabled=true;assetSetSyncStatus('Saving new asset...','saving');
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    var files=await assetUploadFiles('a-file-new',entryId,tag,'a-progress-new');
    var entry={id:entryId,type:'New Asset',status:status,tag:tag,usedFor:usedFor,asset:name,category:cat,condition:cond,notes:notes,date:date,lastService:lastService,nextService:nextService,serviceInterval:serviceInterval,hours:hours,ts:Date.now(),createdBy:assetCurrentUserName(),files:files};
    await assetSaveEntry(entry);
    ['a-new-tag','a-new-name','a-new-notes','a-new-date'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
    document.getElementById('a-new-cond').value='New';
    document.getElementById('a-new-status').value='Available';
    pwShowToast('✓ Asset '+tag+' registered'+(files.length?' with '+files.length+' file(s)':''),'green');
    var tagEl=document.getElementById('a-new-tag');if(tagEl)tagEl.dataset.manual='';
    assetSuggestTag(true);
    if(window.HHLabels)HHLabels.open([{tag:tag,asset:name,category:cat,usedFor:usedFor}]);
    assetSetSyncStatus('Live asset sync active','ok');
  }catch(e){console.error(e);hhNotice('Couldn’t add the tool: '+(e&&e.message||''));assetSetSyncStatus('Save failed','error');}
  btn.textContent='Register & make label';btn.disabled=false;
}


// Keeps assetLatestData in step with the database: loads it once, then reloads whenever any asset record changes.
function assetStartLive(){
  if(assetLiveStream)return;
  var el=document.getElementById('asset-log-list');
  if(!assetLatestData)['asset-log-list','asset-inventory-list'].forEach(function(id){var l=document.getElementById(id);if(!l)return;if(window.hhSkeleton)hhSkeleton(l,6);else if(id==='asset-log-list')l.innerHTML='<div class="empty-state">Loading asset log...</div>';});
  assetSetSyncStatus('Connecting live asset sync...','saving');
  var timer=null;
  var stop=HubDB.subscribe('hub_asset_events',function(){
    if(window.hhMarkLive)hhMarkLive('asset-inventory-list','asset-my-tools-list','asset-log-list');
    clearTimeout(timer); timer=setTimeout(assetRender,250);
  });
  assetLiveStream={close:stop};
  assetRender();
}

async function assetRender(){
  try{
    assetLatestData=await HubDB.getMap('hub_asset_events');
    assetSetSyncStatus('Live asset sync active','ok');
    assetRenderAll();
  }catch(e){assetSetSyncStatus('Couldn\u2019t load the asset log. Check your connection.','error');
    // Don't leave loading placeholders up when the load failed.
    ['asset-log-list','asset-inventory-list'].forEach(function(id){var l=document.getElementById(id);if(l&&l.querySelector('.m-skel-list'))l.innerHTML='<div class="m-error-text">Couldn\u2019t load the asset log. Check your connection.</div>';});}
}

function assetEntries(){
  var all=Object.assign({},assetLatestData||{});
  Object.keys(assetPending).forEach(function(id){
    if(all[id]||Date.now()-assetPending[id].at>120000){if(all[id])delete assetPending[id];else if(Date.now()-assetPending[id].at>120000)delete assetPending[id];return;}
    all[id]=assetPending[id].entry;
  });
  return Object.values(all).filter(Boolean).sort(function(a,b){return (a.ts||0)-(b.ts||0);});
}
function assetEntriesNewest(){return assetEntries().slice().reverse();}

function assetBuildInventory(){
  var entries=assetEntries();
  var superseded={};
  entries.forEach(function(e){
    var prev=(e.previousTag||'').toUpperCase();
    var tag=(e.tag||'').toUpperCase();
    if(e.type==='Edit Asset'&&prev&&tag&&prev!==tag)superseded[prev]=tag;
  });
  var inv={};
  entries.forEach(function(e){
    var tag=(e.tag||'').toUpperCase();
    if(!tag||superseded[tag]||e.type==='Consumable')return;
    if(!inv[tag])inv[tag]={tag:tag,asset:'',category:'Other',status:'Unknown',employee:'',truck:'',condition:'',notes:'',files:[],history:[],lastTs:0,lastDate:'',lastService:'',nextService:'',serviceInterval:'',hours:''};
    var item=inv[tag];
    item.history.push(e);
    item.lastTs=e.ts||item.lastTs;
    item.lastDate=e.date||item.lastDate;
    if(e.asset)item.asset=e.asset;
    if(e.category)item.category=e.category;
    if(e.condition)item.condition=e.condition;
    if(e.usedFor)item.usedFor=e.usedFor;
    if(e.notes)item.notes=e.notes;
    if(e.lastService)item.lastService=e.lastService;
    if(e.nextService)item.nextService=e.nextService;
    if(e.serviceInterval)item.serviceInterval=e.serviceInterval;
    if(e.hours)item.hours=e.hours;
    if(Array.isArray(e.files)&&e.files.length)item.files=(item.files||[]).concat(e.files);
    if(e.type==='New Asset'){
      item.status=e.status||item.status||'Available';
      if(e.status==='Checked Out')item.employee=e.employee||e.createdBy||'';
    }else if(e.type==='Check Out'){
      item.status='Checked Out';
      item.employee=e.employee||'';
      item.truck='';
    }else if(e.type==='Assign Truck'){
      // The tool lives on a truck (js/asset-trucks.js); it isn't with a person.
      item.status='On Truck';
      item.truck=e.truck||'';
      item.employee='';
    }else if(e.type==='Check In'){
      item.status=e.status||((e.condition||'').match(/repair|damaged|missing/i)?'Needs Repair':'Available');
      item.employee='';
      item.truck='';
    }else if(e.type==='Maintenance'){
      // A failed inspection or a damage report marks the item Needs Repair; a "back in service" entry clears it.
      if(e.status==='Needs Repair')item.status='Needs Repair';
      else if(e.backInService&&item.status==='Needs Repair')item.status='Available';
      else item.status=item.status==='Unknown'?'Available':item.status;
    }else if(e.type==='Edit Asset'){
      if(e.status)item.status=e.status;
      if(e.employee)item.employee=e.employee;
      item.status=item.status==='Unknown'?'Available':item.status;
    }
  });
  return inv;
}

function assetStatusClass(status){
  if(status==='Checked Out')return 'pill-amber';
  if(status==='Needs Repair')return 'pill-red';
  if(status==='Retired')return 'pill-red';
  return 'pill-green';
}

function assetFileLinks(files){
  files=Array.isArray(files)?files:[];
  if(!files.length)return '';
  return '<div class="asset-file-links">'+files.slice(-6).map(function(f,i){
    var label=f.type&&f.type.indexOf('image/')===0?'Photo':(f.name||'File');
    if(f.path&&f.bucket)return '<a href="#" onclick="assetOpenFile(event,\''+assetHtml(String(f.path).replace(/['\\\\]/g,''))+'\')">'+assetHtml(label)+'</a>';
    return '<a href="'+assetHtml(f.url)+'" target="_blank" rel="noopener">'+assetHtml(label)+'</a>';
  }).join('')+'</div>';
}

function assetRenderAll(){
  if(assetCurrentTab==='add')assetSuggestTag();
  assetRenderInventory();
  assetRenderMyTools();
  assetRenderLog();
  assetRenderConsumables();
  assetPopulateCategoryFilter();
}

function assetPopulateCategoryFilter(){
  var sel=document.getElementById('asset-category-filter');
  if(!sel)return;
  var current=sel.value;
  var cats={};
  Object.values(assetBuildInventory()).forEach(function(i){if(i.category)cats[i.category]=true;});
  sel.innerHTML='<option value="">All categories</option>'+Object.keys(cats).sort().map(function(c){return '<option value="'+assetHtml(c)+'">'+assetHtml(c)+'</option>';}).join('');
  sel.value=current;
}

function assetPassesSearch(item,needle){
  if(!needle)return true;
  var s=[item.tag,item.asset,item.category,item.status,item.employee,item.truck,item.condition,item.notes].join(' ').toLowerCase();
  return s.indexOf(needle)>=0;
}

function assetCanManageAssignments(){
  try{
    var u=(typeof hh50GetUser==='function'?hh50GetUser():null)||window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null)||{};
    var r=String(u.role||u.access||'').toLowerCase();
    return r==='admin'||r==='manager'||r==='owner';
  }catch(e){return false;}
}
function assetEmployeeProfiles(){
  var rows=[];
  try{rows=(window.empProfileData&&window.empProfileData.length)?window.empProfileData:JSON.parse(localStorage.getItem('wh-employee-profiles')||'[]')||[];}catch(e){rows=[];}
  return rows.filter(function(x){return x&&x.name;}).sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''));});
}
async function assetEnsureEmployeeProfiles(){
  var rows=assetEmployeeProfiles();
  if(rows.length)return rows;
  try{if(typeof empProfileLoad==='function'){await empProfileLoad(); rows=assetEmployeeProfiles();}}
  catch(e){console.warn('Could not refresh employee profiles for assignment',e);}
  return rows;
}

function assetEnsureAssignModal(){
  var panel=document.getElementById('asset-assign-modal');
  if(panel)return panel;
  panel=document.createElement('div');
  panel.id='asset-assign-modal';
  panel.className='asset-edit-panel asset-assign-modal';
  panel.style.display='none';
  panel.innerHTML='<div class="asset-edit-card asset-assign-card">'
    +'<div class="asset-assignment-head"><div><div class="section-label">Assign Tool</div><strong id="asset-assign-modal-title">Select an asset</strong><span id="asset-assign-modal-meta">Assign scanned inventory to an employee profile.</span></div><button class="btn-secondary asset-mini-btn" onclick="assetCloseAssignPanel()">Close</button></div>'
    +'<input type="hidden" id="asset-assign-modal-tag">'
    +'<div class="row2"><div class="field-row"><label class="field-label">Employee profile</label><select class="field-input" id="asset-assign-modal-employee"><option value="">Select employee...</option></select></div><div class="field-row"><label class="field-label">Assignment note</label><input class="field-input" id="asset-assign-modal-note" placeholder="Optional note, truck, or job context"></div></div>'
    +'<button class="btn-primary" onclick="assetSaveAssignment()">Assign to employee</button>'
    +'<div class="log-meta asset-assignment-help">This uses the existing asset log path, marks the item Checked Out, and makes it appear in that employee\'s My Tools list when their profile/name matches.</div>'
    +'</div>';
  document.body.appendChild(panel);
  return panel;
}

async function assetOpenAssignPanel(tag){
  if(!assetCanManageAssignments()){alert('Manager access required to assign tools.');return;}
  var item=assetBuildInventory()[String(tag||'').toUpperCase()];
  if(!item){alert('Asset not found.');return;}
  var panel=assetEnsureAssignModal();
  var title=document.getElementById('asset-assign-modal-title');
  var meta=document.getElementById('asset-assign-modal-meta');
  var tagInput=document.getElementById('asset-assign-modal-tag');
  var sel=document.getElementById('asset-assign-modal-employee');
  var note=document.getElementById('asset-assign-modal-note');
  if(!panel||!sel)return;
  if(title)title.textContent=item.tag+' — '+(item.asset||'Unnamed asset');
  if(meta)meta.textContent=(item.category||'Other')+(item.status?(', Current status: '+item.status):'')+(item.employee?(', Assigned to '+item.employee):'');
  if(tagInput)tagInput.value=item.tag;
  if(note)note.value='';
  sel.innerHTML='<option value="">Loading employee profiles...</option>';
  panel.style.display='flex';
  var rows=await assetEnsureEmployeeProfiles();
  sel.innerHTML=rows.length?'<option value="">Select employee...</option>'+rows.map(function(x){return '<option value="'+assetHtml(x.name)+'">'+assetHtml(x.name)+(x.role?' — '+assetHtml(x.role):'')+'</option>';}).join(''):'<option value="">No employee profiles found</option>';
  if(item.employee){sel.value=item.employee;}
}
function assetCloseAssignPanel(){
  var modal=document.getElementById('asset-assign-modal');
  if(modal)modal.style.display='none';
}
async function assetSaveAssignment(){
  if(!assetCanManageAssignments()){alert('Manager access required to assign tools.');return;}
  var tag=((document.getElementById('asset-assign-modal-tag')||{}).value||'').toUpperCase();
  var employee=(document.getElementById('asset-assign-modal-employee')||{}).value||'';
  employee=employee.trim();
  if(!tag){alert('Select an asset first.');return;}
  if(!employee){alert('Select an employee profile.');return;}
  var item=assetBuildInventory()[tag];
  if(!item){alert('Asset not found.');return;}
  var note=((document.getElementById('asset-assign-modal-note')||{}).value||'').trim();
  var entryId='asset-assign-'+Date.now();
  var entry={id:entryId,type:'Check Out',status:'Checked Out',tag:tag,asset:item.asset||'',category:item.category||'Other',employee:employee,condition:item.condition||'Good',notes:note||('Assigned to '+employee+' from inventory manager'),date:assetToday(),lastService:item.lastService||'',nextService:item.nextService||'',serviceInterval:item.serviceInterval||'',hours:item.hours||'',ts:Date.now(),createdBy:assetCurrentUserName()};
  var btn=document.querySelector('#asset-assign-modal .btn-primary');
  if(btn){btn.disabled=true;btn.textContent='Assigning...';}
  try{
    await assetSaveEntry(entry);
    pwShowToast('✓ '+tag+' assigned to '+employee,'green');
    assetCloseAssignPanel();
    assetRenderAll();
  }catch(e){console.error(e);hhNotice('Couldn’t save the assignment: '+(e&&e.message||''));}
  finally{if(btn){btn.disabled=false;btn.textContent='Assign to employee';}}
}

function assetEnsureEditPanel(){
  var panel=document.getElementById('asset-edit-panel');
  if(panel)return panel;
  panel=document.createElement('div');
  panel.id='asset-edit-panel';
  panel.className='asset-edit-panel';
  panel.style.display='none';
  panel.innerHTML='<div class="asset-edit-card">'
    +'<div class="asset-assignment-head"><div><div class="section-label">Edit Asset</div><strong id="asset-edit-title">Asset details</strong><span id="asset-edit-meta">Update inventory details without changing the existing audit path.</span></div><button class="btn-secondary asset-mini-btn" onclick="assetCloseEditPanel()">Close</button></div>'
    +'<input type="hidden" id="asset-edit-original-tag">'
    +'<div class="row2"><div class="field-row"><label class="field-label">Asset Tag #</label><input class="field-input" id="asset-edit-tag" type="text" style="text-transform:uppercase" placeholder="WFP-001"></div><div class="field-row"><label class="field-label">Category</label><select class="field-input" id="asset-edit-category"><option>Pressure Washer</option><option>Water Fed Pole</option><option>Ladder</option><option>Drone</option><option>Vehicle</option><option>Safety Gear</option><option>Surface Cleaner</option><option>Other</option></select></div></div>'
    +'<div class="field-row"><label class="field-label">Equipment Name / Description</label><input class="field-input" id="asset-edit-name" type="text" placeholder="Equipment name or description"></div>'
    +'<div class="row2"><div class="field-row"><label class="field-label">Condition</label><select class="field-input" id="asset-edit-condition"><option>New</option><option>Good</option><option>Fair</option><option>Needs Repair</option><option>Damaged</option><option>Missing Parts</option><option>Retired</option></select></div><div class="field-row"><label class="field-label">Notes</label><input class="field-input" id="asset-edit-notes" type="text" placeholder="Storage location, truck, serial number, repair note..."></div></div>'
    +'<button class="btn-primary" onclick="assetSaveEdit()">Save asset changes</button>'
    +'<div class="log-meta asset-assignment-help">Edits are written as an asset audit entry so history is preserved. If the tag number changes, the old tag is superseded by the new tag in inventory views.</div>'
    +'</div>';
  document.body.appendChild(panel);
  return panel;
}
function assetOpenEditPanel(tag){
  if(!assetCanManageAssignments()){alert('Manager access required to edit assets.');return;}
  var item=assetBuildInventory()[String(tag||'').toUpperCase()];
  if(!item){alert('Asset not found.');return;}
  var panel=assetEnsureEditPanel();
  var title=document.getElementById('asset-edit-title');
  var meta=document.getElementById('asset-edit-meta');
  var original=document.getElementById('asset-edit-original-tag');
  var tagInput=document.getElementById('asset-edit-tag');
  var cat=document.getElementById('asset-edit-category');
  var name=document.getElementById('asset-edit-name');
  var cond=document.getElementById('asset-edit-condition');
  var notes=document.getElementById('asset-edit-notes');
  if(title)title.textContent=item.tag+' — '+(item.asset||'Unnamed asset');
  if(meta)meta.textContent=(item.category||'Other')+(item.status?(', '+item.status):'')+(item.employee?(', Assigned to '+item.employee):'');
  if(original)original.value=item.tag;
  if(tagInput)tagInput.value=item.tag;
  if(cat)cat.value=item.category||'Other';
  if(name)name.value=item.asset||'';
  if(cond)cond.value=item.condition||'Good';
  if(notes)notes.value=item.notes||'';
  panel.style.display='flex';
}
function assetCloseEditPanel(){
  var panel=document.getElementById('asset-edit-panel');
  if(panel)panel.style.display='none';
}
async function assetSaveEdit(){
  if(!assetCanManageAssignments()){alert('Manager access required to edit assets.');return;}
  var original=((document.getElementById('asset-edit-original-tag')||{}).value||'').trim().toUpperCase();
  var tag=((document.getElementById('asset-edit-tag')||{}).value||'').trim().toUpperCase();
  var name=((document.getElementById('asset-edit-name')||{}).value||'').trim();
  var category=((document.getElementById('asset-edit-category')||{}).value||'Other').trim();
  var condition=((document.getElementById('asset-edit-condition')||{}).value||'Good').trim();
  var notes=((document.getElementById('asset-edit-notes')||{}).value||'').trim();
  if(!original||!tag||!name){alert('Asset Tag # and Equipment Name / Description are required.');return;}
  var inv=assetBuildInventory();
  var item=inv[original]||{};
  var entryId='asset-edit-'+Date.now();
  var entry={id:entryId,type:'Edit Asset',status:item.status||'Available',tag:tag,previousTag:(tag!==original?original:''),asset:name,category:category,employee:item.employee||'',condition:condition,notes:notes,date:assetToday(),lastService:item.lastService||'',nextService:item.nextService||'',serviceInterval:item.serviceInterval||'',hours:item.hours||'',ts:Date.now(),createdBy:assetCurrentUserName()};
  var btn=document.querySelector('#asset-edit-panel .btn-primary');
  if(btn){btn.disabled=true;btn.textContent='Saving...';}
  try{
    await assetSaveEntry(entry);
    pwShowToast('✓ Asset '+tag+' updated','green');
    assetCloseEditPanel();
    assetRenderAll();
  }catch(e){console.error(e);hhNotice('Couldn’t save the tool changes: '+(e&&e.message||''));}
  finally{if(btn){btn.disabled=false;btn.textContent='Save asset changes';}}
}

function assetRenderInventory(){
  var el=document.getElementById('asset-inventory-list');
  if(!el)return;
  var inv=Object.values(assetBuildInventory()).sort(function(a,b){return a.tag.localeCompare(b.tag);});
  var needle=assetNormalize((document.getElementById('asset-search')||{}).value);
  var status=(document.getElementById('asset-status-filter')||{}).value||'';
  var cat=(document.getElementById('asset-category-filter')||{}).value||'';
  var due=status==='__service'?assetMaintenanceDueItems().reduce(function(m,x){m[x.tag]=1;return m;},{}):null;
  inv=inv.filter(function(i){return (!status||(due?!!due[i.tag]:i.status===status))&&(!cat||i.category===cat)&&assetPassesSearch(i,needle);});
  saRenderInventorySummary();
  saPopulateTags();
  saUpdateDots();
  el.innerHTML=inv.length?saAssetRows(inv):'<div class="m-empty"><strong>No matching assets</strong><span>Try another search or filter.</span></div>';
}

function assetRenderMyTools(){
  var el=document.getElementById('asset-my-tools-list');
  if(!el)return;
  var input=document.getElementById('asset-my-name');
  if(input&&!input.value)input.value=assetCurrentUserName();
  var name=assetNormalize(input?input.value:assetCurrentUserName());
  var inv=Object.values(assetBuildInventory()).filter(function(i){return i.status==='Checked Out'&&(!name||assetNormalize(i.employee).indexOf(name)>=0||name.indexOf(assetNormalize(i.employee))>=0);});
  el.innerHTML=inv.length?saAssetRows(inv,{ret:true}):window.hqEmpty({title:'No tools checked out',text:'Nothing is currently checked out for this name.'});
  // Tools that live on the truck this person drives (their truck is set in the Team Directory).
  var mine=window.hhMyTruck&&window.authUser?(window.hhMyTruck(authUser.uid,input?input.value:assetCurrentUserName()).truck||''):'';
  if(mine){
    var onTruck=Object.values(assetBuildInventory()).filter(function(i){return i.status==='On Truck'&&assetNormalize(i.truck)===assetNormalize(mine);});
    el.insertAdjacentHTML('beforeend','<div class="sa-truck-tools"><h4>'+saIcon('truck',18)+'On your truck <span>'+assetHtml(mine)+'</span></h4>'+(onTruck.length?saAssetRows(onTruck):'<div class="m-empty"><strong>Nothing assigned to '+assetHtml(mine)+' yet</strong><span>A manager can assign tools to it from Inventory.</span></div>')+'</div>');
  }
}

function assetRenderLog(){
  var el=document.getElementById('asset-log-list');
  if(!el)return;
  var entries=assetEntriesNewest();
  var needle=assetNormalize((document.getElementById('asset-log-search')||{}).value);
  var type=(document.getElementById('asset-log-type')||{}).value||'';
  if(type)entries=entries.filter(function(p){return (p.type||'')===type;});
  if(needle){
    entries=entries.filter(function(p){
      var files=(p.files||[]).map(function(f){return f.name||'';}).join(' ');
      return [p.type,p.tag,p.asset,p.employee,p.category,p.condition,p.notes,p.createdBy,files].join(' ').toLowerCase().indexOf(needle)>=0;
    });
  }
  if(!entries.length){el.innerHTML='<div class="m-empty"><strong>No asset entries found</strong><span>Try another search or event type.</span></div>';return;}
  var pages=Math.max(1,Math.ceil(entries.length/saLogPerPage)); if(saLogPage>=pages)saLogPage=pages-1;
  var from=saLogPage*saLogPerPage, shown=entries.slice(from,from+saLogPerPage);
  var tones={'Check Out':'warning','Check In':'success','Assign Truck':'primary','New Asset':'primary','Edit Asset':'secondary','Maintenance':'secondary','Consumable':'primary'};
  el.innerHTML='<div class="m-table-wrap"><table class="m-table sa-table"><thead><tr><th>Asset</th><th>Event</th><th>Employee</th><th>Date</th><th>Condition</th></tr></thead><tbody>'+shown.map(function(p){
    var ic=saCatIcon(p.category);
    return '<tr data-key="'+assetHtml(String(p.id||p.ts||''))+'"><td><div class="sa-prod is-sm"><span class="sa-avatar '+ic[1]+'">'+saIcon(ic[0],20)+'</span><div><strong>'+assetHtml(p.tag||'—')+'</strong><span>'+assetHtml([p.asset,p.createdBy?('by '+p.createdBy):''].filter(Boolean).join(', '))+'</span>'
      +(p.notes?'<span>'+assetHtml(p.notes)+'</span>':'')+assetFileLinks(p.files)+'</div></div></td>'
      +'<td>'+saChip(p.type||'Update',p.status==='Needs Repair'?'error':(tones[p.type]||'primary'))+'</td>'
      +'<td>'+assetHtml(p.employee||p.truck||'—')+'</td><td class="sa-nowrap">'+assetHtml(saShortDate(p.date))+'</td><td>'+assetHtml(p.condition||'—')+'</td></tr>';
  }).join('')+'</tbody></table></div>'
  +'<div class="sa-pager"><label>Rows per page <select onchange="saLogPerPage=+this.value;saLogPage=0;assetRenderLog()">'+[10,25,50].map(function(n){return '<option'+(n===saLogPerPage?' selected':'')+'>'+n+'</option>';}).join('')+'</select></label>'
  +'<span>'+(from+1)+'–'+(from+shown.length)+' of '+entries.length+'</span>'
  +'<button type="button" class="m-icon-btn" aria-label="Previous page" '+(saLogPage<=0?'disabled':'')+' onclick="saLogPage--;assetRenderLog()">'+saIcon('chevron-left',18)+'</button>'
  +'<button type="button" class="m-icon-btn" aria-label="Next page" '+(saLogPage>=pages-1?'disabled':'')+' onclick="saLogPage++;assetRenderLog()">'+saIcon('chevron-right',18)+'</button></div>';
}

// "Used for" sets the tag prefix (WC, PW, GC, GG, TOOL) and suggests a category; the tag stays editable.
function assetSuggestTag(force){
  var el=document.getElementById('a-new-tag'),sel=document.getElementById('a-new-usedfor');
  if(!el||!sel||!window.HHLabels)return;
  if(el.dataset.manual&&!force)return;
  var line=HHLabels.lineFor(sel.value);if(!line)return;
  el.value=HHLabels.nextTag(line.prefix,HHLabels.knownTags());
}
function assetUsedForChanged(){
  var sel=document.getElementById('a-new-usedfor'),cat=document.getElementById('a-new-cat');
  var line=window.HHLabels&&HHLabels.lineFor(sel&&sel.value);
  if(line&&cat)cat.value=line.category;
  var el=document.getElementById('a-new-tag');if(el)el.dataset.manual='';
  assetSuggestTag(true);
}
function assetShowQr(tag){
  if(window.HHLabels){var it=assetBuildInventory()[String(tag||'').toUpperCase()]||{tag:tag};HHLabels.open([it]);return;}
  var payload=location.origin+location.pathname+'#asset='+encodeURIComponent(tag);
  var url='https://api.qrserver.com/v1/create-qr-code/?size=220x220&data='+encodeURIComponent(payload);
  var w=window.open('','assetqr','width=320,height=420');
  if(!w){alert('Popup blocked. Allow popups to view the QR code.');return;}
  w.document.write('<title>Asset QR '+assetHtml(tag)+'</title><body style="font-family:Arial;text-align:center;padding:24px"><h2>'+assetHtml(tag)+'</h2><img src="'+url+'" alt="QR code"><p style="font-size:13px;color:var(--text-muted)">Print and attach this code to the asset.</p><button onclick="window.print()">Print</button></body>');
  w.document.close();
}


function assetConsumableEntries(){return assetEntries().filter(function(e){return e.type==='Consumable';});}
function assetBuildConsumables(){
  var map={};
  assetConsumableEntries().forEach(function(e){
    var key=assetNormalize(e.item||e.asset||e.tag||''); if(!key)return;
    map[key]={id:e.id,item:e.item||e.asset||'',unit:e.unit||'',qty:Number(e.qty||0),threshold:Number(e.threshold||0),notes:e.notes||'',date:e.date||'',ts:e.ts||0,createdBy:e.createdBy||''};
  });
  return Object.values(map).sort(function(a,b){return a.item.localeCompare(b.item);});
}
function assetConsumableClass(i){return Number(i.qty)<=Number(i.threshold)?'pill-red':'pill-green';}
function assetRenderConsumables(){
  var listEl=document.getElementById('asset-consumables-list');
  var summaryEl=document.getElementById('asset-consumables-summary');
  if(!listEl&&!summaryEl)return;
  var items=assetBuildConsumables();
  var low=items.filter(function(i){return Number(i.qty)<=Number(i.threshold);}).length;
  if(summaryEl){summaryEl.innerHTML='<div class="asset-summary-grid"><div><strong>'+items.length+'</strong><span>Items</span></div><div><strong>'+low+'</strong><span>Reorder</span></div><div><strong>'+(items.length-low)+'</strong><span>Stock OK</span></div><div><strong>'+assetEntriesNewest().filter(function(e){return e.type==='Consumable';}).length+'</strong><span>Updates</span></div></div>';}
  if(!listEl)return;
  listEl.innerHTML=items.length?items.map(function(i){
    return '<div class="asset-card hh-v18-consumable-card"><div class="asset-card-main"><div><div class="log-truck">'+assetHtml(i.item||'Consumable')+'</div><div class="log-meta">Qty: '+assetHtml(i.qty)+' '+assetHtml(i.unit||'')+', Reorder at '+assetHtml(i.threshold)+' '+assetHtml(i.unit||'')+(i.date?', Updated '+assetHtml(i.date):'')+'</div>'+(i.notes?'<div class="log-meta">'+assetHtml(i.notes)+'</div>':'')+'</div><div class="asset-card-side"><span class="pill '+assetConsumableClass(i)+'">'+(Number(i.qty)<=Number(i.threshold)?'Reorder':'Stock OK')+'</span></div></div></div>';
  }).join(''):'<div class="empty-state hh-v18-empty"><strong>No consumables tracked yet.</strong><span>Add SH, soap, PPE, hoses, or other shop supplies to start reorder visibility.</span></div>';
}

// ── Screens A: Assets as the template's eCommerce Product List (avatar cell, status chip, row action menu) ──
var saLogPage=0, saLogPerPage=10;
function saIcon(n,s){return typeof window.hhIcon==='function'?window.hhIcon(n,s||20):'';}
function saFillIcons(root){(root||document).querySelectorAll('[data-sa-icon]').forEach(function(el){if(el.querySelector('svg'))return;el.innerHTML=saIcon(el.getAttribute('data-sa-icon'),+(el.getAttribute('data-sa-icon-size')||20));});}
function saCatIcon(cat){
  cat=String(cat||'');
  if(/truck|vehicle/i.test(cat))return ['truck','is-primary'];
  if(/pressure|water|squeegee|scrubber/i.test(cat))return ['waterdrops','is-secondary'];
  if(/safety/i.test(cat))return ['shield-check','is-success'];
  if(/manual|document/i.test(cat))return ['document','is-warning'];
  return ['tool','is-primary'];
}
function saTone(status){
  if(status==='Checked Out'||status==='Check Out')return 'warning';
  if(status==='Needs Repair'||status==='Retired'||status==='Needs Reorder')return 'error';
  if(status==='On Truck')return 'primary';
  if(status==='Unknown')return 'primary';
  return 'success';
}
function saChip(text,tone){return '<span class="sa-chip is-'+tone+'">'+assetHtml(text)+'</span>';}
function saShortDate(d){return d?new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}):'—';}
function saAssetRows(items,opts){
  var mgr=assetCanManageAssignments(), ret=!!(opts&&opts.ret);
  return '<div class="m-table-wrap"><table class="m-table sa-table"><thead><tr><th>Asset</th><th>Assigned to</th><th>Updated</th><th>Condition</th><th>Status</th><th class="m-actions-col">Actions</th></tr></thead><tbody>'+items.map(function(item){
    var ic=saCatIcon(item.category), tag=assetHtml(item.tag);
    var hist=item.history.slice(-6).reverse().map(function(h){
      return '<li><strong>'+assetHtml(h.type||'Update')+'</strong> <span>'+assetHtml(saShortDate(h.date))+(h.employee?', '+assetHtml(h.employee):'')+(h.createdBy?', by '+assetHtml(h.createdBy):'')+'</span></li>';
    }).join('');
    return '<tr class="sa-row" data-tag="'+tag+'"><td><div class="sa-prod"><span class="sa-avatar '+ic[1]+'">'+saIcon(ic[0],24)+'</span><div><strong>'+assetHtml(item.asset||'Unnamed asset')+'</strong><span>'+tag+', '+assetHtml(item.category||'Other')+'</span></div></div></td>'
      +'<td>'+(item.truck&&item.status==='On Truck'?'<span class="sa-person sa-on-truck"><span class="m-avatar">'+saIcon('truck',16)+'</span>'+assetHtml(item.truck)+'</span>':item.employee?'<span class="sa-person"><span class="m-avatar">'+assetHtml(String(item.employee).trim().charAt(0).toUpperCase())+'</span>'+assetHtml(item.employee)+'</span>':'<span class="m-muted">—</span>')+'</td>'
      +'<td class="sa-nowrap">'+assetHtml(saShortDate(item.lastDate))+'</td>'
      +'<td>'+assetHtml(item.condition||'—')+'</td>'
      +'<td>'+saChip(item.status||'Unknown',saTone(item.status))+'</td>'
      +'<td class="m-actions-col">'+(ret&&item.status==='Checked Out'?'<button type="button" class="btn-secondary hq-return-btn" onclick="assetQuickReturn(&quot;'+tag+'&quot;)">Return</button>':'')+'<button type="button" class="m-icon-btn sa-menu-btn" aria-label="Actions for '+tag+'" aria-haspopup="menu" onclick="saOpenRowMenu(event,&quot;'+tag+'&quot;,'+(mgr?1:0)+')">'+saIcon('menu-dots',20)+'</button></td></tr>'
      +'<tr class="sa-detail" data-detail-for="'+tag+'" hidden><td colspan="6"><div class="sa-detail-grid"><div>'
        +(item.notes?'<p class="m-muted">'+assetHtml(item.notes)+'</p>':'')+assetMaintenanceHtml(item)+assetFileLinks(item.files)+'</div>'
        +'<div><div class="sa-detail-title">Assignment / audit history</div><ul class="sa-history">'+hist+'</ul></div></div></td></tr>';
  }).join('')+'</tbody></table></div>';
}
function saCloseRowMenu(){var m=document.getElementById('sa-row-menu');if(m)m.hidden=true;}
function saOpenRowMenu(ev,tag,mgr){
  ev.stopPropagation();
  var m=document.getElementById('sa-row-menu');
  if(!m){m=document.createElement('div');m.id='sa-row-menu';m.className='sa-menu';m.setAttribute('role','menu');document.body.appendChild(m);
    document.addEventListener('click',saCloseRowMenu);window.addEventListener('scroll',saCloseRowMenu,true);window.addEventListener('resize',saCloseRowMenu);}
  var t=assetHtml(tag), items=[];
  if(mgr){items.push(['pen-new','Edit asset','assetOpenEditPanel(&quot;'+t+'&quot;)']);items.push(['user-plus','Assign to employee','assetOpenAssignPanel(&quot;'+t+'&quot;)']);items.push(['truck','Assign to truck','assetOpenTruckPanel(&quot;'+t+'&quot;)']);items.push(['settings','Log maintenance','assetLogMaintenanceFor(&quot;'+t+'&quot;)']);}
  items.push(['history','History and files','saToggleDetail(&quot;'+t+'&quot;)']);
  items.push(['qr-code','QR code','assetShowQr(&quot;'+t+'&quot;)']);
  m.innerHTML=items.map(function(i){return '<button type="button" role="menuitem" onclick="saCloseRowMenu();'+i[2]+'">'+saIcon(i[0],18)+'<span>'+i[1]+'</span></button>';}).join('');
  m.hidden=false;
  var r=ev.currentTarget.getBoundingClientRect(), w=m.offsetWidth, h=m.offsetHeight;
  var top=r.bottom+4; if(top+h>window.innerHeight-8)top=Math.max(8,r.top-h-4);
  m.style.top=top+'px'; m.style.left=Math.max(8,Math.min(window.innerWidth-w-8,r.right-w))+'px';
}
function saToggleDetail(tag){
  document.querySelectorAll('.sa-detail').forEach(function(row){if(row.getAttribute('data-detail-for')===tag)row.hidden=!row.hidden;});
}
function saRenderInventorySummary(){
  var el=document.getElementById('asset-inventory-summary'); if(!el)return;
  var all=Object.values(assetBuildInventory());
  var counts=all.reduce(function(a,i){a[i.status]=(a[i.status]||0)+1;return a;},{});
  var cur=(document.getElementById('asset-status-filter')||{}).value||'';
  var tiles=[['','Total assets',all.length,'tool','primary'],['Available','Available',counts['Available']||0,'check','success'],['Checked Out','Checked out',counts['Checked Out']||0,'user','warning'],['On Truck','On a truck',counts['On Truck']||0,'truck','primary'],['Needs Repair','Needs repair',counts['Needs Repair']||0,'alert-triangle','error']];
  el.innerHTML=tiles.map(function(t){return '<button type="button" class="sa-tile is-'+t[4]+(cur===t[0]?' is-active':'')+'" onclick="saFilterStatus(&quot;'+t[0]+'&quot;)"><span class="sa-tile-ic">'+saIcon(t[3],22)+'</span><span class="sa-tile-txt"><strong>'+t[2]+'</strong><span>'+t[1]+'</span></span></button>';}).join('');
}
function saFilterStatus(v){var s=document.getElementById('asset-status-filter');if(s){s.value=v;assetRenderInventory();}}
function saPopulateTags(){
  var dl=document.getElementById('sa-tag-options'); if(!dl)return;
  dl.innerHTML=Object.values(assetBuildInventory()).sort(function(a,b){return a.tag.localeCompare(b.tag);}).map(function(i){return '<option value="'+assetHtml(i.tag)+'">'+assetHtml((i.asset||'')+(i.status?', '+i.status:''))+'</option>';}).join('');
}
function saUpdateDots(){
  document.querySelectorAll('[data-sa-dot-for]').forEach(function(dot){
    var sel=document.getElementById(dot.getAttribute('data-sa-dot-for')); if(!sel)return;
    var v=sel.value||'', tone=/repair|damaged|missing|poor|retired/i.test(v)?'error':/checked out|fair/i.test(v)?'warning':'success';
    dot.className='sa-dot is-'+tone;
  });
}
document.addEventListener('DOMContentLoaded',function(){
  saFillIcons(document.getElementById('assets'));
  ['a-cond-out','a-cond-in','a-new-status'].forEach(function(id){var el=document.getElementById(id);if(el)el.addEventListener('change',saUpdateDots);});
  saUpdateDots();
  var tagOut=document.getElementById('a-tag-out');
  if(tagOut)tagOut.addEventListener('change',function(){
    var item=assetBuildInventory()[tagOut.value.trim().toUpperCase()], eq=document.getElementById('a-equip-out');
    if(item&&eq&&!eq.value)eq.value=item.asset||'';
  });
  // Opening Assets from the sidebar starts the live data, as the old home tile did.
  var hook=setInterval(function(){
    if(typeof window.goTo==='function'&&!window.goTo.__saScreens){
      var prior=window.goTo;
      window.goTo=function(id){var r=prior.apply(this,arguments);
        if(id==='assets')setTimeout(function(){assetStartLive();assetPrefillUser();},60);
        if(id==='pwlog'&&typeof pwRender==='function')setTimeout(pwRender,60);
        return r;};
      for(var k in prior)if(prior.hasOwnProperty(k))window.goTo[k]=prior[k];
      window.goTo.__saScreens=true; clearInterval(hook);
    }
  },100);
});

// Start live sync automatically when Asset Tracker opens.
document.addEventListener('DOMContentLoaded',function(){
  assetPrefillUser();
  var card=document.querySelector(".tool-card[onclick*=\"assets\"]");
  if(card){card.addEventListener('click',function(){setTimeout(function(){assetTab('check-out');assetStartLive();},250);});}
});



// ═══════════════════════════
// ADMIN Hero HQ
// ═══════════════════════════
function adminDashHtml(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function adminDashSet(id,value){var el=document.getElementById(id);if(el)el.textContent=value;}
function adminDashMiniRow(title,meta,badge){
  return '<div class="admin-mini-row"><div class="admin-mini-main"><div class="admin-mini-title">'+adminDashHtml(title)+'</div><div class="admin-mini-meta">'+adminDashHtml(meta)+'</div></div>'+(badge?'<span class="pill '+adminDashHtml(badge.cls||'pill-amber')+'">'+adminDashHtml(badge.text||'')+'</span>':'')+'</div>';
}
function adminDashEmpty(text){return '<div class="admin-mini-empty">'+adminDashHtml(text)+'</div>';}
var hh51DashCache={ann:null,annTs:0,inspections:null,inspectionsTs:0,assetLog:null,assetLogTs:0};
var hh51DashPending={};
function hh51CacheFresh(ts,ttl){return ts&&(Date.now()-ts)<ttl;}
// Reads a whole table at most once per `ttl` ms, for the dashboards. `url` is the table name.
function hh51FetchJsonCached(key,url,ttl){
  var now=Date.now();
  // Before sign-in there is nothing to read; don't remember that empty answer for after sign-in.
  if(!window.authUser)return Promise.resolve({});
  if(hh51DashCache[key]&&hh51CacheFresh(hh51DashCache[key+'Ts'],ttl))return Promise.resolve(hh51DashCache[key]);
  if(hh51DashPending[key])return hh51DashPending[key];
  hh51DashPending[key]=HubDB.getMap(url).then(function(data){hh51DashCache[key]=data||{};hh51DashCache[key+'Ts']=Date.now();return hh51DashCache[key];}).catch(function(e){throw e;}).finally(function(){hh51DashPending[key]=null;});
  return hh51DashPending[key];
}
function hh51ResetDashCache(){hh51DashCache.annTs=0;hh51DashCache.inspectionsTs=0;hh51DashCache.assetLogTs=0;}
// Admin Panel lists (Currently Checked Out, Needs Attention, Recent Asset Activity) follow hub_asset_events live.
// One subscription at a time; it stops itself once the Admin Panel is no longer the open screen.
var hhAdminAssetLive=null, hhAdminAssetTimer=null;
function hhAdminScreenOpen(){var a=document.getElementById('admin');return !!(a&&a.classList.contains('active'));}
function hhAdminStopAssetLive(){clearTimeout(hhAdminAssetTimer);if(hhAdminAssetLive){try{hhAdminAssetLive();}catch(e){}hhAdminAssetLive=null;}}
function hhAdminStartAssetLive(){
  if(hhAdminAssetLive||!window.HubDB||!window.authUser)return;
  hhAdminAssetLive=HubDB.subscribe('hub_asset_events',function(){
    clearTimeout(hhAdminAssetTimer);
    hhAdminAssetTimer=setTimeout(function(){
      if(!hhAdminScreenOpen()){hhAdminStopAssetLive();return;}
      try{hh51DashCache.assetLogTs=0;}catch(e){}
      // The Assets screen's own live stream (if running) already reloads the log and re-renders this panel.
      if(typeof assetLiveStream!=='undefined'&&assetLiveStream)return;
      assetRender();
    },300);
  });
}
try{window.hhAdminStopAssetLive=hhAdminStopAssetLive;}catch(e){}
async function adminDashboardLoad(){
  if(!document.getElementById('admin-dashboard-section'))return;
  if(hhAdminScreenOpen())hhAdminStartAssetLive();
  try{
    if(!assetLatestData){await assetRender();}
    var inventory=Object.values(assetBuildInventory());
    var checked=inventory.filter(function(i){return i.status==='Checked Out';});
    var repair=inventory.filter(function(i){return i.status==='Needs Repair';});
    adminDashSet('ad-assets-out',checked.length);
    adminDashSet('ad-assets-repair',repair.length);

    var unread='0';
    try{
      if(typeof window.hhAnnUnread==='function'&&window.annItems&&window.annItems.length)unread=window.hhAnnUnread();
      else{
      var ann=await hh51FetchJsonCached('ann','hub_announcements',30000);
      var last=parseInt(localStorage.getItem('wh-ann-last')||'0');
      unread=Object.values(ann||{}).filter(function(a){return (a.ts||0)>last&&!(a.expiresTs&&a.expiresTs<Date.now());}).length;
      }
    }catch(e){unread='—';}
    adminDashSet('ad-announcements',unread);

    var pending='—';
    try{ if(typeof window.whTimeOffStats==='function'){pending=window.whTimeOffStats().pending;} }catch(e){}
    adminDashSet('ad-timeoff',pending);

    var checkedEl=document.getElementById('ad-checked-list');
    if(checkedEl){
      checkedEl.innerHTML=checked.length?checked.slice(0,6).map(function(i){return adminDashMiniRow(i.tag+' — '+(i.asset||'Asset'), 'Held by '+(i.employee||'not recorded')+(i.lastDate?', '+i.lastDate:''), {text:'Out',cls:'pill-amber'});}).join(''):adminDashEmpty('No assets are currently checked out.');
    }
    var repairEl=document.getElementById('ad-repair-list');
    if(repairEl){
      repairEl.innerHTML=repair.length?repair.slice(0,6).map(function(i){return adminDashMiniRow(i.tag+' — '+(i.asset||'Asset'), (i.notes||i.condition||'Needs review')+(i.lastDate?', '+i.lastDate:''), {text:'Repair',cls:'pill-red'});}).join(''):adminDashEmpty('No assets currently need repair.');
    }
    var activityEl=document.getElementById('ad-activity-list');
    if(activityEl){
      var recent=assetEntriesNewest().filter(function(e){return e.type!=='Debug';}).slice(0,7);
      activityEl.innerHTML=recent.length?recent.map(function(e){return adminDashMiniRow((e.type||'Update')+', '+(e.tag||'No tag'), (e.employee||e.createdBy||'Unknown')+(e.date?', '+e.date:''), {text:e.status||'',cls:assetStatusClass(e.status||'Available')});}).join(''):adminDashEmpty('No asset activity yet.');
    }
  }catch(e){console.error('Admin dashboard failed',e);adminDashSet('ad-assets-out','—');adminDashSet('ad-assets-repair','—');}
}

// Keep dashboard fresh when live asset data changes.
(function(){
  var oldRenderAll=window.assetRenderAll||assetRenderAll;
  window.assetRenderAll=function(){oldRenderAll();if(document.getElementById('admin')&&document.getElementById('admin').classList.contains('active'))adminDashboardLoad();};
})();



// ── VIEWPORT FIX (Safari) ──
function fixVH(){
  var vh=window.innerHeight*0.01;
  document.documentElement.style.setProperty('--vh',vh+'px');
  // Also directly fix teamchat height
  var tc=document.getElementById('teamchat');
  if(tc&&tc.style.display!=='none')tc.style.height=window.innerHeight+'px';
}
fixVH();
window.addEventListener('resize',fixVH);
window.addEventListener('orientationchange',function(){setTimeout(fixVH,200);});

// ── CLOCK ──
function hubClock(){
  var now=new Date();
  var h=now.getHours(),m=now.getMinutes();
  var ampm=h>=12?'PM':'AM';
  h=h%12||12;
  var el=document.getElementById('hub-clock');
  var del=document.getElementById('hub-date');
  if(el)el.textContent=(h<10?'0':'')+h+':'+(m<10?'0':'')+m+' '+ampm;
  if(del){
    var days=['SUN','MON','TUE','WED','THU','FRI','SAT'];
    var months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    del.textContent=days[now.getDay()]+' '+months[now.getMonth()]+' '+now.getDate();
  }
}
hubClock();
setInterval(hubClock,1000);

// ── GREETING ──

function hhStableCurrentUser(){
  try {
    return (typeof hh50GetUser==='function' ? hh50GetUser() : null) || window.currentUser || window.authUser || (typeof authUser!=='undefined' ? authUser : null) || null;
  } catch(e){ return window.currentUser || window.authUser || null; }
}
function hhStableCurrentName(){
  var u=hhStableCurrentUser();
  var name=(u&&(u.username||u.name||u.displayName))||'';
  try { name = name || localStorage.getItem('username') || localStorage.getItem('wh-chat-user') || sessionStorage.getItem('username') || sessionStorage.getItem('wh-chat-user') || ''; } catch(e){}
  return name;
}

function hubGreeting(){
  var el=document.getElementById('hub-greeting');
  var ed=document.getElementById('ed-greeting');
  var name=(typeof hhStableCurrentName==='function'&&hhStableCurrentName())||'';
  var h=new Date().getHours();
  var greeting=h<12?'Good morning':(h<18?'Good afternoon':'Good evening');
  if(el)el.textContent=greeting+', '+(name||'there');
  if(ed)ed.textContent=greeting+', '+(name||'there');
};

// ── RIPPLE on tile tap ──
document.addEventListener('click',function(e){
  var card=e.target.closest('.tool-card');
  if(!card)return;
  var r=document.createElement('span');
  r.className='ripple';
  var rect=card.getBoundingClientRect();
  var size=Math.max(rect.width,rect.height)*2;
  r.style.cssText='width:'+size+'px;height:'+size+'px;left:'+(e.clientX-rect.left-size/2)+'px;top:'+(e.clientY-rect.top-size/2)+'px';
  card.appendChild(r);
  setTimeout(function(){r.remove();},600);
});

// ── UNREAD BADGE on home chat tile ──


// Hero HQ v76 - Mobile bottom navigation badges.
// Uses values already loaded for dashboard cards; no additional database reads.
// Unread Team Chat messages: a count on the menu's Team Chat item (and a dot on the phone menu button).
function hubUpdateChatBadge(){
  if(!window.tcMessages)return;
  var me=(window.authUser&&window.authUser.username)||window.tcUser||'';
  var root=document.getElementById('teamchat');
  // The conversation itself on screen, not just the chat list (tcChatVisible below).
  var onChat=window.tcChatVisible?window.tcChatVisible():!!(root&&root.classList.contains('active')&&document.visibilityState!=='hidden');
  var total=0;
  (window.TC_CHANNELS_REF||[]).forEach(function(ch){
    if(ch.isSettings)return;
    if(onChat&&ch.id===window.tcCurrentChannel)return;
    var msgs=(window.tcMessages||{})[ch.id]||[];
    var last=(window.tcLastSeen||{})[ch.id]||0;
    total+=msgs.filter(function(m){return m.ts>last&&m.sender!==me&&!m.pending&&!m.deleted;}).length;
  });
  if(window.tcDmList)window.tcDmList().forEach(function(d){if(!(onChat&&d.id===window.tcCurrentChannel))total+=d.unread;});
  if(window.tcGroupList)window.tcGroupList().forEach(function(d){if(!(onChat&&d.id===window.tcCurrentChannel))total+=d.unread;});
  if(window.tcProjectList)window.tcProjectList().forEach(function(d){if(d.status==='active'&&!(onChat&&d.id===window.tcCurrentChannel))total+=d.unread;});
  var label=total>99?'99+':String(total);
  // The menu paints the count (js/layout.js hhNavCount).
  if(window.hhNavCount)window.hhNavCount('teamchat',total);
  var mb=document.getElementById('m-menu-btn');
  if(mb)mb.classList.toggle('has-unread',total>0);
  var legacy=document.getElementById('home-chat-badge');
  if(legacy){legacy.textContent=label;legacy.style.display=total?'flex':'none';}
}
setInterval(hubUpdateChatBadge,3000);

// ── INIT ──
tuCalc();

// Default today's date in date fields
const today=new Date().toISOString().split('T')[0];
['a-date-out','a-date-in','pw-start-date','pw-end-date'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=today;});

// ═══════════════════════════
// TEAM CHAT
// ═══════════════════════════
(function(){
// Names offered for @mentions: everyone on the staff list, loaded when chat opens.
let TC_NAMES=[];
const TC_CHANNELS=[{id:'general',label:'General',icon:'💬'},{id:'jobs',label:'Jobs',icon:'🪟'},{id:'scheduling',label:'Scheduling',icon:'📅'},{id:'sales',label:'Sales',icon:'💰'},{id:'touchup',label:'Touch up',icon:'🔧'},{id:'supplies',label:'Supplies',icon:'📦'},{id:'settings',label:'Settings',icon:'⚙️',isSettings:true}];
const TC_EMOJIS=['👍','❤️','😂','🔥','✅','👀','💪','🙌'];
const TC_COLORS=['#0074BA','#6A4BC4','#0B7A65','#9A5B00','#C9306A','#3F51B5','#00639F','#0E6E7A'];

let tcUser='',tcChannel='general',tcMessages={},tcLastSeen={},tcOnline=[],tcPickerMsgId=null;
let tcPollTimer=null,tcOnlineInterval=null,tcDrafts={};
// Direct messages: one-to-one conversations in hub_direct_messages, readable only by the two people (database rules).
// Each conversation behaves like a channel with the id "dm-<their user id>".
let TC_STAFF=[],tcDms={};
function tcIsDm(id){return /^dm-/.test(id||'');}
function tcDmUid(id){return String(id||'').slice(3);}
function tcMyUid(){return (window.authUser&&window.authUser.uid)||'';}
function tcStaffName(uid){var s=TC_STAFF.filter(function(x){return x.user_id===uid;})[0];return s?s.display_name:'';}
function tcDmName(id){var uid=tcDmUid(id);return tcStaffName(uid)||((tcDms[uid]||{}).name)||'Direct message';}
window.tcDmName=tcDmName;
window.tcStaffForDm=function(){var me=tcMyUid();return TC_STAFF.filter(function(x){return x.active&&x.user_id&&x.user_id!==me;});};
// Conversations newest first, with the last message and how many are unread.
window.tcDmList=function(){
  return Object.keys(tcDms).map(function(uid){
    var id='dm-'+uid,msgs=tcMessages[id]||[],last=msgs[msgs.length-1];
    return {id:id,uid:uid,name:tcDmName(id),last:last,ts:last?last.ts:(tcDms[uid].ts||0),unread:msgs.filter(function(m){return m.unread;}).length};
  }).sort(function(a,b){return b.ts-a.ts;});
};
// Group messages: named groups in hub_chat_groups; only members can read them. Each behaves like a channel "gr-<id>".
let tcGroups={};
function tcIsGr(id){return /^gr-/.test(id||'');}
function tcGrId(id){return String(id||'').slice(3);}
function tcIsPrivate(id){return tcIsDm(id)||tcIsGr(id);}
function tcGroupName(id){return ((tcGroups[tcGrId(id)]||{}).name)||'Group';}
window.tcGroupName=tcGroupName;
window.tcGroupMembers=function(id){var g=tcGroups[tcGrId(id)];return g?g.members.map(function(u){return {uid:u,name:tcStaffName(u)||'Former teammate'};}):[];};
window.tcGroupList=function(){
  return Object.keys(tcGroups).map(function(gid){
    var id='gr-'+gid,g=tcGroups[gid],msgs=tcMessages[id]||[],last=msgs[msgs.length-1],seen=tcLastSeen[id]||0;
    return {id:id,name:g.name,members:g.members,last:last,ts:last?last.ts:g.ts,unread:msgs.filter(function(m){return m.ts>seen&&m.sender!==tcUser&&!m.pending&&!m.deleted;}).length};
  }).sort(function(a,b){return b.ts-a.ts;});
};
async function tcLoadGroups(){
  var me=tcMyUid();if(!me)return;
  var gr=await HubDB.client.from('hub_chat_groups').select('id, name, created_at');
  if(gr.error){console.warn('Hero HQ: loading groups failed',gr.error.message);return;}
  var mem=await HubDB.client.from('hub_chat_group_members').select('group_id, user_id');
  var next={};
  (gr.data||[]).forEach(function(g){next[g.id]={id:g.id,name:g.name,ts:Date.parse(g.created_at)||0,members:[]};});
  ((mem&&mem.data)||[]).forEach(function(m){if(next[m.group_id])next[m.group_id].members.push(m.user_id);});
  Object.keys(next).forEach(function(gid){if(next[gid].members.indexOf(me)<0)delete next[gid];});   // only groups you're in
  var fresh=Object.keys(next).filter(function(gid){return !tcGroups[gid];});
  tcGroups=next;
  // A group someone else just added you to starts fully unread; the ones you had at sign-in start read.
  fresh.forEach(function(gid){var id='gr-'+gid;if(tcLastSeen[id]==null)tcLastSeen[id]=tcGroupsLoaded?0:Date.now();});
  tcGroupsLoaded=true;
  if(tcIsGr(tcChannel)&&!tcGroups[tcGrId(tcChannel)])window._tcSetCh('general');   // left or removed
  await Promise.all(fresh.map(function(gid){return tcFetchChannel('gr-'+gid);}));
  tcRenderTabs();
  if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
}
var tcGroupsLoaded=false;
function tcRpcError(res){return res&&res.error?(res.error.message||'Something went wrong'):'';}
window.tcGroupCreate=async function(name,uids){
  var res=await HubDB.client.rpc('hub_group_create',{p_name:name,p_members:uids});
  var err=tcRpcError(res);if(err)throw new Error(err);
  await tcLoadGroups();
  tcLastSeen['gr-'+res.data]=Date.now();
  window._tcSetCh('gr-'+res.data);
  return res.data;
};
window.tcGroupAdd=async function(id,uids){var res=await HubDB.client.rpc('hub_group_add',{p_group:tcGrId(id),p_members:uids});var err=tcRpcError(res);if(err)throw new Error(err);await tcLoadGroups();};
window.tcGroupRename=async function(id,name){var res=await HubDB.client.rpc('hub_group_rename',{p_group:tcGrId(id),p_name:name});var err=tcRpcError(res);if(err)throw new Error(err);await tcLoadGroups();};
window.tcGroupLeave=async function(id){var res=await HubDB.client.rpc('hub_group_leave',{p_group:tcGrId(id)});var err=tcRpcError(res);if(err)throw new Error(err);delete tcMessages[id];await tcLoadGroups();window._tcSetCh('general');};
// Project channels: hub_chat_projects (managers make and archive them); messages live in hub_messages as "pj-<id>",
// so they work like the team channels (everyone can read and post, @mentions, reactions).
let tcProjects={},tcProjectsLoaded=false;
function tcIsPj(id){return /^pj-/.test(id||'');}
function tcProject(id){return tcProjects[String(id||'').slice(3)]||null;}
function tcProjectActive(id){var p=tcProject(id);return !!(p&&p.status==='active');}
window.tcProject=tcProject;
window.tcProjectList=function(){
  return Object.keys(tcProjects).map(function(pid){
    var id='pj-'+pid,p=tcProjects[pid],msgs=tcMessages[id]||[],last=msgs[msgs.length-1],seen=tcLastSeen[id]||0;
    return {id:id,name:p.name,location:p.location,status:p.status,members:p.members||[],mine:(p.members||[]).indexOf(tcMyUid())>=0,last:last,ts:last?last.ts:p.ts,unread:msgs.filter(function(m){return m.ts>seen&&m.sender!==tcUser&&!m.pending&&!m.deleted;}).length};
  }).sort(function(a,b){return (b.mine-a.mine)||(b.ts-a.ts);});   // your projects first
};
async function tcLoadProjects(){
  var res=await HubDB.client.from('hub_chat_projects').select('id, name, location, status, created_at');
  if(res.error){console.warn('Hero HQ: loading projects failed',res.error.message);return;}
  var next={};(res.data||[]).forEach(function(p){next[p.id]={id:p.id,name:p.name,location:p.location||'',status:p.status,ts:Date.parse(p.created_at)||0,members:[]};});
  var mem=await HubDB.client.from('hub_chat_project_members').select('project_id, user_id');
  ((mem&&mem.data)||[]).forEach(function(m){if(next[m.project_id])next[m.project_id].members.push(m.user_id);});
  var fresh=Object.keys(next).filter(function(pid){return !tcProjects[pid];});
  tcProjects=next;
  fresh.forEach(function(pid){var id='pj-'+pid;if(tcLastSeen[id]==null)tcLastSeen[id]=tcProjectsLoaded?0:Date.now();});
  tcProjectsLoaded=true;
  await Promise.all(fresh.map(function(pid){return tcFetchChannel('pj-'+pid);}));
  tcApplyArchived();tcRenderTabs();
  if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
}
window.tcProjectMembers=function(id){var p=tcProject(id);return p?(p.members||[]).map(function(u){return {uid:u,name:tcStaffName(u)||'Former teammate'};}).sort(function(a,b){return a.name.localeCompare(b.name);}):[];};
window.tcStaffAll=function(){return TC_STAFF.filter(function(x){return x.active&&x.user_id;});};
window.tcProjectTeam=async function(id,add,remove){
  var res=await HubDB.client.rpc('hub_project_team',{p_project:String(id).replace(/^pj-/,''),p_add:add||[],p_remove:remove||[]});
  if(res.error)throw new Error(res.error.message);
  await tcLoadProjects();
};
window.tcProjectSave=async function(id,name,location,status){
  var res=await HubDB.client.rpc('hub_project_save',{p_id:id?String(id).replace(/^pj-/,''):null,p_name:name,p_location:location||'',p_status:status||'active'});
  if(res.error)throw new Error(res.error.message);
  await tcLoadProjects();
  return 'pj-'+res.data;
};
// An archived project can be read but not posted in.
function tcApplyArchived(){
  var bar=document.getElementById('tc-inputbar'),inp=document.getElementById('tc-input');if(!bar||!inp)return;
  var off=tcIsPj(tcChannel)&&!tcProjectActive(tcChannel);
  bar.classList.toggle('is-archived',off);inp.disabled=off;
  inp.placeholder=off?'This project is archived':'Message '+tcConvName(tcChannel);
}
function tcConvName(id){
  if(tcIsPj(id))return (tcProject(id)||{}).name||'the project';
  if(tcIsGr(id))return tcGroupName(id);
  if(tcIsDm(id))return tcDmName(id);
  var c=TC_CHANNELS.filter(function(x){return x.id===id;})[0];return c?c.label:'the team';
}
// Edit and delete (migration chat_edit_delete): a row carries edited_at / deleted_at; a deleted one keeps its place
// with blank text, no photos and no reactions, and never counts as unread.
function tcRowFlags(r){return {senderId:r.sender_id||'',edited:!!r.edited_at,deleted:!!r.deleted_at};}
function tcDmRow(r){var me=tcMyUid();return Object.assign({id:r.id,sender:r.sender_id===me?tcUser:(tcStaffName(r.sender_id)||r.sender),text:r.deleted_at?'':(r.text||''),attachments:r.deleted_at?[]:(r.attachments||[]),ts:Date.parse(r.created_at),reactions:{},unread:r.recipient_id===me&&!r.read_at&&!r.deleted_at},tcRowFlags(r));}
// Every conversation this person is in (the latest 500 messages), grouped by the other person.
async function tcLoadDms(){
  var me=tcMyUid();if(!me)return;
  var res=await HubDB.client.from('hub_direct_messages').select('*').order('created_at',{ascending:false}).limit(500);
  if(res.error){console.warn('Hero HQ: loading direct messages failed',res.error.message);return;}
  var by={};
  (res.data||[]).forEach(function(r){var other=r.sender_id===me?r.recipient_id:r.sender_id;(by[other]=by[other]||[]).push(r);});
  Object.keys(by).forEach(function(uid){
    var id='dm-'+uid;
    if(!tcDms[uid])tcDms[uid]={uid:uid,name:tcStaffName(uid)||by[uid].filter(function(r){return r.sender_id===uid;}).map(function(r){return r.sender;})[0]||''};
    var remote=by[uid].slice().reverse().map(tcDmRow),ids=remote.map(function(m){return m.id;});
    var pending=(tcMessages[id]||[]).filter(function(m){return m.pending&&ids.indexOf(m.id)<0;});
    tcMessages[id]=remote.concat(pending);
    if(id===tcChannel&&tcChatVisible())tcDmMarkRead(id);
  });
  if(tcIsDm(tcChannel))tcRenderMessages();
  tcRenderTabs();
  if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
}
function tcDmMarkRead(id){
  if(id===tcChannel)tcSendRead(id);
  var msgs=tcMessages[id]||[],any=false;
  msgs.forEach(function(m){if(m.unread){m.unread=false;any=true;}});
  if(any){HubDB.client.rpc('hub_dm_mark_read',{p_other:tcDmUid(id)}).then(function(){},function(){});if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();}
}
// Expose for home badge
window.tcMessages=tcMessages;
window.tcLastSeen=tcLastSeen;
window.TC_CHANNELS_REF=TC_CHANNELS;
Object.defineProperty(window,'tcCurrentChannel',{get:function(){return tcChannel;},configurable:true});

function tcEsc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
// Is the conversation on screen and the page in front of the person? Only then do arriving messages count as read.
// On a phone, a folded Duo or an iPad the chat screen shows either the list or the conversation (#teamchat.m-chat-reading,
// js/layout.js); while the list is up the conversation pane is hidden, so nothing in it has been seen.
function tcChatVisible(){
  var r=document.getElementById('teamchat');
  if(!(r&&r.classList.contains('active')&&document.visibilityState!=='hidden'))return false;
  var pane=r.querySelector('.m-chat-pane');
  return !pane||pane.getClientRects().length>0;
}
window.tcChatVisible=tcChatVisible;
// Opens one conversation in front of the person, from anywhere (a notification, the in-app toast): the chat screen,
// that conversation, and on narrow screens the conversation view instead of the list.
window.tcOpenConv=function(chId){
  if(!chId)return;
  var r=document.getElementById('teamchat');
  if(typeof window.goTo==='function'&&!(r&&r.classList.contains('active')))window.goTo('teamchat');
  r=document.getElementById('teamchat');
  if(!(r&&r.classList.contains('active')))return;
  if(window._tcSetCh)window._tcSetCh(chId);
  r.classList.add('m-chat-reading');
  if(window.hhPaintChatList)try{window.hhPaintChatList();}catch(e){}
  if(tcChatVisible()){tcMarkRead(chId);if(tcIsDm(chId))tcDmMarkRead(chId);}
};
// Read markers survive a reload, per person, so the unread counts are real.
function tcSeenKey(){return 'hh-chat-seen-'+(((window.authUser||{}).uid)||tcUser||'');}
function tcSaveSeen(){try{localStorage.setItem(tcSeenKey(),JSON.stringify(tcLastSeen));}catch(e){}}
function tcMarkRead(chId){if(!chId||chId==='settings')return;var msgs=tcMessages[chId]||[];var last=msgs.length?msgs[msgs.length-1].ts:0;tcLastSeen[chId]=Math.max(Date.now(),last);tcSaveSeen();if(chId===tcChannel)tcSendRead(chId);}
// ── Conversation keys, read receipts and pins (hub_chat_reads / hub_chat_pins) ──
// A conversation's key: a team or project channel is its channel name; a DM is "dm:" + both user ids sorted;
// a group is "g:" + its id.
function tcConvKey(id){
  id=String(id||'');
  if(tcIsDm(id)){var pair=[tcMyUid(),tcDmUid(id)].sort();return 'dm:'+pair[0]+':'+pair[1];}
  if(tcIsGr(id))return 'g:'+tcGrId(id);
  return id;
}
window.tcConvKey=tcConvKey;
var tcReads={},tcReadSent={},tcPins={};
// Tell everyone you've read up to now, when the conversation is open in front of you and something new is there.
function tcSendRead(chId){
  if(!chId||chId==='settings'||chId!==tcChannel||!tcChatVisible()||!tcMyUid())return;
  var msgs=(tcMessages[chId]||[]).filter(function(m){return !m.pending;}),last=msgs.length?msgs[msgs.length-1].ts:0;
  var conv=tcConvKey(chId);
  if(tcReadSent[conv]!=null&&tcReadSent[conv]>=last)return;
  tcReadSent[conv]=last;
  (tcReads[conv]=tcReads[conv]||{})[tcMyUid()]=Date.now();
  try{HubDB.client.rpc('hub_chat_mark_read',{p_conv:conv}).then(function(r){if(r&&r.error)tcReadSent[conv]=null;},function(){tcReadSent[conv]=null;});}catch(e){}
}
async function tcLoadReads(chId){
  var conv=tcConvKey(chId);
  try{
    var res=await HubDB.client.from('hub_chat_reads').select('conv, user_id, read_at').eq('conv',conv);
    if(res.error)return;
    var map={};(res.data||[]).forEach(function(r){map[r.user_id]=Date.parse(r.read_at)||0;});
    var mine=(tcReads[conv]||{})[tcMyUid()];if(mine&&!(map[tcMyUid()]>mine))map[tcMyUid()]=mine;
    tcReads[conv]=map;
    if(chId===tcChannel)tcRenderMessages();
  }catch(e){}
}
async function tcLoadPins(chId){
  var conv=tcConvKey(chId);
  try{
    var res=await HubDB.client.from('hub_chat_pins').select('conv, message_id, pinned_by, pinned_by_name, pinned_at').eq('conv',conv);
    if(res.error)return;
    tcPins[conv]=(res.data||[]).map(function(r){return {id:String(r.message_id),by:r.pinned_by_name||tcStaffName(r.pinned_by)||'',at:Date.parse(r.pinned_at)||0};}).sort(function(a,b){return b.at-a.at;});
    if(chId===tcChannel){tcRenderMessages();if(window.hhPaintChatList)window.hhPaintChatList();}
  }catch(e){}
}
function tcIsPinned(id){return (tcPins[tcConvKey(tcChannel)]||[]).some(function(p){return p.id===String(id);});}
// Pinned messages of the open conversation, newest pin first: { id, by, at, msg (if loaded) }.
window.tcPinList=function(){
  var msgs=tcMessages[tcChannel]||[];
  return (tcPins[tcConvKey(tcChannel)]||[]).map(function(p){return Object.assign({},p,{msg:msgs.filter(function(m){return String(m.id)===p.id;})[0]||null});});
};
window.tcTogglePin=async function(msgId){
  var conv=tcConvKey(tcChannel),ch=tcChannel,on=tcIsPinned(msgId);
  var list=tcPins[conv]=(tcPins[conv]||[]).filter(function(p){return p.id!==String(msgId);});
  if(!on)list.unshift({id:String(msgId),by:tcUser,at:Date.now()});
  tcRenderMessages();if(window.hhPaintChatList)window.hhPaintChatList();
  var res=on?await HubDB.client.from('hub_chat_pins').delete().eq('conv',conv).eq('message_id',String(msgId))
            :await HubDB.client.from('hub_chat_pins').insert({conv:conv,message_id:String(msgId)});
  if(res&&res.error&&!/duplicate/i.test(res.error.message||'')){if(typeof pwShowToast==='function')pwShowToast('Couldn’t '+(on?'unpin':'pin')+': '+res.error.message,'red');}
  else if(typeof pwShowToast==='function')pwShowToast(on?'Message unpinned':'Message pinned','green');
  tcLoadPins(ch);
};
// Scroll to a message on screen and flash it.
window.tcJumpTo=function(msgId){
  var box=document.getElementById('tc-messages');if(!box)return false;
  var el=box.querySelector('.tc-msg[data-msgid="'+(window.CSS&&CSS.escape?CSS.escape(String(msgId)):String(msgId))+'"]');
  if(!el){if(typeof pwShowToast==='function')pwShowToast('That message is older than the ones loaded here.','red');return false;}
  el.scrollIntoView({block:'center',behavior:'smooth'});
  el.classList.remove('is-flash');void el.offsetWidth;el.classList.add('is-flash');
  setTimeout(function(){el.classList.remove('is-flash');},1800);
  return true;
};
var tcNotified={};
function tcColor(n){let h=0;for(var i=0;i<n.length;i++)h+=n.charCodeAt(i);return TC_COLORS[h%TC_COLORS.length];}
function tcInit2(n){return n.slice(0,2).toUpperCase();}
function tcFmtDate(ts){
  var d=new Date(ts),t=new Date(),y=new Date(t);
  y.setDate(t.getDate()-1);
  if(d.toDateString()===t.toDateString())return'Today';
  if(d.toDateString()===y.toDateString())return'Yesterday';
  return d.toLocaleDateString([],{month:'short',day:'numeric'});
}
// Team chat runs on Supabase: messages and reactions are tables, and changes arrive live. Who is online and who is
// typing go over a Realtime channel and are never stored.
var tcGroupsTimer=null,tcDbChannel=null,tcPresenceChannel=null,tcFetchTimers={};

function tcQueueFetch(chId){
  clearTimeout(tcFetchTimers[chId]);
  tcFetchTimers[chId]=setTimeout(function(){tcFetchChannel(chId);},150);
}

async function tcFetchChannel(chId){
  if(tcIsGr(chId)){
    var gq=await HubDB.client.from('hub_group_messages').select('*').eq('group_id',tcGrId(chId)).order('created_at',{ascending:false}).limit(200);
    if(gq.error){console.warn('Hero HQ: loading the group failed',gq.error.message);return;}
    var me0=tcMyUid();
    var grem=(gq.data||[]).reverse().map(function(r){return Object.assign({id:r.id,sender:r.sender_id===me0?tcUser:(tcStaffName(r.sender_id)||r.sender),text:r.deleted_at?'':(r.text||''),attachments:r.deleted_at?[]:(r.attachments||[]),ts:Date.parse(r.created_at),reactions:{}},tcRowFlags(r));});
    var gids=grem.map(function(m){return m.id;});
    tcMessages[chId]=grem.concat((tcMessages[chId]||[]).filter(function(m){return m.pending&&gids.indexOf(m.id)<0;}));window.tcMessages=tcMessages;
    if(chId===tcChannel&&tcChatVisible())tcMarkRead(chId);
    if(chId===tcChannel)tcRenderMessages();
    tcRenderTabs();
    if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
    return;
  }
  if(tcIsDm(chId)){
    var uid=tcDmUid(chId),me=tcMyUid();
    if(!tcDms[uid])tcDms[uid]={uid:uid,name:tcStaffName(uid),ts:Date.now()};
    var dr=await HubDB.client.from('hub_direct_messages').select('*')
      .or('and(sender_id.eq.'+me+',recipient_id.eq.'+uid+'),and(sender_id.eq.'+uid+',recipient_id.eq.'+me+')').order('created_at',{ascending:false}).limit(200);
    if(dr.error){console.warn('Hero HQ: loading the conversation failed',dr.error.message);return;}
    var remote=(dr.data||[]).reverse().map(tcDmRow),rids=remote.map(function(m){return m.id;});
    var pend=(tcMessages[chId]||[]).filter(function(m){return m.pending&&rids.indexOf(m.id)<0;});
    tcMessages[chId]=remote.concat(pend);window.tcMessages=tcMessages;
    if(chId===tcChannel&&tcChatVisible())tcDmMarkRead(chId);
    if(chId===tcChannel)tcRenderMessages();
    tcRenderTabs();
    if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
    return;
  }
  var res=await HubDB.client.from('hub_messages').select('*').eq('channel',chId).order('created_at',{ascending:false}).limit(200);
  if(res.error){console.warn('Hero HQ: loading #'+chId+' failed',res.error.message);return;}
  var rows=(res.data||[]).reverse();
  var reactionsById={};
  if(rows.length){
    var rx=await HubDB.client.from('hub_message_reactions').select('message_id, emoji, user_name').in('message_id',rows.map(function(r){return r.id;}));
    (rx.data||[]).forEach(function(r){
      var byEmoji=reactionsById[r.message_id]=reactionsById[r.message_id]||{};
      (byEmoji[r.emoji]=byEmoji[r.emoji]||[]).push(r.user_name);
    });
  }
  var remoteMsgs=rows.map(function(r){var gone=!!r.deleted_at;return Object.assign({id:r.id,sender:r.sender,text:gone?'':(r.text||''),attachments:gone?[]:(r.attachments||[]),ts:Date.parse(r.created_at),reactions:gone?{}:(reactionsById[r.id]||{})},tcRowFlags(r));});
  // Keep messages this device sent that the database hasn't confirmed yet.
  var local=tcMessages[chId]||[];
  var remoteIds=remoteMsgs.map(function(m){return m.id;});
  var localOnly=local.filter(function(m){return m.pending&&remoteIds.indexOf(m.id)<0;});
  var merged=remoteMsgs.concat(localOnly).sort(function(a,b){return a.ts-b.ts;});
  tcMessages[chId]=merged;
  window.tcMessages=tcMessages;
  var last=tcLastSeen[chId]||0;
  var viewing=chId===tcChannel&&tcChatVisible();
  remoteMsgs.filter(function(m){return m.ts>last&&!tcNotified[m.id]&&!m.deleted&&m.sender!==tcUser&&m.text&&m.text.toLowerCase().indexOf('@'+tcUser.toLowerCase())>=0;})
    .forEach(function(m){tcNotified[m.id]=1;if(!viewing)tcShowNotif(m.sender+' mentioned you in '+(tcIsPj(chId)?((tcProject(chId)||{}).name||'a project'):'#'+chId),chId,'Mention');});
  if(viewing)tcMarkRead(chId);
  if(chId===tcChannel)tcRenderMessages();
  tcRenderTabs();
  if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
}

function tcRenderOnline(){
  var el=document.getElementById('tc-online-count');
  if(el)el.textContent=tcOnline.length+(tcOnline.length===1?' Team Member Online':' Team Members Online');
  if(window.hhPaintChatList)window.hhPaintChatList();
  try{document.dispatchEvent(new Event('hq-online'));}catch(e){}
}
window.tcOnlineList=function(){return tcOnline.slice();};
// Presence drops people for a few seconds when a tab sleeps or a connection blips (and our own reconnect empties the list
// for a moment), which made the online dots blink. Someone joins the list at once but only leaves it after a minute
// away, so a blip never shows; closing the app still clears them a minute later.
var tcOnlineSeen={},tcOnlineTimer=null,TC_ONLINE_GRACE=60000;
function tcPresenceSync(){
  var st=tcPresenceChannel?tcPresenceChannel.presenceState():{},now=Date.now();
  Object.keys(st).forEach(function(k){tcOnlineSeen[k]={name:((st[k]||[])[0]||{}).name||(tcOnlineSeen[k]||{}).name||'',live:true,ts:now};});
  Object.keys(tcOnlineSeen).forEach(function(k){var o=tcOnlineSeen[k];if(!st[k]&&o.live){o.live=false;o.ts=now;}});
  tcOnlineRefresh();
}
function tcOnlineRefresh(){
  var now=Date.now(),next=0,list=[];
  Object.keys(tcOnlineSeen).forEach(function(k){
    var o=tcOnlineSeen[k],left=o.live?0:o.ts+TC_ONLINE_GRACE-now;
    if(!o.live&&left<=0){delete tcOnlineSeen[k];return;}
    if(left>0)next=next?Math.min(next,left):left;
    list.push({uid:k,name:o.name});
  });
  clearTimeout(tcOnlineTimer);tcOnlineTimer=next?setTimeout(tcOnlineRefresh,next+50):null;
  var sig=function(l){return l.map(function(o){return o.uid+':'+o.name;}).sort().join('|');};
  if(sig(list)===sig(tcOnline))return;
  tcOnline=list;tcRenderOnline();
}

function tcStartPolling(){
  if(tcDbChannel||!tcUser)return;
  tcDbChannel=HubDB.client.channel('hub-chat-db')
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'hub_messages'},function(p){if(window.hhMarkLive)hhMarkLive('m-tc-list');if(p.new&&p.new.channel)tcQueueFetch(p.new.channel);})
    .on('postgres_changes',{event:'*',schema:'public',table:'hub_message_reactions'},function(){if(!tcIsDm(tcChannel))tcQueueFetch(tcChannel);})
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'hub_direct_messages'},function(p){
      if(window.hhMarkLive)hhMarkLive('m-tc-list');
      var r=p.new||{},me=tcMyUid(),other=r.sender_id===me?r.recipient_id:r.sender_id;
      if(other){if(!tcDms[other])tcDms[other]={uid:other,name:tcStaffName(other)||r.sender||'',ts:Date.now()};tcQueueFetch('dm-'+other);}
    })
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'hub_group_messages'},function(p){
      if(window.hhMarkLive)hhMarkLive('m-tc-list');
      var g=(p.new||{}).group_id;if(!g)return;
      if(tcGroups[g])tcQueueFetch('gr-'+g);else tcLoadGroups();
    })
    // An edit or a delete: patch the message where it sits at once, then refetch the conversation like a new message.
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'hub_messages'},function(p){var r=p.new||{};if(r.channel&&tcApplyRowUpdate(r.channel,r))tcQueueFetch(r.channel);})
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'hub_direct_messages'},function(p){
      var r=p.new||{},me=tcMyUid(),other=r.sender_id===me?r.recipient_id:r.sender_id;
      if(other&&(r.sender_id===me||r.recipient_id===me)&&tcApplyRowUpdate('dm-'+other,r))tcQueueFetch('dm-'+other);
    })
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'hub_group_messages'},function(p){var g=(p.new||{}).group_id;if(g&&tcGroups[g]&&tcApplyRowUpdate('gr-'+g,p.new))tcQueueFetch('gr-'+g);})
    .on('postgres_changes',{event:'*',schema:'public',table:'hub_chat_projects'},function(){clearTimeout(tcGroupsTimer);tcGroupsTimer=setTimeout(tcLoadProjects,300);})
    .on('postgres_changes',{event:'*',schema:'public',table:'hub_chat_project_members'},function(){clearTimeout(tcGroupsTimer);tcGroupsTimer=setTimeout(tcLoadProjects,300);})
    .on('postgres_changes',{event:'*',schema:'public',table:'hub_chat_group_members'},function(){clearTimeout(tcGroupsTimer);tcGroupsTimer=setTimeout(tcLoadGroups,300);})
    .on('postgres_changes',{event:'*',schema:'public',table:'hub_chat_reads'},function(p){
      var r=p.new||{};if(!r.conv||!r.user_id)return;
      (tcReads[r.conv]=tcReads[r.conv]||{})[r.user_id]=Date.parse(r.read_at)||0;
      if(r.conv===tcConvKey(tcChannel))tcRenderMessages();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'hub_chat_pins'},function(p){
      var c=(p.new&&p.new.conv)||(p.old&&p.old.conv)||tcConvKey(tcChannel);
      if(c===tcConvKey(tcChannel))tcLoadPins(tcChannel);
    })
    .subscribe();
  tcSubscribeTyping(tcChannel);
  var key=(window.authUser&&window.authUser.uid)||tcUser;
  tcPresenceChannel=HubDB.client.channel('hub-chat-presence',{config:{presence:{key:key}}})
    .on('presence',{event:'sync'},tcPresenceSync)
    .subscribe(function(status){
      if(status==='SUBSCRIBED'&&tcPresenceChannel)tcPresenceChannel.track({name:tcUser});
    });
  // Typing dots fade on their own; a slow full refresh covers a dropped live connection.
  tcPollTimer=setInterval(function(){tcRenderTyping();hubUpdateChatBadge();},2000);
  tcOnlineInterval=setInterval(function(){tcFetchChannel(tcChannel);tcLoadDms();tcLoadGroups();tcLoadProjects();},60000);
}

function tcShowNotif(text,chId,title){
  var tray=document.getElementById('tc-notif-tray');
  if(!tray)return;
  var div=document.createElement('div');
  div.className='tc-notif';
  var t=document.createElement('div');t.className='tc-notif-title';t.textContent=title||'Team Chat';
  var b=document.createElement('div');b.className='tc-notif-body';b.textContent=text;
  div.appendChild(t);div.appendChild(b);
  div.onclick=function(){window.tcOpenConv(chId);div.remove();};
  tray.appendChild(div);
  setTimeout(function(){div.remove();},5000);
}

function tcRenderTabs(){
  var menu=document.getElementById('tc-ch-menu');
  var label=document.getElementById('tc-dropdown-label');
  var hdr=document.getElementById('tc-header-ch');
  var active=tcIsPj(tcChannel)?{id:tcChannel,label:(tcProject(tcChannel)||{}).name||'Project',icon:'🏗️'}:tcIsGr(tcChannel)?{id:tcChannel,label:tcGroupName(tcChannel),icon:'👥'}:tcIsDm(tcChannel)?{id:tcChannel,label:tcDmName(tcChannel),icon:'✉️'}:(TC_CHANNELS.find(function(c){return c.id===tcChannel;})||TC_CHANNELS[0]);
  if(label)label.textContent=active.icon+' '+active.label;
  if(hdr)hdr.textContent=active.icon+' '+active.label;
  if(window.hhPaintChatList)window.hhPaintChatList();
  if(!menu)return;
  menu.innerHTML='';
  TC_CHANNELS.forEach(function(ch){
    var msgs=tcMessages[ch.id]||[];
    var last=tcLastSeen[ch.id]||0;
    var unread=ch.isSettings?0:((ch.id===tcChannel&&tcChatVisible())?0:msgs.filter(function(m){return m.ts>last&&m.sender!==tcUser&&!m.deleted;}).length);
    var d=document.createElement('div');
    d.className='tc-ch-opt'+(ch.id===tcChannel?' tc-opt-active':'');
    var badge=unread>0?'<span class="tc-tab-badge">'+unread+'</span>':'';
    d.innerHTML='<span>'+ch.icon+' '+ch.label+'</span>'+badge;
    d.onclick=function(){window._tcSetCh(ch.id);tcCloseMenu();};
    menu.appendChild(d);
  });
}

window.tcToggleMenu=function(){
  var menu=document.getElementById('tc-ch-menu');
  var arrow=document.getElementById('tc-dropdown-arrow');
  if(!menu)return;
  if(menu.classList.contains('open')){tcCloseMenu();}
  else{menu.classList.add('open');if(arrow)arrow.style.transform='rotate(180deg)';}
};
function tcCloseMenu(){
  var menu=document.getElementById('tc-ch-menu');
  var arrow=document.getElementById('tc-dropdown-arrow');
  if(menu)menu.classList.remove('open');
  if(arrow)arrow.style.transform='rotate(0deg)';
}
document.addEventListener('click',function(e){
  if(!e.target.closest('#tc-tabs'))tcCloseMenu();
});
window._tcSetCh=function(id){
  var inpEl=document.getElementById('tc-input');
  // An edit in progress belongs to its conversation: leaving it cancels the edit and brings the draft back first.
  if(tcEditing&&tcEditing.ch!==id)tcStopEdit(false);
  // Each channel keeps its own half-typed message, so a draft never goes to the wrong channel.
  if(inpEl&&tcChannel!=='settings'){tcDrafts[tcChannel]=inpEl.value;}
  if(tcIsGr(id)&&!tcGroups[tcGrId(id)])tcLoadGroups();
  if(tcIsPj(id)&&!tcProject(id))tcLoadProjects();
  if(tcIsDm(id)&&!tcDms[tcDmUid(id)])tcDms[tcDmUid(id)]={uid:tcDmUid(id),name:tcStaffName(tcDmUid(id)),ts:Date.now()};
  if(tcChannel!==id&&tcChatVisible())tcMarkRead(tcChannel);
  tcChannel=id;
  if(inpEl&&id!=='settings'){inpEl.value=tcDrafts[id]||'';if(window.tcInputChange)try{tcInputChange(inpEl);}catch(e){}}
  var switched=id!==window.__tcPrevCh;window.__tcPrevCh=id;
  if(switched){tcTypingUsers={};tcReplyTo=null;tcPaintReply();tcFindQ='';tcFindAt=-1;}
  tcRenderTyping();tcApplyArchived();
  if(id!=='settings'){tcMarkRead(id);if(tcIsDm(id))tcDmMarkRead(id);tcQueueFetch(id);tcSubscribeTyping(id);tcLoadReads(id);tcLoadPins(id);
    // The phone list opens the conversation view just after this call: tell the others it was read once it's on screen.
    setTimeout(function(){if(tcChannel===id&&tcChatVisible())tcSendRead(id);},0);}
  tcRenderTabs();
  if(id==='settings'){
    tcRenderSettings();
  } else {
    var sp=document.getElementById('tc-settings-panel');
    if(sp)sp.style.display='none';
    var msgs=document.getElementById('tc-messages');
    if(msgs)msgs.style.display='block';
    var inp=document.getElementById('tc-inputbar');
    if(inp){inp.style.display='-webkit-box';inp.style.display='-webkit-flex';inp.style.display='flex';}
    tcRenderMessages();
    setTimeout(function(){
      var box=document.getElementById('tc-messages');
      if(box)box.scrollTop=box.scrollHeight;
    },100);
  }
};

function tcMentionHtml(text){
  return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/(@\w+)/g,function(m){
      var name=m.slice(1);
      var isMe=name.toLowerCase()===tcUser.toLowerCase();
      return'<span class="tc-mention'+(isMe?' is-me':'')+'">'+m+'</span>';
    });
}

// Initials: first letters of the first and last word ("Ryan Sheridan" -> "RS", "Office" -> "OF").
function tcInitials(n){var w=String(n||'').trim().split(/\s+/).filter(Boolean);if(!w.length)return '?';return (w.length>1?w[0][0]+w[w.length-1][0]:w[0].slice(0,2)).toUpperCase();}
function tcStaffByName(n){return TC_STAFF.filter(function(x){return x.display_name===n;})[0]||null;}
function tcFirst(n){return String(n||'').split(' ')[0];}
function tcClock(ts){return new Date(ts).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});}
function tcIco(n,z){return window.hhIcon?hhIcon(n,z||18):'';}
// A reply carries the quoted line first: "> Name: snippet" then a new line, then the reply.
function tcSplitQuote(text){var m=/^> ([^\n]{1,200})\n([\s\S]*)$/.exec(text||'');return m?{quote:m[1],text:m[2]}:{quote:'',text:text||''};}
function tcNameList(names){
  if(names.length<=3)return names.length<2?names.join(''):names.slice(0,-1).join(', ')+' and '+names[names.length-1];
  return names.slice(0,2).join(', ')+' and '+(names.length-2)+' others';
}
// "Seen by …" for your latest message: everyone else whose read time is at or after it.
function tcSeenText(m){
  var reads=tcReads[tcConvKey(tcChannel)]||{},me=tcMyUid();
  var who=Object.keys(reads).filter(function(u){return u!==me&&reads[u]>=m.ts-1000;}).map(function(u){return tcFirst(tcStaffName(u)||'Someone');}).sort();
  if(!who.length)return '';
  return tcIsDm(tcChannel)?'Seen':'Seen by '+tcNameList(who);
}
function tcRenderMessages(){
  var msgs=tcMessages[tcChannel]||[];
  var box=document.getElementById('tc-messages');
  if(!box)return;
  if(box.style.display==='none')box.style.display='block';
  var priv=tcIsPrivate(tcChannel);
  // My latest message gets the read receipt.
  var lastMine=null;for(var i=msgs.length-1;i>=0;i--){if(msgs[i].sender===tcUser&&!msgs[i].deleted){lastMine=msgs[i];break;}}
  var seen=lastMine&&!lastMine.pending?tcSeenText(lastMine):'';
  var pins=(tcPins[tcConvKey(tcChannel)]||[]).map(function(p){return p.id;});
  // Polling fetches every few seconds. If nothing on screen changed, do not rebuild the DOM (keeps scroll and hover).
  var renderSig=tcChannel+'#'+seen+'#'+pins.join(',')+'#'+msgs.map(function(m){
    var reactionSig='';
    if(m.reactions){
      reactionSig=Object.keys(m.reactions).sort().map(function(k){return k+':'+((m.reactions[k]||[]).join(';'));}).join(',');
    }
    return [m.id,m.ts,m.sender,m.text,reactionSig,(m.attachments||[]).length,m.uploading?1:0,m.pending?1:0,m.edited?1:0,m.deleted?1:0,tcCanEdit(m)?1:0,tcCanDelete(m)?1:0].join('|');
  }).join('~');
  if(box.dataset.tcRenderSig===renderSig){
    return;
  }

  var distanceFromBottom=box.scrollHeight-box.scrollTop;
  var atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100||box.dataset.tcFor!==tcChannel;
  box.dataset.tcFor=tcChannel;
  var tcEdM=tcEditing&&tcFindMsg(tcEditing.id);if(tcEditing&&(!tcEdM||tcEdM.deleted))tcStopEdit(false);
  if(!msgs.length){
    box.dataset.tcRenderSig=renderSig;
    if(window.hhPaintChatList)window.hhPaintChatList();
    box.innerHTML='<div class="tc-empty-state"><div class="tc-empty-icon">'+(window.hhIcon?hhIcon('chat',32):'')+'</div><div class="tc-empty-title">No messages yet</div><div class="tc-empty-copy">'+(tcIsGr(tcChannel)?'Only the people in '+tcEsc(tcGroupName(tcChannel))+' can see this group.':tcIsDm(tcChannel)?'Only you and '+tcEsc(tcDmName(tcChannel))+' can see this conversation.':'Start the conversation with your team.')+'</div></div>';
    return;
  }
  var html='<div class="tc-msgs-inner">';
  var prevDate='',prev=null,open=false;
  msgs.forEach(function(m,idx){
    var d=tcFmtDate(m.ts);
    var isMe=m.sender===tcUser;
    var newDay=d!==prevDate;
    var newGroup=newDay||!prev||prev.sender!==m.sender||(m.ts-prev.ts)>600000;
    if(newGroup&&open){html+='</div></div>';open=false;}
    if(newDay){html+='<div class="tc-day" role="separator"><span>'+tcEsc(d)+'</span></div>';prevDate=d;}
    if(newGroup){
      var st=tcStaffByName(m.sender),title=st&&st.title?String(st.title):'';
      html+='<div class="tc-group'+(isMe?' is-me':'')+'">';
      if(!isMe)html+='<span class="tc-av" aria-hidden="true">'+tcEsc(tcInitials(m.sender))+'</span>';
      html+='<div class="tc-gcol"><div class="tc-gmeta">'+(isMe?'':'<b>'+tcEsc(m.sender)+'</b>'+(title?'<span class="tc-role">'+tcEsc(title)+'</span>':''))+'<time datetime="'+new Date(m.ts).toISOString()+'">'+tcClock(m.ts)+'</time></div>';
      open=true;
    }
    if(m.deleted){
      // Deleted: the row keeps its place (replies above and below still read in order) with a muted placeholder.
      html+='<div class="tc-msg is-deleted" data-msgid="'+tcEsc(m.id)+'"><div class="tc-msg-body"><div class="tc-bubble is-deleted">'+tcIco('trash',16)+'<span>Message Deleted</span></div></div></div>';
      prev=m;return;
    }
    var mentioned=!isMe&&m.text&&m.text.toLowerCase().indexOf('@'+tcUser.toLowerCase())>=0;
    var q=tcSplitQuote(m.text);
    var pinned=pins.indexOf(String(m.id))>=0;
    var media=window.hqChatMedia?hqChatMedia.html(m):'';
    var editingThis=tcEditing&&String(tcEditing.id)===String(m.id);
    var bubble=q.text||q.quote?'<div class="tc-bubble'+(mentioned?' is-mention':'')+'">'+(q.quote?'<span class="tc-quote">'+tcEsc(q.quote)+'</span>':'')+tcMentionHtml(q.text)+'</div>':'';
    var edited=m.edited?'<span class="tc-edited" title="This message was edited">Edited</span>':'';
    var tools='<div class="tc-tools" role="toolbar" aria-label="Message actions">'
      +(priv?'':'<button type="button" class="tc-react-add" data-msgid="'+tcEsc(m.id)+'" aria-label="Add reaction" title="React">'+tcIco('mood-smile')+'</button>')
      +'<button type="button" data-act="reply" aria-label="Reply" title="Reply">'+tcIco('reply')+'</button>'
      +'<button type="button" data-act="more" aria-label="More" title="More" aria-haspopup="menu">'+tcIco('menu-dots')+'</button></div>';
    var live=!(m.pending&&!m.uploading);
    html+='<div class="tc-msg'+(pinned?' is-pinned':'')+(m.pending?' is-pending':'')+(editingThis?' is-editing':'')+'" data-msgid="'+tcEsc(m.id)+'"'+(live&&!m.pending?' tabindex="0"':'')+'>'
      +(pinned?'<span class="tc-pin-mark" title="Pinned">'+tcIco('pin',14)+'</span>':'')
      +'<div class="tc-msg-body">'+media+bubble+edited+'</div>'+(live?tools:'')+'</div>';
    var reactions=m.reactions||{};
    var rkeys=Object.keys(reactions).filter(function(k){return (reactions[k]||[]).length>0;});
    if(rkeys.length){
      html+='<div class="tc-react-bar">';
      rkeys.forEach(function(em){
        var users=reactions[em]||[];
        html+='<button type="button" class="tc-react-chip'+(users.indexOf(tcUser)>=0?' mine':'')+'" data-msgid="'+tcEsc(m.id)+'" data-em="'+tcEsc(em)+'" title="'+tcEsc(users.join(', '))+'" aria-label="'+tcEsc(em+' '+users.length+', '+users.join(', '))+'"><span class="tc-em">'+tcEsc(em)+'</span>'+users.length+'</button>';
      });
      if(!priv)html+='<button type="button" class="tc-react-chip is-add tc-react-add" data-msgid="'+tcEsc(m.id)+'" aria-label="Add reaction">'+tcIco('mood-smile',16)+'</button>';
      html+='</div>';
    }
    if(lastMine&&m===lastMine&&seen)html+='<div class="tc-seen">'+tcIco('checks',16)+'<span>'+tcEsc(seen)+'</span></div>';
    prev=m;
  });
  if(open)html+='</div></div>';
  html+='</div>';
  box.innerHTML=html;
  if(window.hqChatMedia)hqChatMedia.hydrate(box);
  box.querySelectorAll('.tc-react-chip:not(.is-add)').forEach(function(el){
    el.onclick=function(e){e.stopPropagation();window._tcReact(el.dataset.msgid,el.dataset.em);};
  });
  // Touch screens have no hover: tapping a bubble shows (or hides) its actions.
  box.querySelectorAll('.tc-bubble').forEach(function(el){
    el.onclick=function(e){if(e.target.closest('a'))return;var row=el.closest('.tc-msg');if(!row)return;var on=!row.classList.contains('show-tools');box.querySelectorAll('.tc-msg.show-tools').forEach(function(r){r.classList.remove('show-tools');});if(on)row.classList.add('show-tools');};
  });
  box.querySelectorAll('.tc-react-add').forEach(function(el){
    el.onclick=function(e){e.stopPropagation();window._tcOpenReactPicker(el.dataset.msgid,el);};
  });
  box.querySelectorAll('.tc-tools [data-act]').forEach(function(el){
    el.onclick=function(e){
      e.stopPropagation();var id=el.closest('.tc-msg').dataset.msgid;
      if(el.dataset.act==='reply')window.tcStartReply(id);
      else tcOpenMore(id,el);
    };
  });
  tcWireMsgMenus(box);
  box.dataset.tcRenderSig=renderSig;
  tcApplyFind(false);
  if(window.hhPaintChatList)window.hhPaintChatList();

  // Preserve the scroll position during refreshes; only snap to the bottom when already near it.
  requestAnimationFrame(function(){
    if(atBottom){
      box.scrollTop=box.scrollHeight;
    }else{
      box.scrollTop=Math.max(0,box.scrollHeight-distanceFromBottom);
    }
  });
}

// ── Reply: the composer shows what you're answering; the sent text starts with a quoted line. ──
var tcReplyTo=null;
function tcFindMsg(id){return (tcMessages[tcChannel]||[]).filter(function(m){return String(m.id)===String(id);})[0]||null;}
function tcPaintReply(){
  if(tcEditing){tcPaintEditBar();return;}
  var bar=document.getElementById('tc-reply-bar');if(!bar)return;
  if(!tcReplyTo){bar.hidden=true;bar.innerHTML='';return;}
  bar.hidden=false;
  bar.innerHTML=tcIco('reply',18)+'<div class="tc-reply-text"><b>Replying to '+tcEsc(tcReplyTo.sender===tcUser?'yourself':tcReplyTo.sender)+'</b><span>'+tcEsc(tcReplyTo.snip)+'</span></div><button type="button" class="tc-icon-btn" aria-label="Cancel reply">'+tcIco('x',18)+'</button>';
  bar.querySelector('button').onclick=function(){tcReplyTo=null;tcPaintReply();var i=document.getElementById('tc-input');if(i)i.focus();};
}
window.tcStartReply=function(id){
  var m=tcFindMsg(id);if(!m||m.deleted)return;
  if(tcEditing)tcStopEdit(false);
  var t=tcSplitQuote(m.text).text.replace(/\s+/g,' ').trim()||(window.hqChatMedia?hqChatMedia.label(m):'')||'Message';
  tcReplyTo={id:m.id,sender:m.sender,snip:t.length>80?t.slice(0,79)+'…':t};
  tcPaintReply();
  var i=document.getElementById('tc-input');if(i)i.focus();
};

// ── The "more" menu on a message: pin / unpin, reply, copy text, edit and delete ──
// It opens from the "…" button, a right-click, a long press on a touch screen, or the keyboard (a focused message:
// Enter, the Menu key or Shift+F10). Arrow keys move through it, Escape closes it.
function tcOpenMore(id,btn,at){
  var menu=document.getElementById('tc-more-menu');
  if(!menu){menu=document.createElement('div');menu.id='tc-more-menu';menu.className='tc-more-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Message actions');document.body.appendChild(menu);
    menu.addEventListener('keydown',function(e){
      var bs=[].slice.call(menu.querySelectorAll('button')),i=bs.indexOf(document.activeElement);if(!bs.length)return;
      if(e.key==='ArrowDown'){e.preventDefault();bs[(i+1)%bs.length].focus();}
      else if(e.key==='ArrowUp'){e.preventDefault();bs[(i-1+bs.length)%bs.length].focus();}
      else if(e.key==='Home'){e.preventDefault();bs[0].focus();}
      else if(e.key==='End'){e.preventDefault();bs[bs.length-1].focus();}
      else if(e.key==='Tab'){menu.hidden=true;}
    });}
  if(!menu.hidden&&menu.dataset.for===String(id)&&!at){menu.hidden=true;return;}
  var m=tcFindMsg(id);if(!m||m.deleted)return;
  var pinned=tcIsPinned(id),txt=tcSplitQuote(m.text).text;
  menu.dataset.for=String(id);
  // Escape returns focus to the message itself (its tool buttons hide once focus leaves it).
  var backRow=btn&&btn.closest?btn.closest('.tc-msg[tabindex]'):null;menu.__back=backRow||(btn&&btn.focus?btn:null);
  menu.innerHTML='<button type="button" role="menuitem" data-m="pin">'+tcIco('pin')+(pinned?'Unpin message':'Pin message')+'</button>'
    +'<button type="button" role="menuitem" data-m="reply">'+tcIco('reply')+'Reply</button>'
    +(txt?'<button type="button" role="menuitem" data-m="copy">'+tcIco('document')+'Copy text</button>':'')
    +(tcCanEdit(m)?'<button type="button" role="menuitem" data-m="edit">'+tcIco('edit')+'Edit message</button>':'')
    +(tcCanDelete(m)?'<button type="button" role="menuitem" data-m="delete" class="is-danger">'+tcIco('trash')+'Delete message</button>':'');
  menu.hidden=false;
  var r=at||btn.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  var top=r.bottom+6;if(top+h>window.innerHeight-8)top=r.top-h-6;
  menu.style.top=Math.max(8,top)+'px';
  menu.style.left=Math.min(Math.max(8,(at?r.left:r.right-w)),window.innerWidth-w-8)+'px';
  menu.querySelectorAll('[data-m]').forEach(function(b){b.onclick=function(e){
    e.stopPropagation();menu.hidden=true;var k=b.dataset.m;
    if(k==='pin')window.tcTogglePin(id);
    if(k==='reply')window.tcStartReply(id);
    if(k==='copy'){try{navigator.clipboard.writeText(txt).then(function(){if(typeof pwShowToast==='function')pwShowToast('Copied','green');},function(){});}catch(x){}}
    if(k==='edit')window.tcStartEdit(id);
    if(k==='delete')window.tcDeleteMsg(id);
  };});
  var f=menu.querySelector('button');if(f)f.focus({preventScroll:true});
}
document.addEventListener('click',function(e){var m=document.getElementById('tc-more-menu');if(m&&!m.hidden&&!e.target.closest('#tc-more-menu'))m.hidden=true;});
document.addEventListener('keydown',function(e){if(e.key!=='Escape')return;var m=document.getElementById('tc-more-menu');if(m&&!m.hidden){m.hidden=true;e.stopPropagation();try{if(m.__back&&document.body.contains(m.__back))m.__back.focus({preventScroll:true});}catch(x){}}},true);
// Right-click, long press and keyboard open the same menu, anchored at the pointer or at the message's "…" button.
function tcWireMsgMenus(box){
  if(box.__tcMenus)return;box.__tcMenus=true;
  function rowOf(t){var row=t&&t.closest&&t.closest('.tc-msg[data-msgid]');return row&&!row.classList.contains('is-deleted')&&!row.classList.contains('is-pending')?row:null;}
  function point(x,y){return {top:y,bottom:y,left:x,right:x};}
  box.addEventListener('contextmenu',function(e){
    var row=rowOf(e.target);if(!row||e.target.closest('a'))return;
    e.preventDefault();
    var more=row.querySelector('[data-act="more"]');
    // A keyboard Menu key reports 0,0: anchor at the message instead.
    var at=e.clientX||e.clientY?point(e.clientX,e.clientY):null;
    tcOpenMore(row.dataset.msgid,more||row,at||(more?null:row.getBoundingClientRect()));
  });
  box.addEventListener('keydown',function(e){
    var row=e.target;if(!row.classList||!row.classList.contains('tc-msg')||!rowOf(row))return;
    if(e.key==='Enter'||e.key==='ContextMenu'||(e.key==='F10'&&e.shiftKey)){
      e.preventDefault();var more=row.querySelector('[data-act="more"]');tcOpenMore(row.dataset.msgid,more||row,more?null:row.getBoundingClientRect());
    }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      var all=[].slice.call(box.querySelectorAll('.tc-msg[tabindex="0"]')),i=all.indexOf(row),n=all[i+(e.key==='ArrowUp'?-1:1)];
      if(n){e.preventDefault();n.focus();}
    }
  });
  // Long press (half a second, finger still) on a touch screen.
  var lp=null;
  function cancel(){if(lp){clearTimeout(lp.t);lp=null;}}
  box.addEventListener('touchstart',function(e){
    cancel();if(e.touches.length!==1)return;
    var row=rowOf(e.target);if(!row||e.target.closest('button:not(.tc-media-item),a,input,textarea'))return;
    var t0=e.touches[0];
    lp={x:t0.clientX,y:t0.clientY,row:row,t:setTimeout(function(){
      if(!lp)return;var r=lp.row;lp=null;
      box.__tcLongPress=Date.now();
      try{if(navigator.vibrate)navigator.vibrate(10);}catch(x){}
      var b=r.querySelector('.tc-bubble')||r.querySelector('.tc-msg-body')||r;
      tcOpenMore(r.dataset.msgid,r.querySelector('[data-act="more"]')||r,b.getBoundingClientRect());
    },500)};
  },{passive:true});
  box.addEventListener('touchmove',function(e){if(!lp)return;var t=e.touches[0];if(Math.abs(t.clientX-lp.x)>10||Math.abs(t.clientY-lp.y)>10)cancel();},{passive:true});
  box.addEventListener('touchend',cancel,{passive:true});
  box.addEventListener('touchcancel',cancel,{passive:true});
  // The tap that ends a long press doesn't also toggle the tools or open a photo.
  box.addEventListener('click',function(e){if(box.__tcLongPress&&Date.now()-box.__tcLongPress<700){e.stopPropagation();e.preventDefault();box.__tcLongPress=0;}},true);
}

// ── Edit and delete (rpcs hub_chat_edit / hub_chat_delete; the database checks the same rules) ──
// Anyone edits or deletes their own messages; an admin can also delete anyone's.
function tcMsgKind(chId){return tcIsDm(chId)?'dm':tcIsGr(chId)?'group':'channel';}
function tcIsMine(m){return m.senderId?m.senderId===tcMyUid():m.sender===tcUser;}
function tcIsAdmin(){return !!(window.authUser&&window.authUser.role==='admin');}
function tcCanEdit(m){return !!(m&&!m.deleted&&!m.pending&&tcIsMine(m)&&!(tcIsPj(tcChannel)&&!tcProjectActive(tcChannel)));}
function tcCanDelete(m){return !!(m&&!m.deleted&&!m.pending&&(tcIsMine(m)||tcIsAdmin()));}
window.tcCanEdit=function(id){return tcCanEdit(tcFindMsg(id));};
window.tcCanDelete=function(id){return tcCanDelete(tcFindMsg(id));};
function tcSay(msg,bad){if(typeof window.hhSnack==='function')hhSnack(msg,bad?{kind:'error'}:{});else if(typeof pwShowToast==='function')pwShowToast(msg,bad?'red':'green');}
// A live update (or our own save) changes one message where it sits. Returns true when something on screen changed.
function tcApplyRowUpdate(chId,r){
  var list=tcMessages[chId]||[],m=list.filter(function(x){return String(x.id)===String(r.id);})[0];if(!m)return false;
  var gone=!!r.deleted_at,text=gone?'':(r.text!=null?r.text:m.text);
  var changed=gone!==!!m.deleted||!!r.edited_at!==!!m.edited||text!==m.text;
  if(!changed)return false;
  m.text=text;m.edited=!!r.edited_at;m.deleted=gone;
  if(gone){m.attachments=[];m.reactions={};m.unread=false;var conv=tcConvKey(chId);if(tcPins[conv])tcPins[conv]=tcPins[conv].filter(function(p){return p.id!==String(m.id);});}
  if(chId===tcChannel)tcRenderMessages();
  tcRenderTabs();
  if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
  return true;
}
window.tcApplyRowUpdate=tcApplyRowUpdate;
var TC_MAX_LEN=4000;
// Editing happens in the message box: a bar above it says what you're editing; Send saves, Escape or the X cancels.
// Whatever you had half typed comes back afterwards.
var tcEditing=null;
function tcPaintEditBar(){
  var bar=document.getElementById('tc-reply-bar'),inp=document.getElementById('tc-input'),ib=document.getElementById('tc-inputbar');
  if(ib)ib.classList.toggle('is-editing',!!tcEditing);
  if(!bar)return;
  if(!tcEditing){if(bar.classList.contains('is-edit')){bar.classList.remove('is-edit');bar.hidden=true;bar.innerHTML='';tcPaintReply();}return;}
  bar.hidden=false;bar.classList.add('is-edit');
  bar.innerHTML=tcIco('edit',18)+'<div class="tc-reply-text"><b>Editing message</b><span>'+(window.matchMedia&&matchMedia('(pointer: coarse)').matches?'Tap Send to save':'Enter to save, Escape to cancel')+'</span></div><button type="button" class="tc-icon-btn" aria-label="Cancel editing">'+tcIco('x',18)+'</button>';
  bar.querySelector('button').onclick=function(){tcStopEdit(true);};
  if(inp)inp.setAttribute('aria-label','Edit message');
}
function tcStopEdit(focus){
  if(!tcEditing)return;
  var e=tcEditing;tcEditing=null;
  var inp=document.getElementById('tc-input');
  if(inp){inp.value=e.draft||'';inp.setAttribute('aria-label','Message');inp.removeAttribute('maxlength');if(window.tcInputChange)try{tcInputChange(inp);}catch(x){}if(focus)inp.focus();}
  if(e.reply){tcReplyTo=e.reply;}
  tcPaintEditBar();tcPaintReply();
  var row=document.querySelector('#tc-messages .tc-msg.is-editing');if(row)row.classList.remove('is-editing');
}
window.tcStopEdit=function(){tcStopEdit(true);};
window.tcStartEdit=function(id){
  var m=tcFindMsg(id);if(!tcCanEdit(m))return;
  var inp=document.getElementById('tc-input');if(!inp)return;
  if(tcEditing)tcStopEdit(false);
  var q=tcSplitQuote(m.text);
  tcEditing={id:m.id,ch:tcChannel,quote:q.quote,draft:inp.value,reply:tcReplyTo,orig:q.text};
  tcReplyTo=null;
  inp.value=q.text;
  inp.setAttribute('maxlength',String(TC_MAX_LEN-(q.quote?q.quote.length+3:0)));
  tcPaintEditBar();
  if(window.tcInputChange)try{tcInputChange(inp);}catch(x){}
  inp.focus();try{inp.setSelectionRange(inp.value.length,inp.value.length);}catch(x){}
  var row=document.querySelector('#tc-messages .tc-msg[data-msgid="'+(window.CSS&&CSS.escape?CSS.escape(String(id)):String(id))+'"]');
  document.querySelectorAll('#tc-messages .tc-msg.is-editing').forEach(function(r){r.classList.remove('is-editing');});
  if(row)row.classList.add('is-editing');
};
window.tcEditingId=function(){return tcEditing?tcEditing.id:null;};
async function tcSaveEdit(){
  var e=tcEditing,inp=document.getElementById('tc-input');if(!e||!inp)return;
  var m=(tcMessages[e.ch]||[]).filter(function(x){return String(x.id)===String(e.id);})[0];
  if(!m||m.deleted){tcStopEdit(true);tcSay('That message was deleted.',true);return;}
  var body=inp.value.replace(/\s+$/,'');
  if(!body.trim()&&!(m.attachments||[]).length){tcSay('A message can’t be empty. Delete it instead.',true);return;}
  var text=(e.quote?'> '+e.quote+'\n':'')+body;
  if(text.length>TC_MAX_LEN){tcSay('Keep it under 4,000 characters.',true);return;}
  tcStopEdit(true);
  if(text===m.text)return;
  var before={text:m.text,edited:m.edited};
  m.text=text;m.edited=true;
  if(e.ch===tcChannel)tcRenderMessages();
  var res;try{res=await HubDB.client.rpc('hub_chat_edit',{p_kind:tcMsgKind(e.ch),p_id:String(m.id),p_text:text});}catch(err){res={error:err};}
  if(res&&res.error){
    m.text=before.text;m.edited=before.edited;if(e.ch===tcChannel)tcRenderMessages();
    tcSay('Couldn’t save your edit: '+(res.error.message||'check your connection')+'.',true);
    return;
  }
  tcSay('Message edited');
  tcQueueFetch(e.ch);
}
window.tcDeleteMsg=async function(id){
  var ch=tcChannel,m=tcFindMsg(id);if(!tcCanDelete(m))return;
  var mine=tcIsMine(m);
  var ok=typeof window.hqConfirm==='function'?await hqConfirm(mine?'Delete this message?':'Delete '+tcFirst(m.sender)+'’s message?',{title:mine?'Delete This Message?':'Delete '+tcFirst(m.sender)+'’s Message?',ok:'Delete',danger:true,cancel:'Cancel'}):true;
  if(!ok)return;
  m=(tcMessages[ch]||[]).filter(function(x){return String(x.id)===String(id);})[0];if(!m||m.deleted)return;
  if(tcEditing&&String(tcEditing.id)===String(id))tcStopEdit(false);
  var before={text:m.text,attachments:m.attachments,reactions:m.reactions,edited:m.edited};
  var files=mine?(m.attachments||[]).map(function(a){return a&&a.path;}).filter(Boolean):[];
  m.deleted=true;m.text='';m.attachments=[];m.reactions={};m.unread=false;
  if(ch===tcChannel)tcRenderMessages();
  tcRenderTabs();if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
  var res;try{res=await HubDB.client.rpc('hub_chat_delete',{p_kind:tcMsgKind(ch),p_id:String(id)});}catch(err){res={error:err};}
  if(res&&res.error){
    m.deleted=false;Object.assign(m,before);if(ch===tcChannel)tcRenderMessages();tcRenderTabs();
    tcSay('Couldn’t delete the message: '+(res.error.message||'check your connection')+'.',true);
    return;
  }
  // Your own photos and videos leave the bucket too (best effort; the message no longer points at them).
  if(files.length)try{HubDB.client.storage.from('hub-chat-media').remove(files).then(function(){},function(){});}catch(x){}
  var conv=tcConvKey(ch);if(tcPins[conv])tcPins[conv]=tcPins[conv].filter(function(p){return p.id!==String(id);});
  tcSay('Message deleted');
  tcQueueFetch(ch);tcLoadPins(ch);
};

// ── Search in the open conversation: highlights matching messages; Enter / arrows step through them. ──
var tcFindQ='',tcFindAt=-1;
function tcApplyFind(scroll){
  var box=document.getElementById('tc-messages'),n=document.getElementById('m-chat-find-n');if(!box)return;
  box.querySelectorAll('.tc-msg.is-hit').forEach(function(el){el.classList.remove('is-hit','is-hit-cur');});
  var q=tcFindQ.trim().toLowerCase();
  if(!q){if(n)n.textContent='';return;}
  var ids=(tcMessages[tcChannel]||[]).filter(function(m){return (m.text||'').toLowerCase().indexOf(q)>=0||String(m.sender||'').toLowerCase().indexOf(q)>=0;}).map(function(m){return String(m.id);});
  if(tcFindAt>=ids.length||tcFindAt<0)tcFindAt=ids.length-1;
  var els=ids.map(function(id){return box.querySelector('.tc-msg[data-msgid="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]');});
  els.forEach(function(el,i){if(el){el.classList.add('is-hit');if(i===tcFindAt)el.classList.add('is-hit-cur');}});
  if(n)n.textContent=ids.length?(tcFindAt+1)+' of '+ids.length:'No matches';
  if(scroll&&els[tcFindAt])els[tcFindAt].scrollIntoView({block:'center',behavior:'smooth'});
}
window.tcFind=function(q,step){
  if(q!=null&&q!==tcFindQ){tcFindQ=q;tcFindAt=-1;}
  if(step){var c=document.querySelectorAll('#tc-messages .tc-msg.is-hit').length;if(c)tcFindAt=(tcFindAt+step+c)%c;}
  tcApplyFind(true);
};
window.tcFindClear=function(){tcFindQ='';tcFindAt=-1;tcApplyFind(false);};

document.addEventListener('click',function(e){
  if(!e.target.closest('#tc-emoji-picker')&&!e.target.classList.contains('tc-pick-btn')){
    var p=document.getElementById('tc-emoji-picker');
    if(p)p.style.display='none';
    tcPickerMsgId=null;
  }
});

var TC_REACT_EMOJIS=['👍','👎','❤️','😂','🔥','✅','😮','🙌','💪','👀','😢','🎉'];
window.TC_REACT_EMOJIS=TC_REACT_EMOJIS; // Announcements reactions use the same set (js/page-announcements.js)
var tcReactPickerMsgId=null;

window._tcOpenReactPicker=function(msgId,btn){
  var picker=document.getElementById('tc-react-picker');
  if(!picker)return;
  if(tcReactPickerMsgId===msgId){
    picker.classList.remove('open');
    tcReactPickerMsgId=null;
    return;
  }
  tcReactPickerMsgId=msgId;
  picker.innerHTML='';
  TC_REACT_EMOJIS.forEach(function(em){
    var sp=document.createElement('span');
    sp.className='tc-rp-em';
    sp.textContent=em;
    sp.onclick=function(e){
      e.stopPropagation();
      window._tcReact(msgId,em);
      picker.classList.remove('open');
      tcReactPickerMsgId=null;
    };
    picker.appendChild(sp);
  });
  picker.classList.add('open');
  var r=btn.getBoundingClientRect();
  var top=r.top-10-picker.offsetHeight;
  if(top<10)top=r.bottom+10;
  picker.style.top=Math.max(10,top)+'px';
  picker.style.left=Math.min(Math.max(10,r.left-80),window.innerWidth-270)+'px';
};

document.addEventListener('click',function(e){
  if(tcReactPickerMsgId&&!e.target.closest('#tc-react-picker')&&!e.target.closest('.tc-react-add')){
    var picker=document.getElementById('tc-react-picker');
    if(picker)picker.classList.remove('open');
    tcReactPickerMsgId=null;
  }
});

window._tcReact=async function(msgId,emoji){
  var p=document.getElementById('tc-emoji-picker');
  if(p)p.style.display='none';
  tcPickerMsgId=null;
  // Update local state immediately
  var msgs=tcMessages[tcChannel]||[];
  var msgIdx=msgs.findIndex(function(m){return m.id===msgId;});
  if(msgIdx>=0){
    var msg=msgs[msgIdx];
    var reactions=Object.assign({},msg.reactions||{});
    var users=(reactions[emoji]||[]).slice();
    if(users.indexOf(tcUser)>=0){
      users=users.filter(function(u){return u!==tcUser;});
    } else {
      users.push(tcUser);
    }
    reactions[emoji]=users;
    msgs[msgIdx]=Object.assign({},msg,{reactions:reactions});
    tcMessages[tcChannel]=msgs;
    tcRenderMessages();
  }
  // Save: one row per person per emoji, so two people reacting at once can't undo each other.
  var me=(window.authUser&&window.authUser.uid)||null;
  var mine=msgIdx>=0&&((tcMessages[tcChannel][msgIdx].reactions||{})[emoji]||[]).indexOf(tcUser)>=0;
  var res=mine
    // user_id goes with the row so removing it (matched on user_id) finds it; the database stamps the same value.
    ?await HubDB.client.from('hub_message_reactions').insert(me?{message_id:msgId,emoji:emoji,user_id:me,user_name:tcUser}:{message_id:msgId,emoji:emoji,user_name:tcUser})
    :await HubDB.client.from('hub_message_reactions').delete().match({message_id:msgId,emoji:emoji,user_id:me});
  if(res.error&&!/duplicate/i.test(res.error.message||''))console.warn('Hero HQ: reaction not saved',res.error.message);
  tcQueueFetch(tcChannel);
};

var TC_EMOJI_FULL=["😀", "😂", "😊", "😍", "🥰", "😎", "🤔", "😅", "😭", "😤", "👍", "👎", "❤️", "🔥", "✅", "👀", "💪", "🙌", "🎉", "💯", "😮", "😴", "🤝", "👋", "✋", "🫡", "◇", "📱", "□", "🕐", "🪟", "🧹", "💧", "☀️", "🌧️", "📦", "🔧", "⚠️", "❗", "✔️"];
var tcEmojiPanelOpen=false;

window.tcToggleEmojiPanel=function(){
  var panel=document.getElementById('tc-emoji-panel');
  if(!panel)return;
  if(tcEmojiPanelOpen){
    panel.classList.remove('open');
    tcEmojiPanelOpen=false;
  } else {
    // Build panel if empty
    if(!panel.children.length){
      TC_EMOJI_FULL.forEach(function(em){
        var sp=document.createElement('span');
        sp.className='tc-ep-emoji';
        sp.textContent=em;
        sp.onclick=function(){
          var inp=document.getElementById('tc-input');
          if(inp){
            var pos=inp.selectionStart||inp.value.length;
            inp.value=inp.value.slice(0,pos)+em+inp.value.slice(pos);
            inp.focus();
            // trigger input change to resize
            var ev=new Event('input');inp.dispatchEvent(ev);
          }
          panel.classList.remove('open');
          tcEmojiPanelOpen=false;
        };
        panel.appendChild(sp);
      });
    }
    panel.classList.add('open');
    tcEmojiPanelOpen=true;
  }
};

// Close emoji panel when tapping elsewhere
document.addEventListener('click',function(e){
  if(tcEmojiPanelOpen&&!e.target.closest('#tc-emoji-panel')&&!e.target.closest('#tc-emoji-btn')){
    var panel=document.getElementById('tc-emoji-panel');
    if(panel)panel.classList.remove('open');
    tcEmojiPanelOpen=false;
  }
});

// ── TYPING INDICATOR ──
// Who is typing goes over a Realtime broadcast channel per conversation ("hh-typing:<conv>", event "typing",
// payload { uid, name }); it is never stored. You send at most every 3 seconds while typing; a name shows for 5 seconds
// after their last event (or until their message arrives).
var tcTypingTimer=null;
var tcTypingUsers={};   // uid -> { name, at }
var tcTypingCh=null,tcTypingConv='',tcTypingSentAt=0;
function tcSubscribeTyping(chId){
  if(!tcUser||!tcDbChannel||!chId||chId==='settings')return;
  var conv=tcConvKey(chId);
  if(tcTypingCh&&tcTypingConv===conv)return;
  if(tcTypingCh){try{HubDB.client.removeChannel(tcTypingCh);}catch(e){}}
  tcTypingConv=conv;tcTypingSentAt=0;
  try{
    tcTypingCh=HubDB.client.channel('hh-typing:'+conv)
      .on('broadcast',{event:'typing'},function(msg){
        var p=(msg&&msg.payload)||{};
        if(!p.uid||p.uid===tcMyUid()||conv!==tcConvKey(tcChannel))return;
        tcTypingUsers[p.uid]={name:String(p.name||tcStaffName(p.uid)||'Someone').slice(0,60),at:Date.now()};
        tcRenderTyping();
      })
      .subscribe();
  }catch(e){tcTypingCh=null;}
}
function tcSetTyping(isTyping){
  if(!isTyping||!tcUser||!tcTypingCh||tcTypingConv!==tcConvKey(tcChannel))return;
  var now=Date.now();if(now-tcTypingSentAt<3000)return;
  tcTypingSentAt=now;
  try{tcTypingCh.send({type:'broadcast',event:'typing',payload:{uid:tcMyUid(),name:tcUser}});}catch(e){}
}
function tcRenderTyping(){
  var cutoff=Date.now()-5000,msgs=tcMessages[tcChannel]||[];
  Object.keys(tcTypingUsers).forEach(function(u){
    var t=tcTypingUsers[u];
    // Their message arrived: they're done typing.
    if(t.at<=cutoff||msgs.some(function(m){return m.ts>=t.at-1000&&m.sender===t.name;}))delete tcTypingUsers[u];
  });
  var names=Object.keys(tcTypingUsers).map(function(u){return tcTypingUsers[u].name.split(' ')[0];});
  var bar=document.getElementById('tc-typing-bar');
  var txt=document.getElementById('tc-typing-text');
  if(names.length&&bar&&txt){
    txt.textContent=(names.length>2?names.slice(0,2).join(', ')+' and '+(names.length-2)+' more':names.join(' and '))+(names.length===1?' is':' are')+' typing';
    bar.hidden=false;bar.style.display='';
  } else if(bar){
    bar.hidden=true;
  }
}

var tcSendChain=Promise.resolve();
// Messages are saved one after another, so a quick burst is stored in the order it was typed.
window.tcSend=async function(){
  if(tcEditing){tcSaveEdit();return;}
  var inp=document.getElementById('tc-input');
  var text=(inp.value||'').trim();
  if(tcIsPj(tcChannel)&&!tcProjectActive(tcChannel)){tcShowNotif('This project is archived. A manager can reopen it.',tcChannel,'Not sent');return;}
  var files=(window.hqChatMedia&&hqChatMedia.count())?hqChatMedia.take():[];
  if((!text&&!files.length)||!tcUser){if(files.length)hqChatMedia.restore(files);return;}
  var typed=text,reply=tcReplyTo;
  if(reply){text='> '+tcFirst(reply.sender)+': '+reply.snip.replace(/\n/g,' ')+'\n'+text;tcReplyTo=null;tcPaintReply();}
  inp.value='';inp.style.height='auto';
  var mb=document.getElementById('tc-mention-box');
  if(mb)mb.style.display='none';
  var btn=document.getElementById('tc-send-btn');
  if(btn){btn.classList.remove('is-ready');btn.disabled=true;}
  var msgId=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){var r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);});
  var msg={id:msgId,sender:tcUser,text:text,ts:Date.now(),reactions:{},pending:true,attachments:files.length?hqChatMedia.preview(files):[],uploading:files.length>0};
  // Add to local state immediately so it shows up right away
  if(!tcMessages[tcChannel])tcMessages[tcChannel]=[];
  tcMessages[tcChannel].push(msg);
  tcLastSeen[tcChannel]=msg.ts;
  // Make sure messages area is visible and input bar is flex
  var box=document.getElementById('tc-messages');
  var inp=document.getElementById('tc-inputbar');
  if(box&&box.style.display==='none')box.style.display='block';
  if(inp&&inp.style.display==='none'){inp.style.display='-webkit-flex';inp.style.display='flex';}
  tcRenderMessages();
  var sentTo=tcChannel;
  tcDrafts[sentTo]='';
  var job=tcSendChain.then(async function(){
    var att=files.length?await hqChatMedia.upload(sentTo,files):[];
    var body={id:msgId,text:text.slice(0,4000),attachments:att};
    if(tcIsGr(sentTo)){body.group_id=tcGrId(sentTo);return HubDB.client.from('hub_group_messages').insert(body);}
    if(tcIsDm(sentTo)){body.recipient_id=tcDmUid(sentTo);return HubDB.client.from('hub_direct_messages').insert(body);}
    body.channel=sentTo;return HubDB.client.from('hub_messages').insert(body);
  });
  tcSendChain=job.catch(function(){});
  var res;try{res=await job;}catch(err){res={error:err};}
  if(res.error){
    tcMessages[sentTo]=(tcMessages[sentTo]||[]).filter(function(m){return m.id!==msgId;});
    tcRenderMessages();
    inp=document.getElementById('tc-input');
    if(inp&&!inp.value)inp.value=typed;
    if(reply&&!tcReplyTo&&tcChannel===sentTo){tcReplyTo=reply;tcPaintReply();}
    if(files.length&&window.hqChatMedia)hqChatMedia.restore(files);
    tcShowNotif('Message not sent: '+(/row-level security/i.test(res.error.message||'')?'your account can\'t post right now. Ask a manager.':(res.error.message||'check your connection'))+'. It is back in the box to try again.',sentTo,'Not sent');
    return;
  }
  tcQueueFetch(sentTo);
};

window.tcKeyDown=function(e){
  var mb=document.getElementById('tc-mention-box');
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();tcSend();return;}
  if(e.key==='Escape'&&tcEditing){e.preventDefault();e.stopPropagation();tcStopEdit(true);return;}
  // Up arrow in an empty box edits your last message, as in most chat apps.
  if(e.key==='ArrowUp'&&!tcEditing&&!e.target.value&&!(window.hqChatMedia&&hqChatMedia.count())){
    var ms=tcMessages[tcChannel]||[];for(var i=ms.length-1;i>=0;i--){if(tcCanEdit(ms[i])){e.preventDefault();window.tcStartEdit(ms[i].id);return;}if(tcIsMine(ms[i])&&!ms[i].deleted)return;}
    return;
  }
  if(e.key==='Tab'&&mb&&mb.style.display!=='none'){e.preventDefault();var first=mb.querySelector('.tc-mention-item');if(first)first.click();}
};

window.tcInputChange=function(el){
  el.style.height='auto';
  el.style.height=Math.min(el.scrollHeight,120)+'px';
  var btn=document.getElementById('tc-send-btn');
  var hasTxt=el.value.trim().length>0||!!(window.hqChatMedia&&hqChatMedia.count());
  if(btn){
    btn.classList.toggle('is-ready',hasTxt);
    btn.disabled=!hasTxt;
  }
  if(tcUser&&el.value.trim())tcSetTyping(true);
  var before=el.value.slice(0,el.selectionStart);
  var match=before.match(/@(\w*)$/);
  var mb=document.getElementById('tc-mention-box');
  if(match&&mb){
    var q=match[1].toLowerCase();
    var suggestions=TC_NAMES.filter(function(n){return n!==tcUser&&n.toLowerCase().indexOf(q)===0;});
    if(suggestions.length){
      mb.style.display='block';
      mb.innerHTML='';
      suggestions.forEach(function(n){
        var d=document.createElement('div');
        d.className='tc-mention-item';
        d.innerHTML='<div class="tc-av is-sm">'+tcEsc(tcInitials(n))+'</div>'
          +'<span>@'+tcEsc(n)+'</span>';
        d.onclick=function(){window._tcInsertMention(n);};
        mb.appendChild(d);
      });
      return;
    }
  }
  if(mb)mb.style.display='none';
};

window._tcInsertMention=function(name){
  var inp=document.getElementById('tc-input');
  var cur=inp.selectionStart;
  inp.value=inp.value.slice(0,cur).replace(/@(\w*)$/,'@'+name+' ')+inp.value.slice(cur);
  var mb=document.getElementById('tc-mention-box');
  if(mb)mb.style.display='none';
  inp.focus();
};

function tcRenderSettings(){
  var sp=document.getElementById('tc-settings-panel');
  var msgs=document.getElementById('tc-messages');
  var inp=document.getElementById('tc-inputbar');
  if(!sp)return;
  sp.style.display='block';
  if(msgs)msgs.style.display='none';
  if(inp)inp.style.display='none';
  // avatar + name
  var av=document.getElementById('tc-settings-avatar');
  var nm=document.getElementById('tc-settings-name');
  if(av){av.style.background=tcColor(tcUser);av.textContent=tcInit2(tcUser);}
  if(nm)nm.textContent=tcUser;
  // channel list
  var cl=document.getElementById('tc-settings-ch-list');
  if(cl){
    cl.innerHTML='';
    TC_CHANNELS.filter(function(c){return!c.isSettings;}).forEach(function(ch){
      var d=document.createElement('div');
      d.style.cssText='display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)';
      d.innerHTML='<span>'+ch.icon+'</span><span>#'+ch.label+'</span>';
      cl.appendChild(d);
    });
  }
}

// Your chat name is your Hero HQ name; an admin can change it in the Admin Panel.
window.tcChangeName=function(){
  alert('Your chat name comes from your Hero HQ login'+(tcUser?' ('+tcUser+')':'')+'. An admin can change it in the Admin Panel.');
};

function tcBuildLogin(){
  var chips=document.getElementById('tc-name-chips');
  if(!chips)return;
  window._tcSelectedChip='';
  chips.innerHTML='';
  var all=TC_NAMES.concat(['__custom__']);
  all.forEach(function(n){
    var d=document.createElement('div');
    d.id='tc-chip-'+n;
    d.style.cssText='padding:8px 16px;border-radius:100px;border:1px solid var(--border2);background:var(--off);color:var(--text2);font-size:14px;font-weight:500;cursor:pointer;transition:all .15s;user-select:none';
    d.textContent=n==='__custom__'?'+ Other':n;
    d.onclick=function(){window._tcChipSel(n);};
    chips.appendChild(d);
  });
}

window._tcChipSel=function(n){
  document.querySelectorAll('[id^="tc-chip-"]').forEach(function(el){
    el.classList.remove('is-on');
  });
  var el=document.getElementById('tc-chip-'+n);
  if(el){el.classList.add('is-on');}
  var ci=document.getElementById('tc-custom-input');
  if(ci)ci.style.display=n==='__custom__'?'block':'none';
  window._tcSelectedChip=n;
};
window._tcSelectedChip='';

window.tcJoin=async function(){
  var name=(window.authUser&&window.authUser.username)||'';
  if(!name)return;
  var btn=document.getElementById('tc-join-btn');
  if(btn){btn.textContent='Connecting...';btn.disabled=true;}
  tcUser=name;
  try{localStorage.setItem('wh-chat-user',name);}catch(e){}
  try{TC_STAFF=await HubDB.staff();TC_NAMES=TC_STAFF.filter(function(x){return x.active;}).map(function(x){return x.display_name;});}catch(e){}
  try{var saved=JSON.parse(localStorage.getItem(tcSeenKey())||'{}');Object.keys(saved).forEach(function(k){if(!tcLastSeen[k]||saved[k]>tcLastSeen[k])tcLastSeen[k]=saved[k];});}catch(e){}
  TC_CHANNELS.forEach(function(ch){if(!tcLastSeen[ch.id])tcLastSeen[ch.id]=Date.now();if(!tcMessages[ch.id])tcMessages[ch.id]=[];});
  tcSaveSeen();
  tcStartPolling();
  // The channel list shimmers its previews until the first fetch is in.
  document.documentElement.classList.add('m-tc-loading');
  try{await Promise.all(TC_CHANNELS.filter(function(ch){return !ch.isSettings;}).map(function(ch){return tcFetchChannel(ch.id);}).concat([tcLoadDms(),tcLoadGroups(),tcLoadProjects()]));}
  finally{document.documentElement.classList.remove('m-tc-loading');}
  tcLoadReads(tcChannel);tcLoadPins(tcChannel);tcSubscribeTyping(tcChannel);
  var login=document.getElementById('tc-login');
  if(login)login.style.display='none';
  var av=document.getElementById('tc-my-avatar');
  if(av){av.style.background=tcColor(name);av.textContent=tcInit2(name);}
  tcRenderTabs();
  setTimeout(function(){
    var box=document.getElementById('tc-messages');
    if(box)box.scrollTop=box.scrollHeight;
  },300);
};

var _origGoTo=goTo;
window.goTo=function(id){
  _origGoTo(id);
  if(id==='teamchat'){
    var tcEl=document.getElementById('teamchat');
    tcEl.style.display='flex';
    tcEl.style.height=window.innerHeight+'px';
    if(!tcUser||!tcDbChannel){tcJoin();}
    else {tcMarkRead(tcChannel);tcRenderTabs();tcRenderMessages();tcQueueFetch(tcChannel);}
  }
  // Chat stays connected on other screens so new messages show as unread on the menu.
  if(typeof hubUpdateChatBadge==='function')hubUpdateChatBadge();
};
// Connect chat in the background as soon as someone signs in.
window.hhChatBackground=function(){if(window.authUser&&(!tcUser||!tcDbChannel))tcJoin();};
document.addEventListener('visibilitychange',function(){if(tcChatVisible()){tcMarkRead(tcChannel);tcRenderTabs();if(window.hhPaintChatList)window.hhPaintChatList();hubUpdateChatBadge();}});

var _tcStyle=document.createElement('style');
_tcStyle.textContent='#teamchat{display:none}#teamchat.active{display:flex!important}';
document.head.appendChild(_tcStyle);

})();


function assetMaintenanceHtml(item){
  var parts=[];
  if(item.lastService)parts.push('Last service: '+assetHtml(item.lastService));
  if(item.nextService)parts.push('Next due: '+assetHtml(item.nextService));
  if(item.serviceInterval)parts.push('Interval: '+assetHtml(item.serviceInterval));
  if(item.hours)parts.push('Hours/Miles: '+assetHtml(item.hours));
  if(!parts.length)return '';
  var cls='service-pill';
  try{if(item.nextService){var due=new Date(item.nextService+'T23:59:59').getTime();var now=Date.now();if(due<now)cls+=' maintenance-overdue';else if(due-now<14*24*60*60*1000)cls+=' maintenance-due';}}catch(e){}
  return '<div class="'+cls+'">🔧 '+parts.join(', ')+'</div>';
}

function assetMaintenanceDueItems(){
  var now=Date.now(), soon=now+14*24*60*60*1000;
  return Object.values(assetBuildInventory()).filter(function(i){
    if(!i.nextService)return false;
    var t=new Date(i.nextService+'T23:59:59').getTime();
    return !isNaN(t)&&t<=soon&&i.status!=='Retired';
  }).sort(function(a,b){return String(a.nextService).localeCompare(String(b.nextService));});
}

function assetRenderMaintenance(){
  var el=document.getElementById('asset-maint-due-list'); if(!el)return;
  var list=assetMaintenanceDueItems();
  el.innerHTML=list.length?list.map(function(i){return '<div class="admin-mini-row '+(new Date(i.nextService+'T23:59:59').getTime()<Date.now()?'maintenance-overdue':'maintenance-due')+'"><strong>'+assetHtml(i.tag)+', '+assetHtml(i.asset||'Asset')+'</strong><span>Next service: '+assetHtml(i.nextService||'Not set')+(i.hours?', '+assetHtml(i.hours):'')+'</span></div>';}).join(''):'<div class="empty-state" style="padding:16px">No service due in the next 14 days.</div>';
}

async function assetLogMaintenance(){
  var tag=(document.getElementById('a-maint-tag').value||'').trim().toUpperCase();
  var date=document.getElementById('a-maint-date').value||assetToday();
  var hours=(document.getElementById('a-maint-hours').value||'').trim();
  var next=(document.getElementById('a-maint-next').value||'').trim();
  var work=(document.getElementById('a-maint-work').value||'').trim();
  var notes=(document.getElementById('a-maint-notes').value||'').trim();
  if(!tag||!work){alert('Please enter Asset Tag and Service Performed.');return;}
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  var entry={id:entryId,type:'Maintenance',status:'Available',tag:tag,asset:'',date:date,lastService:date,nextService:next,hours:hours,notes:work+(notes?' — '+notes:''),ts:Date.now(),createdBy:assetCurrentUserName()};
  await assetSaveEntry(entry);
  ['a-maint-tag','a-maint-hours','a-maint-next','a-maint-work','a-maint-notes'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  pwShowToast('✓ Maintenance saved for '+tag,'green');
  assetRenderAll();
}

// extend renderer for maintenance tab
(function(){
  var old=window.assetRenderAll||assetRenderAll;
  window.assetRenderAll=function(){old();assetRenderMaintenance();if(typeof employeeDashboardLoad==='function')employeeDashboardLoad();};
})();

// Employee Dashboard


function whTimeAgo(ts){
  if(!ts)return '';
  var diff=Math.max(0,Date.now()-ts);
  var m=Math.floor(diff/60000);
  if(m<1)return 'Just now';
  if(m<60)return m+' min ago';
  var h=Math.floor(m/60);
  if(h<24)return h+' hr'+(h===1?'':'s')+' ago';
  var d=Math.floor(h/24);
  if(d<7)return d+' day'+(d===1?'':'s')+' ago';
  return new Date(ts).toLocaleDateString();
}


function hh572ProfileRows(){
  var rows=[];
  try{if(Array.isArray(window.empProfileData)&&window.empProfileData.length)rows=window.empProfileData.slice();}catch(e){}
  if(!rows.length){try{rows=JSON.parse(localStorage.getItem('wh-employee-profiles')||'[]')||[];}catch(e){rows=[];}}
  return rows.filter(function(x){return x&&x.name&&x.homeVisibility!=='hide';});
}
function hh572DaysUntilMonthDay(dateValue){
  if(!dateValue)return null;
  var parts=String(dateValue).split('-');
  if(parts.length<3)return null;
  var month=Number(parts[1])-1, day=Number(parts[2]);
  if(!isFinite(month)||!isFinite(day))return null;
  var now=new Date();
  var target=new Date(now.getFullYear(),month,day);
  target.setHours(0,0,0,0);
  var today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  if(target<today)target.setFullYear(target.getFullYear()+1);
  return Math.round((target-today)/(24*60*60*1000));
}
function hh572MilestoneSummary(){
  var rows=hh572ProfileRows();
  var items=[];
  rows.forEach(function(x){
    var bd=hh572DaysUntilMonthDay(x.birthday);
    if(bd!==null&&bd<=7)items.push({days:bd,label:(bd===0?'Today':bd===1?'Tomorrow':'In '+bd+' days')+': '+x.name+' birthday'});
    var hd=hh572DaysUntilMonthDay(x.hireDate);
    if(hd!==null&&hd<=7){
      var years=0;try{years=(new Date()).getFullYear()-Number(String(x.hireDate).slice(0,4));}catch(e){}
      items.push({days:hd,label:(hd===0?'Today':hd===1?'Tomorrow':'In '+hd+' days')+': '+x.name+(years>0?' '+years+' yr anniversary':' work anniversary')});
    }
  });
  items.sort(function(a,b){return a.days-b.days;});
  return {count:items.length,meta:items.length?items.slice(0,2).map(function(i){return i.label;}).join(', '):'No milestones this week'};
}



function hh23DashSet(id,value){var el=document.getElementById(id);if(el)el.textContent=value;}
function hh23DashHtml(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function hh23DashItem(title,meta,cls){return '<div class="hh-v23-feed-item '+(cls||'')+'"><div><strong>'+hh23DashHtml(title)+'</strong><span>'+hh23DashHtml(meta||'')+'</span></div></div>';}
function hh23DashProfileCerts(){
  var rows=[];try{rows=hh572ProfileRows();}catch(e){rows=[];}
  var out=[],now=new Date();now.setHours(0,0,0,0);
  rows.forEach(function(p){
    var certs=p.certifications||p.certs||p.trainingRecords||p.training||[];
    if(!Array.isArray(certs))return;
    certs.forEach(function(c){
      var date=c.expires||c.expiration||c.expirationDate||c.renewalDate||c.dueDate;
      if(!date)return;
      var t=new Date(String(date)+'T00:00:00'); if(isNaN(t.getTime()))return;
      var days=Math.ceil((t-now)/(24*60*60*1000));
      if(days<=60)out.push({name:p.name||'Employee',title:c.name||c.title||c.certification||'Certification',days:days,date:String(date)});
    });
  });
  out.sort(function(a,b){return a.days-b.days;});
  return out;
}
function hh23UpdateWeatherSnapshot(){
  hh23DashSet('hh-v23-wash',(document.getElementById('ow-wash')||{}).textContent||'—');
  hh23DashSet('hh-v23-drone',(document.getElementById('ow-drone')||{}).textContent||'—');
  hh23DashSet('hh-v23-rain',(document.getElementById('ow-rain')||{}).textContent||'—');
  hh23DashSet('hh-v23-work',(document.getElementById('ow-work-metric')||{}).textContent||'—');
  var st=(document.getElementById('ow-status')||{}).textContent||'Live';
  hh23DashSet('hh-v23-weather-badge',st);
  var sum=(document.getElementById('ow-summary')||{}).textContent||'Weather snapshot';
  hh23DashSet('hh-v23-weather-title',sum.length>32?sum.slice(0,32)+'…':sum);
}

function hh36WeatherIconName(code){
  code=Number(code);
  if(code===0)return 'w-clear';
  if(code===1||code===2)return 'w-partly';
  if(code===45||code===48)return 'w-fog';
  if((code>=51&&code<=67)||(code>=80&&code<=82))return 'w-rain';
  if((code>=71&&code<=77)||code===85||code===86)return 'w-snow';
  if(code>=95)return 'w-storm';
  return 'w-cloud';
}
// Weather icons are Solar SVGs (js/icons.js); returns markup, not text.
function hh36WeatherIcon(code,size){
  return (typeof window.hhIcon==='function')?window.hhIcon(hh36WeatherIconName(code),size||22):'';
}
// Clear or partly cloudy hours after dark show the moon instead of the sun.
function hh36HourIcon(code,iso){
  var h=new Date(iso).getHours(), n=Number(code);
  if(window.hhIcon&&(h>=19||h<6)&&(n===0||n===1||n===2))return window.hhIcon('moon',20);
  return hh36WeatherIcon(code,20);
}
function hh36Condition(code){
  code=Number(code);
  if(!isFinite(code))return 'Forecast';
  if(code===0)return 'Clear';
  if(code<=2)return 'Partly cloudy';
  if(code===3)return 'Overcast';
  if(code<=49)return 'Fog';
  if(code<=59)return 'Drizzle';
  if(code<=69)return 'Rain';
  if(code<=79)return 'Snow';
  if(code<=82)return 'Showers';
  return 'Thunderstorms';
}
function hh36DayName(iso,idx){
  if(idx===0)return 'Today';
  var d=new Date(String(iso)+'T12:00:00');
  if(isNaN(d.getTime()))return 'Day '+(idx+1);
  return d.toLocaleDateString([], {weekday:'short'});
}
function hh36HourLabel(iso){
  var d=new Date(iso);
  if(isNaN(d.getTime()))return '—';
  return d.toLocaleTimeString([], {hour:'numeric'}).replace(' ', '');
}
function hh36ForecastCityLabel(label){
  label=String(label||'').trim();
  if(!label||/^current location$/i.test(label)||/^current weather location$/i.test(label))return 'Near you';
  return label.replace(/,\s*United States$/i,'').replace(/,\s*USA$/i,'');
}
// The Weather card itself is drawn by js/weather-card.js (the dashboard widget and the phone At a glance card).
function hh36RenderForecast(payload,offline){
  if(!payload)return;
  if(window.hqWeatherCard&&typeof window.hqWeatherCard.paint==='function')window.hqWeatherCard.paint(payload,!!offline);
}
try{window.hh36RenderForecast=hh36RenderForecast;}catch(e){}

try{window.hh23UpdateWeatherSnapshot=hh23UpdateWeatherSnapshot;}catch(e){}
function hh23RenderDashboardOps(ctx){
  ctx=ctx||{};
  var norm=(typeof assetNormalize==='function')?assetNormalize:function(v){return String(v||'').toLowerCase().trim();};
  var name=ctx.name||'there';
  var inv=ctx.inventory||[];
  var pendingPto=Number(ctx.pendingPto||0), needsRepair=Number(ctx.needsRepair||0), inspectionNeedsReview=Number(ctx.inspectionNeedsReview||0), ack=Number(ctx.ack||0), urgent=Number(ctx.urgent||0);
  var isAdmin=!!ctx.isAdmin;
  var teamCount=(window.TEAM_MEMBERS&&Array.isArray(window.TEAM_MEMBERS))?window.TEAM_MEMBERS.length:0;
  var working=teamCount?Math.max(0,teamCount-pendingPto):'—';
  hh23DashSet('hh-v23-working',working);hh23DashSet('hh-v23-pto',pendingPto);hh23DashSet('hh-v23-training',0);hh23DashSet('hh-v23-unavailable',0);
  var attention=[];
  if(ack>0)attention.push(hh23DashItem('Acknowledgments',ack+' announcement'+(ack===1?'':'s')+' pending','danger'));
  if(urgent>0)attention.push(hh23DashItem('Urgent announcement',urgent+' urgent announcement'+(urgent===1?'':'s')+' active','danger'));
  if(needsRepair>0)attention.push(hh23DashItem('Assets need repair',needsRepair+' asset'+(needsRepair===1?'':'s')+' marked needs repair','warn'));
  if(inspectionNeedsReview>0)attention.push(hh23DashItem('Inspection needs review',inspectionNeedsReview+' inspection'+(inspectionNeedsReview===1?'':'s')+' flagged','warn'));
  if(pendingPto>0&&isAdmin)attention.push(hh23DashItem('PTO Request Pending',pendingPto+' request'+(pendingPto===1?'':'s')+' waiting','warn'));
  var at=document.getElementById('hh-v23-attention-list');if(at)at.innerHTML=attention.length?attention.join(''):hh23DashItem('All clear','No pending dashboard actions','good');
  var mine=inv.filter(function(i){return norm(i.employee)===norm(name)&&i.status==='Checked Out';});
  var ma=document.getElementById('hh-v23-my-assets');if(ma)ma.innerHTML=mine.length?mine.slice(0,4).map(function(i){return hh23DashItem(i.tag||i.asset||'Assigned asset',(i.asset||'Tool')+(i.lastDate?', '+i.lastDate:''),'');}).join(''):hh23DashItem('No assigned assets','Nothing is currently checked out to you','good');
  var hero=[];
  try{var ms=hh572MilestoneSummary(); if(ms.count>0)hero.push(hh23DashItem('Milestones this week',ms.meta,'good'));}catch(e){}
  try{(window.annItems||[]).slice(0,2).forEach(function(a){hero.push(hh23DashItem(a.priority==='urgent'?'Urgent announcement':'Announcement',a.title||'Company update',a.priority==='urgent'?'danger':''));});}catch(e){}
  // Shout outs show in their own list above this feed (hh-hero-shouts, shoutout.js).
  var hf=document.getElementById('hh-v23-hero-feed');if(hf)hf.innerHTML=hero.length?hero.join(''):hh23DashItem('No recent activity','Announcements, recognition, and milestones will appear here','');
  var certs=hh23DashProfileCerts();
  var certCount=certs.filter(function(c){return c.days<=60;}).length;
  hh23DashSet('hh-v23-kpi-certs',certCount);
  var certCard=document.getElementById('hh-v23-cert-alerts');if(certCard)certCard.style.display=isAdmin?'block':'none';
  var cl=document.getElementById('hh-v23-cert-list');if(cl)cl.innerHTML=certs.length?certs.slice(0,5).map(function(c){return hh23DashItem(c.title,c.name+', '+(c.days<0?Math.abs(c.days)+' days overdue':c.days+' days left')+', '+c.date,c.days<0?'danger':'warn');}).join(''):hh23DashItem('No certification alerts','No expiring certifications found in employee profiles','good');
  hh23UpdateWeatherSnapshot();
}
// Manager overview is for managers and admins only (role from auth.js on <html data-role>). Returns whether it shows.
function hhIsManagerRole(){
  var role=String((document.documentElement.dataset&&document.documentElement.dataset.role)||(window.authUser&&window.authUser.role)||'').toLowerCase();
  return role==='admin'||role==='manager';
}
function hhApplyManagerOverview(){
  var show=hhIsManagerRole();
  var card=document.getElementById('hh-manager-overview');
  if(card){
    card.style.display=show?'block':'none';
  }
  hhFillDashIcons();
  return show;
}
// Dashboard markup marks its icons with data-hh-icon="name" (and optional data-hh-icon-size); fill them from hhIcon.
function hhFillDashIcons(){
  if(typeof window.hhIcon!=='function')return;
  document.querySelectorAll('#home [data-hh-icon]').forEach(function(el){
    if(el.querySelector('svg'))return;
    var svg=window.hhIcon(el.getAttribute('data-hh-icon'),+(el.getAttribute('data-hh-icon-size')||20));
    if(svg)el.innerHTML=svg;
  });
}
try{window.hhFillDashIcons=hhFillDashIcons;window.hhIsManagerRole=hhIsManagerRole;window.hhApplyManagerOverview=hhApplyManagerOverview;}catch(e){}
async function employeeDashboardLoad(){
  var now=Date.now();
  var todayKey=(typeof assetToday==='function')?assetToday():new Date().toISOString().split('T')[0];
  var userForDash = (typeof hhStableCurrentUser==='function' ? hhStableCurrentUser() : null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
  var name = (typeof hhStableCurrentName==='function' && hhStableCurrentName()) || (userForDash && (userForDash.username || userForDash.name || userForDash.displayName)) || 'there';
  var esc=(typeof assetHtml==='function')?assetHtml:function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var norm=(typeof assetNormalize==='function')?assetNormalize:function(v){return String(v||'').toLowerCase().trim();};
  var setText=function(id,v){var el=document.getElementById(id);if(el)el.textContent=v;};
  var showBadge=function(id,v){var el=document.getElementById(id);if(!el)return; if(v>0){el.textContent=v>99?'99+':v;el.style.display='flex';}else{el.style.display='none';}};
  var item=function(title,meta,cls){return '<div class="ed-item '+(cls||'')+'"><div><strong>'+esc(title)+'</strong><br><span>'+esc(meta||'')+'</span></div></div>';};

  try{
    var g=document.getElementById('ed-greeting');
    if(g)g.textContent='Good '+(new Date().getHours()<12?'morning':new Date().getHours()<17?'afternoon':'evening')+', '+name;

    // The asset log normally loads when the Assets screen opens; the dashboard needs it too.
    if(!assetLatestData||!Object.keys(assetLatestData).length){try{assetLatestData=await hh51FetchJsonCached('assetLog','hub_asset_events',30000);}catch(e){}}
    var inv=(typeof assetBuildInventory==='function')?Object.values(assetBuildInventory()):[];
    var mine=inv.filter(function(i){return norm(i.employee)===norm(name)&&i.status==='Checked Out';}).length;
    var checkedOut=inv.filter(function(i){return i.status==='Checked Out';}).length;
    var needsRepair=inv.filter(function(i){return i.status==='Needs Repair';}).length;

    var ann=(window.annItems||[]).filter(function(a){return !a.expiresTs||a.expiresTs>now;});
    var urgent=ann.filter(function(a){return a.priority==='urgent';}).length;
    var key=(typeof annUserKey==='function')?annUserKey(name):norm(name).replace(/[^a-z0-9]/g,'_');
    var ack=ann.filter(function(a){return a.requireAck&&(!a.acks||!a.acks[key]);}).length;
    var unread=typeof window.hhAnnUnread==='function'?window.hhAnnUnread():ann.filter(function(a){return a.ts>((parseInt(localStorage.getItem('wh-ann-last')||'0'))||0);}).length;

    var tos={};
    try{tos=(window.whTimeOffStats&&await window.whTimeOffStats())||{};}catch(e){}
    var pendingPto=tos.pending||0;

    var inspections=[];
    try{
      var d=await hh51FetchJsonCached('inspections','hub_truck_inspections',30000)||{};
      inspections=Object.values(d);
    }catch(e){}

    var todaysInspections=inspections.filter(function(x){return x.date===todayKey;});
    var inspectionNeedsReview=inspections.filter(function(x){return x.status==='Needs Review';}).length;
    var trucksOut=(typeof truckOutOfService==='function')?truckOutOfService(inspections):[];
    var oosBox=document.getElementById('fo-oos-banner');
    if(oosBox){
      oosBox.hidden=!trucksOut.length;
      oosBox.innerHTML=trucksOut.length?'<span class="fo-oos-ic">'+(window.hhIcon?hhIcon('alert-triangle',24):'')+'</span><div><strong>'+trucksOut.length+' truck'+(trucksOut.length===1?'':'s')+' out of service</strong><span>'+trucksOut.map(function(x){return esc(x.truck)+': '+esc((x.groundingFailed||x.failedItems||[]).join(', ')||'failed inspection');}).join(', ')+'</span></div><button type="button" class="fo-oos-btn" onclick="goTo(\'truckinspect\');setTimeout(function(){truckSetFilter(\'oos\')},300)">Review</button>':'';
    }
    if(window.foRenderMyDayCard)try{window.foRenderMyDayCard();}catch(e){}

    setText('ed-urgent-ann',urgent);
    setText('ed-ack-needed',ack);
    setText('ed-my-tools',mine);
    setText('ed-timeoff',pendingPto);

    setText('ed-admin-checked',checkedOut);
    setText('ed-admin-repair',needsRepair);
    setText('ed-admin-pto',pendingPto);
    setText('ed-admin-inspections',todaysInspections.length);

    // Hero HQ v74 mobile operations snapshot. Uses existing dashboard values only; no new database reads.
    try{
      var hhMobileAlerts=(Number(urgent)||0)+(Number(ack)||0);
      setText('m-wel-2',checkedOut);
      setText('hh-mobile-pto',pendingPto);
      setText('hh-mobile-alerts',hhMobileAlerts);
    }catch(e){}
    var dashUser = userForDash || (typeof hhStableCurrentUser==='function' ? hhStableCurrentUser() : null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
    var isAdmin=!!(dashUser&&String(dashUser.role||'').toLowerCase()==='admin');
    // Working today: one shared count (timeoff.js hhTeamToday) for the welcome card, the Team today ring and Manager overview.
    if(typeof window.hhUpdateTeamToday==='function')window.hhUpdateTeamToday();
    var isManagerView=hhApplyManagerOverview();
    if(isManagerView){
      setText('mcc-unread-msgs', unread+' / '+ack);   // the label reads "Unread / acknowledgements": the same two numbers the menu and News show
      setText('hh-mo-review-meta', inspectionNeedsReview>0?(inspectionNeedsReview+' inspection'+(inspectionNeedsReview===1?'':'s')+' to review'):'');
      setText('hh-mo-oos-meta', trucksOut.length?(trucksOut.length+' truck'+(trucksOut.length===1?'':'s')+' out of service'):'');
      // Jobs at risk (high-risk coverage days) is filled in by hh54RenderManagerCommandCenter in timeoff.js.
      if(window.hh54RenderManagerCommandCenter)window.hh54RenderManagerCommandCenter();
      if(window.hh541LoadOperationsWeather)window.hh541LoadOperationsWeather(false);
    }

    var actions=[];
    if(trucksOut.length)actions.push(item('Truck out of service',trucksOut.map(function(x){return x.truck;}).join(', ')+' failed a must-pass check','danger'));
    if(ack>0)actions.push(item('Acknowledgments',ack+' announcement'+(ack===1?'':'s')+' pending','danger'));
    if(urgent>0)actions.push(item('Urgent announcement',urgent+' urgent announcement'+(urgent===1?'':'s')+' active','danger'));
    if(needsRepair>0)actions.push(item('Assets need repair',needsRepair+' asset'+(needsRepair===1?'':'s')+' marked needs repair','warn'));
    if(inspectionNeedsReview>0)actions.push(item('Inspection needs review',inspectionNeedsReview+' inspection'+(inspectionNeedsReview===1?'':'s')+' flagged','warn'));
    if(pendingPto>0&&isAdmin)actions.push(item('PTO Request Pending',pendingPto+' request'+(pendingPto===1?'':'s')+' waiting','warn'));
    var ar=document.getElementById('action-required');
    if(ar)ar.innerHTML=actions.length?actions.join(''):'No pending actions';
    setText('hh-v34-action-count',actions.length);
    setText('hh-v34-action-meta',actions.length?actions.map(function(html){var m=String(html).match(/<strong>(.*?)<\/strong>/);return m?m[1]:'';}).filter(Boolean).slice(0,2).join(', '):'No pending actions');

    // Count on the Action Required card (was the Manager Action Center tile).
    var ac=document.getElementById('home-action-count');
    if(ac){ac.textContent=actions.length;ac.style.display=actions.length?'':'none';}
    var ms=hh572MilestoneSummary();
    setText('home-milestone-count',ms.count);
    setText('home-milestone-meta',ms.meta);

    // Maintenance due: look at nextService fields in current inventory.
    var soon=[];
    inv.forEach(function(a){
      if(!a.nextService)return;
      var t=new Date(a.nextService+'T00:00:00').getTime();
      if(!isNaN(t)&&t-now<14*24*60*60*1000){
        soon.push({tag:a.tag||a.asset||'Asset',asset:a.asset||a.tag||'',next:a.nextService,overdue:t<now});
      }
    });
    soon.sort(function(a,b){return new Date(a.next)-new Date(b.next);});
    var ma=document.getElementById('maintenance-alerts');
    if(ma)ma.innerHTML=soon.length?soon.slice(0,5).map(function(x){return item((x.overdue?'Overdue: ':'Due Soon: ')+x.tag,(x.asset?x.asset+', ':'')+'Next service '+x.next,x.overdue?'danger':'warn');}).join(''):'<span class="m-ok-line">'+(window.hhIcon?hhIcon('check-circle',18):'')+'No maintenance due</span>';
    setText('hh-v34-maint-count',soon.length);
    setText('hh-v34-maint-meta',soon.length?soon.slice(0,2).map(function(x){return (x.overdue?'Overdue: ':'Due Soon: ')+(x.tag||'Asset');}).join(', '):'No maintenance due');

    // Recent activity: combine announcement, asset, and inspection activity.
    var recent=[];
    ann.slice(0,5).forEach(function(a){recent.push({ts:a.ts||0,title:'Announcement posted',meta:(a.title||'Untitled')+', '+(a.author||'')});});
    try{
      var ad=await hh51FetchJsonCached('assetLog','hub_asset_events',30000)||{};
      // The newest 20 events, by when they happened (HubDB.getMap is newest-first, but don't depend on key order).
      Object.values(ad).filter(Boolean).sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,20).forEach(function(x){recent.push({ts:x.ts||0,title:(x.type||'Asset update'),meta:(x.tag||x.asset||'Asset')+(x.employee?', '+x.employee:'')});});
    }catch(e){}
    inspections.slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,10).forEach(function(x){recent.push({ts:x.ts||0,title:'Truck inspection',meta:(x.truck||'Truck')+', '+(x.employee||'')});});
    recent.sort(function(a,b){return (b.ts||0)-(a.ts||0);});
    var ra=document.getElementById('recent-activity');
    if(ra)ra.innerHTML=recent.length?recent.slice(0,6).map(function(x){return item(x.title,(x.meta||'')+(x.ts?', '+whTimeAgo(x.ts):''),'');}).join(''):'No recent activity yet';

    // Section-level badge counts.
    showBadge('home-comm-badge',unread+ack);
    showBadge('home-ops-badge',needsRepair+inspectionNeedsReview+trucksOut.length);
    showBadge('home-tools-badge',0);
    showBadge('home-admin-badge',isAdmin?(pendingPto+needsRepair+inspectionNeedsReview):0);
    if(typeof hh23RenderDashboardOps==='function')hh23RenderDashboardOps({name:name,inventory:inv,pendingPto:pendingPto,needsRepair:needsRepair,inspectionNeedsReview:inspectionNeedsReview,ack:ack,urgent:urgent,isAdmin:isAdmin});
  }catch(e){
    console.warn('Dashboard load failed',e);
    if(window.hhSkeletonClear)hhSkeletonClear('home');
  }
}
setInterval(employeeDashboardLoad,60000);
document.addEventListener('DOMContentLoaded',function(){setTimeout(employeeDashboardLoad,750);setTimeout(employeeDashboardLoad,1800);setTimeout(employeeDashboardLoad,3500);});


// Truck Inspection Module
// The pre-trip checks. A "grounding" check covers something the truck must not be driven without (tires and
// lights for the road), like an airline's minimum equipment list. The others can be put
// right during the day. Any unchecked item marks the inspection Needs Review; a grounding one marks it Out of Service.
var TRUCK_CHECKS=[
  {label:'Oil checked',grounding:false},
  {label:'Tires inspected',grounding:true},
  {label:'Lights working',grounding:true},
  {label:'Water tank / hoses ready',grounding:false},
  {label:'Surface cleaner / reels ready',grounding:false},
  {label:'Fuel checked',grounding:false}
];
var TRUCK_DEFAULTS=['Truck 1','Truck 2','Truck 3','Truck 4','Truck 5'];
function truckIsCheck(label){return TRUCK_CHECKS.some(function(c){return c.label===label;});}
function truckIsGrounding(label){return TRUCK_CHECKS.some(function(c){return c.grounding&&c.label===label;});}
function truckInspectionOutcome(checked,notes){
  checked=Array.isArray(checked)?checked:[];
  var failed=TRUCK_CHECKS.filter(function(c){return checked.indexOf(c.label)<0;}).map(function(c){return c.label;});
  var ground=failed.filter(truckIsGrounding);
  return {checks:checked,failedItems:failed,groundingFailed:ground,grounded:ground.length>0,
    status:ground.length?'Out of Service':(failed.length||String(notes||'').trim())?'Needs Review':'Complete'};
}
function truckTag(truck){return String(truck||'').trim().toUpperCase();}
function truckOpenStatus(s){return s==='Needs Review'||s==='Out of Service';}
// Trucks still out of service: the newest unresolved Out of Service inspection per truck.
function truckOutOfService(rows){
  var seen={}, out=[];
  (rows||[]).slice().sort(function(a,b){return (b.ts||0)-(a.ts||0);}).forEach(function(x){
    var k=truckTag(x.truck); if(!k||seen[k])return; if(x.status==='Out of Service'){seen[k]=1;out.push(x);}
  });
  return out;
}

// Who a field record is about. Field techs are always themselves; managers and admins may pick someone else from
// the staff list (then that person's id goes with the record).
var fieldStaffCache=null;
async function fieldStaffList(){
  if(fieldStaffCache)return fieldStaffCache;
  try{fieldStaffCache=(await HubDB.staff()).filter(function(s){return s&&s.display_name&&s.active!==false;});}catch(e){fieldStaffCache=[];}
  return fieldStaffCache;
}
function fieldMe(){return window.authUser||(typeof authUser!=='undefined'?authUser:null)||{};}
function fieldPerson(name){
  var me=fieldMe(), mine={employee:me.username||String(name||'').trim(),staff_id:me.uid||undefined};
  if(!assetCanManageAssignments())return mine;
  name=String(name||'').trim();
  if(!name||assetNormalize(name)===assetNormalize(me.username))return mine;
  var hit=(fieldStaffCache||[]).filter(function(s){return assetNormalize(s.display_name)===assetNormalize(name);})[0];
  return hit?{employee:hit.display_name,staff_id:hit.user_id}:{employee:name,staff_id:undefined};
}
// Person fields on the field forms: locked to the signed-in person for techs, a staff picker for managers.
function fieldLockPersonInputs(ids){
  var me=fieldMe(), mgr=assetCanManageAssignments();
  ids.forEach(function(id){
    var el=document.getElementById(id); if(!el)return;
    if(!mgr){if(me.username)el.value=me.username;el.readOnly=true;el.classList.add('fo-locked');el.title='Records are filed under your login';return;}
    el.readOnly=false;el.classList.remove('fo-locked');el.setAttribute('list','fo-staff-options');
    if(!el.value&&me.username)el.value=me.username;
  });
  if(mgr)fieldStaffList().then(function(rows){
    var dl=document.getElementById('fo-staff-options');
    if(!dl){dl=document.createElement('datalist');dl.id='fo-staff-options';document.body.appendChild(dl);}
    dl.innerHTML=rows.map(function(s){return '<option value="'+assetHtml(s.display_name)+'"></option>';}).join('');
  });
}

// Saves an inspection. Any failed item is also written to the asset log as a Maintenance entry for that truck (tag =
// truck name), so the truck's history shows it; a grounding failure marks the truck Needs Repair there.
async function truckSaveInspection(rec){
  var out=truckInspectionOutcome(rec.checks,rec.notes);
  var id=rec.id||HubDB.newId();
  var payload=Object.assign({},rec,out,{id:id,ts:Date.now(),createdBy:assetCurrentUserName()});
  if(payload.staff_id===undefined)delete payload.staff_id;
  if(out.failedItems.length)payload.maintenanceEventId='insp-'+id;
  await HubDB.put('hub_truck_inspections',id,payload);
  if(out.failedItems.length){
    try{
      await assetSaveEntry({id:payload.maintenanceEventId,type:'Maintenance',status:out.grounded?'Needs Repair':'Available',tag:truckTag(rec.truck),asset:rec.truck,category:'Vehicle',
        employee:payload.employee||'',condition:out.grounded?'Needs Repair':'Fair',
        notes:(out.grounded?'Out of service after inspection. ':'Inspection follow-up. ')+'Failed: '+out.failedItems.join(', ')+(rec.notes?' — '+rec.notes:''),
        date:rec.date||assetToday(),hours:rec.odometer||'',inspectionId:id,ts:Date.now()});
    }catch(e){console.warn('Hero HQ: inspection saved, but the maintenance entry failed',e);}
  }
  if(typeof hh51DashCache!=='undefined'){hh51DashCache.inspectionsTs=0;hh51DashCache.assetLogTs=0;if(typeof hh51DashPending!=='undefined')hh51DashPending.inspections=null;}
  return payload;
}
function truckOutcomeToast(saved){
  if(saved.status==='Out of Service')hhToast(saved.truck+' is out of service: '+saved.groundingFailed.join(', ')+'. A manager has been flagged.','error');
  else if(saved.status==='Needs Review')pwShowToast('Inspection saved. Needs review'+(saved.failedItems.length?': '+saved.failedItems.join(', '):''),'green');
  else pwShowToast('✓ Inspection submitted','green');
}

// "All good": ticks every check, but only after the person confirms each grounding item one by one.
function truckAllGood(selector,onDone){
  var d=document.getElementById('fo-allgood-dialog');
  if(!d){d=document.createElement('div');d.id='fo-allgood-dialog';d.className='sa-dialog fo-dialog';d.hidden=true;document.body.appendChild(d);
    d.addEventListener('click',function(e){if(e.target===d)truckCloseDialog(d);});}
  var ground=TRUCK_CHECKS.filter(function(c){return c.grounding;});
  d.innerHTML='<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fo-allgood-title"><div class="sa-dialog-head"><h5 id="fo-allgood-title">Everything checked?</h5><button type="button" class="m-icon-btn" aria-label="Close" data-fo-close>'+saIcon('x',22)+'</button></div>'
    +'<div class="sa-dialog-body"><p class="sa-help sa-dialog-lead">These keep the truck off the road if they fail. Confirm you looked at each one.</p>'
    +'<div class="fo-confirm-list">'+ground.map(function(c,i){return '<label class="fo-confirm-row"><input type="checkbox" class="fo-allgood-item" id="fo-ag-'+i+'"><span>I checked: <strong>'+assetHtml(c.label)+'</strong></span></label>';}).join('')+'</div>'
    +'<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-fo-close>Cancel</button><button type="button" class="btn-primary" id="fo-allgood-ok" disabled>Mark all '+TRUCK_CHECKS.length+' checked</button></div></div></div>';
  var ok=d.querySelector('#fo-allgood-ok'), boxes=d.querySelectorAll('.fo-allgood-item');
  boxes.forEach(function(b){b.addEventListener('change',function(){ok.disabled=!Array.prototype.every.call(boxes,function(x){return x.checked;});});});
  d.querySelectorAll('[data-fo-close]').forEach(function(b){b.onclick=function(){truckCloseDialog(d);};});
  ok.onclick=function(){
    document.querySelectorAll(selector).forEach(function(c){c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));});
    truckCloseDialog(d); if(onDone)onDone();
  };
  d.hidden=false;document.body.classList.add('sa-dialog-open');
  setTimeout(function(){if(boxes[0])boxes[0].focus();},40);
}
function truckCloseDialog(d){if(d)d.hidden=true;if(!document.querySelector('.sa-dialog:not([hidden])'))document.body.classList.remove('sa-dialog-open');}

function truckSetStatus(txt,state){var el=document.getElementById('truck-sync-status');if(!el)return;el.innerHTML='<span class="sync-dot'+(state==='error'?' offline':state==='saving'?' loading':'')+'"></span><span>'+assetHtml(txt)+'</span>';}
function truckInit(){
  fieldLockPersonInputs(['ti-employee']);
  var d=document.getElementById('ti-date'); if(d&&!d.value)d.value=assetToday();
  saFillIcons(document.getElementById('truckinspect'));
  truckStep(0);
  truckLoadInspections();
}
// Stepper: truckStep(1) next, truckStep(-1) back, truckStep(0) redraw; truckStep('go',n) jumps.
var truckCurrentStep=1, truckRows=[], truckFilter='';
function truckChecked(selector){return Array.from(document.querySelectorAll(selector||'.ti-check')).filter(function(c){return c.checked;}).map(function(c){return c.value;});}
function truckOutcomeHtml(out){
  if(out.status==='Complete')return '<div class="fo-outcome is-ok">'+saIcon('check-circle',22)+'<div><strong>All '+TRUCK_CHECKS.length+' checks passed</strong><span>The truck is good to go.</span></div></div>';
  var grounded=out.status==='Out of Service';
  return '<div class="fo-outcome '+(grounded?'is-bad':'is-warn')+'">'+saIcon('alert-triangle',22)+'<div><strong>'+(grounded?'Out of Service':'Needs Review')+'</strong>'
    +'<span>'+(out.failedItems.length?'Not checked: '+out.failedItems.map(function(l){return assetHtml(l)+(truckIsGrounding(l)?' (must pass)':'');}).join(', '):'A note was added.')+'</span>'
    +(grounded?'<span>Don’t drive this truck. Submitting flags it for a manager.</span>':'')+'</div></div>';
}
function truckStep(delta,n){
  var next=delta==='go'?n:truckCurrentStep+(delta||0);
  if(delta===1&&truckCurrentStep===1){
    var employee=(document.getElementById('ti-employee').value||'').trim(), truck=(document.getElementById('ti-truck').value||'').trim();
    if(!employee||!truck){alert('Please enter employee and truck.');return;}
  }
  truckCurrentStep=Math.max(1,Math.min(3,next));
  var root=document.getElementById('ti-stepper'); if(!root)return;
  root.setAttribute('data-step',truckCurrentStep);
  root.querySelectorAll('[data-pane]').forEach(function(p){p.hidden=+p.getAttribute('data-pane')!==truckCurrentStep;});
  root.querySelectorAll('[data-step-item]').forEach(function(li){
    var i=+li.getAttribute('data-step-item');
    li.classList.toggle('is-current',i===truckCurrentStep); li.classList.toggle('is-done',i<truckCurrentStep);
    li.querySelector('.sa-step-av').innerHTML=i<truckCurrentStep?'&#10003;':String(i);
  });
  document.getElementById('ti-prev').disabled=truckCurrentStep===1;
  document.getElementById('ti-next').hidden=truckCurrentStep===3;
  document.getElementById('ti-submit').hidden=truckCurrentStep!==3;
  if(truckCurrentStep===3){
    var checked=truckChecked('.ti-check'), out=truckInspectionOutcome(checked,(document.getElementById('ti-notes')||{}).value);
    var rv=document.getElementById('ti-review');
    if(rv)rv.innerHTML='<div><span>Truck</span><strong>'+assetHtml(document.getElementById('ti-truck').value||'—')+'</strong></div><div><span>Employee</span><strong>'+assetHtml(document.getElementById('ti-employee').value||'—')+'</strong></div><div><span>Date</span><strong>'+assetHtml(document.getElementById('ti-date').value||assetToday())+'</strong></div><div><span>Checklist</span><strong>'+checked.length+'/'+TRUCK_CHECKS.length+' checked</strong></div>';
    var oc=document.getElementById('ti-outcome'); if(oc)oc.innerHTML=truckOutcomeHtml(out);
  }
}
function truckNewInspection(){truckStep('go',1);var el=document.getElementById('ti-stepper');if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'});}
async function truckSubmitInspection(){
  var employee=(document.getElementById('ti-employee').value||'').trim();
  var truck=(document.getElementById('ti-truck').value||'').trim();
  var date=document.getElementById('ti-date').value||assetToday();
  var odo=(document.getElementById('ti-odo').value||'').trim();
  var notes=(document.getElementById('ti-notes').value||'').trim();
  if(!employee||!truck){alert('Please enter employee and truck.');truckStep('go',1);return;}
  var who=fieldPerson(employee);
  var btn=document.getElementById('ti-submit'); if(btn){btn.disabled=true;btn.textContent='Saving…';}
  truckSetStatus('Saving inspection...','saving');
  try{
    var saved=await truckSaveInspection({employee:who.employee,staff_id:who.staff_id,truck:truck,date:date,odometer:odo,checks:truckChecked('.ti-check'),notes:notes,source:'form'});
    document.querySelectorAll('.ti-check').forEach(function(c){c.checked=false;});document.getElementById('ti-notes').value='';document.getElementById('ti-odo').value='';
    truckOutcomeToast(saved);truckSetStatus('Inspection saved','ok');truckStep('go',1);truckLoadInspections();
  }
  catch(e){truckSetStatus('Inspection save failed','error');alert('Could not save inspection: '+e.message);}
  finally{if(btn){btn.disabled=false;btn.textContent='Submit inspection';}}
}
async function truckLoadInspections(){
  var el=document.getElementById('truck-inspection-list'); if(!el)return;
  if(!truckRows.length){if(window.hhSkeleton)hhSkeleton(el,6);else el.innerHTML='<div class="m-empty">Loading…</div>';}
  else if(window.hhMarkLive)hhMarkLive(el);
  try{var data=await HubDB.getMap('hub_truck_inspections');truckRows=Object.values(data).sort(function(a,b){return (b.ts||0)-(a.ts||0);});truckRenderInspections();truckSetStatus('Inspection log loaded','ok');}
  catch(e){el.innerHTML='<div class="m-error-text">Could not load inspections.</div>';truckSetStatus('Inspection log disconnected','error');}
}
function truckSetFilter(f){truckFilter=f;truckRenderInspections();}
var TRUCK_STATUS_TONE={'Complete':'success','Needs Review':'warning','Out of Service':'error','Resolved':'secondary'};
function truckRenderInspections(){
  var el=document.getElementById('truck-inspection-list'); if(!el)return;
  var today=assetToday(), all=truckRows, mgr=assetCanManageAssignments();
  var passed=all.filter(function(x){return x.status==='Complete'||!x.status;}).length, review=all.filter(function(x){return x.status==='Needs Review';}).length;
  var oos=all.filter(function(x){return x.status==='Out of Service';}).length, todayN=all.filter(function(x){return x.date===today;}).length;
  var sum=document.getElementById('truck-summary');
  if(sum){sum.classList.add('fo-tiles-5');sum.innerHTML=[['','Inspections',all.length,'clipboard-check','primary'],['passed','Passed',passed,'check','success'],['review','Needs review',review,'alert-triangle','warning'],['oos','Out of service',oos,'truck','error'],['today','Today',todayN,'calendar-event','secondary']].map(function(t){
    return '<button type="button" class="sa-tile is-'+t[4]+(truckFilter===t[0]?' is-active':'')+'" onclick="truckSetFilter(&quot;'+t[0]+'&quot;)"><span class="sa-tile-ic">'+saIcon(t[3],22)+'</span><span class="sa-tile-txt"><strong>'+t[2]+'</strong><span>'+t[1]+'</span></span></button>';
  }).join('');}
  var needle=assetNormalize((document.getElementById('truck-search')||{}).value);
  var rows=all.filter(function(x){
    if(truckFilter==='passed'&&!(x.status==='Complete'||!x.status))return false;
    if(truckFilter==='review'&&x.status!=='Needs Review')return false;
    if(truckFilter==='oos'&&x.status!=='Out of Service')return false;
    if(truckFilter==='today'&&x.date!==today)return false;
    return !needle||[x.truck,x.employee,x.notes,x.date,x.status,x.odometer,(x.failedItems||[]).join(' ')].join(' ').toLowerCase().indexOf(needle)>=0;
  }).slice(0,50);
  var total=TRUCK_CHECKS.length;
  el.innerHTML=rows.length?'<div class="m-table-wrap"><table class="m-table sa-table fo-insp-table"><thead><tr><th>Truck</th><th>Employee</th><th>Checklist</th><th>Status</th><th>Date</th>'+(mgr?'<th class="m-actions-col">Actions</th>':'')+'</tr></thead><tbody>'+rows.map(function(x){
    var n=(x.checks||[]).filter(function(l){return truckIsCheck(l);}).length, st=x.status||'Complete', failed=x.failedItems||[];
    var sub=failed.length?'<span class="fo-failed">Not checked: '+assetHtml(failed.join(', '))+'</span>':'';
    if(x.notes)sub+='<span class="sa-trunc">'+assetHtml(x.notes)+'</span>';
    if(Array.isArray(x.leadMissing)&&x.leadMissing.length)sub+='<span class="fo-failed">Lead checks not done: '+assetHtml(x.leadMissing.join(', '))+'</span>';
    if(!sub)sub='<span class="sa-trunc">'+assetHtml(x.odometer?'Odometer / hours: '+x.odometer:'No issues noted')+'</span>';
    if(st==='Resolved')sub+='<span class="fo-resolved-by">Resolved'+(x.resolvedBy?' by '+assetHtml(x.resolvedBy):'')+(x.resolvedAt?', '+assetHtml(whTimeAgo(x.resolvedAt)):'')+(x.resolutionNote?', '+assetHtml(x.resolutionNote):'')+'</span>';
    var act=mgr?'<td class="m-actions-col">'+(truckOpenStatus(st)?'<button type="button" class="btn-secondary sa-small-btn fo-resolve-btn" aria-label="Mark '+assetHtml(x.truck)+' inspection resolved" title="Mark resolved" onclick="truckOpenResolve(&quot;'+assetHtml(String(x.id))+'&quot;)">Resolve</button>':'')+'</td>':'';
    return '<tr data-key="'+assetHtml(String(x.id||x.ts||''))+'" class="'+(st==='Out of Service'?'fo-row-oos':st==='Needs Review'?'fo-row-review':'')+'"><td><div class="sa-prod is-sm"><span class="sa-avatar">'+saIcon('truck',20)+'</span><div><strong>'+assetHtml(x.truck)+'</strong>'+sub+'</div></div></td>'
      +'<td><span class="sa-person"><span class="m-avatar">'+assetHtml(String(x.employee||'?').trim().charAt(0).toUpperCase())+'</span>'+assetHtml(x.employee||'—')+'</span></td>'
      +'<td>'+saChip(n+'/'+total+' checked',n>=total?'success':(x.grounded?'error':'warning'))+'</td>'
      +'<td>'+saChip(st,TRUCK_STATUS_TONE[st]||'primary')+'</td>'
      +'<td class="sa-nowrap">'+assetHtml(saShortDate(x.date))+'</td>'+act+'</tr>';
  }).join('')+'</tbody></table></div>':'<div class="m-empty"><strong>No inspections found</strong><span>'+(all.length?'Try another search or card.':'Submit the first inspection above.')+'</span></div>';
}

// Managers and admins close out a flagged inspection. A grounded truck also gets a "back in service" entry in the
// asset log so it stops showing as Needs Repair.
function truckOpenResolve(id){
  if(!assetCanManageAssignments()){alert('Manager access required.');return;}
  var x=truckRows.filter(function(r){return String(r.id)===String(id);})[0]; if(!x)return;
  var d=document.getElementById('fo-resolve-dialog');
  if(!d){d=document.createElement('div');d.id='fo-resolve-dialog';d.className='sa-dialog fo-dialog';d.hidden=true;document.body.appendChild(d);
    d.addEventListener('click',function(e){if(e.target===d)truckCloseDialog(d);});}
  d.dataset.id=String(x.id);
  d.innerHTML='<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fo-resolve-title"><div class="sa-dialog-head"><h5 id="fo-resolve-title">Mark resolved</h5><button type="button" class="m-icon-btn" aria-label="Close" data-fo-close>'+saIcon('x',22)+'</button></div>'
    +'<div class="sa-dialog-body"><div class="fo-resolve-sum"><strong>'+assetHtml(x.truck)+'</strong> '+saChip(x.status,TRUCK_STATUS_TONE[x.status]||'primary')+'<span>'+assetHtml(x.employee||'')+', '+assetHtml(saShortDate(x.date))+'</span>'
    +((x.failedItems||[]).length?'<span class="fo-failed">Not checked: '+assetHtml(x.failedItems.join(', '))+'</span>':'')+(x.notes?'<span>'+assetHtml(x.notes)+'</span>':'')+'</div>'
    +'<div class="field-row"><label class="field-label" for="fo-resolve-note">What was done? (optional)</label><input class="field-input" id="fo-resolve-note" placeholder="Replaced brake light bulb"></div>'
    +(x.status==='Out of Service'?'<p class="sa-help">This puts '+assetHtml(x.truck)+' back in service.</p>':'')
    +'<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-fo-close>Cancel</button><button type="button" class="btn-primary" id="fo-resolve-ok" onclick="truckResolveInspection()">Mark resolved</button></div></div></div>';
  d.querySelectorAll('[data-fo-close]').forEach(function(b){b.onclick=function(){truckCloseDialog(d);};});
  d.hidden=false;document.body.classList.add('sa-dialog-open');
}
async function truckResolveInspection(){
  var d=document.getElementById('fo-resolve-dialog'); if(!d)return;
  var id=d.dataset.id, x=truckRows.filter(function(r){return String(r.id)===String(id);})[0]; if(!x)return;
  var note=((document.getElementById('fo-resolve-note')||{}).value||'').trim(), me=fieldMe();
  try{
    await HubDB.patch('hub_truck_inspections',id,{status:'Resolved',previousStatus:x.status,resolvedBy:me.username||'',resolvedById:me.uid||'',resolvedAt:Date.now(),resolutionNote:note});
    if(x.grounded||x.status==='Out of Service'){
      try{await assetSaveEntry({id:'insp-ok-'+id,type:'Maintenance',status:'Available',backInService:true,tag:truckTag(x.truck),asset:x.truck,category:'Vehicle',condition:'Good',
        notes:'Back in service'+(note?': '+note:' (inspection issues resolved)'),date:assetToday(),inspectionId:id,ts:Date.now()});}catch(e){console.warn(e);}
    }
    if(typeof hh51DashCache!=='undefined')hh51DashCache.inspectionsTs=0;
    truckCloseDialog(d);
    pwShowToast('✓ '+x.truck+' inspection resolved','green');
    await truckLoadInspections();
    if(typeof employeeDashboardLoad==='function')employeeDashboardLoad();
  }catch(e){alert('Couldn’t mark it resolved: '+e.message);}
}



// ── HERO HUB 5.0 APP CONTROLLER ──
function hh50ShowLogin(){
  document.body.classList.add('hub-needs-login');
  document.body.classList.remove('hub-authenticated');
  document.querySelectorAll('.screen').forEach(function(screen){
    screen.classList.remove('active');
    screen.style.display='none';
    // Clear dark background for light mode
    var __hh_bg = hhGetBgColor();
    screen.style.backgroundColor = __hh_bg;
  });
  var login=document.getElementById('login');
  if(login){
    login.style.display='';
    login.classList.add('active');
  }
}

function hh50ShowHub(){
  document.body.classList.add('hub-authenticated');
  document.body.classList.remove('hub-needs-login');
  try{ if(typeof window.hhLayoutTick==='function') window.hhLayoutTick(); if(typeof window.foRenderMyDayCard==='function') window.foRenderMyDayCard(); if(typeof hhEndBoot==='function') hhEndBoot(); }catch(e){}
  // Build desktop sidebar immediately now that auth is confirmed
  if(typeof ensureDesktopShell==='function') ensureDesktopShell();
  var login=document.getElementById('login');
  if(login){
    login.classList.remove('active');
    login.style.display='none';
  }
  if(typeof hubGreeting==='function')hubGreeting();
  if(typeof hubApplyRoleTabs==='function')hubApplyRoleTabs();
  if(typeof hubSwitchTab==='function'){
    hubSwitchTab('home');
  }else{
    var home=document.getElementById('home');
    if(home){
      document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active');s.style.display='none';});
      home.style.display='block';
      home.classList.add('active');
    }
  }
  if(typeof hubGreeting==='function') setTimeout(hubGreeting,20);
  if(typeof employeeDashboardLoad==='function') setTimeout(employeeDashboardLoad,120);
}

function hh50Boot(){
  var user=(typeof hh50GetUser==='function'?hh50GetUser():null);
  if(user && (user.username||user.name) && user.role){
    hh50ShowHub();
  }else{
    hh50ShowLogin();
  }
}

document.addEventListener('DOMContentLoaded',function(){
  setTimeout(hh50Boot,80);
});


// ── HERO HUB 5.0 TEAM CHAT LAYOUT ──
(function(){
  function applyTeamChatLayout(){
    var root=document.getElementById('teamchat');
    if(!root)return;
    var user=(typeof hh50GetUser==='function'?hh50GetUser():null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
    var name=(user&&(user.username||user.name))||localStorage.getItem('username')||localStorage.getItem('wh-chat-user')||'';
    if(name){
      try{window.tcUser=name;}catch(e){}
      try{tcUser=name;}catch(e){}
      try{localStorage.setItem('wh-chat-user',name);localStorage.setItem('username',name);}catch(e){}
    }
  }
  document.addEventListener('DOMContentLoaded',function(){
    setTimeout(applyTeamChatLayout,250);
    setTimeout(applyTeamChatLayout,1000);
  });
  document.addEventListener('click',function(){setTimeout(applyTeamChatLayout,100);});
  window.addEventListener('resize',function(){setTimeout(applyTeamChatLayout,100);});
})();


// Hero HQ 5.8.0 - Explainable Operations Weather
(function(){
  var HH541_WEATHER_TTL=10*60*1000;
  var HH541_DEFAULT_COORDS={lat:35.994,lon:-78.8986,label:'Durham, NC'};
  var HH541_LAST_EXPLANATIONS={};
  var HH541_ACTIVE_EXPLANATION='';
  function wh541SetText(id,val){var el=document.getElementById(id);if(el)el.textContent=val;}
  function wh541Round(val,fallback){val=Number(val);return isFinite(val)?Math.round(val):fallback;}
  function wh541WeatherCode(code){
    code=Number(code);
    if(code===0)return 'Clear';
    if(code<=2)return 'Partly cloudy';
    if(code===3)return 'Overcast';
    if(code<=49)return 'Fog';
    if(code<=59)return 'Drizzle';
    if(code<=69)return 'Rain';
    if(code<=79)return 'Snow';
    if(code<=82)return 'Showers';
    if(code<=99)return 'Thunderstorms';
    return 'Live weather';
  }
  try{window.wh541WeatherCode=wh541WeatherCode;}catch(e){} // the forecast rows name each day's weather too
  function wh541RiskScore(rain,wind,gust,code,temp){
    var storm=Number(code)>=95;
    var steadyRain=(Number(code)>=61&&Number(code)<=69)||Number(code)===80||Number(code)===81||Number(code)===82;
    var score=0;
    score+=Math.min(35,Number(rain||0)*0.35);
    score+=Math.min(25,Number(wind||0)*1.1);
    score+=Math.min(25,Number(gust||0)*0.8);
    if(steadyRain)score+=18;
    if(storm)score+=35;
    if(Number(temp)<40||Number(temp)>95)score+=15;
    return Math.max(0,Math.min(100,Math.round(score)));
  }
  function wh541RiskLabel(score){
    if(score>=70)return {state:'stop',summary:'High impact weather',status:'Delay / review work',label:'High'};
    if(score>=40)return {state:'caution',summary:'Monitor conditions',status:'Use caution',label:'Medium'};
    return {state:'good',summary:'Good operating conditions',status:'Good to work',label:'Low'};
  }
  function wh541FormatAge(ts){
    if(!ts)return 'Open-Meteo live data';
    var mins=Math.max(0,Math.round((Date.now()-ts)/60000));
    if(mins<1)return 'Updated just now';
    return 'Updated '+mins+' min ago';
  }
  function wh541MetricHtml(title,value,body,source){
    return '<div class="ow-explain-title"><span>'+title+'</span><strong>'+value+'</strong></div><p>'+body+'</p><small>'+source+'</small>';
  }
  window.hh541ToggleWeatherExplain=function(key){
    var panel=document.getElementById('ow-explain-panel'); if(!panel)return;
    var buttons=document.querySelectorAll('[data-ow-explain]');
    buttons.forEach(function(btn){btn.classList.remove('active');});
    if(HH541_ACTIVE_EXPLANATION===key){HH541_ACTIVE_EXPLANATION='';panel.style.display='none';panel.innerHTML='';return;}
    HH541_ACTIVE_EXPLANATION=key;
    var active=document.querySelector('[data-ow-explain="'+key+'"]'); if(active)active.classList.add('active');
    panel.innerHTML=HH541_LAST_EXPLANATIONS[key]||wh541MetricHtml('Weather metric','—','Live weather data has not loaded yet. Tap Update to refresh the Operations Weather card.','Source: Open-Meteo live forecast.');
    panel.style.display='block';
  };
  function wh541RenderWeather(payload,offline){
    var card=document.getElementById('ops-weather-card'); if(!card)return;
    if(!payload){
      card.dataset.status='offline';
      wh541SetText('ow-summary','Weather unavailable');wh541SetText('ow-status',navigator.onLine===false?'Offline':'Unavailable');wh541SetText('ow-updated',navigator.onLine===false?'You\u2019re offline. Weather returns when you reconnect.':'The weather service didn\u2019t answer. Tap Update to try again.');
      HH541_LAST_EXPLANATIONS={source:wh541MetricHtml('Weather source','Offline','Hero HQ could not reach the weather service and no cached weather was available.','Sources tried: Open-Meteo, then the National Weather Service.')};
      try{ if(window.hqWeatherCard)window.hqWeatherCard.paint(null,true); }catch(e){}
      return;
    }
    var c=payload.current||{};
    var hourly=payload.hourly||{};
    var units=payload.current_units||{};
    var now=new Date();
    var hours=hourly.time||[];
    var probs=hourly.precipitation_probability||[];
    var gusts=hourly.wind_gusts_10m||[];
    var nextIdx=[];
    for(var i=0;i<hours.length;i++){
      var t=new Date(hours[i]).getTime();
      if(!isNaN(t)&&t>=now.getTime()&&t<=now.getTime()+12*60*60*1000)nextIdx.push(i);
    }
    var rainRisk=0,gust=0;
    nextIdx.forEach(function(i){rainRisk=Math.max(rainRisk,Number(probs[i]||0));gust=Math.max(gust,Number(gusts[i]||0));});
    if(!nextIdx.length&&probs.length)rainRisk=Number(probs[0]||0);
    var wind=Number(c.wind_speed_10m||c.windspeed_10m||0);
    var temp=wh541Round(c.temperature_2m,NaN);
    var cloud=wh541Round(c.cloud_cover,0);
    var humidity=wh541Round(c.relative_humidity_2m,NaN);
    var code=(c.weather_code!=null?c.weather_code:c.weathercode);
    var condition=wh541WeatherCode(code);
    var score=wh541RiskScore(rainRisk,wind,gust,code,temp);
    var risk=wh541RiskLabel(score);
    var storm=Number(code)>=95;
    var droneUnsafe=rainRisk>=70||storm||wind>=22||gust>=30;
    var droneCaution=!droneUnsafe&&(rainRisk>=40||wind>=16||gust>=24);
    var droneOk=!droneUnsafe&&!droneCaution;
    var droneLabel=droneOk?'Safe to fly':(droneCaution?'Caution flying':'Not safe to fly');
    var workLabel=risk.state==='good'?'Yes':(risk.state==='caution'?'Caution':'No');
    card.dataset.status=offline?'offline':risk.state;
    wh541SetText('ow-temp',isFinite(temp)?temp+'°F':'—');
    wh541SetText('ow-condition',condition);
    wh541SetText('ow-condition-metric',cloud+'%');
    wh541SetText('ow-work-metric',workLabel);
    wh541SetText('ow-summary',risk.summary);
    wh541SetText('ow-status',offline?'Cached weather':risk.status);
    wh541SetText('ow-updated',offline?'Using last saved weather, '+wh541FormatAge(payload.savedAt):wh541FormatAge(payload.savedAt));
    wh541SetText('ow-risk-score',score+' / 100');
    wh541SetText('ow-rain',Math.round(rainRisk)+'%');
    wh541SetText('ow-wind',Math.round(wind)+' mph');
    wh541SetText('ow-drone',droneLabel);
    var loc=payload.locationLabel||'current weather location';
    var baseSource='Source: '+(payload.source||'Open-Meteo')+' forecast for '+loc+' using current temperature, weather code, wind speed, cloud cover, humidity, hourly precipitation probability, and hourly wind gusts.';
    HH541_LAST_EXPLANATIONS={
      condition:wh541MetricHtml('Overcast / Cloud Cover',cloud+'%',cloud>=80?'Cloud cover is high, so Hero HQ labels the current condition as heavily overcast. Overcast can reduce glare and surface heat, but it can also signal changing weather.':(cloud>=50?'Cloud cover is moderate. Crews should expect mixed sun and shade, with normal exterior work visibility.':'Cloud cover is low. Expect more direct sun, glare, and faster drying on glass or siding.'),baseSource),
      work:wh541MetricHtml('Good To Work',workLabel,workLabel==='Yes'?'Overall conditions are inside the normal exterior work range: low weather risk, manageable wind, and no storm signal.':(workLabel==='Caution'?'Hero HQ sees a moderate weather factor. Work may continue, but managers should monitor timing, wind, and rain before committing crews.':'Weather is outside normal working limits. Review safety and consider delaying exterior work.'), 'Calculated by Hero HQ from rain risk, wind, gusts, temperature, and weather code. '+baseSource),
      risk:wh541MetricHtml('Risk score',score+' / 100','This score combines rain probability, sustained wind, gusts, storm/precipitation weather codes, and temperature extremes. 0-39 is low, 40-69 is caution, and 70+ is delay/review.','Calculated locally in Hero HQ from Open-Meteo fields. Nothing is stored.'),
      rain:wh541MetricHtml('Rain risk',Math.round(rainRisk)+'%','Hero HQ uses the highest hourly precipitation probability over the next 12 hours, not just the current moment. This helps managers judge whether crews can complete exterior work before rain arrives.','Source field: hourly precipitation_probability from Open-Meteo.'),
      wind:wh541MetricHtml('Wind',Math.round(wind)+' mph','This is sustained 10-meter wind speed. Hero HQ also checks forecast gusts; current max gust in the next 12 hours is '+Math.round(gust)+' mph. Wind affects ladder stability, overspray, chemical drift, and drone handling.','Source fields: current wind_speed_10m and hourly wind_gusts_10m from Open-Meteo.'),
      drone:wh541MetricHtml('Drone flight',droneLabel,droneOk?'Drone Flight is marked Safe to fly because sustained wind is below 16 mph, gusts are below 24 mph, rain risk is below 40%, and no thunderstorm code is present. This means conditions are generally acceptable for drone-assisted washing, subject to operator judgment and site conditions.':(droneCaution?'Drone Flight is marked Caution Flying because wind, gusts, or rain risk are approaching Hero HQ caution thresholds. The operator or manager should review site conditions before launching.':'Drone Flight is marked Not safe to fly because wind, gusts, rain risk, or storm conditions exceed the Hero HQ threshold. Drone work should wait or be reviewed by the operator/manager.'), 'Thresholds: Safe to fly when wind < 16 mph, gusts < 24 mph, rain risk < 40%, and no thunderstorm weather code. Caution Flying begins at 16+ mph wind, 24+ mph gusts, or 40%+ rain risk. Not safe to fly begins at 22+ mph wind, 30+ mph gusts, 70%+ rain risk, or storm weather code. '+baseSource)
    };
    if(HH541_ACTIVE_EXPLANATION){var panel=document.getElementById('ow-explain-panel');if(panel&&panel.style.display!=='none')panel.innerHTML=HH541_LAST_EXPLANATIONS[HH541_ACTIVE_EXPLANATION]||panel.innerHTML;}
    try{ if(typeof window.hh23UpdateWeatherSnapshot==='function') window.hh23UpdateWeatherSnapshot(); else if(typeof hh23UpdateWeatherSnapshot==='function') hh23UpdateWeatherSnapshot(); }catch(e){}
    try{ if(typeof window.hh36RenderForecast==='function') window.hh36RenderForecast(payload,offline); else if(typeof hh36RenderForecast==='function') hh36RenderForecast(payload,offline); }catch(e){}
  }
  // One city-name lookup at a time per place: the weather callers below all ask at start-up.
  var wxLabelInflight={};
  function wh541ResolveCityLabel(c){
    c=c||{};
    var k=Number(c.lat).toFixed(2)+','+Number(c.lon).toFixed(2)+'|'+(c.label||'');
    if(wxLabelInflight[k])return wxLabelInflight[k];
    var p=wxLabelInflight[k]=wh541ResolveCityLabelNow(c);
    var clear=function(){delete wxLabelInflight[k];};
    p.then(clear,clear);
    return p;
  }
  async function wh541ResolveCityLabelNow(c){
    c=c||{};
    if(c.label&&c.label!=='Current location')return c.label;
    try{
      var cached=JSON.parse(localStorage.getItem('wh-ops-weather-location-label')||'null');
      if(cached&&cached.lat&&cached.lon&&cached.label&&Math.abs(Number(cached.lat)-Number(c.lat))<0.02&&Math.abs(Number(cached.lon)-Number(c.lon))<0.02&&(Date.now()-(cached.savedAt||0)<7*24*60*60*1000))return cached.label;
    }catch(e){}
    try{
      // City name for the coordinates (BigDataCloud's free client-side lookup; no key, no account).
      var url='https://api.bigdatacloud.net/data/reverse-geocode-client?latitude='+encodeURIComponent(c.lat)+'&longitude='+encodeURIComponent(c.lon)+'&localityLanguage=en';
      var res=await fetch(url,{cache:'no-store'});
      if(res.ok){
        var r=await res.json();
        var city=(r&&(r.city||r.locality))||'', st=String((r&&r.principalSubdivisionCode)||'').replace(/^US-/,'')||((r&&r.principalSubdivision)||'');
        var label=[city,st].filter(Boolean).join(', ');
        if(label){
          try{localStorage.setItem('wh-ops-weather-location-label',JSON.stringify({lat:c.lat,lon:c.lon,label:label,savedAt:Date.now()}));}catch(e){}
          return label;
        }
      }
    }catch(e){}
    return c.label||'Current location';
  }
  // askLocation: true only when someone tapped "Use device location". Otherwise the browser is never asked on its own:
  // the device position is read only if location access was already granted, else the default coordinates are used.
  async function wh541Coords(askLocation){
    try{
      var manual=JSON.parse(localStorage.getItem('wh-ops-weather-manual-coords')||'null');
      if(manual&&manual.lat&&manual.lon){
        if(!manual.label||/^current location$/i.test(String(manual.label)))manual.label=await wh541ResolveCityLabel(manual);
        return manual;
      }
    }catch(e){}
    try{
      var saved=JSON.parse(localStorage.getItem('wh-ops-weather-coords')||'null');
      if(saved&&saved.lat&&saved.lon){saved.label=await wh541ResolveCityLabel(saved);return saved;}
    }catch(e){}
    if(!navigator.geolocation)return HH541_DEFAULT_COORDS;
    if(!askLocation){
      var granted=false;
      try{ if(navigator.permissions&&navigator.permissions.query){ var perm=await navigator.permissions.query({name:'geolocation'}); granted=!!perm&&perm.state==='granted'; } }catch(e){}
      if(!granted)return HH541_DEFAULT_COORDS;
    }
    return new Promise(function(resolve){
      navigator.geolocation.getCurrentPosition(async function(pos){
        var c={lat:pos.coords.latitude,lon:pos.coords.longitude,label:'Current location'};
        c.label=await wh541ResolveCityLabel(c);
        try{localStorage.setItem('wh-ops-weather-coords',JSON.stringify(c));}catch(e){}
        resolve(c);
      },function(){resolve(HH541_DEFAULT_COORDS);},{maximumAge:12*60*60*1000,timeout:2500,enableHighAccuracy:false});
    });
  }
  // ── One shared forecast fetch ──
  // The dashboard, the manager overview, sign-in and the start-up refreshes all ask for the weather within a second or
  // two of each other. They share one fetch: a call while one is running gets the same answer, an answer is kept for
  // 10 minutes (in memory, and in sessionStorage so a reload doesn't fetch again), and after a failure that source
  // rests for 2, then 5, then 10 minutes instead of being asked again by every caller (Open-Meteo answers a burst
  // with 429s). At most one request per source per page load, unless someone taps Refresh after the answer is a
  // minute old.
  var WX_SS='hh-weather-fetch-v1', WX_BACKOFF=[2,5,10], WX_MEM=null, WX_FRESH_FORCE=60*1000;
  function wxLoadState(){
    if(WX_MEM)return WX_MEM;
    WX_MEM={ok:{},fail:{}};
    try{var s=JSON.parse(sessionStorage.getItem(WX_SS)||'null');if(s&&s.ok&&s.fail)WX_MEM=s;}catch(e){}
    return WX_MEM;
  }
  function wxSaveState(){try{sessionStorage.setItem(WX_SS,JSON.stringify(WX_MEM));}catch(e){}}
  var wxInflight={};
  // source: 'om' (Open-Meteo) or 'nws'; key: the coordinates; run: makes the request. Returns the forecast or throws.
  // manual: someone tapped Refresh or Try Again. That one request skips the rest after a failure (unless one is
  // already in flight, which it then shares), so a tap always really asks; automatic calls still wait it out. Taps are
  // at most one real request per source every WX_TAP_GAP, so a stuck finger can't hammer the service.
  var WX_TAP_GAP=10*1000;
  function wxGet(source,key,force,run,manual){
    var st=wxLoadState(),k=source+'|'+key,hit=st.ok[k],now=Date.now();
    if(hit&&now-hit.at<(force?WX_FRESH_FORCE:HH541_WEATHER_TTL))return Promise.resolve(hit.data);
    if(wxInflight[k])return wxInflight[k];
    var f=st.fail[source];
    if(f&&now<f.until&&!(manual&&now-(f.tapAt||0)>=WX_TAP_GAP))return Promise.reject(new Error('weather: '+source+' is resting after a failure'));
    var tapAt=manual?now:(f&&f.tapAt)||0;
    var p=Promise.resolve().then(run).then(function(data){
      st.ok={};st.ok[k]={at:Date.now(),data:data};delete st.fail[source];wxSaveState();return data;
    },function(err){
      var n=Math.min(((st.fail[source]||{}).n||0)+1,WX_BACKOFF.length);
      st.fail[source]={n:n,tapAt:tapAt,until:Date.now()+WX_BACKOFF[n-1]*60*1000};wxSaveState();throw err;
    });
    wxInflight[k]=p;
    var clear=function(){if(wxInflight[k]===p)delete wxInflight[k];};
    p.then(clear,clear);
    return p;
  }
  window.hhWeatherFetchState=function(){return JSON.parse(JSON.stringify(wxLoadState()));};
  // When the next automatic try may go: the latest end of the sources' rests (both have to be resting for a call to fail).
  function wxNextTry(){var st=wxLoadState(),t=0;Object.keys(st.fail).forEach(function(s){t=Math.max(t,st.fail[s].until||0);});return t>Date.now()?t:0;}
  window.hhWeatherNextTry=wxNextTry;
  // After a failure with nothing fresh on screen, one automatic try when the rest ends (not one per caller).
  var wxRetryT=0;
  function wxScheduleRetry(){
    clearTimeout(wxRetryT);var t=wxNextTry();if(!t)return;
    wxRetryT=setTimeout(function(){if(window.hh541LoadOperationsWeather)window.hh541LoadOperationsWeather(false);},t-Date.now()+1000);
  }
  // Returns true when fresh weather was drawn, false when it fell back to the saved forecast or the error card.
  async function wh541Load(force,askLocation,manual){
    var card=document.getElementById('ops-weather-card'); if(!card)return false;
    try{
      var cached=JSON.parse(localStorage.getItem('wh-ops-weather-cache')||'null');
      if(cached&&!force&&(Date.now()-(cached.savedAt||0)<HH541_WEATHER_TTL)){
        wh541RenderWeather(cached,false);
        if(!cached.locationLabel||/^current location$/i.test(String(cached.locationLabel))||/^current weather location$/i.test(String(cached.locationLabel))){
          try{
            wh541Coords().then(function(cc){
              if(cc&&cc.label&&!/^current location$/i.test(String(cc.label))){
                cached.locationLabel=cc.label;
                try{localStorage.setItem('wh-ops-weather-cache',JSON.stringify(cached));}catch(e){}
                wh541RenderWeather(cached,false);
              }
            });
          }catch(e){}
        }
        return true;
      }
      card.dataset.status='loading'; wh541SetText('ow-summary','Loading live weather…'); wh541SetText('ow-status','Checking…');
      var c=await wh541Coords(!!askLocation);
      var key=Number(c.lat).toFixed(3)+','+Number(c.lon).toFixed(3);
      var url='https://api.open-meteo.com/v1/forecast?latitude='+encodeURIComponent(c.lat)+'&longitude='+encodeURIComponent(c.lon)+'&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability,wind_gusts_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max&temperature_unit=fahrenheit&wind_speed_unit=mph&forecast_days=5&timezone=auto';
      // Open-Meteo first; when it's down or overloaded, the National Weather Service (see weather-nws.js).
      var data=null;
      try{
        data=await wxGet('om',key,force,async function(){var res=await fetch(url,{cache:'no-store'}); if(!res.ok)throw new Error('weather '+res.status); var d=await res.json(); if(!d||!d.current)throw new Error('weather: empty'); d.source='Open-Meteo'; return d;},manual);
      }catch(primaryErr){
        if(!window.hqWeatherFromNws)throw primaryErr;
        data=await wxGet('nws',key,force,function(){return window.hqWeatherFromNws(c.lat,c.lon);},manual);
      }
      data=JSON.parse(JSON.stringify(data));
      data.savedAt=Date.now(); data.locationLabel=(c&&c.label&&!/^current location$/i.test(String(c.label)))?c.label:(await wh541ResolveCityLabel(c));
      try{localStorage.setItem('wh-ops-weather-cache',JSON.stringify(data));}catch(e){}
      wh541RenderWeather(data,false);
      clearTimeout(wxRetryT);
      return true;
    }catch(err){
      wxScheduleRetry();
      try{var last=JSON.parse(localStorage.getItem('wh-ops-weather-cache')||'null');if(last){wh541RenderWeather(last,true);return false;}}catch(e){}
      wh541RenderWeather(null,true);
      return false;
    }
  }
  // Every caller gets the run already going; a forced one (Refresh, a new location) waits for it, then runs itself.
  var wxRun=null;
  // manual (a tap on Refresh / Try Again): resolves true or false, so the card can say when a retry failed too.
  window.hh541LoadOperationsWeather=function(force,askLocation,manual){
    if(wxRun){
      if(!force)return wxRun;
      return wxRun.then(function(){return window.hh541LoadOperationsWeather(force,askLocation,manual);});
    }
    var p=wxRun=wh541Load(force,askLocation,manual).catch(function(){return false;});
    p.then(function(){if(wxRun===p)wxRun=null;});
    return p;
  };
  document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){if(window.hh541LoadOperationsWeather)window.hh541LoadOperationsWeather(false);},1200);});
  setInterval(function(){if(window.hh541LoadOperationsWeather)window.hh541LoadOperationsWeather(false);},HH541_WEATHER_TTL);
})();;


// HERO HUB v41 - Shared weather ZIP settings modal
(function(){
  function q(id){return document.getElementById(id);}
  function setStatus(msg,isError){var el=q('hh-weather-settings-status');if(el){el.textContent=msg||'';el.dataset.state=isError?'error':'ok';}}
  function cleanZip(v){return String(v||'').trim().replace(/[^0-9-]/g,'').slice(0,10);}
  window.hh41OpenWeatherSettings=function(){
    var modal=q('hh-weather-settings-modal');
    var input=q('hh-weather-zip-input');
    try{var manual=JSON.parse(localStorage.getItem('wh-ops-weather-manual-coords')||'null');if(input)input.value=(manual&&manual.zip)||'';}catch(e){if(input)input.value='';}
    setStatus('',false);
    if(modal){modal.style.display='flex';modal.setAttribute('aria-hidden','false');}
    setTimeout(function(){try{input&&input.focus();}catch(e){}},60);
  };
  window.hh41CloseWeatherSettings=function(){
    var modal=q('hh-weather-settings-modal');
    if(modal){modal.style.display='none';modal.setAttribute('aria-hidden','true');}
  };
  async function geocodeZip(zip){
    try{
      var zres=await fetch('https://api.zippopotam.us/us/'+encodeURIComponent(zip.slice(0,5)),{cache:'no-store'});
      if(zres.ok){
        var zdata=await zres.json();
        var place=zdata&&zdata.places&&zdata.places[0];
        if(place){
          var zlabel=[place['place name'],place['state abbreviation']||place.state].filter(Boolean).join(', ');
          return {lat:Number(place.latitude),lon:Number(place.longitude),label:zlabel||zip,zip:zip,manual:true,savedAt:Date.now()};
        }
      }
    }catch(e){}
    var url='https://geocoding-api.open-meteo.com/v1/search?name='+encodeURIComponent(zip)+'&count=5&language=en&format=json&countryCode=US';
    var res=await fetch(url,{cache:'no-store'});
    if(!res.ok)throw new Error('Unable to look up ZIP code.');
    var data=await res.json();
    var rows=(data&&data.results)||[];
    var best=rows[0];
    if(!best)throw new Error('ZIP code not found.');
    var parts=[];
    if(best.name)parts.push(best.name);
    if(best.admin1)parts.push(best.admin1);
    return {lat:best.latitude,lon:best.longitude,label:parts.join(', ')||zip,zip:zip,manual:true,savedAt:Date.now()};
  }
  window.hh41SaveWeatherZip=async function(){
    var input=q('hh-weather-zip-input');
    var zip=cleanZip(input&&input.value);
    if(!/^\d{5}(-\d{4})?$/.test(zip)){setStatus('Enter a valid 5-digit ZIP code.',true);return;}
    setStatus('Saving ZIP location…',false);
    try{
      var c=await geocodeZip(zip);
      localStorage.setItem('wh-ops-weather-manual-coords',JSON.stringify(c));
      localStorage.setItem('wh-ops-weather-location-label',JSON.stringify({lat:c.lat,lon:c.lon,label:c.label,savedAt:Date.now()}));
      localStorage.removeItem('wh-ops-weather-cache');
      setStatus('Saved '+c.label+'. Updating both weather cards…',false);
      if(window.hh541LoadOperationsWeather)await window.hh541LoadOperationsWeather(true);
      setTimeout(window.hh41CloseWeatherSettings,500);
    }catch(err){setStatus((err&&err.message)||'Could not save ZIP location.',true);}
  };
  window.hh41UseDeviceWeatherLocation=async function(){
    try{
      localStorage.removeItem('wh-ops-weather-manual-coords');
      localStorage.removeItem('wh-ops-weather-cache');
      setStatus('Using device location. Updating both weather cards…',false);
      if(window.hh541LoadOperationsWeather)await window.hh541LoadOperationsWeather(true,true);   // the tap is the request: the browser may ask now
      setTimeout(window.hh41CloseWeatherSettings,500);
    }catch(e){setStatus('Could not switch location mode.',true);}
  };
  document.addEventListener('keydown',function(ev){if(ev.key==='Escape')window.hh41CloseWeatherSettings&&window.hh41CloseWeatherSettings();});
})();


// HERO HUB 5.5.1a - TEAM CHAT REPAIR
// Restores navigation safety and prevents the chat identity overlay from locking valid users.
(function(){
  function hh551aCurrentName(){
    var user=null;
    try{ if(typeof hh50GetUser==='function') user=hh50GetUser(); }catch(e){}
    try{ user=user||window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null); }catch(e){}
    var name=(user&&(user.username||user.name||user.displayName))||'';
    try{ name=name||localStorage.getItem('username')||localStorage.getItem('wh-chat-user')||''; }catch(e){}
    return String(name||'').trim();
  }
  function hh551aScopeLogin(){
    var root=document.getElementById('teamchat');
    var login=document.getElementById('tc-login');
    if(root) root.style.position='relative';
    if(login){
      login.style.position='absolute';
      login.style.zIndex='25';
      login.style.inset='0';
    }
  }
  function hh551aEnsureChatSession(){
    hh551aScopeLogin();
    var root=document.getElementById('teamchat');
    if(!root || !root.classList.contains('active')) return;
    var name=hh551aCurrentName();
    var login=document.getElementById('tc-login');
    if(name){
      try{ window.tcUser=name; }catch(e){}
      try{ tcUser=name; }catch(e){}
      try{ localStorage.setItem('wh-chat-user',name); localStorage.setItem('username',name); }catch(e){}
      if(login) login.style.display='none';
      var av=document.getElementById('tc-my-avatar');
      try{ if(av && typeof tcColor==='function' && typeof tcInit2==='function'){ av.style.background=tcColor(name); av.textContent=tcInit2(name); } }catch(e){}
      try{ if(typeof tcRenderTabs==='function') tcRenderTabs(); }catch(e){}
      try{ if(typeof tcRenderMessages==='function') tcRenderMessages(); }catch(e){}
      try{ if(typeof tcStartPolling==='function') tcStartPolling(); }catch(e){}
    }else{
      if(login) login.style.display='flex';
      try{ if(typeof tcBuildLogin==='function') tcBuildLogin(); }catch(e){}
    }
  }
  document.addEventListener('DOMContentLoaded',function(){
    setTimeout(hh551aEnsureChatSession,300);
    setTimeout(hh551aEnsureChatSession,1200);
  });
  document.addEventListener('click',function(){setTimeout(hh551aEnsureChatSession,80);},true);
  window.addEventListener('resize',function(){setTimeout(hh551aScopeLogin,80);});
  var tries=0;
  var hook=setInterval(function(){
    tries++;
    if(typeof window.goTo==='function' && !window.goTo.__hh551aPatched){
      var prior=window.goTo;
      window.goTo=function(id){
        var result=prior.apply(this,arguments);
        if(id==='teamchat') setTimeout(hh551aEnsureChatSession,120);
        return result;
      };
      window.goTo.__hh551aPatched=true;
      clearInterval(hook);
    }
    if(tries>40) clearInterval(hook);
  },100);
})();



// HERO HUB 5.7.2 - EMPLOYEE PROFILES
(function(){
  var seed=[];
  window.empProfileData=[];
  function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  // Admins and managers add and edit profiles (the database enforces it). Emergency contacts live in a separate table
  // that only managers and the employee themselves can read.
  function isAdmin(){try{var u=(typeof hh50GetUser==='function'?hh50GetUser():null)||window.authUser;var r=String((u&&u.role)||'').toLowerCase();return r==='admin'||r==='manager';}catch(e){return false;}}
  var PRIVATE_FIELDS=['emergencyName','emergencyPhone','emergencyRel','emergencyEmail'];
  function setSync(txt,cls){var l=document.getElementById('emp-profile-sync-label'),d=document.getElementById('emp-profile-sync-dot');if(l)l.textContent=txt;if(d){d.className='sync-dot '+(cls||'loading');}}
  function initials(n){return String(n||'?').trim().split(/\s+/).slice(0,2).map(function(x){return x[0]||'';}).join('').toUpperCase()||'?';}
  function saveLocal(rows){try{localStorage.setItem('wh-employee-profiles',JSON.stringify(rows||[]));}catch(e){}}
  function loadLocal(){try{return JSON.parse(localStorage.getItem('wh-employee-profiles')||'[]')||[];}catch(e){return [];}}
  window.empProfileLoad=async function(){
    var local=loadLocal(); window.empProfileData=local.length?local:seed.slice();
    var grid=document.getElementById('emp-profile-grid');
    if(!local.length&&window.authUser&&grid&&window.hhSkeleton)hhSkeleton(grid,6);else empProfileRender();
    if(!window.authUser)return;
    try{setSync('Syncing employee profiles...','loading');var data=await HubDB.getMap('hub_profiles');var priv={};try{priv=await HubDB.getMap('hub_profile_private');}catch(e){}var rows=Object.keys(data).map(function(k){var x=data[k]||{};x.id=x.id||k;var p=priv[x.id]||{};PRIVATE_FIELDS.forEach(function(f){if(p[f])x[f]=p[f];});return x;});
      // Everyone with a login shows up, even before anyone fills in their profile; Edit turns it into a full profile.
      try{var staff=await HubDB.staffDirectory();var key=function(v){return String(v||'').trim().toLowerCase();};var have={};rows.forEach(function(x){if(x.name)have['n:'+key(x.name)]=1;if(x.email)have['e:'+key(x.email)]=1;});
        var ROLE={admin:'Admin',manager:'Manager',field:'Field Tech'};
        (staff||[]).forEach(function(st){if(!st.active||!st.display_name)return;var match=rows.filter(function(x){return x.staffId===st.user_id||key(x.name)===key(st.display_name)||(st.email&&key(x.email)===key(st.email));})[0];if(match){if(!match.staffId)match.staffId=st.user_id;return;}
          rows.push({id:'login-'+st.user_id,name:st.display_name,email:st.email||'',role:ROLE[st.role]||'Team member',fromLogin:true});});}catch(e){}
      rows.sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''));});window.empProfileData=rows;saveLocal(rows);setSync('Employee profiles loaded','ok');empProfileRender();}
    catch(e){setSync('Offline profile cache loaded','error');empProfileRender();}
  };
  window.empProfileRender=function(){
    var grid=document.getElementById('emp-profile-grid'); if(!grid)return;
    var q=(document.getElementById('emp-profile-search')||{}).value||''; q=q.toLowerCase().trim();
    var loc=(document.getElementById('emp-profile-location')||{}).value||'';
    document.querySelectorAll('.emp-admin-only').forEach(function(el){el.style.display=isAdmin()?'':'none';});
    var rows=(window.empProfileData||[]).filter(function(x){var blob=[x.name,x.role,x.location,x.phone,x.email,x.notes].join(' ').toLowerCase();var locOk=!loc||x.location===loc||x.location==='Both'||!x.location;return (!q||blob.indexOf(q)>-1)&&locOk;});
    if(!rows.length){var filtered=(window.empProfileData||[]).length>0;grid.innerHTML=filtered?window.hqEmpty({icon:'search',title:'No one matches',text:'Try another name or location.'}):window.hqEmpty({icon:'users',title:'No employee profiles yet',text:isAdmin()?'Add a login for each person in the Admin Panel and they show up here.':'Your teammates will show up here.',action:isAdmin()?{label:'Add a person',onclick:"goTo('admin')",icon:'user-plus'}:null});return;}
    var roleTone=function(r){r=String(r||'').toLowerCase();return /manager|admin|owner/.test(r)?'pill-violet':/sales/.test(r)?'pill-amber':/field|tech/.test(r)?'pill-green':'';};
    var admin=isAdmin(), ic=function(n){return window.hhIcon?window.hhIcon(n,18):'';};
    grid.innerHTML='<table class="m-table"><thead><tr><th>Employee</th><th>Phone</th><th>Hire date</th><th>Truck</th><th>Role</th><th class="m-actions-col">'+(admin?'Actions':'<span class="m-sr">Shout out</span>')+'</th></tr></thead><tbody>'+rows.map(function(x){
      var extra=[];
      if(x.emergencyName||x.emergencyPhone||x.emergencyEmail)extra.push('<div><strong>Emergency:</strong> '+esc([x.emergencyName+(x.emergencyRel?' ('+x.emergencyRel+')':''),x.emergencyPhone,x.emergencyEmail].filter(Boolean).join(', '))+'</div>');
      if(Array.isArray(x.skills)&&x.skills.length)extra.push('<div><strong>Skills:</strong> '+x.skills.map(function(k){return '<span class="emp-skill">'+esc(k)+'</span>';}).join(' ')+'</div>');if(x.shirtSize||x.jacketSize)extra.push('<div><strong>Sizes:</strong> '+esc([x.shirtSize?'Shirt '+x.shirtSize:'',x.jacketSize?'Jacket '+x.jacketSize:''].filter(Boolean).join(' \u00b7 '))+'</div>');try{var uniLine=window.hqUniformProfileLine&&hqUniformProfileLine(x);if(uniLine)extra.push(uniLine);}catch(e){}if(x.birthday)extra.push('<div><strong>Birthday:</strong> '+esc(x.birthday)+'</div>');if(x.hireDate)extra.push('<div class="emp-hire-line"><strong>Hired:</strong> '+esc(x.hireDate)+'</div>');
      extra.push('<div><strong>Notes:</strong> '+esc(x.notes||(x.fromLogin?'No profile details yet. A manager can add phone, hire date and emergency contact with Edit.':'No profile notes yet.'))+'</div>');
      return '<tr class="emp-row" tabindex="0" aria-expanded="false" onclick="this.classList.toggle(\'is-open\');this.setAttribute(\'aria-expanded\',this.classList.contains(\'is-open\'))" onkeydown="if(event.key===\'Enter\')this.click()">'
        +'<td class="emp-c-user"><div class="m-user-cell"><span class="m-avatar'+(x.photo?' has-photo':'')+'"'+(x.photo?' data-photo="'+esc(x.photo)+'"':'')+'>'+esc(initials(x.name))+'</span><div><strong>'+esc(x.name||'Unnamed')+'</strong><span>'+esc(x.email||'No email')+(x.truck?' \u00b7 '+esc(x.truck):'')+'</span></div></div></td>'
        +'<td class="emp-c-phone" data-label="Phone">'+(x.phone?'<a href="tel:'+esc(String(x.phone).replace(/[^0-9+]/g,''))+'" onclick="event.stopPropagation()">'+esc(x.phone)+'</a>':'—')+'</td><td class="emp-c-hire" data-label="Hired">'+esc(x.hireDate||'—')+'</td><td class="emp-c-truck" data-label="Truck">'+esc(x.truck||'—')+'</td>'
        +'<td class="emp-c-role" data-label="Role"><span class="pill '+roleTone(x.role)+'">'+esc(x.role||'Team member')+'</span></td>'
        +'<td class="m-actions-col">'+(!admin&&window.empProfileIsMine&&empProfileIsMine(x.id)?'<button class="m-icon-btn" aria-label="Edit my profile" onclick="event.stopPropagation();empProfileEditMine()">'+ic('edit')+'</button>':'')+'<button class="m-icon-btn hq-shout-btn" aria-label="Send '+esc(x.name)+' a shout out" title="Send a shout out" data-name="'+esc(x.name||'')+'" onclick="event.stopPropagation();hhShoutOpen(this.getAttribute(\'data-name\'))">'+ic('star')+'</button>'+(admin?'<button class="m-icon-btn" aria-label="Edit '+esc(x.name)+'" onclick="event.stopPropagation();empProfileEdit(\''+esc(x.id)+'\')">'+ic('edit')+'</button>':'')+'</td>'
        +'</tr><tr class="emp-detail"><td colspan="6"><div class="emp-info">'+extra.join('')+'</div></td></tr>';
    }).join('')+'</tbody></table>';
    if(window.empProfileLoadPhotos)empProfileLoadPhotos(grid);
  };
  function empProfilePromoteModal(){var m=document.getElementById('emp-profile-editor-modal');if(m&&m.parentNode!==document.body){document.body.appendChild(m);}return m;}
  window.empProfileOpenEditor=function(){var m=empProfilePromoteModal();if(m)m.style.display='flex';document.body.classList.add('emp-profile-modal-open');var e=document.getElementById('emp-profile-editor');if(e)e.style.display='block';if(window.hhFillTruckList)hhFillTruckList();['id','name','truck','hire','birthday','phone','email','emergency-name','emergency-phone','emergency-rel','emergency-email','photo','shirt','jacket','notes'].forEach(function(k){var el=document.getElementById('emp-profile-'+k);if(el)el.value='';});var rl=document.getElementById('emp-profile-role');if(rl)rl.value='Field Tech';if(window.empProfilePhotoPreview)empProfilePhotoPreview('','');document.querySelectorAll('#emp-profile-skills input').forEach(function(c){c.checked=false;});if(window.empProfileSelfMode)empProfileSelfMode(false);var loc=document.getElementById('emp-profile-loc');if(loc)loc.value='';var hv=document.getElementById('emp-profile-home-visibility');if(hv)hv.value='show';setTimeout(function(){var n=document.getElementById('emp-profile-name');if(n)n.focus();},50);};
  window.empProfileCloseEditor=function(){var e=document.getElementById('emp-profile-editor');if(e)e.style.display='none';var m=document.getElementById('emp-profile-editor-modal');if(m)m.style.display='none';document.body.classList.remove('emp-profile-modal-open');};
  window.empProfileEdit=function(id){var x=(window.empProfileData||[]).filter(function(r){return r.id===id;})[0];if(!x)return;empProfileOpenEditor();function v(k,val){var el=document.getElementById('emp-profile-'+k);if(el)el.value=val||'';}v('id',x.id);v('name',x.name);(function(){var sel=document.getElementById('emp-profile-role'),r=String(x.role||'').trim()||'Team Member';if(sel&&r&&![].some.call(sel.options,function(o){return o.value.toLowerCase()===r.toLowerCase();})){var o=document.createElement('option');o.value=r;o.textContent=r;sel.appendChild(o);}if(sel){var hit=[].filter.call(sel.options,function(o){return o.value.toLowerCase()===r.toLowerCase();})[0];sel.value=hit?hit.value:r;}})();v('truck',x.truck);if(window.hhFillTruckList)hhFillTruckList();v('hire',x.hireDate);v('birthday',x.birthday);v('phone',x.phone);v('email',x.email);v('emergency-name',x.emergencyName);v('emergency-phone',x.emergencyPhone);v('emergency-rel',x.emergencyRel);v('emergency-email',x.emergencyEmail);v('photo',x.photo);v('shirt',x.shirtSize);v('jacket',x.jacketSize);var sk=Array.isArray(x.skills)?x.skills:[];document.querySelectorAll('#emp-profile-skills input').forEach(function(c){c.checked=sk.indexOf(c.value)>=0;});if(window.empProfilePhotoPreview)empProfilePhotoPreview(x.photo,x.name);v('notes',x.notes);var loc=document.getElementById('emp-profile-loc');if(loc)loc.value=x.location||'';var hv=document.getElementById('emp-profile-home-visibility');if(hv)hv.value=x.homeVisibility||'show';};
  window.empProfileSave=async function(){if(!isAdmin()&&!(window.empProfileIsMine&&empProfileIsMine((document.getElementById('emp-profile-id')||{}).value))){alert('You can only edit your own profile.');return;}var name=(document.getElementById('emp-profile-name')||{}).value||'';name=name.trim();if(!name){alert('Name is required.');return;}var id=(document.getElementById('emp-profile-id')||{}).value||'';id=id||name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+Date.now();var rec={id:id,name:name,role:(document.getElementById('emp-profile-role')||{}).value||'Team Member',location:(document.getElementById('emp-profile-loc')||{}).value||'',truck:((document.getElementById('emp-profile-truck')||{}).value||'').trim(),staffId:(id.indexOf('login-')===0?id.slice(6):(((window.empProfileData||[]).filter(function(r){return r.id===id;})[0]||{}).staffId||'')),hireDate:(document.getElementById('emp-profile-hire')||{}).value||'',birthday:(document.getElementById('emp-profile-birthday')||{}).value||'',homeVisibility:(document.getElementById('emp-profile-home-visibility')||{}).value||'show',phone:(document.getElementById('emp-profile-phone')||{}).value||'',email:(document.getElementById('emp-profile-email')||{}).value||'',emergencyName:(document.getElementById('emp-profile-emergency-name')||{}).value||'',emergencyPhone:(document.getElementById('emp-profile-emergency-phone')||{}).value||'',emergencyRel:(document.getElementById('emp-profile-emergency-rel')||{}).value||'',emergencyEmail:((document.getElementById('emp-profile-emergency-email')||{}).value||'').trim(),photo:(document.getElementById('emp-profile-photo')||{}).value||'',skills:[].map.call(document.querySelectorAll('#emp-profile-skills input:checked'),function(c){return c.value;}),shirtSize:(document.getElementById('emp-profile-shirt')||{}).value||'',jacketSize:(document.getElementById('emp-profile-jacket')||{}).value||'',notes:(document.getElementById('emp-profile-notes')||{}).value||'',updatedAt:Date.now()};try{setSync('Saving profile...','loading');var pub=Object.assign({},rec);var pr={id:id};PRIVATE_FIELDS.forEach(function(f){pr[f]=pub[f]||'';delete pub[f];});await HubDB.put('hub_profiles',id,pub);await HubDB.put('hub_profile_private',id,pr);var rows=(window.empProfileData||[]).filter(function(x){return x.id!==id;});rows.push(rec);rows.sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''));});window.empProfileData=rows;saveLocal(rows);setSync('Profile saved','ok');empProfileCloseEditor();empProfileRender();}catch(e){alert('Could not save profile: '+e.message);setSync('Profile save failed','error');}};
  // Trash on a Team Directory row. Someone with a login: admins remove the person completely (login, profile, private
  // details, direct messages, group and project memberships; work records and uniform orders keep their name), via
  // the hub_delete_staff database function (admins only; not yourself, not the last admin). A profile with no login:
  // delete just the profile, as before.
  function empStaffIdOf(x){return x.staffId||(String(x.id||'').indexOf('login-')===0?String(x.id).slice(6):'');}
  function empIsRealAdmin(){try{var u=(typeof hh50GetUser==='function'?hh50GetUser():null)||window.authUser;return String((u&&u.role)||'').toLowerCase()==='admin';}catch(e){return false;}}
  function empMyUid(){try{var u=(typeof hh50GetUser==='function'?hh50GetUser():null)||window.authUser;return (u&&u.uid)||'';}catch(e){return '';}}
  function empDeleteBtnHtml(x){
    var ic=function(n){return window.hhIcon?window.hhIcon(n,18):'';};
    var sid=empStaffIdOf(x);
    if(sid){if(!empIsRealAdmin()||sid===empMyUid())return '';return '<button class="m-icon-btn is-danger" aria-label="Remove '+esc(x.name)+' from Hero HQ" title="Remove from Hero HQ" onclick="event.stopPropagation();empStaffRemove(\''+esc(sid)+'\',\''+esc(String(x.name||'').replace(/'/g,''))+'\')">'+ic('trash')+'</button>';}
    if(x.fromLogin)return '';
    return '<button class="m-icon-btn is-danger" aria-label="Delete '+esc(x.name)+'" onclick="event.stopPropagation();empProfileDelete(\''+esc(x.id)+'\')">'+ic('trash')+'</button>';
  }
  // Delete lives in the edit screen, not on every row beside Edit (audit Dec 2026): one slip on a row no longer
  // starts a removal. The button is the same remove or delete as before, with the same confirm.
  function empEditorDelete(x){
    var bar=document.querySelector('#emp-profile-editor-modal .emp-profile-modal-actions')||document.querySelector('.emp-profile-modal-actions');if(!bar)return;
    var old=bar.querySelector('.emp-ed-del');if(old)old.remove();
    var html=x?empDeleteBtnHtml(x):'';if(!html)return;
    var tmp=document.createElement('div');tmp.innerHTML=html;var b=tmp.firstElementChild;if(!b)return;
    var sid=empStaffIdOf(x);
    b.className='btn-deny emp-ed-del';b.innerHTML=sid?'Remove from Hero HQ':'Delete profile';b.removeAttribute('title');
    var fn=b.getAttribute('onclick')||'';b.setAttribute('onclick',fn.replace('event.stopPropagation();','empProfileCloseEditor();'));
    bar.insertBefore(b,bar.firstChild);
  }
  (function(){var ed=window.empProfileEdit;if(typeof ed!=='function'||ed.__del)return;window.empProfileEdit=function(id){var r=ed.apply(this,arguments);try{empEditorDelete((window.empProfileData||[]).filter(function(q){return q.id===id;})[0]);}catch(e){}return r;};window.empProfileEdit.__del=true;})();
  window.empStaffRemove=async function(uid,name){
    if(!empIsRealAdmin()){alert('Only an admin can remove someone.');return;}
    if(!await hqConfirm('Remove '+(name||'this person')+' from Hero HQ?\n\nTheir login, profile, contact and emergency details, and direct messages are deleted, and they can\u2019t sign in. Their past time off, inspections, quotes, upsells and uniform orders stay, under their name.\n\nThis can\u2019t be undone.'))return;
    try{setSync('Removing '+(name||'person')+'...','loading');
      var res=await HubDB.client.rpc('hub_delete_staff',{p_user:uid});
      if(res.error)throw new Error(res.error.message||'Could not remove them.');
      window.empProfileData=(window.empProfileData||[]).filter(function(x){return empStaffIdOf(x)!==uid;});saveLocal(window.empProfileData);
      try{await HubDB.staff();}catch(e){}   // refresh the cached staff list so they don't reappear from it
      setSync((name||'Person')+' removed','ok');empProfileRender();
    }catch(e){alert('Could not remove '+(name||'them')+': '+e.message);setSync('Remove failed','error');}
  };
  window.empProfileDelete=async function(id){if(!isAdmin()){alert('Only admins and managers can delete profiles.');return;}if(!await hqConfirm('Delete this profile? Their contact and emergency details go too. This can\u2019t be undone.'))return;try{setSync('Deleting profile...','loading');await HubDB.remove('hub_profile_private',id);await HubDB.remove('hub_profiles',id);window.empProfileData=(window.empProfileData||[]).filter(function(x){return x.id!==id;});saveLocal(window.empProfileData);setSync('Profile deleted','ok');empProfileRender();}catch(e){alert('Could not delete profile: '+e.message);setSync('Profile delete failed','error');}};
  document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){if(document.getElementById('profiles'))empProfileLoad();},900);});
document.addEventListener('keydown',function empProfileEscapeClose(ev){if(ev.key==='Escape'){var m=document.getElementById('emp-profile-editor-modal');if(m&&m.style.display!=='none'&&typeof empProfileCloseEditor==='function')empProfileCloseEditor();}});
  var hook=setInterval(function(){if(typeof window.goTo==='function'&&!window.goTo.__hh570Profiles){var prior=window.goTo;window.goTo=function(id){var res=prior.apply(this,arguments);if(id==='profiles')setTimeout(function(){empProfileLoad();empProfileRender();},80);return res;};window.goTo.__hh570Profiles=true;clearInterval(hook);}},100);
})();

// Hero HQ 5.7.6 - iOS PWA/Safari dashboard parity guard
(function(){
  function isStandalone(){
    try { return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; } catch(e){ return false; }
  }
  function normalizeNameRole(u){
    try { if(typeof hh576NormalizeUser === 'function') return hh576NormalizeUser(u); } catch(e) {}
    return u;
  }
  function recoverUser(){
    var u = null;
    try { if(typeof hh50GetUser === 'function') u = hh50GetUser(); } catch(e) {}
    u = normalizeNameRole(u);
    if(u && (u.username || u.name)){
      try { if(typeof hh50PersistUser === 'function') u = hh50PersistUser(u); } catch(e) {}
      try { window.currentUser = u; window.authUser = u; authUser = u; } catch(e) {}
    }
    return u;
  }
  window.hh576PwaSafariParityRefresh = function(reason){
    var u = recoverUser();
    if(!u || !(u.username || u.name)) return;
    try { document.body.classList.add('hub-authenticated'); document.body.classList.remove('hub-needs-login'); } catch(e) {}
    try { var login=document.getElementById('login'); if(login){ login.classList.remove('active'); login.style.display='none'; } } catch(e) {}
    try{ if(typeof window.hhLayoutTick==='function') window.hhLayoutTick(); if(typeof window.foRenderMyDayCard==='function') window.foRenderMyDayCard(); if(typeof hhEndBoot==='function') hhEndBoot(); }catch(e){}
    var active = document.querySelector('.screen.active');
    var home = document.getElementById('home');
    if(!active && home){ home.classList.add('active'); home.style.display='flex'; }
    if(active && active.id === 'login' && home){ active.classList.remove('active'); active.style.display='none'; home.classList.add('active'); home.style.display='flex'; }
    try { if(typeof hubGreeting === 'function') hubGreeting(); } catch(e) {}
    try { if(typeof hubApplyRoleTabs === 'function') hubApplyRoleTabs(); } catch(e) {}
    try { if(typeof hhApplyManagerOverview === 'function') hhApplyManagerOverview(); } catch(e) {}
    try { if(typeof employeeDashboardLoad === 'function') employeeDashboardLoad(); } catch(e) {}
    try { if(typeof hh54RenderManagerCommandCenter === 'function') hh54RenderManagerCommandCenter(); } catch(e) {}
    try { if(typeof hh541LoadOperationsWeather === 'function') hh541LoadOperationsWeather(false); } catch(e) {}
  };
  function schedule(reason){
    [0,120,400,1000,2200].forEach(function(ms){ setTimeout(function(){ window.hh576PwaSafariParityRefresh(reason); }, ms); });
  }
  document.addEventListener('DOMContentLoaded', function(){ schedule('DOMContentLoaded'); });
  window.addEventListener('pageshow', function(){ schedule('pageshow'); });
  window.addEventListener('focus', function(){ schedule('focus'); });
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) schedule('visible'); });
  document.addEventListener('click', function(e){ if(e && e.target && e.target.closest && e.target.closest('#login-btn')) schedule('login-click'); }, true);
  if(isStandalone()) document.documentElement.classList.add('ios-standalone-pwa');
})();

// Hero HQ v18 - Hero Recognition
var hhV18RecognitionCache=null;
function hhV18Html(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
async function hhV18LoadRecognition(force){
  var el=document.getElementById('hh-rec-list'); if(!el)return;
  if(!force&&hhV18RecognitionCache){hhV18RenderRecognition(hhV18RecognitionCache);return;}
  if(!el.querySelector('.sb-hc-post'))el.innerHTML='';
  if(!window.authUser)return;
  try{hhV18RecognitionCache=await HubDB.getMap('hub_recognition');hhV18RenderRecognition(hhV18RecognitionCache);}catch(e){el.innerHTML='<div class="empty-state">Recognition feed unavailable.</div>';}
}
function hhV18RenderRecognition(data){
  var el=document.getElementById('hh-rec-list'); if(!el)return;
  var rows=Object.values(data||{}).filter(function(r){return r&&r.kind!=='tech_of_month';}).sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,8);
  // Each shout out as a post card (the template's profile PostItem): avatar, name and date, then the note.
  var all=Object.values(data||{}).filter(function(r){return r&&r.kind!=='tech_of_month';});
  var cnt=document.getElementById('hc-shout-count'); if(cnt)cnt.textContent=all.length.toLocaleString();
  var init=function(n){return String(n||'?').trim().split(/\s+/).slice(0,2).map(function(x){return x[0]||'';}).join('').toUpperCase();};
  el.innerHTML=rows.length?rows.map(function(r){var d=r.date?(window.hqDayLabel?hqDayLabel(r.date):r.date):'';return '<article class="sb-hc-post"><div class="sb-hc-post-head"><span class="m-avatar">'+hhV18Html(init(r.to||'Teammate'))+'</span><div><strong>'+hhV18Html(r.to||'Teammate')+'</strong><small>'+hhV18Html((r.from?'From '+r.from:'Hero HQ')+(d?', '+d:''))+'</small></div><span class="sb-hc-post-star" aria-hidden="true">'+(window.hhIcon?window.hhIcon('star',18):'★')+'</span></div><p>'+hhV18Html(r.reason||'Great job')+'</p></article>';}).join(''):'<div class="m-empty"><strong>No shout outs yet.</strong><span>Recognize a teammate for helping, leading, safety, or customer care.</span></div>';
  if(typeof window.hhShoutRenderDash==='function')window.hhShoutRenderDash(data);
}
// Hero Club tabs (profile-style): the sales tool, or the recognition feed.
function sbHcTab(t){
  ['plans','rec'].forEach(function(k){
    var pane=document.getElementById('hc-tab-'+k), btn=document.getElementById('hc-tab-'+k+'-btn');
    if(pane)pane.style.display=k===t?'':'none';
    if(btn){btn.classList.toggle('on',k===t);btn.setAttribute('aria-selected',String(k===t));}
  });
  if(t==='rec')hhV18LoadRecognition(false);
}
async function hhV18SaveRecognition(){
  var to=((document.getElementById('hh-rec-to')||{}).value||'').trim();
  var reason=((document.getElementById('hh-rec-reason')||{}).value||'').trim();
  if(!to||!reason){alert('Please enter a teammate and recognition note.');return;}
  try{await window.hhShoutSave(to,await window.hhShoutIdForName(to),reason);}catch(e){alert('Couldn\u2019t post the shout out: '+e.message);return;}
  document.getElementById('hh-rec-to').value='';document.getElementById('hh-rec-reason').value='';
}
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){hhV18LoadRecognition(false);},1600);});


// Called by auth.js once someone has signed in: start the parts of the hub that load shared data.
window.hhAfterSignIn = function(){
  setTimeout(function(){ if(window.hhChatBackground) try{ window.hhChatBackground(); }catch(e){} }, 800);
  try{ if(typeof annEnsureLive==='function') annEnsureLive(); }catch(e){}
  try{ if(typeof window.hhStartTimeOff==='function') window.hhStartTimeOff(); }catch(e){}
  try{ if(typeof window.empProfileLoad==='function') window.empProfileLoad(); }catch(e){}
  try{ if(typeof hhV18LoadRecognition==='function') hhV18LoadRecognition(true); }catch(e){}
};
