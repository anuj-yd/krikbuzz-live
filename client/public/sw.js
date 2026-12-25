const CACHE_NAME = 'krikbuzz-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon-192.svg',
  '/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith('krikbuzz-shell-') && key !== CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    request.headers.has('authorization')
  )
    return;
  if (
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws')
  )
    return;
  const navigation = request.mode === 'navigate';
  if (
    !navigation &&
    !url.pathname.startsWith('/assets/') &&
    !SHELL_ASSETS.includes(url.pathname)
  )
    return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      if (!navigation && url.pathname.startsWith('/assets/')) {
        const cached = await cache.match(request);
        if (cached) return cached;
      }
      try {
        const response = await fetch(request);
        if (response.ok)
          await cache
            .put(navigation ? '/index.html' : request, response.clone())
            .catch(() => {});
        return response;
      } catch {
        return (
          (await cache.match(navigation ? '/index.html' : request)) ??
          Response.error()
        );
      }
    })(),
  );
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'Krikbuzz Live — Wicket!';
  const options = {
    body: data.body || 'A wicket has fallen in the live match.',
    icon: '/icon-192.svg',
    badge: '/icon-192.svg',
    data: { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let destination = new URL('/', self.location.origin);
  try {
    const candidate = new URL(
      event.notification.data?.url || '/',
      self.location.origin,
    );
    if (candidate.origin === self.location.origin) destination = candidate;
  } catch {
    /* Keep the app origin for invalid notification URLs. */
  }
  event.waitUntil(self.clients.openWindow(destination.href));
});
