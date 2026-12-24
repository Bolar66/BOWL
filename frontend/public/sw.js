// Service worker: makes the game installable and keeps the shell of the app in the cache.
//  - The page (index.html) is always fetched from the network first, so updates show at once. If the server
//    does not answer in a few seconds (e.g. the free server is waking up), the cached version is shown, and
//    the game can tell that the server is waking up instead of showing an empty screen.
//  - Hashed files (/assets/) never change, so they are served from the cache. So are the few flags in the menu (/flags/): if a
//    picture is ever drawn again, change the name of the cache below.
//  - The API, socket.io and all other traffic go straight to the network.
const CACHE = 'kpsl-v1';
const SHELL_KEY = '/';
const NETWORK_TIMEOUT_MS = 3500;
// A hashed file is always the same, whichever way it is asked for
const SAME_FILE = { ignoreVary: true };

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Removes old JS and CSS files that the latest version no longer refers to (fonts and images are referred to
// from CSS, so they are left alone). Files of single pages (game room, profile…) are not referred to from
// index.html but from the main script, so they are read from there too.
async function pruneAssets(cache, html) {
  const used = new Set([...html.matchAll(/\/assets\/[^"')\s]+/g)].map(m => m[0]));
  for (const path of [...used]) {
    if (!path.endsWith('.js')) continue;
    const response = (await cache.match(path, SAME_FILE)) ?? (await fetch(path).catch(() => null));
    if (!response?.ok) continue;
    const script = await response.clone().text();
    for (const m of script.matchAll(/["'`](?:assets\/|\.\/)([\w.-]+\.(?:js|css))["'`]/g)) used.add(`/assets/${m[1]}`);
  }
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (/^\/assets\/.*\.(js|css)$/.test(path) && !used.has(path)) await cache.delete(request);
  }
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request).then(async (response) => {
    if (response.ok) {
      await cache.put(SHELL_KEY, response.clone());
      response.clone().text().then(html => pruneAssets(cache, html)).catch(() => {});
    }
    return response;
  });
  const cached = await cache.match(SHELL_KEY, SAME_FILE);
  if (!cached) return network;
  const timeout = new Promise(resolve => setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS));
  try {
    return (await Promise.race([network, timeout])) ?? cached;
  } catch {
    return cached;
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, SAME_FILE);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/flags/')) {
    event.respondWith(handleAsset(request));
  }
});

// The app tells which of its files were loaded before this worker was in charge, so that it opens without a connection too
self.addEventListener('message', (event) => {
  // Only the app itself can send a message here, and this makes sure of it
  if (event.origin !== self.location.origin) return;
  const paths = (event.data?.keep ?? []).filter(path => typeof path === 'string' && path.startsWith('/assets/'));
  if (paths.length === 0) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    if (!(await cache.match(SHELL_KEY, SAME_FILE))) await cache.add(SHELL_KEY);
    await Promise.all(paths.map(path => handleAsset(new Request(path))));
  })().catch(() => { /* the rest comes the next time */ }));
});

// A push notification from the server: { title, body, url, tag }
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* invalid content */ }
  event.waitUntil(self.registration.showNotification(data.title || 'BOWL', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag,
    // A new invite from the same friend replaces the old one, and must still be heard
    renotify: !!data.tag,
    data: { url: data.url || '/' },
  }));
});

// Tapping a notification: opens the game in the right view (in a window that is already open, if there is
// one)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // A notification opens only pages of this app, never an outside address
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin + '/';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(w => new URL(w.url).origin === self.location.origin);
    if (existing) {
      await existing.focus();
      return existing.navigate(url);
    }
    return self.clients.openWindow(url);
  })());
});
