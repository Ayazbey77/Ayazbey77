/**
 * Sentetik proje üreteci: ASCII DXF baytı + çözümü bilinen "gercek" metraj.
 * Gerçek değerler yalnız yapının parametrelerinden, kapalı formülle hesaplanır; uygulama kodu çağrılmaz.
 * Bütün yapılar uydurmadır. Yerel ölçüler metredir; çizim birimi k (birim/metre) ile değişir.
 */
export const AGIRLIK = { 8: 0.395, 10: 0.617, 12: 0.888, 14: 1.208, 16: 1.578 };
const f3 = (v) => String(Math.round(v * 1e6) / 1e6);

export class Sayfa {
  constructor(kat = {}) { this.e = []; this.kat = kat; }
  k(ad) { return this.kat[ad] ?? ad; }
  L(x1, y1, x2, y2, l = 'CIZGI') { this.e.push({ t: 'L', l: this.k(l), p: [[x1, y1], [x2, y2]] }); return this; }
  P(p, l = 'CIZGI', kapali = true) { this.e.push({ t: 'P', l: this.k(l), p, kapali }); return this; }
  D(x0, y0, x1, y1, l) { return this.P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], l); }
  C(x, y, r, l = 'CIZGI') { this.e.push({ t: 'C', l: this.k(l), p: [[x, y]], r }); return this; }
  A(x, y, r, a0, a1, l = 'CIZGI') { this.e.push({ t: 'A', l: this.k(l), p: [[x, y]], r, a0, a1 }); return this; }
  T(s, x, y, h = 0.125, rot = 0, l = 'YAZI') { if (!s) return this; this.e.push({ t: 'T', l: this.k(l), p: [[x, y]], s, h, rot }); return this; }
  O(x1, y1, x2, y2, rot = 0, l = 'OLCU') { this.e.push({ t: 'O', l: this.k(l), p: [[x1, y1], [x2, y2]], rot, val: rot ? Math.abs(y2 - y1) : Math.abs(x2 - x1) }); return this; }
}

/** yerlesim: [{ sayfa, x, y, rot?, blok? (ad) }] ; surum AC1015 -> windows-1254, sonrası UTF-8 */
export function dxfYaz(yerlesim, { k = 1, surum = 'AC1032', insunits = 0, kapaliKatman = [] } = {}) {
  const o = [], g = (c, v) => o.push(c + '\r\n' + v + '\r\n');
  const yaz = (e, dx, dy) => {
    const p = e.p.map(([x, y]) => [f3((x + dx) * k), f3((y + dy) * k)]);
    if (e.t === 'L') { g(0, 'LINE'); g(8, e.l); g(10, p[0][0]); g(20, p[0][1]); g(11, p[1][0]); g(21, p[1][1]); }
    else if (e.t === 'P') { g(0, 'LWPOLYLINE'); g(8, e.l); g(90, p.length); g(70, e.kapali ? 1 : 0); for (const [x, y] of p) { g(10, x); g(20, y); } }
    else if (e.t === 'C') { g(0, 'CIRCLE'); g(8, e.l); g(10, p[0][0]); g(20, p[0][1]); g(40, f3(e.r * k)); }
    else if (e.t === 'A') { g(0, 'ARC'); g(8, e.l); g(10, p[0][0]); g(20, p[0][1]); g(40, f3(e.r * k)); g(50, e.a0); g(51, e.a1); }
    else if (e.t === 'T') { g(0, 'TEXT'); g(8, e.l); g(10, p[0][0]); g(20, p[0][1]); g(40, f3(e.h * k)); g(1, e.s); if (e.rot) g(50, e.rot); }
    else if (e.t === 'O') { g(0, 'DIMENSION'); g(8, e.l); g(1, ''); g(70, 0); g(42, f3(e.val * k)); g(13, p[0][0]); g(23, p[0][1]); g(14, p[1][0]); g(24, p[1][1]); g(50, e.rot); }
  };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, surum); g(9, '$INSUNITS'); g(70, insunits); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); for (const l of kapaliKatman) { g(0, 'LAYER'); g(2, l); g(70, 0); g(62, -7); } g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'BLOCKS'); const yazilan = new Set();
  for (const y of yerlesim) if (y.blok && !yazilan.has(y.blok)) { yazilan.add(y.blok); g(0, 'BLOCK'); g(8, '0'); g(2, y.blok); g(10, 0); g(20, 0); for (const e of y.sayfa.e) yaz(e, 0, 0); g(0, 'ENDBLK'); }
  g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const y of yerlesim) if (y.blok) { g(0, 'INSERT'); g(8, '0'); g(2, y.blok); g(10, f3(y.x * k)); g(20, f3(y.y * k)); g(50, y.rot || 0); } else for (const e of y.sayfa.e) yaz(e, y.x, y.y);
  g(0, 'ENDSEC'); g(0, 'EOF');
  const s = o.join('');
  if (surum >= 'AC1021') return new TextEncoder().encode(s);
  const TR = { İ: 0xdd, ı: 0xfd, Ş: 0xde, ş: 0xfe, Ğ: 0xd0, ğ: 0xf0, ƒ: 0x83 };
  return Uint8Array.from(s, (c) => TR[c] ?? c.charCodeAt(0));
}
const cerceve = (s, w, h, baslik, kot) => { s.D(0, 0, w, h, 'CERCEVE'); s.L(1.6, 0, 1.6, h, 'CERCEVE'); if (kot !== undefined) s.T(kot, 1.2, 0.8, 0.45, 90); s.T(baslik, 1.2, 2.4, 0.6, 90); };
const kotYaz = (v) => (v > 0 ? '+' : v < 0 ? '-' : '') + Math.abs(v).toFixed(2);

/**
 * Izgara akslı betonarme yapı. Kirişler kolon eksenlerinde. b alanları:
 *  X,Y aks koordinatları; cx,cy kolon; bw,bh kiriş; d döşeme; kot0 temel üstü; dR radye; tas radye taşması
 *  katlar:[{ad,on,kot,bodrum?}]; pano:{'i,j':'galeri'|'merdiven'}; konsol: ilk açıklığın altındaki konsol derinliği; cekirdek: 'i,j'; perdeBosluk:{w,h}
 * s (yazım stili): { olcu:'parantez'|'ayri'|'ciplak', doseme:'iki'|'tek', cap:'ƒ'|'%%c', katman:{}, baslik:(kat,tur)=>yazı }
 */
