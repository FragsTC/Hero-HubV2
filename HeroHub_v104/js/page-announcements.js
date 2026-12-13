// Hero HQ Announcements, redesigned: a clean feed of cards (pinned first, urgent stands out), "New announcement"
// pop-up for managers, a slim notifications banner. Replaces annRender from preload.js; posting, receipts,
// acknowledgments, pin and delete still go through the same functions.
(function(){
  'use strict';
  var esc = function(v){ return annHtmlEscape(v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 18) : ''; };
  var open = {};
  function when(ts){
    var d = new Date(ts || Date.now()), diff = (Date.now() - d) / 1000;
    if(diff < 60) return 'just now'; if(diff < 3600) return Math.floor(diff / 60) + 'm ago'; if(diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    if(diff < 7 * 86400) return d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function initials(n){ return String(n || 'T').trim().split(/\s+/).slice(0, 2).map(function(x){ return x[0] || ''; }).join('').toUpperCase(); }
  function canEdit(ann){ return typeof window.annCanEdit === 'function' && window.annCanEdit(ann); }
  // "Edited" beside the time: the database stamps editedAt / editedBy whenever the words of a post change.
  function edited(ann){
    if(!ann.editedAt) return '';
    return ' · <span class="ann-edited" title="' + esc('Edited' + (ann.editedBy ? ' by ' + ann.editedBy : '') + ', ' + when(ann.editedAt)) + '">Edited</span>';
  }
  // Reactions under a post: the Team Chat set and chip look. The emoji toggles yours; the count shows who (a hover
  // lists them, a tap opens the list).
  function reactRow(ann){
    var by = ann.reactions || {}, set = window.annReactEmojis ? window.annReactEmojis() : [];
    var keys = set.filter(function(e){ return (by[e] || []).length; });
    Object.keys(by).forEach(function(e){ if(keys.indexOf(e) < 0 && (by[e] || []).length) keys.push(e); });
    var id = esc(ann.id), expired = annIsExpired(ann);
    // A hidden (expired) post takes no new reactions (the database refuses them from techs).
    if(expired && !keys.length) return '';
    return '<div class="ann-react" data-no-tc>' + keys.map(function(em){
      var who = by[em], names = who.map(function(w){ return w.name; }), mine = !!(window.annMyReaction && window.annMyReaction(ann, em));
      return '<span class="ann-rc' + (mine ? ' is-mine' : '') + '"><button type="button" class="ann-rc-em" data-ann-react="' + id + '" data-em="' + esc(em) + '" aria-pressed="' + mine + '" aria-label="' + (mine ? 'Take back your ' : 'React with ') + esc(em) + '">' + esc(em) + '</button>'
        + '<button type="button" class="ann-rc-n" data-ann-who="' + id + '" data-em="' + esc(em) + '" title="' + esc(names.join(', ')) + '" aria-label="' + who.length + ' ' + esc(em) + ': ' + esc(names.join(', ')) + '">' + who.length + '</button></span>';
    }).join('') + (expired ? '' : '<button type="button" class="ann-rc-add" data-ann-react-add="' + id + '" aria-label="Add Reaction" title="Add Reaction">' + ic('mood-smile', 18) + '</button>') + '</div>';
  }
  function editBtn(ann, label){
    if(!canEdit(ann)) return '';
    return '<button type="button" data-ann-edit="' + esc(ann.id) + '" title="Edit" aria-label="Edit"' + (label ? '' : ' class="m-icon-btn"') + '>' + ic('edit', label ? 16 : 18) + (label ? 'Edit' : '') + '</button>';
  }
  function receipts(ann){
    if(!annIsAdmin()) return '';
    var poster = String(ann.author || '').toLowerCase();
    var not = function(n){ return String(n).toLowerCase() !== poster; };
    var expected = annExpectedUsers().filter(not), read = annReadNames(ann).filter(not), ack = annAckNames(ann).filter(not);
    var unread = expected.filter(function(n){ return read.indexOf(n) < 0; });
    var pct = expected.length ? Math.round(read.length / expected.length * 100) : 0;
    return '<details class="ann-rx"><summary><span class="ann-rx-bar"><i style="width:' + pct + '%"></i></span>Seen by ' + read.length + ' of ' + expected.length + (ann.requireAck ? ' · confirmed ' + ack.length : '') + '</summary>'
      + '<div class="ann-rx-body"><div><b>Seen</b>' + (read.length ? esc(read.join(', ')) : 'Nobody yet') + '</div><div><b>Not yet</b>' + (unread.length ? esc(unread.join(', ')) : 'Everyone has seen it') + '</div></div></details>';
  }
  function card(ann, i){
    var key = annUserKey(annCurrentUser()), pr = ann.priority || 'normal', isNew = (ann.ts || 0) > annLastSeen;
    var acked = !!(ann.acks && ann.acks[key]), expired = annIsExpired(ann), body = String(ann.body || ''), long = body.length > 280 || body.split('\n').length > 5;
    var chip = pr === 'urgent' ? '<span class="ann-chip is-urgent">Urgent</span>' : pr === 'important' ? '<span class="ann-chip is-important">Important</span>' : '';
    return '<article class="ann-card is-' + esc(pr) + (ann.pinned ? ' is-pinned' : '') + (expired ? ' is-expired' : '') + '" style="--i:' + i + '" data-key="' + esc(ann.id) + '">'
      + '<header><span class="m-avatar ann-av">' + esc(initials(ann.author)) + '</span><div class="ann-who"><strong>' + esc(ann.author || 'Team') + '</strong><span>' + when(ann.ts) + edited(ann) + (isNew ? ' · <b class="ann-new-dot">New</b>' : '') + '</span></div>'
      + '<div class="ann-chips">' + chip + (ann.pinned ? '<span class="ann-chip is-pin">' + ic('pin', 14) + 'Pinned</span>' : '') + (expired ? '<span class="ann-chip">Hidden (expired)</span>' : '') + '</div>'
      + (annIsAdmin() ? '<div class="ann-tools">' + editBtn(ann) + '<button type="button" class="m-icon-btn" title="' + (ann.pinned ? 'Unpin' : 'Pin to top') + '" aria-label="' + (ann.pinned ? 'Unpin' : 'Pin to top') + '" onclick="annTogglePin(\'' + esc(ann.id) + '\')">' + ic('pin', 18) + '</button><button type="button" class="m-icon-btn is-danger" title="Delete" aria-label="Delete" onclick="annDelete(\'' + esc(ann.id) + '\')">' + ic('trash', 18) + '</button></div>' : '')
      + '</header><h3>' + esc(ann.title) + '</h3>'
      + '<div class="ann-text' + (long && !open[ann.id] ? ' is-clamped' : '') + '">' + esc(body) + '</div>'
      + (long ? '<button type="button" class="ann-more-btn" onclick="annToggleMore(\'' + esc(ann.id) + '\')">' + (open[ann.id] ? 'Show Less' : 'Read More') + '</button>' : '')
      + (ann.requireAck ? (acked ? '<div class="ann-done">' + ic('check-circle', 18) + 'You confirmed you read this</div>' : '<button type="button" class="btn-primary ann-ack-btn" onclick="annAcknowledge(\'' + esc(ann.id) + '\')">' + ic('check', 18) + 'Got It</button>') : '')
      + reactRow(ann)
      + (ann.expiresTs && !expired ? '<div class="ann-exp">Hides after ' + new Date(ann.expiresTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + '</div>' : '')
      + receipts(ann) + '</article>';
  }
  window.annToggleMore = function(id){ open[id] = !open[id]; window.annRender(); };

  // ---- Phones and small tablets (under 1024 px): the pinned post is the blue page hero (js/page-hero.js), with who has
  // seen it as a row of initials and Got it; every other post is a card with a coloured tag that opens on a tap. ----
  var acked = {};   // posts confirmed on this device just now: the initials pop in once
  function phone(){ return !!(window.hqHero && window.hqHero.phone()); }
  function heroHost(){
    var h = document.getElementById('pgx-ann-hero'); if(h) return h;
    var top = document.querySelector('#announcements .ann-top'); if(!top) return null;
    h = document.createElement('div'); h.id = 'pgx-ann-hero'; top.parentNode.insertBefore(h, top);
    return h;
  }
  var TAG = { urgent: ['Urgent', 'is-peach'], important: ['Important', 'is-butter'], normal: ['Update', 'is-sky'] };
  function tagOf(ann){ return TAG[ann.priority] || TAG.normal; }
  function seenOf(ann){
    var poster = String(ann.author || '').toLowerCase(), not = function(n){ return String(n).toLowerCase() !== poster; };
    var expected = annExpectedUsers().filter(not), read = annReadNames(ann).filter(not);
    return { read: read, expected: expected, unread: expected.filter(function(n){ return read.indexOf(n) < 0; }) };
  }
  function adminTools(ann, cls){
    if(!annIsAdmin()) return '';
    var id = esc(ann.id);
    return '<span class="' + cls + '">' + editBtn(ann, false).replace(' class="m-icon-btn"', '') + '<button type="button" title="' + (ann.pinned ? 'Unpin' : 'Pin to top') + '" aria-label="' + (ann.pinned ? 'Unpin' : 'Pin to top') + '" onclick="annTogglePin(\'' + id + '\')">' + ic('pin', 18) + '</button>'
      + '<button type="button" class="is-danger" title="Delete" aria-label="Delete" onclick="annDelete(\'' + id + '\')">' + ic('trash', 18) + '</button></span>';
  }
  // "today", "yesterday", "Tue" this week, else "Nov 30"
  function dayWord(ts, cap){
    var d = new Date(ts || Date.now()), t = new Date(); t.setHours(0, 0, 0, 0); var k = new Date(d); k.setHours(0, 0, 0, 0);
    var n = Math.round((t - k) / 864e5), w = n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return cap ? w.charAt(0).toUpperCase() + w.slice(1) : w;
  }
  function hides(ann){ return ann.expiresTs && !annIsExpired(ann) ? 'Hides after ' + new Date(ann.expiresTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }
  function heroHtml(ann){
    var key = annUserKey(annCurrentUser()), me = annCurrentUser(), mine = !!(ann.acks && ann.acks[key]), t = tagOf(ann), admin = annIsAdmin();
    var body = String(ann.body || ''), long = body.length > 220 || body.split('\n').length > 4, expired = annIsExpired(ann);
    var row = '', s = admin ? seenOf(ann) : null, more = !!open['seen-' + ann.id];
    if(admin){
      var names = s.read.slice(0, 4);
      if(acked[ann.id] && names.indexOf(me) < 0) names = names.slice(0, 3).concat(me);
      row = (names.length ? '<span class="pgx-stk" aria-hidden="true">' + names.map(function(n, i){ return '<span class="' + (acked[ann.id] && n === me ? 'pgx-pop' : '') + '" style="--i:' + i + '">' + esc(initials(n)) + '</span>'; }).join('') + '</span>' : '')
        + '<button type="button" class="pgx-seen-n" aria-expanded="' + more + '" data-ann-seen="' + esc(ann.id) + '">Seen by ' + s.read.length + ' of ' + s.expected.length + '</button>';
    } else {
      row = mine ? '<span class="pgx-stk" aria-hidden="true"><span class="' + (acked[ann.id] ? 'pgx-pop' : '') + '">' + esc(initials(me)) + '</span></span><small>You’ve read this</small>' : '<small>From ' + esc(ann.author || 'the office') + '</small>';
    }
    if(ann.requireAck && !mine) row += '<button type="button" class="pgx-gotit" data-ann-got="' + esc(ann.id) + '">Got It</button>';
    // Who has seen it, when it hides, and (admins) pin and delete open under "Seen by".
    var panel = admin && more ? '<div class="pgx-seen-who"><div><b>Seen</b>' + (s.read.length ? esc(s.read.join(', ')) : 'Nobody yet') + '</div><div><b>Not yet</b>' + (s.unread.length ? esc(s.unread.join(', ')) : 'Everyone has seen it') + '</div>'
        + (ann.requireAck ? (function(c){ return '<div><b>Confirmed they read it</b>' + (c.length ? esc(c.join(', ')) : 'Nobody yet') + '</div>'; })(annAckNames(ann).filter(function(n){ return String(n).toLowerCase() !== String(ann.author || '').toLowerCase(); })) : '')
        + '<div><b>Posted</b>' + esc(ann.author || 'Team') + ' · ' + when(ann.ts) + (hides(ann) ? ' · ' + hides(ann) : '') + '</div>'
        + '<div class="pgx-pin-acts">' + editBtn(ann, true) + '<button type="button" onclick="annTogglePin(\'' + esc(ann.id) + '\')">' + ic('pin', 16) + (ann.pinned ? 'Unpin' : 'Pin to top') + '</button><button type="button" onclick="annDelete(\'' + esc(ann.id) + '\')">' + ic('trash', 16) + 'Delete</button></div></div>' : '';
    return window.hqHero({ icon: 'speakerphone', title: 'Announcements', sub: (expired ? 'Hidden (expired)' : (ann.pinned ? 'Pinned ' : 'Posted ') + dayWord(ann.ts)) + (ann.editedAt ? ' · Edited' : ''), cls: 'pgx-ann-hero', body:
      '<div class="pgx-pin" data-key="' + esc(ann.id) + '"><span class="pgh-chip' + (ann.priority === 'urgent' ? ' red' : '') + '">' + t[0] + '</span>'
      + '<h2>' + esc(ann.title) + '</h2><p class="pgx-pin-text' + (long && !open[ann.id] ? ' is-clamped' : '') + '">' + esc(body) + '</p>'
      + (long ? '<button type="button" class="pgx-pin-more" onclick="annToggleMore(\'' + esc(ann.id) + '\')">' + (open[ann.id] ? 'Show Less' : 'Read More') + '</button>' : '')
      + reactRow(ann) + '<div class="pgx-seen">' + row + '</div>' + panel + '</div>' });
  }
  // A post: a soft panel (css/pp-cards-time.css). The row says Urgent or Important when it is, the day and who has seen
  // it; a tap opens the text, Got it, pin and delete, and receipts.
  var PEM = { urgent: ['Urgent', ''], important: ['Important', 'is-y'] };
  function phoneCard(ann, i){
    var key = annUserKey(annCurrentUser()), isOpen = !!open[ann.id], expired = annIsExpired(ann);
    var mine = !!(ann.acks && ann.acks[key]), s = annIsAdmin() ? seenOf(ann) : null, em = PEM[ann.priority];
    var line = [dayWord(ann.ts, true), expired ? 'hidden (expired)' : s ? 'seen by ' + s.read.length : 'from ' + (ann.author || 'the office')];
    if(ann.requireAck && !mine && !expired) line = ['Confirm you read it', dayWord(ann.ts)];
    if(ann.pinned) line.unshift('Pinned');
    var sub = (em ? '<em class="' + em[1] + '">' + em[0] + '</em>, ' : '') + esc(line.join(', ').replace(/^./, function(c){ return em ? c.toLowerCase() : c; }));
    return '<article class="pc-r pgx-nw' + (isOpen ? ' is-open' : '') + (expired ? ' is-expired' : '') + '" style="--i:' + i + '" data-key="' + esc(ann.id) + '">'
      + '<button type="button" class="pgx-nw-head" aria-expanded="' + isOpen + '" data-ann-open="' + esc(ann.id) + '"><span class="pc-ic ann-pic is-' + esc(ann.priority || 'normal') + '" aria-hidden="true">' + ic(ann.pinned ? 'pin' : 'speakerphone', 20) + '</span>'
      + '<span class="pc-t"><b>' + esc(ann.title) + '</b><span>' + sub + '</span></span>' + ic('chevron-down', 18) + '</button>'
      + (isOpen ? '<div class="pgx-nw-body"><div class="pgx-nw-text">' + esc(ann.body || '') + '</div>'
        + (ann.requireAck ? (mine ? '<div class="ann-done">' + ic('check-circle', 18) + 'You confirmed you read this</div>' : '<button type="button" class="btn-primary ann-ack-btn" onclick="annAcknowledge(\'' + esc(ann.id) + '\')">' + ic('check', 18) + 'Got It</button>') : '')
        + reactRow(ann)
        + '<div class="pgx-nw-foot"><small>' + esc(ann.author || 'Team') + ' · ' + when(ann.ts) + edited(ann) + (hides(ann) ? ' · ' + hides(ann) : '') + '</small>' + adminTools(ann, 'pgx-nw-tools') + '</div>' + receipts(ann) + '</div>' : '')
      + '</article>';
  }
  // The news list as one Hero card: a headline (how many need you to confirm, or are new), a dot legend by priority.
  function listHead(list){
    var key = annUserKey(annCurrentUser());
    var confirm = list.filter(function(a){ return a.requireAck && !(a.acks && a.acks[key]) && !annIsExpired(a); }).length;
    var fresh = list.filter(function(a){ return (a.ts || 0) > annLastSeen; }).length;
    var n = function(p){ return list.filter(function(a){ return (a.priority || 'normal') === p; }).length; };
    var lg = [['is-r', n('urgent'), 'urgent'], ['is-y', n('important'), 'important'], ['', n('normal'), n('normal') === 1 ? 'update' : 'updates']].filter(function(x){ return x[1] > 0; });
    return '<div class="pc-h">' + (confirm ? confirm + ' <small>to confirm</small>' : fresh ? fresh + ' <small>new</small>' : list.length + ' <small>' + (list.length === 1 ? 'post' : 'posts') + '</small>') + '</div>'
      + (lg.length ? '<div class="pc-lg">' + lg.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + ' ' + x[2] + '</span>'; }).join('') + '</div>' : '');
  }
  function phoneRender(feed, items){
    var host = heroHost(); if(!host) return;
    var admin = annIsAdmin();
    if(!items.length){
      if(!annLoaded && window.authUser){
        host.innerHTML = window.hqHero({ icon: 'speakerphone', title: 'Announcements', sub: 'Loading the latest posts', cls: 'pgx-ann-hero' });
        if(window.hhSkeleton && !feed.querySelector('.m-skel-list')) hhSkeleton(feed, 3);
        return;
      }
      host.innerHTML = window.hqHero({ icon: 'speakerphone', title: 'Announcements', sub: 'Nothing pinned', cls: 'pgx-ann-hero', body:
        '<div class="pgh-big pgx-ann-none">All quiet</div><div class="pgh-sub">' + (admin ? 'Post news, schedule changes or reminders for the whole team.' : 'Company news will show up here.') + '</div>'
        + (admin ? '<button type="button" class="pgh-btn" data-ann-empty-new>' + ic('pen-new', 20) + 'Post an announcement</button>' : '') });
      feed.innerHTML = '';
      return;
    }
    var top = items.filter(function(a){ return a.pinned && !annIsExpired(a); })[0] || items.filter(function(a){ return !annIsExpired(a); })[0] || items[0];
    var animate = !host.querySelector('.pgh');
    host.innerHTML = heroHtml(top);
    if(!animate){ var h = host.querySelector('.pgh'); if(h) h.classList.add('pgx-still'); }
    var rest = items.filter(function(a){ return a !== top; }), list = !feed.querySelector('.pgx-nw');
    feed.innerHTML = rest.length ? '<section class="pc pc-b ann-pc" aria-label="More announcements"><div class="pc-top"><span class="pc-l">More announcements</span></div>' + listHead(rest)
      + '<div class="pc-rows pgx-nw-list' + (list ? ' is-in' : '') + '">' + rest.map(phoneCard).join('') + '</div></section>' : '';
    var me = annUserKey(annCurrentUser());
    Object.keys(acked).forEach(function(k){ var a = items.filter(function(x){ return x.id === k; })[0]; if(!a || (a.acks && a.acks[me])) delete acked[k]; });
  }
  // Taps on the phone cards and the hero: open a post, Got it, who has seen it, the empty-state Post button.
  document.addEventListener('click', function(e){
    var t = e.target, scr = t.closest && t.closest('#announcements'); if(!scr) return;
    var b = t.closest('[data-ann-react]');
    if(b){ window.annReact(b.getAttribute('data-ann-react'), b.getAttribute('data-em')); return; }
    b = t.closest('[data-ann-who]');
    if(b){ whoSheet(b.getAttribute('data-ann-who'), b.getAttribute('data-em')); return; }
    b = t.closest('[data-ann-react-add]');
    if(b){ e.stopPropagation(); openPicker(b.getAttribute('data-ann-react-add'), b); return; }
    b = t.closest('[data-ann-edit]');
    if(b){ var ea = find(b.getAttribute('data-ann-edit')); if(ea) window.annOpenComposer(ea); return; }
    b = t.closest('[data-ann-got]');
    if(b){ var id = b.getAttribute('data-ann-got'); acked[id] = 1; b.disabled = true; window.annAcknowledge(id); return; }
    b = t.closest('[data-ann-seen]');
    if(b){ var k = 'seen-' + b.getAttribute('data-ann-seen'); open[k] = !open[k]; window.annRender(); return; }
    if(t.closest('[data-ann-empty-new]')){ window.annOpenComposer(); return; }
    var card = t.closest('.pgx-nw');
    if(!card || (t.closest('button, a, summary, details, input') && !t.closest('[data-ann-open]'))) return;
    var cid = card.getAttribute('data-key'); open[cid] = !open[cid]; window.annRender();
  });
  if(window.matchMedia){ var mq = window.matchMedia('(max-width: 1023px)'), again = function(){ if(window.annRender) window.annRender(); };
    if(mq.addEventListener) mq.addEventListener('change', again); else if(mq.addListener) mq.addListener(again); }
  // The phone's floating button reads "Post", as in the redesign; on wider screens the page's own button stays.
  document.addEventListener('DOMContentLoaded', function(){
    if(typeof window.hhFab === 'function') window.hhFab('announcements', { label: 'Post', icon: 'plus', show: function(){ var b = document.getElementById('ann-new-btn'); return !!(b && !b.hidden); }, run: function(){ if(window.annOpenComposer) window.annOpenComposer(); } });
  });

  // Who reacted: every emoji on the post with the names, the tapped one first.
  function whoSheet(id, first){
    var ann = find(id); if(!ann || typeof window.hhSheet !== 'function') return;
    var by = ann.reactions || {}, set = window.annReactEmojis ? window.annReactEmojis() : [];
    var keys = set.filter(function(e){ return (by[e] || []).length; });
    Object.keys(by).forEach(function(e){ if(keys.indexOf(e) < 0 && (by[e] || []).length) keys.push(e); });
    if(first && keys.indexOf(first) > 0){ keys.splice(keys.indexOf(first), 1); keys.unshift(first); }
    if(!keys.length) return;
    window.hhSheet({ title: 'Reactions', body: '<ul class="ann-who-list" data-no-tc>' + keys.map(function(em){
      var who = by[em];
      return '<li><span class="ann-who-em" aria-hidden="true">' + esc(em) + '</span><div><b>' + who.length + (who.length === 1 ? ' person' : ' people') + '</b><span>' + esc(who.map(function(w){ return w.name; }).join(', ')) + '</span></div></li>';
    }).join('') + '</ul>' });
  }
  // The emoji picker looks and works like Team Chat's (its .tc-react-picker style and set); Team Chat's own element
  // lives inside the chat pane, so the posts get one of their own on <body>.
  var pickFor = null, pickAt = 0;
  function picker(){
    var p = $('ann-react-picker'); if(p) return p;
    p = document.createElement('div'); p.id = 'ann-react-picker'; p.className = 'tc-react-picker ann-react-picker';
    p.setAttribute('role', 'group'); p.setAttribute('aria-label', 'Pick a Reaction'); p.setAttribute('data-no-tc', '');
    document.body.appendChild(p); return p;
  }
  function closePicker(){ var p = $('ann-react-picker'); if(p) p.classList.remove('open'); pickFor = null; }
  function openPicker(id, btn){
    var p = picker(), ann = find(id); if(!ann) return;
    if(pickFor === id){ closePicker(); return; }
    pickFor = id; p.innerHTML = '';
    (window.annReactEmojis ? window.annReactEmojis() : []).forEach(function(em){
      var b = document.createElement('button'); b.type = 'button'; b.className = 'tc-rp-em' + (window.annMyReaction(ann, em) ? ' is-mine' : '');
      b.textContent = em; b.setAttribute('aria-label', 'React with ' + em);
      b.onclick = function(e){ e.stopPropagation(); closePicker(); window.annReact(id, em); };
      p.appendChild(b);
    });
    p.classList.add('open');
    var r = btn.getBoundingClientRect(), top = r.top - 10 - p.offsetHeight; pickAt = r.top;
    if(top < 10) top = r.bottom + 10;
    p.style.top = Math.max(10, top) + 'px';
    p.style.left = Math.min(Math.max(10, r.left - 80), window.innerWidth - p.offsetWidth - 10) + 'px';
    var f = p.querySelector('button'); if(f) try{ f.focus({ preventScroll: true }); }catch(e){}
  }
  document.addEventListener('click', function(e){ if(pickFor && !e.target.closest('#ann-react-picker') && !e.target.closest('[data-ann-react-add]')) closePicker(); });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && pickFor){ var id = pickFor; closePicker(); var b = document.querySelector('[data-ann-react-add="' + id + '"]'); if(b) b.focus(); } }, true);
  // The page scrolling away from the button closes it (a scroll event left over from the tap itself does not).
  window.addEventListener('scroll', function(){
    if(!pickFor || !pickAt) return;
    var b = document.querySelector('[data-ann-react-add="' + pickFor + '"]');
    if(!b || Math.abs(b.getBoundingClientRect().top - pickAt) > 12) closePicker();
  }, true);
  window.annRender = function(){
    var feed = document.getElementById('ann-feed'), btn = document.getElementById('ann-new-btn');
    if(btn) btn.hidden = !annIsAdmin();
    if(btn && typeof saFillIcons === 'function') saFillIcons(btn.parentNode);
    window.annNotifyBanner();
    if(!feed) return;
    var items = annVisibleItems();
    if(phone()){ phoneRender(feed, items); return; }
    var hh = document.getElementById('pgx-ann-hero'); if(hh) hh.innerHTML = '';
    if(!items.length){
      if(!annLoaded && window.authUser && window.hhSkeleton){ if(!feed.querySelector('.m-skel-list')) hhSkeleton(feed, 4); return; }
      feed.innerHTML = window.hqEmpty({ icon: 'speakerphone', card: true, title: 'No announcements right now', text: annIsAdmin() ? 'Post news, schedule changes or reminders for the whole team.' : 'Company news will show up here.',
        action: annIsAdmin() ? { label: 'Post an announcement', attrs: 'data-ann-empty-new' } : null });
      var nb = feed.querySelector('[data-ann-empty-new]'); if(nb) nb.onclick = function(){ var b = document.getElementById('ann-new-btn'); if(b) b.click(); };
      return;
    }
    var pinned = items.filter(function(a){ return a.pinned; }), rest = items.filter(function(a){ return !a.pinned; }), i = 0;
    var html = (pinned.length ? '<div class="ann-group">Pinned</div>' + pinned.map(function(a){ return card(a, i++); }).join('') : '')
      + (rest.length ? (pinned.length ? '<div class="ann-group">Latest</div>' : '') + rest.map(function(a){ return card(a, i++); }).join('') : '');
    var animate = !feed.querySelector('.ann-card');
    feed.innerHTML = '<section class="pc pc-b ann-pc" aria-label="Announcements"><div class="pc-top"><span class="pc-l">Announcements</span></div>' + listHead(items)
      + '<div class="ann-stream' + (animate ? ' is-in' : '') + '">' + html + '</div></section>';
  };
  window.annNotifyBanner = function(){
    var b = document.getElementById('ann-notify-banner'); if(!b) return;
    var dismissed = false; try{ dismissed = localStorage.getItem('hq-ann-notify-dismissed') === '1' || localStorage.getItem('hh-push-wanted') === '1'; }catch(e){}
    b.hidden = dismissed || !('Notification' in window) || Notification.permission !== 'default';
    if(!b.hidden && typeof saFillIcons === 'function') saFillIcons(b);
  };
  // Status: a short line with a dot instead of a card.
  window.annSetStatus = function(txt, ok){
    var el = document.getElementById('ann-sync-status'); if(!el) return;
    el.textContent = ok ? 'Live' : (/disconnect/i.test(txt) ? 'Offline — showing the last update' : 'Connecting…');
    el.classList.toggle('is-ok', !!ok); el.classList.toggle('is-off', /disconnect/i.test(txt));
  };
  // ---- Edit: the same pop-up as posting, filled in. ----
  var editing = null, editFrom = null;
  function find(id){ return (window.annItems || []).filter(function(a){ return a.id === id; })[0] || null; }
  function $(id){ return document.getElementById(id); }
  function ymd(ts){ var d = new Date(ts); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function setPrio(v){ var r = document.querySelector('input[name="ann-prio"][value="' + v + '"]'); if(r) r.checked = true; var sel = $('ann-priority'); if(sel) sel.value = v; }
  var NEW_HEAD = null, NEW_BTN = null;
  function setMode(edit){
    var h = $('ann-compose-title'), btn = document.querySelector('#ann-post-form .ann-post-btn');
    if(h && NEW_HEAD == null) NEW_HEAD = h.textContent;
    if(btn && NEW_BTN == null) NEW_BTN = btn.textContent;
    if(h) h.textContent = edit ? 'Edit Announcement' : NEW_HEAD;
    if(btn) btn.textContent = edit ? 'Save Changes' : NEW_BTN;
    var d = $('ann-post-form'); if(d) d.classList.toggle('is-editing', !!edit);
  }
  function clearForm(){
    ['ann-title', 'ann-body', 'ann-expires'].forEach(function(k){ var el = $(k); if(el) el.value = ''; });
    ['ann-pinned', 'ann-ack-required'].forEach(function(k){ var el = $(k); if(el) el.checked = false; });
    setPrio('normal');
  }
  function fillForm(ann){
    $('ann-title').value = ann.title || ''; $('ann-body').value = ann.body || '';
    setPrio(ann.priority || 'normal');
    $('ann-expires').value = ann.expiresTs ? ymd(ann.expiresTs) : '';
    $('ann-pinned').checked = !!ann.pinned; $('ann-ack-required').checked = !!ann.requireAck;
    var more = document.querySelector('#ann-post-form .ann-more'); if(more) more.open = !!(ann.expiresTs || ann.pinned || ann.requireAck);
  }
  // Only what changed goes to the database, so an untouched hide date keeps its exact time.
  window.annSubmitEdit = async function(){
    var ann = find(editing) || editFrom; if(!ann) return;
    var title = $('ann-title').value.trim(), body = $('ann-body').value.trim();
    if(!title || !body){ if(window.hhSnack) hhSnack('Fill in the title and the message.', { kind: 'error' }); return; }
    var exp = $('ann-expires').value, patch = {};
    if(title !== (ann.title || '')) patch.title = title;
    if(body !== String(ann.body || '').trim()) patch.body = body;
    var pr = $('ann-priority').value || 'normal'; if(pr !== (ann.priority || 'normal')) patch.priority = pr;
    if(!!$('ann-pinned').checked !== !!ann.pinned) patch.pinned = !!$('ann-pinned').checked;
    if(!!$('ann-ack-required').checked !== !!ann.requireAck) patch.requireAck = !!$('ann-ack-required').checked;
    if(exp !== (ann.expiresTs ? ymd(ann.expiresTs) : '')) patch.expiresTs = exp ? new Date(exp + 'T23:59:59').getTime() : null;
    if(!Object.keys(patch).length){ window.annCloseComposer(); return; }
    var btn = document.querySelector('#ann-post-form .ann-post-btn'); if(btn) btn.disabled = true;
    var ok = await window.annSaveEdit(ann.id, patch);
    if(btn) btn.disabled = false;
    if(ok){ window.annCloseComposer(); if(window.hhSnack) hhSnack('Announcement updated'); }
  };
  window.annOpenComposer = function(ann){
    var d = document.getElementById('ann-post-form'); if(!d) return;
    if(ann && ann.id && ann.title != null){ editing = ann.id; editFrom = ann; fillForm(ann); setMode(true); }
    else { if(editing){ editing = null; editFrom = null; clearForm(); } setMode(false); }
    if(typeof saFillIcons === 'function') saFillIcons(d);
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var t = document.getElementById('ann-title'); if(t) t.focus(); }, 60);
  };
  window.annCloseComposer = function(){
    var d = document.getElementById('ann-post-form'); if(d) d.hidden = true;
    // Leaving an edit empties the form, so the next New Announcement starts blank.
    if(editing){ editing = null; editFrom = null; clearForm(); setMode(false); }
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
  };
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ var d = document.getElementById('ann-post-form'); if(d && !d.hidden) window.annCloseComposer(); } });
  document.addEventListener('click', function(e){ if(e.target && e.target.id === 'ann-post-form') window.annCloseComposer(); });
  // After a successful post, close the pop-up and reset the priority buttons.
  var post = window.annPost;
  window.annPost = async function(){
    if(editing) return window.annSubmitEdit();
    var t = document.getElementById('ann-title'), before = t ? t.value : '';
    await post.apply(this, arguments);
    if(t && before && !t.value){ window.annCloseComposer(); var r = document.querySelector('input[name="ann-prio"][value="normal"]'); if(r) r.checked = true; var sel = document.getElementById('ann-priority'); if(sel) sel.value = 'normal'; }
  };
})();
