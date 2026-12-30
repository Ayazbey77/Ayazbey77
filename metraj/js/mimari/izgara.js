/** 1 cm'lik ızgarada oda taraması: engel çizgileri basılır, oda içinden taşırılır, dış kontur gerçek çizgi koordinatına oturtulur. */
import { alan2, cevre } from './ortak.js';

export const B = { duvar: 1, siva: 2, kolon: 4, aciklik: 8, diger: 16, merdiven: 32, ek: 64, kisa: 128, ham: 256, bag: 512 };
// Büyük ızgara dizileri planlar arasında yeniden kullanılır (telefonda bellek)
const havuz = new Map();
export function dizi(ad, T, n) { let a = havuz.get(ad); if (!a || a.length < n) havuz.set(ad, (a = new T(n))); else a.fill(0, 0, n); return a.length === n ? a : a.subarray(0, n); }
export const havuzBosalt = () => havuz.clear();
export class Izgara {
  /** kutu çizim biriminde, b = 1 cm'nin çizim birimi karşılığı */
  constructor(kutu, b) {
    this.x0 = kutu[0] - 0.137 * b; this.y0 = kutu[1] - 0.137 * b; this.b = b; // tam/yarım cm'ye oturan çizgilerde yuvarlama kararsızlığı olmasın
    this.w = Math.ceil((kutu[2] - kutu[0]) / b) + 1; this.h = Math.ceil((kutu[3] - kutu[1]) / b) + 1;
    const n = this.w * this.h;
    this.g = dizi('g', Uint16Array, n); this.sahip = dizi('sahip', Uint16Array, n); this.damga = dizi('damga', Int32Array, n); this.no = 0; this.yigin = new Int32Array(1 << 16);
    this.dik = new Map(); this.yat = new Map(); // tam koordinatlar: sütun/satır -> [bit, a, b, tam]
  }
  cx(x) { return Math.round((x - this.x0) / this.b); }
  cy(y) { return Math.round((y - this.y0) / this.b); }
  ciz(x1, y1, x2, y2, bit) {
    const { w, h, g } = this;
    let a = (x1 - this.x0) / this.b, c = (y1 - this.y0) / this.b, d = (x2 - this.x0) / this.b, e = (y2 - this.y0) / this.b;
    // ızgaraya kırp
    let t0 = 0, t1 = 1; const dx = d - a, dy = e - c;
    for (const [p, q] of [[-dx, a], [dx, w - 1 - a], [-dy, c], [dy, h - 1 - c]]) { if (p === 0) { if (q < 0) return; } else { const r = q / p; if (p < 0) { if (r > t0) t0 = r; } else if (r < t1) t1 = r; } }
    if (t0 > t1) return;
    [a, c, d, e] = [a + t0 * dx, c + t0 * dy, a + t1 * dx, c + t1 * dy];
    if (Math.abs(dx) < 0.3 && Math.abs(dy) > 2) { const k = Math.round((a + d) / 2); (this.dik.get(k) || this.dik.set(k, []).get(k)).push([bit, Math.min(c, e), Math.max(c, e), (a + d) / 2]); }
    if (Math.abs(dy) < 0.3 && Math.abs(dx) > 2) { const k = Math.round((c + e) / 2); (this.yat.get(k) || this.yat.set(k, []).get(k)).push([bit, Math.min(a, d), Math.max(a, d), (c + e) / 2]); }
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(d - a), Math.abs(e - c)))); let px = -1, py = -1;
    for (let i = 0; i <= n; i++) {
      const x = Math.min(w - 1, Math.max(0, Math.round(a + ((d - a) * i) / n))), y = Math.min(h - 1, Math.max(0, Math.round(c + ((e - c) * i) / n)));
      if (i && x !== px && y !== py) g[py * w + x] |= bit; // 4-komşu sızdırmazlık
      g[y * w + x] |= bit; px = x; py = y;
    }
  }
  /** Boşta biten duvar/sıva çizgisini doğrultusunda enCok cm içinde ilk engele kadar uzatır (çizimde kolona değmeden kesilmiş duvar) */
  uzat(x, y, ux, uy, bak, enCok) {
    const { w, h, g } = this, cx = (x - this.x0) / this.b, cy = (y - this.y0) / this.b;
    // ucunda dik bir çizgi başlıyorsa köşedir, boşta değildir
    for (const s of [-1, 1]) if ([4, 6, 8, 9].every((q) => [-1, 0, 1].some((d) => { const X = Math.round(cx + ux * d - uy * s * q), Y = Math.round(cy + uy * d + ux * s * q); return X >= 0 && Y >= 0 && X < w && Y < h && g[Y * w + X] & bak; }))) return 0;
    for (let d = 2; d <= enCok; d++) for (let q = -1; q <= 1; q++) {
      const X = Math.round(cx + ux * d - uy * q), Y = Math.round(cy + uy * d + ux * q); if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) return 0;
      if (g[Y * w + X] & bak) { if (d <= 3) return 0; return d; }
    }
    return 0;
  }
  /** Satır taramalı taşırma: hedef[] = id yazar. -> {say, x0, x1, y0, y1} ; enCok aşılırsa null */
  doldur(tohum, maske, hedef, id, enCok = Infinity) {
    const { w, h, g } = this; let st = this.yigin, m = 0, say = 0, x0 = w, x1 = -1, y0 = h, y1 = -1; const n = w * h;
    if (st.length < tohum.length + 2 * w) this.yigin = st = new Int32Array(2 * (tohum.length + 2 * w)); for (let t = 0; t < tohum.length; t++) st[m++] = tohum[t];
    while (m) {
      const i = st[--m]; if (hedef[i] === id || g[i] & maske) continue;
      const y = (i / w) | 0, bas = y * w, son = bas + w; let a = i, b = i + 1; hedef[i] = id;
      while (a > bas && hedef[a - 1] !== id && !(g[a - 1] & maske)) hedef[--a] = id; while (b < son && hedef[b] !== id && !(g[b] & maske)) hedef[b++] = id;
      say += b - a; if (a - bas < x0) x0 = a - bas; if (b - bas - 1 > x1) x1 = b - bas - 1; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (say > enCok) return null;
      if (m + 2 * w > st.length) { const s = new Int32Array(st.length * 2 + 2 * w); s.set(st); this.yigin = st = s; }
      if (a >= w) { let acik = false; for (let k = a - w, z = b - w; k < z; k++) { if (hedef[k] === id || g[k] & maske) acik = false; else if (!acik) { st[m++] = k; acik = true; } } }
      if (b + w <= n) { let acik = false; for (let k = a + w, z = b + w; k < z; k++) { if (hedef[k] === id || g[k] & maske) acik = false; else if (!acik) { st[m++] = k; acik = true; } } }
    }
    return { say, x0, x1, y0, y1 };
  }
  /** Mahal ve dış olmayan bitişik hücreler (duvar içi, şaft): yalnız boş (0) hücrelere yazar; mahalle doğrudan değiyorsa mah > 0 */
  parca(tohum, maske, hedef, id) {
    const { w, h, g, sahip } = this, n = w * h; let st = this.yigin, m = 0, say = 0, mah = 0, x0 = w, x1 = -1, y0 = h, y1 = -1; st[m++] = tohum; hedef[tohum] = id;
    const bak = (j) => { if (hedef[j] || g[j] & maske) return; if (sahip[j]) { mah++; return; } hedef[j] = id; if (m >= st.length) { const s = new Int32Array(st.length * 2); s.set(st); this.yigin = st = s; } st[m++] = j; };
    while (m) { const i = st[--m], y = (i / w) | 0, x = i - y * w; say++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x + 1 < w) bak(i + 1); if (x) bak(i - 1); if (i + w < n) bak(i + w); if (i >= w) bak(i - w); }
    return { say, mah, x0, x1, y0, y1 };
  }
  /** Tohumdan taşır. enCok hücreyi aşar veya kenara değerse null. */
  tasir(cx, cy, maske, enCok) {
    const { w, h, g } = this; if (cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1 || g[cy * w + cx] & maske) return null;
    const no = ++this.no, r = this.doldur([cy * w + cx], maske, this.damga, no, enCok);
    return !r || r.x0 === 0 || r.y0 === 0 || r.x1 === w - 1 || r.y1 === h - 1 ? null : { no, ...r };
  }
  bos(cx, cy, maske, r = 12) { for (let k = 0; k <= r; k++) for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx += Math.abs(dy) === k ? 1 : 2 * k || 1) { const x = cx + dx, y = cy + dy; if (x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1 && !(this.g[y * this.w + x] & maske)) return [x, y]; } return null; }
  /** Bölgeyi kare elemanla kapatıp açar: 2r cm'den ince yarık ve dikenler kaybolur, dik köşeler ve kolon basamakları aynen kalır */
  yumusat(r, k = 4, ac = k) {
    const { w, damga } = this, P = 2 * Math.max(k, ac) + 2, W = r.x1 - r.x0 + 1 + 2 * P, H = r.y1 - r.y0 + 1 + 2 * P; let a = dizi('yA', Uint8Array, W * H);
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (damga[y * w + x] === r.no) a[(y - r.y0 + P) * W + x - r.x0 + P] = 1;
    const son = new Int32Array(W), t = dizi('yT', Uint8Array, W * H), u = dizi('yU', Uint8Array, W * H);
    // v=1 genişlet, v=0 daralt: kare eleman, önce yatay (s->t) sonra düşey (t->u), satır sıralı
    const kay = (s, u, v, k) => {
      const N = W * H, v2 = 1 - v; t.fill(v2); u.fill(v2);
      for (let y = 0; y < H; y++) { // satırdaki v koşularını iki yana k kadar uzat
        const bas = y * W, bit = bas + W; let x = bas;
        while (x < bit) { while (x < bit && s[x] !== v) x++; if (x >= bit) break; let e = x + 1; while (e < bit && s[e] === v) e++; t.fill(v, Math.max(bas, x - k), Math.min(bit, e + k)); x = e; }
      }
      son.fill(-99); for (let i = 0, y = 0; i < N; y++) for (let x = 0; x < W; x++, i++) { if (t[i] === v) { son[x] = y; u[i] = v; } else if (y - son[x] <= k) u[i] = v; }
      son.fill(1e9); for (let i = N - 1, y = H - 1; i >= 0; y--) for (let x = W - 1; x >= 0; x--, i--) { if (t[i] === v) son[x] = y; else if (son[x] - y <= k) u[i] = v; }
    };
    const a2 = a; kay(a2, u, 1, k); kay(u, a2, 0, k + ac); kay(a2, u, 1, ac); a = u; // kapat + aç
    // en büyük parçayı yeni damga olarak yaz
    const no = ++this.no, o = { no, say: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 }, kom = dizi('yK', Uint8Array, W * H); let en = null, st = dizi('ySt', Int32Array, W * H);
    for (let i = 0; i < W * H; i++) if (a[i] && !kom[i]) {
      let bas = 0, m = 0; kom[i] = 1; st[m++] = i;
      while (bas < m) { const j = st[bas++]; if (a[j + 1] && !kom[j + 1]) { kom[j + 1] = 1; st[m++] = j + 1; } if (a[j - 1] && !kom[j - 1]) { kom[j - 1] = 1; st[m++] = j - 1; } if (a[j + W] && !kom[j + W]) { kom[j + W] = 1; st[m++] = j + W; } if (a[j - W] && !kom[j - W]) { kom[j - W] = 1; st[m++] = j - W; } }
      if (!en || m > en.length) en = st.slice(0, m);
    }
    if (!en) return null;
    for (const i of en) { const y = (i / W) | 0, X = i - y * W - P + r.x0, Y = y - P + r.y0; if (X < 1 || Y < 1 || X >= w - 1 || Y >= this.h - 1) return null; damga[Y * w + X] = no; o.say++; if (X < o.x0) o.x0 = X; if (X > o.x1) o.x1 = X; if (Y < o.y0) o.y0 = Y; if (Y > o.y1) o.y1 = Y; }
    return o;
  }
  /** Büyük bölge için kaba kontur: 4 cm'lik ızgarada kapat-aç, ±2 cm */
  kabaKontur(disi, id, k = 2, ac = 5) { // disi[i] === id olan hücreler yapının dışıdır
    const q = 4, { w, h } = this, o = ac + 2, W = Math.ceil(w / q) + 2 * o + 2, H = Math.ceil(h / q) + 2 * o + 2, t = Object.create(Izgara.prototype), r = { x0: 0, y0: 0 };
    t.w = W; t.h = H; t.damga = new Int32Array(W * H); t.no = 1; t.dik = new Map(); t.yat = new Map();
    for (let y = 1; y < h - 1; y++) { const s = ((y >> 2) + o) * W + o; for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) if (disi[i] !== id) t.damga[s + (x >> 2)] = 1; }
    const y = t.yumusat({ no: 1, x0: o, y0: o, x1: W - o - 1, y1: H - o - 1 }, k, ac), p = y && t.kontur(y, 0, -0.5); if (!p) return null;
    // hücre ortası -> cm; kaba hücre ortalama 1,5 cm taşar, kenar yarım hücre içeri alınmıştır
    return p.map(([a, c]) => [(a - o) * q + 1.5 + r.x0, (c - o) * q + 1.5 + r.y0]);
  }
  /** Bölgenin dış konturu -> gerçek çizgilere oturtulmuş çokgen (cm, ızgara koordinatı) */
  kontur(r, maske, kay = 0.5) {
    const { w, damga } = this, ic = (x, y) => damga[y * w + x] === r.no;
    let sx = r.x0; const y = r.y0; while (!ic(sx, y)) sx++;
    // hücre köşelerinde, bölge solda kalacak şekilde yürü
    const p = []; let x = sx, yy = y, d = 0; const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; const bx = x, by = yy; let adim = 0;
    do {
      p.push([x, yy, d]);
      x += DX[d]; yy += DY[d];
      // köşe (x,yy): sol-ön ve sağ-ön hücreler
      const on = (sol) => { const a = d === 0 ? [x, sol ? yy : yy - 1] : d === 1 ? [sol ? x - 1 : x, yy] : d === 2 ? [x - 1, sol ? yy - 1 : yy] : [sol ? x : x - 1, yy - 1]; return ic(a[0], a[1]); };
      if (on(false)) d = (d + 3) % 4; else if (!on(true)) d = (d + 1) % 4;
      if (++adim > 4e6) return null;
    } while (x !== bx || yy !== by || d !== 0);
    // köşeler
    const v = []; for (let i = 0; i < p.length; i++) if (p[i][2] !== p[(i + p.length - 1) % p.length][2]) v.push([p[i][0] - 0.5, p[i][1] - 0.5]);
    return this.oturt(sade2(basamakSil(v)), maske, kay);
  }
  oturt(v, maske, kay = 0.5) { // kay: çizgi hücresi bölgenin dışında (+0,5) ya da içinde (-0,5)
    // her kenarı dışındaki engel çizgisinin tam koordinatına taşı
    const n = v.length, k = [];
    for (let i = 0; i < n; i++) {
      const a = v[i], b = v[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 1e-9) continue;
      const nx = dy / L, ny = -dx / L; let c = a[0] * nx + a[1] * ny + kay; // dış normal
      const eks = Math.abs(dx) < 1e-9 ? 0 : Math.abs(dy) < 1e-9 ? 1 : -1;
      if (eks >= 0) {
        const s = eks === 0 ? nx : ny, kol = Math.round((eks === 0 ? a[0] : a[1]) + s * kay), l = (eks === 0 ? this.dik : this.yat).get(kol);
        if (l) { const p0 = Math.min(a[1 - eks], b[1 - eks]), p1 = Math.max(a[1 - eks], b[1 - eks]); let en = 0, t = null; for (const q of l) if (q[0] & maske) { const o = Math.min(q[2], p1) - Math.max(q[1], p0); if (o > en) { en = o; t = q[3]; } } if (t !== null) c = t * s; }
      }
      k.push({ nx, ny, c, a, b });
    }
    return kesistir(k);
  }
  /** Sıva yüzündeki kenarı arkasındaki duvar çizgisine (4 cm'ye kadar) taşır -> kaba duvar çokgeni. bul: duvar bitleri, varsay: çizgi yoksa kayma */
  kaba(p, bul, siva, varsay) {
    const n = p.length, k = []; const kay = [];
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9, nx = dy / L, ny = -dx / L, c = a[0] * nx + a[1] * ny; let yeni = c;
      const eks = Math.abs(dx) < 0.05 ? 0 : Math.abs(dy) < 0.05 ? 1 : -1;
      if (eks >= 0 && L > 1) {
        const s = eks === 0 ? nx : ny, h = eks === 0 ? this.dik : this.yat, p0 = Math.min(a[1 - eks], b[1 - eks]), p1 = Math.max(a[1 - eks], b[1 - eks]), koor = a[eks], bak = (d0, d1, bit) => { let en = 0.2 * L, t = null; const say = new Map(); for (let q = Math.round(koor + s * d0) - 1, son = Math.round(koor + s * d1) + 1, m = Math.min(q, son), M = Math.max(q, son); m <= M; m++) for (const z of h.get(m) || []) { const f = (z[3] - koor) * s; if (!(z[0] & bit) || f < d0 - 0.05 || f > d1 + 0.05) continue; const o = Math.min(z[2], p1) - Math.max(z[1], p0); if (o > 0) { const key = Math.round(z[3] * 5) / 5; const v = (say.get(key) || 0) + o; say.set(key, v); if (v > en) { en = v; t = f; } } } return t; };
        if (bak(-0.4, 0.4, bul) === null && bak(-0.4, 0.4, siva) !== null) { const f = bak(0.6, 4.2, bul); if (f !== null) { yeni = c + f; kay.push(f); } else if (varsay) yeni = c + varsay; }
      }
      k.push({ nx, ny, c: yeni, a });
    }
    return { p: kesistir(k), kay };
  }
  boya(r, id) { const { w, damga, sahip } = this; for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (damga[y * w + x] === r.no && !sahip[y * w + x]) sahip[y * w + x] = id; }
}
/** Paralel giden iki uzun kenar arasındaki 1-2 cm'lik basamağı (üst üste binmiş çizgi farkı) uzun kenarın hizasına alır */
function basamakSil(v) {
  v = v.map((q) => [...q]);
  for (let i = 0, g = 0; i < v.length && v.length > 4 && g < 2e5; g++) {
    const n = v.length, a = v[(i + n - 1) % n], b = v[i], c = v[(i + 1) % n], d = v[(i + 2) % n], s = Math.abs(c[0] - b[0]) + Math.abs(c[1] - b[1]);
    if (s > 2.5) { i++; continue; }
    const ux = b[0] - a[0], uy = b[1] - a[1], wx = d[0] - c[0], wy = d[1] - c[1], L1 = Math.abs(ux) + Math.abs(uy), L2 = Math.abs(wx) + Math.abs(wy);
    if (ux * wx + uy * wy <= 0 || Math.max(L1, L2) < 15 || Math.min(L1, L2) < 0.5) { i++; continue; }
    const eks = Math.abs(ux) < 1e-9 ? 0 : 1; // kenarın sabit ekseni
    if (L1 >= L2) d[eks] = a[eks]; else a[eks] = d[eks];
    const j = (i + 1) % n; v.splice(Math.max(i, j), 1); v.splice(Math.min(i, j), 1); i = Math.max(0, i - 3);
  }
  return v;
}
/** Kapalı çokgende Douglas-Peucker (1,2 cm): eğik duvarın merdiven basamağını düzleştirir, gerçek köşeyi korur */
function sade2(v) {
  if (v.length <= 4) return v;
  let far = 0, m = -1; v.forEach((p, i) => { const d = Math.hypot(p[0] - v[0][0], p[1] - v[0][1]); if (d > m) { m = d; far = i; } });
  const dp = (a) => { const s = [[0, a.length - 1]], tut = new Uint8Array(a.length); tut[0] = tut[a.length - 1] = 1; while (s.length) { const [i, j] = s.pop(); const p = a[i], q = a[j], L = Math.hypot(q[0] - p[0], q[1] - p[1]); let en = 0, e = -1; for (let k = i + 1; k < j; k++) { const d = L ? Math.abs((q[0] - p[0]) * (p[1] - a[k][1]) - (p[0] - a[k][0]) * (q[1] - p[1])) / L : Math.hypot(a[k][0] - p[0], a[k][1] - p[1]); if (d > en) { en = d; e = k; } } if (en > 1.2) { tut[e] = 1; s.push([i, e], [e, j]); } } return a.filter((_, i) => tut[i]); };
  const a = dp(v.slice(0, far + 1)), b = dp([...v.slice(far), v[0]]); const r = [...a, ...b.slice(1, -1)];
  // başlangıç köşesi doğrusal ise at
  const p = r.at(-1), q = r[0], s = r[1]; if (r.length > 4 && Math.abs((q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0])) < 1e-6) r.shift();
  return r;
}
/** Kapı/pencere hizasındaki kasa girinti-çıkıntısını düzler: iki yanındaki ters yönlü kısa basamaktan küçüğü kadar kenar kaydırılır. */
export function kasaDuzle(p, aciklikMi) {
  p = p.map((q) => [...q]);
  for (let tur = 0; tur < 3; tur++) {
    let oldu = false;
    for (let i = 0; i < p.length && p.length > 4; i++) {
      const n = p.length, a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
      const L = Math.hypot(c[0] - b[0], c[1] - b[1]), s1 = Math.hypot(b[0] - a[0], b[1] - a[1]), s2 = Math.hypot(d[0] - c[0], d[1] - c[1]);
      if (L < 35 || s1 > 16 || s2 > 16 || s1 < 0.05 || s2 < 0.05) continue;
      const ux = (c[0] - b[0]) / L, uy = (c[1] - b[1]) / L, h1 = (b[0] - a[0]) * -uy + (b[1] - a[1]) * ux, h2 = (d[0] - c[0]) * -uy + (d[1] - c[1]) * ux;
      if (h1 * h2 >= 0 || Math.abs(h1) < 0.95 * s1 || Math.abs(h2) < 0.95 * s2 || !aciklikMi((b[0] + c[0]) / 2, (b[1] + c[1]) / 2, ux, uy, L)) continue;
      const m = -Math.sign(h1) * Math.min(Math.abs(h1), Math.abs(h2)); b[0] += -uy * m; b[1] += ux * m; c[0] += -uy * m; c[1] += ux * m; oldu = true;
    }
    p = p.filter((q, i) => { const r = p[(i + 1) % p.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-6; });
    p = p.filter((q, i) => { const a = p[(i + p.length - 1) % p.length], r = p[(i + 1) % p.length]; return Math.abs((q[0] - a[0]) * (r[1] - q[1]) - (q[1] - a[1]) * (r[0] - q[0])) > 1e-6; });
    if (!oldu) break;
  }
  return p;
}
export const olc = (p) => ({ alan: Math.abs(alan2(p)) / 1e4, cevre: cevre(p) / 100 });

/** Ardışık kenar doğrularının kesişimleri */
function kesistir(k) {
  const out = [];
  for (let i = 0; i < k.length; i++) {
    const p = k[(i + k.length - 1) % k.length], q = k[i], det = p.nx * q.ny - p.ny * q.nx;
    if (Math.abs(det) > 0.02) out.push([(p.c * q.ny - q.c * p.ny) / det, (p.nx * q.c - q.nx * p.c) / det]);
    else { out.push([q.a[0] + p.nx * (p.c - p.nx * q.a[0] - p.ny * q.a[1]), q.a[1] + p.ny * (p.c - p.nx * q.a[0] - p.ny * q.a[1])], [q.a[0] + q.nx * (q.c - q.nx * q.a[0] - q.ny * q.a[1]), q.a[1] + q.ny * (q.c - q.nx * q.a[0] - q.ny * q.a[1])]); }
  }
  return out;
}

/** Birbirine 8 cm'den yakın, ters yönlü iki kenar var mı (yarık/diken)? */
export function yarikVar(p) {
  const n = p.length, k = p.map((a, i) => { const b = p[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9; return { a, b, L, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L }; });
  for (let i = 0; i < n; i++) if (k[i].L > 8) for (let j = i + 1; j < n; j++) if (k[j].L > 8 && k[i].ux * k[j].ux + k[i].uy * k[j].uy < -0.99) {
    const q = k[i], r = k[j], d = Math.abs(-(r.a[0] - q.a[0]) * q.uy + (r.a[1] - q.a[1]) * q.ux); if (d > 8) continue;
    const t0 = (r.a[0] - q.a[0]) * q.ux + (r.a[1] - q.a[1]) * q.uy, t1 = (r.b[0] - q.a[0]) * q.ux + (r.b[1] - q.a[1]) * q.uy; if (Math.min(q.L, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) > 6) return true;
  }
  return false;
}
