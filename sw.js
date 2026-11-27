// Garde l'appli disponible hors connexion (l'interface ; les données viennent du réseau).
const CACHE = 'pmcurie-v31';
const FICHIERS = ['./', 'index.html', 'styles.css', 'app.js', 'store.js', 'util.js', 'whatsapp.js', 'config.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/ecole-192.png', 'icons/ecole.jpg'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE && x !== 'pmcurie-partage').map((x) => caches.delete(x)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Partage Android : WhatsApp « Exporter la discussion » vers l'appli
  if (e.request.method === 'POST' && url.pathname.endsWith('/partage')) {
    e.respondWith((async () => {
      const f = await e.request.formData();
      const c = await caches.open('pmcurie-partage');
      for (const k of await c.keys()) await c.delete(k);
      let i = 0;
      for (const fichier of f.getAll('fichiers')) {
        if (!fichier || typeof fichier === 'string') continue;
        await c.put('./partage/' + (i++), new Response(fichier, { headers: { 'content-type': fichier.type || 'application/octet-stream', 'x-nom': encodeURIComponent(fichier.name || 'fichier') } }));
      }
      return Response.redirect('./#import-wa', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('version.json')) return;
  // Réseau d'abord (mises à jour immédiates), cache si hors ligne
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); return r;
  }).catch(() => caches.match(e.request)));
});

// Notifications
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'P. et M. Curie', { body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag && !d.silent, silent: !!d.silent,
      icon: 'icons/ecole-192.png', badge: 'icons/badge-96.png', data: { url: d.url || './' } }),
    self.clients.matchAll({ type: 'window' }).then((L) => L.forEach((c) => c.postMessage('rafraichir'))),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((L) => {
    for (const c of L) if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return clients.openWindow(url);
  }));
});
