import { h, dugme, isaret, doldur, bildir, onayla } from './dom.js';
import { miktarYaz, paraYaz, tarihYaz, sayiOku } from './sayi.js';
import { sayfaBas, bos, sayiGirdi } from './ortak.js';
import { toplamKutusu } from './ozet.js';
import { kalemSeviye } from './durum.js';

export function fiyatEkrani(U) {
  const { p } = U;
  if (!U.h.kalemler.length) return h('div', { class: 'ekran' }, sayfaBas('Fiyat'), bos('Fiyat girilecek kalem yok', 'Metraj çıkınca her kalemin yanına birim fiyatınızı yazarsınız.', dugme('Dosya yükle', () => U.git('dosyalar'), { tur: 'ana', ic: 'yukle' })));
  const toplam = h('div', { class: 'yapisik' }), mini = h('div', { class: 'mini-toplam', 'aria-hidden': 'true' }), parca = new Map();
  const taze = () => { for (const k of U.h.kalemler) parca.get(k.id)?.(k); doldur(toplam, toplamKutusu(U)); doldur(mini, h('span', null, U.h.tam ? 'Genel toplam' : 'Toplam'), h('b', { class: 'para' }, U.h.toplam === null ? 'fiyat bekliyor' : paraYaz(U.h.kdvliToplam ?? U.h.toplam), U.h.kdvliToplam !== null && h('small', null, ' KDV dahil'))); };
  const eksiksizNot = (k) => k.eksiksiz > 0 && [h('small', null, `Ölçüsü eksik ${k.eksiksiz} kayıt hariç`), dugme('Geri al', () => U.eksiksiz(k.id, false), { tur: 'yazi' })];
  const kalem = (k0) => {
    const sonuc = h('div', { class: 'fiyat-sonuc' }), f0 = p.fiyatlar[k0.id];
    const g = sayiGirdi({ id: `f-${k0.id}`, etiket: `${k0.ad} birim fiyatı`, birim: `₺/${k0.birim}`, deger: f0?.deger ?? null, degisti: (r) => { U.fiyat(k0.id, r.hata ? null : r.deger); taze(); } });
    const hr = h('input', { type: 'checkbox', checked: k0.durum !== 'haric', 'aria-label': `${k0.ad} hesaba dahil`, onchange: (e) => { U.haric(k0.id, !e.target.checked, true); taze(); } });
    const e = h('section', { class: 'fiyat-kalem' });
    const bas = h('div', { class: 'fiyat-bas' }), im = h('span');
    parca.set(k0.id, (k) => {
      e.className = 'fiyat-kalem ' + k.durum; doldur(im, isaret(kalemSeviye(k)));
      doldur(bas, im, h('div', null, h('h3', null, k.ad), h('p', { class: 'mik' }, k.belirsiz && !k.miktar ? 'okunamadı' : miktarYaz(k.miktar, k.birim), k.belirsiz > 0 && k.miktar > 0 && h('em', null, ' kısmi'))));
      const t = p.fiyatlar[k.id]?.tarih;
      doldur(sonuc, k.durum === 'tamam' ? [h('strong', { class: 'para' }, paraYaz(k.tutar)), k.uyarili > 0 && dugme(`${k.uyarili} uyarı`, () => U.metrajAc({ kalem: k.id, durum: 'uyarili' }), { tur: 'yazi' }), t && h('small', null, `Fiyat ${tarihYaz(t)} tarihinde girildi`), eksiksizNot(k)]
        : k.durum === 'belirsiz' ? [h('b', { class: 'verilmez' }, 'Ölçüsü eksik, fiyat çıkmaz'), h('small', { class: 'kirp' }, `${k.belirsiz} kayıtta ölçü projede yok. ${k.nedenler[0]}`), dugme('Eksikleri gir', () => U.metrajAc({ kalem: k.id, durum: 'belirsiz' }), { tur: 'yazi' }), k.miktar > 0 && !U.g.eksikler.some((e) => e.kalem === k.id && e.kilit) && dugme('Eksikler olmadan hesapla', async () => { if (await onayla('Eksikler olmadan hesapla', `${k.ad}: ölçüsü okunan ${miktarYaz(k.miktar, k.birim)} hesaplanır, ölçüsü eksik ${k.belirsiz} kayıt dışarıda kalır. Belgede böyle yazar.`, 'Böyle hesapla', { tehlike: false })) U.eksiksiz(k.id, true); }, { tur: 'kucuk-d' })]
          : k.durum === 'haric' ? h('small', null, 'Hesap dışı') : [h('small', null, 'Birim fiyatı yazın'), eksiksizNot(k)]);
    });
    e.append(bas, h('div', { class: 'fiyat-giris' }, g), sonuc, h('label', { class: 'kutucuk' }, hr, 'Hesaba dahil')); return e;
  };
  const gruplar = [...new Set(U.h.kalemler.map((k) => k.grup))].map((gr) => {
    const ks = U.h.kalemler.filter((k) => k.grup === gr), birimler = [...new Set(ks.map((k) => k.birim))].filter((b) => ks.filter((k) => k.birim === b).length > 1);
    return h('section', { class: 'fiyat-grup' }, h('h2', null, gr), birimler.map((b, i) => { const gi = sayiGirdi({ id: `g-${gr}-${i}`, etiket: `${gr} grubunun birim fiyatı`, birim: `₺/${b}` });
      return h('details', { class: 'toplu' }, h('summary', null, birimler.length > 1 ? `Bütün ${b} kalemlerine aynı fiyatı yaz` : 'Gruptaki bütün kalemlere aynı fiyatı yaz'), h('div', { class: 'toplu-ic' }, gi, dugme('Hepsine yaz', () => { const r = gi.oku(); if (r.hata || r.deger === null) return; const l = ks.filter((k) => k.birim === b); for (const k of l) U.fiyat(k.id, r.deger); U.ciz(); bildir(`${l.length} kalemin fiyatı yazıldı.`); }))); }), h('div', { class: 'fiyat-liste' }, ks.map(kalem)));
  });
  const kdv = h('select', { class: 'girdi', id: 'kdv', onchange: (e) => { U.kdv(e.target.value ? Number(e.target.value) : null); taze(); } }, [['', 'KDV ekleme'], ['1', '%1'], ['10', '%10'], ['20', '%20']].map(([v, t]) => h('option', { value: v }, t))); if (p.kdv && ![1, 10, 20].includes(p.kdv)) kdv.append(h('option', { value: p.kdv }, `%${p.kdv}`)); kdv.value = p.kdv ?? '';
  const e = h('div', { class: 'ekran iki ters' }, sayfaBas('Birim fiyatlar'), mini, h('div', { class: 'kolon-b' }, toplam, h('div', { class: 'kdv' }, h('label', { class: 'etiket', for: 'kdv' }, 'KDV'), kdv)), h('div', { class: 'kolon-a' }, h('p', { class: 'kucuk' }, 'Fiyatlar yalnız bu projeye aittir. Fiyatı yazdığınız kalem hemen toplama girer.'), gruplar));
  taze(); return e;
}
