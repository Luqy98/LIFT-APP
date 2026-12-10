// Offline app shell. Cache-first for the app's own files; never touches the network for anything else.
const CACHE = 'gymlog-v2.50.0';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'app.js', 'art.js', 'icons.js', 'muscles.js', 'icon-match.js', 'catalog.js', 'icons-v2.js', 'live.js', 'rest-pick.js', 'sound.js', 'calc.js', 'charts.js', 'backup.js', 'share.js', 'notes.js', 'crypto.js', 'db.js', 'nav.js', 'picker.js', 'store.js',
  'theme.js', 'theme-boot.js', 'ui.js', 'version.js', 'webauthn.js',
  'views-dash.js', 'views-bodymap.js', 'views-calendar.js', 'views-targets.js', 'views-bulletin.js', 'views-log.js', 'log-calc.js', 'views-lock.js', 'views-library.js', 'views-session.js', 'views-settings.js', 'views-workouts.js', 'views-reorder.js',
  'fonts/inter-400.woff', 'fonts/inter-500.woff', 'fonts/inter-600.woff', 'fonts/inter-700.woff', 'fonts/inter-display-600.woff', 'fonts/inter-display-700.woff',
  'img/mascot-light.png', 'img/mascot-dark.png',
  'img/map/front-white.webp', 'img/map/front-black.webp', 'img/map/back-white.webp', 'img/map/back-black.webp', 'img/map/front-map.png', 'img/map/back-map.png',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit ||
      fetch(req).then((res) => {
        // mascot icons are cached the first time they are shown rather than all up front
        if (res.ok && url.pathname.includes('/img/ex/')) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
