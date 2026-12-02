/**
 * AYAZ STUDIO – Koordinat verisi aktarımı
 * - GeoJSON (ör. TKGM Parsel Sorgu'dan indirilen dosya, WGS84 enlem/boylam)
 * - KML (Google Earth vb.)
 * - Düzlem koordinat listesi (ITRF96/ED50 TM-UTM; Y = doğu, X = kuzey, metre)
 * Tüm veriler metre tabanlı yerel koordinat sistemine dönüştürülür (ilk köşe ≈ orijin).
 */
import { ensureCCW, area, bbox } from './geometry.js';
import { titleCaseTr } from './docparse.js';

// WGS84 elipsoidi
const A_WGS = 6378137.0;
const F_WGS = 1 / 298.257223563;
const E2 = F_WGS * (2 - F_WGS);

/**
 * Coğrafi koordinatları yerel teğet düzleme (metre) dönüştürür.
 * Parsel ölçeğinde (< 1 km) hata milimetre mertebesindedir.
 */
export function lonLatToLocal(coords, origin) {
  const [lon0, lat0] = origin || coords[0];
  const phi = (lat0 * Math.PI) / 180;
  const s = Math.sin(phi);
  const N = A_WGS / Math.sqrt(1 - E2 * s * s); // enine eğrilik yarıçapı
  const M = (A_WGS * (1 - E2)) / Math.pow(1 - E2 * s * s, 1.5); // meridyen eğrilik yarıçapı
  return coords.map(([lon, lat]) => [((lon - lon0) * Math.PI / 180) * N * Math.cos(phi), ((lat - lat0) * Math.PI / 180) * M]);
}

function closeRing(r) {
  if (r.length > 1) { const a = r[0], b = r[r.length - 1]; if (Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12) return r.slice(0, -1); }
  return r;
}

function isGeographic(ring) { return ring.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90); }

/** Halkayı yerel koordinata çevirir; coğrafi ise teğet düzlem, düzlem ise öteleme */
export function ringToLocal(ring, { assumeYX = false } = {}) {
  const r = closeRing(ring);
  if (isGeographic(r)) {
    const local = lonLatToLocal(r, r[0]);
    return { points: roundPts(ensureCCW(local)), crs: 'WGS84 (enlem/boylam) → yerel teğet düzlem', origin: { lon: r[0][0], lat: r[0][1] } };
  }
  // Düzlem: GeoJSON'da [doğu, kuzey]
  const e0 = r[0][assumeYX ? 1 : 0], n0 = r[0][assumeYX ? 0 : 1];
  const local = r.map((p) => assumeYX ? [p[1] - e0, p[0] - n0] : [p[0] - e0, p[1] - n0]);
  return { points: roundPts(ensureCCW(local)), crs: 'Düzlem koordinat (metre) → öteleme', origin: { east: e0, north: n0 } };
}

const roundPts = (pts) => pts.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);

/** TKGM özellik alanlarını standart alanlara eşler */
function mapProps(p = {}) {
  const pick = (...keys) => { for (const k of keys) if (p[k] !== undefined && p[k] !== null && p[k] !== '') return p[k]; return null; };
  const num = (v) => { if (v === null) return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const txt = (v) => (v === null ? null : titleCaseTr(String(v)));
  return {
    il: txt(pick('ilAd', 'il', 'IL', 'Il')),
    ilce: txt(pick('ilceAd', 'ilce', 'ILCE', 'İlçe')),
    mahalle: txt(pick('mahalleAd', 'mahalle', 'MAHALLE', 'Mahalle')),
    ada: num(pick('adaNo', 'ada', 'ADA', 'Ada')),
    parsel: num(pick('parselNo', 'parsel', 'PARSEL', 'Parsel')),
    pafta: pick('pafta', 'PAFTA'),
    parcelArea: num(pick('alan', 'Alan', 'ALAN', 'area')),
    nitelik: pick('nitelik', 'Nitelik'),
  };
}

/** GeoJSON metni → parsel adayları */
export function parseGeoJSON(text) {
  let gj;
  try { gj = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { parcels: [], errors: ['GeoJSON okunamadı: geçersiz JSON.'] }; }
  const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{ type: 'Feature', properties: {}, geometry: gj }];
  const parcels = [];
  const errors = [];
  for (const f of feats || []) {
    const g = f && f.geometry;
    if (!g) continue;
    let rings = [];
    if (g.type === 'Polygon') rings = [g.coordinates[0]];
    else if (g.type === 'MultiPolygon') rings = g.coordinates.map((p) => p[0]);
    else continue;
    if (g.type === 'Polygon' && g.coordinates.length > 1) errors.push('Poligonda iç boşluk (delik) var; yalnızca dış sınır alındı.');
    for (const ring of rings) {
      const loc = ringToLocal(ring);
      parcels.push({ ...loc, area: area(loc.points), props: mapProps(f.properties), raw: f.properties || {} });
    }
  }
  if (!parcels.length) errors.push('GeoJSON içinde poligon bulunamadı.');
  return { parcels, errors };
}

/** KML metni → parsel adayları (Polygon/outerBoundaryIs/LinearRing/coordinates) */
export function parseKML(text) {
  const parcels = [];
  const errors = [];
  const re = /<Placemark[\s\S]*?<\/Placemark>/gi;
  const blocks = String(text).match(re) || [String(text)];
  for (const b of blocks) {
    const name = (b.match(/<name>([\s\S]*?)<\/name>/i) || [])[1];
    const outer = b.match(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i) || b.match(/<coordinates>([\s\S]*?)<\/coordinates>/i);
    if (!outer) continue;
    const ring = outer[1].trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite)).map((p) => [p[0], p[1]]);
    if (ring.length < 3) continue;
    const loc = ringToLocal(ring);
    parcels.push({ ...loc, area: area(loc.points), props: { name: name ? name.trim() : null }, raw: {} });
  }
  if (!parcels.length) errors.push('KML içinde poligon bulunamadı.');
  return { parcels, errors };
}

/**
 * Serbest metin koordinat listesi: her satır "[no] Y X" veya "[no] x y".
 * order: 'YX' (Türkiye kadastro: Y=doğu, X=kuzey – varsayılan) | 'XY' (önce kuzey) | 'EN'
 */
export function parseCoordinateText(text, order = 'YX') {
  const rows = [];
  const errors = [];
  String(text || '').replace(/\r/g, '').split('\n').forEach((line, li) => {
    const l = line.trim();
    if (!l || /^[#/]/.test(l)) return;
    const nums = (l.match(/-?\d+(?:[.,]\d+)?/g) || []).map((s) => Number(s.replace(',', '.')));
    if (nums.length < 2) { errors.push(`Satır ${li + 1}: en az iki sayı gerekli.`); return; }
    const [a, b] = nums.length >= 3 ? nums.slice(-2) : nums;
    rows.push(order === 'XY' ? [b, a] : [a, b]); // [doğu, kuzey]
  });
  if (rows.length < 3) return { points: null, errors: [...errors, 'En az 3 köşe koordinatı gereklidir.'] };
  const e0 = rows[0][0], n0 = rows[0][1];
  const pts = rows.map(([e, n]) => [Math.round((e - e0) * 1000) / 1000, Math.round((n - n0) * 1000) / 1000]);
  const b = bbox(pts);
  if (b.w > 5000 || b.h > 5000) errors.push('Koordinat aralığı 5 km\'den büyük – sütun sırasını (Y X / X Y) kontrol ediniz.');
  return { points: pts, origin: { east: e0, north: n0 }, errors };
}
