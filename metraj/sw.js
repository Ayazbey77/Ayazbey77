/** Çevrimdışı çalışma. Kurulumda modüllerin içe aktardığı her dosyayı izleyerek önbelleğe alır. */
const DEPO = 'ayaz-metraj-1', BEKLE = 2500;
const BAS = ['./', 'manifest.webmanifest', 'css/app.css', 'img/icon.svg', 'img/icon-192.png', 'img/icon-512.png', 'js/app.js', 'js/isci.js', 'js/statik/beton.js', 'js/statik/demir.js', 'js/mimari/mimari.js',
  'vendor/libredwg/libredwg-web.js', 'vendor/libredwg/libredwg-web.wasm', 'vendor/pdf-lib/pdf-lib.esm.min.js', 'vendor/pdf-lib/fontkit.umd.min.js', 'vendor/fonts/DejaVuSansCondensed.ttf', 'vendor/fonts/DejaVuSansCondensed-Bold.ttf'];
const AGIR = /\/vendor\//;

async function kur() {
  const c = await caches.open(DEPO), gorulen = new Set(), kuyruk = BAS.map((y) => new URL(y, registration.scope).href);
  while (kuyruk.length) {
    const u = kuyruk.shift(); if (gorulen.has(u)) continue; gorulen.add(u);
    try {
      const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) continue; await c.put(u, r.clone());
      if (AGIR.test(u)) continue;
      if (u.endsWith('.js')) for (const m of (await r.text()).matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) kuyruk.push(new URL(m[1], u).href);
      else if (u.endsWith('.css')) for (const m of (await r.text()).matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) if (!m[1].startsWith('data:')) kuyruk.push(new URL(m[1], u).href);
    } catch { /* bu dosya sonra, kullanıldıkça alınır */ }
  }
}
self.addEventListener('install', (e) => e.waitUntil(kur().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('ayaz-metraj-') && x !== DEPO).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  const anahtar = e.request.mode === 'navigate' ? registration.scope : u.origin + u.pathname;
  e.respondWith((async () => {
    const c = await caches.open(DEPO), eski = await c.match(anahtar); if (eski && AGIR.test(u.pathname)) return eski;
    const ag = fetch(e.request).then((r) => { if (r.ok && r.type === 'basic') { const k = r.clone(); e.waitUntil(c.put(anahtar, k)); } return r; });
    if (!eski) return ag;
    // Önce ağ (güncel sürüm); ağ yoksa veya yavaşsa önbellek
    return Promise.race([ag.then((r) => (r.ok ? r : eski)).catch(() => eski), new Promise((r) => setTimeout(() => r(eski), BEKLE))]);
  })());
});
