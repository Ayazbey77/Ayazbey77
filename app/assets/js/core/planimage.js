/**
 * AYAZ STUDIO – İmar durumu paftasından (görüntü) parsel geometrisi çıkarma
 *
 * Belediyelerin imar durumu belgelerinde parsel çoğu zaman yalnızca plan paftası görüntüsü olarak bulunur
 * (Netcad vb. çıktısı, koordinat tablosu yok). Kullanıcı paftada parselin içine dokunur; bu modül:
 *  1. Görüntüyü siyah/beyaz çizgi maskesine çevirir, yazıları (parsel/ada numaraları, lejant harfleri) ayıklar,
 *  2. Dokunulan noktadan çizgilerle sınırlı bölgeyi bulur,
 *  3. Parseli bölen lejant/etiket dairelerini ("YMA", "7.00" gibi) daire yayı olarak tanıyıp yok sayar,
 *  4. Sınırı poligona çevirir (metre), köşeleri sadeleştirir,
 *  5. Her kenarın dışına bakarak yola (açık alana) bakan kenarları ön cephe olarak işaretler.
 * Tamamen deterministiktir; harici servis kullanılmaz. Sonuç kullanıcıya gösterilip teyit ettirilir.
 */

/** RGBA → gri ton */
export function toGray(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  return g;
}

/** Otsu eşik değeri */
function otsu(gray) {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const n = gray.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; }
  }
  return Math.min(200, Math.max(90, thr));
}

/** Bağlı bileşen etiketleme (yığın tabanlı). conn: 4 | 8. Dönüş: { labels:Int32Array, comps:[{n,x0,y0,x1,y1,border}] } */
function label(mask, w, h, want, conn = 4) {
  const labels = new Int32Array(w * h).fill(-1);
  const comps = [];
  const stack = new Int32Array(w * h);
  const nb4 = [1, -1, w, -w], nb8 = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
  const nb = conn === 8 ? nb8 : nb4;
  for (let s = 0; s < mask.length; s++) {
    if (mask[s] !== want || labels[s] !== -1) continue;
    const id = comps.length;
    const c = { n: 0, x0: w, y0: h, x1: 0, y1: 0, border: false };
    let sp = 0; stack[sp++] = s; labels[s] = id;
    while (sp) {
      const p = stack[--sp];
      const x = p % w, y = (p / w) | 0;
      c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c.border = true;
      for (const d of nb) {
        const q = p + d;
        if (q < 0 || q >= mask.length) continue;
        const qx = q % w;
        if (Math.abs(qx - x) > 1) continue;
        if (mask[q] === want && labels[q] === -1) { labels[q] = id; stack[sp++] = q; }
      }
    }
    comps.push(c);
  }
  return { labels, comps };
}

/** Kare çekirdekle ayrılabilir genişletme (dark=1) */
function dilate(mask, w, h, r) {
  if (r <= 0) return mask;
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    for (let x = 0; x < w; x++) { if (mask[y * w + x]) last = x; if (x - last <= r) tmp[y * w + x] = 1; }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) { if (mask[y * w + x]) last = x; if (last - x <= r) tmp[y * w + x] = 1; }
  }
  for (let x = 0; x < w; x++) {
    let last = -1e9;
    for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= r) out[y * w + x] = 1; }
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= r) out[y * w + x] = 1; }
  }
  return out;
}
function erode(mask, w, h, r) {
  const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const d = dilate(inv, w, h, r); for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1;
  return d;
}

