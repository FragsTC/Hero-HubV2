
function hh417Timeout(ms){
  return new Promise(function(resolve){setTimeout(function(){resolve(null);},ms);});
}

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
    return mode==='light'?'#f4f7fb':'#08090b';
  }catch(e){return '#08090b';}
}


// ── HUB 3.0 TABS ──
function hubSwitchTab(tab){ if(typeof faceIdKillPersistentBanners==='function')faceIdKillPersistentBanners();
  // Choose the background based on the current theme. When light mode is
  // active, hhGetBgColor() returns an empty string to clear inline
  // backgrounds so CSS variables apply.
  var __hh_bg = hhGetBgColor();
  document.documentElement.style.backgroundColor = __hh_bg;
  document.body.style.backgroundColor = __hh_bg;
  var home=document.getElementById('home');
  if(!home)return;

  home.classList.remove('hub-tab-active-home','hub-tab-active-chat','hub-tab-active-tools','hub-tab-active-operations','hub-tab-active-admin');
  home.classList.add('hub-tab-active-'+tab);

  document.querySelectorAll('.hub-tab-panel').forEach(function(p){p.classList.remove('active');});
  var panel=document.getElementById('hub-tab-'+tab);
  if(panel)panel.classList.add('active');

  document.querySelectorAll('#hub-bottom-tabs button').forEach(function(b){
    b.classList.toggle('active',b.getAttribute('data-hub-tab')===tab);
  });

  try{localStorage.setItem('wh-hub-tab',tab);}catch(e){} if(typeof hubForceDockIcons==='function')hubForceDockIcons();

  document.querySelectorAll('.screen').forEach(function(s){
    s.classList.remove('active');
    s.style.display='none';
    s.style.backgroundColor = __hh_bg;
  });
  home.style.display='flex';
  home.style.backgroundColor = __hh_bg;
  home.classList.add('active');
  window.scrollTo(0,0);
}
function hubApplyRoleTabs(){
  var user=(typeof hh50GetUser==='function'?hh50GetUser():null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
  var isAdmin=!!(user&&String(user.role||'').toLowerCase()==='admin');
  var tiles=(user&&user.tiles)||[];

  // Which tiles live in each tab (home is filtered separately by authBuildHomeGrid)
  var TAB_TILES={
    chat:['teamchat','announcements'],
    tools:['pwlog','pricing','heroclub','commercial','touchup'],
    operations:['profiles','assets','truckinspect','timeoff','leaderboard'],
    admin:['admin']
  };

  // ── Admin sees everything ──
  if(isAdmin){
    document.querySelectorAll('.hub-grid .tool-card').forEach(function(c){c.style.display='';});
    document.querySelectorAll('.admin-tab-button,.admin-only-tab').forEach(function(el){el.style.display='';});
    document.querySelectorAll('#hub-bottom-tabs button').forEach(function(b){b.style.display='';});
    var side=document.getElementById('hh-desktop-sidebar');
    if(side){
      side.querySelectorAll('button[data-go]').forEach(function(b){b.style.display='';});
      side.querySelectorAll('.hh-dock-section-label').forEach(function(l){l.style.display='';});
    }
    return;
  }

  // ── Non-admin: filter everything by tiles ──

  // 1. Hide admin tab/panel
  document.querySelectorAll('.admin-tab-button,.admin-only-tab').forEach(function(el){el.style.display='none';});

  // 2. Filter tool cards in ALL hub grids (home + tools + operations + chat)
  document.querySelectorAll('.hub-grid .tool-card').forEach(function(card){
    var onclick=card.getAttribute('onclick')||'';
    var match=onclick.match(/goTo\('(\w+)'\)/);
    if(!match) return;
    card.style.display=tiles.indexOf(match[1])>=0?'':'none';
  });

  // 3. Hide entire bottom-tab buttons if user has zero tiles in that tab
  ['chat','tools','operations','admin'].forEach(function(tab){
    var tabTiles=TAB_TILES[tab]||[];
    var hasAny=tabTiles.some(function(t){return tiles.indexOf(t)>=0;});
    var btn=document.querySelector('#hub-bottom-tabs button[data-hub-tab="'+tab+'"]');
    if(btn) btn.style.display=hasAny?'':'none';
  });

  // 4. Desktop sidebar: hide buttons the user can't access
  var side=document.getElementById('hh-desktop-sidebar');
  if(side){
    side.querySelectorAll('button[data-go]').forEach(function(btn){
      var go=btn.getAttribute('data-go');
      if(!go||go==='home') return; // dashboard always visible
      btn.style.display=tiles.indexOf(go)>=0?'':'none';
    });
    // Hide section labels if all their buttons are hidden
    side.querySelectorAll('.hh-dock-section-label').forEach(function(label){
      var next=label.nextElementSibling;
      var anyVisible=false;
      while(next&&!next.classList.contains('hh-dock-section-label')&&!next.classList.contains('hh-desktop-sidebar-bottom')){
        if(next.tagName==='BUTTON'&&next.style.display!=='none') anyVisible=true;
        next=next.nextElementSibling;
      }
      label.style.display=anyVisible?'':'none';
    });
  }

  // 5. If the active tab just got hidden, bounce to home
  var active=document.querySelector('#hub-bottom-tabs button.active');
  if(active&&active.style.display==='none'){
    if(typeof hubSwitchTab==='function')hubSwitchTab('home');
  }
}
document.addEventListener('DOMContentLoaded',function(){setTimeout(hubInitTabs,700);});

// Extracted from original index.html inline script block.

// ── NAV ──
function goTo(id){
  // ── Access control: block navigation to screens not in the user's tiles ──
  var _navUser=window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null);
  if(_navUser&&String(_navUser.role||'').toLowerCase()!=='admin'){
    var _navTiles=_navUser.tiles||[];
    // Always allow home, login, and the hub container
    if(id!=='home'&&id!=='login'&&_navTiles.indexOf(id)<0){
      return; // silently block unauthorized navigation
    }
  }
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
  el.style.background='linear-gradient(to right,var(--blue) 0%,var(--blue) '+pct+'%,#d1dbe8 '+pct+'%,#d1dbe8 100%)';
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
  if(total<75){rec.textContent='Low cost touch-up — send without hesitation.';rec.style.color='var(--green)';}
  else if(total<150){rec.textContent='Moderate cost. Document root cause to prevent repeat.';rec.style.color='var(--amber)';}
  else{rec.textContent='High cost. Consider whether a redo at a discount is better.';rec.style.color='var(--red)';}
}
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
// PW HOURS LOG — Firebase-backed operational log
// ═══════════════════════════
// 5.7.12 production cleanup: legacy browser-side Notion/Anthropic integration
// was removed. PW log data now stays on Firebase Realtime Database only.

async function pwTab(tab){
  ['start','end','log'].forEach(function(t){
    document.getElementById('pw-tab-'+t).style.display=t===tab?'block':'none';
    document.getElementById('pw-tab-'+t+'-btn').classList.toggle('on',t===tab);
  });
  if(tab==='log')pwRender();
}

function pwSaveStart(){
  var truck=document.getElementById('pw-truck-start').value;
  var emp=document.getElementById('pw-emp-start').value.trim();
  var start=parseFloat(document.getElementById('pw-start-hours').value);
  var date=document.getElementById('pw-start-date').value||new Date().toISOString().split('T')[0];
  var notes=document.getElementById('pw-start-notes').value.trim();
  if(!truck||!emp||isNaN(start)){alert('Please fill in Truck, Employee, and Starting Hours.');return;}
  var btn=document.getElementById('pw-start-btn');
  btn.textContent='Saving…';btn.disabled=true;
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  var entry={id:entryId,type:'Start',truck:truck,employee:emp,start:start,end:null,notes:notes,date:date,ts:Date.now()};
  fetch('https://window-hero-chat-default-rtdb.firebaseio.com/pw-log/'+entryId+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry)
  }).then(function(){
    ['pw-truck-start','pw-emp-start','pw-start-hours','pw-start-notes'].forEach(function(id){document.getElementById(id).value='';});
    pwShowToast('✓ Starting hours logged','green');
  }).catch(function(){pwShowToast('Error saving','red');})
  .finally(function(){btn.textContent='Log Starting Hours';btn.disabled=false;});
}

function pwSaveEnd(){
  var truck=document.getElementById('pw-truck-end').value;
  var emp=document.getElementById('pw-emp-end').value.trim();
  var end=parseFloat(document.getElementById('pw-end-hours').value);
  var date=document.getElementById('pw-end-date').value||new Date().toISOString().split('T')[0];
  var notes=document.getElementById('pw-end-notes').value.trim();
  if(!truck||!emp||isNaN(end)){alert('Please fill in Truck, Employee, and Ending Hours.');return;}
  var btn=document.getElementById('pw-end-btn');
  btn.textContent='Saving…';btn.disabled=true;
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  var entry={id:entryId,type:'End',truck:truck,employee:emp,start:null,end:end,notes:notes,date:date,ts:Date.now()};
  fetch('https://window-hero-chat-default-rtdb.firebaseio.com/pw-log/'+entryId+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry)
  }).then(function(){
    ['pw-truck-end','pw-emp-end','pw-end-hours','pw-end-notes'].forEach(function(id){document.getElementById(id).value='';});
    pwShowToast('✓ Ending hours logged','green');
  }).catch(function(){pwShowToast('Error saving','red');})
  .finally(function(){btn.textContent='Log Ending Hours';btn.disabled=false;});
}

async function pwRender(){
  var el=document.getElementById('pw-entries');
  el.innerHTML='<div class="empty-state">Loading…</div>';
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/pw-log.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var val=await r.json();
    if(!val){el.innerHTML='<div class="empty-state">No entries yet.</div>';return;}
    var entries=Object.values(val).sort(function(a,b){return b.ts-a.ts;});
    el.innerHTML=entries.map(function(p){
      var truck=p.truck||'—';
      var employee=p.employee||'—';
      var used=(p.start!=null&&p.end!=null)?(parseFloat(p.end)-parseFloat(p.start)).toFixed(1)+' hrs':null;
      var displayDate=p.date?new Date(p.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}):'';
      var typeLabel=p.type||'Entry';
      var typePill=typeLabel==='Start'?'<span class="pill pill-green" style="font-size:10px">START</span>':'<span class="pill pill-amber" style="font-size:10px">END</span>';
      var hoursVal=typeLabel==='Start'?(p.start!=null?p.start+'h start':'—'):(p.end!=null?p.end+'h end':'—');
      return '<div class="log-entry"><div><div class="log-truck">'+truck+' '+typePill+'</div>'
        +'<div class="log-meta">'+employee+(displayDate?' · '+displayDate:'')+'</div>'
        +(p.notes?'<div class="log-meta">'+p.notes+'</div>':'')
        +'</div><div class="log-hours"><div class="log-hours-val">'+hoursVal+'</div>'
        +'<div class="log-hours-lbl">'+(used||'')+'</div></div></div>';
    }).join('');
  }catch(e){el.innerHTML='<div class="empty-state">Error loading entries.</div>';}
}

function pwShowToast(msg,color){
  var t=document.getElementById('pw-toast');
  if(!t){t=document.createElement('div');t.id='pw-toast';t.style.cssText='position:fixed;bottom:80px;left:50%;transform:translateX(-50%);padding:10px 20px;border-radius:8px;font-size:13px;font-weight:600;z-index:999;transition:opacity 0.3s';document.body.appendChild(t);}
  t.textContent=msg;t.style.background=color==='green'?'#2e9e64':'#c84040';t.style.color='#fff';t.style.opacity='1';
  setTimeout(function(){t.style.opacity='0';},3000);
}

// ═══════════════════════════
// PRICING CALCULATOR
// ═══════════════════════════
function pCalc(){
  const v=id=>parseFloat(document.getElementById(id).value)||0;
  const total=
    v('p-intex')*15+v('p-ext')*9+v('p-sky')*15+v('p-storm')*85+
    v('p-grid')*1.75+v('p-screen')*8+v('p-sill')*8+v('p-solar')*15+
    v('p-porch')*75+v('p-gutter')*0.07+v('p-guard')*0.045+
    v('p-hw')*0.15+v('p-pw')*0.19+v('p-roof')*0.50;
  document.getElementById('p-total').textContent=fmt(total);
}
function pReset(){
  document.querySelectorAll('#pricing-body .qty-input').forEach(el=>el.value=0);
  document.getElementById('p-total').textContent='$0';
  document.getElementById('p-name').value='';
  document.getElementById('p-address').value='';
  document.getElementById('p-phone').value='';
  document.getElementById('p-date').value='';
}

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
  document.querySelectorAll('.size-card').forEach(c => c.classList.remove('selected'));
  const idx = ['small','medium','large'].indexOf(size);
  document.querySelectorAll('.size-card')[idx].classList.add('selected');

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
  document.getElementById('step2').scrollIntoView({behavior:'smooth', block:'start'});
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
          <div class="plan-name ${m.nameClass}">${m.icon} ${m.label}</div>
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

  document.getElementById('summaryPlanName').innerHTML = `${m.icon} ${m.label} <span class="tier-badge ${m.badgeClass}">Hero Club</span>`;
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
  document.getElementById('step3').scrollIntoView({behavior:'smooth', block:'start'});
}

const TIER_DETAILS = {
  bronze: {
    title: '🥉 Bronze — 10% Discount',
    visits: ['2 Gutter Cleanings','1 Exterior Window Cleaning','1 House Washing','10% off add-on services']
  },
  silver: {
    title: '🥈 Silver — 15% Discount',
    visits: ['3 Gutter Cleanings','2 Exterior Window Cleanings','1 Interior Window Cleaning','1 House Washing','Free gutter inspection & screen detailing','15% off add-on services']
  },
  gold: {
    title: '🥇 Gold — 20% Discount',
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
}

function startOver() {
  selectedSize = null;
  selectedPlan = null;
  document.querySelectorAll('.size-card').forEach(c => c.classList.remove('selected'));
  document.getElementById('step2').style.display = 'none';
  document.getElementById('step3').classList.remove('visible');
  window.scrollTo({top: 0, behavior: 'smooth'});
}

calcCustom();


// ═══════════════════════════
// ASSET TRACKER — live inventory, uploads, rules, audit history
// ═══════════════════════════

var assetLiveStream=null;
var assetLatestData=null;
var assetConnected=false;
var assetDataReceived=false;
var assetStorageApp=null;
var assetStorageInstance=null;
var assetCurrentTab='check-out';

// Determine the base URL for the Asset Tracker's Firebase Realtime Database.
// Prefer the databaseURL declared on the assetFirebase config if provided. This
// ensures the asset tracker always connects to the correct project rather than
// accidentally falling back to the chat database. If neither value is set,
// default to the original window‑hero‑chat URL.
function assetDbBase(){
  var cfg = window.WH_CONFIG || {};
  // Check for assetFirebase.databaseURL first; fallback to WH_CONFIG.realtimeDatabaseUrl.
  var url = (cfg.assetFirebase && cfg.assetFirebase.databaseURL) || cfg.realtimeDatabaseUrl;
  url = url || 'https://window-hero-chat-default-rtdb.firebaseio.com';
  return String(url).replace(/\/$/,'');
}
// Determine the API key used for Realtime Database REST calls. Use the
// assetFirebase.apiKey when available; otherwise fall back to the generic
// realtimeDatabaseApiKey. Some environments do not require a key because
// database rules permit unauthenticated access, but the value is returned
// here for completeness. Note that assetUrl() intentionally omits the
// ?auth parameter because ID tokens (not API keys) are required for
// authenticated REST calls.
function assetDbKey(){
  var cfg = window.WH_CONFIG || {};
  return (cfg.assetFirebase && cfg.assetFirebase.apiKey) || cfg.realtimeDatabaseApiKey || '';
}
function assetUrl(path){
  // Do not append ?auth=API_KEY. Firebase Realtime Database REST auth expects an
  // ID token or database secret, not the public web API key. For this small
  // internal app, asset-log works through the public rules you set for that path.
  return assetDbBase()+'/'+path+'.json';
}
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

function assetInitStorage(){
  if(assetStorageInstance)return assetStorageInstance;
  if(!window.firebase||!firebase.initializeApp||!firebase.storage){return null;}
  var cfg=(window.WH_CONFIG&&window.WH_CONFIG.assetFirebase)||null;
  if(!cfg||!cfg.storageBucket){return null;}
  try{
    var apps=firebase.apps||[];
    assetStorageApp=apps.filter(function(a){return a.name==='assetTracker';})[0]||firebase.initializeApp(cfg,'assetTracker');
    assetStorageInstance=firebase.storage(assetStorageApp);
    return assetStorageInstance;
  }catch(e){console.warn('Asset storage init failed',e);return null;}
}

function assetUploadTaskToPromise(task,progressEl,fileName,index,total){
  return new Promise(function(resolve,reject){
    task.on('state_changed',function(snapshot){
      var pct=snapshot.totalBytes?Math.round((snapshot.bytesTransferred/snapshot.totalBytes)*100):0;
      if(progressEl){
        progressEl.innerHTML='<div class="asset-progress-row"><span>Uploading '+assetHtml(fileName)+' ('+(index+1)+'/'+total+')</span><strong>'+pct+'%</strong></div><div class="asset-progress-bar"><div style="width:'+pct+'%"></div></div>';
      }
    },reject,function(){resolve(task.snapshot);});
  });
}

async function assetUploadFiles(inputId, entryId, tag, progressId){
  var input=document.getElementById(inputId);
  var progressEl=document.getElementById(progressId||'');
  var files=input&&input.files?Array.from(input.files):[];
  if(progressEl)progressEl.innerHTML='';
  if(!files.length)return [];
  var storage=assetInitStorage();
  if(!storage){throw new Error('Firebase Storage is not configured. Check WH_CONFIG.assetFirebase.storageBucket and Storage rules.');}
  var uploads=[];
  for(var i=0;i<files.length;i++){
    var file=files[i];
    var path='asset-uploads/'+(tag||'untagged')+'/'+entryId+'/'+Date.now()+'-'+i+'-'+assetSafeName(file.name);
    var ref=storage.ref().child(path);
    var task=ref.put(file,{contentType:file.type||'application/octet-stream',customMetadata:{assetTag:tag||'',entryId:entryId}});
    var snap=await assetUploadTaskToPromise(task,progressEl,file.name,i,files.length);
    var url=await snap.ref.getDownloadURL();
    uploads.push({name:file.name,type:file.type||'',size:file.size,path:path,url:url,uploadedAt:Date.now()});
  }
  if(progressEl)progressEl.innerHTML='<div class="asset-progress-done">Upload complete</div>';
  input.value='';
  return uploads;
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

async function assetSaveEntry(entry){
  entry.ts=entry.ts||Date.now();
  entry.createdBy=entry.createdBy||assetCurrentUserName();
  entry.audit={action:entry.type||'Update',by:entry.createdBy,at:entry.ts};
  await fetch(assetUrl('asset-log/'+entry.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry)});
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
  }catch(e){console.error(e);pwShowToast(e.message||'Error saving','red');assetSetSyncStatus('Save failed','error');}
  btn.textContent='Log Check-Out';btn.disabled=false;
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
  }catch(e){console.error(e);pwShowToast(e.message||'Error saving','red');assetSetSyncStatus('Save failed','error');}
  btn.textContent='Log Check-In';btn.disabled=false;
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
  if(!tag||!name){alert('Please fill in Asset Tag and Equipment Name.');return;}
  var btn=document.querySelector('#asset-add .btn-primary');
  btn.textContent='Saving...';btn.disabled=true;assetSetSyncStatus('Saving new asset...','saving');
  var entryId=Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    var files=await assetUploadFiles('a-file-new',entryId,tag,'a-progress-new');
    var entry={id:entryId,type:'New Asset',status:status,tag:tag,asset:name,category:cat,condition:cond,notes:notes,date:date,lastService:lastService,nextService:nextService,serviceInterval:serviceInterval,hours:hours,ts:Date.now(),createdBy:assetCurrentUserName(),files:files};
    await assetSaveEntry(entry);
    ['a-new-tag','a-new-name','a-new-notes','a-new-date'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
    document.getElementById('a-new-cond').value='New';
    document.getElementById('a-new-status').value='Available';
    pwShowToast('✓ Asset '+tag+' registered'+(files.length?' with '+files.length+' file(s)':''),'green');
    assetSetSyncStatus('Live asset sync active','ok');
  }catch(e){console.error(e);pwShowToast(e.message||'Error saving','red');assetSetSyncStatus('Save failed','error');}
  btn.textContent='Register Asset';btn.disabled=false;
}


