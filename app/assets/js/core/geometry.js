/**
 * AYAZ STUDIO – Geometri motoru
 * Tüm koordinatlar metre tabanlı yerel düzlem koordinatlarıdır: [x, y]
 * x = doğu (sağa), y = kuzey (yukarı). Poligonlar kapalı kabul edilir (son nokta = ilk nokta TEKRARLANMAZ).
 * Saf fonksiyonlar – DOM'a bağımlılık yoktur; tarayıcıda ve Node.js testlerinde aynen çalışır.
 */
import polygonClipping from '../../vendor/polygon-clipping/polygon-clipping.esm.js';

export const EPS = 1e-9;
export const LEN_EPS = 1e-6;

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = (a) => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = (a) => { const l = len(a); return l < EPS ? [0, 0] : [a[0] / l, a[1] / l]; };
export const leftNormal = (d) => [-d[1], d[0]];
export const toRad = (d) => (d * Math.PI) / 180;
export const toDeg = (r) => (r * 180) / Math.PI;
export const round = (v, n = 2) => { const f = 10 ** n; return Math.round(v * f) / f; };

/** Shoelace – işaretli alan (saat yönü tersi pozitif). */
export function signedArea(pts) {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
export const area = (pts) => Math.abs(signedArea(pts));
export const isCCW = (pts) => signedArea(pts) > 0;
export function ensureCCW(pts) { return isCCW(pts) ? pts.map((p) => [p[0], p[1]]) : pts.slice().reverse().map((p) => [p[0], p[1]]); }

export function perimeter(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += dist(pts[i], pts[(i + 1) % pts.length]);
  return s;
}

export function centroid(pts) {
  const A = signedArea(pts);
  if (Math.abs(A) < EPS) {
    const n = pts.length; return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
  }
  let cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const f = a[0] * b[1] - b[0] * a[1];
    cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f;
  }
  return [cx / (6 * A), cy / (6 * A)];
}

export function bbox(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** Kenar listesi: edge i = pts[i] → pts[i+1] */
export function edges(pts) {
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const d = sub(b, a);
    return { i, a, b, length: len(d), dir: norm(d), mid: mul(add(a, b), 0.5) };
  });
}

/** Her köşedeki iç açı (derece). Köşe i, kenar i-1 ile kenar i arasındadır. */
export function interiorAngles(pts) {
  const P = ensureCCW(pts);
  const flipped = !isCCW(pts);
  const n = P.length;
  const res = P.map((v, i) => {
    const prev = P[(i - 1 + n) % n], next = P[(i + 1) % n];
    const e1 = sub(v, prev), e2 = sub(next, v);
    const turn = Math.atan2(cross(e1, e2), dot(e1, e2)); // sola dönüş pozitif
    return 180 - toDeg(turn);
  });
  // Orijinal sıraya geri eşle
  return flipped ? res.slice().reverse() : res;
}

export function isConvex(pts) {
  return interiorAngles(pts).every((a) => a <= 180 + 1e-7);
}

/** Doğru parçası kesişimi (uç noktalarda temas dahil) */
export function segmentsIntersect(p1, p2, p3, p4, includeTouch = true) {
  const d1 = cross(sub(p4, p3), sub(p1, p3));
  const d2 = cross(sub(p4, p3), sub(p2, p3));
  const d3 = cross(sub(p2, p1), sub(p3, p1));
  const d4 = cross(sub(p2, p1), sub(p4, p1));
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
  if (!includeTouch) return false;
  const onSeg = (p, q, r) => Math.min(p[0], r[0]) - EPS <= q[0] && q[0] <= Math.max(p[0], r[0]) + EPS && Math.min(p[1], r[1]) - EPS <= q[1] && q[1] <= Math.max(p[1], r[1]) + EPS;
  if (Math.abs(d1) <= EPS && onSeg(p3, p1, p4)) return true;
  if (Math.abs(d2) <= EPS && onSeg(p3, p2, p4)) return true;
  if (Math.abs(d3) <= EPS && onSeg(p1, p3, p2)) return true;
  if (Math.abs(d4) <= EPS && onSeg(p1, p4, p2)) return true;
  return false;
}

/** İki doğru parçasının kesişim noktası (uç dahil) – yoksa null */
export function segmentIntersectionPoint(p1, p2, p3, p4) {
  const r = sub(p2, p1), s = sub(p4, p3);
  const den = cross(r, s);
  if (Math.abs(den) < EPS) return null;
  const t = cross(sub(p3, p1), s) / den;
  const u = cross(sub(p3, p1), r) / den;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { point: add(p1, mul(r, t)), t, u };
}

