// Demo mode UI: the banner (persona switch, Shop TV, Exit Demo) and the Sign Out to Exit Demo swap.
(function(){
  if(!window.HQDemo) return;
  var tech = HQDemo.persona === 'tech';
  function home(){ return location.pathname + (tech ? '?demo=tech' : '?demo'); }
  function exitDemo(){ location.replace(home()); }
  // auth.js signs out and then replaces the URL with ?signedout; in the demo Sign Out just restarts the demo.
  window.authSignOut = function(){ exitDemo(); return Promise.resolve(); };

  // The chat list repaints on a timer even while its page is hidden; GSAP Flip over hidden rows ate seconds per repaint
  // and froze the demo's first half minute on phones. Skip the glide while the list isn't on screen.
  function guardMotion(){
    var m = window.hqMotion; if(!m || !m.chatBefore || m.__demoGuard) return;
    m.__demoGuard = true;
    var before = m.chatBefore;
    m.chatBefore = function(list){ return list && list.offsetParent === null ? null : before.apply(this, arguments); };
  }
  guardMotion();

  function build(){
    if(document.getElementById('hq-demo-banner') || !document.body) return;
    var b = document.createElement('div');
    b.id = 'hq-demo-banner'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Demo');
    b.innerHTML = '<span class="hqd-copy">Demo: sample data. Nothing you do here is saved.</span>' +
      '<span class="hqd-act">' +
      '<button type="button" class="hqd-b" data-demo-persona></button>' +
      '<a class="hqd-b" href="tv.html?demo" target="_blank" rel="noopener">Shop TV</a>' +
      '<button type="button" class="hqd-b" data-demo-exit>Exit Demo</button></span>';
    var pb = b.querySelector('[data-demo-persona]');
    pb.textContent = tech ? 'View as Manager' : 'View as Tech';
    pb.onclick = function(){ location.href = location.pathname + (tech ? '?demo' : '?demo=tech'); };
    b.querySelector('[data-demo-exit]').onclick = exitDemo;
    document.body.insertBefore(b, document.body.firstChild);
    document.body.classList.add('hq-demo-on');
  }

  // Relabel the account menu, settings and palette Sign Out controls.
  var LABEL = /^(logout|log out|sign out)$/i;
  function relabel(){
    var els = document.querySelectorAll('.m-menu-logout, .st-signout, button, [role="option"], [role="menuitem"], li, a');
    for(var i = 0; i < els.length; i++){
      var el = els[i];
      if(el.closest && el.closest('#hq-demo-banner')) continue;
      for(var n = el.firstChild; n; n = n.nextSibling){
        if(n.nodeType === 3 && LABEL.test(n.nodeValue.trim())) n.nodeValue = n.nodeValue.replace(LABEL, 'Exit Demo');
        else if(n.nodeType === 1 && !n.children.length && LABEL.test((n.textContent || '').trim()) && !n.querySelector('svg')) n.textContent = 'Exit Demo';
      }
    }
  }
  // Menus are drawn when opened, so look after clicks and key presses instead of watching every DOM change.
  function schedule(){ setTimeout(relabel, 40); setTimeout(relabel, 350); }

  function start(){
    build();
    document.addEventListener('click', schedule, true);
    document.addEventListener('keydown', schedule, true);
    schedule();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