async function assetDebugFirebase(){
  var out=document.getElementById('asset-debug-output');
  function line(msg,ok){
    if(out){out.style.display='block';out.innerHTML+=(ok===true?'✅ ':ok===false?'❌ ':'• ')+assetHtml(msg)+'<br>';}
  }
  if(out){out.style.display='block';out.innerHTML='';}
  assetSetSyncStatus('Running Firebase diagnostics...','saving');
  try{
    line('Database URL: '+assetDbBase());
    line('Asset path: asset-log');
    line('Firebase app SDK loaded: '+(!!(window.firebase&&firebase.initializeApp)),!!(window.firebase&&firebase.initializeApp));
    line('Realtime Database SDK loaded: '+(!!(window.firebase&&firebase.database)),!!(window.firebase&&firebase.database));
    line('Storage SDK loaded: '+(!!(window.firebase&&firebase.storage)),!!(window.firebase&&firebase.storage));
    var readResp=await fetch(assetUrl('asset-log'));
    var readText=await readResp.text();
    line('REST read asset-log HTTP '+readResp.status,readResp.ok);
    if(!readResp.ok)line('Read response: '+readText,false);
    var id='debug-'+Date.now();
    var payload={id:id,type:'Debug',status:'Available',tag:'DEBUG',asset:'Firebase diagnostics test',employee:assetCurrentUserName()||'Debug',notes:'Temporary connectivity test',date:assetToday(),ts:Date.now(),createdBy:assetCurrentUserName()||'Debug'};
    var writeResp=await fetch(assetUrl('asset-log/'+id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    var writeText=await writeResp.text();
    line('REST write asset-log/'+id+' HTTP '+writeResp.status,writeResp.ok);
    if(!writeResp.ok)line('Write response: '+writeText,false);
    if(writeResp.ok){
      await fetch(assetUrl('asset-log/'+id),{method:'DELETE'});
      line('Temporary debug record created and removed',true);
    }
    if(window.firebase&&firebase.initializeApp&&firebase.database){
      try{
        var cfg=(window.WH_CONFIG&&window.WH_CONFIG.assetFirebase)||null;
        var app=null;var apps=firebase.apps||[];
        for(var i=0;i<apps.length;i++){if(apps[i].name==='assetDebug'){app=apps[i];break;}}
        app=app||firebase.initializeApp(cfg,'assetDebug');
        await firebase.database(app).ref('asset-log').once('value');
        line('SDK one-time read succeeded',true);
      }catch(e){
        line('SDK one-time read failed: '+(e.code||'')+' '+(e.message||e),false);
      }
    }
    if(readResp.ok&&writeResp.ok){
      assetSetSyncStatus('Firebase diagnostics passed','ok');
      assetStartLive();
    }else{
      assetSetSyncStatus('Firebase diagnostics found a rules/config issue','error');
    }
  }catch(e){
    console.error(e);
    line('Diagnostic crashed: '+(e.message||e),false);
    assetSetSyncStatus('Firebase diagnostic failed','error');
  }
}

function assetStartLive(){
  if(assetLiveStream)return;
  var el=document.getElementById('asset-log-list');
  if(el&&!assetLatestData)el.innerHTML='<div class="empty-state">Loading live asset log...</div>';
  assetSetSyncStatus('Connecting live asset sync...','saving');

  // Prefer Firebase Realtime Database SDK listener. It is more reliable on Netlify/mobile
  // than the REST EventSource stream and avoids invalid ?auth=API_KEY stream errors.
  try{
    if(window.firebase&&firebase.initializeApp&&firebase.database){
      var cfg=(window.WH_CONFIG&&window.WH_CONFIG.assetFirebase)||null;
      var app=null;
      var apps=firebase.apps||[];
      for(var i=0;i<apps.length;i++){if(apps[i].name==='assetRealtime'){app=apps[i];break;}}
      app=app||firebase.initializeApp(cfg,'assetRealtime');
      var db=firebase.database(app);

      // Source of truth for the status dot: Firebase's own connection state.
      // The data 'value' callback can fire from cache even while offline, which
      // previously left a green dot showing during a real connection error.
      assetConnected=false; assetDataReceived=false;
      var connRef=db.ref('.info/connected');
      connRef.on('value',function(snap){
        assetConnected=(snap.val()===true);
        if(assetConnected){
          assetSetSyncStatus('Live asset sync active','ok');
        }else{
          assetSetSyncStatus('Live sync disconnected. Check network.','error');
        }
      });

      var ref=db.ref('asset-log');
      var off=ref.on('value',function(snapshot){
        assetLatestData=snapshot.val()||{};
        assetDataReceived=true;
        // Only claim green if Firebase actually reports a live connection.
        if(assetConnected){ assetSetSyncStatus('Live asset sync active','ok'); }
        assetRenderAll();
      },function(err){
        console.warn('Asset database listener error',err);
        assetConnected=false;
        assetSetSyncStatus('Live sync disconnected. Check database rules/network.','error');
        assetRender();
      });
      assetLiveStream={close:function(){try{ref.off('value',off);}catch(e){}try{connRef.off('value');}catch(e){}}};
      return;
    }
  }catch(e){console.warn('Firebase Database SDK listener failed; trying REST stream.',e);}

  // Fallback: REST streaming without ?auth API key. This works only when rules allow public read.
  try{
    var streamUrl=assetDbBase()+'/asset-log.json';
    assetLiveStream=new EventSource(streamUrl);
    assetLiveStream.addEventListener('put',function(ev){
      var msg=JSON.parse(ev.data||'{}');
      if(msg.path==='/'||msg.path==='')assetLatestData=msg.data||{};
      else{
        if(!assetLatestData)assetLatestData={};
        var key=String(msg.path||'').replace(/^\//,'');
        if(msg.data===null)delete assetLatestData[key];
        else assetLatestData[key]=msg.data;
      }
      assetSetSyncStatus('Live asset sync active','ok');
      assetRenderAll();
    });
    assetLiveStream.addEventListener('patch',function(ev){
      var msg=JSON.parse(ev.data||'{}');
      if(!assetLatestData)assetLatestData={};
      Object.keys(msg.data||{}).forEach(function(k){
        if(msg.data[k]===null)delete assetLatestData[k];
        else assetLatestData[k]=msg.data[k];
      });
      assetSetSyncStatus('Live asset sync active','ok');
      assetRenderAll();
    });
    assetLiveStream.onerror=function(){
      console.warn('Asset live stream disconnected; falling back to refresh.');
      assetSetSyncStatus('Live sync disconnected. Retrying...','error');
      assetStopLive();
      assetRender();
      setTimeout(function(){assetStartLive();},5000);
    };
  }catch(e){console.warn(e);assetSetSyncStatus('Live sync unavailable; using manual refresh','error');assetRender();}
}
function assetStopLive(){if(assetLiveStream){assetLiveStream.close();assetLiveStream=null;}assetConnected=false;}

async function assetRender(){
  try{
    var r=await fetch(assetUrl('asset-log'));
    var val=await r.json();
    assetLatestData=val||{};
    assetRenderAll();
  }catch(e){assetSetSyncStatus('Error loading asset log','error');}
}

function assetEntries(){return Object.values(assetLatestData||{}).filter(Boolean).sort(function(a,b){return (a.ts||0)-(b.ts||0);});}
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
    if(!tag||superseded[tag])return;
    if(!inv[tag])inv[tag]={tag:tag,asset:'',category:'Other',status:'Unknown',employee:'',condition:'',notes:'',files:[],history:[],lastTs:0,lastDate:'',lastService:'',nextService:'',serviceInterval:'',hours:''};
    var item=inv[tag];
    item.history.push(e);
    item.lastTs=e.ts||item.lastTs;
    item.lastDate=e.date||item.lastDate;
    if(e.asset)item.asset=e.asset;
    if(e.category)item.category=e.category;
    if(e.condition)item.condition=e.condition;
    if(e.notes)item.notes=e.notes;
    if(e.lastService)item.lastService=e.lastService;
    if(e.nextService)item.nextService=e.nextService;
    if(e.serviceInterval)item.serviceInterval=e.serviceInterval;
    if(e.hours)item.hours=e.hours;
    if(Array.isArray(e.files)&&e.files.length)item.files=(item.files||[]).concat(e.files);
    if(e.type==='New Asset'){
      item.status=e.status||item.status||'Available';
      if(e.status==='Checked Out'&&e.employee)item.employee=e.employee;
    }else if(e.type==='Check Out'){
      item.status='Checked Out';
      item.employee=e.employee||'';
    }else if(e.type==='Check In'){
      item.status=e.status||((e.condition||'').match(/repair|damaged|missing/i)?'Needs Repair':'Available');
      item.employee='';
    }else if(e.type==='Maintenance'){
      item.status=item.status==='Unknown'?'Available':item.status;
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
    return '<a href="'+assetHtml(f.url)+'" target="_blank" rel="noopener">'+assetHtml(label)+'</a>';
  }).join('')+'</div>';
}

function assetRenderAll(){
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
  var s=[item.tag,item.asset,item.category,item.status,item.employee,item.condition,item.notes].join(' ').toLowerCase();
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
function assetInventoryCard(item){
  var last=item.history[item.history.length-1]||{};
  var hist=item.history.slice(-4).reverse().map(function(h){
    var d=h.date?new Date(h.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';
    return '<div class="asset-history-row"><strong>'+assetHtml(h.type||'Update')+'</strong> '+assetHtml(d)+' '+assetHtml(h.employee?('· '+h.employee):'')+' '+assetHtml(h.createdBy?('· by '+h.createdBy):'')+'</div>';
  }).join('');
  var safeTag=assetHtml(item.tag);
  var assignBtn=assetCanManageAssignments()?'<button class="btn-secondary asset-mini-btn" onclick="assetOpenAssignPanel(&quot;'+safeTag+'&quot;)">Assign</button>':'';
  var editBtn=assetCanManageAssignments()?'<button class="btn-secondary asset-mini-btn" onclick="assetOpenEditPanel(&quot;'+safeTag+'&quot;)">Edit</button>':'';
  return '<div class="asset-card">'
    +'<div class="asset-card-main">'
      +'<div><div class="log-truck">'+assetHtml(item.tag)+' — '+assetHtml(item.asset||'Unnamed Asset')+'</div>'
      +'<div class="log-meta">'+assetHtml(item.category||'Other')+(item.employee?' · Assigned to '+assetHtml(item.employee):'')+(item.lastDate?' · Updated '+assetHtml(item.lastDate):'')+'</div>'
      +(item.notes?'<div class="log-meta">'+assetHtml(item.notes)+'</div>':'')
      +assetMaintenanceHtml(item)+assetFileLinks(item.files)
      +'<details class="asset-history"><summary>Assignment / audit history</summary>'+hist+'</details>'
      +'</div>'
      +'<div class="asset-card-side"><span class="pill '+assetStatusClass(item.status)+'">'+assetHtml(item.status||'Unknown')+'</span>'
      +(item.condition?'<div class="log-hours-lbl">'+assetHtml(item.condition)+'</div>':'')
      +editBtn
      +assignBtn
      +'<button class="btn-secondary asset-mini-btn" onclick="assetShowQr(&quot;'+safeTag+'&quot;)">QR</button></div>'
    +'</div>'
    +'</div>';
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
    +'<button class="btn-primary" onclick="assetSaveAssignment()">Assign to Employee</button>'
    +'<div class="log-meta asset-assignment-help">This uses the existing asset log path, marks the item Checked Out, and makes it appear in that employee\'s My Tools list when their profile/name matches.</div>'
    +'</div>';
  document.body.appendChild(panel);
  return panel;
}

async function assetOpenAssignPanel(tag){
  if(!assetCanManageAssignments()){alert('Manager access required to assign tools.');return;}
  var item=assetBuildInventory()[String(tag||'').toUpperCase()];
  if(!item){alert('Asset not found.');return;}
  var oldPanel=document.getElementById('asset-assignment-panel');
  if(oldPanel)oldPanel.style.display='none';
  var panel=assetEnsureAssignModal();
  var title=document.getElementById('asset-assign-modal-title');
  var meta=document.getElementById('asset-assign-modal-meta');
  var tagInput=document.getElementById('asset-assign-modal-tag');
  var sel=document.getElementById('asset-assign-modal-employee');
  var note=document.getElementById('asset-assign-modal-note');
  if(!panel||!sel)return;
  if(title)title.textContent=item.tag+' — '+(item.asset||'Unnamed Asset');
  if(meta)meta.textContent=(item.category||'Other')+(item.status?(' · Current status: '+item.status):'')+(item.employee?(' · Assigned to '+item.employee):'');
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
  var panel=document.getElementById('asset-assignment-panel');
  if(panel)panel.style.display='none';
}
async function assetSaveAssignment(){
  if(!assetCanManageAssignments()){alert('Manager access required to assign tools.');return;}
  var tag=((document.getElementById('asset-assign-modal-tag')||document.getElementById('asset-assign-tag')||{}).value||'').toUpperCase();
  var employee=(document.getElementById('asset-assign-modal-employee')||document.getElementById('asset-assign-employee')||{}).value||'';
  employee=employee.trim();
  if(!tag){alert('Select an asset first.');return;}
  if(!employee){alert('Select an employee profile.');return;}
  var item=assetBuildInventory()[tag];
  if(!item){alert('Asset not found.');return;}
  var note=((document.getElementById('asset-assign-modal-note')||document.getElementById('asset-assign-note')||{}).value||'').trim();
  var entryId='asset-assign-'+Date.now();
  var entry={id:entryId,type:'Check Out',status:'Checked Out',tag:tag,asset:item.asset||'',category:item.category||'Other',employee:employee,condition:item.condition||'Good',notes:note||('Assigned to '+employee+' from inventory manager'),date:assetToday(),lastService:item.lastService||'',nextService:item.nextService||'',serviceInterval:item.serviceInterval||'',hours:item.hours||'',ts:Date.now(),createdBy:assetCurrentUserName()};
  var btn=document.querySelector('#asset-assign-modal .btn-primary')||document.querySelector('#asset-assignment-panel .btn-primary');
  if(btn){btn.disabled=true;btn.textContent='Assigning...';}
  try{
    await assetSaveEntry(entry);
    pwShowToast('✓ '+tag+' assigned to '+employee,'green');
    assetCloseAssignPanel();
    assetRenderAll();
  }catch(e){console.error(e);pwShowToast(e.message||'Assignment failed','red');}
  finally{if(btn){btn.disabled=false;btn.textContent='Assign to Employee';}}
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
    +'<button class="btn-primary" onclick="assetSaveEdit()">Save Asset Changes</button>'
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
  if(title)title.textContent=item.tag+' — '+(item.asset||'Unnamed Asset');
  if(meta)meta.textContent=(item.category||'Other')+(item.status?(' · '+item.status):'')+(item.employee?(' · Assigned to '+item.employee):'');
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
  }catch(e){console.error(e);pwShowToast(e.message||'Asset update failed','red');}
  finally{if(btn){btn.disabled=false;btn.textContent='Save Asset Changes';}}
}

function assetRenderInventory(){
  var el=document.getElementById('asset-inventory-list');
  if(!el)return;
  var inv=Object.values(assetBuildInventory()).sort(function(a,b){return a.tag.localeCompare(b.tag);});
  var needle=assetNormalize((document.getElementById('asset-search')||{}).value);
  var status=(document.getElementById('asset-status-filter')||{}).value||'';
  var cat=(document.getElementById('asset-category-filter')||{}).value||'';
  inv=inv.filter(function(i){return (!status||i.status===status)&&(!cat||i.category===cat)&&assetPassesSearch(i,needle);});
  var counts=Object.values(assetBuildInventory()).reduce(function(acc,i){acc[i.status]=(acc[i.status]||0)+1;return acc;},{});
  var summary='<div class="asset-summary-grid"><div><strong>'+Object.keys(assetBuildInventory()).length+'</strong><span>Total</span></div><div><strong>'+(counts['Available']||0)+'</strong><span>Available</span></div><div><strong>'+(counts['Checked Out']||0)+'</strong><span>Out</span></div><div><strong>'+(counts['Needs Repair']||0)+'</strong><span>Repair</span></div></div>';
  el.innerHTML=summary+(inv.length?inv.map(assetInventoryCard).join(''):'<div class="empty-state">No matching assets.</div>');
}

function assetRenderMyTools(){
  var el=document.getElementById('asset-my-tools-list');
  if(!el)return;
  var input=document.getElementById('asset-my-name');
  if(input&&!input.value)input.value=assetCurrentUserName();
  var name=assetNormalize(input?input.value:assetCurrentUserName());
  var inv=Object.values(assetBuildInventory()).filter(function(i){return i.status==='Checked Out'&&(!name||assetNormalize(i.employee).indexOf(name)>=0||name.indexOf(assetNormalize(i.employee))>=0);});
  el.innerHTML=inv.length?inv.map(assetInventoryCard).join(''):'<div class="empty-state">No tools currently checked out for this name.</div>';
}

function assetRenderLog(){
  var el=document.getElementById('asset-log-list');
  if(!el)return;
  var entries=assetEntriesNewest();
  var needle=assetNormalize((document.getElementById('asset-log-search')||{}).value);
  if(needle){
    entries=entries.filter(function(p){
      var files=(p.files||[]).map(function(f){return f.name||'';}).join(' ');
      return [p.type,p.tag,p.asset,p.employee,p.category,p.condition,p.notes,p.createdBy,files].join(' ').toLowerCase().indexOf(needle)>=0;
    });
  }
  if(!entries.length){el.innerHTML='<div class="empty-state">No asset entries found.</div>';return;}
  el.innerHTML='<div style="font-size:11px;color:var(--green);font-weight:700;letter-spacing:.5px;text-transform:uppercase;margin:0 0 10px">● Live shared audit log</div>'+entries.map(function(p){
    var tag=p.tag||'—';
    var displayDate=p.date?new Date(p.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';
    var meta=[p.employee,displayDate,p.asset,p.createdBy?('by '+p.createdBy):''].filter(Boolean).join(' · ');
    return '<div class="log-entry">'
      +'<div><div class="log-truck">'+assetHtml(tag)+'</div>'
      +'<div class="log-meta">'+assetHtml(meta)+'</div>'
      +(p.notes?'<div class="log-meta">'+assetHtml(p.notes)+'</div>':'')
      +assetFileLinks(p.files)
      +'</div>'
      +'<div style="text-align:right"><span class="pill '+assetStatusClass(p.status||p.type)+'">'+assetHtml(p.type||'Update')+'</span>'
      +(p.condition?'<div class="log-hours-lbl" style="margin-top:4px">'+assetHtml(p.condition)+'</div>':'')
      +'</div></div>';
  }).join('');
}

function assetShowQr(tag){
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
    return '<div class="asset-card hh-v18-consumable-card"><div class="asset-card-main"><div><div class="log-truck">'+assetHtml(i.item||'Consumable')+'</div><div class="log-meta">Qty: '+assetHtml(i.qty)+' '+assetHtml(i.unit||'')+' · Reorder at '+assetHtml(i.threshold)+' '+assetHtml(i.unit||'')+(i.date?' · Updated '+assetHtml(i.date):'')+'</div>'+(i.notes?'<div class="log-meta">'+assetHtml(i.notes)+'</div>':'')+'</div><div class="asset-card-side"><span class="pill '+assetConsumableClass(i)+'">'+(Number(i.qty)<=Number(i.threshold)?'Reorder':'Stock OK')+'</span></div></div></div>';
  }).join(''):'<div class="empty-state hh-v18-empty"><strong>No consumables tracked yet.</strong><span>Add SH, soap, PPE, hoses, or other shop supplies to start reorder visibility.</span></div>';
}
async function assetSaveConsumable(){
  var item=(document.getElementById('a-cons-name')||{}).value||''; item=item.trim();
  var unit=((document.getElementById('a-cons-unit')||{}).value||'').trim();
  var qty=(document.getElementById('a-cons-qty')||{}).value||'0';
  var threshold=(document.getElementById('a-cons-threshold')||{}).value||'0';
  var notes=((document.getElementById('a-cons-notes')||{}).value||'').trim();
  if(!item){alert('Please enter a consumable item name.');return;}
  var entryId='consumable-'+assetNormalize(item).replace(/[^a-z0-9]+/g,'-')+'-'+Date.now();
  var entry={id:entryId,type:'Consumable',status:Number(qty)<=Number(threshold)?'Needs Reorder':'Available',tag:'CONSUMABLE',asset:item,item:item,unit:unit,qty:Number(qty),threshold:Number(threshold),notes:notes,date:assetToday(),ts:Date.now(),createdBy:assetCurrentUserName()};
  await assetSaveEntry(entry);
  ['a-cons-name','a-cons-unit','a-cons-qty','a-cons-threshold','a-cons-notes'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  pwShowToast('✓ Consumable level saved','green');
  assetRenderAll();
}

// Start live sync automatically when Asset Tracker opens.
document.addEventListener('DOMContentLoaded',function(){
  assetPrefillUser();
  var card=document.querySelector(".tool-card[onclick*=\"assets\"]");
  if(card){card.addEventListener('click',function(){setTimeout(function(){assetTab('check-out');assetStartLive();},250);});}
});



// ═══════════════════════════
// ADMIN Hero Hub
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
function hh51FetchJsonCached(key,url,ttl){
  var now=Date.now();
  if(hh51DashCache[key]&&hh51CacheFresh(hh51DashCache[key+'Ts'],ttl))return Promise.resolve(hh51DashCache[key]);
  if(hh51DashPending[key])return hh51DashPending[key];
  hh51DashPending[key]=fetch(url).then(function(r){return r.json();}).then(function(data){hh51DashCache[key]=data||{};hh51DashCache[key+'Ts']=Date.now();return hh51DashCache[key];}).catch(function(e){throw e;}).finally(function(){hh51DashPending[key]=null;});
  return hh51DashPending[key];
}
function hh51ResetDashCache(){hh51DashCache.annTs=0;hh51DashCache.inspectionsTs=0;hh51DashCache.assetLogTs=0;}
async function adminDashboardLoad(){
  if(!document.getElementById('admin-dashboard-section'))return;
  try{
    if(!assetLatestData){await assetRender();}
    var inventory=Object.values(assetBuildInventory());
    var checked=inventory.filter(function(i){return i.status==='Checked Out';});
    var repair=inventory.filter(function(i){return i.status==='Needs Repair';});
    adminDashSet('ad-assets-out',checked.length);
    adminDashSet('ad-assets-repair',repair.length);

    var unread='0';
    try{
      var ann=await hh51FetchJsonCached('ann',assetUrl('announcements'),30000);
      var last=parseInt(localStorage.getItem('wh-ann-last')||'0');
      unread=Object.values(ann||{}).filter(function(a){return (a.ts||0)>last;}).length;
    }catch(e){unread='—';}
    adminDashSet('ad-announcements',unread);

    var pending='—';
    try{ if(typeof window.whTimeOffStats==='function'){pending=window.whTimeOffStats().pending;} }catch(e){}
    adminDashSet('ad-timeoff',pending);

    var checkedEl=document.getElementById('ad-checked-list');
    if(checkedEl){
      checkedEl.innerHTML=checked.length?checked.slice(0,6).map(function(i){return adminDashMiniRow(i.tag+' — '+(i.asset||'Asset'), 'Held by '+(i.employee||'Unknown')+(i.lastDate?' · '+i.lastDate:''), {text:'Out',cls:'pill-amber'});}).join(''):adminDashEmpty('No assets are currently checked out.');
    }
    var repairEl=document.getElementById('ad-repair-list');
    if(repairEl){
      repairEl.innerHTML=repair.length?repair.slice(0,6).map(function(i){return adminDashMiniRow(i.tag+' — '+(i.asset||'Asset'), (i.notes||i.condition||'Needs review')+(i.lastDate?' · '+i.lastDate:''), {text:'Repair',cls:'pill-red'});}).join(''):adminDashEmpty('No assets currently need repair.');
    }
    var activityEl=document.getElementById('ad-activity-list');
    if(activityEl){
      var recent=assetEntriesNewest().filter(function(e){return e.type!=='Debug';}).slice(0,7);
      activityEl.innerHTML=recent.length?recent.map(function(e){return adminDashMiniRow((e.type||'Update')+' · '+(e.tag||'No tag'), (e.employee||e.createdBy||'Unknown')+(e.date?' · '+e.date:''), {text:e.status||'',cls:assetStatusClass(e.status||'Available')});}).join(''):adminDashEmpty('No asset activity yet.');
    }
  }catch(e){console.error('Admin dashboard failed',e);adminDashSet('ad-assets-out','—');adminDashSet('ad-assets-repair','—');}
}

// Keep dashboard fresh when live asset data changes.
(function(){
  var oldRenderAll=window.assetRenderAll||assetRenderAll;
  window.assetRenderAll=function(){oldRenderAll();if(document.getElementById('admin')&&document.getElementById('admin').classList.contains('active'))adminDashboardLoad();};
})();

// ═══════════════════════════
// COMMERCIAL QUOTE
// ═══════════════════════════
const glassLabels={5:'Mostly solid wall',15:'Minimal glazing',25:'Low-rise commercial',40:'Typical office',55:'High-glaze office',70:'Heavy glazing',85:'Nearly all glass',100:'Full curtain wall'};
function cCalc(){
  const floors=parseInt(document.getElementById('c-floors').value)||3;
  const sqft=parseInt(document.getElementById('c-sqft').value)||5000;
  const glass=parseInt(document.getElementById('c-glass').value);
  const svc=document.getElementById('c-svc').value;
  const addScreen=document.getElementById('c-screen').checked;
  const addPW=document.getElementById('c-pressure').checked;
  const addDisc=document.getElementById('c-tracking').checked;

  document.getElementById('c-glass-val').textContent=glass+'%';
  document.getElementById('c-glass-fill').style.width=glass+'%';
  const nearest=[5,15,25,40,55,70,85,100].reduce((a,b)=>Math.abs(b-glass)<Math.abs(a-glass)?b:a);
  document.getElementById('c-glass-label').textContent=glassLabels[nearest];

  const perimFt=Math.sqrt(sqft)*4;
  const glassAreaPerFloor=perimFt*10*(glass/100);
  const estWins=Math.round(glassAreaPerFloor*floors/15);
  const winRate=svc==='ext'?9:svc==='intex'?15:15;
  const mult=svc==='annual'?2:1;
  let winCost=estWins*winRate*mult;
  let addCost=0;
  if(addScreen)addCost+=Math.round(estWins*0.6)*2*mult;
  if(addPW)addCost+=Math.round(sqft*0.25*0.19);
  let disc=0;
  if(addDisc)disc=Math.round((winCost+addCost)*0.10);
  const total=winCost+addCost-disc;

  document.getElementById('c-r-wins').textContent=estWins+' windows (est.)';
  document.getElementById('c-r-win').textContent=fmt(winCost);
  document.getElementById('c-r-add').textContent=addCost>0?fmt(addCost):'$0';
  document.getElementById('c-r-disc-row').style.display=disc>0?'flex':'none';
  document.getElementById('c-r-disc').textContent='-'+fmt(disc);
  document.getElementById('c-total').textContent=fmt(total);
}
function cReset(){
  document.getElementById('c-prop').value='';
  document.getElementById('c-contact').value='';
  document.getElementById('c-floors').value='3';
  document.getElementById('c-sqft').value='5000';
  document.getElementById('c-glass').value='40';
  document.getElementById('c-svc').value='intex';
  document.getElementById('c-screen').checked=false;
  document.getElementById('c-pressure').checked=false;
  document.getElementById('c-tracking').checked=false;
  cCalc();
}

// ── PRODUCTION CONFIG STATUS ──
function updateTokenStatus(){
  const homeStatus=document.getElementById('home-token-status');
  if(homeStatus){
    homeStatus.textContent='Firebase active';
    homeStatus.style.color='var(--green)';
  }
}
function loadTokenInputs(){
  updateTokenStatus();
}
async function settingsTestToken(){
  const btn=document.querySelector('#settings .btn-primary');
  const pwEl=document.getElementById('st-pw-status');
  const assetEl=document.getElementById('st-asset-status');
  const statusEl=document.getElementById('settings-token-status');
  if(btn){btn.textContent='Checking…';btn.disabled=true;}
  if(pwEl){pwEl.className='pill pill-green';pwEl.textContent='✓ Firebase';}
  if(assetEl){assetEl.className='pill pill-green';assetEl.textContent='✓ Firebase';}
  if(statusEl){
    statusEl.textContent='External ServiceMinder/Notion/Anthropic integrations are intentionally removed. Operational modules use Firebase only.';
    statusEl.style.color='var(--green)';
  }
  updateTokenStatus();
  if(btn){btn.textContent='Check Configuration';btn.disabled=false;}
}

// ── PUSH NOTIFICATIONS ──
const WH_FCM_CONFIG={
  apiKey:"AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU",
  authDomain:"window-hero-chat.firebaseapp.com",
  databaseURL:"https://window-hero-chat-default-rtdb.firebaseio.com",
  projectId:"window-hero-chat",
  storageBucket:"window-hero-chat.firebasestorage.app",
  messagingSenderId:"19462084873",
  appId:"1:19462084873:web:59ae09469c3451794d9e0e"
};
const WH_VAPID="BJxwtS3Aqz1-2rF_6Mtqy7UEu7naiN0hcZUv8QS24Ei-g-P7BQHLz7MXnnc8ZlWhPkLlrfoeP-FJAj6B7SDgjLI";
let whFcmToken=null;
let whFcmMessaging=null;

async function whInitPush(){
  if(!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    await navigator.serviceWorker.ready;
    const perm = await Notification.requestPermission();
    if(perm !== 'granted') return;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array('BJxwtS3Aqz1-2rF_6Mtqy7UEu7naiN0hcZUv8QS24Ei-g-P7BQHLz7MXnnc8ZlWhPkLlrfoeP-FJAj6B7SDgjLI')
    });
    function hhPushCurrentAppUser(){
      try {
        return (typeof hh50GetUser === 'function' ? hh50GetUser() : null) ||
          window.currentUser ||
          window.authUser ||
          (typeof authUser !== 'undefined' ? authUser : null) ||
          null;
      } catch(e) {
        return window.currentUser || window.authUser || null;
      }
    }

    function hhPushCurrentFirebaseUser(){
      try {
        if (!window.firebase || !firebase.auth) return null;
        try {
          var namedApp = firebase.app('heroHubAuth');
          if (namedApp) {
            var namedAuth = firebase.auth(namedApp);
            if (namedAuth && namedAuth.currentUser) return namedAuth.currentUser;
          }
        } catch(e1) {}
        try {
          var defaultAuth = firebase.auth();
          if (defaultAuth && defaultAuth.currentUser) return defaultAuth.currentUser;
        } catch(e2) {}
      } catch(e) {}
      return null;
    }

    const firebaseUser = hhPushCurrentFirebaseUser();
    const appUser = hhPushCurrentAppUser();
    const username = (appUser && (appUser.username || appUser.name)) ||
      localStorage.getItem('wh-chat-user') ||
      localStorage.getItem('username') ||
      sessionStorage.getItem('wh-chat-user') ||
      sessionStorage.getItem('username') ||
      null;
    const role = (appUser && appUser.role) ? appUser.role : null;
    const uid = firebaseUser && firebaseUser.uid ? firebaseUser.uid : (appUser && appUser.uid ? appUser.uid : null);
    const email = firebaseUser && firebaseUser.email ? firebaseUser.email : (appUser && appUser.email ? appUser.email : null);
    const userLabel = username || email || uid || 'unknown';
    const subId = btoa(sub.endpoint).slice(-20).replace(/[^a-zA-Z0-9]/g,'');
    await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/push-subscriptions/' + subId + '.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        endpoint: sub.endpoint,
        keys: { p256dh: btoa(String.fromCharCode(...new Uint8Array(sub.getKey('p256dh')))), auth: btoa(String.fromCharCode(...new Uint8Array(sub.getKey('auth')))) },
        uid: uid,
        username: username,
        email: email,
        role: role,
        user: userLabel,
        updated: Date.now()
      })
    });
    console.log('Push notifications enabled for', userLabel, uid || 'no uid');
  } catch(e) { console.log('Push init error:', e); }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for(let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }
}

