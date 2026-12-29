import { h, dugme, isaret, ikonDugme, pencere, akis, bildir } from './dom.js';
import { say } from './sayi.js';
import { seviye, sorunGruplari, sorunAnahtar } from './durum.js';
import * as depo from './depo.js';
import { cizimGoruntu } from './cizim.js';
import { bos, satirOge, sorunKartlari } from './ortak.js';

async function yerGoster(U, u) {
  const c = await depo.cizimOku(U.p, u.dosya).catch(() => null); if (!c) { bildir('Çizim görüntüsü bu cihazda yok. Dosyayı yeniden yüklerseniz görünür.', true); return; }
  let v; await pencere('Çizimdeki yeri', () => h('div', { class: 'yigin' }, h('p', null, u.mesaj), v = cizimGoruntu(c, u.kutu, { kesin: false, ad: 'Uyarı' }))); v?.kapat();
}
export function hatalarEkrani(U) {
  const { g } = U, l = g.satirlar.filter((s) => seviye(s) === 'uyarili'), gr = new Map([...sorunGruplari(l)].filter(([, q]) => q.length > 1)), tek = l.filter((s) => !gr.has(sorunAnahtar(s)));
  const u = (x) => g.uyarilar.filter((q) => x.includes(q.seviye)), madde = (q) => h('li', null, isaret(q.seviye === 'hata' ? 'belirsiz' : 'uyarili'), h('div', null, h('p', null, q.mesaj), q.kutu && q.dosya && dugme('Çizimde göster', () => yerGoster(U, q), { tur: 'yazi' })));
  const onemli = u(['hata', 'uyari']), bilgi = u(['bilgi']), nb = g.satirlar.filter((s) => seviye(s) === 'belirsiz').length + g.eksikler.length;
  return h('div', { class: 'ekran dar' }, h('div', { class: 'sayfa-bas geri' }, ikonDugme('geri', 'Özete dön', () => U.geri('ozet')), h('h1', { tabindex: -1 }, 'Projede görülen hatalar')),
    !onemli.length && !l.length && bos('Hata görülmedi', 'Okunan değerler birbiriyle tutuyor.'),
    nb > 0 && h('div', { class: 'bos' }, h('p', null, `${say(nb)} kayıtta ölçü projede hiç yazmıyor. Bu kalemlerin fiyatı, siz ölçüyü girince çıkar.`), dugme('Eksikleri gir', () => U.metrajAc({ durum: 'belirsiz' }))),
    l.length > 0 && h('section', { class: 'yigin' }, h('h2', null, `Uyarılı metraj satırları (${say(l.length)})`), h('p', { class: 'kucuk' }, 'Metraj projede yazan değerle çıkarıldı. Başka okuma doğruysa satıra dokunup değiştirin.'), gr.size > 0 && h('div', { class: 'sorunlar' }, sorunKartlari(U, gr)), tek.length > 0 && akis(h('div', { class: 'agac' }), tek, (s) => satirOge(U, s, { yer: true }))),
    onemli.length > 0 && h('section', { class: 'yigin' }, h('h2', null, `Çizim uyarıları (${say(onemli.length)})`), h('ul', { class: 'hata-liste' }, onemli.slice(0, 300).map(madde))),
    bilgi.length > 0 && h('details', { class: 'uyarilar bilgi-kutu' }, h('summary', null, `Okuma notları (${say(bilgi.length)})`), h('ul', null, bilgi.slice(0, 300).map((q) => h('li', null, q.mesaj, q.kutu && q.dosya && dugme('Çizimde göster', () => yerGoster(U, q), { tur: 'yazi' }))))));
}
