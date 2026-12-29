import { h, dugme, isaret, ikonDugme, onayla } from './dom.js';
import { miktarYaz, tarihYaz } from './sayi.js';
import { turAdi, kesin, seviye, sorunGruplari, sorunAnahtar, girdiSecenek } from './durum.js';
import { satirDurumu } from '../core/disari.js';
import * as depo from './depo.js';
import { cizimGoruntu } from './cizim.js';
import { bos, satirOge, sayiGirdi, grupSor, girdiForm } from './ortak.js';

export function satirEkrani(U, id) {
  const s = U.g.satirlar.find((x) => x.id === id) || U.g.yoklar.find((x) => x.id === id), geri = ikonDugme('geri', 'Metraja dön', () => U.geri());
  if (!s) return h('div', { class: 'ekran dar' }, h('div', { class: 'sayfa-bas geri' }, geri, h('h1', { tabindex: -1 }, 'Satır bulunamadı')), bos('Bu satır artık yok', 'Dosya yeniden okunmuş veya silinmiş olabilir.', dugme('Metraja dön', () => U.git('metraj'))));
  const k = s.yok || kesin(s), v = seviye(s), acik = v !== 'kesin', d = U.p.dosyalar.find((x) => x.anahtar === s.dosya), yer = h('div', { class: 'cizim-yer' }, h('p', { class: 'kucuk' }, 'Çizim açılıyor'));
  let goruntu = null;
  if (!s.kutu) yer.replaceChildren(h('p', { class: 'kucuk' }, s.elle ? 'Elle girilen satırın çizimde yeri yoktur.' : 'Bu satırın çizimdeki yeri bilinmiyor.'));
  else depo.cizimOku(U.p, s.dosya).catch(() => null).then((c) => { if (!yer.isConnected) return; if (!c) { yer.replaceChildren(h('p', { class: 'kucuk' }, 'Çizim görüntüsü bu cihazda yok. Aynı dosyayı yeniden yüklerseniz görünür; metraj iki kez toplanmaz.')); return; } goruntu = cizimGoruntu(c, s.kutu, { kesin: !acik, ad: s.ad }); yer.replaceChildren(goruntu); });
  const mk = sayiGirdi({ id: 's-mik', etiket: 'Doğru miktar', birim: s.birim + (s.carpan ? ' (tek blok)' : '') }), not = h('input', { class: 'girdi', id: 's-not', maxlength: 200, placeholder: 'Örnek: paftadan ölçtüm' }), hata = h('p', { class: 'hata-yazi', role: 'alert' });
  const cozumlu = acik && (s.secenekler || s.girdi), ayni = cozumlu && s.sorunGrubu ? sorunGruplari(U.g.satirlar).get(sorunAnahtar(s)) || [] : [], grupN = s.onayGrubu ? [...U.g.satirlar, ...U.g.yoklar].filter((x) => x.onayGrubu === s.onayGrubu).length : 0;
  const kardes = U.g.satirlar.filter((x) => x.id !== s.id && !x.elle && x.ad === s.ad && x.kat === s.kat && x.tur === s.tur && x.blok === s.blok && x.dosya === s.dosya).slice(0, 12);
  const e = h('div', { class: 'ekran dar' }, h('div', { class: 'sayfa-bas geri' }, geri, h('div', null, h('h1', { tabindex: -1 }, s.ad), h('p', { class: 'kucuk' }, [turAdi(s.tur), s.blok && `${s.blok} blok`, s.kat].filter(Boolean).join(', ')))),
    h('section', { class: 'fis' + (acik ? ' kisim' : '') }, h('div', { class: 'fis-ust' }, h('span', null, U.kalemAd(s.kalem), s.cap ? ` Ø${s.cap}` : ''), h('strong', { class: 'mik' }, s.yok ? 'yok' : s.miktar === null ? 'okunamadı' : miktarYaz(s.miktar, s.birim))),
      h('p', { class: 'durum' }, isaret(v), v === 'belirsiz' ? 'Ölçüsü eksik, kalem fiyatlanamıyor' : v === 'uyarili' ? 'Projede hata görüldü, projedeki değer kullanıldı' : satirDurumu(s)), acik && h('p', { class: 'neden' }, s.neden || 'Miktar geçersiz'),
      h('dl', { class: 'dokum' }, h('div', null, h('dt', null, 'Hesap'), h('dd', { class: 'formul-tam' }, s.formul || 'yazılmamış')), s.asil && h('div', null, h('dt', null, 'Çizimden okunan'), h('dd', null, `${s.asil.miktar === null ? 'okunamadı' : miktarYaz(s.asil.miktar, s.birim)}${s.asil.formul ? `, ${s.asil.formul}` : ''}`)), s.asil && h('div', null, h('dt', null, 'Projede görülen'), h('dd', null, s.asil.neden)), s.not && h('div', null, h('dt', null, 'Notunuz'), h('dd', null, `${s.not}${s.tarih ? ` (${tarihYaz(s.tarih)})` : ''}`)), v === 'kesin' && !s.asil && s.neden && h('div', null, h('dt', null, 'Açıklama'), h('dd', null, s.neden)), d && h('div', null, h('dt', null, 'Dosya'), h('dd', null, d.ad)))),
    s.asil && dugme('Onayı geri al', () => { U.onayKaldir(s.id); }, { tur: 'genis' }),
    grupN > 1 && dugme(`Birlikte onaylanan ${grupN} satırı geri al`, () => U.grupKaldir(s.onayGrubu), { tur: 'genis' }),
    s.elle && dugme('Elle girilen satırı sil', async () => { if (await onayla('Satırı sil', `“${s.ad}” satırı silinir. Bir eksiği gideriyorsa o kalem yeniden kesinleşmemiş sayılır.`, 'Satırı sil')) U.elleSil(s.id); }, { tur: 'genis tehlike-yazi', ic: 'sil' }),
    cozumlu && h('section', { class: 'onay-form' }, h('h2', null, s.secenekler ? (v === 'uyarili' ? 'Başka okuma doğruysa seçin' : 'Hangisi doğru?') : 'Eksik ölçüyü yazın'), h('p', { class: 'kucuk' }, 'Kararınız “kullanıcı onayı” olarak işaretlenir, geri alabilirsiniz.'),
      (s.secenekler || []).map((q) => h('button', { type: 'button', class: 'secenek', onclick: () => U.secenekOnayla([[s, q]]) }, h('span', { class: 'satir-ust' }, h('b', null, q.etiket), h('span', { class: 'mik' }, q.yok ? 'hesaptan çıkar' : miktarYaz(q.miktar, s.birim))), q.formul && h('span', { class: 'formul' }, q.formul))),
      s.girdi && girdiForm(s.girdi, 's-girdi', 'Ölçüyü uygula', (v) => { const q = girdiSecenek(s, v); if (!q) return 'Bu ölçüyle miktar sıfırın altına iniyor.'; U.secenekOnayla([[s, q]]); return ''; }),
      ayni.length > 1 && dugme(`Aynı sorundaki ${ayni.length} satıra tek karar ver`, () => grupSor(U, sorunAnahtar(s), ayni), { tur: 'genis' })),
    yer,
    acik && !s.elle && h('form', { class: 'onay-form', onsubmit: (ev) => { ev.preventDefault(); const r = mk.oku(); hata.textContent = r.hata ? '' : r.deger === null ? 'Doğru miktarı yazın.' : !not.value.trim() ? 'Miktarı nereden aldığınızı yazın.' : ''; if (r.hata || hata.textContent) return; U.onayVer(s, r.deger, not.value.trim()); } },
      h('h2', null, v === 'uyarili' ? 'Miktarı elle değiştir' : 'Doğrusunu biliyorsanız girin'), h('p', { class: 'kucuk' }, 'Yazdığınız miktar “kullanıcı onayı” olarak işaretlenir. Çizimden okunan değer saklanır, istediğinizde geri alırsınız.'),
      v === 'belirsiz' && s.miktar !== null && !cozumlu && dugme(`Okunanı kullan: ${miktarYaz(s.birBlok ?? s.miktar, s.birim)}`, () => { mk.girdi.value = String(Math.round((s.birBlok ?? s.miktar) * 100) / 100).replace('.', ','); mk.oku(); not.focus(); }, { tur: 'kucuk-d' }),
      h('label', { class: 'etiket', for: 's-mik' }, 'Doğru miktar'), mk, h('label', { class: 'etiket', for: 's-not' }, 'Miktarı nereden aldınız?'), not, hata, h('button', { class: 'dugme ana genis', type: 'submit' }, 'Miktarı onayla')),
    kardes.length > 0 && h('section', { class: 'kardes' }, h('h2', null, `${s.ad} için diğer metrajlar`), kardes.map((x) => satirOge(U, x, { yer: true }))));
  e.kapat = () => goruntu?.kapat(); return e;
}
