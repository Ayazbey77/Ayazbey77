import { h, dugme, isaret } from './dom.js';
import { miktarYaz, paraYaz, say, duz } from './sayi.js';
import { elemanSay, turAdi, kalemSeviye } from './durum.js';
import { katSirasi } from '../core/okuyucu.js';
import { YAKLASIK_ETIKET, yaklasikBaslik, yaklasikMiktar } from '../core/disari.js';
import { sayfaBas, bos, soruKartlari } from './ortak.js';

const SIRA = ['kolon', 'perde', 'bodrumPerde', 'kiris', 'doseme', 'merdiven', 'temel', 'mahal', 'duvar', 'kapi', 'pencere'];
/** Statik projesi olmayan bloklar. Fiyat ve genel toplamla bağı yoktur. */
export function yaklasikBolum(U) {
  const y = U.g.yaklasik; if (!y) return null;
  return h('section', { class: 'yaklasik' }, h('div', { class: 'yaklasik-bas' }, h('h2', null, yaklasikBaslik(y)), h('p', { class: 'damga' }, YAKLASIK_ETIKET)),
    h('p', { class: 'kucuk' }, 'Statik projesi yüklenmeyen blokların kaba iş miktarı, inşaat alanı oranıyla hesaplandı. Toplama girmez. Bloğun statik dosyasını yüklerseniz bu bölümün yerini gerçek metraj alır.'),
    y.secenekler.length > 1 && h('label', { class: 'suz' }, h('span', null, 'Referans blok'), (() => { const s = h('select', { class: 'girdi', onchange: (e) => U.refBlok(e.target.value) }, y.secenekler.map((b) => h('option', { value: b }, `${b} blok`))); s.value = y.ref?.blok ?? ''; return s; })()),
    y.neden && h('p', { class: 'neden' }, y.neden), y.okunamayan.map((a) => h('p', { class: 'neden' }, `${a.blok} blok hesaplanamadı: ${a.neden || 'alan okunamadı'}`)),
    y.bloklar.map((b) => h('details', null, h('summary', null, h('span', null, h('b', null, `${b.blok} blok`), h('small', null, `${miktarYaz(b.alan, 'm²')} alan, ${y.ref.blok} bloğun ${duz(b.oran)} katı`))), b.uyari && h('p', { class: 'neden' }, b.uyari),
      h('ul', null, b.kalemler.map((k) => h('li', null, h('span', null, k.ad), h('span', { class: 'mik' }, k.miktar || !k.alt ? `≈ ${yaklasikMiktar(k)}` : yaklasikMiktar(k), k.alt && k.miktar > 0 && h('em', null, ' eksik')))), b.okunamayan.map((o) => h('li', null, h('span', null, o), h('em', null, 'referansta yok')))))));
}
export function toplamKutusu(U) {
  const e = toplamIc(U); if (e && U.g.kapsam) e.append(h('p', { class: 'kucuk kapsam' }, U.g.kapsam + '.')); return e;
}
function toplamIc(U) {
  const { h: H, g } = U; if (!H.kalemler.length && !H.engeller.length) return null;
  const dis = (d) => H.kalemler.filter((k) => k.durum === d), b = dis('belirsiz'), f = dis('fiyatsiz'), hr = dis('haric'), dosya = H.engeller.filter((e) => e.sebep === 'belirsiz' && !H.kalemler.some((k) => k.id === e.id));
  const ad = (l) => l.map((k) => k.ad).join(', '), uy = H.kalemler.reduce((t, k) => t + (k.durum === 'haric' ? 0 : k.uyarili), 0);
  const disarida = b.length + f.length + hr.length + dosya.length;
  return h('section', { class: 'toplam' + (H.tam ? ' tamam' : '') },
    H.toplam === null ? h('div', { class: 'toplam-satir' }, h('span', null, 'Toplam'), h('span', { class: 'bekliyor' }, 'Birim fiyat girince çıkar'), U.sekme !== 'fiyat' && dugme('Fiyat gir', () => U.git('fiyat'), { tur: 'yazi' }))
      : [h('div', { class: 'toplam-satir' }, h('span', null, H.tam ? (H.kismi ? 'Genel toplam (hariç kalemler var)' : 'Genel toplam') : 'Toplam'), h('strong', { class: 'para' }, paraYaz(H.toplam))),
        H.kdvTutari !== null && [h('div', { class: 'toplam-satir ince' }, h('span', null, `KDV %${duz(H.kdvOrani)}`), h('span', { class: 'para' }, paraYaz(H.kdvTutari))), h('div', { class: 'toplam-satir' }, h('span', null, 'KDV dahil'), h('strong', { class: 'para' }, paraYaz(H.kdvliToplam)))]],
    g.sorular.filter((q) => q.tur === 'adet').length > 0 && h('p', { class: 'toplam-not' }, isaret('uyarili'), h('span', null, 'Dosyada iki kez konmuş paftalar tek blok sayıldı. ', dugme('Kontrol et', () => U.git('dosyalar'), { tur: 'yazi' }))),
    uy > 0 && h('p', { class: 'toplam-not' }, isaret('uyarili'), h('span', null, `${say(uy)} uyarı. Projedeki değerle hesaplandı. `, dugme('Hataları gör', () => U.git('hatalar'), { tur: 'yazi' }))),
    disarida > 0 && (H.toplam !== null || b.length + dosya.length > 0) && h('details', { class: 'haricler' }, h('summary', null, H.toplam === null ? `${b.length + dosya.length} kalemin ölçüsü eksik` : `Şu ${disarida} kalem dahil değil`),
      h('ul', null, b.length > 0 && h('li', null, h('b', null, 'Ölçüsü eksik: '), ad(b) + ' ', dugme('Eksikleri gir', () => U.metrajAc({ durum: 'belirsiz' }), { tur: 'yazi' })), f.length > 0 && h('li', null, h('b', null, 'Fiyatı girilmedi: '), ad(f)), hr.length > 0 && h('li', null, h('b', null, 'Hesap dışı bıraktınız: '), ad(hr)), dosya.map((e) => h('li', null, e.ad)))));
}
function katKesiti(U) {
  const say_ = elemanSay(U.g.satirlar).filter((e) => e.tur !== 'temel' && e.tur !== 'elle'), tasiyici = (b) => say_.some((e) => e.blok === b && ['kolon', 'perde', 'kiris'].includes(e.tur)), // statiği okunan blok önce gelir
    bloklar = [...new Set(say_.map((e) => e.blok))]
    .sort((a, b) => tasiyici(b) - tasiyici(a) || (a || '').localeCompare(b || '', 'tr'));
  const temel = elemanSay(U.g.satirlar).filter((e) => e.tur === 'temel');
  return bloklar.map((blok) => {
    const b = say_.filter((e) => e.blok === blok), katlar = [...new Set(b.map((e) => e.kat))].sort((x, y) => katSirasi(y) - katSirasi(x)); let zeminCizildi = false;
    const tur = SIRA.filter((t) => b.some((e) => e.tur === t)).concat([...new Set(b.map((e) => e.tur))].filter((t) => !SIRA.includes(t)));
    const tp = tur.map((t) => [t, b.filter((e) => e.tur === t).reduce((q, e) => q + e.n, 0)]), adlar = (l) => l.map(([t, n]) => h('span', { class: 'sayac' }, h('b', null, say(n)), ' ', turAdi(t).toLocaleLowerCase('tr')));
    return h('section', { class: 'kesit-blok' }, h('h2', null, blok ? `${blok} blok` : 'Yapı elemanları'),
      h('div', { class: 'kesit' }, katlar.map((k) => {
        const alt = katSirasi(k) < 0 && !zeminCizildi; if (alt) zeminCizildi = true;
        return [alt && h('div', { class: 'zemin-cizgisi' }, h('span', null, 'zemin kotu')), h('button', { type: 'button', class: 'kat' + (katSirasi(k) < 0 ? ' gomulu' : ''), onclick: () => U.metrajAc({ kat: k || '', blok: blok || '' }) }, h('span', { class: 'kat-ad' }, k || 'Kat belirtilmemiş'), h('span', { class: 'sayaclar' }, adlar(tur.map((t) => [t, b.filter((e) => e.tur === t && e.kat === k).reduce((q, e) => q + e.n, 0)]).filter(([, n]) => n))))];
      }), temel.some((e) => e.blok === blok) && h('button', { type: 'button', class: 'temel-kesit', onclick: () => U.metrajAc({ ara: 'temel', blok: blok || '' }) }, 'Temel')),
      katlar.length > 1 && h('p', { class: 'kesit-toplam' }, 'Bütün katlarda: ', adlar(tp)));
  });
}
export function ozetEkrani(U) {
  const { p, g, h: H } = U;
  if (!p.dosyalar.length && !p.elle.length) return h('div', { class: 'ekran' }, sayfaBas('Özet'), bos('Önce projeyi yükleyin', 'Kat kat kolon, perde, kiriş sayıları ve metraj toplamları burada görünür.', dugme('Dosya yükle', () => U.git('dosyalar'), { tur: 'ana', ic: 'yukle' })));
  const gruplar = [...new Set(H.kalemler.map((k) => k.grup))];
  return h('div', { class: 'ekran iki' }, sayfaBas('Özet'),
    h('div', { class: 'kolon-a' }, soruKartlari(U), katKesiti(U), yaklasikBolum(U)),
    h('div', { class: 'kolon-b' }, toplamKutusu(U), gruplar.map((gr) => {
      const ks = H.kalemler.filter((k) => k.grup === gr), birimler = [...new Set(ks.map((k) => k.birim))], dahil = ks.filter((k) => k.durum !== 'haric');
      return h('section', { class: 'grup' }, h('div', { class: 'grup-bas' }, h('h2', null, gr), birimler.length === 1 && dahil.length > 0 && h('span', { class: 'mik' }, miktarYaz(dahil.reduce((t, k) => t + k.miktar, 0), birimler[0]), dahil.some((k) => k.belirsiz) && h('em', null, ' kısmi'))),
        ks.map((k) => h('button', { type: 'button', class: 'kalem-satir', onclick: () => U.metrajAc({ kalem: k.id }) }, isaret(kalemSeviye(k)), h('span', null, k.ad, k.durum === 'haric' && h('em', null, ' hesap dışı'), k.uyarili > 0 && h('em', null, ` ${say(k.uyarili)} uyarı`)), h('span', { class: 'mik' }, k.belirsiz && !k.miktar ? 'okunamadı' : miktarYaz(k.miktar, k.birim), k.belirsiz > 0 && k.miktar > 0 && h('em', null, ' kısmi')))));
    }), (g.uyarilar.length > 0 || H.uyarili > 0) && dugme('Projede görülen hatalar', () => U.git('hatalar'), { tur: 'genis' })));
}