export function yapi(b, s = {}) {
  s = { olcu: 'parantez', doseme: 'iki', cap: 'ƒ', dolgu: '', katman: {}, adKolon: (k, n) => `S${k.on}${String(n).padStart(2, '0')}`.replace(/^S(\d)0(\d\d)$/, 'S$1$2'), ...s };
  const { X, Y, cx, cy, bw, bh, d } = b, nx = X.length, ny = Y.length, G = {}, say = { kolon: 0, perde: 0, bodrumPerde: 0, kiris: 0, doseme: 0, temel: 1 };
  const ek = (k, v) => { G[k] = (G[k] || 0) + v; }, dem = (n, cap, l) => ek(cap >= 14 ? 'demir.kalin' : 'demir.ince', n * (l / 100) * AGIRLIK[cap]);
  const no = (on, tip, n) => `${tip}${on}${String(n).padStart(2, '0')}`, o2 = (a, c) => `${Math.round(a * 100)}/${Math.round(c * 100)}`;
  const don = (t) => t.replaceAll('#', s.cap) + s.dolgu;
  const W = X.at(-1) - X[0], Dy = Y.at(-1) - Y[0], KX = 6, KY = 6, pw = W + 12, ph = Dy + 13;
  const pano = (i, j) => (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1 ? (b.konsol && j === -1 && i === 0 ? 'konsol' : 'dis') : b.pano?.[`${i},${j}`] || 'doseme');
  const sayfalar = []; // {ad, sayfa}
  const baslik = s.baslik || ((kat, tur) => ({ kalip: `${kat} KALIP PLANI 1/50`, kolon: `${kat} KOLON APLİKASYON PLANI 1/50`, kiris: `${kat} KİRİŞ AÇILIMLARI 1/25`, temel: 'RADYE TEMEL UYGULAMA PLANI 1/50', dusey: 'KOLON DÜŞEY AÇILIMLARI 1/50' }[tur]));
  const adOlcu = (S, ad, olcu, x, y, rot = 0, h = 0.125) => {
    if (b.olcusuz?.includes(ad)) { S.T(ad, x, y, h, rot); return; }
    if (s.olcu === 'parantez') S.T(`${ad} (${olcu})`, x, y, h, rot); else if (s.olcu === 'ciplak') S.T(`${ad} ${olcu}`, x, y, h, rot);
    else { S.T(ad, x, y, h, rot); const q = 1.5 * h; rot ? S.T(`(${olcu})`, x + q, y, h, rot) : S.T(`(${olcu})`, x, y - q, h, rot); }
  };
  const akslar = (S, dx, dy) => { X.forEach((x, i) => { S.L(x + dx, dy - 2.2, x + dx, dy + Dy + 1.6, 'AXIS').C(x + dx, dy + Dy + 1.85, 0.25, 'AXIS').T('ABCDEFGH'[i], x + dx - 0.06, dy + Dy + 1.77, 0.2); if (i) S.T(String(Math.round((x - X[i - 1]) * 100)), dx + (x + X[i - 1]) / 2 - 0.1, dy + Dy + 1.35, 0.1, 0, 'OLCU'); });
    Y.forEach((y, j) => { S.L(dx - 1.6, y + dy, dx + W + 1.2, y + dy, 'AXIS').C(dx - 1.85, y + dy, 0.25, 'AXIS').T(String(j + 1), dx - 1.9, y + dy - 0.08, 0.2); }); };
  const dusey = [], cekirdekler = [], perdeler = [];
  b.katlar.forEach((kat, ki) => {
    const H = kat.kot - (ki ? b.katlar[ki - 1].kot : b.kot0), Hd = H - d, dx = KX - X[0], dy = KY - Y[0], on = kat.on;
    const S = new Sayfa(s.katman), A = new Sayfa(s.katman), Q = new Sayfa(s.katman);
    cerceve(S, pw, ph, baslik(kat.ad, 'kalip'), kotYaz(kat.kot)); cerceve(A, pw + 30, ph, baslik(kat.ad, 'kolon'), kotYaz(kat.kot)); cerceve(Q, 1, 1, '', undefined); Q.e = [];
    akslar(S, dx, dy); akslar(A, dx, dy);
    // kolonlar
    let n = 0; const kolonlar = [];
    for (let j = ny - 1; j >= 0; j--) for (let i = 0; i < nx; i++) {
      const ad = no(on, 'S', ++n), x = X[i] + dx, y = Y[j] + dy; say.kolon++; kolonlar.push(ad);
      ek('beton.kolon', cx * cy * H);
      const yanlar = [[1, 0], [-1, 0], [0, 1], [0, -1]]; let kal = 0;
      for (const [ux, uy] of yanlar) {
        const yuz = ux ? cy : cx, var_ = ux ? i + ux >= 0 && i + ux < nx : j + uy >= 0 && j + uy < ny; if (!var_) { kal += yuz * H; continue; }
        const disKenar = ux ? j === 0 || j === ny - 1 : i === 0 || i === nx - 1;
        kal += kat.bodrum && disKenar ? 0 : bw * (H - bh);
        for (const q of [-1, 1]) { const pi = ux ? (ux > 0 ? i : i - 1) : (q > 0 ? i : i - 1), pj = uy ? (uy > 0 ? j : j - 1) : (q > 0 ? j : j - 1); kal += ((yuz - bw) / 2) * (['doseme', 'konsol'].includes(pano(pi, pj)) ? Hd : H); }
      }
      ek('kalip.kolon', kal);
      for (const Z of [S, A]) { Z.D(x - cx / 2, y - cy / 2, x + cx / 2, y + cy / 2, 'KOLON'); adOlcu(Z, ad, o2(cx, cy), x + cx / 2 + 0.05, y - cy / 2 - 0.2, 0, 0.13); }
      // düşey açılım + donatı
      const l = Math.round(H * 100 + 60), ne = Math.round((H * 100 - 10) / 10), le = Math.round(4 * (cx * 100 - 5) + 16); dem(8, 16, l); dem(ne, 8, le);
      dusey.push({ ad, H, l, ne, olcu: o2(cx, cy) });
      if (!ki) { dem(8, 16, 110); }
      // kesit kutusu
      const kx = pw + 1 + ((n - 1) % 6) * 4, ky = ph - 4 - Math.floor((n - 1) / 6) * 4; A.D(kx, ky, kx + 3, ky + 3, 'CERCEVE').T(`${ad} (${o2(cx, cy)})`, kx + 0.2, ky + 2.6, 0.15).T(don(`Etr. #8/10`), kx + 0.2, ky + 0.2, 0.1).D(kx + 1, ky + 0.8, kx + 1 + 2 * cx, ky + 0.8 + 2 * cy, 'KESIT').T(don('8#16'), kx + 2, ky + 2, 0.1);
      if (n === 1) { // etriye açılımı
        const ex = pw + 2, ey = 3.4, u = cx * 2 - 0.1; A.L(ex, ey, ex + u, ey, 'DONATI').L(ex + u, ey, ex + u, ey + u, 'DONATI').L(ex, ey, ex, ey + u, 'DONATI').L(ex, ey + u, ex + u, ey + u + 0.2, 'DONATI').L(ex + u, ey + u + 0.2, ex + u - 0.15, ey + u + 0.05, 'DONATI').L(ex + u, ey + u, ex + u - 0.15, ey + u - 0.12, 'DONATI').T(don(`#8  Etr. l= ${le}`), ex - 0.05, ey, 0.125, 90).T(String(Math.round(cx * 100 - 5)), ex + u / 2, ey - 0.16, 0.1);
        A.liste = [ex, ey - 0.45];
      }
      A.T('.' + ad, A.liste[0], A.liste[1] - (n - 1) * 0.22, 0.15);
    }
    // kirişler / bodrum perdeleri
    let kn = 0, pn = 0; const kirisler = [];
    const kiris = (yatay, i, j) => {
      const L = yatay ? X[i + 1] - X[i] - cx : Y[j + 1] - Y[j] - cy, disKenar = yatay ? j === 0 || j === ny - 1 : i === 0 || i === nx - 1;
      const k1 = yatay ? pano(i, j) : pano(i, j), k2 = yatay ? pano(i, j - 1) : pano(i - 1, j), dv = (p) => ['doseme', 'konsol'].includes(p);
      const a = yatay ? X[i] + cx / 2 + dx : Y[j] + cy / 2 + dy, e = a + L, m = yatay ? Y[j] + dy : X[i] + dx;
      if (kat.bodrum && disKenar) {
        const ad = no(on, 'P', ++pn); say.bodrumPerde++; perdeler.push({ ad, L, H }); ek('beton.bodrumPerde', L * bw * H); let kal = 0; for (const p of [k1, k2]) kal += L * (dv(p) ? Hd : H);
        if (pn === 1 && b.perdeBosluk) { const { w, h } = b.perdeBosluk; ek('beton.bodrumPerde', -w * h * bw); kal += -2 * w * h + 2 * (w + h) * bw; b._bos = { ad, L, H, w, h }; }
        ek('kalip.bodrumPerde', kal);
        for (const Z of [S, A]) { yatay ? Z.D(a, m - bw / 2, e, m + bw / 2, 'PERDE') : Z.D(m - bw / 2, a, m + bw / 2, e, 'PERDE'); yatay ? Z.T(ad, (a + e) / 2 - 0.2, m - 0.05, 0.12) : Z.T(ad, m + 0.05, (a + e) / 2 - 0.2, 0.12, 90); }
        return;
      }
      const ad = no(on, 'K', ++kn); say.kiris++; const ust = dv(k1) || dv(k2);
      ek('beton.kiris', bw * L * (ust ? bh - d : bh)); if (ust) ek('beton.doseme', bw * L * d);
      ek('kalip.kiris', bw * L + L * (dv(k1) ? bh - d : bh) + L * (dv(k2) ? bh - d : bh));
      for (const q of [-1, 1]) yatay ? S.L(a, m + (q * bw) / 2, e, m + (q * bw) / 2, 'KIRIS') : S.L(m + (q * bw) / 2, a, m + (q * bw) / 2, e, 'KIRIS');
      const orta = (a + e) / 2; yatay ? adOlcu(S, ad, o2(bw, bh), orta - 0.6, s.olcu === 'ayri' ? m + 0.01 : m - 0.06, 0, 0.09) : adOlcu(S, ad, o2(bw, bh), s.olcu === 'ayri' ? m - 0.01 : m + 0.05, orta - 0.6, 90, 0.09);
      kirisler.push({ ad, L });
    };
    for (let j = ny - 1; j >= 0; j--) for (let i = 0; i < nx - 1; i++) kiris(true, i, j);
    for (let i = 0; i < nx; i++) for (let j = ny - 2; j >= 0; j--) kiris(false, i, j);
    // döşemeler
    let dn = 0; const etiket = (ad, x, y) => { if (s.doseme === 'iki') S.T(ad, x, y, 0.15).T(`d=${Math.round(d * 100)}cm`, x, y - 0.22, 0.12); else S.T(`${ad} h=${Math.round(d * 100)}`, x, y, 0.15); };
    for (let j = ny - 2; j >= 0; j--) for (let i = 0; i < nx - 1; i++) {
      const x0 = X[i] + bw / 2 + dx, x1 = X[i + 1] - bw / 2 + dx, y0 = Y[j] + bw / 2 + dy, y1 = Y[j + 1] - bw / 2 + dy, w = x1 - x0, h = y1 - y0, p = pano(i, j);
      if (p === 'galeri') { S.L(x0, y0, x1, y1, 'BOSLUK').L(x0, y1, x1, y0, 'BOSLUK').T('GALERİ BOŞLUĞU', x0 + w / 2 - 0.6, y0 + h / 2 + 0.3, 0.12); continue; }
      if (p === 'merdiven' && b.kol) { // tek düz kol: n rıht, basış t, kol eni g, plak kalınlığı dm (yazım stili kol.yaz)
        const { n: nr, t, g: gen, dm: plak, yaz } = b.kol, rh = H / nr, xs = x0 + 0.3, ys = y0 + 0.3, k = Math.hypot(rh, t) / t; for (let q = 0; q <= nr; q++) S.L(xs + q * t, ys, xs + q * t, ys + gen, 'MERDIVEN'); S.L(xs, ys, xs + nr * t, ys, 'MERDIVEN').L(xs, ys + gen, xs + nr * t, ys + gen, 'MERDIVEN');
        for (let q = 1; q <= nr; q++) S.T(String(q), xs + (q - 0.7) * t, ys + 0.5, 0.08); S.T('MERDİVEN', xs + 1, ys + gen + 0.9, 0.15).T(`R:${nr}*${(rh * 100).toFixed(2)}/${Math.round(t * 100)}`, xs + 1, ys + gen + 0.6, 0.12); if (yaz) S.T(yaz, xs + 1, ys + gen + 0.3, 0.12);
        ek('beton.merdiven', nr * gen * t * (rh / 2 + plak * k)); ek('kalip.merdiven', nr * gen * (t * k + rh)); continue; }
      if (p === 'merdiven') { for (let q = 1; q < 9; q++) S.L(x0 + 0.5 + q * 0.27, y0, x0 + 0.5 + q * 0.27, y0 + 1.2, 'MERDIVEN').T(String(q), x0 + 0.55 + q * 0.27, y0 + 0.6, 0.08); S.T('MERDİVEN', x0 + 1, y0 + 1.6, 0.15); continue; }
      const ad = no(on, 'D', ++dn); say.doseme++; let alan = w * h - 4 * ((cx - bw) / 2) * ((cy - bw) / 2);
      if (b.cekirdek === `${i},${j}`) { // L kesitli çekirdek perdesi, döşeme içinde serbest
        const t = 0.25, a = 1.5, c = 1.2, ox = x0 + 0.8, oy = y0 + 0.8, pts = [[0, 0], [a, 0], [a, t], [t, t], [t, c], [0, c]].map(([u, v]) => [ox + u, oy + v]), Ap = a * t + (c - t) * t; const pad = no(on, 'S', 40);
        S.P(pts, 'KOLON'); A.P(pts, 'KOLON'); S.T(pad, ox + 0.4, oy + 0.4, 0.13); A.T(pad, ox + 0.4, oy + 0.4, 0.13); alan -= Ap; say.perde++; ek('beton.perde', Ap * H); ek('kalip.perde', 2 * (a + c) * Hd);
        if (b.perdeDonati) { const l = Math.round(H * 100 + 60), ne = Math.round((H * 100 - 10) / 10), le = 420; dem(20, 14, l); dem(ne, 8, le); cekirdekler.push({ ad: pad, H, l, ne });
          const ex = pw + 12, ey = 3.4, u = 1, v = 1.6; A.L(ex, ey, ex + u, ey, 'DONATI').L(ex + u, ey, ex + u, ey + v, 'DONATI').L(ex, ey, ex, ey + v, 'DONATI').L(ex, ey + v, ex + u, ey + v + 0.2, 'DONATI').L(ex + u, ey + v + 0.2, ex + u - 0.15, ey + v + 0.05, 'DONATI').L(ex + u, ey + v, ex + u - 0.15, ey + v - 0.12, 'DONATI').T(don(`#8  Etr. l= ${le}`), ex - 0.05, ey, 0.125, 90).T('.' + pad, ex, ey - 0.45, 0.15); }
      }
      ek('beton.doseme', alan * d); ek('kalip.doseme', alan); etiket(ad, x0 + 0.62 * w, y0 + 0.62 * h);
      // donatı: iki yönde düz çubuk; adet×boy yazıda
      const lx = Math.round((w + 2 * bw) * 100) - 5, ly = Math.round((h + 2 * bw) * 100) - 5, nX = Math.round((h * 100) / 20) + 1, nY = Math.round((w * 100) / 20) + 1; dem(nX, 8, lx); dem(nY, 8, ly);
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, yb = y0 + 0.3 * h, xb = x0 + 0.42 * w;
      S.L(mx - lx / 200, yb, mx + lx / 200, yb, 'DONATI').T(don(`${nX}#8/20 l=${lx}`), mx - 0.5 + 0.12 * w, yb + 0.03, 0.1); S.L(xb, my - ly / 200, xb, my + ly / 200, 'DONATI').T(don(`${nY}#8/20 l=${ly}`), xb - 0.03, my + 0.1 * h, 0.1, 90);
    }
    if (b.konsol) { // kolon dış yüzünden değil kiriş dış yüzünden çıkan konsol döşeme
      const c = b.konsol, x0 = X[0] + cx / 2 + dx, x1 = X[1] - cx / 2 + dx, y1 = Y[0] - bw / 2 + dy, y0 = y1 - c, L = x1 - x0, ad = no(on, 'D', ++dn); say.doseme++;
      S.L(x0, y1, x0, y0, 'DOSEME').L(x0, y0, x1, y0, 'DOSEME').L(x1, y0, x1, y1, 'DOSEME'); etiket(ad, x0 + 0.65 * L, y0 + 0.6 * c); ek('beton.doseme', L * c * d); ek('kalip.doseme', L * c + (L + 2 * (c - (cy - bw) / 2)) * d);
    }
    if (kat.bodrum && b.kdBosluk !== false) { /* perde görünüşü dusey paftasında */ }
    // kiriş açılımları
    const sut = 6, hw = 11, hh = 6.5, qw = 3 + sut * hw, qh = 3 + Math.ceil(kirisler.length / sut) * hh; cerceve(Q, qw, qh, baslik(kat.ad, 'kiris'), kotYaz(kat.kot));
    kirisler.forEach(({ ad, L }, q) => {
      const x = 3.5 + (q % sut) * hw, y = qh - 1.8 - Math.floor(q / sut) * hh, La = Math.round(L * 100) + (b.acilimHata?.[ad] || 0), lz = La - 10, ne = Math.round(lz / 10) + 1, lm = La + 100, la = La + 60;
      const yb = b.boyHata?.[ad] ?? lm; dem(ne, 8, 150); dem(2, 12, lm); dem(3, 14, la);
      Q.T(ad, x + 0.1, y + 0.2, 0.25).T(b.olcusuz?.includes(ad) && b.detayOlcusuz ? '' : `(${o2(bw, bh)})`, x + L - 1.0, y + 0.2, 0.25).L(x, y, x + L, y, 'KIRIS').L(x, y - bh, x + L, y - bh, 'KIRIS').L(x, y + 0.4, x, y - 0.9, 'KIRIS').L(x + L, y + 0.4, x + L, y - 0.9, 'KIRIS');
      Q.T(don('2#12'), x + L / 2, y - 0.13, 0.125).T(don('3#14'), x + L / 2, y - 0.42, 0.125);
      Q.L(x + 0.05, y - 1.2, x + L - 0.05, y - 1.2, 'OLCU').T(don(`${ne}#8/10 etr. l=150`), x + L / 2 - 0.6, y - 1.16, 0.125).T(String(lz), x + L / 2 - 0.1, y - 1.34, 0.1);
      Q.L(x, y - 1.7, x, y - 1.5, 'OLCU').L(x + L, y - 1.7, x + L, y - 1.5, 'OLCU').L(x, y - 1.6, x + L, y - 1.6, 'OLCU').T(String(La), x + L / 2 - 0.1, y - 1.55, 0.1);
      Q.L(x + L / 2 - lm / 200, y - 2.2, x + L / 2 + lm / 200, y - 2.2, 'DONATI').T(don(`2#12  mon.  l= ${yb}`), x + L / 2 - 0.6, y - 2.15, 0.125).T(String(lm), x + L / 2 - 0.1, y - 2.34, 0.1);
      Q.L(x + L / 2 - la / 200, y - 2.8, x + L / 2 + la / 200, y - 2.8, 'DONATI').T(don(`3#14  l= ${la}`), x + L / 2 - 0.6, y - 2.75, 0.125).T(String(la), x + L / 2 - 0.1, y - 2.94, 0.1);
      const sx = x + L + 1.3, sy = y - 3; Q.L(sx, sy, sx + 0.2, sy, 'DONATI').L(sx + 0.2, sy, sx + 0.2, sy + 0.45, 'DONATI').L(sx, sy, sx, sy + 0.45, 'DONATI').T(don('#8 l=150'), sx - 0.03, sy, 0.125, 90).T('20', sx + 0.05, sy - 0.12, 0.1).T('45', sx + 0.32, sy + 0.18, 0.1, 90);
    });
    sayfalar.push({ ad: `kalip${ki}`, sayfa: S }, { ad: `kolon${ki}`, sayfa: A }, { ad: `kiris${ki}`, sayfa: Q });
  });
  // kolon düşey açılımları
  { const pd = b.perdeDonati ? perdeler : [], cx0 = 4 + dusey.length * 3.2 + 8, px0 = cx0 + cekirdekler.length * 6; const S = new Sayfa(s.katman), w = px0 + pd.reduce((t, q) => t + q.L + 8, 0); cerceve(S, w, 12, baslik('', 'dusey'));
    dusey.forEach((q, i) => { const x = 4 + i * 3.2, y = 2, u = cx; S.T(`${q.ad} (${q.olcu}) KOLON DETAYI`, x - 0.4, y + q.H + 0.7, 0.13).D(x, y, x + u, y + q.H, 'KOLON');
      S.L(x + 1.0, y, x + 1.0, y + q.l / 100, 'DONATI').T(don(`8#16 l=${q.l}`), x + 0.95, y + 1, 0.12, 90).L(x + 1.6, y + 0.05, x + 1.6, y + q.H - 0.05, 'OLCU').T(don(`${q.ne}#8/10`), x + 1.55, y + 1, 0.1, 90).T(String(Math.round(q.H * 100 - 10)), x + 1.75, y + 1.1, 0.1, 90); });
    cekirdekler.forEach((q, i) => { const x = cx0 + i * 6, y = 2; S.T(`${q.ad} PERDE DETAYI`, x - 0.1, y + q.H + 0.7, 0.13).D(x, y, x + 1.5, y + q.H, 'KOLON').L(x + 2.1, y, x + 2.1, y + q.l / 100, 'DONATI').T(don(`20#14 l=${q.l}`), x + 2.05, y + 1, 0.12, 90).L(x + 2.7, y + 0.05, x + 2.7, y + q.H - 0.05, 'OLCU').T(don(`${q.ne}#8/10`), x + 2.65, y + 1, 0.1, 90).T(String(Math.round(q.H * 100 - 10)), x + 2.85, y + 1.1, 0.1, 90); });
    { let x = px0; for (const q of pd) { const y = 2, ly = Math.round(q.L * 100) + 60, ld = Math.round(q.H * 100) + 60, nY = Math.round((q.H * 100) / 20), nD = Math.round((q.L * 100) / 20), my = y + q.H / 2; dem(2 * nY, 10, ly); dem(2 * nD, 10, ld); if (b._bos?.ad === q.ad) { b._bos.x = x; }
      S.T(`${q.ad} PERDE DETAYI`, x + 0.4, y + q.H + 0.7, 0.2).D(x, y, x + q.L, y + q.H, 'PERDE').L(x + q.L / 2 - ly / 200, 1.2, x + q.L / 2 + ly / 200, 1.2, 'DONATI').T(don(`2x${nY}#10/20 l= ${ly}`), x + q.L / 2 - 0.5, 1.25, 0.12).L(x + q.L + 1.5, y, x + q.L + 1.5, y + ld / 100, 'DONATI').T(don(`2x${nD}#10/20 l= ${ld}`), x + q.L + 1.45, my - 0.5, 0.12, 90); x += q.L + 8; } }
    if (b._bos) { const { ad, L, H, w: bwid, h } = b._bos, x = b._bos.x ?? w - 7, y = 2; if (b._bos.x === undefined) S.T(`${ad} PERDE DETAYI`, x + 0.8, y + H + 0.7, 0.2).D(x, y, x + L, y + H, 'PERDE'); const ax = x + L / 2 - bwid / 2, ay = y + 1; S.D(ax, ay, ax + bwid, ay + h, 'BOSLUK').L(ax, ay, ax + bwid, ay + h, 'BOSLUK').L(ax, ay + h, ax + bwid, ay, 'BOSLUK').T(String(Math.round(bwid * 100)), ax + bwid / 2 - 0.1, ay - 0.2, 0.1).T(String(Math.round(h * 100)), ax - 0.1, ay + h / 2 - 0.1, 0.1, 90); }
    sayfalar.push({ ad: 'dusey', sayfa: S }); }
  // temel
  { const S = new Sayfa(s.katman), t = b.tas, Rw = W + cx + 2 * t, Rd = Dy + cy + 2 * t, dx = KX - X[0], dy = KY + 3 - Y[0], ox = X[0] + dx - cx / 2 - t, oy = Y[0] + dy - cy / 2 - t, kesX = Math.round(Rw * 100) - 10, kesY = Math.round(Rd * 100) - 10; cerceve(S, pw + 22, ph + 5, baslik('', 'temel'), kotYaz(b.kot0)); akslar(S, dx, dy);
    S.D(ox, oy, ox + Rw, oy + Rd, 'TEMEL'); for (const x of X) for (const y of Y) S.D(x + dx - cx / 2, y + dy - cy / 2, x + dx + cx / 2, y + dy + cy / 2, 'KOLON');
    S.T('RADYE', ox + Rw * 0.32, oy + Rd * 0.3, 0.3).T(`${Math.round(b.dR * 100)}cm`, ox + Rw * 0.32, oy + Rd * 0.3 - 0.45, 0.3); ek('beton.temel', Rw * Rd * b.dR); ek('kalip.temel', 2 * (Rw + Rd) * b.dR);
    S.T('A-A TEMEL KESITI (1/50)', ox + 2, 4.6, 0.25).D(ox, 3.5, ox + Rw, 4.0, 'KESIT').T(kotYaz(b.kot0), ox - 1.2, 4.05, 0.1).T(kotYaz(b.kot0 - b.dR), ox - 1.2, 3.5, 0.1);
    const nA = Math.round((Rd * 100) / 20), nB = Math.round((Rw * 100) / 20); [2.9, 2.3].forEach((y) => { S.L(ox + 0.05, y, ox + Rw - 0.05, y, 'DONATI').T(don(`${nA}#12/20 l=${kesX}`), ox + Rw / 2 - 0.7, y + 0.04, 0.125).T(String(kesX), ox + Rw / 2, y - 0.16, 0.1); dem(nA, 12, kesX); b._radyeDemir = (b._radyeDemir || 0) + nA * kesX / 100 * AGIRLIK[12]; });
    const bx = pw + 1; S.T('B-B TEMEL KESITI (1/50)', bx, oy + 2, 0.25, 90).D(bx + 0.4, oy, bx + 0.9, oy + Rd, 'KESIT'); [1.8, 2.6].forEach((q) => { S.L(bx + q, oy + 0.05, bx + q, oy + Rd - 0.05, 'DONATI').T(don(`${nB}#12/20 l=${kesY}`), bx + q - 0.04, oy + Rd / 2 - 0.7, 0.125, 90).T(String(kesY), bx + q + 0.2, oy + Rd / 2, 0.1, 90); dem(nB, 12, kesY); b._radyeDemir += nB * kesY / 100 * AGIRLIK[12]; });
    const tx = pw + 7, ty = ph + 1; S.T('KOLON FİLİZİ', tx + 1, ty + 0.5, 0.2); dusey.slice(0, nx * ny).forEach((q, i) => { const y = ty - i * 0.3; S.T(q.ad, tx, y, 0.12).T(don('8#16'), tx + 1.5, y, 0.12).T('110', tx + 3, y, 0.12); });
    sayfalar.push({ ad: 'temel', sayfa: S }); }
  return { sayfalar, gercek: G, sayim: say };
}
/** Paftaları yan yana dizer */
export function diz(sayfalar, { blok = false, dik = [], ara = 5 } = {}) {
  let x = 100; return sayfalar.map(({ ad, sayfa }, i) => { const p = sayfa.e[0].p, w = p[2][0], h = p[2][1], d = dik.includes(ad), r = { sayfa, x: d ? x + h : x, y: 50, rot: d ? 90 : 0, blok: blok || d ? `PFT_${i}` : null }; x += (d ? h : w) + ara; return r; });
}

