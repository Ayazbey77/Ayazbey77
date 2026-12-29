/** Ekranların paylaştığı parçalar */
import { h, dugme, isaret, pencere, akis } from './dom.js';
import { miktarYaz, sayiOku, duz } from './sayi.js';
import { kesin, seviye, ortakSecenekler, ortakGirdi } from './durum.js';

export const sayfaBas = (baslik, ...yan) => h('div', { class: 'sayfa-bas' }, h('h1', { tabindex: -1 }, baslik), ...yan);
export const bos = (baslik, metin, ...ey) => h('div', { class: 'bos' }, h('h2', null, baslik), h('p', null, metin), ...ey);
export const satirMiktar = (s) => (s.yok ? 'yok' : kesin(s) ? miktarYaz(s.miktar, s.birim) : s.miktar === null ? 'okunamadı' : miktarYaz(s.miktar, s.birim));

export function satirOge(U, s, { yer = false } = {}) {
  const v = seviye(s);
  return h('button', { type: 'button', class: 'satir' + (v === 'belirsiz' ? ' kisim' : ''), onclick: () => U.git('satir', s.id) }, isaret(v),
    h('span', { class: 'satir-govde' },
      h('span', { class: 'satir-ust' }, h('b', null, s.ad), h('span', { class: 'mik' }, satirMiktar(s))),
      yer && h('span', { class: 'satir-yer' }, [s.blok && `${s.blok} blok`, s.kat, U.kalemAd(s.kalem)].filter(Boolean).join(', ')),
      s.formul && h('span', { class: 'formul' }, s.formul),
      v !== 'kesin' && h('span', { class: 'neden' }, (v === 'uyarili' ? 'Uyarı: ' : 'Eksik ölçü: ') + (s.neden || 'miktar geçersiz')), s.durum === 'onayli' && !s.elle && h('span', { class: 'not' }, 'Siz onayladınız')));
}

/** Sayı girişi: yazarken okunan değeri veya hatayı gösterir. */
export function sayiGirdi({ id, etiket, birim, deger = null, degisti, girildi }) {
  const u = h('span', { class: 'okunan', id: id + '-u', 'aria-live': 'polite' });
  const g = h('input', { class: 'girdi sayi', id, inputmode: 'decimal', autocomplete: 'off', value: deger === null ? '' : duz(deger), 'aria-describedby': id + '-u', placeholder: '0,00', 'aria-label': etiket });
  const bak = () => { const r = sayiOku(g.value); g.setAttribute('aria-invalid', r.hata ? 'true' : 'false'); u.className = 'okunan' + (r.hata ? ' hata-yazi' : ''); u.textContent = r.hata || (r.deger !== null && g.value.trim() !== duz(r.deger) ? `${duz(r.deger)} olarak okundu` : ''); return r; };
  g.addEventListener('input', () => degisti?.(bak())); g.addEventListener('change', () => girildi?.(bak()));
  g.addEventListener('blur', () => { const r = sayiOku(g.value); if (!r.hata && r.deger !== null) { g.value = duz(r.deger); u.textContent = ''; } });
  const e = h('span', { class: 'sayi-kap' }, h('span', { class: 'sayi-satir' }, g, h('span', { class: 'birim' }, birim)), u);
  e.oku = bak; e.girdi = g; return e;
}