/** Nokta kümesine çember uydurma (Kasa yöntemi); dönüş { cx, cy, r, rms } */
function fitCircle(pts) {
  let sx = 0, sy = 0; for (const [x, y] of pts) { sx += x; sy += y; }
  const mx = sx / pts.length, my = sy / pts.length;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const [x, y] of pts) {
    const u = x - mx, v = y - my;
    suu += u * u; svv += v * v; suv += u * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-9) return null;
  const a = 0.5 * (suuu + suvv), b = 0.5 * (svvv + svuu);
  const uc = (a * svv - b * suv) / det, vc = (b * suu - a * suv) / det;
  const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / pts.length);
  let e = 0; for (const [x, y] of pts) { const d = Math.hypot(x - mx - uc, y - my - vc) - r; e += d * d; }
  return { cx: mx + uc, cy: my + vc, r, rms: Math.sqrt(e / pts.length) };
}

/** Doğru uydurma kalınlığı (PCA küçük özdeğer kök) */
function lineThickness(pts) {
  let sx = 0, sy = 0; for (const [x, y] of pts) { sx += x; sy += y; }
  const mx = sx / pts.length, my = sy / pts.length;
  let a = 0, b = 0, c = 0; for (const [x, y] of pts) { const u = x - mx, v = y - my; a += u * u; b += u * v; c += v * v; }
  a /= pts.length; b /= pts.length; c /= pts.length;
  const tr = a + c, det = a * c - b * b, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  return { thick: Math.sqrt(Math.max(0, tr / 2 - disc)), len: Math.sqrt(12 * (tr / 2 + disc)) };
}

/** Maskenin dış sınırını izler (Moore komşuluğu). Dönüş: [[x,y], ...] */
function traceBoundary(mask, w, h) {
  let start = -1;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { start = i; break; }
  if (start < 0) return [];
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  let x = start % w, y = (start / w) | 0;
  const sx = x, sy = y; const out = [[x, y]];
  let dir = 6; // yukarıdan geldi kabulü
  for (let it = 0; it < w * h * 2; it++) {
    let found = false;
    for (let k = 0; k < 8; k++) {
      const d = (dir + 6 + k) % 8; // sola dönerek ara
      const nx = x + dirs[d][0], ny = y + dirs[d][1];
      if (at(nx, ny)) { x = nx; y = ny; dir = d; found = true; break; }
    }
    if (!found) break;
    if (x === sx && y === sy) break;
    out.push([x, y]);
  }
  return out;
}

/** Douglas–Peucker (kapalı halka) */
function simplifyRing(pts, eps) {
  if (pts.length < 4) return pts;
  // En uzak iki noktadan böl
  let i0 = 0, i1 = 0, best = -1;
  for (let i = 0; i < pts.length; i += Math.max(1, (pts.length / 200) | 0)) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > best) { best = d; i1 = i; }
  }
  const dp = (arr) => {
    if (arr.length < 3) return arr;
    const [a, b] = [arr[0], arr[arr.length - 1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let dm = -1, im = 0;
    for (let i = 1; i < arr.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - arr[i][1]) - (a[0] - arr[i][0]) * (b[1] - a[1])) / L;
      if (d > dm) { dm = d; im = i; }
    }
    if (dm <= eps) return [a, b];
    const l = dp(arr.slice(0, im + 1)), r = dp(arr.slice(im));
    return l.slice(0, -1).concat(r);
  };
  const A = dp(pts.slice(i0, i1 + 1));
  const B = dp(pts.slice(i1).concat([pts[0]]));
  return A.slice(0, -1).concat(B.slice(0, -1));
}

/** Neredeyse doğrusal köşeleri ve çok kısa kenarları kaldırır */
function cleanRing(pts, minLen, maxDevDeg = 10) {
  let r = pts.slice();
  for (let pass = 0; pass < 4; pass++) {
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[(i - 1 + r.length) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2);
      const ang = Math.abs(Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1])) * 180 / Math.PI;
      if (ang < maxDevDeg || (Math.min(l1, l2) < minLen && ang < 35)) continue;
      out.push(b);
    }
    if (out.length === r.length || out.length < 3) { r = out.length >= 3 ? out : r; break; }
    r = out;
  }
  return r;
}

