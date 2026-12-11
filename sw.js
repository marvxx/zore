// ZORE – offline cache rozhrania (dáta o počasí sa vždy načítajú zo siete)
const CACHE = 'zore-v10';
const SHELL = ['./', 'index.html', 'css/app.css?v=10', 'js/config.js?v=10', 'js/astro.js?v=10', 'js/data.js?v=10', 'js/model.js?v=10', 'js/app.js?v=10', 'slnko.html', 'css/sun.css?v=10', 'js/sun.js?v=10', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API ide priamo na sieť
  // sieť najprv (nové verzie), cache ako záloha offline
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: false }).then(r => r || caches.match('index.html'))));
});