/** Sonsuz doğru kesişimi: p + t·d ve q + u·e */
export function lineIntersection(p, d, q, e) {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-12) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, mul(d, t));
}

/** Basit (kendini kesmeyen) poligon kontrolü + nedenleri */
export function validatePolygon(pts) {
  const issues = [];
  if (!Array.isArray(pts) || pts.length < 3) { issues.push('En az 3 köşe noktası gereklidir.'); return { valid: false, issues }; }
  for (const p of pts) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) { issues.push('Geçersiz koordinat değeri bulundu.'); return { valid: false, issues }; }
  }
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    if (dist(pts[i], pts[(i + 1) % n]) < 0.01) issues.push(`K${i + 1} ve K${((i + 1) % n) + 1} noktaları çakışıyor (kenar uzunluğu ≈ 0).`);
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsIntersect(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) {
        issues.push(`Kenar ${i + 1} ile kenar ${j + 1} kesişiyor – parsel sınırları çakışıyor.`);
      }
    }
  }
  if (area(pts) < 1) issues.push('Parsel alanı 1 m²\'den küçük – geometri geçersiz.');
  return { valid: issues.length === 0, issues };
}

export function pointInPolygon(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function distPointSegment(p, a, b) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < EPS) return dist(p, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return dist(p, add(a, mul(ab, t)));
}

/** Doğrusal (180°) ara köşeleri kaldırır */
export function removeCollinear(pts, angTolDeg = 0.05) {
  let P = pts.slice();
  let changed = true;
  while (changed && P.length > 3) {
    changed = false;
    for (let i = 0; i < P.length; i++) {
      const prev = P[(i - 1 + P.length) % P.length], v = P[i], next = P[(i + 1) % P.length];
      const e1 = sub(v, prev), e2 = sub(next, v);
      const ang = Math.abs(toDeg(Math.atan2(cross(e1, e2), dot(e1, e2))));
      if (ang < angTolDeg || len(e1) < LEN_EPS) { P.splice(i, 1); changed = true; break; }
    }
  }
  return P;
}

/** Parsel biçimini tanımlar */
export function classifyShape(pts, angTol = 0.5, lenTolRatio = 0.01) {
  const P = removeCollinear(ensureCCW(pts));
  const n = P.length;
  const convex = isConvex(P);
  const angs = interiorAngles(P);
  const E = edges(P);
  const parallel = (a, b) => Math.abs(cross(a.dir, b.dir)) < Math.sin(toRad(angTol));
  if (n === 3) {
    const right = angs.some((a) => Math.abs(a - 90) < angTol);
    return { code: 'triangle', label: right ? 'Dik üçgen' : 'Üçgen', convex: true, vertexCount: n };
  }
  if (n === 4) {
    const allRight = angs.every((a) => Math.abs(a - 90) < angTol);
    if (allRight) {
      const sq = Math.abs(E[0].length - E[1].length) <= lenTolRatio * Math.max(E[0].length, E[1].length);
      return { code: sq ? 'square' : 'rectangle', label: sq ? 'Kare' : 'Dikdörtgen', convex: true, vertexCount: n };
    }
    const p02 = parallel(E[0], E[2]), p13 = parallel(E[1], E[3]);
    if (p02 && p13) return { code: 'parallelogram', label: 'Paralelkenar', convex: true, vertexCount: n };
    if (p02 || p13) return { code: 'trapezoid', label: 'Yamuk', convex, vertexCount: n };
    return { code: 'quadrilateral', label: convex ? 'Düzensiz dörtgen' : 'İçbükey dörtgen', convex, vertexCount: n };
  }
  return { code: convex ? 'convex-polygon' : 'concave-polygon', label: convex ? `Düzensiz çokgen (${n} köşe, dışbükey)` : `Düzensiz çokgen (${n} köşe, içbükey)`, convex, vertexCount: n };
}

