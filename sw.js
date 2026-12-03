const CACHE = 'wto-shell-v142-christmas-arcs-gusts';

const SHELL = [
  './',
  './index.html',
  './wto-halloween.js?v=121',
  './wto-team-trivia.js?v=117',
  './wto-team-trivia.json',
  './wto-weather-venues-2026.json',
  './manifest.webmanifest',
  './wto-icon.svg',
  './wto-icon-192.png',
  './wto-icon-512.png',
  './wto-apple-touch-icon-180.png',
  './wto-icon-maskable-512.png',
  './wto-welcome-trophy-room.png',
  './wto-team-betting-2026.json',
  './wto-game-insights-2026.json',
  './wto-ui-lib.js',
  './ff26-nfl-lines-2026.json',
  './wto-player-leaders-2026.json',
  './wto-weekly-highlights-2026.json',
  './wto-futures-2026.json',
  './wto-ex.js?v=1',
  './wto-ex-week6-20261015.json',
  './wto-ex-week7-20261022.json',
  './wto-ex-week7-20261025.json',
  './wto-ex-week8-20261027.json',
  './wto-ex-week9-20261108.json',
  './wto-ex-week10-20261112.json',
  './wto-ex-week11-20261119.json',
  './wto-ex-week11-20261122.json',
  './wto-ex-week12-20261126.json',
  './wto-division-read.js?v=58',
  './wto-slip-lib.js?v=117',
  './wto-slip.js?v=130',
  './wto-slip.css?v=58'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith('wto-shell-') && key !== CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  const useNetworkFirst =
    event.request.mode === 'navigate' ||
    /\.json($|\?)/.test(url.pathname) ||
    url.pathname.endsWith('/manifest.webmanifest');

  if (useNetworkFirst) {
    event.respondWith(
      fetch(event.request, {cache: 'reload'})
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
          return response;
        })
        .catch(() =>
          caches.match(event.request)
            .then(cached => cached || caches.match('./index.html'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request)
      .then(cached =>
        cached ||
        fetch(event.request).then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
          return response;
        })
      )
  );
});