/** Kısa kenarı (pah) komşu kenarların kesişimine indirger */
function collapseShortEdges(ring, minLen) {
  let r = ring.slice();
  for (let pass = 0; pass < 6 && r.length > 3; pass++) {
    let idx = -1, best = minLen;
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < best) { best = L; idx = i; } }
    if (idx < 0) break;
    const n = r.length;
    const p0 = r[(idx - 1 + n) % n], a = r[idx], b = r[(idx + 1) % n], p3 = r[(idx + 2) % n];
    const d1 = [a[0] - p0[0], a[1] - p0[1]], d2 = [p3[0] - b[0], p3[1] - b[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    let q;
    if (Math.abs(den) > 1e-6) {
      const t = ((b[0] - p0[0]) * d2[1] - (b[1] - p0[1]) * d2[0]) / den;
      q = [p0[0] + d1[0] * t, p0[1] + d1[1] * t];
      if (Math.hypot(q[0] - a[0], q[1] - a[1]) > minLen * 2) q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    } else q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const out = [];
    for (let i = 0; i < n; i++) { if (i === idx) out.push(q); else if (i === (idx + 1) % n) continue; else out.push(r[i]); }
    r = out;
  }
  return r;
}

const ringArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

/**
 * Pafta görüntüsünden parsel çıkarır.
 * img: { gray: Uint8Array, w, h }
 * seeds: [{x, y}] – parselin içine dokunulan nokta(lar) (piksel). Birden fazla nokta bölgeleri birleştirir.
 * opts.pxPerM: 1 metrenin piksel karşılığı (ölçekten). Bilinmiyorsa yaklaşık bir değer verilip sonra ölçeklenir.
 * Dönüş: { ok, ring:[[x,y] px], frontEdges:[i], areaPx, merged, reason, window }
 */
export function extractParcel(img, seeds, opts = {}) {
  const ppm = opts.pxPerM || 10;
  const list = Array.isArray(seeds) ? seeds : [seeds];
  let half = Math.round((opts.windowM || 70) * ppm);
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = tryWindow(img, list, ppm, half, opts);
    if (r.ok || r.reason !== 'pencere') return r;
    half = Math.round(half * 1.8);
  }
  return { ok: false, reason: 'acik', message: 'Dokunulan bölge kapalı bir parsel değil (yol veya açık alan olabilir). Parselin içine, numarasının yanına dokunun.' };
}

