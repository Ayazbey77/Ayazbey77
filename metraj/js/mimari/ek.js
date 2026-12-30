/**
 * Hafriyat, temel altı, yalıtım, cephe, çatı ve ince doğrama kalemleri.
 *   ekOku(mimariFlat, {mimari, beton}) -> Sonuc
 * Kaynaklar: kat planlarının dış sınırı (1 cm ızgarada dıştan taşırma), kesit kotları ve etiketleri,
 * çatı planı, doğrama ve merdiven yazıları. Projede yazmayan/çizilmeyen iş için satır açılmaz.
 */
import { sade, icinde, medyan, sy, yuv, katmanSinifi, formulHesapla } from './ortak.js';
import { paftalar } from './pafta.js';
import { etiketler, mahaller, birimBul, ACIK_MAHAL } from './plan.js';
import { kotOku } from './kesit.js';

const BIRIM = { 'hafriyat.kazi': 'm³', 'hafriyat.dolgu': 'm³', 'hafriyat.blokaj': 'm³', 'beton.grobeton': 'm³', 'cati.oluk': 'm', korkuluk: 'm', denizlik: 'm', esik: 'm', basamak: 'm' };
const trSayi = (s) => Number(String(s).replace(',', '.'));
const kotYaz = (k) => `${k < 0 ? '-' : '+'}${sy(Math.abs(k))}`;
const ortaNokta = (t, b) => { const h = t.h || 12 * b, w = t.s.length * h * 0.4, r = (t.rot * Math.PI) / 180; return [t.x + Math.cos(r) * w - Math.sin(r) * h / 2, t.y + Math.sin(r) * w + Math.cos(r) * h / 2]; };
const topla = (a) => a.reduce((t, v) => t + v, 0);
/** Aynı değerleri gruplayan formül: '3×1,30+1,60' */
function grupla(l) {
  const m = new Map(); for (const v of l) { const s = sy(v); m.set(s, (m.get(s) || 0) + 1); }
  return [...m].map(([s, n]) => (n > 1 ? `${n}×${s}` : s)).join('+');
}
const katNo = (kat) => { const s = sade(kat || ''); if (/BODRUM/.test(s)) return -(Number(/\d+/.exec(s)?.[0]) || 1); if (/ZEMIN/.test(s)) return 0; if (/ASMA/.test(s)) return 0.5; const n = /\d+/.exec(s); return n ? Number(n[0]) : /CATI|TERAS/.test(s) ? 90 : 50; };

/* ---------------- ızgara: dış sınır ---------------- */
class Raster {
  /** k: pencere (çizim birimi), c: hücre (çizim birimi), cm: hücre boyu (cm) */
  constructor(k, b, cm = 4) {
    this.cm = cm; this.c = cm * b; this.x0 = k[0] - 3 * this.c; this.y0 = k[1] - 3 * this.c;
    this.w = Math.ceil((k[2] - k[0]) / this.c) + 7; this.h = Math.ceil((k[3] - k[1]) / this.c) + 7;
    this.g = new Uint8Array(this.w * this.h);
  }
  cizgi(x1, y1, x2, y2) {
    const { w, h, g, c } = this;
    let a = (x1 - this.x0) / c, b = (y1 - this.y0) / c; const dx = (x2 - x1) / c, dy = (y2 - y1) / c;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, a], [dx, w - 1 - a], [-dy, b], [dy, h - 1 - b]]) { if (p === 0) { if (q < 0) return; } else { const r = q / p; if (p < 0) { if (r > t0) t0 = r; } else if (r < t1) t1 = r; } }
    if (t0 > t1) return;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * (t1 - t0) * 2));
    for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n, x = Math.round(a + dx * t), y = Math.round(b + dy * t); if (x >= 0 && y >= 0 && x < w && y < h) g[y * w + x] = 1; }
  }
  hucre(x, y) { const i = Math.round((x - this.x0) / this.c), j = Math.round((y - this.y0) / this.c); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  /** Çizgileri r hücre kalınlaştırır (küçük açıklıkları kapatmak için) */
  kalin(r) {
    const { w, h, g } = this, t = new Uint8Array(w * h), u = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y * w + x]) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) t[y * w + i] = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x]) for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) u[j * w + x] = 1;
    return u;
  }
  /** Tohumdan 4 komşulukla taşırır; engel: g[i] != 0. -> gezilen hücreler (kuyruğun dilimi) */
  tasir(g, tohum, damga, no) {
    const { w, h } = this, q = this.kuyruk || (this.kuyruk = new Int32Array(w * h));
    if (tohum < 0 || g[tohum] || damga[tohum]) return q.subarray(0, 0);
    damga[tohum] = no; q[0] = tohum; let son = 1;
    for (let bas = 0; bas < son; bas++) {
      const i = q[bas], x = i % w, y = (i / w) | 0;
      if (x + 1 < w && !g[i + 1] && !damga[i + 1]) { damga[i + 1] = no; q[son++] = i + 1; }
      if (x > 0 && !g[i - 1] && !damga[i - 1]) { damga[i - 1] = no; q[son++] = i - 1; }
      if (y + 1 < h && !g[i + w] && !damga[i + w]) { damga[i + w] = no; q[son++] = i + w; }
      if (y > 0 && !g[i - w] && !damga[i - w]) { damga[i - w] = no; q[son++] = i - w; }
    }
    return q.subarray(0, son);
  }
  /** Kare elemanla genişletme (v=1) / daraltma (v=0), ayrık iki geçiş */
  gec(s, v, n) {
    const { w, h } = this, t = s.slice(), son = new Int32Array(w);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0, k = -1e9; x < w; x++) { if (s[o + x] === v) k = x; else if (x - k <= n) t[o + x] = v; }
      for (let x = w - 1, k = 1e9; x >= 0; x--) { if (s[o + x] === v) k = x; else if (k - x <= n) t[o + x] = v; }
    }
    const u = t.slice();
    son.fill(-1e9); for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) { if (t[i] === v) son[x] = y; else if (y - son[x] <= n) u[i] = v; }
    son.fill(1e9); for (let y = h - 1; y >= 0; y--) for (let x = 0, i = y * w; x < w; x++, i++) { if (t[i] === v) son[x] = y; else if (son[x] - y <= n) u[i] = v; }
    return u;
  }
  /** Önce 24 cm'den ince çıkıntıları (aks ucu, boşta çizgi) siler, sonra 36 cm'den dar yarıkları (ucu açık duvar içi, derz) kapatır. r: çizgi kalınlaştırması */
  duzle(F, r = 0, ince = 12) {
    const k = Math.round(18 / this.cm), a = Math.round(ince / this.cm) + r;
    return this.gec(this.gec(this.gec(this.gec(F, 0, a), 1, a), 1, k), 0, k);
  }
  /** Pencere kenarının bütün boş hücrelerinden dışarısı */
  disTasir(g) {
    const { w, h } = this, D = new Uint8Array(w * h);
    for (let x = 0; x < w; x++) { this.tasir(g, x, D, 1); this.tasir(g, (h - 1) * w + x, D, 1); }
    for (let y = 0; y < h; y++) { this.tasir(g, y * w, D, 1); this.tasir(g, y * w + w - 1, D, 1); }
    return D;
  }
  /** İç bölgenin (1) en büyük parçası -> { alan m², cevre m, kutu } ; r: çizgi kalınlaştırması (hücre) */
  olc(G, r = 0, ince) {
    // yalnız dolu bölgenin çevresi işlenir
    let a = this.w, c = this.h, d = -1, e = -1;
    for (let i = 0; i < G.length; i++) if (G[i]) { const x = i % this.w, y = (i / this.w) | 0; if (x < a) a = x; if (x > d) d = x; if (y < c) c = y; if (y > e) e = y; }
    if (d < 0) return { alan: 0, cevre: 0, kutu: null };
    const pay = 16, q = Object.create(Raster.prototype);
    Object.assign(q, { cm: this.cm, c: this.c, x0: this.x0 + (a - pay) * this.c, y0: this.y0 + (c - pay) * this.c, w: d - a + 1 + 2 * pay, h: e - c + 1 + 2 * pay });
    const kes = new Uint8Array(q.w * q.h);
    for (let y = c; y <= e; y++) kes.set(G.subarray(y * this.w + a, y * this.w + d + 1), (y - c + pay) * q.w + pay);
    return q.parcaOlc(kes, r, ince);
  }
  parcaOlc(G, r, ince) {
    const F = this.duzle(G, r, ince), { w, h, cm } = this, gor = new Uint8Array(w * h), ters = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) ters[i] = F[i] ? 0 : 1;
    let en = [];
    for (let i = 0; i < w * h; i++) if (F[i] && !gor[i]) { const l = this.tasir(ters, i, gor, 1); if (l.length > en.length) en = l.slice(); }
    // iç delikler parçaya dahildir: yalnız pencere kenarından ulaşılan hücre dışarıdadır
    const K = new Uint8Array(w * h); for (const i of en) K[i] = 1;
    const dis = this.disTasir(K), M = new Uint8Array(w * h); let n = 0;
    for (let i = 0; i < w * h; i++) if (!dis[i]) { M[i] = 1; n++; }
    en = new Int32Array(n); for (let i = 0, j = 0; i < w * h; i++) if (M[i]) en[j++] = i;
    let kenar = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (const i of en) {
      const x = i % w, y = (i / w) | 0;
      kenar += (M[i - 1] ? 0 : 1) + (M[i + 1] ? 0 : 1) + (M[i - w] ? 0 : 1) + (M[i + w] ? 0 : 1);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    // hücre merkezlerinden geçen çokgen: A = n·c² − (P/2)·c + c², P = kenar·c − 4c ; kalınlaştırma payı geri alınır
    const s = cm / 100;
    let A = (en.length - kenar / 2 + 1) * s * s, P = (kenar - 4) * s;
    if (r && en.length) { const o = r * s; A = A - P * o + 4 * o * o; P -= 8 * o; }
    return { alan: en.length ? A : 0, cevre: en.length ? P : 0, kutu: [this.x0 + x0 * this.c, this.y0 + y0 * this.c, this.x0 + x1 * this.c, this.y0 + y1 * this.c] };
  }
}

