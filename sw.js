// ZORE – offline cache rozhrania (dáta o počasí sa vždy načítajú zo siete)
const CACHE = 'zore-v30';
const SHELL = ['./', 'index.html', 'css/app.css?v=30', 'js/config.js?v=30', 'js/astro.js?v=30', 'js/data.js?v=30', 'js/horizon.js?v=30', 'js/model.js?v=30', 'js/app.js?v=30', 'slnko.html', 'nebo.html', 'plan.html', 'css/plan.css?v=30', 'js/plan.js?v=30', 'css/sky.css?v=30', 'js/sky-data.js?v=30', 'js/sky.js?v=30', 'css/sun.css?v=30', 'js/sun.js?v=30', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('zore-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API ide priamo na sieť
  // sieť najprv (nové verzie), cache ako záloha offline
  // stránky (HTML) vždy overiť na serveri – GitHub ich inak 10 min drží v pamäti prehliadača
  const html = e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('.html');
  const net = fetch(e.request, html ? { cache: 'no-cache' } : undefined).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } // chybové odpovede neukladať
    return r;
  });
  const saved = () => caches.match(e.request).then(r => r || (html ? caches.match('index.html') : undefined));
  // slabý signál na horách: po 4 sekundách použiť uloženú verziu
  const late = new Promise(res => setTimeout(() => saved().then(r => r && res(r)), 4000));
  e.respondWith(Promise.race([net, late]).catch(() => saved().then(r => r || Response.error())));
});
