/** Döşeme/kiriş/kolon metrajı için küçük 2B yardımcılar (eksenlere paralel geometri). Birim: metre. */
export const yuv = (v, n = 3) => { const k = 10 ** n; return Math.round(v * k + (v >= 0 ? 1e-7 : -1e-7)) / k; };
/** Türkçe sayı: en az 2, en çok 3 ondalık, virgüllü */
export const tr = (v) => { let s = yuv(v, 3).toFixed(3); if (s.endsWith('0')) s = s.slice(0, -1); return s.replace('.', ','); };
export const kutuAl = (pts) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
};
export const alan = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; } return Math.abs(s) / 2; };
export function icinde(pts, x, y) {
  let ic = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ic = !ic;
  }
  return ic;
}
export const eksenParalel = (pts, tol = 0.003) => pts.every(([x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return Math.abs(x - u) < tol || Math.abs(y - v) < tol; });
/** [[a,b],...] aralıklarını birleştirir */
export function birlestir(ar, tol = 0.002) {
  const s = ar.map(([a, b]) => (a < b ? [a, b] : [b, a])).sort((p, q) => p[0] - q[0]);
  const o = [];
  for (const [a, b] of s) { const son = o[o.length - 1]; if (son && a <= son[1] + tol) son[1] = Math.max(son[1], b); else o.push([a, b]); }
  return o;
}
/** Yakın koordinatları tek değere indirger */
export function koordinatlar(vals, tol = 0.0025) {
  const s = [...vals].sort((a, b) => a - b), o = [];
  for (const v of s) if (!o.length || v - o[o.length - 1] > tol) o.push(v);
  return o;
}
export const enYakin = (arr, v) => {
  let lo = 0, hi = arr.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; }
  return lo > 0 && Math.abs(arr[lo - 1] - v) <= Math.abs(arr[lo] - v) ? lo - 1 : lo;
};
/**
 * Toplamlar listesi -> { formul, deger }. terim = [çarpan,...]; çarpan = sayı | {f:[sayı,sayı]} (fark).
 * Değer, yazıda görünen yuvarlanmış sayılardan hesaplanır; böylece formül ile miktar birebir tutar.
 */
export function formulKur(terimler) {
  const yazi = [], degerler = [];
  for (const t of terimler) {
    let v = 1; const p = [];
    for (const c of t) {
      if (typeof c === 'number') { v *= yuv(c); p.push(tr(c)); } else { v *= yuv(c.f[0]) - yuv(c.f[1]); p.push(`(${tr(c.f[0])}−${tr(c.f[1])})`); }
    }
    degerler.push(v);
    const eksi = typeof t[0] === 'number' && t[0] < 0;
    if (eksi) p[0] = p[0].slice(1);
    if (eksi && t[0] === -1) p.shift();
    yazi.push((eksi ? '−' : yazi.length ? '+' : '') + p.join('×'));
  }
  return { formul: yazi.join(''), deger: yuv(degerler.reduce((a, b) => a + b, 0), 3) };
}