export function rectangle(w, h, x = 0, y = 0) {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

export function rotatePts(pts, angRad, origin = [0, 0]) {
  const c = Math.cos(angRad), s = Math.sin(angRad);
  return pts.map((p) => {
    const x = p[0] - origin[0], y = p[1] - origin[1];
    return [origin[0] + x * c - y * s, origin[1] + x * s + y * c];
  });
}

export function translatePts(pts, dx, dy) { return pts.map((p) => [p[0] + dx, p[1] + dy]); }

/** Poligonu min köşesi orijine gelecek şekilde öteler */
export function normalizeToOrigin(pts) {
  const b = bbox(pts);
  return translatePts(pts, -b.minX, -b.minY);
}

/* ------------------------------------------------------------------ */
/*  Geometri oluşturma yöntemleri                                       */
/* ------------------------------------------------------------------ */

/**
 * Kenar uzunlukları + iç açılarla poligon (poligon ölçüm / traverse).
 * lengths[i]: kenar i (K(i) → K(i+1)) uzunluğu, angles[i]: K(i) köşesindeki iç açı (derece).
 * Kenarlar saat yönü tersine (CCW) dolaşılır. K1 orijinde, kenar 1 +x yönündedir.
 * Kapanma hatası hesaplanır; istenirse pusula (Bowditch) yöntemiyle dağıtılır.
 */
export function polygonFromTraverse(lengths, angles, { adjust = false } = {}) {
  const n = lengths.length;
  const issues = [];
  if (n < 3) return { points: null, issues: ['En az 3 kenar gereklidir.'] };
  if (lengths.some((l) => !(l > 0))) return { points: null, issues: ['Tüm kenar uzunlukları pozitif olmalıdır.'] };
  const knownAngles = angles.filter((a) => Number.isFinite(a));
  if (knownAngles.length < n - 1) {
    return { points: null, issues: [`${n} kenarlı poligon için en az ${n - 1} iç açı gereklidir (girilen: ${knownAngles.length}). Sadece kenar uzunluklarıyla geometri kesin olarak oluşturulamaz.`] };
  }
  // Açısal kapanma
  const expectedSum = (n - 2) * 180;
  let angs = angles.slice(0, n);
  let angularMisclosure = null;
  if (knownAngles.length === n) {
    angularMisclosure = angs.reduce((s, a) => s + a, 0) - expectedSum;
  }
  // Dolaşım: K1 → K2 yönü 0°. K(i)'de yön değişimi = 180 − iç açı (i ≥ 1)
  let heading = 0;
  const pts = [[0, 0]];
  const legs = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const a = angs[i];
      if (!Number.isFinite(a)) { return { points: null, issues: [`K${i + 1} köşesinin iç açısı eksik. (Yalnızca K1 açısı boş bırakılabilir.)`] }; }
      heading += 180 - a;
    }
    const d = [Math.cos(toRad(heading)) * lengths[i], Math.sin(toRad(heading)) * lengths[i]];
    legs.push(d);
    if (i < n - 1) pts.push(add(pts[pts.length - 1], d));
  }
  const end = add(pts[n - 1], legs[n - 1]);
  const closure = len(end);
  const perim = lengths.reduce((s, l) => s + l, 0);
  let points = pts;
  if (adjust && closure > 0) {
    // Pusula kuralı: düzeltme kümülatif uzunlukla orantılı
    let cum = 0;
    points = [[0, 0]];
    for (let i = 0; i < n - 1; i++) {
      cum += lengths[i];
      const corr = mul(end, -cum / perim);
      points.push(add(pts[i + 1], corr));
    }
  }
  if (!isCCW(points)) issues.push('Girilen açılar saat yönünde dolaşıma karşılık geliyor; poligon yön olarak tersine çevrildi.');
  return {
    points: ensureCCW(points),
    closureError: closure,
    closureRatio: perim > 0 ? closure / perim : 0,
    angularMisclosure,
    adjusted: adjust && closure > 0,
    issues,
  };
}

/** Üç kenardan üçgen (KKK). a = K1K2, b = K2K3, c = K3K1 */
export function triangleFromSides(a, b, c) {
  if (!(a > 0 && b > 0 && c > 0)) return { points: null, issues: ['Kenarlar pozitif olmalıdır.'] };
  if (a + b <= c + 1e-9 || a + c <= b + 1e-9 || b + c <= a + 1e-9) return { points: null, issues: ['Üçgen eşitsizliği sağlanmıyor – bu ölçülerle üçgen oluşturulamaz.'] };
  // K1 (0,0), K2 (a,0); K3: |K2K3| = b, |K3K1| = c
  const x = (a * a + c * c - b * b) / (2 * a);
  const y = Math.sqrt(Math.max(0, c * c - x * x));
  return { points: [[0, 0], [a, 0], [x, y]], issues: [] };
}