function tryWindow(img, seeds, ppm, half, opts) {
  const cx = seeds.reduce((a, s) => a + s.x, 0) / seeds.length, cy = seeds.reduce((a, s) => a + s.y, 0) / seeds.length;
  const x0 = Math.max(0, Math.round(cx - half)), y0 = Math.max(0, Math.round(cy - half));
  const x1 = Math.min(img.w, Math.round(cx + half)), y1 = Math.min(img.h, Math.round(cy + half));
  const w = x1 - x0, h = y1 - y0;
  // 1) Çizgi maskesi
  const sub = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) sub.set(img.gray.subarray((y0 + y) * img.w + x0, (y0 + y) * img.w + x1), y * w);
  // Temiz (vektörden basılmış) paftada ince kadastro çizgileri açık gri olur → yüksek eşik
  let white = 0; for (let i = 0; i < sub.length; i += 7) if (sub[i] >= 248) white++;
  const clean = white / Math.ceil(sub.length / 7) > 0.6;
  const thr = opts.threshold || (clean ? 225 : Math.min(215, otsu(sub) + 25));
  let dark = new Uint8Array(w * h);
  for (let i = 0; i < sub.length; i++) dark[i] = sub[i] < thr ? 1 : 0;
  // 2) Kalın çizgiler (imar/plan çizgileri, lejant harfleri) – kalın çekirdekler
  const tk = Math.max(2, Math.round(ppm * 0.17));
  const core = dilate(erode(dark, w, h, tk), w, h, tk);
  // 3) Yazıları ayıkla: küçük, seyrek koyu bileşenler (rakam, harf)
  const dl = label(dark, w, h, 1, 8);
  const textMax = (opts.textMaxM || 5.5) * ppm;
  const erase = new Uint8Array(dl.comps.length);
  const texts = []; // silinen yazılar (parsel numarası tespiti için)
  dl.comps.forEach((c, i) => {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    const fill = c.n / (bw * bh);
    if (Math.max(bw, bh) < textMax && fill < 0.75 && c.n < textMax * textMax * 0.5) { erase[i] = 1; if (c.n > 12) texts.push({ x: (c.x0 + c.x1) >> 1, y: (c.y0 + c.y1) >> 1, hM: bh / ppm }); }
    if (c.n <= 3) erase[i] = 1; // gürültü
  });
  for (let i = 0; i < dark.length; i++) if (dark[i] && erase[dl.labels[i]]) dark[i] = 0;
  const cr = Math.max(1, Math.round(ppm * (opts.closeM || 0.15)));
  dark = erode(dilate(dark, w, h, cr), w, h, cr);
  // 4) İki maske: (a) tüm çizgiler + kesikli kalın çizgi boşlukları kapalı → yapılaşma (imar) alanı
  //               (b) yalnız ince çizgiler → kadastro parseli (kalın plan çizgileri ve lejant harfleri çıkarılır)
  const gapR = Math.round(ppm * (opts.dashGapM || 1.1));
  const bridged = erode(dilate(core, w, h, gapR), w, h, gapR);
  const full = new Uint8Array(w * h); for (let i = 0; i < full.length; i++) full[i] = dark[i] || bridged[i] ? 1 : 0;
  const coreWide = dilate(core, w, h, Math.max(1, Math.round(tk * 0.6)));
  const thin = new Uint8Array(w * h); for (let i = 0; i < thin.length; i++) thin[i] = dark[i] && !coreWide[i] ? 1 : 0;
  bridgeThinAcross(thin, coreWide, w, h, ppm);
  const thinC = erode(dilate(thin, w, h, cr + 1), w, h, cr + 1);
  const env = { w, h, x0, y0, ppm, opts, texts };
  if (opts.debug) opts.debug({ dark: full, thin: thinC, w, h, x0, y0 });
  let K = analyzeMask(thinC, seeds, { ...env, noMerge: true });
  // Etiket daireleri (içleri beyaz dolgulu, altındaki çizgileri gizler): daireyi sil, çizgileri içinden devam ettir
  if (K.ok && K.circles && K.circles.length) {
    const disk = new Uint8Array(w * h);
    for (const c of K.circles) {
      const r = c.r + 3;
      for (let y = Math.max(0, Math.floor(c.cy - r)); y <= Math.min(h - 1, Math.ceil(c.cy + r)); y++)
        for (let x = Math.max(0, Math.floor(c.cx - r)); x <= Math.min(w - 1, Math.ceil(c.cx + r)); x++)
          if ((x - c.cx) ** 2 + (y - c.cy) ** 2 <= r * r) disk[y * w + x] = 1;
    }
    const thin2 = new Uint8Array(w * h);
    const band = new Uint8Array(w * h);
    for (let i = 0; i < thin2.length; i++) { thin2[i] = thin[i] && !disk[i] ? 1 : 0; band[i] = disk[i] || coreWide[i] ? 1 : 0; }
    bridgeThinAcross(thin2, band, w, h, ppm, true);
    const thin2C = erode(dilate(thin2, w, h, cr + 1), w, h, cr + 1);
    const K2 = analyzeMask(thin2C, seeds, env);
    if (K2.ok) K = K2;
    if (opts.debug) opts.debug({ dark: full, thin: thin2C, w, h, x0, y0 });
  } else if (K.ok === false || !K.circles) { /* aşağıda yapılaşma maskesi ile denenir */ }
  if (K.ok && K.circles && K.circles.length && K.merged === 0 && env.noMergeUsed) { /* yok */ }
  const I = analyzeMask(full, seeds, env);
  if (!K.ok && !I.ok) return I.reason === 'pencere' || K.reason === 'pencere' ? { ok: false, reason: 'pencere' } : I;
  // Kadastro bölgesi yola/komşulara taştıysa (çok büyük, çok köşeli) yapılaşma çizgileriyle bulunan bölge kullanılır
  const kSane = K.ok && K.areaM2 <= (opts.maxParcelM2 || 5000) && K.ring.length <= 14 && (!I.ok || K.areaM2 <= I.areaM2 * 4.5);
  const base = kSane && (!I.ok || K.areaM2 >= I.areaM2 * 0.95) ? K : I;
  // Yola bakan kenarlar tüm çizgilerin (kalın imar/ada sınırları dahil) bulunduğu maskeden belirlenir:
  // ada sınırının ötesi yoldur; ada içi şeritler ve komşu parseller yol sayılmaz.
  const FL = label(full, w, h, 0, 4);
  const ppm2 = ppm * ppm;
  const wM = (c) => c.n / Math.hypot(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1) / ppm;
  const roadLikeF = (c) => c.border || c.n / ppm2 > (opts.roadAreaM2 || 1500);
  const parcelLikeF = (c) => !roadLikeF(c) && c.n / ppm2 >= 20 && wM(c) >= 2.5;
  const refront = (R) => {
    if (!R || !R.ok) return R;
    const loc = R.ring.map(([x, y]) => [x - x0, y - y0]);
    const own = new Set();
    for (const [sx, sy] of seeds.map((q) => [Math.round(q.x - x0), Math.round(q.y - y0)])) { const id = FL.labels[sy * w + sx]; if (id >= 0) own.add(id); }
    const f = edgesFacing(loc, own, FL.labels, FL.comps, w, h, ppm, roadLikeF, parcelLikeF, { ...opts, minRoadWidthM: opts.minRoadWidthM || 1.5 }, loc);
    return { ...R, frontEdges: f.front, edgeInfo: f.info };
  };
  const useK = base === K;
  const K2r = K.ok ? refront(K) : K;
  const I2 = I.ok ? refront(I) : I;
  const out = { ...(useK ? K2r : I2), source: useK ? 'kadastro' : 'imar', threshold: thr, window: { x0, y0, x1, y1 } };
  if (!K.ok) out.kadastroFail = K.message; else if (!useK) out.kadastroFail = 'küçük: ' + K.areaM2.toFixed(1);
  if (useK && I2.ok && Math.abs(I2.areaM2 - K.areaM2) > K.areaM2 * 0.03) out.imar = { ring: I2.ring, frontEdges: I2.frontEdges, areaM2: I2.areaM2 };
  return out;
}