async function whSendPushNotif(sender,text,channel){
  // Push handled by Netlify scheduled function - no client-side send needed
}

// Initialize push when page loads
window.addEventListener('load',function(){
  setTimeout(whInitPush,2000);
});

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


// Hero Hub v76 - Mobile bottom navigation badges.
// Uses values already loaded for dashboard cards; no additional Firebase reads.
function hh76SetDockBadge(id,value){
  var el=document.getElementById(id);
  if(!el)return;
  var n=Number(value)||0;
  if(n>0){
    el.textContent=n>99?'99+':String(n);
    el.style.display='inline-flex';
  }else{
    el.style.display='none';
  }
}
function hh76UpdateDockBadges(){
  try{
    var chat=0;
    var chatBadge=document.getElementById('home-chat-badge');
    if(chatBadge&&chatBadge.style.display!=='none')chat=parseInt(chatBadge.textContent,10)||0;
    var alerts=parseInt((document.getElementById('hh-mobile-alerts')||{}).textContent||'0',10)||0;
    var pto=parseInt((document.getElementById('hh-mobile-pto')||{}).textContent||'0',10)||0;
    var assets=parseInt((document.getElementById('hh-mobile-assets-out')||{}).textContent||'0',10)||0;
    var actions=parseInt((document.getElementById('home-action-count')||{}).textContent||'0',10)||0;
    var equipment=parseInt((document.getElementById('home-equipment-count')||{}).textContent||'0',10)||0;
    hh76SetDockBadge('dock-chat-badge',chat+alerts);
    hh76SetDockBadge('dock-operations-badge',pto+assets+equipment);
    hh76SetDockBadge('dock-admin-badge',actions);
  }catch(e){}
}

function hubUpdateChatBadge(){
  var badge=document.getElementById('home-chat-badge');
  if(!badge||!window.tcMessages)return;
  var total=0;
  var channels=window.TC_CHANNELS_REF||[];
  channels.forEach(function(ch){
    if(ch.isSettings)return;
    var msgs=(window.tcMessages||{})[ch.id]||[];
    var last=(window.tcLastSeen||{})[ch.id]||0;
    var user=window.tcUser||'';
    total+=msgs.filter(function(m){return m.ts>last&&m.sender!==user;}).length;
  });
  if(total>0){
    badge.textContent=total>99?'99+':total;
    badge.style.display='flex';
  } else {
    badge.style.display='none';
  }
  if(typeof hh76UpdateDockBadges==='function')hh76UpdateDockBadges();
}
setInterval(function(){hubUpdateChatBadge();if(typeof hh76UpdateDockBadges==='function')hh76UpdateDockBadges();},3000);

// ── INIT ──
tuCalc();
pCalc();
cCalc();
loadTokenInputs();

// Default today's date in date fields
const today=new Date().toISOString().split('T')[0];
['p-date','a-date-out','a-date-in','pw-start-date','pw-end-date'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=today;});

