// Window Hero Operations Hub - client configuration
// IMPORTANT: Values in browser JavaScript are visible to anyone who can load the site.
// Lock down Firebase/Firestore rules before public deployment. Do not put private server tokens here.
window.WH_CONFIG = {
  realtimeDatabaseUrl: 'https://window-hero-chat-default-rtdb.firebaseio.com',
  realtimeDatabaseApiKey: 'AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',

  assetFirebase: {
    apiKey: 'AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',
    authDomain: 'window-hero-chat.firebaseapp.com',
    databaseURL: 'https://window-hero-chat-default-rtdb.firebaseio.com',
    projectId: 'window-hero-chat',
    // If uploads fail, confirm this bucket in Firebase Console > Storage and update this value.
    storageBucket: 'window-hero-chat.appspot.com'
  },
  timeOffFirebase: {
    apiKey: 'AIzaSyAvxtigzvAPveVMPERD4rv8n3VWzXcg2mk',
    authDomain: 'window-hero-requestoff.firebaseapp.com',
    projectId: 'window-hero-requestoff',
    storageBucket: 'window-hero-requestoff.firebasestorage.app',
    messagingSenderId: '455367052638',
    appId: '1:455367052638:web:ea7a33fb2f262a3fa853cf'
  },
  manager: {
    email: 'tim@windowhero.com',
    phone: '+19195551234'
  }
};
