/* Krikbuzz service worker: offline shell + last-seen match data, and web push for wickets. */
const VERSION = 'v1';
const SHELL = `krik-shell-${VERSION}`;
const DATA = `krik-data-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isReadApi = (u) => /^\/api\/matches(\/[^/]+)?(\/(balls|leaderboard|crowd|summary))?$/.test(u.pathname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/ws') || url.pathname.endsWith('.apk') || url.pathname.startsWith('/.well-known')) return;

  // Match data: network first, fall back to the last copy so the scorecard still opens offline.
  if (isReadApi(url)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(DATA).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || new Response(JSON.stringify({ error: 'offline', code: 'offline' }), { status: 503, headers: { 'content-type': 'application/json' } }))),
    );
    return;
  }
  if (url.pathname.startsWith('/api/')) return; // everything else (auth, chat, predictions) is never cached

  // Navigations: network first, cached shell offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(SHELL).then((c) => c.put('/', copy)); return res; }).catch(() => caches.match('/')));
    return;
  }
  // Hashed build assets and fonts: cache first.
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* ignore */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Krikbuzz Live', {
    body: d.body || 'Something happened in the match',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: d.tag || 'krik-event',
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
