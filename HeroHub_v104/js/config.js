// Window Hero Operations Hub - client configuration.
// The Supabase URL and publishable key are meant to be public: what each signed-in person can read or change is
// enforced by the database's rules, not by keeping these values secret. Never put a secret (service_role) key here.
window.WH_CONFIG = {
  supabaseUrl: 'https://nppnaqupnfxxfbnihcoy.supabase.co',
  supabaseKey: 'sb_publishable_peAHpAh9Hcb-6A6jwkc9zQ_tgk7gVAL',
  // Where a new time-off request opens an email to.
  manager: { email: 'tim@windowhero.com' },
  // Phone notifications: the Web Push (VAPID) public key. Leave empty: the app asks the hub-push Edge Function for
  // it, which reads it from its VAPID_PUBLIC_KEY secret. (Only the public key may ever go here, never the private.)
  vapidPublicKey: ''
};