/** Dört kenar + K1–K3 köşegeni ile dörtgen */
export function quadFromSidesAndDiagonal(a, b, c, d, diag13) {
  // Üçgen 1: K1,K2,K3 kenarları a, b, diag ; Üçgen 2: K1,K3,K4 kenarları diag, c, d
  const t1 = triangleFromSides(a, b, diag13);
  if (!t1.points) return { points: null, issues: ['K1-K2-K3 üçgeni: ' + t1.issues.join(' ')] };
  const [K1, K2, K3] = t1.points;
  // K4: |K3K4| = c, |K4K1| = d, K1K3 doğrusunun K2'ye göre karşı (sol) tarafında
  const base = sub(K3, K1), L = len(base);
  const x = (L * L + d * d - c * c) / (2 * L);
  const h2 = d * d - x * x;
  if (h2 < -1e-9) return { points: null, issues: ['K1-K3-K4 üçgeni oluşturulamıyor – köşegen ile 3. ve 4. kenarlar uyumsuz.'] };
  const u = norm(base), nrm = leftNormal(u);
  const K4 = add(add(K1, mul(u, x)), mul(nrm, Math.sqrt(Math.max(0, h2))));
  const pts = [K1, K2, K3, K4];
  const v = validatePolygon(pts);
  return { points: ensureCCW(pts), issues: v.issues };
}

/* ------------------------------------------------------------------ */
/*  Çekme mesafesi (yapı yaklaşma sınırı) – iç ofset                    */
/* ------------------------------------------------------------------ */

/** Konveks poligonu yarı-düzlemle kırpar (Sutherland–Hodgman). Yarı düzlem: dot(x − p, n) ≥ 0 */
export function clipHalfPlane(poly, p, n) {
  const out = [];
  const m = poly.length;
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    const da = dot(sub(a, p), n), db = dot(sub(b, p), n);
    if (da >= -1e-12) out.push(a);
    if ((da >= -1e-12) !== (db >= -1e-12)) {
      const t = da / (da - db);
      out.push(add(a, mul(sub(b, a), t)));
    }
  }
  return out;
}

/** Kendini kesen kapalı çoklu çizgiyi basit halkalara ayırır */
export function splitSelfIntersections(pts, depth = 0) {
  const n = pts.length;
  if (n < 3 || depth > 30) return [pts];
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const hit = segmentIntersectionPoint(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n]);
      if (hit && hit.t > 1e-9 && hit.t < 1 - 1e-9 && hit.u > 1e-9 && hit.u < 1 - 1e-9) {
        const X = hit.point;
        const loopA = [...pts.slice(0, i + 1), X, ...pts.slice(j + 1)];
        const loopB = [X, ...pts.slice(i + 1, j + 1)];
        return [...splitSelfIntersections(loopA, depth + 1), ...splitSelfIntersections(loopB, depth + 1)];
      }
    }
  }
  return [pts];
}

/**
 * Kenar bazlı değişken çekme mesafesiyle içe ofset (yapı yaklaşma sınırı).
 * distances[i] = kenar i için çekme (m). İmar uygulamasındaki gibi parsel kenarlarına paralel çizgiler esas alınır.
 * Dönüş: { polygons: [[...]], polygon: en büyük, area, method, warnings }
 */
