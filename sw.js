// App-Dateien: zuerst Netz, offline aus dem Cache. Karten- und Ladedaten laufen nie über den Cache.
const C = 'ladepreise-3', F = ['./', 'app.js', 'core.js', 'tarife.js', 'preise.json', 'style.css', 'daten/stand.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/inter.woff2', 'lib/playfair.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ladepreise-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Standortkacheln tragen ihren Stand in der Adresse: einmal laden, bis ein neuer Stand kommt
  if (u.pathname.includes('/daten/') && u.search) {
    e.respondWith(caches.open(C).then(async c => {
      const da = await c.match(e.request); if (da) return da;
      const r = await fetch(e.request).catch(async () => await c.match(e.request, { ignoreSearch: true }) || Response.error());
      if (r.ok && r.url === e.request.url) { await c.delete(e.request, { ignoreSearch: true }); await c.put(e.request, r.clone()); }
      return r;
    }));
    return;
  }
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
