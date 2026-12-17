// Personal Hero Club quote pages.
//
// On the Hero Club page, once a home size is picked, the "Send as a Personal Page" card turns the prices on screen
// into a private link: heroclub-membership.netlify.app/q/<code>. The quote is saved in public.hub_hc_quotes by
// hero_club_quote_create (managers only); the customer's page loads it with hero_club_quote_get and sends the usual
// Hero Club request, which lands in New leads on Tim's board. Prices are saved with the quote, so a link never changes
// after it is sent. See docs/migrations/20261217190000_hero_club_quotes.sql.
(function () {
  var SITE = 'https://heroclub-membership.netlify.app/q/';
  var TIERS = ['bronze', 'silver', 'gold'];
  var NAMES = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
  var VISITS = { bronze: [2, 1, 0, 1], silver: [3, 2, 1, 1], gold: [4, 4, 2, 2] }; // gutters, exterior, interior, house wash
  var made = null, busy = false, loaded = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return '$' + Number(n).toLocaleString(); }
  function isManager() { var r = String((window.authUser && window.authUser.role) || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function client() { return window.HubDB && HubDB.client && typeof HubDB.client.rpc === 'function' ? HubDB.client : null; }
  function num(id) { var n = $(id); return n ? Math.max(0, Math.round(parseFloat(n.value) || 0)) : 0; }

  // One tier's year, down payment and monthly: 10% down, the rest over 12 months, the down payment takes the rounding.
  function split(annual) {
    var monthly = Math.round((annual - Math.round(annual * 0.10)) / 12);
    return { annual: annual, down: annual - 12 * monthly, monthly: monthly };
  }

  // The plans on screen right now, or null when there is nothing to price.
  function current() {
    var size = typeof selectedSize !== 'undefined' ? selectedSize : null; // a top-level let in app.js, not on window
    if (!size) return null;
    var plans = {};
    if (size === 'large') {
      var v = { gutters: num('cc-gutters'), ext: num('cc-ext'), int: num('cc-int'), hw: num('cc-hw') };
      for (var i = 0; i < TIERS.length; i++) {
        var m = VISITS[TIERS[i]], annual = m[0] * v.gutters + m[1] * v.ext + m[2] * v.int + m[3] * v.hw;
        if (!(annual >= 12)) return { size: size, plans: null, visit: v };
        plans[TIERS[i]] = split(annual);
      }
      return { size: size, plans: plans, visit: v };
    }
    var P = typeof PLANS !== 'undefined' ? PLANS : null;
    if (!P || !P[size]) return null;
    TIERS.forEach(function (t) { var p = P[size][t]; plans[t] = { annual: p.yearly, down: p.deposit, monthly: p.monthly }; });
    return { size: size, plans: plans, visit: null };
  }

  function msg(text, err) { var m = $('hcq-msg'); if (!m) return; m.textContent = text || ''; m.classList.toggle('err', !!err); }

  window.hcqRender = function () {
    var card = $('hcq'); if (!card) return;
    var q = current();
    card.hidden = !q || !isManager();
    if (card.hidden) return;
    var box = $('hcq-prices');
    if (!q.plans) { box.innerHTML = '<div class="hcq-tier"><span class="s">Enter the per-visit prices above to make a link.</span></div>'; }
    else {
      box.innerHTML = TIERS.map(function (t) {
        var p = q.plans[t];
        return '<div class="hcq-tier"><b>' + NAMES[t] + '</b><span class="m">' + money(p.monthly) + '/mo</span>' +
          '<div class="s">' + money(p.down) + ' down · ' + money(p.annual) + ' a year</div></div>';
      }).join('');
    }
    $('hcq-make').disabled = !q.plans || busy;
    if (!loaded) { loaded = true; load(); }
  };

  function showMade(code, name) {
    var url = SITE + code, first = String(name || '').trim().split(/\s+/)[0] || '';
    made = url;
    $('hcq-link').textContent = url;
    $('hcq-open').href = url;
    $('hcq-text').href = 'sms:?&body=' + encodeURIComponent((first ? 'Hi ' + first + ', h' : 'H') + 'ere are your Hero Club options from Window Hero, priced for your home: ' + url);
    $('hcq-made').hidden = false;
  }

  function copy(text, btn) {
    function done() { if (!btn) return; var t = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = t; }, 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { window.prompt('Copy this link', text); });
    else window.prompt('Copy this link', text);
  }

  async function make() {
    var q = current(), c = client();
    if (busy || !q || !q.plans) return;
    var name = $('hcq-name').value.replace(/\s+/g, ' ').trim();
    if (!name) { msg("Enter the customer's name.", true); $('hcq-name').focus(); return; }
    if (!c) { msg("Couldn't reach Hero HQ. Check your signal, then try again.", true); return; }
    busy = true; $('hcq-make').disabled = true; msg('Making the link…');
    try {
      var res = await c.rpc('hero_club_quote_create', {
        p_name: name, p_size: q.size, p_plans: q.plans, p_visit_prices: q.visit,
        p_phone: $('hcq-phone').value, p_email: $('hcq-email').value, p_address: $('hcq-address').value,
        p_city: $('hcq-city').value, p_state: $('hcq-state').value, p_zip: $('hcq-zip').value, p_note: $('hcq-note').value
      });
      if (res.error) throw res.error;
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      showMade(row.code, row.name);
      msg('Link ready for ' + row.name + '.');
      ['hcq-name', 'hcq-phone', 'hcq-email', 'hcq-address', 'hcq-city', 'hcq-state', 'hcq-zip', 'hcq-note'].forEach(function (id) { $(id).value = ''; });
      load();
    } catch (e) {
      msg("Couldn't make the link: " + ((e && e.message) || 'try again') + '.', true);
    } finally {
      busy = false; window.hcqRender();
    }
  }

  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  async function load() {
    var c = client(), list = $('hcq-list'); if (!c || !list) return;
    var res = await c.from('hub_hc_quotes').select('id, code, name, created_at, expires_at, active, opened_at, open_count, submitted_at, submitted_plan').order('created_at', { ascending: false }).limit(25);
    if (res.error) { list.innerHTML = '<li class="hcq-empty">Couldn\'t load sent pages.</li>'; return; }
    var rows = res.data || [];
    if (!rows.length) { list.innerHTML = '<li class="hcq-empty">Nothing sent yet</li>'; return; }
    var now = Date.now();
    list.innerHTML = rows.map(function (r) {
      var live = r.active && new Date(r.expires_at).getTime() > now, chip;
      if (r.submitted_at) chip = '<span class="hcq-chip sent">Sent ' + esc(r.submitted_plan || 'a plan') + '</span>';
      else if (!live) chip = '<span class="hcq-chip off">' + (r.active ? 'Expired' : 'Turned off') + '</span>';
      else if (r.opened_at) chip = '<span class="hcq-chip opened">Opened' + (r.open_count > 1 ? ' ' + r.open_count + ' times' : '') + '</span>';
      else chip = '<span class="hcq-chip">Not opened yet</span>';
      return '<li><span class="who">' + esc(r.name) + '</span><span class="when">' + esc(when(r.created_at)) + '</span>' + chip +
        '<button type="button" data-hcq-copy="' + esc(r.code) + '">Copy Link</button>' +
        '<button type="button" class="' + (r.active ? 'off' : '') + '" data-hcq-toggle="' + esc(r.id) + '" data-on="' + (r.active ? '0' : '1') + '">' + (r.active ? 'Turn Off' : 'Turn On') + '</button></li>';
    }).join('');
  }

  document.addEventListener('click', async function (e) {
    var t = e.target;
    if (!(t instanceof Element)) return;
    if (t.id === 'hcq-make') { make(); return; }
    if (t.id === 'hcq-copy' && made) { copy(made, t); return; }
    var cp = t.closest('[data-hcq-copy]'); if (cp) { copy(SITE + cp.getAttribute('data-hcq-copy'), cp); return; }
    var tg = t.closest('[data-hcq-toggle]');
    if (tg && client()) {
      tg.disabled = true;
      var res = await client().rpc('hero_club_quote_set_active', { p_id: tg.getAttribute('data-hcq-toggle'), p_active: tg.getAttribute('data-on') === '1' });
      if (res.error) { msg("Couldn't change that link. Try again.", true); tg.disabled = false; return; }
      load();
    }
  });

  // Re-draw when the size changes or the page starts over (the per-visit inputs already call hcqRender via calcCustom).
  ['selectSize', 'startOver', 'selectPlan'].forEach(function (fn) {
    var orig = window[fn]; if (typeof orig !== 'function') return;
    window[fn] = function () { var out = orig.apply(this, arguments); window.hcqRender(); return out; };
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.hcqRender); else window.hcqRender();
})();
