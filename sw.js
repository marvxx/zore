// ZORE – offline cache rozhrania (dáta o počasí sa vždy načítajú zo siete)
const CACHE = 'zore-v13';
const SHELL = ['./', 'index.html', 'css/app.css?v=13', 'js/config.js?v=13', 'js/astro.js?v=13', 'js/data.js?v=13', 'js/model.js?v=13', 'js/app.js?v=13', 'slnko.html', 'css/sun.css?v=13', 'js/sun.js?v=13', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API ide priamo na sieť
  // sieť najprv (nové verzie), cache ako záloha offline
  // stránky (HTML) vždy overiť na serveri – GitHub ich inak 10 min drží v pamäti prehliadača
  const html = e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('.html');
  e.respondWith(fetch(e.request, html ? { cache: 'no-cache' } : undefined).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: false }).then(r => r || caches.match('index.html'))));
});
