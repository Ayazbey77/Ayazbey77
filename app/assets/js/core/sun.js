/**
 * Güneş konumu, gölge izdüşümü ve cephe güneşlenme süresi. NOAA yaklaşık denklemleri (hata < 0,5°).
 * Türkiye saati UTC+3 sabittir. north: çizimin +y ekseninin kuzeyden saat yönünde sapması (derece).
 */
const D = Math.PI / 180;
export const PROVINCES = { Adana: [37, 35.3], Adıyaman: [37.8, 38.3], Afyonkarahisar: [38.8, 30.5], Ağrı: [39.7, 43.1], Aksaray: [38.4, 34], Amasya: [40.7, 35.8], Ankara: [39.9, 32.9], Antalya: [36.9, 30.7], Ardahan: [41.1, 42.7], Artvin: [41.2, 41.8], Aydın: [37.8, 27.8], Balıkesir: [39.6, 27.9], Bartın: [41.6, 32.3], Batman: [37.9, 41.1], Bayburt: [40.3, 40.2], Bilecik: [40.1, 30], Bingöl: [38.9, 40.5], Bitlis: [38.4, 42.1], Bolu: [40.7, 31.6], Burdur: [37.7, 30.3], Bursa: [40.2, 29.1], Çanakkale: [40.2, 26.4], Çankırı: [40.6, 33.6], Çorum: [40.5, 34.9], Denizli: [37.8, 29.1], Diyarbakır: [37.9, 40.2], Düzce: [40.8, 31.2], Edirne: [41.7, 26.6], Elazığ: [38.7, 39.2], Erzincan: [39.7, 39.5], Erzurum: [39.9, 41.3], Eskişehir: [39.8, 30.5], Gaziantep: [37.1, 37.4], Giresun: [40.9, 38.4], Gümüşhane: [40.5, 39.5], Hakkari: [37.6, 43.7], Hatay: [36.2, 36.2], Iğdır: [39.9, 44], Isparta: [37.8, 30.6], İstanbul: [41, 29], İzmir: [38.4, 27.1], Kahramanmaraş: [37.6, 36.9], Karabük: [41.2, 32.6], Karaman: [37.2, 33.2], Kars: [40.6, 43.1], Kastamonu: [41.4, 33.8], Kayseri: [38.7, 35.5], Kırıkkale: [39.8, 33.5], Kırklareli: [41.7, 27.2], Kırşehir: [39.1, 34.2], Kilis: [36.7, 37.1], Kocaeli: [40.8, 29.9], Konya: [37.9, 32.5], Kütahya: [39.4, 30], Malatya: [38.4, 38.3], Manisa: [38.6, 27.4], Mardin: [37.3, 40.7], Mersin: [36.8, 34.6], Muğla: [37.2, 28.4], Muş: [38.7, 41.5], Nevşehir: [38.6, 34.7], Niğde: [38, 34.7], Ordu: [41, 37.9], Osmaniye: [37.1, 36.2], Rize: [41, 40.5], Sakarya: [40.8, 30.4], Samsun: [41.3, 36.3], Siirt: [37.9, 41.9], Sinop: [42, 35.2], Sivas: [39.7, 37], Şanlıurfa: [37.2, 38.8], Şırnak: [37.5, 42.5], Tekirdağ: [41, 27.5], Tokat: [40.3, 36.6], Trabzon: [41, 39.7], Tunceli: [39.1, 39.5], Uşak: [38.7, 29.4], Van: [38.5, 43.4], Yalova: [40.7, 29.3], Yozgat: [39.8, 34.8], Zonguldak: [41.5, 31.8] };
export function provinceOf(name) { const n = (s) => String(s || '').toLocaleLowerCase('tr-TR').trim(); const k = Object.keys(PROVINCES).find((x) => n(x) === n(name)); return k ? { name: k, lat: PROVINCES[k][0], lon: PROVINCES[k][1] } : null; }

/** day: yılın günü (1–365), hour: Türkiye saati. Dönüş: {alt, az} derece; az kuzeyden saat yönünde */
export function sunPosition(lat, lon, day, hour) {
  const g = (2 * Math.PI / 365) * (day - 1 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = ((hour * 60 + eq + 4 * lon - 180) / 4 - 180) * D, f = lat * D;
  const sa = Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(ha), alt = Math.asin(Math.max(-1, Math.min(1, sa)));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(ha));
  return { alt: alt / D, az: ((az / D) + 360) % 360 };
}
/** Güneşe doğru birim yatay vektör (çizim koordinatında) */
export function sunVector(az, north = 0) { const a = (az - north) * D; return [Math.sin(a), Math.cos(a)]; }

function hull(ps) {
  const p = ps.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const h = (q) => { const r = []; for (const x of q) { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], x) <= 0) r.pop(); r.push(x); } r.pop(); return r; };
  return [...h(p), ...h(p.reverse())];
}
/** Dikdörtgen prizmanın yere düşen gölgesi (kütle dahil dış sınır). Güneş ufkun altındaysa null */
export function shadowPolygon(foot, height, alt, az, north = 0) {
  if (alt <= 1) return null;
  const v = sunVector(az, north), L = height / Math.tan(alt * D);
  return hull([...foot, ...foot.map((q) => [q[0] - v[0] * L, q[1] - v[1] * L])]);
}
/** Bir cephenin gün içinde doğrudan güneş aldığı süre (saat). normal: dış normal (çizim koordinatı) */
export function facadeHours(lat, lon, day, normal, north = 0, step = 5) {
  let n = 0, from = null, to = null;
  for (let t = 0; t < 1440; t += step) { const s = sunPosition(lat, lon, day, t / 60); if (s.alt <= 0.5) continue; const v = sunVector(s.az, north); if (v[0] * normal[0] + v[1] * normal[1] > 0.02) { n++; if (from === null) from = t / 60; to = t / 60; } }
  return { hours: (n * step) / 60, from, to };
}
export const DAYS = { 80: '21 Mart', 172: '21 Haziran', 266: '23 Eylül', 355: '21 Aralık' };
export function dayLabel(d) { return DAYS[d] || new Date(Date.UTC(2027, 0, d)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' }); }
export const hhmm = (h) => `${String(Math.floor(h + 1e-6)).padStart(2, '0')}:${String(Math.round(((h + 1e-6) % 1) * 60)).padStart(2, '0')}`;
