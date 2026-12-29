/**
 * Fiyat motoru.
 * 1. Projede yazan değer esastır. Proje kendi içinde çelişiyor veya hatalı görünüyorsa satır 'uyarili' olur: projedeki değerle hesaplanır ve FİYATLANIR, uyarısı yanında gösterilir.
 * 2. Projede hiç yazmayan / okunamayan değer 'belirsiz'dir: uydurulmaz. O kalemin metrajı kısmi gösterilir, fiyatı kullanıcı eksiği girene kadar verilmez.
 * 3. araToplam = fiyatı çıkan kalemlerin toplamı (hangi kalemlerin dışında kaldığı yazılır). genelToplam yalnız eksik kalem yokken vardır.
 */
import { KALEM } from './kalemler.js';

const sayi = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const yuvarla = (v) => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7)) / 100;

const OKUNDU = new Set(['kesin', 'uyarili', 'onayli']);

/** Satırın miktarı güvenilir mi? Bozuk değerli, sıfır/negatif veya birimi kataloğa uymayan "kesin" satır da belirsiz sayılır. */
export function kesinMi(s) {
  const k = KALEM.get(s.kalem);
  return OKUNDU.has(s.durum) && Number.isFinite(s.miktar) && s.miktar > 0 && !!k && s.birim === k.birim;
}
const nedenBul = (s) => !OKUNDU.has(s.durum) ? s.neden || 'miktar kesinleşmedi'
  : !KALEM.has(s.kalem) ? 'tanınmayan kalem' : s.birim !== KALEM.get(s.kalem).birim ? `birim uyuşmuyor (${s.birim})` : 'geçersiz miktar';

/**
 * satirlar: Satir[]   fiyatlar: { [kalemId]: number }   haric: Set|dizi (hesap dışı bırakılan kalemler)
 * eksikler: [{kalem, neden}] hiç satır üretilemeyen durumlar; tanınmayan kalem genel toplamı kapatır
 * sorular: kullanıcının yanıtlamadığı sorular (ör. aynı pafta iki kez konmuş); varken genel toplam verilmez
 * -> { kalemler, engeller, araToplam, genelToplam|null, kismi (hariç kalem var mı) }
 */
export function hesapla(satirlar, fiyatlar = {}, { haric = [], eksikler = [], sorular = [] } = {}) {
  const h = new Set(haric), m = new Map(), kimlik = new Set(), engeller = [];
  const al = (id, birim) => {
    let o = m.get(id);
    if (!o) { const k = KALEM.get(id) || { grup: 'Diğer', ad: id, birim }; m.set(id, o = { id, grup: k.grup, ad: k.ad, birim: k.birim, ham: 0, satir: 0, belirsiz: 0, uyarili: 0, nedenler: [] }); }
    return o;
  };
  for (const s of satirlar) {
    const o = al(s.kalem, s.birim);
    const etiket = `${s.kat ? s.kat + ' ' : ''}${s.ad}`;
    if (kimlik.has(s.id)) { o.belirsiz++; o.nedenler.push(`${etiket}: aynı eleman iki kez okundu`); continue; }
    kimlik.add(s.id); o.satir++;
    if (kesinMi(s)) { o.ham += s.miktar; if (s.durum === 'uyarili') o.uyarili++; } else { o.belirsiz++; o.nedenler.push(`${etiket}: ${nedenBul(s)}`); }
  }
  for (const e of eksikler) {
    if (!KALEM.has(e.kalem)) { engeller.push({ id: e.kalem, ad: e.neden || e.kalem, sebep: 'belirsiz' }); continue; }
    const o = al(e.kalem); o.belirsiz++; o.nedenler.push(e.neden);
  }
  const sira = [...KALEM.keys()], yer = (id) => { const i = sira.indexOf(id); return i < 0 ? 999 : i; };
  const kalemler = [...m.values()].sort((a, b) => yer(a.id) - yer(b.id)).map(({ ham, ...o }) => {
    const miktar = yuvarla(ham), birimFiyat = sayi(fiyatlar[o.id]);
    const durum = h.has(o.id) ? 'haric' : o.belirsiz ? 'belirsiz' : birimFiyat === null ? 'fiyatsiz' : 'tamam';
    return { ...o, miktar, birimFiyat, durum, tutar: durum === 'tamam' ? yuvarla(miktar * birimFiyat) : null };
  });
  for (const k of kalemler) if (k.durum === 'belirsiz' || k.durum === 'fiyatsiz') engeller.push({ id: k.id, ad: k.ad, sebep: k.durum });
  for (const q of sorular) engeller.push({ id: q.id, ad: q.mesaj, sebep: 'soru' });
  const ara = yuvarla(kalemler.reduce((t, k) => t + (k.tutar || 0), 0));
  const dahil = kalemler.some((k) => k.durum !== 'haric');
  return { kalemler, engeller, araToplam: ara, genelToplam: dahil && !engeller.length ? ara : null, kismi: kalemler.some((k) => k.durum === 'haric') };
}