/**
 * Kalın plan çizgisi çıkarılınca, onu kesen ince kadastro çizgileri kopar. Her kopuk ucu kendi doğrultusunda
 * kalın bandın içinden geçirerek yeniden bağlar (çizgi karşıda devam ediyorsa birleşir).
 */
function bridgeThinAcross(thin, band, w, h, ppm, long = false) {
  const rad = Math.max(6, Math.round(ppm * 1.2));
  const maxSteps = Math.round(ppm * (long ? 30 : 4));
  const bridges = [];
  const done = new Uint8Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y * w + x;
    if (!thin[p] || done[p]) continue;
    if (!(band[p + 1] || band[p - 1] || band[p + w] || band[p - w])) continue;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) done[p + dy * w + dx] = 1;
    const pts = [];
    for (let dy = -rad; dy <= rad; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -rad; dx <= rad; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; if (thin[yy * w + xx] && !band[yy * w + xx] && dx * dx + dy * dy <= rad * rad) pts.push([xx, yy]); }
    }
    if (pts.length < rad * 0.6) continue;
    const lt = lineThickness(pts);
    if (lt.thick > 2.2) continue; // birden çok çizgi / köşe: belirsiz
    let mx = 0, my = 0; for (const [a, b] of pts) { mx += a; my += b; } mx /= pts.length; my /= pts.length;
    let a = 0, b = 0, c = 0; for (const [u0, v0] of pts) { const u = u0 - mx, v = v0 - my; a += u * u; b += u * v; c += v * v; }
    const ang = 0.5 * Math.atan2(2 * b, a - c);
    let ux = Math.cos(ang), uy = Math.sin(ang);
    if ((x - mx) * ux + (y - my) * uy < 0) { ux = -ux; uy = -uy; } // çizgi merkezinden bandın içine doğru
    let ex = x, ey = y, ok = false;
    for (let k = 1; k <= maxSteps; k++) {
      const qx = Math.round(x + ux * k), qy = Math.round(y + uy * k);
      if (qx < 0 || qy < 0 || qx >= w || qy >= h) break;
      ex = qx; ey = qy;
      if (!band[qy * w + qx]) { ok = k > 2 || thin[qy * w + qx]; break; }
    }
    if (ok) bridges.push({ x, y, ex, ey, ux, uy, used: false });
  }
  const seg = (x0, y0, x1, y1, t) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= n; i++) {
      const X = Math.round(x0 + ((x1 - x0) * i) / n), Y = Math.round(y0 + ((y1 - y0) * i) / n);
      for (let d = -t; d <= t; d++) for (let e = -t; e <= t; e++) { const xx = X + d, yy = Y + e; if (xx >= 0 && yy >= 0 && xx < w && yy < h) thin[yy * w + xx] = 1; }
    }
  };
  // Karşılıklı iki kopuk uç: doğrudan birleştir (açı hatası birikmesin)
  for (const A of bridges) {
    if (A.used) continue;
    const L = Math.hypot(A.ex - A.x, A.ey - A.y);
    let best = null, bd = Math.max(8, L * 0.18);
    for (const B of bridges) {
      if (B === A || B.used || A.ux * B.ux + A.uy * B.uy > -0.9) continue;
      const d = Math.hypot(B.x - A.ex, B.y - A.ey);
      if (d < bd) { bd = d; best = B; }
    }
    if (best) { seg(A.x, A.y, best.x, best.y, 1); A.used = best.used = true; }
  }
  for (const A of bridges) if (!A.used) seg(A.x, A.y, A.ex, A.ey, 0);
}