/** Tek sıra odalı mimari kat: odalar [{ad,w,zemin,duvar,alanYaz}], hepsi `dy` derinliğinde. kapi[i] = i ile i+1 arası genişlik (m) */
export function mimari(m, s = {}) {
  s = { katman: {}, alan: (a) => `${a.toFixed(2).replace('.', ',')} m²`, zemin: 'DÖŞ:', duvar: 'DUV:', tavan: 'TAV:', ...s };
  const { odalar, dy, td, ti, H, d, kapi, dkapi, pencere, hk } = m, G = {}, ek = (k, v) => { G[k] = (G[k] || 0) + v; }, n = odalar.length, Wic = odalar.reduce((t, o) => t + o.w, 0) + ti * (n - 1), net = H - d;
  const W = Wic + 2 * td, Dd = dy + 2 * td, paftalar = [];
  const planlar = m.planlar || ['ZEMİN KAT PLANI'];
  planlar.forEach((ad, pi) => {
    const S = new Sayfa(s.katman), pw = W + 8, ph = Dd + 9; S.D(0, 0, pw, ph, 'CERCEVE').T(ad, pw / 2 - 1.5, 1, 0.35).T('ÖLÇEK 1/50', pw / 2 - 1, 0.5, 0.2); const kat = m.kot0 + pi * H, ox = 4, oy = 4.5, yi = oy + td, yu = yi + dy;
    S.T((kat >= 0 ? (kat ? '+' : '±') : '-') + Math.abs(kat).toFixed(2), ox + td + 0.4, yi + 0.5, 0.15);
    // dış duvar dış yüzü (kapı/pencere boşlukları açık), iç yüzler oda oda
    const ku = [], us = []; let x = ox + td; const dk = [x + 0.6, x + 0.6 + dkapi]; ku.push(dk);
    odalar.forEach((o, i) => { const x0 = x, x1 = x + o.w, A = o.w * dy, cev = 2 * (o.w + dy), p = pencere[i]; let bos = p.w * p.h, sup = 0; const c = x0 + o.w / 2; us.push([c - p.w / 2, c + p.w / 2]);
      if (i === 0) { bos += dkapi * hk; sup += dkapi; } for (const q of [i - 1, i]) if (kapi[q]) { bos += kapi[q] * hk; sup += kapi[q]; }
      S.L(x0, yi, i ? x1 : dk[0], yi, 'DUVAR'); if (!i) S.L(dk[1], yi, x1, yi, 'DUVAR'); S.L(x0, yu, c - p.w / 2, yu, 'DUVAR').L(c + p.w / 2, yu, x1, yu, 'DUVAR');
      const ky = yi + 1.2; for (const [xx, gw] of [[x0, kapi[i - 1]], [x1, kapi[i]]]) if (gw) S.L(xx, yi, xx, ky, 'DUVAR').L(xx, ky + gw, xx, yu, 'DUVAR'); else S.L(xx, yi, xx, yu, 'DUVAR');
      if (kapi[i]) { S.L(x1, ky, x1 + ti, ky, 'DUVAR').L(x1, ky + kapi[i], x1 + ti, ky + kapi[i], 'DUVAR').A(x1 + ti, ky, kapi[i], 0, 90, 'KAPI').L(x1 + ti, ky, x1 + ti + kapi[i], ky, 'KAPI').T(`K${i + 1} ${Math.round(kapi[i] * 100)}/${Math.round(hk * 100)}`, x1 + ti + 0.1, ky + 0.15, 0.1); ek(kapi[i] <= 0.9 ? 'dograma.icKapi' : 'dograma.disKapi', 1); ek('duvar.ic', dy * net - kapi[i] * hk); } else if (i < n - 1) ek('duvar.ic', dy * net);
      S.D(c - p.w / 2, yu, c + p.w / 2, yu + td, 'PENCERE').L(c - p.w / 2, yu + td / 2, c + p.w / 2, yu + td / 2, 'PENCERE').T(`P${i + 1} ${Math.round(p.w * 100)}/${Math.round(p.h * 100)}`, c - 0.3, yu + td + 0.2, 0.1); ek('dograma.pencere', p.w * p.h);
      const tx = x0 + 0.35 * o.w + 0.3, ty = yi + 0.7 * dy; S.T(o.ad, tx, ty, 0.15); if (o.alanYaz !== false) S.T(s.alan(o.alanYaz ?? A), tx, ty - 0.25, 0.12); S.T(`${s.zemin} ${o.zemin}`, tx, ty - 0.5, 0.1).T(`${s.duvar} ${o.duvar}`, tx, ty - 0.7, 0.1).T(`${s.tavan} BOYA`, tx, ty - 0.9, 0.1);
      const parke = /PARKE/.test(o.zemin); ek(parke ? 'zemin.parke' : 'zemin.seramik', A); ek('sap', A); ek('siva.tavan', A); ek('boya.tavan', A); if (parke) ek('supurgelik', cev - sup);
      ek(/SERAM|FAYANS/.test(o.duvar) ? 'duvar.seramik' : 'boya.duvar', cev * net - bos); ek('siva.duvar', cev * net - bos); x = x1 + ti; });
    const x0 = ox, x1 = ox + W, y0 = oy, y1 = oy + Dd; S.L(x0, y0, x0, y1, 'DUVAR').L(x1, y0, x1, y1, 'DUVAR').L(x0, y0, dk[0], y0, 'DUVAR').L(dk[1], y0, x1, y0, 'DUVAR'); let q = x0; for (const [a, c] of us) { S.L(q, y1, a, y1, 'DUVAR'); q = c; } S.L(q, y1, x1, y1, 'DUVAR');
    for (const e of dk) S.L(e, y0, e, yi, 'DUVAR'); S.A(dk[0], yi, dkapi, 0, 90, 'KAPI').L(dk[0], yi, dk[0], yi + dkapi, 'KAPI').T(`K0 ${Math.round(dkapi * 100)}/${Math.round(hk * 100)}`, dk[0] + 0.15, yi + 0.15, 0.1); ek(dkapi <= 0.9 ? 'dograma.icKapi' : 'dograma.disKapi', 1);
    const disB = dkapi * hk + pencere.reduce((t, p) => t + p.w * p.h, 0); ek('duvar.dis', ((W * Dd - Wic * dy) / td) * net - disB); // orta çizgi boyu × net yükseklik; cephe sıvası kabulü projede tarif edilmediğinden gerçek değer verilmez
    S.O(ox + td, oy - 0.8, ox + td + Wic, oy - 0.8);
    if (m.parapet) pencere.forEach((p, i) => { ek('denizlik', p.w); const c = us[i][0] + p.w / 2; S.T(`h=${Math.round(m.parapet * 100)}`, c + 0.35, yu + td + 0.2, 0.1); });
    ek('esik', dkapi + kapi.reduce((t, v) => t + (v || 0), 0));
    if (m.balkon) { const { w, h } = m.balkon, bx = ox + W - 0.5 - w, by = oy + Dd; S.L(bx, by, bx, by + h, 'KORKULUK').L(bx, by + h, bx + w, by + h, 'KORKULUK').L(bx + w, by + h, bx + w, by, 'KORKULUK').T('BALKON', bx + 0.4, by + h * 0.75, 0.13).T(s.alan(w * h), bx + 0.4, by + h * 0.75 - 0.2, 0.1).T(`${s.zemin} SERAMİK`, bx + 0.4, by + h * 0.75 - 0.36, 0.08); ek('korkuluk', w + 2 * h); ek('zemin.seramik', w * h); }
    if (m.basamak) { const { n: nb, g: gb, w: wb } = m.basamak, rb = (H * 100) / nb, bx = x0 + td + 0.4, by = yi + 2.55; for (let i = 0; i <= nb; i++) S.L(bx + i * gb, by, bx + i * gb, by + wb, 'MERDIVEN'); S.T(`R:${nb}*${rb.toFixed(2)}/${Math.round(gb * 100)}`, bx + 0.4, by - 0.25, 0.1); ek('basamak', nb * wb); ek('korkuluk', nb * Math.hypot(rb / 100, gb)); }
    paftalar.push({ ad: `plan${pi}`, sayfa: S });
  });
  if (m.cati) { const { tasma: t, egim } = m.cati, S = new Sayfa(s.katman), w = W + 2 * t, h = Dd + 2 * t, pw = w + 8, ph = h + 7, ox = 4, oy = 4; S.D(0, 0, pw, ph, 'CERCEVE').T('ÇATI PLANI', pw / 2 - 1.5, 1, 0.35).T('ÖLÇEK 1/50', pw / 2 - 1, 0.5, 0.2).D(ox, oy, ox + w, oy + h, 'CATI').L(ox, oy + h / 2, ox + w, oy + h / 2, 'CATI'); for (const [x, y] of [[0.25, 0.25], [0.7, 0.7]]) S.T(`%${egim} EĞİM`, ox + x * w, oy + y * h, 0.15).T('KİREMİT KAPLAMA', ox + x * w, oy + (y + 0.08) * h, 0.15); for (const [x, y] of [[0.45, 0.02], [0.45, 0.94], [0.02, 0.4], [0.8, 0.4]]) S.T('YAĞMUR OLUĞU', ox + x * w, oy + y * h, 0.12); S; ['PROJE', 'PAFTA NO', 'TARİH', 'ONAY', 'ÇİZEN'].forEach((t, i) => S.T(t, 0.5 + 1.2 * i, ph - 0.5, 0.1));
    ek('cati.ortu', w * h * Math.hypot(1, egim / 100)); ek('cati.oluk', 2 * (w + h)); paftalar.push({ ad: 'cati', sayfa: S }); }
  { const S = new Sayfa(s.katman), N = planlar.length, ph = N * H + 7; S.D(0, 0, W + 14, ph, 'CERCEVE').T('A-A KESİTİ ÖLÇEK 1/50', 5, 0.6, 0.35).T('KALEM', 0.4, ph - 0.5, 0.1).T('SIVA', 3, ph - 0.5, 0.1); const ox = 7, z = 3;
    for (let i = 0; i <= N; i++) { const y = z + i * H, kt = m.kot0 + i * H; S.D(ox, y - d, ox + W, y, 'KESIT_DOSEME').T((kt ? '+' : '±') + kt.toFixed(2), 1.2, y + 0.05, 0.15).T(i ? `${i}. KAT DÖŞEME ÜSTÜ` : 'ZEMİN KAT DÖŞEME ÜSTÜ', 2.2, y + 0.05, 0.12).L(1, y, ox, y, 'KOT'); S.O(ox + W + 1, y - d, ox + W + 1, y, 90); if (i < N) S.O(ox + W + 1, y, ox + W + 1, y + net, 90); if (i < N) S.O(ox + W + 2, y, ox + W + 2, y + H, 90); S.T(`${Math.round(d * 100)} CM BETONARME DÖŞEME`, ox + 1, y - 0.3, 0.1).T('ŞAP', ox + 1, y + 0.15, 0.08).T('TAVAN SIVASI', ox + 3.5, y - 0.3, 0.08); }
    (m.notlar || []).forEach((t, i) => S.T(t, 1, 2.2 - i * 0.2, 0.1)); paftalar.push({ ad: 'kesit', sayfa: S }); }
  return { sayfalar: paftalar, gercek: G };
}

