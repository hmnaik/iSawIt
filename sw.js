// Offline cache: serve from cache immediately, refresh in the background.
// Bump CACHE when you change files so old caches are dropped.
const CACHE = 'isawit-bci-v40';
const SHELL = ['./', 'index.html', 'app.js', 'config.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'isawit-how-to-use.pdf', 'License.txt'];

self.addEventListener('install', e => {
  // 'reload' skips the browser's own cache, which may still hold an old copy: new code with old styles breaks the layout.
  // Cache each file separately so one missing file can't abort the whole install (addAll is all-or-nothing).
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req, { cache: 'no-cache' }).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit || caches.match('index.html'));
      return hit || net;
    }));
});