/** Bir çizgi maskesinde tohum bölgesini bulur, lejant yaylarını birleştirir, halka ve ön kenarları üretir */
function analyzeMask(dark, seeds, env) {
  const { w, h, x0, y0, ppm, opts } = env;
  const { labels, comps } = label(dark, w, h, 0, 4);
  const seedIds = new Set();
  for (const s of seeds) {
    const sx = Math.round(s.x - x0), sy = Math.round(s.y - y0);
    let id = labels[sy * w + sx];
    for (let rr = 1; id < 0 && rr < ppm * 1.5; rr++) {
      for (const [dx, dy] of [[rr, 0], [-rr, 0], [0, rr], [0, -rr]]) { const q = (sy + dy) * w + sx + dx; if (q >= 0 && q < labels.length && labels[q] >= 0) { id = labels[q]; break; } }
    }
    if (id >= 0) seedIds.add(id);
  }
  if (!seedIds.size) return { ok: false, reason: 'cizgi', message: 'Dokunulan nokta bir çizginin üzerinde. Parselin içine dokunun.' };
  const ppm2 = ppm * ppm;
  for (const id of seedIds) {
    const c = comps[id];
    if (c.border) return { ok: false, reason: (c.n / ppm2) > 4000 ? 'acik' : 'pencere', message: 'Dokunulan bölge kapalı bir parsel değil (yol veya açık alan olabilir). Parselin içine, numarasının yanına dokunun.' };
    if (c.n / ppm2 > (opts.maxAreaM2 || 20000)) return { ok: false, reason: 'acik', message: 'Bölge çok büyük; parsel değil.' };
  }
  const sel = new Set(seedIds);
  const R = Math.max(3, Math.round(ppm * 0.45));
  const sepOf = (A) => {
    const sep = new Map();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x; if (!dark[p]) continue;
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        let a = -1, b = -1;
        for (let k = 1; k <= R; k++) { const xx = x + dx * k, yy = y + dy * k; if (xx >= w || yy < 0 || yy >= h) break; const q = yy * w + xx; if (labels[q] >= 0) { a = labels[q]; break; } }
        for (let k = 1; k <= R; k++) { const xx = x - dx * k, yy = y - dy * k; if (xx < 0 || yy < 0 || yy >= h) break; const q = yy * w + xx; if (labels[q] >= 0) { b = labels[q]; break; } }
        if (a < 0 || b < 0 || a === b) continue;
        const inA = A.has(a), inB = A.has(b);
        if (inA === inB) continue;
        const other = inA ? b : a;
        let arr = sep.get(other); if (!arr) sep.set(other, arr = []);
        arr.push([x, y]);
        break;
      }
    }
    return sep;
  };
  // Lejant/etiket dairelerinin yaylarıyla ayrılan parçaları birleştir
  let merged = 0; const circles = [];
  for (let iter = 0; iter < 6; iter++) {
    const sep = sepOf(sel);
    let changed = false;
    for (const [other, pts] of sep) {
      const c = comps[other];
      if (c.border || pts.length < ppm * 0.8) continue;
      const lt = lineThickness(pts);
      if (lt.thick < Math.max(1.6, 0.035 * lt.len)) continue; // düz çizgi: gerçek sınır
      const fc = fitCircle(pts);
      if (!fc) continue;
      const rM = fc.r / ppm;
      if (fc.rms < Math.max(1.8, fc.r * 0.06) && rM > 1.2 && rM < 14) {
        if (env.noMerge) { circles.push(fc); continue; }
        sel.add(other); merged++; changed = true; circles.push(fc);
      }
    }
    if (!changed) break;
  }
  const rg = ringFrom(sel, labels, w, h, R, ppm);
  if (!rg) return { ok: false, reason: 'kucuk', message: 'Parsel sınırı bulunamadı.' };
  const ring = rg.ring;
  const areaPx = Math.abs(ringArea(ring));
  const widthM = (c) => c.n / Math.hypot(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1) / ppm;
  const roadLike = (c) => c.border || c.n / ppm2 > (opts.roadAreaM2 || 1500);
  const parcelLike = (c) => !roadLike(c) && c.n / ppm2 >= 20 && widthM(c) >= 2.5;
  const fk = edgesFacing(ring, sel, labels, comps, w, h, ppm, roadLike, parcelLike, opts);
  return { ok: true, ring: ring.map(([x, y]) => [x + x0, y + y0]), frontEdges: fk.front, edgeInfo: fk.info, areaPx, areaM2: areaPx / ppm2, merged, circles };
}

