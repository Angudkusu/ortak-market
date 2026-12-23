/* Çevrimdışı açılış. Yeni sürümde VERSION artırılır.
   Uygulama dosyaları önce ağdan denenir, ağ yoksa önbellekten gelir. */
const VERSION = 'v8';
const CACHE = 'ortak-market-' + VERSION;
const CORE = ['./', './index.html', './platform.js', './config.js', './manifest.webmanifest',
  './icons/icon-192.png', './vendor/firebase-app.js', './vendor/firebase-auth.js', './vendor/firebase-firestore.js'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('ortak-market-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './index.html' : e.request;
  const store = res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); } return res; };
  if (url.pathname.includes('/vendor/')) e.respondWith(caches.match(key).then(hit => hit || fetch(e.request).then(store)));
  // GitHub Pages dosyaları 10 dakika saklatır; güncellemeler hemen gelsin diye her seferinde yenisi sorulur
  else e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(store).catch(() => caches.match(key)));
});
