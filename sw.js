const CACHE = 'wto-shell-v171-new-year-stadium';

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
  './wto-winter-stadium.jpg',
  './wto-new-year-stadium.jpg',
  './wto-goodyear-blimp.webp',
  './wto-new-year.css',
  './wto-new-year.js',
  './wto-team-betting-2026.json',
  './wto-game-insights-2026.json',
  './wto-game-time-research-2026.json',
  './wto-sunday-projections-week15-20261219.json',
  './wto-projection-board-accuracy-2026.json',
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
  './wto-ex-week13-20261206.json',
  './wto-ex-week14-20261213.json',
  './wto-ex-week15-20261215.json',
  './wto-division-read.js?v=58',
  './wto-slip-lib.js?v=117',
  './wto-slip.js?v=132',
  './wto-slip.css?v=58'
];

const SCOPE = new URL(self.registration.scope);
const INDEX = new URL('./index.html', SCOPE).href;
const ownMatch = request => caches.open(CACHE).then(cache => cache.match(request));
async function fetchAndStore(request, options) {
  const response = await fetch(request, options);
  if (response.ok) {
    try { await (await caches.open(CACHE)).put(request, response.clone()); } catch (_) {}
  }
  return response;
}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('wto-shell-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const networkFirst = request.mode === 'navigate' || url.pathname.endsWith('.json') || url.pathname.endsWith('/manifest.webmanifest');
  if (networkFirst) {
    event.respondWith(fetchAndStore(request, {cache: 'reload'}).catch(async () =>
      (await ownMatch(request)) || (request.mode === 'navigate' ? (await ownMatch(INDEX)) : undefined) || Response.error()
    ));
  } else {
    event.respondWith(ownMatch(request).then(cached => cached || fetchAndStore(request)));
  }
});
