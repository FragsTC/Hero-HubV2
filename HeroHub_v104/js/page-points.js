// "How to earn points" (#points): every way to score on the leaderboard, one card each. The shop TV's QR code opens
// it (https://hero-hub-window-hero-rdu1.vercel.app/#points; js/notify.js opens the route after sign-in), and the
// leaderboard's points legend links here ([data-hq-points]). Points come from window.hqPointKinds (js/preload.js);
// the wording is the approved TV mockup's points guide.
//   window.hqPointsGuide.render()  draws the page into #pp-root (js/auth.js calls it when the page opens)
(function(){
  'use strict';
  function esc(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; }
  // In the mockup's order: [hqPointKinds key, icon, what it takes].
  var RULES = [
    ['upsell', 'dollar', 'Log it in Hero HQ. When a manager approves it you get 3, plus 1 for every $100 of work.'],
    ['asked', 'user', 'A customer asks for you when they book.'],
    ['star5', 'star', 'A customer names you in a five-star review.'],
    ['clean', 'shield-check', 'None of your jobs needed a touch-up. Needs 3 or more days worked.'],
    ['photo', 'camera', 'Your before-and-after shots get posted on our socials.'],
    ['compliment', 'chat', 'A customer calls or writes in to thank you.']
  ];
  var SUB = 'The weekly board resets Monday. The monthly race adds up every point from the 1st.';
  var EXAMPLE = 'A $650 gutter cleaning is approved: 3 + 6 = <b>9 points</b>. The customer then names you in a five-star review: <b>14 points</b>.';
  var FINE = ['If an approved upsell is later rejected, its points come off.', 'A shared job’s points go to whoever logged it.', 'Dollar amounts never show on the TV.'];
  // Each card's glow follows the kind's leaderboard colour (css/pp-cards.css tones: g green, y amber, b blue, p peach).
  var TONE = { '--m-success': 'g', '--m-warning': 'y', '--m-info': 'b', '--m-error': 'p', '--m-secondary': 'g' };
  function kind(k){ return (window.hqPointKinds || []).filter(function(x){ return x[0] === k; })[0] || null; }

  var CSS = [
    '.pp{max-width:1080px;margin:0 auto;padding:0 0 32px;font-family:var(--m-font,Inter,sans-serif)}',
    '.pp-hh{margin:18px 0 0;font-size:27px;line-height:1.15;letter-spacing:-.02em;font-weight:800;color:#fff}',
    '.pp-head{display:none}',
    '.pp-ic{width:44px;height:44px;border-radius:var(--m-radius-md,12px);display:grid;place-items:center;background:var(--pp-bg,var(--m-surface-2));color:var(--pp-fg,var(--m-text-2))}',
    '.pp-ic svg{width:22px;height:22px}',
    '.pp-go{display:flex;justify-content:center;margin:16px 0 0}',
    '.pp-go .btn-primary{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 24px;border:0;border-radius:30px;font-size:15px;font-weight:600;cursor:pointer;width:100%}',
    '.pp-go .btn-primary svg{width:20px;height:20px}',
    '@media (min-width:600px){.pp-go .btn-primary{width:auto}}',
    '@media (min-width:1024px){',
    ' .pp{padding-top:8px}',
    ' .pp-head{display:flex;align-items:center;gap:16px;background:var(--m-surface);border:1px solid var(--m-border);border-radius:var(--m-radius,24px);box-shadow:var(--m-shadow);padding:24px;margin:0 0 16px}',
    ' .pp-head .pp-ic{width:52px;height:52px;background:var(--m-primary-light);color:var(--m-primary-text)}',
    ' .pp-head h2{margin:0;font-size:22px;line-height:1.25;font-weight:700;color:var(--m-text);letter-spacing:-.01em}',
    ' .pp-head p{margin:4px 0 0;font-size:14px;line-height:1.5;color:var(--m-text-2)}',
    '}',
    // The leaderboard legend's link here (js/page-leaderboard.js).
    'a[data-hq-points]{color:var(--m-primary-text);font-weight:600;text-decoration:none;font-size:14px}',
    'a[data-hq-points]:hover{text-decoration:underline}',
    'a[data-hq-points]:focus-visible{outline:2px solid var(--m-primary);outline-offset:2px;border-radius:4px}',
    '.lb-why-h a[data-hq-points]{font-size:inherit}',
    '.lb-why-h a.lb-why-more{float:right;font-size:13px;margin-left:12px}',
    // On the blue leaderboard hero (both themes) the link is white and underlined, like the hero's other text.
    '.lb-hero a[data-hq-points]{color:#fff;text-decoration:underline;text-underline-offset:3px}',
    '.lb-hero a[data-hq-points]:focus-visible{outline-color:#fff}',
    // As the corner link pill of the leaderboard's Ways to earn points card.
    'a.pc-go[data-hq-points]{font-size:13px;text-decoration:none}'
  ].join('\n');
  function style(){
    if(document.getElementById('pp-css')) return;
    var s = document.createElement('style'); s.id = 'pp-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  // Home-style cards (css/pp-cards.css; layout in css/pp-cards-score.css): the way to score as the label, its icon on
  // the right, the points as the one big headline and what it takes underneath.
  function card(r){
    var k = kind(r[0]); if(!k) return '';
    var up = r[0] === 'upsell';
    return '<li class="pc pc-' + (TONE[k[3]] || 'b') + ' pp-card"><div class="pc-top"><b class="pc-l pp-name">' + esc(k[1]) + '</b><span class="pc-ic" aria-hidden="true">' + ic(r[1], 20) + '</span></div>'
      + '<div class="pc-h" aria-label="' + esc(up ? k[2] + ' points plus 1 for every $100' : k[2] + ' points') + '"><span class="pp-badge">' + esc(String(k[2])) + '</span> <small>' + (up ? 'points, plus 1 per $100' : 'points') + '</small></div>'
      + '<p class="pc-s pp-what">' + esc(r[2]) + '</p></li>';
  }
  function render(){
    var root = document.getElementById('pp-root'); if(!root) return;
    if(window.hqPointsReact && window.hqPointsReact()) return;   // the React page (src/points) draws instead
    style();
    var hero = window.hqHero ? window.hqHero({ icon: 'star', title: 'Points', sub: 'Leaderboard', label: 'How to earn points',
      body: '<h2 class="pp-hh">How to earn points</h2><p class="pgh-sub">' + esc(SUB) + '</p>' }) : '';
    root.innerHTML = hero
      + '<div class="pp-head"><span class="pp-ic" aria-hidden="true">' + ic('star', 24) + '</span><div><h2>How to earn points</h2><p>' + esc(SUB) + '</p></div></div>'
      + '<ul class="pp-grid" aria-label="Ways to earn points">' + RULES.map(card).join('') + '</ul>'
      + '<section class="pc pc-b pp-ex" aria-label="Example"><div class="pc-top"><span class="pc-l">Example</span></div><div class="pc-h">14 <small>points</small></div><p class="pc-s">' + EXAMPLE + '</p></section>'
      + '<section class="pc pc-b pp-fine" aria-label="Good to know"><div class="pc-top"><span class="pc-l">Good to know</span></div><ul class="pc-rows">' + FINE.map(function(f){ return '<li class="pc-r"><span class="pc-ic" aria-hidden="true">' + ic('info', 20) + '</span><span>' + esc(f) + '</span></li>'; }).join('') + '</ul></section>'
      + '<div class="pp-go"><button type="button" class="btn-primary" data-pp-stats>' + ic('trophy', 20) + '<span>See my stats</span></button></div>';
  }
  window.hqPointsGuide = { render: render };

  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('[data-pp-stats], [data-hq-points]'); if(!t || typeof window.goTo !== 'function') return;
    e.preventDefault();
    window.goTo(t.hasAttribute('data-pp-stats') ? 'leaderboard' : 'points');
  });
  // A #points link followed while the app is open (a signed-in person scans the TV's code with the app open).
  window.addEventListener('hashchange', function(){
    if(location.hash !== '#points' || !window.authUser || typeof window.goTo !== 'function') return;
    try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){}
    window.goTo('points');
  });
  style();
  var s = document.getElementById('points'); if(s && s.classList.contains('active')) render();
})();
