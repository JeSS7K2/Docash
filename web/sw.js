/* Generado por web/build.js: __VERSION__ y __FILES__ se rellenan al compilar. */
const CACHE = 'docash-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(url => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('docash-') && key !== CACHE) { await caches.delete(key); }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'activate') { self.skipWaiting(); }
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  // La API y los documentos aparte (privacidad) siempre van a la red.
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) { return; }
  const path = request.mode === 'navigate' && url.pathname === '/' ? '/' : url.pathname;
  if (FILES.includes(path)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(path)).then(hit => hit || fetch(request)));
  }
});

// Recordatorios que envía el servidor. Siempre hay que mostrar algo (iOS lo exige).
self.addEventListener('push', event => event.waitUntil((async () => {
  let data = {};
  try { data = event.data.json(); } catch { /* aviso sin datos */ }
  let icon = '/icons/icon-192.png';
  if (data.agent) {
    const avatar = await (await caches.open('agent-assets')).match('/agent-avatar');
    if (avatar) { icon = await avatar.text(); }
  }
  await self.registration.showNotification(data.title || 'Docash', { body: data.body || '', icon, tag: 'docash-reminder', renotify: true });
})()));

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => (list[0] ? list[0].focus() : self.clients.openWindow('/'))));
});
