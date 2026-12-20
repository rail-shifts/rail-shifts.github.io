const CACHE_NAME = 'mishmarot-v214';
const urlsToCache = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/tokens.css',
  '/css/base.css',
  '/css/components.css',
  '/css/screens.css',
  '/css/print.css',
  '/js/version.js',
  '/js/theme.js',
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
  '/js/views/conflictModal.js',
  '/js/views/avatarModal.js',
  '/assets/avatars/watchman.jpg',
  '/assets/avatars/shunter.jpg',
  '/assets/avatars/instructor.jpg'
];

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
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
