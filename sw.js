const CACHE_NAME = 'mishmarot-v327';
const urlsToCache = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/icons/favicon.svg',
  '/assets/icons/favicon-32.png',
  '/assets/icons/apple-touch-icon.png',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/icon-maskable-512.png',
  '/css/tokens.css',
  '/css/base.css',
  '/css/components.css',
  '/css/screens.css',
  '/css/print.css',
  '/js/version.js',
  '/js/theme.js',
  '/js/sound.js',
  '/js/icons.js',
  '/js/logic.js',
  '/js/firebase.js',
  '/js/terms.js',
  '/js/dialog.js',
  '/js/report.js',
  '/js/app.js',
  '/js/views/auth.js',
  '/js/views/home.js',
  '/js/views/calendar.js',
  '/js/views/shiftModal.js',
  '/js/views/admin.js',
  '/js/views/adminLock.js',
  '/js/views/conflictModal.js',
  '/js/views/avatarModal.js',
  '/assets/avatars/driver_cab.jpg',
  '/assets/avatars/shunter.jpg',
  '/assets/avatars/instructor.jpg',
  '/assets/avatars/watchman.jpg',
  '/assets/avatars/car_inspector.jpg',
  '/assets/avatars/shift_manager.jpg',
  '/assets/avatars/scheduler.jpg',
  '/assets/avatars/hr_manager.jpg',
  '/assets/avatars/dispatcher.jpg',
  '/assets/avatars/mechanic.jpg',
  '/assets/avatars/conductor.jpg',
  '/assets/avatars/night_coffee.jpg',
  '/assets/avatars/simnor.jpg',
  '/assets/avatars/train_night.jpg',
  '/assets/avatars/train_steam.jpg',
  '/assets/avatars/guest.jpg'
];

const CACHEABLE_EXTERNAL_HOSTS = new Set([
  'www.gstatic.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(urlsToCache))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableExternal = CACHEABLE_EXTERNAL_HOSTS.has(url.hostname);
  if (!isSameOrigin && !isCacheableExternal) return;

  // Cache-First for static avatar & brand icon images so navigating back never flickers
  if (isSameOrigin && (url.pathname.startsWith('/assets/avatars/') || url.pathname.startsWith('/assets/icons/'))) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: isSameOrigin });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return Response.error();
      })
  );
});

// Web Push Notifications (FCM / Background Reminders)
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'תזכורת למילוי חילן', body: event.data ? event.data.text() : '' } };
  }
  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'תזכורת למילוי חילן';
  const body = notif.body || data.body || 'כדאי לוודא שכל המשמרות והשעות הוזנו בחילן';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/assets/icons/icon-192.png',
      dir: 'rtl',
      lang: 'he',
      tag: data.tag || 'railshift-hilan-reminder',
      renotify: true,
      data: { url: data.url || '/' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
