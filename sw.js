const CACHE_VERSION = 'hangout-pwa-v4';
const STATIC_CACHE = CACHE_VERSION + '-static';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192-v2.png',
  './icons/icon-512-v2.png',
  './icons/apple-touch-icon-v2.png',
  './icons/favicon.svg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(function (cache) {
      return cache.addAll(PRECACHE_URLS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== STATIC_CACHE) {
            return caches.delete(key);
          }
          return null;
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isApiRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.hostname === 'script.google.com' || url.hostname.endsWith('.googleusercontent.com')) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  // Never cache GAS API requests or non-GET requests (POST/etc.)
  if (isApiRequest(request, url)) {
    event.respondWith(fetch(request));
    return;
  }

  // Ignore non-http(s) schemes (e.g., chrome-extension://)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // Same-origin app shell & icons: stale-while-revalidate for fast loads + freshness
  if (url.origin === self.location.origin) {
    // HTML navigations: network-first so updates land quickly, fallback to cached index.html
    if (request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
      event.respondWith(
        fetch(request)
          .then(function (networkResp) {
            if (networkResp && networkResp.ok) {
              const copy = networkResp.clone();
              caches.open(STATIC_CACHE).then(function (cache) {
                cache.put(request, copy);
              });
            }
            return networkResp;
          })
          .catch(function () {
            return caches.match(request).then(function (cached) {
              return cached || caches.match('./index.html');
            });
          })
      );
      return;
    }

    // Static assets (manifest, icons): cache-first with background refresh
    event.respondWith(
      caches.match(request).then(function (cached) {
        const networkFetch = fetch(request)
          .then(function (networkResp) {
            if (networkResp && networkResp.ok) {
              const copy = networkResp.clone();
              caches.open(STATIC_CACHE).then(function (cache) {
                cache.put(request, copy);
              });
            }
            return networkResp;
          })
          .catch(function () {
            return cached;
          });
        return cached || networkFetch;
      })
    );
  }
});