/** Bölge kümesinden sadeleştirilmiş sınır halkası (pencere koordinatı) */
function ringFrom(sel, labels, w, h, R, ppm) {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) if (labels[i] >= 0 && sel.has(labels[i])) m[i] = 1;
  // Ayırıcı yay çizgilerini de içine al
  const mm = erode(dilate(m, w, h, R + 1), w, h, R + 1);
  const outside = label(mm, w, h, 0, 4);
  const fill = new Uint8Array(w * h);
  for (let i = 0; i < fill.length; i++) fill[i] = mm[i] || !outside.comps[outside.labels[i]].border ? 1 : 0;
  // Çizgi kalınlığının yarısı kadar dışa genişlet (sınır çizginin ortasından geçer)
  const lineHalf = Math.max(1, Math.round(ppm * 0.08));
  const finalMask = dilate(fill, w, h, lineHalf);
  const raw = traceBoundary(finalMask, w, h);
  if (raw.length < 8) return null;
  let ring = simplifyRing(raw, Math.max(1.5, ppm * 0.22));
  ring = cleanRing(ring, ppm * 0.6, 8);
  ring = collapseShortEdges(ring, ppm * 1.0);
  if (ring.length < 3) return null;
  if (ringArea(ring) < 0) ring.reverse(); // görüntü koordinatında (y aşağı) pozitif alan
  return { ring };
}

