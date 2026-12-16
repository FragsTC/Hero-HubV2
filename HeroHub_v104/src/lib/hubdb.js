// The one database object. React code imports it from here; legacy code keeps using window.HubDB. Both are the same
// instance: the one js/hub-db.js makes and js/outbox.js wraps, so a save made with no signal is queued and a read of
// hub_pw_logs, hub_truck_inspections or hub_asset_events shows saves still waiting to send (HOME_AUDIT.md, section 3).
// Never make a second Supabase client, and read those three tables with hubdb().getMap(), not hubdb().client.from().
export function hubdb() {
  const H = window.HubDB;
  if (!H) throw new Error('Hero HQ: HubDB is not ready yet (the legacy scripts have not run)');
  return H;
}
export function hubdbReady() { return !!window.HubDB; }
// True when the offline outbox is in front of HubDB, as it must be.
export function outboxWrapped() { return !!(window.HubDB && window.HubDB.__outbox); }
export function supabase() { return hubdb().client; }