// ═══════════════════════════
// TEAM CHAT (Firebase)
// ═══════════════════════════
(function(){
const FB_API_KEY='AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU';
const FB_DB='https://window-hero-chat-default-rtdb.firebaseio.com';
const TC_NAMES=['Tim','Ryan','Sammy','Troy','James','Gus','Zach','Daniel','Max'];
const TC_CHANNELS=[{id:'general',label:'General',icon:'💬'},{id:'jobs',label:'Jobs',icon:'🪟'},{id:'scheduling',label:'Scheduling',icon:'📅'},{id:'sales',label:'Sales',icon:'💰'},{id:'touchup',label:'Touch Up',icon:'🔧'},{id:'supplies',label:'Supplies',icon:'📦'},{id:'settings',label:'Settings',icon:'⚙️',isSettings:true}];
const TC_EMOJIS=['👍','❤️','😂','🔥','✅','👀','💪','🙌'];
const TC_COLORS=['#1e4a8a','#2e6dbf','#5b9bd5','#3a7dc9','#0d3b72','#1a5296','#4889c8','#2563a8','#0e6a5e','#7a3b8a'];

let tcUser='',tcChannel='general',tcMessages={},tcLastSeen={},tcOnline=[],tcPickerMsgId=null;
let tcPollTimer=null,tcOnlineInterval=null;
// Expose for home badge
window.tcMessages=tcMessages;
window.tcLastSeen=tcLastSeen;
window.TC_CHANNELS_REF=TC_CHANNELS;

function tcColor(n){let h=0;for(var i=0;i<n.length;i++)h+=n.charCodeAt(i);return TC_COLORS[h%TC_COLORS.length];}
function tcTheme(n){
  var key=String(n||'').trim().toLowerCase();
  var map={
    tim:{border:'#60A5FA',bg:'rgba(96,165,250,.14)',avatar:'#2563EB'},
    ryan:{border:'#34D399',bg:'rgba(52,211,153,.14)',avatar:'#059669'},
    sammy:{border:'#C084FC',bg:'rgba(192,132,252,.14)',avatar:'#7E22CE'},
    james:{border:'#FB923C',bg:'rgba(251,146,60,.14)',avatar:'#EA580C'},
    troy:{border:'#F87171',bg:'rgba(248,113,113,.14)',avatar:'#DC2626'},
    robert:{border:'#22D3EE',bg:'rgba(34,211,238,.14)',avatar:'#0891B2'},
    gus:{border:'#A3E635',bg:'rgba(163,230,53,.14)',avatar:'#65A30D'},
    zach:{border:'#F472B6',bg:'rgba(244,114,182,.14)',avatar:'#DB2777'},
    max:{border:'#FBBF24',bg:'rgba(251,191,36,.14)',avatar:'#D97706'},
    team:{border:'#818CF8',bg:'rgba(129,140,248,.14)',avatar:'#4F46E5'}
  };
  return map[key]||map.team;
}
function tcInit2(n){return n.slice(0,2).toUpperCase();}
function tcFmtTime(ts){return new Date(ts).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
function tcFmtDate(ts){
  var d=new Date(ts),t=new Date(),y=new Date(t);
  y.setDate(t.getDate()-1);
  if(d.toDateString()===t.toDateString())return'Today';
  if(d.toDateString()===y.toDateString())return'Yesterday';
  return d.toLocaleDateString([],{month:'short',day:'numeric'});
}
function tcUrl(path){return FB_DB+'/'+path+'.json?auth='+FB_API_KEY;}

async function tcFetch(path){
  try{var r=await fetch(tcUrl(path));if(!r.ok)return null;var v=await r.json();return v;}catch(e){return null;}
}
async function tcPut(path,data){
  try{await fetch(tcUrl(path),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});}catch(e){}
}
async function tcDelete(path){
  try{await fetch(tcUrl(path),{method:'DELETE'});}catch(e){}
}

async function tcFetchChannel(chId){
  var val=await tcFetch('channels/'+chId+'/messages');
  var remoteMsgs=val?Object.values(val).sort(function(a,b){return a.ts-b.ts;}):[];
  // Merge: keep any local messages not yet in Firebase (optimistic sends)
  var local=tcMessages[chId]||[];
  var remoteIds=remoteMsgs.map(function(m){return m.id;});
  var localOnly=local.filter(function(m){return remoteIds.indexOf(m.id)<0;});
  var merged=remoteMsgs.concat(localOnly).sort(function(a,b){return a.ts-b.ts;});
  tcMessages[chId]=merged;
  window.tcMessages=tcMessages;
  if(chId===tcChannel){
    var last=tcLastSeen[chId]||0;
    remoteMsgs.filter(function(m){return m.ts>last&&m.sender!==tcUser&&m.text&&m.text.toLowerCase().indexOf('@'+tcUser.toLowerCase())>=0;})
      .forEach(function(m){tcShowNotif(m.sender+' mentioned you in #'+chId,chId);});
    tcRenderMessages();
  }
  tcRenderTabs();
}

async function tcFetchPresence(){
  var val=await tcFetch('presence');
  tcOnline=val?Object.values(val).filter(function(u){return u.lastSeen>Date.now()-20000;}):[]; 
  var el=document.getElementById('tc-online-count');
  if(el)el.textContent=tcOnline.length+(tcOnline.length===1?' Team Member Online':' Team Members Online');
}

async function tcSetPresence(){
  await tcPut('presence/'+encodeURIComponent(tcUser),{name:tcUser,lastSeen:Date.now()});
}

function tcStartPolling(){
  if(tcPollTimer)return;
  tcPollTimer=setInterval(async function(){
    for(var i=0;i<TC_CHANNELS.length;i++)await tcFetchChannel(TC_CHANNELS[i].id);
    await tcFetchPresence();
    await tcFetchTyping();
    hubUpdateChatBadge();
  },3000);
  tcOnlineInterval=setInterval(tcSetPresence,10000);
}

function tcStopPolling(){
  if(tcPollTimer){clearInterval(tcPollTimer);tcPollTimer=null;}
  if(tcOnlineInterval){clearInterval(tcOnlineInterval);tcOnlineInterval=null;}
  tcDelete('presence/'+encodeURIComponent(tcUser));
}

function tcShowNotif(text,chId){
  var tray=document.getElementById('tc-notif-tray');
  if(!tray)return;
  var div=document.createElement('div');
  div.className='tc-notif';
  div.style.cssText='background:#0d2545;border:1px solid rgba(251,191,36,.4);border-radius:10px;padding:10px 14px;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.5)';
  div.innerHTML='<div style="font-size:11px;color:#fbbf24;font-weight:700;margin-bottom:3px">🔔 Mention</div><div style="font-size:13px;color:#c8d8ea">'+text+'</div>';
  div.onclick=function(){window._tcSetCh(chId);div.remove();};
  tray.appendChild(div);
  setTimeout(function(){div.remove();},5000);
}

function tcRenderTabs(){
  var menu=document.getElementById('tc-ch-menu');
  var label=document.getElementById('tc-dropdown-label');
  var hdr=document.getElementById('tc-header-ch');
  var active=TC_CHANNELS.find(function(c){return c.id===tcChannel;})||TC_CHANNELS[0];
  if(label)label.textContent=active.icon+' '+active.label;
  if(hdr)hdr.textContent=active.icon+' '+active.label;
  if(!menu)return;
  menu.innerHTML='';
  TC_CHANNELS.forEach(function(ch){
    var msgs=tcMessages[ch.id]||[];
    var last=tcLastSeen[ch.id]||0;
    var unread=ch.isSettings?0:(ch.id===tcChannel?0:msgs.filter(function(m){return m.ts>last&&m.sender!==tcUser;}).length);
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
  tcChannel=id;
  if(id!=='settings')tcLastSeen[id]=Date.now();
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
      return'<span style="color:'+(isMe?'#fbbf24':'#7ab3e0')+';font-weight:600;background:'+(isMe?'rgba(251,191,36,.15)':'rgba(91,155,213,.15)')+';border-radius:4px;padding:0 4px">'+m+'</span>';
    });
}

function tcRenderMessages(){
  var msgs=tcMessages[tcChannel]||[];
  var box=document.getElementById('tc-messages');
  if(!box)return;
  // Theme-aware values so chat renders correctly in light mode without
  // fighting the large dark CSS layer. In light mode, bubbles get readable
  // colors and the heavy dark shadows are softened.
  var __tcLight = (document.documentElement.getAttribute('data-theme')||'light')==='light';
  var __tcMeBg = __tcLight ? 'linear-gradient(135deg,#6b8ff5 0%,#5b9bd5 100%)' : null;
  var __tcMeText = '#ffffff';
  var __tcOtherBg = __tcLight ? '#ffffff' : null;
  var __tcOtherText = __tcLight ? 'var(--text-primary)' : '#f4f5f8';
  var __tcShadow = __tcLight ? '0 1px 2px rgba(11,28,53,.08),0 4px 14px rgba(11,28,53,.06)' : '0 0 0 1px rgba(255,255,255,.025),0 10px 28px rgba(0,0,0,.22)';
  var __tcBorder = __tcLight ? 'rgba(11,28,53,.10)' : null;
  var __tcTime = __tcLight ? 'var(--text-secondary)' : 'var(--text2)';
  // Make sure box is visible
  if(box.style.display==='none')box.style.display='block';

  // Permanent scroll fix:
  // Polling fetches every few seconds. If messages have not changed, do not rebuild the DOM.
  // Theme is included so a light/dark switch always forces a fresh render
  // (otherwise stale dark-themed message DOM can persist after switching).
  var renderSig=(__tcLight?'L|':'D|')+msgs.map(function(m){
    var reactionSig='';
    if(m.reactions){
      reactionSig=Object.keys(m.reactions).sort().map(function(k){return k+':' + ((m.reactions[k]||[]).length);}).join(',');
    }
    return [m.id,m.ts,m.sender,m.text,reactionSig].join('|');
  }).join('~');
  if(box.dataset.tcRenderSig===renderSig){
    return;
  }

  var distanceFromBottom=box.scrollHeight-box.scrollTop;
  var atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;
  if(!msgs.length){
    box.dataset.tcRenderSig=renderSig;
    box.innerHTML='<div class="tc-empty-state"><div class="tc-empty-icon">💬</div><div class="tc-empty-title">Welcome to Team Chat</div><div class="tc-empty-copy">Start the conversation with your team.</div></div>';
    return;
  }
  var html='';
  var prevDate='',prevSender='',prevTs=0;
  msgs.forEach(function(m){
    var d=tcFmtDate(m.ts);
    if(d!==prevDate){
      html+='<div class="tc-date-separator"><span>'+d+'</span></div>';
      prevDate=d;
    }
    var isMe=m.sender===tcUser;
    var same=prevSender===m.sender&&(m.ts-prevTs)<300000&&d===tcFmtDate(prevTs);
    var mentioned=m.text&&m.text.toLowerCase().indexOf('@'+tcUser.toLowerCase())>=0;
    var reactions=m.reactions||{};
    var rkeys=Object.keys(reactions).filter(function(k){return (reactions[k]||[]).length>0;});
    if(isMe){
      html+='<div style="display:flex;flex-direction:column;align-items:flex-end;margin-top:'+(same?3:14)+'px;padding:0 8px 0 40px;background:transparent">';
      var th=tcTheme(m.sender);
      if(!same)html+='<span style="font-size:11px;color:'+(__tcLight?'var(--text-primary)':th.border)+';font-weight:600;margin-bottom:3px;background:transparent">'+m.sender+'</span>';
      html+='<div style="position:relative;display:inline-block;max-width:100%;background:transparent">';
      html+='<div class="tc-bubble" data-sender="'+m.sender+'" style="background:'+(__tcMeBg||th.bg)+';border:1.5px solid '+(mentioned?'rgba(251,191,36,.75)':(__tcBorder||th.border))+';border-radius:18px 18px 4px 18px;padding:10px 14px;font-size:15px;color:'+__tcMeText+';word-break:normal;overflow-wrap:break-word;white-space:pre-wrap;box-shadow:'+__tcShadow+';">'
        +tcMentionHtml(m.text||'')+'</div>';
      if(rkeys.length){
        html+='<div style="position:absolute;bottom:-14px;left:4px;display:flex;gap:3px;z-index:2">';
        rkeys.forEach(function(em){
          var users=reactions[em]||[];
          var iHave=users.indexOf(tcUser)>=0;
          html+='<span class="tc-react-chip'+(iHave?' mine':'')+'" data-msgid="'+m.id+'" data-em="'+em+'" style="font-size:12px;padding:2px 6px">'+em+' <span style="font-size:10px;color:var(--text2);font-weight:600">'+users.length+'</span></span>';
        });
        html+='</div>';
      }
      html+='</div>';
      html+='<div style="display:flex;align-items:center;gap:6px;margin-top:'+(rkeys.length?18:5)+'px;background:transparent">';
      html+='<span class="tc-react-add" data-msgid="'+m.id+'" style="width:20px;height:20px;font-size:12px;line-height:20px;text-align:center">+</span>';
      html+='<span style="font-size:10px;color:'+__tcTime+'">'+tcFmtTime(m.ts)+'</span>';
      html+='</div>';
      html+='</div>';
    } else {
      html+='<div style="display:flex;align-items:flex-start;gap:8px;margin-top:'+(same?3:14)+'px;padding:0 40px 0 4px;background:transparent">';
      var th=tcTheme(m.sender);
      html+='<div class="tc-avatar" data-sender="'+m.sender+'" style="width:32px;height:32px;font-size:11px;background:'+(same?'transparent':th.avatar)+';border:2px solid '+(same?'transparent':th.border)+';box-shadow:'+(same?'none':'0 0 0 4px '+(__tcLight?'rgba(11,28,53,.04)':th.bg))+';flex-shrink:0;margin-top:2px">'+(same?'':tcInit2(m.sender))+'</div>';
      html+='<div style="flex:1;min-width:0;background:transparent">';
      if(!same)html+='<span style="font-size:11px;color:'+(__tcLight?'var(--text-primary)':th.border)+';font-weight:600;display:block;margin-bottom:3px;background:transparent">'+m.sender+'</span>';
      html+='<div style="position:relative;display:inline-block;max-width:100%;background:transparent">';
      html+='<div class="tc-bubble" data-sender="'+m.sender+'" style="background:'+(mentioned?'rgba(251,191,36,.12)':(__tcOtherBg||th.bg))+';border:1.5px solid '+(mentioned?'rgba(251,191,36,.75)':(__tcBorder||th.border))+';border-radius:18px 18px 18px 4px;padding:10px 14px;font-size:15px;color:'+__tcOtherText+';box-shadow:'+__tcShadow+';word-break:normal;overflow-wrap:break-word;white-space:pre-wrap">'
        +tcMentionHtml(m.text||'')+'</div>';
      if(rkeys.length){
        html+='<div style="position:absolute;bottom:-14px;right:4px;display:flex;gap:3px;z-index:2">';
        rkeys.forEach(function(em){
          var users=reactions[em]||[];
          var iHave=users.indexOf(tcUser)>=0;
          html+='<span class="tc-react-chip'+(iHave?' mine':'')+'" data-msgid="'+m.id+'" data-em="'+em+'" style="font-size:12px;padding:2px 6px">'+em+' <span style="font-size:10px;color:var(--text2);font-weight:600">'+users.length+'</span></span>';
        });
        html+='</div>';
      }
      html+='</div>';
      html+='<div style="display:flex;align-items:center;gap:6px;margin-top:'+(rkeys.length?18:5)+'px;background:transparent">';
      html+='<span class="tc-react-add" data-msgid="'+m.id+'" style="width:20px;height:20px;font-size:12px;line-height:20px;text-align:center">+</span>';
      html+='<span style="font-size:10px;color:'+__tcTime+'">'+tcFmtTime(m.ts)+'</span>';
      html+='</div>';
      html+='</div></div>';
    }
    prevSender=m.sender;prevTs=m.ts;
  });
  box.innerHTML=html;
  box.querySelectorAll('.tc-react-chip').forEach(function(el){
    el.onclick=function(e){e.stopPropagation();window._tcReact(el.dataset.msgid,el.dataset.em);};
  });
  box.querySelectorAll('.tc-react-add').forEach(function(el){
    el.onclick=function(e){e.stopPropagation();window._tcOpenReactPicker(el.dataset.msgid,el);};
  });
  box.dataset.tcRenderSig=renderSig;

  // Preserve user's scroll position during polling refreshes.
  // Only snap to bottom when the user was already near the bottom.
  requestAnimationFrame(function(){
    if(atBottom){
      box.scrollTop=box.scrollHeight;
    }else{
      box.scrollTop=Math.max(0,box.scrollHeight-distanceFromBottom);
    }
  });
}

window._tcPickerToggle=function(msgId,btn){
  var picker=document.getElementById('tc-emoji-picker');
  if(tcPickerMsgId===msgId){picker.style.display='none';tcPickerMsgId=null;return;}
  tcPickerMsgId=msgId;
  picker.innerHTML='';
  TC_EMOJIS.forEach(function(e){
    var sp=document.createElement('span');
    sp.className='tc-emoji-opt';
    sp.textContent=e;
    sp.onclick=function(){window._tcReact(msgId,e);};
    picker.appendChild(sp);
  });
  picker.style.display='flex';
  var r=btn.getBoundingClientRect();
  picker.style.top=Math.max(10,(r.top-54))+'px';
  picker.style.left=Math.min(Math.max(10,r.left-80),window.innerWidth-230)+'px';
};
document.addEventListener('click',function(e){
  if(!e.target.closest('#tc-emoji-picker')&&!e.target.classList.contains('tc-pick-btn')){
    var p=document.getElementById('tc-emoji-picker');
    if(p)p.style.display='none';
    tcPickerMsgId=null;
  }
});

var TC_REACT_EMOJIS=['👍','👎','❤️','😂','🔥','✅','😮','🙌','💪','👀','😢','🎉'];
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
  if(tcReactPickerMsgId&&!e.target.closest('#tc-react-picker')&&!e.target.classList.contains('tc-react-add')){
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
  // Save to Firebase in background
  var current=await tcFetch('channels/'+tcChannel+'/messages/'+msgId+'/reactions/'+encodeURIComponent(emoji));
  var fbUsers=current||[];
  var updated=fbUsers.indexOf(tcUser)>=0?fbUsers.filter(function(u){return u!==tcUser;}):[...fbUsers,tcUser];
  tcPut('channels/'+tcChannel+'/messages/'+msgId+'/reactions/'+encodeURIComponent(emoji),updated);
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
var tcTypingTimer=null;
var tcTypingUsers={};

async function tcSetTyping(isTyping){
  if(!tcUser)return;
  try{
    if(isTyping){
      await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/typing/'+tcChannel+'/'+encodeURIComponent(tcUser)+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:tcUser,ts:Date.now()})
      });
    } else {
      await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/typing/'+tcChannel+'/'+encodeURIComponent(tcUser)+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',{method:'DELETE'});
    }
  }catch(e){}
}

async function tcFetchTyping(){
  try{
    var r=await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/typing/'+tcChannel+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var val=await r.json();
    var cutoff=Date.now()-5000;
    var typers=val?Object.values(val).filter(function(u){return u.ts>cutoff&&u.name!==tcUser;}).map(function(u){return u.name;}):[];
    var bar=document.getElementById('tc-typing-bar');
    var txt=document.getElementById('tc-typing-text');
    if(typers.length&&bar&&txt){
      txt.textContent=typers.join(', ')+(typers.length===1?' is':' are')+' typing';
      bar.style.display='block';
    } else if(bar){
      bar.style.display='none';
    }
  }catch(e){}
}

window.tcSend=async function(){
  var inp=document.getElementById('tc-input');
  var text=(inp.value||'').trim();
  if(!text||!tcUser)return;
  tcSetTyping(false);
  inp.value='';inp.style.height='auto';
  var mb=document.getElementById('tc-mention-box');
  if(mb)mb.style.display='none';
  var btn=document.getElementById('tc-send-btn');
  if(btn){btn.style.background='var(--border)';btn.querySelectorAll('path').forEach(function(p){p.setAttribute('stroke','var(--grey)');});}
  var msgId=Date.now()+'-'+Math.random().toString(36).slice(2);
  var msg={id:msgId,sender:tcUser,text:text,ts:Date.now(),reactions:{}};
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
  // Save to Firebase and trigger push notifications
  tcPut('channels/'+tcChannel+'/messages/'+msgId,msg);
  whSendPushNotif(tcUser,text,tcChannel);
};

window.tcKeyDown=function(e){
  var mb=document.getElementById('tc-mention-box');
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();tcSend();return;}
  if(e.key==='Tab'&&mb&&mb.style.display!=='none'){e.preventDefault();var first=mb.querySelector('.tc-mention-item');if(first)first.click();}
};

window.tcInputChange=function(el){
  el.style.height='auto';
  el.style.height=Math.min(el.scrollHeight,120)+'px';
  var btn=document.getElementById('tc-send-btn');
  var hasTxt=el.value.trim().length>0;
  if(btn){
    btn.style.background=hasTxt?'var(--navy)':'var(--border)';
    btn.querySelectorAll('path').forEach(function(p){p.setAttribute('stroke',hasTxt?'#fff':'var(--grey)');});
  }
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
        d.innerHTML='<div class="tc-avatar" style="width:28px;height:28px;font-size:10px;background:'+tcColor(n)+'">'+tcInit2(n)+'</div>'
          +'<span style="font-size:14px;font-weight:500;color:var(--text)">@'+n+'</span>';
        d.onclick=function(){window._tcInsertMention(n);};
        mb.appendChild(d);
      });
      return;
    }
  }
  if(mb)mb.style.display='none';
  // Typing indicator
  if(tcUser){
    tcSetTyping(true);
    clearTimeout(tcTypingTimer);
    tcTypingTimer=setTimeout(function(){tcSetTyping(false);},3000);
  }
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
      d.innerHTML='<span style="font-size:18px">'+ch.icon+'</span><span style="font-size:14px;color:var(--text);font-weight:500">#'+ch.label+'</span>';
      cl.appendChild(d);
    });
  }
}

window.tcChangeName=function(){
  try{localStorage.removeItem('wh-chat-user');}catch(e){}
  tcUser='';
  tcChannel='general';
  tcStopPolling();
  // hide settings panel, show messages+input
  var sp=document.getElementById('tc-settings-panel');
  if(sp)sp.style.display='none';
  var msgs=document.getElementById('tc-messages');
  if(msgs)msgs.style.display='block';
  var inp=document.getElementById('tc-inputbar');
  if(inp){inp.style.display='-webkit-box';inp.style.display='-webkit-flex';inp.style.display='flex';}
  var login=document.getElementById('tc-login');
  if(login)login.style.display='flex';
  var btn=document.getElementById('tc-join-btn');
  if(btn){btn.textContent='Join Chat';btn.disabled=false;}
  tcBuildLogin();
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
    el.style.background='var(--off)';
    el.style.borderColor='var(--border2)';
    el.style.color='var(--text2)';
  });
  var el=document.getElementById('tc-chip-'+n);
  if(el){el.style.background='var(--navy)';el.style.borderColor='var(--navy)';el.style.color='#fff';}
  var ci=document.getElementById('tc-custom-input');
  if(ci)ci.style.display=n==='__custom__'?'block':'none';
  window._tcSelectedChip=n;
};
window._tcSelectedChip='';

window.tcJoin=async function(){
  var sel=window._tcSelectedChip;
  var name=sel==='__custom__'?(document.getElementById('tc-custom-input')||{value:''}).value.trim():sel;
  if(!name)return;
  var btn=document.getElementById('tc-join-btn');
  if(btn){btn.textContent='Connecting...';btn.disabled=true;}
  tcUser=name;
  try{localStorage.setItem('wh-chat-user',name);}catch(e){}
  TC_CHANNELS.forEach(function(ch){tcLastSeen[ch.id]=Date.now();tcMessages[ch.id]=[];});
  await tcSetPresence();
  tcStartPolling();
  for(var i=0;i<TC_CHANNELS.length;i++)await tcFetchChannel(TC_CHANNELS[i].id);
  await tcFetchPresence();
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
    if(!tcUser){
      var saved='';try{saved=localStorage.getItem('wh-chat-user')||'';}catch(e){}
      if(saved){window._tcSelectedChip=saved;tcJoin();}
      else tcBuildLogin();
    } else {tcRenderTabs();tcRenderMessages();}
  } else {
    tcStopPolling();
  }
};
var _origGoHome=goHome;
window.goHome=function(){
  _origGoHome();
  tcStopPolling();
};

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
  return '<div class="'+cls+'">🔧 '+parts.join(' · ')+'</div>';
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
  el.innerHTML=list.length?list.map(function(i){return '<div class="admin-mini-row '+(new Date(i.nextService+'T23:59:59').getTime()<Date.now()?'maintenance-overdue':'maintenance-due')+'"><strong>'+assetHtml(i.tag)+' · '+assetHtml(i.asset||'Asset')+'</strong><span>Next service: '+assetHtml(i.nextService||'Not set')+(i.hours?' · '+assetHtml(i.hours):'')+'</span></div>';}).join(''):'<div class="empty-state" style="padding:16px">No service due in the next 14 days.</div>';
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
  return {count:items.length,meta:items.length?items.slice(0,2).map(function(i){return i.label;}).join(' · '):'No milestones this week'};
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
  var sum=(document.getElementById('ow-summary')||{}).textContent||'Weather Snapshot';
  hh23DashSet('hh-v23-weather-title',sum.length>32?sum.slice(0,32)+'…':sum);
}