/** Yanıt bekleyen sorular */
export function soruKartlari(U) {
  const { p, g } = U;
  return g.sorular.map((q) => {
    const d = p.dosyalar.find((x) => x.anahtar === q.dosya); if (!d) return null;
    if (q.tur === 'adet') return h('section', { class: 'soru' }, h('h3', null, 'Yanıtınız gerekiyor'), h('p', null, q.mesaj),
      h('div', { class: 'dugmeler sol' }, dugme('Kopya, bir kez say', () => U.blokAdedi(d, 1)), dugme('Aynı bloktan birden çok var', async () => { const n = await adetSor(d); if (n) U.blokAdedi(d, n); })));
    return h('section', { class: 'soru' }, h('h3', null, 'Yanıtınız gerekiyor'), h('p', null, q.mesaj), dugme('Blok adını yaz', () => U.blokAdiSor(d)));
  });
}
export const adetSor = (d) => pencere('Kaç aynı blok var?', (k) => {
  let n = Math.max(2, d.adet || 2); const y = h('output', { class: 'adet-sayi' }, n), ay = (f) => () => { n = Math.min(50, Math.max(1, n + f)); y.textContent = n; };
  return h('div', { class: 'yigin' }, h('p', null, `${d.ad} içindeki bütün miktarlar bu sayıyla çarpılır. Çarpan her satırın hesabında ×${'n'} blok olarak görünür.`), h('div', { class: 'adet' }, dugme('', ay(-1), { ic: 'eksi', 'aria-label': 'Azalt' }), y, dugme('', ay(1), { ic: 'arti', 'aria-label': 'Artır' })), h('div', { class: 'dugmeler' }, dugme('Vazgeç', () => k(null)), dugme('Kaydet', () => k(n), { tur: 'ana' })));
});
/** Aynı sorundaki satırlara tek karar: önce etkisi gösterilir, hiçbir seçenek önceden işaretli değildir. */
export async function grupSor(U, anahtar, liste) {
  const sec = ortakSecenekler(liste), gl = liste.filter((s) => s.girdi);
  const kac = (o) => h('small', null, o.eslesen.length === liste.length ? 'Bütün satırlara uyuyor' : `${o.eslesen.length} satıra uyuyor, ${liste.length - o.eslesen.length} satır olduğu gibi kalır`);
  const r = await pencere(`Aynı sorundaki ${liste.length} satır`, (k) => h('div', { class: 'yigin' }, h('p', { class: 'neden' }, liste[0].neden), sec.length > 0 && h('p', null, 'Doğru olanı seçin. Etkisini görüp sonra onaylarsınız.'),
    sec.map((o) => h('button', { type: 'button', class: 'secenek', onclick: () => k(o) }, h('b', null, o.farkli ? `${o.etiket} ve benzerleri` : o.etiket), etki(U, o), kac(o))),
    gl.length > 0 && girdiForm(gl[0].girdi, 'g-toplu', 'Etkisini göster', (d) => { const o = ortakGirdi(gl, d); if (!o) return 'Bu ölçüyle miktar sıfırın altına iniyor.'; k(o); return ''; })));
  if (!r) return;
  const evet = await pencere('Seçimi onayla', (k) => h('div', { class: 'yigin' }, h('p', null, `“${r.etiket}”${r.farkli ? ' ve benzeri okumalar' : ''}, ${r.eslesen.length} satıra kullanıcı onayı olarak yazılacak. Bu satırların metraja katacağı:`), etki(U, r), kac(r), h('div', { class: 'dugmeler' }, dugme('Vazgeç', () => k(false), { 'data-odak': true }), dugme(`${r.eslesen.length} satıra uygula`, () => k(true), { tur: 'ana' }))));
  if (evet) U.secenekOnayla(r.eslesen, `${anahtar}|${Date.now()}`);
}
const etki = (U, o) => h('ul', { class: 'etki' }, [...o.etki].map(([kalem, v]) => { const n = o.eslesen.filter(([s]) => s.kalem === kalem); return h('li', null, h('span', null, `${U.kalemAd(kalem)} (${n.length} satır)`), h('span', { class: 'mik' }, v ? `+ ${miktarYaz(v, n[0][0].birim)}` : 'hesaptan çıkar')); }));
/** Okuyucunun istediği tek ölçü için kutu. uygula(değer) hata yazısı döndürebilir. */
export function girdiForm(g, id, yazi, uygula) {
  const k = sayiGirdi({ id, etiket: g.etiket, birim: g.birim }), u = h('p', { class: 'hata-yazi', role: 'alert' });
  return h('form', { class: 'yigin', onsubmit: (e) => { e.preventDefault(); const r = k.oku(); if (r.hata) { u.textContent = ''; return; } u.textContent = r.deger === null ? 'Ölçüyü yazın.' : uygula(r.deger) || ''; } }, h('label', { class: 'etiket', for: id }, g.etiket), k, u, h('button', { class: 'dugme ana', type: 'submit' }, yazi));
}
export function sorunKartlari(U, gruplar) {
  return [...gruplar].sort((a, b) => b[1].length - a[1].length).map(([a, l]) => h('details', { class: 'sorun' }, h('summary', null, isaret(l.some((s) => seviye(s) === 'belirsiz') ? 'belirsiz' : 'uyarili'), h('span', null, h('b', null, `Aynı sorun, ${l.length} satır`), h('span', { class: 'neden' }, l[0].neden))),
    l.some((s) => s.secenekler || s.girdi) && h('div', { class: 'sorun-is' }, dugme('Hepsine tek karar ver', () => grupSor(U, a, l), { tur: 'ana' })), akis(h('div'), l, (s) => satirOge(U, s, { yer: true }), 40)));
}
export function uyariListesi(liste, ac = false) {
  if (!liste.length) return null; const S = { hata: 0, uyari: 1, bilgi: 2 }, AD = { hata: 'Hata', uyari: 'Uyarı', bilgi: 'Bilgi' };
  return h('details', { class: 'uyarilar', open: ac }, h('summary', null, `Okuma uyarıları (${liste.length})`), h('ul', null, [...liste].sort((a, b) => (S[a.seviye] ?? 1) - (S[b.seviye] ?? 1)).slice(0, 200).map((u) => h('li', { class: 'uyari-' + (AD[u.seviye] ? u.seviye : 'uyari') }, h('b', null, (AD[u.seviye] || 'Uyarı') + ' '), u.mesaj))));
}