/** Yola bakan kenarlar: kenarın dışına doğru ilerle; önce açık/büyük alana (yol) mı, başka parsele mi ulaşılıyor? */
function pointInRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function edgesFacing(ring, sel, labels, comps, w, h, ppm, roadLike, parcelLike, opts, ownRing = null) {
  const front = [], info = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // y-aşağı sistemde pozitif alanlı halkada dış normal: (dy, -dx)
    const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
    let road = 0, parcel = 0;
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
      let verdict = null;
      let roadId = -1, roadFrom = 0;
      const minRoadW = opts.minRoadWidthM || 4.5;
      for (let d = 0.25; d <= (opts.lookM || 14) && !verdict; d += 0.25) {
        const qx = Math.round(px + nx * d * ppm), qy = Math.round(py + ny * d * ppm);
        if (qx < 0 || qy < 0 || qx >= w || qy >= h) { verdict = 'road'; break; }
        const id = labels[qy * w + qx];
        if (roadId >= 0) {
          // Yol bölgesi geniş olmalı: içine girdikten sonra en az minRoadW metre aynı bölgede kalınmalı
          if (id === roadId) { if (d - roadFrom >= minRoadW) verdict = 'road'; continue; }
          if (id < 0) continue; // çizgi/şerit üzerinde
          roadId = -1; // dar şerit (yol değil) – sonraki bölgeye bak
        }
        if (id < 0 || sel.has(id)) continue;
        if (ownRing && pointInRing(qx, qy, ownRing)) continue;
        const c = comps[id];
        if (roadLike(c)) { roadId = id; roadFrom = d; }
        else if (parcelLike(c)) verdict = 'parcel';
      }
      if (!verdict && roadId >= 0) verdict = 'road';
      if (verdict === 'road') road++; else if (verdict === 'parcel') parcel++;
    }
    info.push({ road, parcel, lenM: L / ppm });
    if (road >= 3) front.push(i);
  }
  return { front, info };
}

/** Piksel halkasını metre koordinatına (y yukarı) çevirir; ön kenar indisleri korunur */
export function ringToMeters(ring, pxPerM) {
  const ox = ring[0][0], oy = ring[0][1];
  // Görüntüde y aşağı; metre sisteminde y yukarı → aynalama yönü ters çevirir
  const pts = ring.map(([x, y]) => [Math.round(((x - ox) / pxPerM) * 1000) / 1000, Math.round((-(y - oy) / pxPerM) * 1000) / 1000]);
  return pts;
}

/** Ölçek paydası (1/1000 → 1000) metinden */
export function detectScale(text) {
  const t = String(text || '').toUpperCase();
  const m = t.match(/(?:ÖLÇEK|OLCEK)\s*[:=]?\s*1\s*[\/:]\s*(\d{3,5})/) || t.match(/(?<![\d.,])1\s*[\/:]\s*(500|1000|2000|2500|5000)(?![\d])/);
  if (m) return Number(m[1]);
  // Üst üste yazılmış "1" / "1000"
  const lines = t.split('\n');
  for (let i = 0; i < lines.length - 1; i++) if (/(?:^|\s)1\s*$/.test(lines[i]) && /(?:^|\s)(500|1000|2000|5000)\s*$/.test(lines[i + 1])) return Number(lines[i + 1].trim().split(/\s+/).pop());
  return null;
}