function hh36WeatherIcon(code){
  code=Number(code);
  if(code===0)return '☀';
  if(code===1||code===2)return '🌤';
  if(code===3||code===45||code===48)return '☁';
  if((code>=51&&code<=67)||(code>=80&&code<=82))return '🌧';
  if(code>=71&&code<=77)return '❄';
  if(code>=95)return '⛈';
  return '☁';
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
  if(!label||/^current location$/i.test(label)||/^current weather location$/i.test(label))return 'Locating city…';
  return label.replace(/,\s*United States$/i,'').replace(/,\s*USA$/i,'');
}
function hh36RenderForecast(payload){
  var card=document.getElementById('hh-v36-weather-forecast-card');
  if(!card||!payload)return;
  var c=payload.current||{}, daily=payload.daily||{}, hourly=payload.hourly||{};
  var code=(c.weather_code!=null?c.weather_code:c.weathercode);
  var temp=Math.round(Number(c.temperature_2m));
  var forecastLoc=hh36ForecastCityLabel(payload.locationLabel||'Durham, NC');
  hh23DashSet('hh-v36-forecast-location', forecastLoc);
  hh23DashSet('hh-v36-forecast-source','Source: Open-Meteo live forecast. Uses the same location settings as Operations Weather: '+forecastLoc+'.');
  hh23DashSet('hh-v36-forecast-temp', isFinite(temp)?temp+'°':'—°');
  hh23DashSet('hh-v36-forecast-icon', hh36WeatherIcon(code));
  hh23DashSet('hh-v36-forecast-condition', typeof wh541WeatherCode==='function'?wh541WeatherCode(code):'Live Forecast');
  var hi=daily.temperature_2m_max&&daily.temperature_2m_max.length?Math.round(Number(daily.temperature_2m_max[0])):NaN;
  var lo=daily.temperature_2m_min&&daily.temperature_2m_min.length?Math.round(Number(daily.temperature_2m_min[0])):NaN;
  hh23DashSet('hh-v36-forecast-range','H:'+(isFinite(hi)?hi:'—')+'° L:'+(isFinite(lo)?lo:'—')+'°');
  var hours=hourly.time||[], htemps=hourly.temperature_2m||[], hcodes=hourly.weather_code||[];
  var now=Date.now(), picks=[];
  for(var i=0;i<hours.length;i++){
    var t=new Date(hours[i]).getTime();
    if(!isNaN(t)&&t>=now&&picks.length<5){picks.push(i);}
  }
  var hourlyEl=document.getElementById('hh-v36-hourly-forecast');
  if(hourlyEl){
    hourlyEl.innerHTML=(picks.length?picks:[0,1,2,3,4]).map(function(i){
      var tv=Math.round(Number(htemps[i]));
      return '<div><b>'+hh23DashHtml(hh36HourLabel(hours[i]))+'</b><span>'+hh23DashHtml(hh36WeatherIcon(hcodes[i]||code))+'</span><strong>'+(isFinite(tv)?tv:'—')+'°</strong></div>';
    }).join('');
  }
  var days=daily.time||[], mins=daily.temperature_2m_min||[], maxs=daily.temperature_2m_max||[], dcodes=daily.weather_code||[];
  var dailyEl=document.getElementById('hh-v36-daily-forecast');
  if(dailyEl){
    dailyEl.innerHTML=(days.length?days.slice(0,5):[0,1,2,3,4]).map(function(day,idx){
      var mn=Math.round(Number(mins[idx])), mx=Math.round(Number(maxs[idx]));
      var dayCode=dcodes[idx]||code;
      var condition=(typeof wh541WeatherCode==='function'?wh541WeatherCode(dayCode):'Forecast');
      return '<div class="hh-v38-day-card"><div class="hh-v38-day-main"><b>'+hh23DashHtml(hh36DayName(day,idx))+'</b><span>'+hh23DashHtml(hh36WeatherIcon(dayCode))+'</span><small>'+hh23DashHtml(condition)+'</small></div><div class="hh-v38-day-temps"><em>Low '+(isFinite(mn)?mn:'—')+'°</em><strong>High '+(isFinite(mx)?mx:'—')+'°</strong></div></div>';
    }).join('');
  }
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
  if(urgent>0)attention.push(hh23DashItem('Urgent Announcement',urgent+' urgent announcement'+(urgent===1?'':'s')+' active','danger'));
  if(needsRepair>0)attention.push(hh23DashItem('Assets Need Repair',needsRepair+' asset'+(needsRepair===1?'':'s')+' marked needs repair','warn'));
  if(inspectionNeedsReview>0)attention.push(hh23DashItem('Inspection Needs Review',inspectionNeedsReview+' inspection'+(inspectionNeedsReview===1?'':'s')+' flagged','warn'));
  if(pendingPto>0&&isAdmin)attention.push(hh23DashItem('PTO Request Pending',pendingPto+' request'+(pendingPto===1?'':'s')+' waiting','warn'));
  var at=document.getElementById('hh-v23-attention-list');if(at)at.innerHTML=attention.length?attention.join(''):hh23DashItem('All Clear','No pending dashboard actions','good');
  var mine=inv.filter(function(i){return norm(i.employee)===norm(name)&&i.status==='Checked Out';});
  var ma=document.getElementById('hh-v23-my-assets');if(ma)ma.innerHTML=mine.length?mine.slice(0,4).map(function(i){return hh23DashItem(i.tag||i.asset||'Assigned Asset',(i.asset||'Tool')+(i.lastDate?' · '+i.lastDate:''),'');}).join(''):hh23DashItem('No assigned assets','Nothing is currently checked out to you','good');
  var hero=[];
  try{var ms=hh572MilestoneSummary(); if(ms.count>0)hero.push(hh23DashItem('Milestones this week',ms.meta,'good'));}catch(e){}
  try{(window.annItems||[]).slice(0,2).forEach(function(a){hero.push(hh23DashItem(a.priority==='urgent'?'Urgent announcement':'Announcement',a.title||'Company update',a.priority==='urgent'?'danger':''));});}catch(e){}
  try{assetEntriesNewest().filter(function(e){return e.type==='Recognition'||e.type==='Hero Shout Out';}).slice(0,2).forEach(function(e){hero.push(hh23DashItem('Hero recognition',(e.employee||e.createdBy||'Team')+' · '+(e.notes||e.status||'Great work'),'good'));});}catch(e){}
  var hf=document.getElementById('hh-v23-hero-feed');if(hf)hf.innerHTML=hero.length?hero.join(''):hh23DashItem('No recent activity','Announcements, recognition, and milestones will appear here','');
  var certs=hh23DashProfileCerts();
  var certCount=certs.filter(function(c){return c.days<=60;}).length;
  hh23DashSet('hh-v23-kpi-pto',pendingPto);hh23DashSet('hh-v23-kpi-assets',needsRepair+inspectionNeedsReview);hh23DashSet('hh-v23-kpi-certs',certCount);
  ['hh-v23-manager-kpis','hh-v23-cert-alerts'].forEach(function(id){var el=document.getElementById(id);if(el)el.style.display=isAdmin?'block':'none';});
  var cl=document.getElementById('hh-v23-cert-list');if(cl)cl.innerHTML=certs.length?certs.slice(0,5).map(function(c){return hh23DashItem(c.title,c.name+' · '+(c.days<0?Math.abs(c.days)+' days overdue':c.days+' days left')+' · '+c.date,c.days<0?'danger':'warn');}).join(''):hh23DashItem('No certification alerts','No expiring certifications found in employee profiles','good');
  hh23UpdateWeatherSnapshot();
}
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

    var inv=(typeof assetBuildInventory==='function')?assetBuildInventory():[];
    var mine=inv.filter(function(i){return norm(i.employee)===norm(name)&&i.status==='Checked Out';}).length;
    var checkedOut=inv.filter(function(i){return i.status==='Checked Out';}).length;
    var needsRepair=inv.filter(function(i){return i.status==='Needs Repair';}).length;

    var ann=(window.annItems||[]).filter(function(a){return !a.expiresTs||a.expiresTs>now;});
    var urgent=ann.filter(function(a){return a.priority==='urgent';}).length;
    var key=(typeof annUserKey==='function')?annUserKey(name):norm(name).replace(/[^a-z0-9]/g,'_');
    var ack=ann.filter(function(a){return a.requireAck&&(!a.acks||!a.acks[key]);}).length;
    var unread=ann.filter(function(a){return a.ts>((parseInt(localStorage.getItem('wh-ann-last')||'0'))||0);}).length;

    var tos={};
    try{tos=(window.whTimeOffStats&&await window.whTimeOffStats())||{};}catch(e){}
    var pendingPto=tos.pending||0;

    var inspections=[];
    try{
      var d=await hh51FetchJsonCached('inspections',assetDbBase()+'/truck-inspections.json',30000)||{};
      inspections=Object.values(d);
    }catch(e){}

    var todaysInspections=inspections.filter(function(x){return x.date===todayKey;});
    var inspectionNeedsReview=inspections.filter(function(x){return x.status==='Needs Review';}).length;

    setText('ed-urgent-ann',urgent);
    setText('ed-ack-needed',ack);
    setText('ed-my-tools',mine);
    setText('ed-timeoff',pendingPto);

    setText('ed-admin-checked',checkedOut);
    setText('ed-admin-repair',needsRepair);
    setText('ed-admin-pto',pendingPto);
    setText('ed-admin-inspections',todaysInspections.length);

    // Hero Hub v74 mobile operations snapshot. Uses existing dashboard values only; no new Firebase reads.
    try{
      var hhMobileAlerts=(Number(urgent)||0)+(Number(ack)||0);
      setText('hh-mobile-assets-out',checkedOut);
      setText('hh-mobile-pto',pendingPto);
      setText('hh-mobile-alerts',hhMobileAlerts);
      if(typeof hh76UpdateDockBadges==='function')hh76UpdateDockBadges();
    }catch(e){}
    var adminCard=document.getElementById('admin-summary-card');
    var dashUser = userForDash || (typeof hhStableCurrentUser==='function' ? hhStableCurrentUser() : null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
    if(adminCard)adminCard.style.display=(dashUser&&String(dashUser.role||'').toLowerCase()==='admin')?'block':'none';

    var mcc=document.getElementById('manager-command-center');
    var isAdmin=!!(dashUser&&String(dashUser.role||'').toLowerCase()==='admin');
    if(mcc)mcc.style.display=isAdmin?'block':'none';
    if(isAdmin){
      var totalTeam=(window.TEAM_MEMBERS&&Array.isArray(window.TEAM_MEMBERS)?window.TEAM_MEMBERS.length:0);
      var offToday=(tos&&typeof tos.offToday==='number')?tos.offToday:pendingPto;
      var working=Math.max(0,totalTeam-offToday);
      setText('mcc-staffing-coverage', totalTeam ? (working + ' / ' + totalTeam) : (working || '—'));
      try{setText('hh-mobile-working', totalTeam ? (working + '/' + totalTeam) : (working || '—'));}catch(e){}
      setText('mcc-unread-msgs', unread+ack);
      var jobsAtRisk=(needsRepair>0?1:0)+(inspectionNeedsReview>0?1:0)+((window.hhLastOpsRiskScore||0)>=70?1:0);
      setText('mcc-jobs-at-risk', jobsAtRisk);
      if(window.hh54RenderManagerCommandCenter)window.hh54RenderManagerCommandCenter();
      if(window.hh541LoadOperationsWeather)window.hh541LoadOperationsWeather(false);
    } else {
      try{setText('hh-mobile-working','—');}catch(e){}
    }

    var actions=[];
    if(ack>0)actions.push(item('Acknowledgments',ack+' announcement'+(ack===1?'':'s')+' pending','danger'));
    if(urgent>0)actions.push(item('Urgent Announcement',urgent+' urgent announcement'+(urgent===1?'':'s')+' active','danger'));
    if(needsRepair>0)actions.push(item('Assets Need Repair',needsRepair+' asset'+(needsRepair===1?'':'s')+' marked needs repair','warn'));
    if(inspectionNeedsReview>0)actions.push(item('Inspection Needs Review',inspectionNeedsReview+' inspection'+(inspectionNeedsReview===1?'':'s')+' flagged','warn'));
    if(pendingPto>0&&isAdmin)actions.push(item('PTO Request Pending',pendingPto+' request'+(pendingPto===1?'':'s')+' waiting','warn'));
    var ar=document.getElementById('action-required');
    if(ar)ar.innerHTML=actions.length?actions.join(''):'No pending actions';
    setText('hh-v34-action-count',actions.length);
    setText('hh-v34-action-meta',actions.length?actions.map(function(html){var m=String(html).match(/<strong>(.*?)<\/strong>/);return m?m[1]:'';}).filter(Boolean).slice(0,2).join(' · '):'No pending actions');

    var managerActionCount=actions.length;
    setText('home-action-count',managerActionCount);
    setText('home-action-meta',managerActionCount>0?actions.map(function(html){var m=String(html).match(/<strong>(.*?)<\/strong>/);return m?m[1]:'';}).filter(Boolean).slice(0,2).join(' · '):'No manager actions');
    setText('home-equipment-count',needsRepair);
    setText('home-equipment-meta',needsRepair>0?(needsRepair+' asset'+(needsRepair===1?'':'s')+' marked needs repair'):'No equipment issues');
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
    if(ma)ma.innerHTML=soon.length?soon.slice(0,5).map(function(x){return item((x.overdue?'Overdue: ':'Due Soon: ')+x.tag,(x.asset?x.asset+' · ':'')+'Next service '+x.next,x.overdue?'danger':'warn');}).join(''):'🟢 No maintenance due';
    setText('hh-v34-maint-count',soon.length);
    setText('hh-v34-maint-meta',soon.length?soon.slice(0,2).map(function(x){return (x.overdue?'Overdue: ':'Due Soon: ')+(x.tag||'Asset');}).join(' · '):'No maintenance due');

    // Daily completion: show today's truck inspections.
    var dc=document.getElementById('daily-completion');
    if(dc)dc.innerHTML=todaysInspections.length?todaysInspections.slice(0,6).map(function(x){return item(x.employee||'Employee', (x.truck||'Truck')+' · '+(x.status||'Complete'), x.status==='Needs Review'?'warn':'');}).join(''):'No inspections submitted today';

    // Recent activity: combine announcement, asset, and inspection activity.
    var recent=[];
    ann.slice(0,5).forEach(function(a){recent.push({ts:a.ts||0,title:'Announcement posted',meta:(a.title||'Untitled')+' · '+(a.author||'')});});
    try{
      var ad=await hh51FetchJsonCached('assetLog',assetDbBase()+'/asset-log.json',30000)||{};
      Object.values(ad).slice(-20).forEach(function(x){recent.push({ts:x.ts||0,title:(x.type||'Asset Update'),meta:(x.tag||x.asset||'Asset')+(x.employee?' · '+x.employee:'')});});
    }catch(e){}
    inspections.slice(0,10).forEach(function(x){recent.push({ts:x.ts||0,title:'Truck Inspection',meta:(x.truck||'Truck')+' · '+(x.employee||'')});});
    recent.sort(function(a,b){return (b.ts||0)-(a.ts||0);});
    var ra=document.getElementById('recent-activity');
    if(ra)ra.innerHTML=recent.length?recent.slice(0,6).map(function(x){return item(x.title,(x.meta||'')+(x.ts?' · '+whTimeAgo(x.ts):''),'');}).join(''):'No recent activity yet';

    // Section-level badge counts.
    showBadge('home-comm-badge',unread+ack);
    showBadge('home-ops-badge',needsRepair+inspectionNeedsReview);
    showBadge('home-tools-badge',0);
    showBadge('home-admin-badge',isAdmin?(pendingPto+needsRepair+inspectionNeedsReview):0);
    if(typeof hh23RenderDashboardOps==='function')hh23RenderDashboardOps({name:name,inventory:inv,pendingPto:pendingPto,needsRepair:needsRepair,inspectionNeedsReview:inspectionNeedsReview,ack:ack,urgent:urgent,isAdmin:isAdmin});
  }catch(e){
    console.warn('Dashboard load failed',e);
  }
}
setInterval(employeeDashboardLoad,60000);
document.addEventListener('DOMContentLoaded',function(){setTimeout(employeeDashboardLoad,750);setTimeout(employeeDashboardLoad,1800);setTimeout(employeeDashboardLoad,3500);});


// Truck Inspection Module
function truckUrl(path){return assetDbBase()+'/'+path+'.json';}
function truckSetStatus(txt,state){var el=document.getElementById('truck-sync-status');if(!el)return;var color=state==='error'?'var(--red)':state==='saving'?'var(--amber)':'var(--green)';el.innerHTML='<span class="hub-status-dot" style="background:'+color+';box-shadow:0 0 6px '+color+'"></span><span>'+assetHtml(txt)+'</span>';}
function truckInit(){
  var emp=document.getElementById('ti-employee'); if(emp&&!emp.value)emp.value=assetCurrentUserName();
  var d=document.getElementById('ti-date'); if(d&&!d.value)d.value=assetToday();
  truckLoadInspections();
}
async function truckSubmitInspection(){
  var employee=(document.getElementById('ti-employee').value||'').trim();
  var truck=(document.getElementById('ti-truck').value||'').trim();
  var date=document.getElementById('ti-date').value||assetToday();
  var odo=(document.getElementById('ti-odo').value||'').trim();
  var notes=(document.getElementById('ti-notes').value||'').trim();
  var checks=Array.from(document.querySelectorAll('.ti-check')).filter(function(c){return c.checked;}).map(function(c){return c.value;});
  if(!employee||!truck){alert('Please enter employee and truck.');return;}
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  var payload={id:id,employee:employee,truck:truck,date:date,odometer:odo,checks:checks,notes:notes,status:notes?'Needs Review':'Complete',ts:Date.now(),createdBy:assetCurrentUserName()};
  truckSetStatus('Saving inspection...','saving');
  try{await fetch(truckUrl('truck-inspections/'+id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});document.querySelectorAll('.ti-check').forEach(function(c){c.checked=false;});document.getElementById('ti-notes').value='';document.getElementById('ti-odo').value='';pwShowToast('✓ Inspection submitted','green');truckSetStatus('Inspection saved','ok');truckLoadInspections();}
  catch(e){truckSetStatus('Inspection save failed','error');alert('Could not save inspection: '+e.message);}
}
async function truckLoadInspections(){
  var el=document.getElementById('truck-inspection-list'); if(!el)return; el.innerHTML='Loading…';
  try{var r=await fetch(truckUrl('truck-inspections'));var data=await r.json()||{};var rows=Object.values(data).sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,20);el.innerHTML=rows.length?rows.map(function(x){return '<div class="admin-mini-row"><strong>'+assetHtml(x.truck)+' · '+assetHtml(x.date)+'</strong><span>'+assetHtml(x.employee||'')+' · '+(x.checks||[]).length+'/7 checked'+(x.notes?' · '+assetHtml(x.notes):'')+'</span></div>';}).join(''):'<div class="empty-state" style="padding:16px">No inspections yet.</div>';truckSetStatus('Inspection log loaded','ok');}
  catch(e){el.innerHTML='<div style="color:var(--red)">Could not load inspections.</div>';truckSetStatus('Inspection log disconnected','error');}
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
    login.style.display='block';
    login.classList.add('active');
  }
}