export function offsetPolygon(ptsIn, distances) {
  const warnings = [];
  const flipped = !isCCW(ptsIn);
  let pts = ensureCCW(ptsIn);
  let dists = flipped ? reverseEdgeValues(distances, ptsIn.length) : distances.slice();
  // Doğrusal ara köşeler: çekmeler farklıysa korunur, aynıysa sorun yaratmaz
  const n = pts.length;
  if (dists.some((d) => !(d >= 0))) return { polygons: [], polygon: null, area: 0, warnings: ['Çekme mesafeleri negatif olamaz.'], method: 'none' };

  const E = edges(pts);
  const convex = isConvex(pts);
  if (convex) {
    let poly = pts.map((p) => [p[0], p[1]]);
    for (let i = 0; i < n; i++) {
      const nrm = leftNormal(E[i].dir);
      const p = add(E[i].a, mul(nrm, dists[i]));
      poly = clipHalfPlane(poly, p, nrm);
      if (poly.length < 3) break;
    }
    poly = dedupe(poly);
    const A = poly.length >= 3 ? area(poly) : 0;
    if (A < 0.01) return { polygons: [], polygon: null, area: 0, warnings: ['Çekme mesafeleri uygulandığında yapılaşabilir alan kalmıyor.'], method: 'halfplane' };
    return { polygons: [poly], polygon: poly, area: A, warnings, method: 'halfplane' };
  }

  // İçbükey: parsel − ∪(kenar şeritleri). Her şerit, kenar ile paralel ofset doğrusu arasında kalan ve
  // komşu ofset doğrularıyla (miter) sınırlanan bölgedir. Boolean fark işlemi dar boyun, çok parçalı
  // sonuç ve içbükey köşeleri kesin olarak çözer.
  const offLines = E.map((e, i) => ({ p: add(e.a, mul(leftNormal(e.dir), dists[i])), d: e.dir }));
  const strips = [];
  for (let i = 0; i < n; i++) {
    if (dists[i] <= 0) continue;
    const e = E[i], L = offLines[i];
    const prev = offLines[(i - 1 + n) % n], next = offLines[(i + 1) % n];
    const cap = 4 * (e.length + dists[i]);
    const tOn = (X, fallbackT) => {
      if (!X) return fallbackT;
      const t = dot(sub(X, L.p), L.d);
      return Math.max(-cap, Math.min(e.length + cap, t));
    };
    const t0 = tOn(lineIntersection(prev.p, prev.d, L.p, L.d), 0);
    const t1 = tOn(lineIntersection(L.p, L.d, next.p, next.d), e.length);
    const lo = Math.min(0, t0, t1), hi = Math.max(e.length, t0, t1);
    const nrm = leftNormal(e.dir);
    // Kenar doğrusu üzerinde [lo,hi] ile ofset doğrusu arasındaki dikdörtgen; dış tarafa küçük taşma ile
    const out = mul(nrm, -1e-3);
    const A0 = add(add(e.a, mul(e.dir, lo)), out), A1 = add(add(e.a, mul(e.dir, hi)), out);
    const B1 = add(L.p, mul(L.d, hi)), B0 = add(L.p, mul(L.d, lo));
    // [lo,hi] aralığı daima miter bölgesinin içinde kalır; komşu şeritlerle birlikte köşe bölgesini tam örter
    const quad = [A0, A1, B1, B0];
    strips.push([quad.map((q) => [q[0], q[1]])]);
  }
  let res;
  try {
    res = strips.length ? polygonClipping.difference([pts.map((q) => [q[0], q[1]])], ...strips) : [[pts]];
  } catch (err) {
    return { polygons: [], polygon: null, area: 0, warnings: ['Geometrik işlem hatası: ' + err.message], method: 'boolean' };
  }
  const polys = [];
  let total = 0, holes = 0;
  for (const mp of res) {
    const outer = dedupe(mp[0].map((q) => [q[0], q[1]]));
    let a = area(outer);
    for (let h = 1; h < mp.length; h++) { a -= area(mp[h]); holes++; }
    if (a > 0.01) { polys.push({ outer: ensureCCW(outer), rings: mp.map((r) => dedupe(r.map((q) => [q[0], q[1]]))), a }); total += a; }
  }
  if (!polys.length) return { polygons: [], polygon: null, area: 0, warnings: ['Çekme mesafeleri uygulandığında yapılaşabilir alan kalmıyor.'], method: 'boolean' };
  polys.sort((p, q) => q.a - p.a);
  if (polys.length > 1) warnings.push(`Yapılaşabilir alan ${polys.length} ayrı parçaya bölünüyor; bina oturumu en uygun parçada aranır.`);
  if (holes) warnings.push('Yapılaşabilir alanda boşluk oluştu – geometriyi kontrol ediniz.');
  return { polygons: polys.map((p) => p.outer), polygon: polys[0].outer, area: total, warnings, method: 'boolean' };
}

export function dedupe(pts, tol = 1e-6) {
  const out = [];
  for (const p of pts) if (!out.length || dist(out[out.length - 1], p) > tol) out.push(p);
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= tol) out.pop();
  return out;
}
/** Poligon yönü ters çevrildiğinde kenar değerlerini eşle: kenar i (P[i]→P[i+1]) tersinde (n-2-i) mod n olur */
export function reverseEdgeValues(values, n) {
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[(n - 2 - i + n) % n] = values[i];
  return out;
}

/* ------------------------------------------------------------------ */
/*  Poligona sığan en büyük dikdörtgen (bina oturumu)                   */
/* ------------------------------------------------------------------ */

/** Yatay y doğrusunun poligonla kesiştiği x aralıkları (iç bölgeler) */
export function intervalsAtY(polys, y) {
  const xs = [];
  for (const pts of polys) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
  }
  xs.sort((p, q) => p - q);
  const iv = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-9) iv.push([xs[i], xs[i + 1]]);
  return iv;
}

