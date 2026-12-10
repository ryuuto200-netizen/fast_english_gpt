const cacheName = 'fast-english-v2';
const files = ['./', './index.html', './manifest.webmanifest', './assets/icon.svg', './assets/icon.png',
  './assets/icon-large.png', './assets/style.css?v=2', './assets/app.js?v=2', './assets/quiz.js?v=2',
  './assets/storage.js', './assets/demo.js'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(path => new Request(new URL(path,self.location.href),{cache:'reload'})))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('fast-english-') && key !== cacheName).map(key => caches.delete(key))
  )));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin ||
    !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(request, {ignoreSearch: true})) ??
      (request.mode === 'navigate' ? await cache.match('./index.html') : Response.error());
  }));
});
