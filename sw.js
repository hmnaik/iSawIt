// Offline cache: serve from cache immediately, refresh in the background.
// Bump CACHE when you change files so old caches are dropped.
const CACHE = 'isawit-bci-v100';
// 'index.html' is left out on purpose: some hosts redirect it to './', and a cached redirect cannot open a page.
const SHELL = ['./', 'app.js', 'config.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'isawit-how-to-use.pdf', 'License.txt'];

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
  const u = new URL(req.url);
  // Place packs are not part of the app files: they are always fetched fresh and kept by the app itself (IndexedDB).
  if (req.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/packs/')) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req, { cache: 'no-cache' }).then(res => {
        if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit || caches.match('./'));
      return hit || net;
    }));
});
