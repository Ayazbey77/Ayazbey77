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
    this.b = b; this.yatay = []; this.dusey = []; // sınır kenarlarının oturtulacağı gerçek çizgiler
    this.cm = cm; this.c = cm * b; this.x0 = k[0] - 3 * this.c; this.y0 = k[1] - 3 * this.c;
    this.w = Math.ceil((k[2] - k[0]) / this.c) + 7; this.h = Math.ceil((k[3] - k[1]) / this.c) + 7;
    this.g = new Uint8Array(this.w * this.h);
  }
  cizgi(x1, y1, x2, y2) {
    const { w, h, g, c } = this;
    if (Math.abs(y2 - y1) < 0.1 * this.b) this.yatay.push([y1, Math.min(x1, x2), Math.max(x1, x2)]); else if (Math.abs(x2 - x1) < 0.1 * this.b) this.dusey.push([x1, Math.min(y1, y2), Math.max(y1, y2)]);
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
  olc(G, r = 0, ince, dar, kanat) {
    // yalnız dolu bölgenin çevresi işlenir
    let a = this.w, c = this.h, d = -1, e = -1;
    for (let i = 0; i < G.length; i++) if (G[i]) { const x = i % this.w, y = (i / this.w) | 0; if (x < a) a = x; if (x > d) d = x; if (y < c) c = y; if (y > e) e = y; }
    if (d < 0) return { alan: 0, cevre: 0, kutu: null, kenar: [] };
    const pay = 16, q = Object.create(Raster.prototype);
    Object.assign(q, { b: this.b, yatay: this.yatay, dusey: this.dusey, cm: this.cm, c: this.c, x0: this.x0 + (a - pay) * this.c, y0: this.y0 + (c - pay) * this.c, w: d - a + 1 + 2 * pay, h: e - c + 1 + 2 * pay });
    const kes = new Uint8Array(q.w * q.h);
    for (let y = c; y <= e; y++) kes.set(G.subarray(y * this.w + a, y * this.w + d + 1), (y - c + pay) * q.w + pay);
    return q.parcaOlc(kes, r, ince, dar, kanat);
  }
  parcaOlc(G, r, ince, dar, kanat) {
    const F = this.duzle(G, r, ince), { w, h, cm } = this, gor = new Uint8Array(w * h), ters = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) ters[i] = F[i] ? 0 : 1;
    let en = [];
    for (let i = 0; i < w * h; i++) if (F[i] && !gor[i]) { const l = this.tasir(ters, i, gor, 1); if (l.length > en.length) en = l.slice(); }
    // iç delikler parçaya dahildir: yalnız pencere kenarından ulaşılan hücre dışarıdadır
    const K = new Uint8Array(w * h); for (const i of en) K[i] = 1;
    const dis = this.disTasir(K), M = new Uint8Array(w * h); let n = 0;
    for (let i = 0; i < w * h; i++) if (!dis[i]) { M[i] = 1; n++; }
    en = new Int32Array(n); for (let i = 0, j = 0; i < w * h; i++) if (M[i]) en[j++] = i;
    return this.poligon(M, -r * this.c, dar, kanat);
  }
  /**
   * Dolu bölgenin (tek parça, deliksiz) dış sınırı: ızgara yalnız hangi kenarın nerede olduğunu söyler; her kenar
   * en yakın gerçek çizginin koordinatına oturtulur, alan ve çevre bu vektör çokgeninden hesaplanır.
   * kay: hücre merkezinden çizgiye beklenen uzaklık (dışa +)
   */
  poligon(M, kay = 0, dar = 40, kanat = false) {
    const { w, c, b } = this, ic = (x, y) => x >= 0 && y >= 0 && x < w && M[y * w + x] === 1;
    const bas = M.indexOf(1); if (bas < 0) return { alan: 0, cevre: 0, kutu: null, kenar: [] };
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
    // köşe koordinatı (i, j): hücrelerin sol alt köşesi; bölge solda kalacak şekilde yürünür
    const on = (x, y, d, sol) => (d === 0 ? ic(x, sol ? y : y - 1) : d === 1 ? ic(sol ? x - 1 : x, y) : d === 2 ? ic(x - 1, sol ? y - 1 : y) : ic(sol ? x : x - 1, y - 1));
    const bx = bas % w, by = (bas / w) | 0, kose = []; let x = bx, y = by, d = 0, adim = 0;
    do {
      x += DX[d]; y += DY[d];
      const yeni = !on(x, y, d, true) ? (d + 1) % 4 : on(x, y, d, false) ? (d + 3) % 4 : d;
      if (yeni !== d) kose.push({ x, y, d: yeni });
      d = yeni;
    } while ((x !== bx || y !== by || d !== 0) && ++adim < 4e6);
    const pay = 1.1 * c;
    const kenar = kose.map((q, i) => {
      const s = kose[(i + 1) % kose.length], yat = q.d === 0 || q.d === 2;
      // dış normal: doğuya yürürken aşağı, kuzeye yürürken sağa
      const dis = q.d === 0 || q.d === 3 ? -1 : 1;
      const sira = q.d === 0 ? q.y : q.d === 2 ? q.y - 1 : q.d === 1 ? q.x - 1 : q.x;
      const ham = (yat ? this.y0 : this.x0) + sira * c + dis * kay;
      const [u0, u1] = [yat ? q.x : q.y, yat ? s.x : s.y].sort((m, n) => m - n).map((v) => (yat ? this.x0 : this.y0) + (v - 0.5) * c);
      const l = [], az = Math.min(c, 0.5 * (u1 - u0));
      for (const [k, a0, a1] of yat ? this.yatay : this.dusey) if (Math.abs(k - ham) <= pay) { const o = Math.min(a1, u1) - Math.max(a0, u0); if (o >= az) l.push([k, o]); }
      const en = Math.max(0, ...l.map((v) => v[1])), uygun = l.filter((v) => v[1] >= 0.5 * en).map((v) => v[0]);
      return { yat, dis, sira, k: uygun.length ? (dis > 0 ? Math.max(...uygun) : Math.min(...uygun)) : ham, u0, u1 };
    });
    const n = kenar.length;
    const P = temizle(kenar.map((e, i) => { const o = kenar[(i + n - 1) % n]; return e.yat ? [o.k, e.k] : [e.k, o.k]; }), dar * b, 0.5 * b, (kanat ? 15 : dar) * b);
    for (let i = 0; i < n; i++) { const o = kenar[(i + n - 1) % n], q = kenar[(i + 1) % n], e = kenar[i]; e.boy = Math.abs(q.k - o.k) / b / 100; }
    let A = 0, cev = 0; const k = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [qx, qy] = P[(i + 1) % P.length];
      A += ax * qy - qx * ay; cev += Math.abs(qx - ax) + Math.abs(qy - ay);
      k[0] = Math.min(k[0], ax); k[1] = Math.min(k[1], ay); k[2] = Math.max(k[2], ax); k[3] = Math.max(k[3], ay);
    }
    return { alan: Math.abs(A) / 2 / b / b / 1e4, cevre: cev / b / 100, kutu: k, kenar };
  }
}

