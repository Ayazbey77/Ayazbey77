/* AYAZ STUDIO service worker – çevrimdışı uygulama kabuğu.
   Strateji: uygulama dosyaları "önce önbellek, arkada güncelle"; API ve sayfa "önce ağ". */
const VERSION = 'ayaz-0.2.0';
const SHELL = ['./', 'assets/css/app.css', 'assets/js/main.js', 'rules/rules-tr.json', 'rules/furniture-tr.json', 'assets/img/icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/api/') || req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { if (req.mode === 'navigate' && r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put('./', cp)); } return r; }).catch(() => caches.match(req.mode === 'navigate' ? './' : req)));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
