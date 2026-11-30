importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU',
  authDomain: 'window-hero-chat.firebaseapp.com',
  databaseURL: 'https://window-hero-chat-default-rtdb.firebaseio.com',
  projectId: 'window-hero-chat',
  storageBucket: 'window-hero-chat.firebasestorage.app',
  messagingSenderId: '19462084873',
  appId: '1:19462084873:web:59ae09469c3451794d9e0e'
});

try {
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage(function(payload) {
    const title = (payload.notification && payload.notification.title) || 'Window Hero Announcement';
    const options = {
      body: (payload.notification && payload.notification.body) || 'New announcement posted.',
      icon: '/assets/icon-192.png',
      badge: '/assets/icon-192.png',
      data: payload.data || {}
    };
    self.registration.showNotification(title, options);
  });
} catch (e) {}