function hh50ShowHub(){
  document.body.classList.add('hub-authenticated');
  document.body.classList.remove('hub-needs-login');
  // Build desktop sidebar immediately now that auth is confirmed
  if(typeof ensureDesktopShell==='function') ensureDesktopShell();
  if(typeof hhInjectThemeToggles==='function') setTimeout(hhInjectThemeToggles, 50);
  var login=document.getElementById('login');
  if(login){
    login.classList.remove('active');
    login.style.display='none';
  }
  if(typeof hubGreeting==='function')hubGreeting();
  if(typeof hubApplyRoleTabs==='function')hubApplyRoleTabs();
  if(typeof hubForceDockIcons==='function')hubForceDockIcons();
  if(typeof hubSwitchTab==='function'){
    hubSwitchTab(localStorage.getItem('wh-hub-tab') || 'home');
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


function hubForceDockIcons(){
  var icons={home:'⌂',chat:'✉',tools:'✦',operations:'▣',admin:'⚙'};
  Object.keys(icons).forEach(function(tab){
    var btn=document.querySelector('#hub-bottom-tabs button[data-hub-tab="'+tab+'"]');
    if(!btn)return;
    var span=btn.querySelector('span');
    if(!span){span=document.createElement('span');btn.insertBefore(span,btn.firstChild);}
    span.className='dock-icon';
    span.textContent=icons[tab];
  });
}


// ── HERO HUB 5.0 TEAM CHAT LAYOUT ──
(function(){
  function applyTeamChatLayout(){
    var root=document.getElementById('teamchat');
    if(!root)return;
    var box=document.getElementById('tc-messages');
    if(box){
      box.style.setProperty('padding-bottom','calc(230px + env(safe-area-inset-bottom, 0px))','important');
      box.style.setProperty('overflow-y','auto','important');
      box.style.setProperty('-webkit-overflow-scrolling','touch','important');
      box.style.setProperty('scroll-behavior','auto','important');
    }
    var input=document.getElementById('tc-inputbar');
    if(input){
      // Position the chat composer within the content lane so it doesn't extend
      // beneath the dock. Use CSS variables for the left and right margins.
      input.style.setProperty('position','fixed','important');
      input.style.setProperty('left','var(--hh-page-left)','important');
      input.style.setProperty('right','var(--hh-page-right)','important');
      input.style.setProperty('bottom','calc(104px + env(safe-area-inset-bottom, 0px))','important');
      input.style.setProperty('z-index','1200','important');
      // Compute a background based on the current theme. For light mode,
      // hhGetBgColor() returns an empty string, so fall back to the off surface.
      var __hh_bg = (typeof hhGetBgColor === 'function' ? hhGetBgColor() : '') || '';
      var bg = __hh_bg || 'var(--off)';
      input.style.setProperty('background', bg, 'important');
      input.style.setProperty('background-color', bg, 'important');
      // Determine border color from the theme attribute on <html>.
      var mode = (document.documentElement && document.documentElement.getAttribute('data-theme')) || '';
      if(mode === 'light'){
        input.style.setProperty('border-top','1px solid var(--border)','important');
      }else{
        input.style.setProperty('border-top','1px solid rgba(255,255,255,.10)','important');
      }
      input.style.setProperty('padding','10px 16px','important');
      input.style.setProperty('box-sizing','border-box','important');
    }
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


// ── HERO HUB 5.0 FACE ID FLOW ──
function faceIdPromptKey(){
  var user=(typeof hh50GetUser==='function'?hh50GetUser():null) || window.currentUser || window.authUser || (typeof authUser!=='undefined'?authUser:null);
  var name=(user&&(user.username||user.name))||localStorage.getItem('username')||'default';
  return 'wh-faceid-prompt-done-'+String(name).toLowerCase();
}
function faceIdKillPersistentBanners(){
  document.querySelectorAll('#biometric-offer,#faceid-offer,#face-id-offer,.biometric-offer,.faceid-offer,.face-id-offer,.faceid-banner,.face-id-banner,.biometric-banner,.faceid-card,.face-id-card,.biometric-card,[class*="biometric-offer"],[class*="faceid-offer"],[class*="face-id-offer"],[class*="faceid-banner"],[class*="face-id-banner"],[class*="biometric-banner"]').forEach(function(el){
    if(el.id!=='faceid-setup-modal') el.remove();
  });
}
function faceIdSetupDismiss(){
  try{localStorage.setItem(faceIdPromptKey(),'1');localStorage.setItem('wh-faceid-prompt-dismissed','1');}catch(e){}
  var modal=document.getElementById('faceid-setup-modal');
  if(modal)modal.style.display='none';
  faceIdKillPersistentBanners();
}
function faceIdSetupEnable(){
  try{localStorage.setItem(faceIdPromptKey(),'1');localStorage.setItem('wh-faceid-prompt-dismissed','1');}catch(e){}
  var modal=document.getElementById('faceid-setup-modal');
  if(modal)modal.style.display='none';
  faceIdKillPersistentBanners();
  if(typeof biometricSetup==='function')biometricSetup();
}
function faceIdMaybeShowSetup(){
  faceIdKillPersistentBanners();
  if(!document.body.classList.contains('hub-authenticated'))return;
  try{
    if(localStorage.getItem(faceIdPromptKey())==='1')return;
    if(localStorage.getItem('wh-faceid-prompt-dismissed')==='1')return;
    if(localStorage.getItem('wh-biometric-enabled')==='1')return;
    if(localStorage.getItem('wh-biometric-credential'))return;
  }catch(e){}
  var active=document.querySelector('.screen.active');
  if(active&&active.id&&active.id!=='home')return;
  var modal=document.getElementById('faceid-setup-modal');
  if(modal)modal.style.display='flex';
}
window.biometricMaybeOffer=function(){faceIdKillPersistentBanners();};
window.biometricOfferSetup=function(){faceIdKillPersistentBanners();};
document.addEventListener('DOMContentLoaded',function(){setTimeout(faceIdKillPersistentBanners,300);});


// Hero Hub 5.8.0 - Explainable Operations Weather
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
      wh541SetText('ow-summary','Weather unavailable');wh541SetText('ow-status','Offline');wh541SetText('ow-updated','Check connection or weather service');
      HH541_LAST_EXPLANATIONS={source:wh541MetricHtml('Weather source','Offline','Hero Hub could not reach the weather service and no cached weather was available.','Source attempted: Open-Meteo forecast API.')};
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
    var droneLabel=droneOk?'Safe to fly':(droneCaution?'Caution Flying':'Not safe to fly');
    var workLabel=risk.state==='good'?'Yes':(risk.state==='caution'?'Caution':'No');
    card.dataset.status=offline?'offline':risk.state;
    wh541SetText('ow-temp',isFinite(temp)?temp+'°F':'—');
    wh541SetText('ow-condition',condition);
    wh541SetText('ow-condition-metric',cloud+'%');
    wh541SetText('ow-work-metric',workLabel);
    wh541SetText('ow-summary',risk.summary);
    wh541SetText('ow-status',offline?'Cached weather':risk.status);
    wh541SetText('ow-updated',offline?'Using last saved weather · '+wh541FormatAge(payload.savedAt):wh541FormatAge(payload.savedAt));
    wh541SetText('ow-risk-score',score+' / 100');
    wh541SetText('ow-rain',Math.round(rainRisk)+'%');
    wh541SetText('ow-wind',Math.round(wind)+' mph');
    wh541SetText('ow-drone',droneLabel);
    var loc=payload.locationLabel||'current weather location';
    var baseSource='Source: Open-Meteo forecast API for '+loc+' using current temperature, weather code, wind speed, cloud cover, humidity, hourly precipitation probability, and hourly wind gusts.';
    HH541_LAST_EXPLANATIONS={
      condition:wh541MetricHtml('Overcast / Cloud Cover',cloud+'%',cloud>=80?'Cloud cover is high, so Hero Hub labels the current condition as heavily overcast. Overcast can reduce glare and surface heat, but it can also signal changing weather.':(cloud>=50?'Cloud cover is moderate. Crews should expect mixed sun and shade, with normal exterior work visibility.':'Cloud cover is low. Expect more direct sun, glare, and faster drying on glass or siding.'),baseSource),
      work:wh541MetricHtml('Good To Work',workLabel,workLabel==='Yes'?'Overall conditions are inside the normal exterior work range: low weather risk, manageable wind, and no storm signal.':(workLabel==='Caution'?'Hero Hub sees a moderate weather factor. Work may continue, but managers should monitor timing, wind, and rain before committing crews.':'Weather is outside normal working limits. Review safety and consider delaying exterior work.'), 'Calculated by Hero Hub from rain risk, wind, gusts, temperature, and weather code. '+baseSource),
      risk:wh541MetricHtml('Risk Score',score+' / 100','This score combines rain probability, sustained wind, gusts, storm/precipitation weather codes, and temperature extremes. 0-39 is low, 40-69 is caution, and 70+ is delay/review.','Calculated locally in Hero Hub from Open-Meteo fields; no Firebase writes are used.'),
      rain:wh541MetricHtml('Rain Risk',Math.round(rainRisk)+'%','Hero Hub uses the highest hourly precipitation probability over the next 12 hours, not just the current moment. This helps managers judge whether crews can complete exterior work before rain arrives.','Source field: hourly precipitation_probability from Open-Meteo.'),
      wind:wh541MetricHtml('Wind',Math.round(wind)+' mph','This is sustained 10-meter wind speed. Hero Hub also checks forecast gusts; current max gust in the next 12 hours is '+Math.round(gust)+' mph. Wind affects ladder stability, overspray, chemical drift, and drone handling.','Source fields: current wind_speed_10m and hourly wind_gusts_10m from Open-Meteo.'),
      drone:wh541MetricHtml('Drone Flight',droneLabel,droneOk?'Drone Flight is marked Safe to fly because sustained wind is below 16 mph, gusts are below 24 mph, rain risk is below 40%, and no thunderstorm code is present. This means conditions are generally acceptable for drone-assisted washing, subject to operator judgment and site conditions.':(droneCaution?'Drone Flight is marked Caution Flying because wind, gusts, or rain risk are approaching Hero Hub caution thresholds. The operator or manager should review site conditions before launching.':'Drone Flight is marked Not safe to fly because wind, gusts, rain risk, or storm conditions exceed the Hero Hub threshold. Drone work should wait or be reviewed by the operator/manager.'), 'Thresholds: Safe to fly when wind < 16 mph, gusts < 24 mph, rain risk < 40%, and no thunderstorm weather code. Caution Flying begins at 16+ mph wind, 24+ mph gusts, or 40%+ rain risk. Not safe to fly begins at 22+ mph wind, 30+ mph gusts, 70%+ rain risk, or storm weather code. '+baseSource)
    };
    if(HH541_ACTIVE_EXPLANATION){var panel=document.getElementById('ow-explain-panel');if(panel&&panel.style.display!=='none')panel.innerHTML=HH541_LAST_EXPLANATIONS[HH541_ACTIVE_EXPLANATION]||panel.innerHTML;}
    try{ if(typeof window.hh23UpdateWeatherSnapshot==='function') window.hh23UpdateWeatherSnapshot(); else if(typeof hh23UpdateWeatherSnapshot==='function') hh23UpdateWeatherSnapshot(); }catch(e){}
    try{ if(typeof window.hh36RenderForecast==='function') window.hh36RenderForecast(payload); else if(typeof hh36RenderForecast==='function') hh36RenderForecast(payload); }catch(e){}
  }
  async function wh541ResolveCityLabel(c){
    c=c||{};
    if(c.label&&c.label!=='Current location')return c.label;
    try{
      var cached=JSON.parse(localStorage.getItem('wh-ops-weather-location-label')||'null');
      if(cached&&cached.lat&&cached.lon&&cached.label&&Math.abs(Number(cached.lat)-Number(c.lat))<0.02&&Math.abs(Number(cached.lon)-Number(c.lon))<0.02&&(Date.now()-(cached.savedAt||0)<7*24*60*60*1000))return cached.label;
    }catch(e){}
    try{
      var url='https://geocoding-api.open-meteo.com/v1/reverse?latitude='+encodeURIComponent(c.lat)+'&longitude='+encodeURIComponent(c.lon)+'&count=1&language=en&format=json';
      var res=await fetch(url,{cache:'no-store'});
      if(res.ok){
        var data=await res.json();
        var r=data&&data.results&&data.results[0];
        var parts=[];
        if(r&&r.name)parts.push(r.name);
        if(r&&r.admin1)parts.push(r.admin1);
        var label=parts.join(', ');
        if(label){
          try{localStorage.setItem('wh-ops-weather-location-label',JSON.stringify({lat:c.lat,lon:c.lon,label:label,savedAt:Date.now()}));}catch(e){}
          return label;
        }
      }
    }catch(e){}
    return c.label||'Current location';
  }
  async function wh541Coords(){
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
    return new Promise(function(resolve){
      navigator.geolocation.getCurrentPosition(async function(pos){
        var c={lat:pos.coords.latitude,lon:pos.coords.longitude,label:'Current location'};
        c.label=await wh541ResolveCityLabel(c);
        try{localStorage.setItem('wh-ops-weather-coords',JSON.stringify(c));}catch(e){}
        resolve(c);
      },function(){resolve(HH541_DEFAULT_COORDS);},{maximumAge:12*60*60*1000,timeout:2500,enableHighAccuracy:false});
    });
  }
  window.hh541LoadOperationsWeather=async function(force){
    var card=document.getElementById('ops-weather-card'); if(!card)return;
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
        return;
      }
      card.dataset.status='loading'; wh541SetText('ow-summary','Loading live weather…'); wh541SetText('ow-status','Checking…');
      var c=await wh541Coords();
      var url='https://api.open-meteo.com/v1/forecast?latitude='+encodeURIComponent(c.lat)+'&longitude='+encodeURIComponent(c.lon)+'&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability,wind_gusts_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&wind_speed_unit=mph&forecast_days=5&timezone=auto';
      var res=await fetch(url,{cache:'no-store'});
      if(!res.ok)throw new Error('weather '+res.status);
      var data=await res.json(); data.savedAt=Date.now(); data.locationLabel=(c&&c.label&&!/^current location$/i.test(String(c.label)))?c.label:(await wh541ResolveCityLabel(c));
      try{localStorage.setItem('wh-ops-weather-cache',JSON.stringify(data));}catch(e){}
      wh541RenderWeather(data,false);
    }catch(err){
      try{var last=JSON.parse(localStorage.getItem('wh-ops-weather-cache')||'null');if(last){wh541RenderWeather(last,true);return;}}catch(e){}
      wh541RenderWeather(null,true);
    }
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
      if(window.hh541LoadOperationsWeather)await window.hh541LoadOperationsWeather(true);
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
  var EMP_PATH='employee-profiles';
  var seed=[];
  window.empProfileData=[];
  function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function isAdmin(){try{var u=(typeof hh50GetUser==='function'?hh50GetUser():null)||window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null);return !!(u&&String(u.role||'').toLowerCase()==='admin');}catch(e){return false;}}
  function dbBase(){var cfg=window.WH_CONFIG||{};return String(cfg.realtimeDatabaseUrl||'https://window-hero-chat-default-rtdb.firebaseio.com').replace(/\/$/,'');}
  function dbKey(){var cfg=window.WH_CONFIG||{};return cfg.realtimeDatabaseApiKey||'AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU';}
  function url(path){return dbBase()+'/'+path.replace(/^\//,'')+'.json?auth='+encodeURIComponent(dbKey());}
  function setSync(txt,cls){var l=document.getElementById('emp-profile-sync-label'),d=document.getElementById('emp-profile-sync-dot');if(l)l.textContent=txt;if(d){d.className='sync-dot '+(cls||'loading');}}
  function initials(n){return String(n||'?').trim().split(/\s+/).slice(0,2).map(function(x){return x[0]||'';}).join('').toUpperCase()||'?';}
  function saveLocal(rows){try{localStorage.setItem('wh-employee-profiles',JSON.stringify(rows||[]));}catch(e){}}
  function loadLocal(){try{return JSON.parse(localStorage.getItem('wh-employee-profiles')||'[]')||[];}catch(e){return [];}}
  window.empProfileLoad=async function(){
    var local=loadLocal(); window.empProfileData=local.length?local:seed.slice(); empProfileRender();
    try{setSync('Syncing employee profiles...','loading');var r=await fetch(url(EMP_PATH),{cache:'no-store'});var data=await r.json();var rows=data?Object.keys(data).map(function(k){var x=data[k]||{};x.id=x.id||k;return x;}):[];
      rows.sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''));});window.empProfileData=rows;saveLocal(rows);setSync('Employee profiles loaded','ok');empProfileRender();}
    catch(e){setSync('Offline profile cache loaded','error');}
  };
  window.empProfileRender=function(){
    var grid=document.getElementById('emp-profile-grid'); if(!grid)return;
    var q=(document.getElementById('emp-profile-search')||{}).value||''; q=q.toLowerCase().trim();
    var loc=(document.getElementById('emp-profile-location')||{}).value||'';
    document.querySelectorAll('.emp-admin-only').forEach(function(el){el.style.display=isAdmin()?'':'none';});
    var rows=(window.empProfileData||[]).filter(function(x){var blob=[x.name,x.role,x.location,x.phone,x.email,x.notes].join(' ').toLowerCase();var locOk=!loc||x.location===loc||x.location==='Both'||!x.location;return (!q||blob.indexOf(q)>-1)&&locOk;});
    if(!rows.length){grid.innerHTML='<div class="emp-empty"><strong>No employee profiles found.</strong><br>Tap Add Employee to create your first profile.</div>';return;}
    grid.innerHTML=rows.map(function(x){return '<div class="emp-card"><div class="emp-card-head"><div class="emp-avatar">'+esc(initials(x.name))+'</div><div><div class="emp-name">'+esc(x.name||'Unnamed')+'</div><div class="emp-role">'+esc(x.role||'Team Member')+'</div></div></div><div class="emp-badges"><span class="emp-badge">'+esc(x.location||'Location TBD')+'</span>'+(x.hireDate?'<span class="emp-badge">Hire: '+esc(x.hireDate)+'</span>':'')+'</div><div class="emp-info">'+(x.phone?'<div><strong>Phone:</strong> '+esc(x.phone)+'</div>':'')+(x.email?'<div><strong>Email:</strong> '+esc(x.email)+'</div>':'')+(x.emergencyName||x.emergencyPhone?'<div><strong>Emergency:</strong> '+esc([x.emergencyName,x.emergencyPhone].filter(Boolean).join(' · '))+'</div>':'')+(x.notes?'<div><strong>Notes:</strong> '+esc(x.notes)+'</div>':'<div><strong>Notes:</strong> No profile notes yet.</div>')+'</div>'+(isAdmin()?'<div class="emp-card-actions"><button class="btn-secondary" onclick="empProfileEdit(\''+esc(x.id)+'\')">Edit</button><button class="btn-secondary" onclick="empProfileDelete(\''+esc(x.id)+'\')">Delete</button></div>':'')+'</div>';}).join('');
  };
  function empProfilePromoteModal(){var m=document.getElementById('emp-profile-editor-modal');if(m&&m.parentNode!==document.body){document.body.appendChild(m);}return m;}
  window.empProfileOpenEditor=function(){var m=empProfilePromoteModal();if(m)m.style.display='flex';document.body.classList.add('emp-profile-modal-open');var e=document.getElementById('emp-profile-editor');if(e)e.style.display='block';['id','name','role','hire','birthday','phone','email','emergency-name','emergency-phone','notes'].forEach(function(k){var el=document.getElementById('emp-profile-'+k);if(el)el.value='';});var loc=document.getElementById('emp-profile-loc');if(loc)loc.value='Cary';var hv=document.getElementById('emp-profile-home-visibility');if(hv)hv.value='show';setTimeout(function(){var n=document.getElementById('emp-profile-name');if(n)n.focus();},50);};
  window.empProfileCloseEditor=function(){var e=document.getElementById('emp-profile-editor');if(e)e.style.display='none';var m=document.getElementById('emp-profile-editor-modal');if(m)m.style.display='none';document.body.classList.remove('emp-profile-modal-open');};
  window.empProfileEdit=function(id){var x=(window.empProfileData||[]).filter(function(r){return r.id===id;})[0];if(!x)return;empProfileOpenEditor();function v(k,val){var el=document.getElementById('emp-profile-'+k);if(el)el.value=val||'';}v('id',x.id);v('name',x.name);v('role',x.role);v('hire',x.hireDate);v('birthday',x.birthday);v('phone',x.phone);v('email',x.email);v('emergency-name',x.emergencyName);v('emergency-phone',x.emergencyPhone);v('notes',x.notes);var loc=document.getElementById('emp-profile-loc');if(loc)loc.value=x.location||'Cary';var hv=document.getElementById('emp-profile-home-visibility');if(hv)hv.value=x.homeVisibility||'show';};
  window.empProfileSave=async function(){if(!isAdmin()){alert('Admin access required.');return;}var name=(document.getElementById('emp-profile-name')||{}).value||'';name=name.trim();if(!name){alert('Name is required.');return;}var id=(document.getElementById('emp-profile-id')||{}).value||'';id=id||name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+Date.now();var rec={id:id,name:name,role:(document.getElementById('emp-profile-role')||{}).value||'Team Member',location:(document.getElementById('emp-profile-loc')||{}).value||'',hireDate:(document.getElementById('emp-profile-hire')||{}).value||'',birthday:(document.getElementById('emp-profile-birthday')||{}).value||'',homeVisibility:(document.getElementById('emp-profile-home-visibility')||{}).value||'show',phone:(document.getElementById('emp-profile-phone')||{}).value||'',email:(document.getElementById('emp-profile-email')||{}).value||'',emergencyName:(document.getElementById('emp-profile-emergency-name')||{}).value||'',emergencyPhone:(document.getElementById('emp-profile-emergency-phone')||{}).value||'',notes:(document.getElementById('emp-profile-notes')||{}).value||'',updatedAt:Date.now()};try{setSync('Saving profile...','loading');await fetch(url(EMP_PATH+'/'+id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(rec)});var rows=(window.empProfileData||[]).filter(function(x){return x.id!==id;});rows.push(rec);rows.sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''));});window.empProfileData=rows;saveLocal(rows);setSync('Profile saved','ok');empProfileCloseEditor();empProfileRender();}catch(e){alert('Could not save profile: '+e.message);setSync('Profile save failed','error');}};
  window.empProfileDelete=async function(id){if(!isAdmin()){alert('Admin access required.');return;}if(!confirm('Delete this employee profile?'))return;try{setSync('Deleting profile...','loading');await fetch(url(EMP_PATH+'/'+id),{method:'DELETE'});window.empProfileData=(window.empProfileData||[]).filter(function(x){return x.id!==id;});saveLocal(window.empProfileData);setSync('Profile deleted','ok');empProfileRender();}catch(e){alert('Could not delete profile: '+e.message);setSync('Profile delete failed','error');}};
  document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){if(document.getElementById('profiles'))empProfileLoad();},900);});