/** Yapının temel paftasını tekil ya da sürekli temelle değiştirir. st: { tur, baslik, etiket(ad,a,b,h), bag:'BK1 (25/50)' yazıcısı, demir } */
export function temelDegistir(y, b, st) {
  const { X, Y, cx, cy } = b, W = X.at(-1) - X[0], Dy = Y.at(-1) - Y[0], pw = W + 40, ph = Dy + 14, S = new Sayfa(), dx = 6 - X[0], dy = 7 - Y[0], G = y.gercek, kot = kotYaz(b.kot0);
  for (const k of ['beton.temel', 'kalip.temel']) G[k] = 0; const m0 = b._radyeDemir || 0; G['demir.ince'] -= m0; G['demir.kalin'] -= X.length * Y.length * 8 * 1.1 * AGIRLIK[16]; // radye hasırı ve filiz tablosu bu paftayla gider
  y.sayim.temel = st.tur === 'tekil' ? X.length * Y.length : null;
  cerceve(S, pw, ph, st.baslik, kot);
  for (const x of X) for (const q of Y) S.D(x + dx - cx / 2, q + dy - cy / 2, x + dx + cx / 2, q + dy + cy / 2, 'KOLON');
  const ek = (A, C) => { G['beton.temel'] += A; G['kalip.temel'] += C; }; let temas = 0;
  if (st.tur === 'tekil') {
    const a = 1.5, c = 1.8, h = 0.5; let n = 0; for (const q of Y) for (const x of X) { n++; S.D(x + dx - a / 2, q + dy - c / 2, x + dx + a / 2, q + dy + c / 2, 'TEMEL').T(st.etiket(st.tekTip ? 'T1' : `T${n}`, a, c, h), x + dx - a / 2 + 0.05, q + dy - c / 2 - 0.25, 0.13); ek(a * c * h, 2 * (a + c) * h); }
    let k = 0; const bag = (x1, y1, x2, y2, yatay) => { const L = yatay ? x2 - x1 : y2 - y1; k++; for (const s of [-1, 1]) yatay ? S.L(x1, y1 + s * 0.125, x2, y1 + s * 0.125, 'KIRIS') : S.L(x1 + s * 0.125, y1, x1 + s * 0.125, y2, 'KIRIS'); yatay ? S.T(st.bag(k), (x1 + x2) / 2 - 0.4, y1 - 0.06, 0.1) : S.T(st.bag(k), x1 + 0.05, (y1 + y2) / 2 - 0.4, 0.1, 90); ek(0.25 * 0.5 * L, 2 * 0.5 * L); temas += 2 * 0.25 * 0.5; };
    for (const q of Y) for (let i = 0; i < X.length - 1; i++) bag(X[i] + dx + a / 2, q + dy, X[i + 1] + dx - a / 2, q + dy, true); for (const x of X) for (let j = 0; j < Y.length - 1; j++) bag(x + dx, Y[j] + dy + c / 2, x + dx, Y[j + 1] + dy - c / 2, false);
    if (st.demir) { const x = W + 14, l1 = 140, l2 = 170; S.T('T1 TEMEL DETAYI', x, 9, 0.2).T(`${n} ADET`, x, 8.6, 0.15).D(x, 7, x + a, 7.5, 'KESIT').L(x + 0.05, 6.4, x + 1.45, 6.4, 'DONATI').T(`12ƒ14/15 l=${l1}`, x + 0.2, 6.45, 0.12).L(x - 0.1, 5.6, x + 1.6, 5.6, 'DONATI').T(`10ƒ14/15 l=${l2}`, x + 0.2, 5.65, 0.12); G['demir.kalin'] += n * (12 * 1.4 + 10 * 1.7) * AGIRLIK[14]; }
  } else {
    const g = 1, h = 0.4, x0 = X[0] + dx - g / 2, x1 = X.at(-1) + dx + g / 2, y0 = Y[0] + dy - g / 2, y1 = Y.at(-1) + dy + g / 2; let A = (x1 - x0) * (y1 - y0), C = 2 * (x1 - x0 + y1 - y0); S.D(x0, y0, x1, y1, 'TEMEL');
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) { const a = X[i] + dx + g / 2, c = X[i + 1] + dx - g / 2, e = Y[j] + dy + g / 2, f = Y[j + 1] + dy - g / 2; S.D(a, e, c, f, 'TEMEL'); A -= (c - a) * (f - e); C += 2 * (c - a + f - e); } ek(A * h, C * h);
    Y.forEach((q, j) => S.T(st.etiket(`ST${j + 1}`, g, null, h), X[0] + dx + 1.2, q + dy - 0.4, 0.13)); X.forEach((x, i) => S.T(st.etiket(`ST${Y.length + i + 1}`, g, null, h), x + dx - 0.3, Y[0] + dy + 1, 0.13, 90));
  }
  S.T('A-A TEMEL KESITI (1/50)', 6, 4.6, 0.25).T(kot, 4.4, 4.05, 0.1).T(kotYaz(b.kot0 - (st.tur === 'tekil' ? 0.5 : 0.4)), 4.4, 3.5, 0.1).T(st.not || 'TEMEL ALTI GROBETON', 10, 3, 0.15);
  y.sayfalar = y.sayfalar.map((q) => (q.ad === 'temel' ? { ad: 'temel', sayfa: S } : q)); return { temas };
}
/** Bütün döşemeleri asmolen (dişli) yapar. Diş 12/32, plak 7, blok 40/25; yazım: st(ad) -> [ad satırı, alt satır, ek satır] */
export function asmolenYap(y, b, st) {
  const { X, Y, bw, cx, cy, d } = b; let beton = 0, alan = 0, kirisUst = 0; const g = y.gercek;
  for (const { ad, sayfa: S } of y.sayfalar) if (/^kalip/.test(ad)) {
    const et = S.e.filter((e) => e.t === 'T' && /^D[A-Z\d]\d\d/.test(e.s)); for (const e of et) { const alt = S.e.find((q) => q.t === 'T' && /^d=/.test(q.s) && Math.abs(q.p[0][0] - e.p[0][0]) < 1e-6 && Math.abs(e.p[0][1] - q.p[0][1] - 0.22) < 1e-6), [p, q, r] = st(e.s); e.s = p; if (alt) { if (q) alt.s = q; else S.e.splice(S.e.indexOf(alt), 1); } if (r) S.T(r, e.p[0][0], e.p[0][1] - 0.44, 0.12); }
    const dx = 6 - X[0], dy = 6 - Y[0]; for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) { const w = X[i + 1] - X[i] - bw, h = Y[j + 1] - Y[j] - bw, x0 = X[i] + bw / 2 + dx, y0 = Y[j] + bw / 2 + dy, A = w * h - (cx - bw) * (cy - bw); let n = 0; for (let v = 0.4; v + 0.12 < h - 0.05; v += 0.52) { n++; for (const s of [0, 0.12]) S.L(x0, y0 + v + s, x0 + w, y0 + v + s, 'DIS'); } alan += A; beton += A * 0.07 + n * 0.12 * 0.25 * w; } }
  g['beton.doseme'] = beton; g['kalip.doseme'] = alan; return { doluBeton: alan * 0.32 };
}
