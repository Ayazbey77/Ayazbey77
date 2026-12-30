/** Mimari okuyucunun ortak yardımcıları: Türkçe metin sadeleştirme, sayı biçimi, katman sınıfı, geometri. */
const sadeBellek = new Map();
export const sade = (s) => { let v = sadeBellek.get(s); if (v === undefined) { if (sadeBellek.size > 20000) sadeBellek.clear(); sadeBellek.set(s, (v = sadeYap(s))); } return v; };
const sadeYap = (s) => s.toLocaleUpperCase('tr').replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C').replace(/\s+/g, ' ').trim();
export const yuv = (v, n = 2) => { const k = 10 ** n; return Math.round(v * k + (v >= 0 ? 1e-7 : -1e-7)) / k; };
export const sy = (v, n = 2) => yuv(v, n).toFixed(n).replace('.', ',');
export const icinde = (k, x, y) => x >= k[0] && x <= k[2] && y >= k[1] && y <= k[3];
export const medyan = (a) => { const b = [...a].sort((p, q) => p - q); return b.length ? b[b.length >> 1] : null; };

/** Formülü hesaplar: Türkçe ondalık virgül, × ; köşeli parantez içi açıklamadır. */
export function formulHesapla(f) {
  const s = f.replace(/\[[^\]]*\]/g, '').replace(/,/g, '.').replace(/\s+/g, '');
  let i = 0;
  const carpan = () => {
    if (s[i] === '(') { i++; const v = topla(); if (s[i++] !== ')') throw new Error('parantez'); return v; }
    const m = /^-?\d+(\.\d+)?/.exec(s.slice(i)); if (!m) throw new Error('formül: ' + f); i += m[0].length; return Number(m[0]);
  };
  const carp = () => { let v = carpan(); while (s[i] === '×') { i++; v *= carpan(); } return v; };
  const topla = () => { let v = carp(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const w = carp(); v = o === '+' ? v + w : v - w; } return v; };
  const v = topla(); if (i !== s.length) throw new Error('formül: ' + f);
  return v;
}

/** Katman adı yalnız ipucudur: 'siva' | 'kolon' | 'duvar' | 'acikilik' | 'merdiven' | 'disla' | 'bilinmeyen' */
const sinifBellek = new Map();
export function katmanSinifi(ad) { let v = sinifBellek.get(ad); if (v === undefined) sinifBellek.set(ad, (v = sinifBul(ad))); return v; }
function sinifBul(ad) {
  const s = sade(ad);
  if (/ESYA|MOBIL|TEFRIS|FURN|BITKI|VEGET|AKS|OLCU|DIMEN|YAZI|TEXT|TARAMA|HATCH|KESIT|ARRED|LEJAND|ACILIS|BLOCK|WWW|PAFTA|DEFPOINT|SAYA|MF_|KOYUCAYAN/.test(s)) return 'disla';
  if (/SIVA|PLASTER/.test(s)) return 'siva';
  if (/KOLON|COLUMN|PERDE|BETONARME/.test(s)) return 'kolon';
  if (/DUVAR|WALL|TUGLA/.test(s)) return 'duvar';
  if (/KAPI|DOOR|PENCERE|WINDOW|DOGRAMA/.test(s)) return 'aciklik';
  if (/MERDIVEN|STAIR/.test(s)) return 'merdiven';
  return 'bilinmeyen';
}
export const alan2 = (p) => { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
export const cevre = (p) => { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[(i + 1) % n]; a += Math.hypot(q[0] - p[i][0], q[1] - p[i][1]); } return a; };
