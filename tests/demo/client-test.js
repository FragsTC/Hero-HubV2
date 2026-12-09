// Demo mode fake Supabase client (HeroHub_v104/js/demo/demo-client.js), in Node with no browser.
// Run: node tests/demo/client-test.js [case,...]
const assert = require('assert');
const path = require('path');
const APP = path.join(__dirname, '..', '..', 'HeroHub_v104');
function load(file) {
  const p = path.join(APP, 'js', 'demo', file);
  delete require.cache[require.resolve(p)];
  require(p);
}
// A fresh HQDemo for each case.
function fresh() {
  delete globalThis.HQDemo;
  load('demo-client.js');
  return globalThis.HQDemo;
}
const ME = { user_id: 'demo-manager', email: 'manager@demo.hero-hub.test', display_name: 'Demo Manager', role: 'admin', active: true };
function client(store) { const D = fresh(); return { D, c: D.makeClient(store, ME) }; }
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
function checksStore() {
  return { hub_checks: [
    { id: 'A', created_at: ago(3), data: { status: 'open' } },
    { id: 'B', created_at: ago(2), data: { status: 'received' } },
    { id: 'C', created_at: ago(1), data: { status: 'open' } }
  ] };
}

const CASES = {
  async select_filters() {
    const { c } = client(checksStore());
    const r = await c.from('hub_checks').select('*').eq('data->>status', 'open').order('created_at', { ascending: false });
    assert.strictEqual(r.error, null);
    assert.deepStrictEqual(r.data.map(x => x.id), ['C', 'A']);
  },
  async insert_fills_fields() {
    const { c } = client({});
    const r = await c.from('hub_checks').insert({ data: { x: 1 } }).select().single();
    assert.strictEqual(r.error, null);
    assert.ok(r.data.id, 'id');
    assert.ok(r.data.created_at && !isNaN(Date.parse(r.data.created_at)), 'created_at');
    assert.strictEqual(r.data.created_by, ME.user_id);
    assert.strictEqual(r.data.created_by_name, ME.display_name);
  },
  async unknown_method_is_safe() {
    const { c } = client(checksStore());
    const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
    try {
      const r = await c.from('hub_checks').textSearch('a', 'b').select('*');
      assert.strictEqual(r.error, null);
      assert.ok(Array.isArray(r.data));
      await c.from('hub_checks').textSearch('a', 'b');
      assert.strictEqual(warned, 1, 'warns once');
    } finally { console.warn = warn; }
  },
  async rpc_unknown() {
    const { D, c } = client({});
    let told = 0; D.unavailable = () => { told++; };
    const r = await c.rpc('nope');
    assert.strictEqual(r.data, null);
    assert.strictEqual(r.error.message, 'Not available in the demo');
    assert.strictEqual(told, 1);
  },
  async local_write_is_live() {
    const { c } = client({});
    const got = [];
    c.channel('t').on('postgres_changes', { event: '*', schema: 'public', table: 'hub_announcements' }, p => got.push(p)).subscribe();
    await c.from('hub_announcements').insert({ data: { title: 'Hi' } });
    assert.strictEqual(got.length, 1);
    assert.strictEqual(got[0].eventType, 'INSERT');
    assert.strictEqual(got[0].table, 'hub_announcements');
    assert.strictEqual(got[0].new.data.title, 'Hi');
  },
  async maybe_single_empty() {
    const { c } = client(checksStore());
    const r = await c.from('hub_checks').select('*').eq('id', 'zzz').maybeSingle();
    assert.deepStrictEqual({ data: r.data, error: r.error }, { data: null, error: null });
  },
  async count_head() {
    const { c } = client(checksStore());
    const r = await c.from('hub_checks').select('*', { count: 'exact', head: true });
    assert.strictEqual(r.count, 3);
    assert.strictEqual(r.data, null);
  },
  // Beyond the brief: shapes the app's own callers rely on.
  async or_not_in_like() {
    const { c } = client({ t: [
      { id: '1', a: 'x', b: null, tags: ['p', 'q'], n: 5 },
      { id: '2', a: 'y', b: 'z', tags: ['q'], n: 10 },
      { id: '3', a: 'Yes', b: 'z', tags: [], n: 15 }
    ] });
    const ids = async (q) => (await q).data.map(r => r.id).sort().join(',');
    assert.strictEqual(await ids(c.from('t').select('*').or('a.eq.x,b.is.null')), '1');
    assert.strictEqual(await ids(c.from('t').select('*').or('a.eq.y,n.gte.15')), '2,3');
    assert.strictEqual(await ids(c.from('t').select('*').not('b', 'is', null)), '2,3');
    assert.strictEqual(await ids(c.from('t').select('*').in('id', ['1', '3'])), '1,3');
    assert.strictEqual(await ids(c.from('t').select('*').ilike('a', 'y%')), '2,3');
    assert.strictEqual(await ids(c.from('t').select('*').contains('tags', ['q'])), '1,2');
    assert.strictEqual(await ids(c.from('t').select('*').gt('n', 5).lt('n', 15)), '2');
    assert.strictEqual(await ids(c.from('t').select('*').or('id.in.(1,2)')), '1,2');
    const r = await c.from('t').select('*').order('n', { ascending: false }).range(1, 2);
    assert.deepStrictEqual(r.data.map(x => x.id), ['2', '1']);
  },
  async upsert_update_delete() {
    const store = { p: [{ user_id: 'u', data: { a: 1 } }] };
    const { c } = client(store);
    const seen = [];
    c.channel('x').on('postgres_changes', { event: '*', table: 'p' }, e => seen.push(e.eventType)).subscribe();
    await c.from('p').upsert({ user_id: 'u', data: { a: 2 } }, { onConflict: 'user_id' });
    assert.strictEqual(store.p.length, 1);
    assert.strictEqual(store.p[0].data.a, 2);
    await c.from('p').update({ data: { a: 3 } }).eq('user_id', 'u');
    assert.strictEqual(store.p[0].data.a, 3);
    await c.from('p').delete().eq('user_id', 'u');
    assert.strictEqual(store.p.length, 0);
    assert.deepStrictEqual(seen, ['UPDATE', 'UPDATE', 'DELETE']);
  },
  async projection_alias() {
    const { c } = client({ f: [{ id: '1', data: { signature: 'S', other: 1 } }] });
    const r = await c.from('f').select('id, sig:data->>signature');
    assert.deepStrictEqual(r.data, [{ id: '1', sig: 'S' }]);
  },
  async survives_hub_db_wrapping() {
    // hub-db.js replaces client.from/rpc and the builder's insert/update/... and their returned builder's then.
    const { D, c } = client({});
    D.rpcs.ping = (args) => 'pong:' + args.x;
    const from = c.from.bind(c), rpc = c.rpc.bind(c);
    let forgot = 0;
    c.from = function (table) {
      const q = from(table);
      ['insert', 'update', 'upsert', 'delete'].forEach(m => {
        const orig = q[m];
        q[m] = function () {
          forgot++;
          const b = orig.apply(q, arguments), then = b && b.then;
          if (typeof then === 'function') b.then = function (ok, bad) { return then.call(b, v => { forgot++; return v; }, e => { throw e; }).then(ok, bad); };
          return b;
        };
      });
      return q;
    };
    c.rpc = function () {
      const b = rpc.apply(null, arguments), then = b && b.then;
      if (typeof then === 'function') b.then = function (ok, bad) { return then.call(b, v => v, e => { throw e; }).then(ok, bad); };
      return b;
    };
    const r = await c.from('t').insert({ id: 'k', data: {} }).select().single();
    assert.strictEqual(r.data.id, 'k');
    assert.strictEqual(forgot, 2);
    const p = await c.rpc('ping', { x: 1 });
    assert.strictEqual(p.data, 'pong:1');
  },
  async auth_surface() {
    const { c } = client({});
    const s = await c.auth.getSession();
    assert.strictEqual(s.data.session.user.id, ME.user_id);
    const u = await c.auth.getUser();
    assert.strictEqual(u.data.user.email, ME.email);
    let ev = null;
    const sub = c.auth.onAuthStateChange((e) => { ev = e; });
    assert.strictEqual(typeof sub.data.subscription.unsubscribe, 'function');
    await new Promise(r => setTimeout(r, 5)); // fires after the page's scripts have run (a timer tick in Node)
    assert.strictEqual(ev, 'SIGNED_IN');
    assert.strictEqual((await c.auth.updateUser({})).error.message, 'Not available in the demo');
    assert.strictEqual((await c.auth.resetPasswordForEmail('a')).error.message, 'Not available in the demo');
    assert.strictEqual((await c.auth.signInWithPassword({ email: 'a', password: 'b' })).error, null);
    assert.strictEqual((await c.functions.invoke('x')).error.message, 'Not available in the demo');
    assert.ok(/^data:/.test((await c.storage.from('b').createSignedUrl('p', 60)).data.signedUrl));
    assert.ok(/^data:/.test(c.storage.from('b').getPublicUrl('p').data.publicUrl));
    assert.ok((await c.storage.from('b').upload('p', {})).error);
  },
  async seed_people() {
    const D = fresh(); load('demo-seed.js');
    const live = { store: D.store, me: D.me };
    const st = D.seedFor(new Date());
    assert.strictEqual(st.hub_staff.length, 12);
    assert.strictEqual(st.hub_staff.filter(s => s.role === 'admin').length, 1);
    assert.strictEqual(st.hub_staff.filter(s => s.role === 'field').length, 9);
    assert.ok(st.hub_staff.every(s => /@demo\.hero-hub\.test$/.test(s.email) && s.active));
    assert.ok(!st.hub_staff.some(s => /Dylan Harris|Ryan Sheridan|Tim Cook/.test(s.display_name)));
    assert.strictEqual(st.hub_profiles.length, 12);
    assert.strictEqual(D.store, live.store, 'seedFor leaves the live store alone');
    assert.strictEqual(D.me, live.me);
    D.persona = 'manager'; D.buildStore(); assert.strictEqual(D.me.role, 'admin');
    D.persona = 'tech'; D.buildStore(); assert.strictEqual(D.me.role, 'field');
    assert.ok(D.ctx.techs.length === 9 && D.ctx.manager.role === 'admin' && D.ctx.staff.length === 12);
    assert.strictEqual(D.store.hub_user_prefs[0].user_id, D.me.user_id);
    const sig = await D.makeClient(D.store, D.me).rpc('hub_staff_signins');
    assert.strictEqual(sig.data.length, 12);
    const w = new Date(); const pts = await D.makeClient(D.store, D.me).rpc('hub_points', { p_from: new Date(w - 7 * 864e5).toISOString(), p_to: w.toISOString() });
    assert.ok(pts.data.length === 9 && pts.data.every(r => r.total > 0 && r.staff_id && r.name));
  },
  async seed_fills_this_week() {
    const D = fresh(); load('demo-seed.js'); load('seed-people.js'); load('seed-money.js');
    const now = new Date(2027, 1, 1); // a Monday and the 1st of a month
    const st = D.seedFor(now);
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7).getTime();
    let checked = 0;
    ['hub_leaderboard', 'hub_upsells', 'hub_checks'].forEach(t => {
      const rows = st[t] || []; if (!rows.length) return; // skipped until Tasks 4-9 fill it
      checked++;
      assert.ok(rows.some(r => Date.parse(r.created_at || (r.data && r.data.date)) >= monday), t + ' has a row this week');
    });
    assert.ok(st.hub_upsells.length && st.hub_checks.length, 'money tables are seeded');
    assert.ok(checked >= 2, 'checked ' + checked + ' tables');
  },
  async build_store_runs_seeders() {
    const D = fresh();
    D.seeders.push((ctx) => { ctx.store.hub_things = [{ id: ctx.id(), d: ctx.day(0) }]; });
    const store = D.buildStore();
    assert.strictEqual(store.hub_things.length, 1);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(store.hub_things[0].d));
    assert.ok(store.hub_staff.some(s => s.user_id === D.me.user_id), 'me is in hub_staff');
  }
};

if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