document.addEventListener('keydown',function empProfileEscapeClose(ev){if(ev.key==='Escape'){var m=document.getElementById('emp-profile-editor-modal');if(m&&m.style.display!=='none'&&typeof empProfileCloseEditor==='function')empProfileCloseEditor();}});
  var hook=setInterval(function(){if(typeof window.goTo==='function'&&!window.goTo.__hh570Profiles){var prior=window.goTo;window.goTo=function(id){var res=prior.apply(this,arguments);if(id==='profiles')setTimeout(function(){empProfileLoad();empProfileRender();},80);return res;};window.goTo.__hh570Profiles=true;clearInterval(hook);}},100);
})();

// Hero Hub 5.7.6 - iOS PWA/Safari dashboard parity guard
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
    try {
      if(!u && typeof hh576RecoverStoredUser === 'function') u = hh576RecoverStoredUser();
    } catch(e) {}
    try {
      if(!u){
        var name = localStorage.getItem('username') || localStorage.getItem('wh-chat-user') || sessionStorage.getItem('username') || sessionStorage.getItem('wh-chat-user') || '';
        if(name) u = { username: name, role: String(name).toLowerCase()==='tim' ? 'admin' : 'field' };
      }
    } catch(e) {}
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
    var active = document.querySelector('.screen.active');
    var home = document.getElementById('home');
    if(!active && home){ home.classList.add('active'); home.style.display='flex'; }
    if(active && active.id === 'login' && home){ active.classList.remove('active'); active.style.display='none'; home.classList.add('active'); home.style.display='flex'; }
    try { if(typeof hubGreeting === 'function') hubGreeting(); } catch(e) {}
    try { if(typeof hubApplyRoleTabs === 'function') hubApplyRoleTabs(); } catch(e) {}
    try {
      var mcc=document.getElementById('manager-command-center');
      if(mcc){ mcc.style.display = String((u.role||'')).toLowerCase()==='admin' ? 'block' : 'none'; }
    } catch(e) {}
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
  document.addEventListener('click', function(e){ if(e && e.target && e.target.closest && e.target.closest('#login-btn,#biometric-btn')) schedule('login-click'); }, true);
  if(isStandalone()) document.documentElement.classList.add('ios-standalone-pwa');
})();

// Hero Hub 5.7.13 - Firebase Auth migration PWA prompt restoration preserved
(function(){
  var BUILD='5.7.13';
  function getUser(){
    try{ if(typeof hh50GetUser==='function'){ var u=hh50GetUser(); if(u&&(u.username||u.name)) return u; } }catch(e){}
    try{ if(window.authUser&&(window.authUser.username||window.authUser.name)) return window.authUser; }catch(e){}
    try{ if(window.currentUser&&(window.currentUser.username||window.currentUser.name)) return window.currentUser; }catch(e){}
    try{ var raw=localStorage.getItem('wh-auth'); if(raw){ var a=JSON.parse(raw); if(a&&a.username) return a; } }catch(e){}
    return null;
  }
  function safeName(){ var u=getUser(); return String((u&&(u.username||u.name))||localStorage.getItem('wh-chat-user')||'user').toLowerCase(); }
  function isAuthed(){ return document.body.classList.contains('hub-authenticated') || !!getUser(); }
  function makeModal(id,title,text,primary,secondary,onPrimary,onSecondary){
    var old=document.getElementById(id); if(old) old.remove();
    var wrap=document.createElement('div'); wrap.id=id; wrap.style.cssText='position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.58);display:flex;align-items:flex-end;justify-content:center;padding:18px 18px calc(24px + env(safe-area-inset-bottom));box-sizing:border-box';
    var card=document.createElement('div'); card.style.cssText='width:100%;max-width:430px;background:#111318;border:1px solid rgba(255,255,255,.16);border-radius:24px;padding:22px;box-shadow:0 22px 60px rgba(0,0,0,.5);color:#f4f5f8;font-family:Barlow,system-ui,sans-serif';
    card.innerHTML='<div style="font-family:\'Barlow Condensed\',Barlow,sans-serif;font-size:28px;font-weight:900;letter-spacing:.3px;margin-bottom:8px">'+title+'</div><div style="font-size:16px;line-height:1.35;color:var(--text-secondary);margin-bottom:18px">'+text+'</div><div style="display:flex;gap:10px"><button data-primary style="flex:1;border:0;border-radius:15px;padding:14px 12px;background:#818cf8;color:#fff;font-weight:800;font-size:16px;font-family:Barlow,sans-serif">'+primary+'</button><button data-secondary style="flex:1;border:1px solid rgba(255,255,255,.18);border-radius:15px;padding:14px 12px;background:#181b22;color:#d6d9e2;font-weight:800;font-size:16px;font-family:Barlow,sans-serif">'+secondary+'</button></div>';
    wrap.appendChild(card); document.body.appendChild(wrap);
    card.querySelector('[data-primary]').onclick=function(){ if(onPrimary) onPrimary(wrap); };
    card.querySelector('[data-secondary]').onclick=function(){ if(onSecondary) onSecondary(wrap); else wrap.remove(); };
    return wrap;
  }

  window.faceIdSetupDismiss=function(){
    try{ localStorage.setItem('wh-faceid-prompt-done-'+BUILD+'-'+safeName(),'1'); }catch(e){}
    var m=document.getElementById('faceid-setup-modal'); if(m) m.style.display='none';
    var x=document.getElementById('hh-faceid-prompt'); if(x) x.remove();
  };
  window.faceIdSetupEnable=async function(){
    var x=document.getElementById('hh-faceid-prompt'); if(x) x.remove();
    var m=document.getElementById('faceid-setup-modal'); if(m) m.style.display='none';
    try{ localStorage.setItem('wh-faceid-prompt-done-'+BUILD+'-'+safeName(),'1'); }catch(e){}
    try{
      var u=getUser();
      if(u && typeof biometricRegister==='function'){
        var ok=await biometricRegister(u.username||u.name);
        if(ok){ localStorage.setItem('wh-biometric-enabled','1'); }
      }
    }catch(e){ console.log('Face ID setup error:',e); }
  };
  window.faceIdMaybeShowSetup=function(){
    if(!isAuthed()) return;
    if(!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create)) return;
    try{ if(localStorage.getItem('wh-biometric-user')) return; }catch(e){}
    try{ if(localStorage.getItem('wh-faceid-prompt-done-'+BUILD+'-'+safeName())==='1') return; }catch(e){}
    makeModal('hh-faceid-prompt','Enable Face ID?','Use Face ID to open Hero Hub faster on this device. You can still use your password anytime.','Enable','Not Now',function(){ window.faceIdSetupEnable(); },function(w){ try{localStorage.setItem('wh-faceid-prompt-done-'+BUILD+'-'+safeName(),'1');}catch(e){} w.remove(); });
  };
  window.biometricOfferSetup=function(){ setTimeout(window.faceIdMaybeShowSetup,450); };
  window.biometricMaybeOffer=function(){ setTimeout(window.faceIdMaybeShowSetup,450); };

  async function alreadyHasLocation(){
    try{ var c=JSON.parse(localStorage.getItem('wh-ops-weather-coords')||'null'); if(c&&c.lat&&c.lon&&c.label==='Current location') return true; }catch(e){}
    try{ if(navigator.permissions && navigator.permissions.query){ var p=await navigator.permissions.query({name:'geolocation'}); if(p.state==='granted') return true; } }catch(e){}
    return false;
  }
  window.hh5710RequestLocation=function(){
    var m=document.getElementById('hh-location-prompt'); if(m) m.remove();
    if(!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(function(pos){
      var c={lat:pos.coords.latitude,lon:pos.coords.longitude,label:'Current location'};
      try{ localStorage.setItem('wh-ops-weather-coords',JSON.stringify(c)); localStorage.setItem('wh-location-prompt-done-'+BUILD,'1'); }catch(e){}
      try{ if(typeof hh541LoadOperationsWeather==='function') hh541LoadOperationsWeather(true); }catch(e){}
    },function(err){
      try{ localStorage.setItem('wh-location-prompt-done-'+BUILD,'1'); }catch(e){}
      try{ if(typeof hh541LoadOperationsWeather==='function') hh541LoadOperationsWeather(true); }catch(e){}
    },{enableHighAccuracy:false,timeout:10000,maximumAge:0});
  };
  window.hh5710MaybeShowLocationPrompt=async function(){
    if(!isAuthed() || !navigator.geolocation) return;
    try{ if(localStorage.getItem('wh-location-prompt-done-'+BUILD)==='1') return; }catch(e){}
    if(await alreadyHasLocation()) return;
    makeModal('hh-location-prompt','Enable Location?','Hero Hub can use your location for more accurate Operations Weather. If you skip this, it will continue using the Durham fallback.','Enable','Not Now',function(){ window.hh5710RequestLocation(); },function(w){ try{localStorage.setItem('wh-location-prompt-done-'+BUILD,'1');}catch(e){} w.remove(); });
  };
  function schedulePrompts(){
    if(!isAuthed()) return;
    setTimeout(function(){ try{window.faceIdMaybeShowSetup();}catch(e){} },900);
    setTimeout(function(){ try{window.hh5710MaybeShowLocationPrompt();}catch(e){} },2400);
  }
  var priorRefresh=window.hh576PwaSafariParityRefresh;
  window.hh576PwaSafariParityRefresh=function(reason){ if(priorRefresh) priorRefresh(reason); schedulePrompts(); };
  document.addEventListener('DOMContentLoaded',function(){ setTimeout(schedulePrompts,1600); });
  window.addEventListener('pageshow',function(){ setTimeout(schedulePrompts,1600); });
  document.addEventListener('click',function(e){ if(e&&e.target&&e.target.closest&&e.target.closest('#login-btn,#biometric-btn')) setTimeout(schedulePrompts,1200); },true);
})();


// Hero Hub v18 - Hero Recognition
var hhV18RecognitionCache=null;
function hhV18DbBase(){var cfg=window.WH_CONFIG||{};return String(cfg.realtimeDatabaseUrl||'https://window-hero-chat-default-rtdb.firebaseio.com').replace(/\/$/,'');}
function hhV18Url(path){return hhV18DbBase()+'/'+path+'.json';}
function hhV18Html(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
async function hhV18LoadRecognition(force){
  var el=document.getElementById('hh-rec-list'); if(!el)return;
  if(!force&&hhV18RecognitionCache){hhV18RenderRecognition(hhV18RecognitionCache);return;}
  el.innerHTML='<div class="empty-state">Loading recognition...</div>';
  try{var r=await fetch(hhV18Url('hero-recognition'));var val=await r.json();hhV18RecognitionCache=val||{};hhV18RenderRecognition(hhV18RecognitionCache);}catch(e){el.innerHTML='<div class="empty-state">Recognition feed unavailable.</div>';}
}
function hhV18RenderRecognition(data){
  var el=document.getElementById('hh-rec-list'); if(!el)return;
  var rows=Object.values(data||{}).filter(Boolean).sort(function(a,b){return (b.ts||0)-(a.ts||0);}).slice(0,8);
  el.innerHTML=rows.length?rows.map(function(r){var d=r.date||'';return '<div class="hh-v18-recognition-card"><div><strong>'+hhV18Html(r.to||'Teammate')+'</strong><span>'+hhV18Html(r.reason||'Great job')+'</span><small>'+hhV18Html((r.from?'From '+r.from:'Hero Hub')+(d?' · '+d:''))+'</small></div><b>★</b></div>';}).join(''):'<div class="empty-state hh-v18-empty"><strong>No shout outs yet.</strong><span>Recognize a teammate for helping, leading, safety, or customer care.</span></div>';
  if(typeof hh79UpdateRecognitionWidget==='function')hh79UpdateRecognitionWidget(data);
}
async function hhV18SaveRecognition(){
  var to=((document.getElementById('hh-rec-to')||{}).value||'').trim();
  var reason=((document.getElementById('hh-rec-reason')||{}).value||'').trim();
  if(!to||!reason){alert('Please enter a teammate and recognition note.');return;}
  var id=Date.now()+'-'+Math.random().toString(36).slice(2);
  var payload={id:id,to:to,reason:reason,from:assetCurrentUserName?assetCurrentUserName():'',date:assetToday?assetToday():new Date().toISOString().slice(0,10),ts:Date.now()};
  await fetch(hhV18Url('hero-recognition/'+id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  document.getElementById('hh-rec-to').value='';document.getElementById('hh-rec-reason').value='';
  hhV18RecognitionCache=null;hhV18LoadRecognition(true);pwShowToast('✓ Shout out posted','green');
}
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){hhV18LoadRecognition(false);},1600);});


/* Hero Hub v74 - mobile dashboard progressive disclosure */
(function(){
  if(window.hh74MobileDashboardInit)return;
  window.hh74MobileDashboardInit=true;
  function isMobile(){return window.matchMedia&&window.matchMedia('(max-width: 640px)').matches&&!document.body.classList.contains('hh-desktop-ui');}
  function titleFor(el){
    if(!el)return 'Section';
    if(el.id==='manager-command-center')return 'Manager Command Center';
    if(el.id==='ops-weather-card')return 'Operations Weather';
    if(el.id==='hh-v36-weather-forecast-card')return 'Live Forecast';
    if(el.id==='admin-summary-card')return 'Admin Summary';
    var t=el.querySelector('.ed-section-title,.ow-label,.hh-v23-panel-head strong,.hh-v36-location');
    return (t&&t.textContent?t.textContent.trim():'Dashboard Section')||'Dashboard Section';
  }
  function makeSection(el,key,defaultOpen){
    if(!el||el.dataset.hh74Collapsible==='1')return;
    el.dataset.hh74Collapsible='1';
    var header=document.createElement('button');
    header.type='button';
    header.className='hh74-collapse-toggle';
    header.setAttribute('aria-expanded','true');
    header.innerHTML='<span class="hh92-acc-title">'+titleFor(el)+'</span><small class="hh92-acc-summary" data-hh92-summary="'+key+'">Loading snapshot…</small><b>⌄</b>';
    el.parentNode.insertBefore(header,el);
    function setOpen(open){
      header.setAttribute('aria-expanded',open?'true':'false');
      el.classList.toggle('hh74-collapsed',!open);
      try{localStorage.setItem('hh74dash:'+key,open?'1':'0');}catch(e){}
    }
    var saved=null;try{saved=localStorage.getItem('hh74dash:'+key);}catch(e){}
    setOpen(saved===null?defaultOpen:saved==='1');
    header.addEventListener('click',function(){if(!isMobile())return;setOpen(header.getAttribute('aria-expanded')!=='true');});
  }
  function init(){
    if(!isMobile())return;
    makeSection(document.getElementById('manager-command-center'),'manager',true);
    makeSection(document.getElementById('hh-v36-weather-forecast-card'),'forecast',true);
    makeSection(document.getElementById('ops-weather-card'),'weather',false);
    makeSection(document.getElementById('admin-summary-card'),'adminSummary',false);
  }
  document.addEventListener('DOMContentLoaded',function(){setTimeout(init,250);});
  window.addEventListener('resize',function(){setTimeout(init,80);});
  var old=window.employeeDashboardLoad;
  if(typeof old==='function'){
    window.employeeDashboardLoad=function(){var r=old.apply(this,arguments);setTimeout(init,250);return r;};
  }
})();


/* Hero Hub v92 - command center dashboard summaries for mobile accordions */
(function(){
  if(window.hh92DashboardCommandCenterInit)return;
  window.hh92DashboardCommandCenterInit=true;
  function txt(id,fallback){var el=document.getElementById(id);return (el&&el.textContent&&el.textContent.trim())||fallback||'—';}
  function setSummary(key,value){var el=document.querySelector('[data-hh92-summary="'+key+'"]');if(el)el.textContent=value;}
  function update(){
    setSummary('forecast', txt('hh-v36-forecast-temp','—')+' • '+txt('hh-v36-forecast-condition','Live forecast')+' • '+txt('hh-v36-forecast-range','H:— L:—'));
    setSummary('weather', txt('ow-temp','—')+' • '+txt('ow-summary','Operations conditions')+' • Rain '+txt('ow-rain','—'));
    setSummary('manager', txt('mcc-staffing-coverage','—')+' working • '+txt('mcc-jobs-at-risk','0')+' at risk • '+txt('mcc-unread-msgs','0')+' alerts');
    setSummary('adminSummary', txt('ed-admin-pto','0')+' PTO • '+txt('ed-admin-repair','0')+' repairs • '+txt('ed-admin-inspections','0')+' inspections');
  }
  document.addEventListener('DOMContentLoaded',function(){setTimeout(update,700);setTimeout(update,1800);setTimeout(update,4000);});
  setInterval(update,30000);
  var old=window.employeeDashboardLoad;
  if(typeof old==='function'){
    window.employeeDashboardLoad=function(){var r=old.apply(this,arguments);setTimeout(update,450);setTimeout(update,1600);return r;};
  }
  try{window.hh92UpdateDashboardSummaries=update;}catch(e){}
})();

/* Hero Hub v77 - mobile floating quick action button */
(function(){
  if(window.hh77FabInit)return;
  window.hh77FabInit=true;
  function getUser(){
    try{return (typeof hh50GetUser==='function'?hh50GetUser():null)||window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null)||null;}catch(e){return window.currentUser||window.authUser||null;}
  }
  function isAdmin(){
    var u=getUser();
    return !!(u&&String(u.role||'').toLowerCase()==='admin');
  }
  function canGo(id){
    var u=getUser();
    if(!u||String(u.role||'').toLowerCase()==='admin')return true;
    var tiles=u.tiles||[];
    return tiles.indexOf(id)>=0;
  }
  function nav(tab,id){
    close();
    if(tab&&typeof hubSwitchTab==='function')hubSwitchTab(tab);
    if(id&&typeof goTo==='function')setTimeout(function(){goTo(id);},120);
  }
  function close(){
    var wrap=document.getElementById('hh77-fab-wrap');
    var btn=document.getElementById('hh77-fab-button');
    if(wrap)wrap.classList.remove('open');
    if(btn)btn.setAttribute('aria-expanded','false');
  }
  function toggle(){
    var wrap=document.getElementById('hh77-fab-wrap');
    var btn=document.getElementById('hh77-fab-button');
    if(!wrap||!btn)return;
    var open=!wrap.classList.contains('open');
    wrap.classList.toggle('open',open);
    btn.setAttribute('aria-expanded',open?'true':'false');
    renderActions();
  }
  function action(icon,title,sub,tab,id,adminOnly){
    if(adminOnly&&!isAdmin())return '';
    if(id&&!canGo(id))return '';
    return '<button type="button" class="hh77-fab-action" data-tab="'+tab+'" data-go="'+id+'"><em>'+icon+'</em><span><b>'+title+'</b><small>'+sub+'</small></span></button>';
  }
  function renderActions(){
    var menu=document.getElementById('hh77-fab-menu');
    if(!menu)return;
    var html='<div class="hh77-fab-title">Quick Actions</div>'+
      action('📅','Request PTO','Open time off request','operations','timeoff',false)+
      action('💬','Team Chat','Message the team','chat','teamchat',false)+
      action('🧰','Asset Check Out','Open assets tracker','operations','assets',false)+
      action('🚚','Truck Inspection','Start inspection','operations','truckinspect',false)+
      action('📣','Create Announcement','Post company update','chat','announcements',true)+
      action('⚙️','Admin Panel','Manager controls','admin','admin',true);
    menu.innerHTML=html;
  }
  function ensure(){
    if(document.getElementById('hh77-fab-wrap')){renderActions();return;}
    var wrap=document.createElement('div');
    wrap.id='hh77-fab-wrap';
    wrap.className='hh77-fab-wrap';
    wrap.innerHTML='<div id="hh77-fab-menu" class="hh77-fab-menu" role="menu" aria-label="Quick actions"></div><button id="hh77-fab-button" class="hh77-fab" type="button" aria-label="Open quick actions" aria-expanded="false">+</button>';
    document.body.appendChild(wrap);
    renderActions();
    var btn=document.getElementById('hh77-fab-button');
    if(btn)btn.addEventListener('click',function(e){e.stopPropagation();toggle();});
    wrap.addEventListener('click',function(e){
      var a=e.target&&e.target.closest?e.target.closest('.hh77-fab-action'):null;
      if(!a)return;
      e.preventDefault();
      nav(a.getAttribute('data-tab'),a.getAttribute('data-go'));
    });
  }
  document.addEventListener('click',function(e){
    var wrap=document.getElementById('hh77-fab-wrap');
    if(wrap&&wrap.classList.contains('open')&&!(e.target&&e.target.closest&&e.target.closest('#hh77-fab-wrap')))close();
  },true);
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
  document.addEventListener('DOMContentLoaded',function(){setTimeout(ensure,900);});
  window.addEventListener('resize',function(){setTimeout(ensure,120);});
  var oldHubApply=window.hubApplyRoleTabs;
  if(typeof oldHubApply==='function'){
    window.hubApplyRoleTabs=function(){var r=oldHubApply.apply(this,arguments);setTimeout(renderActions,80);return r;};
  }
  window.hh77RenderFabActions=renderActions;
})();


