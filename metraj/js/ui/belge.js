import { h, dugme, isaret, doldur, bildir } from './dom.js';
import { miktarYaz, paraYaz, say, tarihYaz } from './sayi.js';
import { turAdi, kalemSeviye } from './durum.js';
import { belgeModeli, xlsxYaz, pdfYaz, dosyaAdi, kalemDurumu } from '../core/disari.js';
import { indir, paylas, paylasilir } from './indir.js';
import { sayfaBas, bos } from './ortak.js';
import { toplamKutusu, yaklasikBolum } from './ozet.js';

let kit = null;
const al = async (y) => { const r = await fetch(new URL(y, import.meta.url)); if (!r.ok) throw new Error('yazı tipi yüklenemedi'); return r.arrayBuffer(); };
const pdfKit = () => (kit ??= (async () => {
  const V = '../../vendor/'; const [PDFLib, , duz, kalin] = await Promise.all([import('../../vendor/pdf-lib/pdf-lib.esm.min.js'), import('../../vendor/pdf-lib/fontkit.umd.min.js'), al(V + 'fonts/DejaVuSansCondensed.ttf'), al(V + 'fonts/DejaVuSansCondensed-Bold.ttf')]);
  return { PDFLib, fontkit: globalThis.fontkit, duz, kalin };
})().catch((e) => { kit = null; throw e; }));
const TIP = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export function belgeEkrani(U) {
  const { p, g, h: H } = U;
  if (!g.satirlar.length && !g.eksikler.length) return h('div', { class: 'ekran' }, sayfaBas('Belge'), bos('Belge için metraj gerekli', 'Projeyi yükleyince PDF ve Excel dökümü buradan alınır.', dugme('Dosya yükle', () => U.git('dosyalar'), { tur: 'ana', ic: 'yukle' })));
  const m = belgeModeli({ ad: p.ad, dosyalar: p.dosyalar }, g, H, turAdi);
  const tam = h('input', { type: 'checkbox', checked: m.satirlar.length < 1500 });
  const cikti = (uz, ad, metin) => {
    const kap = h('div', { class: 'cikti' });
    const ilk = () => doldur(kap, h('div', null, h('h2', null, ad), h('p', { class: 'kucuk' }, metin)), dugme(`${ad} hazırla`, hazirla, { ic: 'belge', tur: 'ana' }));
    const hazirla = async () => {
      const c = h('i'); doldur(kap, h('div', null, h('h2', null, ad), h('p', { class: 'kucuk', role: 'status' }, 'Hazırlanıyor')), h('div', { class: 'cubuk' }, c)); await new Promise((r) => setTimeout(r, 30));
      try {
        const v = uz === 'pdf' ? await pdfYaz(m, await pdfKit(), (o) => { c.style.width = Math.round(o * 100) + '%'; }, { ayrintili: tam.checked }) : xlsxYaz(m), b = new Blob([v], { type: TIP[uz] }), fa = dosyaAdi(p.ad, uz);
        const son = (r) => { if (r.mesaj) bildir(r.mesaj, true); };
        doldur(kap, h('div', null, h('h2', null, `${ad} hazır`), h('p', { class: 'kucuk' }, `${fa}, ${say(Math.ceil(b.size / 1024))} KB`)), h('div', { class: 'dugmeler sol' }, dugme(`${ad} indir`, async () => son(await indir(fa, b)), { ic: 'indir', tur: 'ana' }), paylasilir(fa, b) && dugme('Paylaş', async () => son(await paylas(fa, b)), { ic: 'paylas' })));
      } catch (e) { ilk(); bildir(`${ad} hazırlanamadı: ${e.message}`, true); }
    };
    ilk(); return kap;
  };
  const dokum = (k) => m.dokum.filter((d) => d.kalem === k.id);
  return h('div', { class: 'ekran' }, sayfaBas('Belge'), h('div', { class: 'ciktilar' }, cikti('pdf', 'PDF', 'Yazdırmak ve göndermek için.'), cikti('xlsx', 'Excel', 'Tutarlar formüllüdür; birim fiyatı Excel’de değiştirebilirsiniz.')), h('label', { class: 'kutucuk' }, tam, `PDF’e eleman listesini de ekle (${say(m.satirlar.length)} satır, yaklaşık ${say(Math.ceil(m.satirlar.length / 34))} sayfa)`), h('p', { class: 'kucuk' }, `Excel’de kalem özeti, kat dökümü, ${say(m.satirlar.length)} satırlık eleman listesi, projede görülen hatalar ve ölçüsü eksik ${say(m.kesinlesmeyen.length)} kayıt yer alır.`),
    h('section', { class: 'kagit' }, h('div', { class: 'antet' }, h('div', null, h('h2', null, p.ad), h('p', null, 'Metraj ve fiyat dökümü')), h('div', null, h('b', null, 'Ayaz Metraj'), h('p', null, tarihYaz(m.tarih)))),
      m.kalemler.map((k) => h('details', { class: 'kagit-kalem' }, h('summary', null, isaret(kalemSeviye(k)), h('span', { class: 'kk-ad' }, k.ad, h('small', null, k.durum === 'tamam' ? `${paraYaz(k.birimFiyat)}/${k.birim}${k.uyarili ? `, ${say(k.uyarili)} uyarı` : ''}` : kalemDurumu(k))), h('span', { class: 'kk-deg' }, h('span', { class: 'mik' }, k.durum === 'belirsiz' && !k.miktar ? 'okunamadı' : miktarYaz(k.miktar, k.birim)), k.durum === 'tamam' && h('b', { class: 'para' }, paraYaz(k.tutar)))),
        h('ul', null, dokum(k).map((d) => h('li', null, h('span', null, [d.blok && `${d.blok} blok`, d.kat, d.turAd].filter(Boolean).join(', ') + ` (${say(d.satir)})`), h('span', { class: 'mik' }, d.belirsiz && !d.miktar ? 'okunamadı' : miktarYaz(d.miktar, d.birim), d.belirsiz > 0 && d.miktar > 0 && h('em', null, ' kısmi')))), k.durum === 'belirsiz' && h('li', { class: 'neden' }, k.nedenler.slice(0, 5).join('; ') + (k.nedenler.length > 5 ? ` ve ${say(k.nedenler.length - 5)} kayıt daha` : ''))))), toplamKutusu(U)), yaklasikBolum(U));
}