function intersectIntervals(A, B) {
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    const lo = Math.max(A[i][0], B[j][0]), hi = Math.min(A[i][1], B[j][1]);
    if (hi - lo > 1e-9) out.push([lo, hi]);
    if (A[i][1] < B[j][1]) i++; else j++;
  }
  return out;
}

/**
 * Eksen hizalı (yerel çerçevede) poligona sığan dikdörtgeni bulur.
 * Ön cephe y = min tarafında kabul edilir (çerçeve ön kenara göre döndürülmüş olmalıdır).
 * opts: { maxArea, minWidth, minDepth, maxDepth, maxWidth, step, preferFront }
 * Kesinlik: tüm köşe y değerleri örnek kümesindedir; dilimler arasında sınırlar doğrusal olduğundan sonuç
 * seçilen örnek y değerleri için kesindir. Ara adım `step` (m) çözünürlüğü belirler.
 */
export function largestInscribedRect(polys, opts = {}) {
  const P = Array.isArray(polys[0][0]) ? polys : [polys];
  const { maxArea = Infinity, minWidth = 0, minDepth = 0, maxDepth = Infinity, maxWidth = Infinity, step = 0.1 } = opts;
  const allPts = P.flat();
  const b = bbox(allPts);
  const ys = new Set(allPts.map((p) => round(p[1], 6)));
  const steps = Math.min(600, Math.ceil(b.h / step));
  for (let k = 0; k <= steps; k++) ys.add(round(b.minY + (b.h * k) / steps, 6));
  const Y = [...ys].sort((p, q) => p - q);
  const d = 1e-7;
  const up = Y.map((y) => intervalsAtY(P, y + d));
  const down = Y.map((y) => intervalsAtY(P, y - d));
  let best = null;
  const better = (c, o) => {
    if (!o) return true;
    if (c.score > o.score + 1e-6) return true;
    if (c.score < o.score - 1e-6) return false;
    return c.y < o.y - 1e-6; // eşitse öne yakın olan
  };
  for (let a = 0; a < Y.length - 1; a++) {
    let cur = up[a];
    for (let bI = a + 1; bI < Y.length; bI++) {
      cur = intersectIntervals(cur, down[bI]);
      if (!cur.length) break;
      const h = Y[bI] - Y[a];
      if (h > maxDepth + 1e-9) break;
      if (h < minDepth - 1e-9) { cur = intersectIntervals(cur, up[bI]); continue; }
      for (const [x0, x1] of cur) {
        let w = Math.min(x1 - x0, maxWidth);
        if (w < minWidth - 1e-9) continue;
        let hh = h;
        let A = w * hh;
        if (A > maxArea) {
          // Önce derinliği azalt (cephe genişliği korunur), olmuyorsa genişliği
          const hNeeded = maxArea / w;
          if (hNeeded >= minDepth) hh = hNeeded; else { hh = Math.max(minDepth, Math.min(h, maxArea / Math.max(minWidth, 1e-9))); w = maxArea / hh; }
          A = w * hh;
        }
        const ratio = Math.max(w, hh) / Math.min(w, hh);
        const aspectPenalty = ratio > 3 ? (ratio - 3) * 0.02 * A : 0;
        const score = round(A, 2) - aspectPenalty;
        const xc = x0 + (x1 - x0 - w) / 2; // daraltıldıysa ortala
        const cand = { x: xc, y: Y[a], w, h: hh, area: A, score };
        if (better(cand, best)) best = cand;
      }
      cur = intersectIntervals(cur, up[bI]);
      if (!cur.length) break;
    }
  }
  if (!best) return null;
  return { ...best, polygon: rectangle(best.w, best.h, best.x, best.y) };
}

/** Kenar i yerel çerçeve: kenar i x ekseni üzerinde, parsel içi +y yönünde */
export function edgeFrame(pts, edgeIndex) {
  const P = ensureCCW(pts);
  const flipped = !isCCW(pts);
  const n = P.length;
  const idx = flipped ? (n - 2 - edgeIndex + n) % n : edgeIndex;
  const a = P[idx], b = P[(idx + 1) % n];
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return {
    origin: a,
    angle: ang,
    toLocal: (pp) => rotatePts(translatePts(pp, -a[0], -a[1]), -ang),
    toWorld: (pp) => translatePts(rotatePts(pp, ang), a[0], a[1]),
  };
}