const parcalar = (p) => {
  if (p.t === 'L') return [[p.x1, p.y1, p.x2, p.y2]];
  if (p.t === 'P') { const out = [], n = p.pts.length; for (let i = 0; i + 1 < n + (p.closed ? 1 : 0); i++) out.push([...p.pts[i], ...p.pts[(i + 1) % n]]); return out; }
  return [];
};

/**
 * Plan dış sınırı. etiket: içeride kalması gereken mahal noktaları [{x,y}], balkon: [{x,y,A}]
 * -> { dis: {alan,cevre,kutu}, bina: balkonlar çıkınca, balkonlar:[{A, serbest m, kutu}], kapandi }
 */
function disSinir(pf, cizgiler, b, { etiket = [], balkon = [], ayikla = true, enAz = 0 } = {}) {
  const [X0, Y0, X1, Y1] = pf.kutu, W = X1 - X0, H = Y1 - Y0;
  let k = pf.kutu;
  if (etiket.length) { const xs = etiket.map((q) => q.x), ys = etiket.map((q) => q.y), m = 1100 * b; k = [Math.max(X0, Math.min(...xs) - m), Math.max(Y0, Math.min(...ys) - m), Math.min(X1, Math.max(...xs) + m), Math.min(Y1, Math.max(...ys) + m)]; }
  const iz = new Raster(k, b);
  const kenarda = (x1, y1, x2, y2) => (Math.abs(x2 - x1) > 0.8 * W || Math.abs(y2 - y1) > 0.8 * H) // pafta çerçevesi
    || (Math.abs(x1 - x2) < b && (x1 - X0 < 0.012 * W || X1 - x1 < 0.012 * W)) || (Math.abs(y1 - y2) < b && (y1 - Y0 < 0.012 * H || Y1 - y1 < 0.012 * H));
  for (const c of cizgiler) if (!kenarda(...c)) iz.cizgi(c[0], c[1], c[2], c[3]);
  const { w, h } = iz, n = w * h;
  let son = null;
  for (const r of [0, 2, 6]) {
    const g = r ? iz.kalin(r) : iz.g, D = iz.disTasir(g);
    const F = new Uint8Array(n); for (let i = 0; i < n; i++) F[i] = D[i] ? 0 : 1;
    const ic = etiket.filter((q) => { const i = iz.hucre(q.x, q.y); return i >= 0 && F[i]; }).length;
    son = { r, g, F, D, oran: etiket.length ? ic / etiket.length : 1 };
    if (son.oran > 0.97 && (!enAz || iz.olc(F, r, 18).alan >= enAz)) break;
  }
  const { g, F, D, r } = son;
  // yazısız, kalın ve dışa komşu kapalı bölgeler (ışıklık, teras sınır çizgisi) yapıdan sayılmaz
  if (ayikla && etiket.length) {
    const gor = new Uint8Array(n), etiketli = new Set(etiket.map((q) => iz.hucre(q.x, q.y))), yaricap = Math.ceil(30 / iz.cm);
    for (let i = 0; i < n; i++) if (F[i] && !g[i] && !gor[i]) {
      const l = iz.tasir(g, i, gor, 1);
      if (l.length * iz.cm * iz.cm < 1e4) continue; // < 1 m²
      if (l.some((j) => etiketli.has(j))) continue;
      const set = new Set(l);
      const kalin = l.some((j) => [-yaricap, yaricap].every((d) => set.has(j + d) && set.has(j + d * w)));
      if (!kalin) continue;
      const disKomsu = l.some((j) => [1, -1, w, -w].some((d) => { if (!g[j + d]) return false; for (let q = 2; q <= 4 + r; q++) if (D[j + d * q]) return true; return false; }));
      if (!disKomsu) continue;
      // yapıyı saran halka (üst saçak çizgisi vb.) balkon kenarı ölçümünde de dışarısıdır
      let x0 = w, x1 = 0, y0 = n, y1 = 0; for (const j of l) { const x = j % w, y = (j / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const x = etiket.map((q) => (q.x - iz.x0) / iz.c), y = etiket.map((q) => (q.y - iz.y0) / iz.c), halka = x1 - x0 > Math.max(...x) - Math.min(...x) && y1 - y0 > Math.max(...y) - Math.min(...y);
      for (const j of l) { F[j] = 0; if (halka) D[j] = 1; }
      for (const j of l) { F[j] = 0; D[j] = 1; }
    }
  }
  const ince = ayikla ? 12 : 18;
  let disBellek; const disOlc = () => (disBellek ??= iz.olc(F, r, ince));
  // balkonlar; ucu açık duvar içleri (dar yarıklar) korkuluk ölçümünde dışarı sayılmaz
  const k18 = Math.round(18 / iz.cm), genis = balkon.length ? iz.gec(iz.gec(D, 0, k18), 1, k18) : null;
  const gor = new Uint8Array(n), B = new Uint8Array(F), balkonlar = [];
  for (const q of balkon) {
    const i = iz.hucre(q.x, q.y); if (i < 0) continue;
    const l = iz.tasir(iz.g, i, gor, 1); if (!l.length) continue;
    const set = new Set(l), alan = (l.length * iz.cm * iz.cm) / 1e4;
    if (q.A && (alan > 1.5 * q.A || alan < 0.5 * q.A)) { balkonlar.push({ A: q.A, serbest: null, x: q.x, y: q.y }); continue; }
    let serbest = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    const uzak = Math.ceil(18 / iz.cm), disari = [];
    for (const j of l) {
      const x = j % w, y = (j / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const d of [1, -1, w, -w]) if (!set.has(j + d)) for (let s = 1; s <= uzak; s++) { const z = j + d * s; if (z < 0 || z >= n) break; if (genis[z]) { serbest++; disari.push([j, d, s]); break; } }
    }
    balkonlar.push({ A: q.A, serbest: (serbest * iz.cm) / 100, x: q.x, y: q.y, kutu: [iz.x0 + x0 * iz.c, iz.y0 + y0 * iz.c, iz.x0 + x1 * iz.c, iz.y0 + y1 * iz.c] });
    for (const j of l) B[j] = 0;
    // korkuluk çizgileri de çıkar
    for (const [j, d, m] of disari) for (let t = 1; t < m; t++) B[j + d * t] = 0;
  }
  const bina = balkonlar.length ? iz.olc(B, r, ince) : disOlc();
  return { get dis() { return disOlc(); }, bina, balkonlar, oran: son.oran, kapatma: r };
}

/* ---------------- kesit kotları ---------------- */
const KOT_ADI = /KOTU\b|DOSEME USTU|TEMEL (USTU|ALTI)/;
/** Kot adı yazısını değerine bağlar: önce paftadaki yaygın kayma, sonra en yakın çift */
function kotlar(yazi, b) {
  const deger = yazi.map((t) => ({ t, k: kotOku(t.S) })).filter((q) => q.k !== null && /[+\-±]/.test(q.t.S));
  const ad = yazi.filter((t) => KOT_ADI.test(t.S) && kotOku(t.S) === null);
  const cift = [];
  for (const a of ad) for (const q of deger) { const dx = Math.abs(q.t.x - a.x) / b, dy = (q.t.y - a.y) / b; if (dx < 250 && Math.abs(dy) < 80) cift.push({ a, q, dx, dy }); }
  const say = new Map(); for (const c of cift) if (c.dx < 120) { const v = Math.round(c.dy / 5); say.set(v, (say.get(v) || 0) + 1); }
  let kay = 0, cok = 0; for (const [v, m] of say) { const t = m + (say.get(v - 1) || 0) + (say.get(v + 1) || 0); if (t > cok || (t === cok && m > (say.get(kay) || 0))) { cok = t; kay = v; } }
  cift.sort((p, q) => Math.abs(p.dy - kay * 5) + 0.3 * p.dx - (Math.abs(q.dy - kay * 5) + 0.3 * q.dx));
  const kul = new Set(), out = [];
  for (const c of cift) if (Math.abs(c.dy - kay * 5) < 25 && !kul.has(c.a) && !kul.has(c.q)) { kul.add(c.a).add(c.q); out.push({ ad: c.a.S, k: c.q.k, x: c.q.t.x, y: c.q.t.y }); }
  return out;
}

/** Kesit çiziminden radye taşması (cm): radye genişliği − bodrum dış yüz genişliği, yarısı */
function radyeTasma(cizgiler, liste, b) {
  const k = (re) => liste.filter((q) => re.test(q.ad)).map((q) => q.k);
  const alt = k(/TEMEL ALTI/), ust = k(/TEMEL USTU/), zem = k(/TESVIYE USTU|DOGAL/);
  if (!alt.length || !ust.length) return [];
  const a = medyan(alt), u = medyan(ust), yer = zem.length ? Math.max(...zem) : 0;
  const yatay = cizgiler.filter(([x1, y1, x2, y2]) => Math.abs(y1 - y2) < 0.3 * b && Math.abs(x2 - x1) > 100 * b).map(([x1, y1, x2]) => [y1, Math.min(x1, x2), Math.max(x1, x2)]);
  const dusey = cizgiler.filter(([x1, y1, x2, y2]) => Math.abs(x1 - x2) < 0.3 * b && Math.abs(y2 - y1) > 100 * b).map(([x1, y1, , y2]) => [x1, Math.min(y1, y2), Math.max(y1, y2)]);
  // kot 0'ın yüksekliği: kotlardaki uzun çizgilerin oylaması
  const oy = new Map(); for (const [y] of yatay) for (const v of [a, u]) { const q = Math.round((y - v * 100 * b) / b); oy.set(q, (oy.get(q) || 0) + 1); }
  const skor = (q) => [a, u].filter((v) => yatay.some(([y]) => Math.abs(y - (q * b + v * 100 * b)) < 2 * b)).length;
  const aday = [...oy.keys()].filter((q) => skor(q) === 2);
  if (!aday.length) return [];
  const yakin = liste.filter((q) => /TEMEL ALTI/.test(q.ad)).map((q) => q.y);
  aday.sort((p, q) => Math.min(...yakin.map((y) => Math.abs(p * b + a * 100 * b - y))) - Math.min(...yakin.map((y) => Math.abs(q * b + a * 100 * b - y))));
  const y0 = aday[0] * b, out = [];
  // radye üstünde kısa parçalar da (asansör çukuru yanı) genişliğe dahildir
  const seviye = cizgiler.filter(([x1, y1, x2, y2]) => Math.abs(y1 - y2) < 0.3 * b && Math.abs(x2 - x1) > 20 * b && Math.abs(y1 - y0 - u * 100 * b) < 2 * b).map(([x1, y1, x2]) => [y1, Math.min(x1, x2), Math.max(x1, x2)]).sort((p, q) => p[1] - q[1]);
  const gruplar = [];
  for (const [, x1, x2] of seviye) { const son = gruplar.at(-1); if (son && x1 - son[1] < 500 * b) son[1] = Math.max(son[1], x2); else gruplar.push([x1, x2]); }
  for (const [g1, g2] of gruplar) {
    if (g2 - g1 < 400 * b) continue;
    const du = dusey.filter(([x, y1, y2]) => x > g1 + 5 * b && x < g2 - 5 * b && y1 < y0 + u * 100 * b + 60 * b && y2 > y0 + (u + 0.6 * (yer - u)) * 100 * b && y1 > y0 + u * 100 * b - 5 * b).map((q) => q[0]);
    if (du.length < 2) continue;
    const e = (g2 - g1 - (Math.max(...du) - Math.min(...du))) / 2 / b;
    if (e >= 0 && e <= 150) out.push({ e, gen: (g2 - g1) / b / 100 });
  }
  return out;
}

/* ---------------- merdiven kolu genişliği ---------------- */
function kolGenisligi(cizgiler, x, y, g, b) {
  const sonuc = [];
  for (const dik of [true, false]) {
    const l = [];
    for (const [x1, y1, x2, y2, katman] of cizgiler) {
      const L = Math.hypot(x2 - x1, y2 - y1) / b; if (L < 70 || L > 260) continue;
      if (dik ? Math.abs(x1 - x2) > 0.5 * b : Math.abs(y1 - y2) > 0.5 * b) continue;
      if (Math.hypot((x1 + x2) / 2 - x, (y1 + y2) / 2 - y) > 500 * b) continue;
      l.push({ p: (dik ? x1 : y1) / b, q: (dik ? Math.min(y1, y2) : Math.min(x1, x2)) / b, L, m: /MERD|STAIR/.test(sade(katman)) });
    }
    const kume = l.some((s) => s.m) ? l.filter((s) => s.m) : l;
    kume.sort((p, q) => p.p - q.p);
    for (const s of kume) {
      let n = 1, p = s.p; const boy = [s.L];
      for (;;) { const t = kume.find((z) => Math.abs(z.p - p - g) <= 3 && Math.abs(z.q - s.q) < 8 && Math.abs(z.L - s.L) < 12); if (!t) break; p = t.p; n++; boy.push(t.L); }
      if (n >= 4) sonuc.push({ n, w: medyan(boy) });
    }
  }
  if (!sonuc.length) return null;
  const en = Math.max(...sonuc.map((s) => s.n));
  return medyan(sonuc.filter((s) => s.n >= en - 1).map((s) => s.w)) / 100;
}

/* ---------------- ana ---------------- */
export function ekOku(flat, { beton = null } = {}) {
  const sonuc = { satirlar: [], uyarilar: [], eksikler: [], sayim: {}, katlar: [], bloklar: [] };
  const uyari = (seviye, mesaj, kutu) => sonuc.uyarilar.push(kutu ? { seviye, mesaj, kutu } : { seviye, mesaj });
  const eksik = (kalem, neden) => { if (!sonuc.eksikler.some((q) => q.kalem === kalem && q.neden === neden)) sonuc.eksikler.push({ kalem, neden }); };
  const idler = new Map();
  const satir = (kalem, { ad, tur, kat, blok = null, formul, neden, kutu, secenekler }) => {
    let id = `${kalem}|${blok ?? '-'}|${kat ?? '-'}|${ad}`; const n = (idler.get(id) || 0) + 1; idler.set(id, n); if (n > 1) id += `#${n}`;
    let miktar = null;
    if (formul) { miktar = yuv(formulHesapla(formul), 2); if (!(miktar >= 0)) { neden = `${neden ? neden + '; ' : ''}hesap eksi çıktı`; miktar = null; formul = ''; } }
    const s = { id, kalem, ad, tur, kat, blok, miktar, birim: BIRIM[kalem] || 'm²', formul: formul || '', durum: miktar === null ? 'belirsiz' : neden ? 'uyarili' : 'kesin', kutu };
    if (s.durum !== 'kesin') s.neden = neden || 'miktar hesaplanamadı';
    if (secenekler?.length) s.secenekler = secenekler.map((o) => ({ etiket: o.etiket, miktar: yuv(formulHesapla(o.formul), 2), formul: o.formul }));
    sonuc.satirlar.push(s);
    return s;
  };

  const { paftalar: pfl, yazi, sorunlu = [] } = paftalar(flat);
  ayrilamayanlar(flat, pfl, sorunlu, uyari, eksik);
  const planlar = pfl.filter((p) => p.tur === 'plan'), kesitler = pfl.filter((p) => p.tur === 'kesit' && !/DETAY|1 ?\/ ?(5|10|20|25)\b/.test(sade(p.baslik)));
  if (!planlar.length) { uyari('hata', 'Mimari plan paftası bulunamadı; hafriyat, yalıtım, cephe, çatı ve doğrama ekleri okunamadı.'); return sonuc; }

  // primler paftalara bir kez dağıtılır
  const ilgili = [...planlar, ...kesitler], icerik = new Map(ilgili.map((p) => [p, { cizgi: [], tum: [], yay: [] }]));
  const bul = (x, y) => ilgili.find((p) => icinde(p.kutu, x, y));
  let son = null;
  const paf = (x, y) => (son && icinde(son.kutu, x, y) ? son : (son = bul(x, y) || son));
  const sinif = new Map(), disla = (katman) => { let v = sinif.get(katman); if (v === undefined) sinif.set(katman, (v = katmanSinifi(katman) === 'disla')); return v; };
  for (const p of flat.prims) {
    if (p.t === 'A') { const q = paf(p.x, p.y); if (q && icinde(q.kutu, p.x, p.y)) icerik.get(q).yay.push(p); }
    if (p.t !== 'L' && p.t !== 'P' && p.t !== 'A') continue;
    const dis = disla(p.layer);
    let s = parcalar(p);
    if (p.t === 'A') { let d = p.a1 - p.a0; if (d < 0) d += 360; const n = Math.max(2, Math.ceil(d / 10)), u = (i) => { const a = ((p.a0 + (d * i) / n) * Math.PI) / 180; return [p.x + p.r * Math.cos(a), p.y + p.r * Math.sin(a)]; }; s = Array.from({ length: n }, (_, i) => [...u(i), ...u(i + 1)]); }
    for (const c of s) { const q = paf(c[0], c[1]); if (!q || !icinde(q.kutu, c[0], c[1])) continue; const o = icerik.get(q); c.push(p.layer); o.tum.push(c); if (!dis) o.cizgi.push(c); }
  }
  const yazilar = new Map(ilgili.map((p) => [p, yazi.filter((t) => icinde(p.kutu, t.x, t.y))]));
  const etk = new Map(planlar.map((p) => [p, etiketler(yazilar.get(p))]));

  // çizim birimi: kapı yayları
  const oylar = planlar.map((p) => birimBul(etk.get(p).kapi, icerik.get(p).yay)).filter(Boolean);
  const b = oylar.length ? medyan(oylar) : null;
  if (!b) { uyari('hata', 'Çizim birimi kapı etiketlerinden belirlenemedi; hafriyat, yalıtım, cephe, çatı ve doğrama ekleri ölçülemedi.'); return sonuc; }

  const bloklar = [...new Set(pfl.map((p) => p.blok))].filter((q) => planlar.some((p) => p.blok === q));
  sonuc.bloklar = bloklar.filter(Boolean);

  // yapısal temel (betonKalipOku): alan ve çevre formülden
  let yapiTemel = null;
  if (beton?.satirlar) {
    const bt = beton.satirlar.find((s) => s.kalem === 'beton.temel' && s.formul), kt = beton.satirlar.find((s) => s.kalem === 'kalip.temel' && s.formul);
    const A = bt && /^\s*(\d+(?:,\d+)?)\s*×/.exec(bt.formul), P = kt && /^\s*(\d+(?:,\d+)?)\s*×/.exec(kt.formul);
    if (A && P) yapiTemel = { A: trSayi(A[1]), P: trSayi(P[1]), blok: bt.blok };
  }

  /* --- her blok için plan dış sınırları --- */
  const veri = bloklar.map((blok) => {
    const pl = planlar.filter((p) => p.blok === blok), ks = kesitler.filter((p) => p.blok === blok);
    const katPl = pl.filter((p) => !p.cati), cati = pl.filter((p) => p.cati);
    const sinir = new Map();
    for (const p of katPl) {
      const e = etk.get(p), m = mahaller(e, b).mahal, nk = (t) => { const [x, y] = ortaNokta(t, b); return { x, y }; };
      const etiket = [...e.alan.map((q) => nk(q.t)), ...e.ad.map((q) => nk(q.t))];
      const balkon = m.filter((q) => ACIK_MAHAL.test(q.S)).map((q) => ({ ...nk(q.t), A: q.A }));
      if (etiket.length >= 2) sinir.set(p, { ...disSinir(p, icerik.get(p).cizgi, b, { etiket, balkon }), mahal: m });
    }
    const kl = [], ksY = [], tasma = [], gen = [];
    for (const p of ks) {
      const Y = yazilar.get(p), l = kotlar(Y, b);
      kl.push(...l); ksY.push(...Y.map((t) => t.S)); for (const r of radyeTasma(icerik.get(p).cizgi, l, b)) { tasma.push(r.e); gen.push(r.gen); }
    }
    const enAlt = [...sinir.keys()].sort((p, q) => katNo(p.katlar[0]) - katNo(q.katlar[0]))[0];
    const d = enAlt && sinir.get(enAlt).dis, e = tasma.length ? yuv(topla(tasma) / tasma.length / 100, 2) : null;
    const mimariA = d && d.alan > 0 && e !== null ? d.alan + d.cevre * e + 4 * e * e : null;
    return { blok, katPl, cati, ks, sinir, kl, ksY, tasma, gen, enAlt, mimariA };
  });
  // statik temel hangi bloğa ait: tek blok, aynı ad ya da alanı açıkça en yakın olan tek blok
  let yapiV = null;
  if (yapiTemel) {
    // statik radyenin kenar boyları (dikdörtgen varsayımıyla) kesitte çizilen radye genişliğiyle aynı olan blok
    const y = yapiTemel.P / 2, kok = Math.sqrt(Math.max(0, y * y - 4 * yapiTemel.A)), kenar = [(y - kok) / 2, (y + kok) / 2];
    const tutan = veri.filter((V) => V.mimariA && Math.abs(V.mimariA - yapiTemel.A) < 0.12 * yapiTemel.A && V.gen.some((g) => kenar.some((k) => Math.abs(g - k) < 0.006 * k)));
    yapiV = veri.length === 1 ? veri[0] : veri.find((V) => yapiTemel.blok && V.blok === yapiTemel.blok) || (tutan.length === 1 ? tutan[0] : null);
    if (!yapiV) uyari('uyari', `Statik temel alanı (${sy(yapiTemel.A)} m²) hangi bloğa ait belirlenemedi; temel altı kalemlerinde mimariden türetilen alan kullanıldı.`);
  }

  for (const V of veri) {
    const { blok, katPl, cati, ks, sinir, kl, ksY, tasma, enAlt } = V;
    const bAd = blok ? `${blok} blok: ` : '';
    const yazar = (re) => ksY.some((s) => re.test(s));
    const kotS = (re) => kl.filter((q) => re.test(q.ad)).map((q) => q.k);
    const tekKot = (re) => { const v = [...new Set(kotS(re).map((x) => yuv(x, 2)))]; return { v: medyan(kotS(re)), hepsi: v }; };
    const hafriyat = tekKot(/HAFRIYAT/), tAlt = tekKot(/TEMEL ALTI/), tUst = tekKot(/TEMEL USTU/), tesviye = tekKot(/TESVIYE USTU/), dogal = tekKot(/DOGAL/);
    const zemin = tesviye.v ?? dogal.v ?? null;
    const taban = enAlt ? sinir.get(enAlt).dis : null;
    const bodrum = enAlt && katNo(enAlt.katlar[0]) < 0;

    /* --- temel alanı --- */
    const e = tasma.length ? yuv(topla(tasma) / tasma.length / 100, 2) : null;
    let temel = null;
    if (taban && taban.alan > 0 && e !== null) {
      const A = V.mimariA;
      temel = { A, f: `(${sy(taban.alan)}+${sy(taban.cevre)}×${sy(e)}+4×${sy(e)}×${sy(e)})`, neden: `${bAd}temel dış sınırı statik projeden alınamadı; alt kat dış sınırı kesitte çizilen ${sy(e)} m radye taşmasıyla büyütüldü` };
      if (new Set(tasma.map((v) => Math.round(v / 5))).size > 1) temel.neden += `; kesitlerde taşma farklı (${tasma.map((v) => sy(v / 100)).join(' / ')}), ortalaması alındı`;
      if (sinir.get(enAlt).oran <= 0.97) temel.neden += '; kat dış sınırı tam kapanmıyor, alanı kontrol edin';
    }
    if (yapiTemel && V === yapiV) {
      const fark = temel ? (yapiTemel.A - temel.A) / temel.A : 0;
      temel = { A: yapiTemel.A, f: sy(yapiTemel.A), mimari: temel, neden: temel && Math.abs(fark) > 0.03 ? `${bAd}statik temel planındaki radye alanı kullanıldı; mimariden türetilen alan ${sy(temel.A)} m² (fark %${sy(Math.abs(fark) * 100, 1)})` : null };
    }
    const temelKutu = taban?.kutu;
    const temelSatir = (kalem, ad, carpan, carpanAd, neden, secenekler) => {
      if (!temel) { satir(kalem, { ad, tur: 'temel', kat: 'TEMEL', blok, neden: `${bAd}temel alanı belirlenemedi (statik temel planı yok, kesitte radye taşması okunamadı)`, kutu: temelKutu }); return; }
      const sec = [...(secenekler || []), ...(temel.mimari ? [{ etiket: 'Mimariden türetilen temel alanı', formul: carpan === null ? temel.mimari.f : `${temel.mimari.f}×${carpan}` }] : [])];
      satir(kalem, { ad, tur: 'temel', kat: 'TEMEL', blok, formul: carpan === null ? temel.f : `${temel.f}×${carpan} [alan × ${carpanAd}]`, neden: [temel.neden, neden].filter(Boolean).join('; ') || null, kutu: temelKutu, secenekler: sec });
    };

    const groM = ksY.map((s) => /GRO ?BETON\D{0,6}(\d{1,2})\s*CM/.exec(s)).filter(Boolean).map((m) => Number(m[1]) / 100);
    const gro = groM.length ? medyan(groM) : null;
    if (yazar(/GRO ?BETON/)) {
      if (gro === null) satir('beton.grobeton', { ad: 'Grobeton', tur: 'temel', kat: 'TEMEL', blok, neden: `${bAd}grobeton yazılı ama kalınlığı yazmıyor`, kutu: temelKutu });
      else temelSatir('beton.grobeton', 'Grobeton', sy(gro), 'yazılı kalınlık', new Set(groM).size > 1 ? `${bAd}grobeton kalınlığı yazıları çelişiyor` : null);
    }
    if (yazar(/BLOKAJ/)) {
      const t = hafriyat.v !== null && tAlt.v !== null && gro !== null ? yuv(tAlt.v - hafriyat.v - gro, 2) : null;
      if (t === null || t <= 0.04) satir('hafriyat.blokaj', { ad: 'Blokaj', tur: 'temel', kat: 'TEMEL', blok, neden: `${bAd}blokaj yazılı ("bak. S.P.") ama kalınlığı kesit kotlarından çıkarılamadı`, kutu: temelKutu });
      else temelSatir('hafriyat.blokaj', 'Blokaj', sy(t), 'kalınlık', `${bAd}blokaj kalınlığı yazılı değil; temel altı ${kotYaz(tAlt.v)} − hafriyat ${kotYaz(hafriyat.v)} − grobeton ${sy(gro)} = ${sy(t)} m alındı`);
    }

    /* --- kazı, dolgu --- */
    const ustKot = dogal.hepsi.length ? topla(dogal.hepsi) / dogal.hepsi.length : tesviye.v;
    if (hafriyat.v === null) uyari('bilgi', `${bAd}projede hafriyat kotu yazmıyor, temel kazısı ve geri dolgu metraja katılmadı.`);
    else if (ustKot === undefined || ustKot === null) eksik('hafriyat.kazi', `${bAd}hafriyat kotu yazılı ama zemin (tesviye / doğal eğim) kotu okunamadı`);
    else {
      const H = yuv(ustKot - hafriyat.v, 2);
      const n = [dogal.hepsi.length ? `zemin kotu kesitteki doğal eğim kotlarının ortalaması (${dogal.hepsi.map(kotYaz).join(' / ')})` : `zemin kotu tesviye üstü ${kotYaz(ustKot)}`,
        'çalışma payı ve şev eklenmedi (yalnız temel dış sınırı × derinlik)', new Set(hafriyat.hepsi).size > 1 ? `hafriyat kotu kesitlerde farklı: ${hafriyat.hepsi.map(kotYaz).join(' / ')}` : ''].filter(Boolean).join('; ');
      const sec = dogal.hepsi.length && tesviye.v !== null && tesviye.v !== undefined && temel ? [{ etiket: `Tesviye kotundan (${kotYaz(tesviye.v)})`, formul: `${temel.f}×${sy(tesviye.v - hafriyat.v)}` }] : null;
      temelSatir('hafriyat.kazi', 'Temel kazısı', sy(H), 'derinlik', `${bAd}${n}`, sec);
    }
    const sonZemin = tesviye.v ?? (dogal.hepsi.length ? topla(dogal.hepsi) / dogal.hepsi.length : null);
    const Hp = bodrum && sonZemin !== null && tUst.v !== null ? yuv(sonZemin - tUst.v, 2) : null;
    if (hafriyat.v !== null && Hp > 0 && temel && taban.alan > 0) {
      satir('hafriyat.dolgu', { ad: 'Temel çevresi geri dolgu', tur: 'temel', kat: 'TEMEL', blok, formul: `(${temel.f}-${sy(taban.alan)})×${sy(Hp)} [(temel alanı − bodrum dış alanı) × (zemin − temel üstü)]`, neden: `${bAd}yalnız radye üstünde bodrum perdesi dışında kalan şerit; şev, çalışma payı ve blokaj/grobeton kenarı dahil değil${temel.neden ? '; ' + temel.neden : ''}`, kutu: temelKutu });
    } else if (hafriyat.v !== null && bodrum) eksik('hafriyat.dolgu', `${bAd}geri dolgu için bodrum dış sınırı, temel alanı veya kotlar okunamadı`);
    else if (hafriyat.v !== null) uyari('bilgi', `${bAd}projede bodrum kat planı yok, temel çevresi geri dolgusu metraja katılmadı.`);

    /* --- temel ve perde yalıtımı --- */
    const su = yazar(/SU YALITIM|SU VE ISI YALITIM|MEMBRAN/), isi = yazar(/ISI YALITIM/);
    const temelNot = yazar(/RADYE|TEMEL ALTI/);
    if (su && temelNot) temelSatir('yalitim.suTemel', 'Temel su yalıtımı', null, '', null);
    if (isi && temelNot) temelSatir('yalitim.isiTemel', 'Temel ısı yalıtımı', null, '', `${bAd}temel kesit etiketinde ısı yalıtımı radye üzerinde yazılı; radye alanı alındı, iç döşeme alanı ise seçenekten alın`, taban?.alan ? [{ etiket: 'Bodrum dış sınır alanı', formul: sy(taban.alan) }] : null);
    const perdeEtiket = ksY.some((s) => /PERDE/.test(s) && /YALITIM/.test(s));
    if (bodrum && perdeEtiket) {
      for (const [kalem, ad, re] of [['yalitim.suPerde', 'Bodrum perdesi su yalıtımı', /SU( VE ISI)? YALITIM/], ['yalitim.isiPerde', 'Bodrum perdesi ısı yalıtımı', /ISI( VE SU)? YALITIM|SU VE ISI YALITIM/]]) {
        if (!ksY.some((s) => /PERDE/.test(s) && re.test(s))) continue;
        if (!(Hp > 0) || !taban.cevre) { satir(kalem, { ad, tur: 'perde', kat: enAlt.katlar[0], blok, neden: `${bAd}perde yüksekliği için temel üstü ve zemin kotu okunamadı`, kutu: taban.kutu }); continue; }
        satir(kalem, { ad, tur: 'perde', kat: enAlt.katlar[0], blok, formul: `${sy(taban.cevre)}×${sy(Hp)} [bodrum dış çevresi × (zemin − temel üstü)]`, neden: `${bAd}bütün bodrum dış çevresi zemin altında kabul edildi (${kotYaz(tUst.v)} … ${kotYaz(sonZemin)}); radye alın yüzü dahil değil`, kutu: taban.kutu });
      }
    }

    /* --- cephe --- */
    const manto = yazar(/MANTOLAMA|YALITIM MALZEMESI|DIS (CEPHE )?(ISI )?YALITIM/), boya = yazar(/DIS SIVA|DIS CEPHE|DIS BOYA/) && yazar(/BOYA/);
    const ustler = katPl.filter((p) => katNo(p.katlar[0]) >= 0).flatMap((p) => p.katlar.map((kat) => ({ p, kat }))).sort((x, y) => katNo(x.kat) - katNo(y.kat));
    // döşeme kotları: birbirine 1,5 m'den yakın olanlar (kademeli döşeme) tek kat sayılır
    const dos = [];
    for (const v of kl.filter((q) => /DOSEME USTU/.test(q.ad) && !/ASANSOR|MERDIVEN|BODRUM/.test(q.ad) && q.k > -1).map((q) => q.k).sort((x, y) => x - y)) if (!dos.length || v - dos.at(-1) > 1.5) dos.push(v);
    if ((manto || boya) && ustler.length) {
      ustler.forEach(({ p, kat }, i) => {
        const s = sinir.get(p); if (!s) return;
        const alt = i === 0 && zemin !== null ? Math.min(zemin, dos[0] ?? zemin) : dos[i], ust = dos[i + 1];
        const e2 = etk.get(p), disKapi = e2.kapi.filter((q) => q.w >= 100 && yakinSinir(s, q.t, b, 90)), pen = tekil(e2.pen, b);
        const bosluk = [...pen, ...tekil(disKapi, b)];
        const kalemler = [manto && ['cephe.mantolama', 'Mantolama'], boya && ['cephe.boya', 'Dış cephe boyası']].filter(Boolean);
        for (const [kalem, ad] of kalemler) {
          if (alt === undefined || ust === undefined) { satir(kalem, { ad, tur: 'duvar', kat, blok, neden: `${bAd}${kat} için cephe yüksekliği kesit döşeme kotlarından bulunamadı`, kutu: s.bina.kutu }); continue; }
          const m = new Map(); for (const q of bosluk) { const k = `${sy(q.w / 100)}×${sy(q.h / 100)}`; m.set(k, (m.get(k) || 0) + 1); }
          const dus = [...m].map(([k, n]) => `-${n > 1 ? n + '×' : ''}${k}`).join('');
          satir(kalem, { ad, tur: 'duvar', kat, blok, formul: `${sy(s.bina.cevre)}×${sy(ust - alt)}${dus} [dış çevre × yükseklik − pencere ve dış kapılar]`, neden: `${bAd}balkonlar hariç plan dış çevresi ve ${kotYaz(alt)} … ${kotYaz(ust)} yüksekliği; parapet, saçak altı, döşeme alınları ve söve yüzleri dahil değil${s.oran <= 0.97 ? '; kat dış sınırı tam kapanmıyor' : ''}`, kutu: s.bina.kutu });
        }
      });
    } else if (ustler.length) {
      if (!manto) uyari('bilgi', `${bAd}projede dış cephe yalıtımı (mantolama) yazmıyor, metraja katılmadı.`);
      if (!boya) uyari('bilgi', `${bAd}projede dış cephe sıvası/boyası yazmıyor, metraja katılmadı.`);
    }

    /* --- çatı --- */
    if (cati.length) {
      const puan = (p) => yazilar.get(p).filter((t) => /KIREMIT|OLU[GK]|EGIM|%/.test(t.S)).length;
      const p = [...cati].sort((x, y) => puan(y) - puan(x))[0], Y = yazilar.get(p);
      const egim = [...Y.map((t) => /%\s*(\d{1,3})\s*EGIM|EGIM\w*\s*[:=]?\s*%\s*(\d{1,3})/.exec(t.S)).filter(Boolean).map((m) => Number(m[1] ?? m[2]) / 100)];
      const ortu = Y.find((t) => /KIREMIT|SHINGLE|CATI ORTU|SANDVIC|KENET|MEMBRAN/.test(t.S));
      const oluk = Y.filter((t) => /(YAGMUR )?OLU[GK]/.test(t.S));
      if (ortu || egim.length || oluk.length) {
        const merkez = Y.filter((t) => /KIREMIT|EGIM|OLU[GK]|PARAPET/.test(t.S)).map((t) => ({ x: t.x, y: t.y }));
        // çatı, katların dış sınırından küçük olamaz: küçükse sınır çizgisi kapanmıyor demektir
        const katEn = Math.max(0, ...[...sinir.values()].map((q) => q.bina.alan));
        const s = disSinir(p, icerik.get(p).cizgi, b, { etiket: merkez.length >= 3 ? merkez : [], ayikla: false, enAz: 0.8 * katEn }).dis;
        if (s.alan < 0.8 * katEn || (katEn && s.alan > 2.5 * katEn)) { s.alan = 0; s.cevre = 0; }
        if (ortu || egim.length) {
          const eg = egim.length ? medyan(egim) : null;
          if (eg === null) satir('cati.ortu', { ad: 'Çatı örtüsü', tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}çatı eğimi yazılı değil; yatay izdüşüm ${sy(s.alan)} m²`, kutu: s.kutu });
          else if (!(s.alan > 0)) satir('cati.ortu', { ad: 'Çatı örtüsü', tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}çatı planında dış sınır kapanmıyor; kat dış sınırından (${sy(katEn)} m²) hesaplamak için seçeneği onaylayın`, kutu: p.kutu, secenekler: katEn ? [{ etiket: 'Kat dış sınırı × eğim katsayısı', formul: `${sy(katEn)}×${sy(Math.sqrt(1 + eg * eg), 4)}` }] : null });
          else {
            const k = yuv(Math.sqrt(1 + eg * eg), 4);
            satir('cati.ortu', { ad: `Çatı örtüsü %${Math.round(eg * 100)}`, tur: 'doseme', kat: 'ÇATI', blok, formul: `${sy(s.alan)}×${sy(k, 4)} [çatı planı alanı × √(1+eğim²)]`, neden: `${bAd}baca ve çatı çıkışı boşlukları düşülmedi${new Set(egim).size > 1 ? `; farklı eğim yazıları var: ${[...new Set(egim)].map((v) => '%' + Math.round(v * 100)).join(', ')}` : ''}${Y.some((t) => /PARAPET/.test(t.S)) ? '; dış sınır parapet dış yüzünü içerebilir' : ''}`, kutu: s.kutu });
          }
        }
        if (oluk.length) {
          if (!(s.cevre > 0)) satir('cati.oluk', { ad: 'Yağmur oluğu', tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}çatı planında dış sınır kapanmıyor`, kutu: p.kutu });
          else satir('cati.oluk', { ad: 'Yağmur oluğu', tur: 'doseme', kat: 'ÇATI', blok, formul: `${sy(s.cevre)} [çatı planı dış çevresi]`, neden: oluk.length < 4 ? `${bAd}oluk yazısı az; bütün saçak çevresinde oluk var kabul edildi` : null, kutu: s.kutu });
        } else uyari('bilgi', `${bAd}projede yağmur oluğu yazmıyor, metraja katılmadı.`);
      } else uyari('bilgi', `${bAd}çatı planında örtü, eğim veya oluk yazmıyor, çatı metraja katılmadı.`);
    }

    /* --- kat planı kalemleri --- */
    let asma = false;
    for (const p of katPl) {
      const et = etk.get(p), Y = yazilar.get(p), s = sinir.get(p);
      const pen = tekil(et.pen, b), kapi = tekil(et.kapi, b).filter((q) => !Y.some((t) => /SURGULU|ASANSOR/.test(t.S) && Math.hypot(t.x - q.t.x, t.y - q.t.y) < 120 * b));
      for (const q of pen) { let en = null, d = (0.75 * q.w + 60) * b; for (const h of et.esik) { const f = Math.hypot(h.t.x - q.t.x, h.t.y - q.t.y); if (f < d) { d = f; en = h; } } q.parapet = en ? en.h : null; }
      const merd = [];
      for (const t of Y) { const m = /^R ?[:=] ?(\d{1,2}) ?[*X×] ?(\d{2}(?:[.,]\d+)?) ?\/ ?(\d{2}(?:[.,]\d+)?)/.exec(t.S); if (m && !merd.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < 150 * b)) merd.push({ n: +m[1], r: trSayi(m[2]), g: trSayi(m[3]), x: t.x, y: t.y }); }
      const tavan = s ? s.mahal.filter((m) => /ASMA ?TAVAN|ALCIPAN/.test(sade(m.tav || ''))) : [];
      if (tavan.length) asma = true;
      for (const kat of p.katlar) {
        if (!sonuc.katlar.includes(kat)) sonuc.katlar.push(kat);
        const deniz = pen.filter((q) => q.parapet !== 0);
        if (deniz.length) satir('denizlik', { ad: 'Denizlik', tur: 'pencere', kat, blok, formul: grupla(deniz.map((q) => q.w / 100)), neden: deniz.some((q) => q.parapet === null) ? `${bAd}${deniz.filter((q) => q.parapet === null).length} pencerede parapet yüksekliği yazmıyor; denizlik var kabul edildi` : null, kutu: p.kutu });
        const esikler = [...kapi, ...pen.filter((q) => q.parapet === 0)];
        if (esikler.length) satir('esik', { ad: 'Kapı eşiği', tur: 'kapi', kat, blok, formul: grupla(esikler.map((q) => q.w / 100)), neden: `${bAd}projede eşik detayı yazılı değil; bütün kapıların ve parapetsiz (h=0) balkon kapılarının genişliği toplandı`, kutu: p.kutu });
        for (const [i, q] of merd.entries()) {
          const w = kolGenisligi(icerik.get(p).tum, q.x, q.y, q.g, b), ad = `Basamak${merd.length > 1 ? ' ' + (i + 1) : ''} R ${q.n}×${sy(q.r)}/${sy(q.g, 0)}`, kutu = [q.x - 300 * b, q.y - 200 * b, q.x + 300 * b, q.y + 200 * b];
          if (w === null) satir('basamak', { ad, tur: 'merdiven', kat, blok, neden: `${bAd}merdiven kol genişliği planda ölçülemedi (${q.n} basamak)`, kutu });
          else satir('basamak', { ad, tur: 'merdiven', kat, blok, formul: `${q.n}×${sy(w)} [basamak sayısı × kol genişliği]`, neden: `${bAd}kol genişliği basamak çizgilerinden ölçüldü; sahanlık ve dönüş basamaklarının geniş yüzü ayrıca hesaplanmadı`, kutu });
          satir('korkuluk', { ad: `Merdiven korkuluğu${merd.length > 1 ? ' ' + (i + 1) : ''}`, tur: 'merdiven', kat, blok, formul: `${q.n}×${sy(Math.hypot(q.r, q.g) / 100, 3)} [basamak sayısı × eğik basamak boyu]`, neden: `${bAd}merdiven korkuluk detayı çizili/yazılı değil; kol eğik boyu alındı, sahanlık düzlükleri dahil değil`, kutu });
        }
        if (s?.balkonlar.length) {
          const iyi = s.balkonlar.filter((q) => q.serbest !== null && q.serbest > 0.3), kotu = s.balkonlar.length - iyi.length;
          if (iyi.length) satir('korkuluk', { ad: 'Balkon korkuluğu', tur: 'mahal', kat, blok, formul: iyi.map((q) => sy(q.serbest)).join('+'), neden: `${bAd}balkonların dışa açık kenar boyu planda ölçüldü (${iyi.length} balkon); bu kenarda dolu duvar/parapet varsa düşülmedi`, kutu: iyi[0].kutu });
          if (kotu) satir('korkuluk', { ad: 'Balkon korkuluğu (ölçülemeyen)', tur: 'mahal', kat, blok, neden: `${bAd}${kotu} balkonun sınırı planda kapanmıyor; serbest kenarı ölçülemedi`, kutu: p.kutu });
        }
        if (tavan.length) satir('tavan.asma', { ad: 'Asma tavan', tur: 'mahal', kat, blok, formul: tavan.map((m) => sy(m.A)).join('+'), kutu: p.kutu });
      }
    }
    if (!asma) uyari('bilgi', `${bAd}projede asma tavan yazmıyor, metraja katılmadı.`);
    if ([...ksY, ...katPl.flatMap((p) => yazilar.get(p).map((t) => t.S))].some((q) => /(ISLAK|BANYO|\bWC\b).*(SU )?(YALITIM|IZOLASYON)/.test(q))) eksik('yalitim.suIslak', `${bAd}ıslak hacim su yalıtımı yazılı ama kapsadığı alan okunamadı`);
    else uyari('bilgi', `${bAd}projede ıslak hacim su yalıtımı yazmıyor, metraja katılmadı.`);
    if (!ks.length) uyari('uyari', `${bAd}kesit paftası bulunamadı; kota bağlı kalemler (kazı, blokaj, yalıtım, cephe) çıkarılamadı.`);
  }
  if (kesitler.some((p) => yazilar.get(p).some((t) => /CATI ARASI|ISI VE SU YALITIMI/.test(t.S)))) uyari('bilgi', 'Kesitlerde çatı arası döşemesi ve çatı örtüsü altında ısı/su yalıtımı yazılı; kalem kataloğunda karşılığı olmadığı için metraja eklenmedi.');
  return sonuc;
}

/**
 * paftalar() az yazılı paftayı ayıramaz (sorunlu). Çatı planı için başlığı saran, başka başlık içermeyen en büyük
 * dikdörtgen çerçeve aranır; bulunamazsa veya kat planıysa ilgili kalem kapatılır, kesitte yalnız uyarılır.
 */
function ayrilamayanlar(flat, pfl, sorunlu, uyari, eksik) {
  if (!sorunlu.length) return;
  const cer = [];
  if (sorunlu.some((q) => q.cati)) for (const p of flat.prims) if (p.t === 'P' && p.pts.length >= 4 && p.pts.length <= 5) {
    const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]), k = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (p.pts.every(([x, y]) => (x === k[0] || x === k[2]) && (y === k[1] || y === k[3]))) cer.push(k);
  }
  for (const q of sorunlu) {
    if (!q.cati) {
      uyari('uyari', `"${q.baslik}" paftası ayrılamadı (çerçeve yok veya çok az yazı); hafriyat, yalıtım, cephe ve doğrama eklerinde bu çizim okunmadı.`, [q.x, q.y, q.x, q.y]);
      if (q.tur === 'plan') for (const kalem of ['denizlik', 'esik']) eksik(kalem, `"${q.baslik}" paftası ayrılamadığı için bu katın doğramaları okunamadı`);
      continue;
    }
    const baska = [...sorunlu.filter((o) => o !== q && Math.hypot(o.x - q.x, o.y - q.y) > 0), ...pfl.map((o) => ({ x: (o.kutu[0] + o.kutu[2]) / 2, y: (o.kutu[1] + o.kutu[3]) / 2 }))];
    const kutu = cer.filter((k) => icinde(k, q.x, q.y) && !baska.some((o) => icinde(k, o.x, o.y))).sort((a, c) => (c[2] - c[0]) * (c[3] - c[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
    if (!kutu) { for (const kalem of ['cati.ortu', 'cati.oluk']) eksik(kalem, `"${q.baslik}" var ama paftası ayrılamadı (çerçeve yok); çatı okunamadı`); continue; }
    const uzak = (o) => Math.hypot((o.kutu[0] + o.kutu[2]) / 2 - q.x, (o.kutu[1] + o.kutu[3]) / 2 - q.y), yakin = [...pfl].sort((a, c) => uzak(a) - uzak(c))[0];
    const blok = yakin?.blok ?? null;
    if (new Set(pfl.map((o) => o.blok)).size > 1) uyari('uyari', `"${q.baslik}" paftasında blok adı okunamadı; en yakın paftanın bloğu (${blok ?? '-'}) kabul edildi.`, kutu);
    pfl.push({ baslik: q.baslik, tur: 'plan', katlar: q.katlar, cati: true, kutu, blok });
  }
}

/** Aynı ölçülü ve neredeyse aynı yerdeki ikinci etiket sayılmaz */
const tekil = (l, b) => l.filter((k, i) => !l.slice(0, i).some((q) => q.w === k.w && q.h === k.h && Math.hypot(q.t.x - k.t.x, q.t.y - k.t.y) < 25 * b));
/** Yazı, kat dış sınır hücrelerinin kenarına d cm'den yakın mı */
function yakinSinir(s, t, b, d) {
  const k = s.bina.kutu, [x, y] = [t.x, t.y];
  return Math.min(x - k[0], k[2] - x, y - k[1], k[3] - y) < d * b;
}
