/* Çevrimdışı açılış. Yeni sürümde VERSION artırılır.
   Uygulama dosyaları önce ağdan denenir, ağ yoksa önbellekten gelir. */
const VERSION = 'v14';
const CACHE = 'ortak-market-' + VERSION;
const CORE = ['./', './index.html', './platform.js', './config.js', './manifest.webmanifest',
  './icons/icon-192.png', './vendor/firebase-app.js', './vendor/firebase-auth.js', './vendor/firebase-firestore.js',
  './vendor/fonts.css', './vendor/figtree-latin.woff2', './vendor/figtree-latin-ext.woff2', './vendor/barlow-latin.woff2', './vendor/barlow-latin-ext.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('ortak-market-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

// Android'in Paylaş menüsünden gelenleri saklar ve uygulamayı açar; platform.js okuyup siler
async function shared(request) {
  try {
    const form = await request.formData();
    await caches.delete('market-gelen');
    const box = await caches.open('market-gelen'), put = (i, body, type, kind) => box.put('./gelen/' + i, new Response(body, { headers: { 'content-type': type, 'x-kind': kind, 'x-at': String(Date.now()) } }));
    const files = form.getAll('resim').filter(f => f instanceof File && f.type.startsWith('image/')).slice(0, 8);
    for (const [i, f] of files.entries()) await put(i, f, f.type, 'image');
    const text = String(form.get('yazi') || '').slice(0, 8000);
    if (!files.length && text) await put('yazi', text, 'text/plain', 'text');
  } catch (e) { console.warn(e); }
  return Response.redirect('./index.html', 303);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/gelen')) return e.respondWith(shared(e.request));
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './index.html' : e.request;
  const store = res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); } return res; };
  if (url.pathname.includes('/vendor/')) e.respondWith(caches.match(key).then(hit => hit || fetch(e.request).then(store)));
  // GitHub Pages dosyaları 10 dakika saklatır; güncellemeler hemen gelsin diye her seferinde yenisi sorulur
  else e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(store).catch(() => caches.match(key)));
});
