// Hero HQ data layer: every read and write to the database goes through here.
//
// The database is Supabase (the same project as the pricing calculator). Who may read or change what is decided
// by the database's own rules (supabase/migrations in the pricing calculator repo), not by this file: the app only
// hides buttons a person can't use.
//
// Most tables hold each record as a JSON object in `data`, keyed by `id`, with the same fields Hero HQ always used.
// getMap() hands them back as { id: record } like the old Firebase reads, so the screens didn't have to change shape.
(function(){
  'use strict';

  var cfg = window.WH_CONFIG || {};
  var client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'hero-hub-auth' }
  });

  function newId(){
    return Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  // The record as the screens know it: its JSON fields plus id and who made it.
  function toRecord(row){
    var rec = Object.assign({}, row.data || {});
    rec.id = row.id;
    if(!rec.createdBy && row.created_by_name) rec.createdBy = row.created_by_name;
    if(!rec.ts && row.created_at) rec.ts = Date.parse(row.created_at);
    return rec;
  }

  function fail(where, error){
    var msg = (error && (error.message || error.error_description)) || String(error || 'unknown error');
    console.warn('Hero HQ: ' + where + ' failed: ' + msg);
    var err = new Error(msg);
    err.cause = error;
    throw err;
  }

  // ---------- records ----------
  async function getMap(table, opts){
    opts = opts || {};
    // Before anyone signs in there is nothing to read (the database would refuse), so don't ask.
    if(!(await session())) return {};
    var q = client.from(table).select('id, data, created_by_name, created_at').order('created_at', { ascending: false });
    if(opts.limit) q = q.limit(opts.limit);
    var res = await q;
    if(res.error) fail('reading ' + table, res.error);
    var out = {};
    (res.data || []).forEach(function(row){ out[row.id] = toRecord(row); });
    return out;
  }

  async function list(table, opts){
    var map = await getMap(table, opts);
    return Object.keys(map).map(function(k){ return map[k]; });
  }

  async function get(table, id){
    var res = await client.from(table).select('id, data, created_by_name, created_at').eq('id', id).maybeSingle();
    if(res.error) fail('reading ' + table, res.error);
    return res.data ? toRecord(res.data) : null;
  }

  // Saves the whole record (creates it, or replaces it if the id exists).
  async function put(table, id, record){
    id = String(id || (record && record.id) || newId());
    var data = Object.assign({}, record || {}, { id: id });
    var res = await client.from(table).upsert({ id: id, data: data }, { onConflict: 'id' });
    if(res.error) fail('saving to ' + table, res.error);
    return data;
  }

  // Changes some fields of a record and keeps the rest.
  async function patch(table, id, fields){
    var current = await get(table, id);
    if(!current) fail('updating ' + table, 'record not found');
    var next = Object.assign({}, current, fields || {});
    delete next.createdBy; // filled in by the database
    return put(table, id, next);
  }

  async function remove(table, id){
    var res = await client.from(table).delete().eq('id', String(id));
    if(res.error) fail('deleting from ' + table, res.error);
  }

  // Tables in the database's realtime publication (supabase_realtime; see the hub_* migrations, latest
  // 20261130050000_hub_identity_realtime.sql). Supabase gives no error and no events for a table that isn't published,
  // so a screen following one silently shows stale data. Add a table here only after publishing it in a migration.
  var LIVE_TABLES = [
    'hub_messages', 'hub_message_reactions', 'hub_announcements', 'hub_announcement_receipts', 'hub_asset_events',
    'hub_time_off_requests', 'hub_time_off_balances', 'hub_truck_inspections', 'hub_pw_logs', 'hub_leaderboard',
    'hub_recognition', 'hub_profiles', 'hub_calendar_events', 'hub_content', 'hub_upsells'
  ];
  var warnedNotLive = {};
  function isLive(table){ return LIVE_TABLES.indexOf(table) >= 0; }

  // Calls onChange() whenever any record in the table is added, changed or removed. Returns a function that stops it.
  // Every screen's live subscription goes through here. The one exception is Team Chat (app.js tcDbChannel), which
  // needs one channel for messages and reactions; both of its tables are published and listed above.
  var channelCount = 0;
  function subscribe(table, onChange){
    if(!isLive(table) && !warnedNotLive[table]){
      warnedNotLive[table] = true;
      console.warn('Hero HQ: ' + table + ' is not in the realtime publication, so this screen will not update live. Publish it in a migration and add it to LIVE_TABLES in js/hub-db.js.');
    }
    var ch = client.channel('hub-' + table + '-' + (++channelCount))
      .on('postgres_changes', { event: '*', schema: 'public', table: table }, function(payload){
        try{ onChange(payload); }catch(e){ console.warn('Hero HQ: live update for ' + table + ' failed', e); }
      })
      .subscribe();
    return function(){ try{ client.removeChannel(ch); }catch(e){} };
  }

  // ---------- who is signed in ----------
  async function session(){
    var res = await client.auth.getSession();
    return (res.data && res.data.session) || null;
  }

  // The signed-in person's staff record: { user_id, email, display_name, role, active } or null.
  async function me(){
    var s = await session();
    if(!s) return null;
    var res = await client.from('hub_staff').select('user_id, email, display_name, role, active').eq('user_id', s.user.id).maybeSingle();
    if(res.error) fail('reading your staff record', res.error);
    return res.data || { user_id: s.user.id, email: s.user.email || '', display_name: '', role: 'field', active: false };
  }

  async function signIn(email, password){
    var res = await client.auth.signInWithPassword({ email: email, password: password });
    if(res.error) throw res.error;
    return res.data;
  }

  // Signing out always forgets this device's session, even if the server can't be reached (a shared phone must
  // never stay signed in).
  async function signOut(){
    var res = null;
    try{ res = await client.auth.signOut(); }catch(e){ res = { error: e }; }
    if(res && res.error){ try{ await client.auth.signOut({ scope: 'local' }); }catch(e){} }
    try{ localStorage.removeItem('hero-hub-auth'); localStorage.removeItem('wh-employee-profiles'); }catch(e){}
  }

  async function sendPasswordReset(email){
    var res = await client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if(res.error) throw res.error;
  }

  async function setPassword(password){
    var res = await client.auth.updateUser({ password: password });
    if(res.error) throw res.error;
  }

  // ---------- staff (Admin Panel) ----------
  var staffCache = null, staffCacheTs = 0;
  async function staff(){
    var res = await client.from('hub_staff').select('user_id, email, display_name, role, active, created_at').order('display_name');
    if(res.error) fail('reading staff', res.error);
    staffCache = res.data || []; staffCacheTs = Date.now();
    return staffCache;
  }
  // The staff list for pickers and names, reused for a minute. Records name their person by staff_id (the login's
  // user_id); the name shown is always the person's current display_name, so a rename keeps their history.
  async function staffDirectory(maxAgeMs){
    if(staffCache && Date.now() - staffCacheTs < (maxAgeMs == null ? 60000 : maxAgeMs)) return staffCache;
    return staff();
  }

  async function updateStaff(userId, fields){
    var res = await client.from('hub_staff').update(fields).eq('user_id', userId);
    if(res.error) fail('updating staff', res.error);
  }

  // Creates a login for a new person without signing the admin out. They start switched off; the admin turns them on.
  async function createLogin(email, password){
    var temp = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'hero-hub-signup' }
    });
    var res = await temp.auth.signUp({ email: email, password: password, options: { emailRedirectTo: location.origin + location.pathname } });
    if(res.error) throw res.error;
    if(res.data && res.data.user && Array.isArray(res.data.user.identities) && res.data.user.identities.length === 0){
      throw new Error('That email already has a login.');
    }
    try{ await temp.auth.signOut(); }catch(e){}
    return res.data && res.data.user;
  }

  // ---------- files ----------
  async function upload(bucket, path, file){
    var res = await client.storage.from(bucket).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if(res.error) fail('uploading ' + (file && file.name), res.error);
    return res.data.path;
  }

  async function fileUrl(bucket, path){
    var res = await client.storage.from(bucket).createSignedUrl(path, 60 * 60);
    if(res.error) return '';
    return res.data.signedUrl;
  }

  // Text typed by staff is shown back to everyone, so it is escaped before it goes into the page.
  window.hhEsc = function(v){
    return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; });
  };

  window.HubDB = {
    client: client,
    newId: newId,
    getMap: getMap, list: list, get: get, put: put, patch: patch, remove: remove, subscribe: subscribe, isLive: isLive,
    session: session, me: me, signIn: signIn, signOut: signOut, sendPasswordReset: sendPasswordReset, setPassword: setPassword,
    staff: staff, staffDirectory: staffDirectory, updateStaff: updateStaff, createLogin: createLogin,
    upload: upload, fileUrl: fileUrl
  };
})();