/* Hero Hub v79 - Mobile recognition spotlight + v80 glass/depth support
   Uses existing Hero Recognition cache/data and existing activity data. No schema changes. */
function hh79SetText(id,value){var el=document.getElementById(id);if(el)el.textContent=value;}
function hh79UpdateRecognitionWidget(data){
  var wrap=document.getElementById('hh-mobile-recognition-widget');
  if(!wrap)return;
  var esc=(typeof hhV18Html==='function')?hhV18Html:function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var rows=Object.values(data||hhV18RecognitionCache||{}).filter(Boolean).sort(function(a,b){return (b.ts||0)-(a.ts||0);});
  var top=rows[0]||null;
  if(top){
    hh79SetText('hh79-recognition-name',top.to||'Teammate');
    hh79SetText('hh79-recognition-note',top.reason||'Great job');
    hh79SetText('hh79-recognition-meta',(top.from?'From '+top.from:'Hero Hub')+(top.date?' · '+top.date:''));
    return;
  }
  try{
    var activity=assetEntriesNewest().filter(function(e){return e.type==='Recognition'||e.type==='Hero Shout Out';})[0];
    if(activity){
      hh79SetText('hh79-recognition-name',activity.employee||activity.createdBy||'Team Hero');
      hh79SetText('hh79-recognition-note',activity.notes||activity.status||'Great work');
      hh79SetText('hh79-recognition-meta',activity.date||'Recent recognition');
      return;
    }
  }catch(e){}
  hh79SetText('hh79-recognition-name','Hero of the Week');
  hh79SetText('hh79-recognition-note','Recognition and shout outs will appear here.');
  hh79SetText('hh79-recognition-meta','Celebrate the team');
}
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){hh79UpdateRecognitionWidget(hhV18RecognitionCache||{});},2200);});

/* Hero Hub v83 - make mobile quick-action button draggable */
(function(){
  if(window.hh83DraggableFabInit)return;
  window.hh83DraggableFabInit=true;
  var storageKey='heroHub.hh83.quickActionFabPosition.v93';
  var suppressClick=false;
  function isMobile(){return window.matchMedia&&window.matchMedia('(max-width: 720px)').matches&&!document.body.classList.contains('hh-desktop-ui');}
  function clamp(value,min,max){return Math.max(min,Math.min(max,value));}
  function bounds(){
    var safeTop=64;
    var safeBottom=154;
    var size=56;
    return {
      minX:12,
      maxX:Math.max(12,window.innerWidth-size-12),
      minY:safeTop,
      maxY:Math.max(safeTop,window.innerHeight-size-safeBottom)
    };
  }
  function normalize(pos){
    var b=bounds();
    return {x:clamp(Number(pos&&pos.x)||b.maxX,b.minX,b.maxX),y:clamp(Number(pos&&pos.y)||b.maxY,b.minY,b.maxY)};
  }
  function readPosition(){
    try{return normalize(JSON.parse(localStorage.getItem(storageKey)||'null'));}catch(e){return normalize(null);}
  }
  function savePosition(pos){
    try{localStorage.setItem(storageKey,JSON.stringify(normalize(pos)));}catch(e){}
  }
  function applyPosition(pos){
    var wrap=document.getElementById('hh77-fab-wrap');
    if(!wrap||!isMobile())return;
    var p=normalize(pos||readPosition());
    wrap.classList.add('hh83-fab-custom');
    wrap.style.setProperty('--hh83-fab-x',p.x+'px');
    wrap.style.setProperty('--hh83-fab-y',p.y+'px');
    updateMenuPlacement();
  }
  function currentPosition(){
    var wrap=document.getElementById('hh77-fab-wrap');
    if(!wrap)return readPosition();
    var r=wrap.getBoundingClientRect();
    return normalize({x:r.left,y:r.top});
  }
  function closeMenu(){
    var wrap=document.getElementById('hh77-fab-wrap');
    var btn=document.getElementById('hh77-fab-button');
    if(wrap)wrap.classList.remove('open');
    if(btn)btn.setAttribute('aria-expanded','false');
  }
  function updateMenuPlacement(){
    var wrap=document.getElementById('hh77-fab-wrap');
    if(!wrap||!isMobile())return;
    var r=wrap.getBoundingClientRect();
    wrap.classList.toggle('hh83-menu-below',r.top<330);
    wrap.classList.toggle('hh83-menu-left',r.left<300);
  }
  function bind(){
    var wrap=document.getElementById('hh77-fab-wrap');
    var btn=document.getElementById('hh77-fab-button');
    if(!wrap||!btn||wrap.dataset.hh83Draggable==='1')return;
    wrap.dataset.hh83Draggable='1';
    applyPosition(readPosition());
    btn.addEventListener('click',function(e){
      if(suppressClick){e.preventDefault();e.stopImmediatePropagation();return;}
      setTimeout(updateMenuPlacement,0);
    },true);
    btn.addEventListener('pointerdown',function(e){
      if(!isMobile()||e.button&&e.button!==0)return;
      var startX=e.clientX;
      var startY=e.clientY;
      var origin=currentPosition();
      var moved=false;
      function move(ev){
        var dx=ev.clientX-startX;
        var dy=ev.clientY-startY;
        if(!moved&&Math.hypot(dx,dy)<7)return;
        moved=true;
        closeMenu();
        wrap.classList.add('hh83-fab-dragging');
        applyPosition({x:origin.x+dx,y:origin.y+dy});
        ev.preventDefault();
      }
      function up(ev){
        document.removeEventListener('pointermove',move,true);
        document.removeEventListener('pointerup',up,true);
        document.removeEventListener('pointercancel',up,true);
        wrap.classList.remove('hh83-fab-dragging');
        if(moved){
          savePosition(currentPosition());
          suppressClick=true;
          setTimeout(function(){suppressClick=false;},260);
          ev.preventDefault();
          ev.stopPropagation();
        }
      }
      document.addEventListener('pointermove',move,true);
      document.addEventListener('pointerup',up,true);
      document.addEventListener('pointercancel',up,true);
    },{passive:false});
  }
  function init(){
    if(!isMobile())return;
    bind();
    applyPosition(readPosition());
  }
  document.addEventListener('DOMContentLoaded',function(){setTimeout(init,1050);});
  window.addEventListener('resize',function(){setTimeout(init,120);});
  window.addEventListener('orientationchange',function(){setTimeout(init,260);});
  setTimeout(init,1400);
})();

/* Hero Hub v87 - performance-safe mobile polish hooks */
(function(){
  if(window.hh87SafePolishInit)return;
  window.hh87SafePolishInit=true;
  function isMobile(){return window.matchMedia&&window.matchMedia('(max-width: 720px)').matches&&!document.body.classList.contains('hh-desktop-ui');}
  function setDockIcons(){
    var icons={home:'⌂',chat:'✉',tools:'✦',operations:'▣',admin:'⚙'};
    Object.keys(icons).forEach(function(tab){
      var btn=document.querySelector('#hub-bottom-tabs button[data-hub-tab="'+tab+'"] .dock-icon');
      if(btn)btn.textContent=icons[tab];
    });
  }
  function classifyWeather(){
    var card=document.querySelector('#home .ops-weather-card');
    if(!card)return;
    card.classList.remove('hh87-weather-sunny','hh87-weather-rain','hh87-weather-cloudy','hh87-weather-caution','hh87-weather-stop');
    var status=(card.getAttribute('data-status')||'').toLowerCase();
    var text=(card.textContent||'').toLowerCase();
    if(status.indexOf('stop')>=0||text.indexOf('stop')>=0||text.indexOf('storm')>=0||text.indexOf('lightning')>=0){card.classList.add('hh87-weather-stop');return;}
    if(status.indexOf('caution')>=0||text.indexOf('caution')>=0||text.indexOf('risk')>=0){card.classList.add('hh87-weather-caution');return;}
    if(text.indexOf('rain')>=0||text.indexOf('drizzle')>=0||text.indexOf('shower')>=0){card.classList.add('hh87-weather-rain');return;}
    if(text.indexOf('cloud')>=0||text.indexOf('overcast')>=0||text.indexOf('fog')>=0){card.classList.add('hh87-weather-cloudy');return;}
    if(text.indexOf('sun')>=0||text.indexOf('clear')>=0){card.classList.add('hh87-weather-sunny');return;}
    card.classList.add('hh87-weather-cloudy');
  }
  function getCount(id){
    var el=document.getElementById(id);
    if(!el||el.style.display==='none')return 0;
    var n=parseInt((el.textContent||'0').replace(/[^0-9]/g,''),10);
    return isNaN(n)?0:n;
  }
  function buildItems(){
    var chat=getCount('dock-chat-badge');
    var ops=getCount('dock-operations-badge');
    var admin=getCount('dock-admin-badge');
    var items=[];
    if(chat)items.push({title:'Chat updates',body:chat+' unread chat or announcement item'+(chat===1?'':'s')+'.',tab:'chat'});
    if(ops)items.push({title:'Operations items',body:ops+' PTO, asset, inspection, or equipment item'+(ops===1?'':'s')+' need attention.',tab:'operations'});
    if(admin)items.push({title:'Admin actions',body:admin+' manager/admin item'+(admin===1?'':'s')+' need review.',tab:'admin'});
    return items;
  }
  function updateNotificationBadge(){
    var badge=document.getElementById('hh87-notification-badge');
    if(!badge)return;
    var count=buildItems().reduce(function(sum,item){var n=parseInt(item.body,10);return sum+(isNaN(n)?1:n);},0);
    if(count>0){badge.textContent=count>99?'99+':String(count);badge.style.display='block';}
    else{badge.textContent='0';badge.style.display='none';}
  }
  function renderNotifications(){
    var list=document.getElementById('hh87-notification-list');
    if(!list)return;
    var items=buildItems();
    if(!items.length){list.innerHTML='<div class="hh87-empty-state">No notifications<br><span>You\'re all caught up.</span></div>';return;}
    list.innerHTML=items.map(function(item){return '<button type="button" class="hh87-notification-item" data-tab="'+item.tab+'"><b>'+item.title+'</b><span>'+item.body+'</span></button>';}).join('');
  }
  function openNotifications(open){
    var center=document.getElementById('hh87-notification-center');
    var btn=document.getElementById('hh87-notification-button');
    if(!center)return;
    center.classList.toggle('open',!!open);
    if(btn)btn.setAttribute('aria-expanded',open?'true':'false');
    if(open)renderNotifications();
  }
  function ensureNotifications(){
    if(!isMobile())return;
    var actions=document.querySelector('#employee-dashboard .ed-head-actions');
    if(actions&&!document.getElementById('hh87-notification-button')){
      var btn=document.createElement('button');
      btn.id='hh87-notification-button';
      btn.className='hh87-notification-button';
      btn.type='button';
      btn.setAttribute('aria-label','Open notifications');
      btn.setAttribute('aria-expanded','false');
      btn.innerHTML='🔔<span id="hh87-notification-badge" class="hh87-notification-badge">0</span>';
      actions.insertBefore(btn,actions.firstChild);
      btn.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();var c=document.getElementById('hh87-notification-center');openNotifications(!(c&&c.classList.contains('open')));});
    }
    if(!document.getElementById('hh87-notification-center')){
      var center=document.createElement('div');
      center.id='hh87-notification-center';
      center.className='hh87-notification-center';
      center.innerHTML='<div class="hh87-notification-backdrop" data-close="1"></div><div class="hh87-notification-sheet" role="dialog" aria-label="Notifications"><div class="hh87-notification-head"><div><span>Hero Hub</span><strong>Notifications</strong></div><button type="button" class="hh87-notification-close" data-close="1" aria-label="Close notifications">×</button></div><div id="hh87-notification-list" class="hh87-notification-list"></div></div>';
      document.body.appendChild(center);
      center.addEventListener('click',function(e){
        if(e.target&&e.target.getAttribute('data-close')){openNotifications(false);return;}
        var item=e.target&&e.target.closest?e.target.closest('.hh87-notification-item'):null;
        if(item){openNotifications(false); if(typeof hubSwitchTab==='function')hubSwitchTab(item.getAttribute('data-tab'));}
      });
    }
    updateNotificationBadge();
  }
  function refresh(){setDockIcons();classifyWeather();ensureNotifications();}
  document.addEventListener('DOMContentLoaded',function(){setTimeout(refresh,900);setTimeout(refresh,2200);});
  window.addEventListener('resize',function(){setTimeout(refresh,160);});
  setInterval(function(){classifyWeather();updateNotificationBadge();},3500);
  var oldBadges=window.hh76UpdateDockBadges;
  if(typeof oldBadges==='function'){
    window.hh76UpdateDockBadges=function(){var r=oldBadges.apply(this,arguments);setTimeout(updateNotificationBadge,20);return r;};
  }
})();

/* Hero Hub v94 - premium dashboard system helpers */
(function(){
  if(window.hh94PremiumDesignInit)return;
  window.hh94PremiumDesignInit=true;
  function isMobile(){return window.matchMedia&&window.matchMedia('(max-width: 720px)').matches&&!document.body.classList.contains('hh-desktop-ui');}
  function userRole(){
    try{
      var u=(typeof hh50GetUser==='function'?hh50GetUser():null)||window.currentUser||window.authUser||(typeof authUser!=='undefined'?authUser:null)||{};
      return String(u.role||'employee').toLowerCase();
    }catch(e){return 'employee';}
  }
  function insertLabel(beforeEl,id,text){
    if(!beforeEl||document.getElementById(id))return;
    var label=document.createElement('div');
    label.id=id;
    label.className='hh94-section-label';
    label.textContent=text;
    beforeEl.parentNode.insertBefore(label,beforeEl);
  }
  function enhanceEmpty(el,title,body){
    if(!el||el.dataset.hh94Empty==='1')return;
    var raw=(el.textContent||'').trim();
    if(!raw||/No assigned assets|No recent activity|No certification alerts|No pending actions|No maintenance due|No PTO|No upcoming/i.test(raw)){
      el.dataset.hh94Empty='1';
      el.innerHTML='<div class="hh94-empty-state"><b>'+title+'</b><span>'+body+'</span></div>';
    }
  }
  function apply(){
    if(!isMobile())return;
    var home=document.getElementById('home');
    var dash=document.getElementById('employee-dashboard');
    if(!home||!dash)return;
    home.dataset.hh94Role=userRole();
    insertLabel(document.getElementById('hh-mobile-ops-snapshot'),'hh94-label-ops','Operations');
    insertLabel(document.querySelector('.hh-v18-quick-actions'),'hh94-label-command','Command Bar');
    insertLabel(document.querySelector('.ed-grid'),'hh94-label-actions','Action Center');
    insertLabel(document.querySelector('.hh-v36-weather-row'),'hh94-label-intel','Intelligence');
    insertLabel(document.getElementById('hh-mobile-recognition-widget'),'hh94-label-engage','Engagement');
    var firstSecondary=document.querySelector('.hh-v23-secondary-grid');
    insertLabel(firstSecondary,'hh94-label-workspace','Workspace');
    enhanceEmpty(document.getElementById('hh-v23-my-assets'),'No assets assigned','Equipment checked out to you will appear here.');
    enhanceEmpty(document.getElementById('hh-v23-hero-feed'),'No recent activity','Announcements, recognition, and milestones will appear here.');
    enhanceEmpty(document.getElementById('hh-v23-cert-list'),'No certification alerts','Expiring certifications from employee profiles will appear here.');
    enhanceEmpty(document.getElementById('action-required'),'All clear','Pending acknowledgments, PTO requests, and urgent actions will appear here.');
    enhanceEmpty(document.getElementById('maintenance-alerts'),'Maintenance clear','Asset maintenance and repair alerts will appear here.');
    try{ if(window.hh92UpdateDashboardSummaries) window.hh92UpdateDashboardSummaries(); }catch(e){}
  }
  document.addEventListener('DOMContentLoaded',function(){setTimeout(apply,300);setTimeout(apply,1200);setTimeout(apply,3200);});
  window.addEventListener('resize',function(){setTimeout(apply,120);});
  var old=window.employeeDashboardLoad;
  if(typeof old==='function'){
    window.employeeDashboardLoad=function(){var r=old.apply(this,arguments);setTimeout(apply,450);setTimeout(apply,1700);return r;};
  }
})();

/* Hero Hub v95 - wrap mobile accordions into one native surface */
(function(){
  if(window.hh95AccordionSurfaceInit)return;
  window.hh95AccordionSurfaceInit=true;
  function isMobile(){return window.matchMedia&&window.matchMedia('(max-width: 720px)').matches&&!document.body.classList.contains('hh-desktop-ui');}
  var targets={
    'ops-weather-card':true,
    'manager-command-center':true,
    'admin-summary-card':true,
    'hh-v36-weather-forecast-card':true
  };
  function sync(shell, header, panel){
    var open=header.getAttribute('aria-expanded')==='true' && !panel.classList.contains('hh74-collapsed');
    shell.classList.toggle('hh95-expanded',open);
    shell.classList.toggle('hh95-collapsed',!open);
  }
  function wrapOne(header){
    if(!header||header.dataset.hh95Wrapped==='1')return;
    var panel=header.nextElementSibling;
    if(!panel||!targets[panel.id])return;
    header.dataset.hh95Wrapped='1';
    var shell=document.createElement('section');
    shell.className='hh95-accordion-shell';
    shell.setAttribute('data-hh95-panel',panel.id);
    header.parentNode.insertBefore(shell,header);
    shell.appendChild(header);
    shell.appendChild(panel);
    sync(shell,header,panel);
    try{
      var observer=new MutationObserver(function(){sync(shell,header,panel);});
      observer.observe(header,{attributes:true,attributeFilter:['aria-expanded']});
      observer.observe(panel,{attributes:true,attributeFilter:['class']});
    }catch(e){}
  }
  function init(){
    if(!isMobile())return;
    Array.prototype.slice.call(document.querySelectorAll('#home .hh74-collapse-toggle')).forEach(wrapOne);
  }
  document.addEventListener('DOMContentLoaded',function(){setTimeout(init,450);setTimeout(init,1200);});
  window.addEventListener('resize',function(){setTimeout(init,120);});
  window.addEventListener('orientationchange',function(){setTimeout(init,260);});
  var old=window.employeeDashboardLoad;
  if(typeof old==='function'){
    window.employeeDashboardLoad=function(){var r=old.apply(this,arguments);setTimeout(init,350);setTimeout(init,1000);return r;};
  }
})();
