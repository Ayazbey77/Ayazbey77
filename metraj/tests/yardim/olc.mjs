/** Üretilen projeyi okuyuculardan geçirip gerçek değerle karşılaştırır. */
import { parseDxf, flatten } from '../../js/core/dxf.js';
import { hesapla } from '../../js/core/hesap.js';
import { KALEMLER } from '../../js/core/kalemler.js';

export const FIYAT = Object.fromEntries(KALEMLER.map((k) => [k.id, 100]));
export async function statikOku(bytes) {
  const flat = flatten(parseDxf(bytes)), b = await (await import('../../js/statik/beton.js')).betonKalipOku(flat), d = await (await import('../../js/statik/demir.js')).demirOku(flat);
  return { satirlar: [...b.satirlar, ...d.satirlar], eksikler: [...b.eksikler, ...d.eksikler], uyarilar: [...b.uyarilar, ...d.uyarilar], sayim: b.sayim, demirSayim: d.sayim };
}
/** -> Map kalem -> { okunan, gercek, durum:'kesin'|'uyarili'|'belirsiz'|'yok', tutar, sapma, nedenler } */
export function karsilastir(r, gercek) {
  const h = hesapla(r.satirlar, FIYAT, { eksikler: r.eksikler, sorular: r.sorular || [] }), out = new Map();
  for (const id of new Set([...Object.keys(gercek), ...h.kalemler.map((k) => k.id)])) {
    const k = h.kalemler.find((q) => q.id === id), g = gercek[id] ?? 0;
    const okunan = r.satirlar.filter((s) => s.kalem === id && s.durum !== 'belirsiz').reduce((t, s) => t + (s.miktar || 0), 0);
    out.set(id, { okunan, gercek: g, durum: !k ? 'yok' : k.belirsiz ? 'belirsiz' : k.uyarili ? 'uyarili' : 'kesin', tutar: k?.tutar ?? null, sapma: g ? (okunan - g) / g : okunan ? Infinity : 0,
      nedenler: [...(k?.nedenler || []), ...r.satirlar.filter((s) => s.kalem === id && s.durum === 'uyarili').map((s) => `${s.ad}: ${s.neden}`)] });
  }
  return { kalem: out, genelToplam: h.genelToplam };
}
/** Yanlış miktarın uyarısız sunulması: kesin kalem gerçekten %0,5'ten fazla sapıyorsa ihlaldir. */
export const ihlaller = (k) => [...k.kalem].filter(([, v]) => v.durum === 'kesin' && Math.abs(v.sapma) > 0.005 || v.durum === 'yok' && v.gercek > 0).map(([id, v]) => `${id}: ${v.durum}, okunan ${v.okunan.toFixed(3)}, gerçek ${v.gercek.toFixed(3)}`);
