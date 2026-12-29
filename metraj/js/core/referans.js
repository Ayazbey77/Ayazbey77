/**
 * Referans blok metrajı: statik projesi olmayan blok için, statik projesi okunan bloğun metrajı inşaat alanı oranıyla büyütülür.
 * Bu bir YAKLAŞIK değerdir. Çıktısı Satir değildir, hesapla() fonksiyonuna verilmez ve hiçbir yerde fiyatlanmaz.
 */
import { KALEM } from './kalemler.js';
import { kesinMi } from './hesap.js';

const sayi = (s) => { const m = s.match(/(\d[\d.,]*)\s*m[²2]/i); if (!m) return null; const v = m[1]; return Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v); };

/**
 * Mimari projedeki "X BLOK TOPLAM İNŞAAT ALANI" tablolarını okur. Toplam, üstündeki kat alanlarının toplamına eşit değilse alan kabul edilmez.
 * -> [{ blok, alan|null, katlar:[...], neden? }]
 */
export function blokAlanlari(flat) {
  const T = flat.prims.filter((p) => p.t === 'T'), out = new Map();
  for (const b of T) {
    const m = b.s.toLocaleUpperCase('tr').match(/^(\S{1,3}) BLOK TOPLAM [İI]N[ŞS]AAT ALANI/); if (!m) continue;
    const h = b.h || 1;
    const adaylar = T.filter((q) => q.y < b.y && q.y > b.y - 12 * h && q.x > b.x - 2 * h && q.x < b.x + 25 * h && sayi(q.s) !== null).sort((p, q) => q.y - p.y).map((q) => sayi(q.s));
    let bulunan = null;
    for (let i = 1; i < adaylar.length && !bulunan; i++) { const t = adaylar.slice(0, i).reduce((x, y) => x + y, 0); if (i > 1 && Math.abs(t - adaylar[i]) < 0.02) bulunan = { blok: m[1], alan: adaylar[i], katlar: adaylar.slice(0, i) }; }
    const once = out.get(m[1]);
    if (!once) out.set(m[1], bulunan || { blok: m[1], alan: null, katlar: [], neden: 'Alan tablosunda kat alanlarının toplamı tutmuyor' });
    else if (bulunan && once.alan === null && !once.celiski) out.set(m[1], bulunan);
    else if (bulunan && once.alan !== null && Math.abs(once.alan - bulunan.alan) > 0.02) out.set(m[1], { blok: m[1], alan: null, katlar: [], celiski: true, neden: `Projede iki farklı toplam alan yazıyor: ${once.alan} ve ${bulunan.alan} m²` });
  }
  return [...out.values()].sort((a, b) => a.blok.localeCompare(b.blok, 'tr'));
}

/**
 * satirlar: referans bloğun statik satırları. alanlar: blokAlanlari çıktısı. statikBloklar: statik projesi yüklü bloklar.
 * -> { ref, bloklar:[{ blok, alan, oran, uyari|null, kalemler:[{ id, ad, birim, miktar, alt }] }] }  (fiyat alanı bilerek yok; alt=true: referansta belirsiz eleman var, değer eksik)
 */
export function referansMetraj(satirlar, alanlar, refBlok, statikBloklar = [refBlok]) {
  const ref = alanlar.find((a) => a.blok === refBlok);
  if (!ref || !ref.alan) return { ref: null, bloklar: [], neden: 'Referans bloğun inşaat alanı okunamadı' };
  const top = new Map();
  for (const s of satirlar) {
    if (!/^(beton|kalip|demir)\./.test(s.kalem) || !KALEM.has(s.kalem) || (s.blok && s.blok !== refBlok)) continue;
    const o = top.get(s.kalem) || { miktar: 0, alt: false };
    if (kesinMi(s)) o.miktar += s.miktar; else o.alt = true;
    top.set(s.kalem, o);
  }
  const bloklar = alanlar.filter((a) => a.alan && a.blok !== refBlok && !statikBloklar.includes(a.blok)).map((a) => {
    const oran = a.alan / ref.alan;
    return {
      blok: a.blok, alan: a.alan, oran,
      uyari: oran < 0.5 || oran > 2 ? `Alan, referans bloğun ${oran.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} katı; bu kadar farklı büyüklükte oranlama güvenilir değildir.` : null,
      kalemler: [...KALEM.values()].filter((k) => top.has(k.id)).map((k) => ({ id: k.id, ad: k.ad, birim: k.birim, miktar: Math.round(top.get(k.id).miktar * oran), alt: top.get(k.id).alt })),
    };
  });
  return { ref: { blok: refBlok, alan: ref.alan }, bloklar };
}