/**
 * Dik açılı çokgenden en (ağzı) T'den dar girinti ve çıkıntıları (aks ucu, boşta çizgi, derz, duvar içi yarığı) siler.
 * Ölçüler fiziksel olduğundan sonuç ızgara hücresine bağlı değildir. e: aynı nokta sayılma toleransı,
 * cikinti: bundan geniş çıkıntı (perde ucu, kanat duvarı) gerçektir, korunur
 */
function temizle(P, T, e, cikinti) {
  const boy = (a, b) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
  P = [...P];
  const yon = Math.sign(P.reduce((t, p, i) => { const q = P[(i + 1) % P.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0));
  for (let degisti = true, tur = 0; degisti && P.length > 4 && tur < 5000; tur++) {
    degisti = false;
    const n = P.length, al = (i) => P[(i + n) % n];
    for (let i = 0; i < n && !degisti; i++) {
      const a = al(i - 1), p = al(i), q = al(i + 1);
      // üst üste nokta ya da aynı doğrultudaki ara köşe
      if (boy(a, p) <= e || (Math.abs(a[0] - p[0]) <= e && Math.abs(p[0] - q[0]) <= e) || (Math.abs(a[1] - p[1]) <= e && Math.abs(p[1] - q[1]) <= e)) { P.splice(i, 1); degisti = true; }
    }
    if (degisti) continue;
    let en = T, yer = -1;
    for (let i = 0; i < n; i++) {
      const a = al(i - 1), p = al(i), q = al(i + 1), r = al(i + 2), m = boy(p, q);
      if (m >= en || (p[0] - a[0]) * (r[0] - q[0]) + (p[1] - a[1]) * (r[1] - q[1]) >= 0) continue;
      // dönüş yönü çokgenin yönüyle aynıysa çıkıntı, tersse girintidir
      if (((p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0])) * yon > 0 && m >= cikinti) continue;
      en = m; yer = i;
    }
    if (yer >= 0) {
      const a = al(yer - 1), p = al(yer), q = al(yer + 1), r = al(yer + 2), d = [q[0] - p[0], q[1] - p[1]];
      // kısa kol kaldırılır, uzun kol onun ucuna kadar geri çekilir
      const kisaGiris = boy(a, p) <= boy(q, r), yeni = kisaGiris ? [a[0] + d[0], a[1] + d[1]] : [r[0] - d[0], r[1] - d[1]];
      const sil = (kisaGiris ? [yer - 1, yer, yer + 1] : [yer, yer + 1, yer + 2]).map((i) => (i + n) % n);
      const Q = []; for (let i = 0; i < n; i++) if (i === sil[0]) Q.push(yeni); else if (!sil.includes(i)) Q.push(P[i]);
      P = Q; degisti = true;
    }
  }
  return P;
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
function disSinir(pf, cizgiler, b, { etiket = [], balkon = [], ayikla = true, enAz = 0, hucre, kanat = false } = {}) {
  const [X0, Y0, X1, Y1] = pf.kutu, W = X1 - X0, H = Y1 - Y0;
  let k = pf.kutu;
  if (etiket.length) { const xs = etiket.map((q) => q.x), ys = etiket.map((q) => q.y), m = 1100 * b; k = [Math.max(X0, Math.min(...xs) - m), Math.max(Y0, Math.min(...ys) - m), Math.min(X1, Math.max(...xs) + m), Math.min(Y1, Math.max(...ys) + m)]; }
  const iz = new Raster(k, b, hucre);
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
    if (son.oran > 0.97 && (!enAz || iz.olc(F, r, 18, 90).alan >= enAz)) break;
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
    }
  }
  const ince = ayikla ? 12 : 18, dar = ayikla ? 50 : 90; // çatıda aks çizgisi demetleri daha geniştir
  let disBellek; const disOlc = () => (disBellek ??= iz.olc(F, r, ince, dar, kanat));
  // balkonlar; ucu açık duvar içleri (dar yarıklar) korkuluk ölçümünde dışarı sayılmaz
  const k18 = Math.round(18 / iz.cm), genis = balkon.length ? iz.gec(iz.gec(D, 0, k18), 1, k18) : null;
  const B = new Uint8Array(F), balkonlar = [], kalinBellek = [];
  for (const q of balkon) {
    const i = iz.hucre(q.x, q.y); if (i < 0) continue;
    // sınır kapanmıyorsa (küçük açıklık) çizgiler kalınlaştırılarak yeniden denenir
    let l = null, t = 0;
    for (t of [0, 2, 5]) {
      const g2 = t ? (kalinBellek[t] ??= iz.kalin(t)) : iz.g, m = iz.tasir(g2, i, new Uint8Array(n), 1), alan = (m.length * iz.cm * iz.cm) / 1e4;
      if (m.length && (!q.A || (alan < 1.5 * q.A && alan > 0.4 * q.A))) { l = m.slice(); break; }
    }
    if (!l) { balkonlar.push({ A: q.A, serbest: null, x: q.x, y: q.y }); continue; }
    const R = new Uint8Array(n); for (const j of l) R[j] = 1;
    // bölge çizginin bir hücre içinde kalır
    const poli = iz.poligon(R, (t + 1) * iz.c);
    const uzak = Math.ceil(18 / iz.cm) + t + 1;
    let serbest = 0;
    for (const e of poli.kenar) {
      const u = (v, x0) => Math.round((v - x0) / iz.c), a0 = u(e.u0, e.yat ? iz.x0 : iz.y0), a1 = u(e.u1, e.yat ? iz.x0 : iz.y0), d = (e.yat ? w : 1) * e.dis;
      const sira = e.sira;
      let say = 0, acik = 0;
      for (let v = a0; v <= a1; v++) {
        const j = e.yat ? sira * w + v : v * w + sira; if (!R[j]) continue;
        say++;
        for (let st = 1; st <= uzak; st++) { const z = j + d * st; if (z < 0 || z >= n || R[z]) break; if (genis[z]) { acik++; break; } }
      }
      if (say && acik > 0.5 * say) serbest += e.boy;
    }
    balkonlar.push({ A: q.A, serbest, x: q.x, y: q.y, kutu: poli.kutu, kapatma: t });
    for (const j of l) B[j] = 0;
    // korkuluk çizgileri de çıkar
    for (const j of l) for (const d of [1, -1, w, -w]) if (!R[j + d]) for (let st = 1; st <= uzak; st++) { const z = j + d * st; if (z < 0 || z >= n || R[z]) break; if (genis[z]) { for (let v = 1; v < st; v++) B[j + d * v] = 0; break; } }
  }
  const bina = balkonlar.length ? iz.olc(B, r, ince, dar, kanat) : disOlc();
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

/** Kesitteki katman etiket dizileri: aynı hizada alt alta duran yazılar */
function katmanlar(yazi, b) {
  const sag = (t) => t.x + t.s.length * (t.h || 10 * b) * 0.6, diz = [];
  for (const t of [...yazi].sort((p, q) => q.y - p.y)) {
    // üstündeki en yakın yazıyla aynı sol ya da sağ hizada (veya yatayda örtüşen) olan diziye eklenir
    const d = diz.find((q) => { const u = q.at(-1); return u.y - t.y <= 45 * b && u.y - t.y >= 0 && (Math.abs(u.x - t.x) < 25 * b || Math.abs(sag(u) - sag(t)) < 40 * b || (t.x < sag(u) && u.x < sag(t))); });
    if (d) d.push(t); else diz.push([t]);
  }
  return diz.filter((d) => d.length >= 3).map((d) => d.map((t) => t.S));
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
export function ekOku(flat, { beton = null, hucre } = {}) {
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
  // birim burada henüz bilinmez; havuz yazısı başlık yüksekliğine göre aranır
  ayrilamayanlar(flat, pfl, sorunlu, uyari, eksik, yazi, medyan(yazi.map((t) => t.h).filter((v) => v > 0)) / 12 || 1);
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

  const olculer = new Map(planlar.map((p) => [p, []]));
  for (const q of flat.prims) if (q.t === 'D' && q.val > 0) { const p = planlar.find((o) => icinde(o.kutu, q.x1, q.y1)); if (p) olculer.get(p).push(q); }

  // tip katlar birebir aynı çizilir: aynı çizim (kaydırılmış) bir kez ölçülür
  const bellek = new Map();
  const sinirBul = (p, cizgiler, secenek) => {
    const { x: ax, y: ay } = secenek.etiket[0], rel = (l) => l.map((q) => `${Math.round((q.x - ax) / b)},${Math.round((q.y - ay) / b)}`).join(';');
    const n = cizgiler.length, anahtar = `${rel(secenek.etiket)}|${rel(secenek.balkon)}|${secenek.kanat}`;
    let o = bellek.get(anahtar);
    if (!o || Math.abs(o.n - n) > 0.005 * o.n) { bellek.set(anahtar, (o = { s: disSinir(p, cizgiler, b, secenek), ax, ay, n })); return o.s; }
    const dx = ax - o.ax, dy = ay - o.ay, tasi = (q) => (q.kutu ? { ...q, kutu: [q.kutu[0] + dx, q.kutu[1] + dy, q.kutu[2] + dx, q.kutu[3] + dy] } : q);
    return { get dis() { return tasi(o.s.dis); }, bina: tasi(o.s.bina), balkonlar: o.s.balkonlar.map(tasi), oran: o.s.oran };
  };

  /* --- her blok için plan dış sınırları --- */
  const veri = bloklar.map((blok) => {
    const pl = planlar.filter((p) => p.blok === blok), ks = kesitler.filter((p) => p.blok === blok);
    const katPl = pl.filter((p) => !p.cati), cati = pl.filter((p) => p.cati);
    const sinir = new Map();
    for (const p of katPl) {
      const e = etk.get(p), m = mahaller(e, b).mahal, nk = (t) => { const [x, y] = ortaNokta(t, b); return { x, y }; };
      const etiket = [...e.alan.map((q) => nk(q.t)), ...e.ad.map((q) => nk(q.t))];
      const balkon = m.filter((q) => ACIK_MAHAL.test(q.S)).map((q) => ({ ...nk(q.t), A: q.A }));
      if (etiket.length >= 2) {
        const s = sinirBul(p, icerik.get(p).cizgi, { etiket, balkon, hucre, kanat: katNo(p.katlar[0]) < 0 }); // bodrumda perde uçları gerçek yüzeydir
        sinir.set(p, { get dis() { return s.dis; }, bina: s.bina, balkonlar: s.balkonlar, oran: s.oran, mahal: m, yazili: yaziliKontrol(s, yazilar.get(p), olculer.get(p), b) });
      }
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
    const altFark = enAlt ? sinir.get(enAlt).yazili : null, ek2 = (n) => (n ? `; ${n}` : '');
    for (const [p, s] of sinir) if (s.yazili) uyari('uyari', `${bAd}${p.katlar[0]}: ${s.yazili}.`, s.bina.kutu);

    /* --- temel alanı --- */
    const e = tasma.length ? yuv(topla(tasma) / tasma.length / 100, 2) : null;
    let temel = null;
    if (taban && taban.alan > 0 && e !== null) {
      const A = V.mimariA;
      temel = { A, f: `(${sy(taban.alan)}+${sy(taban.cevre)}×${sy(e)}+4×${sy(e)}×${sy(e)})`, neden: `${bAd}temel dış sınırı statik projeden alınamadı; alt kat dış sınırı kesitte çizilen ${sy(e)} m radye taşmasıyla büyütüldü` };
      if (new Set(tasma.map((v) => Math.round(v / 5))).size > 1) temel.neden += `; kesitlerde taşma farklı (${tasma.map((v) => sy(v / 100)).join(' / ')}), ortalaması alındı`;
      if (sinir.get(enAlt).oran <= 0.97) temel.neden += '; kat dış sınırı tam kapanmıyor, alanı kontrol edin';
      temel.neden += ek2(altFark);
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
        satir(kalem, { ad, tur: 'perde', kat: enAlt.katlar[0], blok, formul: `${sy(taban.cevre)}×${sy(Hp)} [bodrum dış çevresi × (zemin − temel üstü)]`, neden: `${bAd}bütün bodrum dış çevresi zemin altında kabul edildi (${kotYaz(tUst.v)} … ${kotYaz(sonZemin)}); radye alın yüzü dahil değil${ek2(altFark)}`, kutu: taban.kutu });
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
          satir(kalem, { ad, tur: 'duvar', kat, blok, formul: `${sy(s.bina.cevre)}×${sy(ust - alt)}${dus} [dış çevre × yükseklik − pencere ve dış kapılar]`, neden: `${bAd}balkonlar hariç plan dış çevresi ve ${kotYaz(alt)} … ${kotYaz(ust)} yüksekliği; parapet, saçak altı, döşeme alınları ve söve yüzleri dahil değil${s.oran <= 0.97 ? '; kat dış sınırı tam kapanmıyor' : ''}${ek2(s.yazili)}`, kutu: s.bina.kutu });
        }
      });
    } else if (ustler.length) {
      if (!manto) uyari('bilgi', `${bAd}projede dış cephe yalıtımı (mantolama) yazmıyor, metraja katılmadı.`);
      if (!boya) uyari('bilgi', `${bAd}projede dış cephe sıvası/boyası yazmıyor, metraja katılmadı.`);
    }

    /* --- çatı --- */
    let ortuF = null;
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
        const s = disSinir(p, icerik.get(p).cizgi, b, { etiket: merkez.length >= 3 ? merkez : [], ayikla: false, enAz: 0.8 * katEn, hucre }).dis;
        if (s.alan < 0.8 * katEn || (katEn && s.alan > 2.5 * katEn)) { s.alan = 0; s.cevre = 0; }
        if (ortu || egim.length) {
          const eg = egim.length ? medyan(egim) : null;
          if (eg === null) satir('cati.ortu', { ad: 'Çatı örtüsü', tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}çatı eğimi yazılı değil; yatay izdüşüm ${sy(s.alan)} m²`, kutu: s.kutu });
          else if (!(s.alan > 0) && !katEn) satir('cati.ortu', { ad: 'Çatı örtüsü', tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}çatı planında dış sınır kapanmıyor`, kutu: p.kutu });
          else if (!(s.alan > 0)) {
            ortuF = `${sy(katEn)}×${sy(Math.sqrt(1 + eg * eg), 4)}`;
            satir('cati.ortu', { ad: `Çatı örtüsü %${Math.round(eg * 100)}`, tur: 'doseme', kat: 'ÇATI', blok, formul: `${ortuF} [üst kat dış sınırı × √(1+eğim²)]`, neden: `${bAd}çatı planında dış sınır kapanmıyor; üst kat dış sınırı alındı (saçak taşması dahil değil)`, kutu: p.kutu });
          } else {
            const k = yuv(Math.sqrt(1 + eg * eg), 4); ortuF = `${sy(s.alan)}×${sy(k, 4)}`;
            satir('cati.ortu', { ad: `Çatı örtüsü %${Math.round(eg * 100)}`, tur: 'doseme', kat: 'ÇATI', blok, formul: `${sy(s.alan)}×${sy(k, 4)} [çatı planı alanı × √(1+eğim²)]`, neden: `${bAd}baca ve çatı çıkışı boşlukları düşülmedi${new Set(egim).size > 1 ? `; farklı eğim yazıları var: ${[...new Set(egim)].map((v) => '%' + Math.round(v * 100)).join(', ')}` : ''}${Y.some((t) => /PARAPET/.test(t.S)) ? '; dış sınır parapet dış yüzünü içerebilir' : ''}`, kutu: s.kutu });
          }
        }
        if (oluk.length) {
          if (!(s.cevre > 0)) satir('cati.oluk', { ad: 'Yağmur oluğu', tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}çatı planında dış sınır kapanmıyor`, kutu: p.kutu });
          else satir('cati.oluk', { ad: 'Yağmur oluğu', tur: 'doseme', kat: 'ÇATI', blok, formul: `${sy(s.cevre)} [çatı planı dış çevresi]`, neden: oluk.length < 4 ? `${bAd}oluk yazısı az; bütün saçak çevresinde oluk var kabul edildi` : null, kutu: s.kutu });
        } else uyari('bilgi', `${bAd}projede yağmur oluğu yazmıyor, metraja katılmadı.`);
      } else uyari('bilgi', `${bAd}çatı planında örtü, eğim veya oluk yazmıyor, çatı metraja katılmadı.`);
    }

    /* --- çatı arası ısı, örtü altı su yalıtımı (kesit katman dizilerinden) --- */
    const diziler = ks.flatMap((p) => katmanlar(yazilar.get(p), b));
    const kalinlik = (l, re) => { for (const q of l.filter((v) => re.test(v))) { const m = /(\d{1,2}(?:[.,]\d)?) ?CM[^0-9]{0,20}YALITIM|YALITIM\D{0,6}(\d{1,2}(?:[.,]\d)?) ?CM/.exec(q); if (m) return trSayi(m[1] ?? m[2]); } return null; };
    const isiD = diziler.filter((l) => l.some((v) => /ISI( VE SU)? YALITIM|SU VE ISI YALITIM/.test(v)) && l.some((v) => /DOSEME|\bSAP\b/.test(v)) && !l.some((v) => /RADYE|PARKE|SERAMIK|FAYANS|TUGLA|GRO ?BETON|PERDE/.test(v)));
    const suD = diziler.filter((l) => l.some((v) => /KIREMIT|SHINGLE|CATI ORTU/.test(v)) && l.some((v) => /SU( VE ISI)? YALITIM|MEMBRAN/.test(v)));
    const yazKal = (t) => (t === null ? ['', 'kalınlık yazılı değil'] : [` ${String(t).replace('.', ',')} cm`, '']);
    if (isiD.length) {
      const ust = [...katPl].filter((p) => sinir.has(p)).sort((x, y) => katNo(y.katlar[0]) - katNo(x.katlar[0]))[0], [ek, not] = yazKal(kalinlik(isiD.flat(), /YALITIM/));
      if (!ust) satir('cati.isi', { ad: 'Çatı arası ısı yalıtımı' + ek, tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}üst kat dış sınırı okunamadı` });
      else satir('cati.isi', { ad: 'Çatı arası ısı yalıtımı' + ek, tur: 'doseme', kat: 'ÇATI', blok, formul: `${sy(sinir.get(ust).bina.alan)} [üst kat döşemesi dış sınır alanı${ek ? ', yalıtım' + ek : ''}]`, neden: [`${bAd}çatı arası döşemesi alanı üst kat planının dış sınırından alındı; çıkış holü ve boşluklar düşülmedi`, not, sinir.get(ust).yazili].filter(Boolean).join('; '), kutu: sinir.get(ust).bina.kutu });
    }
    if (suD.length) {
      const [ek, not] = yazKal(kalinlik(suD.flat(), /YALITIM|MEMBRAN/));
      if (!ortuF) satir('cati.su', { ad: 'Çatı örtüsü altı su yalıtımı' + ek, tur: 'doseme', kat: 'ÇATI', blok, neden: `${bAd}kesitte yazılı ama çatı alanı hesaplanamadı (çatı planı veya eğim okunamadı)` });
      else satir('cati.su', { ad: 'Çatı örtüsü altı su yalıtımı' + ek, tur: 'doseme', kat: 'ÇATI', blok, formul: `${ortuF} [çatı örtüsü alanı${ek ? ', yalıtım' + ek : ''}]`, neden: [`${bAd}eğimli çatı alanı kadar alındı`, not].filter(Boolean).join('; '), kutu: sinir.size ? [...sinir.values()][0].bina.kutu : undefined });
    }

    /* --- kat planı kalemleri --- */
    let asma = false, kolW = [];
    for (const p of katPl) {
      for (const t of yazilar.get(p)) if (/^R ?[:=]/.test(t.S)) { const g = /\/ ?(\d{2}(?:[.,]\d+)?)/.exec(t.S); const v = g && kolGenisligi(icerik.get(p).tum, t.x, t.y, trSayi(g[1]), b); if (v) kolW.push(v); }
    }
    for (const p of katPl) {
      const et = etk.get(p), Y = yazilar.get(p), s = sinir.get(p);
      const pen = tekil(et.pen, b), kapi = tekil(et.kapi, b).filter((q) => !Y.some((t) => /SURGULU|ASANSOR/.test(t.S) && Math.hypot(t.x - q.t.x, t.y - q.t.y) < 120 * b));
      for (const q of pen) { let en = null, d = (0.75 * q.w + 60) * b; for (const h of et.esik) { const f = Math.hypot(h.t.x - q.t.x, h.t.y - q.t.y); if (f < d) { d = f; en = h; } } q.parapet = en ? en.h : null; }
      const merd = [];
      for (const t of Y) {
        const m = /^R ?[:=] ?(\d{1,2}(?:[.,]\d+)?) ?[*X×] ?(\d{1,2}(?:[.,]\d+)?) ?\/ ?(\d{2}(?:[.,]\d+)?)/.exec(t.S);
        if (!m || merd.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < 150 * b)) continue;
        // iki yazım da görülür: "17×17,64" (adet×yükseklik) ve "17,5×20" (yükseklik×adet); ondalıklı olan yüksekliktir
        const a = trSayi(m[1]), c = trSayi(m[2]), ters = !Number.isInteger(a) || (Number.isInteger(c) && a > c && c >= 10 && a <= 20);
        const [adet, r] = ters ? [c, a] : [a, c];
        if (Number.isInteger(adet)) merd.push({ n: adet, r, g: trSayi(m[3]), x: t.x, y: t.y, belirsizSira: Number.isInteger(a) && Number.isInteger(c) && a !== c });
      }
      const tavan = s ? s.mahal.filter((m) => /ASMA ?TAVAN|ALCIPAN/.test(sade(m.tav || ''))) : [];
      if (tavan.length) asma = true;
      for (const kat of p.katlar) {
        if (!sonuc.katlar.includes(kat)) sonuc.katlar.push(kat);
        const deniz = pen.filter((q) => q.parapet !== 0);
        if (deniz.length) satir('denizlik', { ad: 'Denizlik', tur: 'pencere', kat, blok, formul: grupla(deniz.map((q) => q.w / 100)), neden: deniz.some((q) => q.parapet === null) ? `${bAd}${deniz.filter((q) => q.parapet === null).length} pencerede parapet yüksekliği yazmıyor; denizlik var kabul edildi` : null, kutu: p.kutu });
        const esikler = [...kapi, ...pen.filter((q) => q.parapet === 0)];
        if (esikler.length) satir('esik', { ad: 'Kapı eşiği', tur: 'kapi', kat, blok, formul: grupla(esikler.map((q) => q.w / 100)), neden: `${bAd}projede eşik detayı yazılı değil; bütün kapıların ve parapetsiz (h=0) balkon kapılarının genişliği toplandı`, kutu: p.kutu });
        for (const [i, q] of merd.entries()) {
          const kendi = kolGenisligi(icerik.get(p).tum, q.x, q.y, q.g, b), w = kendi ?? medyan(kolW), ad = `Basamak${merd.length > 1 ? ' ' + (i + 1) : ''} R ${q.n}×${sy(q.r)}/${sy(q.g, 0)}`, kutu = [q.x - 300 * b, q.y - 200 * b, q.x + 300 * b, q.y + 200 * b];
          if (w === null) satir('basamak', { ad, tur: 'merdiven', kat, blok, neden: `${bAd}merdiven kol genişliği planda ölçülemedi (${q.n} basamak)`, kutu });
          else satir('basamak', { ad, tur: 'merdiven', kat, blok, formul: `${q.n}×${sy(w)} [basamak sayısı × kol genişliği]`, neden: `${bAd}kol genişliği ${kendi === null ? 'bu katta ölçülemedi, aynı bloğun diğer katındaki basamak çizgilerinden alındı' : 'basamak çizgilerinden ölçüldü'}; sahanlık ve dönüş basamaklarının geniş yüzü ayrıca hesaplanmadı${q.belirsizSira ? '; yazıdaki iki sayı da tam, ilki basamak sayısı alındı' : ''}`, kutu });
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
  return sonuc;
}

/**
 * Çizilen dış sınırı planda yazılı ikinci kaynakla karşılaştırır: brüt kat alanı ve dış ölçü zinciri.
 * %2'den büyük fark -> iki değeri de anan açıklama, yoksa null
 */
function yaziliKontrol(s, yazi, olculer, b) {
  const fark = []; let alanTamam = false;
  for (const t of yazi) {
    const m = /^BRUT (?:KAT )?ALANI? ?(\([^)]*\))? ?[:=] ?(\d+(?:[.,]\d+)?) ?M/.exec(t.S); if (!m) continue;
    const yazili = trSayi(m[2]), cizilen = /HARIC/.test(m[1] || '') ? s.bina.alan : s.dis.alan;
    if (yazili > 0 && cizilen > 0 && Math.abs(cizilen - yazili) > 0.02 * yazili) fark.push(`çizimden ölçülen kat alanı ${sy(cizilen)} m², planda yazan brüt alan ${sy(yazili)} m²`); else if (cizilen > 0) alanTamam = true;
    break;
  }
  // dış ölçü balkonlu ya da balkonsuz sınırdan birine uymalıdır
  if (!alanTamam && s.dis.kutu) for (const [yatay, i, ad] of [[true, 0, 'genişlik'], [false, 1, 'derinlik']]) {
    const boylar = [s.dis.kutu, s.bina.kutu].map((k) => (k[i + 2] - k[i]) / b);
    let en = null, d0 = Infinity;
    for (const d of olculer) { const r = ((d.rot % 180) + 180) % 180; if (yatay ? r > 1 && r < 179 : Math.abs(r - 90) > 1) continue; const v = d.val / b, f = Math.min(...boylar.map((q) => Math.abs(v - q))) / v; if (f < d0) { d0 = f; en = v; } }
    // yalnız dış ölçü olduğu belli olan (%10 içindeki) zincir ikinci kaynak sayılır
    if (en !== null && d0 > 0.02 && d0 < 0.1) fark.push(`çizimden ölçülen dış ${ad} ${sy(boylar[0] / 100)} m, yazılı ölçü ${sy(en / 100)} m`);
  }
  return fark.length ? fark.join('; ') : null;
}

/**
 * paftalar() az yazılı paftayı ayıramaz (sorunlu). Çatı planı için başlığı saran, başka başlık içermeyen en büyük
 * dikdörtgen çerçeve aranır; bulunamazsa veya kat planıysa ilgili kalem kapatılır, kesitte yalnız uyarılır.
 */
function ayrilamayanlar(flat, pfl, sorunlu, uyari, eksik, yazilar, birim) {
  if (!sorunlu.length) return;
  const havuz = sorunlu.filter((q) => yazilar.some((t) => /HAVUZ/.test(t.S) && Math.hypot(t.x - q.x, t.y - q.y) < 3000 * birim));
  if (havuz.length) { uyari('uyari', 'Havuz projesi metraja katılmadı.', [havuz[0].x, havuz[0].y, havuz[0].x, havuz[0].y]); sorunlu = sorunlu.filter((q) => !havuz.includes(q)); }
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
